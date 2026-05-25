import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { SupabaseClientService } from '../../shared/supabase.client';
import { PlanNotFoundException } from '../../common/errors';
import { AsaasClient, AsaasPayment } from './asaas.client';
import {
  AsaasPaymentResponseDto,
  BillingStatusDto,
  BillingStatusExtraCreditPackageDto,
  PurchaseCreditsResponseDto,
  SubscribeResponseDto,
} from './dto/billing-status.dto';
import { PaymentMethod } from './dto/subscribe.dto';

export const EXTRA_CREDIT_PACKAGES = {
  mini: { minutes: 100, price_brl_cents: 900 },
  medio: { minutes: 250, price_brl_cents: 1900 },
  grande: { minutes: 600, price_brl_cents: 3900 },
} as const;

export type ExtraCreditPackageCode = keyof typeof EXTRA_CREDIT_PACKAGES;

const ACTIVE_SUBSCRIPTION_STATUSES = ['trial', 'active', 'past_due'] as const;

interface PlanRow {
  id: string;
  code: string;
  name: string;
  price_brl_cents: number;
  monthly_minutes: number;
}

interface ProfileRow {
  id: string;
  email: string;
  full_name: string | null;
  asaas_customer_id: string | null;
}

interface SubscriptionRow {
  id: string;
  user_id: string;
  plan_id: string;
  status: string;
  asaas_subscription_id: string | null;
  current_period_start: string;
  current_period_end: string;
  minutes_used_this_period: number;
  canceled_at: string | null;
}

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly supabase: SupabaseClientService,
    private readonly asaas: AsaasClient,
  ) {}

  async getBillingStatus(userId: string): Promise<BillingStatusDto> {
    const { data: subRow, error: subErr } = await this.supabase.db
      .from('subscriptions')
      .select(
        'id, status, current_period_end, minutes_used_this_period, plan:plans(code, name, monthly_minutes)',
      )
      .eq('user_id', userId)
      .in('status', ACTIVE_SUBSCRIPTION_STATUSES as unknown as string[])
      .maybeSingle();

    if (subErr && subErr.code !== 'PGRST116') {
      throw new InternalServerErrorException('Failed to fetch subscription');
    }

    const { data: creditRows, error: creditErr } = await this.supabase.db
      .from('extra_credits')
      .select('id, package_code, minutes_remaining, expires_at')
      .eq('user_id', userId)
      .eq('status', 'active')
      .gt('expires_at', new Date().toISOString())
      .order('expires_at', { ascending: true });

    if (creditErr) {
      throw new InternalServerErrorException('Failed to fetch extra credits');
    }

    const packages: BillingStatusExtraCreditPackageDto[] = (creditRows ?? []).map((c) => ({
      id: c.id as string,
      package_code: c.package_code as string,
      minutes_remaining: c.minutes_remaining as number,
      expires_at: c.expires_at as string,
    }));

    const totalRemainingMinutes = packages.reduce((sum, p) => sum + p.minutes_remaining, 0);

    let subscription: BillingStatusDto['subscription'] = null;
    if (subRow) {
      const planJoined = (subRow as { plan: PlanLikeRow | PlanLikeRow[] | null }).plan;
      const plan = Array.isArray(planJoined) ? planJoined[0] : planJoined;
      const monthly = plan?.monthly_minutes ?? 0;
      const used = (subRow.minutes_used_this_period as number) ?? 0;
      subscription = {
        status: subRow.status as string,
        plan: {
          code: plan?.code ?? '',
          name: plan?.name ?? '',
          monthly_minutes: monthly,
        },
        current_period_end: subRow.current_period_end as string,
        minutes_used_this_period: used,
        minutes_remaining_this_period: Math.max(0, monthly - used),
      };
    }

    return {
      subscription,
      extra_credits: {
        total_remaining_minutes: totalRemainingMinutes,
        packages,
      },
    };
  }

  async subscribe(
    userId: string,
    planCode: string,
    paymentMethod: PaymentMethod,
  ): Promise<SubscribeResponseDto> {
    const plan = await this.findPlan(planCode);
    const profile = await this.findProfile(userId);

    const existing = await this.findActiveSubscription(userId);
    if (existing) {
      throw new ConflictException('User already has an active subscription');
    }

    const asaasCustomerId = await this.ensureAsaasCustomer(profile);

    const now = new Date();
    const nextDueDate = new Date(now);
    nextDueDate.setUTCDate(nextDueDate.getUTCDate() + 1);
    const nextDueDateStr = nextDueDate.toISOString().slice(0, 10);

    const subscription = await this.asaas.createSubscription({
      customer: asaasCustomerId,
      billingType: AsaasClient.mapBillingType(paymentMethod),
      value: plan.price_brl_cents / 100,
      nextDueDate: nextDueDateStr,
      description: `Assinatura ${plan.name} — voice.verbium`,
      externalReference: userId,
    });

    const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const { data: insertedSub, error: insertErr } = await this.supabase.db
      .from('subscriptions')
      .insert({
        user_id: userId,
        plan_id: plan.id,
        status: 'active',
        asaas_subscription_id: subscription.id,
        current_period_start: now.toISOString(),
        current_period_end: periodEnd.toISOString(),
        minutes_used_this_period: 0,
      })
      .select('id')
      .single();

    if (insertErr || !insertedSub) {
      this.logger.error(
        { op: 'subscribe.insert', code: insertErr?.code },
        'Failed to insert subscription',
      );
      throw new InternalServerErrorException('Failed to create subscription');
    }

    const firstPayment = await this.asaas.getFirstSubscriptionPayment(subscription.id);

    const asaasPayment = this.toAsaasPaymentDto(firstPayment, {
      fallbackId: subscription.id,
      fallbackValue: plan.price_brl_cents / 100,
      fallbackDueDate: nextDueDateStr,
      fallbackInvoiceUrl: subscription.invoiceUrl,
      fallbackBankSlipUrl: subscription.bankSlipUrl,
    });

    return {
      subscription_id: insertedSub.id as string,
      asaas_payment: asaasPayment,
    };
  }

  async cancelSubscription(userId: string): Promise<{ canceled: boolean; access_until: string }> {
    const subscription = await this.findActiveSubscription(userId);
    if (!subscription) {
      throw new NotFoundException('No active subscription found');
    }

    if (subscription.asaas_subscription_id) {
      await this.asaas.cancelSubscription(subscription.asaas_subscription_id);
    }

    const { error } = await this.supabase.db
      .from('subscriptions')
      .update({
        status: 'canceled',
        canceled_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', subscription.id);

    if (error) {
      throw new InternalServerErrorException('Failed to cancel subscription');
    }

    return {
      canceled: true,
      access_until: subscription.current_period_end,
    };
  }

  async purchaseExtraCredits(
    userId: string,
    packageCode: string,
    paymentMethod: PaymentMethod,
  ): Promise<PurchaseCreditsResponseDto> {
    if (!this.isValidPackageCode(packageCode)) {
      throw new NotFoundException('Pacote não encontrado');
    }

    const pkg = EXTRA_CREDIT_PACKAGES[packageCode];
    const profile = await this.findProfile(userId);
    const asaasCustomerId = await this.ensureAsaasCustomer(profile);

    const creditId = randomUUID();

    const { error: insertErr } = await this.supabase.db.from('extra_credits').insert({
      id: creditId,
      user_id: userId,
      package_code: packageCode,
      minutes_total: pkg.minutes,
      minutes_remaining: pkg.minutes,
      status: 'pending',
    });

    if (insertErr) {
      this.logger.error(
        { op: 'purchaseExtraCredits.insert', code: insertErr.code },
        'Failed to insert extra_credits',
      );
      throw new InternalServerErrorException('Failed to create credit package');
    }

    const dueDate = new Date();
    dueDate.setUTCDate(dueDate.getUTCDate() + 1);
    const dueDateStr = dueDate.toISOString().slice(0, 10);

    let payment: AsaasPayment;
    try {
      payment = await this.asaas.createPayment({
        customer: asaasCustomerId,
        billingType: AsaasClient.mapBillingType(paymentMethod),
        value: pkg.price_brl_cents / 100,
        dueDate: dueDateStr,
        description: `Créditos avulsos (${pkg.minutes} min) — voice.verbium`,
        externalReference: creditId,
      });
    } catch (err) {
      await this.supabase.db.from('extra_credits').delete().eq('id', creditId);
      throw err;
    }

    const { error: updateErr } = await this.supabase.db
      .from('extra_credits')
      .update({ asaas_payment_id: payment.id, updated_at: new Date().toISOString() })
      .eq('id', creditId);

    if (updateErr) {
      this.logger.warn(
        { op: 'purchaseExtraCredits.update', code: updateErr.code },
        'Failed to attach asaas_payment_id to extra_credits',
      );
    }

    return {
      credit_id: creditId,
      asaas_payment: this.toAsaasPaymentDto(payment, {
        fallbackId: payment.id,
        fallbackValue: pkg.price_brl_cents / 100,
        fallbackDueDate: dueDateStr,
        fallbackInvoiceUrl: payment.invoiceUrl,
        fallbackBankSlipUrl: payment.bankSlipUrl,
      }),
    };
  }

  async activateSubscriptionPayment(
    _asaasPaymentId: string,
    asaasSubscriptionId: string,
  ): Promise<void> {
    const { data, error } = await this.supabase.db
      .from('subscriptions')
      .select('id')
      .eq('asaas_subscription_id', asaasSubscriptionId)
      .maybeSingle();

    if (error && error.code !== 'PGRST116') {
      throw new InternalServerErrorException('Failed to lookup subscription');
    }
    if (!data) {
      this.logger.warn(
        { op: 'activateSubscriptionPayment', asaasSubscriptionId },
        'Subscription not found for activation',
      );
      return;
    }

    const now = new Date();
    const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const { error: updateErr } = await this.supabase.db
      .from('subscriptions')
      .update({
        status: 'active',
        current_period_start: now.toISOString(),
        current_period_end: periodEnd.toISOString(),
        minutes_used_this_period: 0,
        updated_at: now.toISOString(),
      })
      .eq('id', data.id);

    if (updateErr) {
      throw new InternalServerErrorException('Failed to activate subscription');
    }
  }

  async activateExtraCreditsPayment(asaasPaymentId: string): Promise<void> {
    const byPayment = await this.supabase.db
      .from('extra_credits')
      .select('id')
      .eq('asaas_payment_id', asaasPaymentId)
      .maybeSingle();

    let creditId: string | null = null;
    if (byPayment.data) {
      creditId = byPayment.data.id as string;
    } else {
      const byId = await this.supabase.db
        .from('extra_credits')
        .select('id')
        .eq('id', asaasPaymentId)
        .maybeSingle();
      if (byId.data) {
        creditId = byId.data.id as string;
      }
    }

    if (!creditId) {
      this.logger.warn(
        { op: 'activateExtraCreditsPayment', asaasPaymentId },
        'Extra credit not found for activation',
      );
      return;
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

    const { error } = await this.supabase.db
      .from('extra_credits')
      .update({
        status: 'active',
        purchased_at: now.toISOString(),
        expires_at: expiresAt.toISOString(),
        updated_at: now.toISOString(),
      })
      .eq('id', creditId);

    if (error) {
      throw new InternalServerErrorException('Failed to activate credit');
    }
  }

  private isValidPackageCode(code: string): code is ExtraCreditPackageCode {
    return Object.prototype.hasOwnProperty.call(EXTRA_CREDIT_PACKAGES, code);
  }

  private async findPlan(planCode: string): Promise<PlanRow> {
    const { data, error } = await this.supabase.db
      .from('plans')
      .select('id, code, name, price_brl_cents, monthly_minutes')
      .eq('code', planCode)
      .eq('is_active', true)
      .maybeSingle();

    if (error && error.code !== 'PGRST116') {
      throw new InternalServerErrorException('Failed to fetch plan');
    }
    if (!data) {
      throw new PlanNotFoundException();
    }
    return data as PlanRow;
  }

  private async findProfile(userId: string): Promise<ProfileRow> {
    const { data, error } = await this.supabase.db
      .from('profiles')
      .select('id, email, full_name, asaas_customer_id')
      .eq('id', userId)
      .single();

    if (error || !data) {
      throw new NotFoundException('Profile not found');
    }
    return data as ProfileRow;
  }

  private async findActiveSubscription(userId: string): Promise<SubscriptionRow | null> {
    const { data, error } = await this.supabase.db
      .from('subscriptions')
      .select(
        'id, user_id, plan_id, status, asaas_subscription_id, current_period_start, current_period_end, minutes_used_this_period, canceled_at',
      )
      .eq('user_id', userId)
      .in('status', ACTIVE_SUBSCRIPTION_STATUSES as unknown as string[])
      .maybeSingle();

    if (error && error.code !== 'PGRST116') {
      throw new InternalServerErrorException('Failed to fetch subscription');
    }
    return (data as SubscriptionRow | null) ?? null;
  }

  private async ensureAsaasCustomer(profile: ProfileRow): Promise<string> {
    if (profile.asaas_customer_id) {
      return profile.asaas_customer_id;
    }

    const customer = await this.asaas.createCustomer({
      name: profile.full_name ?? profile.email,
      email: profile.email,
    });

    const { error } = await this.supabase.db
      .from('profiles')
      .update({
        asaas_customer_id: customer.id,
        updated_at: new Date().toISOString(),
      })
      .eq('id', profile.id);

    if (error) {
      this.logger.error(
        { op: 'ensureAsaasCustomer.update', code: error.code },
        'Failed to persist asaas_customer_id',
      );
      throw new InternalServerErrorException('Failed to persist customer');
    }

    return customer.id;
  }

  private toAsaasPaymentDto(
    payment: AsaasPayment | null,
    fallback: {
      fallbackId: string;
      fallbackValue: number;
      fallbackDueDate: string;
      fallbackInvoiceUrl?: string;
      fallbackBankSlipUrl?: string;
    },
  ): AsaasPaymentResponseDto {
    if (!payment) {
      return {
        id: fallback.fallbackId,
        value: fallback.fallbackValue,
        due_date: fallback.fallbackDueDate,
        invoice_url: fallback.fallbackInvoiceUrl ?? '',
        bank_slip_url: fallback.fallbackBankSlipUrl,
      };
    }

    return {
      id: payment.id,
      value: payment.value,
      due_date: payment.dueDate,
      invoice_url: payment.invoiceUrl,
      bank_slip_url: payment.bankSlipUrl,
      pix_qr_code: payment.pixQrCodeImage,
      pix_copy_paste: payment.pixCopiaECola,
    };
  }
}

interface PlanLikeRow {
  code: string;
  name: string;
  monthly_minutes: number;
}
