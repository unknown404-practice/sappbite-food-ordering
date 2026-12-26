# SappBite Operations Runbook

> **Payment disclaimer:** **SIMULATION ONLY — NO REAL PAYMENT IS PROCESSED AND NO MONEY IS MOVED.** SappBite uses an internal synthetic payment simulator. It integrates no payment gateway, payment SDK, bank API, or real payment credentials.

## 1. Prerequisites

- Node.js `24.x` (see `.nvmrc`) and npm `11.x`
- Docker Engine / Docker Desktop with Docker Compose (`docker compose version`)

## 2. First-Time Local Setup (Docker Compose)

1. Install dependencies from the committed lockfile (needed for host tooling or local dev):

   ```bash
   npm ci
   ```

2. Create a local `.env` from `.env.example` and replace `JWT_ACCESS_SECRET`, `REFRESH_TOKEN_SECRET`, and `SEED_ADMIN_PASSWORD` with strong local random values:

   ```bash
   cp .env.example .env
   ```

   PowerShell:

   ```powershell
   Copy-Item .env.example .env
   ```

3. Build and start all services (`mongo`, `api`, `storefront`, `admin`):

   ```bash
   docker compose up --build -d
   ```

4. Check service status and health checks:

   ```bash
   docker compose ps
   docker compose logs -f api
   ```

   Expected endpoints:
   - API liveness: `http://localhost:4001/api/v1/health`
   - API readiness (MongoDB check): `http://localhost:4001/api/v1/ready`
   - Customer storefront: `http://localhost:5174`
   - Admin console: `http://localhost:5175`

5. Seed the 32 demo dishes (and optional local dev admin):

   ```bash
   # From host (requires MongoDB port 127.0.0.1:27017 exposed in compose.yaml)
   npm run seed
   npm run seed:admin

   # Or directly inside the running API container (no devDependencies required)
   docker compose exec api node apps/api/dist/seed/seed.js
   docker compose exec api node apps/api/dist/seed/seed-admin.js
   ```

6. Stop containers safely **without** deleting persisted database or upload volumes:

   ```bash
   docker compose down
   ```

   > Never run `docker compose down -v` in routine operations; `-v` deletes named volumes (`sappbite_mongo_data` and `sappbite_uploads`).

## 3. Production-Like Compose Override (`compose.production.yaml`)

`compose.production.yaml` hardens the stack for production-like verification:

- Removes host port exposure for `mongo` (internal Compose network only).
- Sets `NODE_ENV=production` and `PAYMENT_SIMULATOR_ALLOW_SCENARIO_SELECTION=false`.
- Enables `read_only: true` root filesystems with explicit `tmpfs` mounts and `no-new-privileges:true`.
- Mounts `JWT_ACCESS_SECRET` and `REFRESH_TOKEN_SECRET` via Docker Compose `secrets` (`*_FILE`) instead of plain environment variables.

Create local secret files in `./secrets/` (ignored by Git and `.dockerignore`):

```bash
mkdir -p secrets
openssl rand -base64 48 > secrets/jwt_access_secret.txt
openssl rand -base64 48 > secrets/refresh_token_secret.txt
```

Validate and start with the production override:

```bash
docker compose -f compose.yaml -f compose.production.yaml config -q
docker compose -f compose.yaml -f compose.production.yaml up --build -d
```

> Note: In `NODE_ENV=production`, refresh cookies set the `Secure` attribute, so deployed environments must terminate TLS (`https://`) in front of the API and frontends.

## 4. Environment Variable Classification

