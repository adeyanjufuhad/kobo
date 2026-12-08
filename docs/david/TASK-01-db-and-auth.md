# TASK-01: Database, accounts and auth

**For:** David · **Branch:** `david/task-01-db-auth` · **Day:** Wed 9 · **Depends on:** Fuhad TASK-01 (scaffold), Habeeb TASK-01 (Neon branch) · **Unblocks:** everyone's logged-in screens

## Read first

- [ARCHITECTURE.md](../ARCHITECTURE.md) §4 "Accounts" and §5
- [AGENTS.md](../../AGENTS.md) §3

## Goal

Users can register and log in with phone + PIN, register a device key, and the API knows who's calling.

## Build

```
apps/api/src/db/schema.ts            users, devices (Drizzle)
apps/api/src/modules/auth/
  routes.ts      POST /v1/auth/register, POST /v1/auth/login, GET /v1/me, POST /v1/devices
  service.ts     hashPin, verifyPin, issueToken, register, login
  middleware.ts  requireAuth (sets c.var.user), requireRole('vendor'|'admin'), rejectFrozen
apps/api/src/lib/errors.ts           ApiError + error middleware
apps/api/src/routes/issuer-key.ts    GET /v1/issuer-key (public key derived from ISSUER_PRIVATE_KEY)
packages/shared/src/api.ts           zod schemas for these endpoints
apps/api/test/auth.test.ts
```

## Steps

1. `users`: id (uuid), name, phone (unique, normalised to `+234…`), matric (nullable), pin_hash, role (`student`|`vendor`|`admin`), business_name, frozen_at, telegram_chat_id, created_at. `devices`: id, user_id, public_key (unique), created_at.
2. PIN: exactly 4 digits; hash with `argon2id` (or `bcrypt` if argon2 won't build on Vercel). Lock login for 15 minutes after 5 wrong PINs.
3. JWT (HS256, `JWT_SECRET`), 30-day expiry; payload `{ sub, role }`.
4. On register, create the user's `wallet` and `offline_reserved` ledger accounts (empty table rows; David TASK-02 adds the table, so create the `accounts` table here and leave posting logic for TASK-02).
5. `GET /v1/me` returns balances as `0` until TASK-02.

## Done when

- [ ] Register → login → `/v1/me` works with curl
- [ ] Wrong PIN 5 times locks the account for 15 minutes (test)
- [ ] Duplicate phone returns `409 phone_taken`
- [ ] `POST /v1/devices` rejects a key that isn't 32 bytes hex
- [ ] Frozen users get `403 account_frozen` on everything except `/v1/me`
- [ ] Schemas exported from `@kobo/shared` and used by the routes
- [ ] `pnpm typecheck && pnpm test` pass

## Don't

- Don't log PINs, hashes or JWTs.
- Don't add SMS OTP. It costs money and time we don't have.
