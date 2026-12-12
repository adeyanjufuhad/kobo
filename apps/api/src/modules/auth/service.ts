// Auth business logic: registration, login, PIN hashing/lockout, freezing, devices, bank details.
// Only this module touches `users` and `devices` (ARCHITECTURE.md §3).
import { fromHex, publicKeyFromPrivate, toHex } from "@kobo/engine";
import { isValidPin, type RegisterRequest, type Role, type User } from "@kobo/shared/api";
import { normalisePhone } from "@kobo/shared/phone";
import bcrypt from "bcryptjs";
import { and, eq, isNull } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { getDb, type DbOrTx } from "../../db/client";
import { env } from "../../lib/env";
import { ApiError } from "../../lib/errors";
import { signToken } from "./jwt";
import { devices, users, type UserRow } from "./schema";

const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 15 * 60 * 1000;

export interface BankDetails {
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string | null;
}

export interface DeviceRecord {
  id: string;
  userId: string;
  publicKey: Uint8Array;
}

// PIN hashing (SEC-3: argon2id, bcryptjs fallback if argon2 native binary unavailable) ---------

type Argon2Module = typeof import("argon2");
let argon2Loader: Promise<Argon2Module | null> | undefined;

async function loadArgon2(): Promise<Argon2Module | null> {
  if (!argon2Loader) {
    argon2Loader = import("argon2").catch(() => null);
  }
  return argon2Loader;
}

export async function hashPin(pin: string): Promise<string> {
  const argon2 = await loadArgon2();
  if (argon2) {
    return argon2.hash(pin, { type: argon2.argon2id });
  }
  return bcrypt.hash(pin, 10);
}

export async function verifyPin(pin: string, hash: string): Promise<boolean> {
  if (hash.startsWith("$argon2")) {
    const argon2 = await loadArgon2();
    if (!argon2) {
      console.error("[auth] argon2 is unavailable to verify an argon2 hash");
      throw new ApiError("unavailable", 503);
    }
    return argon2.verify(hash, pin);
  }
  return bcrypt.compare(pin, hash);
}

// Helpers ------------------------------------------------------------------------------------

function toPublicUser(row: UserRow): User {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    role: row.role,
    businessName: row.businessName ?? null,
    frozen: row.frozenAt !== null,
    telegramLinked: row.telegramChatId !== null,
  };
}

function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const direct = (err as { code?: unknown }).code;
  if (direct === "23505") return true;
  const cause = (err as { cause?: { code?: unknown } }).cause;
  return cause?.code === "23505";
}

// Issuer key ---------------------------------------------------------------------------------

let cachedIssuerKey: { privHex: string; pubHex: string } | undefined;

export function getIssuerPublicKeyHex(): string {
  const raw = (process.env.ISSUER_PRIVATE_KEY || env.ISSUER_PRIVATE_KEY || "").trim();
  if (!/^[0-9a-fA-F]{64}$/.test(raw)) {
    console.error("[auth] ISSUER_PRIVATE_KEY is missing or invalid");
    throw new ApiError("unavailable", 503);
  }
  const normalized = raw.toLowerCase();
  if (cachedIssuerKey?.privHex === normalized) {
    return cachedIssuerKey.pubHex;
  }
  const pubHex = toHex(publicKeyFromPrivate(fromHex(normalized)));
  cachedIssuerKey = { privHex: normalized, pubHex };
  return pubHex;
}

// Registration and login ---------------------------------------------------------------------

