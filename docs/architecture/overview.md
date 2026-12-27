# SappBite Architecture Overview

SappBite is a TypeScript monorepo separating the customer storefront, administrative operations console, shared schema contracts, and backend REST API.

## Component & Trust Boundaries

1. **Untrusted Browser Zone (`apps/storefront`, `apps/admin`):**
   - Separate React 19 SPAs built by Vite 8 and served by unprivileged Nginx containers (local/Docker) or Vercel CDN (cloud).
   - Both apps communicate exclusively over JSON/HTTPS with `/api/v1` and never import Mongoose models or server secrets.
   - Cross-portal cookies are isolated (`sappbite_refresh` vs `sappbite_admin_refresh`) and bound to their respective origins.
2. **Shared Contract Boundary (`packages/contracts`):**
   - Zod schemas, TypeScript DTOs, status enums, and `formatINR` integer-paise formatting shared across API and both frontends.
3. **Trusted Server Zone (`apps/api`):**
   - Express 5 API enforcing `helmet`, strict origin `cors`, `X-Request-Id` correlation, rate limiting, Zod validation, Argon2id password hashing, JWT access tokens, rotating `HttpOnly` refresh sessions, and RBAC (`customer` vs `admin`).
   - Server-authoritative integer-paise pricing (`pricing.service.ts`), immutable order snapshots, `Idempotency-Key` deduplication, and `SAPPBITE_INTERNAL_SIMULATOR` (no external payment SDKs or money movement).
   - Sharp WebP re-encoding and magic-byte validation for uploaded dish images stored in `UPLOAD_DIR`.
4. **Persistence Zone (`MongoDB 8.0.4`):**
   - Collections: `users`, `sessions`, `foods`, `carts`, `orders`, `paymentattempts`, `paymentsimulationevents`.

## System Context Diagram

```mermaid
flowchart TB
    Customer["Customer Browser<br/>(Food Console :5174)"]
    Admin["Admin Browser<br/>(Admin Console :5175)"]

    subgraph Edge["Static Edge / Nginx"]
        SF["apps/storefront"]
        AD["apps/admin"]
    end

    subgraph Core["Backend Trust Boundary"]
        API["apps/api (Express 5 :4001)<br/>Auth · RBAC · Pricing · Orders · Simulator · Uploads"]
        CTR["packages/contracts (@sappbite/contracts)"]
    end

    DB[("MongoDB 8.0.4<br/>sappbite_dev")]
    Disk[("UPLOAD_DIR<br/>WebP Assets")]

    Customer -->|"HTTPS / CSP"| SF
    Admin -->|"HTTPS / CSP"| AD
    SF <-->|"JSON + HttpOnly Refresh Cookie"| API
    AD <-->|"JSON + HttpOnly Admin Cookie"| API
    CTR -.->|"Shared Zod Schemas"| SF
    CTR -.->|"Shared Zod Schemas"| AD
    CTR -.->|"Shared Zod Schemas"| API
    API <-->|"Mongoose 9 (TLS in Prod)"| DB
    API <-->|"Read / Write WebP"| Disk
```
