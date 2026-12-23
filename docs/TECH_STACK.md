# SappBite Technology Stack

Selected versions are pinned with `save-exact=true` in `.npmrc` and locked in `package-lock.json`. Registry metadata and peer dependencies were checked on `2026-12-20` before installation.

## Active Day 1 Baseline

| Layer                  | Package / Tool           |           Selected Version | Notes / Compatibility                                                                                                                                                                        |
| ---------------------- | ------------------------ | -------------------------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime                | Node.js                  | `24.15.0` (`.nvmrc`: `24`) | Node 24 LTS; `engines` requires `>=24.0.0 <25.0.0`                                                                                                                                           |
| Package manager        | npm                      |                  `11.12.1` | Single workspace lockfile (`package-lock.json`); `engines` requires `>=11.0.0`                                                                                                               |
| Language               | TypeScript               |                    `5.9.3` | Pinned `<6.1.0` because `typescript-eslint@8.76.0` peer dependency requires `typescript >=4.8.4 <6.1.0`; latest registry `7.1.2` is incompatible with current lint stack                     |
| Node types             | `@types/node`            |                  `24.19.5` | Aligned with Node 24 LTS runtime instead of `@types/node@26.6.12`                                                                                                                            |
| Contracts / Validation | `zod`                    |                    `4.6.7` | Shared API envelopes, health schema, and API env validation                                                                                                                                  |
| API framework          | `express`                |                    `5.3.0` | Express 5 native async error forwarding; paired with `@types/express@5.0.6`                                                                                                                  |
| API dev runner         | `tsx`                    |                  `4.23.16` | Watch mode TypeScript runner for `apps/api`                                                                                                                                                  |
| Frontend library       | `react` / `react-dom`    |                   `19.3.1` | Paired with `@types/react@19.3.4` and `@types/react-dom@19.3.0`                                                                                                                              |
| Frontend routing       | `react-router-dom`       |                   `7.18.8` | Separate route foundations in storefront and admin                                                                                                                                           |
| Frontend bundler       | `vite`                   |                    `8.4.4` | Paired with `@vitejs/plugin-react@6.3.1` (peer `vite: ^8.0.0`, Node `^20.19.0 \|\| >=22.12.0`)                                                                                               |
| Unit & API tests       | `vitest`                 |                    `5.1.2` | Compatible with `vite: ^8.0.0` and `@types/node: >=24.0.0`                                                                                                                                   |
| HTTP integration tests | `supertest`              |                    `7.3.2` | Paired with `@types/supertest@7.2.1`                                                                                                                                                         |
| Component tests        | `@testing-library/react` |                   `16.3.3` | With `@testing-library/jest-dom@8.0.0` and `jsdom@31.3.0`                                                                                                                                    |
| Linting                | `eslint`                 |                  `10.17.0` | Flat config with `@eslint/js@10.0.1`, `typescript-eslint@8.76.0`, `eslint-plugin-react-hooks@7.1.1`, `eslint-plugin-react-refresh@0.5.8`, `eslint-config-prettier@10.2.0`, `globals@17.15.0` |
| Formatting             | `prettier`               |                   `3.10.3` | Enforced via `npm run format:check`                                                                                                                                                          |
| Database ODM           | `mongoose`               |                   `9.13.6` | MongoDB 8.x schema validation, index management, and connection lifecycle                                                                                                                    |
| Config loader          | `dotenv`                 |                  `18.0.10` | Loads root `.env` in non-test environments before Zod validation                                                                                                                             |
| Security headers/CORS  | `helmet` / `cors`        |          `9.0.0` / `2.8.6` | Strict API headers and explicit origin allowlist (`@types/cors@2.8.19`)                                                                                                                      |
| Structured logging     | `pino`                   |                   `10.4.0` | JSON logging with request IDs and secret/credential redaction                                                                                                                                |
| DB integration tests   | `mongodb-memory-server`  |                   `12.1.0` | Isolated MongoDB `8.0.4` binary for API integration tests                                                                                                                                    |
| Upload middleware      | `multer`                 |                    `2.5.0` | Memory-buffered `multipart/form-data` parsing with strict file count/size limits (`@types/multer@2.3.0`)                                                                                     |
| Image processing       | `sharp`                  |                   `0.35.6` | Validates decoded image dimensions, strips metadata, resizes, and re-encodes to WebP with pixel limits                                                                                       |

## Planned Later-Day Technologies (Not Installed on Day 1)

| Day   | Layer          | Planned Selection                                                                   | Compatibility Check Status                                                                 |
| ----- | -------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Day 3 | Auth & hashing | Node 24 `node:crypto` (Argon2id + HS256 JWT + HMAC-SHA256) + in-memory rate limiter | Verified on Node `v24.15.0` (`m=19456, t=2, p=1`, ~100ms)                                  |
| Day 4 | Image uploads  | `multer@2.5.0` + magic-byte signature validation + `sharp@0.35.6`                   | Verified on Node `v24.15.0` / Windows; re-encodes JPEG/PNG/WebP to WebP with UUID keys     |
| Day 7 | Payments       | Internal `PaymentSimulator` TypeScript module (`SAPPBITE_INTERNAL_SIMULATOR`)       | No external payment SDK ever permitted                                                     |
| Day 8 | Containers     | Docker `29.9.2` + Docker Compose                                                    | Note: Docker CLI config returned `Access is denied` inside sandbox during Day 1 inspection |
| Day 9 | E2E tests      | Playwright                                                                          | To be added on Day 9                                                                       |

## GitHub Actions Pinned SHAs

Verified via `git ls-remote --tags` and `action.yml` runtime inspection on `2026-12-20`:

| Action               | Tag      | Full Commit SHA                            | Runtime  |
| -------------------- | -------- | ------------------------------------------ | -------- |
| `actions/checkout`   | `v6.1.0` | `d23441a48e516b6c34aea4fa41551a30e30af803` | `node24` |
| `actions/setup-node` | `v6.5.0` | `249970729cb0ef3589644e2896645e5dc5ba9c38` | `node24` |

## Version Policy Notes

- `npm view typescript version` returned `7.1.2` as `latest`, while `typescript-eslint@8.76.0` declares `peerDependencies.typescript: ">=4.8.4 <6.1.0"`. Pinning `typescript@5.9.3` avoids peer conflicts and TS 6/7 deprecation breakage while maintaining full strict type-checking and type-aware linting.
- `@types/node` is pinned to `24.19.5` so types accurately reflect the Node 24 LTS runtime rather than exposing Node 26 APIs.
- No payment-provider packages are installed or permitted anywhere in the dependency tree.
