import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as store from "../lib/store";
import { makeRequest, makeState, user } from "./fixtures";

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: nav.push, back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
  usePathname: () => "/app/pay/confirm",
}));

vi.mock("../lib/session", () => ({ checkPin: vi.fn(async () => true) }));

vi.mock("../components/wallet/WalletProvider", async (actual) => ({
  ...(await actual<typeof import("../components/wallet/WalletProvider")>()),
  useWallet: () => ({ user: user(), readyKobo: 100_000, refresh: async () => undefined }),
}));

// Lets a test hold the payer-state write open to see what the screen does meanwhile.
const gate = vi.hoisted(() => ({ hold: null as Promise<void> | null }));
vi.mock("../lib/store", async (actual) => {
  const real = await actual<typeof import("../lib/store")>();
  return {
    ...real,
    // Bytes read back from fake-indexeddb come from Node's realm, which fails the engine's
    // `instanceof Uint8Array` under jsdom. Browsers don't have two realms, so hand the key over.
    getDevice: async () => ({
      deviceId: "dev-1",
      userId: "0190f5a0-0000-7000-8000-000000000001",
      privateKey: new Uint8Array(32).fill(0x02),
      publicKey: new Uint8Array(0),
    }),
    saveAllowance: vi.fn(async (s: Parameters<typeof real.saveAllowance>[0]) => {
      if (gate.hold) await gate.hold;
      return real.saveAllowance(s);
    }),
  };
});

const { default: PayConfirm } = await import("../app/app/pay/confirm/page");

async function setUp(allowanceKobo: number, requestKobo: number) {
  const state = makeState({ amountKobo: allowanceKobo });
  await store.saveAllowance(state);
  nav.search = `r=${encodeURIComponent(makeRequest({ amountKobo: requestKobo }))}`;
}

async function enterPin() {
  const u = userEvent.setup();
  for (const d of ["1", "2", "3", "4"]) await u.click(screen.getByRole("button", { name: d }));
}

describe("S8 pay confirm", () => {
  beforeEach(() => {
    nav.replace.mockReset();
    gate.hold = null;
  });

  it("doesn't show the QR until the payer state is saved (WEB-5)", async () => {
    await setUp(200_000, 80_000);
    let release!: () => void;
    gate.hold = new Promise((r) => (release = r));
    render(<PayConfirm />);
    expect(screen.getByText("Mama Tolu")).toBeTruthy();

    await enterPin();
    await waitFor(() => expect(store.saveAllowance).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(nav.replace).not.toHaveBeenCalled();
    expect(store.memory.shownToken).toBeUndefined();

    release();
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/app/pay/show"));
    const saved = await store.getOpenAllowance();
    expect(saved?.spentLog).toEqual([store.memory.shownToken?.token]);
    expect(store.memory.shownToken).toMatchObject({ vendorName: "Mama Tolu", amountKobo: 80_000 });
  });

  it("not enough offline money: says so and makes no token", async () => {
    await setUp(100_000, 150_000);
    render(<PayConfirm />);

    await enterPin();

    expect(
      await screen.findByText("You only have ₦1,000 offline. Load more when you have data."),
    ).toBeTruthy();
    expect(nav.replace).not.toHaveBeenCalled();
    expect(store.memory.shownToken).toBeUndefined();
    expect((await store.getOpenAllowance())?.spentLog).toEqual([]);
    expect(await store.getSentPayments()).toEqual([]);
  });
});
