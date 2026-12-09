# The offline protocol

**Owner:** Fuhad. **Code:** `packages/engine` (`@kobo/engine`). **Used by:** the web app (Fuhad) and settlement (David).
**Rules:** RULES.md ENG-1 to ENG-5, WEB-5, MONEY-6, MONEY-7.

This is the heart of Kobo. It lets a payer and a vendor complete a payment with **no network on either phone**, and lets the server settle it later without trusting either phone. Read the whole thing before touching the engine, the pay screens or settlement.

---

## 1. The idea in one paragraph

While online, the server gives the payer's phone a signed **allowance**: "this device may spend up to ₦5,000, at most ₦2,000 at a time, until Friday". Offline, the vendor shows a **request** (who to pay and how much). The payer's phone signs a numbered **payment token** that carries the allowance inside it. The vendor's phone checks both signatures using the server's public key, which it already has, so it needs no network. Later, whichever phone gets online first uploads the token and the server moves the money. Cheating offline can't be stopped, but it can always be **proved** afterwards, and the amounts are capped so the damage is small.

## 2. Constants

All in `packages/engine/src/constants.ts`, exported, and used by the server too.

| Name | Value | Meaning |
|---|---|---|
| `PROTOCOL_VERSION` | `1` | First element of every message |
| `PREFIX` | `"KOBO1."` | Text prefix of every encoded message |
| `MAX_ALLOWANCE_KOBO` | `500_000` | ₦5,000 per allowance |
| `MAX_PAYMENT_KOBO` | `200_000` | ₦2,000 per payment |
| `MIN_PAYMENT_KOBO` | `5_000` | ₦50 per payment |
| `ALLOWANCE_TTL_SECONDS` | `259_200` | 72 hours |
| `CLOCK_SLACK_SECONDS` | `86_400` | 24 hours of tolerance for wrong phone clocks |
| `SETTLEMENT_GRACE_SECONDS` | `604_800` | 7 days after expiry for vendors to upload |
| `MAX_VENDOR_NAME` | `40` | Characters |
| `ALLOWANCE_ID_BYTES` | `16` | |
| `REQUEST_ID_BYTES` | `8` | |
| `UUID_BYTES` | `16` | User and vendor ids travel as raw uuid bytes, not 36 characters of text |

## 3. Keys

| Key | Algorithm | Where the private half lives | Where the public half lives | Signs |
|---|---|---|---|---|
| Issuer key | Ed25519 | API env `ISSUER_PRIVATE_KEY` (hex, 32 bytes) | `GET /v1/issuer-key`; built into the web app as `NEXT_PUBLIC_ISSUER_PUBLIC_KEY`; cached by the service worker | Allowances |
| Device key | Ed25519 | The phone's IndexedDB (`kobo` database, `keys` store) | `devices.public_key` via `POST /v1/devices`, and inside each allowance | Payment tokens |

- A device key is made on first login while online, and registered before any allowance can be loaded.
- If IndexedDB is cleared or the app is reinstalled, the device makes a new key and registers it as a new device. Any open allowance on the old device is released by the server after it expires plus the grace period (§9).
- The issuer key never rotates this week. After the hackathon, rotation means: allowances carry a key id, phones cache the last two public keys.

## 4. Encoding

- Every message is a **CBOR array** (positional). Never a map, never JSON (ENG-3).
- Byte fields (`Uint8Array`) must encode as CBOR byte strings (major type 2), not tagged typed arrays. Configure `cbor-x` with `new Encoder({ useRecords: false, tagUint8Array: false })` (check the option names in the installed version) and add a test that compares the bytes with a hand-written expected hex.
- Integers are unsigned CBOR integers. Amounts and times all fit easily.
- **Uuids** (`userId`, `vendorId`) are sent as their 16 raw bytes (`UUID_BYTES`) to keep the token inside one quick QR code. The engine's API still takes and returns the usual lowercase text form (`"0190f5a0-…"`); only the wire bytes differ.
- **One encoding per message.** Decoders accept only canonical CBOR (minimal integers, no trailing bytes, no floats or maps) and canonical base64url, so equal messages always have equal text. Settlement relies on this to tell a duplicate from a double spend.
- **Signatures** are Ed25519 over the exact CBOR bytes of `body`.
- **Text form:** `PREFIX + base64url(cbor(message))`, no padding. This is what goes into a QR code and into API calls.

