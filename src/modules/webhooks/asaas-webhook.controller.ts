import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { SupabaseClientService } from '../../shared/supabase.client';
import { BillingService } from '../billing/billing.service';

interface AsaasPaymentPayload {
  id: string;
  subscription?: string;
  externalReference?: string;
  customer: string;
  value: number;
  status: string;
}

interface AsaasWebhookPayload {
  event: string;
  payment: AsaasPaymentPayload;
}

@Controller('webhooks')
export class AsaasWebhookController {
  private readonly logger = new Logger(AsaasWebhookController.name);

  constructor(
    private readonly supabase: SupabaseClientService,
    private readonly billingService: BillingService,
  ) {}

  @Post('asaas')
  @HttpCode(HttpStatus.OK)
  async handleAsaas(
    @Headers('asaas-access-token') accessToken: string | undefined,
    @Body() body: AsaasWebhookPayload,
  ): Promise<{ ok: true }> {
    const secret = process.env.ASAAS_WEBHOOK_SECRET;

    if (!secret || accessToken !== secret) {
      throw new UnauthorizedException('Invalid webhook token');
    }

    const event = body?.event;
    const payment = body?.payment;
    const paymentId = payment?.id;
    const subscriptionId = payment?.subscription;
    const externalReference = payment?.externalReference;

    if (!event || !payment) {
      this.logger.warn('Received Asaas webhook without event/payment');
      return { ok: true };
    }

    try {
      if (paymentId) {
        const { data: existing } = await this.supabase.db
          .from('payment_events')
          .select('id')
          .eq('asaas_payment_id', paymentId)
          .eq('asaas_event_type', event)
          .limit(1)
          .maybeSingle();

        if (existing) {
          this.logger.log(`Idempotent Asaas event skipped (event=${event}, payment=${paymentId})`);
          return { ok: true };
        }
      }

      await this.supabase.db.from('payment_events').insert({
        user_id: null,
        asaas_event_type: event,
        asaas_payment_id: paymentId ?? null,
        asaas_subscription_id: subscriptionId ?? null,
        payload: body,
      });

      if (event === 'PAYMENT_CONFIRMED' || event === 'PAYMENT_RECEIVED') {
        if (subscriptionId) {
          await this.billingService.activateSubscriptionPayment(paymentId, subscriptionId);
        } else if (externalReference) {
          await this.billingService.activateExtraCreditsPayment(paymentId);
        } else {
          this.logger.warn(
            `Asaas ${event} without subscription or externalReference (payment=${paymentId})`,
          );
        }
      } else {
        this.logger.log(`Asaas event ignored (event=${event}, payment=${paymentId})`);
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'unknown error';
      this.logger.error(
        `Failed to process Asaas webhook (event=${event}, payment=${paymentId}): ${message}`,
      );
    }

    return { ok: true };
  }
}
