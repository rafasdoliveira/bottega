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
| `database/`                 | Scripts SQL numerados do schema, papéis e RLS; regras no `README.md` da pasta    |
| `database/001-tenants-usuarios-e-sessoes.sql` | Tenants, lojas, usuários, vínculos e refresh tokens, com RLS e funções de login (SPEC-001) |
| `database/local/iniciar-banco.sh` | Só no banco local: aplica os scripts e cria o usuário da API (`API_DB_USER`)    |

### `apps/api` (NestJS)

| Caminho                     | O que é                                                                          |
| --------------------------- | -------------------------------------------------------------------------------- |
| `src/main.ts`               | Lê o `.env` da raiz (se existir) e sobe a API na porta `API_PORT`                 |
| `src/app.setup.ts`          | Cookies, validação e filtro de erros, comuns à API e aos testes                   |
| `src/app.module.ts`         | Módulo raiz: registra os módulos e controllers                                   |
| `src/common/health/`        | `GET /health`, para conferir se a API está no ar                                 |
| `src/common/config/`        | Variáveis de ambiente da API (`DATABASE_URL`, `JWT_SECRET`)                       |
| `src/common/database/`      | Pool do `pg` e `Database`: transação com `app.tenant_id` e `app.store_id` (ADR-008) |
| `src/common/auth/`          | JWT de acesso (`TokenDeAcessoGuard`), `@Publica()` e `@SessaoAtual()`             |
| `src/common/tenant/`        | `TenantContextInterceptor` (vínculo, status do tenant, loja) e `@RequerLoja()`     |
| `src/common/errors/`        | Corpo de erro do ADR-011 e erro 400 com os campos inválidos                       |
| `src/auth/`                 | `/auth/login`, `refresh`, `logout` e `me` (SPEC-001, ADR-007)                     |
| `src/stores/`               | `GET /stores/:id` (SPEC-001)                                                      |
| `src/test/`                 | Banco dos testes (`banco.global-setup.ts`), `criarApp` e os dados de teste         |
| `nest-cli.json`             | Configuração do `nest build` e do `nest start`                                   |
| `tsconfig.build.json`       | TypeScript do build, sem os arquivos de teste                                    |
| `vitest.config.mts`         | Vitest com SWC, para os decorators do NestJS                                     |

### `apps/web` e `apps/backoffice` (React com Vite)

| Caminho                     | O que é                                                                          |
| --------------------------- | -------------------------------------------------------------------------------- |
| `index.html`                | Página que carrega o `src/main.tsx`                                              |
| `src/main.tsx`              | Monta o React no `#root`                                                         |
| `src/App.tsx`               | Tela inicial; no web, alterna entre login, sem acesso e a empresa com a loja       |
| `src/index.css`             | Entrada do Tailwind                                                              |
| `src/test/setup.ts`         | Matchers do `jest-dom` para os testes                                            |
| `vite.config.ts`            | Vite, Tailwind e Vitest (jsdom); porta 5173 no web e 5174 no backoffice; no web, o proxy `/api` para a API local |

### Só no `apps/web`

| Caminho                     | O que é                                                                          |
| --------------------------- | -------------------------------------------------------------------------------- |
| `src/shared/api/client.ts`  | Axios com o token em memória, `X-Store-Id` e renovação no `401` (ADR-007)          |
| `src/auth/`                 | Tela de login e chamadas de `/auth` (SPEC-001)                                     |
| `src/test/http-falso.ts`    | `simularApi`: respostas fixas da API nos testes                                  |
| `src/vite-env.d.ts`         | Tipos do Vite e da variável `VITE_API_URL`                                      |