## 5. The three messages

### 5.1 Allowance (server → payer, online)

```
body = [
  1,                // version
  "A",              // type
  allowanceId,      // bytes(16), random
  userId,           // bytes(16), the payer's uuid
  devicePublicKey,  // bytes(32)
  amountKobo,       // uint, ≤ MAX_ALLOWANCE_KOBO
  maxPaymentKobo,   // uint, ≤ MAX_PAYMENT_KOBO
  issuedAt,         // uint, unix seconds (server clock)
  expiresAt         // uint, issuedAt + ALLOWANCE_TTL_SECONDS
]
allowance = [body, issuerSignature /* bytes(64) */]
```

### 5.2 Request (vendor → payer, offline QR)

```
request = [
  1, "R",
  vendorId,         // bytes(16), vendor's uuid
  vendorName,       // text, ≤ MAX_VENDOR_NAME, shown to the payer
  requestId,        // bytes(8), random
  amountKobo,       // uint, MIN_PAYMENT_KOBO..MAX_PAYMENT_KOBO
  createdAt         // uint, unix seconds (vendor's clock)
]
```

Unsigned. A fake request can only ask a payer to pay someone, and the payer sees the name and amount before confirming. The token binds the vendor id and request id, so the money can only ever go to that vendor.

### 5.3 Payment token (payer → vendor, offline QR)

```
body = [
  1, "P",
  allowance,        // the whole signed allowance from 5.1, as a nested array
  seq,              // uint, 1, 2, 3… per allowance
  amountKobo,       // uint, equals the request amount
  cumulativeKobo,   // uint, total of all payments on this allowance including this one
  vendorId,         // bytes(16), from the request
  requestId,        // bytes(8), from the request
  createdAt         // uint, unix seconds (payer's clock)
]
token = [body, deviceSignature /* bytes(64) */]
```

**Size:** about 274 bytes of CBOR, 372 characters of text in the worst case (40-character vendor name, max amounts, seq 999); a normal token is about 369. That's a byte-mode QR code around version 14 at error correction M, which mid-range phone cameras read in under a second at 20–30cm. `size.test.ts` asserts a worst-case token stays under 400 characters. (With uuids as text it was 428, which is why they travel as bytes.)

## 6. The payer's phone

### State (IndexedDB store `allowances`, one record per allowance)

```ts
type PayerState = {
  allowance: string;           // "KOBO1...." as received
  allowanceId: string;         // hex, for lookups
  amountKobo: number;
  maxPaymentKobo: number;
  expiresAt: number;
  nextSeq: number;             // starts at 1
  cumulativeKobo: number;      // starts at 0
  usedRequestIds: string[];    // hex
  spentLog: string[];          // every token made, in order
  syncedSeqs: number[];        // seqs the server has confirmed
  closed: boolean;
};
```

### `createPaymentToken(state, requestText, devicePrivateKey, now)`

Returns `{ ok: true, token, state }` or `{ ok: false, error }`. Never mutates `state`.

| Check | Error |
|---|---|
| Request decodes and has the right shape | `bad_request` |
| `state.closed` is false | `allowance_closed` |
| `now ≤ expiresAt` | `allowance_expired` |
| `request.amountKobo ≤ maxPaymentKobo` | `over_payment_limit` |
| `request.amountKobo ≥ MIN_PAYMENT_KOBO` | `under_payment_minimum` |
| `cumulativeKobo + amount ≤ amountKobo` | `not_enough_offline_money` |
| `requestId` not in `usedRequestIds` | `already_paid_this_request` |

On success: `seq = nextSeq`, `cumulative = cumulativeKobo + amount`, build and sign the body, and return the new state with `nextSeq + 1`, the new cumulative, the request id added and the token appended to `spentLog`.

### The order in the app (WEB-5)

```
1. user confirms with PIN
2. result = createPaymentToken(...)
3. await store.saveAllowance(result.state)     ← must finish first
4. show result.token as a QR
```

If step 3 fails, show "Couldn't save the payment. Try again." and **don't** show the QR.

## 7. The vendor's phone

### `verifyPaymentToken(tokenText, ctx)`

