import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { user } from "./fixtures";

const mocks = vi.hoisted(() => ({ payouts: vi.fn(), createPayout: vi.fn() }));
vi.mock("../lib/api", async (actual) => {
  const real = await actual<typeof import("../lib/api")>();
  return { ...real, api: { ...real.api, ...mocks } };
});
vi.mock("../lib/store", async (actual) => ({
  ...(await actual<typeof import("../lib/store")>()),
  getCache: async () => ({ bankCode: "058", bankName: "GTBank", accountNumberLast4: "1234" }),
}));
vi.mock("../components/wallet/WalletProvider", async (actual) => ({
  ...(await actual<typeof import("../components/wallet/WalletProvider")>()),
  useWallet: () => ({
    user: user(),
    me: { balances: { walletKobo: 1_492_500, offlineReservedKobo: 0 } },
    refresh: async () => undefined,
  }),
}));

const { default: CashOut } = await import("../app/app/cashout/page");

beforeEach(() => {
  mocks.createPayout.mockReset().mockResolvedValue({
    payout: {
      id: "p1",
      status: "pending",
      amountKobo: 20_000,
      bankName: "GTBank",
      accountNumberLast4: "1234",
      createdAt: new Date().toISOString(),
    },
  });
});

describe("cash out", () => {
  it("in test mode starts at ₦200, says why, and won't send more", async () => {
    mocks.payouts.mockResolvedValue({ items: [], limits: { minKobo: 10_000, maxKobo: 20_000 } });
    render(<CashOut />);
    const button = await screen.findByRole("button", { name: "Cash out ₦200" });
    expect(screen.getByText(/test mode, so each cash-out is ₦100 to ₦200/)).toBeTruthy();

    const amount = screen.getByLabelText(/Amount/);
    await userEvent.clear(amount);
    await userEvent.type(amount, "500");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: /^Cash out/ }).disabled).toBe(
      true,
    );
    await userEvent.clear(amount);
    await userEvent.type(amount, "200");
    await userEvent.click(button);
    expect(mocks.createPayout).toHaveBeenCalledWith(20_000, expect.any(String));
  });

  it("without a cap it starts at the whole wallet", async () => {
    mocks.payouts.mockResolvedValue({ items: [], limits: { minKobo: 50_000, maxKobo: null } });
    render(<CashOut />);
    expect(await screen.findByRole("button", { name: "Cash out ₦14,925" })).toBeTruthy();
    expect(screen.queryByText(/test mode/)).toBeNull();
  });
});
