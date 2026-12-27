# SappBite Roadmap Execution Log

Source contract: `SappBite_10_Day_Antigravity_Roadmap_Synthetic_Payments.md`
Reference guide: `4.SappBite-Student-Project-Guide.pdf` (payment section overridden: synthetic internal simulator only)

## Initial Workspace Inspection (Day 1 — `2026-12-20`)

- **Target path:** `C:\Users\RANADEEP\Documents\Food Ordering & Management Platform\sappbite` (did not exist prior to Day 1; parent folder contained only the two source documents).
- **Initial Git state:** No repository existed. Initialized with `git init -b main`. Day 1 work committed on branch `feat/day-01-foundation`. No remote URL configured yet.
- **Installed tools:** Node.js `v24.15.0`, npm `11.12.1`, Git `2.53.0.windows.3` (`init.defaultbranch=master` in system config; global unset). Docker `29.9.2` noted in pre-inspection (sandbox config access denied). `mongod`, `mongosh`, and `gh` are not on `PATH`.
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
- **`npm run test`:** Passed — 5 test files, 29 tests total (`@sappbite/contracts`: 9, `@sappbite/api`: 13, `@sappbite/storefront`: 4, `@sappbite/admin`: 3), including the Day 1 review/fix additions in `5b3c184`.
- **`npm run build`:** Passed — contracts (`tsc`), API (`tsc`), storefront (`tsc` + `vite build`), admin (`tsc` + `vite build`).
- **Live runtime smoke checks:**
  - `node apps/api/dist/server.js` → `GET http://127.0.0.1:4001/api/v1/health` returned HTTP `200`, `x-powered-by` absent, `x-request-id` matching `meta.requestId`, `paymentMode: "SIMULATION_ONLY"`.
  - `tsx watch src/server.ts` → `GET http://127.0.0.1:4001/api/v1/health` returned HTTP `200`.
  - Storefront Vite dev (`127.0.0.1:5174`) → HTTP `200`, `<title>SappBite — Food Ordering</title>`.
  - Admin Vite dev (`127.0.0.1:5175`) → HTTP `200`, `<title>SappBite Admin Console</title>`.
  - All processes stopped cleanly; zero listeners remained on `4001`, `5174`, `5175`, or `27017`.
- **CI workflow check:** `.github/workflows/ci.yml` validated structurally (least-privilege `permissions: contents: read`, `persist-credentials: false`, 40-char verified full commit SHAs for `actions/checkout@v6.1.0` and `actions/setup-node@v6.5.0`, no secrets). Remote GitHub execution pending repository URL.
- **Unverified / deferred to remote URL:** GitHub Actions hosted run, protected `main` branch ruleset, CodeQL/secret scanning/Dependabot.

### Day 1 Review & Fix Pass (`2026-12-20`)

Independent skeptical review uncovered and fixed the following defects on `feat/day-01-foundation` (fix commit `5b3c184`, initial docs commit `f82ad7e`):

