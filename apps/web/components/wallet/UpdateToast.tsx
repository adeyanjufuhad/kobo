"use client";
// TASK-05 §3.4: when a new service worker is waiting, offer "Reload". The new version takes over
// only when the person taps it, and never while a QR is on screen (useHoldUpdates).
import { useEffect, useState, useSyncExternalStore } from "react";

let holds = 0;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const emit = () => listeners.forEach((listener) => listener());

/** Call from any screen that must not reload under the person (QR shown, payment in progress). */
export function useHoldUpdates(): void {
  useEffect(() => {
    holds++;
    emit();
    return () => {
      holds--;
      emit();
    };
  }, []);
}

function useHeld(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => holds > 0,
    () => false,
  );
}

export function UpdateToast() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [reloading, setReloading] = useState(false);
  const held = useHeld();

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    let cancelled = false;
    let registration: ServiceWorkerRegistration | undefined;

    const watch = (worker: ServiceWorker | null) => {
      if (!worker) return;
      const check = () => {
        // Only an update: the very first install has no controller and needs no reload.
        if (!cancelled && worker.state === "installed" && navigator.serviceWorker.controller) {
          setWaiting(worker);
        }
      };
      check();
      worker.addEventListener("statechange", check);
    };
    const onUpdateFound = () => watch(registration?.installing ?? null);

    // Look for a new version when the app comes back to the front.
    const onVisible = () => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        void registration?.update().catch(() => undefined);
      }
    };

    void navigator.serviceWorker.ready.then((ready) => {
      if (cancelled) return;
      registration = ready;
      watch(ready.waiting);
      ready.addEventListener("updatefound", onUpdateFound);
    });
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      registration?.removeEventListener("updatefound", onUpdateFound);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  if (!waiting || held) return null;

  const reload = () => {
    setReloading(true);
    navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), {
      once: true,
    });
    waiting.postMessage({ type: "SKIP_WAITING" });
  };

  return (
    <div className="w-update" role="status">
      <span>A new version is ready.</span>
      <button type="button" className="w-update-btn" onClick={reload} disabled={reloading}>
        {reloading ? "Reloading…" : "Reload"}
      </button>
    </div>
  );
}
