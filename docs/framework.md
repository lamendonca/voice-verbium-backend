# Framework de Desenvolvimento — Verbium

Padrões aplicáveis a **todos os projetos da Verbium**: produtos próprios da marca (voice, futuros SaaS) e projetos de consultoria entregues a clientes externos.

**Prioridade:** em caso de conflito, o `CLAUDE.md` do projeto específico prevalece sobre este arquivo.

**Versão:** 1.0 — maio/2026

---

## 1. Filosofia

### Princípios inegociáveis

| Princípio | Descrição prática |
|---|---|
| **ROI > tecnologia** | Toda decisão técnica responde primeiro à pergunta: isso ajuda o cliente a ganhar/economizar dinheiro? Stack sofisticada que não entrega resultado é desperdício. |
| **MVP > perfeição** | Lançar feio e funcionando vence ficar polindo. Validar com cliente real antes de otimizar. |
| **LGPD by default** | Dados pessoais são minimizados, retidos só o necessário, deletáveis sob solicitação. Não é item opcional. |
| **Simples funciona** | Não introduzir abstração sem necessidade comprovada. Três linhas repetidas são melhores que uma abstração prematura. |
| **Previsível > esperto** | Código legível por dev júnior, não por arquiteto sênior. IA codificadora também prefere padrões previsíveis. |
| **Segurança by default** | Toda decisão parte do menor privilégio e da menor exposição. |
| **Auditável** | Operações críticas (pagamentos, exclusões, alterações sensíveis) geram log rastreável. |
| **IA-friendly** | Código e docs estruturados para que Claude/IA possa entender rápido e seguir convenções. |

### Diferença entre produto próprio e consultoria

| Aspecto | Produto próprio Verbium | Consultoria a cliente externo |
|---|---|---|
| Stack | Stack padrão Verbium (obrigatória, ver seção 2) | Stack pode variar; documentar decisão no `CLAUDE.md` do projeto |
| Marca visual | Identidade Verbium (seção 12) | Marca do cliente |
| Documentação | 5 docs obrigatórios + `CLAUDE.md` | `CLAUDE.md` + product-spec mínimo; resto a critério |
| Repositório | GitHub Verbium (org `verbium`) | Repositório do cliente ou Verbium até entrega |
| LGPD | Baseline universal obrigatório (seção 6) | Baseline universal + adaptação ao cliente |

---

## 2. Stack padrão

Stack obrigatória para **produtos próprios Verbium**. Para consultoria, ver tabela na seção 1.

### 2.1 Camada por camada

| Camada | Tecnologia | Justificativa |
|---|---|---|
| **Linguagem backend** | TypeScript 5+ (strict) | Mesma linguagem do front, ecosystem maduro, IA codifica com qualidade alta |
| **Framework backend** | NestJS 10+ | Modular, DI nativa, padrão claro para IA seguir |
| **Linguagem frontend** | TypeScript + React 18+ | Coerência com backend |
| **Build/dev frontend** | Vite | Padrão moderno, compatível com Lovable |
| **Estilo CSS** | Tailwind CSS + shadcn/ui | Velocidade + componentes prontos auditáveis |
| **Banco de dados** | PostgreSQL via Supabase | Auth + DB + Storage + Realtime + RLS num só serviço |
| **Auth** | Supabase Auth (JWT) | Nunca rolar próprio. Sempre. |
| **Fila/jobs** | BullMQ + Redis | Padrão de mercado Node |
| **Pagamento Brasil** | Asaas | PIX recorrente, suporte PT |
| **Pagamento internacional** | Stripe | Quando expandir além do Brasil |
| **Builder de UI** | Lovable | Para landing e dashboards de SaaS B2C |
| **Logging** | Pino (JSON estruturado) | Padrão de mercado |
| **HTTP client** | axios + axios-retry | Retry built-in |
| **Validação** | class-validator + class-transformer | Integração nativa NestJS |
| **ORM** | **Nenhum** — Supabase JS SDK direto | RLS no banco como defesa, evita duplicar schema |
| **Testes** | Jest (unit) + Supertest (e2e) | Padrão NestJS |
| **Containers** | Docker + Docker Compose | Sem Kubernetes no MVP |
| **Reverse proxy** | Caddy | HTTPS automático |
| **Hosting frontend** | Vercel | Free tier real |
| **Hosting backend** | VPS Hetzner CPX31 (ou superior) | Custo baixo, controle total |
| **Versionamento** | Git + GitHub | Org `verbium` |
| **CI/CD** | GitHub Actions | Integra com tudo |
| **Lint/format** | ESLint + Prettier + Husky | Pre-commit obrigatório |
| **Tipos em runtime** | zod (quando necessário) | Para validar payloads externos |

### 2.2 Quando desviar da stack

Desvio é permitido **se documentado e justificado** no `CLAUDE.md` do projeto. Casos típicos:

| Cenário | Stack alternativa aprovada |
|---|---|
| Automação interna pesada com bibliotecas Python (ML, scraping) | Python 3.12 + FastAPI |
| Cliente exige stack específica (consultoria) | Stack do cliente |
| Landing estática simples | HTML + Tailwind via CDN (sem build) |
| Protótipo descartável em 1 dia | n8n + Make |

