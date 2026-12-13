import { LedgerCheckResponse } from "@kobo/shared/api";
import { uuidv7 } from "uuidv7";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { closeTestDb, withCommittedTestDb, withTestTx } from "../../../test/db";
import { authHeader, createUser, uniquePhone } from "../../../test/fixtures";
import { buildApp } from "../../app";
import { journals, postings } from "./schema";
import { ledgerCheck, LedgerError, userAccount } from "./service";

afterEach(async () => {
  const report = await withCommittedTestDb((db) => ledgerCheck(db));
  expect(report.ok).toBe(true);
});

afterAll(async () => {
  await closeTestDb();
});

describe("ledger/ledgerCheck and admin route", () => {
  it("reports ok on a clean database and flags a hand-inserted unbalanced journal", async () => {
    await withTestTx(async (tx) => {
      expect(await ledgerCheck(tx)).toEqual({ ok: true, problems: [] });

      const user = await createUser(tx, { phone: uniquePhone() });
      const wallet = await userAccount(user.id, "wallet", tx);
      const badJournalId = uuidv7();

      // Hand-insert an unbalanced journal directly to verify ledgerCheck catches corruption.
      await tx.insert(journals).values({
        id: badJournalId,
        kind: "topup",
        ref: `corrupt_${badJournalId}`,
        meta: {},
      });
      await tx.insert(postings).values({
        journalId: badJournalId,
        accountId: wallet,
        amountKobo: 50_000,
      });

      const report = await ledgerCheck(tx);
      expect(report.ok).toBe(false);
      expect(report.problems.length).toBeGreaterThanOrEqual(2);
      expect(report.problems.some((p) => p.includes("Global postings sum"))).toBe(true);
      expect(report.problems.some((p) => p.includes(badJournalId))).toBe(true);
    });
  });

  it("GET /v1/admin/ledger-check enforces role=admin (SEC-5) and returns ok for admins", async () => {
    await withTestTx(async (tx) => {
      const student = await createUser(tx, { role: "student", phone: uniquePhone() });
      const admin = await createUser(tx, { role: "admin", phone: uniquePhone() });
      const app = buildApp();

      const resStudent = await app.request("/v1/admin/ledger-check", {
        headers: await authHeader(student),
      });
      expect(resStudent.status).toBe(403);
      expect(await resStudent.json()).toMatchObject({ error: { code: "forbidden" } });

      const resAdmin = await app.request("/v1/admin/ledger-check", {
        headers: await authHeader(admin),
      });
      expect(resAdmin.status).toBe(200);
      expect(LedgerCheckResponse.parse(await resAdmin.json())).toEqual({
        ok: true,
        problems: [],
      });
    });
  });

  it("maps LedgerError('insufficient_funds') to 409 insufficient_funds in the HTTP error handler", async () => {
    const app = buildApp();
    app.get("/test-insufficient", () => {
      throw new LedgerError("insufficient_funds");
    });

    const res = await app.request("/v1/test-insufficient");
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: {
        code: "insufficient_funds",
        message: "You don't have enough in your wallet for that.",
      },
    });
  });
});
