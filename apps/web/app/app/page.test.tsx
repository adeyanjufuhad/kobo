import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WalletState } from "../../components/wallet/WalletProvider";
import { api } from "../../lib/api";
import { makeState, user } from "../../test/fixtures";

const state = vi.hoisted(() => ({ wallet: null as WalletState | null }));

vi.mock("../../components/wallet/WalletProvider", async (actual) => ({
  ...(await actual<typeof import("../../components/wallet/WalletProvider")>()),
  useWallet: () => state.wallet!,
}));

vi.mock("../../lib/online", () => ({ useOnline: () => false }));

const { default: Home } = await import("./page");

function makeWallet(over: Partial<WalletState> = {}): WalletState {
  const payer = makeState({ amountKobo: 200_000 });
  const u = over.user ?? user();
  return {
    user: u,
    me: {
      user: u,
      balances: { walletKobo: 300_000, offlineReservedKobo: 200_000 },
      openAllowances: [],
    },
    payer,
    readyKobo: 200_000,
    outbox: [],
    sent: [],
    pending: 0,
    loaded: true,
    refresh: async () => undefined,
    sync: async () => undefined,
    ...over,
  };
}

describe("S4 / S11 wallet home", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api, "transactions").mockResolvedValue({ items: [] });
    vi.spyOn(api, "vendorSummary").mockResolvedValue({
      date: "2026-12-15",
      salesKobo: 0,
      feesKobo: 0,
      netKobo: 0,
      count: 0,
      pendingKnownKobo: 0,
    });
  });

  it("shows ready-to-spend copy and an active Pay link for an active student", () => {
    state.wallet = makeWallet();
    render(<Home />);

    expect(screen.getByText("Ready to spend at any Kobo vendor, with no data.")).toBeTruthy();
    const pay = screen.getByRole("link", { name: /Pay/ });
    expect(pay.getAttribute("href")).toBe("/app/pay/scan");
  });

  it("shows a calm paused message instead of ready-to-spend when a student account is paused", () => {
    state.wallet = makeWallet({ user: user({ frozen: true }) });
    render(<Home />);

    expect(screen.queryByText(/Ready to spend at any Kobo vendor/)).toBeNull();
    expect(screen.getByText("Your account is paused while a person checks.")).toBeTruthy();
    expect(screen.getByText("Payments are on hold")).toBeTruthy();
    const pay = screen.getByRole("button", { name: /Pay/ });
    expect((pay as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows the paused message and disables Load when a paused student has no offline money", () => {
    state.wallet = makeWallet({
      user: user({ frozen: true }),
      payer: undefined,
      readyKobo: 0,
    });
    render(<Home />);

    expect(screen.getByText("Your account is paused while a person checks.")).toBeTruthy();
    expect(screen.queryByText(/Load some from your wallet/)).toBeNull();
    const load = screen.getByRole("button", { name: "Load" });
    expect((load as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows the paused message and hides Cash out for a paused vendor", () => {
    state.wallet = makeWallet({
      user: user({ role: "vendor", businessName: "Mama Tolu's Buttery", frozen: true }),
      payer: undefined,
      readyKobo: 0,
    });
    render(<Home />);

    expect(screen.getByText("Your account is paused while a person checks.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Cash out" })).toBeNull();
  });
});
