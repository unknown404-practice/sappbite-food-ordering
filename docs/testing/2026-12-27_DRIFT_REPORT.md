# Documentation & Code Drift Report

**Audit Date:** `2026-12-27`  
**Target Directory:** `docs/`

## docs/architecture/overview.md

No drift detected.

## docs/architecture/auth-sequence.md

- Documents core `/auth/login`, `/auth/refresh`, and `/auth/logout` flow; `/auth/admin/register` (dev/test-only admin self-registration) and `SameSite=None; Secure; Partitioned` production cookie behavior are documented in `docs/SECURITY.md` and `docs/CLOUD_DEPLOYMENT.md` rather than repeated in `auth-sequence.md`.

## docs/DATA_MODEL.md

No drift detected.

## docs/SECURITY.md

No drift detected.

## docs/RUNBOOK.md

No drift detected.

## docs/TECH_STACK.md

- `package.json` `engines.node` was widened to `>=24.0.0 <27.0.0` for Vercel Node 26 build compatibility while `.nvmrc` and Dockerfiles remain pinned to Node `24.15.0` LTS.

## docs/CLOUD_DEPLOYMENT.md

No drift detected.

## docs/api/openapi.yaml

No drift detected.
