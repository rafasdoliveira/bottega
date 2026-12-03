# SPEC-004 · Realizar vendas no PDV

- **Situação:** rascunho
- **Dono:** responsável pelo produto
- **Data:** 2026-12-03
- **Issue:** —
- **Tipo:** feat
- **Área:** PDV / vendas / pagamentos (API e web)
- **Origem:** conversa de definição do produto (2026-12-03)
- **ADRs relacionados:** ADR-009 (valores e quantidades como inteiros), ADR-010 (idempotência), ADR-011 (convenção de status HTTP)

## Problema

A loja precisa registrar vendas com rapidez e manter os valores, pagamentos e quantidades vendidas consistentes. Um processo manual ou fragmentado aumenta o risco de erro no total cobrado, no troco e na baixa de estoque.

## Quem usa

- Operador: realiza vendas e consulta os produtos disponíveis.
- Administrador: realiza vendas e pode ter permissões adicionais para descontos.
- Uso contínuo durante o expediente, principalmente em desktop e tablet; leitor USB de código de barras que funciona como teclado.

## Contratos e integrações

O projeto ainda não tem API nem banco. Os endpoints da API (NestJS) e as tabelas do PostgreSQL abaixo são contratos propostos, a criar nesta implementação; as tabelas são definidas em script SQL. A finalização grava venda, itens, pagamentos, baixa de estoque e movimento de caixa numa única transação do PostgreSQL.

| Método | Caminho | Uso |
| ------ | ------- | --- |
| GET | `/products?search=&status=active` | Busca de produtos ativos com preço e saldo (SPEC-002) |
| POST | `/sales` | Validar e registrar a venda atomicamente; exige o cabeçalho `Idempotency-Key` (UUID gerado pelo PDV ao montar a venda e repetido em toda nova tentativa) |
| DB | `sales` | Cabeçalho e totais da venda; `idempotency_key` e o hash do corpo da requisição, com índice único em (`tenant_id`, `idempotency_key`) |
| DB | `sale_items` | Itens, preço e custo histórico |
| DB | `sale_payments` | Pagamentos por modalidade |
| DB | `stock_movements` | Baixa de estoque vinculada à venda |
| DB | `cash_movements` | Registro financeiro vinculado à venda |

## Critérios de aceite

- **CA-1** · Dado um operador com caixa aberto, quando pesquisar um produto por nome, SKU ou código de barras, então o PDV deverá exibir os produtos ativos correspondentes com preço e saldo disponível.
- **CA-2** · Dado um produto ativo com estoque suficiente, quando adicioná-lo ao carrinho, então o carrinho deverá exibir nome, quantidade inicial 1, preço unitário e subtotal.
- **CA-3** · Dado um item no carrinho, quando alterar sua quantidade para um valor válido, então o subtotal e o total da venda deverão ser recalculados imediatamente.
- **CA-4** · Dado um carrinho com itens, quando informar desconto percentual ou fixo autorizado, então o total deverá ser recalculado e o desconto deverá ser gravado em `sales`.
- **CA-5** · Dado um carrinho cujo total seja R$ 80,00, quando registrar R$ 50,00 em PIX e R$ 30,00 em dinheiro, então a API deverá responder `201` e gravar dois registros em `sale_payments` cuja soma seja R$ 80,00.
- **CA-6** · Dado um pagamento em dinheiro de R$ 100,00 para uma venda de R$ 80,00, quando informar o valor recebido, então o PDV deverá exibir troco de R$ 20,00.
- **CA-7** · Dado pagamentos cuja soma seja inferior ao total da venda, quando tentar finalizar, então a API deverá responder `422` e a tela deverá exibir “O valor dos pagamentos não cobre o total da venda”.
- **CA-8** · Dado um item cuja quantidade exceda o estoque disponível, quando tentar finalizar, então a API deverá responder `422`, a tela deverá exibir “Estoque insuficiente para <nome do produto>” e nenhuma linha deverá ser gravada em `sales` nem em `stock_movements`.
- **CA-9** · Dado uma venda concluída, quando consultar `sale_items`, então cada item deverá conter cópia do nome, do SKU, do preço praticado e do custo médio unitário vigente no momento da venda.
- **CA-10** · Dado uma venda concluída por `POST /sales` com resposta `201`, quando a mesma requisição for repetida com o mesmo `Idempotency-Key` e o mesmo corpo, então a API deverá responder `200` com a venda já gravada, de mesmo número, e deverá existir somente uma venda.
- **CA-11** · Dado um operador sem caixa aberto e a configuração exigindo caixa aberto, quando tentar finalizar uma venda, então a API deverá responder `422` e a tela deverá exibir “Abra o caixa antes de realizar uma venda”.
- **CA-12** · Dado um carrinho vazio, quando abrir o PDV, então deverá ser exibido “Adicione produtos para iniciar a venda” e o botão de finalização deverá permanecer desabilitado.
- **CA-13** · Dado um operador sem permissão para conceder desconto acima do limite, quando enviar a `POST /sales` um desconto superior ao permitido, então a API deverá responder `403` e nenhuma venda deverá ser gravada.
- **CA-14** · Dado duas chamadas simultâneas a `POST /sales` com o mesmo `Idempotency-Key` (clique duplo), quando a API processá-las, então deverá existir somente uma venda, com uma única baixa de estoque, e as duas respostas deverão trazer o mesmo número de venda.
- **CA-15** · Dado uma venda concluída com um `Idempotency-Key`, quando chegar outra chamada a `POST /sales` com a mesma chave e itens, valores ou pagamentos diferentes, então a API deverá responder `422`, a tela deverá exibir “Esta venda já foi registrada com outros dados” e nada deverá ser gravado.
- **CA-16** · Dado uma chamada a `POST /sales` sem o cabeçalho `Idempotency-Key`, quando a API processá-la, então deverá responder `400` e nada deverá ser gravado.

## Fora de escopo

- Emissão de NFC-e ou NF-e.
- Integração com adquirentes, TEF ou maquininhas.
- Pagamento PIX com confirmação automática.
- Venda offline.
- Cadastro de clientes e crediário.
- Devolução parcial de itens.

## Riscos e perguntas

- O sistema exigirá caixa aberto para toda venda? A spec prevê configuração; bloqueia CA-11.
- O desconto será limitado por percentual, valor ou ambos? Bloqueia CA-4 e CA-13.
- Como tratar venda com quantidade fracionária? Decidido em 2026-12-03: quantidades em milésimos da unidade do produto (SPEC-003); produto vendido por unidade só aceita quantidades inteiras.
- O troco será permitido apenas quando houver pagamento em dinheiro? Bloqueia CA-6 e a validação de pagamentos.
- Como a API guarda a chave de idempotência? Decidido em 2026-12-03: coluna `idempotency_key` em `sales`, com índice único por tenant, gravada na mesma transação da venda e sem expiração. Uma repetição com o mesmo corpo recebe `200` com a venda original; com corpo diferente, `422`. A mesma regra vale para entradas e ajustes de estoque (SPEC-003) e movimentações manuais de caixa (SPEC-005).

---

Conferência antes de aprovar (ou rode a skill `revisar-spec`):

- [ ] Todo critério vira um teste automático sem interpretação
- [ ] Há pelo menos um caso de erro (recusa, sem permissão, dado inválido) e um de borda (lista vazia, limite, fuso, tela estreita)
- [ ] Todo endpoint ou integração citado existe no contrato, ou está em "Pendências de outros times"
- [x] "Fora de escopo" tem pelo menos um item
- [ ] Nenhuma pergunta aberta bloqueia o `CA-1`
