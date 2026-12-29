# SPEC-005 · Controlar abertura e fechamento de caixa

- **Situação:** aprovada
- **Dono:** responsável pelo produto
- **Data:** 2026-12-03
- **Issue:** #20
- **Tipo:** feat
- **Área:** caixa / movimentações financeiras (API e web)
- **Origem:** conversa de definição do produto (2026-12-03)
- **ADRs relacionados:** ADR-009 (valores e quantidades como inteiros), ADR-010 (idempotência), ADR-011 (convenção de status HTTP)

## Problema

A loja precisa controlar o valor disponível no caixa durante o expediente e comparar o valor esperado com o valor contado no fechamento. Sem registro de abertura, entradas, saídas e pagamentos por modalidade, as diferenças de caixa ficam difíceis de identificar e auditar.

## Quem usa

- Operador: abre, movimenta e fecha o próprio caixa.
- Administrador: consulta e fecha qualquer sessão da loja, inclusive a de um operador que saiu sem fechar.
- Uso diário, por expediente, em desktop e tablet.

## Contratos e integrações

O projeto ainda não tem API nem banco. Os endpoints da API (NestJS) e as tabelas do PostgreSQL abaixo são contratos propostos, a criar nesta implementação; as tabelas são definidas em script SQL.

Regras do caixa (decidido em 2026-12-03):

- **Sessão individual por operador e loja:** cada operador tem no máximo uma sessão aberta por loja. Não há cadastro de terminal.
- **Valor esperado em dinheiro:** valor inicial + vendas em dinheiro (valor aplicado, SPEC-004) + entradas manuais − saídas manuais − estornos em dinheiro (SPEC-006). A diferença do fechamento é só em dinheiro; PIX e cartões aparecem no resumo como informação, sem conferência.
- **Quem fecha:** o operador fecha a própria sessão; o administrador consulta e fecha qualquer sessão da loja. A sessão grava quem fechou (`closed_by`).
- **Sessão de outro dia:** não há fechamento automático. Enquanto ela não for fechada, continua sendo a sessão aberta do operador.

| Método | Caminho | Uso |
| ------ | ------- | --- |
| POST | `/cash-sessions` | Abrir caixa com o valor inicial |
| GET | `/cash-sessions/current` | Sessão aberta do usuário na loja selecionada, mesmo que aberta em outro dia |
| GET | `/cash-sessions?from=&to=` | Histórico de sessões |
| POST | `/cash-sessions/:id/movements` | Registrar entrada ou saída manual; exige o cabeçalho `Idempotency-Key` |
| GET | `/cash-sessions/:id/summary` | Resumo para o fechamento |
| POST | `/cash-sessions/:id/close` | Fechar o caixa e calcular a diferença |
| DB | `cash_sessions` | Sessões de caixa: loja, usuário, status (`open`, `closed`), valor inicial, valor informado, valor esperado, diferença, `opened_at`, `closed_at`, `closed_by` |
| DB | `cash_movements` | Entradas, saídas, vendas e estornos, em centavos inteiros; `idempotency_key` com índice único em (`tenant_id`, `idempotency_key`) quando preenchida |
| DB | `sale_payments` | Base dos valores recebidos por modalidade |

## Critérios de aceite

