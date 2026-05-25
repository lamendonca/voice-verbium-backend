import { Injectable } from '@nestjs/common';
import { EvolutionClient } from './evolution.client';
import { SupabaseClientService } from '../../shared/supabase.client';

@Injectable()
export class WhatsappService {
  constructor(
    private readonly evolution: EvolutionClient,
    private readonly supabase: SupabaseClientService,
  ) {}

  private instanceName(userId: string): string {
    return `voice-${userId.substring(0, 8)}`;
  }

  async connect(userId: string): Promise<{
    status: string;
    qr_code_base64: string;
    expires_at: string;
  }> {
    const instanceName = this.instanceName(userId);

    const { data: existing } = await this.supabase.db
      .from('whatsapp_instances')
      .select('id')
      .eq('user_id', userId)
      .maybeSingle();

    if (!existing) {
      const webhookUrl = `${process.env.API_PUBLIC_URL ?? ''}/v1/webhooks/evolution`;
      await this.evolution.createInstance(instanceName, webhookUrl);
    }

    await this.supabase.db.from('whatsapp_instances').upsert(
      {
        user_id: userId,
        evolution_instance_name: instanceName,
        status: 'qr_pending',
      },
      { onConflict: 'user_id' },
    );

    const qr = await this.evolution.getQrCode(instanceName);

    return {
      status: 'qr_pending',
      qr_code_base64: qr,
      expires_at: new Date(Date.now() + 60000).toISOString(),
    };
  }

  async disconnect(userId: string): Promise<void> {
    const instanceName = this.instanceName(userId);

    await this.evolution.deleteInstance(instanceName);

    await this.supabase.db
      .from('whatsapp_instances')
      .update({
        status: 'disconnected',
        last_disconnected_at: new Date().toISOString(),
      })
      .eq('user_id', userId);
  }

  async getStatus(userId: string): Promise<{
    status: string;
    phone_number: string | null;
    last_connected_at: string | null;
  }> {
    const { data } = await this.supabase.db
      .from('whatsapp_instances')
      .select('status, phone_number, last_connected_at')
      .eq('user_id', userId)
      .maybeSingle();

    if (!data) {
      return { status: 'disconnected', phone_number: null, last_connected_at: null };
    }

    const row = data as {
      status: string;
      phone_number: string | null;
      last_connected_at: string | null;
    };

    return {
      status: row.status,
      phone_number: row.phone_number,
      last_connected_at: row.last_connected_at,
    };
  }

  async markConnected(userId: string, phoneNumber: string): Promise<void> {
    await this.supabase.db
      .from('whatsapp_instances')
      .update({
        status: 'connected',
        phone_number: phoneNumber,
        last_connected_at: new Date().toISOString(),
      })
      .eq('user_id', userId);
  }

  async markDisconnected(userId: string): Promise<void> {
    await this.supabase.db
      .from('whatsapp_instances')
      .update({
        status: 'disconnected',
        last_disconnected_at: new Date().toISOString(),
      })
      .eq('user_id', userId);
  }
}
