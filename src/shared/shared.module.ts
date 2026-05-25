import { Global, Module } from '@nestjs/common';
import { SupabaseClientService } from './supabase.client';
import { RedisClientService } from './redis.client';

@Global()
@Module({
  providers: [SupabaseClientService, RedisClientService],
  exports: [SupabaseClientService, RedisClientService],
})
export class SharedModule {}
