#!/usr/bin/env bash
# Publica uma versão do repositório no servidor de homologação, a partir da máquina de quem
# desenvolve: envia o código por SSH (o servidor não precisa de acesso ao GitHub), aplica os
# scripts novos do banco e reconstrói as imagens. Uso:
#   deploy/publicar.sh usuario@servidor [ref]     (ref padrão: origin/develop)
set -euo pipefail
destino=${1:?uso: deploy/publicar.sh usuario@servidor [ref]}
ref=${2:-origin/develop}

git fetch --quiet origin
versao=$(git rev-parse --short "$ref")
echo "Publicando $ref ($versao) em $destino"

# Cada versão fica numa pasta própria e "atual" aponta para a última; o .env e o banco ficam fora
git archive --format=tar "$ref" | ssh "$destino" "
  set -e
  mkdir -p ~/bottega/versoes/$versao
  tar -x -C ~/bottega/versoes/$versao
  ln -sfn ~/bottega/versoes/$versao ~/bottega/atual
  test -f ~/bottega/.env || { echo 'Falta ~/bottega/.env (modelo em deploy/.env.example)'; exit 1; }
  cd ~/bottega/atual
  # O túnel só sobe com o token preenchido; sem ele, o web fica em WEB_BIND:WEB_PORT
  perfil=''
  grep -q '^CLOUDFLARE_TUNNEL_TOKEN=.' ~/bottega/.env && perfil='--profile tunel'
  docker compose -f deploy/docker-compose.yml --env-file ~/bottega/.env -p bottega \$perfil up -d --build --remove-orphans
  docker image prune -f > /dev/null
  echo $versao > ~/bottega/versao-publicada
"
echo "Versão $versao publicada"