**Nunca desviar para:** Vue, Angular, Svelte (sem motivo forte), MongoDB (sem motivo forte), Mongoose, Sequelize, Prisma com Supabase.

### 2.3 Estratégia de modelos Claude

| Categoria da tarefa | Modelo | Aplicação |
|---|---|---|
| Simples e média complexidade | **Claude Sonnet 4.6** | Setup, schema, módulos base, integrações documentadas, testes, CI/CD, docs |
| Alta complexidade | **Claude Opus 4.7** | Lógica financeira, transacional, workers críticos, refactor em bloqueio |
| Runtime do produto (se usar IA) | **Haiku 4.5** | Classificação de comandos, intent routing, tarefas atômicas em produção |

**Regra de escalonamento:**
- Se Sonnet 4.6 falhar 2x consecutivas na mesma tarefa, escalar para Opus 4.7
- Nunca usar Haiku no build
- Justificar mudança no commit ou PR

---

## 3. Estrutura de projeto

### 3.1 Layout obrigatório

```
<projeto>/
├── CLAUDE.md                    # contexto do projeto para a IA
├── .env                         # secrets locais — gitignored SEMPRE
├── .env.example                 # template sem valores reais — commitado
├── docker-compose.yml
├── Dockerfile
├── package.json
├── tsconfig.json
├── README.md
├── .github/
│   └── workflows/
│       └── ci.yml
├── docs/
│   ├── product-spec.md          # o que é, para quem, regras de negócio
│   ├── architecture.md          # stack, módulos, decisões técnicas
│   ├── data-model.md            # schema completo do banco
│   ├── api-contract.md          # contrato REST front ↔ back
│   ├── execution-plan.md        # roteiro para IA construir (modo autônomo)
│   └── runbook.md               # playbook de incidentes (criado após v1)
├── supabase/
│   └── migrations/
│       ├── 20260524_001_initial_schema.sql
│       └── 20260524_NNN_descricao.sql
├── src/
│   ├── modules/                 # módulos NestJS de negócio
│   ├── workers/                 # workers BullMQ
│   ├── shared/                  # código compartilhado entre módulos
│   ├── common/                  # decorators, guards, interceptors
│   └── config/                  # validação de env, schemas
└── tests/
    ├── unit/
    ├── e2e/
    └── fixtures/
```

### 3.2 Regras estruturais

- Pastas em **kebab-case** (`src/modules/extra-credits`)
- Arquivos em **kebab-case** (`billing.service.ts`)
- Classes em **PascalCase**
- Funções/variáveis em **camelCase**
- Constantes em **SCREAMING_SNAKE_CASE**
- Migrations numeradas sequencialmente, **nunca pular número**
- `src/shared/` é o **único** lugar para código compartilhado entre módulos
- `src/common/` para decorators, guards, interceptors do NestJS

### 3.3 Documentação obrigatória por projeto

Todo projeto **produto próprio** tem os 5 documentos em `docs/`:

| Doc | Função |
|---|---|
| `product-spec.md` | O que é o produto, jornada do usuário, regras de negócio, planos |
| `architecture.md` | Stack, módulos, fluxos, decisões e justificativas |
| `data-model.md` | Schema completo: tabelas, RLS, índices, triggers, funções |
| `api-contract.md` | Endpoints REST, payloads, autenticação |
| `execution-plan.md` | Roteiro de fases para IA construir, checkpoints, modelos a usar |

Projeto de **consultoria** tem no mínimo:

| Doc | Função |
|---|---|
| `CLAUDE.md` | Contexto para a IA |
| `product-spec.md` | O que vai ser entregue ao cliente |

---

## 4. Variáveis de ambiente

### 4.1 Regras obrigatórias

1. **Toda credencial e config sensível vive exclusivamente no `.env`** — nunca hardcoded, nunca em código, nunca em log
2. **`.env` é sempre gitignored** — verificar antes do primeiro commit
3. **`.env.example` é sempre commitado** — com todas as chaves nomeadas, sem valores reais
4. **Carregamento via NestJS ConfigModule** com validação no boot
5. **Boot deve falhar imediatamente** se variável obrigatória faltar ou for inválida

### 4.2 Convenções de nomenclatura

- SCREAMING_SNAKE_CASE
- Prefixo por origem/subsistema:

```env
# Banco e serviços
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_ANON_KEY=
SUPABASE_JWT_SECRET=

REDIS_HOST=
REDIS_PORT=

# Integrações externas (sempre prefixo do serviço)
GROQ_API_KEY=
OPENAI_API_KEY=
ASAAS_API_KEY=
ASAAS_WEBHOOK_SECRET=
ASAAS_ENV=

# Aplicação
APP_PUBLIC_URL=
API_PUBLIC_URL=
NODE_ENV=                    # development | production
PORT=
LOG_LEVEL=                   # debug | info | warn | error
```

### 4.3 Variáveis proibidas em log

