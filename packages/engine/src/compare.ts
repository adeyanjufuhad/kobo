// Server helpers for settlement (OFFLINE_PROTOCOL.md §8).
import { toHex } from "./bytes";
import { EngineError } from "./errors";
import { decodeToken } from "./token";

/** Which (allowance, seq) a token spends. Decodes without verifying. Throws EngineError("malformed"). */
export function tokenKey(token: string): { allowanceId: string; seq: number } {
  const t = decodeToken(token);
  return { allowanceId: toHex(t.allowance.allowanceId), seq: t.seq };
}

/**
 * For two tokens on the same (allowanceId, seq): "same" if they are the same token,
 * "double_spend" if the payer signed two different ones. Throws if the pair differs.
 */
export function compareTokens(a: string, b: string): "same" | "double_spend" {
  const ka = tokenKey(a);
  const kb = tokenKey(b);
  if (ka.allowanceId !== kb.allowanceId || ka.seq !== kb.seq) {
    throw new EngineError("invalid_input", "tokens are for different (allowanceId, seq) pairs");
  }
  // decodeMessage only accepts canonical CBOR and base64url, so one token has one text form.
  return a === b ? "same" : "double_spend";
}
