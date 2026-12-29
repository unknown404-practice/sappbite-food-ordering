FROM node:24.15.0-bookworm-slim AS build
WORKDIR /app

COPY package.json package-lock.json .npmrc tsconfig.base.json ./
COPY packages/contracts/package.json ./packages/contracts/
COPY apps/api/package.json ./apps/api/
COPY apps/storefront/package.json ./apps/storefront/
COPY apps/admin/package.json ./apps/admin/

RUN npm ci --ignore-scripts

COPY scripts/bin.mjs ./scripts/bin.mjs
COPY packages/contracts ./packages/contracts
COPY apps/storefront ./apps/storefront

# Public browser-visible build configuration only (never pass secrets as ARG)
ARG VITE_API_BASE_URL=http://localhost:4001/api/v1
ARG VITE_ADMIN_URL=http://localhost:5175
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
ENV VITE_ADMIN_URL=${VITE_ADMIN_URL}

RUN npm run build -w @sappbite/contracts && npm run build -w @sappbite/storefront

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime

ENV API_ORIGIN="http://localhost:4001 http://127.0.0.1:4001"
COPY apps/storefront/nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/apps/storefront/dist /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=5s --start-period=5s --retries=3 \
  CMD ["wget", "-qO-", "http://127.0.0.1:8080/healthz"]