export async function register(
  input: Omit<RegisterRequest, "role"> & { role: Role },
  tx?: DbOrTx,
): Promise<{ token: string; user: User }> {
  if (input.role === "admin") {
    throw new ApiError("invalid_input", 400, "Check role: choose student or vendor.");
  }

  const name = input.name.trim();
  if (name.length < 2 || name.length > 60) {
    throw new ApiError("invalid_input", 400, "Check name: must be between 2 and 60 characters.");
  }

  const phone = normalisePhone(input.phone);
  if (!phone) {
    throw new ApiError("invalid_input", 400, "Check phone: enter a valid Nigerian mobile number.");
  }

  if (!isValidPin(input.pin)) {
    throw new ApiError(
      "invalid_input",
      400,
      "Check pin: choose a 4-digit PIN that isn't 0000, 1234, or all the same digit.",
    );
  }

  let businessName: string | null = null;
  if (input.role === "vendor") {
    const trimmed = input.businessName?.trim() ?? "";
    if (trimmed.length < 2 || trimmed.length > 40) {
      throw new ApiError(
        "invalid_input",
        400,
        "Check businessName: must be between 2 and 40 characters for vendors.",
      );
    }
    businessName = trimmed;
  }

  const matric = input.matric?.trim() ? input.matric.trim() : null;
  const pinHash = await hashPin(input.pin);
  const db = getDb(tx);
  const id = uuidv7();

  let inserted: UserRow;
  try {
    const rows = await db
      .insert(users)
      .values({
        id,
        name,
        phone,
        matric,
        pinHash,
        role: input.role,
        businessName,
      })
      .returning();
    inserted = rows[0]!;
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new ApiError("phone_taken", 409);
    }
    throw err;
  }

  const user = toPublicUser(inserted);
  const token = await signToken({ sub: user.id, role: user.role });
  return { token, user };
}

export async function login(
  input: { phone: string; pin: string },
  tx?: DbOrTx,
): Promise<{ token: string; user: User }> {
  const phone = normalisePhone(input.phone);
  if (!phone) {
    throw new ApiError("invalid_input", 400, "Check phone: enter a valid Nigerian mobile number.");
  }

  const db = getDb(tx);
  const rows = await db.select().from(users).where(eq(users.phone, phone)).limit(1);
  const row = rows[0];
  if (!row) {
    throw new ApiError("wrong_pin", 401, "That phone number or PIN isn't right.");
  }

  const now = Date.now();
  if (row.pinLockedUntil && row.pinLockedUntil.getTime() > now) {
    throw new ApiError("pin_locked", 429);
  }

  const ok = await verifyPin(input.pin, row.pinHash);
  if (!ok) {
    const nextCount = row.failedPinCount + 1;
    if (nextCount >= MAX_PIN_ATTEMPTS) {
      await db
        .update(users)
        .set({
          failedPinCount: 0,
          pinLockedUntil: new Date(now + PIN_LOCKOUT_MS),
        })
        .where(eq(users.id, row.id));
      throw new ApiError("pin_locked", 429);
    }

    await db
      .update(users)
      .set({
        failedPinCount: nextCount,
        pinLockedUntil: null,
      })
      .where(eq(users.id, row.id));

    const triesLeft = MAX_PIN_ATTEMPTS - nextCount;
    const noun = triesLeft === 1 ? "try" : "tries";
    throw new ApiError("wrong_pin", 401, `That PIN isn't right. ${triesLeft} ${noun} left.`);
  }

  if (row.failedPinCount !== 0 || row.pinLockedUntil !== null) {
    await db
      .update(users)
      .set({
        failedPinCount: 0,
        pinLockedUntil: null,
      })
      .where(eq(users.id, row.id));
  }

  const user = toPublicUser(row);
  const token = await signToken({ sub: user.id, role: user.role });
  return { token, user };
}

// Users, freezing, telegram, sync, bank details ----------------------------------------------

export async function getUser(id: string, tx?: DbOrTx): Promise<User | null> {
  const db = getDb(tx);
  const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return rows[0] ? toPublicUser(rows[0]) : null;
}

export async function freezeUser(id: string, reason: string, tx?: DbOrTx): Promise<void> {
  const db = getDb(tx);
  // Idempotent: keep the original frozenAt / frozenReason if already frozen.
  await db
    .update(users)
    .set({
      frozenAt: new Date(),
      frozenReason: reason,
    })
    .where(and(eq(users.id, id), isNull(users.frozenAt)));
}

