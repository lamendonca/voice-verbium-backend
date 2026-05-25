import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConnectionOptions, Job, Worker } from 'bullmq';
import { SupabaseClientService } from '../../shared/supabase.client';
import { EvolutionClient } from './evolution.client';
import { QUEUE_WELCOME_MESSAGE } from '../../shared/queue.constants';
import { getRedisConnection } from '../../shared/redis.config';

interface WelcomeJobPayload {
  instanceName: string;
  state: string;
  phoneNumber?: string;
}

interface WhatsappInstanceRow {
  user_id: string;
  welcome_sent_at: string | null;
  phone_number: string | null;
}

interface PlanRow {
  name: string;
  monthly_minutes: number;
}

interface SubscriptionRow {
  minutes_used_this_period: number;
  plans: PlanRow[] | PlanRow | null;
}

const WELCOME_TEMPLATE = `🎙️ *Bem-vindo ao Verbium Voice!*

A partir de agora, todo áudio que você receber em conversas individuais será transcrito automaticamente.

📌 *Importante:*
- Áudios em grupos são sempre ignorados (por privacidade)
- Áudios enviados por você não são transcritos
- Use \`/pausar\` em uma conversa para parar a transcrição nela
- Use \`/ativar\` para reativar
- Use \`/menu\` aqui para ver os comandos

Seu plano: *{plano}* • Minutos disponíveis: *{minutos}*`;

@Injectable()
export class WelcomeMessageWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WelcomeMessageWorker.name);
  private worker!: Worker;

  constructor(
    private readonly supabase: SupabaseClientService,
    private readonly evolutionClient: EvolutionClient,
  ) {}

  onModuleInit(): void {
    this.worker = new Worker(QUEUE_WELCOME_MESSAGE, (job: Job) => this.process(job), {
      connection: getRedisConnection() as ConnectionOptions,
    });

    this.worker.on('failed', (job, err) => {
      this.logger.error({ jobId: job?.id, err: err.message }, 'WelcomeMessageWorker job failed');
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker.close();
  }

  private async process(job: Job): Promise<void> {
    const payload = job.data as WelcomeJobPayload;
    const { instanceName, state, phoneNumber } = payload;

    const { data: instanceData, error: instanceError } = await this.supabase.db
      .from('whatsapp_instances')
      .select('user_id, welcome_sent_at, phone_number')
      .eq('evolution_instance_name', instanceName)
      .maybeSingle();

    if (instanceError || !instanceData) {
      this.logger.warn({ instanceName }, 'Instance not found, skipping');
      return;
    }

    const instance = instanceData as WhatsappInstanceRow;
    const { user_id: userId } = instance;

    if (state === 'open') {
      const resolvedPhone = phoneNumber ?? instance.phone_number ?? undefined;

      await this.supabase.db
        .from('whatsapp_instances')
        .update({
          status: 'connected',
          phone_number: resolvedPhone ?? null,
          last_connected_at: new Date().toISOString(),
        })
        .eq('user_id', userId);

      if (instance.welcome_sent_at !== null) {
        return;
      }

      const { data: subData } = await this.supabase.db
        .from('subscriptions')
        .select('minutes_used_this_period, plans(name, monthly_minutes)')
        .eq('user_id', userId)
        .eq('status', 'active')
        .maybeSingle();

      let planName = 'Free';
      let availableMinutes = 0;

      if (subData) {
        const sub = subData as unknown as SubscriptionRow;
        const plan = Array.isArray(sub.plans) ? sub.plans[0] : sub.plans;
        if (plan) {
          planName = plan.name;
          availableMinutes = plan.monthly_minutes - sub.minutes_used_this_period;
        }
      }

      const welcomeText = WELCOME_TEMPLATE.replace('{plano}', planName).replace(
        '{minutos}',
        String(availableMinutes),
      );

      const phone = resolvedPhone ?? '';
      if (!phone) {
        this.logger.warn({ userId, instanceName }, 'No phone number available to send welcome');
        return;
      }

      const phoneJid = `${phone.replace('+', '')}@s.whatsapp.net`;

      await this.evolutionClient.sendMessage(instanceName, phoneJid, welcomeText);

      await this.supabase.db
        .from('whatsapp_instances')
        .update({ welcome_sent_at: new Date().toISOString() })
        .eq('user_id', userId);

      this.logger.log({ userId, instanceName }, 'Welcome message sent');
    } else if (state === 'close') {
      await this.supabase.db
        .from('whatsapp_instances')
        .update({
          status: 'disconnected',
          last_disconnected_at: new Date().toISOString(),
        })
        .eq('user_id', userId);
    } else if (state === 'connecting') {
      await this.supabase.db
        .from('whatsapp_instances')
        .update({ status: 'connecting' })
        .eq('user_id', userId);
    }
  }
}
