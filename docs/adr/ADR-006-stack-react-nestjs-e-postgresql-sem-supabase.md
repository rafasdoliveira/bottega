# ADR-006 · Usar React com Vite no frontend, NestJS no backend e PostgreSQL próprio, sem Supabase

- **Situação:** aceita
- **Data:** 2026-12-03
- **Decisores:** responsável pelo produto
- **Relacionadas:** SPEC-001 a SPEC-008, ADR-007, ADR-008

## Contexto

O Bottega é um sistema web de gestão comercial (PDV, estoque, caixa, relatórios) para várias empresas no mesmo banco. As primeiras specs foram escritas supondo o Supabase como backend (Auth, RLS, funções RPC, Storage e migrations). A equipe preferiu manter a regra de negócio em código TypeScript, com um backend próprio, e não depender de um provedor de backend como serviço. O PDV é uma aplicação logada e interativa, usada em desktop e tablet, sem necessidade de SEO nem de renderização no servidor.

## Decisão

- **Linguagem:** TypeScript em todos os projetos.
- **Frontend:** React com Vite (SPA), Tailwind CSS, shadcn/ui, TanStack Query para os dados do servidor, TanStack Table para as listagens e Axios como cliente HTTP.
- **Backend:** NestJS, numa API REST que concentra autenticação, autorização e regras de negócio.
- **Banco:** PostgreSQL próprio, sem Supabase. As regras que precisam de atomicidade (venda, estoque, caixa, cancelamento) rodam numa transação do PostgreSQL aberta pela API.
- **Schema:** definido em scripts SQL versionados no repositório, aplicados em ordem. Não há ferramenta de migrations por enquanto.
- **Organização:** pastas por módulo de negócio (ex.: produtos, estoque, vendas, caixa), tanto no frontend quanto no backend.
- **Pacotes:** pnpm.
- **Repositório:** um monorepo com workspace do pnpm: `apps/web` (aplicativo das lojas), `apps/backoffice` (painel da plataforma, ADR-012), `apps/api` (NestJS) e `database/` (scripts SQL). Código compartilhado só entra em `packages/` quando dois apps precisarem dele de fato.
- **Acesso ao banco:** driver `pg` com SQL escrito à mão, sem ORM, para controlar a transação, o `SET LOCAL` da RLS (ADR-008) e os bloqueios de linha.
- **Ferramentas:** Node 22 LTS, Vitest nos três apps, ESLint e Prettier.

## Alternativas consideradas

- **Supabase como backend (Auth, RLS, RPC, Storage):** menos peças para manter, mas a regra de negócio ficaria em PL/pgSQL, mais difícil de testar e de depurar, e o projeto ficaria acoplado ao provedor.
- **Next.js no frontend:** traz renderização no servidor e rotas de API, que o PDV logado não precisa, e acrescenta um servidor Node para manter.
- **Um repositório por app:** isola o histórico de cada um, mas uma mudança de contrato da API passa a exigir PRs coordenados em dois ou três repositórios, e as specs, que valem para API e telas juntas, ficariam num só deles.
- **ORM (TypeORM ou Prisma):** menos SQL repetido, mas esconde a transação e o `SET LOCAL` por requisição, de que a RLS depende, e duplica o schema que já está nos scripts SQL.
- **Ferramenta de migrations (TypeORM, Prisma, node-pg-migrate) desde o início:** adiada. Enquanto o schema muda a cada spec, scripts SQL são mais simples de ler e revisar.

## Consequências

- **Ganhamos:** a regra de negócio fica em TypeScript, testável com as ferramentas do ecossistema, e o projeto não depende de nenhum provedor específico.
- **Pagamos:** autenticação, armazenamento de arquivos e hospedagem da API passam a ser responsabilidade nossa (ADR-007). Sem migrations, a atualização de um banco já em uso depende de scripts escritos e aplicados com cuidado manual.
- **Rever quando:** houver um banco em produção com dados que não podem ser recriados. Nesse ponto, adotar uma ferramenta de migrations.
- **Regra no código:** seção "Stack" e "Estrutura" do `AGENTS.md`; os scripts SQL do schema.

---

Conferência antes de aceitar:

- [ ] O contexto se entende sem ter participado da conversa
- [ ] Há pelo menos uma alternativa real, com o motivo da recusa
- [ ] Há pelo menos uma consequência negativa
- [ ] A decisão diz onde é verificada (teste, lint, hook, AGENTS.md)