| Variable                                     | Scope          | Notes                                                              |
| -------------------------------------------- | -------------- | ------------------------------------------------------------------ |
| `NODE_ENV`                                   | Server-only    | `development`, `test`, or `production`                             |
| `API_HOST`, `API_PORT`                       | Server-only    | `0.0.0.0:4001` inside containers; `127.0.0.1:4001` on local host   |
| `MONGODB_URI` / `MONGODB_URI_FILE`           | Server-only    | `mongodb://mongo:27017/sappbite_dev` in Compose                    |
| `JWT_ACCESS_SECRET` / `*_FILE`               | Server-only    | Minimum 32 non-whitespace chars; distinct from refresh secret      |
| `REFRESH_TOKEN_SECRET` / `*_FILE`            | Server-only    | Minimum 32 non-whitespace chars; distinct from access secret       |
| `STOREFRONT_ORIGIN`, `ADMIN_ORIGIN`          | Server-only    | Explicit CORS allowlist (`http(s)` origins without trailing slash) |
| `UPLOAD_DIR`, `MAX_UPLOAD_BYTES`             | Server-only    | Mounted to `sappbite_uploads` named volume in Compose              |
| `PAYMENT_SIMULATOR_ENABLED`                  | Server-only    | Must be `true`                                                     |
| `PAYMENT_SIMULATOR_ALLOW_SCENARIO_SELECTION` | Server-only    | Must be `false` when `NODE_ENV=production`                         |
| `PAYMENT_SIMULATOR_DEFAULT_SCENARIO`         | Server-only    | `APPROVE`, `DECLINE`, `CANCEL`, `PROCESSING`, or `TIMEOUT`         |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`    | Dev seed only  | Optional; used only by `seed:admin`                                |
| `VITE_API_BASE_URL`                          | Browser-public | Embedded at build time into storefront and admin bundles           |
| `VITE_STOREFRONT_URL`, `VITE_ADMIN_URL`      | Browser-public | Cross-app navigation links; never store secrets in `VITE_*`        |

## 5. Backup & Restore (Named Volumes)

### Backup MongoDB (`sappbite_mongo_data`)

```bash
docker compose exec -T mongo mongodump --archive --gzip --db sappbite_dev > sappbite-mongo-backup.archive.gz
```

### Restore MongoDB (`sappbite_mongo_data`)

```bash
docker compose exec -T mongo mongorestore --archive --gzip --drop < sappbite-mongo-backup.archive.gz
```

### Backup Uploads (`sappbite_uploads`)

```bash
docker run --rm -v sappbite_sappbite_uploads:/data:ro -v "${PWD}:/backup" alpine:3.21 tar czf /backup/sappbite-uploads-backup.tar.gz -C /data .
```

### Restore Uploads (`sappbite_uploads`)

```bash
docker run --rm -v sappbite_sappbite_uploads:/data -v "${PWD}:/backup" alpine:3.21 tar xzf /backup/sappbite-uploads-backup.tar.gz -C /data
```

## 6. Container Recovery & Persistence Verification

1. Start the stack (`docker compose up -d`), seed foods (`docker compose exec api node apps/api/dist/seed/seed.js`), and upload a dish image via the admin console.
2. Recreate the `api` and `mongo` containers without removing volumes:
   ```bash
   docker compose up -d --force-recreate api mongo
   ```
3. Confirm `/api/v1/ready` returns `200` (`database: "connected"`), `GET /api/v1/foods` still returns the 32 seeded dishes, and `GET /api/v1/uploads/foods/:imageKey` still serves the uploaded image.

## 7. Startup Checks & Troubleshooting

- **Startup index verification:** `apps/api/src/server.ts` calls `ensureModelIndexes()` immediately after connecting to MongoDB so all unique and query indexes exist before traffic is served.
- **API fails to start (`Invalid API environment configuration`):** Check `.env` or `*_FILE` secret paths; `NODE_ENV=production` rejects `PAYMENT_SIMULATOR_ALLOW_SCENARIO_SELECTION=true` and identical JWT/refresh secrets.
- **SPA deep links return 404:** Verify `apps/storefront/nginx.conf` and `apps/admin/nginx.conf` are mounted at `/etc/nginx/conf.d/default.conf` with `try_files $uri $uri/ /index.html;`.
