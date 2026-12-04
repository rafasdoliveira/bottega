#!/bin/sh
# Só no banco local (docker-compose.yml), na primeira subida: aplica os scripts de database/ em
# ordem e cria o usuário com que a API conecta, membro de bottega_api, sem ser dono das tabelas nem
# ter BYPASSRLS (ADR-008). Em produção, quem administra o banco cria esse usuário.
set -eu
for script in /bottega/database/[0-9][0-9][0-9]-*.sql; do
  echo "Aplicando $script"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -f "$script"
done
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v usuario="$API_DB_USER" -v senha="$API_DB_PASSWORD" <<'SQL'
CREATE ROLE :"usuario" LOGIN PASSWORD :'senha' IN ROLE bottega_api;
SQL
