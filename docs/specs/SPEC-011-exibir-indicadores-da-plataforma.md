# SPEC-011 · Exibir indicadores da plataforma

- **Situação:** aprovada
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

Regras dos indicadores (decidido em 2026-12-03):

- **Mês:** calendário no fuso `America/Sao_Paulo`.
- **MRR:** soma do preço mensal do plano vigente dos clientes `active` com assinatura; cliente sem plano conta R$ 0,00.
- **Novos clientes no mês:** cadastrados dentro do mês.
- **Cancelamentos no mês:** mudanças para `cancelled` em `tenant_status_history` dentro do mês, mesmo que o cliente tenha sido reativado depois.
- **Clientes ativos no início do mês:** cadastrados antes de 00:00 do dia 1 e que, nesse instante, não estavam `cancelled` (suspensos contam como ativos).
- **Churn:** cancelamentos no mês ÷ clientes ativos no início do mês, em percentual com uma casa decimal.
- **Sem uso recente:** cliente `active` sem login nem renovação de sessão de nenhum usuário há mais de 14 dias.
- **Dados de uso:** vêm de uma view `tenant_usage` (lojas, usuários ativos, vendas concluídas no mês e último acesso por cliente). O papel de banco da plataforma lê essa view e não lê `refresh_tokens` nem `sales` diretamente (ADR-012).

| Método | Caminho | Uso |
| ------ | ------- | --- |
| GET | `/platform/dashboard?month=` | Indicadores consolidados do mês |
| GET | `/platform/dashboard/usage?month=&search=` | Uso por cliente no mês |
| DB | `tenants`, `tenant_status_history` | Clientes, cadastros e mudanças de situação (SPEC-009) |
| DB | `plans`, `subscriptions`, `invoices`, `invoice_payments` | Receita e inadimplência (SPEC-010) |
| DB | view `tenant_usage` | Contagens de lojas, usuários ativos e vendas concluídas no mês, e data do último acesso, por cliente |

## Critérios de aceite

- **CA-1** · Dado um administrador da plataforma autenticado, quando abrir o painel, então deverá visualizar clientes ativos, clientes suspensos, novos clientes no mês, cancelamentos no mês, churn, receita recorrente mensal (MRR), valor recebido no mês e valor em atraso.
- **CA-2** · Dado 3 clientes ativos com planos de R$ 99,90, R$ 99,90 e R$ 199,90 e 1 cliente suspenso com plano de R$ 99,90, quando consultar o MRR, então o valor deverá ser R$ 399,70, somando só os clientes ativos.
- **CA-3** · Dado pagamentos registrados com datas no mês consultado e em outros meses, quando consultar o valor recebido no mês, então deverão ser somados só os pagamentos com data dentro do mês, no fuso `America/Sao_Paulo`.
- **CA-4** · Dado faturas `overdue` de clientes diferentes, quando abrir o painel, então o valor em atraso deverá somar o saldo devedor dessas faturas, e a lista “Clientes em atraso” deverá exibir cliente, valor devido e dias de atraso, do maior para o menor atraso.
- **CA-5** · Dado 40 clientes ativos no início do mês, dos quais 2 estavam suspensos, e 1 cliente cancelado no mês e reativado depois, quando consultar o churn, então ele deverá ser exibido como “2,5%”.
- **CA-6** · Dado um mês sem clientes ativos no início, quando consultar o churn, então deverá ser exibido “—”, sem erro de divisão por zero.
- **CA-7** · Dado clientes com uso no mês, quando abrir o uso por cliente, então a tabela deverá exibir, para cada cliente, número de lojas, de usuários ativos, de vendas concluídas no mês e a data do último acesso, sem valores de venda.
- **CA-8** · Dado um cliente ativo cujo último acesso foi há 15 dias e outro há 14 dias, quando abrir o painel, então só o primeiro deverá aparecer na lista “Clientes sem uso recente”.
- **CA-9** · Dado um usuário de uma empresa cliente, quando chamar `GET /platform/dashboard`, então a API deverá responder `401`.
- **CA-10** · Dado uma plataforma sem clientes, quando abrir o painel, então os indicadores deverão exibir zeros e R$ 0,00, e as listas, “Nenhum cliente encontrado”.
- **CA-11** · Dado um cliente `active` sem assinatura, quando abrir o painel, então ele deverá aparecer na lista “Clientes sem plano” e contar R$ 0,00 no MRR.

## Fora de escopo

- Faturamento, ticket médio ou produtos dos clientes (dados comerciais deles).
- Projeções de receita e metas.
- Exportação dos indicadores em CSV.
- Envio de relatórios por e-mail.
- Coorte de retenção e LTV.

## Riscos e perguntas

- O limite de “sem uso recente” é 14 dias? Decidido em 2026-12-03: sim, mais de 14 dias sem login nem renovação de sessão.
- O MRR considera só o preço do plano ou também descontos futuros? Decidido em 2026-12-03: só o preço do plano vigente; a SPEC-010 não tem descontos.
- A contagem de vendas por cliente é aceitável sob o contrato com os clientes (LGPD e confidencialidade)? Decidido em 2026-12-03: sim, só a contagem, sem valores; citar nos termos de uso.
- Como saber quem estava ativo no início do mês? Decidido em 2026-12-03: pela tabela `tenant_status_history` (SPEC-009); suspensos contam como ativos na base do churn.

---

Conferência antes de aprovar (ou rode a skill `revisar-spec`):

- [x] Todo critério vira um teste automático sem interpretação
- [x] Há pelo menos um caso de erro (recusa, sem permissão, dado inválido) e um de borda (lista vazia, limite, fuso, tela estreita)
- [x] Todo endpoint ou integração citado existe no contrato, ou está em "Pendências de outros times"
- [x] "Fora de escopo" tem pelo menos um item
- [x] Nenhuma pergunta aberta bloqueia o `CA-1`
