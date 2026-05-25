import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUrl } from 'class-validator';

export class EnvSchema {
  @IsIn(['development', 'production', 'test'])
  NODE_ENV!: 'development' | 'production' | 'test';

  @IsOptional()
  @IsInt()
  @Transform(({ value }: { value: unknown }) => Number(value))
  PORT: number = 3000;

  @IsUrl({ require_tld: false })
  @IsNotEmpty()
  SUPABASE_URL!: string;

  @IsString()
  @IsNotEmpty()
  SUPABASE_SERVICE_ROLE_KEY!: string;

  @IsString()
  @IsNotEmpty()
  SUPABASE_ANON_KEY!: string;

  @IsString()
  @IsNotEmpty()
  SUPABASE_JWT_SECRET!: string;

  @IsOptional()
  @IsString()
  SUPABASE_SCHEMA: string = 'voice';

  @IsOptional()
  @IsString()
  REDIS_URL?: string;

  @IsOptional()
  @IsString()
  REDIS_HOST?: string;

  @IsOptional()
  @IsInt()
  @Transform(({ value }: { value: unknown }) => Number(value))
  REDIS_PORT: number = 6379;

  @IsUrl({ require_tld: false })
  @IsNotEmpty()
  EVOLUTION_API_URL!: string;

  @IsString()
  @IsNotEmpty()
  EVOLUTION_API_KEY!: string;

  @IsString()
  @IsNotEmpty()
  EVOLUTION_WEBHOOK_SECRET!: string;

  @IsString()
  @IsNotEmpty()
  GROQ_API_KEY!: string;

  @IsString()
  @IsNotEmpty()
  OPENAI_API_KEY!: string;

  @IsString()
  @IsNotEmpty()
  ASAAS_API_KEY!: string;

  @IsUrl({ require_tld: false })
  @IsNotEmpty()
  ASAAS_BASE_URL!: string;

  @IsString()
  @IsNotEmpty()
  ASAAS_WEBHOOK_SECRET!: string;

  @IsIn(['sandbox', 'production'])
  ASAAS_ENV!: 'sandbox' | 'production';

  @IsUrl({ require_tld: false })
  @IsNotEmpty()
  APP_PUBLIC_URL!: string;

  @IsUrl({ require_tld: false })
  @IsNotEmpty()
  API_PUBLIC_URL!: string;

  @IsOptional()
  @IsString()
  LOG_LEVEL?: string;
}
