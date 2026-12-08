# 0001: Offline payments with signed tokens and capped allowances

**Date:** 8 December 2026. **Decided by:** the team.

## Decision

Payments work offline using server-signed allowances and device-signed, numbered payment tokens, passed by QR. Double spends are not prevented offline; they are detected for certain at settlement, the honest vendor is paid, and the cheater is frozen. Allowances are capped at ₦5,000 and payments at ₦2,000.

## Why

- Nothing else gives a real "airplane mode" payment, which is the whole product.
- Preventing double spends offline needs secure hardware we can't rely on in a PWA. Capping the amount and detecting with cryptographic proof is the approach offline card and CBDC pilots also use.
- QR works on every phone with a camera, with no pairing and no permissions beyond the camera.

## Rejected

- **USSD only:** needs a telco short code; not possible in a week, and it still needs a network signal.
- **Bluetooth:** Web Bluetooth doesn't work on iPhones and pairing is slow at a counter.
- **Trust the vendor to type in "I got paid":** no proof, so no settlement.