```ts
type VerifyContext = {
  issuerPublicKey: Uint8Array;
  now: number;
  vendorId?: string;            // required on the vendor's phone
  pendingRequest?: string;      // the request text on screen; required on the vendor's phone
  hasSeen?: (allowanceIdHex: string, seq: number) => boolean;  // vendor's received set
  mode: "vendor" | "server";
};
```

Checks in this order; the first failure is returned:

| # | Check | Code | Vendor | Server |
|---|---|---|---|---|
| 1 | Prefix, base64url, CBOR shape, field types, version 1 | `malformed` | ✓ | ✓ |
| 2 | Issuer signature on the allowance | `bad_allowance_signature` | ✓ | ✓ |
| 3 | Device signature on the token, using the allowance's device key | `bad_token_signature` | ✓ | ✓ |
| 4 | `now ≤ expiresAt + CLOCK_SLACK_SECONDS` | `allowance_expired` | ✓ | – (server uses settlement grace) |
| 5 | `vendorId` matches this vendor | `wrong_vendor` | ✓ | – |
| 6 | `requestId` matches the request on screen | `wrong_request` | ✓ | – |
| 7 | `amountKobo` equals the request amount | `wrong_amount` | ✓ | – |
| 8 | `MIN ≤ amountKobo ≤ maxPaymentKobo` | `over_payment_limit` | ✓ | ✓ |
| 9 | `amountKobo ≤ cumulativeKobo ≤ allowance amount` | `over_allowance` | ✓ | ✓ |
| 10 | `seq ≥ 1` | `malformed` | ✓ | ✓ |
| 11 | `(allowanceId, seq)` not seen on this phone | `already_used` | ✓ | – (server dedupes in the DB) |

On success it returns the decoded payment:

```ts
type Payment = {
  allowanceId: string; seq: number; payerId: string; devicePublicKey: string;
  vendorId: string; requestId: string; amountKobo: number; cumulativeKobo: number;
  createdAt: number; expiresAt: number; token: string;
};
```

### What the vendor app does with it

1. Save the token in the **outbox** (IndexedDB store `outbox`) and the `(allowanceId, seq)` in the **received** set, in one IndexedDB transaction.
2. Show full-screen **Paid ✓ ₦800**, play a short sound, vibrate 200ms.
3. The sync worker uploads the outbox when online.

### Plain-words errors for the vendor

| Code | Message on the vendor's screen |
|---|---|
| `malformed` | "That isn't a Kobo payment code. Ask them to show it again." |
| `bad_allowance_signature`, `bad_token_signature` | "This code isn't genuine. Don't accept it." |
| `allowance_expired` | "Their offline money has expired. They need to go online to renew it." |
| `wrong_vendor` | "This payment is for a different vendor." |
| `wrong_request` | "This code is for a different payment. Ask them to scan your new code." |
| `wrong_amount` | "The amount doesn't match. Ask them to scan your code again." |
| `over_payment_limit`, `over_allowance` | "This payment is over their offline limit." |
| `already_used` | "This code was already used here." |

## 8. Settlement on the server

David's `settleTokens(tokens, uploader)` uses the engine with `mode: "server"`. The full procedure, tables and ledger entries are in [PAYMENTS.md](PAYMENTS.md) §5. In short:

1. Verify each token (checks 1–3, 8–10).
2. The allowance must exist in `allowances`, belong to the payer, have the same device key, and `now ≤ expires_at + SETTLEMENT_GRACE_SECONDS`.
3. Look up `(allowance_id, seq)` in `payment_tokens`:
   - **absent** → insert and post the settlement journal → `settled`
   - **same token text** → `duplicate`
   - **different token text** → `double_spend`
4. Make sure the total settled on the allowance never exceeds its amount. If a token would push it over, it's an `overspend`, handled like a double spend.

`compareTokens(a, b)` in the engine returns `"same"` or `"double_spend"` for two tokens with the same `(allowanceId, seq)`, and throws if they aren't the same pair.

## 9. Closing and expiry

- **Close (payer, online):** `POST /v1/allowances/:id/close` with the whole `spentLog`. The server settles those tokens, marks the allowance closed, and releases `amount − settled` to the wallet. The phone marks it closed and can load a new one.
- **One open allowance per device.** Loading a new one means closing the old one first; the app does both in one tap ("Top up offline money").
- **After close,** any token on that allowance with a `seq` higher than the last one in the closing log is fraud.
- **Expiry without close:** the daily release cron releases what's left 7 days after `expiresAt`, so vendors have a week to upload.

