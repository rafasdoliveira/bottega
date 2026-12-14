# SPEC-003 · Controlar estoque e custo médio

- **Situação:** implementada
- **Dono:** responsável pelo produto
- **Data:** 2026-12-03
- **Issue:** #18
- **Tipo:** feat
- **Área:** estoque / movimentações / custos (API e web)
- **Origem:** conversa de definição do produto (2026-12-03)
- **ADRs relacionados:** ADR-009 (valores e quantidades como inteiros), ADR-010 (idempotência), ADR-011 (convenção de status HTTP)

## Problema

A loja precisa saber quantas unidades possui e quanto cada unidade representa em custo de aquisição. Sem histórico de movimentações e um critério consistente de valorização, o saldo físico pode divergir do sistema e a rentabilidade calculada pode ficar incorreta.

## Quem usa

- Administrador: registra entradas e ajustes; consulta custo e valorização.
- Operador: consulta o saldo no PDV, sem alterar estoque.
- Uso diário para entradas, correções e consultas; desktop e tablet.

## Contratos e integrações

O projeto ainda não tem API nem banco. Os endpoints da API (NestJS) e as tabelas do PostgreSQL abaixo são contratos propostos, a criar nesta implementação; as tabelas são definidas em script SQL. O saldo e o custo médio são da loja selecionada (`X-Store-Id`), na tabela `product_stocks` da SPEC-002. Cada operação que altera saldo roda numa transação do PostgreSQL, com bloqueio da linha de `product_stocks`.

| Método | Caminho | Uso |
| ------ | ------- | --- |
| POST | `/stock/entries` | Registrar entrada (`productId`, `quantity`, `totalCost`) e recalcular o custo médio; exige o cabeçalho `Idempotency-Key` |
| POST | `/stock/adjustments` | Registrar ajuste positivo ou negativo (`productId`, `quantity` com sinal, `reason`), auditado; exige o cabeçalho `Idempotency-Key` |
| GET | `/products/:id/stock-movements` | Histórico de movimentações do produto na loja selecionada |
| DB | `product_stocks.current_stock`, `product_stocks.average_cost` | Saldo da loja em milésimos da unidade e custo médio em centésimos de centavo |
| DB | `store_settings.allow_negative_stock` | Permite saldo negativo na loja (SPEC-008); desligado por padrão |
| DB | `stock_movements` | Livro de movimentações imutáveis, com `store_id`; `idempotency_key` com índice único em (`tenant_id`, `idempotency_key`) quando preenchida |

Representação dos valores (decidido em 2026-12-03, ADR-009):

- **Quantidades:** inteiros em milésimos da unidade do produto (1 un = `1000`; 1,250 kg = `1250`). Produto vendido por unidade só aceita múltiplos de `1000`.
- **Custo da entrada:** o corpo informa o custo total da entrada (`totalCost`), em centavos inteiros: é o número da nota do fornecedor, e o custo unitário de R$ 10,00 ÷ 3 não cabe em centavos. O custo é só o valor informado; frete e impostos entram se o usuário os somar ao total.
- **Custo médio:** inteiro em centésimos de centavo (R$ 3,3333 = `33333`), para não acumular arredondamento a cada entrada. Ele é arredondado para centavos, meio para cima, só ao ser exibido e ao ser copiado para a venda (`sale_items.unit_cost`).
- **Cálculo:** novo custo médio = (saldo anterior × custo médio anterior + custo total da entrada) ÷ (saldo anterior + quantidade da entrada), com arredondamento meio para cima na função única da API. Se o saldo anterior for zero ou negativo, o novo custo médio é o custo unitário da entrada.
- **Ajuste positivo:** soma ao saldo pelo custo médio vigente, sem mudar o custo médio. **Ajuste negativo:** subtrai do saldo, sem mudar o custo médio.
- **Devolução por cancelamento de venda** (SPEC-006): a quantidade volta como uma entrada com o custo histórico do item (`sale_items.unit_cost`), recalculando o custo médio pela mesma fórmula.
- A API devolve cada valor também como texto formatado (ex.: `quantityFormatted: "1,250 kg"`, `averageCostFormatted: "R$ 3,33"`).

## Critérios de aceite

