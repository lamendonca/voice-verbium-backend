# API Contract — voice.verbium.com.br

> Contrato REST entre o frontend (Lovable) e o backend (NestJS).
> Esta é a fonte da verdade do acoplamento entre as duas camadas.
> Versão: 1.0 (MVP)
>
> **Framework:** segue [framework.md](./framework.md). Convenções de naming, versionamento de API e padrões de erro vêm de lá.

---

## 1. Princípios

- **Base URL:** `https://api.voice.verbium.com.br`
- **Formato:** JSON em todas as requisições e respostas
- **Autenticação:** JWT Supabase no header `Authorization: Bearer <token>`
- **Erros:** seguem padrão `{ error: { code, message, details? } }`
- **Versionamento:** prefixo `/v1` em todas as rotas
- **Datas:** ISO 8601 com timezone (`2026-05-23T14:30:00-03:00`)
- **Money:** sempre em centavos (`1900` = R$ 19,00)

## 2. Padrão de erros

Todas as respostas de erro seguem este shape:

```json
{
  "error": {
    "code": "string_machine_readable",
    "message": "Mensagem humana em português",
    "details": { "field": "campo_com_erro" }
  }
}
```

Códigos HTTP usados:
- `200` OK
- `201` Created
- `400` Bad Request (validação)
- `401` Unauthorized (sem JWT ou inválido)
- `403` Forbidden (autorizado mas sem permissão)
- `404` Not Found
- `409` Conflict (estado inválido)
- `422` Unprocessable Entity (regra de negócio)
- `429` Too Many Requests
- `500` Internal Server Error

Códigos de erro de negócio relevantes:
- `INSUFFICIENT_CREDITS`
- `ALREADY_SUBSCRIBED`
- `WHATSAPP_NOT_CONNECTED`
- `WHATSAPP_ALREADY_CONNECTED`
- `INVALID_PAYMENT`
- `PLAN_NOT_FOUND`

## 3. Endpoints

### 3.1 Autenticação

**Auth é feito direto no Supabase pelo frontend.** O backend apenas valida o JWT em rotas protegidas.

Fluxo:
1. Frontend chama `supabase.auth.signUp()` ou `signInWithPassword()`
2. Supabase retorna JWT
3. Frontend envia JWT em todas as chamadas à API backend
4. Backend valida JWT via guard NestJS

---

### 3.2 Profile

#### `GET /v1/me`
Retorna o perfil do usuário autenticado.

**Auth:** obrigatória.

**Resposta 200:**
```json
{
  "id": "uuid",
  "email": "lucas@example.com",
  "full_name": "Lucas Silva",
  "phone": "+5562999999999",
  "created_at": "2026-05-23T14:30:00-03:00"
}
```

#### `PATCH /v1/me`
Atualiza dados do perfil.

**Body:**
```json
{
  "full_name": "Lucas Silva",
  "phone": "+5562999999999"
}
```

**Resposta 200:** mesmo shape do GET.

#### `DELETE /v1/me`
Exclusão completa da conta (LGPD).

**Comportamento:**
- Cancela assinatura no Asaas
- Desconecta e exclui instância Evolution
- Hard-delete em todas as tabelas via cascade
- Invalida tokens

**Resposta 200:**
```json
{ "deleted": true }
```

---

### 3.3 Planos

#### `GET /v1/plans`
Lista planos ativos. **Público** (não exige auth).

**Resposta 200:**
```json
{
  "plans": [
    {
      "code": "pessoal",
      "name": "Pessoal",
      "price_brl_cents": 1900,
      "monthly_minutes": 300,
      "allows_extras": true
    },
    {
      "code": "pro",
      "name": "Pro",
      "price_brl_cents": 3900,
      "monthly_minutes": 1200,
      "allows_extras": true
    }
  ]
}
```

---

### 3.4 Billing

#### `GET /v1/billing/status`
Estado completo de assinatura e créditos do usuário.

**Auth:** obrigatória.

**Resposta 200:**
```json
{
  "subscription": {
    "status": "active",
    "plan": {
      "code": "pessoal",
      "name": "Pessoal",
      "monthly_minutes": 300
    },
    "current_period_end": "2026-06-23T14:30:00-03:00",
    "minutes_used_this_period": 87,
    "minutes_remaining_this_period": 213
  },
  "extra_credits": {
    "total_remaining_minutes": 150,
    "packages": [
      {
        "id": "uuid",
        "package_code": "medio",
        "minutes_remaining": 150,
        "expires_at": "2026-08-23T14:30:00-03:00"
      }
    ]
  }
}
```

