# Estado atual

O que está em transição, pendente ou diferente do combinado, por assunto. Leia o item do assunto antes de começar uma tarefa nele (AGENTS.md, "Referências").

Regras deste arquivo:

- Curto: uma a três linhas por item, apontando para a spec, o ADR ou a issue em vez de repetir o conteúdo
- Só o que o código não mostra sozinho: mock no lugar de endpoint que ainda não existe, regra que difere da especificação, migração pela metade
- Item resolvido sai daqui no mesmo PR que o resolve

## Projeto

- O workspace tem só a base dos três apps (#14): a API responde `GET /health`, e o web e o backoffice exibem uma tela inicial. Nenhuma funcionalidade nem tabela existe ainda; o schema começa na SPEC-001.
- As seções "Convenções de código" (idioma dos nomes, padrões de erro e de validação) e "Versões" do AGENTS.md ficam para preencher com a primeira funcionalidade (SPEC-001).
- TanStack Query e Table, Axios, React Hook Form, Zod e shadcn/ui (frontends) e `pg` e `class-validator` (API) ainda não estão instalados: entram com a primeira funcionalidade que os usar (ADR-006).
- A subida do PostgreSQL pelo `docker-compose.yml` foi validada só na sintaxe (`docker compose config`), sem o Docker rodando.
