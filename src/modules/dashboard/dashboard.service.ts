import { Injectable } from '@nestjs/common';
import { SupabaseClientService } from '../../shared/supabase.client';
import { BillingService } from '../billing/billing.service';
import { WhatsappService } from '../whatsapp/whatsapp.service';

export interface UsageDay {
  date: string;
  minutes: number;
}

export interface DashboardSummary {
  user: {
    email: string | null;
    full_name: string | null;
  };
  billing: {
    subscription_status: string | null;
    plan_code: string | null;
    minutes_used_this_period: number;
    minutes_total_this_period: number;
    extra_credits_remaining: number;
    current_period_end: string | null;
  };
  whatsapp: {
    status: string;
    phone_number: string | null;
  };
  usage_last_7_days: UsageDay[];
  paused_chats_count: number;
}

@Injectable()
export class DashboardService {
  constructor(
    private readonly supabase: SupabaseClientService,
    private readonly billingService: BillingService,
    private readonly whatsappService: WhatsappService,
  ) {}

  async getSummary(userId: string): Promise<DashboardSummary> {
    const [profileResult, billingStatus, whatsappData, usageRows, pausedCount] = await Promise.all([
      this.supabase.db.from('profiles').select('email, full_name').eq('id', userId).maybeSingle(),
      this.billingService.getBillingStatus(userId),
      this.whatsappService.getStatus(userId),
      this.supabase.db
        .from('transcriptions')
        .select('created_at, minutes_charged')
        .eq('user_id', userId)
        .eq('status', 'success')
        .gte('created_at', new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()),
      this.supabase.db
        .from('paused_chats')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId),
    ]);

    const profileRow = profileResult.data as {
      email: string | null;
      full_name: string | null;
    } | null;

    const usageMap = this.buildUsageMap(
      (usageRows.data ?? []) as Array<{ created_at: string; minutes_charged: number }>,
    );

    const today = new Date();
    const usage_last_7_days: UsageDay[] = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(today);
      d.setUTCDate(d.getUTCDate() - (6 - i));
      const dateStr = d.toISOString().slice(0, 10);
      return { date: dateStr, minutes: usageMap[dateStr] ?? 0 };
    });

    return {
      user: {
        email: profileRow?.email ?? null,
        full_name: profileRow?.full_name ?? null,
      },
      billing: {
        subscription_status: billingStatus.subscription?.status ?? null,
        plan_code: billingStatus.subscription?.plan?.code ?? null,
        minutes_used_this_period: billingStatus.subscription?.minutes_used_this_period ?? 0,
        minutes_total_this_period: billingStatus.subscription?.plan?.monthly_minutes ?? 0,
        extra_credits_remaining: billingStatus.extra_credits?.total_remaining_minutes ?? 0,
        current_period_end: billingStatus.subscription?.current_period_end ?? null,
      },
      whatsapp: {
        status: whatsappData?.status ?? 'disconnected',
        phone_number: whatsappData?.phone_number ?? null,
      },
      usage_last_7_days,
      paused_chats_count: pausedCount.count ?? 0,
    };
  }

  private buildUsageMap(
    rows: Array<{ created_at: string; minutes_charged: number }>,
  ): Record<string, number> {
    const map: Record<string, number> = {};
    for (const row of rows) {
      const dateStr = row.created_at.slice(0, 10);
      map[dateStr] = (map[dateStr] ?? 0) + (row.minutes_charged ?? 0);
    }
    return map;
  }
}
