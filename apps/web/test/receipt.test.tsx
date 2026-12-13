import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { transactionRows } from "../app/app/rows";
import { Receipt, receiptText } from "../components/wallet/Receipt";

afterEach(cleanup);

// 10:25 pm on Sun 13 Dec 2026 in Lagos.
const AT = "2026-12-13T21:25:00.000Z";
const [received] = transactionRows([
  {
    id: "0193b8a2-7c41-7000-8000-00000000abcd",
    kind: "settlement",
    direction: "in",
    amountKobo: 179_100,
    feeKobo: 900,
    label: "Bayo Ade",
    status: "settled",
    at: AT,
  },
]);
const [topup] = transactionRows([
  {
    id: "t-1",
    kind: "topup",
    direction: "in",
    amountKobo: 500_000,
    label: "",
    status: "settled",
    at: AT,
  },
]);

describe("Receipt", () => {
  it("shows a vendor's payment like a bank receipt: who, method, paid, fee, received, reference", () => {
    render(<Receipt row={received} onClose={() => {}} />);
    const receipt = within(screen.getByTestId("receipt"));
    expect(receipt.getByText("Payment received")).toBeTruthy();
    expect(receipt.getByText("+₦1,791")).toBeTruthy();
    expect(receipt.getByText("Sunday, 13 December 2026 · 10:25 pm WAT")).toBeTruthy();

    const rows = Object.fromEntries(
      [...screen.getByTestId("receipt").querySelectorAll(".w-rcpt-rows > div")].map((d) => [
        d.querySelector("dt")!.textContent,
        d.querySelector("dd")!.textContent,
      ]),
    );
    expect(rows).toMatchObject({
      From: "Bayo Ade",
      Method: "Offline QR payment",
      "Amount paid": "₦1,800",
      "Kobo fee (0.5%)": "−₦9",
      "You received": "₦1,791",
      Date: "13 Dec 2026",
      Time: "10:25 pm WAT",
      Status: "Settled",
    });
    expect(rows.Reference).toContain("0193B8A2-7C41-7000-8000-00000000ABCD");
    expect(screen.getByRole("button", { name: "Share receipt" })).toBeTruthy();
  });

  it("shows one Amount line when there's no fee, and shares the same facts as text", () => {
    render(<Receipt row={topup} onClose={() => {}} />);
    expect(screen.queryByText("Kobo fee (0.5%)")).toBeNull();
    expect(screen.getByText("Top-up")).toBeTruthy();
    expect(screen.getByText("Bank transfer to your Kobo account")).toBeTruthy();

    expect(receiptText(received!)).toBe(
      [
        "Kobo transaction receipt",
        "Payment received: +₦1,791",
        "Status: Settled",
        "From: Bayo Ade",
        "Amount paid: ₦1,800",
        "Kobo fee: ₦9",
        "Method: Offline QR payment",
        "Date: Sunday, 13 December 2026, 10:25 pm WAT",
        "Reference: 0193B8A2-7C41-7000-8000-00000000ABCD",
      ].join("\n"),
    );
  });

  it("renders nothing when closed", () => {
    render(<Receipt row={undefined} onClose={() => {}} />);
    expect(screen.queryByTestId("receipt")).toBeNull();
  });
});
