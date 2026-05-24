# Architecture — voice.verbium.com.br

> Decisões técnicas e estrutura do sistema.
> Referência primária para Claude Code no backend.
> Versão: 1.0 (MVP)
>
> **Framework:** segue [framework.md](./framework.md). Stack, convenções de código, padrões de segurança, logging e Git já estão definidos lá. Este documento foca em decisões específicas do voice.verbium.

---

## 1. Visão geral

Sistema composto por:

- **Frontend** (Lovable): landing + dashboard do cliente
- **Backend** (NestJS): API REST + workers de processamento
- **Evolution API** (auto-hospedada): camada de WhatsApp via Baileys
- **Supabase** (managed): banco PostgreSQL + auth + storage
- **Groq + OpenAI** (managed): transcrição
- **Asaas** (managed): pagamentos
- **Redis** (auto-hospedado): fila BullMQ

```
┌─────────────┐      ┌──────────────┐
│   Lovable   │─────▶│   Supabase   │
│  (Next/CSR) │      │  Auth + DB   │
└─────────────┘      └──────────────┘
       │                    ▲
       │                    │
       ▼                    │
┌─────────────────────────────────────┐
│         NestJS Backend              │
│  ┌──────────┐  ┌──────────────┐    │
│  │ REST API │  │ BullMQ Worker│    │
│  └──────────┘  └──────────────┘    │
└─────────────────────────────────────┘
   │      │             │
   ▼      ▼             ▼
┌─────┐ ┌─────┐  ┌──────────────┐
│Asaas│ │Evol.│  │ Groq Whisper │
└─────┘ │ API │  │ (+ OpenAI)   │
        └─────┘  └──────────────┘
```

## 2. Stack técnica

### 2.1 Backend
- **Linguagem:** TypeScript (strict mode)
- **Framework:** NestJS 10+
- **Fila:** BullMQ + Redis
- **Validação:** class-validator + class-transformer
- **HTTP client:** axios (com retry via axios-retry)
- **Logging:** Pino (estruturado JSON)
- **Testes:** Jest (unit) + Supertest (e2e)
- **ORM:** Supabase JS SDK (não usar Prisma — duplicaria fonte de verdade)

### 2.2 Frontend (gerado pelo Lovable)
- **Framework:** React 18 + Vite
- **Estilo:** Tailwind CSS
- **Auth:** Supabase Auth SDK direto
- **Estado:** Zustand ou Context API (sem Redux)
- **Componentes:** shadcn/ui

### 2.3 Infraestrutura
- **VPS:** Hetzner CPX31 (4 vCPU, 8GB RAM, ~R$ 80/mês)
- **Sistema:** Ubuntu 22.04 LTS
- **Orquestração:** Docker Compose (não Kubernetes — overkill para MVP)
- **Reverse proxy:** Caddy (HTTPS automático)
- **Frontend hosting:** Vercel (free tier inicial)

### 2.4 Serviços externos
- **Supabase:** banco + auth + storage (free tier inicial)
- **Groq Cloud:** transcrição primária ($0.04/h, Whisper Large v3 Turbo)
- **OpenAI:** transcrição de fallback ($0.006/min, Whisper)
- **Asaas:** pagamentos (PIX recorrente + cartão + boleto)

## 3. Estrutura de módulos do backend

```
src/
├── app.module.ts
├── main.ts
├── config/
│   ├── env.validation.ts
│   └── env.schema.ts
├── modules/
│   ├── auth/                  # Validação de JWT Supabase
│   ├── users/                 # CRUD de usuário + perfil
│   ├── billing/               # Asaas + planos + créditos
│   ├── whatsapp/              # Conexão Evolution + envio de mensagens
│   ├── transcription/         # Worker principal (Groq + OpenAI)
│   ├── webhooks/              # Receivers (Evolution, Asaas)
│   └── dashboard/             # Endpoints agregados para o front
├── workers/
│   ├── transcription.worker.ts
│   ├── credit-expiration.worker.ts  # Cron diário
│   └── welcome-message.worker.ts
├── shared/
│   ├── supabase.client.ts
│   ├── redis.client.ts
│   ├── queue.constants.ts
│   └── errors/
└── common/
    ├── decorators/
    ├── guards/
    └── interceptors/
```

