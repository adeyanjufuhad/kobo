// The Novac client (PAYMENTS.md §3.2): the only file that knows Novac's API. Every call has a
// 10-second timeout, converts amounts here and only here (Novac uses naira, we use kobo:
// MONEY-5), returns our own shapes and throws NovacError without keys or raw bodies (SEC-1).
// Field names are from developer.novacpayment.com; see PAYMENTS.md §3.1 for the source of each.
import { timingSafeEqual } from "node:crypto";
import type { NovacMode } from "@kobo/shared/api";
import { env } from "../../lib/env";

export type NovacErrorCode = "unavailable" | "rejected" | "not_found" | "invalid_response";

export class NovacError extends Error {
  constructor(
    public readonly code: NovacErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "NovacError";
  }
}

export interface VirtualAccount {
  reference: string;
  accountNumber: string;
  bankName: string;
  accountName: string;
}

export type NovacEvent =
  | {
      type: "virtual_account_funded";
      reference: string;
      accountNumber: string;
      amountKobo: number;
      paidAt: string;
    }
  | { type: "card_paid"; reference: string; amountKobo: number }
  | { type: "transfer_succeeded" | "transfer_failed"; reference: string }
  | { type: "other"; raw: unknown };

export interface NovacTransaction {
  reference: string;
  status: "pending" | "successful" | "failed" | "abandoned" | "reversed" | "verification_pending";
  amountKobo: number;
  currency: string;
  /** The account the money went into (our virtual account), when Novac says. */
  accountNumber: string | null;
}

export type TransferStatus = "pending" | "succeeded" | "failed";

const TIMEOUT_MS = 10_000;
const DEFAULT_BASE_URL = "https://api.novacpayment.com";
/** Novac signs nothing; it documents this source address for webhooks (Webhooks page). */
export const NOVAC_WEBHOOK_IPS: readonly string[] = ["18.233.137.110"];

const baseUrl = () =>
  (process.env.NOVAC_BASE_URL || env.NOVAC_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, "");

// Mode --------------------------------------------------------------------------------------

type KeyName = "NOVAC_SECRET_KEY" | "NOVAC_PUBLIC_KEY";
const keyOf = (name: KeyName) => process.env[name] || env[name];
/** Novac's test keys look like `nc_test…`. Anything else is treated as real money. */
const isTestKey = (key: string) => /^([a-z]+_)?test/i.test(key.trim());

/** Which keys we hold. The base URL is the same for both; only the key decides (§3.1). */
export function novacMode(): NovacMode {
  const secret = keyOf("NOVAC_SECRET_KEY");
  if (!secret) return "off";
  const mode = isTestKey(secret) ? "test" : "live";
  const open = keyOf("NOVAC_PUBLIC_KEY");
  return open && isTestKey(open) !== isTestKey(secret) ? "mixed" : mode;
}

/**
 * Novac refuses live payouts from a server address it hasn't approved, so with live keys
 * cash-outs stay paused until LIVE_PAYOUTS=1 says it has (DEPLOY.md §5.1).
 */
export function payoutsPaused(): boolean {
  const mode = novacMode();
  return (
    mode === "mixed" || (mode === "live" && (process.env.LIVE_PAYOUTS || env.LIVE_PAYOUTS) !== "1")
  );
}

// Money ------------------------------------------------------------------------------------

/** Novac's naira (number or "500.00") to integer kobo. */
export function toKobo(naira: unknown): number {
  const n = typeof naira === "string" ? Number(naira.trim()) : naira;
  if (typeof n !== "number" || !Number.isFinite(n)) {
    throw new NovacError("invalid_response", "Novac sent an amount that isn't a number");
  }
  const kobo = Math.round(n * 100);
  if (!Number.isSafeInteger(kobo)) throw new NovacError("invalid_response", "amount out of range");
  return kobo;
}

/** Integer kobo to the naira number Novac takes (two decimals at most). */
export function toNaira(kobo: number): number {
  if (!Number.isSafeInteger(kobo)) throw new NovacError("rejected", "amount must be whole kobo");
  return kobo / 100;
}

// HTTP -------------------------------------------------------------------------------------

interface Envelope {
  status?: boolean;
  success?: boolean;
  message?: unknown;
  data?: unknown;
}

const safeMessage = (m: unknown) =>
  typeof m === "string" ? m.replace(/[A-Za-z0-9_-]{24,}/g, "…").slice(0, 160) : undefined;

