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
| `docker-compose.yml`        | PostgreSQL 17 local; aplica `database/` na primeira subida                       |
| `database/`                 | Scripts SQL numerados do schema, papéis e RLS; regras no `README.md` da pasta    |

### `apps/api` (NestJS)

| Caminho                     | O que é                                                                          |
| --------------------------- | -------------------------------------------------------------------------------- |
| `src/main.ts`               | Sobe a API na porta `API_PORT`                                                   |
| `src/app.module.ts`         | Módulo raiz: registra os módulos e controllers                                   |
| `src/common/health/`        | `GET /health`, para conferir se a API está no ar                                 |
| `nest-cli.json`             | Configuração do `nest build` e do `nest start`                                   |
| `tsconfig.build.json`       | TypeScript do build, sem os arquivos de teste                                    |
| `vitest.config.mts`         | Vitest com SWC, para os decorators do NestJS                                     |

### `apps/web` e `apps/backoffice` (React com Vite)

| Caminho                     | O que é                                                                          |
| --------------------------- | -------------------------------------------------------------------------------- |
| `index.html`                | Página que carrega o `src/main.tsx`                                              |
| `src/main.tsx`              | Monta o React no `#root`                                                         |
| `src/App.tsx`               | Tela inicial                                                                     |
| `src/index.css`             | Entrada do Tailwind                                                              |
| `src/test/setup.ts`         | Matchers do `jest-dom` para os testes                                            |
| `vite.config.ts`            | Vite, Tailwind e Vitest (jsdom); porta 5173 no web e 5174 no backoffice          |