Filtrar automaticamente no logger: `*_PASSWORD`, `*_SECRET`, `*_TOKEN`, `*_KEY`, `*_API_KEY`, qualquer header `Authorization`.

---

## 5. Banco de dados (Supabase / PostgreSQL)

### 5.1 Princípios

- **Sem ORM.** Supabase JS SDK direto. RLS no banco como camada de defesa.
- **Schema sempre versionado por migration SQL.** Numeração sequencial, nunca pular número.
- **Soft delete por padrão.** Campo `deleted_at TIMESTAMPTZ` ou `status` enum.
- **Hard delete apenas para LGPD** (exclusão de conta por solicitação do usuário).
- **Timestamps obrigatórios** em toda tabela: `created_at` e `updated_at`.
- **UUIDs como PK.** Preferir `uuid_generate_v7()` quando suportado (ordenável), `gen_random_uuid()` como fallback.

### 5.2 Convenções SQL

```sql
-- Naming: snake_case, tabelas no plural
CREATE TABLE transcriptions (...)
CREATE TABLE extra_credits (...)

-- PK sempre UUID
id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

-- FK com cascade explícito
user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,

-- Timestamps obrigatórios
created_at TIMESTAMPTZ DEFAULT NOW(),
updated_at TIMESTAMPTZ DEFAULT NOW(),

-- Money em centavos (INTEGER), nunca float
price_brl_cents INTEGER NOT NULL,

-- Soft delete
deleted_at TIMESTAMPTZ,         -- preferido
-- ou
status entity_status NOT NULL,   -- quando há múltiplos estados

-- Índices: prefixo idx_, unique: unique_idx_
CREATE INDEX idx_transcriptions_user_created ON transcriptions(user_id, created_at DESC);
CREATE UNIQUE INDEX unique_idx_subscription_per_user ON subscriptions(user_id) WHERE status = 'active';
```

### 5.3 Row Level Security (RLS)

- **RLS habilitada em TODAS as tabelas** com dados de usuário
- Service role do backend faz bypass; frontend sempre passa por RLS
- Policy padrão: usuário só vê o que é dele (`auth.uid() = user_id`)
- Tabelas de log/auditoria: sem policies de SELECT (só backend acessa)

### 5.4 Migrations

- Arquivo: `supabase/migrations/YYYYMMDD_NNN_descricao.sql`
- Sempre **idempotente**: usar `IF NOT EXISTS`, `IF EXISTS`, `CREATE OR REPLACE`
- Nunca dropar coluna sem migration de preservação antes
- Migrations testadas em projeto Supabase de dev antes de prod

---

## 6. LGPD — baseline universal obrigatório

Todo projeto Verbium que processa dados pessoais segue este baseline. Projetos com risco elevado (saúde, financeiro pesado, menores) ganham addendum próprio.

### 6.1 Princípios

| Princípio | Implementação prática |
|---|---|
| **Minimização** | Coletar apenas o que é estritamente necessário. CPF, RG, endereço completo só se for usado. |
| **Retenção limitada** | Definir tempo de retenção por tipo de dado. Documentar em `docs/data-retention.md` se houver. |
| **Acesso restrito** | RLS em todas as tabelas. Logs sem PII. Equipe sem acesso direto ao DB de produção. |
| **Direito ao esquecimento** | Endpoint `DELETE /v1/me` em todo produto que tem cadastro. Hard delete em cascata. |
| **Transparência** | Política de privacidade pública listando todos os processadores externos. |
| **Consentimento informado** | Termo de uso aceito explicitamente no cadastro. Não usar dark patterns. |

### 6.2 O que NUNCA fazer

- Logar conteúdo de mensagens, áudios, transcrições, e-mails ou qualquer comunicação do usuário
- Armazenar áudio/vídeo do usuário em disco persistente quando o produto é "processar e devolver" (manter só em memória)
- Compartilhar dados entre projetos Verbium sem consentimento renovado
- Usar dados de produção em ambiente de dev
- Persistir senhas em qualquer lugar (sempre via Supabase Auth bcrypt)
- Enviar dados de cliente PJ para colaborador sem NDA assinado

### 6.3 Documentos LGPD obrigatórios por produto que aceita cadastro

1. **Política de Privacidade pública** — lista todos os processadores externos (Supabase, OpenAI, Groq, Asaas, etc.)
2. **Termo de Uso** — define responsabilidade do cliente, limitação de responsabilidade da Verbium
3. **Política interna de retenção** — quanto tempo cada tipo de dado fica armazenado

Para o **primeiro produto com cadastro** (voice.verbium): contratar advogado para revisar os 3 documentos. Custo estimado R$ 1.000-2.000. Reutilizar templates nos próximos produtos.

### 6.4 Quando ativar addendum por projeto

Criar `docs/lgpd-addendum.md` no projeto quando:

- Processa dados de saúde
- Processa dados de menores de idade
- Processa dados financeiros sensíveis (extratos, declarações)
- Compartilha dados com mais de 3 processadores externos
- Cliente é regulado (banco, plano de saúde, governo)

---

## 7. Segurança baseline

Todo projeto Verbium aplica este baseline antes de ir para produção.

