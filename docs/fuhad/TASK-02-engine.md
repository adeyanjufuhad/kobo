# TASK-02: The offline engine

**Owner:** Fuhad · **Branch:** `fuhad/task-02-engine` · **PR title:** `TASK-02: Offline engine`
**Size:** L (1.5 days) · **Starts after:** Fuhad TASK-01 · **Runs in parallel with:** David TASK-01/02, Habeeb TASK-01/02
**Unblocks:** Fuhad TASK-03 (pay and receive), David TASK-04 (settlement)

## 0. Read this first

1. [OFFLINE_PROTOCOL.md](../OFFLINE_PROTOCOL.md), every line. It is the spec; follow the layouts byte for byte.
2. [RULES.md](../../RULES.md) ENG-1 to ENG-5, MONEY-6.
3. [TESTING.md](../TESTING.md) §1 and §3 (engine fixtures).

## The idea in one paragraph

`@kobo/engine` is a small pure TypeScript library that makes and checks the three Kobo messages: the issuer-signed allowance, the vendor's request, and the device-signed payment token. The phone uses it to pay and to accept payments with no network; the server uses the same code to settle. Because both sides run the same bytes through the same functions, they can never disagree. It must be pure (no clock, no network, no storage) so it behaves the same in a browser, in Node and in tests.

## 1. Files you own (and the only files you change)

```
packages/engine/
  package.json                 add scripts: test, keygen, vectors
  src/constants.ts             every constant from OFFLINE_PROTOCOL.md §2
  src/types.ts                 Allowance, Request, PaymentToken, PayerState, Payment, VerifyContext, PayError, VerifyError
  src/bytes.ts                 toHex, fromHex, base64url encode/decode (no Buffer), concat
  src/codec.ts                 encodeMessage(array) → "KOBO1.…", decodeMessage(text) → unknown[]; EngineError
  src/keys.ts                  generateKeyPair, publicKeyFromPrivate
  src/allowance.ts             signAllowance, decodeAllowance
  src/request.ts               createRequest, decodeRequest
  src/payment.ts               newPayerState, createPaymentToken
  src/verify.ts                verifyPaymentToken
  src/compare.ts               compareTokens, tokenKey
  src/index.ts                 public exports exactly as OFFLINE_PROTOCOL.md §11
  scripts/keygen.ts            prints { privateKey, publicKey } as hex
  scripts/vectors.ts           writes test/vectors.json from fixed inputs
  test/*.test.ts, test/vectors.json
```

## 2. Setup

```bash
git switch main && git pull && pnpm install
git switch -c fuhad/task-02-engine
pnpm --filter @kobo/engine add @noble/curves cbor-x
```

## 3. Bytes and codec

1. `bytes.ts`: hex and base64url (RFC 4648 §5, no padding) by hand or with `@noble/hashes/utils`; no `Buffer` (ENG-1).
2. `codec.ts`: one shared encoder `new Encoder({ useRecords: false, tagUint8Array: false, mapsAsObjects: false })` (confirm option names in the installed version). `encodeMessage(arr)` = `PREFIX + b64url(encoder.encode(arr))`. `decodeMessage(text)` checks the prefix, decodes, and asserts the result is an array whose first element is `PROTOCOL_VERSION`; anything else throws `new EngineError("malformed")`.
3. Test: encoding `[1, "A", new Uint8Array([0xde, 0xad])]` gives the hex `8301614142dead` (array of 3, int 1, text "A", bytes). If the bytes differ, fix the encoder options before going on.

**Check:** codec tests pass.

## 4. Messages

Implement each exactly as OFFLINE_PROTOCOL.md §5:

| Function | Notes |
|---|---|
| `signAllowance(input, issuerPrivateKey)` | validates input (amount ≤ `MAX_ALLOWANCE_KOBO`, `maxPayment ≤ MAX_PAYMENT_KOBO`, ids are right length); body array; `sig = ed25519.sign(cbor(body), key)`; returns `encodeMessage([body, sig])` |
| `decodeAllowance(text)` | shape and types only, no signature check (that's verify's job); returns typed `Allowance` with `raw` bytes kept for re-verification |
| `createRequest(input)` | trims vendor name to `MAX_VENDOR_NAME`; amount within min/max |
| `decodeRequest(text)` | |
| `newPayerState(allowanceText)` | `nextSeq: 1`, `cumulativeKobo: 0`, empty arrays, `closed: false` |
| `createPaymentToken(state, requestText, devicePrivateKey, now)` | every check in §6 in that order; returns a **new** state object (use structured copies; never mutate); token body embeds the allowance as its decoded array (not as text) |
| `verifyPaymentToken(token, ctx)` | the 11 checks in §7 in order; skip the ones marked "–" for `mode: "server"`; returns first failure |
| `compareTokens(a, b)` | throws if `tokenKey(a)` ≠ `tokenKey(b)`; `"same"` if texts are equal else `"double_spend"` |
| `tokenKey(token)` | decodes without verifying; `{ allowanceId: hex, seq }` |

Type errors and unexpected throws inside verify are caught and returned as `malformed`; verify never throws.

**Check:** a happy-path test makes an allowance, a request, a token, and verifies it in both modes.

## 5. Scripts

- `keygen`: `tsx scripts/keygen.ts` prints a fresh pair; uses `crypto.getRandomValues` in the script (allowed: scripts aren't `src`).
- `vectors`: builds the fixed set (issuer key `0x01`×32, device key `0x02`×32, allowanceId `0x11`×16, requestIds `0x21`×8 and `0x22`×8, `issuedAt 1_765_000_000`, vendor `"Mama Tolu"` ₦800 then ₦500, and a double-spend pair with seq 1 for two vendors) and writes `test/vectors.json` with inputs and expected texts.

## 6. Tests (all in `packages/engine/test/`)

| File | Covers |
|---|---|
| `codec.test.ts` | known hex; wrong prefix, bad base64url, CBOR map instead of array, version 2 → `malformed` |
| `allowance.test.ts` | round trip; amount over max throws; wrong id length throws |
| `payer.test.ts` | each of the 7 `PayError`s; two payments give seq 1, 2 and cumulative adds; input state not mutated (deep-freeze it); same requestId twice refused |
| `verify.test.ts` | each `VerifyError` code (one test per row of §7, including one-byte tamper → `bad_token_signature` and swapped issuer key → `bad_allowance_signature`); server mode skips 4–7 and 11 |
| `compare.test.ts` | same; double spend; different pair throws |
| `vectors.test.ts` | every vector reproduces byte for byte (ENG-5) |
| `size.test.ts` | worst case (40-char vendor name, max amounts, seq 999) token < 400 characters; log the size |

Coverage target: > 90% lines (`vitest --coverage`).

## Done means

- [ ] Every export in OFFLINE_PROTOCOL.md §11 exists with that exact signature
- [ ] All tests above pass; coverage > 90%
- [ ] `test/vectors.json` committed and reviewed by hand
- [ ] `pnpm lint` engine-purity check passes (no clock, network, storage, `Math.random`)
- [ ] Token size printed in the PR description
- [ ] `pnpm check` green; README status + CHANGELOG updated
- [ ] David told it's merged (his TASK-04 imports it)

## Don't

- Don't use JSON or CBOR maps for signed bytes (ENG-3).
- Don't read the clock or randomness inside `src` (ENG-2): `now` and ids are parameters.
- Don't change a message layout without bumping the version (ENG-4).
- Don't add UI or storage code here; that's TASK-03.
