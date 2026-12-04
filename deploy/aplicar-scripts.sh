#!/bin/sh
# Roda a cada deploy: aplica, em ordem, os scripts de database/ que ainda não foram aplicados
# neste banco (cada um numa transação) e garante o usuário da API, membro de bottega_api, sem ser
# dono das tabelas nem ter BYPASSRLS (ADR-008). Os dados existentes são mantidos.
set -eu
export PGPASSWORD="$POSTGRES_PASSWORD"
export PGOPTIONS="-c client_min_messages=warning"
psql_admin() {
  psql -v ON_ERROR_STOP=1 -h postgres -U "$POSTGRES_USER" -d "$POSTGRES_DB" "$@"
}

psql_admin -q <<'SQL'
CREATE TABLE IF NOT EXISTS scripts_aplicados (
  nome text PRIMARY KEY,
  aplicado_em timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON scripts_aplicados FROM PUBLIC;
SQL

for script in /bottega/database/[0-9][0-9][0-9]-*.sql; do
  nome=$(basename "$script")
  aplicado=$(psql_admin -tA -v nome="$nome" <<'SQL'
SELECT count(*) FROM scripts_aplicados WHERE nome = :'nome';
SQL
)
  if [ "$aplicado" = "0" ]; then
    echo "Aplicando $nome"
    { cat "$script"; printf "\nINSERT INTO scripts_aplicados (nome) VALUES ('%s');\n" "$nome"; } |
      psql_admin -q --single-transaction
  fi
done

psql_admin -q -v usuario="$API_DB_USER" -v senha="$API_DB_PASSWORD" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN IN ROLE bottega_api', :'usuario')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'usuario') \gexec
ALTER ROLE :"usuario" WITH LOGIN NOBYPASSRLS PASSWORD :'senha';
SQL
echo "Banco atualizado"
