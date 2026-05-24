# Product Spec — voice.verbium.com.br

> Sub-produto da Verbium. Transcrição automática de áudios recebidos no WhatsApp.
> Versão: 1.0 (MVP)
> Última atualização: maio/2026
>
> **Framework:** segue [framework.md](./framework.md). Em conflito, este documento prevalece.

---

## 1. Visão geral

**voice.verbium.com.br** é um utilitário B2C que conecta-se ao WhatsApp do usuário e transcreve automaticamente todo áudio recebido em conversas individuais, devolvendo o texto na mesma conversa.

**Promessa:** "Você não precisa mais ouvir áudio no WhatsApp."

**Posicionamento:** sub-produto da marca Verbium, com identidade visual herdada (fundo escuro, dourado, Cormorant Garamond + DM Sans).

## 2. Público-alvo

Pessoa física brasileira com alto volume de áudios recebidos no WhatsApp e dor concreta de "não posso ouvir agora":

- Profissionais em deslocamento (motoristas, vendedores externos)
- Médicos, advogados, consultores em reunião
- Executivos e gestores em ambiente de escritório
- Pais e mães em rotina corrida
- Qualquer pessoa que perde tempo com áudios longos

**Não é o público:** empresas com múltiplos atendentes, contact centers, qualquer caso B2B com fluxo de atendimento.

## 3. Jornada do usuário

1. Cliente acessa **voice.verbium.com.br**
2. Cria conta com e-mail e senha (Supabase Auth)
3. Escolhe plano e paga via Asaas (PIX recorrente ou cartão)
4. No dashboard, escaneia QR code para conectar WhatsApp
5. Bot envia mensagem de boas-vindas no próprio WhatsApp do cliente, explicando como funciona e listando comandos
6. A partir daí: cada áudio recebido em conversa individual ativa é transcrito automaticamente
7. Transcrição aparece como mensagem nova com quote-reply do áudio original
8. Cliente acompanha consumo de minutos e gerencia plano no dashboard

## 4. Regras de comportamento do bot

| Cenário | Comportamento |
|---|---|
| Áudio em conversa individual ativa | Transcreve automaticamente |
| Áudio em qualquer grupo | **Ignora sempre, sem exceção** |
| Áudio enviado pelo próprio cliente | Não transcreve |
| Áudio em conversa individual pausada | Não transcreve |
| Comando `/pausar` em conversa individual | Pausa transcrição naquela conversa |
| Comando `/ativar` em conversa pausada | Reativa transcrição |
| Comando `/menu` ou `/ajuda` no privado do cliente | Bot lista comandos disponíveis |
| Comando enviado em grupo | Bot ignora completamente |
| Áudio > 10 minutos | Transcreve, alerta sobre alto consumo |
| Áudio > 30 minutos | Recusa, sugere dividir |
| Cliente sem créditos | Bot avisa o cliente 1x/dia, não transcreve até renovar |

### 4.1 Princípio inviolável: grupos

O produto **nunca** transcreve áudios de grupos. Não há comando, configuração ou caminho que ative essa funcionalidade. Razões:

- LGPD: áudios em grupo envolvem múltiplas pessoas que nunca consentiram com processamento
- UX: transcrição em grupo expõe a todos que o cliente usa o bot, gerando constrangimento
- Simplicidade: elimina classe inteira de bugs e edge cases

## 5. Comandos do bot

Comandos são reconhecidos quando o usuário envia a mensagem como texto puro:

| Comando | Onde funciona | Efeito |
|---|---|---|
| `/pausar` | Em conversa individual | Pausa transcrição naquela conversa |
| `/ativar` | Em conversa individual pausada | Reativa transcrição |
| `/menu` | Conversa do cliente consigo mesmo (privado) | Lista comandos |
| `/ajuda` | Conversa do cliente consigo mesmo (privado) | Mesma resposta que `/menu` |

Em grupos: todos os comandos são ignorados.

## 6. Planos e créditos

### 6.1 Estrutura de assinatura

| Plano | Preço/mês | Minutos inclusos | Excedente |
|---|---|---|---|
| Free Trial | R$ 0 | 30 min (única vez, sem cartão) | Bloqueia |
| Pessoal | R$ 19 | 300 min | Compra pacote extra |
| Pro | R$ 39 | 1.200 min | Compra pacote extra |
| Ilimitado | R$ 79 | 5.000 min (fair use) | Bloqueia acima |

### 6.2 Pacotes extras (top-up avulso)