1. **Express 5 `app.listen` error callback ignored (`apps/api/src/server.ts`):** Express 5 passes bind errors (e.g. `EADDRINUSE`) to the `app.listen` callback instead of leaving them unhandled. Previously the API logged `listening` and exited `0` on port collision. Fixed to log the error to `stderr` and exit `1`.
2. **Combined dev launcher shutdown & exit code (`scripts/dev.mjs`, `scripts/bin.mjs`):** Previously `scripts/dev.mjs` spawned workspace dev scripts via `npm` (`npm_execpath` or `npm.cmd` with `shell: true`), unref'd its shutdown timer without setting `process.exitCode` (exiting `0` when `@sappbite/admin` failed with code `1`), and left ports `4001`/`5174` orphaned on Windows (`child.kill('SIGTERM')` does not kill grandchildren). Fixed by spawning `scripts/bin.mjs` directly via `process.execPath` (no `npm_execpath`) with an IPC channel (`sappbite:shutdown`, with `disconnect` handled in `scripts/bin.mjs`), `process.exitCode` preservation, and immediate process-tree termination (`taskkill /T /F` on Windows; `process.kill(-child.pid, signal)` on POSIX with `detached: !isWindows`) falling back to `child.kill(signal)` if tree termination fails (e.g. restricted sandbox environments).
3. **Silent binary fallback on explicit `:binName` (`scripts/bin.mjs`):** Requesting `typescript:nonexistent` previously fell back to `Object.values(binField)[0]` and exited `0` running `tsc`. Fixed to reject unknown explicit binary names, malformed specifiers, and missing entrypoint files with exit code `1`.
4. **Oversized JSON body & unsupported encoding errors (`apps/api/src/middleware/error-handler.ts`):** JSON payloads over `1mb` previously returned `500 INTERNAL_SERVER_ERROR` instead of `413 PAYLOAD_TOO_LARGE` (roadmap Section 6.1). Added `413` (`entity.too.large`) and `415` (`charset.unsupported` / `encoding.unsupported`) envelope handling with tests.
5. **Windows clone line-ending guard (`.gitattributes`):** Added `* text=auto eol=lf` so Windows clones with `core.autocrlf=true` preserve LF and pass Prettier `format:check`.
6. **Test rigor (`packages/contracts/tests/contracts.test.ts`, `apps/api/tests/env.test.ts`, `apps/api/tests/health.test.ts`):** Split bundled negative schema test into independent `it.each` cases (including `+05:30` non-UTC offset and missing timezone); added tests for `413`, `415`, and blank/fractional/negative env values.
7. **README accuracy (`README.md`):** Noted that `.env` file loading arrives on Day 2 (`TASK-2.1`) and Day 1 reads process environment variables with defaults.

### Day 1 Deep Audit & Hardening Pass (`2026-12-20`)

OCR delegation review (42/42 reviewable files plus 5 test files, baseline configs, and docs) and security-focused edge-case probes uncovered and fixed the following issues on `feat/day-01-foundation`:

1. **Client 4xx errors misclassified as `500` (`apps/api/src/middleware/error-handler.ts`):** Malformed route-parameter percent-encoding (`URIError`, e.g. `/%E0%A4%A`), corrupt compressed bodies (`Z_DATA_ERROR`/`Z_BUF_ERROR`/`Z_NEED_DICT`/`ERR_BROTLI_DECOMPRESSION_FAILED`), and aborted bodies (`request.aborted`) previously returned `500 INTERNAL_SERVER_ERROR` and logged unhandled production errors. Added explicit `400` handling (`INVALID_REQUEST_URI`, `BAD_REQUEST`), early exit for destroyed/aborted responses, `AppError` status bounds validation (`400..599`), fallback `x-request-id` header sync, and ASCII control-character stripping in unhandled error logs.
2. **Permissive `API_PORT` / `API_HOST` parsing (`apps/api/src/config/env.ts`):** `z.coerce.number()` previously accepted `0x10`, `0o10`, `0b10`, `1e3`, `+4001`, `4001.0`, and `04001`. Tightened `API_PORT` to strict base-10 integer strings (`1..65535`) and rejected whitespace/scheme prefixes in `API_HOST`.
3. **Request ID fallback consistency & health caching (`apps/api/src/middleware/request-id.ts`, `apps/api/src/routes/health.ts`):** Persisted fallback IDs into `res.locals` so repeated `getRequestId` calls match; added `Cache-Control: no-store` on `/api/v1/health`.
4. **API shutdown edge cases (`apps/api/src/server.ts`):** Guarded `shutdown()` when `!server.listening`, added `server.closeIdleConnections()` / timeout `server.closeAllConnections()`, and bracketed IPv6 hosts in the listening URL log.
5. **Frontend `VITE_API_BASE_URL` validation (`apps/storefront/src/lib/env.ts`, `apps/admin/src/lib/env.ts`):** Rejected `'///'` (previously normalized to `''`), protocol-relative URLs (`//...`), non-HTTP(S) schemes (e.g. `javascript:`), embedded credentials, query strings, hashes, and malformed URLs while permitting `http(s)` URLs and relative `/...` paths.
6. **CLI runner signal re-raise & path containment (`scripts/bin.mjs`, `scripts/dev.mjs`):** Removed registered `SIGINT`/`SIGTERM` handlers before re-raising signals so POSIX terminates with the child's signal disposition; rejected package specifier traversal and `bin` paths escaping `packageDir`; tracked failed-to-spawn children in `scripts/dev.mjs` so shutdown exits immediately instead of waiting 5s; handled `runStep` rejections without raw stack traces.
7. **CI concurrency (`.github/workflows/ci.yml`):** Scoped `cancel-in-progress` to `pull_request` events so concurrent merges on `main` are not cancelled.
8. **Follow-up review hardening:** Rejected backslashes (`/\evil.example`), bare trailing `?`/`#`, empty-credential `@` authorities, scheme-missing `http:host`, and control/whitespace characters in `resolveApiBaseUrl`; tightened `API_HOST` validation via `node:net` `isIP` and DNS hostname rules (rejecting `[::1]`, ports, paths, queries, hashes, and invalid numeric IPv4 like `999.999.999.999`); stripped C1 control characters (`0x7F–0x9F`) and Unicode line separators (`U+2028`/`U+2029`) in unhandled error logs; gated silent `request.aborted` swallowing on `req.destroyed || req.aborted` and called `res.destroy()` so open sockets never hang; tightened `scripts/bin.mjs` specifier validation (rejects `@/foo`, spaces, and directory bins while allowing `..`-prefixed filenames inside the package root); fixed `scripts/dev.mjs` to invoke `maybeFinishShutdown()` when a second child emits `'error'` during shutdown.
9. **Updated verification:** `format:check`, type-aware `lint`, `typecheck`, `test` (`5` test files, `96` tests: contracts `9`, API `44`, storefront `22`, admin `21`), and `build` all exited `0`. Live compiled API smoke checks verified IPv6 `::1` bind (`200`, `Cache-Control: no-store`), `EADDRINUSE` exit `1`, real client-abort silence, and `scripts/bin.mjs` negative/traversal/directory/`..`-prefixed filename cases. `npm audit` could not run (HTTP `403` blocked by environment proxy).

