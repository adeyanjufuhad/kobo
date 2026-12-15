// A pretend Kobo API for building the wallet before David's endpoints land.
// Used only when NEXT_PUBLIC_MOCK_API=1 (api.ts imports it lazily, so it never ships otherwise).
// MSW handlers matching docs/API.md, resolved in-process with getResponse: no second
// service worker next to Serwist. State lives in this browser's localStorage, so each
// browser profile is its own little world.
//
// Dev only: the mock issuer key is the engine's test key (0x01 × 32), never a real one.
import {
  ALLOWANCE_TTL_SECONDS,
  MAX_ALLOWANCE_KOBO,
  MAX_PAYMENT_KOBO,
  fromHex,
  publicKeyFromPrivate,
  signAllowance,
  toHex,
  tokenKey,
  verifyPaymentToken,
} from "@kobo/engine";
import { normalisePhone } from "@kobo/shared/phone";
import { ERROR_CODES, type ErrorCode } from "@kobo/shared/errors";
import { getResponse, http, HttpResponse, type RequestHandler } from "msw";
import { vendorFeeKobo } from "./fee";

const MOCK_ISSUER_PRIVATE_KEY = new Uint8Array(32).fill(1);
export const MOCK_ISSUER_PUBLIC_KEY = publicKeyFromPrivate(MOCK_ISSUER_PRIVATE_KEY);

const KEY = "kobo-mock-api";
const BASE = "*/api/v1";

type Role = "student" | "vendor";
interface MockUser {
  id: string;
  name: string;
  phone: string;
  role: Role;
  businessName: string | null;
  frozen: boolean;
  telegramLinked: boolean;
}
interface World {
  users: Record<string, { user: MockUser; pin: string; failures: number }>;
  devices: Record<string, { deviceId: string; userId: string }>;
  wallets: Record<string, { walletKobo: number; offlineReservedKobo: number }>;
  accounts: Record<string, { createdAt: number; credited: boolean }>;
  allowances: Record<
    string,
    {
      userId: string;
      deviceId: string;
      amountKobo: number;
      settledKobo: number;
      expiresAt: number;
      closed: boolean;
    }
  >;
  tokens: Record<string, string>;
  journals: {
    id: string;
    userId: string;
    kind: string;
    direction: "in" | "out";
    amountKobo: number;
    label: string;
    at: number;
    feeKobo?: number;
  }[];
  banks: Record<
    string,
    { bankCode: string; bankName: string; accountNumberLast4: string; accountName: string | null }
  >;
  payouts: Record<
    string,
    {
      id: string;
      userId: string;
      status: "pending" | "succeeded" | "failed";
      amountKobo: number;
      bankName: string;
      accountNumberLast4: string;
      createdAt: string;
    }
  >;
}

const empty = (): World => ({
  users: {},
  devices: {},
  wallets: {},
  accounts: {},
  allowances: {},
  tokens: {},
  journals: [],
  banks: {},
  payouts: {},
});

function load(): World {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...empty(), ...(JSON.parse(raw) as World) } : empty();
  } catch {
    return empty();
  }
}

function save(w: World): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(w));
  } catch (err) {
    console.warn("[mock-api] couldn't save state", err);
  }
}

const uuid = () => crypto.randomUUID();
const now = () => Date.now();
const iso = (ms: number) => new Date(ms).toISOString();

function fail(code: ErrorCode, status: number, message?: string, extra?: object) {
  return HttpResponse.json(
    { error: { code, message: message ?? ERROR_CODES[code] }, ...extra },
    { status },
  );
}

function authed(w: World, request: Request): MockUser | null {
  const token = request.headers.get("Authorization")?.replace(/^Bearer mock\./, "");
  return (token && w.users[token]?.user) || null;
}

function wallet(w: World, userId: string) {
  return (w.wallets[userId] ??= { walletKobo: 0, offlineReservedKobo: 0 });
}

function journal(w: World, j: Omit<World["journals"][number], "id" | "at">) {
  w.journals.unshift({ ...j, id: `j_${uuid()}`, at: now() });
}

