import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CardTopup, takePendingTopup } from "../components/wallet/CardTopup";
import { ApiError } from "../lib/api";
import { user } from "./fixtures";

const mocks = vi.hoisted(() => ({ cardTopup: vi.fn(), wallet: 0, noAccount: false }));
vi.mock("../lib/api", async (actual) => {
  const real = await actual<typeof import("../lib/api")>();
  return {
    ...real,
    api: {
      ...real.api,
      cardTopup: mocks.cardTopup,
      topupAccount: async () => {
        if (mocks.noAccount) throw new real.ApiError("novac_unavailable", "No account yet.", 503);
        return {
          bankName: "Test Bank",
          accountNumber: "0000000001",
          accountName: "Tolu Adebayo",
        };
      },
    },
  };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }),
}));
vi.mock("../components/wallet/WalletProvider", async (actual) => ({
  ...(await actual<typeof import("../components/wallet/WalletProvider")>()),
  useWallet: () => ({
    user: user(),
    me: { balances: { walletKobo: mocks.wallet, offlineReservedKobo: 0 } },
    refresh: async () => undefined,
  }),
}));

const { default: TopUp } = await import("../app/app/topup/page");
const URL_ = "https://checkout.novacpayment.com/pay/payments?reference=kobo-ct-1";

const topUp = () => screen.getByRole<HTMLButtonElement>("button", { name: /^Top up/ });

beforeEach(() => {
  mocks.cardTopup.mockReset().mockResolvedValue({ reference: "kobo-ct-1", checkoutUrl: URL_ });
  mocks.wallet = 0;
  mocks.noAccount = false;
  sessionStorage.clear();
  window.history.replaceState(null, "", "/app/topup");
});

describe("card top-up", () => {
  it("asks for the chosen amount and opens Novac's page", async () => {
    const go = vi.fn();
    render(<CardTopup walletKobo={25_000} frozen={false} go={go} />);
    await userEvent.type(screen.getByLabelText(/Other amount/), "1500");
    await userEvent.click(screen.getByRole("button", { name: "Top up ₦1,500" }));
    expect(mocks.cardTopup).toHaveBeenCalledWith(150_000);
    expect(go).toHaveBeenCalledWith(URL_);
    expect(takePendingTopup()).toBe(25_000);
  });

  it("won't send an amount that's too small or too big, or from a paused account", async () => {
    const { rerender } = render(<CardTopup walletKobo={0} frozen={false} go={vi.fn()} />);
    const other = screen.getByLabelText(/Other amount/);
    for (const amount of ["99", "5001"]) {
      await userEvent.clear(other);
      await userEvent.type(other, amount);
      expect(topUp().disabled).toBe(true);
    }
    rerender(<CardTopup walletKobo={0} frozen go={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "₦1,000" }));
    expect(topUp().disabled).toBe(true);
  });

  it("shows the API's message when Novac is down, and lets you try again", async () => {
    mocks.cardTopup.mockRejectedValueOnce(
      new ApiError("novac_unavailable", "Our payment partner isn't answering.", 503),
    );
    const go = vi.fn();
    render(<CardTopup walletKobo={0} frozen={false} go={go} />);
    await userEvent.click(screen.getByRole("button", { name: "Top up ₦1,000" }));
    await screen.findByText("Our payment partner isn't answering.");
    expect(go).not.toHaveBeenCalled();
    expect(topUp().disabled).toBe(false);
  });
});

describe("when Novac can't open a bank account", () => {
  it("says so in the bank section, under the card that still works", async () => {
    mocks.noAccount = true;
    render(<TopUp />);
    const message = await screen.findByText("No account yet.");
    const follows = topUp().compareDocumentPosition(message) & Node.DOCUMENT_POSITION_FOLLOWING;
    expect(follows).toBeTruthy();
    expect(topUp().disabled).toBe(false);
    expect(screen.queryByText(/Send any amount from your bank app/)).toBeNull();
  });
});

describe("coming back from Novac", () => {
  const come = (status: string) =>
    window.history.replaceState(null, "", `/app/topup?reference=kobo-ct-1&status=${status}`);

  it("says it's checking, and never claims money the wallet doesn't have", async () => {
    sessionStorage.setItem("kobo.cardTopup", "0");
    come("successful");
    render(<TopUp />);
    await screen.findByText(/Checking your payment/);
    expect(screen.queryByText(/added\./)).toBeNull();
    expect(window.location.search).toBe("");
  });

  it("shows what arrived, even if it landed before the page opened", async () => {
    sessionStorage.setItem("kobo.cardTopup", "25000");
    mocks.wallet = 125_000;
    come("successful");
    render(<TopUp />);
    await screen.findByText("₦1,000 added.");
  });

  it("says so when the payment failed", async () => {
    come("failed");
    render(<TopUp />);
    await screen.findByText(/didn't go through/);
  });
});
