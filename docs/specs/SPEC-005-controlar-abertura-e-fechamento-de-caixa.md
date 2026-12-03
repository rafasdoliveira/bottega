# SPEC-005 · Controlar abertura e fechamento de caixa

- **Situação:** rascunho
- **Dono:** responsável pelo produto
- **Data:** 2026-12-03
- **Issue:** —
- **Tipo:** feat
- **Área:** caixa / movimentações financeiras (API e web)
- **Origem:** conversa de definição do produto (2026-12-03)
- **ADRs relacionados:** ADR-009 (valores e quantidades como inteiros), ADR-010 (idempotência), ADR-011 (convenção de status HTTP)

## Problema

A loja precisa controlar o valor disponível no caixa durante o expediente e comparar o valor esperado com o valor contado no fechamento. Sem registro de abertura, entradas, saídas e pagamentos por modalidade, as diferenças de caixa ficam difíceis de identificar e auditar.

## Quem usa

- Operador: abre, movimenta e fecha o próprio caixa.
- Administrador: consulta sessões e pode autorizar operações excepcionais.
- Uso diário, por expediente, em desktop e tablet.

## Contratos e integrações

O projeto ainda não tem API nem banco. Os endpoints da API (NestJS) e as tabelas do PostgreSQL abaixo são contratos propostos, a criar nesta implementação; as tabelas são definidas em script SQL.

| Método | Caminho | Uso |
| ------ | ------- | --- |
| POST | `/cash-sessions` | Abrir caixa com o valor inicial |
| GET | `/cash-sessions/current` | Sessão aberta do usuário na loja selecionada |
| GET | `/cash-sessions?from=&to=` | Histórico de sessões |
| POST | `/cash-sessions/:id/movements` | Registrar entrada ou saída manual; exige o cabeçalho `Idempotency-Key` |
| GET | `/cash-sessions/:id/summary` | Resumo para o fechamento |
| POST | `/cash-sessions/:id/close` | Fechar o caixa e calcular as diferenças |
| DB | `cash_sessions` | Sessões de caixa e seus estados |
| DB | `cash_movements` | Entradas, saídas, vendas e estornos, em centavos inteiros; `idempotency_key` com índice único em (`tenant_id`, `idempotency_key`) quando preenchida |
| DB | `sale_payments` | Base dos valores recebidos por modalidade |

## Critérios de aceite

- **CA-1** · Dado um operador sem sessão aberta, quando informar valor inicial válido e abrir o caixa, então a API deverá responder `201` e gravar uma sessão com status `open`, usuário, loja e horário de abertura.
- **CA-2** · Dado um operador com sessão aberta na mesma loja, quando tentar abrir outra sessão, então a API deverá responder `409` e a tela deverá exibir “Você já possui um caixa aberto”.
- **CA-3** · Dado um operador com sessão aberta, quando registrar entrada ou saída manual com valor positivo e descrição, então deverá ser criada uma linha em `cash_movements` vinculada à sessão e ao usuário.
- **CA-4** · Dado um valor de movimentação igual ou inferior a zero, quando tentar registrá-lo, então a API deverá responder `400` e nenhuma movimentação deverá ser criada.
- **CA-5** · Dado uma sessão com vendas e movimentações registradas, quando abrir o fechamento, então o resumo deverá apresentar valor inicial, totais por forma de pagamento, entradas, saídas e valor esperado em dinheiro.
- **CA-6** · Dado o valor esperado em dinheiro de R$ 150,00 e o operador informando R$ 145,00, quando confirmar o fechamento, então a sessão deverá ser gravada com status `closed` e diferença de -R$ 5,00.
- **CA-7** · Dado uma sessão fechada, quando tentar registrar nova movimentação ou venda vinculada a ela, então a API deverá responder `422` e nada deverá ser gravado.
- **CA-8** · Dado um operador sem sessão aberta, quando abrir a tela de caixa, então deverá ser exibido o estado “Nenhum caixa aberto” e a ação “Abrir caixa”.
- **CA-9** · Dado um usuário sem permissão para operar determinada sessão, quando chamar `GET /cash-sessions/:id/summary` ou `POST /cash-sessions/:id/close` dessa sessão, então a API deverá responder `403`.
- **CA-10** · Dado um fechamento confirmado, quando consultar o histórico da sessão, então os valores informados e calculados, a diferença, o usuário e os horários deverão permanecer disponíveis, e a API não deverá oferecer operação que os altere.
- **CA-11** · Dado uma movimentação manual registrada com resposta `201`, quando a mesma requisição for repetida com o mesmo `Idempotency-Key` e o mesmo corpo, então a API deverá responder `200` com a movimentação original, e deverá existir somente uma linha em `cash_movements`.
- **CA-12** · Dado uma movimentação manual já registrada com um `Idempotency-Key`, quando chegar outra requisição com a mesma chave e corpo diferente, então a API deverá responder `422`, a tela deverá exibir “Esta operação já foi registrada com outros dados” e nada deverá ser gravado.

## Fora de escopo

- Conciliação bancária.
- Integração automática com adquirentes.
- Sangria ou suprimento via hardware de caixa.
- Gestão de contas a pagar e a receber.
- Fechamento fiscal.

## Riscos e perguntas

- A sessão de caixa será individual por operador ou compartilhada por terminal? A regra inicial é individual por operador e loja; bloqueia CA-1 e CA-2.
- Pagamentos em cartão e PIX entram no saldo físico ou só no resumo financeiro? A spec assume que somente dinheiro compõe o valor esperado em espécie; bloqueia CA-5 e CA-6.
- O administrador poderá fechar o caixa de outro operador? Bloqueia CA-9 e as permissões de exceção.
- Movimentações manuais exigem chave de idempotência? Decidido em 2026-12-03: sim, no mesmo padrão de `POST /sales` (SPEC-004). Abrir caixa não exige: uma segunda abertura já recebe `409` (CA-2).

---

Conferência antes de aprovar (ou rode a skill `revisar-spec`):

- [ ] Todo critério vira um teste automático sem interpretação
- [ ] Há pelo menos um caso de erro (recusa, sem permissão, dado inválido) e um de borda (lista vazia, limite, fuso, tela estreita)
- [ ] Todo endpoint ou integração citado existe no contrato, ou está em "Pendências de outros times"
- [x] "Fora de escopo" tem pelo menos um item
- [ ] Nenhuma pergunta aberta bloqueia o `CA-1`
