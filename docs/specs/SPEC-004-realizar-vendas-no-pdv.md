# SPEC-004 · Realizar vendas no PDV

- **Situação:** aprovada
- **Dono:** responsável pelo produto
- **Data:** 2026-12-03
- **Issue:** #19
- **Tipo:** feat
- **Área:** PDV / vendas / pagamentos (API e web)
- **Origem:** conversa de definição do produto (2026-12-03)
- **ADRs relacionados:** ADR-009 (valores e quantidades como inteiros), ADR-010 (idempotência), ADR-011 (convenção de status HTTP)

## Problema

A loja precisa registrar vendas com rapidez e manter os valores, pagamentos e quantidades vendidas consistentes. Um processo manual ou fragmentado aumenta o risco de erro no total cobrado, no troco e na baixa de estoque.

## Quem usa

- Operador: realiza vendas e consulta os produtos disponíveis, com desconto até o limite da loja.
- Administrador: realiza vendas, sem limite de desconto.
- Uso contínuo durante o expediente, principalmente em desktop e tablet; leitor USB de código de barras que funciona como teclado.

## Contratos e integrações

O projeto ainda não tem API nem banco. Os endpoints da API (NestJS) e as tabelas do PostgreSQL abaixo são contratos propostos, a criar nesta implementação; as tabelas são definidas em script SQL. A finalização grava venda, itens, pagamentos, baixa de estoque e movimento de caixa numa única transação do PostgreSQL. Depende da busca de produtos (SPEC-002), do saldo por loja (SPEC-003), da sessão de caixa (SPEC-005) e das configurações da loja (SPEC-008).

Regras da venda (decidido em 2026-12-03):

- **Caixa:** com `store_settings.require_open_cash_session` ligada (padrão), a venda exige sessão de caixa aberta do operador na loja, e o pagamento em dinheiro gera linha em `cash_movements`. Com a configuração desligada e sem sessão aberta, a venda grava `sale_payments`, mas não `cash_movements`.
- **Desconto:** só sobre o total da venda, informado em percentual ou em valor. O limite do operador é `store_settings.operator_max_discount_percent` (padrão 10%); um desconto em valor é convertido em percentual do subtotal para comparar com o limite. O administrador não tem limite.
- **Formas de pagamento:** `cash`, `pix`, `credit_card` e `debit_card`.
- **Troco:** só o dinheiro pode passar do que falta pagar. A soma de PIX e cartões não pode passar do total. No dinheiro, a API grava o valor aplicado à venda, o valor recebido e o troco; o caixa usa o valor aplicado.
- **Número da venda:** sequencial por loja, a partir de 1 e sem buracos, gerado por um contador na loja travado na transação da venda.
- **Quantidade:** maior que zero, em milésimos da unidade; produto vendido por unidade só aceita múltiplos de `1000`.
- **Estoque:** a baixa é feita em `product_stocks` da loja. Com estoque negativo desligado na loja (padrão), a venda que deixaria saldo negativo é recusada.
- **Custo histórico:** `sale_items.unit_cost` recebe o custo médio vigente arredondado para centavos (ADR-009).

| Método | Caminho | Uso |
| ------ | ------- | --- |
| GET | `/products?search=&status=active` | Busca de produtos ativos com preço e saldo da loja (SPEC-002) |
| POST | `/sales` | Validar e registrar a venda atomicamente; exige o cabeçalho `Idempotency-Key` (UUID gerado pelo PDV ao montar a venda e repetido em toda nova tentativa) |
| DB | `sales` | Cabeçalho, número por loja, totais e desconto; `idempotency_key` e o hash do corpo da requisição, com índice único em (`tenant_id`, `idempotency_key`) |
| DB | `sale_items` | Itens, com cópia de nome, SKU, preço praticado e custo histórico |
| DB | `sale_payments` | Pagamentos por forma; no dinheiro, também valor recebido e troco |
| DB | `product_stocks` | Saldo da loja (SPEC-002) |
| DB | `stock_movements` | Baixa de estoque vinculada à venda |
| DB | `cash_movements` | Registro financeiro vinculado à venda e à sessão de caixa |
| DB | `store_settings` | `require_open_cash_session`, `allow_negative_stock`, `operator_max_discount_percent` (SPEC-008) |

## Critérios de aceite

