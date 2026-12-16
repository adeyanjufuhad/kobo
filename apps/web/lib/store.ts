// Everything the phone keeps, in IndexedDB database "kobo" (TASK-03 §1).
// Browser-only (WEB-3): call these from effects and event handlers, never at module top level.
import type { PayerState } from "@kobo/engine";
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { User } from "./api";

export interface SessionRecord {
  token: string;
  user: User;
  /** sha256(pin + userId), hex. Guards this phone only; the server never sees it. */
  pinHash: string;
}

export interface DeviceRecord {
  deviceId: string;
  /** Whose device this is, so another person logging in on this browser gets their own key. */
  userId: string;
  privateKey: Uint8Array;
  publicKey: Uint8Array;
}

export type OutboxStatus = "waiting" | "settled" | "rejected";

export interface OutboxItem {
  token: string;
  /** Unix seconds. */
  receivedAt: number;
  amountKobo: number;
  status: OutboxStatus;
  reason?: string;
}

/** What the payer saw when paying, kept so lists can show a name (tokens carry only ids). */
export interface SentPayment {
  token: string;
  vendorName: string;
  amountKobo: number;
  /** Unix seconds. */
  at: number;
}

interface KoboDB extends DBSchema {
  session: { key: "current"; value: SessionRecord };
  keys: { key: "device"; value: DeviceRecord };
  allowances: { key: string; value: PayerState };
  outbox: { key: string; value: OutboxItem };
  received: { key: string; value: true };
  cache: { key: string; value: unknown };
}

const STORES = ["session", "keys", "allowances", "outbox", "received", "cache"] as const;

let dbPromise: Promise<IDBPDatabase<KoboDB>> | null = null;

function db(): Promise<IDBPDatabase<KoboDB>> {
  dbPromise ??= openDB<KoboDB>("kobo", 1, {
    upgrade(d) {
      for (const name of STORES) d.createObjectStore(name);
    },
  });
  return dbPromise;
}

/** Tests only: forget the open connection so a fresh fake database is used. */
export function resetStoreConnection(): void {
  dbPromise = null;
}

// Session -----------------------------------------------------------------

export async function getSession(): Promise<SessionRecord | undefined> {
  return (await db()).get("session", "current");
}

export async function setSession(s: SessionRecord): Promise<void> {
  await (await db()).put("session", s, "current");
}

export async function clearSession(): Promise<void> {
  const d = await db();
  const tx = d.transaction(["session", "cache"], "readwrite");
  await Promise.all([tx.objectStore("session").clear(), tx.objectStore("cache").clear(), tx.done]);
  memory.shownToken = undefined;
  setPendingRequest(undefined);
  setReceiveResult(undefined);
}

// Device keys --------------------------------------------------------------

export async function getDevice(): Promise<DeviceRecord | undefined> {
  return (await db()).get("keys", "device");
}

export async function setDevice(d: DeviceRecord): Promise<void> {
  await (await db()).put("keys", d, "device");
}

/** Drop everything that belonged to another person's device (their payments have synced). */
export async function clearDeviceData(): Promise<void> {
  const d = await db();
  const tx = d.transaction(["keys", "allowances", "outbox", "received"], "readwrite");
  await Promise.all([
    tx.objectStore("keys").clear(),
    tx.objectStore("allowances").clear(),
    tx.objectStore("outbox").clear(),
    tx.objectStore("received").clear(),
    tx.done,
  ]);
}

// Offline money (payer) ----------------------------------------------------

export async function getAllowances(): Promise<PayerState[]> {
  return (await db()).getAll("allowances");
}

/** The allowance this phone pays from: the newest one that isn't closed. */
export async function getOpenAllowance(): Promise<PayerState | undefined> {
  const all = await getAllowances();
  return all.filter((a) => !a.closed).sort((a, b) => b.expiresAt - a.expiresAt)[0];
}

/** WEB-5: resolves only once the new state is on disk. Callers await it before showing a QR. */
export async function saveAllowance(state: PayerState): Promise<void> {
  await (await db()).put("allowances", state, state.allowanceId);
}

// Received payments (vendor) ----------------------------------------------

export const receivedKey = (allowanceId: string, seq: number) => `${allowanceId}:${seq}`;

/** The received set, loaded up front because verifyPaymentToken's hasSeen is synchronous. */
export async function getReceivedKeys(): Promise<Set<string>> {
  return new Set(await (await db()).getAllKeys("received"));
}

