// The only way the web app talks to the API (WEB-6): base "/api/v1", JWT header,
// zod-parsed responses, and one ApiError with the API's code and plain message (ERR-1).
//
// Schemas follow docs/API.md. They live here until David's tasks export
// <Name>Request/<Name>Response from @kobo/shared/api; then this file imports those instead.
import {
  CardTopupResponse,
  FraudCaseResponse,
  FraudCasesResponse,
  type FraudResolution,
  PayoutsListResponse,
} from "@kobo/shared/api";
import { ERROR_CODES, type ErrorCode } from "@kobo/shared/errors";
import { z } from "zod";
import { reportNetwork } from "./online";

// Types (API.md §4) --------------------------------------------------------

export const Role = z.enum(["student", "vendor", "admin"]);
export type Role = z.infer<typeof Role>;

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

const AuthResponse = z.object({ token: z.string(), user: User });
export type AuthResponse = z.infer<typeof AuthResponse>;

const OpenAllowance = z.object({
  allowanceId: z.string(),
  deviceId: z.string(),
  amountKobo: z.number(),
  settledKobo: z.number(),
  expiresAt: z.string(),
});

export const MeResponse = z.object({
  user: User,
  balances: z.object({ walletKobo: z.number(), offlineReservedKobo: z.number() }),
  openAllowances: z.array(OpenAllowance),
});
export type MeResponse = z.infer<typeof MeResponse>;

const TopupAccount = z.object({
  bankName: z.string(),
  accountNumber: z.string(),
  accountName: z.string(),
});
export type TopupAccount = z.infer<typeof TopupAccount>;

export const TxKind = z.enum([
  "topup",
  "allowance_issue",
  "allowance_release",
  "settlement",
  "payout",
  "payout_failed",
  "fraud_cover",
]);
const Transaction = z.object({
  id: z.string(),
  kind: TxKind,
  direction: z.enum(["in", "out"]),
  amountKobo: z.number(),
  label: z.string(),
  status: z.string(),
  at: z.string(),
  feeKobo: z.number().optional(),
});
export type Transaction = z.infer<typeof Transaction>;
const Transactions = z.object({ items: z.array(Transaction), nextBefore: z.string().nullish() });

const AllowanceResponse = z.object({
  allowanceId: z.string(),
  allowance: z.string(),
  amountKobo: z.number(),
  maxPaymentKobo: z.number(),
  expiresAt: z.string(),
});

export const SettleResult = z.discriminatedUnion("status", [
  z.object({
    token: z.string(),
    status: z.literal("settled"),
    allowanceId: z.string(),
    seq: z.number(),
    amountKobo: z.number(),
  }),
  z.object({
    token: z.string(),
    status: z.enum(["duplicate", "double_spend"]),
    allowanceId: z.string(),
    seq: z.number(),
  }),
  z.object({ token: z.string(), status: z.literal("invalid"), reason: z.string() }),
]);
export type SettleResult = z.infer<typeof SettleResult>;
const SettleResponse = z.object({ results: z.array(SettleResult) });
const CloseResponse = z.object({
  releasedKobo: z.number(),
  settledKobo: z.number(),
  results: z.array(SettleResult),
});

const Bank = z.object({ code: z.string(), name: z.string() });
export type Bank = z.infer<typeof Bank>;
const VendorBank = z.object({
  bankCode: z.string(),
  bankName: z.string(),
  accountNumberLast4: z.string(),
  accountName: z.string().nullable(),
});
export type VendorBank = z.infer<typeof VendorBank>;

const VendorSummary = z.object({
  date: z.string(),
  count: z.number(),
  salesKobo: z.number(),
  feesKobo: z.number(),
  netKobo: z.number(),
  pendingKnownKobo: z.number(),
});
export type VendorSummary = z.infer<typeof VendorSummary>;

const Payout = z.object({
  id: z.string(),
  status: z.enum(["pending", "succeeded", "failed"]),
  amountKobo: z.number(),
  bankName: z.string(),
  accountNumberLast4: z.string(),
  createdAt: z.string(),
});
export type Payout = z.infer<typeof Payout>;

const LinkCode = z.object({ code: z.string(), expiresAt: z.string(), botUrl: z.string() });
export type LinkCode = z.infer<typeof LinkCode>;

// Errors ---------------------------------------------------------------------

/** `network` means the request never got an answer (offline, DNS, timeout). */
export type ApiErrorCode = ErrorCode | "network";