- **CA-1** · Dado um operador com caixa aberto, quando pesquisar um produto por nome, SKU ou código de barras, então o PDV deverá exibir os produtos ativos correspondentes com preço e saldo disponível na loja.
- **CA-2** · Dado um produto ativo com estoque suficiente, quando adicioná-lo ao carrinho, então o carrinho deverá exibir nome, quantidade inicial 1, preço unitário e subtotal.
- **CA-3** · Dado um item no carrinho, quando alterar sua quantidade para um valor maior que zero (e inteiro, para produto vendido por unidade), então o subtotal e o total da venda deverão ser recalculados imediatamente.
- **CA-4** · Dado um carrinho com subtotal R$ 100,00, quando o operador informar desconto de 10%, então o total deverá ser R$ 90,00 e `sales` deverá gravar o desconto de `1000`.
- **CA-5** · Dado um carrinho cujo total seja R$ 80,00, quando registrar R$ 50,00 em PIX e R$ 30,00 em dinheiro, então a API deverá responder `201` e gravar dois registros em `sale_payments` cuja soma seja R$ 80,00.
- **CA-6** · Dado um pagamento em dinheiro de R$ 100,00 para uma venda de R$ 80,00, quando informar o valor recebido, então o PDV deverá exibir troco de R$ 20,00, e `sale_payments` deverá gravar valor aplicado `8000`, recebido `10000` e troco `2000`.
- **CA-7** · Dado pagamentos cuja soma seja inferior ao total da venda, quando tentar finalizar, então a API deverá responder `422` e a tela deverá exibir “O valor dos pagamentos não cobre o total da venda”.
- **CA-8** · Dado uma loja com estoque negativo desligado e um item cuja quantidade exceda o saldo da loja, quando tentar finalizar, então a API deverá responder `422`, a tela deverá exibir “Estoque insuficiente para <nome do produto>” e nenhuma linha deverá ser gravada em `sales` nem em `stock_movements`.
- **CA-9** · Dado uma venda concluída, quando consultar `sale_items`, então cada item deverá conter cópia do nome, do SKU, do preço praticado e do custo médio unitário vigente no momento da venda, arredondado para centavos.
- **CA-10** · Dado uma venda concluída por `POST /sales` com resposta `201`, quando a mesma requisição for repetida com o mesmo `Idempotency-Key` e o mesmo corpo, então a API deverá responder `200` com a venda já gravada, de mesmo número, e deverá existir somente uma venda.
- **CA-11** · Dado uma loja que exige caixa aberto e um operador sem caixa aberto, quando tentar finalizar uma venda, então a API deverá responder `422` e a tela deverá exibir “Abra o caixa antes de realizar uma venda”.
- **CA-12** · Dado um carrinho vazio, quando abrir o PDV, então deverá ser exibido “Adicione produtos para iniciar a venda” e o botão de finalização deverá permanecer desabilitado.
- **CA-13** · Dado uma loja com limite de desconto de 10% para operador, quando um operador enviar a `POST /sales` um desconto de R$ 15,00 sobre subtotal de R$ 100,00, então a API deverá responder `403` e nenhuma venda deverá ser gravada.
- **CA-14** · Dado duas chamadas simultâneas a `POST /sales` com o mesmo `Idempotency-Key` (clique duplo), quando a API processá-las, então deverá existir somente uma venda, com uma única baixa de estoque, e as duas respostas deverão trazer o mesmo número de venda.
- **CA-15** · Dado uma venda concluída com um `Idempotency-Key`, quando chegar outra chamada a `POST /sales` com a mesma chave e itens, valores ou pagamentos diferentes, então a API deverá responder `422`, a tela deverá exibir “Esta venda já foi registrada com outros dados” e nada deverá ser gravado.
- **CA-16** · Dado uma chamada a `POST /sales` sem o cabeçalho `Idempotency-Key`, quando a API processá-la, então deverá responder `400` e nada deverá ser gravado.
- **CA-17** · Dado uma loja que não exige caixa aberto e um operador sem caixa aberto, quando finalizar uma venda de R$ 80,00 em dinheiro, então a API deverá responder `201`, gravar o pagamento em `sale_payments` e nenhuma linha em `cash_movements`.
- **CA-18** · Dado uma venda de R$ 80,00, quando registrar R$ 90,00 em PIX, então a API deverá responder `422`, a tela deverá exibir “Pagamentos em PIX ou cartão não podem passar do valor da venda” e nada deverá ser gravado.
- **CA-19** · Dado uma loja com limite de desconto de 10% para operador, quando um administrador enviar a `POST /sales` um desconto de 50%, então a API deverá responder `201`.
- **CA-20** · Dado uma loja cuja última venda tem o número 41, quando uma venda for recusada com `422` e a seguinte for concluída, então a venda concluída deverá ter o número 42.

## Fora de escopo

- Desconto por item e liberação de desconto acima do limite por senha de supervisor.
- Emissão de NFC-e ou NF-e.
- Integração com adquirentes, TEF ou maquininhas.
- Pagamento PIX com confirmação automática.
- Venda offline.
- Cadastro de clientes e crediário.
- Devolução parcial de itens.

## Riscos e perguntas

