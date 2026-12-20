# SappBite Roadmap Execution Log

Source contract: `SappBite_10_Day_Antigravity_Roadmap_Synthetic_Payments.md`
Reference guide: `4.SappBite-Student-Project-Guide.pdf` (payment section overridden: synthetic internal simulator only)

## Initial Workspace Inspection (Day 1 — `2026-12-20`)

- **Target path:** `C:\Users\RANADEEP\Documents\Food Ordering & Management Platform\sappbite` (did not exist prior to Day 1; parent folder contained only the two source documents).
- **Initial Git state:** No repository existed. Initialized with `git init -b main`. Day 1 work committed on branch `feat/day-01-foundation`. No remote URL configured yet.
- **Installed tools:** Node.js `v24.15.0`, npm `11.12.1`, Git `2.53.0.windows.3` (global `init.defaultbranch` unset). Docker `29.9.2` noted in pre-inspection (sandbox config access denied). `mongod`, `mongosh`, and `gh` are not on `PATH`.
- **Port check (`4001`, `5174`, `5175`, `27017`):** No active listeners detected.
- **MVP scope:** Customer storefront (menu discovery, auth, server-backed cart, delivery form, order creation/history, synthetic INR checkout simulator), separately protected admin console (dashboard, food CRUD + secure image upload, fulfillment status queue), Express 5 `/api/v1` REST API, MongoDB persistence with 32 seeded dishes across 8 categories (incl. Salad, Rolls, Dessert, Pasta, Noodles), Docker Compose, CI, and documentation.
- **Explicit non-goals:** Real payment gateways/SDKs (no Stripe, no webhooks, no card/UPI/bank/wallet credentials), microservices, Kafka, Kubernetes, GraphQL, Redis, event sourcing, multi-tenant orgs, native mobile apps, and optional extras (favorites, coupons, reviews, live courier maps) until core gates pass.

---

## Status Legend

- `PENDING` — Not yet started
- `IN_PROGRESS` — Actively being implemented
- `COMPLETE` — Implementation, tests, and local verification passed
- `BLOCKED` — Waiting on external dependency/decision (documented)

---

## Day 1 — Architecture, repository foundation, and development environment

