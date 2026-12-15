// The API contract (docs/API.md). zod schemas shared by the web app, the API and the bot.
import { z } from "zod";
import { normalisePhone } from "./phone";

// GET /v1/health (public)
/** Which Novac keys the API runs on. "mixed" is a mistake: one test key and one live key. */
export const NovacMode = z.enum(["off", "test", "live", "mixed"]);
export type NovacMode = z.infer<typeof NovacMode>;

export const HealthResponse = z.object({
  ok: z.literal(true),
  version: z.string(),
  novac: NovacMode.optional(),
  cashOuts: z.enum(["on", "paused"]).optional(),
});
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

// Admin: fraud cases (API.md "Admin", AI_LAYER.md §5) -----------------------

export const FraudKind = z.enum(["double_spend", "overspend", "after_close"]);
export type FraudKind = z.infer<typeof FraudKind>;
export const SuggestedAction = z.enum(["keep_frozen", "unfreeze_with_warning", "needs_human"]);
export type SuggestedAction = z.infer<typeof SuggestedAction>;
export const Confidence = z.enum(["low", "medium", "high"]);
export type Confidence = z.infer<typeof Confidence>;
export const FraudResolution = z.enum(["unfreeze", "keep_frozen"]);
export type FraudResolution = z.infer<typeof FraudResolution>;

/** One of the two conflicting payments, decoded from its signed token. */
export const EvidencePayment = z.object({
  seq: z.number().int(),
  amountKobo: z.number().int(),
  cumulativeKobo: z.number().int(),
  vendorName: z.string(),
  /** When the payer's phone signed it (ISO). */
  at: z.string(),
  /** True for the token that settled first; the other one is the conflict. */
  settledFirst: z.boolean(),
});
export type EvidencePayment = z.infer<typeof EvidencePayment>;

/** Gathered in code (AI_LAYER.md §5.2). No phone or matric numbers, no token text (SEC-2). */
export const FraudEvidence = z.object({
  kind: FraudKind,
  payments: z.array(EvidencePayment),
  allowance: z.object({
    amountKobo: z.number().int(),
    maxPaymentKobo: z.number().int(),
    issuedAt: z.string(),
    expiresAt: z.string(),
    closedAt: z.string().nullable(),
    closingSeq: z.number().int().nullable(),
    deviceAgeDays: z.number().nullable(),
  }),
  cover: z.object({ fromWalletKobo: z.number().int(), fromLossKobo: z.number().int() }),
  payer: z.object({
    role: Role,
    accountAgeDays: z.number(),
    devices: z.number().int(),
    pastCases: z.number().int(),
    recent: z.array(z.object({ kind: z.string(), amountKobo: z.number().int(), at: z.string() })),
  }),
  hints: z.object({
    sameDeviceKey: z.boolean(),
    secondsBetweenTokens: z.number(),
    differentVendors: z.boolean(),
    sameRequest: z.boolean(),
  }),
});
export type FraudEvidence = z.infer<typeof FraudEvidence>;

export const FraudCaseSummary = z.object({
  id: z.string(),
  createdAt: z.string(),
  payerName: z.string(),
  kind: FraudKind,
  /** The gap Kobo had to cover: from the payer's wallet plus fraud_loss. */
  atStakeKobo: z.number().int(),
  suggestedAction: SuggestedAction.nullable(),
  confidence: Confidence.nullable(),
  status: z.enum(["open", "resolved"]),
});
export type FraudCaseSummary = z.infer<typeof FraudCaseSummary>;

export const FraudCase = FraudCaseSummary.extend({
  payer: z.object({ id: z.string(), name: z.string(), frozen: z.boolean() }),
  /** Null until the review agent has answered. */
  summary: z.string().nullable(),
  messageToUser: z.string().nullable(),
  likelyInnocentReason: z.string().nullable(),
  reviewAttempts: z.number().int(),
  evidence: FraudEvidence,
  resolution: FraudResolution.nullable(),
  resolutionNote: z.string().nullable(),
  resolvedByName: z.string().nullable(),
  resolvedAt: z.string().nullable(),
});
export type FraudCase = z.infer<typeof FraudCase>;

