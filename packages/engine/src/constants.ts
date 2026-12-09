// OFFLINE_PROTOCOL.md §2. Used by the phone and the server alike.

/** First element of every message body. */
export const PROTOCOL_VERSION = 1;
/** Text prefix of every encoded message. Bumps with the version (ENG-4). */
export const PREFIX = "KOBO1.";

/** ₦5,000 per allowance. */
export const MAX_ALLOWANCE_KOBO = 500_000;
/** ₦2,000 per payment. */
export const MAX_PAYMENT_KOBO = 200_000;
/** ₦50 per payment. */
export const MIN_PAYMENT_KOBO = 5_000;

/** 72 hours. */
export const ALLOWANCE_TTL_SECONDS = 259_200;
/** 24 hours of tolerance for wrong phone clocks. */
export const CLOCK_SLACK_SECONDS = 86_400;
/** 7 days after expiry for vendors to upload. */
export const SETTLEMENT_GRACE_SECONDS = 604_800;

/** Characters. */
export const MAX_VENDOR_NAME = 40;
export const ALLOWANCE_ID_BYTES = 16;
export const REQUEST_ID_BYTES = 8;
/** User and vendor ids travel as their 16 raw UUID bytes, not 36 characters of text. */
export const UUID_BYTES = 16;

// Fixed sizes of the cryptographic fields.
export const PUBLIC_KEY_BYTES = 32;
export const PRIVATE_KEY_BYTES = 32;
export const SIGNATURE_BYTES = 64;
