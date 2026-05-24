-- =====================================================================
-- Migration 002 — Seed dos 4 planos (data-model.md §2.2)
-- Idempotente: ON CONFLICT (code) DO NOTHING.
-- =====================================================================

SET search_path TO voice, public;

INSERT INTO voice.plans (code, name, price_brl_cents, monthly_minutes, fair_use_minutes, allows_extras, is_active)
VALUES
  ('free',      'Free Trial', 0,    30,   30,   false, true),
  ('pessoal',   'Pessoal',    1900, 300,  NULL, true,  true),
  ('pro',       'Pro',        3900, 1200, NULL, true,  true),
  ('ilimitado', 'Ilimitado',  7900, 5000, 5000, false, true)
ON CONFLICT (code) DO NOTHING;
