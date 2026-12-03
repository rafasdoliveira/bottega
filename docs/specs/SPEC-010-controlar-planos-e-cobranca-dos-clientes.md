# SPEC-010 · Controlar planos e cobrança dos clientes

- **Situação:** rascunho
- **Dono:** responsável pelo produto
- **Data:** 2026-12-03
- **Issue:** —
- **Tipo:** feat
- **Área:** painel da plataforma / financeiro (API e backoffice)
- **Origem:** conversa de definição do produto (2026-12-03)
- **ADRs relacionados:** ADR-009 (valores como inteiros), ADR-011 (convenção de status HTTP), ADR-012 (painel da plataforma separado)

## Problema

O dono da plataforma precisa saber quanto cada cliente paga, o que já foi recebido e quem está em atraso. Sem planos e faturas registrados no sistema, esse controle fica em planilha, separado do cadastro dos clientes, e a suspensão por falta de pagamento depende de memória.

## Quem usa

- Administrador da plataforma: cadastra planos, define o plano de cada cliente, acompanha faturas e registra pagamentos.
- Administrador do cliente: vê o limite do plano quando tenta passar dele (CA-10 e CA-11).
- Uso semanal no painel, em desktop.

## Contratos e integrações

O projeto ainda não tem API nem banco. Os endpoints e tabelas abaixo são contratos propostos, a criar nesta implementação; as tabelas são definidas em script SQL. Valores em centavos inteiros, com o texto formatado vindo da API (ADR-009). No MVP não há integração com meio de pagamento: o sistema gera as faturas, e o pagamento é baixado manualmente.

| Método | Caminho | Uso |
| ------ | ------- | --- |
| GET | `/platform/plans` | Listar planos |
| POST | `/platform/plans` | Cadastrar plano: nome, preço mensal e limites de lojas e de usuários |
| PATCH | `/platform/plans/:id` | Editar plano ou inativá-lo para novas assinaturas |
| PUT | `/platform/tenants/:id/subscription` | Definir o plano, o dia de vencimento e a data de início da cobrança do cliente |
| GET | `/platform/invoices?tenantId=&status=&from=&to=` | Listar faturas com filtros |
| POST | `/platform/invoices/:id/payments` | Registrar o pagamento de uma fatura (data, valor e forma) |
| POST | `/platform/invoices/:id/cancel` | Cancelar uma fatura, com motivo |
| Rotina diária | geração e vencimento de faturas | Gerar a fatura do ciclo e marcar as vencidas |
| DB | `plans` | Nome, preço mensal, limites e status |
| DB | `subscriptions` | Plano vigente do cliente, dia de vencimento e início |
| DB | `invoices` | Competência, valor, vencimento, status (`open`, `paid`, `overdue`, `cancelled`) |
| DB | `invoice_payments` | Pagamentos registrados na fatura |

## Critérios de aceite

- **CA-1** · Dado um administrador da plataforma, quando cadastrar um plano com nome, preço mensal de R$ 99,90 e limites de 1 loja e 3 usuários, então a API deverá responder `201` com `monthlyPrice: 9990` e `monthlyPriceFormatted: "R$ 99,90"`, e o plano deverá aparecer na listagem.
- **CA-2** · Dado um cliente com assinatura do plano de R$ 99,90 e vencimento no dia 10, quando a rotina diária rodar no dia de gerar a fatura da competência, então deverá existir uma única fatura `open` dessa competência com valor `9990` e vencimento no dia 10.
- **CA-3** · Dado que a rotina diária rode duas vezes no mesmo dia, quando gerar faturas, então cada cliente deverá ter no máximo uma fatura por competência.
- **CA-4** · Dado uma fatura `open` com vencimento ontem, quando a rotina diária rodar, então a fatura deverá passar a `overdue`.
- **CA-5** · Dado uma fatura `open` ou `overdue` de R$ 99,90, quando o administrador registrar um pagamento de R$ 99,90 com data e forma, então a fatura deverá passar a `paid`, com o pagamento gravado em `invoice_payments`.
- **CA-6** · Dado uma fatura de R$ 99,90, quando o administrador registrar um pagamento de R$ 50,00, então a fatura deverá permanecer no status atual, com saldo devedor de R$ 49,90 exibido no detalhe.
- **CA-7** · Dado uma fatura `paid` ou `cancelled`, quando tentar registrar um novo pagamento, então a API deverá responder `409` e a tela deverá exibir “Esta fatura não aceita novos pagamentos”.
- **CA-8** · Dado um pagamento com valor zero, negativo ou acima do saldo devedor, quando tentar registrá-lo, então a API deverá responder `400` e nada deverá ser gravado.
- **CA-9** · Dado um cliente que troca de plano no meio do mês, quando a troca for salva, então a fatura já gerada não deverá mudar, e a próxima competência deverá usar o preço do novo plano.
- **CA-10** · Dado um cliente cujo plano permite 1 loja e que já tem 1 loja, quando o administrador do cliente chamar `POST /stores`, então a API das lojas deverá responder `422` e a tela deverá exibir “Seu plano permite até 1 loja. Fale com o suporte para mudar de plano.”.
- **CA-11** · Dado um cliente cujo plano permite 3 usuários ativos e que já tem 3, quando o administrador do cliente chamar `POST /users`, então a API deverá responder `422` e a tela deverá exibir “Seu plano permite até 3 usuários. Fale com o suporte para mudar de plano.”.
- **CA-12** · Dado um plano com clientes ativos, quando o administrador da plataforma inativá-lo, então ele não deverá aparecer como opção para novas assinaturas, e as assinaturas existentes deverão continuar sendo cobradas.
- **CA-13** · Dado que não existam faturas para os filtros informados, quando consultar a listagem, então deverá ser exibido “Nenhuma fatura encontrada”.

## Fora de escopo

- Integração com gateway de pagamento (boleto, PIX ou cartão recorrente) e baixa automática.
- Emissão de nota fiscal de serviço (NFS-e) da assinatura.
- Cobrança proporcional (pro rata) na troca de plano.
- Envio automático de lembretes de cobrança por e-mail ou WhatsApp.
- Suspensão automática por inadimplência: a suspensão é manual, pela SPEC-009.
- Descontos, cupons e período de teste gratuito.

## Riscos e perguntas

- Quantos dias antes do vencimento a fatura é gerada? Sugestão: 10 dias. Bloqueia CA-2.
- Qual o fuso horário da rotina diária e da virada de vencimento? Sugestão: `America/Sao_Paulo`. Bloqueia CA-2 e CA-4.
- Haverá suspensão automática depois de X dias de atraso? A spec assume que não; quando houver, pede ajuste aqui e na SPEC-009.
- Qual gateway será integrado depois (Asaas, Stripe, Pagar.me, Iugu)? Não bloqueia; pede uma spec própria e um ADR.
- Limites além de lojas e usuários (ex.: número de produtos ou vendas por mês)? Não bloqueia; a spec cobre só lojas e usuários.

---

Conferência antes de aprovar (ou rode a skill `revisar-spec`):

- [ ] Todo critério vira um teste automático sem interpretação
- [ ] Há pelo menos um caso de erro (recusa, sem permissão, dado inválido) e um de borda (lista vazia, limite, fuso, tela estreita)
- [ ] Todo endpoint ou integração citado existe no contrato, ou está em "Pendências de outros times"
- [x] "Fora de escopo" tem pelo menos um item
- [ ] Nenhuma pergunta aberta bloqueia o `CA-1`
