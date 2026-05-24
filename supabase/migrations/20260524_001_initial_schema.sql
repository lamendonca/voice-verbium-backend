-- =====================================================================
-- Migration 001 — Schema inicial do voice.verbium
-- Schema dedicado: `voice` (multi-tenancy via schema, ver CLAUDE.md).
-- Idempotente. Re-aplicar é noop.
-- =====================================================================

CREATE SCHEMA IF NOT EXISTS voice;
SET search_path TO voice, public;

-- ---------------------------------------------------------------------
-- ENUMs
-- ---------------------------------------------------------------------

DO $$ BEGIN
  CREATE TYPE voice.subscription_status AS ENUM (
    'trial', 'active', 'past_due', 'canceled', 'expired'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE voice.credit_status AS ENUM (
    'pending', 'active', 'consumed', 'expired'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE voice.whatsapp_status AS ENUM (
    'disconnected', 'qr_pending', 'connecting', 'connected', 'banned', 'error'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE voice.transcription_status AS ENUM (
    'success', 'failed', 'rejected_too_long', 'rejected_no_credits'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE voice.transcription_provider AS ENUM (
    'groq', 'openai'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------------
-- profiles — perfil estendido (1:1 com auth.users, compartilhado entre produtos)
-- Criado sob demanda pelo backend no primeiro acesso autenticado (Fase 4).
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS voice.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT,
  phone TEXT,
  asaas_customer_id TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_email ON voice.profiles(email);
CREATE INDEX IF NOT EXISTS idx_profiles_asaas_customer ON voice.profiles(asaas_customer_id);

-- ---------------------------------------------------------------------
-- plans — referência dos planos disponíveis (seedado em migration 002)
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS voice.plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  price_brl_cents INTEGER NOT NULL,
  monthly_minutes INTEGER NOT NULL,
  fair_use_minutes INTEGER,
  allows_extras BOOLEAN NOT NULL DEFAULT true,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------
-- subscriptions — assinatura ativa por usuário (1 ativa por vez)
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS voice.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES voice.profiles(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES voice.plans(id),
  status voice.subscription_status NOT NULL DEFAULT 'trial',
  asaas_subscription_id TEXT UNIQUE,
  current_period_start TIMESTAMPTZ NOT NULL,
  current_period_end TIMESTAMPTZ NOT NULL,
  minutes_used_this_period INTEGER NOT NULL DEFAULT 0,
  canceled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON voice.subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON voice.subscriptions(status);
CREATE INDEX IF NOT EXISTS idx_subscriptions_asaas ON voice.subscriptions(asaas_subscription_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_subscription_per_user
  ON voice.subscriptions(user_id)
  WHERE status IN ('trial', 'active', 'past_due');

-- ---------------------------------------------------------------------
-- extra_credits — pacotes avulsos comprados (FIFO no consumo)
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS voice.extra_credits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES voice.profiles(id) ON DELETE CASCADE,
  package_code TEXT NOT NULL,
  minutes_total INTEGER NOT NULL,
  minutes_remaining INTEGER NOT NULL,
  status voice.credit_status NOT NULL DEFAULT 'pending',
  asaas_payment_id TEXT UNIQUE,
  purchased_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_extra_credits_user_status ON voice.extra_credits(user_id, status);
CREATE INDEX IF NOT EXISTS idx_extra_credits_expires
  ON voice.extra_credits(expires_at)
  WHERE status = 'active';

-- ---------------------------------------------------------------------
-- whatsapp_instances — instância Evolution por usuário (1:1)
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS voice.whatsapp_instances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES voice.profiles(id) ON DELETE CASCADE,
  evolution_instance_name TEXT NOT NULL UNIQUE,
  phone_number TEXT,
  status voice.whatsapp_status NOT NULL DEFAULT 'disconnected',
  last_connected_at TIMESTAMPTZ,
  last_disconnected_at TIMESTAMPTZ,
  welcome_sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_instances_status ON voice.whatsapp_instances(status);

-- ---------------------------------------------------------------------
-- paused_chats — conversas individuais em que o cliente usou /pausar
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS voice.paused_chats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES voice.profiles(id) ON DELETE CASCADE,
  chat_jid TEXT NOT NULL,
  paused_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, chat_jid)
);

CREATE INDEX IF NOT EXISTS idx_paused_chats_user ON voice.paused_chats(user_id);

-- ---------------------------------------------------------------------
-- transcriptions — log de cada transcrição (metadados, sem texto — LGPD)
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS voice.transcriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES voice.profiles(id) ON DELETE CASCADE,
  whatsapp_instance_id UUID REFERENCES voice.whatsapp_instances(id) ON DELETE SET NULL,
  audio_duration_seconds INTEGER NOT NULL,
  minutes_charged INTEGER NOT NULL,
  status voice.transcription_status NOT NULL,
  provider voice.transcription_provider,
  failed_reason TEXT,
  evolution_message_id TEXT,
  processing_time_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transcriptions_user_created
  ON voice.transcriptions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transcriptions_status ON voice.transcriptions(status);

-- ---------------------------------------------------------------------
-- payment_events — auditoria de webhooks Asaas (só backend acessa)
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS voice.payment_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES voice.profiles(id) ON DELETE SET NULL,
  asaas_event_type TEXT NOT NULL,
  asaas_payment_id TEXT,
  asaas_subscription_id TEXT,
  payload JSONB NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_events_user ON voice.payment_events(user_id);
CREATE INDEX IF NOT EXISTS idx_payment_events_type ON voice.payment_events(asaas_event_type);
CREATE INDEX IF NOT EXISTS idx_payment_events_payment ON voice.payment_events(asaas_payment_id);

-- ---------------------------------------------------------------------
-- low_credit_notifications — controla aviso 1x/dia de saldo zerado
-- Nota: data-model.md propõe UNIQUE (user_id, sent_at::DATE), mas constraint
-- UNIQUE não aceita expressão. Usamos índice único funcional.
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS voice.low_credit_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES voice.profiles(id) ON DELETE CASCADE,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS unique_idx_low_credit_per_user_per_day
  ON voice.low_credit_notifications (user_id, ((sent_at AT TIME ZONE 'UTC')::DATE));

CREATE INDEX IF NOT EXISTS idx_low_credit_user_date
  ON voice.low_credit_notifications(user_id, sent_at DESC);
