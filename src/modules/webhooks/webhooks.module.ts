import { Module } from '@nestjs/common';
import { EvolutionWebhookController } from './evolution-webhook.controller';
import { AsaasWebhookController } from './asaas-webhook.controller';
import { BillingModule } from '../billing/billing.module';

@Module({
  imports: [BillingModule],
  controllers: [EvolutionWebhookController, AsaasWebhookController],
})
export class WebhooksModule {}