/** Outbox item and received marker in one transaction, so a crash can't keep one without the other. */
export async function receivePayment(
  item: OutboxItem,
  allowanceId: string,
  seq: number,
): Promise<void> {
  const d = await db();
  const tx = d.transaction(["outbox", "received"], "readwrite");
  const writes: Promise<unknown>[] = [];
  try {
    writes.push(tx.objectStore("outbox").put(item, item.token));
    writes.push(tx.objectStore("received").put(true, receivedKey(allowanceId, seq)));
    await Promise.all([...writes, tx.done]);
  } catch (err) {
    // All or nothing: a payment in the outbox but not in `received` could be accepted twice.
    for (const w of writes) w.catch(() => undefined);
    try {
      tx.abort();
    } catch {
      // Already finished or aborted.
    }
    await tx.done.catch(() => undefined);
    throw err;
  }
}

export async function getOutbox(): Promise<OutboxItem[]> {
  const items = await (await db()).getAll("outbox");
  return items.sort((a, b) => b.receivedAt - a.receivedAt);
}

export async function updateOutbox(
  token: string,
  patch: Pick<OutboxItem, "status" | "reason">,
): Promise<void> {
  const d = await db();
  const tx = d.transaction("outbox", "readwrite");
  const current = await tx.store.get(token);
  if (current) await tx.store.put({ ...current, ...patch }, token);
  await tx.done;
}

// Cache: last good API answers, and names for sent payments ----------------

export async function getCache<T>(key: string): Promise<T | undefined> {
  return (await (await db()).get("cache", key)) as T | undefined;
}

export async function setCache(key: string, value: unknown): Promise<void> {
  await (await db()).put("cache", value, key);
}

export async function getSentPayments(): Promise<SentPayment[]> {
  return (await getCache<SentPayment[]>("sent")) ?? [];
}

export async function addSentPayment(p: SentPayment): Promise<void> {
  await setCache("sent", [p, ...(await getSentPayments())]);
}

export interface PendingRequest {
  text: string;
  amountKobo: number;
  vendorId?: string;
}

export type ReceiveResult =
  | { ok: true; token: string; amountKobo: number }
  | { ok: false; message: string };

const PENDING_REQUEST_KEY = "kobo:pending-request";
const RECEIVE_RESULT_KEY = "kobo:receive-result";

function readSessionJson<T>(key: string): T | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}

function writeSessionJson(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    if (value === undefined) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage blocked or full; in-memory hand-off still works for soft navigations.
  }
}

/**
 * Hand-offs between screens that must not go in the URL (tokens).
 * The vendor's open request and scan result are also mirrored to sessionStorage so they survive
 * Next.js offline hard-navigation fallbacks and tab reloads without bouncing back to /app/receive.
 */
export const memory: {
  shownToken?: { token: string; vendorName: string; amountKobo: number };
  pendingRequest?: PendingRequest;
  receiveResult?: ReceiveResult;
} = {};

export function getPendingRequest(): PendingRequest | undefined {
  if (memory.pendingRequest) return memory.pendingRequest;
  const saved = readSessionJson<PendingRequest>(PENDING_REQUEST_KEY);
  if (
    saved &&
    typeof saved.text === "string" &&
    typeof saved.amountKobo === "number" &&
    Number.isInteger(saved.amountKobo)
  ) {
    memory.pendingRequest = saved;
    return saved;
  }
  return undefined;
}

export function setPendingRequest(value: PendingRequest | undefined): void {
  memory.pendingRequest = value;
  writeSessionJson(PENDING_REQUEST_KEY, value);
}

export function getReceiveResult(): ReceiveResult | undefined {
  if (memory.receiveResult) return memory.receiveResult;
  const saved = readSessionJson<ReceiveResult>(RECEIVE_RESULT_KEY);
  if (
    saved &&
    typeof saved.ok === "boolean" &&
    (saved.ok
      ? typeof saved.token === "string" && typeof saved.amountKobo === "number"
      : typeof saved.message === "string")
  ) {
    memory.receiveResult = saved;
    return saved;
  }
  return undefined;
}

export function setReceiveResult(value: ReceiveResult | undefined): void {
  memory.receiveResult = value;
  writeSessionJson(RECEIVE_RESULT_KEY, value);
}