- O sistema exigirá caixa aberto para toda venda? Decidido em 2026-12-03: configuração por loja, ligada por padrão; desligada, a venda não gera movimento de caixa (CA-17).
- O desconto será limitado por percentual, valor ou ambos? Decidido em 2026-12-03: desconto no total, em percentual ou valor; o limite do operador é um percentual por loja (padrão 10%), e o valor é convertido em percentual do subtotal; o administrador não tem limite.
- Como tratar venda com quantidade fracionária? Decidido em 2026-12-03: quantidades em milésimos da unidade do produto (SPEC-003); produto vendido por unidade só aceita quantidades inteiras.
- O troco será permitido apenas quando houver pagamento em dinheiro? Decidido em 2026-12-03: sim; PIX e cartões não podem passar do total (CA-18).
- Como é numerada a venda? Decidido em 2026-12-03: sequencial por loja, sem buracos, por contador travado na transação. As vendas de uma loja ficam em fila nesse ponto, o que não pesa no volume de um pequeno varejo.
- Quais formas de pagamento? Decidido em 2026-12-03: dinheiro, PIX, cartão de crédito e cartão de débito.
- Como a API guarda a chave de idempotência? Decidido em 2026-12-03: coluna `idempotency_key` em `sales`, com índice único por tenant, gravada na mesma transação da venda e sem expiração (ADR-010).

## Implementação

Branch `19-realizar-vendas-no-pdv`. Schema em `database/006-vendas.sql`. Por enquanto só a API; a tela do PDV vem depois.

| Critério | Teste | Situação |
| -------- | ----- | -------- |
| CA-1 | — | ⏸ a busca já existe em `GET /products` (SPEC-002 CA-4); falta a tela do PDV, na próxima etapa da #19 |
| CA-2 | — | ⏸ tela do PDV, na próxima etapa da #19 |
| CA-3 | — | ⏸ tela do PDV, na próxima etapa da #19 |
| CA-4 | API: `apps/api/src/sales/sales.controller.test.ts` e `apps/api/src/sales/calculo-da-venda.test.ts` | ✅ |
| CA-5 | `apps/api/src/sales/sales.controller.test.ts` | ✅ |
| CA-6 | API: `apps/api/src/sales/sales.controller.test.ts` e `apps/api/src/sales/calculo-da-venda.test.ts` | ✅ API; ⏸ troco na tela |
| CA-7 | API: `apps/api/src/sales/sales.controller.test.ts` e `apps/api/src/sales/calculo-da-venda.test.ts` | ✅ API; ⏸ mensagem na tela |
| CA-8 | API: `apps/api/src/sales/sales.controller.test.ts` | ✅ API; ⏸ mensagem na tela |
| CA-9 | `apps/api/src/sales/sales.controller.test.ts` | ✅ |
| CA-10 | `apps/api/src/sales/sales.controller.test.ts` | ✅ |
| CA-11 | API: `apps/api/src/sales/sales.controller.test.ts` | ✅ API; ⏸ mensagem na tela |
| CA-12 | — | ⏸ tela do PDV, na próxima etapa da #19 |
| CA-13 | `apps/api/src/sales/sales.controller.test.ts` | ✅ |
| CA-14 | `apps/api/src/sales/sales.controller.test.ts` | ✅ |
| CA-15 | API: `apps/api/src/sales/sales.controller.test.ts` | ✅ API; ⏸ mensagem na tela |
| CA-16 | `apps/api/src/sales/sales.controller.test.ts` | ✅ |
| CA-17 | `apps/api/src/sales/sales.controller.test.ts` | ✅ |
| CA-18 | API: `apps/api/src/sales/sales.controller.test.ts` e `apps/api/src/sales/calculo-da-venda.test.ts` | ✅ API; ⏸ mensagem na tela |
| CA-19 | `apps/api/src/sales/sales.controller.test.ts` | ✅ |
| CA-20 | `apps/api/src/sales/sales.controller.test.ts` | ✅ |

Notas:

- `POST /sales` recebe `items` (`productId` e `quantity`, em milésimos), `discount` opcional (`type` `percent`, em pontos inteiros, ou `amount`, em centavos, e `value`) e `payments` (`method` e `amount`, em centavos). No dinheiro, `amount` é o valor recebido, em um único pagamento: a API calcula o aplicado e o troco. O preço vem sempre do cadastro, nunca do corpo.
- A resposta traz a venda com `number`, `subtotal`, `discount`, `total`, `items` e `payments` (`amount`, `receivedAmount` e `changeAmount`), cada valor com o seu `*Formatted`. Ela não traz o custo, que o operador não vê.
- `sale_items` guarda também a unidade do momento da venda: a troca de unidade do produto não muda a quantidade de vendas antigas.
- Fora dos critérios, a API recusa: produto inativo (`422`), desconto maior que o subtotal (`400`), subtotal acima de R$ 10 bilhões (`400`), mais de 200 itens ou de 20 pagamentos (`400`). Na loja que não exige caixa, a venda de quem está com o caixa aberto entra nele.
- Travas da venda, sempre nesta ordem: caixa, produtos, saldos (ambos por id) e contador da loja. Quem também travar mais de um deles deve seguir a mesma ordem.

---

Conferência antes de aprovar (ou rode a skill `revisar-spec`):

- [x] Todo critério vira um teste automático sem interpretação
- [x] Há pelo menos um caso de erro (recusa, sem permissão, dado inválido) e um de borda (lista vazia, limite, fuso, tela estreita)
- [x] Todo endpoint ou integração citado existe no contrato, ou está em "Pendências de outros times"
- [x] "Fora de escopo" tem pelo menos um item
- [x] Nenhuma pergunta aberta bloqueia o `CA-1`
