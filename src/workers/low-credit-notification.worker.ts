import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import axios from 'axios';
import { ConnectionOptions, Job, Worker } from 'bullmq';
import { SupabaseClientService } from '../shared/supabase.client';
import { QUEUE_LOW_CREDIT_NOTIFICATION } from '../shared/queue.constants';
import { getRedisConnection } from '../shared/redis.config';

interface LowCreditJobPayload {
  userId: string;
  instanceName: string;
}

interface WhatsappInstancePhoneRow {
  phone_number: string | null;
}

interface LowCreditNotificationRow {
  id: string;
}

const LOW_CREDIT_MESSAGE =
  'Seus créditos acabaram. Renove em voice.verbium.com.br para continuar transcrevendo.';

@Injectable()
export class LowCreditNotificationWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LowCreditNotificationWorker.name);
  private worker!: Worker;

  constructor(private readonly supabase: SupabaseClientService) {}

  onModuleInit(): void {
    this.worker = new Worker(
      QUEUE_LOW_CREDIT_NOTIFICATION,
      async (job: Job<LowCreditJobPayload>) => this.process(job),
      {
        connection: getRedisConnection() as ConnectionOptions,
      },
    );

    this.worker.on('failed', (job, err) => {
      this.logger.error(
        { jobId: job?.id, err: err.message },
        'LowCreditNotificationWorker job failed',
      );
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
  }

  private async process(job: Job<LowCreditJobPayload>): Promise<void> {
    const { userId, instanceName } = job.data;

    const today = new Date().toISOString().split('T')[0];

    const { data: existing } = await this.supabase.db
      .from('low_credit_notifications')
      .select('id')
      .eq('user_id', userId)
      .gte('sent_at', `${today}T00:00:00Z`)
      .maybeSingle();

    if (existing as LowCreditNotificationRow | null) {
      return;
    }

    const { data: instanceData, error: instanceError } = await this.supabase.db
      .from('whatsapp_instances')
      .select('phone_number')
      .eq('user_id', userId)
      .maybeSingle();

    if (instanceError || !instanceData) {
      this.logger.warn({ userId, instanceName }, 'Instance not found for low credit notification');
      return;
    }

    const instance = instanceData as WhatsappInstancePhoneRow;
    const phoneNumber = instance.phone_number;

    if (!phoneNumber) {
      this.logger.warn({ userId, instanceName }, 'No phone number for low credit notification');
      return;
    }

    const phoneJid = `${phoneNumber.replace('+', '')}@s.whatsapp.net`;

    try {
      await axios.post(
        `${process.env.EVOLUTION_API_URL}/message/sendText/${instanceName}`,
        { number: phoneJid, text: LOW_CREDIT_MESSAGE },
        {
          headers: { apikey: process.env.EVOLUTION_API_KEY },
          timeout: 10000,
        },
      );
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      this.logger.error(
        { userId, instanceName, err: errorMessage },
        'Failed to send low credit notification',
      );
      return;
    }

    await this.supabase.db.from('low_credit_notifications').insert({
      user_id: userId,
      sent_at: new Date().toISOString(),
    });
  }
}
