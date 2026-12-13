// The API contract (docs/API.md). zod schemas shared by the web app, the API and the bot.
import { z } from "zod";
import { normalisePhone } from "./phone";

// GET /v1/health (public)
export const HealthResponse = z.object({ ok: z.literal(true), version: z.string() });
export type HealthResponse = z.infer<typeof HealthResponse>;

// Shared domain types (API.md §4) -------------------------------------------

export const Role = z.enum(["student", "vendor", "admin"]);
export type Role = z.infer<typeof Role>;

export const PublicRole = z.enum(["student", "vendor"]);
export type PublicRole = z.infer<typeof PublicRole>;

export const User = z.object({
  id: z.string(),
  name: z.string(),
  phone: z.string(),
  role: Role,
  businessName: z.string().nullable(),
  frozen: z.boolean(),
  telegramLinked: z.boolean(),
});
export type User = z.infer<typeof User>;

export const Balances = z.object({
  walletKobo: z.number().int(),
  offlineReservedKobo: z.number().int(),
});
export type Balances = z.infer<typeof Balances>;

export const OpenAllowance = z.object({
  allowanceId: z.string(),
  deviceId: z.string(),
  amountKobo: z.number().int(),
  settledKobo: z.number().int(),
  expiresAt: z.string(),
});
export type OpenAllowance = z.infer<typeof OpenAllowance>;

// Auth and devices (API.md §3) ----------------------------------------------

const WEAK_PINS = new Set(["0000", "1234"]);

export function isValidPin(pin: string): boolean {
  if (!/^\d{4}$/.test(pin)) return false;
  if (WEAK_PINS.has(pin)) return false;
  if (/^(\d)\1{3}$/.test(pin)) return false;
  return true;
}

export const RegisterRequest = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "must be at least 2 characters")
      .max(60, "must be at most 60 characters"),
    phone: z
      .string()
      .refine((v) => normalisePhone(v) !== null, "must be a valid Nigerian mobile number"),
    matric: z.string().trim().max(40, "must be at most 40 characters").nullable().optional(),
    pin: z
      .string()
      .regex(/^\d{4}$/, "must be 4 digits")
      .refine(isValidPin, "choose a less predictable 4-digit PIN"),
    role: PublicRole,
    businessName: z.string().trim().nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.role === "vendor") {
      const b = data.businessName?.trim() ?? "";
      if (b.length < 2 || b.length > 40) {
        ctx.addIssue({
          code: "custom",
          path: ["businessName"],
          message: "must be between 2 and 40 characters for vendors",
        });
      }
    }
  });
export type RegisterRequest = z.infer<typeof RegisterRequest>;

export const AuthResponse = z.object({
  token: z.string(),
  user: User,
});
export type AuthResponse = z.infer<typeof AuthResponse>;

export const RegisterResponse = AuthResponse;
export type RegisterResponse = z.infer<typeof RegisterResponse>;

