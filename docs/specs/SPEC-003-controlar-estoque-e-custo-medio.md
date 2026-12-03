# SPEC-003 · Controlar estoque e custo médio

- **Situação:** rascunho
- **Dono:** responsável pelo produto
- **Data:** 2026-12-03
- **Issue:** —
- **Tipo:** feat
- **Área:** estoque / movimentações / custos (API e web)
- **Origem:** conversa de definição do produto (2026-12-03)
- **ADRs relacionados:** ADR-009 (valores e quantidades como inteiros), ADR-010 (idempotência), ADR-011 (convenção de status HTTP)

## Problema

A loja precisa saber quantas unidades possui e quanto cada unidade representa em custo de aquisição. Sem histórico de movimentações e um critério consistente de valorização, o saldo físico pode divergir do sistema e a rentabilidade calculada pode ficar incorreta.

## Quem usa

- Administrador: registra entradas, saídas, ajustes e inventários; consulta custo e valorização.
- Operador: consulta disponibilidade no PDV, sem alterar estoque manualmente.
- Uso diário para entradas, correções e consultas; desktop e tablet.

## Contratos e integrações

O projeto ainda não tem API nem banco. Os endpoints da API (NestJS) e as tabelas do PostgreSQL abaixo são contratos propostos, a criar nesta implementação; as tabelas são definidas em script SQL. Cada operação que altera saldo roda numa transação do PostgreSQL, com bloqueio da linha do produto.

| Método | Caminho | Uso |
| ------ | ------- | --- |
| POST | `/stock/entries` | Registrar entrada e recalcular o custo médio; exige o cabeçalho `Idempotency-Key` |
| POST | `/stock/adjustments` | Registrar ajuste positivo ou negativo, auditado; exige o cabeçalho `Idempotency-Key` |
| GET | `/products/:id/stock-movements` | Histórico de movimentações do produto |
| DB | `products.current_stock`, `products.average_cost` | Saldo em milésimos da unidade e custo médio em centésimos de centavo |
| DB | `stock_movements` | Livro de movimentações imutáveis; `idempotency_key` com índice único em (`tenant_id`, `idempotency_key`) quando preenchida |

Representação dos valores (decidido em 2026-12-03):

- **Quantidades:** inteiros em milésimos da unidade do produto (1 un = `1000`; 1,250 kg = `1250`). Produto vendido por unidade só aceita múltiplos de `1000`.
- **Custo médio:** inteiro em centésimos de centavo (R$ 3,3333 = `33333`), para não acumular arredondamento a cada entrada. Ele é arredondado para centavos, meio para cima, só ao ser exibido e ao ser copiado para a venda (`sale_items.unit_cost`).
- **Demais valores em dinheiro** (custo da entrada, preços): centavos inteiros, conforme o índice das specs.
- A API devolve cada valor também como texto formatado (ex.: `quantityFormatted: "1,250 kg"`, `averageCostFormatted: "R$ 3,33"`).

## Critérios de aceite