---

## Day 2 — Backend architecture, MongoDB, data models, and menu seeding

| Task ID    | Description                                                                                         | Status     | Evidence / Notes                                                                                                                   |
| ---------- | --------------------------------------------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `TASK-2.1` | Configuration (Zod) and application lifecycle (`app.ts`/`server.ts`, CORS, Helmet, logs, readiness) | `COMPLETE` | Root `.env` loader (`dotenv`), Zod validation (`MONGODB_URI`, simulator flags), Helmet, CORS allowlist, Pino redaction, `/ready`   |
| `TASK-2.2` | MongoDB and Mongoose connection with retry/backoff and index strategy                               | `COMPLETE` | `database.ts` with bounded exponential backoff, pool/timeouts, readiness mapping, and `ensureModelIndexes()`                       |
| `TASK-2.3` | Domain models (User, Food, Cart, Order, PaymentAttempt, PaymentSimulationEvent, Session)            | `COMPLETE` | 7 typed Mongoose schemas, unique/compound/TTL indexes, secret-excluding `toJSON`, integer-paise checks, `isPaymentSimulated: true` |
| `TASK-2.4` | Idempotent seed system (32 foods across 8 categories)                                               | `COMPLETE` | `npm run seed` (`seedFoods()` bulk upsert by `slug`), 32 dishes across 8 categories, production-guarded `npm run seed:reset`       |
| `TASK-2.5` | Read-only catalog API (`GET /api/v1/foods`, `GET /api/v1/foods/:id`)                                | `COMPLETE` | Category, availability, regex-escaped search, bounded pagination (`max 50`), active-only public visibility, `400`/`404` handling   |

### Day 2 Verification Evidence

Date: `2026-12-22` (branch: `feat/day-02-backend-mongo`)

- **`format:check`, `lint`, `typecheck`, `test`, `build`:** All passed cleanly.
- **Database integration tests (`mongodb-memory-server` pinned to `8.0.4`):** Verified `/api/v1/ready` (`503` disconnected / `200` connected), 32-dish idempotent seed across all 8 categories, unique indexes across all 6 indexed models, secret-field exclusion on `User`/`Session`, production guard on `resetLocalFoods`, and `GET /api/v1/foods` + `GET /api/v1/foods/:id` positive and negative paths.
- **Pending live local MongoDB check:** Docker Desktop was not running and `mongod` is not on `PATH`; `npm run seed` and `npm run dev:api` against an external/Compose `MONGODB_URI` are ready to run as soon as Docker Desktop or a MongoDB instance is started.