### 7.1 Checklist obrigatório

```
✅ .env gitignored + .env.example commitado
✅ Validação de env no boot (falha rápida se faltar)
✅ Senhas via Supabase Auth (nunca rolar próprio)
✅ Queries parametrizadas — sem string concatenation
✅ Sem credenciais em logs (filtro automático)
✅ CORS restrito (lista explícita, nunca "*")
✅ Webhooks com secret no header (validação obrigatória)
✅ Comparação de secrets via timing-safe equal (crypto.timingSafeEqual no Node)
✅ Container roda como user não-root (USER 1000)
✅ Container com cap_drop: [ALL]
✅ TLS em produção (Caddy/Traefik com HTTPS automático)
✅ Rate limit em endpoints públicos (login, signup, webhooks)
✅ Dependências sem CVE crítico (npm audit no CI)
```

### 7.2 Auth e tokens

- **Sempre Supabase Auth** para usuários finais (JWT)
- **Bearer token** para webhooks e integrações server-to-server
- **Token mínimo:** 32 bytes hex (`crypto.randomBytes(32).toString('hex')`)
- **Comparação:** sempre timing-safe (`crypto.timingSafeEqual`)
- **Service role key** do Supabase: **só no backend**, nunca no frontend

### 7.3 Containers em produção

```yaml
services:
  app:
    cap_drop: [ALL]
    security_opt: [no-new-privileges:true]
    read_only: true
    tmpfs: [/tmp]
    user: "1000:1000"
    env_file: .env
    restart: unless-stopped
    logging:
      driver: json-file
      options:
        max-size: "100m"
        max-file: "5"
```

### 7.4 Checklist pré-deploy

- [ ] `.env` populado e ausente do repo
- [ ] `NODE_ENV=production` configurado
- [ ] TLS ativo via Caddy/Vercel
- [ ] Rate limiting nos endpoints públicos
- [ ] Container como user não-root
- [ ] `npm audit` sem vulnerabilidades críticas
- [ ] Backup automático configurado
- [ ] Logs estruturados sendo coletados
- [ ] Webhooks com secret validado

---

## 8. Logging e observabilidade

### 8.1 Formato padrão

Pino emitindo JSON estruturado para stdout. Docker captura via driver json-file.

```json
{
  "level": "info",
  "time": "2026-05-23T14:30:00.000Z",
  "service": "voice-verbium-api",
  "event": "transcription_completed",
  "correlation_id": "a3f7b2c1",
  "user_id": "uuid",
  "duration_ms": 1240,
  "provider": "groq"
}
```

### 8.2 Campos obrigatórios por contexto

| Contexto | Campos extras obrigatórios |
|---|---|
| Job/worker | `correlation_id`, `duration_ms`, `job_id` |
| Usuário | `user_id` (nunca PII) |
| Erro | `error_type`, `error_message`, `stack` (só em dev) |
| Auth | `user_id`, `ip`, `endpoint`, sem senha |
| Pagamento | `payment_id`, `asaas_id`, `amount_cents` |

### 8.3 Níveis

| Nível | Quando usar |
|---|---|
| `debug` | Apenas em dev (`LOG_LEVEL=debug`) |
| `info` | Operação normal concluída |
| `warn` | Anomalia recuperável (retry, fallback acionado) |
| `error` | Falha que abortou operação, precisa atenção |
| `fatal` | Falha que parou o serviço |

### 8.4 Monitoramento

| Fase do produto | Stack de observabilidade |
|---|---|
| MVP (até ~50 clientes) | Logs via `docker logs` + UptimeRobot (free) |
| V2 (50-500 clientes) | Better Stack ou Axiom + Sentry (erros) |
| V3 (500+) | Avaliar Datadog ou Grafana Cloud |

---

## 9. Git e CI/CD

### 9.1 Convenção de branches

| Prefixo | Quando usar |
|---|---|
| `feat/` | Nova funcionalidade |
| `fix/` | Correção de bug |
| `chore/` | Docs, refactor, deps |
| `perf/` | Performance |
| `security/` | Correção de segurança |
| `hotfix/` | Correção urgente em produção |

Slug em **kebab-case**, máximo 4-5 palavras.

### 9.2 Conventional Commits

```
feat(billing): adiciona compra avulsa de créditos
fix(transcription): corrige cálculo de minutos arredondando para cima
chore(deps): atualiza nestjs para 10.4.0
security(webhooks): valida secret com timing-safe equal
docs(api): documenta endpoint de paused-chats
```

**Sem emoji nos commits. Sem co-author Claude** a menos que pedido explicitamente.

### 9.3 Fluxo padrão

```bash
git checkout main && git pull --ff-only
git checkout -b feat/<slug>

# implementação + commits semânticos

git push -u origin feat/<slug>
# Abrir PR no GitHub
# CI passa + review →
# Merge squash via GitHub
# Branch local apagada
```

### 9.4 Pipeline CI mínimo

```yaml
jobs:
  lint:        # eslint + prettier check — BLOQUEIA
  typecheck:   # tsc --noEmit — BLOQUEIA
  test:        # jest — BLOQUEIA falhas, warn coverage no MVP
  security:    # npm audit --audit-level=high — BLOQUEIA crítico/alto
  build:       # docker build (smoke) — BLOQUEIA
```