async function request(
  method: "GET" | "POST",
  path: string,
  body?: Record<string, unknown>,
  keyName: KeyName = "NOVAC_SECRET_KEY",
): Promise<unknown> {
  const key = keyOf(keyName);
  if (!key) throw new NovacError("unavailable", `${keyName} is not set`);
  // With one live key and one test key we'd take real money and then never find the payment.
  if (novacMode() === "mixed") {
    throw new NovacError("unavailable", "the Novac keys are one test and one live");
  }

  let res: Response;
  try {
    res = await fetch(`${baseUrl()}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    const timedOut = err instanceof Error && err.name === "TimeoutError";
    throw new NovacError("unavailable", timedOut ? `${path} timed out` : `${path} unreachable`);
  }

  const text = await res.text();
  let json: Envelope;
  try {
    json = text ? (JSON.parse(text) as Envelope) : {};
  } catch {
    if (res.status >= 500) throw new NovacError("unavailable", `${path} answered ${res.status}`);
    throw new NovacError("invalid_response", `${path} answered ${res.status} without JSON`);
  }

  if (res.status === 404) throw new NovacError("not_found", safeMessage(json.message));
  if (res.status >= 500 || res.status === 429) {
    throw new NovacError("unavailable", `${path} answered ${res.status}`);
  }
  // Collections answer { status }, payouts and banks answer { success }.
  if (!res.ok || json.status === false || json.success === false) {
    throw new NovacError("rejected", safeMessage(json.message) ?? `${path} answered ${res.status}`);
  }
  return json.data;
}

const record = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== "object" || Array.isArray(v)) {
    throw new NovacError("invalid_response", "Novac's data wasn't an object");
  }
  return v as Record<string, unknown>;
};
const str = (o: Record<string, unknown>, key: string): string => {
  const v = o[key];
  if (typeof v === "string" && v.trim()) return v.trim();
  if (typeof v === "number") return String(v);
  throw new NovacError("invalid_response", `Novac's response had no ${key}`);
};
const optStr = (o: Record<string, unknown> | undefined, key: string): string | null => {
  const v = o?.[key];
  return typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null;
};

function toVirtualAccount(data: unknown): VirtualAccount {
  const d = record(data);
  return {
    reference: str(d, "reference"),
    accountNumber: str(d, "accountNumber"),
    bankName: str(d, "bankName"),
    accountName: str(d, "accountName"),
  };
}

// Virtual accounts -------------------------------------------------------------------------

/** Our reference for a person's permanent account: one per user, so a retry can't make two. */
export const virtualAccountReference = (userId: string) => `kobo-va-${userId}`;

/**
 * The bank Novac opens accounts at: the first from its list (GET /virtual-accounts/bank-list).
 * Without a bankCode Novac answers "Unable to generate virtual account" (test call, 14 Dec).
 */
let accountBankCode: string | null = null;
async function virtualAccountBank(): Promise<string> {
  if (accountBankCode) return accountBankCode;
  const data = await request("GET", "/api/v1/virtual-accounts/bank-list?currency=NGN");
  const first = Array.isArray(data) ? data[0] : undefined;
  if (!first) throw new NovacError("invalid_response", "Novac listed no banks for accounts");
  accountBankCode = str(record(first), "bankCode");
  return accountBankCode;
}

/** Novac requires an email; Kobo collects none, so it gets one that can never be delivered. */
export const placeholderEmail = (userId: string) => `u-${userId}@kobo.invalid`;

/** A permanent ("reserved") account in the person's name. Only the name leaves Kobo (SEC-2). */
export async function createVirtualAccount(user: {
  id: string;
  name: string;
  phone: string;
}): Promise<VirtualAccount> {
  const [firstName, ...rest] = user.name.trim().split(/\s+/);
  // Every field below was needed in a real test-mode call: without customerEmail Novac
  // answers "One or more required value is missing" (PAYMENTS.md §3.1).
  const data = await request("POST", "/api/v1/virtual-account", {
    reference: virtualAccountReference(user.id),
    amount: 0,
    accountType: "reserved",
    accountName: user.name.trim(),
    bankCode: await virtualAccountBank(),
    firstName: firstName ?? user.name,
    lastName: rest.join(" ") || firstName || user.name,
    customerEmail: placeholderEmail(user.id),
    expiryInMinutes: 0,
  });
  return toVirtualAccount(data);
}

/** Tests only: forget the cached bank code. */
export function resetNovacCache(): void {
  accountBankCode = null;
}

export async function getVirtualAccount(reference: string): Promise<VirtualAccount> {
  return toVirtualAccount(
    await request("GET", `/api/v1/virtual-account/${encodeURIComponent(reference)}`),
  );
}

// Card checkout ----------------------------------------------------------------------------

const CARD_PREFIX = "kobo-ct-";
/** Our reference for one card payment (Novac takes 16 to 50 characters). */
export const cardReference = (id: string) => `${CARD_PREFIX}${id}`;

/**
 * Open a card payment on Novac's hosted page; the card is typed there and never reaches Kobo.
 * This one call takes the public key: with the secret key Novac answers 403 "only public key
 * can be used" (test call, 15 Dec).
 */
export async function createCardCheckout(input: {
  reference: string;
  amountKobo: number;
  redirectUrl: string;
  user: { id: string; name: string };
}): Promise<{ url: string }> {
  const [firstName, ...rest] = input.user.name.trim().split(/\s+/);
  const data = record(
    await request(
      "POST",
      "/api/v1/initiate",
      {
        transactionReference: input.reference,
        amount: toNaira(input.amountKobo),
        currency: "NGN",
        redirectUrl: input.redirectUrl,
        allowedPaymentOptions: "CARD",
        checkoutCustomerData: {
          email: placeholderEmail(input.user.id),
          firstName: firstName || "Kobo",
          lastName: rest.join(" ") || firstName || "Kobo",
        },
      },
      "NOVAC_PUBLIC_KEY",
    ),
  );
  const url = str(data, "paymentRedirectUrl");
  // We send people to this address, so it has to be Novac's.
  const { protocol, hostname } = URL.canParse(url) ? new URL(url) : { protocol: "", hostname: "" };
  if (protocol !== "https:" || !/(^|\.)novacpayment\.com$/.test(hostname)) {
    throw new NovacError("invalid_response", "Novac's checkout address isn't Novac's");
  }
  return { url };
}

// Webhooks ---------------------------------------------------------------------------------

/** The caller's address as Vercel reports it (Vercel sets these; a client can't). */
export function sourceIp(headers: Headers): string | null {
  const ip =
    headers.get("x-real-ip") ??
    headers.get("x-vercel-forwarded-for") ??
    headers.get("x-forwarded-for")?.split(",")[0];
  return ip?.trim() || null;
}

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b); // length first (SEC-4)
}