export const LoginRequest = z.object({
  phone: z
    .string()
    .refine((v) => normalisePhone(v) !== null, "must be a valid Nigerian mobile number"),
  pin: z.string().regex(/^\d{4}$/, "must be 4 digits"),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

export const LoginResponse = AuthResponse;
export type LoginResponse = z.infer<typeof LoginResponse>;

export const MeResponse = z.object({
  user: User,
  balances: Balances,
  openAllowances: z.array(OpenAllowance),
});
export type MeResponse = z.infer<typeof MeResponse>;

export const RegisterDeviceRequest = z.object({
  devicePublicKey: z.string().regex(/^[0-9a-fA-F]{64}$/, "must be 64 hex characters (32 bytes)"),
  label: z.string().trim().min(1).max(80).optional(),
});
export type RegisterDeviceRequest = z.infer<typeof RegisterDeviceRequest>;

export const RegisterDeviceResponse = z.object({
  deviceId: z.string(),
});
export type RegisterDeviceResponse = z.infer<typeof RegisterDeviceResponse>;

export const IssuerKeyResponse = z.object({
  publicKey: z.string().regex(/^[0-9a-f]{64}$/),
});
export type IssuerKeyResponse = z.infer<typeof IssuerKeyResponse>;

// Offline: allowances and settlement (API.md "Offline", PAYMENTS.md §4–5) -------------------

export const AllowanceRequest = z.object({
  deviceId: z.string().uuid(),
  amountKobo: z.number().int().positive(),
});
export type AllowanceRequest = z.infer<typeof AllowanceRequest>;

export const AllowanceResponse = z.object({
  allowanceId: z.string(),
  allowance: z.string(),
  amountKobo: z.number().int(),
  maxPaymentKobo: z.number().int(),
  expiresAt: z.string(),
});
export type AllowanceResponse = z.infer<typeof AllowanceResponse>;

export const CurrentAllowanceResponse = z.object({
  allowanceId: z.string(),
  allowance: z.string(),
  amountKobo: z.number().int(),
  settledKobo: z.number().int(),
  expiresAt: z.string(),
});
export type CurrentAllowanceResponse = z.infer<typeof CurrentAllowanceResponse>;

/** 1–100 tokens, each at most 1,000 characters. */
export const TokenList = z.array(z.string().min(1).max(1000)).min(1).max(100);

export const SettleRequest = z.object({ tokens: TokenList });
export type SettleRequest = z.infer<typeof SettleRequest>;

export const CloseAllowanceRequest = z.object({
  tokens: z.array(z.string().min(1).max(1000)).max(100),
});
export type CloseAllowanceRequest = z.infer<typeof CloseAllowanceRequest>;

export const SettleResult = z.discriminatedUnion("status", [
  z.object({
    token: z.string(),
    status: z.literal("settled"),
    allowanceId: z.string(),
    seq: z.number().int(),
    amountKobo: z.number().int(),
  }),
  z.object({
    token: z.string(),
    status: z.enum(["duplicate", "double_spend"]),
    allowanceId: z.string(),
    seq: z.number().int(),
  }),
  z.object({ token: z.string(), status: z.literal("invalid"), reason: z.string() }),
]);
export type SettleResult = z.infer<typeof SettleResult>;

export const SettleResponse = z.object({ results: z.array(SettleResult) });
export type SettleResponse = z.infer<typeof SettleResponse>;

export const CloseAllowanceResponse = z.object({
  releasedKobo: z.number().int(),
  settledKobo: z.number().int(),
  results: z.array(SettleResult),
});
export type CloseAllowanceResponse = z.infer<typeof CloseAllowanceResponse>;

export const VendorSummary = z.object({
  date: z.string(),
  count: z.number().int(),
  salesKobo: z.number().int(),
  feesKobo: z.number().int(),
  netKobo: z.number().int(),
  pendingKnownKobo: z.number().int(),
});
export type VendorSummary = z.infer<typeof VendorSummary>;

export const PaymentStatus = z.object({
  status: z.enum(["settled", "double_spend"]),
  amountKobo: z.number().int(),
  vendorName: z.string(),
  at: z.string(),
});
export type PaymentStatus = z.infer<typeof PaymentStatus>;

// Transactions and ledger (API.md §3) ---------------------------------------

export const TxKind = z.enum([
  "topup",
  "allowance_issue",
  "allowance_release",
  "settlement",
  "payout",
  "payout_failed",
  "fraud_cover",
]);
export type TxKind = z.infer<typeof TxKind>;

export const TransactionItem = z.object({
  id: z.string(),
  kind: TxKind,
  direction: z.enum(["in", "out"]),
  amountKobo: z.number().int().positive(),
  label: z.string(),
  status: z.string(),
  at: z.string(),
});
export type TransactionItem = z.infer<typeof TransactionItem>;

export const TransactionsResponse = z.object({
  items: z.array(TransactionItem),
  nextBefore: z.string().nullable(),
});
export type TransactionsResponse = z.infer<typeof TransactionsResponse>;

export const LedgerCheckResponse = z.object({
  ok: z.boolean(),
  problems: z.array(z.string()),
});
export type LedgerCheckResponse = z.infer<typeof LedgerCheckResponse>;
