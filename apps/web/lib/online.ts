"use client";
// Network state for the OfflinePill and Needs-data buttons: navigator.onLine, corrected by
// what actually happens to requests (a captive Wi-Fi says "online" but answers nothing).
import { useSyncExternalStore } from "react";

type Listener = () => void;
const listeners = new Set<Listener>();
let failedSinceLastSuccess = false;
let syncing = false;

function emit(): void {
  for (const l of listeners) l();
}

/** Called by api.ts after every request: true if the server answered at all. */
export function reportNetwork(answered: boolean): void {
  if (failedSinceLastSuccess === !answered) return;
  failedSinceLastSuccess = !answered;
  emit();
}

/** Called by sync.ts while it uploads. */
export function setSyncing(value: boolean): void {
  if (syncing === value) return;
  syncing = value;
  emit();
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  const onChange = () => {
    if (navigator.onLine) failedSinceLastSuccess = false;
    emit();
  };
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

export function isOnline(): boolean {
  return typeof navigator === "undefined" ? true : navigator.onLine && !failedSinceLastSuccess;
}

export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, isOnline, () => true);
}

export function useSyncing(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => syncing,
    () => false,
  );
}
