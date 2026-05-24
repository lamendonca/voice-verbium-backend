# Execution Plan — voice.verbium.com.br

> Roteiro autônomo para Claude Code construir o backend.
> Modo: autônomo com poucos checkpoints (confiança alta).
> Versão: 1.0 (MVP)
>
> **Framework:** segue [framework.md](./framework.md). Convenções de código, Git, modelos Claude, diretivas IA e decisões recorrentes já estão lá. Este documento foca nas fases de execução específicas do voice.verbium.

---

## 0. Como usar este documento

Este arquivo é destinado a um agente de codificação autônomo (Claude Code).

**Antes de começar qualquer fase, o agente DEVE ler:**
1. `./framework.md` — convenções universais, stack, modelos Claude, diretivas
2. `product-spec.md` — escopo, regras de negócio
3. `architecture.md` — stack e decisões técnicas específicas
4. `data-model.md` — schema completo
5. `api-contract.md` — contrato com o frontend

**Regras gerais de execução estão no `./framework.md`** (seções 14 e 15). Este documento apenas crava a sequência de fases.

## 1. Estratégia de modelos Claude

| Categoria | Modelo | Aplicação |
|---|---|---|
| Simples e média complexidade | **Claude Sonnet 4.6** | Setup, schema, módulos base, integrações documentadas, testes, CI/CD, docs |
| Alta complexidade | **Claude Opus 4.7** | Integração Asaas, lógica de créditos, worker de transcrição, refactor em bloqueio |

**Regra de escalonamento:**
- Se Sonnet 4.6 falhar 2x consecutivas na mesma tarefa, escalar para Opus 4.7
- Para qualquer tarefa marcada como **[OPUS]**, usar Opus 4.7 desde o início
- Nunca usar Haiku no build

Cada tarefa abaixo está marcada com o modelo recomendado.

## 2. Política de checkpoints humanos

O agente pode trabalhar autônomo entre as fases, **mas DEVE parar e pedir confirmação** nos seguintes pontos:

- 🛑 **CHECKPOINT 1:** após Fase 1 (setup do projeto)
- 🛑 **CHECKPOINT 2:** após Fase 4 (banco e auth funcionando)
- 🛑 **CHECKPOINT 3:** após Fase 6 (Evolution + transcrição funcionando ponta a ponta)
- 🛑 **CHECKPOINT 4:** após Fase 8 (Asaas integrado e testado)
- 🛑 **CHECKPOINT 5:** antes do deploy em produção (Fase 11)

Em qualquer checkpoint, o agente apresenta:
- O que foi entregue (lista resumida)
- O que foi testado (resultado)
- Decisões não-óbvias que tomou
- Próxima fase planejada

## 3. Parar e perguntar (Stop Conditions)

O agente DEVE parar e perguntar (não decidir sozinho) quando:

- Houver ambiguidade entre dois documentos de spec
- Uma integração externa retornar erro persistente após 3 tentativas
- Estiver para escrever código que viole princípio de produto (ex: lógica para grupos)
- O custo estimado da próxima tarefa em modelo Opus passar de $5
- Precisar criar uma estrutura nova que não estava prevista nos docs

## 4. Fases

---

### Fase 1: Bootstrap do projeto

**Objetivo:** repositório criado, estrutura de pastas montada, dependências instaladas, lint e formatador funcionando.

**Modelo:** Sonnet 4.6

**Tarefas:**

1.1. Criar repositório git em `voice-verbium-backend`
1.2. Inicializar projeto NestJS via `npx @nestjs/cli new`
1.3. Configurar `tsconfig.json` com `strict: true`
1.4. Adicionar dependências:
   - Runtime: `@supabase/supabase-js`, `bullmq`, `ioredis`, `axios`, `axios-retry`, `pino`, `nestjs-pino`, `class-validator`, `class-transformer`
   - Dev: `@types/node`, `eslint`, `prettier`, `husky`, `lint-staged`
1.5. Criar estrutura de pastas conforme `architecture.md` seção 3
1.6. Configurar ESLint + Prettier com convenções padrão
1.7. Configurar Husky para rodar lint no pre-commit
1.8. Criar `.env.example` com todas as variáveis listadas em `architecture.md` seção 6
1.9. Criar `README.md` inicial com instruções de setup local
1.10. Configurar Pino como logger global do NestJS

