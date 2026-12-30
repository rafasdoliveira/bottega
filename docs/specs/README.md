# Specs

O que cada funcionalidade faz, em critérios de aceite verificáveis (`CA-N`). O fluxo (escrever, revisar, aprovar, implementar) está em [`docs/README.md`](../README.md); o modelo, em [`docs/modelos/spec.md`](../modelos/spec.md).

Spec nova: próximo número livre da tabela, sem reaproveitar números. Ao mudar a situação de uma spec, atualize a linha aqui.

| Spec | Título | Situação | Issue |
| ---- | ------ | -------- | ----- |
| [SPEC-001](SPEC-001-isolar-os-dados-por-cliente.md) | Isolar os dados por cliente | aprovada | #16 |
| [SPEC-002](SPEC-002-gerenciar-produtos-e-categorias.md) | Gerenciar produtos e categorias | implementada | #17 |
| [SPEC-003](SPEC-003-controlar-estoque-e-custo-medio.md) | Controlar estoque e custo médio | implementada | #18 |
| [SPEC-004](SPEC-004-realizar-vendas-no-pdv.md) | Realizar vendas no PDV | aprovada | #19 |
| [SPEC-005](SPEC-005-controlar-abertura-e-fechamento-de-caixa.md) | Controlar abertura e fechamento de caixa | implementada | #20 |
| [SPEC-006](SPEC-006-consultar-e-cancelar-vendas.md) | Consultar e cancelar vendas | aprovada | — |
| [SPEC-007](SPEC-007-exibir-dashboard-e-relatorios.md) | Exibir dashboard e relatórios | aprovada | — |
| [SPEC-008](SPEC-008-configurar-loja-e-permissoes.md) | Configurar loja e permissões | implementada | #23 |
| [SPEC-009](SPEC-009-gerenciar-clientes-da-plataforma.md) | Gerenciar clientes da plataforma | aprovada | — |
| [SPEC-010](SPEC-010-controlar-planos-e-cobranca-dos-clientes.md) | Controlar planos e cobrança dos clientes | aprovada | — |
| [SPEC-011](SPEC-011-exibir-indicadores-da-plataforma.md) | Exibir indicadores da plataforma | aprovada | — |

Nas specs, os endpoints da API (NestJS) e as tabelas do PostgreSQL são contratos propostos: ainda não existe código nem banco. As SPEC-009 a SPEC-011 são do painel da plataforma (backoffice, ADR-012), em que **cliente** é a empresa assinante (tenant). As respostas de erro seguem a convenção proposta no ADR-011: `400` dado inválido, `401` sem sessão, `403` sem permissão, `404` inexistente ou de outro tenant, `409` conflito (duplicidade ou estado já alcançado) e `422` regra de negócio recusada.

Valores em dinheiro (decidido em 2026-12-03, ADR-009): inteiros em centavos no banco e na API (ex.: `total: 8000`). A API devolve junto o texto formatado em pt-BR para exibição (ex.: `totalFormatted: "R$ 80,00"`); o frontend não faz conta com ponto flutuante.