/**
 * Novac documents no signature. If NOVAC_WEBHOOK_SECRET is set, the webhook URL saved in the
 * Novac dashboard carries it as `?key=` and that is checked; if not, the caller must be
 * Novac's documented address. Neither is the only guard: a funded event is credited only
 * after fetchTransaction confirms it with Novac (MONEY-4), so a forged body can't create money.
 */
export function verifyWebhook(rawBody: string, headers: Headers, url?: string): boolean {
  if (rawBody.length === 0) return false;
  const secret = process.env.NOVAC_WEBHOOK_SECRET || env.NOVAC_WEBHOOK_SECRET;
  if (secret) {
    let given: string | null;
    try {
      given = url ? new URL(url, "http://local").searchParams.get("key") : null;
    } catch {
      given = null;
    }
    return given !== null && sameSecret(given, secret);
  }
  const ip = sourceIp(headers);
  return ip !== null && NOVAC_WEBHOOK_IPS.includes(ip);
}

/** Set on stored events in place of the card details, which we never keep. */
export const CARD_SEEN = "cardSeen";

/** True when Novac's payment record shows a card paid, not just that the checkout closed. */
export function usedCard(data: Record<string, unknown> | undefined): boolean {
  const card = data?.card as Record<string, unknown> | undefined;
  return (
    data?.[CARD_SEEN] === true ||
    optStr(card, "last4Digits") !== null ||
    optStr(data, "channel")?.toLowerCase() === "card"
  );
}

