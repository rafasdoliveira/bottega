# Homologação no servidor

Ambiente para acompanhar o desenvolvimento: banco, API, web e o túnel da Cloudflare, num servidor
Linux com Docker (`docker-compose.yml` desta pasta). O web é publicado pelo túnel no domínio; o
banco e a API não têm porta aberta, ficam só na rede interna do Docker.

## Preparar o servidor (uma vez)

1. Instale o Docker e libere o seu usuário para usá-lo sem `sudo`:

   ```bash
   curl -fsSL https://get.docker.com | sudo sh
   sudo usermod -aG docker $USER
   ```

   Saia e entre de novo na sessão (ou reinicie) para o grupo valer.

2. Crie o túnel na Cloudflare: **Zero Trust > Networks > Tunnels > Create a tunnel**, tipo
   Cloudflared. Copie o token. Em **Public Hostname**, ligue o domínio (ex.:
   `bottega.seudominio.com.br`) ao serviço `http://web:80`.

3. Crie o `~/bottega/.env` a partir do `deploy/.env.example`, com valores aleatórios nas senhas e no
   `JWT_SECRET` (`openssl rand -base64 36 | tr -d '/+='`) e o token do túnel. Deixe só o seu
   usuário ler: `chmod 600 ~/bottega/.env`.

## Publicar uma versão

Da máquina de desenvolvimento, na raiz do repositório:

```bash
deploy/publicar.sh rafael@servidor-mint            # a develop do GitHub
deploy/publicar.sh rafael@servidor-mint <commit>   # outra versão
```

A cada publicação, o serviço `banco-atualizado` aplica os scripts de `database/` ainda não aplicados
(registrados na tabela `scripts_aplicados`) e garante o usuário da API sem BYPASSRLS (ADR-008).
Os dados ficam no volume `bottega_postgres-data` entre as versões.

## Empresa de demonstração

Enquanto o painel da plataforma (SPEC-009) não existe, a empresa, a loja e o primeiro administrador
são criados no servidor por:

```bash
cd ~/bottega/atual
docker compose -f deploy/docker-compose.yml --env-file ~/bottega/.env -p bottega run --rm criar-empresa \
  --empresa "Minha Empresa" --loja "Loja Centro" --nome "Seu Nome" --email "voce@exemplo.com"
```

O comando mostra a senha provisória uma vez; no primeiro acesso o sistema pede a troca.

## Consultar

```bash
cd ~/bottega/atual
docker compose -f deploy/docker-compose.yml --env-file ~/bottega/.env -p bottega ps
docker compose -f deploy/docker-compose.yml --env-file ~/bottega/.env -p bottega logs -f api
```

Pelo navegador, use o domínio (HTTPS). Fora do túnel, o web atende em `WEB_BIND:WEB_PORT`; como o
cookie de refresh é `Secure`, por HTTP a sessão não sobrevive a recarregar a página.