**Critério de aceitação:**
- `npm run build` passa sem erros
- `npm run lint` passa
- `npm run start:dev` sobe sem erros (mesmo sem env real)
- Estrutura de pastas espelha o documento de arquitetura

🛑 **CHECKPOINT 1**

---

### Fase 2: Schema do banco

**Objetivo:** banco Supabase configurado com todas as tabelas, RLS, triggers e funções.

**Modelo:** Sonnet 4.6

**Tarefas:**

2.1. Criar projeto Supabase via dashboard (manual pelo dev humano — anotar URL e keys)
2.2. Criar pasta `supabase/migrations/`
2.3. Criar migration `20260524_001_initial_schema.sql` com todas as tabelas de `data-model.md` seção 2
2.4. Criar migration `20260524_002_plans_seed.sql` com seed dos planos
2.5. Criar migration `20260524_003_rls_policies.sql` com todas as policies da seção 3 de `data-model.md`
2.6. Criar migration `20260524_004_triggers.sql` com triggers de `updated_at`. **Não criar `handle_new_user`** — `voice.profiles` é criado sob demanda pelo backend na Fase 4 (ver `CLAUDE.md` → Decisões arquiteturais e `data-model.md` §4.1).
2.7. **[OPUS]** Criar migration `20260524_005_consume_credits_function.sql` com função `consume_credits` exatamente como descrita em `data-model.md` seção 4.3
2.8. Criar migration `20260524_006_expire_credits_function.sql` com `expire_old_credits`
2.9. Aplicar todas as migrations no Supabase
2.10. Criar script `npm run db:test` que executa queries de smoke test:
   - Cria user de teste via auth
   - Confirma profile criado automaticamente
   - Insere subscription manualmente
   - Chama `consume_credits` com diferentes cenários
   - Verifica RLS bloqueando acesso cruzado

**Critério de aceitação:**
- Todas as migrations rodaram sem erro
- Smoke test passa em 4 cenários: consumo normal, consumo de extras, sem créditos, fair use
- RLS bloqueia user A de ver dados do user B
- Plans seedados corretamente

---

### Fase 3: Configuração de ambiente e validação

**Objetivo:** validação automática de env, cliente Supabase, cliente Redis funcionando.

**Modelo:** Sonnet 4.6

**Tarefas:**

3.1. Criar `src/config/env.schema.ts` com class usando `class-validator` validando todas as variáveis de `.env`
3.2. Criar `src/config/env.validation.ts` que carrega e valida no boot, falhando rápido se algo estiver errado
3.3. Criar `src/shared/supabase.client.ts` com cliente Supabase usando `service_role` key
3.4. Criar `src/shared/redis.client.ts` configurando BullMQ + ioredis
3.5. Criar `src/shared/queue.constants.ts` com nomes de filas:
   - `QUEUE_TRANSCRIPTION`
   - `QUEUE_WELCOME_MESSAGE`
   - `QUEUE_LOW_CREDIT_NOTIFICATION`
3.6. Criar `src/common/errors/` com exceções customizadas:
   - `InsufficientCreditsException`
   - `WhatsappNotConnectedException`
   - `InvalidPaymentException`
   - `PlanNotFoundException`

**Critério de aceitação:**
- App falha no boot com mensagem clara se faltar env obrigatória
- Conexão com Supabase testável via método `ping()`
- Conexão com Redis testável via método `ping()`

---

### Fase 4: Auth e módulo de usuários

**Objetivo:** validação de JWT Supabase + endpoints de profile (`/v1/me`).

**Modelo:** Sonnet 4.6

**Tarefas:**

4.1. Criar `src/modules/auth/jwt.guard.ts` que:
   - Lê header `Authorization: Bearer <token>`
   - Valida JWT contra `SUPABASE_JWT_SECRET`
   - Injeta `userId` no request
