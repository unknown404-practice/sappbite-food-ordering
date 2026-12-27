# Cloud Deployment Guide (Render + Vercel + MongoDB Atlas)

SappBite deploys cleanly across three managed platforms:

- **MongoDB Atlas** — Managed MongoDB 8.x database with TLS in transit (`mongodb+srv://`) and encryption at rest.
- **Render** — Backend API (`apps/api` via `render.yaml` and `apps/api/Dockerfile`), listening on Render's injected `PORT`.
- **Vercel** — Two separate static SPA projects: **Storefront** (`apps/storefront/vercel.json`) and **Admin Console** (`apps/admin/vercel.json`).

## 1. MongoDB Atlas Setup (Encryption & Access Control)

1. Create a dedicated database user (e.g., `sappbite_prod`) with **Read and write to any database** scoped only to your production database (e.g., `sappbite_prod`), using a strong generated password.
2. In **Network Access**, restrict IP access (add Render's outbound IPs on paid plans, or allow `0.0.0.0/0` only if using Render's dynamic free-tier IPs alongside a strong database password + TLS).
3. Copy the `mongodb+srv://` connection string with the database name and `retryWrites=true&w=majority`, e.g.:
   `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/sappbite_prod?retryWrites=true&w=majority`

## 2. Deploy Backend API on Render

1. In Render, choose **New + -> Blueprint** and connect your GitHub repository (`main` branch). Render automatically detects `render.yaml`.
2. Render generates `JWT_ACCESS_SECRET` and `REFRESH_TOKEN_SECRET` automatically (`generateValue: true`).
3. Fill in the three prompted secret/origin values in Render:
   - `MONGODB_URI`: your MongoDB Atlas `mongodb+srv://` URI.
   - `STOREFRONT_ORIGIN`: temporary placeholder (update immediately after Vercel deploy, e.g. `https://sappbite.vercel.app`).
   - `ADMIN_ORIGIN`: temporary placeholder (update immediately after Vercel deploy, e.g. `https://sappbite-admin.vercel.app`).
4. Note your Render API URL once live, e.g. `https://sappbite-api.onrender.com`.
5. Verify `GET https://sappbite-api.onrender.com/api/v1/ready` returns `200` with `"database": "connected"`.

## 3. Deploy Storefront & Admin on Vercel

Create **two** Vercel projects pointing to the same GitHub repository:

### Project A: SappBite Storefront (`apps/storefront`)

- **Root Directory:** `apps/storefront` (uses `apps/storefront/vercel.json`)
- **Environment Variables (Production & Preview):**
  - `VITE_API_BASE_URL` = `https://sappbite-api.onrender.com/api/v1`
  - `VITE_ADMIN_URL` = `https://sappbite-admin.vercel.app` (your Project B URL)

### Project B: SappBite Admin Console (`apps/admin`)

- **Root Directory:** `apps/admin` (uses `apps/admin/vercel.json`)
- **Environment Variables (Production & Preview):**
  - `VITE_API_BASE_URL` = `https://sappbite-api.onrender.com/api/v1`
  - `VITE_STOREFRONT_URL` = `https://sappbite.vercel.app` (your Project A URL)

_(Note: After deploying Project B and getting its exact URL, update `VITE_ADMIN_URL` on Project A and redeploy Project A so the navbar link points to the exact Admin URL.)_

## 4. Lock Down CORS & Origins on Render

1. Update `STOREFRONT_ORIGIN` and `ADMIN_ORIGIN` on Render to the exact `https://` Vercel URLs (no trailing slash).
2. Confirm `NODE_ENV=production` and `PAYMENT_SIMULATOR_ALLOW_SCENARIO_SELECTION=false` remain set on Render.
3. Wait for Render to redeploy automatically.

## 5. Seed Catalog & Initial Admin User

Run the seed scripts once from a trusted machine or Render Shell against your production `MONGODB_URI`:

```bash
npm run build -w @sappbite/contracts && npm run build -w @sappbite/api
node apps/api/dist/seed/seed.js
SEED_ADMIN_EMAIL="admin@yourdomain.com" SEED_ADMIN_PASSWORD="<strong-password>" node apps/api/dist/seed/seed-admin.js
```

Self-service `/auth/admin/register` is automatically disabled (`403 ADMIN_REGISTRATION_DISABLED`) when `NODE_ENV=production`.

## 6. Security & Encryption Checklist

- **In-Transit Encryption:** Vercel and Render both enforce HTTPS/TLS 1.2+ with HSTS (`Strict-Transport-Security`), and MongoDB Atlas enforces TLS via `mongodb+srv://`.
- **Cross-Site Cookie Hardening:** In `NODE_ENV=production`, refresh cookies are issued with `HttpOnly`, `Secure`, `SameSite=None`, `Partitioned` (CHIPS), and portal-scoped cookie names (`sappbite_refresh` vs `sappbite_admin_refresh`).
- **Proxy Trust & Rate Limiting:** Express enables `trust proxy = 1` in `NODE_ENV=production` so per-IP rate limiters read Render's `X-Forwarded-For` accurately.
- **Browser Headers:** Both `vercel.json` configs enforce `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and `Cross-Origin-Resource-Policy`.
- **Secrets:** Never commit `.env` or secrets to GitHub; store `MONGODB_URI`, `JWT_ACCESS_SECRET`, and `REFRESH_TOKEN_SECRET` strictly in Render's encrypted environment settings.