- **CA-1** · Dado um produto com saldo 10 un (`10000`) e custo médio R$ 20,00 na loja, quando registrar entrada de 10 un (`10000`) com custo total R$ 300,00 (`30000`), então o saldo deverá ser 20 un (`20000`) e o custo médio R$ 25,00 (`250000`).
- **CA-2** · Dado um produto com saldo positivo, quando registrar um ajuste negativo, então o saldo deverá diminuir pela quantidade informada e o custo médio deverá permanecer inalterado.
- **CA-3** · Dado um produto sem saldo na loja, quando registrar uma entrada com custo total válido, então o novo custo médio deverá ser igual ao custo total dividido pela quantidade da entrada.
- **CA-4** · Dado um produto com saldo 5 un e a loja com estoque negativo desligado, quando tentar registrar um ajuste negativo de 6 un, então a API deverá responder `422`, a tela deverá exibir “Estoque insuficiente” e o saldo deverá permanecer 5 un.
- **CA-5** · Dado um administrador, quando registrar um ajuste, então deverá ser gravada em `stock_movements` uma linha com loja, tipo, quantidade, saldo anterior, saldo posterior, motivo, usuário e data/hora.
- **CA-6** · Dado um operador, quando chamar `POST /stock/entries` ou `POST /stock/adjustments`, então a API deverá responder `403` e nenhuma movimentação deverá ser criada.
- **CA-7** · Dado que não existam movimentações para o produto na loja, quando abrir o histórico, então deverá ser exibido “Nenhuma movimentação encontrada”.
- **CA-8** · Dado duas requisições simultâneas que, somadas, consumiriam mais que o saldo de um mesmo produto numa loja com estoque negativo desligado, quando forem processadas, então uma delas deverá ser recusada com `422` e o saldo final não poderá ficar negativo.
- **CA-9** · Dado uma entrada com quantidade zero, quantidade negativa ou custo total negativo, quando tentar confirmar, então a API deverá responder `400` e nenhuma movimentação deverá ser criada.
- **CA-10** · Dado um produto com saldo 0, quando registrar uma entrada de 3 un com custo total R$ 10,00, então `product_stocks.average_cost` deverá ser gravado como `33333` e a API deverá devolver `averageCostFormatted: "R$ 3,33"`.
- **CA-11** · Dado um produto com saldo 3 un e custo médio `33333`, quando registrar outra entrada de 3 un com custo total R$ 10,00, então o custo médio deverá continuar `33333`, sem diferença acumulada de arredondamento.
- **CA-12** · Dado um produto vendido por quilo, quando registrar uma entrada de 1,250 kg, então `current_stock` deverá aumentar `1250` e a API deverá devolver `quantityFormatted: "1,250 kg"`.
- **CA-13** · Dado um produto vendido por unidade, quando registrar uma entrada de quantidade fracionária (ex.: `1500`), então a API deverá responder `400` e nenhuma movimentação deverá ser criada.
- **CA-14** · Dado uma entrada ou ajuste registrado com resposta `201`, quando a mesma requisição for repetida com o mesmo `Idempotency-Key` e o mesmo corpo, então a API deverá responder `200` com a movimentação original, e o saldo e o custo médio não deverão mudar de novo.
- **CA-15** · Dado uma entrada ou ajuste já registrado com um `Idempotency-Key`, quando chegar outra requisição com a mesma chave e corpo diferente, então a API deverá responder `422`, a tela deverá exibir “Esta operação já foi registrada com outros dados” e nada deverá ser gravado.
- **CA-16** · Dado uma loja com estoque negativo ligado e um produto com saldo -2 un, quando registrar uma entrada de 5 un com custo total R$ 50,00, então o saldo deverá ser 3 un e o custo médio R$ 10,00 (`100000`), o custo unitário da entrada.
- **CA-17** · Dado um produto com saldo 10 un e custo médio R$ 20,00, quando a devolução de 2 un com custo histórico R$ 30,00 for aplicada pela função de custo médio, então o saldo deverá ser 12 un e o custo médio `216667` (R$ 21,67).

## Fora de escopo

- Inventário em lote (contagem completa da loja); a correção de uma contagem é um ajuste com motivo.
- Rateio automático de frete, impostos e despesas acessórias no custo.
- Pedido de compra e aprovação de compras.
- Cadastro e gestão de fornecedores.
- Lote, validade, número de série e rastreabilidade regulatória.
- Transferência entre lojas.
- Estoque consignado.

## Riscos e perguntas

- O custo de entrada incluirá frete, impostos e despesas acessórias? Decidido em 2026-12-03: não há campos próprios; o custo é o total informado, e quem quiser soma o frete a ele.
- A entrada informa custo unitário ou total? Decidido em 2026-12-03: custo total (`totalCost`), em centavos.
- Será permitido estoque negativo por configuração? Decidido em 2026-12-03: configuração por loja (`store_settings.allow_negative_stock`, SPEC-008), desligada por padrão. Com saldo zero ou negativo, a entrada define o custo médio como o seu custo unitário (CA-16).
- Como banco e API representarão valores em dinheiro? Decidido em 2026-12-03: inteiros em centavos, com o texto formatado vindo da API (ADR-009).
- Qual a precisão e o arredondamento do custo médio? Decidido em 2026-12-03: centésimos de centavo, arredondado para centavos, meio para cima, só ao ser exibido e ao ser copiado para a venda.
- Como representar quantidades fracionárias? Decidido em 2026-12-03: inteiros em milésimos da unidade do produto.
- Entradas e ajustes exigem chave de idempotência? Decidido em 2026-12-03: sim, no mesmo padrão de `POST /sales` (ADR-010).
- O saldo é da empresa ou da loja? Decidido em 2026-12-03: da loja, em `product_stocks` (SPEC-002).
- Como tratar o cancelamento de uma venda feita antes de entradas posteriores? Decidido em 2026-12-03: a quantidade volta como entrada com o custo histórico do item, recalculando a média ponderada (CA-17; a reversão em si é da SPEC-006).
- Inventário entra? Decidido em 2026-12-03: não; correção de contagem é ajuste com motivo.