/** Our shape for a webhook body; anything we don't act on is `other`. */
export function parseWebhook(rawBody: string): NovacEvent | null {
  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return null;
  }
  if (!body || typeof body !== "object") return null;
  const { notify, notifyType, data } = body as {
    notify?: unknown;
    notifyType?: unknown;
    data?: Record<string, unknown>;
  };
  const kind = typeof notify === "string" ? notify.toLowerCase() : "";
  const outcome = typeof notifyType === "string" ? notifyType.toLowerCase() : "";

  if (kind === "payout") {
    const reference = optStr(data, "reference");
    if (!reference) return { type: "other", raw: body };
    if (outcome === "successful") return { type: "transfer_succeeded", reference };
    if (outcome === "failed" || outcome === "reversed") {
      return { type: "transfer_failed", reference };
    }
    return { type: "other", raw: body };
  }

  const reference = optStr(data, "transactionReference");
  if (reference?.startsWith(CARD_PREFIX)) {
    // A real card payment says so. Without that sign it isn't credited, whatever it claims:
    // in test mode Novac also sends "successful" for a checkout that was only looked up.
    if (kind !== "transaction" || outcome !== "successful" || !usedCard(data)) {
      return { type: "other", raw: body };
    }
    try {
      return { type: "card_paid", reference, amountKobo: toKobo(data?.amount) };
    } catch {
      return { type: "other", raw: body };
    }
  }

  // Money into a virtual account arrives as a bank-transfer collection.
  const transfer = data?.transferDetail as Record<string, unknown> | undefined;
  const accountNumber = optStr(transfer, "accountNumber");
  if (
    ["transaction", "wallet_funding", "banktransfer"].includes(kind) &&
    outcome === "successful" &&
    accountNumber &&
    reference
  ) {
    let amountKobo: number;
    try {
      amountKobo = toKobo(data?.amount);
    } catch {
      return { type: "other", raw: body };
    }
    return {
      type: "virtual_account_funded",
      reference,
      accountNumber,
      amountKobo,
      paidAt: optStr(data, "createdAt") ?? new Date().toISOString(),
    };
  }
  return { type: "other", raw: body };
}

/** Novac's own record of a collection, to credit only what Novac confirms (MONEY-4). */
export async function fetchTransaction(reference: string): Promise<NovacTransaction | null> {
  let data: unknown;
  try {
    data = await request("GET", `/api/v1/transaction/${encodeURIComponent(reference)}/verify`);
  } catch (err) {
    if (err instanceof NovacError && err.code === "not_found") return null;
    throw err;
  }
  const d = record(data);
  const status = str(d, "status").toLowerCase() as NovacTransaction["status"];
  return {
    reference: optStr(d, "transactionReference") ?? reference,
    status,
    amountKobo: toKobo(d.amount),
    currency: optStr(d, "currency") ?? "NGN",
    accountNumber: optStr(d.transferDetail as Record<string, unknown> | undefined, "accountNumber"),
  };
}

// Payouts (used by David's TASK-05) --------------------------------------------------------

export async function listPayoutBanks(): Promise<{ code: string; name: string }[]> {
  const data = await request("GET", "/api/v1/banks/NG");
  if (!Array.isArray(data)) throw new NovacError("invalid_response", "bank list wasn't a list");
  return data.map((b) => {
    const row = record(b);
    return { code: str(row, "bank_code"), name: str(row, "bank_name") };
  });
}

export async function resolveAccountName(
  bankCode: string,
  accountNumber: string,
): Promise<string | null> {
  try {
    const data = await request("POST", "/api/v1/banks/account/verify", {
      bank_code: bankCode,
      account_number: accountNumber,
      currency: "NGN",
    });
    return typeof data === "string" && data.trim() ? data.trim() : null;
  } catch (err) {
    if (err instanceof NovacError && err.code === "not_found") return null;
    throw err;
  }
}

function transferStatus(raw: unknown): TransferStatus {
  const s = typeof raw === "string" ? raw.toLowerCase() : "";
  if (s === "successful" || s === "success") return "succeeded";
  if (s === "failed" || s === "reversed") return "failed";
  return "pending";
}

export async function initiateTransfer(input: {
  reference: string;
  amountKobo: number;
  bankCode: string;
  accountNumber: string;
  narration: string;
}): Promise<{ status: TransferStatus; novacRef?: string }> {
  if (input.reference.length < 10 || input.reference.length > 50) {
    throw new NovacError("rejected", "transfer reference must be 10 to 50 characters");
  }
  const data = record(
    await request("POST", "/api/v1/transfers", {
      reference: input.reference,
      amount: toNaira(input.amountKobo),
      bankCode: input.bankCode,
      accountNumber: input.accountNumber,
      currency: "NGN",
      narration: input.narration.slice(0, 100),
    }),
  );
  return { status: transferStatus(data.status), novacRef: optStr(data, "id") ?? undefined };
}

export async function getTransfer(reference: string): Promise<{ status: TransferStatus }> {
  const data = record(await request("GET", `/api/v1/transfers/${encodeURIComponent(reference)}`));
  return { status: transferStatus(data.status) };
}
