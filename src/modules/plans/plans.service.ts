import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { SupabaseClientService } from '../../shared/supabase.client';
import { PlanDto } from './dto/plan.dto';

@Injectable()
export class PlansService {
  constructor(private readonly supabase: SupabaseClientService) {}

  async listActivePlans(): Promise<PlanDto[]> {
    const { data, error } = await this.supabase.db
      .from('plans')
      .select('code, name, price_brl_cents, monthly_minutes, allows_extras')
      .eq('is_active', true)
      .order('price_brl_cents', { ascending: true });

    if (error) {
      throw new InternalServerErrorException('Failed to fetch plans');
    }

    return (data ?? []) as PlanDto[];
  }
}
