# Data Model — voice.verbium.com.br

> Schema completo do Supabase (PostgreSQL).
> Inclui tabelas, RLS, índices e triggers.
> Versão: 1.0 (MVP)
>
> **Framework:** segue [framework.md](./framework.md) seção 5 (convenções SQL, RLS, migrations).

---

## 1. Visão geral

Banco PostgreSQL gerenciado pelo Supabase. Acesso:
- **Frontend** (Lovable): via Supabase SDK com chave `anon`, sempre protegido por RLS
- **Backend** (NestJS): via Supabase SDK com `service_role`, bypassa RLS

> **Multi-tenancy (decisão posterior — ver `CLAUDE.md` → Decisões arquiteturais):**
> Todos os objetos descritos abaixo vivem no schema **`voice`**, não em `public`. O projeto Supabase é compartilhado entre produtos da Verbium; isolamento é por schema. Cada migration deve começar com `CREATE SCHEMA IF NOT EXISTS voice;` e `SET search_path TO voice, public;`. RLS continua sendo `auth.uid() = user_id` (auth schema é compartilhado). O trigger `handle_new_user` da §4.1 **não é criado** — `voice.profiles` nasce sob demanda no primeiro acesso autenticado (Fase 4).

Princípios:
- **Defense in depth:** RLS sempre ativa, mesmo com service_role
- **Soft delete não é usado:** dados sensíveis (LGPD) são hard-deleted
- **Timestamps:** todas as tabelas têm `created_at` e `updated_at`
- **UUIDs:** todas as PKs são `uuid` (não `bigserial`)

## 2. Tabelas

### 2.1 `profiles`

Perfil estendido do usuário. Linka 1:1 com `auth.users` do Supabase.

```sql
CREATE TABLE profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT,
  phone TEXT,
  asaas_customer_id TEXT UNIQUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_profiles_email ON profiles(email);
CREATE INDEX idx_profiles_asaas_customer ON profiles(asaas_customer_id);
```

### 2.2 `plans`

Tabela de referência dos planos disponíveis. Seedada via migration.

```sql
CREATE TABLE plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,  -- 'free', 'pessoal', 'pro', 'ilimitado'
  name TEXT NOT NULL,
  price_brl_cents INTEGER NOT NULL,
  monthly_minutes INTEGER NOT NULL,
  fair_use_minutes INTEGER,  -- NULL = sem teto duro; valor = bloqueia acima
  allows_extras BOOLEAN DEFAULT true,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Seed inicial
INSERT INTO plans (code, name, price_brl_cents, monthly_minutes, fair_use_minutes, allows_extras) VALUES
  ('free',       'Free Trial', 0,    30,   30,   false),
  ('pessoal',    'Pessoal',    1900, 300,  NULL, true),
  ('pro',        'Pro',        3900, 1200, NULL, true),
  ('ilimitado',  'Ilimitado',  7900, 5000, 5000, false);
```

### 2.3 `subscriptions`

Assinatura ativa de cada usuário. Apenas 1 ativa por usuário no MVP.

```sql
CREATE TYPE subscription_status AS ENUM (
  'trial', 'active', 'past_due', 'canceled', 'expired'
);

CREATE TABLE subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES plans(id),
  status subscription_status NOT NULL DEFAULT 'trial',
  asaas_subscription_id TEXT UNIQUE,
  current_period_start TIMESTAMPTZ NOT NULL,
  current_period_end TIMESTAMPTZ NOT NULL,
  minutes_used_this_period INTEGER NOT NULL DEFAULT 0,
  canceled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_subscriptions_user ON subscriptions(user_id);
CREATE INDEX idx_subscriptions_status ON subscriptions(status);
CREATE INDEX idx_subscriptions_asaas ON subscriptions(asaas_subscription_id);
CREATE UNIQUE INDEX idx_one_active_subscription_per_user
  ON subscriptions(user_id)
  WHERE status IN ('trial', 'active', 'past_due');
```

### 2.4 `extra_credits`

Pacotes de minutos comprados avulsos. Vários por usuário, FIFO no consumo.

