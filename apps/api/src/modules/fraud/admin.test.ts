// TASK-04 (Habeeb) §6 admin.test.ts: only admins see or resolve cases (SEC-5); resolve is the
// only thing that unfreezes, and it needs a note.
import { FraudCaseResponse, FraudCasesResponse } from "@kobo/shared/api";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import {
  authHeader,
  createUser,
  issueTestAllowance,
  payOffline,
  uniquePhone,
} from "../../../test/fixtures";
import { buildApp } from "../../app";
import type { Tx } from "../../db/client";
import { AiError, chat } from "../ai";
import { getUser } from "../auth";
import { settleTokens } from "../settlement/service";
import { fraudCases } from "./schema";

vi.mock("../ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ai")>()),
  chat: vi.fn(async () => ({
    message: {
      role: "assistant" as const,
      content: JSON.stringify({
        summary: "Seq 1 signed twice.",
        messageToUser: "Your account is paused while a person checks.",
        suggestedAction: "unfreeze_with_warning",
        confidence: "low",
        likelyInnocentReason: "The phone may have been restored from a backup.",
      }),
    },
    model: "test",
    usage: { promptTokens: 1, completionTokens: 1 },
  })),
}));
vi.mock("../bot", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../bot")>()),
  sendTelegram: vi.fn(async () => "sent" as const),
}));

const app = buildApp();
beforeAll(() => {
  process.env.CRON_SECRET = "test-cron-secret";
});
afterAll(async () => closeTestDb());

async function stageCase(tx: Tx) {
  const v1 = await createUser(tx, { role: "vendor", phone: uniquePhone() });
  const v2 = await createUser(tx, {
    role: "vendor",
    phone: uniquePhone(),
    businessName: "Seun's Printing",
  });
  const a = await issueTestAllowance(tx, { fundKobo: 130_000, amountKobo: 100_000 });
  await settleTokens([payOffline(a.state, a.device.privateKey, v1, 80_000).token], {
    userId: v1.id,
  });
  await settleTokens([payOffline(a.state, a.device.privateKey, v2, 80_000).token], {
    userId: v2.id,
  });
  const [row] = await tx.select().from(fraudCases).where(eq(fraudCases.payerId, a.payer.id));
  const admin = await createUser(tx, { role: "admin", phone: uniquePhone(), name: "Kobo Admin" });
  return { caseId: row!.id, payer: a.payer, vendor: v1, admin: await authHeader(admin) };
}

