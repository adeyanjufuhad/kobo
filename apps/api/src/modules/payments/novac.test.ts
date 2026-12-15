// TASK-03 §5 novac.test.ts: the client maps Novac's shapes to ours, converts amounts only here,
// and fails as NovacError without leaking the key. fetch is stubbed (TEST-2).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import vaBanks from "./fixtures/virtual-account-banks.json";
import createVA from "./fixtures/create-virtual-account.json";
import error401 from "./fixtures/error-401.json";
import getTransferFx from "./fixtures/get-transfer.json";
import initiateFx from "./fixtures/initiate-transfer.json";
import verifyAccount from "./fixtures/account-verify.json";
import banks from "./fixtures/payout-banks.json";
import verifyTx from "./fixtures/verify-transaction.json";
import funded from "./fixtures/webhook-funded.json";
import checkout from "./fixtures/create-checkout.json";
import payoutFailed from "./fixtures/webhook-payout-failed.json";
import payoutOk from "./fixtures/webhook-payout-successful.json";
import {
  createCardCheckout,
  createVirtualAccount,
  fetchTransaction,
  getTransfer,
  initiateTransfer,
  listPayoutBanks,
  NovacError,
  parseWebhook,
  resetNovacCache,
  resolveAccountName,
  toKobo,
  toNaira,
  verifyWebhook,
  novacMode,
  payoutsPaused,
} from "./novac";

const KEY = "nv_test_sk_FAKEKEY0123456789abcdefghijklmnop";
const fetchMock = vi.fn();

function answer(status: number, body: unknown) {
  fetchMock.mockResolvedValueOnce(
    new Response(typeof body === "string" ? body : JSON.stringify(body), { status }),
  );
}
const lastCall = () => {
  const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
  return {
    url,
    method: init.method,
    headers: init.headers as Record<string, string>,
    body: init.body ? JSON.parse(String(init.body)) : undefined,
  };
};