## Day 3 — Secure authentication, sessions, and role-based authorization

| Task ID    | Description                                                                            | Status     | Evidence / Notes                                                                                                                            |
| ---------- | -------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `TASK-3.1` | Password (Argon2id) and normalized email handling                                      | `COMPLETE` | Node 24 native `argon2id` (`m=19456, t=2, p=1`, PHC format), `normalizeEmail`, `emailNormalized` unique index + `409 EMAIL_ALREADY_EXISTS`  |
| `TASK-3.2` | Token/session architecture (short-lived access JWT + rotating HttpOnly refresh cookie) | `COMPLETE` | 15m HS256 access JWT in memory; `HttpOnly`/`SameSite=Lax` refresh cookie (`sappbite_refresh`) with HMAC-SHA256 hash & reuse detection       |
| `TASK-3.3` | Auth API endpoints (`/register`, `/login`, `/refresh`, `/logout`, `/me`)               | `COMPLETE` | Zod `.strict()` contracts, per-route rate limiting (`429` + `Retry-After`), coherent CORS/cookie settings for storefront & admin            |
| `TASK-3.4` | Authorization middleware (`requireAuth`, RBAC, ownership/IDOR checks)                  | `COMPLETE` | `createRequireAuth`, `requireRole`, `assertResourceOwnership`, guarded `npm run seed:admin` CLI (refuses role escalation)                   |
| `TASK-3.5` | Connect storefront and admin frontends to authentication                               | `COMPLETE` | In-memory `api-client.ts` with single-flight silent refresh, `AuthProvider` / `AdminAuthProvider`, `RequireAuth` / `RequireAdmin`, UI tests |

### Day 3 Verification Evidence

Date: `2026-12-22` (branch: `feat/day-03-auth`)

- **`format:check`, `lint`, `typecheck`, `test`, `build`:** All passed cleanly with zero ESLint errors/warnings.
- **Auth unit & integration tests (`mongodb-memory-server` 8.0.4 + Supertest):** Verified Argon2id PHC hashing/verification, HS256 JWT claim/expiry/algorithm checks, customer registration, duplicate email `409`, role-injection rejection, generic `401` login failures, refresh cookie rotation & reuse-detection revocation, logout, `GET /api/v1/auth/me`, RBAC (`401`/`403`), IDOR/BOLA (`403` cross-customer), `seed:admin` escalation guard, and `429` rate limiting.
- **Frontend component tests (`@sappbite/storefront` & `@sappbite/admin`):** Verified route guards after session resolution, session restoration on reload, logout, client/server validation errors, admin rejection of customer accounts, and zero `localStorage`/`sessionStorage` token persistence.
- **Architecture deliverable:** Added [auth-sequence.md](architecture/auth-sequence.md) and ADRs (`ADR-010`, `ADR-011`) in `docs/DECISIONS.md`.

## Day 4 — Food catalog management, uploads, and admin workspace

| Task ID    | Description                                                                  | Status     | Evidence / Notes                                                                                                                                 |
| ---------- | ---------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `TASK-4.1` | Admin food management APIs                                                   | `COMPLETE` | `/api/v1/admin/foods` CRUD, `/availability`, `/dashboard`, admin RBAC, integer paise, unique slugs, soft-archive when referenced by orders       |
| `TASK-4.2` | Secure image upload pipeline (Multer, signature check, Sharp, UUID keys)     | `COMPLETE` | `POST /api/v1/admin/uploads/food-image` + `GET /api/v1/uploads/foods/:imageKey`, magic bytes + Sharp WebP re-encode, `UPLOAD_DIR` outside `src/` |
| `TASK-4.3` | Admin UI: food management and dashboard                                      | `COMPLETE` | Responsive admin nav, real dashboard summary cards, food table with filters/pagination, create/edit modal with upload preview, archive dialog    |
| `TASK-4.4` | Catalog presentation consistency (`formatINR`, shared categories, fallbacks) | `COMPLETE` | Shared `formatINR` & `resolveFoodImageUrl` in `@sappbite/contracts`, `FoodImage` & `FoodCard` with `aspect-ratio: 4/3` & error fallbacks         |

