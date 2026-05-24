# voice.verbium.com.br — backend

Backend NestJS do primeiro sub-produto da **Verbium**: utilitário B2C que transcreve automaticamente áudios recebidos no WhatsApp do cliente.

> Stack, módulos e fluxos críticos estão em [`docs/architecture.md`](./docs/architecture.md). Antes de codificar, leia [`CLAUDE.md`](./CLAUDE.md) e os 5 documentos em `docs/`.

## Requisitos

- Node.js **20+**
- npm **10+**
- Docker + Docker Compose (para Redis e Evolution API em desenvolvimento — Fase 5+)
- Conta Supabase (banco, auth e storage)

## Setup local

```bash
git clone <repo>
cd voice-verbium-backend
cp .env.example .env        # preencher as variáveis
npm install
npm run start:dev
```

Servidor sobe em `http://localhost:3000`. Health check em `GET /v1/health`.

## Scripts npm

| Script | Descrição |
|---|---|
| `npm run start:dev` | Sobe API em watch mode (Pino pretty no stdout) |
| `npm run start:prod` | Roda build em produção (`node dist/main.js`) |
| `npm run build` | Compila TypeScript para `dist/` |
| `npm run lint` | ESLint com `--fix` |
| `npm run lint:check` | ESLint sem auto-fix (usado no CI) |
| `npm run format` | Prettier em `src/` e `tests/` |
| `npm test` | Jest unit |
| `npm run test:cov` | Cobertura de testes |
| `npm run test:e2e` | Jest e2e (Supertest) |

## Estrutura

```
src/
├── config/      # validação de env (Fase 3)
├── modules/     # módulos NestJS de negócio
├── workers/     # workers BullMQ
├── shared/      # clientes compartilhados (Supabase, Redis, queue names)
└── common/      # decorators, guards, interceptors
tests/
├── unit/        # lógica sem I/O
├── e2e/         # endpoints completos via Supertest
└── fixtures/    # mocks reutilizáveis
supabase/
└── migrations/  # SQL versionado, sequencial
```

## Documentação

Toda decisão de produto e técnica está em `docs/`:

- [`framework.md`](./docs/framework.md) — framework universal Verbium
- [`product-spec.md`](./docs/product-spec.md) — escopo, planos, comandos
- [`architecture.md`](./docs/architecture.md) — stack, módulos, fluxos
- [`data-model.md`](./docs/data-model.md) — schema Postgres + RLS
- [`api-contract.md`](./docs/api-contract.md) — endpoints REST e webhooks
- [`execution-plan.md`](./docs/execution-plan.md) — fases de implementação

## Convenções

- TypeScript **strict**
- Commits **conventional** em português (`feat:`, `fix:`, `chore:`, ...)
- Branches `feat/<slug>` em kebab-case
- PR para `main` via merge squash
- Pre-commit roda lint-staged automaticamente

## Princípios inegociáveis

- **Nunca transcrever áudios de grupo** (LGPD + UX)
- **Áudios em memória, nunca em disco**
- **Logs nunca registram conteúdo** de transcrições ou mensagens
- **Service role Supabase só no backend**