```sql
CREATE TYPE credit_status AS ENUM (
  'pending', 'active', 'consumed', 'expired'
);

CREATE TABLE extra_credits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  package_code TEXT NOT NULL,         -- 'mini', 'medio', 'grande'
  minutes_total INTEGER NOT NULL,
  minutes_remaining INTEGER NOT NULL,
  status credit_status NOT NULL DEFAULT 'pending',
  asaas_payment_id TEXT UNIQUE,
  purchased_at TIMESTAMPTZ,            -- preenchido quando confirma pagamento
  expires_at TIMESTAMPTZ,              -- 90 dias após purchased_at
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_extra_credits_user_status ON extra_credits(user_id, status);
CREATE INDEX idx_extra_credits_expires ON extra_credits(expires_at) WHERE status = 'active';
```

### 2.5 `whatsapp_instances`

Instância Evolution ativa do usuário. Sempre 1 por usuário no MVP.

```sql
CREATE TYPE whatsapp_status AS ENUM (
  'disconnected', 'qr_pending', 'connecting', 'connected', 'banned', 'error'
);

CREATE TABLE whatsapp_instances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
  evolution_instance_name TEXT NOT NULL UNIQUE,
  phone_number TEXT,                   -- preenchido após conectar
  status whatsapp_status NOT NULL DEFAULT 'disconnected',
  last_connected_at TIMESTAMPTZ,
  last_disconnected_at TIMESTAMPTZ,
  welcome_sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_whatsapp_instances_status ON whatsapp_instances(status);
```

### 2.6 `paused_chats`

Conversas individuais em que o cliente usou `/pausar`.

```sql
CREATE TABLE paused_chats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  chat_jid TEXT NOT NULL,              -- formato Evolution: 5511999999999@s.whatsapp.net
  paused_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, chat_jid)
);

CREATE INDEX idx_paused_chats_user ON paused_chats(user_id);
```

### 2.7 `transcriptions`

Log de cada transcrição realizada. Importante: **não armazenar o texto da transcrição** (LGPD). Apenas metadados.

```sql
CREATE TYPE transcription_status AS ENUM (
  'success', 'failed', 'rejected_too_long', 'rejected_no_credits'
);

CREATE TYPE transcription_provider AS ENUM (
  'groq', 'openai'
);

CREATE TABLE transcriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  whatsapp_instance_id UUID REFERENCES whatsapp_instances(id) ON DELETE SET NULL,
  audio_duration_seconds INTEGER NOT NULL,
  minutes_charged INTEGER NOT NULL,    -- arredondado pra cima
  status transcription_status NOT NULL,
  provider transcription_provider,
  failed_reason TEXT,
  evolution_message_id TEXT,
  processing_time_ms INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_transcriptions_user_created ON transcriptions(user_id, created_at DESC);
CREATE INDEX idx_transcriptions_status ON transcriptions(status);
```

### 2.8 `payment_events`

Log de eventos Asaas recebidos via webhook. Importante para auditoria e debug.

```sql
CREATE TABLE payment_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  asaas_event_type TEXT NOT NULL,
  asaas_payment_id TEXT,
  asaas_subscription_id TEXT,
  payload JSONB NOT NULL,
  processed_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_payment_events_user ON payment_events(user_id);
CREATE INDEX idx_payment_events_type ON payment_events(asaas_event_type);
CREATE INDEX idx_payment_events_payment ON payment_events(asaas_payment_id);
```

### 2.9 `low_credit_notifications`

Controla envio do aviso "seus créditos acabaram" — máximo 1x/dia por usuário.

```sql
CREATE TABLE low_credit_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  sent_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, sent_at::DATE)       -- 1 por dia, por usuário
);

CREATE INDEX idx_low_credit_user_date ON low_credit_notifications(user_id, sent_at DESC);
```

## 3. Row Level Security (RLS)

RLS **habilitada em todas as tabelas**. Service role do backend faz bypass; o frontend sempre passa por RLS.