4.2. Criar `src/common/decorators/current-user.decorator.ts` para extrair `userId`
4.3. Criar `src/modules/users/users.module.ts`
4.4. Criar `src/modules/users/users.service.ts` com:
   - `getProfile(userId)`
   - `updateProfile(userId, dto)`
   - `deleteAccount(userId)` (hard delete via cascade)
4.5. Criar `src/modules/users/users.controller.ts` com endpoints:
   - `GET /v1/me`
   - `PATCH /v1/me`
   - `DELETE /v1/me`
4.6. Criar DTOs com validação:
   - `UpdateProfileDto` (full_name opcional, phone opcional com regex)
4.7. Testes unitários do service (mockando Supabase)
4.8. Teste e2e dos 3 endpoints

**Critério de aceitação:**
- Endpoints retornam 401 sem token
- Endpoints retornam dados corretos com token válido
- `DELETE /v1/me` realmente apaga dados em cascata
- Testes passam

🛑 **CHECKPOINT 2**

---

### Fase 5: Módulo WhatsApp e integração Evolution

**Objetivo:** conectar/desconectar instância Evolution, expor QR code, receber webhooks.

**Modelo:** Sonnet 4.6 (mas tarefas marcadas com [OPUS] usam Opus 4.7)

**Pré-requisito:** Evolution API rodando localmente via Docker Compose (Fase 11.1 antecipada se necessário, ou ambiente de dev separado).

**Tarefas:**

5.1. Criar `src/modules/whatsapp/evolution.client.ts` — cliente HTTP para Evolution:
   - `createInstance(instanceName)`
   - `getQrCode(instanceName)`
   - `getConnectionStatus(instanceName)`
   - `deleteInstance(instanceName)`
   - `sendMessage(instanceName, jid, text, quotedMessageId?)`
   - `downloadMedia(instanceName, mediaUrl)` — retorna Buffer
5.2. Criar `src/modules/whatsapp/whatsapp.service.ts`:
   - `connect(userId)` → cria instância + retorna QR
   - `disconnect(userId)` → deleta instância
   - `getStatus(userId)` → consulta status atual
   - `markConnected(userId, phoneNumber)` → chamado pelo webhook
   - `markDisconnected(userId)` → chamado pelo webhook
5.3. Criar `src/modules/whatsapp/whatsapp.controller.ts`:
   - `GET /v1/whatsapp/status`
   - `POST /v1/whatsapp/connect`
   - `POST /v1/whatsapp/disconnect`
5.4. Criar `src/modules/webhooks/evolution-webhook.controller.ts`:
   - `POST /v1/webhooks/evolution`
   - Valida secret no header
   - Filtra rapidamente eventos relevantes (`messages.upsert`, `connection.update`)
   - Enfileira em BullMQ
5.5. Criar `src/modules/whatsapp/welcome-message.worker.ts`:
   - Triggered quando status muda para `connected` E `welcome_sent_at` é NULL
   - Envia mensagem de boas-vindas exata do `product-spec.md` seção 7
   - Marca `welcome_sent_at`

**Critério de aceitação:**
- Connect retorna QR code base64 válido
- Após scan manual, status atualiza para `connected`
- Mensagem de boas-vindas é enviada 1x apenas
- Disconnect deleta instância e atualiza status
- Webhook do Evolution responde em < 200ms (sem processamento síncrono)

---

### Fase 6: Worker de transcrição (caminho crítico)

**Objetivo:** receber áudio do webhook, transcrever e devolver na conversa. **É o coração do produto.**

**Modelo:** **[OPUS]** — Opus 4.7 do início ao fim desta fase

**Tarefas:**

6.1. Criar `src/modules/transcription/groq.client.ts`:
   - `transcribe(audioBuffer, language='pt')` → texto + metadata
   - Modelo: `whisper-large-v3-turbo`
   - Timeout: 30s
   - Retry: 2x com backoff em caso de erro 5xx
   - Falha em 429 → propaga para fallback
6.2. Criar `src/modules/transcription/openai.client.ts`:
   - `transcribe(audioBuffer, language='pt')`
   - Modelo: `whisper-1`
   - Fallback do Groq
6.3. Criar `src/modules/transcription/transcription.service.ts`:
   - `transcribeWithFallback(audioBuffer)` → tenta Groq, cai em OpenAI se 429
   - Retorna provider usado para log