### 9.5 Política de merge

- **PR para `main`** sempre via merge squash
- **Branch protegida:** main não aceita push direto
- **Code review opcional no MVP** (você é solo). Obrigatório na v2 com qualquer colaborador.

---

## 10. Docker e deploy

### 10.1 Dockerfile padrão (Node/NestJS)

```dockerfile
FROM node:20-slim AS builder

WORKDIR /app
COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

FROM node:20-slim AS runtime

WORKDIR /app
RUN useradd -u 1000 -m -s /usr/sbin/nologin app

COPY --from=builder --chown=app:app /app/node_modules ./node_modules
COPY --from=builder --chown=app:app /app/dist ./dist
COPY --from=builder --chown=app:app /app/package*.json ./

USER 1000
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=10s \
  CMD node -e "require('http').get('http://localhost:3000/health', r => process.exit(r.statusCode === 200 ? 0 : 1))"

CMD ["node", "dist/main.js"]
```

### 10.2 docker-compose padrão

```yaml
services:
  api:
    build: .
    cap_drop: [ALL]
    security_opt: [no-new-privileges:true]
    user: "1000:1000"
    env_file: .env
    restart: unless-stopped
    depends_on: [redis]
    logging:
      driver: json-file
      options:
        max-size: "100m"
        max-file: "5"
  
  redis:
    image: redis:7-alpine
    restart: unless-stopped
    volumes:
      - redis-data:/data

  caddy:
    image: caddy:2-alpine
    restart: unless-stopped
    ports: ["80:80", "443:443"]
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile
      - caddy-data:/data
      - caddy-config:/config

volumes:
  redis-data:
  caddy-data:
  caddy-config:
```

### 10.3 VPS padrão

- **Provedor:** Hetzner (preferência) ou Contabo (alternativa barata)
- **Tier inicial:** CPX31 (4 vCPU, 8GB RAM, ~R$ 80/mês)
- **OS:** Ubuntu 22.04 LTS
- **Firewall:** ufw permitindo apenas 22 (SSH), 80 e 443
- **SSH:** chave pública apenas, sem senha
- **Backups:** snapshot semanal da VPS + dump diário do banco

---

## 11. Testes

### 11.1 Filosofia

- **Pragmatismo no MVP.** Testar o que dói se quebrar: lógica de negócio crítica, integrações pagas, auth.
- **Não testar boilerplate.** Controller que só repassa para service não precisa de teste.
- **Sem mínimo de coverage no MVP.** Coverage como meta é teatro.
- **V2: 60% de coverage** em módulos de negócio (não em controllers e DTOs).

### 11.2 Organização

```
tests/
├── unit/              # Lógica de negócio, sem I/O externo
├── e2e/               # Endpoints completos via Supertest
└── fixtures/          # Mocks reutilizáveis (Asaas, Groq, Evolution)
```

### 11.3 Regras

- **Nunca mockar o banco** em e2e — usar Supabase de teste separado
- Integrações pagas (Asaas, Groq, OpenAI) **sempre mockadas em testes**
- Webhooks recebidos: testar com payload real capturado uma vez
- Testes unit < 1s cada; e2e < 30s cada

---

## 12. Identidade visual Verbium

> **Fonte de verdade:** [`./.claude/.context/verbium-identidade-visual.jsx`](./.claude/.context/verbium-identidade-visual.jsx) — implementação React renderizável do brand book completo. Esta seção é o resumo textual. Em conflito entre o `.jsx` e esta seção, **o `.jsx` prevalece**. Atualize ambos quando mudar tokens.

**Posicionamento:** Verbium é uma empresa de **automação inteligente e IA com foco em ROI real para PMEs e médias empresas brasileiras**. A identidade visual é sóbria, editorial e dourada — evoca precisão, sofisticação e resultado mensurável. Não é "tech disruptivo" nem "startup colorida".

### 12.1 Símbolo e logotipo

**Símbolo:** triângulo geométrico equilátero com ponto central. Representa precisão, direcionamento e crescimento; o ponto central é o foco no resultado.

Linhas SVG (`viewBox 0 0 52 52`):

```
polygon 26,4  → 48,40 → 4,40    contorno principal (stroke 1.5, ouro)
polygon 26,12 → 42,40 → 10,40   triângulo interno  (stroke 0.5, ouro, opacity 0.4)
line    26,4  → 26,40            eixo vertical      (stroke 0.5, ouro escuro, opacity 0.5)
circle  cx=26 cy=26 r=3          ponto central      (fill ouro)
```

**Logotipo textual:** `VERBIUM` em Cormorant Garamond 500, letter-spacing `0.18em`. Tagline `AUTOMAÇÃO INTELIGENTE` em DM Sans 300, letter-spacing `0.35em`, uppercase.

**Versões aprovadas:**

