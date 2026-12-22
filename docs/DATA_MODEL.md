# SappBite Data Model

All monetary values are stored as integer **paise** (`INR`). Timestamps use UTC (`createdAt`, `updatedAt`). Secret hashes (`passwordHash`, `refreshTokenHash`) use `select: false` and are stripped in `toJSON` / `toObject`.

## Collections & Key Indexes

| Model                    | Collection                | Key Indexes                                                                                            | Notes                                                                         |
| ------------------------ | ------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| `User`                   | `users`                   | `emailNormalized` (unique), `role`                                                                     | `role` is `customer \| admin`; `passwordHash` excluded from serialization     |
| `Session`                | `sessions`                | `refreshTokenHash` (unique), `expiresAt` (TTL `0`), `{ userId, revokedAt }`                            | Stores hashed refresh tokens only                                             |
| `Food`                   | `foods`                   | `slug` (unique), `category`, `{ isActive, category, isAvailable, name }`                               | `pricePaise` integer `>= 100`; public endpoints require `isActive: true`      |
| `Cart`                   | `carts`                   | `userId` (unique)                                                                                      | One active cart per customer; max 50 items, integer quantities `1..50`        |
| `Order`                  | `orders`                  | `orderNumber` (unique), `userId`, `orderStatus`, `{ userId, createdAt }`, `{ orderStatus, createdAt }` | Immutable item/address/pricing snapshots; `isPaymentSimulated: true`          |
| `PaymentAttempt`         | `paymentattempts`         | `attemptReference` (unique), `{ userId, orderId, idempotencyKey }` (unique), `{ orderId, createdAt }`  | `provider: SAPPBITE_INTERNAL_SIMULATOR`, `isSimulated: true`, `currency: INR` |
| `PaymentSimulationEvent` | `paymentsimulationevents` | `eventKey` (unique), `{ orderId, occurredAt }`, `{ attemptId, occurredAt }`                            | Idempotent internal audit trail for synthetic simulation transitions          |