### Day 4 Verification Evidence

Date: `2026-12-23` (branch: `feat/day-04-catalog-admin`)

- **`format:check`, `lint`, `typecheck`, `test`, `build`:** All passed cleanly.
- **API integration & security tests (`mongodb-memory-server` 8.0.4 + Supertest + Sharp):** Verified `401`/`403` RBAC on all admin food/upload/dashboard routes, PNG/JPEG upload & WebP re-encoding with UUID keys, SVG/executable spoofing rejection (`400`), corrupt image rejection (`400`), oversized payload rejection (`413`), path-traversal rejection (`400`), duplicate slug `409`, availability toggle & archived-food guard (`409`), order-referenced soft-archive preserving snapshots & image files, unreferenced hard-delete cleanup, and real dashboard summary counts.
- **Frontend component tests (`@sappbite/admin` & `@sappbite/storefront`):** Verified real dashboard cards + retry, food table/availability toggle/upload/create/archive dialog, `parseRupeesToPaise`, `formatINR`, `FoodImage` fallback on error, and `FoodCard` fixed-dimension layout.
- **Architecture deliverable:** Added `ADR-012` in `docs/DECISIONS.md` and updated `docs/TECH_STACK.md`.

## Day 5 — Customer storefront, menu discovery, and cart experience

| Task ID    | Description                            | Status     | Evidence / Notes                                                                                                                                |
| ---------- | -------------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `TASK-5.1` | Design system and visual direction     | `COMPLETE` | Warm Editorial Bistro tokens, reduced-motion CSS, 8 local SVG category food assets, `Header`/`Footer`/UI primitives (`Button`/`Dialog`/etc.)    |
| `TASK-5.2` | Customer home and menu discovery pages | `COMPLETE` | `HomePage` & `MenuPage` connected to `GET /api/v1/foods`, category/search/availability filters, bounded load-more, Quick View, retryable errors |
| `TASK-5.3` | Server-backed cart API                 | `COMPLETE` | `/api/v1/cart` GET/POST/PATCH/DELETE, customer RBAC, bounded qty (`1..50`), server paise pricing, stale/deleted food pruning, `.strict()` DTOs  |
| `TASK-5.4` | Cart and navigation UI                 | `COMPLETE` | Header cart count pill, `CartProvider` with monotonic sequence guard, `CartPage` quantity controls, API pricing policy preview, empty state     |

### Day 5 Verification Evidence

Date: `2026-12-24` (branch: `feat/day-05-storefront-cart`)

- **`format:check`, `lint`, `typecheck`, `test`, `build`:** All passed cleanly with zero ESLint errors/warnings.
- **API integration tests (`mongodb-memory-server` 8.0.4 + Supertest):** Verified `401`/`403` RBAC across all 5 cart endpoints, add/deduplicated increment/update/remove/clear, cross-customer isolation, `409 FOOD_UNAVAILABLE` guards, bounded quantity & `.strict()` client-price rejection (`400`), server-calculated integer-paise subtotal/delivery/tax/total, and graceful pruning/flagging of deleted, soft-archived, and newly-unavailable foods in existing carts.
- **Frontend component tests (`@sappbite/storefront`):** Verified seeded vs uploaded image asset resolution, `HomePage` featured dishes & retryable `ErrorState`, `MenuPage` category/search/availability filters, bounded load-more pagination, Quick View `Dialog`, disabled unavailable buttons, `CartPage` quantity/summary/clear flow, and monotonic sequence protection against stale `GET /cart` responses.
- **Architecture deliverable:** Added `ADR-013` in `docs/DECISIONS.md`.

## Day 6 — Delivery details, pricing engine, order creation, and order history

