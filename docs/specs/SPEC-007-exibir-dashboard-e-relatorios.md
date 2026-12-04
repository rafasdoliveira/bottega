# SPEC-007 · Exibir dashboard e relatórios

- **Situação:** aprovada
- **Dono:** responsável pelo produto
- **Data:** 2026-12-03
- **Issue:** —
- **Tipo:** feat
- **Área:** dashboard / relatórios / indicadores (API e web)
- **Origem:** conversa de definição do produto (2026-12-03)
- **ADRs relacionados:** ADR-008 (isolamento com RLS), ADR-009 (valores e quantidades como inteiros), ADR-011 (convenção de status HTTP)

## Problema

Os administradores precisam acompanhar o desempenho da loja sem consolidar manualmente vendas, pagamentos e estoque. A ausência de indicadores consistentes dificulta identificar tendências de faturamento, produtos com baixa disponibilidade e rentabilidade.

## Quem usa

- Administrador: consulta indicadores e relatórios de vendas, estoque e rentabilidade.
- Operador: não acessa o dashboard nem os relatórios.
- Uso diário ou semanal em desktop e tablet.

## Contratos e integrações

O projeto ainda não tem API nem banco. Os endpoints da API (NestJS) abaixo são contratos propostos, a criar nesta implementação. As agregações são feitas em SQL sobre as tabelas operacionais (consultas da API ou views definidas no script SQL), sempre com escopo por tenant, loja e período.

Regras (decidido em 2026-12-03):

- **Escopo:** dashboard e relatórios são da loja selecionada (`X-Store-Id`).
- **Fuso:** "dia", "mês" e os filtros de data usam o fuso da loja, `store_settings.timezone` (padrão `America/Sao_Paulo`, SPEC-008). O mesmo fuso vale para o histórico de vendas (SPEC-006) e para o aviso de caixa aberto (SPEC-005).
- **Período máximo:** 366 dias no relatório e na exportação CSV.
- **Fórmulas:** faturamento bruto = soma dos itens (preço praticado × quantidade); receita líquida = faturamento bruto − descontos; lucro bruto = receita líquida − custo histórico dos itens; margem bruta = lucro bruto ÷ receita líquida, em percentual com uma casa decimal; ticket médio = receita líquida ÷ quantidade de vendas. Vendas canceladas não entram.
- **Estoque baixo:** saldo da loja abaixo de `product_stocks.min_stock`, só quando `min_stock` é maior que zero. **Sem estoque:** saldo menor ou igual a zero.

| Método | Caminho | Uso |
| ------ | ------- | --- |
| GET | `/dashboard/summary` | Indicadores consolidados do dia e do mês da loja |
| GET | `/reports/sales?from=&to=` | Relatório de vendas por período |
| GET | `/reports/sales/export?from=&to=` | Mesmo relatório em CSV (`text/csv`) |
| GET | `/reports/product-profitability?from=&to=&categoryId=` | Rentabilidade por produto e categoria |
| DB | `sales`, `sale_items` | Faturamento, descontos, lucro bruto e ticket médio |
| DB | `products`, `product_stocks` | Quantidade de produtos, saldo e estoque mínimo da loja |
| DB | `stock_movements` | Histórico e movimentação de estoque |
| DB | `sale_payments` | Totais por forma de pagamento |
| DB | `store_settings.timezone` | Fuso da loja (SPEC-008) |

## Critérios de aceite

- **CA-1** · Dado um administrador autenticado, quando abrir o dashboard, então deverá visualizar faturamento do dia, faturamento do mês, quantidade de vendas, ticket médio, lucro bruto, margem bruta, produtos cadastrados, produtos sem estoque e a lista de estoque baixo da loja selecionada.
- **CA-2** · Dado um período com vendas concluídas e canceladas, quando consultar o relatório de vendas, então deverão ser exibidos faturamento bruto, descontos, receita líquida, quantidade de vendas e ticket médio, desconsiderando as vendas canceladas.
- **CA-3** · Dado uma venda de 2 un a R$ 50,00, sem desconto, com custo histórico de R$ 30,00 por unidade, quando consultar a rentabilidade do produto, então o lucro bruto deverá ser R$ 40,00 e a margem bruta “40,0%”.
- **CA-4** · Dado um produto com `min_stock` de 5 un e saldo de 3 un na loja, e outro sem `min_stock`, quando abrir o dashboard, então só o primeiro deverá aparecer na lista de estoque baixo.
- **CA-5** · Dado produtos com saldo zero ou negativo na loja, quando abrir o dashboard, então esses produtos deverão ser contados no indicador de produtos sem estoque.
- **CA-6** · Dado um período sem vendas, quando consultar o relatório, então os totais deverão ser exibidos como R$ 0,00 e a quantidade como 0, e a API deverá responder `200`, sem erro de divisão por zero.
- **CA-7** · Dado um operador, quando chamar `GET /dashboard/summary` ou um endpoint de `/reports` diretamente, então a API deverá responder `403`, e as rotas de dashboard e relatórios não deverão aparecer no menu dele.
- **CA-8** · Dado uma loja com fuso `America/Manaus` e uma venda às 22:30 de 02/12 no horário local (02:30 de 03/12 em UTC), quando consultar o relatório de 02/12 a 02/12, então a venda deverá ser incluída.
- **CA-9** · Dado um relatório filtrado, quando exportar CSV, então o arquivo deverá conter somente os registros correspondentes aos filtros, à loja selecionada e ao tenant autorizado.
- **CA-10** · Dado um tenant sem produtos e sem vendas, quando abrir o dashboard, então os indicadores deverão exibir zeros e os estados vazios, sem gráficos quebrados.
- **CA-11** · Dado um período de 367 dias, quando consultar o relatório ou exportar o CSV, então a API deverá responder `400` e a tela deverá exibir “O período máximo é de 366 dias”.

## Fora de escopo

- Visão consolidada de todas as lojas da empresa.
- DRE contábil e lucro líquido (taxas de cartão, impostos e despesas).
- Previsão de demanda e reposição automática.
- BI avançado ou construtor de relatórios.
- Exportação para ferramentas externas de BI.
- Comparação entre empresas (tenants).

## Riscos e perguntas

- Qual fuso horário será configurado por loja? Decidido em 2026-12-03: campo `timezone` em `store_settings`, padrão `America/Sao_Paulo`.
- A margem considerará apenas o custo da mercadoria? Decidido em 2026-12-03: sim; margem bruta sobre a receita líquida, com o custo histórico. Lucro líquido fica fora de escopo.
- Qual o período máximo para exportação CSV? Decidido em 2026-12-03: 366 dias (CA-11); o CSV pode ser gerado em streaming.
- Os números são da loja ou da empresa? Decidido em 2026-12-03: da loja selecionada; a visão consolidada fica para depois.

---

Conferência antes de aprovar (ou rode a skill `revisar-spec`):

- [x] Todo critério vira um teste automático sem interpretação
- [x] Há pelo menos um caso de erro (recusa, sem permissão, dado inválido) e um de borda (lista vazia, limite, fuso, tela estreita)
- [x] Todo endpoint ou integração citado existe no contrato, ou está em "Pendências de outros times"
- [x] "Fora de escopo" tem pelo menos um item
- [x] Nenhuma pergunta aberta bloqueia o `CA-1`
