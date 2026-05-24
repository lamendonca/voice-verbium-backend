-- =====================================================================
-- Migration 005 — voice.consume_credits (CRÍTICA, financeira, atômica)
-- Replica fielmente data-model.md §4.3.
-- Diferenças vs. doc:
--   * Schema explícito `voice.`
--   * SECURITY DEFINER + search_path fixo (hardening contra search_path attack)
--   * Guard: p_minutes <= 0 retorna sucesso vazio sem efeito colateral
--   * SELECT explícito (sem s.*) para evitar ambiguidade entre s.id e p.id
-- =====================================================================

SET search_path TO voice, public;

CREATE OR REPLACE FUNCTION voice.consume_credits(
  p_user_id UUID,
  p_minutes INTEGER
) RETURNS TABLE (
  success BOOLEAN,
  remaining_monthly INTEGER,
  remaining_extras INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = voice, public, pg_catalog
AS $$
DECLARE
  v_sub_id UUID;
  v_minutes_used INTEGER;
  v_monthly_minutes INTEGER;
  v_fair_use_minutes INTEGER;
  v_monthly_available INTEGER;
  v_to_charge_monthly INTEGER;
  v_to_charge_extras INTEGER;
  v_extra RECORD;
  v_remaining_extras INTEGER;
BEGIN
  -- Guard: p_minutes <= 0 é noop bem-sucedido (não cobra nada).
  -- Quem chama (worker de transcrição) já filtra áudios < 5s antes.
  IF p_minutes IS NULL OR p_minutes <= 0 THEN
    RETURN QUERY SELECT true, 0, 0;
    RETURN;
  END IF;

  -- Lock atômico na assinatura ativa.
  SELECT
    s.id,
    s.minutes_used_this_period,
    p.monthly_minutes,
    p.fair_use_minutes
  INTO
    v_sub_id,
    v_minutes_used,
    v_monthly_minutes,
    v_fair_use_minutes
  FROM voice.subscriptions s
  JOIN voice.plans p ON s.plan_id = p.id
  WHERE s.user_id = p_user_id
    AND s.status IN ('active', 'trial')
  FOR UPDATE OF s;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 0, 0;
    RETURN;
  END IF;

  v_monthly_available := GREATEST(v_monthly_minutes - v_minutes_used, 0);

  -- Fair use: planos com teto duro (free, ilimitado) bloqueiam acima.
  IF v_fair_use_minutes IS NOT NULL
     AND v_minutes_used + p_minutes > v_fair_use_minutes THEN
    RETURN QUERY SELECT false, v_monthly_available, 0;
    RETURN;
  END IF;

  -- Divisão entre saldo mensal e extras.
  v_to_charge_monthly := LEAST(p_minutes, v_monthly_available);
  v_to_charge_extras := p_minutes - v_to_charge_monthly;

  -- Consome do mensal.
  IF v_to_charge_monthly > 0 THEN
    UPDATE voice.subscriptions
    SET minutes_used_this_period = minutes_used_this_period + v_to_charge_monthly
    WHERE id = v_sub_id;
  END IF;

  -- Consome de extras (FIFO), se necessário.
  IF v_to_charge_extras > 0 THEN
    SELECT COALESCE(SUM(minutes_remaining), 0)
    INTO v_remaining_extras
    FROM voice.extra_credits
    WHERE user_id = p_user_id
      AND status = 'active'
      AND expires_at > NOW();

    -- Saldo insuficiente: reverte o consumo mensal e aborta.
    IF v_remaining_extras < v_to_charge_extras THEN
      IF v_to_charge_monthly > 0 THEN
        UPDATE voice.subscriptions
        SET minutes_used_this_period = minutes_used_this_period - v_to_charge_monthly
        WHERE id = v_sub_id;
      END IF;
      RETURN QUERY SELECT false, v_monthly_available, v_remaining_extras;
      RETURN;
    END IF;

    -- Consome FIFO até zerar v_to_charge_extras.
    FOR v_extra IN
      SELECT id, minutes_remaining
      FROM voice.extra_credits
      WHERE user_id = p_user_id
        AND status = 'active'
        AND expires_at > NOW()
      ORDER BY purchased_at ASC
      FOR UPDATE
    LOOP
      EXIT WHEN v_to_charge_extras <= 0;

      IF v_extra.minutes_remaining >= v_to_charge_extras THEN
        UPDATE voice.extra_credits
        SET
          minutes_remaining = minutes_remaining - v_to_charge_extras,
          status = CASE
            WHEN minutes_remaining - v_to_charge_extras = 0 THEN 'consumed'::voice.credit_status
            ELSE status
          END
        WHERE id = v_extra.id;
        v_to_charge_extras := 0;
      ELSE
        UPDATE voice.extra_credits
        SET minutes_remaining = 0, status = 'consumed'::voice.credit_status
        WHERE id = v_extra.id;
        v_to_charge_extras := v_to_charge_extras - v_extra.minutes_remaining;
      END IF;
    END LOOP;
  END IF;

  -- Saldo final consolidado.
  SELECT COALESCE(SUM(minutes_remaining), 0)
  INTO v_remaining_extras
  FROM voice.extra_credits
  WHERE user_id = p_user_id
    AND status = 'active'
    AND expires_at > NOW();

  RETURN QUERY SELECT
    true,
    GREATEST(v_monthly_minutes - (v_minutes_used + v_to_charge_monthly), 0),
    v_remaining_extras;
END;
$$;

-- Função roda com privilégios do dono (SECURITY DEFINER).
-- Em produção, o dono é o postgres (Supabase) — service_role já pode invocar.
-- Anon não deve invocar diretamente; consumo de crédito é fluxo só do backend.
REVOKE ALL ON FUNCTION voice.consume_credits(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION voice.consume_credits(UUID, INTEGER) TO service_role;
