import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import { createUser, issueTestAllowance, uniquePhone } from "../../../test/fixtures";
import { openAllowanceSummary } from "../allowances";
import { recordSync, setTelegramChat } from "../auth";
import { sendTelegram } from "../bot";
import { runNudges } from "./service";

vi.mock("../bot", async (orig) => ({
  ...(await orig<typeof import("../bot")>()),
  sendTelegram: vi.fn(async () => "sent" as const),
}));

const sent = vi.mocked(sendTelegram);
const H = 3_600_000;
let chat = 9_100_000_000;
const sentTo = (id: string) => sent.mock.calls.filter(([userId]) => userId === id);

beforeEach(() => sent.mockClear());
afterAll(async () => closeTestDb());

describe("runNudges", () => {
  it("sends one nudge per user per day even when run twice, and never calls the model", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    await withTestTx(async (tx) => {
      const vendor = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      await setTelegramChat(vendor.id, (chat += 1));
      await recordSync(vendor.id, 3);
      const later = new Date(Date.now() + 25 * H);

      const first = await runNudges(later, { gapMs: 0 });
      await runNudges(later, { gapMs: 0 });

      expect(sentTo(vendor.id)).toEqual([
        [vendor.id, "You have 3 payments waiting. Open Kobo with data to collect them."],
      ]);
      expect(first.byRule.unsynced).toBeGreaterThanOrEqual(1);
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("skips frozen and unlinked people", async () => {
    await withTestTx(async (tx) => {
      const frozen = await createUser(tx, { role: "vendor", frozen: true, phone: uniquePhone() });
      await setTelegramChat(frozen.id, (chat += 1));
      await recordSync(frozen.id, 3);
      const unlinked = await createUser(tx, { role: "vendor", phone: uniquePhone() });
      await recordSync(unlinked.id, 3);

      await runNudges(new Date(Date.now() + 25 * H), { gapMs: 0 });
      expect(sentTo(frozen.id)).toEqual([]);
      expect(sentTo(unlinked.id)).toEqual([]);
    });
  });

  it("tells a student their offline money ends soon", async () => {
    await withTestTx(async (tx) => {
      const a = await issueTestAllowance(tx, { amountKobo: 120_000 });
      await setTelegramChat(a.payer.id, (chat += 1));
      const [open] = await openAllowanceSummary(a.payer.id);
      const nearEnd = new Date(Date.parse(open!.expiresAt) - 2 * H);

      await runNudges(nearEnd, { gapMs: 0 });
      expect(sentTo(a.payer.id)).toHaveLength(1);
      expect(sentTo(a.payer.id)[0]![1]).toMatch(
        /^Your offline money \(₦1,200\) expires (today|tomorrow)\. Open Kobo with data to renew it\.$/,
      );
    });
  });
});
