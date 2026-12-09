/**
 * Thrown by the engine's decoders and builders.
 * - `malformed`: text or bytes that aren't a valid Kobo message.
 * - `invalid_input`: a caller passed values the protocol doesn't allow (wrong id length, amount over a cap).
 */
export type EngineErrorCode = "malformed" | "invalid_input";

export class EngineError extends Error {
  constructor(
    public readonly code: EngineErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "EngineError";
  }
}
