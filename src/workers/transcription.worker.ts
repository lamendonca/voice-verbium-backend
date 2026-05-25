import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConnectionOptions, Job, Queue, Worker } from 'bullmq';
import { SupabaseClientService } from '../shared/supabase.client';
import { EvolutionClient } from '../modules/whatsapp/evolution.client';
import { CommandHandlerService } from '../modules/transcription/command-handler.service';
import { TranscriptionService } from '../modules/transcription/transcription.service';
import { QUEUE_LOW_CREDIT_NOTIFICATION, QUEUE_TRANSCRIPTION } from '../shared/queue.constants';
import { getRedisConnection } from '../shared/redis.config';

interface TranscriptionJobPayload {
  instanceName: string;
  messageId: string;
  remoteJid: string;
  isAudio: boolean;
  text?: string;
  audioDurationSeconds: number;
  mediaUrl?: string;
}

interface WhatsappInstanceRow {
  id: string;
  user_id: string;
  phone_number: string | null;
}

interface ConsumeCreditsResult {
  success: boolean;
  remaining_minutes?: number;
}

@Injectable()
export class TranscriptionWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TranscriptionWorker.name);
  private worker!: Worker;
  private lowCreditQueue!: Queue;

  constructor(
    private readonly supabase: SupabaseClientService,
    private readonly evolutionClient: EvolutionClient,
    private readonly commandHandlerService: CommandHandlerService,
    private readonly transcriptionService: TranscriptionService,
  ) {}

  onModuleInit(): void {
    const connection = getRedisConnection() as ConnectionOptions;

    this.lowCreditQueue = new Queue(QUEUE_LOW_CREDIT_NOTIFICATION, {
      connection,
    });

    this.worker = new Worker(
      QUEUE_TRANSCRIPTION,
      async (job: Job<TranscriptionJobPayload>) => this.processJob(job),
      {
        connection,
        concurrency: 3,
      },
    );

    this.worker.on('failed', (job, err) => {
      this.logger.error({ jobId: job?.id, err: err.message }, 'TranscriptionWorker job failed');
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.lowCreditQueue?.close();
  }

  private async processJob(job: Job<TranscriptionJobPayload>): Promise<void> {
    const payload = job.data;
    const { instanceName, messageId, remoteJid, isAudio, text, audioDurationSeconds } = payload;

    if (remoteJid.endsWith('@g.us')) {
      this.logger.log({ instanceName, remoteJid }, 'group message discarded');
      return;
    }

    const { data: instanceData, error: instanceError } = await this.supabase.db
      .from('whatsapp_instances')
      .select('id, user_id, phone_number')
      .eq('evolution_instance_name', instanceName)
      .maybeSingle();

    if (instanceError || !instanceData) {
      this.logger.warn({ instanceName }, 'Instance not found, skipping');
      return;
    }

    const instance = instanceData as WhatsappInstanceRow;
    const userId = instance.user_id;
    const whatsappInstanceId = instance.id;

    if (!isAudio) {
      const phoneNumber = instance.phone_number ?? '';
      if (!phoneNumber) {
        this.logger.warn(
          { userId, instanceName },
          'No phone number for instance, cannot handle command',
        );
        return;
      }
      const userPhoneJid = `${phoneNumber.replace('+', '')}@s.whatsapp.net`;
      await this.commandHandlerService.handle(
        instanceName,
        remoteJid,
        userId,
        text ?? '',
        userPhoneJid,
      );
      return;
    }

    const durationSeconds = audioDurationSeconds ?? 0;

    if (durationSeconds > 0 && durationSeconds < 5) {
      return;
    }

    const { data: pausedData } = await this.supabase.db
      .from('paused_chats')
      .select('id')
      .eq('user_id', userId)
      .eq('chat_jid', remoteJid)
      .maybeSingle();

    if (pausedData) {
      return;
    }

    const minutesToCharge = durationSeconds > 0 ? Math.ceil(durationSeconds / 60) : 1;

    if (durationSeconds > 1800) {
      await this.supabase.db.from('transcriptions').insert({
        user_id: userId,
        whatsapp_instance_id: whatsappInstanceId,
        audio_duration_seconds: durationSeconds,
        minutes_charged: 0,
        status: 'rejected_too_long',
        evolution_message_id: messageId,
      });

      await this.evolutionClient.sendMessage(
        instanceName,
        remoteJid,
        `❌ Áudio muito longo (${Math.round(durationSeconds / 60)} min). O limite é 30 minutos. Por favor, divida em partes menores.`,
      );
      return;
    }

    const { data: consumeData, error: consumeError } = await this.supabase.client.rpc(
      'consume_credits',
      { p_user_id: userId, p_minutes: minutesToCharge },
    );

    const consumeResult: ConsumeCreditsResult | undefined = Array.isArray(consumeData)
      ? (consumeData[0] as ConsumeCreditsResult | undefined)
      : (consumeData as ConsumeCreditsResult | undefined);

    if (consumeError || !consumeResult || consumeResult.success === false) {
      await this.lowCreditQueue.add('notify', { userId, instanceName });

      await this.supabase.db.from('transcriptions').insert({
        user_id: userId,
        whatsapp_instance_id: whatsappInstanceId,
        audio_duration_seconds: durationSeconds,
        minutes_charged: 0,
        status: 'rejected_no_credits',
        evolution_message_id: messageId,
      });
      return;
    }

    const startTime = Date.now();

    try {
      const audioBuffer = await this.evolutionClient.downloadMedia(instanceName, messageId);
      const { text: transcribedText, provider } =
        await this.transcriptionService.transcribeWithFallback(audioBuffer);

      await this.evolutionClient.sendMessage(instanceName, remoteJid, transcribedText, messageId);

      await this.supabase.db.from('transcriptions').insert({
        user_id: userId,
        whatsapp_instance_id: whatsappInstanceId,
        audio_duration_seconds: durationSeconds,
        minutes_charged: minutesToCharge,
        status: 'success',
        provider,
        evolution_message_id: messageId,
        processing_time_ms: Date.now() - startTime,
      });
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);

      await this.supabase.client.rpc('refund_credits', {
        p_user_id: userId,
        p_minutes: minutesToCharge,
      });

      await this.supabase.db.from('transcriptions').insert({
        user_id: userId,
        whatsapp_instance_id: whatsappInstanceId,
        audio_duration_seconds: durationSeconds,
        minutes_charged: 0,
        status: 'failed',
        failed_reason: errorMessage.slice(0, 500),
        evolution_message_id: messageId,
        processing_time_ms: Date.now() - startTime,
      });

      this.logger.error(
        { userId, instanceName, messageId, err: errorMessage },
        'Transcription job failed',
      );
    }
  }
}