Adquiridos avulsos pelo dashboard. Acumulam ao saldo do usuário.

| Pacote | Preço | Minutos |
|---|---|---|
| Mini | R$ 9 | 100 min |
| Médio | R$ 19 | 250 min |
| Grande | R$ 39 | 600 min |

### 6.3 Regras de consumo

- Consumo sempre na ordem: **plano mensal primeiro, créditos extras depois**
- Plano mensal: zera no dia do vencimento da assinatura (não acumula)
- Créditos extras: **expiram em 90 dias** a partir da data de compra
- Arredondamento: 1 minuto = 1 crédito (áudio de 1 min 1 seg conta como 2 minutos)
- Áudios < 5 segundos: não consomem crédito (provavelmente acidente)

### 6.4 Bloqueio por falta de crédito

Quando o saldo zera:

- Bot não transcreve
- Bot envia mensagem ao próprio cliente (1x por dia, não spammar): *"Seus créditos acabaram. Renove em voice.verbium.com.br para continuar transcrevendo."*
- Dashboard mostra alerta vermelho

## 7. Onboarding obrigatório

Após conectar WhatsApp pela primeira vez, o bot envia automaticamente uma mensagem de boas-vindas no próprio WhatsApp do cliente:

> 🎙️ **Bem-vindo ao Verbium Voice!**
>
> A partir de agora, todo áudio que você receber em conversas individuais será transcrito automaticamente.
>
> 📌 **Importante:**
> - Áudios em grupos são sempre ignorados (por privacidade)
> - Áudios enviados por você não são transcritos
> - Use `/pausar` em uma conversa para parar a transcrição nela
> - Use `/ativar` para reativar
> - Use `/menu` aqui para ver os comandos
>
> Seu plano: **{plano}** • Minutos disponíveis: **{minutos}**

## 8. Dashboard do cliente

Tela única, simples:

- **Status da conexão WhatsApp** (verde/amarelo/vermelho) com botão "Reconectar"
- **Saldo de minutos:** mensal (X de Y) + créditos extras (Z minutos, expiram em N dias)
- **Consumo dos últimos 7 dias** (gráfico simples)
- **Histórico de transcrições** (últimas 50, com data e duração — não o texto, por privacidade)
- **Plano atual** com botão "Mudar plano"
- **Comprar créditos extras** (3 pacotes)
- **Conversas pausadas** (lista com botão para reativar pelo dashboard)
- **Suporte** (link WhatsApp direto)

## 9. O que está fora do MVP

Tudo abaixo é **v2 ou posterior**, não construir agora:

- Resumo de áudios
- Detecção de idioma diferente de português
- Transcrição de grupos (princípio do produto, nunca entrar)
- App mobile nativo
- Multi-número por conta (1 WhatsApp = 1 conta)
- Exportar histórico em PDF/CSV
- Integração com Notion, Drive, etc.
- Webhook do cliente para receber transcrições em outro sistema
- Marcação automática de tópicos, tarefas, decisões
- Transcrição com diarização (separar quem falou)

## 10. Riscos e mitigações

| Risco | Probabilidade | Mitigação no MVP |
|---|---|---|
| Ban WhatsApp | Alta no longo prazo | Aquecimento manual do número, sem envio fora do contexto, comunicar risco no termo de uso |
| LGPD (áudio de terceiros) | Alta | Termo de uso explícito atribuindo consentimento ao cliente, deleção de áudios após processamento, política revisada por advogado |
| Groq rate limit (429) | Média | Fallback automático para OpenAI Whisper |
| Cliente esquece que transcreve | Média | Onboarding obrigatório, grupos sempre ignorados, comandos documentados |
| Churn por sobreuso | Baixa | Modelo de créditos extras evita cobrança surpresa |
| Concorrência gratuita | Alta | Diferencial: confiabilidade, UX limpa, marca Verbium |

## 11. Métricas de sucesso (90 dias)

- **5-10 clientes pagantes ativos**
- **MRR ≥ R$ 200**
- **Taxa de conversão trial → pago ≥ 15%**
- **Churn mensal ≤ 20%** (B2C ticket baixo aceita churn maior que B2B)
- **NPS conversado individualmente ≥ 50** (com os 5-10 primeiros)
- **Custo de transcrição por cliente ≤ 15% da receita**

## 12. Referências cruzadas

- Arquitetura técnica: `architecture.md`
- Modelo de dados: `data-model.md`
- Contrato de API (front ↔ back): `api-contract.md`
- Roteiro de execução do backend: `execution-plan.md`