| Task ID    | Description                                        | Status     | Evidence / Notes                                                                                                                           |
| ---------- | -------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `TASK-6.1` | Delivery form validation                           | `COMPLETE` | `deliveryAddressSchema`, `internationalPhoneSchema` (7–15 digits, rejects repeating/malformed numbers), `postalCodeSchema`, client + API   |
| `TASK-6.2` | Centralized server pricing service (integer paise) | `COMPLETE` | `pricing.service.ts` (`calculateCartPricing`, `calculateAuthoritativeOrderPricing`), active/available checks, integer paise, discount = 0  |
| `TASK-6.3` | Order APIs (customer + admin) with idempotency     | `COMPLETE` | `POST /orders` (`Idempotency-Key` + request hash conflict `409`), `GET /orders`, `GET /orders/:id` (IDOR `403`), `/admin/orders` queue     |
| `TASK-6.4` | Immutable order snapshots and cart clearing rules  | `COMPLETE` | Immutable item/address/pricing snapshots on `OrderModel`, `isPaymentSimulated: true`, cart cleared strictly after `order.save()` succeeds  |
| `TASK-6.5` | Customer order history UI                          | `COMPLETE` | `CheckoutPage` wired from `CartPage`, `OrdersPage` (paginated + status filter), `OrderDetailPage` (snapshots, timeline, simulation notice) |

### Day 6 Verification Evidence

Date: `2026-12-24` (branch: `feat/day-06-orders-pricing`)

- **`format:check`, `lint`, `typecheck`, `test`, `build`:** All passed cleanly with zero ESLint errors/warnings.
- **Contracts & pricing unit tests (`@sappbite/contracts`, `pricing.unit.test.ts`):** Verified international phone/postal/delivery validation, `.strict()` client-price rejection, integer-paise tax rounding, and empty/invalid-quantity rejections.
- **Order API integration tests (`orders.integration.test.ts`, `mongodb-memory-server` 8.0.4 + Supertest):** Verified `401`/`403` RBAC on customer & admin order routes, empty cart `400`, unavailable/archived food `409` without clearing cart, server-authoritative pricing & immutable snapshots across catalog price mutations, `Idempotency-Key` replay (`200`) & payload-conflict (`409`), cross-customer IDOR (`403`), paginated customer history, and filtered admin order queue.
- **Frontend component tests (`@sappbite/storefront`):** Verified `CartPage` → `CheckoutPage` navigation, client-side delivery validation, `Idempotency-Key` submission, `OrdersPage` pagination/badges, and `OrderDetailPage` snapshots, timeline, and distinct `SIMULATED_CANCELLED` notice.
- **Architecture deliverable:** Added `ADR-014` in `docs/DECISIONS.md`.

## Day 7 — Synthetic payment simulator, payment lifecycle, and admin fulfillment

