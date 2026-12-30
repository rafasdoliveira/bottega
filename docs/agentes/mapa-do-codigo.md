# Mapa do código

Onde cada coisa mora, para o agente achar sem varrer o repositório. Atualize no mesmo PR que criar, mover ou remover arquivos (AGENTS.md, "Estrutura").

Uma linha por arquivo ou pasta relevante, dizendo o que ele faz em poucas palavras. Arquivos de teste e gerados não entram.

## Infraestrutura do repositório

| Caminho                     | O que é                                                                          |
| --------------------------- | -------------------------------------------------------------------------------- |
| `AGENTS.md`                 | Regras para todos os agentes de IA; `CLAUDE.md` e `GEMINI.md` só o importam      |
| `.agents/skills/`           | Skills (roteiros de tarefa); `.claude/skills` é um link para cá                  |
| `.claude/agents/`           | Subagentes: `revisor-codigo` e `escritor-testes`                                 |
| `.claude/`, `.codex/`, `.gemini/`, `.geminiignore` | Permissões de cada ferramenta de IA, equivalentes entre si |
| `.githooks/`                | Hooks do git (`commit-msg`, `pre-commit`, `pre-push`), ligados pelo `configurar` |
| `.github/workflows/`        | CI, convenções do PR, labels do PR, sincronização de labels, issues das specs    |
| `.github/ISSUE_TEMPLATE/`   | Modelos de issue: `feature`, `bug` e `tarefa`                                    |
| `.github/labels.json`       | Todas as labels do repositório (nome, cor, descrição)                            |
| `scripts/configurar.mjs`    | Configura o clone: hooks e link das skills                                       |
| `scripts/convencoes-git.mjs`| Regras de commit, branch, título e destino do PR                                 |
| `scripts/bloquear-segredos.mjs` | Bloqueia `.env`, chaves e tokens no commit                                   |
| `scripts/labels.mjs`        | Labels automáticas do PR e sincronização do `labels.json`                        |
| `scripts/issues-das-specs.mjs` | Cria a issue de cada spec aprovada                                            |
| `scripts/github.mjs`        | Chamadas à API do GitHub pelo `fetch`                                            |
| `docs/`                     | Specs, ADRs, postmortems, modelos e estes documentos de apoio                    |

## Código do projeto

### Raiz do workspace

| Caminho                     | O que é                                                                          |
| --------------------------- | -------------------------------------------------------------------------------- |
| `package.json`              | Scripts da raiz (`lint`, `typecheck`, `test`, `build`, `format`) e ferramentas comuns |
| `pnpm-workspace.yaml`       | Apps do workspace e pacotes autorizados a rodar script de instalação             |
| `tsconfig.base.json`        | Opções do TypeScript (`strict`) herdadas pelos três apps                         |
| `eslint.config.js`          | ESLint de todo o repositório (typescript-eslint; regras de hooks nos frontends)  |
| `.nvmrc`                    | Versão do Node (22), usada também pelo CI                                        |
| `.prettierrc.json`          | Formatação do código                                                             |
| `.prettierignore`           | O que o Prettier não formata (docs, scripts e configuração do processo)          |
| `docker-compose.yml`        | PostgreSQL 17 local; na primeira subida roda `database/local/iniciar-banco.sh`    |
| `docker-compose.test.yml`   | PostgreSQL dos testes da API (porta 55432, em memória, credenciais fictícias)     |
| `.dockerignore`             | O que fica fora do contexto das imagens (dependências, builds, `.env`)            |
| `deploy/`                   | Homologação: `docker-compose.yml`, nginx do web, `aplicar-scripts.sh` (scripts novos do banco), `publicar.sh` e o roteiro no `README.md` |
| `database/`                 | Scripts SQL numerados do schema, papéis e RLS; regras no `README.md` da pasta    |
| `database/001-tenants-usuarios-e-sessoes.sql` | Tenants, lojas, usuários, vínculos e refresh tokens, com RLS e funções de login (SPEC-001) |
| `database/002-lojas-configuracoes-e-usuarios.sql` | Dados da loja, `store_settings` e permissões de cadastro de lojas e usuários (SPEC-008) |
| `database/003-produtos-e-categorias.sql` | Categorias, produtos, sequência de SKU e saldo, custo médio e mínimo por loja, com RLS e `unaccent` na busca (SPEC-002) |
| `database/004-movimentacoes-de-estoque.sql` | Livro de movimentações de estoque (`stock_movements`), com a chave de idempotência, e a escrita do saldo e do custo médio (SPEC-003) |
| `database/005-sessoes-de-caixa.sql` | Sessões de caixa (uma aberta por operador e loja) e movimentações do caixa, com a chave de idempotência (SPEC-005) |
| `database/006-vendas.sql` | Vendas, itens e pagamentos, contador de vendas por loja e o vínculo da venda com o estoque e o caixa (SPEC-004) |
| `database/local/iniciar-banco.sh` | Só no banco local: aplica os scripts e cria o usuário da API (`API_DB_USER`)    |

