# Security Policy & Controls

## Reporting a Vulnerability

Do not open public GitHub issues for security vulnerabilities. Report suspected vulnerabilities privately to **Ranadeep Saha** at [ranadeep2021saha@gmail.com](mailto:ranadeep2021saha@gmail.com) with reproduction steps and impact details.

## Implemented Security Controls

- **Authentication & Session Isolation:**
  - Passwords hashed with Node 24 built-in `node:crypto` Argon2id (`N=2^16`, `r=1`, `p=1`).
  - Short-lived JWT access tokens kept in memory only (`localStorage` is never used for tokens).
  - Rotating opaque `HttpOnly` refresh cookies scoped to `/api/v1/auth` with portal-isolated cookie names (`sappbite_refresh` vs `sappbite_admin_refresh`), `SameSite=Lax` in local dev, and `SameSite=None; Secure; Partitioned` in `NODE_ENV=production`.
  - Refresh/logout CSRF origin validation (`Origin` / `Referer` + `X-SappBite-Portal` verification) and `Clear-Site-Data` on logout.
- **Authorization & Anti-IDOR:**
  - Strict role middleware (`requireRole('customer')` vs `requireRole('admin')`).
  - Every customer order, cart, and payment attempt query is scoped by `req.auth.userId`.
  - Self-service `/auth/admin/register` is disabled (`403 ADMIN_REGISTRATION_DISABLED`) when `NODE_ENV=production` and blocked from the storefront origin.
- **Input, Pricing & File Upload Hardening:**
  - Strict Zod validation (`.strict()` rejects client-supplied `pricePaise`, `orderStatus`, or `paymentStatus`).
  - Server-authoritative integer-paise pricing and `Idempotency-Key` request hashing.
  - Multipart uploads verified by magic bytes (`PNG`, `JPEG`, `WebP`) and re-encoded via `sharp` to UUID-named `.webp` files served with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`.
- **Browser & Transport Defenses:**
  - API uses `helmet()`, `trust proxy = 1` in production, strict `cors` allowlist, and per-route rate limiting.
  - Storefront and Admin enforce `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, and `Strict-Transport-Security` (Vercel).
  - Open-redirect protection on auth redirect state (`redirect.ts`).

## Known Limitations

- **Simulation Boundary:** `SAPPBITE_INTERNAL_SIMULATOR` is an internal state-transition simulator only; it never processes real payments.
- **In-Memory Rate Limiter:** Rate-limit counters are stored in memory per API instance; horizontal multi-instance scaling would require a shared Redis store.
- **Local Upload Disk:** Uploaded food images are written to `UPLOAD_DIR`; production multi-instance deployments should use object storage.