6.4. Criar `src/workers/transcription.worker.ts` — processa jobs da fila `transcription`:
   
   **Lógica completa:**
   ```
   1. Buscar evento da fila
   2. Verificar se é grupo → se sim, descarta (não deveria chegar aqui, mas guard)
   3. Verificar se é fromMe → se sim, descarta
   4. Verificar se é comando (/pausar, /ativar, /menu, /ajuda)
      - Se sim: roteia para CommandHandler e descarta
   5. Verificar paused_chats para esse user + chat_jid
      - Se pausado: descarta
   6. Calcular minutos a cobrar (ceil(seconds / 60))
   7. Se audio_duration > 1800s (30min): registra rejected_too_long, avisa cliente, descarta
   8. Chamar consume_credits(user_id, minutes)
      - Se success=false: avisa cliente (low_credit_notifications, 1x/dia) e descarta
   9. Baixar áudio via Evolution
   10. Chamar transcribeWithFallback
   11. Se sucesso:
       - Enviar transcrição via Evolution como mensagem nova com quote-reply
       - Salvar transcription com status=success
   12. Se falha:
       - Reverter consumo de crédito (chamar refund_credits — implementar)
       - Salvar transcription com status=failed
       - NÃO avisar cliente para não criar ruído (apenas log)
   ```

6.5. Criar `src/modules/transcription/command-handler.service.ts`:
   - `/pausar` em conversa individual → insere em paused_chats, confirma com "✓ Transcrição pausada nesta conversa"
   - `/ativar` em conversa individual → remove de paused_chats, confirma com "✓ Transcrição reativada"
   - `/menu` ou `/ajuda` no privado do cliente (chat_jid == próprio número) → envia lista de comandos
   - Em grupos → ignora silenciosamente

6.6. Criar função `refund_credits` no Supabase (migration nova):
   ```sql
   CREATE OR REPLACE FUNCTION refund_credits(p_user_id UUID, p_minutes INTEGER)
   RETURNS VOID AS $$
   -- Reverte o consumo, prioritariamente nos extras (LIFO da ordem de consumo)
   ```
   
   Implementação detalhada fica a cargo do agente.

6.7. Criar fila de baixa prioridade `QUEUE_LOW_CREDIT_NOTIFICATION` com worker que:
   - Verifica se já houve notificação hoje (low_credit_notifications)
   - Se não: envia mensagem ao próprio cliente
   - Registra na tabela

6.8. Testes unitários para:
   - CommandHandler (todos os comandos em contextos certos e errados)
   - Lógica de cálculo de minutos
   - Detecção de grupo via chat_jid (`@g.us`)

**Critério de aceitação:**
- Áudio enviado para o número de teste é transcrito e respondido em < 15s
- Áudio em grupo é ignorado (verificar logs)
- `/pausar` em conversa individual funciona
- Áudio em conversa pausada é ignorado
- Áudio sem créditos: cliente recebe aviso e crédito não é consumido
- Áudio > 30min é rejeitado
- Falha do Groq → OpenAI assume

🛑 **CHECKPOINT 3**

---

### Fase 7: Módulo de planos

**Objetivo:** endpoint público de planos.

**Modelo:** Sonnet 4.6

**Tarefas:**

7.1. Criar `src/modules/plans/plans.service.ts` com `listActivePlans()`
7.2. Criar `src/modules/plans/plans.controller.ts` com `GET /v1/plans`
7.3. Teste e2e

**Critério de aceitação:**
- Endpoint retorna planos do seed
- Não exige auth
- Retorna apenas `is_active = true`

---

### Fase 8: Billing — Asaas e gestão de créditos

**Objetivo:** assinatura recorrente + compra avulsa + webhook + ativação de créditos.

**Modelo:** **[OPUS]** — Opus 4.7 do início ao fim desta fase

**Tarefas:**

8.1. Criar `src/modules/billing/asaas.client.ts`:
   - `createCustomer(profile)` → retorna asaas_customer_id
   - `createSubscription(customerId, planValue, billingType)` → cria assinatura
   - `createPayment(customerId, value, externalReference)` → cobrança avulsa
   - `cancelSubscription(subscriptionId)`
   - `getPayment(paymentId)`
