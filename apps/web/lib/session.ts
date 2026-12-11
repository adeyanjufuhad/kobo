"use client";
// The signed-in person: JWT and user in IndexedDB (ARCHITECTURE.md §7.3). No cookies (WEB-2).
import { useEffect, useSyncExternalStore } from "react";
import { setTokenSource, type AuthResponse, type User } from "./api";
import * as store from "./store";

setTokenSource(async () => (await store.getSession())?.token);

export type SessionState =
  | { status: "loading" }
  | { status: "signed_out" }
  | { status: "signed_in"; token: string; user: User; pinHash: string };

let state: SessionState = { status: "loading" };
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function set(next: SessionState): void {
  state = next;
  for (const l of listeners) l();
}

export function loadSession(): Promise<void> {
  loading ??= store.getSession().then(
    (s) => set(s ? { status: "signed_in", ...s } : { status: "signed_out" }),
    (err: unknown) => {
      console.error("[session] couldn't read the session", err);
      set({ status: "signed_out" });
    },
  );
  return loading;
}

export function useSession(): SessionState {
  const current = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
  useEffect(() => {
    void loadSession();
  }, []);
  return current;
}

/** The current session, or throws. For pages already behind the layout's gate. */
export function currentSession(): Extract<SessionState, { status: "signed_in" }> {
  if (state.status !== "signed_in") throw new Error("not signed in");
  return state;
}

export async function hashPin(pin: string, userId: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pin + userId));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function checkPin(pin: string): Promise<boolean> {
  const s = currentSession();
  return (await hashPin(pin, s.user.id)) === s.pinHash;
}

/** After register or log in. Forgets another person's device data on this browser. */
export async function signIn(auth: AuthResponse, pin: string): Promise<void> {
  const device = await store.getDevice();
  if (device && device.userId !== auth.user.id) await store.clearDeviceData();
  const record = { token: auth.token, user: auth.user, pinHash: await hashPin(pin, auth.user.id) };
  await store.setSession(record);
  loading = Promise.resolve();
  set({ status: "signed_in", ...record });
}

/** Keep the stored user in step with GET /v1/me (frozen, telegramLinked, names). */
export async function updateUser(user: User): Promise<void> {
  const s = await store.getSession();
  if (!s) return;
  const record = { ...s, user };
  await store.setSession(record);
  set({ status: "signed_in", ...record });
}

/**
 * Log out of this phone. Device keys and offline money stay (S18): the caller has already
 * checked that nothing is waiting to sync.
 */
export async function logout(): Promise<void> {
  await store.clearSession();
  loading = Promise.resolve();
  set({ status: "signed_out" });
}