### `apps/api` (NestJS)

| Caminho                     | O que é                                                                          |
| --------------------------- | -------------------------------------------------------------------------------- |
| `src/main.ts`               | Lê o `.env` da raiz (se existir) e sobe a API na porta `API_PORT`                 |
| `src/app.setup.ts`          | Cookies, validação e filtro de erros, comuns à API e aos testes                   |
| `src/app.module.ts`         | Módulo raiz: registra os módulos e controllers                                   |
| `src/common/health/`        | `GET /health`, para conferir se a API está no ar                                 |
| `src/common/config/`        | Variáveis de ambiente da API (`DATABASE_URL`, `JWT_SECRET`)                       |
| `src/common/database/`      | Pool do `pg` e `Database`: transação com `app.tenant_id` e `app.store_id` (ADR-008); `violouUnicidade` para o erro 23505 |
| `src/common/calculo/`       | Divisão de inteiros arredondada meio para cima, a função única do ADR-009          |
| `src/common/formatacao/`    | Texto pt-BR de dinheiro e quantidade que acompanha cada inteiro (ADR-009)         |
| `src/common/auth/`          | JWT de acesso (`TokenDeAcessoGuard`), `@Publica()`, `@SessaoAtual()`, `@Papeis()` e `@AceitaSenhaProvisoria()` |
| `src/common/senha/`         | Política de senha e geração da senha provisória (SPEC-008)                        |
| `src/common/validacao/`     | Validação de CNPJ (`@IsCnpj()`) e `@PodeFaltar()` (campo opcional que não aceita `null`) e `@FiltroOpcional()` (filtro vazio na query vale como ausente) |
| `src/common/tenant/`        | `TenantContextInterceptor` (vínculo, status do tenant, senha provisória, papel, loja) e `@RequerLoja()` |
| `src/common/idempotencia/`  | `@ChaveDeIdempotencia()` (cabeçalho `Idempotency-Key`), hash do corpo e a recusa da chave reaproveitada (ADR-010) |
| `src/common/errors/`        | Corpo de erro do ADR-011 e erro 400 com os campos inválidos                       |
| `src/auth/`                 | `/auth/login`, `refresh`, `logout`, `me` (SPEC-001, ADR-007) e `change-password` (SPEC-008) |
| `src/stores/`               | `GET /stores/:id` (SPEC-001); criar e alterar loja e configurações (SPEC-008)     |
| `src/cash-sessions/`        | Caixa: abrir, movimentar, resumo, fechar e histórico, no fuso da loja (SPEC-005) |
| `src/categories/`           | Categorias do tenant: listar, cadastrar e renomear (SPEC-002)                     |
| `src/products/`             | Produtos: listar com busca e saldo da loja, cadastrar com SKU gerado, alterar e excluir (SPEC-002) |
| `src/sales/`                | `POST /sales`: venda com itens, desconto, pagamentos, baixa de estoque e caixa numa transação; as contas ficam em `calculo-da-venda.ts` (SPEC-004) |
| `src/stock/`                | Entradas, ajustes e histórico de estoque da loja, e a função única do custo médio (`custo-medio.ts`) (SPEC-003) |
| `src/users/`                | Usuários do tenant: listar, cadastrar, alterar e gerar senha provisória (SPEC-008) |
| `src/cli/`                  | `criar-empresa`: cadastra empresa, loja e administrador de demonstração          |
| `src/test/`                 | Banco dos testes (`banco.global-setup.ts`), `criarApp` e os dados de teste         |
| `Dockerfile`                | Imagem da API (contexto: raiz do repositório)                                    |
| `nest-cli.json`             | Configuração do `nest build` e do `nest start`                                   |
| `tsconfig.build.json`       | TypeScript do build, sem os arquivos de teste                                    |
| `vitest.config.mts`         | Vitest com SWC, para os decorators do NestJS                                     |

