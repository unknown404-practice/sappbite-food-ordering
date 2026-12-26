# Architecture Decision Records (ADRs)

## ADR-001: Fully Synthetic Internal Payment Simulator

- **Date:** 2026-12-20
- **Status:** Accepted (Mandatory Owner Override)
- **Context:** The original student guide (`4.SappBite-Student-Project-Guide.pdf`) references Stripe Checkout in INR. The master roadmap (`SappBite_10_Day_Antigravity_Roadmap_Synthetic_Payments.md`) overrides that requirement.
- **Decision:** Implement an entirely internal TypeScript `PaymentSimulator` module (`provider: SAPPBITE_INTERNAL_SIMULATOR`, `isSimulated: true`). Do not install payment SDKs, configure provider credentials, expose webhook routes, or collect card/UPI/bank/wallet credentials. Every payment-related UI and record must display: `SIMULATION ONLY — NO REAL PAYMENT IS PROCESSED AND NO MONEY IS MOVED.`
- **Consequences:** All checkout scenarios (`APPROVE`, `DECLINE`, `CANCEL`, `PROCESSING`, `TIMEOUT`) are deterministic, persisted, and idempotent without external dependencies or money movement.

## ADR-002: npm Workspaces Monorepo Layout

- **Date:** 2026-12-20
- **Status:** Accepted
- **Context:** SappBite comprises three deployable apps (API, storefront, admin) and shared API DTO contracts.
- **Decision:** Use a single npm workspaces monorepo with `apps/api`, `apps/storefront`, `apps/admin`, and `packages/contracts`, managed by one root `package-lock.json` and `save-exact=true`. Avoid creating empty future-day directories on Day 1.
- **Consequences:** Frontends consume only `@sappbite/contracts` (Zod schemas, types, constants), never backend implementation or Mongoose models.

## ADR-003: Runtime, TypeScript, and Tooling Baseline