## 4. Fluxos críticos

### 4.1 Fluxo de transcrição (caminho principal do produto)

```
[Evolution recebe áudio]
        │
        ▼
[POST /webhooks/evolution]  ← webhook receiver
        │
        ▼
[Filtros rápidos]
   ├─ É grupo? → DESCARTA
   ├─ É áudio enviado pelo próprio cliente? → DESCARTA
   ├─ Conversa pausada? → DESCARTA
   ├─ É comando (/pausar, /ativar, /menu)? → roteia para CommandHandler
   └─ É áudio individual recebido? → segue
        │
        ▼
[Enfileira job em 'transcription-queue']
        │
        ▼
[TranscriptionWorker pega job]
   ├─ Verifica saldo de créditos (atomic)
   ├─ Se zero: enfileira aviso (1x/dia) e termina
   ├─ Baixa áudio via Evolution
   ├─ Calcula duração
   ├─ Se > 30min: rejeita, avisa cliente
   ├─ Tenta Groq Whisper Turbo
   │   └─ Se 429 ou erro: tenta OpenAI Whisper
   ├─ Recebe transcrição
   ├─ Consome crédito (transação atômica)
   ├─ Envia transcrição via Evolution (quote-reply)
   └─ Registra log de uso
```

### 4.2 Fluxo de cobrança recorrente

```
[Cliente escolhe plano no dashboard]
        │
        ▼
[POST /billing/subscribe]
        │
        ▼
[Backend cria assinatura no Asaas]
        │
        ▼
[Cliente paga via PIX ou cartão]
        │
        ▼
[Asaas envia webhook PAYMENT_CONFIRMED]
        │
        ▼
[POST /webhooks/asaas]
        │
        ▼
[Backend ativa plano, reseta minutos mensais]
        │
        ▼
[Frontend reflete novo status via Supabase Realtime]
```

### 4.3 Fluxo de conexão WhatsApp

```
[Cliente clica "Conectar WhatsApp" no dashboard]
        │
        ▼
[POST /whatsapp/connect]
        │
        ▼
[Backend cria instância na Evolution API]
        │
        ▼
[Backend retorna QR code base64]
        │
        ▼
[Frontend exibe QR code]
        │
        ▼
[Cliente escaneia no celular]
        │
        ▼
[Evolution envia webhook CONNECTION_UPDATE]
        │
        ▼
[Backend marca conexão como ativa]
        │
        ▼
[WelcomeMessageWorker envia mensagem de boas-vindas]
```

## 5. Decisões técnicas justificadas

### 5.1 Por que NestJS e não Express ou Fastify puro
- Estrutura modular força organização desde dia 1
- Dependency injection facilita testes
- Decorators tornam código legível e autodocumentado
- Ecosystem completo (Bull, Schedule, Config, etc.)
- Padrão de mercado para backends TS — facilita contratar dev depois

### 5.2 Por que BullMQ e não processamento síncrono
- Webhook precisa responder em < 5s (timeout do Evolution)
- Transcrição pode levar 3-10s (Groq) ou mais (fallback OpenAI)
- Permite retry automático em caso de falha
- Permite controlar concorrência (não saturar Groq)

### 5.3 Por que Supabase JS SDK e não Prisma/TypeORM
- Evita duplicação de schema (Lovable também usa Supabase)
- RLS protege dados no nível do banco (defense in depth)
- Realtime nativo para o dashboard

### 5.4 Por que Evolution API e não Baileys direto
- Evolution já resolveu: persistência de auth state, reconexão, QR code lifecycle, webhook padronizado, múltiplas instâncias
- Reescrever isso custaria 3-4 semanas no MVP
- Evolution é open-source, auto-hospedada — sem dependência de SaaS de terceiro

### 5.5 Por que Groq Whisper Turbo como primário
- Custo: $0.04/h vs $0.36/h do OpenAI (9x mais barato)
- Velocidade: 216x real-time
- Qualidade: comparável ao Whisper Large v3 padrão

