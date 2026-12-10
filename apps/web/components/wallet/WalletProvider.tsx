"use client";
// What every wallet screen needs: the user, cached balances, this phone's offline money
// and outbox. Reads IndexedDB first (works offline), then refreshes from the API.
import type { PayerState } from "@kobo/engine";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, ApiError, type MeResponse, type User } from "../../lib/api";
import { nowSeconds } from "../../lib/device";
import { isOnline } from "../../lib/online";
import { logout, updateUser } from "../../lib/session";
import * as store from "../../lib/store";
import { pendingCount, syncNow } from "../../lib/sync";

export interface WalletState {
  user: User;
  me?: MeResponse;
  /** The open offline money on this phone, if any. */
  payer?: PayerState;
  /** What's left to spend offline right now (0 once expired). */
  readyKobo: number;
  outbox: store.OutboxItem[];
  sent: store.SentPayment[];
  pending: number;
  /** True once local data has been read at least once. */
  loaded: boolean;
  /** Re-read local data, and the API when online. */
  refresh: () => Promise<void>;
  /** Upload what's waiting, then refresh. */
  sync: () => Promise<void>;
}

const Ctx = createContext<WalletState | null>(null);

export function useWallet(): WalletState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWallet outside WalletProvider");
  return v;
}

export function leftKobo(p: PayerState | undefined): number {
  if (!p || p.closed || nowSeconds() > p.expiresAt) return 0;
  return p.amountKobo - p.cumulativeKobo;
}

export function WalletProvider({ user, children }: { user: User; children: ReactNode }) {
  const [me, setMe] = useState<MeResponse>();
  const [payer, setPayer] = useState<PayerState>();
  const [outbox, setOutbox] = useState<store.OutboxItem[]>([]);
  const [sent, setSent] = useState<store.SentPayment[]>([]);
  const [pending, setPending] = useState(0);
  const [loaded, setLoaded] = useState(false);

  const readLocal = useCallback(async () => {
    const [p, o, s, n, cached] = await Promise.all([
      store.getOpenAllowance(),
      store.getOutbox(),
      store.getSentPayments(),
      pendingCount(),
      store.getCache<MeResponse>("me"),
    ]);
    setPayer(p);
    setOutbox(o);
    setSent(s);
    setPending(n);
    if (cached && cached.user.id === user.id) setMe(cached);
    setLoaded(true);
  }, [user.id]);

  const refresh = useCallback(async () => {
    await readLocal();
    if (!isOnline()) return;
    try {
      const fresh = await api.me();
      await store.setCache("me", fresh);
      setMe(fresh);
      if (JSON.stringify(fresh.user) !== JSON.stringify(user)) await updateUser(fresh.user);
    } catch (err) {
      if (err instanceof ApiError && err.code === "unauthenticated") {
        await logout();
        return;
      }
      if (!(err instanceof ApiError && err.code === "network")) {
        console.warn("[wallet] couldn't refresh balances", err);
      }
    }
  }, [readLocal, user]);

  const sync = useCallback(async () => {
    await syncNow();
    await refresh();
  }, [refresh]);

  useEffect(() => {
    // Read what's on the phone, then upload anything waiting if there's a connection.
    // refresh only sets state after awaiting IndexedDB, never synchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh().then(async () => {
      if (isOnline() && (await pendingCount()) > 0) await sync();
    });
    const onOnline = () => void sync();
    window.addEventListener("online", onOnline);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // Run once per signed-in user; refresh is stable for a user.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const value = useMemo<WalletState>(
    () => ({
      user: me?.user ?? user,
      me,
      payer,
      readyKobo: leftKobo(payer),
      outbox,
      sent,
      pending,
      loaded,
      refresh,
      sync,
    }),
    [user, me, payer, outbox, sent, pending, loaded, refresh, sync],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
