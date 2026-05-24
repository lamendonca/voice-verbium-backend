-- =====================================================================
-- Migration 003 — Row Level Security (data-model.md §3)
-- RLS habilitada em TODAS as tabelas. Service role do backend bypassa.
-- Frontend (anon key) só vê o que `auth.uid() = user_id`.
-- payment_events e low_credit_notifications: sem policies = só backend.
-- Idempotente (DROP POLICY IF EXISTS antes de CREATE).
-- =====================================================================

SET search_path TO voice, public;

-- ---- profiles --------------------------------------------------------
ALTER TABLE voice.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profiles_select_own ON voice.profiles;
CREATE POLICY profiles_select_own
  ON voice.profiles FOR SELECT
  USING (auth.uid() = id);

DROP POLICY IF EXISTS profiles_update_own ON voice.profiles;
CREATE POLICY profiles_update_own
  ON voice.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- ---- plans (leitura pública para a landing) --------------------------
ALTER TABLE voice.plans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS plans_select_public ON voice.plans;
CREATE POLICY plans_select_public
  ON voice.plans FOR SELECT
  USING (true);

-- ---- subscriptions ---------------------------------------------------
ALTER TABLE voice.subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS subscriptions_select_own ON voice.subscriptions;
CREATE POLICY subscriptions_select_own
  ON voice.subscriptions FOR SELECT
  USING (auth.uid() = user_id);

-- ---- extra_credits ---------------------------------------------------
ALTER TABLE voice.extra_credits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS extra_credits_select_own ON voice.extra_credits;
CREATE POLICY extra_credits_select_own
  ON voice.extra_credits FOR SELECT
  USING (auth.uid() = user_id);

-- ---- whatsapp_instances ---------------------------------------------
ALTER TABLE voice.whatsapp_instances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS whatsapp_instances_select_own ON voice.whatsapp_instances;
CREATE POLICY whatsapp_instances_select_own
  ON voice.whatsapp_instances FOR SELECT
  USING (auth.uid() = user_id);

-- ---- paused_chats (gerencia próprias: SELECT + DELETE) --------------
ALTER TABLE voice.paused_chats ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS paused_chats_select_own ON voice.paused_chats;
CREATE POLICY paused_chats_select_own
  ON voice.paused_chats FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS paused_chats_delete_own ON voice.paused_chats;
CREATE POLICY paused_chats_delete_own
  ON voice.paused_chats FOR DELETE
  USING (auth.uid() = user_id);

-- ---- transcriptions (read-only ao usuário) --------------------------
ALTER TABLE voice.transcriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS transcriptions_select_own ON voice.transcriptions;
CREATE POLICY transcriptions_select_own
  ON voice.transcriptions FOR SELECT
  USING (auth.uid() = user_id);

-- ---- payment_events (sem policies — só backend via service_role) ----
ALTER TABLE voice.payment_events ENABLE ROW LEVEL SECURITY;

-- ---- low_credit_notifications (sem policies — só backend) -----------
ALTER TABLE voice.low_credit_notifications ENABLE ROW LEVEL SECURITY;
