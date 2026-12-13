// TASK-02 §9 webhook.test.ts, plus the link-code, unlink and cleanup routes.
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import { authHeader, createUser, uniquePhone } from "../../../test/fixtures";
import { fakeBot, newChatId, textUpdate } from "../../../test/fixtures/telegram/fake";
import { buildApp } from "../../app";
import { getUser, setTelegramChat } from "../auth";
import { resetRateLimits } from "../auth/middleware";
import { setBotForTests } from "./bot";
import { text } from "./format";
import { CODE_TTL_MS, resetLinkThrottle } from "./linking";
import { botLinks, payoutDrafts } from "./schema";

const SECRET = "test-webhook-secret-0123456789";
const CRON = "test-cron-secret";

beforeEach(() => {
  resetRateLimits();
  resetLinkThrottle();
  vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", SECRET);
  vi.stubEnv("CRON_SECRET", CRON);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  setBotForTests(undefined);
});
afterAll(async () => closeTestDb());

function post(body: unknown, secret?: string) {
  return buildApp().request("/v1/bot/telegram", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(secret === undefined ? {} : { "X-Telegram-Bot-Api-Secret-Token": secret }),
    },
    body: JSON.stringify(body),
  });
}

describe("POST /v1/bot/telegram", () => {
  it("refuses a missing or wrong secret before doing anything", async () => {
    const t = fakeBot();
    setBotForTests(t.bot);
    const update = textUpdate(newChatId(), "hello");
    for (const secret of [undefined, "", "wrong", SECRET.slice(0, -1), `${SECRET}x`]) {
      const res = await post(update, secret);
      expect(res.status).toBe(401);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
        "unauthenticated",
      );
    }
    expect(t.calls).toHaveLength(0);
  });

  it("handles the update with the right secret", async () => {
    await withTestTx(async () => {
      const t = fakeBot();
      setBotForTests(t.bot);
      const res = await post(textUpdate(newChatId(), "hello"), SECRET);
      expect(res.status).toBe(200);
      expect(t.replies()).toEqual([text.instructions]);
    });
  });

  it("still answers 200 when a handler fails, and logs it", async () => {
    await withTestTx(async () => {
      const t = fakeBot({ fail: true });
      setBotForTests(t.bot);
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const res = await post(textUpdate(newChatId(), "hello"), SECRET);
      expect(res.status).toBe(200);
      expect(t.calls).toHaveLength(1);
      expect(log).toHaveBeenCalled();
    });
  });

  it("still answers 200 for a body that isn't an update", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await buildApp().request("/v1/bot/telegram", {
      method: "POST",
      headers: { "X-Telegram-Bot-Api-Secret-Token": SECRET },
      body: "not json",
    });
    expect(res.status).toBe(200);
  });
});

describe("link code and unlink routes", () => {
  it("POST /v1/bot/link-code gives a 6-digit code, its expiry and the bot link", async () => {
    await withTestTx(async (tx) => {
      setBotForTests(fakeBot().bot);
      const user = await createUser(tx, { phone: uniquePhone() });
      const res = await buildApp().request("/v1/bot/link-code", {
        method: "POST",
        headers: await authHeader(user),
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { code: string; expiresAt: string; botUrl: string };
      expect(body.code).toMatch(/^\d{6}$/);
      expect(body.botUrl).toBe(`https://t.me/kobo_test_bot?start=${body.code}`);
      const left = Date.parse(body.expiresAt) - Date.now();
      expect(left).toBeGreaterThan(CODE_TTL_MS - 5_000);
      expect(left).toBeLessThanOrEqual(CODE_TTL_MS);
    });
  });

  it("POST /v1/bot/link-code needs a signed-in user", async () => {
    const res = await buildApp().request("/v1/bot/link-code", { method: "POST" });
    expect(res.status).toBe(401);
  });

  it("DELETE /v1/bot/link unlinks Telegram", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx, { phone: uniquePhone() });
      await setTelegramChat(user.id, newChatId());
      const res = await buildApp().request("/v1/bot/link", {
        method: "DELETE",
        headers: await authHeader(user),
      });
      expect(res.status).toBe(204);
      expect((await getUser(user.id))?.telegramLinked).toBe(false);
    });
  });
});

describe("/v1/cron/cleanup", () => {
  it("needs the cron secret", async () => {
    for (const method of ["GET", "POST"]) {
      const res = await buildApp().request("/v1/cron/cleanup", { method });
      expect(res.status).toBe(401);
    }
  });

  it("deletes expired codes and expires drafts older than an hour", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      const other = await createUser(tx, { phone: uniquePhone() });
      await tx.insert(botLinks).values([
        { code: "111111", userId: user.id, expiresAt: new Date(Date.now() - 1_000) },
        { code: "222222", userId: other.id, expiresAt: new Date(Date.now() + 60_000) },
      ]);
      const oldId = "0193c8a0-0000-7000-8000-000000000001";
      const newId = "0193c8a0-0000-7000-8000-000000000002";
      await tx.insert(payoutDrafts).values([
        {
          id: oldId,
          userId: user.id,
          amountKobo: 60_000,
          createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
        },
        { id: newId, userId: user.id, amountKobo: 60_000 },
      ]);

      const res = await buildApp().request("/v1/cron/cleanup", {
        method: "GET",
        headers: { Authorization: `Bearer ${CRON}` },
      });
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ codes: 1, drafts: 1 });
      expect((await tx.select().from(botLinks)).map((r) => r.code)).toEqual(["222222"]);
      const [old] = await tx.select().from(payoutDrafts).where(eq(payoutDrafts.id, oldId));
      const [fresh] = await tx.select().from(payoutDrafts).where(eq(payoutDrafts.id, newId));
      expect(old!.status).toBe("expired");
      expect(fresh!.status).toBe("open");
    });
  });
});