## Implementação

Branch `18-controlar-estoque-e-custo-medio`. Schema em `database/004-movimentacoes-de-estoque.sql`.

| Critério | Teste | Situação |
| -------- | ----- | -------- |
| CA-1 | `apps/api/src/stock/stock.controller.test.ts` | ✅ |
| CA-2 | `apps/api/src/stock/stock.controller.test.ts` | ✅ |
| CA-3 | `apps/api/src/stock/custo-medio.test.ts` | ✅ |
| CA-4 | API: `apps/api/src/stock/stock.controller.test.ts`; tela: `apps/web/src/stock/EstoquePage.test.tsx` | ✅ |
| CA-5 | `apps/api/src/stock/stock.controller.test.ts` | ✅ |
| CA-6 | `apps/api/src/stock/stock.controller.test.ts` | ✅ |
| CA-7 | `apps/web/src/stock/EstoquePage.test.tsx` | ✅ |
| CA-8 | `apps/api/src/stock/stock.controller.test.ts` (duas requisições simultâneas contra o banco de testes) | ✅ |
| CA-9 | `apps/api/src/stock/stock.controller.test.ts` (quantidade zero, quantidade negativa e custo negativo) | ✅ |
| CA-10 | `apps/api/src/stock/stock.controller.test.ts` | ✅ |
| CA-11 | `apps/api/src/stock/custo-medio.test.ts` | ✅ |
| CA-12 | `apps/api/src/stock/stock.controller.test.ts` | ✅ |
| CA-13 | `apps/api/src/stock/stock.controller.test.ts` | ✅ |
| CA-14 | `apps/api/src/stock/stock.controller.test.ts` (entrada, ajuste e duas requisições simultâneas) | ✅ |
| CA-15 | API: `apps/api/src/stock/stock.controller.test.ts`; tela: `apps/web/src/stock/EstoquePage.test.tsx` | ✅ |
| CA-16 | `apps/api/src/stock/stock.controller.test.ts` (loja com estoque negativo ligado) | ✅ |
| CA-17 | `apps/api/src/stock/custo-medio.test.ts` | ✅ o custo médio pela função; o saldo de 12 un é conferido na devolução, que é da SPEC-006 |

Notas:

- A resposta de `POST /stock/entries`, de `POST /stock/adjustments` e de `GET /products/:id/stock-movements` é a movimentação: `type`, `quantity`, `totalCost` (só na entrada), `stockBefore`, `stockAfter`, `averageCost` (depois da movimentação), `reason`, `user` e `createdAt`, cada valor com o seu texto `*Formatted`. Para devolver isso no histórico e na repetição, `stock_movements` guarda também `total_cost` e `average_cost_after`.
- Sem o cabeçalho `Idempotency-Key` (ou sem um UUID nele), a API responde `400` "Envie o cabeçalho Idempotency-Key com um UUID" (ADR-010).
- O histórico (`GET /products/:id/stock-movements`) é só do administrador, porque mostra custos ("Quem usa"); o operador recebe `403`.
- O produto com movimentações não pode ser excluído: `DELETE /products/:id` responde `422` "Produto com movimentações de estoque não pode ser excluído; inative-o". O livro é imutável e não pode perder linhas.
- A loja entra no hash da requisição: a mesma chave com o mesmo corpo em outra loja responde `422`.
- A tela guarda a chave de idempotência até a API responder: depois de uma falha de rede ou de servidor, a nova tentativa reenvia a mesma chave; depois de um `422` ou de um sucesso, a chave é renovada.

---

Conferência antes de aprovar (ou rode a skill `revisar-spec`):

- [x] Todo critério vira um teste automático sem interpretação
- [x] Há pelo menos um caso de erro (recusa, sem permissão, dado inválido) e um de borda (lista vazia, limite, fuso, tela estreita)
- [x] Todo endpoint ou integração citado existe no contrato, ou está em "Pendências de outros times"
- [x] "Fora de escopo" tem pelo menos um item
- [x] Nenhuma pergunta aberta bloqueia o `CA-1`
