# SPEC-006 · Consultar e cancelar vendas

- **Situação:** aprovada
- **Dono:** responsável pelo produto
- **Data:** 2026-12-03
- **Issue:** —
- **Tipo:** feat
- **Área:** vendas / histórico / estornos (API e web)
- **Origem:** conversa de definição do produto (2026-12-03)
- **ADRs relacionados:** ADR-009 (valores e quantidades como inteiros), ADR-011 (convenção de status HTTP)

## Problema

A loja precisa localizar vendas anteriores, conferir seus itens e pagamentos e corrigir operações canceladas sem apagar o histórico. Sem rastreabilidade, o estoque e os valores do caixa podem deixar de corresponder às vendas efetivamente realizadas.

## Quem usa

- Operador: consulta as próprias vendas e cancela a própria venda enquanto o caixa em que ela foi feita estiver aberto.
- Administrador: consulta todas as vendas da loja e cancela qualquer venda dela.
- Uso diário ou eventual em desktop e tablet.

## Contratos e integrações

O projeto ainda não tem API nem banco. Os endpoints da API (NestJS) e as tabelas do PostgreSQL abaixo são contratos propostos, a criar nesta implementação; as tabelas são definidas em script SQL. O cancelamento grava o novo status e todas as reversões numa única transação do PostgreSQL. Depende das vendas (SPEC-004), do custo médio (SPEC-003) e do caixa (SPEC-005).

Regras do cancelamento (decidido em 2026-12-03):

- **Quem cancela:** o operador cancela só a própria venda e só enquanto a sessão de caixa dela estiver aberta; o administrador cancela qualquer venda da loja. O motivo é sempre obrigatório.
- **Estoque:** os itens sempre voltam ao estoque da loja, como entrada com o custo histórico do item (`sale_items.unit_cost`), recalculando o custo médio (SPEC-003).
- **Caixa:** o estorno entra na sessão da venda, se ela ainda estiver aberta; senão, na sessão aberta de quem cancela; sem nenhuma das duas, o cancelamento é recusado. Só o estorno em dinheiro altera o valor esperado; o de PIX e cartões é registrado como informação. Venda feita sem sessão de caixa (loja que não exige caixa, SPEC-004) não gera estorno de caixa.
- **Histórico:** o operador vê só as vendas que registrou; o administrador vê todas as da loja. A tela abre filtrada pelo dia de hoje, no fuso da loja (SPEC-007).

| Método | Caminho | Uso |
| ------ | ------- | --- |
| GET | `/sales?from=&to=&status=` | Histórico de vendas com filtros |
| GET | `/sales/:id` | Detalhe da venda |
| POST | `/sales/:id/cancel` | Cancelar a venda, com motivo, e gerar as reversões |
| DB | `sales` | Cabeçalho, status e totais; no cancelamento, usuário, data/hora e motivo |
| DB | `sale_items` | Itens e custos históricos |
| DB | `sale_payments` | Pagamentos da venda |
| DB | `product_stocks` | Saldo e custo médio da loja (SPEC-002) |
| DB | `stock_movements` | Movimentação inversa de estoque |
| DB | `cash_movements` | Registro de estorno no caixa |

## Critérios de aceite

