import { Injectable } from '@nestjs/common';
import { SupabaseClientService } from '../../shared/supabase.client';

export interface TranscriptionRecord {
  id: string;
  user_id: string;
  phone_number: string;
  status: string;
  minutes_charged: number;
  created_at: string;
}

export interface TranscriptionPage {
  transcriptions: TranscriptionRecord[];
  next_cursor: string | null;
}

const MAX_LIMIT = 100;
const DEFAULT_LIMIT = 20;

@Injectable()
export class TranscriptionHistoryService {
  constructor(private readonly supabase: SupabaseClientService) {}

  async listTranscriptions(
    userId: string,
    limit: number = DEFAULT_LIMIT,
    cursor?: string,
  ): Promise<TranscriptionPage> {
    const clampedLimit = Math.min(limit, MAX_LIMIT);

    let query = this.supabase.db
      .from('transcriptions')
      .select('id, user_id, phone_number, status, minutes_charged, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(clampedLimit + 1);

    if (cursor) {
      query = query.lt('created_at', cursor);
    }

    const { data, error } = await query;

    if (error) {
      throw new Error('Failed to fetch transcriptions');
    }

    const rows = (data ?? []) as TranscriptionRecord[];
    const hasMore = rows.length > clampedLimit;
    const transcriptions = hasMore ? rows.slice(0, clampedLimit) : rows;
    const next_cursor =
      hasMore && transcriptions.length > 0
        ? transcriptions[transcriptions.length - 1].created_at
        : null;

    return { transcriptions, next_cursor };
  }
}
