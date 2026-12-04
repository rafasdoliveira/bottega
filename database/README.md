# database

Scripts SQL do schema, dos papéis e das políticas de RLS, aplicados em ordem (ADR-006 e ADR-008). Não há ferramenta de migrations.

- **Nome:** `NNN-<assunto>.sql`, com três dígitos e o próximo número livre (`001-tenants-usuarios-e-sessoes.sql`, `002-...`). Um script nunca é renumerado nem alterado depois de entrar na `develop`: correção vira um script novo.
- **Conteúdo:** só SQL do PostgreSQL 17. Toda tabela com `tenant_id` tem `ENABLE` e `FORCE ROW LEVEL SECURITY` e políticas `TO bottega_api` que comparam a coluna com `app_tenant_id()` (ADR-008). Sem `app.tenant_id` definido, a função devolve `NULL` e nenhuma linha aparece.
- **Dinheiro e quantidades:** `bigint`, em centavos, centésimos de centavo ou milésimos da unidade (ADR-009).
- **Permissões:** cada script concede ao `bottega_api` só o que a sua spec usa.

## Papéis

| Papel | Login | Para quê |
| ----- | ----- | -------- |
| Administrador do banco | sim | Roda os scripts e fica dono das tabelas |
| `bottega_api` | não | Papel da API: as políticas de RLS valem para ele |
| `bottega_auth` | não | Dono das funções `auth_find_login` e `auth_find_refresh_token`, que acham o usuário e o refresh token antes de o tenant ser conhecido; lê só as tabelas que elas consultam |
| Usuário da API (`API_DB_USER`) | sim | Com quem a API conecta: membro de `bottega_api`, sem `BYPASSRLS` e sem ser dono de nada |

Na homologação (`deploy/`), o serviço `banco-atualizado` aplica a cada publicação só os scripts ainda não aplicados, registrados na tabela `scripts_aplicados`, e cria o usuário da API. Em produção, quem administra o banco cria o usuário da API (`CREATE ROLE <usuario> LOGIN PASSWORD '...' IN ROLE bottega_api`).

## Banco local

```bash
cp .env.example .env    # preencha usuários e senhas
docker compose up -d
```

Na primeira subida, com o volume vazio, `local/iniciar-banco.sh` aplica os scripts desta pasta em ordem e cria o usuário da API. Para recriar o banco do zero depois de mudar um script: `docker compose down -v` e `docker compose up -d` (apaga os dados locais).

## Banco dos testes

Os testes da API sobem com `docker compose -f docker-compose.test.yml -p bottega-teste up -d`: um PostgreSQL em memória, na porta 55432, com credenciais fictícias. A cada execução, o Vitest recria o banco `bottega_teste`, aplica os scripts e cria o usuário `bottega_api_teste` (`apps/api/src/test/banco.global-setup.ts`). No CI, o mesmo banco roda como serviço do job.