- **CA-1** · Dado que existam vendas no período selecionado, quando um administrador abrir o histórico, então a listagem deverá exibir número, data/hora, operador, total, forma de pagamento e status.
- **CA-2** · Dado um filtro por período e status, quando aplicá-lo, então a listagem deverá retornar somente as vendas que atendam a todos os filtros.
- **CA-3** · Dado uma venda existente, quando abri-la, então a tela deverá exibir itens, quantidades, preços praticados, descontos, pagamentos e custo histórico armazenado.
- **CA-4** · Dado uma venda concluída e um administrador, quando informar o motivo e confirmar o cancelamento, então a venda deverá mudar para status `cancelled` e registrar usuário, data/hora e motivo.
- **CA-5** · Dado uma venda com pagamento em dinheiro cancelada, quando o cancelamento for confirmado, então deverão ser criadas movimentações inversas em `stock_movements` e um estorno em `cash_movements`, sem apagar nem alterar os registros originais.
- **CA-6** · Dado uma venda já cancelada, quando chamar `POST /sales/:id/cancel` novamente, então a API deverá responder `409` e nenhuma nova reversão deverá ser criada.
- **CA-7** · Dado um operador, quando chamar `POST /sales/:id/cancel` para uma venda de outro operador, ou para uma venda própria cuja sessão de caixa já foi fechada, então a API deverá responder `403` e a venda deverá permanecer concluída.
- **CA-8** · Dado um cancelamento sem motivo, quando tentar confirmá-lo, então a API deverá responder `400` e a tela deverá exibir “Informe o motivo do cancelamento”.
- **CA-9** · Dado que não existam vendas para os filtros informados, quando consultar o histórico, então deverá ser exibido “Nenhuma venda encontrada”.
- **CA-10** · Dado uma venda com itens cujo custo médio mudou depois da venda, quando consultar seu detalhe, então o custo histórico e o lucro bruto original deverão permanecer inalterados.
- **CA-11** · Dado vendas de dois operadores na mesma loja, quando um deles chamar `GET /sales`, então a resposta deverá conter só as vendas registradas por ele.
- **CA-12** · Dado uma venda cuja sessão de caixa já foi fechada e um administrador sem caixa aberto, quando confirmar o cancelamento, então a API deverá responder `422`, a tela deverá exibir “Abra o caixa para registrar o estorno” e a venda deverá permanecer concluída.
- **CA-13** · Dado um operador com caixa aberto e uma venda dele registrada nessa sessão, quando informar o motivo e confirmar o cancelamento, então a venda deverá mudar para `cancelled` e o estorno deverá entrar na mesma sessão.
- **CA-14** · Dado uma venda cuja sessão de caixa já foi fechada e um administrador com caixa aberto, quando confirmar o cancelamento, então o estorno deverá entrar na sessão do administrador, e a sessão fechada não deverá mudar.

## Fora de escopo

- Devolução parcial ou troca de produtos.
- Cancelamento sem retorno ao estoque (avaria).
- Emissão de nota fiscal de devolução.
- Estorno automático em adquirentes ou bancos.
- Edição de venda concluída.
- Reabertura de caixa fechado.

## Riscos e perguntas

- O cancelamento poderá ocorrer depois do fechamento do caixa? Decidido em 2026-12-03: sim, pelo administrador; o estorno vai para a sessão aberta de quem cancela, e sem caixa aberto é recusado (CA-12, CA-14).
- O cancelamento devolverá os itens ao estoque sempre? Decidido em 2026-12-03: sempre; avaria fica fora de escopo.
- Como reconciliar o custo médio quando uma venda antiga é cancelada depois de novas entradas e saídas? Decidido em 2026-12-03: a quantidade volta como entrada com o custo histórico do item, recalculando a média ponderada (SPEC-003 CA-17).
- Quem pode cancelar? Decidido em 2026-12-03: o operador cancela a própria venda com o caixa dela aberto; depois, só o administrador. O risco de o operador cancelar uma venda em dinheiro e ficar com o valor é controlado pelo motivo obrigatório e pelo registro de quem cancelou.
- O que o operador vê no histórico? Decidido em 2026-12-03: só as próprias vendas (CA-11).

---

Conferência antes de aprovar (ou rode a skill `revisar-spec`):

- [x] Todo critério vira um teste automático sem interpretação
- [x] Há pelo menos um caso de erro (recusa, sem permissão, dado inválido) e um de borda (lista vazia, limite, fuso, tela estreita)
- [x] Todo endpoint ou integração citado existe no contrato, ou está em "Pendências de outros times"
- [x] "Fora de escopo" tem pelo menos um item
- [x] Nenhuma pergunta aberta bloqueia o `CA-1`