| Versão | Quando usar | Cores |
|---|---|---|
| Principal (fundo escuro `#0E0E0B`) | Padrão em produtos próprios e materiais Verbium | Símbolo e texto `#F5F2EB`, tagline `#C9A84C` |
| Fundo claro (`#F0EDE6`) | Impressão, papel timbrado, contextos com restrição de fundo escuro | Símbolo e tagline `#A07830`, texto `#1A1A15` |
| Horizontal | Headers, assinaturas de email, materiais estreitos | Símbolo + texto lado a lado, sem tagline |
| Favicon / avatar | Apenas símbolo, em 20×20, 28×28 e 40×40 px | Ouro em fundo elevado |

**Zona de proteção:** mínima equivalente à altura da letra "V" do logotipo em todos os lados.

**Usos incorretos (nunca):**

- Distorcer ou redimensionar desproporcionalmente
- Aplicar sombras ou efeitos não previstos
- Alterar cores fora das versões aprovadas
- Usar sobre fundos de baixo contraste
- Reorganizar a relação símbolo + texto

### 12.2 Paleta de cores

| Token | Hex | Chave JSX | Uso |
|---|---|---|---|
| Preto Grafite | `#0A0A08` | `black` | Fundo principal |
| Dark BG | `#0E0E0B` | `darkBg` | Fundo de logo na versão principal |
| Superfície | `#141410` | `surface` | Cards e painéis |
| Superfície Elevada | `#1A1A15` | `surfaceElevated` | Bordas, hover, divisores, cards de métrica |
| Ouro Verbium | `#C9A84C` | `gold` | Primária de destaque |
| Ouro Claro | `#E2C06A` | `goldLight` | Hover, destaques leves |
| Ouro Escuro | `#A07830` | `goldDark` | Sombras, gradientes, logo em fundo claro |
| Ouro Muted | `#6B5520` | `goldMuted` | Bordas e divisores dourados sutis |
| Ouro Sutil | `#1E1A0E` | `goldSubtle` | Background de badges, halos decorativos |
| Branco Marfim | `#F5F2EB` | `white` | Textos principais |
| Branco Apagado | `#C8C4B8` | `whiteOff` | Textos secundários, body em leitura longa |
| Cinza Muted | `#7A7668` | `muted` | Legendas, metadados, captions |

### 12.3 Gradientes oficiais

| Nome | CSS |
|---|---|
| Gradiente Dourado | `linear-gradient(135deg, #A07830, #C9A84C, #E2C06A)` |
| Gradiente Escuro | `linear-gradient(135deg, #0A0A08, #141410, #1A1A15)` |
| Destaque Sutil | `linear-gradient(135deg, #141410, #1E1A0E)` |

### 12.4 Uso de cor por contexto

| Contexto | Regra |
|---|---|
| CTAs e botões primários | Fundo `#C9A84C`, texto `#0A0A08`. **Nunca** fundo branco. |
| Headlines e títulos | Branco marfim `#F5F2EB`. Termos de destaque (italic) em ouro `#C9A84C`. |
| Cards e superfícies | Background `#141410`, borda `1px solid #1A1A15`, sombra sutil. |
| Labels e badges | Fundo `#1E1A0E`, borda `1px solid #6B5520`, texto `#C9A84C`. |
| Textos de corpo | Branco apagado `#C8C4B8` para leitura prolongada. |
| Metadata e descrições | Cinza muted `#7A7668`. **Nunca menor que 11px.** |

### 12.5 Tipografia

**Famílias:**

| Família | Uso | Pesos |
|---|---|---|
| **Cormorant Garamond** (serif) | Display, headlines, nome da marca, números editoriais | 300, 400, 500, 600 — regular + italic |
| **DM Sans** (sans) | Corpo, UI, navegação, labels, botões | 300, 400, 500 — regular + italic |

**Import via Google Fonts:**

```html
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;0,500;0,600;1,300;1,400;1,500&family=DM+Sans:ital,wght@0,300;0,400;0,500;1,300&display=swap" rel="stylesheet" />
```

**Escala tipográfica:**

| Nível | Família | Tamanho | Peso | Uso |
|---|---|---|---|---|
| Display XL | Cormorant Garamond | 64px | 300 | Hero, abertura de página |
| Display L | Cormorant Garamond | 48px | 300 | Subtítulos de seção principais |
| Heading 1 | Cormorant Garamond | 32px | 400 | Headings dentro de seção |
| Heading 2 | DM Sans | 24px | 500 | Subheadings, títulos de bloco |
| Body Large | DM Sans | 18px | 300 | Lead text, intros |
| Body | DM Sans | 15px | 400 | Texto corrido padrão |
| Caption / Label | DM Sans | 11px | 500 | Labels, badges (uppercase, letter-spacing `0.18em`, cor ouro) |

**Letter-spacing recorrente:**

- Logo principal: `0.18em`
- Tagline e labels uppercase: `0.10em` a `0.35em` conforme tamanho
- Headlines: `-0.01em` a `0` (tracking neutro)

### 12.6 Componentes de interface

**Botões:**

