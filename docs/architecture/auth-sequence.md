# SappBite Authentication & Session Sequence

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant Web as Storefront / Admin (React)
  participant API as Express 5 API (/api/v1/auth)
  participant DB as MongoDB (User + Session)

  Note over Web,API: 1. Registration or Login
  User->>Web: Submit credentials (email, password)
  Web->>API: POST /auth/register or /auth/login (credentials: include)
  API->>API: Normalize email + Zod validation + rate limit
  API->>DB: Lookup user / verify Argon2id PHC hash
  DB-->>API: User record (role: customer | admin)
  API->>DB: Insert Session (HMAC-SHA256 refreshTokenHash, expiresAt)
  API-->>Web: 200/201 { user, accessToken (15m HS256) } + Set-Cookie: sappbite_refresh (HttpOnly, SameSite=Lax)
  Web->>Web: Store accessToken in memory only (never localStorage)

  Note over Web,API: 2. Protected API Request
  Web->>API: GET /api/v1/auth/me (Authorization: Bearer accessToken)
  API->>API: Verify HS256 signature, iss, aud, exp, sub, role
  API->>DB: Check user exists and isActive=true
  API-->>Web: 200 { user }

  Note over Web,API: 3. Silent Refresh & Rotation (on reload or 401)
  Web->>API: POST /auth/refresh (credentials: include, HttpOnly cookie)
  API->>DB: Lookup Session by HMAC-SHA256(cookie)
  alt Session already revoked (Reuse Detected)
    API->>DB: Revoke all active sessions for userId
    API-->>Web: 401 SESSION_REVOKED + Clear-Cookie
  else Valid active session
    API->>DB: Create replacement Session + atomically mark old session revoked
    API-->>Web: 200 { user, newAccessToken } + Set-Cookie: rotated sappbite_refresh
  end

  Note over Web,API: 4. Logout
  Web->>API: POST /auth/logout (credentials: include)
  API->>DB: Mark matching active session revokedAt=now
  API-->>Web: 200 { loggedOut: true } + Clear-Cookie
  Web->>Web: Clear in-memory accessToken and user state
```