- **CA-1** · Dado um operador sem sessão aberta, quando informar valor inicial válido e abrir o caixa, então a API deverá responder `201` e gravar uma sessão com status `open`, usuário, loja e horário de abertura.
- **CA-2** · Dado um operador com sessão aberta na mesma loja, quando tentar abrir outra sessão, então a API deverá responder `409` e a tela deverá exibir “Você já possui um caixa aberto”.
- **CA-3** · Dado um operador com sessão aberta, quando registrar entrada ou saída manual com valor positivo e descrição, então deverá ser criada uma linha em `cash_movements` vinculada à sessão e ao usuário.
- **CA-4** · Dado um valor de movimentação igual ou inferior a zero, quando tentar registrá-lo, então a API deverá responder `400` e nenhuma movimentação deverá ser criada.
- **CA-5** · Dado uma sessão com valor inicial R$ 100,00, vendas de R$ 80,00 em dinheiro e R$ 50,00 em PIX, entrada manual de R$ 20,00 e saída manual de R$ 50,00, quando abrir o fechamento, então o resumo deverá apresentar valor inicial R$ 100,00, dinheiro R$ 80,00, PIX R$ 50,00, entradas R$ 20,00, saídas R$ 50,00 e valor esperado em dinheiro R$ 150,00.
- **CA-6** · Dado o valor esperado em dinheiro de R$ 150,00 e o operador informando R$ 145,00, quando confirmar o fechamento, então a sessão deverá ser gravada com status `closed`, `difference: -500` e `differenceFormatted: "-R$ 5,00"`.
- **CA-7** · Dado uma sessão fechada, quando tentar registrar nova movimentação nela, então a API deverá responder `422`, a tela deverá exibir “Este caixa está fechado” e nada deverá ser gravado.
- **CA-8** · Dado um operador sem sessão aberta, quando abrir a tela de caixa, então deverá ser exibido o estado “Nenhum caixa aberto” e a ação “Abrir caixa”.
- **CA-9** · Dado um operador, quando chamar `GET /cash-sessions/:id/summary` ou `POST /cash-sessions/:id/close` da sessão de outro operador, então a API deverá responder `403`.
- **CA-10** · Dado um fechamento confirmado, quando consultar o histórico da sessão, então os valores informados e calculados, a diferença, quem abriu, quem fechou e os horários deverão permanecer disponíveis, e a API não deverá oferecer operação que os altere.
- **CA-11** · Dado uma movimentação manual registrada com resposta `201`, quando a mesma requisição for repetida com o mesmo `Idempotency-Key` e o mesmo corpo, então a API deverá responder `200` com a movimentação original, e deverá existir somente uma linha em `cash_movements`.
- **CA-12** · Dado uma movimentação manual já registrada com um `Idempotency-Key`, quando chegar outra requisição com a mesma chave e corpo diferente, então a API deverá responder `422`, a tela deverá exibir “Esta operação já foi registrada com outros dados” e nada deverá ser gravado.
- **CA-13** · Dado um operador com sessão aberta em 02/12 às 08:00, quando abrir a tela de caixa em 03/12, então a tela deverá exibir “Você tem um caixa aberto desde 02/12 às 08:00” e a ação “Fechar caixa”, sem fechar a sessão automaticamente.
- **CA-14** · Dado uma sessão com valor esperado em dinheiro de R$ 150,00, quando registrar uma saída manual de R$ 200,00, então a API deverá responder `422`, a tela deverá exibir “Valor maior que o dinheiro disponível no caixa” e nada deverá ser gravado.
- **CA-15** · Dado a sessão aberta de um operador, quando um administrador da mesma loja fechá-la, então a sessão deverá ser gravada com status `closed` e `closed_by` igual ao administrador.

## Fora de escopo

- Cadastro de terminais e caixa compartilhado entre operadores.
- Conferência de PIX e cartões no fechamento.
- Fechamento automático de sessões antigas.
- Conciliação bancária.
- Integração automática com adquirentes.
- Sangria ou suprimento via hardware de caixa.
- Gestão de contas a pagar e a receber.
- Fechamento fiscal.

## Riscos e perguntas

- A sessão de caixa será individual por operador ou compartilhada por terminal? Decidido em 2026-12-03: individual por operador e loja. Dois operadores no mesmo computador abrem dois caixas.
- Pagamentos em cartão e PIX entram no saldo físico ou só no resumo financeiro? Decidido em 2026-12-03: só no resumo; o valor esperado e a diferença são em dinheiro.
- O administrador poderá fechar o caixa de outro operador? Decidido em 2026-12-03: sim, gravando `closed_by` (CA-15); o operador só opera a própria sessão (CA-9).
- O que fazer com caixa esquecido aberto de um dia para o outro? Decidido em 2026-12-03: sem fechamento automático; a tela avisa e leva ao fechamento (CA-13). A data e a hora usam o fuso da loja (SPEC-007).
- Movimentações manuais exigem chave de idempotência? Decidido em 2026-12-03: sim, no mesmo padrão de `POST /sales` (ADR-010). Abrir caixa não exige: uma segunda abertura já recebe `409` (CA-2).

## Implementação

Branch `20-controlar-abertura-e-fechamento-de-caixa`. Schema em `database/005-sessoes-de-caixa.sql`.