8.2. Criar `src/modules/billing/billing.service.ts`:
   - `getBillingStatus(userId)` → dados consolidados
   - `subscribe(userId, planCode, paymentMethod)`
     - Garante customer no Asaas (lazy)
     - Cria subscription no Asaas
     - Cria registro local `subscriptions` com status `trial` se for free, ou aguardando confirmação
     - Retorna dados do payment (QR code ou link)
   - `cancelSubscription(userId)` → cancela no Asaas + atualiza local
   - `purchaseExtraCredits(userId, packageCode, paymentMethod)`
     - Cria payment no Asaas com `externalReference = uuid_do_credit_local`
     - Cria registro `extra_credits` com status `pending`
     - Retorna dados do payment
   - `activateSubscriptionPayment(paymentEvent)` → chamado pelo webhook
   - `activateExtraCreditsPayment(paymentEvent)` → chamado pelo webhook
8.3. Criar `src/modules/billing/billing.controller.ts`:
   - `GET /v1/billing/status`
   - `POST /v1/billing/subscribe`
   - `POST /v1/billing/cancel`
   - `POST /v1/billing/extra-credits/purchase`
8.4. Criar `src/modules/webhooks/asaas-webhook.controller.ts`:
   - `POST /v1/webhooks/asaas`
   - Valida secret
   - Salva em `payment_events` (auditoria sempre)
   - Roteia conforme tipo de evento
   - **Idempotente:** se o mesmo evento chegar 2x, segundo é noop
8.5. Definir mapeamento de pacotes:
   ```
   PACKAGES = {
     mini:    { minutes: 100, price_brl_cents: 900 },
     medio:   { minutes: 250, price_brl_cents: 1900 },
     grande:  { minutes: 600, price_brl_cents: 3900 }
   }
   ```
8.6. Lógica de **expiração de créditos** 90 dias:
   - Ao ativar pagamento, definir `expires_at = purchased_at + INTERVAL '90 days'`
8.7. Testes:
   - Unit: cálculo de valores, validação de planos
   - E2e: fluxo completo simulando webhook do Asaas (mock)

**Critério de aceitação:**
- Subscribe gera assinatura e payment válidos
- Webhook PAYMENT_CONFIRMED ativa assinatura
- Webhook PAYMENT_CONFIRMED de cobrança avulsa ativa créditos com expiração correta
- Webhook duplicado é idempotente
- Cancel mantém acesso até `current_period_end`

🛑 **CHECKPOINT 4**

---

### Fase 9: Conversas pausadas + Histórico + Dashboard agregado

**Objetivo:** endpoints restantes do dashboard.

**Modelo:** Sonnet 4.6

**Tarefas:**

9.1. `src/modules/paused-chats/`:
   - `GET /v1/paused-chats`
   - `DELETE /v1/paused-chats/:id`
9.2. `src/modules/transcriptions/`:
   - `GET /v1/transcriptions` com paginação por cursor
9.3. `src/modules/dashboard/`:
   - `GET /v1/dashboard/summary` (agregador)
   - Otimizar: 1 query agregada por dado quando possível
9.4. Testes e2e

**Critério de aceitação:**
- Dashboard summary retorna em < 500ms para usuário com dados
- Pagination de transcriptions funciona com 100+ registros

---

### Fase 10: Cron de expiração de créditos

**Objetivo:** worker que expira créditos vencidos diariamente.

**Modelo:** Sonnet 4.6

**Tarefas:**

10.1. Adicionar `@nestjs/schedule`
10.2. Criar `src/workers/credit-expiration.worker.ts`:
   - Roda 1x/dia às 03:00
   - Chama função `expire_old_credits` no Supabase
   - Loga quantos foram expirados
10.3. Teste manual triggando endpoint admin temporário

**Critério de aceitação:**
- Worker dispara no horário
- Credits com `expires_at < NOW()` ficam `expired`

---

### Fase 11: Deploy em produção

**Objetivo:** produto rodando em https://api.voice.verbium.com.br

**Modelo:** Sonnet 4.6