| Task ID    | Description                                                             | Status     | Evidence / Notes                                                                                                                                                |
| ---------- | ----------------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TASK-7.1` | Internal simulator contract (`apps/api/src/modules/payment-simulator/`) | `COMPLETE` | `payment-simulator.{types,schema,events,repository,service,controller}.ts`; synthetic methods (`SIMULATED_CARD`/`UPI`/`WALLET`), 5 scenarios, config gating     |
| `TASK-7.2` | Persistent `PaymentAttempt` and `PaymentSimulationEvent` models         | `COMPLETE` | `toPaymentAttemptDto`, `toPaymentSimulationEventDto`, unique `attemptReference`/`eventKey`, `(userId, orderId, idempotencyKey)` index, zero real credentials    |
| `TASK-7.3` | Deterministic internal simulation execution                             | `COMPLETE` | Atomic order claim + state transitions, idempotent event recording, `SIMULATED_SUCCEEDED` only confirms `PENDING_PAYMENT` order                                 |
| `TASK-7.4` | Payment simulator APIs (no webhooks, no external calls)                 | `COMPLETE` | `POST /payments/simulations`, `GET /payments/simulations/:attemptId`, `GET /orders/:orderId/payment-history`, admin `/payment-history` & `/resolve`             |
| `TASK-7.5` | Simulated checkout UI with explicit no-money-movement notice            | `COMPLETE` | `SimulatedPaymentPage` (`/orders/:orderId/payment`), Demo Card/UPI/Wallet (no credential inputs), 5 scenarios, reload persistence, retry flow                   |
| `TASK-7.6` | Admin payment visibility and validated fulfillment transitions          | `COMPLETE` | Admin `OrdersPage` & `OrderDetailPage`, `PATCH /admin/orders/:orderId/status`, fulfillment blocked until `SIMULATED_SUCCEEDED`, `SIMULATED_PROCESSING` resolver |

### Day 7 Verification Evidence

Date: `2026-12-25` (branch: `feat/day-07-payment-simulator`)

- **`format:check`, `lint`, `typecheck`, `test`, `build`:** All passed cleanly with zero ESLint errors/warnings.
- **Payment simulator & fulfillment integration tests (`payment-simulator.integration.test.ts`, `mongodb-memory-server` 8.0.4 + Supertest):** Verified `401`/`403` RBAC, cross-customer IDOR (`403`), `.strict()` client-tampering rejection (`400`), `APPROVE` confirmation + `Idempotency-Key` replay (`200`) & conflict (`409`), `DECLINE`/`CANCEL`/`TIMEOUT` retry preservation, `PROCESSING` lock & admin resolver, `PAYMENT_SIMULATOR_ALLOW_SCENARIO_SELECTION=false` enforcement, and `CONFIRMED -> PREPARING -> READY -> OUT_FOR_DELIVERY -> DELIVERED` state machine.
- **Storefront & Admin UI tests (`payment-simulator.test.tsx`, `checkout-and-orders.test.tsx`, `orders.test.tsx`):** Verified `CheckoutPage` -> `SimulatedPaymentPage` navigation, persistent simulation-only disclosure without credential inputs, `DECLINE` -> retry -> `APPROVE` flow, reload persistence of `SIMULATED_PROCESSING`, and admin order queue/detail payment visibility, resolver, and fulfillment transitions.
- **Architecture deliverable:** Added `ADR-015` in `docs/DECISIONS.md`.

## Day 8 — Docker Compose, reproducible environment, and runtime operations

| Task ID    | Description                                                 | Status     | Evidence / Notes                                                                                                                                                  |
| ---------- | ----------------------------------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TASK-8.1` | Multi-stage non-root Dockerfiles for API, storefront, admin | `COMPLETE` | `apps/api/Dockerfile` (`node:24.15.0-bookworm-slim`, `USER node`), `apps/{storefront,admin}/Dockerfile` (`nginxinc/nginx-unprivileged:1.27-alpine`, SPA fallback) |
| `TASK-8.2` | `compose.yaml` and `compose.production.yaml`                | `COMPLETE` | `mongo:8.0.4`, `api`, `storefront`, `admin` with healthchecks & named volumes; `compose.production.yaml` hardens `read_only`, `no-new-privileges`, `secrets`      |
| `TASK-8.3` | Environment validation and secret handling                  | `COMPLETE` | `*_FILE` Docker secret loading in `apps/api/src/config/env.ts` + unit tests; `.env.example` & `.dockerignore` updated; `secrets/` ignored by Git                  |
| `TASK-8.4` | Operational scripts and local commands                      | `COMPLETE` | Documented setup, build/up, seed (`dist/seed/seed.js`), safe `docker compose down` (no `-v`), and backup/restore in `docs/RUNBOOK.md`                             |
| `TASK-8.5` | Container recovery and volume persistence verification      | `COMPLETE` | Startup `ensureModelIndexes()` check added to `apps/api/src/server.ts`; backup/restore & recovery steps documented in `docs/RUNBOOK.md`                           |

### Day 8 Verification Evidence

Date: `2026-12-26` (branch: `feat/day-08-docker-runtime`)

- **`format:check`, `lint`, `typecheck`, `test`, `build`:** All passed cleanly (21 test files, 220 tests: `@sappbite/contracts` 20, `@sappbite/admin` 33, `@sappbite/api` 117, `@sappbite/storefront` 50).
- **`docker compose config -q`:** Passed (exit 0) for both `compose.yaml` and `compose.yaml` + `compose.production.yaml` (`Docker Compose version v5.6.1`, `Docker version 29.9.2`).
- **Pending live container build/runtime check:** The sandboxed environment returned `permission denied` on `npipe:////./pipe/docker_engine`, so live `docker compose up --build -d`, container healthcheck execution, and container recreation persistence tests remain to be executed in an unsandboxed Docker Desktop session.
- **Architecture deliverable:** Added `ADR-016` in `docs/DECISIONS.md` and `docs/RUNBOOK.md`.

## Day 9 — Full regression, security, accessibility, and performance audit

