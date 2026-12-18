FROM node:24-slim AS build
WORKDIR /repo

RUN apt-get update \
  && apt-get install --yes --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*

RUN corepack enable

COPY . .

RUN pnpm install --frozen-lockfile --filter api...
RUN pnpm --filter api build
RUN pnpm --filter api deploy --prod /prod/api

FROM node:24-slim AS migration-dependencies
WORKDIR /repo

RUN apt-get update \
  && apt-get install --yes --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*

RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/api-migration/package.json packages/api-migration/package.json

RUN pnpm install --frozen-lockfile --prod --filter @eth/api-migration...
RUN pnpm --filter @eth/api-migration deploy --prod /prod/migration

FROM node:24-slim AS migration
WORKDIR /app

RUN apt-get update \
  && apt-get install --yes --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*

COPY --from=migration-dependencies --chown=node:node /prod/migration ./
# Normalize restrictive release-worktree modes only on migration inputs.
COPY --chown=node:node --chmod=0644 apps/api/prisma.config.ts ./prisma.config.ts
COPY --chown=node:node --chmod=u=rwX,go=rX apps/api/prisma ./prisma

USER node

# No Corepack, dependency install, or Prisma generation is needed at runtime.
CMD ["node", "node_modules/prisma/build/index.js", "migrate", "deploy"]

FROM node:24-slim AS runtime
WORKDIR /app

RUN apt-get update \
  && apt-get install --yes --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
ENV PORT=3001

COPY --from=build --chown=node:node /prod/api ./

USER node

EXPOSE 3001
CMD ["node", "dist/main.js"]