beforeEach(() => {
  process.env.NOVAC_SECRET_KEY = KEY;
  process.env.NOVAC_BASE_URL = "https://novac.test/";
  fetchMock.mockReset();
  resetNovacCache();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  process.env.NOVAC_SECRET_KEY = "";
  process.env.NOVAC_BASE_URL = "";
  process.env.NOVAC_WEBHOOK_SECRET = "";
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("amounts (MONEY-5)", () => {
  it("converts naira to kobo and back, both ways", () => {
    expect(toKobo(3000)).toBe(300_000);
    expect(toKobo("500.00")).toBe(50_000);
    expect(toKobo(10.5)).toBe(1_050);
    expect(toKobo(0.1 + 0.2)).toBe(30);
    expect(toNaira(150_050)).toBe(1500.5);
    expect(() => toKobo("abc")).toThrow(NovacError);
    expect(() => toNaira(1.5)).toThrow(NovacError);
  });
});

describe("requests", () => {
  it("creates a permanent account and maps it to our shape", async () => {
    answer(200, vaBanks);
    answer(200, createVA);
    const account = await createVirtualAccount({
      id: "00000000-0000-7000-8000-000000000001",
      name: "Tolu Adebayo",
      phone: "+2348000000001",
    });
    expect(account).toEqual({
      reference: createVA.data.reference,
      accountNumber: "0830706484",
      bankName: "Test NOVAC VA",
      accountName: "Tolu Adebayo",
    });
    const call = lastCall();
    expect(call.url).toBe("https://novac.test/api/v1/virtual-account");
    expect(call.method).toBe("POST");
    expect(call.headers.Authorization).toBe(`Bearer ${KEY}`);
    // Novac refuses without bankCode and customerEmail (real test-mode calls, 14 Dec).
    expect(call.body).toEqual({
      reference: "kobo-va-00000000-0000-7000-8000-000000000001",
      amount: 0,
      accountType: "reserved",
      accountName: "Tolu Adebayo",
      bankCode: "000004",
      firstName: "Tolu",
      lastName: "Adebayo",
      customerEmail: "u-00000000-0000-7000-8000-000000000001@kobo.invalid",
      expiryInMinutes: 0,
    });
    expect(fetchMock.mock.calls[0]![0]).toBe(
      "https://novac.test/api/v1/virtual-accounts/bank-list?currency=NGN",
    );
    // SEC-2: only the name leaves Kobo.
    expect(JSON.stringify(call.body)).not.toContain("+234");
  });

  it("reads a collection in kobo, with the account it went into", async () => {
    answer(200, verifyTx);
    expect(await fetchTransaction("NVC-TX-0001")).toEqual({
      reference: "NVC-TX-0001",
      status: "successful",
      amountKobo: 300_000,
      currency: "NGN",
      accountNumber: "0830706484",
    });
    expect(lastCall().url).toBe("https://novac.test/api/v1/transaction/NVC-TX-0001/verify");
    answer(404, { status: false, message: "Transaction not found" });
    expect(await fetchTransaction("missing")).toBeNull();
  });

  it("sends payouts in naira and maps their status", async () => {
    answer(200, initiateFx);
    const started = await initiateTransfer({
      reference: "kobo-po-0000000001",
      amountKobo: 150_050,
      bankCode: "058",
      accountNumber: "0123450002",
      narration: "Kobo cash-out",
    });
    expect(started).toEqual({ status: "pending", novacRef: "77" });
    expect(lastCall().body).toEqual({
      reference: "kobo-po-0000000001",
      amount: 1500.5,
      bankCode: "058",
      accountNumber: "0123450002",
      currency: "NGN",
      narration: "Kobo cash-out",
    });
    answer(200, getTransferFx);
    expect(await getTransfer("kobo-po-0000000001")).toEqual({ status: "succeeded" });
    await expect(
      initiateTransfer({
        reference: "short",
        amountKobo: 100,
        bankCode: "058",
        accountNumber: "1",
        narration: "x",
      }),
    ).rejects.toMatchObject({ code: "rejected" });
  });

  it("opens a card checkout with the public key and only trusts Novac's address", async () => {
    vi.stubEnv("NOVAC_PUBLIC_KEY", "nc_testpk_FAKE");
    const input = {
      reference: "kobo-ct-00000000-0000-7000-8000-000000000001",
      amountKobo: 100_050,
      redirectUrl: "https://kobo.test/app/topup",
      user: { id: "00000000-0000-7000-8000-000000000001", name: "Tolu Adebayo" },
    };
    answer(200, checkout);
    expect(await createCardCheckout(input)).toEqual({ url: checkout.data.paymentRedirectUrl });
    const call = lastCall();
    expect(call.url).toBe("https://novac.test/api/v1/initiate");
    expect(call.headers.Authorization).toBe("Bearer nc_testpk_FAKE");
    expect(call.body).toMatchObject({
      transactionReference: input.reference,
      amount: 1000.5,
      currency: "NGN",
      allowedPaymentOptions: "CARD",
      redirectUrl: input.redirectUrl,
    });
    for (const paymentRedirectUrl of [
      "https://evil.test/novacpayment.com",
      "https://evilnovacpayment.com/pay",
      "javascript:alert(1)",
      "not a url",
    ]) {
      answer(200, { ...checkout, data: { ...checkout.data, paymentRedirectUrl } });
      await expect(createCardCheckout(input)).rejects.toMatchObject({ code: "invalid_response" });
    }
  });

  it("knows test keys from live ones, and won't call Novac with one of each", async () => {
    const keys = (secret: string, open: string) => {
      vi.stubEnv("NOVAC_SECRET_KEY", secret);
      vi.stubEnv("NOVAC_PUBLIC_KEY", open);
      return novacMode();
    };
    expect(keys("nc_testsk_FAKE", "nc_testpk_FAKE")).toBe("test");
    expect(keys("nc_livesk_FAKE", "nc_livepk_FAKE")).toBe("live");
    expect(keys("nc_testsk_FAKE", "nc_livepk_FAKE")).toBe("mixed");
    expect(keys("nc_livesk_FAKE", "nc_testpk_FAKE")).toBe("mixed");
    await expect(fetchTransaction("NVC-TX-0001")).rejects.toMatchObject({ code: "unavailable" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps cash-outs paused on live keys until LIVE_PAYOUTS=1", () => {
    vi.stubEnv("NOVAC_PUBLIC_KEY", "nc_testpk_FAKE");
    vi.stubEnv("LIVE_PAYOUTS", "");
    expect(payoutsPaused()).toBe(false); // test keys
    vi.stubEnv("NOVAC_PUBLIC_KEY", "nc_livepk_FAKE");
    vi.stubEnv("NOVAC_SECRET_KEY", "nc_livesk_FAKE");
    expect(payoutsPaused()).toBe(true);
    vi.stubEnv("LIVE_PAYOUTS", "0");
    expect(payoutsPaused()).toBe(true);
    vi.stubEnv("LIVE_PAYOUTS", "1");
    expect(payoutsPaused()).toBe(false);
  });

  it("lists banks and resolves an account name", async () => {
    answer(200, banks);
    expect(await listPayoutBanks()).toEqual([
      { code: "058", name: "GTBank" },
      { code: "044", name: "Access Bank" },
    ]);
    answer(200, verifyAccount);
    expect(await resolveAccountName("058", "0123450002")).toBe("MAMA TOLU FOODS");
    expect(lastCall().body).toEqual({
      bank_code: "058",
      account_number: "0123450002",
      currency: "NGN",
    });
  });
});

describe("failures", () => {
  it("a timeout is unavailable", async () => {
    fetchMock.mockRejectedValueOnce(new DOMException("timed out", "TimeoutError"));
    await expect(getTransfer("kobo-po-0000000001")).rejects.toMatchObject({
      code: "unavailable",
    });
  });

  it("a body that isn't JSON is invalid_response; a 5xx is unavailable", async () => {
    answer(200, "<html>oops</html>");
    await expect(listPayoutBanks()).rejects.toMatchObject({ code: "invalid_response" });
    answer(502, "<html>bad gateway</html>");
    await expect(listPayoutBanks()).rejects.toMatchObject({ code: "unavailable" });
  });

  it("a refusal is rejected, and no error message carries the key", async () => {
    answer(200, vaBanks);
    answer(401, error401);
    const err = await createVirtualAccount({ id: "u", name: "Tolu", phone: "+2348000000001" })
      .then(() => null)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NovacError);
    expect((err as NovacError).code).toBe("rejected");
    expect((err as NovacError).message).not.toContain(KEY);
    // Even if Novac echoed the key back.
    answer(400, { status: false, message: `bad key ${KEY}` });
    const echoed = (await listPayoutBanks().catch((e: unknown) => e)) as NovacError;
    expect(echoed.message).not.toContain(KEY);
  });

  it("without a key it never calls out", async () => {
    process.env.NOVAC_SECRET_KEY = "";
    await expect(listPayoutBanks()).rejects.toMatchObject({ code: "unavailable" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("webhooks", () => {
  it("maps each fixture to our event", () => {
    expect(parseWebhook(JSON.stringify(funded))).toEqual({
      type: "virtual_account_funded",
      reference: "NVC-TX-0001",
      accountNumber: "0830706484",
      amountKobo: 300_000,
      paidAt: expect.any(String),
    });
    expect(parseWebhook(JSON.stringify(payoutOk))).toEqual({
      type: "transfer_succeeded",
      reference: "kobo-po-0000000001",
    });
    expect(parseWebhook(JSON.stringify(payoutFailed))).toEqual({
      type: "transfer_failed",
      reference: "kobo-po-0000000002",
    });
    const abandoned = { ...funded, notifyType: "abandoned" };
    expect(parseWebhook(JSON.stringify(abandoned))?.type).toBe("other");
    expect(parseWebhook("not json")).toBeNull();
  });

  it("accepts only Novac's address when no secret is set", () => {
    const body = JSON.stringify(funded);
    const from = (ip: string) => new Headers({ "x-real-ip": ip });
    expect(verifyWebhook(body, from("18.233.137.110"))).toBe(true);
    expect(verifyWebhook(body, from("10.0.0.1"))).toBe(false);
    expect(verifyWebhook(body, new Headers())).toBe(false);
    expect(verifyWebhook("", from("18.233.137.110"))).toBe(false);
  });

  it("with NOVAC_WEBHOOK_SECRET set, the URL key must match", () => {
    process.env.NOVAC_WEBHOOK_SECRET = "whsec-test-0123456789";
    const body = JSON.stringify(funded);
    const novacIp = new Headers({ "x-real-ip": "18.233.137.110" });
    const url = (key: string) => `https://api.test/v1/webhooks/novac?key=${key}`;
    expect(verifyWebhook(body, new Headers(), url("whsec-test-0123456789"))).toBe(true);
    expect(verifyWebhook(body, novacIp, url("whsec-test-0123456788"))).toBe(false);
    expect(verifyWebhook(body, novacIp, "https://api.test/v1/webhooks/novac")).toBe(false);
  });
});
