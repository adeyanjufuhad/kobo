// novacFake (TESTING.md §4): stands in for every network call in modules/payments/novac.ts.
// Records calls, returns the fixtures, and can be told to fail. Pure helpers (parseWebhook,
// verifyWebhook, toKobo…) stay real. Use it in any test:
//
//   vi.mock("../payments/novac", async (orig) => ({
//     ...(await orig<typeof import("../payments/novac")>()),
//     ...(await import("../../../test/fakes/novac")).novacFakeModule,
//   }));
//
// then `novacFake.reset()` in beforeEach, `novacFake.fail("initiateTransfer", "unavailable")`.
import { vi } from "vitest";
import createVA from "../../src/modules/payments/fixtures/create-virtual-account.json";
import verifyTx from "../../src/modules/payments/fixtures/verify-transaction.json";
import type {
  NovacErrorCode,
  NovacTransaction,
  TransferStatus,
  VirtualAccount,
} from "../../src/modules/payments/novac";

// The real NovacError, read without going through the mock (this file builds the mock, so a
// plain import of novac.ts from here would import itself).
const actual = () =>
  vi.importActual<typeof import("../../src/modules/payments/novac")>(
    "../../src/modules/payments/novac",
  );

type Fn =
  | "createCardCheckout"
  | "createVirtualAccount"
  | "getVirtualAccount"
  | "fetchTransaction"
  | "listPayoutBanks"
  | "resolveAccountName"
  | "initiateTransfer"
  | "getTransfer";

let accountSeq = 0;
const failures = new Map<Fn, NovacErrorCode>();
const transactions = new Map<string, NovacTransaction | null>();
const transfers = new Map<string, TransferStatus>();

async function maybeFail(fn: Fn): Promise<void> {
  const code = failures.get(fn);
  if (code) throw new (await actual()).NovacError(code, `fake ${fn} ${code}`);
}

/** A fresh account number per user, like Novac; the rest from the fixture. */
function accountFor(reference: string): VirtualAccount {
  accountSeq += 1;
  return {
    reference,
    accountNumber: `08${String(30_000_000 + accountSeq).padStart(8, "0")}`,
    bankName: createVA.data.bankName,
    accountName: createVA.data.accountName,
  };
}

const created = new Map<string, VirtualAccount>();

export const novacFakeModule = {
  createCardCheckout: vi.fn(
    async (input: {
      reference: string;
      amountKobo: number;
      redirectUrl: string;
      user: { id: string; name: string };
    }) => {
      await maybeFail("createCardCheckout");
      return {
        url: `https://checkout.novacpayment.com/pay/payments?reference=${input.reference}`,
      };
    },
  ),
  createVirtualAccount: vi.fn(async (user: { id: string; name: string; phone: string }) => {
    await maybeFail("createVirtualAccount");
    const reference = `kobo-va-${user.id}`;
    const account = { ...accountFor(reference), accountName: user.name };
    created.set(reference, account);
    return account;
  }),
  getVirtualAccount: vi.fn(async (reference: string) => {
    await maybeFail("getVirtualAccount");
    const account = created.get(reference);
    if (!account) throw new (await actual()).NovacError("not_found", "fake: no such account");
    return account;
  }),
  fetchTransaction: vi.fn(async (reference: string) => {
    await maybeFail("fetchTransaction");
    return transactions.has(reference) ? transactions.get(reference)! : null;
  }),
  listPayoutBanks: vi.fn(async () => {
    await maybeFail("listPayoutBanks");
    return [
      { code: "058", name: "GTBank" },
      { code: "044", name: "Access Bank" },
    ];
  }),
  resolveAccountName: vi.fn(async (_bankCode: string, _accountNumber: string) => {
    await maybeFail("resolveAccountName");
    return "MAMA TOLU FOODS";
  }),
  initiateTransfer: vi.fn(
    async (input: {
      reference: string;
      amountKobo: number;
      bankCode: string;
      accountNumber: string;
      narration: string;
    }) => {
      await maybeFail("initiateTransfer");
      const status = transfers.get(input.reference) ?? "pending";
      transfers.set(input.reference, status);
      return { status, novacRef: `nv-${input.reference}` };
    },
  ),
  getTransfer: vi.fn(async (reference: string) => {
    await maybeFail("getTransfer");
    // Like Novac: a reference it never received is not found.
    const status = transfers.get(reference);
    if (!status) throw new (await actual()).NovacError("not_found", "fake: no such transfer");
    return { status };
  }),
};

export const novacFake = {
  ...novacFakeModule,
  /** Make one function throw NovacError(code) until reset or `succeed(fn)`. */
  fail(fn: Fn, code: NovacErrorCode = "unavailable") {
    failures.set(fn, code);
  },
  succeed(fn: Fn) {
    failures.delete(fn);
  },
  /** What fetchTransaction answers for a reference (default: Novac has no such transaction). */
  setTransaction(reference: string, tx: Partial<NovacTransaction> | null) {
    transactions.set(
      reference,
      tx === null
        ? null
        : {
            reference,
            status: verifyTx.data.status as NovacTransaction["status"],
            amountKobo: Math.round(verifyTx.data.amount * 100),
            currency: verifyTx.data.currency,
            accountNumber: null,
            ...tx,
          },
    );
  },
  /** What initiateTransfer / getTransfer answer for a reference. */
  setTransfer(reference: string, status: TransferStatus) {
    transfers.set(reference, status);
  },
  reset() {
    failures.clear();
    transactions.clear();
    transfers.clear();
    created.clear();
    for (const fn of Object.values(novacFakeModule)) fn.mockClear();
  },
};
