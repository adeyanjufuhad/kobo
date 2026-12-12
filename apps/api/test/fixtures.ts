// Shared API test fixtures (docs/TESTING.md §3). Other tasks add ledger/allowance fixtures here.
import { generateKeyPair } from "@kobo/engine";
import type { Role, User } from "@kobo/shared/api";
import { normalisePhone } from "@kobo/shared/phone";
import { uuidv7 } from "uuidv7";
import type { Tx } from "../src/db/client";
import { signToken } from "../src/modules/auth/jwt";
import { devices, users } from "../src/modules/auth/schema";
import { hashPin } from "../src/modules/auth/service";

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