export class ApiError extends Error {
  constructor(
    public readonly code: ApiErrorCode,
    message: string,
    public readonly status: number,
    public readonly body?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const NETWORK_MESSAGE = "You're offline. Connect to the internet and try again.";

const ErrorBody = z.object({
  error: z.object({ code: z.string(), message: z.string().optional() }),
});

// Transport -------------------------------------------------------------------

let tokenSource: () => Promise<string | undefined> = async () => undefined;

/** session.ts wires this so api.ts doesn't import IndexedDB code. */
export function setTokenSource(fn: () => Promise<string | undefined>): void {
  tokenSource = fn;
}

type Fetch = (input: Request) => Promise<Response>;

async function transport(): Promise<Fetch> {
  // NEXT_PUBLIC_MOCK_API is inlined at build time, so the mock never ships when it's "0".
  if (process.env.NEXT_PUBLIC_MOCK_API === "1") {
    const { mockFetch } = await import("./mock-api");
    return mockFetch;
  }
  return (req) => fetch(req);
}

interface CallOptions<T> {
  body?: unknown;
  schema?: z.ZodType<T>;
  headers?: Record<string, string>;
  /** Skip the Authorization header (register, login). */
  anonymous?: boolean;
}

export async function call<T>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  opts: CallOptions<T> = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json", ...opts.headers };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (!opts.anonymous) {
    const token = await tokenSource();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const url = new URL(`/api/v1${path}`, globalThis.location?.origin ?? "http://localhost");
  const request = new Request(url, {
    method,
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });

  let res: Response;
  try {
    res = await (await transport())(request);
  } catch (err) {
    reportNetwork(false);
    console.warn(`[api] ${method} ${path} got no answer`, err);
    throw new ApiError("network", NETWORK_MESSAGE, 0);
  }
  reportNetwork(true);

  const text = await res.text();
  let json: unknown = undefined;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
  }

  if (!res.ok) {
    const parsed = ErrorBody.safeParse(json);
    if (parsed.success) {
      const code = parsed.data.error.code as ErrorCode;
      const message = parsed.data.error.message ?? ERROR_CODES[code] ?? ERROR_CODES.unavailable;
      throw new ApiError(code, message, res.status, json);
    }
    throw new ApiError("unavailable", ERROR_CODES.unavailable, res.status, json);
  }

  if (!opts.schema) return json as T;
  const parsed = opts.schema.safeParse(json);
  if (!parsed.success) {
    console.error(`[api] ${method} ${path} answered in an unexpected shape`, parsed.error);
    throw new ApiError("unavailable", ERROR_CODES.unavailable, res.status, json);
  }
  return parsed.data;
}

// GET /v1/admin/ledger-check; moves to @kobo/shared/api with David's ledger PR (#17).
const LedgerCheck = z.object({ ok: z.boolean(), problems: z.array(z.string()) });
export type LedgerCheck = z.infer<typeof LedgerCheck>;

// Endpoints (API.md §3) --------------------------------------------------------

export interface RegisterInput {
  name: string;
  phone: string;
  matric: string | null;
  pin: string;
  role: "student" | "vendor";
  businessName: string | null;
}

export const api = {
  register: (body: RegisterInput) =>
    call("POST", "/auth/register", { body, schema: AuthResponse, anonymous: true }),
  login: (body: { phone: string; pin: string }) =>
    call("POST", "/auth/login", { body, schema: AuthResponse, anonymous: true }),
  me: () => call("GET", "/me", { schema: MeResponse }),
  registerDevice: (body: { devicePublicKey: string; label?: string }) =>
    call("POST", "/devices", { body, schema: z.object({ deviceId: z.string() }) }),

  topupAccount: () => call("POST", "/topups/account", { schema: TopupAccount }),
  cardTopup: (amountKobo: number) =>
    call("POST", "/topups/card", { body: { amountKobo }, schema: CardTopupResponse }),
  transactions: (limit = 20) =>
    call("GET", `/transactions?limit=${limit}`, { schema: Transactions }),

  createAllowance: (body: { deviceId: string; amountKobo: number }) =>
    call("POST", "/allowances", { body, schema: AllowanceResponse }),
  closeAllowance: (allowanceId: string, tokens: string[]) =>
    call("POST", `/allowances/${allowanceId}/close`, { body: { tokens }, schema: CloseResponse }),
  settle: (tokens: string[], pendingCount: number) =>
    call("POST", "/settlements", {
      body: { tokens },
      schema: SettleResponse,
      headers: { "X-Kobo-Pending-Count": String(pendingCount) },
    }),

  banks: () => call("GET", "/banks", { schema: z.object({ banks: z.array(Bank) }) }),
  setBank: (body: { bankCode: string; accountNumber: string }) =>
    call("PUT", "/vendor/bank", { body, schema: VendorBank }),
  vendorSummary: (date: string) =>
    call("GET", `/vendor/summary?date=${date}`, { schema: VendorSummary }),
  payouts: () => call("GET", "/payouts", { schema: PayoutsListResponse }),
  createPayout: (amountKobo: number, idempotencyKey: string) =>
    call("POST", "/payouts", {
      body: { amountKobo },
      schema: z.object({ payout: Payout }),
      headers: { "Idempotency-Key": idempotencyKey },
    }),

  linkCode: () => call("POST", "/bot/link-code", { schema: LinkCode }),
  unlinkTelegram: () => call<void>("DELETE", "/bot/link"),

  // Admin (SEC-5: the API checks the role; the pages only hide themselves).
  fraudCases: (status: "open" | "resolved") =>
    call("GET", `/admin/fraud-cases?status=${status}`, { schema: FraudCasesResponse }),
  fraudCase: (id: string) =>
    call("GET", `/admin/fraud-cases/${encodeURIComponent(id)}`, { schema: FraudCaseResponse }),
  resolveFraudCase: (id: string, action: FraudResolution, note: string) =>
    call("POST", `/admin/fraud-cases/${encodeURIComponent(id)}/resolve`, {
      body: { action, note },
      schema: FraudCaseResponse,
    }),
  ledgerCheck: () => call("GET", "/admin/ledger-check", { schema: LedgerCheck }),
};