### 5.6 Por que OpenAI como fallback e não Deepgram
- Mesma família de modelo (Whisper)
- Comportamento previsível em caso de queda do Groq
- API quase idêntica, troca de provider trivial

### 5.7 Por que Asaas e não Stripe
- PIX recorrente nativo (raríssimo no Brasil)
- Suporte em português
- Sem mensalidade fixa
- Ticket B2C baixo: PIX é fundamental

## 6. Configuração de ambiente

Variáveis obrigatórias (validar no boot com `class-validator`):

```env
# Node
NODE_ENV=production
PORT=3000

# Supabase
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_ANON_KEY=
SUPABASE_JWT_SECRET=

# Redis
REDIS_HOST=redis
REDIS_PORT=6379

# Evolution API
EVOLUTION_API_URL=http://evolution:8080
EVOLUTION_API_KEY=
EVOLUTION_WEBHOOK_SECRET=

# Groq
GROQ_API_KEY=

# OpenAI (fallback)
OPENAI_API_KEY=

# Asaas
ASAAS_API_KEY=
ASAAS_WEBHOOK_SECRET=
ASAAS_ENV=production

# App
APP_PUBLIC_URL=https://voice.verbium.com.br
API_PUBLIC_URL=https://api.voice.verbium.com.br
```

## 7. Deploy em produção

### 7.1 Docker Compose (na VPS)

Serviços rodando em paralelo:

- **caddy** — reverse proxy + HTTPS
- **api** — NestJS (backend + worker no mesmo processo no MVP)
- **redis** — fila
- **evolution** — Evolution API
- **postgres-evolution** — banco interno do Evolution

> Supabase é managed, não roda na VPS.

### 7.2 Domínios

- `voice.verbium.com.br` → Vercel (frontend Lovable)
- `api.voice.verbium.com.br` → Caddy → NestJS
- `evolution.voice.verbium.com.br` → Caddy → Evolution (acesso restrito por IP/auth)

### 7.3 Backups

- **Supabase:** backup automático diário (incluso no plano)
- **Evolution PostgreSQL:** dump diário via cron, sincronizar com bucket S3-compatível
- **Auth state das sessões WhatsApp:** persistido em volume Docker, incluído no backup do Postgres

## 8. Observabilidade

### 8.1 Logs
- Pino estruturado em JSON
- Stdout do container coletado por systemd journal
- Para MVP: leitura via `docker logs` é suficiente
- v2: enviar para Better Stack ou Axiom

### 8.2 Métricas críticas para monitorar
- Taxa de sucesso de transcrição (Groq vs OpenAI vs erro)
- Latência média (webhook → reply enviado)
- Fila BullMQ: tamanho, taxa de processamento, falhas
- Conexões WhatsApp ativas vs desconectadas
- Custo Groq diário

### 8.3 Alertas (v2)
MVP usa logs manualmente. Em v2, configurar:
- Fila BullMQ acima de 100 jobs pendentes
- Taxa de erro de transcrição acima de 5%
- WhatsApp de qualquer cliente desconectado por mais de 30min

## 9. Segurança

- Toda rota autenticada valida JWT Supabase via guard
- Webhooks (Evolution e Asaas) validam **secret no header**
- Rate limit por IP em endpoints públicos (login, signup): 10 req/min
- Logs **não** registram conteúdo de áudios nem transcrições (LGPD)
- Áudios baixados são processados em memória, nunca persistidos em disco
- Senhas: bcrypt via Supabase Auth (não rolar próprio)
- Service role key do Supabase: **só no backend**, nunca no frontend

## 10. LGPD — pontos críticos para o código

- Áudios são processados em memória e descartados após transcrição
- Transcrições são armazenadas no Supabase com RLS por usuário
- Cliente pode solicitar exclusão completa via dashboard (rota `DELETE /users/me`)
- Termo de uso atribui responsabilidade do consentimento dos contatos ao cliente
- Política de privacidade lista todos os processadores (Groq, OpenAI, Asaas, Supabase)

## 11. Referências cruzadas

- Escopo do produto: `product-spec.md`
- Modelo de dados completo: `data-model.md`
- Contrato de API: `api-contract.md`
- Roteiro de execução: `execution-plan.md`