#### `POST /v1/billing/subscribe`
Inicia assinatura de um plano.

**Body:**
```json
{
  "plan_code": "pessoal",
  "payment_method": "pix"
}
```

`payment_method` pode ser `pix`, `credit_card` ou `boleto`.

**Resposta 201:**
```json
{
  "subscription_id": "uuid",
  "asaas_payment": {
    "id": "asaas_pay_xyz",
    "value": 1900,
    "due_date": "2026-05-30",
    "pix_qr_code": "00020126...",
    "pix_copy_paste": "00020126...",
    "invoice_url": "https://asaas.com/invoice/..."
  }
}
```

Para cartão, retorna `redirect_url` no lugar do PIX QR.

#### `POST /v1/billing/cancel`
Cancela assinatura ativa (mantém acesso até fim do período pago).

**Resposta 200:**
```json
{
  "canceled": true,
  "access_until": "2026-06-23T14:30:00-03:00"
}
```

#### `POST /v1/billing/extra-credits/purchase`
Compra pacote avulso.

**Body:**
```json
{
  "package_code": "medio",
  "payment_method": "pix"
}
```

**Resposta 201:**
```json
{
  "credit_id": "uuid",
  "asaas_payment": {
    "id": "asaas_pay_xyz",
    "value": 1900,
    "pix_qr_code": "00020126...",
    "pix_copy_paste": "00020126...",
    "invoice_url": "https://asaas.com/invoice/..."
  }
}
```

Crédito fica em status `pending` até webhook do Asaas confirmar pagamento.

---

### 3.5 WhatsApp

#### `GET /v1/whatsapp/status`
Estado da conexão WhatsApp do usuário.

**Auth:** obrigatória.

**Resposta 200:**
```json
{
  "status": "connected",
  "phone_number": "+5562999999999",
  "last_connected_at": "2026-05-22T10:00:00-03:00"
}
```

Status possíveis: `disconnected`, `qr_pending`, `connecting`, `connected`, `banned`, `error`.

#### `POST /v1/whatsapp/connect`
Inicia processo de conexão. Cria instância Evolution se não existir.

**Resposta 200:**
```json
{
  "status": "qr_pending",
  "qr_code_base64": "data:image/png;base64,iVBORw0KGgo...",
  "expires_at": "2026-05-23T14:35:00-03:00"
}
```

QR code expira em 60s. Frontend deve fazer polling em `/v1/whatsapp/status` a cada 2s.

#### `POST /v1/whatsapp/disconnect`
Desconecta sessão WhatsApp.

**Resposta 200:**
```json
{ "status": "disconnected" }
```

---

### 3.6 Conversas pausadas

#### `GET /v1/paused-chats`
Lista conversas pausadas do usuário.

**Auth:** obrigatória.

**Resposta 200:**
```json
{
  "chats": [
    {
      "id": "uuid",
      "chat_jid": "5511999999999@s.whatsapp.net",
      "display_name": "+5511999999999",
      "paused_at": "2026-05-20T10:00:00-03:00"
    }
  ]
}
```

> Observação: o `display_name` no MVP é apenas o número formatado. Resolver nome do contato exigiria salvar agenda — fora do escopo.

#### `DELETE /v1/paused-chats/:id`
Remove pausa (reativa transcrição na conversa).

**Resposta 200:**
```json
{ "reactivated": true }
```

---

### 3.7 Histórico de transcrições

#### `GET /v1/transcriptions`
Lista as últimas N transcrições do usuário. **Apenas metadados** (sem texto).

**Query params:**
- `limit` (default 50, max 100)
- `cursor` (paginação por created_at)

**Resposta 200:**
```json
{
  "transcriptions": [
    {
      "id": "uuid",
      "audio_duration_seconds": 47,
      "minutes_charged": 1,
      "status": "success",
      "provider": "groq",
      "created_at": "2026-05-23T14:30:00-03:00"
    }
  ],
  "next_cursor": "2026-05-22T10:00:00-03:00"
}
```

---

### 3.8 Dashboard agregado

