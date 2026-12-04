# Estado atual

O que está em transição, pendente ou diferente do combinado, por assunto. Leia o item do assunto antes de começar uma tarefa nele (AGENTS.md, "Referências").

Regras deste arquivo:

- Curto: uma a três linhas por item, apontando para a spec, o ADR ou a issue em vez de repetir o conteúdo
- Só o que o código não mostra sozinho: mock no lugar de endpoint que ainda não existe, regra que difere da especificação, migração pela metade
- Item resolvido sai daqui no mesmo PR que o resolve

## Projeto

- SPEC-001 (isolamento por cliente) implementada na API e no web, menos o CA-6, que espera as SPEC-008 e SPEC-009. Ainda não há cadastro de tenant, loja nem usuário pelas telas: os dados de teste entram direto no banco.
- O web ainda não tem roteamento: o `App.tsx` alterna entre login, sem acesso e a tela inicial. A biblioteca de rotas entra com a primeira spec que tiver mais de uma tela.
- shadcn/ui e TanStack Table ainda não estão instalados (frontends): entram com a primeira tela que os usar. O backoffice ainda não tem login (SPEC-009).
- O usuário de login da API em produção é criado à mão por quem administra o banco (`database/README.md`); ainda não há roteiro de deploy.
- Em produção, o web e a API precisam ficar na mesma origem (o Vite faz isso em desenvolvimento, com o proxy `/api`), porque o cookie de refresh é `SameSite=Strict` no caminho `/auth`.
- A seção "Versões" do AGENTS.md ainda está para preencher.
