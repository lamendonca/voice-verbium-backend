-- =====================================================================
-- Migration 004 — Trigger update_updated_at em tabelas com updated_at.
-- handle_new_user NÃO é criado (auth.users compartilhado entre produtos).
-- Profile nasce sob demanda no primeiro acesso autenticado (Fase 4).
-- Idempotente: CREATE OR REPLACE + DROP TRIGGER IF EXISTS antes.
-- =====================================================================

SET search_path TO voice, public;

CREATE OR REPLACE FUNCTION voice.update_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = voice, public, pg_catalog
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- profiles
DROP TRIGGER IF EXISTS trg_profiles_updated_at ON voice.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON voice.profiles
  FOR EACH ROW EXECUTE FUNCTION voice.update_updated_at();

-- subscriptions
DROP TRIGGER IF EXISTS trg_subscriptions_updated_at ON voice.subscriptions;
CREATE TRIGGER trg_subscriptions_updated_at
  BEFORE UPDATE ON voice.subscriptions
  FOR EACH ROW EXECUTE FUNCTION voice.update_updated_at();

-- extra_credits
DROP TRIGGER IF EXISTS trg_extra_credits_updated_at ON voice.extra_credits;
CREATE TRIGGER trg_extra_credits_updated_at
  BEFORE UPDATE ON voice.extra_credits
  FOR EACH ROW EXECUTE FUNCTION voice.update_updated_at();

-- whatsapp_instances
DROP TRIGGER IF EXISTS trg_whatsapp_instances_updated_at ON voice.whatsapp_instances;
CREATE TRIGGER trg_whatsapp_instances_updated_at
  BEFORE UPDATE ON voice.whatsapp_instances
  FOR EACH ROW EXECUTE FUNCTION voice.update_updated_at();
