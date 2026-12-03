# SPEC-007 · Exibir dashboard e relatórios

- **Situação:** rascunho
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
- Operador: não acessa indicadores financeiros restritos, salvo autorização explícita.
- Uso diário ou semanal em desktop e tablet.

## Contratos e integrações

O projeto ainda não tem API nem banco. Os endpoints da API (NestJS) abaixo são contratos propostos, a criar nesta implementação. As agregações são feitas em SQL sobre as tabelas operacionais (consultas da API ou views definidas no script SQL), sempre com escopo por tenant, loja e período.

| Método | Caminho | Uso |
| ------ | ------- | --- |
| GET | `/dashboard/summary` | Indicadores consolidados do dia e do mês |
| GET | `/reports/sales?from=&to=` | Relatório de vendas por período |
| GET | `/reports/sales/export?from=&to=` | Mesmo relatório em CSV (`text/csv`) |
| GET | `/reports/product-profitability?from=&to=&categoryId=` | Rentabilidade por produto e categoria |
| DB | `sales`, `sale_items` | Faturamento, descontos, lucro bruto e ticket médio |
| DB | `products` | Quantidade de produtos e situação do estoque |
| DB | `stock_movements` | Histórico e movimentação de estoque |
| DB | `sale_payments` | Totais por forma de pagamento |

## Critérios de aceite

- **CA-1** · Dado um administrador autenticado, quando abrir o dashboard, então deverá visualizar faturamento do dia, faturamento do mês, quantidade de vendas, ticket médio, lucro bruto, margem bruta, produtos cadastrados e alertas de estoque.
- **CA-2** · Dado um período com vendas concluídas, quando consultar o relatório de vendas, então deverão ser exibidos faturamento bruto, descontos, receita líquida, quantidade de vendas e ticket médio, desconsiderando as vendas canceladas.
- **CA-3** · Dado vendas com custo histórico registrado, quando consultar a rentabilidade, então o lucro bruto e a margem deverão ser calculados com o custo histórico dos itens vendidos.
- **CA-4** · Dado produtos com saldo abaixo do estoque mínimo, quando abrir o dashboard, então esses produtos deverão aparecer na lista de alertas de estoque baixo.
- **CA-5** · Dado produtos sem saldo, quando abrir o dashboard, então esses produtos deverão ser contados no indicador de produtos sem estoque.
- **CA-6** · Dado um período sem vendas, quando consultar o relatório, então os totais deverão ser exibidos como R$ 0,00 e a quantidade como 0, e a API deverá responder `200`, sem erro de divisão por zero.
- **CA-7** · Dado um operador sem permissão de relatório financeiro, quando chamar `GET /dashboard/summary` ou um endpoint de `/reports` diretamente, então a API deverá responder `403`, e a rota da tela não deverá aparecer no menu.
- **CA-8** · Dado vendas em datas diferentes, quando aplicar filtro de data inicial e final, então o relatório deverá incluir os registros dentro do intervalo conforme o fuso horário configurado para a loja.
- **CA-9** · Dado um relatório filtrado, quando exportar CSV, então o arquivo deverá conter somente os registros correspondentes aos filtros e ao tenant autorizado.
- **CA-10** · Dado um tenant sem produtos e sem vendas, quando abrir o dashboard, então os indicadores deverão exibir zeros e os estados vazios, sem gráficos quebrados.

## Fora de escopo

- DRE contábil e lucro líquido.
- Previsão de demanda e reposição automática.
- BI avançado ou construtor de relatórios.
- Exportação para ferramentas externas de BI.
- Comparação entre empresas (tenants).

## Riscos e perguntas

- Qual fuso horário será configurado por loja? Bloqueia CA-8.
- A margem considerará apenas o custo da mercadoria ou também taxas de cartão, impostos e despesas? A spec define margem bruta baseada no custo histórico; bloqueia qualquer indicador de lucro líquido.
- Qual o período máximo para exportação CSV? Bloqueia os requisitos de paginação e de desempenho do CA-9.

---

Conferência antes de aprovar (ou rode a skill `revisar-spec`):

- [ ] Todo critério vira um teste automático sem interpretação
- [ ] Há pelo menos um caso de erro (recusa, sem permissão, dado inválido) e um de borda (lista vazia, limite, fuso, tela estreita)
- [ ] Todo endpoint ou integração citado existe no contrato, ou está em "Pendências de outros times"
- [x] "Fora de escopo" tem pelo menos um item
- [ ] Nenhuma pergunta aberta bloqueia o `CA-1`