| Tipo | Background | Texto | Borda | Demais |
|---|---|---|---|---|
| Primário | `#C9A84C` | `#0A0A08` | nenhuma | uppercase, letter-spacing `0.10em`, padding `14px 28px`, radius `2px` |
| Secundário | transparente | `#C9A84C` | `1px solid #6B5520` | mesmas dimensões do primário |
| Terciário (link) | transparente | `#7A7668` | nenhuma | seta `→` em ouro à direita |

**Badges:** fundo `#1E1A0E`, borda `1px solid #6B5520`, texto `#C9A84C`. 10px, peso 500, uppercase, letter-spacing `0.14em`, padding `5px 12px`, radius `2px`.

**Cards padrão:** background `#141410`, borda `1px solid #1A1A15`, radius `2px`, padding `32px`.

**Cards de métrica:** background `#1A1A15`, border-left `2px solid #C9A84C`, padding `16px`. Número em Cormorant Garamond 32px peso 400 cor ouro. Label em DM Sans 11px cinza muted.

**Elementos decorativos:**

- Divisor com losango central: linha dourada esmaecida (`linear-gradient transparent → goldMuted`) + `◇` em ouro no meio
- Indicador de seção: 5 traços horizontais finos, o central destacado (`width: 24px` vs `8px`, opacidade 1 vs 0.3)
- Quote box: gradiente `linear-gradient(135deg, #1E1A0E, transparent)`, borda `1px solid #6B5520`, símbolo Verbium + texto em itálico
- Halos: `radial-gradient(circle, #1E1A0E 0%, transparent 70%)` no canto da seção

### 12.7 Princípios visuais

- **Dark-first.** Produtos próprios usam fundo escuro como padrão. Versão clara só quando o contexto exige (impressão, fundo de cliente).
- **Ouro com parcimônia.** Destaque, nunca preenchimento massivo. CTAs, números editoriais, ícones-chave.
- **Espaçamento generoso.** Padding base `32px`, gaps `16–24px`. Sem amontoado.
- **Hierarquia por tamanho e peso, não por cor.** Cor é decisão semântica.
- **Bordas finas (`1px`), sempre.** Use opacidade ou cor sutil para criar hierarquia.
- **Cantos quase-retos (`border-radius: 2px`).** Editorial, não "app-like". Exceção: avatares (50%).
- **Linhas e gradientes dourados sutis** como elementos decorativos — separadores, halos, divisores. Nunca pesados.
- **Italic em Cormorant** é o destaque editorial preferido para palavras-chave.

### 12.8 Tom de voz

A marca fala como uma consultora sênior: precisa, orientada a resultado, sofisticada. **Sem hype, sem emoji em texto institucional, sem "disruptivo".**

| Atributo | Use | Evite |
|---|---|---|
| **Direto** | "Automatizamos seu atendimento e reduzimos 80% do tempo manual." | "Nossa solução disruptiva de IA utiliza algoritmos avançados..." |
| **Orientado a ROI** | "Casa Fleury: 3h/dia economizadas × R$ 45/h = R$ 4.050/mês." | "Melhoramos muito os processos e a equipe ficou mais produtiva." |
| **Sofisticado** | "Diagnóstico gratuito. Sem compromisso. Com resultado documentado." | "Bora automatizar! 🚀🔥 Chama no zap que a gente resolve!" |

### 12.9 Quando NÃO usar identidade Verbium

- Projetos de consultoria entregues a clientes (usar marca do cliente)
- Landing genérica destinada a marketplace de terceiros (manter padrão do marketplace)
- Apresentações white-label para parceiros (negociar caso a caso)

---

## 13. Pricing e modelo comercial

Padrões comerciais aplicáveis a produtos próprios Verbium.

### 13.1 Estrutura de planos

Todo SaaS Verbium oferece **3 tiers + freemium quando faz sentido**:

| Tipo | Nome sugerido | Posicionamento |
|---|---|---|
| Free | "Trial" ou "Grátis" | Validação sem cartão, limite curto |
| Entrada | "Pessoal" ou "Starter" | Cobre o caso de uso comum |
| Médio | "Pro" | Power user, 3-5x o entrada |
| Top | "Ilimitado" ou "Business" | Fair use alto, 2-3x o médio |

### 13.2 Modelo de uso

Padrão Verbium: **assinatura mensal + créditos extras avulsos** (estilo Claude).

- Plano mensal cobre uso típico
- Créditos extras quando o cliente passa do limite
- Créditos extras expiram em 90 dias
- Ordem de consumo: mensal primeiro, depois extras (FIFO)

### 13.3 Pricing display

- Sempre em BRL para mercado brasileiro
- Sempre com `/mês` explícito
- Sempre listar o que está incluído
- Sem dark patterns ("preço promocional limitado", "só hoje")
- ROI mencionado quando aplicável (consultoria, B2B)

### 13.4 Pagamento

| País-alvo | Gateway |
|---|---|
| Brasil | Asaas (PIX recorrente + cartão + boleto) |
| Internacional | Stripe (cartão + ACH + outros) |

---

## 14. Diretivas para o Claude (IA codificadora)

### 14.1 Sempre