const resolve = (id: string, headers: Record<string, string>, body: unknown) =>
  app.request(`/v1/admin/fraud-cases/${id}/resolve`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

describe("admin fraud API", () => {
  it("students and vendors get 403; no token gets 401", async () => {
    await withTestTx(async (tx) => {
      const { caseId, payer, vendor } = await stageCase(tx);
      for (const user of [payer, vendor]) {
        const headers = await authHeader(user);
        expect((await app.request("/v1/admin/fraud-cases", { headers })).status).toBe(403);
        expect((await app.request(`/v1/admin/fraud-cases/${caseId}`, { headers })).status).toBe(
          403,
        );
        const res = await resolve(caseId, headers, {
          action: "unfreeze",
          note: "Looks fine to me.",
        });
        expect(res.status).toBe(403);
      }
      expect((await app.request("/v1/admin/fraud-cases")).status).toBe(401);
      expect((await getUser(payer.id, tx))?.frozen).toBe(true);
    });
  });

  it("lists open cases and shows one with its evidence", async () => {
    await withTestTx(async (tx) => {
      const { caseId, payer, admin } = await stageCase(tx);
      const list = FraudCasesResponse.parse(
        await (await app.request("/v1/admin/fraud-cases?status=open", { headers: admin })).json(),
      );
      expect(list.items).toContainEqual(
        expect.objectContaining({
          id: caseId,
          payerName: payer.name,
          kind: "double_spend",
          atStakeKobo: 60_000,
          suggestedAction: "unfreeze_with_warning",
          confidence: "low",
          status: "open",
        }),
      );
      const one = FraudCaseResponse.parse(
        await (await app.request(`/v1/admin/fraud-cases/${caseId}`, { headers: admin })).json(),
      );
      expect(one.case.payer).toEqual({ id: payer.id, name: payer.name, frozen: true });
      expect(one.case.evidence.payments).toHaveLength(2);
      expect(one.case.likelyInnocentReason).toBe("The phone may have been restored from a backup.");

      const missing = "0190aaaa-0000-7000-8000-000000000000";
      expect(
        (await app.request(`/v1/admin/fraud-cases/${missing}`, { headers: admin })).status,
      ).toBe(404);
      expect((await app.request("/v1/admin/fraud-cases/nope", { headers: admin })).status).toBe(
        404,
      );
      expect(
        (await app.request("/v1/admin/fraud-cases?status=all", { headers: admin })).status,
      ).toBe(400);
    });
  });

  it("resolve with unfreeze unfreezes the payer and records who and why", async () => {
    await withTestTx(async (tx) => {
      const { caseId, payer, admin } = await stageCase(tx);
      const res = await resolve(caseId, admin, {
        action: "unfreeze",
        note: "  Restored her phone from a backup; warned her.  ",
      });
      expect(res.status).toBe(200);
      const { case: c } = FraudCaseResponse.parse(await res.json());
      expect(c).toMatchObject({
        status: "resolved",
        resolution: "unfreeze",
        resolutionNote: "Restored her phone from a backup; warned her.",
        resolvedByName: "Kobo Admin",
        payer: { frozen: false },
      });
      expect((await getUser(payer.id, tx))?.frozen).toBe(false);

      // A resolved case can't be resolved again, and it moves to the Resolved list.
      expect(
        (await resolve(caseId, admin, { action: "keep_frozen", note: "Changed my mind." })).status,
      ).toBe(400);
      const resolved = FraudCasesResponse.parse(
        await (
          await app.request("/v1/admin/fraud-cases?status=resolved", { headers: admin })
        ).json(),
      );
      expect(resolved.items.map((i) => i.id)).toContain(caseId);
    });
  });

  it("keep_frozen keeps the payer frozen", async () => {
    await withTestTx(async (tx) => {
      const { caseId, payer, admin } = await stageCase(tx);
      const res = await resolve(caseId, admin, {
        action: "keep_frozen",
        note: "Two vendors in a minute.",
      });
      expect(res.status).toBe(200);
      expect((await getUser(payer.id, tx))?.frozen).toBe(true);
    });
  });

  it("a note of 5 to 500 characters and a known action are required", async () => {
    await withTestTx(async (tx) => {
      const { caseId, payer, admin } = await stageCase(tx);
      for (const body of [
        { action: "unfreeze" },
        { action: "unfreeze", note: "ok" },
        { action: "unfreeze", note: "x".repeat(501) },
        { action: "refund", note: "Looks fine to me." },
      ]) {
        const res = await resolve(caseId, admin, body);
        expect(res.status).toBe(400);
        expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
          "invalid_input",
        );
      }
      expect((await getUser(payer.id, tx))?.frozen).toBe(true);
    });
  });

  it("the retry cron needs CRON_SECRET", async () => {
    await withTestTx(async () => {
      const path = "/v1/cron/retry-fraud-reviews";
      expect((await app.request(path, { method: "POST" })).status).toBe(401);
      const res = await app.request(path, {
        method: "POST",
        headers: { Authorization: "Bearer test-cron-secret" },
      });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ attempted: 0, reviewed: 0 });
      // Vercel Cron sends GET (DEPLOY.md §6).
      const get = await app.request(path, {
        headers: { Authorization: "Bearer test-cron-secret" },
      });
      expect(get.status).toBe(200);
      expect((await app.request(path)).status).toBe(401);
    });
  });

  it("opening the Open list retries a pending review (Hobby crons run daily)", async () => {
    await withTestTx(async (tx) => {
      vi.mocked(chat).mockRejectedValueOnce(new AiError("rate_limited"));
      const { caseId, admin } = await stageCase(tx);
      const [before] = await tx.select().from(fraudCases).where(eq(fraudCases.id, caseId));
      expect(before?.summary).toBeNull();

      const list = FraudCasesResponse.parse(
        await (await app.request("/v1/admin/fraud-cases?status=open", { headers: admin })).json(),
      );
      expect(list.items.find((i) => i.id === caseId)?.suggestedAction).toBe(
        "unfreeze_with_warning",
      );
      const [after] = await tx.select().from(fraudCases).where(eq(fraudCases.id, caseId));
      expect(after?.summary).toBe("Seq 1 signed twice.");
    });
  });
});
