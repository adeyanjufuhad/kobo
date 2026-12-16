import { toHex, type VerifyError } from "@kobo/engine";
import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as store from "../lib/store";
import { fill, ISSUER_PUB, makeRequest, makeState, pay, user, VENDOR_ID } from "./fixtures";

const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn(), back: vi.fn() }),
  usePathname: () => "/app/receive/scan",
}));

vi.mock("../components/wallet/WalletProvider", async (actual) => ({
  ...(await actual<typeof import("../components/wallet/WalletProvider")>()),
  useWallet: () => ({
    user: user({ id: VENDOR_ID, role: "vendor", businessName: "Mama Tolu" }),
    refresh: async () => undefined,
  }),
}));

// The camera can't run here: the fake scanner hands its onScan to the test.
const scanner = vi.hoisted(() => ({ scan: (_text: string) => {} }));
vi.mock("../components/wallet/QrScan", () => ({
  QrScan: ({ onScan }: { onScan: (t: string) => void }) => {
    scanner.scan = onScan;
    return null;
  },
}));

// For the sentence table: force the engine's verdict.
const forced = vi.hoisted(() => ({ code: null as string | null }));
vi.mock("@kobo/engine", async (actual) => {
  const real = await actual<typeof import("@kobo/engine")>();
  return {
    ...real,
    verifyPaymentToken: (...args: Parameters<typeof real.verifyPaymentToken>) =>
      forced.code ? { ok: false, code: forced.code } : real.verifyPaymentToken(...args),
  };
});

vi.mock("../lib/online", async (actual) => ({
  ...(await actual<typeof import("../lib/online")>()),
  isOnline: () => false,
}));

process.env.NEXT_PUBLIC_ISSUER_PUBLIC_KEY = toHex(ISSUER_PUB);
const { default: ReceiveScan } = await import("../app/app/receive/scan/page");
const { default: ReceiveResult } = await import("../app/app/receive/result/page");

async function scan(text: string) {
  render(<ReceiveScan />);
  await act(async () => {
    scanner.scan(text);
  });
  await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/app/receive/result"));
}

function openRequest(text: string) {
  store.memory.pendingRequest = { text, amountKobo: 80_000 };
}

describe("S14 receive scan", () => {
  beforeEach(() => {
    nav.replace.mockReset();
    forced.code = null;
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("a valid payment shows Paid and goes in the outbox", async () => {
    const request = makeRequest();
    openRequest(request);
    const { token } = pay(request);

    await scan(token);

    expect(store.memory.receiveResult).toEqual({ ok: true, token, amountKobo: 80_000 });
    expect((await store.getOutbox()).map((o) => [o.token, o.status])).toEqual([[token, "waiting"]]);
    render(<ReceiveResult />);
    expect(await screen.findByText(/Paid/)).toBeTruthy();
  });

  it("the same code again: This code was already used here", async () => {
    const request = makeRequest();
    const { token } = pay(request);
    openRequest(request);
    await scan(token);
    nav.replace.mockReset();

    openRequest(request);
    await scan(token);

    expect(store.memory.receiveResult).toEqual({
      ok: false,
      message: "This code was already used here.",
    });
    expect(await store.getOutbox()).toHaveLength(1);
    render(<ReceiveResult />);
    expect(await screen.findByText("This code was already used here.")).toBeTruthy();
  });

  it("a code signed by someone else isn't genuine", async () => {
    const request = makeRequest();
    openRequest(request);
    const { token } = pay(request, makeState({}, fill(0x09, 32)));
    await scan(token);
    expect(store.memory.receiveResult).toEqual({
      ok: false,
      message: "This code isn't genuine. Don't accept it.",
    });
    expect(await store.getOutbox()).toEqual([]);
  });

  it("survives an offline hard reload between request, scan, and result", async () => {
    const request = makeRequest();
    store.setPendingRequest({ text: request, amountKobo: 80_000, vendorId: VENDOR_ID });
    // Simulate a full page load wiping in-memory state when offline navigation hits the SW.
    store.memory.pendingRequest = undefined;
    const { token } = pay(request);

    render(<ReceiveScan />);
    expect(nav.replace).not.toHaveBeenCalledWith("/app/receive");
    await act(async () => {
      scanner.scan(token);
    });
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/app/receive/result"));

    // Simulate another full page load before the result screen mounts.
    store.memory.receiveResult = undefined;
    render(<ReceiveResult />);
    expect(await screen.findByText(/Paid/)).toBeTruthy();
    expect(store.getPendingRequest()).toBeUndefined();
  });

  it("redirects back to /app/receive when no request is open", async () => {
    render(<ReceiveScan />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/app/receive"));
  });

  const SENTENCES: Record<VerifyError, string> = {
    malformed: "That isn't a Kobo payment code. Ask them to show it again.",
    bad_allowance_signature: "This code isn't genuine. Don't accept it.",
    bad_token_signature: "This code isn't genuine. Don't accept it.",
    allowance_expired: "Their offline money has expired. They need to go online to renew it.",
    wrong_vendor: "This payment is for a different vendor.",
    wrong_request: "This code is for a different payment. Ask them to scan your new code.",
    wrong_amount: "The amount doesn't match. Ask them to scan your code again.",
    over_payment_limit: "This payment is over their offline limit.",
    over_allowance: "This payment is over their offline limit.",
    already_used: "This code was already used here.",
  };

  it.each(Object.entries(SENTENCES))("%s → its sentence", async (code, sentence) => {
    forced.code = code;
    openRequest(makeRequest());
    await scan("anything");
    expect(store.memory.receiveResult).toEqual({ ok: false, message: sentence });
    expect(await store.getOutbox()).toEqual([]);
  });
});