```sql
-- Helper: identificar user_id do JWT atual
-- (Supabase fornece auth.uid() nativo)

-- profiles: usuário só vê o próprio
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY profiles_select_own ON profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY profiles_update_own ON profiles FOR UPDATE USING (auth.uid() = id);

-- plans: leitura pública (vão na landing)
ALTER TABLE plans ENABLE ROW LEVEL SECURITY;
CREATE POLICY plans_select_public ON plans FOR SELECT USING (true);

-- subscriptions: usuário só vê a própria
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY subscriptions_select_own ON subscriptions FOR SELECT USING (auth.uid() = user_id);

-- extra_credits: usuário só vê os próprios
ALTER TABLE extra_credits ENABLE ROW LEVEL SECURITY;
CREATE POLICY extra_credits_select_own ON extra_credits FOR SELECT USING (auth.uid() = user_id);

-- whatsapp_instances: usuário só vê a própria
ALTER TABLE whatsapp_instances ENABLE ROW LEVEL SECURITY;
CREATE POLICY whatsapp_instances_select_own ON whatsapp_instances FOR SELECT USING (auth.uid() = user_id);

-- paused_chats: usuário gerencia os próprios (read + delete)
ALTER TABLE paused_chats ENABLE ROW LEVEL SECURITY;
CREATE POLICY paused_chats_select_own ON paused_chats FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY paused_chats_delete_own ON paused_chats FOR DELETE USING (auth.uid() = user_id);

-- transcriptions: usuário só vê as próprias (apenas leitura)
ALTER TABLE transcriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY transcriptions_select_own ON transcriptions FOR SELECT USING (auth.uid() = user_id);

-- payment_events: usuário NÃO acessa (só backend)
ALTER TABLE payment_events ENABLE ROW LEVEL SECURITY;
-- (sem policies = ninguém via anon key acessa)

-- low_credit_notifications: usuário NÃO acessa (só backend)
ALTER TABLE low_credit_notifications ENABLE ROW LEVEL SECURITY;
-- (sem policies)
```

## 4. Funções e triggers

### 4.1 ~~Auto-criar profile no signup~~ — **REMOVIDO**

> **Decisão posterior:** `auth.users` é compartilhado entre todos os produtos no mesmo projeto Supabase (multi-tenancy via schema). Disparar trigger que cria `voice.profiles` para qualquer signup criaria entradas para usuários de outros produtos que nunca usaram o voice.
>
> **Em vez disso:** `voice.profiles` é criado **sob demanda** pelo backend NestJS no primeiro acesso autenticado (Fase 4 — provavelmente em `UsersService.ensureProfile(userId, email)` chamado por guard ou interceptor antes de qualquer rota autenticada).

### 4.2 Atualizar `updated_at` automaticamente

```sql
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Aplicar nas tabelas relevantes
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_subscriptions_updated_at BEFORE UPDATE ON subscriptions FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_extra_credits_updated_at BEFORE UPDATE ON extra_credits FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_whatsapp_instances_updated_at BEFORE UPDATE ON whatsapp_instances FOR EACH ROW EXECUTE FUNCTION update_updated_at();
```

### 4.3 Função de consumo de crédito (atômica)

**Crítica.** Deve ser usada pelo TranscriptionWorker antes de enviar áudio para o Groq.

