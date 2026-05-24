-- =====================================================================
-- Migration 007 — GRANTs explícitos no schema voice por role.
-- Necessário porque o Supabase só faz GRANTs automáticos quando o schema
-- entra em "Exposed schemas" via painel. Fazer aqui garante consistência.
-- Princípio: menor privilégio. RLS continua sendo a defesa principal.
-- =====================================================================

-- USAGE: todos os roles que podem acessar via API precisam disso.
GRANT USAGE ON SCHEMA voice TO anon, authenticated, service_role;

-- service_role: acesso total (backend NestJS bypassa RLS).
GRANT ALL ON ALL TABLES IN SCHEMA voice TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA voice TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA voice TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA voice GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA voice GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA voice GRANT EXECUTE ON FUNCTIONS TO service_role;

-- anon: leitura pública apenas em plans (landing exibe planos sem login).
GRANT SELECT ON voice.plans TO anon;

-- authenticated: leitura nas tabelas cobertas por policies SELECT.
-- profiles também UPDATE (cobertura via policy update_own).
-- paused_chats também DELETE (cobertura via policy delete_own).
-- Tabelas administrativas (payment_events, low_credit_notifications): zero acesso.
GRANT SELECT, UPDATE ON voice.profiles TO authenticated;
GRANT SELECT ON voice.plans TO authenticated;
GRANT SELECT ON voice.subscriptions TO authenticated;
GRANT SELECT ON voice.extra_credits TO authenticated;
GRANT SELECT ON voice.whatsapp_instances TO authenticated;
GRANT SELECT, DELETE ON voice.paused_chats TO authenticated;
GRANT SELECT ON voice.transcriptions TO authenticated;
