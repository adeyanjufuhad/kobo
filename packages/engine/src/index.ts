// @kobo/engine: the offline protocol (docs/OFFLINE_PROTOCOL.md §11). Pure: ENG-1 to ENG-5.

// constants
export * from "./constants";

// keys and bytes
export { generateKeyPair, publicKeyFromPrivate } from "./keys";
export type { Random } from "./keys";
export { toHex, fromHex } from "./bytes";

// allowance (server)
export { signAllowance, decodeAllowance } from "./allowance";
export type { AllowanceInput } from "./allowance";

// request (vendor)
export { createRequest, decodeRequest } from "./request";
export type { RequestInput } from "./request";

// payment (payer)
export { newPayerState, createPaymentToken } from "./payment";
export { decodeToken } from "./token";

// verify (vendor and server)
export { verifyPaymentToken } from "./verify";

// server helpers
export { compareTokens, tokenKey } from "./compare";

// errors and types
export { EngineError } from "./errors";
export type { EngineErrorCode } from "./errors";
export type {
  Allowance,
  Request,
  PaymentToken,
  PayerState,
  Payment,
  VerifyContext,
  PayError,
  VerifyError,
} from "./types";