```sql
CREATE OR REPLACE FUNCTION consume_credits(
  p_user_id UUID,
  p_minutes INTEGER
) RETURNS TABLE (
  success BOOLEAN,
  remaining_monthly INTEGER,
  remaining_extras INTEGER
) AS $$
DECLARE
  v_subscription RECORD;
  v_plan RECORD;
  v_monthly_available INTEGER;
  v_to_charge_monthly INTEGER;
  v_to_charge_extras INTEGER;
  v_extra RECORD;
  v_remaining_extras INTEGER;
BEGIN
  -- Lock atômico
  SELECT s.*, p.monthly_minutes, p.fair_use_minutes INTO v_subscription
  FROM subscriptions s
  JOIN plans p ON s.plan_id = p.id
  WHERE s.user_id = p_user_id
    AND s.status IN ('active', 'trial')
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 0, 0;
    RETURN;
  END IF;

  v_monthly_available := v_subscription.monthly_minutes - v_subscription.minutes_used_this_period;
  IF v_monthly_available < 0 THEN v_monthly_available := 0; END IF;

  -- Verifica fair_use_minutes (caso Ilimitado)
  IF v_subscription.fair_use_minutes IS NOT NULL
     AND v_subscription.minutes_used_this_period + p_minutes > v_subscription.fair_use_minutes THEN
    RETURN QUERY SELECT false, v_monthly_available, 0;
    RETURN;
  END IF;

  -- Calcula divisão de cobrança
  v_to_charge_monthly := LEAST(p_minutes, v_monthly_available);
  v_to_charge_extras := p_minutes - v_to_charge_monthly;

  -- Consome do plano mensal
  IF v_to_charge_monthly > 0 THEN
    UPDATE subscriptions
    SET minutes_used_this_period = minutes_used_this_period + v_to_charge_monthly
    WHERE id = v_subscription.id;
  END IF;

  -- Se precisar consumir de extras
  IF v_to_charge_extras > 0 THEN
    -- Soma de extras ativos não-expirados
    SELECT COALESCE(SUM(minutes_remaining), 0) INTO v_remaining_extras
    FROM extra_credits
    WHERE user_id = p_user_id
      AND status = 'active'
      AND expires_at > NOW();

    IF v_remaining_extras < v_to_charge_extras THEN
      -- Reverte consumo mensal e retorna falha
      UPDATE subscriptions
      SET minutes_used_this_period = minutes_used_this_period - v_to_charge_monthly
      WHERE id = v_subscription.id;
      RETURN QUERY SELECT false, v_monthly_available, v_remaining_extras;
      RETURN;
    END IF;

    -- Consome FIFO (ordem de compra)
    FOR v_extra IN
      SELECT id, minutes_remaining
      FROM extra_credits
      WHERE user_id = p_user_id
        AND status = 'active'
        AND expires_at > NOW()
      ORDER BY purchased_at ASC
      FOR UPDATE
    LOOP
      IF v_to_charge_extras <= 0 THEN EXIT; END IF;

      IF v_extra.minutes_remaining >= v_to_charge_extras THEN
        UPDATE extra_credits
        SET minutes_remaining = minutes_remaining - v_to_charge_extras,
            status = CASE WHEN minutes_remaining - v_to_charge_extras = 0 THEN 'consumed' ELSE status END
        WHERE id = v_extra.id;
        v_to_charge_extras := 0;
      ELSE
        UPDATE extra_credits
        SET minutes_remaining = 0, status = 'consumed'
        WHERE id = v_extra.id;
        v_to_charge_extras := v_to_charge_extras - v_extra.minutes_remaining;
      END IF;
    END LOOP;
  END IF;

  -- Recalcula saldos finais
  SELECT COALESCE(SUM(minutes_remaining), 0) INTO v_remaining_extras
  FROM extra_credits
  WHERE user_id = p_user_id AND status = 'active' AND expires_at > NOW();

  RETURN QUERY SELECT
    true,
    v_subscription.monthly_minutes - (v_subscription.minutes_used_this_period + v_to_charge_monthly),
    v_remaining_extras;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
```

### 4.4 Cron de expiração de créditos

Worker que roda 1x/dia (cron NestJS), marca créditos vencidos como expirados.

```sql
-- Função chamada pelo worker
CREATE OR REPLACE FUNCTION expire_old_credits()
RETURNS INTEGER AS $$
DECLARE
  v_count INTEGER;
BEGIN
  UPDATE extra_credits
  SET status = 'expired'
  WHERE status = 'active' AND expires_at < NOW();

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
```

## 5. Diagrama de relacionamento

```
auth.users (Supabase)
    │
    │ 1:1
    ▼
profiles ──────────────────┐
    │                      │
    ├──< subscriptions     ├──< paused_chats
    │       │              │
    │       └─→ plans      ├──< transcriptions
    │                      │
    ├──< extra_credits     ├──< payment_events
    │                      │
    └──< whatsapp_instances└──< low_credit_notifications
```

## 6. Considerações de performance

- Índices em todas as FKs e colunas usadas em WHERE/ORDER BY frequentes
- `transcriptions` cresce rápido: considerar particionamento por mês se passar de 1M rows
- `payment_events` cresce rápido: idem
- Para MVP (5-10 clientes), volume é desprezível

## 7. Migrations

Toda mudança de schema vai por migration SQL versionada:

```
backend/supabase/migrations/
├── 20260524_001_initial_schema.sql
├── 20260524_002_plans_seed.sql
├── 20260524_003_rls_policies.sql
├── 20260524_004_triggers.sql
└── 20260524_005_consume_credits_function.sql
```

Ordem importa. Migrations são aplicadas via Supabase CLI ou direto no SQL editor durante desenvolvimento.

## 8. Referências cruzadas

- Escopo do produto: `product-spec.md`
- Arquitetura: `architecture.md`
- Contrato de API: `api-contract.md`
- Roteiro de execução: `execution-plan.md`
