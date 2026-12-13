// TASK-04 (Habeeb) §6 admin-pages.test.tsx: the case page shows both payments side by side, and
// the two decisions stay disabled until a note is written.
import type { FraudCase } from "@kobo/shared/api";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../lib/api";
import { CaseView } from "./fraud/case/CaseView";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin/fraud/case",
  useSearchParams: () => new URLSearchParams("id=case-1"),
}));

const CASE: FraudCase = {
  id: "case-1",
  createdAt: "2026-12-15T13:05:00.000Z",
  payerName: "Tolu Adebayo",
  kind: "double_spend",
  atStakeKobo: 60_000,
  suggestedAction: "keep_frozen",
  confidence: "medium",
  status: "open",
  payer: { id: "u-1", name: "Tolu Adebayo", frozen: true },
  summary: "Payment 1 of a ₦1,000 allowance was signed twice, 40 seconds apart, at two vendors.",
  messageToUser:
    "A payment from your offline money was used twice. Your account is paused while a person checks.",
  likelyInnocentReason: "The app may have been open in two browsers.",
  reviewAttempts: 1,
  evidence: {
    kind: "double_spend",
    payments: [
      {
        seq: 1,
        amountKobo: 80_000,
        cumulativeKobo: 80_000,
        vendorName: "Mama Tolu Foods",
        at: "2026-12-15T13:00:00.000Z",
        settledFirst: true,
      },
      {
        seq: 1,
        amountKobo: 80_000,
        cumulativeKobo: 80_000,
        vendorName: "Seun's Printing",
        at: "2026-12-15T13:00:40.000Z",
        settledFirst: false,
      },
    ],
    allowance: {
      amountKobo: 100_000,
      maxPaymentKobo: 100_000,
      issuedAt: "2026-12-15T12:00:00.000Z",
      expiresAt: "2026-12-18T12:00:00.000Z",
      closedAt: null,
      closingSeq: null,
      deviceAgeDays: 2,
    },
    cover: { fromWalletKobo: 30_000, fromLossKobo: 30_000 },
    payer: { role: "student", accountAgeDays: 5, devices: 1, pastCases: 0, recent: [] },
    hints: {
      sameDeviceKey: true,
      secondsBetweenTokens: 40,
      differentVendors: true,
      sameRequest: false,
    },
  },
  resolution: null,
  resolutionNote: null,
  resolvedByName: null,
  resolvedAt: null,
};

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(api, "fraudCase").mockResolvedValue({ case: CASE });
});

describe("fraud case page (S21)", () => {
  it("renders the summary and both payments side by side", async () => {
    render(<CaseView id="case-1" />);
    expect(await screen.findByText(CASE.summary!)).toBeTruthy();
    const payments = screen.getAllByTestId("adm-payment");
    expect(payments).toHaveLength(2);
    expect(payments[0]!.textContent).toContain("Mama Tolu Foods");
    expect(payments[0]!.textContent).toContain("Settled first");
    expect(payments[1]!.textContent).toContain("Seun's Printing");
    expect(payments[1]!.textContent).toContain("Conflict");
    expect(payments[1]!.textContent).toContain("₦800");
    expect(screen.getByText(/two browsers/)).toBeTruthy();
    expect(screen.getByText("Suggests: Keep frozen")).toBeTruthy();
  });

  it("keeps both buttons disabled until a note is typed, then resolves", async () => {
    const resolve = vi.spyOn(api, "resolveFraudCase").mockResolvedValue({
      case: {
        ...CASE,
        status: "resolved",
        resolution: "unfreeze",
        resolutionNote: "Two browsers on one laptop.",
        resolvedByName: "Kobo Admin",
        resolvedAt: "2026-12-15T14:00:00.000Z",
        payer: { ...CASE.payer, frozen: false },
      },
    });
    render(<CaseView id="case-1" />);
    const unfreeze = await screen.findByRole("button", { name: "Unfreeze" });
    const keep = screen.getByRole("button", { name: "Keep frozen" });
    expect((unfreeze as HTMLButtonElement).disabled).toBe(true);
    expect((keep as HTMLButtonElement).disabled).toBe(true);

    const note = screen.getByRole("textbox");
    fireEvent.change(note, { target: { value: "ok" } });
    expect((unfreeze as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(note, { target: { value: "  Two browsers on one laptop.  " } });
    expect((unfreeze as HTMLButtonElement).disabled).toBe(false);
    expect((keep as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(unfreeze);
    await waitFor(() => expect(screen.getByText("Unfrozen")).toBeTruthy());
    expect(resolve).toHaveBeenCalledWith("case-1", "unfreeze", "Two browsers on one laptop.");
    expect(screen.getByText("Account active")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Unfreeze" })).toBeNull();
  });

  it("says when the review hasn't come back yet", async () => {
    vi.spyOn(api, "fraudCase").mockResolvedValue({
      case: {
        ...CASE,
        summary: null,
        suggestedAction: null,
        confidence: null,
        messageToUser: null,
      },
    });
    render(<CaseView id="case-1" />);
    expect(await screen.findByText(/review hasn.t come back yet/)).toBeTruthy();
    expect(screen.getAllByTestId("adm-payment")).toHaveLength(2);
  });
});
