# Day 9 Accessibility, Responsive & Performance Audit (`TASK-9.5`, `TASK-9.6`)

**Date:** 2026-12-26  
**Scope:** `@sappbite/storefront`, `@sappbite/admin`, `@sappbite/api`.

## 1. Accessibility & Responsive Audit (`TASK-9.5`)

### Fixes Implemented

1. **Dialog Focus Trap & Focus Restoration:**
   - Updated `apps/storefront/src/components/Dialog.tsx` (used for Quick View) to capture `document.activeElement` on open, move focus inside the dialog, trap `Tab` / `Shift+Tab` within focusable dialog elements, close on `Escape`, and restore focus to the triggering control on close.
   - Updated `apps/admin/src/features/foods/FoodFormModal.tsx` and `apps/admin/src/features/foods/ConfirmArchiveDialog.tsx` with `Tab` / `Shift+Tab` focus trapping and focus restoration on close.
2. **Skip-to-Content Links & Landmarks:**
   - Added `.skip-link` (`Skip to main content`) and `<main id="main-content" tabIndex={-1}>` / `<main id="admin-main-content" tabIndex={-1}>` in `apps/storefront/src/app/App.tsx` and `apps/admin/src/app/App.tsx`.
3. **Complete `:focus-visible` Coverage:**
   - Extended `apps/storefront/src/styles/global.css` `:focus-visible` rules to include `select`, `textarea`, and `[tabindex]`, and added `[tabindex]:focus-visible` to `apps/admin/src/styles/global.css`.

### Checklist

- **Keyboard navigation & visible focus:** Verified via Playwright E2E (`Skip to main content` on `Tab`, `Dialog` `Enter` open -> `Escape` close restores focus to trigger).
- **Semantic headings, labels, buttons, form controls:** Verified across auth, menu, cart, checkout, payment simulator, admin foods, and admin orders.
- **Accessible names for icon-only controls:** Verified (`Close dialog`, `Open navigation menu`/`Close navigation menu`, quantity `Increase quantity`/`Decrease quantity` buttons).
- **Reduced motion:** `@media (prefers-reduced-motion: reduce)` present in both `apps/storefront/src/styles/global.css` and `apps/admin/src/styles/global.css`.
- **Responsive zero-overflow matrix:** Verified via Playwright Chromium at `375x812` (mobile), `768x1024` (tablet), and `1280x800` (desktop) across storefront (`/`, `/menu`, `/cart`, `/orders`) and admin (`/dashboard`, `/foods`, `/orders`) with `scrollWidth <= innerWidth`.

## 2. Performance & Reliability Audit (`TASK-9.6`)

### Route-Level Code Splitting (`React.lazy` + `Suspense`)

Lazy-loaded noncritical/authenticated routes in both portals:

- **Storefront (`apps/storefront/src/app/App.tsx`):**
  - Eager: `HomePage`, `MenuPage` (critical discovery routes)
  - Lazy chunks: `LoginPage`, `RegisterPage`, `CartPage`, `CheckoutPage`, `SimulatedPaymentPage`, `OrdersPage`, `OrderDetailPage`
  - Main JS bundle reduced from **430.41 kB** (gzip `127.25 kB`) to **390.07 kB** (gzip `119.75 kB`), with route chunks between `0.45 kB` and `8.97 kB`.
- **Admin Console (`apps/admin/src/app/App.tsx`):**
  - Eager: `LoginPage`
  - Lazy chunks: `RegisterPage`, `DashboardPage`, `FoodsPage`, `OrdersPage`, `OrderDetailPage`
  - Main JS bundle reduced from **411.82 kB** (gzip `122.56 kB`) to **376.52 kB** (gzip `115.72 kB`), with route chunks between `1.09 kB` and `16.97 kB`.

### Images, Indexes, Pagination & Reliability

- **Images:** `uploads.service.ts` downscales uploaded images to max `1200x1200` WebP (`quality: 85`) with `Cache-Control: public, max-age=31536000, immutable` and `ETag` `304` support; `FoodImage` renders explicit `width`/`height`, `loading="lazy"`, `decoding="async"`, and graceful error fallback.
- **Database indexes:** Verified compound indexes on `FoodModel` (`{ isActive: 1, category: 1, isAvailable: 1, name: 1 }`, `{ isActive: -1, createdAt: -1, _id: -1 }`), `OrderModel` (`{ userId: 1, createdAt: -1 }`, `{ orderStatus: 1, createdAt: -1 }`, partial unique `{ userId: 1, idempotencyKey: 1 }`), and `PaymentAttemptModel`/`SessionModel`.
- **Pagination:** Public foods, admin foods, customer orders, and admin orders are all paginated and bounded (`pageSize <= 50`).
- **Error & slow-network resilience:** `AbortController` cleanup, monotonic request sequence guards (`MenuPage`, `CartContext`), and retryable `ErrorState` components prevent UI freezes.
