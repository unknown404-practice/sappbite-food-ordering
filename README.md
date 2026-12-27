<div align="center">

<img src="docs/assets/sappbite-brand-logo.jpg" alt="SappBite Logo" width="220" />

# SappBite Food Ordering Platform with Dedicated Admin Console

### _Crafted for culinary commerce. Engineered for server-authoritative reliability._

[![Node.js 24 LTS](https://img.shields.io/badge/Node.js-24.15.0_LTS-339933?logo=nodedotjs&logoColor=white)](.nvmrc)
[![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9.3_Strict-3178C6?logo=typescript&logoColor=white)](tsconfig.base.json)
[![Express 5](https://img.shields.io/badge/Express-5.3.0-000000?logo=express&logoColor=white)](apps/api/package.json)
[![React 19](https://img.shields.io/badge/React-19.3.1-61DAFB?logo=react&logoColor=black)](apps/storefront/package.json)
[![MongoDB 8](https://img.shields.io/badge/MongoDB-8.0.4-47A248?logo=mongodb&logoColor=white)](compose.yaml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**SappBite** is a full-stack, TypeScript monorepo food ordering and operations platform featuring a customer-facing storefront (**Food Console**), a separately protected **Admin Console**, a versioned **Express 5 REST API**, **MongoDB** persistence, **Docker Compose** orchestration, and an internal **synthetic INR payment simulator**.

</div>

> [!IMPORTANT]
> **SIMULATION ONLY — NO REAL PAYMENT IS PROCESSED AND NO MONEY IS MOVED.**
> SappBite uses an internal synthetic payment simulator (`SAPPBITE_INTERNAL_SIMULATOR`). It integrates **zero** third-party payment gateways, payment SDKs, bank APIs, or real card/UPI/wallet credentials.

---

## Live Deployments & Service Endpoints

| Service                    | Role                                                                | Live URL                                                                                                   |
| -------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Food Console**           | Customer storefront (menu, cart, checkout, order history)           | [https://sappbite-food.vercel.app](https://sappbite-food.vercel.app)                                       |
| **Admin Console**          | Operations console (dashboard, catalog, image uploads, fulfillment) | [https://sappbite-console.vercel.app](https://sappbite-console.vercel.app)                                 |
| **Backend of SappBite**    | Express 5 REST API (`/api/v1`)                                      | [https://sappbite-api-udt5.onrender.com/](https://sappbite-api-udt5.onrender.com/)                         |
| **API Health & Readiness** | Live database connectivity & service readiness probe                | [https://sappbite-api-udt5.onrender.com/api/v1/ready](https://sappbite-api-udt5.onrender.com/api/v1/ready) |

> [!NOTE]
> **Render Free Tier Cold-Start Notice**
>
> - **Infrastructure Tier:** The SappBite Backend API is deployed on **Render's Free Tier**.
> - **Expected Cold-Start Latency:** After periods of inactivity, the first request takes approximately **15 to 20 seconds** while the container spins up.
> - **Recommended Warm-Up Check:** Open [https://sappbite-api-udt5.onrender.com/api/v1/ready](https://sappbite-api-udt5.onrender.com/api/v1/ready) first; once it returns `200 OK`, both the Food Console and Admin Console respond immediately.

---

## Product Showcase

### 1. SappBite Food Console for Customer

Customers browse 32 curated dishes across 8 kitchen categories, filter by search or availability, manage a server-backed cart, submit validated delivery details, run synthetic INR checkout scenarios, and track order fulfillment timelines.

![SappBite Food Console for Customer](docs/assets/sappbite-food-console.jpg)

### 2. SappBite Admin Console

Operations staff sign in through a separately protected admin portal to inspect live database metrics, create/edit/archive dishes with WebP-re-encoded image uploads, resolve processing payment simulations, and advance order fulfillment states.

![SappBite Admin Console](docs/assets/sappbite-admin-console.jpg)

---

## System Architecture

```mermaid
flowchart LR
    subgraph Clients["Browser Applications (React 19 + Vite 8)"]
        FC["SappBite Food Console<br/>apps/storefront · :5174<br/>sappbite-food.vercel.app"]
        AC["SappBite Admin Console<br/>apps/admin · :5175<br/>sappbite-console.vercel.app"]
    end

    subgraph Shared["Shared Workspace Contract"]
        CT["@sappbite/contracts<br/>Zod DTOs · Enums · formatINR"]
    end

    subgraph API["SappBite Backend API (Express 5 · :4001 · Render)"]
        MW["Security Layer<br/>Helmet · CORS · Request ID<br/>Rate Limiter · Zod Validation"]
        AUTH["Auth & RBAC<br/>Argon2id · Access JWT<br/>Rotating HttpOnly Refresh"]
        CAT["Catalog & Uploads<br/>Multer · Magic Bytes · Sharp WebP"]
        ORD["Cart · Pricing · Orders<br/>Integer Paise · Idempotency-Key"]
        SIM["Payment Simulator<br/>SAPPBITE_INTERNAL_SIMULATOR<br/>No External Gateway"]
    end

    subgraph Data["Persistence & Storage"]
        DB[("MongoDB 8.0.4<br/>Users · Sessions · Foods<br/>Carts · Orders · Attempts · Events")]
        FS[("Upload Volume<br/>UPLOAD_DIR<br/>UUID .webp Assets")]
    end

    FC <-->|"HTTPS / JSON + Cookies"| MW
    AC <-->|"HTTPS / JSON + Cookies"| MW
    CT -.->|"Type & Schema Contract"| FC
    CT -.->|"Type & Schema Contract"| AC
    CT -.->|"Type & Schema Contract"| MW

    MW --> AUTH
    MW --> CAT
    MW --> ORD
    MW --> SIM

    AUTH --> DB
    CAT --> DB
    CAT --> FS
    ORD --> DB
    SIM --> DB
```

---

## Key Capabilities

### Customer Capabilities (`apps/storefront`)

- **Menu Discovery:** Search, category tabs across 8 kitchens (`Salad`, `Rolls`, `Dessert`, `Pasta`, `Noodles`, `Pure Veg`, `Cake`, `Sandwich`), availability filtering, and Quick View dialogs.
- **Server-Backed Cart:** Persistent per-user cart with bounded quantities (`1–50`), automatic pruning of archived items, and real-time server-computed INR totals.
- **Delivery & Order Creation:** Strict international phone, email, and postal code validation paired with `Idempotency-Key` order submission and immutable item/address snapshots.
- **Synthetic Checkout & Order History:** Simulated Card, UPI, and Wallet flows with deterministic outcomes, retry handling on non-success states, and a live status timeline.

### Admin Capabilities (`apps/admin`)

- **Protected Operations Portal:** Separate admin login and route guards enforced by server-side `admin` role checks.
- **Live Operations Dashboard:** Order counts, revenue summaries, and fulfillment queue metrics aggregated directly from MongoDB.
- **Catalog & Image Pipeline:** Create, edit, toggle availability, or soft-archive dishes (preserving historical order snapshots) with Sharp-validated WebP image uploads.
- **Fulfillment & Simulator Control:** Advance orders through `CONFIRMED -> PREPARING -> READY -> OUT_FOR_DELIVERY -> DELIVERED` and resolve `SIMULATED_PROCESSING` attempts with full audit trails.

### Platform & Security Capabilities (`apps/api` & `packages/contracts`)

- **Integer-Paise Money Engine:** All monetary math runs server-side in integer paise (`INR`) to eliminate floating-point drift; client-supplied prices or totals are rejected by `.strict()` Zod schemas.
- **Authentication & RBAC:** Node 24 native `argon2id` password hashing, 15-minute HS256 access tokens held in memory, rotating `HttpOnly` refresh cookies with reuse detection, and strict customer ownership (`IDOR`/`BOLA`) checks.
- **Hardened Uploads:** Magic-byte signature inspection, MIME allowlisting (JPEG/PNG/WebP only — no SVG), pixel limits, metadata stripping, and server-generated UUID filenames.
- **Observability & Readiness:** Structured Pino JSON logging with secret redaction, `x-request-id` correlation headers, `/api/v1/health` liveness, and `/api/v1/ready` MongoDB readiness probes.

---

## Technology Stack

| Layer                  | Technology                       | Version                      | Purpose                                                       |
| ---------------------- | -------------------------------- | ---------------------------- | ------------------------------------------------------------- |
| **Runtime**            | Node.js                          | `24.15.0` LTS                | Unified runtime across local dev, CI, and Docker              |
| **Language**           | TypeScript                       | `5.9.3`                      | `strict: true` across API, frontends, and contracts           |
| **Backend API**        | Express                          | `5.3.0`                      | Versioned `/api/v1` REST API with native async error handling |
| **Database**           | MongoDB + Mongoose               | `8.0.4` / `9.13.6`           | Schema validation, unique/compound/TTL indexes                |
| **Validation**         | Zod                              | `4.6.7`                      | Shared DTOs, request/query validation, fail-fast env parsing  |
| **Frontends**          | React + Vite                     | `19.3.1` / `8.4.4`           | Separate Customer Storefront and Admin Console SPAs           |
| **Image Pipeline**     | Multer + Sharp                   | `2.5.0` / `0.35.6`           | Memory-buffered upload parsing & WebP re-encoding             |
| **Logging & Security** | Pino, Helmet, CORS               | `10.4.0` / `9.0.0` / `2.8.6` | Redacted JSON logs, HTTP security headers, origin allowlist   |
| **Testing**            | Vitest, Supertest, Playwright    | `5.1.2` / `7.3.2`            | Unit, MongoDB integration, component, and Chromium E2E        |
| **Quality & CI**       | ESLint, Prettier, GitHub Actions | `10.17.0` / `3.10.3`         | Type-aware lint, formatting, SHA-pinned CI workflow           |

---

## Repository Structure

```text
sappbite/
├── .github/
│   ├── ISSUE_TEMPLATE/             # Bug report & feature request templates
│   ├── workflows/ci.yml            # SHA-pinned CI (format, lint, typecheck, test, build)
│   └── PULL_REQUEST_TEMPLATE.md
├── apps/
│   ├── api/                        # Express 5 REST API (port 4001)
│   │   ├── src/
│   │   │   ├── config/             # Zod env loader & *_FILE Docker secret support
│   │   │   ├── infrastructure/     # MongoDB lifecycle & Pino logger
│   │   │   ├── lib/                # Shared validation helpers
│   │   │   ├── middleware/         # Auth/RBAC, rate-limiter, request-id, error handler
│   │   │   ├── models/             # User, Session, Food, Cart, Order, PaymentAttempt, Event
│   │   │   ├── modules/            # auth, foods, cart, orders, payment-simulator, uploads
│   │   │   ├── routes/             # /api/v1/health & /api/v1/ready
│   │   │   ├── seed/               # Idempotent 32-dish seed, dev admin seed, local reset
│   │   │   ├── app.ts              # Express app factory (testable without listening)
│   │   │   └── server.ts           # HTTP server, index sync, graceful shutdown
│   │   ├── tests/                  # Unit & mongodb-memory-server integration suites
│   │   └── Dockerfile              # Multi-stage non-root Node 24 image
│   ├── storefront/                 # Customer Food Console (React + Vite, port 5174)
│   │   ├── public/assets/foods/    # 32 curated WebP dish images + hero asset
│   │   ├── src/
│   │   │   ├── app/                # Route definitions & lazy-loaded pages
│   │   │   ├── components/         # Reusable design system primitives
│   │   │   ├── features/           # auth, menu, cart, checkout, orders
│   │   │   └── lib/                # Single-flight refresh API client & env validation
│   │   ├── tests/                  # Vitest + Testing Library component suites
│   │   ├── Dockerfile              # Unprivileged Nginx SPA container
│   │   └── vercel.json             # Vercel SPA rewrite rules
│   └── admin/                      # Dedicated Admin Console (React + Vite, port 5175)
│       ├── src/
│       │   ├── app/                # Protected admin layout & routes
│       │   ├── components/         # Shared FoodImage & brand mark
│       │   ├── features/           # auth, dashboard, foods CRUD, orders fulfillment
│       │   └── lib/                # Admin API client & env validation
│       ├── tests/                  # Admin UI & RBAC redirect tests
│       ├── Dockerfile              # Unprivileged Nginx SPA container
│       └── vercel.json             # Vercel SPA rewrite rules
├── packages/
│   └── contracts/                  # @sappbite/contracts (shared Zod DTOs, enums, formatINR)
├── docs/
│   ├── architecture/               # Auth sequence & system diagrams
│   ├── assets/                     # Brand logo & README screenshots
│   ├── testing/                    # Security, accessibility, & performance audit reports
│   ├── CLOUD_DEPLOYMENT.md         # Vercel + Render + Atlas deployment guide
│   ├── DATA_MODEL.md               # Entities, indexes, and state machine contracts
│   ├── DECISIONS.md                # Architecture Decision Records (ADRs)
│   ├── FOOD_IMAGE_CREDITS.md       # Dish & hero image attribution
│   ├── ROADMAP_EXECUTION.md        # 10-day execution & verification log
│   ├── RUNBOOK.md                  # Container operations, backup/restore, troubleshooting
│   └── TECH_STACK.md               # Locked dependency versions & compatibility notes
├── e2e/
│   └── run-e2e.mjs                 # Playwright Chromium end-to-end suite
├── scripts/
│   ├── bin.mjs                     # Cross-platform CLI runner (safe on Windows '&' paths)
│   └── dev.mjs                     # Unified multi-service local launcher
├── .env.example                    # Environment contract template (placeholders only)
├── compose.yaml                    # Local multi-container stack (mongo, api, storefront, admin)
├── compose.production.yaml         # Hardened read-only + Docker secrets override
├── render.yaml                     # Render API blueprint
├── package.json                    # Root npm workspaces & orchestration scripts
└── LICENSE                         # MIT License
```

---

## Local Installation & Requirements

You can run SappBite either **directly on your computer** (using Node.js + MongoDB) or **inside containers** (using Docker Compose, which requires zero manual database setup).

> [!TIP]
> **For Non-Technical Users:** If you just want to run the full platform with the fewest manual steps, install **Git** and **Docker Desktop** (Section 4 below) and use the Docker one-line launch command. Docker automatically sets up the database, backend, and both websites for you.

### 1. Windows Setup

| Requirement                         | Minimum Version        | Why You Need It                                   | How to Install (PowerShell)        |
| ----------------------------------- | ---------------------- | ------------------------------------------------- | ---------------------------------- |
| **Git**                             | `2.40+`                | Downloads the project files                       | `winget install Git.Git`           |
| **Node.js (LTS)**                   | `24.15.0` (`>=24 <27`) | Runs the Backend API and builds both React apps   | `winget install OpenJS.NodeJS.LTS` |
| **npm**                             | `11.0.0+`              | Installs project packages (included with Node.js) | `npm --version`                    |
| **MongoDB** _(if not using Docker)_ | `8.0.x`                | Stores menu items, users, carts, and orders       | `winget install MongoDB.Server`    |

Verify in PowerShell:

```powershell
node -v; npm -v; git --version
```

### 2. Linux Setup (Ubuntu / Debian)

| Requirement                             | Minimum Version        | Why You Need It                      | How to Install (Terminal)                                                                                                   |
| --------------------------------------- | ---------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| **Git & Curl**                          | Latest                 | Downloads repository and setup tools | `sudo apt update && sudo apt install -y git curl ca-certificates`                                                           |
| **Node.js 24 LTS**                      | `24.15.0` (`>=24 <27`) | Runs API and builds frontends        | `curl -fsSL https://deb.nodesource.com/setup_24.x \| sudo -E bash - && sudo apt install -y nodejs`                          |
| **MongoDB 8.0** _(if not using Docker)_ | `8.0.x`                | Local database server                | Follow [MongoDB Ubuntu Docs](https://www.mongodb.com/docs/manual/tutorial/install-mongodb-on-ubuntu/) or use Docker Compose |

Verify in Terminal:

```bash
node -v && npm -v && git --version
```

### 3. macOS Setup

| Requirement                             | Minimum Version        | Why You Need It               | How to Install (Terminal with Homebrew)                                                           |
| --------------------------------------- | ---------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------- |
| **Homebrew**                            | Latest                 | Package manager for macOS     | `/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"` |
| **Git**                                 | Latest                 | Downloads the project files   | `brew install git`                                                                                |
| **Node.js 24 LTS**                      | `24.15.0` (`>=24 <27`) | Runs API and builds frontends | `brew install node@24`                                                                            |
| **MongoDB 8.0** _(if not using Docker)_ | `8.0.x`                | Local database server         | `brew tap mongodb/brew && brew install mongodb-community@8.0`                                     |

Verify in Terminal:

```bash
node -v && npm -v && git --version
```

### 4. Docker Dependencies (All Platforms — Recommended for Easiest Setup)

Docker runs MongoDB, the Backend API, the Food Console, and the Admin Console in isolated containers so you do not need to install or configure MongoDB manually.

| Platform    | Required Software                       | Minimum Version                 | Download / Install                                                                           |
| ----------- | --------------------------------------- | ------------------------------- | -------------------------------------------------------------------------------------------- |
| **Windows** | Docker Desktop (with WSL 2 backend)     | Docker `24+` / Compose `v2.20+` | [Docker Desktop for Windows](https://docs.docker.com/desktop/setup/install/windows-install/) |
| **macOS**   | Docker Desktop (Apple Silicon or Intel) | Docker `24+` / Compose `v2.20+` | [Docker Desktop for Mac](https://docs.docker.com/desktop/setup/install/mac-install/)         |
| **Linux**   | Docker Engine + Compose Plugin          | Docker `24+` / Compose `v2.20+` | [Docker Engine for Linux](https://docs.docker.com/engine/install/)                           |

Verify Docker is ready:

```bash
docker --version && docker compose version
```

---

## Master Launch Commands (Single Terminal, All Services)

Once you have cloned the repository and created `.env` from `.env.example`, launch **all three URLs** (Backend API, Food Console, and Admin Console) together from **one single terminal**:

### Option A — One-Command Local Node Launch (Windows / macOS / Linux)

**Windows (PowerShell):**

```powershell
npm ci; if ($LASTEXITCODE -eq 0) { if (-not (Test-Path .env)) { Copy-Item .env.example .env }; npm run seed }; if ($LASTEXITCODE -eq 0) { npm run dev }
```

**macOS / Linux (Bash / Zsh):**

```bash
npm ci && { [ -f .env ] || cp .env.example .env; } && npm run seed && npm run dev
```

### Option B — One-Command Docker Compose Launch (Zero Local MongoDB Needed)

**Windows (PowerShell):**

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }; docker compose up --build
```

**macOS / Linux (Bash / Zsh):**

```bash
{ [ -f .env ] || cp .env.example .env; } && docker compose up --build
```

> Both options start every service and print live logs in a single terminal window. Stop all services cleanly anytime with `Ctrl + C`. For detached Docker runs, use `docker compose up --build -d`, `docker compose ps`, `docker compose logs -f api`, and `docker compose down` (avoid `docker compose down -v` during routine stops so persisted MongoDB and upload volumes are preserved).

### Local URLs Exposed After Launch

| Service                              | Local URL                                                                    |
| ------------------------------------ | ---------------------------------------------------------------------------- |
| **SappBite Food Console (Customer)** | `http://localhost:5174`                                                      |
| **SappBite Admin Console**           | `http://localhost:5175`                                                      |
| **SappBite Backend API**             | `http://localhost:4001`                                                      |
| **API Health / Readiness**           | `http://localhost:4001/api/v1/health` · `http://localhost:4001/api/v1/ready` |
| **MongoDB (Docker / Local)**         | `mongodb://127.0.0.1:27017/sappbite_dev`                                     |

---

## Environment Configuration & Seeding

Copy `.env.example` to `.env` before starting locally, and replace the placeholder secrets (`JWT_ACCESS_SECRET`, `REFRESH_TOKEN_SECRET`, `SEED_ADMIN_PASSWORD`) with strong random values (at least 32 characters for secrets).

| Variable                                     | Scope     | Purpose                                                                |
| -------------------------------------------- | --------- | ---------------------------------------------------------------------- |
| `NODE_ENV`                                   | API       | `development`, `test`, or `production`                                 |
| `API_HOST` / `API_PORT`                      | API       | Bind host (`127.0.0.1` local, `0.0.0.0` Docker) and port (`4001`)      |
| `MONGODB_URI`                                | API       | MongoDB connection string                                              |
| `JWT_ACCESS_SECRET`                          | API       | Signing secret for 15-minute access JWTs (min 32 chars)                |
| `REFRESH_TOKEN_SECRET`                       | API       | HMAC secret for rotating refresh cookies (distinct from access secret) |
| `STOREFRONT_ORIGIN` / `ADMIN_ORIGIN`         | API       | Explicit CORS allowlist origins                                        |
| `UPLOAD_DIR` / `MAX_UPLOAD_BYTES`            | API       | Persistent upload directory and 5 MB upload cap                        |
| `PAYMENT_SIMULATOR_ENABLED`                  | API       | Must be `true` (internal simulator is the only payment path)           |
| `PAYMENT_SIMULATOR_ALLOW_SCENARIO_SELECTION` | API       | `true` in `development`/`test`; **must be `false`** in `production`    |
| `VITE_API_BASE_URL`                          | Frontends | Public API base URL embedded at Vite build time                        |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`   | Dev Seed  | Optional bootstrap credentials for `npm run seed:admin`                |

### Seeding Demo Data (Development Only)

```bash
# Seed 32 dishes across 8 categories (idempotent — safe to rerun)
npm run seed

# Create a local development admin account using SEED_ADMIN_EMAIL & SEED_ADMIN_PASSWORD in .env
npm run seed:admin
```

For Docker Compose:

```bash
docker compose exec api node apps/api/dist/seed/seed.js
docker compose exec api node apps/api/dist/seed/seed-admin.js
```

---

## Synthetic Payment Simulator Guide

SappBite includes a deterministic, server-authoritative payment simulator in `apps/api/src/modules/payment-simulator/`:

- **Supported Demo Methods:** `SIMULATED_CARD`, `SIMULATED_UPI`, `SIMULATED_WALLET` (no card numbers, CVVs, PINs, or UPI IDs are collected).
- **Available Scenarios** _(enabled when `PAYMENT_SIMULATOR_ALLOW_SCENARIO_SELECTION=true`)_:
  - `APPROVE` → marks attempt `SIMULATED_SUCCEEDED` and transitions order from `PENDING_PAYMENT` to `CONFIRMED`.
  - `DECLINE` → marks attempt `SIMULATED_FAILED`; order stays `PENDING_PAYMENT` (retry allowed).
  - `CANCEL` → marks attempt `SIMULATED_CANCELLED`; order stays `PENDING_PAYMENT` (retry allowed).
  - `TIMEOUT` → marks attempt `SIMULATED_TIMEOUT`; order stays `PENDING_PAYMENT` (retry allowed).
  - `PROCESSING` → locks attempt in `SIMULATED_PROCESSING` until an admin resolves it via the Admin Console.
- **Auditability:** Every attempt and transition writes an idempotent `PaymentSimulationEvent` with `isSimulated: true` and `provider: "SAPPBITE_INTERNAL_SIMULATOR"`.

---

## API Reference & Example Requests

All endpoints are versioned under `/api/v1`, validated with shared Zod schemas from [`packages/contracts/src/index.ts`](packages/contracts/src/index.ts), and documented alongside state rules in [docs/DATA_MODEL.md](docs/DATA_MODEL.md).

| Group             | Key Endpoints                                                                                                                                   | Access                   |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| **Health**        | `GET /api/v1/health`, `GET /api/v1/ready`                                                                                                       | Public                   |
| **Auth**          | `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me`         | Public / Cookie / Bearer |
| **Catalog**       | `GET /api/v1/foods`, `GET /api/v1/foods/:id`, `POST/PATCH/DELETE /api/v1/admin/foods`, `POST /api/v1/admin/uploads`                             | Public (read) / Admin    |
| **Cart & Orders** | `GET/POST/PATCH/DELETE /api/v1/cart*`, `POST/GET /api/v1/orders*`, `GET/PATCH /api/v1/admin/orders*`                                            | Customer / Admin         |
| **Simulator**     | `POST /api/v1/payments/simulations`, `GET /api/v1/payments/simulations/:attemptId`, `POST /api/v1/admin/payment-simulations/:attemptId/resolve` | Customer / Admin         |

```bash
# 1. Check API & MongoDB readiness
curl -s http://localhost:4001/api/v1/ready

# 2. Browse available dishes
curl -s "http://localhost:4001/api/v1/foods?limit=5&available=true"

# 3. Execute a synthetic payment simulation (requires customer access token & Idempotency-Key)
curl -X POST http://localhost:4001/api/v1/payments/simulations \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "orderId": "<PENDING_ORDER_ID>",
    "method": "SIMULATED_UPI",
    "scenario": "APPROVE",
    "idempotencyKey": "demo-sim-0001"
  }'
```

---

## Quality Checks, Testing & CI

Run the full verification suite across all workspaces from the repository root:

```bash
npm run format:check   # Verify Prettier formatting
npm run lint           # Type-aware ESLint across all workspaces
npm run typecheck      # Strict TypeScript compilation check
npm run test           # Vitest unit, component, and MongoDB integration suites
npm run build          # Production builds for contracts, API, storefront, and admin
npm run test:e2e       # Playwright Chromium end-to-end customer & admin flows
```

Every pull request and push to `main` runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml) with least-privilege permissions (`contents: read`) and SHA-pinned GitHub Actions.

---

## Documentation & Further Reading

- [docs/CLOUD_DEPLOYMENT.md](docs/CLOUD_DEPLOYMENT.md) — Vercel, Render, and MongoDB Atlas production deployment guide
- [docs/DATA_MODEL.md](docs/DATA_MODEL.md) — Entity schemas, indexes, and order/payment state machines
- [docs/RUNBOOK.md](docs/RUNBOOK.md) — Docker Compose operations, secret mounting, backup/restore, and recovery
- [docs/TECH_STACK.md](docs/TECH_STACK.md) — Locked package versions and compatibility notes
- [docs/DECISIONS.md](docs/DECISIONS.md) — Architecture Decision Records (ADRs)
- [docs/ROADMAP_EXECUTION.md](docs/ROADMAP_EXECUTION.md) — 10-day implementation and verification log

---

## Known Limitations & Roadmap

- **Synthetic Payments Only:** SappBite intentionally uses `SAPPBITE_INTERNAL_SIMULATOR` for demonstration and testing; no real card, UPI, or wallet transactions are supported.
- **Render Free Tier Cold Starts:** The hosted backend at `https://sappbite-api-udt5.onrender.com/` spins down after inactivity and takes ~15–20 seconds on the first request.
- **Single-Instance Upload Storage:** Uploaded dish images are written to the local `UPLOAD_DIR` volume (`sappbite_uploads` in Docker). Multi-instance horizontal scaling would require swapping to object storage (S3/R2).
- **Upcoming Hardening (`TASK-10.3`–`TASK-10.6`):** Completing the remaining architecture/OpenAPI docs, GitHub repository protections, fresh-clone smoke test, and `v1.0.0` release verification tracked in [docs/ROADMAP_EXECUTION.md](docs/ROADMAP_EXECUTION.md).

---

## Contributing

1. Open an issue using the templates in [`.github/ISSUE_TEMPLATE/`](.github/ISSUE_TEMPLATE/) for bugs or feature proposals.
2. Create a feature branch from `main` and keep changes scoped to the relevant workspace (`packages/contracts`, `apps/api`, `apps/storefront`, or `apps/admin`).
3. Ensure all workspace gates pass before opening a pull request via [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md):

```bash
npm run format:check && npm run lint && npm run typecheck && npm run test && npm run build
```

---

## License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.

---

## Credits & Maintainer

- **Created and managed by:** Ranadeep Saha
- **Email:** [ranadeep2021saha@gmail.com](mailto:ranadeep2021saha@gmail.com)
- **LinkedIn:** [www.linkedin.com/in/ranadeep-saha-a03296404](https://www.linkedin.com/in/ranadeep-saha-a03296404)
