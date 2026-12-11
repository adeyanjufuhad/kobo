"use client";
// The wallet shell (WEB-1, WEB-2): static and client-only. Gates on the session kept in
// IndexedDB, sets this phone up once (S3), then provides wallet data to every screen.
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "../../components/ui/Button";
import { Skeleton } from "../../components/ui/Skeleton";
import { AppHeader } from "../../components/wallet/AppHeader";
import { FrozenBanner } from "../../components/wallet/FrozenBanner";
import { WalletProvider } from "../../components/wallet/WalletProvider";
import { ApiError, type User } from "../../lib/api";
import { ensureDevice } from "../../lib/device";
import { useSession } from "../../lib/session";
import * as store from "../../lib/store";
import "./wallet.css";

const PUBLIC = ["/app/login", "/app/register"];

function Loading() {
  return (
    <main className="w-page" aria-busy="true">
      <Skeleton height={28} width="40%" />
      <Skeleton height={56} width="70%" />
      <Skeleton height={120} />
    </main>
  );
}

/** S3: make and register this phone's key, once. */
function DeviceGate({ user, children }: { user: User; children: ReactNode }) {
  const [state, setState] = useState<"checking" | "working" | "offline" | "failed" | "ready">(
    "checking",
  );
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const existing = await store.getDevice();
      if (existing && existing.userId === user.id) {
        if (!cancelled) setState("ready");
        return;
      }
      setState("working");
      try {
        await ensureDevice(user.id);
        if (!cancelled) setState("ready");
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.code === "network") {
          setState("offline");
        } else {
          console.error("[device] setup failed", err);
          setMessage(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
          setState("failed");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user.id, attempt]);

  if (state === "ready") return <>{children}</>;
  if (state === "checking") return <Loading />;
  return (
    <main className="w-page w-center">
      {state === "working" && (
        <p className="w-setup" role="status">
          Setting up this phone…
        </p>
      )}
      {(state === "offline" || state === "failed") && (
        <>
          <p className="w-setup" role="alert">
            {state === "offline" ? "Connect to the internet once to set up this phone." : message}
          </p>
          <Button onClick={() => setAttempt((a) => a + 1)}>Try again</Button>
        </>
      )}
    </main>
  );
}

export default function WalletLayout({ children }: { children: ReactNode }) {
  const session = useSession();
  const pathname = (usePathname() ?? "/app").replace(/\/$/, "");
  const router = useRouter();
  const isPublic = PUBLIC.includes(pathname);

  useEffect(() => {
    if (session.status === "signed_out" && !isPublic) router.replace("/app/login");
    if (session.status === "signed_in" && isPublic) router.replace("/app");
  }, [session.status, isPublic, router]);

  useEffect(() => {
    // Offline-first: the service worker (Serwist) caches the app shell.
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      void navigator.serviceWorker.register("/sw.js").catch((err: unknown) => {
        console.warn("[sw] registration failed", err);
      });
    }
  }, []);

  if (session.status === "loading") return <Loading />;
  if (isPublic) return session.status === "signed_out" ? <>{children}</> : <Loading />;
  if (session.status === "signed_out") return <Loading />;

  return (
    <DeviceGate user={session.user}>
      <WalletProvider user={session.user}>
        <div className="w-shell">
          <AppHeader />
          <FrozenBanner />
          {children}
        </div>
      </WalletProvider>
    </DeviceGate>
  );
}