/** Settle tokens like PAYMENTS.md §5, simplified: no fraud handling, unknown payers allowed. */
function settle(w: World, tokens: string[]) {
  return tokens.map((token) => {
    const v = verifyPaymentToken(token, {
      issuerPublicKey: MOCK_ISSUER_PUBLIC_KEY,
      now: Math.floor(now() / 1000),
      mode: "server",
    });
    if (!v.ok) return { token, status: "invalid" as const, reason: v.code };
    const p = v.payment;
    const key = `${p.allowanceId}:${p.seq}`;
    const seen = w.tokens[key];
    if (seen === token) {
      return { token, status: "duplicate" as const, allowanceId: p.allowanceId, seq: p.seq };
    }
    if (seen) {
      return { token, status: "double_spend" as const, allowanceId: p.allowanceId, seq: p.seq };
    }
    w.tokens[key] = token;
    const fee = vendorFeeKobo(p.amountKobo);
    const vendor = w.users[p.vendorId]?.user;
    const payer = w.users[p.payerId]?.user;
    if (payer) {
      wallet(w, payer.id).offlineReservedKobo -= p.amountKobo;
      journal(w, {
        userId: payer.id,
        kind: "settlement",
        direction: "out",
        amountKobo: p.amountKobo,
        label: vendor?.businessName ?? "Payment",
      });
    }
    const a = w.allowances[p.allowanceId];
    if (a) a.settledKobo += p.amountKobo;
    if (vendor) {
      wallet(w, vendor.id).walletKobo += p.amountKobo - fee;
      journal(w, {
        userId: vendor.id,
        kind: "settlement",
        direction: "in",
        amountKobo: p.amountKobo,
        feeKobo: fee,
        label: payer?.name ?? "Kobo payment",
      });
    }
    return {
      token,
      status: "settled" as const,
      allowanceId: p.allowanceId,
      seq: p.seq,
      amountKobo: p.amountKobo,
    };
  });
}

const BANKS = [
  { code: "058", name: "GTBank" },
  { code: "044", name: "Access Bank" },
  { code: "011", name: "First Bank" },
  { code: "033", name: "UBA" },
  { code: "057", name: "Zenith Bank" },
  { code: "50515", name: "Moniepoint" },
  { code: "999992", name: "OPay" },
  { code: "100004", name: "PalmPay" },
];

const lagosDate = (ms: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date(ms));

