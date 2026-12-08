# The offline protocol

**Owner:** Fuhad. Code: `packages/engine`. The server side (David) uses the same package to verify.

This is the heart of Kobo. It lets a payer and a vendor complete a payment with **no network on either phone**, and lets the server settle it later without trusting either phone.

## 1. The idea in one paragraph

While online, the server gives the payer's phone a signed **allowance**: "this device may spend up to ₦5,000 until Friday". Offline, the vendor shows a **request** (amount + who to pay). The payer's phone signs a numbered **payment token** that carries the allowance inside it. The vendor's phone checks both signatures with the server's public key, which it already has, so it needs no network. Later, whichever phone gets online first uploads the token and the server moves the money.

## 2. Keys

| Key | Where it lives | Used for |
|---|---|---|
| Issuer key (Ed25519) | Private: API env `ISSUER_PRIVATE_KEY`. Public: `/v1/issuer-key`, also built into the web app as `NEXT_PUBLIC_ISSUER_PUBLIC_KEY` | Signing allowances |
| Device key (Ed25519) | Private: the phone's IndexedDB. Public: registered with `POST /v1/devices` | Signing payment tokens |

A device key is made on first login, while online. If IndexedDB is cleared, the device registers a new key; any open allowance on the old key is closed by the server after it expires.

## 3. The three messages

All messages are **CBOR arrays** (positional, no maps) so the bytes being signed are always the same. Signatures are Ed25519 over the CBOR bytes of the `body`. On the wire, a message is the text `KOBO1.` followed by base64url of the CBOR. That text goes in the QR.

### 3.1 Allowance (server → payer, online)

```
body = [
  1,               // version
  "A",             // type
  allowanceId,     // 16 random bytes
  userId,          // string
  devicePublicKey, // 32 bytes
  amountKobo,      // uint, ≤ 500_000 (₦5,000)
  maxPaymentKobo,  // uint, ≤ 200_000 (₦2,000)
  issuedAt,        // unix seconds
  expiresAt        // unix seconds, issuedAt + 72h
]
allowance = [body, issuerSignature]   // 64 bytes
```

### 3.2 Request (vendor → payer, offline, shown as QR)

```
request = [
  1, "R",
  vendorId,        // string
  vendorName,      // string, max 40 chars, shown to payer
  requestId,       // 8 random bytes
  amountKobo,      // uint
  createdAt        // unix seconds
]
```

Unsigned. The payer only needs to know who to pay and how much; the token binds both.

### 3.3 Payment token (payer → vendor, offline, shown as QR)

```
body = [
  1, "P",
  allowance,       // the whole signed allowance from 3.1
  seq,             // uint, starts at 1, +1 per payment on this allowance
  amountKobo,      // uint, this payment
  cumulativeKobo,  // uint, total of all payments on this allowance including this one
  vendorId,        // from the request
  requestId,       // from the request
  createdAt        // unix seconds
]
token = [body, deviceSignature]
```

A token is about 270 bytes, about 370 characters as base64url, which fits a QR (version 12–14) that any phone camera reads.

## 4. Payer's phone

State in IndexedDB, per allowance: `{ allowance, nextSeq, cumulativeKobo, usedRequestIds[], spentLog: token[] }`.

`createPaymentToken(state, request, devicePrivateKey, now)`:

1. Refuse if the allowance has expired, if `amountKobo > maxPaymentKobo`, if `cumulativeKobo + amountKobo > amountKobo(allowance)`, or if `requestId` is in `usedRequestIds`.
2. Build the token with `seq = nextSeq`, sign it.
3. Return the token **and the new state**. The app must **save the new state before showing the QR**, so a crash can never reuse a `seq`.

The spent log is uploaded at `POST /v1/settlements` whenever the phone is online, and at `POST /v1/allowances/:id/close`.

## 5. Vendor's phone

`verifyPaymentToken(token, { issuerPublicKey, vendorId, pendingRequest, seen, now })` checks, in order, and returns the first failure:

| # | Check | Failure code |
|---|---|---|
| 1 | Text starts with `KOBO1.` and decodes to the right shape | `malformed` |
| 2 | Issuer signature on the allowance is valid | `bad_allowance_signature` |
| 3 | Device signature on the token is valid using the allowance's `devicePublicKey` | `bad_token_signature` |
| 4 | Allowance not expired (allow 24h clock slack) | `allowance_expired` |
| 5 | `vendorId` is this vendor and `requestId` matches the request on screen | `wrong_vendor` / `wrong_request` |
| 6 | `amountKobo` equals the request amount and `≤ maxPaymentKobo` | `wrong_amount` |
| 7 | `amountKobo ≤ cumulativeKobo ≤ allowance amount` | `over_allowance` |
| 8 | This `(allowanceId, seq)` has not been seen on this vendor's phone | `already_used` |

On success the vendor's phone stores the token in its **outbox** (IndexedDB) and shows **Paid ✓** with the amount and the payer's name if known. The outbox uploads to `POST /v1/settlements` when online.

## 6. Server settlement (David uses the engine)

For each token, `settleTokens` does:

1. Run the same checks as §5 except 5 (`requestId`), 8 and the clock check. The allowance must exist in `allowances` with the same `userId` and device key.
2. Look up `(allowanceId, seq)` in `payment_tokens`:
   - **Not there:** insert it, then post the journal: payer `offline_reserved` → vendor `wallet` (minus the 0.5% fee). Status `settled`.
   - **There with the same bytes:** status `duplicate`. Nothing changes. This happens all the time because payer and vendor both upload.
   - **There with different bytes:** **double spend.** Status `double_spend`. See §7.
3. Also check that the total settled for this allowance never exceeds its amount. If it would, that's an overspend: treat it as a double spend.

Settlement must be safe to run twice and in any order.

## 7. Double spending

A cheater can copy their phone's storage and pay two vendors with the same `seq`, or edit the code to ignore the limit. Offline, nobody can stop that in the moment. What we do instead:

1. **Detect it for certain.** Two different tokens with the same `(allowanceId, seq)`, both signed by the same device key, are proof. No AI or judgement needed.
2. **Pay the honest vendor anyway.** Every valid token is paid. Money comes from the cheater's `offline_reserved` first, then their `wallet`, then the system `fraud_loss` account.
3. **Freeze the cheater** (`users.frozen_at`) and call `onFraudDetected`, which opens a fraud case for Habeeb's fraud agent to write up.
4. **Cap the damage.** The allowance is at most ₦5,000 and one payment is at most ₦2,000. A vendor can choose to ask for online payment above that.

## 8. Closing an allowance

A payer closes an allowance to get unspent money back into the wallet, or to load a new one:

1. The phone sends its whole spent log to `POST /v1/allowances/:id/close`.
2. The server settles those tokens, marks the allowance closed and releases `amount − total settled` to the wallet.
3. After close, any new token on that allowance with a higher `seq` is fraud (§7).
4. Allowances not closed are released automatically 7 days after `expiresAt`, so vendors have a week to upload.

## 9. Engine API (what `packages/engine` exports)

```ts
// keys
generateKeyPair(): { privateKey: Uint8Array; publicKey: Uint8Array }
toHex(b: Uint8Array): string; fromHex(s: string): Uint8Array

// allowance (server side)
signAllowance(input: AllowanceInput, issuerPrivateKey: Uint8Array): string   // "KOBO1...."
decodeAllowance(text: string): Allowance

// request (vendor side)
createRequest(input: { vendorId; vendorName; amountKobo; now }): string

// payment (payer side)
createPaymentToken(state: PayerState, requestText: string, devicePrivateKey: Uint8Array, now: number):
  { token: string; state: PayerState } | { error: PayError }

// verify (vendor and server)
verifyPaymentToken(token: string, ctx: VerifyContext): { ok: true; payment: Payment } | { ok: false; code: VerifyError }

// server helpers
compareTokens(a: string, b: string): "same" | "double_spend"
```

No function in the engine reads the clock, the network or storage. Callers pass `now` and state in. That keeps it testable and identical in browser and Node.

## 10. Transport

| Version | How the bytes travel | Status |
|---|---|---|
| v1 | QR on screen, camera scan, both ways | Build this |
| v1.1 | Payer shows one QR; vendor taps "Paid ✓"; no request QR (vendor types amount, payer types vendor code) | Only if time allows |
| Later | Sound (data over audio), NFC on Android, Bluetooth | Mention in the pitch only |
