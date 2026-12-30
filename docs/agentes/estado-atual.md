# Estado atual

O que está em transição, pendente ou diferente do combinado, por assunto. Leia o item do assunto antes de começar uma tarefa nele (AGENTS.md, "Referências").

Regras deste arquivo:

- Curto: uma a três linhas por item, apontando para a spec, o ADR ou a issue em vez de repetir o conteúdo
- Só o que o código não mostra sozinho: mock no lugar de endpoint que ainda não existe, regra que difere da especificação, migração pela metade
- Item resolvido sai daqui no mesmo PR que o resolve

## Projeto

- SPEC-001 (isolamento por cliente) implementada na API e no web, menos o CA-6, que espera a SPEC-009 (cadastro do cliente). Ainda não há cadastro de tenant pelo painel: o tenant e o primeiro administrador entram direto no banco.
- SPEC-008 (loja e permissões) implementada, menos os CA-2 e CA-4 e a parte de vendas do CA-3, que dependem da SPEC-004: essas configurações já são gravadas, mas ainda não têm efeito. O estoque negativo já vale nos ajustes de estoque (SPEC-003). Sem plano (SPEC-010), não há limite de lojas nem de usuários. A tela de usuários ainda não muda as lojas de um operador já cadastrado (a API aceita `storeIds` no `PATCH /users/:id`).
- SPEC-002 (produtos e categorias) implementada, menos o lado da API do CA-5: o `DELETE /products/:id` ainda não recusa produto vendido, porque a `sale_items` só nasce com a SPEC-004. A tela já mostra a recusa (`422`) e mantém a inativação.
- SPEC-005 (caixa) implementada, menos PIX e cartões no resumo do fechamento (CA-5), que vêm de `sale_payments` (SPEC-004): até lá, o resumo devolve 0 nessas formas. As vendas e os estornos em dinheiro entram em `cash_movements` (`sale`, `refund`) quando a SPEC-004 e a SPEC-006 existirem. Elas devem travar a sessão como o caixa faz (`CashSessionsRepository.travar`) antes de gravar: sem a trava, uma venda simultânea ao fechamento fica fora do esperado, e o trigger do banco só recusa a sessão já fechada.
- `GET /cash-sessions` sem `from` e `to` devolve todo o histórico da loja, sem limite, e a tela sempre pede assim. Falta decidir um período padrão ou paginação antes de a loja acumular muitos caixas.
- A venda (SPEC-004) e o cancelamento (SPEC-006) devem travar a unidade do produto (`ProductsService.travarUnidade`) antes do saldo, como as entradas e os ajustes. Falta decidir o que fazer ao cancelar uma venda fracionada de um produto que depois mudou para `un`: a devolução traria a fração de volta.
- O histórico de estoque usa a unidade atual do produto: depois da troca para `un`, as movimentações fracionadas antigas aparecem sem a fração (1,5 kg vira "1 un"). Falta decidir como mostrá-las.
- O web ainda não tem roteamento: o `App.tsx` alterna entre login, troca de senha, sem acesso e a área de trabalho, e o menu troca o módulo em estado. A biblioteca de rotas entra quando um módulo precisar de endereço próprio (link ou voltar do navegador).
- O web usa o shadcn/ui (preset Vega, componentes em `src/shared/ui`), com os blocos `login-04` no login e `sidebar-03` na navegação. O backoffice ainda não tem o shadcn nem login (SPEC-009). A barra lateral grava o cookie `sidebar_state` (aberta ou recolhida, sem dado pessoal) e recolhe com Ctrl/Cmd+B. TanStack Table ainda não está instalado: entra com a primeira listagem que precisar de ordenação ou paginação.
- Há um ambiente de homologação no servidor do dono (`deploy/`, roteiro em `deploy/README.md`): Docker Compose com o túnel da Cloudflare, publicado a cada merge na `develop` com `deploy/publicar.sh`. Produção ainda não tem roteiro.
- Na homologação, a empresa, a loja e o primeiro administrador são criados pelo comando `criar-empresa` (`apps/api/src/cli/`), até o painel da SPEC-009.
- O web e a API ficam na mesma origem (o Vite faz isso em desenvolvimento e o nginx do web na homologação, com o prefixo `/api`), porque o cookie de refresh é `SameSite=Strict` no caminho `/auth`.
- A seção "Versões" do AGENTS.md ainda está para preencher.
