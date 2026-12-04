# Imagem da API. Contexto: raiz do repositório (docker build -f apps/api/Dockerfile .)
FROM node:22-slim AS build
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/backoffice/package.json apps/backoffice/
RUN pnpm install --frozen-lockfile
COPY tsconfig.base.json ./
COPY apps/api apps/api
RUN pnpm --filter api build && pnpm --filter api deploy --prod --legacy /saida

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /saida ./
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