- **Date:** 2026-12-20
- **Status:** Accepted
- **Context:** Local Node is `v24.15.0` (npm `11.12.1`). Registry `latest` for `typescript` is `7.1.2`, and `@types/node` is `26.6.12`, while `typescript-eslint@8.76.0` requires `typescript >=4.8.4 <6.1.0`.
- **Decision:** Standardize on Node `24.x` (`.nvmrc: 24`), `@types/node@24.19.5`, and `typescript@5.9.3` (with `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `verbatimModuleSyntax`, `isolatedModules`). Pair Express `5.3.0`, React `19.3.1`, Vite `8.4.4`, Zod `4.6.7`, Vitest `5.1.2`, and ESLint `10.17.0` with type-aware linting.
- **Consequences:** Consistent behavior across local dev, CI, and future Docker images without peer dependency overrides or suppressed lint/compiler errors.

## ADR-004: Integer Paise Monetary Policy

- **Date:** 2026-12-20
- **Status:** Accepted
- **Context:** Floating-point arithmetic introduces rounding defects in monetary totals.
- **Decision:** Store and compute all INR monetary values as integer paise on the server. Format as rupees strictly at the UI layer via a shared formatter (added with catalog work on Day 4). Never trust client-supplied prices or totals.
- **Consequences:** Deterministic, exact order and synthetic payment calculations.

## ADR-005: Default Local Development Ports

- **Date:** 2026-12-20
- **Status:** Accepted
- **Context:** The student guide specifies storefront `5174`, admin `5175`, API `4001`, and MongoDB `27017`. Port inspection confirmed no active listeners on those ports.
- **Decision:** Use `4001` (API), `5174` (storefront), `5175` (admin), and `27017` (MongoDB from Day 2). Configure `strictPort: true` on both Vite dev servers so port collisions fail explicitly instead of silently shifting ports.
- **Consequences:** Predictable local URLs and CORS origin configuration across apps, `.env.example`, README, and future Docker Compose.

## ADR-006: Versioned REST Envelope and UTC Timestamps

- **Date:** 2026-12-20
- **Status:** Accepted
- **Context:** Consistent API contracts across storefront and admin simplify validation and error handling.
- **Decision:** Prefix all REST endpoints with `/api/v1`. Return `{ success: true, data, meta: { requestId } }` for success and `{ success: false, error: { code, message, fields? }, meta: { requestId } }` for errors. Echo safe inbound `x-request-id` headers (bounded charset/length) or generate `req_<uuid>`. Use UTC timestamps in storage and ISO-8601 strings (`Z`) in API responses.
- **Consequences:** Standardized client parsing and traceable server errors without leaking stack traces in production.

## ADR-007: ESM Module Strategy and Built Shared Contracts

- **Date:** 2026-12-20
- **Status:** Accepted
- **Context:** Modern Node 24, Vite 8, Vitest 5, and Express 5 support native ESM cleanly.
- **Decision:** Set `"type": "module"` across all workspaces. Compile `packages/contracts` and `apps/api` with `module: "NodeNext"` / `moduleResolution: "NodeNext"`; configure Vite apps with `module: "ESNext"` / `moduleResolution: "Bundler"` and `noEmit: true`. Root `build`, `typecheck`, `test`, and `dev` scripts compile `@sappbite/contracts` first so consumers resolve real declarations and runtime exports.
- **Consequences:** Eliminates CJS/ESM interop hacks and matches production build resolution in tests.

## ADR-008: Local-Only Git Workflow Pending Remote URL

- **Date:** 2026-12-20
- **Status:** Accepted
- **Context:** The project starts in a new directory with no GitHub remote repository URL yet.
- **Decision:** Initialize Git locally on `main`, create baseline commit on `main`, and execute Day 1 work on branch `feat/day-01-foundation` using Conventional Commits. Defer remote push, branch protection, and GitHub-hosted CI execution until the owner supplies the repository URL.
- **Consequences:** Clean PR-ready history without fabricating remote state or GitHub Actions run results.

## ADR-009: Cross-Platform Node CLI Runner for Windows Paths Containing `&`

- **Date:** 2026-12-20
- **Status:** Accepted
- **Context:** The target workspace path (`C:\Users\RANADEEP\Documents\Food Ordering & Management Platform\sappbite`) contains an ampersand (`&`). npm's generated Windows `.bin/*.cmd` shims fail under `cmd.exe` with `'Management' is not recognized as an internal or external command` because `%dp0%` expansion breaks at `&`.
- **Decision:** Add a zero-dependency helper `scripts/bin.mjs` that resolves each package's JS `bin` entrypoint from `node_modules` and invokes it directly with `process.execPath` (no shell, no `.cmd` shim). Update workspace scripts to call `scripts/bin.mjs`. Have `scripts/dev.mjs` spawn `scripts/bin.mjs` directly via `process.execPath` (no `npm_execpath`) with an IPC channel (`sappbite:shutdown`, with `disconnect` handled in `scripts/bin.mjs`) and immediate process-tree termination (`taskkill /T /F` on Windows; `process.kill(-child.pid, signal)` on POSIX with `detached: !isWindows`), falling back to `child.kill(signal)` if tree termination fails.
- **Consequences:** All workspace scripts run reliably in paths containing `&` or spaces on Windows as well as on Linux/macOS CI without changing npm config globally or moving the user's directory.

## ADR-010: Node 24 Native Crypto for Argon2id, HS256 JWT, and Refresh Hashing

- **Date:** 2026-12-22
- **Status:** Accepted
- **Context:** Node.js `v24.15.0` includes native `node:crypto` `argon2` (OpenSSL Argon2id), `createHmac`, `randomBytes`, `randomUUID`, and `timingSafeEqual`, with full `@types/node@24.19.5` definitions.
- **Decision:** Use Node 24's built-in `node:crypto` for Argon2id password hashing (OWASP baseline `m=19456`, `t=2`, `p=1`, 16-byte random salt, PHC string format), HS256 JWT signing/verification (`iss`, `aud`, `iat`, `exp`, `sub`, `role`, `jti`), and HMAC-SHA256 refresh token hashing instead of adding external native/CJS auth packages.
- **Consequences:** Zero native-addon compilation issues on Windows/Linux, smaller supply-chain surface, and full strict TypeScript coverage.

## ADR-011: Short-Lived In-Memory Access JWT and Rotating HttpOnly Refresh Cookie

- **Date:** 2026-12-22
- **Status:** Accepted
- **Context:** Long-lived tokens in `localStorage` are vulnerable to XSS exfiltration; unrotated refresh tokens allow silent session hijacking.
- **Decision:** Issue short-lived (default 15m) HS256 access JWTs kept strictly in React memory on both `apps/storefront` and `apps/admin`, paired with an `HttpOnly`, `SameSite=Lax` (`Secure` in production), path-scoped (`/api/v1/auth`) opaque refresh cookie whose HMAC-SHA256 hash is stored in MongoDB `SessionModel`. Refresh rotates the session atomically and revokes all user sessions if reuse of a revoked token is detected.
- **Consequences:** Page reloads restore sessions cleanly via `POST /api/v1/auth/refresh`, stolen refresh tokens are detected on reuse, and zero auth tokens are persisted in browser storage.

## ADR-012: Secure Image Upload Pipeline, Re-Encoding, and Order Snapshot Preservation

- **Date:** 2026-12-23
- **Status:** Accepted
- **Context:** Admin food management requires uploading dish photos. Trusting client-provided MIME types, extensions, or filenames risks XSS (via SVG/HTML), path traversal, polyglot payloads, and broken historical order snapshots when food items are edited or deleted.
- **Decision:** Buffer single-file uploads in memory via `multer@2.5.0` with strict `MAX_UPLOAD_BYTES` limits, validate file signatures (magic bytes) for JPEG, PNG, and WebP only, decode and re-encode with `sharp@0.35.6` (`limitInputPixels: 25_000_000`, `animated: false`, EXIF stripped, bounded `1200×1200` WebP), write to `UPLOAD_DIR` (outside `src/`) using server-generated `food-<uuid>.webp` keys with path-containment checks, and serve via `GET /api/v1/uploads/foods/:imageKey` with `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, and `Cross-Origin-Resource-Policy: cross-origin`. Deleting or updating a food item never removes an image referenced by `OrderModel` snapshots, and foods referenced by orders are soft-archived (`isActive: false`, `isAvailable: false`) instead of hard-deleted.
- **Consequences:** Spoofed SVGs/executables and oversized/traversal requests are rejected deterministically, and historical order snapshots remain intact across catalog edits.

## ADR-013: Storefront Design System, Local Demo Food Assets, and Server-Calculated Cart Pricing

- **Date:** 2026-12-24
- **Status:** Accepted
- **Context:** Day 5 requires a cohesive customer storefront connected to `GET /api/v1/foods` and a server-backed cart (`/api/v1/cart`) that never trusts browser prices or totals, while displaying seeded dishes without broken images.
- **Decision:**
  1. Adopt a single "Warm Editorial Bistro" design system (`#fcfaf6` alabaster background, `#b8421b` terracotta accent, Georgia serif headings, CSS custom properties, `@media (prefers-reduced-motion: reduce)`, and accessible UI primitives in `apps/storefront/src/components/`).
  2. Store 8 lightweight, royalty-free local SVG category illustrations under `apps/storefront/public/assets/foods/` and map extensionless seeded `imageKey`s via `resolveStorefrontFoodImageSrc` while routing uploaded `imageKey`s (with file extensions) to `/api/v1/uploads/foods/:imageKey`.
  3. Compute all cart pricing (`subtotalPaise`, `deliveryFeePaise`, `taxPaise`, `totalPaise`) strictly on the server in integer paise using `DEFAULT_PRICING_POLICY` (`deliveryFeePaise: 4000`, `taxRateBps: 500`), reject client-supplied monetary fields via `.strict()` Zod schemas, enforce customer RBAC + ownership (`req.auth.userId`), and prune deleted/archived items or flag unavailable items gracefully on `GET /api/v1/cart`.
- **Consequences:** Seeded and uploaded dishes render reliably without external network dependencies, cart totals remain tamper-proof, and stale/unavailable catalog changes never crash customer carts.

## ADR-014: Authoritative Order Pricing, Idempotent Creation, and Post-Persistence Cart Clearing

- **Date:** 2026-12-24
- **Status:** Accepted
- **Context:** Day 6 converts a customer's server-backed cart into an immutable `PENDING_PAYMENT` order while protecting against price tampering, duplicate submissions, stale catalog items, and premature cart clearing.
- **Decision:**
  1. Centralize all integer-paise pricing (`calculateCartPricing` and `calculateAuthoritativeOrderPricing`) in `apps/api/src/modules/orders/pricing.service.ts`, shared by both the cart and order modules, rejecting empty carts, invalid quantities, and inactive/unavailable foods before order creation.
  2. Support optional `Idempotency-Key` headers backed by a partial unique index `(userId, idempotencyKey)` and a SHA-256 hash of the normalized delivery address on `OrderModel`. Idempotency is checked before cart-emptiness validation so retries after cart clearing replay the existing order (`200`), while key reuse with a different delivery payload returns `409 IDEMPOTENCY_KEY_CONFLICT`.
  3. Persist immutable item, delivery address, and pricing snapshots (`isPaymentSimulated: true`, `paymentStatus: 'NOT_STARTED'`, `orderStatus: 'PENDING_PAYMENT'`) first, and clear the customer's cart only after `order.save()` succeeds. Orders are never deleted when a simulated payment attempt is cancelled or fails.
- **Consequences:** Client-supplied prices or statuses are rejected at the trust boundary, network retries cannot create duplicate orders, and order history remains historically accurate across future catalog edits.

## ADR-015: Internal Payment Simulator State Machine and Fulfillment Gate

- **Date:** 2026-12-25
- **Status:** Accepted
- **Context:** Day 7 requires a complete, auditable checkout-to-fulfillment workflow using only internal synthetic payments without any external gateway, SDK, webhook, or real payment credentials.
- **Decision:**
  1. Implement `apps/api/src/modules/payment-simulator/` with deterministic scenario transitions (`APPROVE`, `DECLINE`, `CANCEL`, `PROCESSING`, `TIMEOUT`), atomic compare-and-set order claiming, and idempotent `PaymentSimulationEvent` persistence keyed by unique `eventKey`.
  2. Enforce `PAYMENT_SIMULATOR_ALLOW_SCENARIO_SELECTION`: when `false`, reject client-supplied `scenario` values (`403 SCENARIO_SELECTION_DISABLED`) and apply `PAYMENT_SIMULATOR_DEFAULT_SCENARIO`.
  3. Restrict order confirmation (`PENDING_PAYMENT -> CONFIRMED`) exclusively to the simulator service upon `SIMULATED_SUCCEEDED`. Admin fulfillment transitions (`PATCH /api/v1/admin/orders/:orderId/status`) share `getAllowedAdminOrderTransitions` from `@sappbite/contracts` and block fulfillment while `paymentStatus !== 'SIMULATED_SUCCEEDED'`.
  4. Provide an explicit admin-only resolver (`POST /api/v1/admin/payment-simulations/:attemptId/resolve`) solely for attempts in `SIMULATED_PROCESSING`, and place the simulation-only disclosure cleanly inside the dedicated `SimulatedPaymentPage` (`/orders/:orderId/payment`) and admin payment visibility panels.
- **Consequences:** All payment states are server-authoritative, idempotent, and reload-safe across standalone MongoDB and replica sets, with zero external payment calls or credential collection.

## ADR-016: Multi-Stage Non-Root Docker Images, Compose Overrides, and `*_FILE` Secrets

- **Date:** 2026-12-26
- **Status:** Accepted
- **Context:** Day 8 requires reproducible containerized execution across `mongo`, `api`, `storefront`, and `admin` without leaking `.env` secrets, bundling devDependencies, running containers as root, or breaking SPA deep links and persistent uploads/data.
- **Decision:**
  1. Pin base images explicitly (`node:24.15.0-bookworm-slim` for API/build stages to match `.nvmrc` and support `sharp` prebuilt glibc binaries; `nginxinc/nginx-unprivileged:1.27-alpine` for static frontend serving as non-root UID 101 on port `8080`; `mongo:8.0.4` matching the `mongodb-memory-server` test version).
  2. Use multi-stage builds with root `.dockerignore` excluding `.env*`, `secrets/`, `node_modules`, `dist/`, and local `apps/api/uploads/`. Compile `@sappbite/contracts` and `@sappbite/api` (including `dist/seed/*.js`) in the build stage, install `npm ci --omit=dev --ignore-scripts` in a separate `prod-deps` stage, and run the API as `USER node` with a `/api/v1/ready` healthcheck using Node 24 native `fetch`.
  3. Serve built React assets for `storefront` and `admin` via Nginx with `try_files $uri $uri/ /index.html;` SPA fallback, `/healthz` healthcheck, and security headers, mapped to host ports `5174` and `5175`.
  4. Provide `compose.yaml` with named volumes (`sappbite_mongo_data`, `sappbite_uploads`), `service_healthy` dependencies, and `compose.production.yaml` override enabling `read_only: true`, `no-new-privileges:true`, `PAYMENT_SIMULATOR_ALLOW_SCENARIO_SELECTION=false`, and Docker Compose `secrets` (`*_FILE` support in `apps/api/src/config/env.ts`).
  5. Verify required database indexes at API startup via `ensureModelIndexes()` in `apps/api/src/server.ts`.
- **Consequences:** All containers run non-root without build tools or secrets baked into image layers, data and uploads survive container recreation, and `NODE_ENV=production` enforces simulator and secret hardening.
