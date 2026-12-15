import { describe, expect, it } from "vitest";
import { cashWaiting, expiring, lowOffline, pickNudge, unsynced, type UserFacts } from "./rules";

const NOW = new Date("2026-12-15T06:00:00Z"); // 07:00 Lagos
const H = 3_600_000;
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const ahead = (ms: number) => new Date(NOW.getTime() + ms);

const student = (f: Partial<UserFacts> = {}): UserFacts => ({
  role: "student",
  walletKobo: 0,
  offlineKobo: 0,
  offlineEndsAt: null,
  paidRecently: false,
  lastSyncAt: null,
  lastSyncPendingCount: 0,
  lastPayoutAt: null,
  ...f,
});
const vendor = (f: Partial<UserFacts> = {}): UserFacts => student({ role: "vendor", ...f });

describe("nudge rules", () => {
  it("low_offline: under ₦500 with a recent payment; not at ₦500 or with no payment", () => {
    expect(lowOffline(student({ offlineKobo: 49_900, paidRecently: true }))?.text).toBe(
      "Your offline money is ₦499. Top it up while you have data so you're not stuck at the counter.",
    );
    expect(lowOffline(student({ offlineKobo: 50_000, paidRecently: true }))).toBeNull();
    expect(lowOffline(student({ offlineKobo: 49_900, paidRecently: false }))).toBeNull();
    expect(lowOffline(vendor({ offlineKobo: 0, paidRecently: true }))).toBeNull();
  });

  it("expiring: under 24h left with money on it; not at 25h, not when empty or ended", () => {
    expect(
      expiring(student({ offlineKobo: 120_000, offlineEndsAt: ahead(23 * H) }), NOW)?.text,
    ).toBe("Your offline money (₦1,200) expires tomorrow. Open Kobo with data to renew it.");
    expect(
      expiring(student({ offlineKobo: 120_000, offlineEndsAt: ahead(5 * H) }), NOW)?.text,
    ).toContain("expires today");
    expect(
      expiring(student({ offlineKobo: 120_000, offlineEndsAt: ahead(25 * H) }), NOW),
    ).toBeNull();
    expect(expiring(student({ offlineKobo: 0, offlineEndsAt: ahead(2 * H) }), NOW)).toBeNull();
    expect(expiring(student({ offlineKobo: 120_000, offlineEndsAt: ago(H) }), NOW)).toBeNull();
  });

  it("unsynced: payments waiting and last sync over 24h ago; not at 23h", () => {
    expect(unsynced(vendor({ lastSyncPendingCount: 6, lastSyncAt: ago(25 * H) }), NOW)?.text).toBe(
      "You have 6 payments waiting. Open Kobo with data to collect them.",
    );
    expect(unsynced(vendor({ lastSyncPendingCount: 1, lastSyncAt: ago(25 * H) }), NOW)?.text).toBe(
      "You have 1 payment waiting. Open Kobo with data to collect it.",
    );
    expect(unsynced(vendor({ lastSyncPendingCount: 6, lastSyncAt: ago(23 * H) }), NOW)).toBeNull();
    expect(unsynced(vendor({ lastSyncPendingCount: 0, lastSyncAt: ago(48 * H) }), NOW)).toBeNull();
  });

  it("cash_waiting: over ₦20,000 and no cash-out in 3 days", () => {
    expect(cashWaiting(vendor({ walletKobo: 2_340_000 }), NOW)?.text).toBe(
      "You have ₦23,400 in Kobo. Send /cashout to move it to your bank.",
    );
    expect(cashWaiting(vendor({ walletKobo: 2_000_000 }), NOW)).toBeNull();
    expect(
      cashWaiting(vendor({ walletKobo: 2_340_000, lastPayoutAt: ago(47 * H) }), NOW),
    ).toBeNull();
    expect(
      cashWaiting(vendor({ walletKobo: 2_340_000, lastPayoutAt: ago(73 * H) }), NOW),
    ).not.toBeNull();
    expect(cashWaiting(student({ walletKobo: 9_000_000 }), NOW)).toBeNull();
  });

  it("picks by priority: unsynced, expiring, low_offline, cash_waiting", () => {
    expect(
      pickNudge(
        vendor({ walletKobo: 5_000_000, lastSyncPendingCount: 2, lastSyncAt: ago(30 * H) }),
        NOW,
      )?.rule,
    ).toBe("unsynced");
    expect(
      pickNudge(
        student({ offlineKobo: 30_000, paidRecently: true, offlineEndsAt: ahead(3 * H) }),
        NOW,
      )?.rule,
    ).toBe("expiring");
    expect(pickNudge(student({ offlineKobo: 30_000, paidRecently: true }), NOW)?.rule).toBe(
      "low_offline",
    );
    expect(pickNudge(vendor(), NOW)).toBeNull();
  });
});