| Critério | Teste | Situação |
| -------- | ----- | -------- |
| CA-1 | `apps/api/src/cash-sessions/cash-sessions.controller.test.ts` | ✅ |
| CA-2 | API: `apps/api/src/cash-sessions/cash-sessions.controller.test.ts`; tela: `apps/web/src/cash-sessions/CaixaPage.test.tsx` | ✅ |
| CA-3 | `apps/api/src/cash-sessions/cash-sessions.controller.test.ts` | ✅ (entrada e saída) |
| CA-4 | `apps/api/src/cash-sessions/cash-sessions.controller.test.ts` | ✅ (zero e negativo) |
| CA-5 | API: `apps/api/src/cash-sessions/cash-sessions.controller.test.ts`; tela: `apps/web/src/cash-sessions/CaixaPage.test.tsx` | ✅ valor inicial, vendas em dinheiro, entradas, saídas e esperado; ⏸ PIX e cartões, que vêm de `sale_payments` (SPEC-004): o resumo devolve 0 até lá |
| CA-6 | `apps/api/src/cash-sessions/cash-sessions.controller.test.ts` | ✅ |
| CA-7 | API: `apps/api/src/cash-sessions/cash-sessions.controller.test.ts`; tela: `apps/web/src/cash-sessions/CaixaPage.test.tsx` | ✅ |
| CA-8 | `apps/web/src/cash-sessions/CaixaPage.test.tsx` | ✅ |
| CA-9 | `apps/api/src/cash-sessions/cash-sessions.controller.test.ts` | ✅ (resumo e fechamento) |
| CA-10 | `apps/api/src/cash-sessions/cash-sessions.controller.test.ts` | ✅ (histórico; `PATCH` e `DELETE` não existem; o banco recusa alterar a sessão fechada) |
| CA-11 | `apps/api/src/cash-sessions/cash-sessions.controller.test.ts` | ✅ |
| CA-12 | API: `apps/api/src/cash-sessions/cash-sessions.controller.test.ts`; tela: `apps/web/src/cash-sessions/CaixaPage.test.tsx` | ✅ |
| CA-13 | API: `apps/api/src/cash-sessions/cash-sessions.controller.test.ts`; tela: `apps/web/src/cash-sessions/CaixaPage.test.tsx` | ✅ |
| CA-14 | API: `apps/api/src/cash-sessions/cash-sessions.controller.test.ts`; tela: `apps/web/src/cash-sessions/CaixaPage.test.tsx` | ✅ |
| CA-15 | `apps/api/src/cash-sessions/cash-sessions.controller.test.ts` | ✅ |

Notas:

- Os campos JSON da sessão são `openingAmount`, `countedAmount`, `expectedAmount` e `difference`, cada um com o seu `*Formatted`, mais `user`, `closedBy`, `openedAt` e `closedAt`. Para o aviso do CA-13, a sessão traz `openedAtFormatted` ("02/12 às 08:00") e `openedOnAnotherDay`, calculados no fuso da loja (`store_settings.timezone`).
- O resumo (`GET /cash-sessions/:id/summary`) traz `openingAmount`, `cashSales`, `pixSales`, `creditCardSales`, `debitCardSales`, `manualEntries`, `manualWithdrawals`, `cashRefunds` e `expectedCash`, cada um com o seu `*Formatted`.
- `cash_movements.type` aceita `entry` e `withdrawal` (manuais) e `sale` e `refund`, que a SPEC-004 e a SPEC-006 vão gravar. Nos testes, as vendas em dinheiro entram direto no banco.
- `POST /cash-sessions/:id/movements` recebe `type` (`entry` ou `withdrawal`), `amount` (centavos) e `description`. Só quem abriu o caixa o movimenta; outro usuário, mesmo administrador, recebe `403`.
- Sem caixa aberto, `GET /cash-sessions/current` responde `404` "Nenhum caixa aberto". Fechar um caixa já fechado responde `409` "Este caixa já está fechado" (estado já alcançado, ADR-011). O fechamento responde `200` com a sessão.
- Além da API, o banco recusa alterar uma sessão fechada e gravar movimentação nela (triggers do `005-sessoes-de-caixa.sql`). O resumo de uma sessão fechada traz o esperado gravado no fechamento.
- `GET /cash-sessions` aceita `from` e `to` (AAAA-MM-DD, dia de abertura no fuso da loja). O operador vê só as próprias sessões; o administrador, todas as da loja. A tela filtra pelas datas "De" e "Até" e abre com os últimos 30 dias, de hoje − 29 até hoje no fuso da loja (#37, decidido em 2026-12-14); com uma data vazia, ela não busca o histórico.

---

Conferência antes de aprovar (ou rode a skill `revisar-spec`):

- [x] Todo critério vira um teste automático sem interpretação
- [x] Há pelo menos um caso de erro (recusa, sem permissão, dado inválido) e um de borda (lista vazia, limite, fuso, tela estreita)
- [x] Todo endpoint ou integração citado existe no contrato, ou está em "Pendências de outros times"
- [x] "Fora de escopo" tem pelo menos um item
- [x] Nenhuma pergunta aberta bloqueia o `CA-1`