// GET /v1/admin/fraud-cases?status=open|resolved
export const FraudCasesResponse = z.object({ items: z.array(FraudCaseSummary) });
export type FraudCasesResponse = z.infer<typeof FraudCasesResponse>;

// GET /v1/admin/fraud-cases/:id and POST /v1/admin/fraud-cases/:id/resolve
export const FraudCaseResponse = z.object({ case: FraudCase });
export type FraudCaseResponse = z.infer<typeof FraudCaseResponse>;

// Money out: banks and payouts (API.md §3–§4) -------------------------------

export const Bank = z.object({
  code: z.string(),
  name: z.string(),
});
export type Bank = z.infer<typeof Bank>;

export const BanksResponse = z.object({
  banks: z.array(Bank),
});
export type BanksResponse = z.infer<typeof BanksResponse>;

export const SetVendorBankRequest = z.object({
  bankCode: z.string().trim().min(1, "pick a bank"),
  accountNumber: z
    .string()
    .trim()
    .regex(/^\d{10}$/, "must be a 10-digit account number"),
});
export type SetVendorBankRequest = z.infer<typeof SetVendorBankRequest>;

export const VendorBankResponse = z.object({
  bankCode: z.string(),
  bankName: z.string(),
  accountNumberLast4: z.string().length(4),
  accountName: z.string().nullable(),
});
export type VendorBankResponse = z.infer<typeof VendorBankResponse>;

export const PayoutStatus = z.enum(["pending", "succeeded", "failed"]);
export type PayoutStatus = z.infer<typeof PayoutStatus>;

export const Payout = z.object({
  id: z.string(),
  status: PayoutStatus,
  amountKobo: z.number().int().positive(),
  bankName: z.string(),
  accountNumberLast4: z.string().length(4),
  createdAt: z.string(),
});
export type Payout = z.infer<typeof Payout>;

export const CreatePayoutRequest = z.object({
  amountKobo: z.number().int().positive("must be more than ₦0"),
});
export type CreatePayoutRequest = z.infer<typeof CreatePayoutRequest>;

export const PayoutResponse = z.object({
  payout: Payout,
});
export type PayoutResponse = z.infer<typeof PayoutResponse>;

export const PayoutsListResponse = z.object({
  items: z.array(Payout),
});
export type PayoutsListResponse = z.infer<typeof PayoutsListResponse>;

export const PollPayoutsResponse = z.object({
  checked: z.number().int().nonnegative(),
  changed: z.number().int().nonnegative(),
});
export type PollPayoutsResponse = z.infer<typeof PollPayoutsResponse>;

export const ResolveFraudCaseRequest = z.object({
  action: FraudResolution,
  note: z.string().trim().min(5).max(500),
});
export type ResolveFraudCaseRequest = z.infer<typeof ResolveFraudCaseRequest>;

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
  /** A vendor's received payment: Kobo's fee, already taken from amountKobo (the net). */
  feeKobo: z.number().int().nonnegative().optional(),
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

// Card top-ups (API.md "Money in") --------------------------------------------

export const MIN_CARD_TOPUP_KOBO = 10_000;
export const MAX_CARD_TOPUP_KOBO = 500_000;

/** POST /v1/topups/card: start a card payment on Novac's own page. */
export const CardTopupRequest = z.object({
  amountKobo: z
    .number()
    .int()
    .min(MIN_CARD_TOPUP_KOBO, "top up at least ₦100")
    .max(MAX_CARD_TOPUP_KOBO, "the most you can top up by card is ₦5,000"),
});
export type CardTopupRequest = z.infer<typeof CardTopupRequest>;

/** Where to send the person to pay. Money shows up only once Novac's webhook confirms it. */
export const CardTopupResponse = z.object({ reference: z.string(), checkoutUrl: z.string().url() });
export type CardTopupResponse = z.infer<typeof CardTopupResponse>;
