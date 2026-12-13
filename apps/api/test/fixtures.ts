// Shared API test fixtures (docs/TESTING.md §3). Other tasks add ledger/allowance fixtures here.
import { randomBytes } from "node:crypto";
import {
  createPaymentToken,
  createRequest,
  generateKeyPair,
  newPayerState,
  type PayerState,
} from "@kobo/engine";
import type { Role, User } from "@kobo/shared/api";
import { normalisePhone } from "@kobo/shared/phone";
import { uuidv7 } from "uuidv7";
import type { Tx } from "../src/db/client";
import { signToken } from "../src/modules/auth/jwt";
import { devices, users } from "../src/modules/auth/schema";
import { hashPin } from "../src/modules/auth/service";
import { allowanceCheck, issueAllowance } from "../src/modules/allowances";
import { ledgerCheck, postJournal, systemAccount, userAccount } from "../src/modules/ledger";

let phoneSeq = 10_000_000;

function nextPhone(): string {
  phoneSeq += 1;
  return `+23480${String(phoneSeq).padStart(8, "0")}`;
}

export interface CreateUserOptions {
  role?: Role;
  name?: string;
  phone?: string;
  pin?: string;
  matric?: string | null;
  businessName?: string | null;
  frozen?: boolean;
  frozenReason?: string;
}

export async function createUser(tx: Tx, opts: CreateUserOptions = {}): Promise<User> {
  const role: Role = opts.role ?? "student";
  const name = opts.name ?? (role === "vendor" ? "Mama Tolu" : "Tolu Adebayo");
  const rawPhone = opts.phone ?? nextPhone();
  const phone = normalisePhone(rawPhone) ?? rawPhone;
  const pin = opts.pin ?? "4821";
  const pinHash = await hashPin(pin);
  const businessName =
    opts.businessName !== undefined
      ? opts.businessName
      : role === "vendor"
        ? "Mama Tolu Foods"
        : null;
  const id = uuidv7();
  const frozenAt = opts.frozen ? new Date() : null;
  const frozenReason = opts.frozen ? (opts.frozenReason ?? "test_freeze") : null;

  const [row] = await tx
    .insert(users)
    .values({
      id,
      name,
      phone,
      matric: opts.matric ?? null,
      pinHash,
      role,
      businessName,
      frozenAt,
      frozenReason,
    })
    .returning();

  return {
    id: row!.id,
    name: row!.name,
    phone: row!.phone,
    role: row!.role,
    businessName: row!.businessName ?? null,
    frozen: row!.frozenAt !== null,
    telegramLinked: row!.telegramChatId !== null,
  };
}

export async function createDevice(
  tx: Tx,
  userId: string,
  opts?: { label?: string },
): Promise<{ deviceId: string; privateKey: Uint8Array; publicKey: Uint8Array }> {
  const { privateKey, publicKey } = generateKeyPair();
  const deviceId = uuidv7();
  await tx.insert(devices).values({
    id: deviceId,
    userId,
    publicKey,
    label: opts?.label ?? "Test Phone",
  });
  return { deviceId, privateKey, publicKey };
}

export async function authHeader(
  user: Pick<User, "id" | "role">,
): Promise<{ Authorization: string }> {
  const token = await signToken({ sub: user.id, role: user.role });
  return { Authorization: `Bearer ${token}` };
}

// Offline money (TASK-04) -------------------------------------------------------------------

/** A phone number no other test file will pick, so parallel files never wait on each other. */
export function uniquePhone(): string {
  return `+23481${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
}

/** Puts money in a user's wallet as a Novac top-up would. */
export async function fundWallet(tx: Tx, userId: string, amountKobo: number): Promise<void> {
  await postJournal(
    "topup",
    `test-${uuidv7()}`,
    [
      { accountId: await systemAccount("novac_clearing", tx), amountKobo: -amountKobo },
      { accountId: await userAccount(userId, "wallet", tx), amountKobo },
    ],
    { tx },
  );
}

/** A student with a phone, a funded wallet and an allowance loaded on that phone. */
export async function issueTestAllowance(
  tx: Tx,
  opts: { fundKobo?: number; amountKobo?: number; now?: Date } = {},
): Promise<{
  payer: User;
  device: { deviceId: string; privateKey: Uint8Array; publicKey: Uint8Array };
  allowanceId: string;
  state: PayerState;
}> {
  const payer = await createUser(tx, { role: "student", phone: uniquePhone() });
  const device = await createDevice(tx, payer.id);
  await fundWallet(tx, payer.id, opts.fundKobo ?? 500_000);
  const issued = await issueAllowance(
    payer.id,
    device.deviceId,
    opts.amountKobo ?? 200_000,
    opts.now,
  );
  return { payer, device, allowanceId: issued.allowanceId, state: newPayerState(issued.allowance) };
}

/** The payer pays `vendor` offline: a request from the vendor, a signed token from the payer. */
export function payOffline(
  state: PayerState,
  privateKey: Uint8Array,
  vendor: Pick<User, "id" | "name" | "businessName">,
  amountKobo: number,
  now: Date = new Date(),
): { token: string; state: PayerState } {
  const seconds = Math.floor(now.getTime() / 1000);
  const request = createRequest({
    vendorId: vendor.id,
    vendorName: vendor.businessName ?? vendor.name,
    amountKobo,
    requestId: new Uint8Array(randomBytes(8)),
    now: seconds,
  });
  const paid = createPaymentToken(state, request, privateKey, seconds);
  if (!paid.ok) throw new Error(`payOffline: ${paid.error}`);
  return { token: paid.token, state: paid.state };
}

/** PAYMENTS.md §2.5 invariants plus allowances' settled_kobo (§9 item 11). */
export async function expectMoneyInvariants(tx: Tx): Promise<void> {
  const ledger = await ledgerCheck(tx);
  const problems = [...ledger.problems, ...(await allowanceCheck(tx))];
  if (problems.length) throw new Error(`money invariants broken:\n${problems.join("\n")}`);
}
