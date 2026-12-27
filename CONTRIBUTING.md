# Contributing to SappBite

Thank you for contributing to **SappBite**.

## Development Workflow

1. Fork or branch from `main` using a descriptive branch name (`feat/...`, `fix/...`, `docs/...`).
2. Keep shared DTOs and Zod schemas in `packages/contracts` so `@sappbite/api`, `@sappbite/storefront`, and `@sappbite/admin` stay in sync.
3. Never commit `.env` files, real secrets, or generated files under `apps/api/uploads/`.
4. Keep all monetary calculations in integer paise (`formatINR` for display).

## Required Checks Before Opening a PR

Run all workspace quality gates from the repository root:

```bash
npm run format:check
npm run lint
npm run typecheck
npm run test
npm run build
```

Use [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md) when submitting your pull request.
