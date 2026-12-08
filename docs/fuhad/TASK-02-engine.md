# TASK-02: The offline engine

**For:** Fuhad · **Branch:** `fuhad/task-02-engine` · **Days:** Wed 9 – Thu 10 · **Depends on:** TASK-01 · **Unblocks:** David TASK-04, Fuhad TASK-03

## Read first

- [OFFLINE_PROTOCOL.md](../OFFLINE_PROTOCOL.md), all of it. It is the spec. Follow the message layouts exactly.
- [AGENTS.md](../../AGENTS.md) rule 6: the engine is pure.

## Goal

`packages/engine` implements every function in OFFLINE_PROTOCOL.md §9, with tests that prove the happy path and every failure code.

## Build

```
packages/engine/src/
  keys.ts         generateKeyPair, toHex, fromHex (@noble/curves/ed25519)
  codec.ts        encode/decode: CBOR array ⇄ "KOBO1." + base64url (cbor-x)
  allowance.ts    signAllowance, decodeAllowance
  request.ts      createRequest, decodeRequest
  payment.ts      createPaymentToken, PayerState
  verify.ts       verifyPaymentToken, VerifyError codes from §5
  compare.ts      compareTokens
  types.ts
  index.ts        public exports only
  scripts/keygen.ts   prints a new issuer key pair as hex (pnpm --filter @kobo/engine keygen)
packages/engine/test/
  roundtrip.test.ts, verify.test.ts, payer.test.ts, doublespend.test.ts, size.test.ts
```

## Steps

1. Codec first: encode a CBOR array, prefix `KOBO1.`, base64url; decode rejects anything else with `malformed`.
2. Allowance: sign the CBOR bytes of `body`, output `[body, sig]`.
3. Request and payment token per §3.2 and §3.3.
4. `createPaymentToken` enforces every rule in §4 and returns the **new state** (never mutates input).
5. `verifyPaymentToken` runs the checks in the order of the §5 table and returns the first failing code. Server-side callers pass `{ skipRequestCheck: true, skipSeenCheck: true }`.
6. `compareTokens` returns `"same"` for identical text and `"double_spend"` for different tokens with the same `(allowanceId, seq)`. Throw if the pair isn't the same `(allowanceId, seq)`.
7. Size test: a realistic token (40-char vendor name) is under 400 characters.

## Done when

- [ ] Every function in OFFLINE_PROTOCOL.md §9 exists with the given signature
- [ ] A test for each failure code in §5 (8 codes)
- [ ] A test that two payments in a row get `seq` 1 and 2 and cumulative adds up
- [ ] A test that paying the same `requestId` twice is refused
- [ ] A test that a token tampered by one byte fails `bad_token_signature`
- [ ] A test that a double spend is detected by `compareTokens`
- [ ] The engine has no imports from `node:*`, `fetch`, `window` or `Date.now()` (grep in CI)
- [ ] `pnpm --filter @kobo/engine test` passes; coverage > 90%

## Don't

- Don't use JSON for signed bytes. CBOR arrays only, so the bytes never change.
- Don't read the clock inside the engine. `now` is always a parameter.
