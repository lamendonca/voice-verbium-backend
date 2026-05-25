import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SupabaseClientService } from '../shared/supabase.client';

@Injectable()
export class CreditExpirationWorker {
  private readonly logger = new Logger(CreditExpirationWorker.name);

  constructor(private readonly supabase: SupabaseClientService) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async expireOldCredits(): Promise<void> {
    const { data, error } = await this.supabase.client.rpc('expire_old_credits');

    if (error) {
      this.logger.error({ err: error.message }, 'Failed to expire old credits');
      return;
    }

    const count = typeof data === 'number' ? data : 0;
    if (count > 0) {
      this.logger.log({ count }, 'Expired old extra_credits');
    }
  }
}
