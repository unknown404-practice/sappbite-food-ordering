# SappBite Test Report

**Report Date:** `2026-12-27`  
**Branch:** `main`  
**Environment:** Windows 11 (`Node.js v24.x`, `npm 11.x`), `mongodb-memory-server 8.0.4`, Docker Compose (`mongo:8.0.4`, `node:24.15.0-bookworm-slim`, `nginxinc/nginx-unprivileged:1.27-alpine`)

## Test Commands & Results

| Check                        | Command                                | Scope                                                                                           | Result                            |
| :--------------------------- | :------------------------------------- | :---------------------------------------------------------------------------------------------- | :-------------------------------- |
| Formatting                   | `npm run format:check`                 | All workspaces & docs                                                                           | Passed (`0` issues)               |
| Linting                      | `npm run lint`                         | Type-aware ESLint across all workspaces                                                         | Passed (`0` errors, `0` warnings) |
| Typechecking                 | `npm run typecheck`                    | `@sappbite/contracts`, `@sappbite/api`, `@sappbite/storefront`, `@sappbite/admin`               | Passed (`0` errors)               |
| Contracts Unit Suite         | `npm run test -w @sappbite/contracts`  | `1` file, `20` tests (Zod DTOs, enums, `formatINR`)                                             | Passed (`20/20`)                  |
| Admin Unit/UI Suite          | `npm run test -w @sappbite/admin`      | `4` files, `37` tests (auth, foods, orders, open-redirect)                                      | Passed (`37/37`)                  |
| API Unit & Integration Suite | `npm run test -w @sappbite/api`        | `12` files, `124` tests (auth, RBAC, IDOR, foods, cart, orders, simulator, env)                 | Passed (`124/124`)                |
| Storefront Unit/UI Suite     | `npm run test -w @sappbite/storefront` | `6` files, `53` tests (menu, cart, checkout, payment simulator, redirect)                       | Passed (`53/53`)                  |
| Production Builds            | `npm run build`                        | `tsc` + `vite build` for all 4 workspaces                                                       | Passed                            |
| Playwright E2E Suite         | `npm run test:e2e`                     | Chromium end-to-end customer, admin, and responsive flows (`Day 9`)                             | Passed (`0` failures)             |
| Dependency Audit             | `npm audit --omit=dev`                 | Production dependencies                                                                         | `0` vulnerabilities               |
| Live Docker Smoke Test       | `docker compose` + `api` + `mongo`     | Register, 2-item cart, order, `APPROVE` sim, admin fulfillment `DELIVERED`, restart persistence | Passed (`SB-20261227-D391588F`)   |

## Known Gaps & Limitations

- Physical macOS and native Linux hosts were not executed directly in this session (`linux/arm64` was verified via Docker Desktop QEMU).
- `compose.production.yaml` (`read_only: true` + `./secrets/*.txt`) was validated via `docker compose config -q`, while live cloud hosting runs on Render + Vercel + MongoDB Atlas.
- Branch protection rules, secret scanning, and GitHub repository metadata/topics require GitHub Web UI / repository admin configuration (`gh` CLI not installed in this environment).
