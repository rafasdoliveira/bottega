# Estado atual

O que está em transição, pendente ou diferente do combinado, por assunto. Leia o item do assunto antes de começar uma tarefa nele (AGENTS.md, "Referências").

Regras deste arquivo:

- Curto: uma a três linhas por item, apontando para a spec, o ADR ou a issue em vez de repetir o conteúdo
- Só o que o código não mostra sozinho: mock no lugar de endpoint que ainda não existe, regra que difere da especificação, migração pela metade
- Item resolvido sai daqui no mesmo PR que o resolve

## Projeto

- SPEC-001 (isolamento por cliente) implementada na API e no web, menos o CA-6, que espera a SPEC-009 (cadastro do cliente). Ainda não há cadastro de tenant pelo painel: o tenant e o primeiro administrador entram direto no banco.
- SPEC-008 (loja e permissões) implementada. Sem plano (SPEC-010), não há limite de lojas nem de usuários. A tela de usuários ainda não muda as lojas de um operador já cadastrado (a API aceita `storeIds` no `PATCH /users/:id`).
- SPEC-004 (vendas) só na API (`POST /sales`): falta a tela do PDV (CA-1 a CA-3, CA-12 e as mensagens na tela). Antes dela, o dono decide se o carrinho pode calcular o total no navegador: o CA-3 pede recálculo imediato, e o ADR-009 proíbe conta de dinheiro no frontend.
- O cancelamento (SPEC-006) deve travar a sessão de caixa antes de gravar o estorno, como a venda faz (`CashSessionsService.travarAberto`): sem a trava, um estorno simultâneo ao fechamento fica fora do esperado.
- O cancelamento (SPEC-006) deve seguir a ordem de travas da venda (SPEC-004, notas): caixa, unidade do produto (`ProductsService.travarUnidade`) e saldo. Falta decidir o que fazer ao cancelar uma venda fracionada de um produto que depois mudou para `un`: a devolução traria a fração de volta.
- O histórico de estoque usa a unidade atual do produto: depois da troca para `un`, as movimentações fracionadas antigas aparecem sem a fração (1,5 kg vira "1 un"). Falta decidir como mostrá-las.
- O web ainda não tem roteamento: o `App.tsx` alterna entre login, troca de senha, sem acesso e a área de trabalho, e o menu troca o módulo em estado. A biblioteca de rotas entra quando um módulo precisar de endereço próprio (link ou voltar do navegador).
- O web usa o shadcn/ui (preset Vega, componentes em `src/shared/ui`), com os blocos `login-04` no login e `sidebar-03` na navegação. O backoffice ainda não tem o shadcn nem login (SPEC-009). A barra lateral grava o cookie `sidebar_state` (aberta ou recolhida, sem dado pessoal) e recolhe com Ctrl/Cmd+B. TanStack Table ainda não está instalado: entra com a primeira listagem que precisar de ordenação ou paginação.
- Há um ambiente de homologação no servidor do dono (`deploy/`, roteiro em `deploy/README.md`): Docker Compose com o túnel da Cloudflare, publicado a cada merge na `develop` com `deploy/publicar.sh`. Produção ainda não tem roteiro.
- Na homologação, a empresa, a loja e o primeiro administrador são criados pelo comando `criar-empresa` (`apps/api/src/cli/`), até o painel da SPEC-009.
- O web e a API ficam na mesma origem (o Vite faz isso em desenvolvimento e o nginx do web na homologação, com o prefixo `/api`), porque o cookie de refresh é `SameSite=Strict` no caminho `/auth`.
- A seção "Versões" do AGENTS.md ainda está para preencher.
