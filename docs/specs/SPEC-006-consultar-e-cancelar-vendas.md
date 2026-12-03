# SPEC-006 · Consultar e cancelar vendas

- **Situação:** rascunho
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

- Operador: consulta as próprias vendas e seus detalhes, conforme permissão.
- Administrador: consulta as vendas da loja e autoriza cancelamentos.
- Uso diário ou eventual em desktop e tablet.

## Contratos e integrações

O projeto ainda não tem API nem banco. Os endpoints da API (NestJS) e as tabelas do PostgreSQL abaixo são contratos propostos, a criar nesta implementação; as tabelas são definidas em script SQL. O cancelamento grava o novo status e todas as reversões numa única transação do PostgreSQL.

| Método | Caminho | Uso |
| ------ | ------- | --- |
| GET | `/sales?from=&to=&status=` | Histórico de vendas com filtros |
| GET | `/sales/:id` | Detalhe da venda |
| POST | `/sales/:id/cancel` | Cancelar a venda e gerar as reversões |
| DB | `sales` | Cabeçalho, status e totais |
| DB | `sale_items` | Itens e custos históricos |
| DB | `sale_payments` | Pagamentos da venda |
| DB | `stock_movements` | Movimentação inversa de estoque |
| DB | `cash_movements` | Registro de estorno no caixa |

## Critérios de aceite

- **CA-1** · Dado que existam vendas no período selecionado, quando abrir o histórico, então a listagem deverá exibir número, data/hora, operador, total, forma de pagamento e status.
- **CA-2** · Dado um filtro por período e status, quando aplicá-lo, então a listagem deverá retornar somente as vendas que atendam a todos os filtros.
- **CA-3** · Dado uma venda existente, quando abri-la, então a tela deverá exibir itens, quantidades, preços praticados, descontos, pagamentos e custo histórico armazenado.
- **CA-4** · Dado uma venda concluída e um administrador autorizado, quando informar o motivo e confirmar o cancelamento, então a venda deverá mudar para status `cancelled` e registrar usuário, data/hora e motivo.
- **CA-5** · Dado uma venda cancelada, quando o cancelamento for confirmado, então deverão ser criadas movimentações inversas em `stock_movements` e registros de estorno em `cash_movements`, sem apagar nem alterar os registros originais.
- **CA-6** · Dado uma venda já cancelada, quando chamar `POST /sales/:id/cancel` novamente, então a API deverá responder `409` e nenhuma nova reversão deverá ser criada.
- **CA-7** · Dado um operador sem permissão de cancelamento, quando chamar `POST /sales/:id/cancel`, então a API deverá responder `403` e a venda deverá permanecer concluída.
- **CA-8** · Dado um cancelamento sem motivo, quando tentar confirmá-lo, então a API deverá responder `400` e a tela deverá exibir “Informe o motivo do cancelamento”.
- **CA-9** · Dado que não existam vendas para os filtros informados, quando consultar o histórico, então deverá ser exibido “Nenhuma venda encontrada”.
- **CA-10** · Dado uma venda com itens cujo custo médio mudou depois da venda, quando consultar seu detalhe, então o custo histórico e o lucro bruto original deverão permanecer inalterados.

## Fora de escopo

- Devolução parcial ou troca de produtos.
- Emissão de nota fiscal de devolução.
- Estorno automático em adquirentes ou bancos.
- Edição de venda concluída.
- Reabertura de caixa fechado.

## Riscos e perguntas

- O cancelamento poderá ocorrer depois do fechamento do caixa? Bloqueia CA-5 e a regra de lançamento do estorno.
- O cancelamento devolverá os itens ao estoque sempre, ou haverá opção de não retorno por avaria? Bloqueia CA-5.
- Como reconciliar o custo médio quando uma venda antiga é cancelada depois de novas entradas e saídas? Bloqueia CA-5 e o cálculo de custo médio da SPEC-003. A reversão deverá preservar o custo histórico; a política de revalorização precisa ser decidida.

---

Conferência antes de aprovar (ou rode a skill `revisar-spec`):

- [ ] Todo critério vira um teste automático sem interpretação
- [ ] Há pelo menos um caso de erro (recusa, sem permissão, dado inválido) e um de borda (lista vazia, limite, fuso, tela estreita)
- [ ] Todo endpoint ou integração citado existe no contrato, ou está em "Pendências de outros times"
- [x] "Fora de escopo" tem pelo menos um item
- [ ] Nenhuma pergunta aberta bloqueia o `CA-1`
