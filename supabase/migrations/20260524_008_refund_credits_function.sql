CREATE SCHEMA IF NOT EXISTS voice;
SET search_path TO voice, public;

CREATE OR REPLACE FUNCTION refund_credits(
  p_user_id UUID,
  p_minutes INTEGER
) RETURNS VOID AS $$
DECLARE
  v_subscription RECORD;
  v_to_refund_monthly INTEGER;
  v_to_refund_extras INTEGER;
  v_extra RECORD;
BEGIN
  -- Lock the subscription row
  SELECT s.*, p.monthly_minutes INTO v_subscription
  FROM voice.subscriptions s
  JOIN voice.plans p ON s.plan_id = p.id
  WHERE s.user_id = p_user_id
    AND s.status IN ('active', 'trial')
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- Extras that were consumed (status = 'consumed'), refund LIFO (most recent purchase first)
  v_to_refund_extras := 0;
  v_to_refund_monthly := 0;

  -- Determine how much can be returned to monthly (don't exceed what was used)
  v_to_refund_monthly := LEAST(p_minutes, v_subscription.minutes_used_this_period);
  v_to_refund_extras := p_minutes - v_to_refund_monthly;

  -- Refund monthly minutes
  IF v_to_refund_monthly > 0 THEN
    UPDATE voice.subscriptions
    SET minutes_used_this_period = minutes_used_this_period - v_to_refund_monthly
    WHERE id = v_subscription.id;
  END IF;

  -- Refund extras LIFO: restore most recently purchased consumed extras first
  IF v_to_refund_extras > 0 THEN
    FOR v_extra IN
      SELECT id, minutes_total
      FROM voice.extra_credits
      WHERE user_id = p_user_id
        AND status = 'consumed'
        AND expires_at > NOW()
      ORDER BY purchased_at DESC
      FOR UPDATE
    LOOP
      EXIT WHEN v_to_refund_extras <= 0;

      UPDATE voice.extra_credits
      SET minutes_remaining = LEAST(minutes_total, v_to_refund_extras),
          status = 'active'
      WHERE id = v_extra.id;

      v_to_refund_extras := v_to_refund_extras - LEAST(v_extra.minutes_total, v_to_refund_extras);
    END LOOP;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
