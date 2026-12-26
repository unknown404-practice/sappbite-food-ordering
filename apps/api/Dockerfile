FROM node:24.15.0-bookworm-slim AS base

FROM base AS build
WORKDIR /app

COPY package.json package-lock.json .npmrc tsconfig.base.json ./
COPY packages/contracts/package.json ./packages/contracts/
COPY apps/api/package.json ./apps/api/
COPY apps/storefront/package.json ./apps/storefront/
COPY apps/admin/package.json ./apps/admin/

RUN npm ci --ignore-scripts

COPY scripts/bin.mjs ./scripts/bin.mjs
COPY packages/contracts ./packages/contracts
COPY apps/api ./apps/api

RUN npm run build -w @sappbite/contracts && npm run build -w @sappbite/api

FROM base AS prod-deps
WORKDIR /app

COPY package.json package-lock.json .npmrc ./
COPY packages/contracts/package.json ./packages/contracts/
COPY apps/api/package.json ./apps/api/
COPY apps/storefront/package.json ./apps/storefront/
COPY apps/admin/package.json ./apps/admin/

RUN npm ci --omit=dev --ignore-scripts

FROM base AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV API_HOST=0.0.0.0
ENV API_PORT=4001
ENV UPLOAD_DIR=/app/apps/api/uploads

COPY --from=prod-deps /app/package.json /app/package-lock.json ./
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=prod-deps /app/packages/contracts/package.json ./packages/contracts/package.json
COPY --from=prod-deps /app/apps/api/package.json ./apps/api/package.json

COPY --from=build /app/packages/contracts/dist ./packages/contracts/dist
COPY --from=build /app/apps/api/dist ./apps/api/dist

RUN mkdir -p /app/apps/api/uploads && chown -R node:node /app

USER node

EXPOSE 4001

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.API_PORT || '4001') + '/api/v1/ready').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "apps/api/dist/server.js"]
