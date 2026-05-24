-- =====================================================================
-- Migration 006 — voice.expire_old_credits (chamada por cron diário).
-- Marca extras com expires_at < NOW() como 'expired'. Retorna count.
-- =====================================================================

SET search_path TO voice, public;

CREATE OR REPLACE FUNCTION voice.expire_old_credits()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = voice, public, pg_catalog
AS $$
DECLARE
  v_count INTEGER;
BEGIN
  UPDATE voice.extra_credits
  SET status = 'expired'::voice.credit_status
  WHERE status = 'active'::voice.credit_status
    AND expires_at < NOW();

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION voice.expire_old_credits() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION voice.expire_old_credits() TO service_role;