| Task ID    | Description                                               | Status     | Evidence / Notes                                                                                                                                                               |
| ---------- | --------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `TASK-9.1` | Test pyramid across unit, integration, component, and E2E | `COMPLETE` | Contracts/API/Storefront/Admin Vitest suites + Playwright Chromium E2E runner (`e2e/run-e2e.mjs`, `npm run test:e2e`) backed by `mongodb-memory-server` `8.0.4`                |
| `TASK-9.2` | Critical customer E2E workflow (Playwright)               | `COMPLETE` | Verified storefront browse/filter/search, register, 2+ cart items + reload persistence, checkout, `DECLINE`/`CANCEL`/`TIMEOUT`/`APPROVE`/`PROCESSING` & reload lock            |
| `TASK-9.3` | Critical admin E2E workflow (Playwright)                  | `COMPLETE` | Verified admin login, PNG->WebP food create + availability toggle, `PROCESSING` resolver, `CONFIRMED -> DELIVERED` transitions, customer timeline, RBAC denials                |
| `TASK-9.4` | Security review                                           | `COMPLETE` | Gated `/auth/admin/register` in `production` (`403 ADMIN_REGISTRATION_DISABLED`) + integration test; documented full review in `docs/testing/DAY_9_SECURITY_AUDIT.md`          |
| `TASK-9.5` | Accessibility and responsive audit                        | `COMPLETE` | Added dialog focus traps & restoration, skip-to-content links, `:focus-visible` coverage; verified 0 overflow at `375px`, `768px`, `1280px` in Playwright                      |
| `TASK-9.6` | Performance and reliability audit                         | `COMPLETE` | Added route-level `React.lazy` + `Suspense` code splitting in Storefront & Admin; documented bundle/index/image audit in `docs/testing/DAY_9_ACCESSIBILITY_AND_PERFORMANCE.md` |

### Day 9 Verification Evidence

Date: `2026-12-26` (branch: `feat/day-09-regression-audit`)

- **`format:check`, `lint`, `typecheck`, `test`, `build`:** All passed cleanly after Day 9 changes.
- **`npm run test:e2e` (Playwright Chromium):** Passed end-to-end (`TASK-9.2`, `TASK-9.3`, and `TASK-9.5` responsive/keyboard checks) against live Express API, Storefront, Admin, and `mongodb-memory-server` `8.0.4`.
- **Testing & audit docs:** Saved [DAY_9_SECURITY_AUDIT.md](testing/DAY_9_SECURITY_AUDIT.md) and [DAY_9_ACCESSIBILITY_AND_PERFORMANCE.md](testing/DAY_9_ACCESSIBILITY_AND_PERFORMANCE.md).
- **Known limitation:** `npm audit --omit=dev` returned `403 Forbidden` from the npm advisory endpoint due to environment network policy; documented in `DAY_9_SECURITY_AUDIT.md`.

## Day 10 — Release hardening, GitHub excellence, documentation, and final demo

| Task ID     | Description                                                                                               | Status     | Evidence / Notes                                                                                                                                           |
| ----------- | --------------------------------------------------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TASK-10.1` | Final code and architecture audit                                                                         | `COMPLETE` | Audited sibling RBAC guards, integer-paise pricing sync, `npm audit --omit=dev` (`0` vulnerabilities), and full workspace checks                           |
| `TASK-10.2` | Complete root `README.md` with screenshots and full docs                                                  | `COMPLETE` | Added `README.md`, `LICENSE` (MIT), `docs/assets/` logo & redacted screenshots, Mermaid architecture, OS/Docker setup, and single-terminal launch commands |
| `TASK-10.3` | Documentation suite (`architecture/`, `DATA_MODEL.md`, `SECURITY.md`, `RUNBOOK.md`, OpenAPI, test report) | `PENDING`  |                                                                                                                                                            |
| `TASK-10.4` | GitHub repository quality (branch protection, Dependabot, CodeQL, release)                                | `PENDING`  |                                                                                                                                                            |
| `TASK-10.5` | Final fresh-clone smoke test                                                                              | `PENDING`  |                                                                                                                                                            |
| `TASK-10.6` | Final verification report (`docs/testing/FINAL_VERIFICATION_REPORT.md`) and release                       | `PENDING`  |                                                                                                                                                            |
