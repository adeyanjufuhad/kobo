// Types from OFFLINE_PROTOCOL.md §5 to §7.

/** A decoded, issuer-signed allowance (§5.1). Shape-checked only; signature not checked. */
export interface Allowance {
  allowanceId: Uint8Array;
  userId: string;
  devicePublicKey: Uint8Array;
  amountKobo: number;
  maxPaymentKobo: number;
  issuedAt: number;
  expiresAt: number;
  issuerSignature: Uint8Array;
  /** The allowance as its CBOR array, `[body, issuerSignature]`, for embedding in a token. */
  message: [unknown[], Uint8Array];
  /** The exact CBOR bytes of `body`, which the issuer signed. */
  raw: Uint8Array;
  /** The text form, "KOBO1.…". */
  text: string;
}

/** A decoded vendor request (§5.2). Unsigned. */
export interface Request {
  vendorId: string;
  vendorName: string;
  requestId: Uint8Array;
  amountKobo: number;
  createdAt: number;
}

/** A decoded payment token (§5.3). Shape-checked only; signatures not checked. */
export interface PaymentToken {
  allowance: Allowance;
  seq: number;
  amountKobo: number;
  cumulativeKobo: number;
  vendorId: string;
  requestId: Uint8Array;
  createdAt: number;
  deviceSignature: Uint8Array;
  /** The exact CBOR bytes of `body`, which the device signed. */
  raw: Uint8Array;
  text: string;
}

/** What the payer's phone keeps per allowance (§6). Stored in IndexedDB as is. */
export interface PayerState {
  /** "KOBO1.…" as received. */
  allowance: string;
  /** Hex, for lookups. */
  allowanceId: string;
  amountKobo: number;
  maxPaymentKobo: number;
  expiresAt: number;
  /** Starts at 1. */
  nextSeq: number;
  /** Starts at 0. */
  cumulativeKobo: number;
  /** Hex. */
  usedRequestIds: string[];
  /** Every token made, in order. */
  spentLog: string[];
  /** Seqs the server has confirmed. */
  syncedSeqs: number[];
  closed: boolean;
}

/** A verified payment (§7). Ids and keys are hex. */
export interface Payment {
  allowanceId: string;
  seq: number;
  payerId: string;
  devicePublicKey: string;
  vendorId: string;
  requestId: string;
  amountKobo: number;
  cumulativeKobo: number;
  createdAt: number;
  expiresAt: number;
  token: string;
}

export interface VerifyContext {
  issuerPublicKey: Uint8Array;
  /** Unix seconds. */
  now: number;
  /** Required on the vendor's phone. */
  vendorId?: string;
  /** The request text on screen. Required on the vendor's phone. */
  pendingRequest?: string;
  /** The vendor's received set. */
  hasSeen?: (allowanceIdHex: string, seq: number) => boolean;
  mode: "vendor" | "server";
}

/** Why the payer's phone refused to make a token (§6). */
export type PayError =
  | "bad_request"
  | "allowance_closed"
  | "allowance_expired"
  | "over_payment_limit"
  | "under_payment_minimum"
  | "not_enough_offline_money"
  | "already_paid_this_request";

/** Why a token was rejected (§7), in check order. */
export type VerifyError =
  | "malformed"
  | "bad_allowance_signature"
  | "bad_token_signature"
  | "allowance_expired"
  | "wrong_vendor"
  | "wrong_request"
  | "wrong_amount"
  | "over_payment_limit"
  | "over_allowance"
  | "already_used";
