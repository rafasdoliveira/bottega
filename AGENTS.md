# AGENTS.md — Bottega

## Visão geral

O Bottega é um SaaS de gestão comercial para pequenos varejos: produtos, estoque com custo médio, vendas no PDV, caixa, cancelamentos e relatórios, com várias empresas (tenants) no mesmo banco e isolamento por tenant e loja. Tem dois frontends: o aplicativo das lojas, usado pelas empresas clientes, e o painel da plataforma (backoffice), usado pelo dono do Bottega para cadastrar clientes, controlar planos e cobrança e ver indicadores (ADR-012). Os dois falam com uma única API NestJS, que é a única a acessar o PostgreSQL.

O workspace tem só a base dos três apps (#14); as funcionalidades entram spec por spec. O contrato de cada endpoint e tabela está na spec da funcionalidade (`docs/specs/`), e as decisões transversais nos ADRs a partir do 006. Não invente campos, endpoints nem status HTTP: confira na spec e no ADR-011; o que faltar vira pergunta na spec.

## Stack

Definida no ADR-006; as versões estão nos `package.json`. O TypeScript fica na 6.0 enquanto o typescript-eslint e o `@nestjs/cli` não aceitarem a 7.

- **Linguagem:** TypeScript em tudo, com `strict` ligado
- **Runtime e pacotes:** Node 22 LTS e pnpm, num workspace (`pnpm-workspace.yaml`)
- **Frontends** (`apps/web` e `apps/backoffice`): React com Vite (SPA), Tailwind CSS, shadcn/ui, TanStack Query (estado do servidor), TanStack Table (listagens), Axios (cliente HTTP), React Hook Form com Zod (formulários)
- **API** (`apps/api`): NestJS, REST, com validação de entrada por `class-validator`
- **Banco:** PostgreSQL próprio, com Row Level Security (ADR-008). Acesso pelo driver `pg` com SQL escrito à mão, sem ORM. Schema em scripts SQL numerados em `database/`, sem ferramenta de migrations
- **Sessão:** JWT de acesso (15 min) e refresh token em cookie `httpOnly` (7 dias, com rotação); senhas com argon2id (ADR-007)
- **Testes:** Vitest nos três apps
- **Lint e formatação:** ESLint e Prettier

## Estrutura

Monorepo com workspace do pnpm:

```
apps/
  web/          aplicativo das lojas (React)
  backoffice/   painel da plataforma (React)
  api/          API NestJS
database/       scripts SQL do schema, papéis e políticas de RLS, aplicados em ordem (001-*.sql, 002-*.sql...)
docs/           specs, ADRs, postmortems e referências dos agentes
scripts/        scripts do processo do repositório (Node puro)
```

- **Pastas por módulo de negócio** nos três apps (ex.: `products`, `stock`, `sales`, `cash-sessions`, `reports`, `stores`, `users`; no painel, `tenants`, `plans`, `invoices`, `dashboard`). Cada módulo junta suas telas, hooks, chamadas à API e tipos (frontend), ou controller, service, repositório e DTOs (API)
- **Dependências entre apps:** nenhum app importa código de outro. O contrato entre frontend e API é o HTTP descrito nas specs. Código compartilhado só vai para `packages/` quando dois apps precisarem dele de fato
- **Dependências entre módulos:** um módulo usa outro pelo service exportado (API) ou pelos hooks públicos (frontend), nunca pelos arquivos internos. O que é comum a todos (cliente HTTP, layout, guards, conexão ao banco, formatação de valores) fica em `shared/` (frontend) ou `common/` (API)
- **Plataforma isolada:** o módulo `platform` da API, com rotas `/platform`, é o único que usa o pool e o papel de banco da plataforma; os módulos das lojas nunca o importam (ADR-012)

O inventário do que existe hoje, arquivo por arquivo, está em `docs/agentes/mapa-do-codigo.md`: consulte-o para achar onde cada coisa mora e atualize-o no mesmo PR que criar, mover ou remover arquivos.

## Comandos

Rodam na raiz. Para um app só (`api`, `web` ou `backoffice`), use o filtro do pnpm (ex.: `pnpm --filter api test`). O banco local sobe com `docker compose up -d`, depois de copiar o `.env.example` para `.env` (ver `database/README.md`).

| Para                       | Comando                            |
| -------------------------- | ---------------------------------- |
| Instalar dependências      | `pnpm install`                     |
| Rodar localmente           | `pnpm --filter <app> dev` (API na porta 3000, web na 5173, backoffice na 5174) |
| Testes (execução única)    | `pnpm -r test` (`vitest run`); os da API precisam do banco de testes: `docker compose -f docker-compose.test.yml -p bottega-teste up -d` |
| Um arquivo de teste        | `pnpm --filter <app> exec vitest run <arquivo>` |
| Lint                       | `pnpm -r lint`                     |
| Checagem de tipos          | `pnpm -r typecheck`                |
| Build                      | `pnpm -r build`                    |
| Formatação                 | `pnpm format:check` (corrige com `pnpm format`) |
| Testes dos scripts do repo | `node --test "scripts/*.test.mjs"` |
| Configurar o clone         | `node scripts/configurar.mjs`      |
| Publicar na homologação    | `deploy/publicar.sh rafael@servidor-mint` (ver `deploy/README.md`) |

`node scripts/configurar.mjs` roda uma vez por clone: liga os hooks de `.githooks/` e cria o link `.claude/skills` (ver "Agentes de IA"). Os scripts de `scripts/` são Node puro (22+), sem dependências, para funcionar em qualquer stack.

## Convenções de código

- **Idioma:** nomes do código em português (`criarUsuario`, `emTransacao`); o contrato com o mundo de fora fica em inglês, como nas specs (rotas, campos JSON, tabelas e colunas). camelCase no TypeScript, snake_case no SQL
- **API, rotas protegidas por padrão:** o `TokenDeAcessoGuard` confere o JWT e o `TenantContextInterceptor` abre a transação da requisição com o tenant e a loja, depois de conferir no banco o vínculo, o status do tenant e o `X-Store-Id`. Rota sem sessão leva `@Publica()`; rota que trabalha numa loja leva `@RequerLoja()`. A sessão chega ao controller por `@SessaoAtual()`
- **API, banco:** o SQL fica no repositório do módulo (`*.repository.ts`), que usa `Database.transacao()` (a transação da requisição) ou recebe o `PoolClient`. Nada de `pool.query` direto fora de `common/database`, nem de filtrar tenant à mão no lugar da RLS: o filtro da API é a primeira barreira, a RLS a segunda (ADR-008)
- **API, erros:** exceções do NestJS com a mensagem da spec, em pt-BR (`new ForbiddenException('Você não tem acesso a esta empresa')`); o `FiltroDeErros` monta o corpo do ADR-011. Validação de entrada por DTO com `class-validator`, com a mensagem de cada campo
- **Frontends, HTTP:** toda chamada passa pelo `http` de `shared/api/client.ts`, que guarda o token só em memória, envia o `X-Store-Id` e renova a sessão no `401`. Componente não chama o Axios direto: usa as funções do `api.ts` do módulo. A mensagem de erro exibida é a da API (`mensagemDoErro`), sem reescrever
- **Frontends, formulários:** React Hook Form com esquema do Zod; as mensagens dos campos seguem as da API. Cada campo usa o `Campo` de `shared/formularios` sobre os componentes do shadcn/ui
- **Frontends, interface:** componentes do shadcn/ui em `src/shared/ui`, adicionados pelo CLI (`pnpm --filter web exec shadcn add <nome>`), importados por `@/shared/ui/...`; nada de HTML com classes feitas à mão quando existir o componente

Valem para qualquer stack:

- Leia o código vizinho antes de escrever: siga o padrão que já existe em vez de criar outro
- Antes de escrever um utilitário, procure se o projeto ou uma dependência já o tem
- Mudanças pequenas e focadas no escopo da issue; o que estiver fora vira outra issue
- Não adicione dependência sem justificar; não troque de gerenciador de pacotes

### Comentários no código

- Comente só o **porquê** que o código não consegue mostrar: comportamento surpreendente de biblioteca, motivo de segurança, decisão que parece erro, número mágico
- Nunca comente **o quê** o código faz: se precisa de explicação, melhore nomes ou extraia uma função
- `PENDENTE:` só no ponto exato onde a troca vai acontecer, numa linha; o acompanhamento fica em `docs/agentes/estado-atual.md` e nas issues
- Desativação de lint ou de checagem de tipos sempre com o motivo na mesma linha

## Testes

- **Framework:** Vitest nos três apps. O teste fica ao lado do arquivo testado, com o sufixo `.test.ts` ou `.test.tsx`
- **API:** `@nestjs/testing` monta o módulo e o `supertest` faz a requisição HTTP (ex.: `apps/api/src/common/health/health.controller.test.ts`). O Vitest da API usa o SWC (`unplugin-swc`) para emitir os metadados dos decorators. Os testes da API usam um PostgreSQL de verdade (`docker-compose.test.yml`), recriado a cada execução; `src/test/app.ts` sobe a API (`criarApp`, `entrar`) e `src/test/cenario.ts` grava os dados de teste (`criarTenant`, `criarLoja`, `criarUsuario`)
- **Frontends:** Testing Library com jsdom; os matchers do `jest-dom` são carregados em `src/test/setup.ts`. A API é simulada por `simularApi` (`src/test/http-falso.ts`), que troca o transporte do Axios
- **Mocks:** só na fronteira com o mundo externo (HTTP, banco, relógio), nunca nas funções internas

- Comportamento novo ganha teste novo; bug corrigido ganha um teste que o reproduz, escrito antes da correção e visto falhando
- Teste na camada mais baixa que prova o comportamento: regra de cálculo na função, chamada externa no cliente/service, o que a pessoa vê na tela
- Teste o comportamento observável, não detalhes internos
- Nunca apague, pule ou afrouxe um teste existente para fazê-lo passar
- Só dados fictícios em testes, fixtures e exemplos

### Padrão AAA (Arrange, Act, Assert)

- Cada seção marcada com um comentário (`Arrange`, `Act`, `Assert`) e separada por linha em branco
- Um único Act por teste; se precisar de duas ações, escreva dois testes
- Nada de asserção no Arrange nem ação nova no Assert; sem preparação específica, omita o `Arrange`
- Teste que prova um critério de spec começa com o código do critério: `CA-2 · recusa período acima de 31 dias`

## Dados sensíveis e segurança

O sistema guarda dados de empresas (CNPJ, contatos), de usuários (nome, e-mail, hash de senha) e dados comerciais dos clientes (vendas, custos, caixa), que são confidenciais entre tenants.

- O tenant vem sempre da sessão, nunca do corpo ou da URL; toda tabela com `tenant_id` tem política de RLS, e a API roda cada transação com `SET LOCAL app.tenant_id` (ADR-008)
- O painel da plataforma vê só contagens dos dados operacionais dos clientes, nunca valores de venda ou produtos (ADR-012)
- Senhas e refresh tokens só como hash; a senha provisória aparece uma única vez na tela e nunca volta da API depois
- Token de acesso só em memória no navegador, nunca em `localStorage`; o refresh token fica só no cookie `httpOnly`

- Nunca registre dados pessoais, documentos, senhas ou tokens em log, mensagem de erro ou telemetria
- Mensagem de erro mostrada a quem usa não traz detalhe técnico (stack, SQL, payload)
- Segredos ficam em variáveis de ambiente; o `.env.example` lista as variáveis sem valores reais
- A autorização é sempre do backend; o que o frontend esconde é só experiência de uso

## Agentes de IA

As regras deste arquivo valem para qualquer agente. O `CLAUDE.md` e o `GEMINI.md` só importam este arquivo (`@AGENTS.md`); Codex, Cursor, Copilot e outros leem o `AGENTS.md` direto (ADR-002). Como cada ferramenta é configurada está em `docs/agentes/ferramentas.md`.

- **Permissões:** Claude Code em `.claude/settings.json`; Codex em `.codex/config.toml` e `.codex/rules/default.rules`; Gemini CLI em `.gemini/settings.json`, `.gemini/policies/project.toml` e `.geminiignore`. Ao mudar uma permissão, mude nas três
- **Skills** em `.agents/skills/` (o `.claude/skills` é um link para lá, criado pelo `node scripts/configurar.mjs`; no Windows, ligue o Modo de Desenvolvedor antes). Nas ferramentas sem suporte a skills, leia o `SKILL.md` indicado em "Referências" e siga-o como roteiro
- **Subagentes** em `.claude/agents/`; nas outras ferramentas, siga o arquivo do agente como checklist
- **Tamanho:** este arquivo fica abaixo de 48 KB (o Codex lê no máximo 64 KiB com o `project_doc_max_bytes` do `.codex/config.toml` e corta o resto). Inventário, pendências e detalhes de um assunto vão para `docs/agentes/`, com uma linha em "Referências" dizendo quando ler
- **Sem coautoria de IA:** commits, PRs, issues e comentários não levam `Co-Authored-By`, "Generated with ...", "🤖" nem outra marca de agente (ADR-003). O hook `commit-msg` recusa o commit com essas marcas

As três configurações bloqueiam a leitura de `.env` (exceto `.env.example`), chaves privadas e `logs/`; proíbem `git push` sem argumentos, force push, push na `main` e na `develop`, `git reset --hard` e remoção recursiva; pedem confirmação para `git commit`, para o push de uma branch de trabalho (ADR-013), para os comandos do `gh` que criam ou alteram algo no GitHub e para a edição de `.github/` e `.githooks/`; e liberam as consultas (`git status`, `git diff`, `git log`, `gh issue list` e `view`, `gh pr list`, `view`, `diff` e `checks`) e os testes dos scripts.

Dos comandos do pnpm, as três liberam os de verificação (`lint`, `typecheck`, `test`, `build`, com `-r` ou `--filter`, e `format:check`) e pedem confirmação para os que instalam ou alteram pacotes (`install`, `add`, `remove`, `update`, `dlx`).

## Specs e decisões

Fluxo e modelos em `docs/README.md` (motivo no ADR-001).

- `docs/specs/`: **o que** uma funcionalidade faz, em critérios `CA-N` (Dado / Quando / Então). Funcionalidade nova ou mudança de comportamento com várias regras começa por uma spec; ajuste pequeno e bug de causa óbvia seguem só com a issue
- A skill `revisar-spec` revisa; só o dono aprova (**Situação: aprovada**), nunca o agente. A spec aprovada entra na `develop` num PR só de `docs/` (branch `spec/NNN-<slug>`, título `docs(spec-NNN): <descrição>`, sem issue), e o workflow `issues-das-specs.yml` cria a issue da implementação, com os `CA-N` em checklist (ADR-004). A skill `implementar-spec` usa essa issue e escreve o teste de cada critério antes do código
- `docs/adr/`: **por que** o sistema é assim. Decisão que afeta mais de uma parte do sistema, depende de outro time ou sistema, contraria um requisito ou é cara de reverter vira ADR no mesmo PR. Leia o ADR antes de mudar uma regra que ele cita; ADR aceito não é reescrito, um novo o substitui
- `docs/postmortems/`: falha que chegou a quem usa, sem culpados nem dados pessoais

## Fluxo de trabalho

Toda alteração de código está ligada a uma issue do GitHub e a uma branch própria. As branches saem da `develop` e os PRs voltam para ela; a `main` só recebe o que vai para produção.

O `gh` recebe textos longos (corpo de issue, PR, comentário e mensagem de commit) por arquivo: grave o texto num arquivo temporário fora do repositório e passe o caminho (`--body-file <arquivo>`, `git commit -F <arquivo>`). Isso funciona igual no bash e no PowerShell, e evita `\n` literal no texto.

### 1. Issue (antes de começar)

1. Procure uma issue aberta para a tarefa: `gh issue list --state open --search "<palavras-chave>"`. Se o usuário citou um número, confira com `gh issue view <N>`
2. Se não existir, crie no padrão dos modelos de `.github/ISSUE_TEMPLATE/`:
   - Título: `<tipo>: <resumo>`, em minúsculas, sem ponto final e sem o número (ex.: `feat: exportar vendas em csv`). `<tipo>` é um dos tipos de commit (ver "5. Commits")
   - Labels: o `<tipo>` e, se a issue for aberta por agente de IA, `agent`
   - Corpo, conforme o tipo:
     - `feat` (modelo `feature.yml`): `## Contexto`, `## O que fazer`, `## Critérios de aceite` e, se houver, `## Fora do escopo`
     - `fix` (modelo `bug.yml`): `## Comportamento atual`, `## Comportamento esperado`, `## Como reproduzir` e `## Critérios de aceite`
     - demais tipos (modelo `tarefa.yml`): `## Contexto`, `## O que fazer` e `## Critérios de aceite`
   - Critérios de aceite verificáveis, em checklist (`- [ ] ...`). Referências (spec, endpoint, tela, issue relacionada) vão no Contexto
   - Comando: `gh issue create --title "<tipo>: <resumo>" --label "<tipo>,agent" --body-file <arquivo>`
3. Uma issue por entrega. Entrega grande vira sub-issues de uma issue pai; trabalho fora do escopo vira outra issue

### 2. Branch

Crie a branch ligada à issue, a partir da `develop`: `gh issue develop <N> --base develop --name <N>-<slug> --checkout`. O `<slug>` resume o título em minúsculas, sem acento e com hífens (ex.: `21-exportar-vendas-em-csv`). Se já estiver na branch da issue, siga nela. Se houver alterações não commitadas de outra tarefa, avise antes de trocar de branch.

O hook `pre-push` recusa a branch fora do padrão `<N>-<slug>` (aceita também `develop`, `main`, `spec/NNN-<slug>`, `hotfix/<slug>`, `dependabot/...` e as `revert-...` do GitHub); as regras ficam em `scripts/convencoes-git.mjs`.

### 3. Durante o desenvolvimento

- Leia o código relacionado e o `docs/agentes/estado-atual.md` do assunto antes de alterar
- Mudanças pequenas e focadas no escopo da issue
- Ao mudar arquitetura, estrutura ou convenções, atualize este arquivo (ou a referência em `docs/agentes/`) no mesmo PR
- Os testes podem ser escritos pelo agente `escritor-testes`, que só cria e altera testes e relata o bug que encontrar sem corrigi-lo
- Antes de concluir, o agente `revisor-codigo` revisa o diff (contra a spec e os ADRs, quando houver)

### 4. Verificação (antes de concluir)

Rode, na raiz e nesta ordem, `pnpm format:check`, `pnpm -r lint`, `pnpm -r typecheck`, `pnpm -r test` e `pnpm -r build` (os mesmos passos do job "Lint, tipos, testes e build" do CI), e `node --test "scripts/*.test.mjs"` se mexeu em `scripts/`. Ainda não há meta de cobertura:

- Erros e avisos são corrigidos no mesmo PR; não deixe para depois nem silencie sem justificar
- Não declare a tarefa concluída com algum deles falhando; falha que já existia antes da sua mudança é relatada, não escondida

### 5. Commits

- Conventional Commits, em minúsculas, com o número da issue no escopo: `<tipo>(#<N>): <descrição>` (ex.: `fix(#21): busca ignora acentos no nome`). Validado pelo hook `commit-msg`
- Tipos: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`. Mudança que quebra compatibilidade leva `!`: `feat(#21)!: ...`
- Sem `Co-Authored-By` nem outra marca de IA na mensagem (ver "Agentes de IA")
- Não use `--no-verify` para pular os hooks
- O `pre-commit` recusa o commit com arquivo `.env` (exceto o `.env.example`), chave privada, chave SSH ou banco local, e com token conhecido nas linhas adicionadas (`scripts/bloquear-segredos.mjs`). Achado falso vira ajuste no script, nunca `--no-verify`
- Commit só quando o usuário pedir

### 6. Pull request (ao finalizar)

Ao terminar, o agente envia a branch e abre o PR, com confirmação do usuário a cada comando (ADR-013) e o corpo no modelo `.github/pull_request_template.md`. Force push e push na `main` e na `develop` continuam bloqueados: a `develop` e a `main` só mudam por PR.

```bash
git push -u origin <N>-<slug>
gh pr create --base develop --title "<tipo>(#<N>): <resumo>" --body-file <arquivo>
```

- O workflow `convencoes-pr.yml` confere o título (`<tipo>(#<N>): <resumo>`; vários números como `(#106, #107)`), o nome da branch e o destino: PR só para a `develop`, e para a `main` só da `develop` ou de `hotfix/*`. Exceções ao `(#<N>)` no título: o PR da spec (`docs(spec-NNN): ...`, que só pode mexer em `docs/`), o do Dependabot (`<tipo>(deps): ...`) e o de release (`chore(release): vX.Y.Z`, só da `develop`)
- Labels do PR: o workflow `labels-do-pr.yml` aplica sozinho o tipo (pelo título), `breaking` (pelo `!`), `spec`, `hotfix` e `release`. As manuais (`agent`, `bloqueada`...) ficam. As labels do repositório ficam em `.github/labels.json`, sincronizadas pelo `sincronizar-labels.yml`; label nova entra nesse arquivo
- `Closes #<N>` no corpo liga o PR à issue
- Decisões relevantes tomadas durante a tarefa ficam registradas em comentário na issue (`gh issue comment <N> --body-file <arquivo>`)

### 7. Versões e releases

<!-- PREENCHER: onde mora a versão (package.json, pyproject.toml, arquivo VERSION), quando
ela sobe e como a release é publicada. O template já aceita o PR de release
"chore(release): vX.Y.Z" da develop para a main, e o .github/release.yml agrupa as notas do
GitHub Release pelas labels de tipo. -->

## Referências

Leia a referência antes de mexer no assunto dela. Elas fazem parte das regras do projeto, como este arquivo.

| Arquivo                                                       | Quando ler                                                                                       |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `docs/agentes/estado-atual.md`                                | Antes de começar qualquer tarefa: o que está em transição, pendente ou diferente do combinado    |
| `docs/agentes/mapa-do-codigo.md`                              | Para achar onde cada coisa mora; atualize ao criar, mover ou remover arquivos                    |
| `docs/agentes/ferramentas.md`                                 | Ao configurar uma ferramenta de IA ou mudar uma permissão                                        |
| `.agents/skills/iniciar-projeto/SKILL.md`                     | Skill: preencher os trechos PREENCHER deste arquivo a partir do código                           |
| `.agents/skills/implementar-mudanca/SKILL.md`                 | Skill: qualquer alteração de código (fluxo do começo ao fim)                                     |
| `.agents/skills/escrever-spec/SKILL.md`                       | Skill: escrever uma spec a partir de um pedido ou de uma especificação                           |
| `.agents/skills/revisar-spec/SKILL.md`                        | Skill: revisar uma spec antes da aprovação                                                       |
| `.agents/skills/implementar-spec/SKILL.md`                    | Skill: implementar uma spec aprovada, critério por critério                                      |
| `.agents/skills/registrar-decisao/SKILL.md`                   | Skill: escrever um ADR ou um postmortem                                                          |
| `.claude/agents/revisor-codigo.md`                            | Agente: revisar o diff antes de concluir                                                         |
| `.claude/agents/escritor-testes.md`                           | Agente: escrever ou completar os testes dos arquivos alterados, sem mexer no código de produção  |
| `docs/README.md`, `docs/adr/README.md`                        | Ao escrever spec, ADR ou postmortem; antes de mudar regra citada por ADR                         |
| `.github/ISSUE_TEMPLATE/`, `.github/pull_request_template.md` | Ao criar issue ou montar o corpo do PR                                                           |

## Não faça

- Não leia `.env` por nenhum meio (ferramentas de leitura, shell ou scripts); para saber quais variáveis existem, consulte o `.env.example`
- Não commite `.env`, chaves ou bancos locais
- Não altere código sem issue e branch próprias
- Não crie issue duplicada: procure antes (passo 1 do "Fluxo de trabalho")
- Não feche issue sem um PR associado
- Não faça force push, não faça push na `main` nem na `develop` e não reescreva histórico compartilhado; o push de uma branch de trabalho só com confirmação (ADR-013)
- Não altere `.github/workflows/`, `.githooks/` ou arquivos de deploy sem pedido explícito
- Não desative regras de lint ou testes sem explicar o motivo
- Não aprove uma spec nem aceite um ADR: só o dono faz isso
- Não adicione `Co-Authored-By` nem outra marca de agente de IA em commits, PRs ou issues
