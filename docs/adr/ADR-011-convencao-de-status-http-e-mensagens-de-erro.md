# ADR-011 · Padronizar os status HTTP e as mensagens de erro da API

- **Situação:** aceita
- **Data:** 2026-12-03
- **Decisores:** responsável pelo produto
- **Relacionadas:** SPEC-001 a SPEC-008

## Contexto

Os critérios das specs verificam as recusas pelo status da resposta e pela mensagem exibida na tela. Sem uma convenção, cada módulo da API escolheria um status diferente para o mesmo tipo de erro, e o frontend não teria como tratar os erros de forma única. A regra do projeto também proíbe mostrar a quem usa detalhes técnicos (stack, SQL, payload).

## Decisão

| Status | Quando |
| ------ | ------ |
| `400` | Dado inválido: formato, campo obrigatório, valor fora da faixa, cabeçalho obrigatório ausente |
| `401` | Sem sessão válida, token de acesso expirado ou refresh token inválido |
| `403` | Autenticado, mas sem permissão para a operação ou a loja |
| `404` | Registro inexistente ou de outro tenant: a API não diferencia os dois casos |
| `409` | Conflito com o estado atual: duplicidade (SKU, código de barras) ou estado já alcançado (venda já cancelada, caixa já aberto) |
| `422` | Regra de negócio recusada: estoque insuficiente, pagamento não cobre o total, caixa fechado, chave de idempotência com outro corpo |

- O corpo de erro é `{ "statusCode": <número>, "message": "<texto para quem usa, em pt-BR>" }`. Erros `400` de validação trazem também `fields`, com a mensagem de cada campo inválido.
- O `message` é o texto exato que as specs pedem na tela. O frontend o exibe sem reescrever.
- Erros inesperados respondem `500` com uma mensagem genérica. O detalhe vai só para o log, sem dados pessoais.

## Alternativas consideradas

- **`400` para todo erro de cliente:** mais simples, mas o frontend não distingue dado inválido de regra de negócio, e os critérios das specs ficam ambíguos.
- **Mensagens definidas no frontend, a partir de códigos de erro:** permite traduzir, mas duplica a lista de erros nos dois projetos. Por enquanto o sistema só fala pt-BR.

## Consequências

- **Ganhamos:** critérios verificáveis pelo status, tratamento único de erros no frontend e a mesma mensagem na API e na tela.
- **Pagamos:** um filtro de exceções global na API e disciplina para escolher entre `409` e `422`. Os textos ficam na API, o que dificulta traduzi-los.
- **Rever quando:** o sistema precisar de outro idioma ou de uma API pública para terceiros (nesse caso, considerar códigos de erro estáveis).
- **Regra no código:** filtro de exceções global da API; interceptor de erros do Axios no frontend; critérios das SPEC-001 a SPEC-008.

---

Conferência antes de aceitar:

- [ ] O contexto se entende sem ter participado da conversa
- [ ] Há pelo menos uma alternativa real, com o motivo da recusa
- [ ] Há pelo menos uma consequência negativa
- [ ] A decisão diz onde é verificada (teste, lint, hook, AGENTS.md)
