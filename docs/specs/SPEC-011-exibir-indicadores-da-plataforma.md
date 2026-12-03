# SPEC-011 · Exibir indicadores da plataforma

- **Situação:** rascunho
- **Dono:** responsável pelo produto
- **Data:** 2026-12-03
- **Issue:** —
- **Tipo:** feat
- **Área:** painel da plataforma / indicadores (API e backoffice)
- **Origem:** conversa de definição do produto (2026-12-03)
- **ADRs relacionados:** ADR-009 (valores como inteiros), ADR-011 (convenção de status HTTP), ADR-012 (painel da plataforma separado)

## Problema

O dono da plataforma precisa acompanhar a saúde do negócio: quantos clientes estão ativos, quanto entra por mês, quem está em atraso e quais clientes estão deixando de usar o sistema. Sem esses números consolidados, problemas de receita e de cancelamento só aparecem tarde.

## Quem usa

- Administrador da plataforma: consulta os indicadores no painel.
- Uso diário ou semanal, em desktop.

## Contratos e integrações

O projeto ainda não tem API nem banco. Os endpoints abaixo são contratos propostos, a criar nesta implementação. Os indicadores vêm das tabelas da plataforma (SPEC-009 e SPEC-010) e de contagens agregadas das tabelas operacionais. O painel não mostra valores comerciais dos clientes (faturamento, produtos, vendas individuais), só contagens de uso.

| Método | Caminho | Uso |
| ------ | ------- | --- |
| GET | `/platform/dashboard?month=` | Indicadores consolidados do mês |
| GET | `/platform/dashboard/usage?month=&search=` | Uso por cliente no mês |
| DB | `tenants`, `subscriptions`, `invoices`, `invoice_payments` | Clientes, receita e inadimplência |
| DB | `stores`, `tenant_users`, `sales` | Contagens de lojas, usuários e vendas por cliente |
| DB | `refresh_tokens` | Data do último acesso por cliente |

## Critérios de aceite

- **CA-1** · Dado um administrador da plataforma autenticado, quando abrir o painel, então deverá visualizar clientes ativos, clientes suspensos, novos clientes no mês, cancelamentos no mês, receita recorrente mensal (MRR), valor recebido no mês e valor em atraso.
- **CA-2** · Dado 3 clientes ativos com planos de R$ 99,90, R$ 99,90 e R$ 199,90 e 1 cliente suspenso com plano de R$ 99,90, quando consultar o MRR, então o valor deverá ser R$ 399,70, somando só os clientes ativos.
- **CA-3** · Dado pagamentos registrados com datas no mês consultado e em outros meses, quando consultar o valor recebido no mês, então deverão ser somados só os pagamentos com data dentro do mês, no fuso `America/Sao_Paulo`.
- **CA-4** · Dado faturas `overdue` de clientes diferentes, quando abrir o painel, então o valor em atraso deverá somar o saldo devedor dessas faturas, e a lista “Clientes em atraso” deverá exibir cliente, valor devido e dias de atraso, do maior para o menor atraso.
- **CA-5** · Dado clientes ativos no início do mês e cancelamentos no mês, quando consultar o churn, então ele deverá ser exibido como cancelamentos ÷ clientes ativos no início do mês, em percentual com uma casa decimal (ex.: “2,5%”).
- **CA-6** · Dado um mês sem clientes ativos no início, quando consultar o churn, então deverá ser exibido “—”, sem erro de divisão por zero.
- **CA-7** · Dado clientes com uso no mês, quando abrir o uso por cliente, então a tabela deverá exibir, para cada cliente, número de lojas, de usuários ativos, de vendas concluídas no mês e a data do último acesso, sem valores de venda.
- **CA-8** · Dado um cliente ativo sem nenhum acesso há mais de 14 dias, quando abrir o painel, então ele deverá aparecer na lista “Clientes sem uso recente”.
- **CA-9** · Dado um usuário de uma empresa cliente, quando chamar `GET /platform/dashboard`, então a API deverá responder `401`.
- **CA-10** · Dado uma plataforma sem clientes, quando abrir o painel, então os indicadores deverão exibir zeros e R$ 0,00, e as listas, “Nenhum cliente encontrado”.

## Fora de escopo

- Faturamento, ticket médio ou produtos dos clientes (dados comerciais deles).
- Projeções de receita e metas.
- Exportação dos indicadores em CSV.
- Envio de relatórios por e-mail.
- Coorte de retenção e LTV.

## Riscos e perguntas

- O limite de “sem uso recente” é 14 dias? Bloqueia CA-8.
- O MRR considera só o preço do plano ou também descontos futuros? A spec usa o preço do plano vigente, sem descontos (SPEC-010 não tem descontos). Bloqueia CA-2 se houver desconto.
- A contagem de vendas por cliente é aceitável sob o contrato com os clientes (LGPD e confidencialidade)? A spec mostra só a contagem, não valores. Bloqueia CA-7.

---

Conferência antes de aprovar (ou rode a skill `revisar-spec`):

- [ ] Todo critério vira um teste automático sem interpretação
- [ ] Há pelo menos um caso de erro (recusa, sem permissão, dado inválido) e um de borda (lista vazia, limite, fuso, tela estreita)
- [ ] Todo endpoint ou integração citado existe no contrato, ou está em "Pendências de outros times"
- [x] "Fora de escopo" tem pelo menos um item
- [ ] Nenhuma pergunta aberta bloqueia o `CA-1`
