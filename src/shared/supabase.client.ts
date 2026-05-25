import { Injectable } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class SupabaseClientService {
  private readonly supabase: SupabaseClient;
  readonly schema: string;

  constructor() {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !key) {
      throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set');
    }

    this.schema = process.env.SUPABASE_SCHEMA ?? 'voice';
    this.supabase = createClient(url, key);
  }

  get client(): SupabaseClient {
    return this.supabase;
  }

  // Use this for all schema-scoped queries: this.db.from('profiles')
  get db() {
    return this.supabase.schema(this.schema);
  }

  async ping(): Promise<boolean> {
    try {
      const { error } = await this.db.from('profiles').select('id').limit(0);
      return !error || error.code !== 'PGRST000';
    } catch {
      return false;
    }
  }
}