- Ler o `CLAUDE.md` do projeto antes de qualquer tarefa
- Ler os 5 docs (`product-spec`, `architecture`, `data-model`, `api-contract`, `execution-plan`) antes de implementar feature relevante
- Criar branch `feat/<slug>` antes de implementar qualquer feature
- Usar Supabase JS SDK via cliente compartilhado em `src/shared/supabase.client.ts` — nunca instanciar manualmente
- Carregar variáveis só via `process.env` validado pelo ConfigModule — nunca hardcoded
- Fazer commits semânticos, **um por unidade lógica**
- Atualizar `Estado atual` no `CLAUDE.md` ao concluir feature
- Verificar se migration SQL já existe antes de criar nova
- Respeitar matriz de modelos: Sonnet 4.6 default, Opus 4.7 em complexo

### 14.2 Nunca (sem aprovação explícita)

- Adicionar dependência npm nova sem discutir
- Alterar schema SQL sem criar migration numerada
- Fazer hard `DELETE` em tabelas operacionais (usar soft delete)
- Commitar `.env` ou arquivo com credencial
- Push direto em `main` (sempre via PR)
- Criar documentação `.md` não solicitada
- Refatorar código fora do escopo da tarefa pedida
- Adicionar feature não solicitada ("já que estou aqui...")
- Quebrar princípio de produto registrado (ex: voice.verbium nunca transcreve grupos)

### 14.3 Ao encontrar ambiguidade

Perguntar **uma vez** com opções mapeadas (usar tool de elicitação quando disponível), nunca implementar suposição. Exemplo:

> "Isso deve ir em `billing` ou em `transcription`? Minha leitura é billing porque envolve consumo de crédito. Confirma?"

### 14.4 Ao encontrar código inseguro existente

Apontar problema e propor correção. **Não corrigir silenciosamente** código que não faz parte da tarefa. Registrar como dívida técnica em `docs/tech-debt.md`.

### 14.5 Estimativa de custo da IA

Tarefas que envolvem Opus 4.7 e podem custar mais de $5 em uma sessão: parar e perguntar antes.

---

## 15. Decisões recorrentes — não perguntar de novo

| Decisão | Resposta padrão |
|---|---|
| ORM ou queries diretas? | Supabase JS SDK direto. **Sem ORM.** |
| Autenticação de usuário final? | Supabase Auth (JWT) sempre. |
| Autenticação server-to-server? | Bearer token, comparado timing-safe. |
| Banco padrão? | Supabase (PostgreSQL gerenciado). |
| Frontend padrão SaaS B2C? | Lovable (React + Vite + Tailwind + shadcn). |
| Frontend padrão dashboard interno? | Next.js manual quando complexidade justifica. |
| Backend padrão? | NestJS + TypeScript strict. |
| Fila/jobs? | BullMQ + Redis. |
| Pagamento Brasil? | Asaas. |
| Pagamento internacional? | Stripe. |
| Hosting frontend? | Vercel. |
| Hosting backend? | VPS Hetzner com Docker Compose. |
| Reverse proxy? | Caddy. |
| Logging? | Pino JSON estruturado. |
| Versionamento de API? | Prefixo `/v1` no path. |
| ID em tabelas? | UUID (v7 quando suportado, v4 fallback). |
| Money no banco? | INTEGER em centavos. |
| Timezone? | UTC no banco, TZ do usuário no display. |
| Idioma do código? | Inglês (variáveis, funções, comments). |
| Idioma do produto/UI? | Português (cliente final brasileiro). |
| Idioma da doc interna? | Português. |
| Soft ou hard delete? | Soft delete por padrão. Hard delete apenas para LGPD. |
| Quando usar SSR? | Landings públicas que precisam SEO. Dashboards autenticados: CSR. |
| Mobile app no MVP? | Não. Web responsivo. Decidir mobile na v2+. |
| Comentários no código? | Apenas POR QUÊ não-óbvio. Nunca O QUÊ. |
| Coverage mínima? | Sem mínimo no MVP. 60% em módulos de negócio na v2. |
| Devo testar este controller simples? | Não. Teste o service que ele chama. |
| Devo refatorar este código que vi mas não é meu escopo? | Não. Documente como dívida técnica. |
| Devo criar nova migration ou editar existente? | Sempre nova. Migrations são imutáveis após aplicadas. |

---

## 16. Evolução deste framework

Este documento é **vivo**. Atualizá-lo é responsabilidade compartilhada de Lucas e Claude.

**Quando atualizar:**

- Após cada projeto concluído, revisar o que doeu e o que ficou implícito
- Quando uma decisão "fora do framework" se repetir em 2+ projetos, virar regra
- Quando uma regra atual atrapalhar em 2+ projetos, revisar

**Como atualizar:**

- Bump de versão no topo (semver: 1.0 → 1.1 para adição, → 2.0 para mudança disruptiva)
- Changelog no final do arquivo
- Communicar mudança disruptiva via commit em todos os repos ativos

---

## Changelog

- **1.0** (maio/2026) — Versão inicial baseada em mescla do framework Grupo Luiz Höhl + decisões cravadas no planejamento do voice.verbium.com.br + identidade visual completa do brand book (seção 12)
