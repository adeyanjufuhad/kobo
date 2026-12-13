# TASK-01: Database, accounts and auth

**Owner:** David · **Branch:** `david/task-01-db-and-auth` · **PR title:** `TASK-01: Database and auth`
**Size:** L (1 day) · **Starts after:** Fuhad TASK-01 (scaffold), Habeeb TASK-01 has created the Neon project
**Runs in parallel with:** Fuhad TASK-02, Habeeb TASK-01/02 · **Unblocks:** every API task, Fuhad TASK-03 sign-in

## 0. Read this first

1. [RULES.md](../../RULES.md), especially SEC-1 to SEC-6, ERR-1 to ERR-4, GIT-5.
2. [ARCHITECTURE.md](../ARCHITECTURE.md) §3 (module shape), §4 (internal contracts).
3. [API.md](../API.md) §1, §2 and "Auth and devices".
4. [DATA_MODEL.md](../DATA_MODEL.md) §1 and §6.
5. [SECURITY.md](../SECURITY.md) §2 (T8, T11), §4.
6. [TESTING.md](../TESTING.md) §2 to §4.

## The idea in one paragraph

Everyone needs to know who's calling. This task creates the `users` and `devices` tables, phone-and-PIN sign-in with JWTs, the middlewares every other module uses (`requireAuth`, `requireRole`, `rejectFrozen`), the freeze functions the fraud module calls, device registration for the offline keys, and the public issuer key endpoint. It also sets up the test database helpers everyone's tests use.

## 1. Files you own (and the only files you change)

| Path | What |
|---|---|
| `apps/api/src/modules/auth/schema.ts` | `users`, `devices` exactly as DATA_MODEL.md §1 |
| `apps/api/src/modules/auth/service.ts` | register, login, getUser, freezeUser, unfreezeUser, registerDevice, PIN hashing |
| `apps/api/src/modules/auth/middleware.ts` | `requireAuth`, `requireRole`, `rejectFrozen`, `rateLimit` |
| `apps/api/src/modules/auth/jwt.ts` | sign/verify with `hono/jwt` (HS256, 30 days) |
| `apps/api/src/modules/auth/routes.ts` | endpoints below |
| `apps/api/src/modules/auth/index.ts` | public contract (§4) |
| `apps/api/src/modules/auth/*.test.ts` | tests |
| `apps/api/test/setup.ts`, `test/db.ts`, `test/fixtures.ts` | test DB setup and `withTestTx`, `createUser`, `authHeader` (TESTING.md §2–§3); others add their fixtures later |
| `apps/api/drizzle/0001_*.sql` | generated |
| `packages/shared/src/api.ts` | add auth request/response schemas (add only) |
| one line in `apps/api/src/app.ts` and `src/db/schema.ts` | mount routes, re-export tables |

## 2. Setup

```bash
git switch main && git pull && pnpm install
git switch -c david/task-01-db-and-auth
pnpm --filter api add argon2 uuidv7
pnpm --filter api add -D @types/bcryptjs && pnpm --filter api add bcryptjs   # fallback (SEC-3)
```

`.env`: `DATABASE_URL` (your `dev-david` Neon branch), `TEST_DATABASE_URL` (Docker or `test-david` branch), `JWT_SECRET`, `ISSUER_PRIVATE_KEY`.

## 3. Tables and migration

1. Write `schema.ts` from DATA_MODEL.md §1 (bigint mode number, `timestamptz` with time zone).
2. `pnpm --filter api db:generate` → `0001_auth`. Read the SQL; commit it.
3. `pnpm --filter api db:migrate` on your dev branch.

## 4. Contract (`auth/index.ts`)

```ts
export const requireAuth: MiddlewareHandler;          // sets c.var.user = { id, role, frozen }
export const requireRole: (...roles: Role[]) => MiddlewareHandler;
export const rejectFrozen: MiddlewareHandler;         // 403 account_frozen
export function getUser(id: string, tx?: Tx): Promise<User | null>;
export function freezeUser(id: string, reason: string, tx?: Tx): Promise<void>;   // idempotent
export function unfreezeUser(id: string): Promise<void>;
export function getUserByTelegramChat(chatId: number): Promise<User | null>;
export function setTelegramChat(userId: string, chatId: number | null): Promise<void>;
export function recordSync(userId: string, pendingCount: number | null, tx?: Tx): Promise<void>;
export function getDevice(deviceId: string): Promise<{ id: string; userId: string; publicKey: Uint8Array } | null>;
export function getBankDetails(userId: string): Promise<BankDetails | null>;
export function setBankDetails(userId: string, d: BankDetails): Promise<void>;
```

`c.var.user` type is declared once in `src/lib/hono-env.ts` (create it; tell the others).

## 5. Endpoints

Exactly as API.md "Auth and devices": `POST /v1/auth/register`, `POST /v1/auth/login`, `GET /v1/me`, `POST /v1/devices`, `GET /v1/issuer-key`.

- `GET /v1/me` needs balances from the ledger (TASK-02). Until then return `{ walletKobo: 0, offlineReservedKobo: 0 }` and `openAllowances: []` behind a clearly marked `TODO(TASK-02)`.
- Issuer key: derive the public key from `ISSUER_PRIVATE_KEY` with `@kobo/engine`'s `publicKeyFromPrivate` once at startup.
- PIN rules and phone normalising: API.md register rules; use `normalisePhone` from `@kobo/shared`.
- Login lockout: on wrong PIN increment `failed_pin_count`; at 5 set `pin_locked_until = now + 15 min` and reset the count; a correct PIN resets it. Return tries left in the message.
- Rate limit: in-memory sliding window keyed by IP (+ user when known): auth 10/min, others 120/min.
- Admin users are created only by the seed script (SECURITY.md T11). `role: "admin"` in a register body → `400 invalid_input`.

## 6. Tests

| File | Cases |
|---|---|
| `service.test.ts` | register normalises phone; duplicate phone → `phone_taken`; weak PIN refused; PIN stored hashed (not equal to input, verifies); 5 wrong PINs → locked; correct PIN resets count; freeze is idempotent |
| `routes.test.ts` | register 201 returns token + user without `pin_hash`; login 401 with tries left; `/me` without token → 401; frozen user on a `rejectFrozen` route → 403; student on `requireRole("vendor")` → 403; `POST /devices` same key twice → same id; key of another user → 409; issuer key matches the env private key |
| `jwt.test.ts` | expired token → 401 `unauthenticated`; tampered token → 401 |

## Done means

- [x] Migration `0000_auth` generated and applied
- [x] All five endpoints match API.md, including errors
- [x] Contract in §4 exported from `auth/index.ts`
- [x] Test DB helpers work for others (`withTestTx`, `createUser`, `authHeader`)
- [x] No PIN, JWT or phone number in logs (SEC-2): checked by reading the log output of the tests
- [x] `pnpm check` green; README status + CHANGELOG updated
- [x] Fuhad told the auth endpoints are live on the preview URL (live on production since 13 Dec: login checked against Neon)

## Don't

- Don't store PINs in any reversible form or log them.
- Don't take a user id from the body, query or path (SEC-6).
- Don't build the ledger here; `/me` balances wait for TASK-02.