| Task ID    | Description                                                                                                                              | Status     | Evidence / Notes                                                                                                                                           |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TASK-1.1` | Inspect and freeze initial project scope (`ROADMAP_EXECUTION.md`, `TECH_STACK.md`, `DECISIONS.md`)                                       | `COMPLETE` | Docs created with verified registry versions, peer constraints, ADRs, MVP, and non-goals                                                                   |
| `TASK-1.2` | Initialize Git and repository standards (`.gitignore`, `.editorconfig`, `.nvmrc`, `.npmrc`, `.env.example`, README, templates, lockfile) | `COMPLETE` | Git initialized on `main`; Day 1 work on `feat/day-01-foundation`; Conventional Commits                                                                    |
| `TASK-1.3` | Set up npm workspaces, strict TypeScript base config, ESLint (type-aware), Prettier, and root scripts                                    | `COMPLETE` | Workspaces: `apps/api`, `apps/storefront`, `apps/admin`, `packages/contracts`; exact versions locked                                                       |
| `TASK-1.4` | Scaffold API (Express 5 + `/api/v1/health`), storefront (Vite/React, `5174`), admin (Vite/React, `5175`), and `@sappbite/contracts`      | `COMPLETE` | Independent dev/build/test scripts; Vitest suites passing; live smoke checks verified                                                                      |
| `TASK-1.5` | Establish baseline GitHub Actions CI (`.github/workflows/ci.yml`) with pinned SHAs and least privilege                                   | `COMPLETE` | Pinned `actions/checkout@v6.1.0` & `actions/setup-node@v6.5.0` full SHAs; YAML parsed locally; remote GitHub execution deferred until repo URL is provided |

**Day 1 Acceptance Gate Notes:** Local installation (`npm ci`), formatting, type-aware lint, strict typecheck, tests, production builds, API health endpoint check, and storefront/admin port checks are recorded in the Day 1 verification section below. Remote CI run on GitHub and protected `main` branch configuration are pending the remote repository URL.

### Day 1 Verification Evidence

Date: `2026-12-20` (local machine: Windows, Node.js `v24.15.0`, npm `11.12.1`)

- **Windows `&` path finding (resolved):** npm `.bin/*.cmd` shims failed inside `Food Ordering & Management Platform\sappbite` (`'Management' is not recognized...`). Added `scripts/bin.mjs` (ADR-009) to resolve and execute tool JS entrypoints directly with `process.execPath`.
- **`npm ci`:** Clean install from committed `package-lock.json` passed (0 vulnerabilities).
- **`npm run format:check`:** Passed (exit code 0).
- **`npm run lint`:** Passed with type-aware ESLint and zero errors/warnings (exit code 0).
- **`npm run typecheck`:** Passed across `@sappbite/contracts`, `@sappbite/api`, `@sappbite/storefront`, and `@sappbite/admin` (exit code 0).
- **`npm run test`:** Passed — 5 test files, 22 tests total (`@sappbite/contracts`: 5, `@sappbite/api`: 10, `@sappbite/storefront`: 4, `@sappbite/admin`: 3).
- **`npm run build`:** Passed — contracts (`tsc`), API (`tsc`), storefront (`tsc` + `vite build`), admin (`tsc` + `vite build`).
- **Live runtime smoke checks:**
  - `node apps/api/dist/server.js` → `GET http://127.0.0.1:4001/api/v1/health` returned HTTP `200`, `x-powered-by` absent, `x-request-id` matching `meta.requestId`, `paymentMode: "SIMULATION_ONLY"`.
  - `tsx watch src/server.ts` → `GET http://127.0.0.1:4001/api/v1/health` returned HTTP `200`.
  - Storefront Vite dev (`127.0.0.1:5174`) → HTTP `200`, `<title>SappBite — Food Ordering</title>`.
  - Admin Vite dev (`127.0.0.1:5175`) → HTTP `200`, `<title>SappBite Admin Console</title>`.
  - All processes stopped cleanly; zero listeners remained on `4001`, `5174`, `5175`, or `27017`.
- **CI workflow check:** `.github/workflows/ci.yml` validated structurally (least-privilege `permissions: contents: read`, `persist-credentials: false`, 40-char verified full commit SHAs for `actions/checkout@v6.1.0` and `actions/setup-node@v6.5.0`, no secrets). Remote GitHub execution pending repository URL.
- **Unverified / deferred to remote URL:** GitHub Actions hosted run, protected `main` branch ruleset, CodeQL/secret scanning/Dependabot.

---

## Day 2 — Backend architecture, MongoDB, data models, and menu seeding

| Task ID    | Description                                                                                         | Status    | Evidence / Notes     |
| ---------- | --------------------------------------------------------------------------------------------------- | --------- | -------------------- |
| `TASK-2.1` | Configuration (Zod) and application lifecycle (`app.ts`/`server.ts`, CORS, Helmet, logs, readiness) | `PENDING` | First task for Day 2 |
| `TASK-2.2` | MongoDB and Mongoose connection with retry/backoff and index strategy                               | `PENDING` |                      |
| `TASK-2.3` | Domain models (User, Food, Cart, Order, PaymentAttempt, PaymentSimulationEvent, Session)            | `PENDING` |                      |
| `TASK-2.4` | Idempotent seed system (32 foods across 8 categories)                                               | `PENDING` |                      |
| `TASK-2.5` | Read-only catalog API (`GET /api/v1/foods`, `GET /api/v1/foods/:id`)                                | `PENDING` |                      |

## Day 3 — Secure authentication, sessions, and role-based authorization

| Task ID    | Description                                                                            | Status    | Evidence / Notes |
| ---------- | -------------------------------------------------------------------------------------- | --------- | ---------------- |
| `TASK-3.1` | Password (Argon2id) and normalized email handling                                      | `PENDING` |                  |
| `TASK-3.2` | Token/session architecture (short-lived access JWT + rotating HttpOnly refresh cookie) | `PENDING` |                  |
| `TASK-3.3` | Auth API endpoints (`/register`, `/login`, `/refresh`, `/logout`, `/me`)               | `PENDING` |                  |
| `TASK-3.4` | Authorization middleware (`requireAuth`, RBAC, ownership/IDOR checks)                  | `PENDING` |                  |
| `TASK-3.5` | Connect storefront and admin frontends to authentication                               | `PENDING` |                  |

## Day 4 — Food catalog management, uploads, and admin workspace

| Task ID    | Description                                                                  | Status    | Evidence / Notes |
| ---------- | ---------------------------------------------------------------------------- | --------- | ---------------- |
| `TASK-4.1` | Admin food management APIs                                                   | `PENDING` |                  |
| `TASK-4.2` | Secure image upload pipeline (Multer, signature check, Sharp, UUID keys)     | `PENDING` |                  |
| `TASK-4.3` | Admin UI: food management and dashboard                                      | `PENDING` |                  |
| `TASK-4.4` | Catalog presentation consistency (`formatINR`, shared categories, fallbacks) | `PENDING` |                  |

## Day 5 — Customer storefront, menu discovery, and cart experience

| Task ID    | Description                            | Status    | Evidence / Notes |
| ---------- | -------------------------------------- | --------- | ---------------- |
| `TASK-5.1` | Design system and visual direction     | `PENDING` |                  |
| `TASK-5.2` | Customer home and menu discovery pages | `PENDING` |                  |
| `TASK-5.3` | Server-backed cart API                 | `PENDING` |                  |
| `TASK-5.4` | Cart and navigation UI                 | `PENDING` |                  |

## Day 6 — Delivery details, pricing engine, order creation, and order history

| Task ID    | Description                                        | Status    | Evidence / Notes |
| ---------- | -------------------------------------------------- | --------- | ---------------- |
| `TASK-6.1` | Delivery form validation                           | `PENDING` |                  |
| `TASK-6.2` | Centralized server pricing service (integer paise) | `PENDING` |                  |
| `TASK-6.3` | Order APIs (customer + admin) with idempotency     | `PENDING` |                  |
| `TASK-6.4` | Immutable order snapshots and cart clearing rules  | `PENDING` |                  |
| `TASK-6.5` | Customer order history UI                          | `PENDING` |                  |

## Day 7 — Synthetic payment simulator, payment lifecycle, and admin fulfillment

| Task ID    | Description                                                             | Status    | Evidence / Notes |
| ---------- | ----------------------------------------------------------------------- | --------- | ---------------- |
| `TASK-7.1` | Internal simulator contract (`apps/api/src/modules/payment-simulator/`) | `PENDING` |                  |
| `TASK-7.2` | Persistent `PaymentAttempt` and `PaymentSimulationEvent` models         | `PENDING` |                  |
| `TASK-7.3` | Deterministic internal simulation execution                             | `PENDING` |                  |
| `TASK-7.4` | Payment simulator APIs (no webhooks, no external calls)                 | `PENDING` |                  |
| `TASK-7.5` | Simulated checkout UI with explicit no-money-movement notice            | `PENDING` |                  |
| `TASK-7.6` | Admin payment visibility and validated fulfillment transitions          | `PENDING` |                  |

## Day 8 — Docker Compose, reproducible environment, and runtime operations

| Task ID    | Description                                                 | Status    | Evidence / Notes |
| ---------- | ----------------------------------------------------------- | --------- | ---------------- |
| `TASK-8.1` | Multi-stage non-root Dockerfiles for API, storefront, admin | `PENDING` |                  |
| `TASK-8.2` | `compose.yaml` and `compose.production.yaml`                | `PENDING` |                  |
| `TASK-8.3` | Environment validation and secret handling                  | `PENDING` |                  |
| `TASK-8.4` | Operational scripts and local commands                      | `PENDING` |                  |
| `TASK-8.5` | Container recovery and volume persistence verification      | `PENDING` |                  |

## Day 9 — Full regression, security, accessibility, and performance audit

| Task ID    | Description                                               | Status    | Evidence / Notes |
| ---------- | --------------------------------------------------------- | --------- | ---------------- |
| `TASK-9.1` | Test pyramid across unit, integration, component, and E2E | `PENDING` |                  |
| `TASK-9.2` | Critical customer E2E workflow (Playwright)               | `PENDING` |                  |
| `TASK-9.3` | Critical admin E2E workflow (Playwright)                  | `PENDING` |                  |
| `TASK-9.4` | Security review                                           | `PENDING` |                  |
| `TASK-9.5` | Accessibility and responsive audit                        | `PENDING` |                  |
| `TASK-9.6` | Performance and reliability audit                         | `PENDING` |                  |

## Day 10 — Release hardening, GitHub excellence, documentation, and final demo

| Task ID     | Description                                                                                               | Status    | Evidence / Notes |
| ----------- | --------------------------------------------------------------------------------------------------------- | --------- | ---------------- |
| `TASK-10.1` | Final code and architecture audit                                                                         | `PENDING` |                  |
| `TASK-10.2` | Complete root `README.md` with screenshots and full docs                                                  | `PENDING` |                  |
| `TASK-10.3` | Documentation suite (`architecture/`, `DATA_MODEL.md`, `SECURITY.md`, `RUNBOOK.md`, OpenAPI, test report) | `PENDING` |                  |
| `TASK-10.4` | GitHub repository quality (branch protection, Dependabot, CodeQL, release)                                | `PENDING` |                  |
| `TASK-10.5` | Final fresh-clone smoke test                                                                              | `PENDING` |                  |
| `TASK-10.6` | Final verification report (`docs/testing/FINAL_VERIFICATION_REPORT.md`) and release                       | `PENDING` |                  |
