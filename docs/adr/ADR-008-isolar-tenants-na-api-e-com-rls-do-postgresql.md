# ADR-008 · Isolar os tenants na API e com Row Level Security do PostgreSQL

- **Situação:** aceita
- **Data:** 2026-12-03
- **Decisores:** responsável pelo produto
- **Relacionadas:** SPEC-001, ADR-006

## Contexto

Várias empresas (tenants) compartilham o mesmo banco e as mesmas tabelas, separadas pela coluna `tenant_id`. Se o isolamento depender só de a API lembrar o filtro em cada consulta, um único esquecimento expõe os dados de outra empresa. Sem o Supabase (ADR-006), a RLS não vem pronta: é a API que precisa informar ao banco quem é o tenant de cada requisição.

## Decisão

- **Primeira barreira, na API:** o tenant vem sempre da sessão autenticada, nunca do corpo da requisição. A loja vem do cabeçalho `X-Store-Id`, conferido contra os vínculos do usuário. Os guards e os services filtram toda consulta por `tenant_id` e `store_id`.
- **Segunda barreira, no banco:** toda tabela com `tenant_id` tem `ENABLE` e `FORCE ROW LEVEL SECURITY`, com políticas que comparam a coluna com `current_setting('app.tenant_id', true)` (e `app.store_id`, onde couber). Sem a variável definida, a consulta retorna zero linhas.
- Cada requisição autenticada roda numa transação em que a API executa `SET LOCAL app.tenant_id` e `app.store_id` antes de qualquer consulta. `SET LOCAL` vale só para a transação, para que o valor não vaze para a próxima requisição que reusar a conexão do pool.
- A API conecta com um papel próprio, sem `BYPASSRLS` e sem ser dono das tabelas. Os scripts SQL rodam com outro papel.

## Alternativas consideradas

- **Só na API:** mais simples, mas uma consulta sem filtro expõe dados de outro tenant sem que nada a barre.
- **Um schema ou um banco por tenant:** isolamento físico, mas multiplica os scripts de schema e as conexões a cada empresa nova.

## Consequências

- **Ganhamos:** um erro de filtro na API não vaza dados de outro tenant, e o isolamento pode ser testado direto no banco.
- **Pagamos:** toda requisição precisa de transação e do `SET LOCAL`, inclusive as de leitura. As políticas também precisam de testes, e consultas administrativas que cruzam tenants exigem um papel separado.
- **Rever quando:** um tenant precisar de banco dedicado por contrato ou por volume.
- **Regra no código:** a camada de acesso ao banco da API (transação por requisição com `SET LOCAL`); as políticas nos scripts SQL; SPEC-001 CA-2, CA-7, CA-11 e CA-12.

---

Conferência antes de aceitar:

- [ ] O contexto se entende sem ter participado da conversa
- [ ] Há pelo menos uma alternativa real, com o motivo da recusa
- [ ] Há pelo menos uma consequência negativa
- [ ] A decisão diz onde é verificada (teste, lint, hook, AGENTS.md)
