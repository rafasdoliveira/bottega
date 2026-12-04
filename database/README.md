# database

Scripts SQL do schema, dos papéis e das políticas de RLS, aplicados em ordem (ADR-006 e ADR-008). Não há ferramenta de migrations.

- **Nome:** `NNN-<assunto>.sql`, com três dígitos e o próximo número livre (`001-tenants-e-usuarios.sql`, `002-...`). Um script nunca é renumerado.
- **Conteúdo:** só SQL do PostgreSQL 17. Toda tabela com `tenant_id` tem `ENABLE` e `FORCE ROW LEVEL SECURITY` e as políticas por `current_setting('app.tenant_id', true)` (ADR-008).
- **Dinheiro e quantidades:** `bigint`, em centavos, centésimos de centavo ou milésimos da unidade (ADR-009).
- **Papéis:** os scripts rodam com o usuário administrador; a API conecta com um papel próprio, sem `BYPASSRLS` e sem ser dono das tabelas.

## Banco local

```bash
cp .env.example .env    # preencha usuário e senha
docker compose up -d
```

Na primeira subida, com o volume vazio, o PostgreSQL aplica os scripts desta pasta em ordem alfabética. Para recriar o banco do zero depois de mudar um script: `docker compose down -v` e `docker compose up -d` (apaga os dados locais).
