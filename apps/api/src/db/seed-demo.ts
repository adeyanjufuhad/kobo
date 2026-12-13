// The DEMO.md world (Habeeb's TASK-05 §4), run by seed.ts when DEMO_SEED=1. Idempotent: fixed
// ids, top-ups keyed by ref, and the payment history only made once. The history is real: the
// engine signs each payment and settlement settles it, so balances, fees and /today all agree.
import { randomBytes } from "node:crypto";
import {
  createPaymentToken,
  createRequest,
  generateKeyPair,
  newPayerState,
  toHex,
} from "@kobo/engine";
import { isValidPin, type Role } from "@kobo/shared/api";
import { eq } from "drizzle-orm";
import { issueAllowance } from "../modules/allowances";
import { setBankDetails } from "../modules/auth";
import { hashPin, registerDevice } from "../modules/auth/service";
import { postJournal, systemAccount, userAccount } from "../modules/ledger";
import { settleTokens } from "../modules/settlement";
import { getDb } from "./client";
import { allowances, users } from "./schema";

interface DemoUser {
  id: string;
  name: string;
  phone: string;
  role: Role;
  businessName?: string;
  /** Wallet top-up, as a `topup` journal with ref `seed-topup-<n>`. */
  topupKobo?: number;
  bank?: boolean;
}

const id = (n: number) => `0193c8a0-0000-7000-8000-${n.toString().padStart(12, "0")}`;

export const DEMO_USERS = {
  tolu: {
    id: id(1),
    name: "Tolu Adebayo",
    phone: "+2348100000001",
    role: "student",
    topupKobo: 500_000,
  },
  mamaTolu: {
    id: id(2),
    name: "Mama Tolu",
    phone: "+2348100000002",
    role: "vendor",
    businessName: "Mama Tolu's Buttery",
    bank: true,
  },
  seun: {
    id: id(3),
    name: "Seun Bello",
    phone: "+2348100000003",
    role: "vendor",
    businessName: "Seun's Printing",
    bank: true,
  },
  kemi: {
    id: id(4),
    name: "Kemi Ade",
    phone: "+2348100000004",
    role: "student",
    topupKobo: 200_000,
  },
  admin: { id: id(5), name: "Kobo Admin", phone: "+2348100000005", role: "admin" },
} satisfies Record<string, DemoUser>;

/** Students whose payments make Mama Tolu's day: 9 payments, ₦14,200 in all. */
const HISTORY: { user: DemoUser; payments: number[] }[] = [
  {
    user: {
      id: id(11),
      name: "Ada Obi",
      phone: "+2348100000011",
      role: "student",
      topupKobo: 600_000,
    },
    payments: [150_000, 200_000, 120_000],
  },
  {
    user: {
      id: id(12),
      name: "Bayo Ade",
      phone: "+2348100000012",
      role: "student",
      topupKobo: 600_000,
    },
    payments: [180_000, 100_000, 200_000],
  },
  {
    user: {
      id: id(13),
      name: "Chidi Eze",
      phone: "+2348100000013",
      role: "student",
      topupKobo: 600_000,
    },
    payments: [160_000, 150_000, 160_000],
  },
];

async function ensureUser(u: DemoUser, pinHash: string): Promise<void> {
  await getDb()
    .insert(users)
    .values({
      id: u.id,
      name: u.name,
      phone: u.phone,
      pinHash,
      role: u.role,
      businessName: u.businessName ?? null,
    })
    .onConflictDoNothing();
  if (u.bank) {
    await setBankDetails(u.id, {
      bankCode: "058",
      bankName: "GTBank",
      accountNumber: `012345${u.id.slice(-4)}`,
      accountName: (u.businessName ?? u.name).toUpperCase(),
    });
  }
  if (u.topupKobo) {
    await postJournal("topup", `seed-topup-${u.id.slice(-2)}`, [
      { accountId: await systemAccount("novac_clearing"), amountKobo: -u.topupKobo },
      { accountId: await userAccount(u.id, "wallet"), amountKobo: u.topupKobo },
    ]);
  }
}

/** One student loads offline money and pays the vendor; the vendor's phone uploads the tokens. */
async function payHistory(
  payer: DemoUser,
  vendor: DemoUser,
  amounts: number[],
  now: Date,
): Promise<void> {
  const [existing] = await getDb()
    .select({ id: allowances.id })
    .from(allowances)
    .where(eq(allowances.userId, payer.id))
    .limit(1);
  if (existing) return;

  const keys = generateKeyPair((n) => new Uint8Array(randomBytes(n)));
  const { deviceId } = await registerDevice(payer.id, toHex(keys.publicKey), "Seeded phone");
  const total = amounts.reduce((n, a) => n + a, 0);
  const issued = await issueAllowance(payer.id, deviceId, total, now);
  let state = newPayerState(issued.allowance);
  const tokens: string[] = [];
  const seconds = Math.floor(now.getTime() / 1000);
  for (const amountKobo of amounts) {
    const request = createRequest({
      vendorId: vendor.id,
      vendorName: vendor.businessName ?? vendor.name,
      amountKobo,
      requestId: new Uint8Array(randomBytes(8)),
      now: seconds,
    });
    const paid = createPaymentToken(state, request, keys.privateKey, seconds);
    if (!paid.ok) throw new Error(`[seed] payment failed: ${paid.error}`);
    state = paid.state;
    tokens.push(paid.token);
  }
  const results = await settleTokens(tokens, { userId: vendor.id, pendingCount: 0 }, now);
  const bad = results.filter((r) => r.status !== "settled");
  if (bad.length > 0) throw new Error(`[seed] ${bad.length} seeded payments didn't settle`);
}

export interface DemoLogin {
  name: string;
  role: Role;
  phone: string;
}

export async function seedDemo(pin: string, now: Date = new Date()): Promise<DemoLogin[]> {
  if (!isValidPin(pin)) {
    throw new Error("[seed] DEMO_PIN must be 4 digits, not 0000, 1234 or all the same digit");
  }
  const pinHash = await hashPin(pin);
  for (const u of Object.values(DEMO_USERS)) await ensureUser(u, pinHash);
  for (const { user, payments } of HISTORY) {
    await ensureUser(user, pinHash);
    await payHistory(user, DEMO_USERS.mamaTolu, payments, now);
  }
  return Object.values(DEMO_USERS).map((u: DemoUser) => ({
    name: u.businessName ?? u.name,
    role: u.role,
    phone: u.phone,
  }));
}
