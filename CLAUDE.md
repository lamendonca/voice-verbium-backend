# CLAUDE.md — voice.verbium.com.br (backend)

Backend NestJS do primeiro sub-produto da **Verbium**: utilitário B2C que transcreve automaticamente áudios recebidos no WhatsApp do cliente.

## Antes de qualquer tarefa

1. Ler [`docs/framework.md`](./docs/framework.md) — framework universal Verbium (stack, LGPD, segurança, Git, modelos Claude, identidade visual)
2. Ler os 5 docs do produto em `docs/`:
   - [`product-spec.md`](./docs/product-spec.md) — escopo, regras de negócio, planos, comandos
   - [`architecture.md`](./docs/architecture.md) — stack, módulos, fluxos críticos
   - [`data-model.md`](./docs/data-model.md) — schema PostgreSQL + RLS + função `consume_credits`
   - [`api-contract.md`](./docs/api-contract.md) — REST `/v1/...` + webhooks
   - [`execution-plan.md`](./docs/execution-plan.md) — 12 fases com checkpoints humanos e modelos Claude por fase
3. Em conflito entre framework e doc de produto, **o doc do produto prevalece** (seção 1 do framework)

## Estado atual

Repositório recém-criado. Backend ainda não iniciado. Próximo passo: **Fase 1 — Bootstrap** do execution-plan.

## Princípios inegociáveis deste produto

- **Nunca transcrever áudios de grupo.** Não há comando, configuração ou flag que ative isso. LGPD + UX + simplicidade (product-spec seção 4.1).
- **Áudios processados em memória, nunca persistidos em disco** (LGPD).
- **Logs nunca registram conteúdo de transcrições, áudios ou mensagens** do usuário.
- **Service role do Supabase só no backend.** Nunca exposto no frontend.

## Estratégia de modelos Claude

Conforme `docs/execution-plan.md` seção 1 e `docs/framework.md` seção 2.3:

| Fase / tipo | Modelo |
|---|---|
| Bootstrap, schema, integrações documentadas, testes, deploy | Claude Sonnet 4.6 |
| **Fase 2.7** (função `consume_credits`), **Fase 6 inteira** (worker de transcrição), **Fase 8 inteira** (billing Asaas) | **Claude Opus 4.7** |

## Checkpoints humanos obrigatórios

Parar e pedir confirmação após:

- 🛑 Fase 1 (setup do projeto)
- 🛑 Fase 4 (banco e auth funcionando)
- 🛑 Fase 6 (transcrição ponta a ponta)
- 🛑 Fase 8 (Asaas integrado)
- 🛑 Antes do deploy em produção (Fase 11)

## Stack confirmada (não perguntar)

NestJS 10+ • TypeScript strict • Supabase (Postgres + Auth + Storage) • BullMQ + Redis • Evolution API (WhatsApp via Baileys) • Groq Whisper Turbo (primário) + OpenAI Whisper (fallback) • Asaas (pagamentos) • Caddy + Docker Compose em VPS Hetzner • Pino logging • Jest + Supertest. Sem ORM — Supabase JS SDK direto.

## Relação com o repo umbrella

Os 5 docs de planejamento foram copiados de `c:/www/verbium/produtos/voice/`. A cópia em `docs/` é agora a fonte de verdade. Mudanças aqui não voltam automaticamente para o repo umbrella.
