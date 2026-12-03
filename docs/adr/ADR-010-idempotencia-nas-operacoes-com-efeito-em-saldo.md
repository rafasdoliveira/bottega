# ADR-010 · Exigir chave de idempotência nas operações que alteram saldo ou dinheiro

- **Situação:** aceita
- **Data:** 2026-12-03
- **Decisores:** responsável pelo produto
- **Relacionadas:** SPEC-003, SPEC-004, SPEC-005

## Contexto

No PDV, um clique duplo ou a repetição de uma requisição depois de uma falha de rede pode registrar a mesma venda duas vezes, dando baixa dupla no estoque e lançamento duplo no caixa. O mesmo vale para entradas e ajustes de estoque (que distorcem o custo médio) e para entradas e saídas manuais de caixa. Abrir caixa e cancelar venda já são protegidos pelo estado: uma segunda tentativa recebe `409`.

## Decisão

- `POST /sales`, `POST /stock/entries`, `POST /stock/adjustments` e `POST /cash-sessions/:id/movements` exigem o cabeçalho `Idempotency-Key`. Sem ele, a API responde `400`.
- A chave é um UUID gerado pelo frontend ao montar a operação e reenviado em toda nova tentativa da mesma operação.
- A chave e o hash do corpo da requisição ficam numa coluna da própria tabela da operação (`sales`, `stock_movements`, `cash_movements`), com índice único em (`tenant_id`, `idempotency_key`) quando preenchida. Eles são gravados na mesma transação da operação e não expiram.
- Com a mesma chave e o mesmo corpo, a API responde `200` com o registro original. Com corpo diferente, responde `422` com a mensagem “Esta venda já foi registrada com outros dados” (ou “Esta operação já foi registrada com outros dados”).
- Em chamadas simultâneas, o índice único garante um só registro: a transação que perde a corrida lê o registro vencedor e responde como uma repetição.

## Alternativas consideradas

- **Tabela genérica de chaves com a resposta guardada e prazo de validade:** serve para qualquer endpoint, mas exige guardar respostas e um job de limpeza, e a chave poderia ser gravada sem a operação.
- **Responder `409` na repetição:** o PDV teria de tratar um erro como sucesso.
- **Só desabilitar o botão no frontend:** não cobre repetições por falha de rede nem chamadas diretas à API.

## Consequências

- **Ganhamos:** nenhuma venda nem movimentação duplicada, e repetir uma requisição se torna seguro.
- **Pagamos:** uma coluna e um índice a mais em três tabelas. O frontend precisa guardar a chave enquanto a operação não for confirmada, e cada endpoint novo com efeito em saldo precisa seguir esta regra.
- **Rever quando:** surgirem integrações externas (webhooks de pagamento, TEF) que precisem de idempotência fora dessas tabelas.
- **Regra no código:** um decorator ou interceptor de idempotência na API; os índices únicos nos scripts SQL; SPEC-003 CA-14 e CA-15, SPEC-004 CA-10 e CA-14 a CA-16, SPEC-005 CA-11 e CA-12.

---

Conferência antes de aceitar:

- [ ] O contexto se entende sem ter participado da conversa
- [ ] Há pelo menos uma alternativa real, com o motivo da recusa
- [ ] Há pelo menos uma consequência negativa
- [ ] A decisão diz onde é verificada (teste, lint, hook, AGENTS.md)
