FROM node:24-slim AS build
WORKDIR /repo
RUN corepack enable

# Dependency layers are independent of changes to CRM pages or other apps.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/ui/package.json ./packages/ui/package.json
COPY apps/crm/package.json ./apps/crm/package.json
RUN pnpm install --frozen-lockfile --filter crm...

COPY packages/ui ./packages/ui
COPY apps/crm ./apps/crm
RUN pnpm --filter crm exec nuxt prepare \
  && pnpm --filter crm typecheck \
  && pnpm --filter crm build

FROM build AS check

FROM node:24-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production NITRO_HOST=0.0.0.0 NITRO_PORT=3000
COPY --from=build --chown=node:node /repo/apps/crm/.output ./.output
USER node
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