#### `GET /v1/dashboard/summary`
Tudo que o dashboard precisa em uma chamada (otimização).

**Resposta 200:**
```json
{
  "user": {
    "email": "lucas@example.com",
    "full_name": "Lucas Silva"
  },
  "billing": {
    "subscription_status": "active",
    "plan_code": "pessoal",
    "minutes_used_this_period": 87,
    "minutes_total_this_period": 300,
    "extra_credits_remaining": 150,
    "current_period_end": "2026-06-23T14:30:00-03:00"
  },
  "whatsapp": {
    "status": "connected",
    "phone_number": "+5562999999999"
  },
  "usage_last_7_days": [
    { "date": "2026-05-17", "minutes": 12 },
    { "date": "2026-05-18", "minutes": 8 },
    { "date": "2026-05-19", "minutes": 15 },
    { "date": "2026-05-20", "minutes": 7 },
    { "date": "2026-05-21", "minutes": 20 },
    { "date": "2026-05-22", "minutes": 18 },
    { "date": "2026-05-23", "minutes": 7 }
  ],
  "paused_chats_count": 3
}
```

---

## 4. Webhooks recebidos pelo backend

Endpoints expostos pelo backend que serviços externos chamam. **Frontend não consome.**

### 4.1 `POST /v1/webhooks/evolution`

Recebido sempre que Evolution tem evento (mensagem recebida, conexão mudou, etc.).

**Autenticação:** header `X-Evolution-Secret: <secret>` (validado contra env)

**Payload (exemplo de áudio recebido):**
```json
{
  "event": "messages.upsert",
  "instance": "voice_user_abc",
  "data": {
    "key": {
      "remoteJid": "5511999999999@s.whatsapp.net",
      "fromMe": false,
      "id": "MSG_ID"
    },
    "message": {
      "audioMessage": {
        "url": "https://...",
        "seconds": 47,
        "mimetype": "audio/ogg; codecs=opus"
      }
    },
    "messageTimestamp": 1716470000
  }
}
```

**Resposta:** sempre `200 OK` (rápido) — processamento real em fila BullMQ.

### 4.2 `POST /v1/webhooks/asaas`

Recebido quando há evento de pagamento.

**Autenticação:** header `asaas-access-token: <secret>`

**Eventos tratados:**
- `PAYMENT_CONFIRMED` (assinatura ou extra)
- `PAYMENT_RECEIVED` (idem PAYMENT_CONFIRMED)
- `PAYMENT_OVERDUE`
- `SUBSCRIPTION_DELETED`
- `PAYMENT_REFUNDED`

**Payload:**
```json
{
  "event": "PAYMENT_CONFIRMED",
  "payment": {
    "id": "asaas_pay_xyz",
    "customer": "cus_yyy",
    "subscription": "sub_zzz",
    "value": 1900,
    "billingType": "PIX",
    "status": "CONFIRMED",
    "externalReference": "uuid_interno_da_compra"
  }
}
```

**Resposta:** sempre `200 OK`.

## 5. Realtime (Supabase)

O frontend pode escutar mudanças via Supabase Realtime nas seguintes tabelas:

- `whatsapp_instances` — para refletir conexão em tempo real
- `subscriptions` — para refletir pagamento confirmado
- `extra_credits` — para refletir crédito ativado

Filtros sempre pelo `user_id = auth.uid()` (RLS garante isso).

## 6. Convenções de naming

- **Rotas:** kebab-case (`/extra-credits`)
- **JSON keys:** snake_case (`current_period_end`)
- **Códigos de erro:** SCREAMING_SNAKE_CASE
- **Endpoints sempre no plural** quando representam coleção

## 7. Rate limiting

Endpoints protegidos por rate limit:

| Endpoint | Limite |
|---|---|
| `POST /v1/whatsapp/connect` | 5/hora por usuário |
| `POST /v1/billing/subscribe` | 10/hora por usuário |
| `POST /v1/billing/extra-credits/purchase` | 20/hora por usuário |
| Webhook receivers | sem limite por usuário (limite global) |
| Demais endpoints autenticados | 120/min por usuário |

## 8. Referências cruzadas

- Escopo do produto: `product-spec.md`
- Arquitetura: `architecture.md`
- Modelo de dados: `data-model.md`
- Roteiro de execução: `execution-plan.md`
