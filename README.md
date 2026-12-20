# SappBite

Food ordering and management platform built as a TypeScript monorepo with a React customer storefront, a separate React admin console, an Express 5 REST API, MongoDB (starting Day 2), and an internal synthetic INR payment simulator.

> **Payment disclaimer:** **SIMULATION ONLY — NO REAL PAYMENT IS PROCESSED AND NO MONEY IS MOVED.** SappBite uses an internal synthetic payment simulator. It integrates no payment gateway, payment SDK, bank API, or real payment credentials.

## Current status

Day 1 foundation complete (monorepo skeleton, shared contracts, Express 5 health API, storefront shell, admin shell, ESLint/Prettier/TypeScript strict configs, Vitest tests, baseline CI workflow, and roadmap docs). Feature modules (MongoDB models, auth, food catalog, cart, orders, synthetic payment simulator, Docker Compose) follow Days 2–10 in [docs/ROADMAP_EXECUTION.md](docs/ROADMAP_EXECUTION.md).

## Workspace layout

```text
sappbite/
├── apps/
│   ├── api/            # Express 5 REST API (default port 4001)
│   ├── storefront/     # React + Vite customer storefront (default port 5174)
│   └── admin/          # React + Vite admin console (default port 5175)
├── packages/
│   └── contracts/      # Shared Zod schemas, DTO types, and constants
├── docs/
│   ├── ROADMAP_EXECUTION.md
│   ├── TECH_STACK.md
│   └── DECISIONS.md
├── scripts/
│   ├── bin.mjs         # Cross-platform Node CLI runner (safe on Windows paths containing '&')
│   └── dev.mjs         # Runs all three dev servers together
├── .github/
│   ├── ISSUE_TEMPLATE/
│   ├── PULL_REQUEST_TEMPLATE.md
│   └── workflows/ci.yml
└── .env.example
```

## Prerequisites

- Node.js `24.x` (see `.nvmrc`)
- npm `11.x`

## Quick start

```bash
npm ci
cp .env.example .env
npm run build
npm run dev
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

> Note: On Day 1, the API reads runtime variables from the process environment with defaults matching `.env.example` (`NODE_ENV=development`, `API_HOST=127.0.0.1`, `API_PORT=4001`). Full `.env` file loading and Zod configuration validation for MongoDB, auth, CORS, and simulator flags arrive on Day 2 (`TASK-2.1`).

Default local URLs:

- API health endpoint: `http://localhost:4001/api/v1/health`
- Customer storefront: `http://localhost:5174`
- Admin console: `http://localhost:5175`

## Workspace commands

| Command                  | Purpose                                                               |
| ------------------------ | --------------------------------------------------------------------- |
| `npm run dev`            | Build contracts and start API, storefront, and admin dev servers      |
| `npm run dev:api`        | Start only the API dev server on port `4001`                          |
| `npm run dev:storefront` | Start only the storefront dev server on port `5174`                   |
| `npm run dev:admin`      | Start only the admin dev server on port `5175`                        |
| `npm run build`          | Build `@sappbite/contracts`, API, storefront, and admin               |
| `npm run typecheck`      | Build `@sappbite/contracts` declarations and typecheck all workspaces |
| `npm run lint`           | Run type-aware ESLint across the monorepo                             |
| `npm run format`         | Format files with Prettier                                            |
| `npm run format:check`   | Verify Prettier formatting                                            |
| `npm run test`           | Run Vitest suites across all workspaces                               |

## Documentation

- [docs/ROADMAP_EXECUTION.md](docs/ROADMAP_EXECUTION.md) — 10-day task tracker and verification log
- [docs/TECH_STACK.md](docs/TECH_STACK.md) — selected versions and compatibility notes
- [docs/DECISIONS.md](docs/DECISIONS.md) — architecture decision records (ADRs)