export const handlers: RequestHandler[] = [
  http.get(`${BASE}/health`, () => HttpResponse.json({ ok: true, version: "mock" })),

  http.post(`${BASE}/auth/register`, async ({ request }) => {
    const w = load();
    const b = (await request.json()) as Record<string, string | null>;
    const phone = normalisePhone(String(b.phone ?? ""));
    if (!phone)
      return fail("invalid_input", 400, "Check phone: it isn't a Nigerian mobile number.");
    if (!/^\d{4}$/.test(String(b.pin)))
      return fail("invalid_input", 400, "Check PIN: use 4 digits.");
    if (Object.values(w.users).some((u) => u.user.phone === phone)) return fail("phone_taken", 409);
    const role: Role = b.role === "vendor" ? "vendor" : "student";
    const user: MockUser = {
      id: uuid(),
      name: String(b.name ?? "").trim(),
      phone,
      role,
      businessName: role === "vendor" ? String(b.businessName ?? "").trim() : null,
      frozen: false,
      telegramLinked: false,
    };
    w.users[user.id] = { user, pin: String(b.pin), failures: 0 };
    save(w);
    return HttpResponse.json({ token: `mock.${user.id}`, user }, { status: 201 });
  }),

  http.post(`${BASE}/auth/login`, async ({ request }) => {
    const w = load();
    const b = (await request.json()) as { phone?: string; pin?: string };
    const phone = normalisePhone(String(b.phone ?? ""));
    const entry = Object.values(w.users).find((u) => u.user.phone === phone);
    if (!entry) return fail("not_found", 404, "We couldn't find an account with that number.");
    if (entry.failures >= 5) return fail("pin_locked", 429);
    if (entry.pin !== b.pin) {
      entry.failures += 1;
      save(w);
      const left = Math.max(0, 5 - entry.failures);
      return left === 0
        ? fail("pin_locked", 429)
        : fail("wrong_pin", 401, `That PIN isn't right. ${left} tries left.`);
    }
    entry.failures = 0;
    save(w);
    return HttpResponse.json({ token: `mock.${entry.user.id}`, user: entry.user });
  }),

  http.get(`${BASE}/me`, ({ request }) => {
    const w = load();
    const user = authed(w, request);
    if (!user) return fail("unauthenticated", 401);
    // Pretend the student sent ₦3,000 from their bank a few seconds after opening Top up.
    const acct = w.accounts[user.id];
    if (acct && !acct.credited && now() - acct.createdAt > 6_000) {
      acct.credited = true;
      wallet(w, user.id).walletKobo += 300_000;
      journal(w, {
        userId: user.id,
        kind: "topup",
        direction: "in",
        amountKobo: 300_000,
        label: "Top-up",
      });
      save(w);
    }
    const open = Object.entries(w.allowances)
      .filter(([, a]) => a.userId === user.id && !a.closed)
      .map(([allowanceId, a]) => ({
        allowanceId,
        deviceId: a.deviceId,
        amountKobo: a.amountKobo,
        settledKobo: a.settledKobo,
        expiresAt: iso(a.expiresAt * 1000),
      }));
    return HttpResponse.json({ user, balances: wallet(w, user.id), openAllowances: open });
  }),

  http.post(`${BASE}/devices`, async ({ request }) => {
    const w = load();
    const user = authed(w, request);
    if (!user) return fail("unauthenticated", 401);
    const { devicePublicKey } = (await request.json()) as { devicePublicKey: string };
    if (!/^[0-9a-f]{64}$/.test(devicePublicKey)) return fail("invalid_input", 400);
    const known = w.devices[devicePublicKey];
    if (known && known.userId !== user.id) return fail("forbidden", 409);
    if (known) return HttpResponse.json({ deviceId: known.deviceId });
    const deviceId = uuid();
    w.devices[devicePublicKey] = { deviceId, userId: user.id };
    save(w);
    return HttpResponse.json({ deviceId }, { status: 201 });
  }),

  http.post(`${BASE}/topups/account`, ({ request }) => {
    const w = load();
    const user = authed(w, request);
    if (!user) return fail("unauthenticated", 401);
    if (user.frozen) return fail("account_frozen", 403);
    w.accounts[user.id] ??= { createdAt: now(), credited: false };
    save(w);
    return HttpResponse.json({
      bankName: "Novac Test Bank",
      accountNumber: `90${user.id.replace(/\D/g, "").padEnd(8, "0").slice(0, 8)}`,
      accountName: `Kobo / ${user.name}`,
    });
  }),

  // No Novac page in the mock: the card "pays" at once and the person comes straight back.
  http.post(`${BASE}/topups/card`, async ({ request }) => {
    const w = load();
    const user = authed(w, request);
    if (!user) return fail("unauthenticated", 401);
    if (user.frozen) return fail("account_frozen", 403);
    const { amountKobo } = (await request.json()) as { amountKobo: number };
    const reference = `kobo-ct-${uuid()}`;
    wallet(w, user.id).walletKobo += amountKobo;
    journal(w, {
      userId: user.id,
      kind: "topup",
      direction: "in",
      amountKobo,
      label: "Card top-up",
    });
    save(w);
    const back = new URL(`/app/topup?reference=${reference}&status=successful`, location.origin);
    return HttpResponse.json({ reference, checkoutUrl: back.href });
  }),

  http.get(`${BASE}/transactions`, ({ request }) => {
    const w = load();
    const user = authed(w, request);
    if (!user) return fail("unauthenticated", 401);
    const limit = Number(new URL(request.url).searchParams.get("limit") ?? 20);
    const items = w.journals
      .filter((j) => j.userId === user.id)
      .slice(0, limit)
      .map((j) => ({
        id: j.id,
        kind: j.kind,
        direction: j.direction,
        amountKobo: j.amountKobo,
        label: j.label,
        status: "settled",
        at: iso(j.at),
      }));
    return HttpResponse.json({ items, nextBefore: null });
  }),

  http.post(`${BASE}/allowances`, async ({ request }) => {
    const w = load();
    const user = authed(w, request);
    if (!user) return fail("unauthenticated", 401);
    if (user.role !== "student") return fail("forbidden", 403);
    if (user.frozen) return fail("account_frozen", 403);
    const { deviceId, amountKobo } = (await request.json()) as {
      deviceId: string;
      amountKobo: number;
    };
    const device = Object.entries(w.devices).find(
      ([, d]) => d.deviceId === deviceId && d.userId === user.id,
    );
    if (!device) return fail("not_found", 404);
    if (amountKobo > MAX_ALLOWANCE_KOBO) return fail("allowance_too_large", 400);
    const open = Object.entries(w.allowances).find(([, a]) => a.deviceId === deviceId && !a.closed);
    if (open) return fail("allowance_open", 409, undefined, { allowanceId: open[0] });
    const bal = wallet(w, user.id);
    if (amountKobo > bal.walletKobo) return fail("insufficient_funds", 409);

    const issuedAt = Math.floor(now() / 1000);
    const expiresAt = issuedAt + ALLOWANCE_TTL_SECONDS;
    const allowanceIdBytes = crypto.getRandomValues(new Uint8Array(16));
    const allowanceId = toHex(allowanceIdBytes);
    const maxPaymentKobo = Math.min(MAX_PAYMENT_KOBO, amountKobo);
    const allowance = signAllowance(
      {
        allowanceId: allowanceIdBytes,
        userId: user.id,
        devicePublicKey: fromHex(device[0]),
        amountKobo,
        maxPaymentKobo,
        issuedAt,
        expiresAt,
      },
      MOCK_ISSUER_PRIVATE_KEY,
    );
    bal.walletKobo -= amountKobo;
    bal.offlineReservedKobo += amountKobo;
    w.allowances[allowanceId] = {
      userId: user.id,
      deviceId,
      amountKobo,
      settledKobo: 0,
      expiresAt,
      closed: false,
    };
    journal(w, {
      userId: user.id,
      kind: "allowance_issue",
      direction: "out",
      amountKobo,
      label: "Offline money loaded",
    });
    save(w);
    return HttpResponse.json(
      { allowanceId, allowance, amountKobo, maxPaymentKobo, expiresAt: iso(expiresAt * 1000) },
      { status: 201 },
    );
  }),

  http.post(`${BASE}/allowances/:id/close`, async ({ request, params }) => {
    const w = load();
    const user = authed(w, request);
    if (!user) return fail("unauthenticated", 401);
    const id = String(params.id);
    const a = w.allowances[id];
    if (!a || a.userId !== user.id) return fail("not_found", 404);
    const { tokens } = (await request.json()) as { tokens: string[] };
    const mine = tokens.filter((t) => {
      try {
        return tokenKey(t).allowanceId === id;
      } catch {
        return false;
      }
    });
    const results = settle(w, mine);
    let releasedKobo = 0;
    if (!a.closed) {
      a.closed = true;
      releasedKobo = a.amountKobo - a.settledKobo;
      const bal = wallet(w, user.id);
      bal.offlineReservedKobo -= releasedKobo;
      bal.walletKobo += releasedKobo;
      if (releasedKobo > 0) {
        journal(w, {
          userId: user.id,
          kind: "allowance_release",
          direction: "in",
          amountKobo: releasedKobo,
          label: "Offline money returned",
        });
      }
    }
    save(w);
    return HttpResponse.json({ releasedKobo, settledKobo: a.settledKobo, results });
  }),

  http.post(`${BASE}/settlements`, async ({ request }) => {
    const w = load();
    if (!authed(w, request)) return fail("unauthenticated", 401);
    const { tokens } = (await request.json()) as { tokens: string[] };
    if (!Array.isArray(tokens) || tokens.length < 1 || tokens.length > 100) {
      return fail("invalid_input", 400, "Check tokens: send 1 to 100.");
    }
    const results = settle(w, tokens);
    save(w);
    return HttpResponse.json({ results });
  }),

  http.get(`${BASE}/banks`, () => HttpResponse.json({ banks: BANKS })),

  http.put(`${BASE}/vendor/bank`, async ({ request }) => {
    const w = load();
    const user = authed(w, request);
    if (!user) return fail("unauthenticated", 401);
    if (user.role !== "vendor") return fail("forbidden", 403);
    const { bankCode, accountNumber } = (await request.json()) as {
      bankCode: string;
      accountNumber: string;
    };
    const bank = BANKS.find((b) => b.code === bankCode);
    if (!bank || !/^\d{10}$/.test(accountNumber)) {
      return fail("invalid_input", 400, "Check account number: it should be 10 digits.");
    }
    const saved = {
      bankCode,
      bankName: bank.name,
      accountNumberLast4: accountNumber.slice(-4),
      accountName: user.name.toUpperCase(),
    };
    w.banks[user.id] = saved;
    save(w);
    return HttpResponse.json(saved);
  }),

  http.get(`${BASE}/vendor/summary`, ({ request }) => {
    const w = load();
    const user = authed(w, request);
    if (!user) return fail("unauthenticated", 401);
    const date = new URL(request.url).searchParams.get("date") ?? lagosDate(now());
    const today = w.journals.filter(
      (j) => j.userId === user.id && j.kind === "settlement" && lagosDate(j.at) === date,
    );
    const salesKobo = today.reduce((n, j) => n + j.amountKobo, 0);
    const feesKobo = today.reduce((n, j) => n + (j.feeKobo ?? 0), 0);
    return HttpResponse.json({
      date,
      count: today.length,
      salesKobo,
      feesKobo,
      netKobo: salesKobo - feesKobo,
      pendingKnownKobo: 0,
    });
  }),

  http.get(`${BASE}/payouts`, ({ request }) => {
    const w = load();
    const user = authed(w, request);
    if (!user) return fail("unauthenticated", 401);
    const items = Object.values(w.payouts)
      .filter((p) => p.userId === user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(({ userId: _userId, ...p }) => p);
    return HttpResponse.json({ items });
  }),

  http.post(`${BASE}/payouts`, async ({ request }) => {
    const w = load();
    const user = authed(w, request);
    if (!user) return fail("unauthenticated", 401);
    if (user.frozen) return fail("account_frozen", 403);
    const key = request.headers.get("Idempotency-Key");
    if (!key) return fail("invalid_input", 400, "Check Idempotency-Key: it's required.");
    const existing = w.payouts[key];
    if (existing) {
      const { userId: _userId, ...payout } = existing;
      return HttpResponse.json({ payout }, { status: 201 });
    }
    const { amountKobo } = (await request.json()) as { amountKobo: number };
    if (amountKobo < 50_000) return fail("payout_too_small", 400);
    const bank = w.banks[user.id];
    if (!bank) return fail("bank_not_set", 409);
    const bal = wallet(w, user.id);
    if (amountKobo > bal.walletKobo) return fail("insufficient_funds", 409);
    bal.walletKobo -= amountKobo;
    const payout = {
      id: uuid(),
      status: "succeeded" as const,
      amountKobo,
      bankName: bank.bankName,
      accountNumberLast4: bank.accountNumberLast4,
      createdAt: iso(now()),
    };
    w.payouts[key] = { ...payout, userId: user.id };
    journal(w, {
      userId: user.id,
      kind: "payout",
      direction: "out",
      amountKobo,
      label: `Cash out to ${bank.bankName}`,
    });
    save(w);
    return HttpResponse.json({ payout }, { status: 201 });
  }),

  http.post(`${BASE}/bot/link-code`, ({ request }) => {
    const w = load();
    if (!authed(w, request)) return fail("unauthenticated", 401);
    const code = String(
      100000 + Math.floor((crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32) * 900000),
    );
    return HttpResponse.json({
      code,
      expiresAt: iso(now() + 10 * 60_000),
      botUrl: `https://t.me/kobo_dev_bot?start=${code}`,
    });
  }),

  http.delete(`${BASE}/bot/link`, ({ request }) => {
    const w = load();
    const user = authed(w, request);
    if (!user) return fail("unauthenticated", 401);
    w.users[user.id]!.user.telegramLinked = false;
    save(w);
    return new HttpResponse(null, { status: 204 });
  }),
];

/** Drop-in for fetch(): answers from the handlers, and fails like a real network when offline. */
export async function mockFetch(request: Request): Promise<Response> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    throw new TypeError("Failed to fetch");
  }
  await new Promise((r) => setTimeout(r, 150)); // feel like a network, show skeletons
  const response = await getResponse(handlers, request);
  return response ?? fail("not_found", 404);
}