## 10. Threats and answers

| Attack | What stops it or limits it |
|---|---|
| Fake QR code with a made-up allowance | Issuer signature fails (check 2) |
| Editing the amount in a real token | Device signature fails (check 3) |
| Replaying the same token to the same vendor | `already_used` on the vendor; `duplicate` on the server |
| Showing the same token to a second vendor | `wrong_vendor` and `wrong_request` |
| Copying the phone's storage to pay twice with the same `seq` | Can't be stopped offline. Proven at settlement (two signed tokens, same seq), vendors both paid, payer frozen and charged. Capped at ₦2,000 per payment. |
| Modified app that ignores the allowance limit | Proven at settlement (overspend). Same handling. |
| Stolen phone | PIN needed for each payment; allowance at most ₦5,000; user can sign in elsewhere and close it (the server releases nothing until grace ends, but blocks new payments from that device by refusing to settle any `seq` beyond the close). |
| Vendor claims they never got paid | The payer's spent log has the token; either upload settles it. |
| Phone clock set far ahead or back | 24h slack on the phone; the server uses its own clock and the grace window |
| Issuer key leak | Catastrophic: anyone can mint allowances. Key only in the API's env, never logged, never in the web bundle (only the public half is). |

## 11. Engine API (what `packages/engine` exports)

```ts
// constants
export * from "./constants";

// keys and bytes
generateKeyPair(random?: (n: number) => Uint8Array): { privateKey: Uint8Array; publicKey: Uint8Array };
publicKeyFromPrivate(privateKey: Uint8Array): Uint8Array;
toHex(b: Uint8Array): string;
fromHex(s: string): Uint8Array;

// allowance (server)
signAllowance(input: {
  allowanceId: Uint8Array; userId: string; devicePublicKey: Uint8Array;
  amountKobo: number; maxPaymentKobo: number; issuedAt: number; expiresAt: number;
}, issuerPrivateKey: Uint8Array): string;
decodeAllowance(text: string): Allowance;          // throws EngineError("malformed")

// request (vendor)
createRequest(input: { vendorId: string; vendorName: string; amountKobo: number; requestId: Uint8Array; now: number }): string;
decodeRequest(text: string): Request;

// payment (payer)
newPayerState(allowanceText: string): PayerState;
createPaymentToken(state: PayerState, requestText: string, devicePrivateKey: Uint8Array, now: number):
  | { ok: true; token: string; state: PayerState }
  | { ok: false; error: PayError };

// verify (vendor and server)
verifyPaymentToken(token: string, ctx: VerifyContext):
  | { ok: true; payment: Payment }
  | { ok: false; code: VerifyError };

// server helpers
compareTokens(a: string, b: string): "same" | "double_spend";
tokenKey(token: string): { allowanceId: string; seq: number };
```

Errors: decoders, `tokenKey` and `compareTokens` throw `EngineError` with `code: "malformed"` for text that isn't a valid message; `signAllowance`, `createRequest`, `compareTokens` (different pairs) and the key functions throw `code: "invalid_input"` for values the protocol doesn't allow (a non-uuid id, an id of the wrong length, an amount over a cap). `createPaymentToken` and `verifyPaymentToken` never throw for bad messages; they return an error code.

## 12. Test vectors

`packages/engine/test/vectors.json` holds fixed inputs and expected outputs so the browser and the server provably agree (ENG-5):

- Issuer private key = 32 bytes of `0x01`; device private key = 32 bytes of `0x02`.
- One allowance, one request, two payment tokens, one double-spend pair, with fixed ids and times.
- Expected text for each, and the expected verify result.

Ed25519 is deterministic, so the same inputs always give the same text. Generate the file once with `pnpm --filter @kobo/engine vectors`, check it by hand, commit it, and test against it forever after.

## 13. Transport

| Version | How the bytes travel | Status |
|---|---|---|
| v1 | QR on screen and camera, both ways (request, then token) | Build this |
| v1 dev | Copy and paste the text (dev builds only) | Build this, for testing on a laptop |
| v1.1 | One QR only: vendor types the amount, payer types the vendor's 6-digit code | Only if time allows |
| Later | Sound (data over audio), NFC on Android, Bluetooth | Pitch only |