**Pré-requisito do dev humano:** VPS Hetzner CPX31 provisionada, domínio apontado.

**Tarefas:**

11.1. Criar `docker-compose.yml` na raiz do repo com serviços:
   - `api` (NestJS, build local)
   - `redis`
   - `evolution` (image oficial)
   - `postgres-evolution` (banco do Evolution)
   - `caddy` (reverse proxy + HTTPS automático)
11.2. Criar `Caddyfile`:
   - `api.voice.verbium.com.br` → `api:3000`
   - `evolution.voice.verbium.com.br` → `evolution:8080` (protegido por basic auth)
11.3. Criar `Dockerfile` multi-stage do backend
11.4. Criar GitHub Action para CI:
   - Lint + test em PR
   - Build de imagem em merge para main
11.5. Criar GitHub Action para CD (manual):
   - SSH na VPS
   - Pull do código
   - `docker compose up -d --build`
11.6. Documentar deploy em `README.md`
11.7. Configurar backup diário do banco do Evolution (cron na VPS)
11.8. Configurar Asaas webhook URL apontando para produção
11.9. Configurar Evolution webhook URL apontando para produção

🛑 **CHECKPOINT 5** — não fazer deploy real até confirmação humana

**Critério de aceitação:**
- `https://api.voice.verbium.com.br/v1/plans` retorna planos
- HTTPS automático funcionando via Caddy
- Logs acessíveis via `docker logs`
- Backup do banco Evolution rodando

---

### Fase 12: Documentação final e handoff

**Objetivo:** repositório auto-explicativo para o futuro.

**Modelo:** Sonnet 4.6

**Tarefas:**

12.1. README com:
   - Setup local
   - Variáveis de ambiente
   - Comandos disponíveis (`dev`, `build`, `test`, `db:migrate`)
   - Arquitetura resumida com link para `docs/architecture.md`
12.2. `CONTRIBUTING.md` com convenções de commit, padrão de PR, política de testes
12.3. `docs/runbook.md` com playbook para incidentes comuns:
   - Cliente reporta que não está transcrevendo
   - WhatsApp banido
   - Asaas webhook não chegou
   - Redis travado
   - Como fazer hotfix
12.4. Lista de TODOs aceitos para v2 em `docs/v2-roadmap.md`

**Critério de aceitação:**
- Novo dev consegue rodar local seguindo apenas o README
- Runbook cobre os 5 cenários listados

---

## 5. Resumo das fases

| Fase | Nome | Modelo | Checkpoint |
|---|---|---|---|
| 1 | Bootstrap | Sonnet | 🛑 |
| 2 | Schema do banco | Sonnet (Opus na função consume_credits) | — |
| 3 | Config e validação de env | Sonnet | — |
| 4 | Auth e users | Sonnet | 🛑 |
| 5 | WhatsApp + Evolution | Sonnet | — |
| 6 | **Worker de transcrição** | **Opus** | 🛑 |
| 7 | Planos | Sonnet | — |
| 8 | **Billing (Asaas + créditos)** | **Opus** | 🛑 |
| 9 | Paused chats + histórico + dashboard | Sonnet | — |
| 10 | Cron de expiração | Sonnet | — |
| 11 | Deploy | Sonnet | 🛑 |
| 12 | Docs finais | Sonnet | — |

## 6. Estimativa de tempo

| Fase | Esforço estimado (com IA codificando) |
|---|---|
| 1 | 1-2h |
| 2 | 2-3h |
| 3 | 1-2h |
| 4 | 2-3h |
| 5 | 4-6h |
| 6 | **6-10h** (coração do produto) |
| 7 | 30min |
| 8 | **6-10h** (financeiro é crítico) |
| 9 | 3-4h |
| 10 | 1h |
| 11 | 3-5h |
| 12 | 2h |

**Total estimado:** 32-49 horas de trabalho da IA + supervisão humana. Em ritmo de 4-6h/dia, **2-3 semanas calendário**.

## 7. Referências cruzadas

- Escopo do produto: `product-spec.md`
- Arquitetura: `architecture.md`
- Modelo de dados: `data-model.md`
- Contrato de API: `api-contract.md`
