import { Injectable, NotFoundException } from '@nestjs/common';
import { SupabaseClientService } from '../../shared/supabase.client';

export interface PausedChat {
  id: string;
  user_id: string;
  phone_number: string;
  paused_at: string;
}

@Injectable()
export class PausedChatsService {
  constructor(private readonly supabase: SupabaseClientService) {}

  async listPausedChats(userId: string): Promise<PausedChat[]> {
    const { data, error } = await this.supabase.db
      .from('paused_chats')
      .select('id, user_id, phone_number, paused_at')
      .eq('user_id', userId)
      .order('paused_at', { ascending: false });

    if (error) {
      throw new Error('Failed to fetch paused chats');
    }

    return (data ?? []) as PausedChat[];
  }

  async reactivateChat(userId: string, chatId: string): Promise<void> {
    const { data, error } = await this.supabase.db
      .from('paused_chats')
      .delete()
      .eq('id', chatId)
      .eq('user_id', userId)
      .select('id');

    if (error) {
      throw new Error('Failed to reactivate chat');
    }

    if (!data || (data as unknown[]).length === 0) {
      throw new NotFoundException('Paused chat not found');
    }
  }

  async countPausedChats(userId: string): Promise<number> {
    const { count, error } = await this.supabase.db
      .from('paused_chats')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId);

    if (error) {
      return 0;
    }

    return count ?? 0;
  }
}