export async function unfreezeUser(id: string, tx?: DbOrTx): Promise<void> {
  const db = getDb(tx);
  await db
    .update(users)
    .set({
      frozenAt: null,
      frozenReason: null,
    })
    .where(eq(users.id, id));
}

export async function getUserByTelegramChat(chatId: number, tx?: DbOrTx): Promise<User | null> {
  const db = getDb(tx);
  const rows = await db.select().from(users).where(eq(users.telegramChatId, chatId)).limit(1);
  return rows[0] ? toPublicUser(rows[0]) : null;
}

export async function setTelegramChat(
  userId: string,
  chatId: number | null,
  tx?: DbOrTx,
): Promise<void> {
  const db = getDb(tx);
  await db.update(users).set({ telegramChatId: chatId }).where(eq(users.id, userId));
}

export async function recordSync(
  userId: string,
  pendingCount: number | null,
  tx?: DbOrTx,
): Promise<void> {
  const db = getDb(tx);
  await db
    .update(users)
    .set({
      lastSyncAt: new Date(),
      lastSyncPendingCount: pendingCount,
    })
    .where(eq(users.id, userId));
}

export async function getBankDetails(userId: string, tx?: DbOrTx): Promise<BankDetails | null> {
  const db = getDb(tx);
  const rows = await db
    .select({
      bankCode: users.bankCode,
      bankName: users.bankName,
      bankAccountNumber: users.bankAccountNumber,
      bankAccountName: users.bankAccountName,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const row = rows[0];
  if (!row || !row.bankCode || !row.bankName || !row.bankAccountNumber) {
    return null;
  }
  return {
    bankCode: row.bankCode,
    bankName: row.bankName,
    accountNumber: row.bankAccountNumber,
    accountName: row.bankAccountName ?? null,
  };
}

export async function setBankDetails(
  userId: string,
  details: BankDetails,
  tx?: DbOrTx,
): Promise<void> {
  const db = getDb(tx);
  await db
    .update(users)
    .set({
      bankCode: details.bankCode,
      bankName: details.bankName,
      bankAccountNumber: details.accountNumber,
      bankAccountName: details.accountName,
    })
    .where(eq(users.id, userId));
}

// Devices ------------------------------------------------------------------------------------

export async function registerDevice(
  userId: string,
  devicePublicKeyHex: string,
  label?: string,
  tx?: DbOrTx,
): Promise<{ deviceId: string; created: boolean }> {
  if (!/^[0-9a-fA-F]{64}$/.test(devicePublicKeyHex)) {
    throw new ApiError(
      "invalid_input",
      400,
      "Check devicePublicKey: must be 64 hex characters (32 bytes).",
    );
  }
  const publicKey = fromHex(devicePublicKeyHex.toLowerCase());
  const db = getDb(tx);

  const existing = await db.select().from(devices).where(eq(devices.publicKey, publicKey)).limit(1);

  if (existing[0]) {
    if (existing[0].userId === userId) {
      return { deviceId: existing[0].id, created: false };
    }
    throw new ApiError("forbidden", 409, "That device key already belongs to another account.");
  }

  const deviceId = uuidv7();
  try {
    await db.insert(devices).values({
      id: deviceId,
      userId,
      publicKey,
      label: label?.trim() || null,
    });
    return { deviceId, created: true };
  } catch (err) {
    if (isUniqueViolation(err)) {
      const raced = await db
        .select()
        .from(devices)
        .where(eq(devices.publicKey, publicKey))
        .limit(1);
      if (raced[0]?.userId === userId) {
        return { deviceId: raced[0].id, created: false };
      }
      throw new ApiError("forbidden", 409, "That device key already belongs to another account.");
    }
    throw err;
  }
}

export async function getDevice(deviceId: string, tx?: DbOrTx): Promise<DeviceRecord | null> {
  const db = getDb(tx);
  const rows = await db.select().from(devices).where(eq(devices.id, deviceId)).limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    userId: row.userId,
    publicKey: row.publicKey,
  };
}