- **CA-1** · Dado um produto com saldo 10 e custo médio R$ 20,00, quando registrar entrada de 10 unidades a R$ 30,00, então o saldo deverá ser 20 e o custo médio deverá ser R$ 25,00.
- **CA-2** · Dado um produto com saldo positivo, quando registrar uma saída de estoque, então o saldo deverá diminuir pela quantidade informada e o custo médio unitário deverá permanecer inalterado.
- **CA-3** · Dado um produto sem saldo, quando registrar uma entrada com custo unitário válido, então o novo custo médio deverá ser igual ao custo unitário da entrada.
- **CA-4** · Dado um produto com saldo 5, quando tentar registrar uma saída de 6 unidades com estoque negativo desabilitado, então a API deverá responder `422`, a tela deverá exibir “Estoque insuficiente” e o saldo deverá permanecer 5.
- **CA-5** · Dado um administrador, quando registrar um ajuste, então deverá ser gravada em `stock_movements` uma linha com tipo, quantidade, saldo anterior, saldo posterior, motivo, usuário e data/hora.
- **CA-6** · Dado um operador sem permissão de estoque, quando chamar `POST /stock/adjustments`, então a API deverá responder `403` e nenhuma movimentação deverá ser criada.
- **CA-7** · Dado que não existam movimentações para o produto, quando abrir o histórico, então deverá ser exibido “Nenhuma movimentação encontrada”.
- **CA-8** · Dado duas requisições simultâneas que, somadas, consumiriam mais que o saldo de um mesmo produto com estoque negativo desabilitado, quando forem processadas, então uma delas deverá ser recusada com `422` e o saldo final não poderá ficar negativo.
- **CA-9** · Dado uma entrada com quantidade zero, quantidade negativa ou custo unitário negativo, quando tentar confirmar, então a API deverá responder `400` e nenhuma movimentação deverá ser criada.
- **CA-10** · Dado um produto com saldo 0, quando registrar uma entrada de 3 unidades com custo total R$ 10,00, então `products.average_cost` deverá ser gravado como `33333` e a API deverá devolver `averageCostFormatted: "R$ 3,33"`.
- **CA-11** · Dado um produto com saldo 3 e custo médio `33333`, quando registrar outra entrada de 3 unidades com custo total R$ 10,00, então o custo médio deverá continuar `33333`, sem diferença acumulada de arredondamento.
- **CA-12** · Dado um produto vendido por quilo, quando registrar uma entrada de 1,250 kg, então `current_stock` deverá aumentar `1250` e a API deverá devolver `quantityFormatted: "1,250 kg"`.
- **CA-13** · Dado um produto vendido por unidade, quando registrar uma entrada de quantidade fracionária (ex.: `1500`), então a API deverá responder `400` e nenhuma movimentação deverá ser criada.
- **CA-14** · Dado uma entrada ou ajuste registrado com resposta `201`, quando a mesma requisição for repetida com o mesmo `Idempotency-Key` e o mesmo corpo, então a API deverá responder `200` com a movimentação original, e o saldo e o custo médio não deverão mudar de novo.
- **CA-15** · Dado uma entrada ou ajuste já registrado com um `Idempotency-Key`, quando chegar outra requisição com a mesma chave e corpo diferente, então a API deverá responder `422`, a tela deverá exibir “Esta operação já foi registrada com outros dados” e nada deverá ser gravado.

## Fora de escopo

- Pedido de compra e aprovação de compras.
- Cadastro e gestão de fornecedores.
- Lote, validade, número de série e rastreabilidade regulatória.
- Transferência entre lojas.
- Estoque consignado.

## Riscos e perguntas

- O custo de entrada incluirá frete, impostos e despesas acessórias ou somente o custo informado da mercadoria? Bloqueia CA-1 e a definição do campo `unit_cost`.
- Será permitido estoque negativo por configuração? A spec assume desabilitado por padrão; bloqueia CA-4 e CA-8.
- Como banco e API representarão valores em dinheiro? Decidido em 2026-12-03: como inteiros em centavos, com a API devolvendo também o texto formatado para quem usa. Vale para todas as specs com valores; pede um ADR.
- Qual a precisão e o arredondamento do custo médio? Decidido em 2026-12-03: guardado em centésimos de centavo e arredondado para centavos, meio para cima, só ao ser exibido e ao ser copiado para a venda.
- Como representar quantidades fracionárias? Decidido em 2026-12-03: inteiros em milésimos da unidade do produto, para todos os produtos.
- Entradas e ajustes exigem chave de idempotência? Decidido em 2026-12-03: sim, no mesmo padrão de `POST /sales` (SPEC-004).
- Como tratar o cancelamento de uma venda feita antes de entradas posteriores? Bloqueia a regra de reversão de custo e deve ser decidido junto com a SPEC-006.

---

Conferência antes de aprovar (ou rode a skill `revisar-spec`):

- [ ] Todo critério vira um teste automático sem interpretação
- [ ] Há pelo menos um caso de erro (recusa, sem permissão, dado inválido) e um de borda (lista vazia, limite, fuso, tela estreita)
- [ ] Todo endpoint ou integração citado existe no contrato, ou está em "Pendências de outros times"
- [x] "Fora de escopo" tem pelo menos um item
- [ ] Nenhuma pergunta aberta bloqueia o `CA-1`
