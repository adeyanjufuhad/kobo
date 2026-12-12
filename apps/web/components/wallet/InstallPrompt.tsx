"use client";
// TASK-05 §4: offer to install Kobo on the home screen, but only after it has been useful once
// (offline money loaded or a payment made), never on the first visit.
// - Android/Chrome: keep the beforeinstallprompt event and show "Install Kobo".
// - iPhone: there's no prompt, so show a one-time hint: Share, then Add to Home Screen.
import { Download04Icon } from "@hugeicons/core-free-icons";
import { useEffect, useState } from "react";
import { Icon } from "../ui/Icon";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const READY = "kobo-install-ready";
const DISMISSED = "kobo-install-dismissed";
const IOS_HINT = "kobo-ios-hint-shown";
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // private mode or storage blocked: the prompt just shows again next time
  }
};

// The browser fires beforeinstallprompt once, often before the home screen mounts: keep it.
let deferred: BeforeInstallPromptEvent | null = null;
const waiters = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    waiters.forEach((wake) => wake());
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    waiters.forEach((wake) => wake());
  });
}

/** Call when Kobo just did its job (money loaded, payment made). Unlocks the install offer. */
export function noteInstallMoment(): void {
  write(READY, "1");
}

function standalone(): boolean {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

type Offer = "none" | "install" | "ios";

function currentOffer(): Offer {
  if (standalone() || read(READY) !== "1") return "none";
  const snoozed = Number(read(DISMISSED) ?? 0);
  if (Date.now() - snoozed < SNOOZE_MS) return "none";
  if (deferred) return "install";
  if (isIos() && read(IOS_HINT) !== "1") return "ios";
  return "none";
}

export function InstallPrompt() {
  const [offer, setOffer] = useState<Offer>("none");

  useEffect(() => {
    const update = () => setOffer(currentOffer());
    const timer = window.setTimeout(update, 0);
    waiters.add(update);
    return () => {
      window.clearTimeout(timer);
      waiters.delete(update);
    };
  }, []);

  useEffect(() => {
    // The iPhone hint shows once, ever.
    if (offer === "ios") write(IOS_HINT, "1");
  }, [offer]);

  if (offer === "none") return null;

  const dismiss = () => {
    write(DISMISSED, String(Date.now()));
    setOffer("none");
  };

  const install = async () => {
    const event = deferred;
    if (!event) return;
    deferred = null;
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === "dismissed") write(DISMISSED, String(Date.now()));
    setOffer("none");
  };

  return (
    <div className="w-install" role="status">
      <Icon icon={Download04Icon} size={22} />
      <span className="w-install-text">
        {offer === "install" ? (
          <>
            <strong>Install Kobo</strong> so it opens like an app, even with no network.
          </>
        ) : (
          <>
            <strong>Add Kobo to your home screen.</strong> Tap Share, then Add to Home Screen.
          </>
        )}
      </span>
      {offer === "install" && (
        <button type="button" className="w-install-btn" onClick={() => void install()}>
          Install
        </button>
      )}
      <button type="button" className="w-install-close" onClick={dismiss}>
        Not now
      </button>
    </div>
  );
}