### `apps/web` e `apps/backoffice` (React com Vite)

| Caminho                     | O que é                                                                          |
| --------------------------- | -------------------------------------------------------------------------------- |
| `index.html`                | Página que carrega o `src/main.tsx`                                              |
| `src/main.tsx`              | Monta o React no `#root`                                                         |
| `src/App.tsx`               | Tela inicial; no web, alterna entre login, troca de senha, sem acesso e a área de trabalho com o menu |
| `src/index.css`             | Entrada do Tailwind; no web, também o tema do shadcn/ui (variáveis de cor e fonte Inter) |
| `src/test/setup.ts`         | Matchers do `jest-dom`; no web, também `matchMedia` e `ResizeObserver`, que o jsdom não tem |
| `vite.config.ts`            | Vite, Tailwind e Vitest (jsdom); porta 5173 no web e 5174 no backoffice; no web, o alias `@/` (`src/`), o proxy `/api` para a API local e a divisão das bibliotecas em pacotes próprios |

### Só no `apps/web`

| Caminho                     | O que é                                                                          |
| --------------------------- | -------------------------------------------------------------------------------- |
| `src/shared/api/client.ts`  | Axios com o token em memória, `X-Store-Id` e renovação no `401` (ADR-007)          |
| `src/auth/`                 | Telas de login e de troca de senha e chamadas de `/auth` (SPEC-001, SPEC-008)      |
| `components.json`           | Configuração do shadcn/ui (preset Vega); os aliases apontam para `src/shared`     |
| `src/shared/ui/`            | Componentes do shadcn/ui, gerados pelo CLI (`pnpm --filter web exec shadcn add <nome>`); não edite à mão sem motivo |
| `src/shared/lib/utils.ts`   | `cn`, que junta as classes do Tailwind                                           |
| `src/shared/hooks/`         | `useIsMobile`, usado pela barra lateral                                          |
| `src/shared/api/idempotencia.ts` | `useChaveDeIdempotencia`: a mesma chave em cada nova tentativa de uma operação (ADR-010) |
| `src/shared/formularios/`   | `Campo` (rótulo, controle e erro com o `Field` do shadcn), `Aviso` e `aplicarErrosDoServidor` (erros por campo do ADR-011) |
| `src/shared/layout/`        | `BarraLateral` (bloco `sidebar-03`) e `menu.ts`, os módulos em grupos por papel (SPEC-008) |
| `src/products/`             | Catálogo: listagem com busca e formulário de produto; `useProdutos` é o hook público, usado também pelo estoque (SPEC-002) |
| `src/stock/`                | Tela de estoque: lista com saldo, formulários de entrada e ajuste e histórico do produto (SPEC-003) |
| `src/shared/formatacao/`    | Conversão do texto digitado em centavos e milésimos (ADR-009) |
| `src/cash-sessions/`        | Tela de caixa: abertura, entradas e saídas, fechamento com o resumo e histórico por período (SPEC-005) |
| `src/categories/`           | Cartão de categorias e o hook `useCategorias`, usado pelo formulário de produto (SPEC-002) |
| `src/stores/`               | Telas de dados e configurações da loja e de nova loja (SPEC-008); `useFusoDaLoja`, usado pelo caixa                  |
| `src/users/`                | Tela de usuários, com a senha provisória exibida uma vez (SPEC-008)               |
| `Dockerfile`                | Imagem do web: build do Vite servido pelo nginx (contexto: raiz do repositório)   |
| `src/test/renderizar.tsx`   | `renderizarComConsultas`: renderiza com o `QueryClient` dos testes               |
| `src/test/http-falso.ts`    | `simularApi`: respostas fixas da API nos testes                                  |
| `src/vite-env.d.ts`         | Tipos do Vite e da variável `VITE_API_URL`                                      |
