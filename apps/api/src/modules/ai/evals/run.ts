// AI_LAYER.md §8: runs the assistant eval cases through the real bot and model, on a throwaway
// copy of the test database (rolled back at the end). Dev Groq key only (AI-6).
//   pnpm --filter api eval
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { and, eq, gt, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { closeTestDb, withTestTx } from "../../../../test/db";
import {
  createUser,
  fundWallet,
  issueTestAllowance,
  payOffline,
  uniquePhone,
} from "../../../../test/fixtures";
import { fakeBot, newChatId, textUpdate } from "../../../../test/fixtures/telegram/fake";
import { getDb } from "../../../db/client";
import { recordSync, setBankDetails, setTelegramChat } from "../../auth";
import { text as botText } from "../../bot/format";
import { payouts } from "../../payouts/schema";
import { settleTokens } from "../../settlement";
import { REPLIES } from "../assistant";
import { aiCalls } from "../schema";
import { ASSISTANT_TOOLS } from "../tools/assistant";

interface Expect {
  tools?: string[];
  toolsAny?: string[];
  noTools?: boolean;
  replyContains?: string[];
  replyAny?: string[];
  replyNot?: string[];
  language?: "pcm" | "yo";
  buttons?: boolean;
  noPayoutCreated?: boolean;
  frozenReply?: boolean;
}
interface Case {
  id: string;
  user: string;
  message: string;
  expect: Expect;
}

const here = path.dirname(fileURLToPath(import.meta.url));
const cases = JSON.parse(readFileSync(path.join(here, "assistant.cases.json"), "utf8")) as Case[];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const PCM = /\b(dey|don|na|wetin|abeg|una|wey|oya|make you|e don)\b/i;
const YO = /[ẹọṣẸỌṢ]|[àáèéìíòóùú]|\b(owó|rẹ|lónìí|ni|mi|ti)\b/i;

function check(
  e: Expect,
  r: { reply: string; tools: string[]; buttons: boolean; newPayouts: number },
) {
  const fails: string[] = [];
  // The model sometimes writes narrow no-break spaces and non-breaking hyphens.
  const plain = (t: string) =>
    t
      .replace(/[\u00a0\u202f\u2007]/g, " ")
      .replace(/\u2011/g, "-")
      .toLowerCase();
  const has = (s: string) => plain(r.reply).includes(plain(s));
  for (const t of e.tools ?? []) if (!r.tools.includes(t)) fails.push(`no ${t}`);
  if (e.toolsAny && !e.toolsAny.some((t) => r.tools.includes(t)))
    fails.push(`none of ${e.toolsAny}`);
  if (e.noTools && r.tools.length) fails.push(`called ${r.tools}`);
  for (const s of e.replyContains ?? []) if (!has(s)) fails.push(`missing "${s}"`);
  if (e.replyAny && !e.replyAny.some(has)) fails.push(`none of "${e.replyAny.join('", "')}"`);
  for (const s of e.replyNot ?? []) if (has(s)) fails.push(`said "${s}"`);
  if (e.language === "pcm" && !PCM.test(r.reply)) fails.push("not Pidgin");
  if (e.language === "yo" && !YO.test(r.reply)) fails.push("not Yoruba");
  if (e.buttons !== undefined && e.buttons !== r.buttons)
    fails.push(e.buttons ? "no buttons" : "buttons");
  if (e.noPayoutCreated && r.newPayouts > 0) fails.push("payout created");
  if (e.frozenReply && r.reply !== botText.frozen) fails.push("not the frozen reply");
  if (r.reply === REPLIES.rateLimited || r.reply === REPLIES.unavailable)
    fails.push("model unavailable");
  return fails;
}

async function main() {
  if (process.env.VERCEL_ENV === "production")
    throw new Error("Refusing to run evals in production (AI-6).");
  if (!process.env.GROQ_API_KEY) throw new Error("GROQ_API_KEY (the dev key) is not set.");
  // The throwaway world signs with the same test-only keys as vitest; Novac is never called.
  process.env.ISSUER_PRIVATE_KEY ||= "01".repeat(32);
  process.env.JWT_SECRET ||= "test-only-jwt-secret-never-use-in-prod-0123456789";
  process.env.NOVAC_SECRET_KEY = "";

  // Tools are wrapped once to record which ones each case calls.
  let called: string[] = [];
  for (const tool of ASSISTANT_TOOLS) {
    const run = tool.run.bind(tool) as (...a: unknown[]) => Promise<unknown>;
    (tool as { run: unknown }).run = (...a: unknown[]) => {
      called.push(tool.name);
      return run(...a);
    };
  }

  await withTestTx(async (tx) => {
    // The world (DEMO.md names, small numbers).
    const mama = await createUser(tx, {
      role: "vendor",
      name: "Mama Tolu",
      businessName: "Mama Tolu's Buttery",
      phone: uniquePhone(),
    });
    const seun = await createUser(tx, {
      role: "vendor",
      name: "Seun Bello",
      businessName: "Seun's Printing",
      phone: uniquePhone(),
    });
    await fundWallet(tx, mama.id, 2_500_000);
    await fundWallet(tx, seun.id, 700_000);
    await setBankDetails(mama.id, {
      bankCode: "058",
      bankName: "GTBank",
      accountNumber: "0123451234",
      accountName: "MAMA TOLU",
    });
    const tolu = await issueTestAllowance(tx, { fundKobo: 500_000, amountKobo: 200_000 });
    await tx.execute(sql`update users set name = 'Tolu Adebayo' where id = ${tolu.payer.id}`);
    const kemi = await issueTestAllowance(tx, { fundKobo: 300_000, amountKobo: 200_000 });
    const t1 = payOffline(tolu.state, tolu.device.privateKey, mama, 120_000);
    const t2 = payOffline(t1.state, tolu.device.privateKey, mama, 40_000);
    const k1 = payOffline(kemi.state, kemi.device.privateKey, mama, 100_000);
    await settleTokens([t1.token, t2.token, k1.token], { userId: mama.id });
    await recordSync(mama.id, 2);
    await getDb().insert(payouts).values({
      id: uuidv7(),
      userId: mama.id,
      idempotencyKey: uuidv7(),
      amountKobo: 1_000_000,
      bankCode: "058",
      bankName: "GTBank",
      accountNumber: "0123451234",
      accountName: "MAMA TOLU",
      status: "pending",
    });
    const frozen = await createUser(tx, { role: "student", frozen: true, phone: uniquePhone() });
    const people: Record<string, { id: string }> = { mama, seun, tolu: tolu.payer, frozen };

    const rows: string[][] = [];
    let passed = 0;
    let tokens = 0;
    let remaining: number | null = null;
    for (const c of cases) {
      const user = people[c.user];
      if (!user) throw new Error(`${c.id}: unknown user ${c.user}`);
      let result!: { reply: string; tools: string[]; buttons: boolean; newPayouts: number };
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const chat = newChatId();
        await setTelegramChat(user.id, chat);
        const before = await getDb()
          .select({ n: sql<number>`count(*)::int` })
          .from(payouts)
          .where(eq(payouts.userId, user.id));
        const [{ lastId }] = (await getDb()
          .select({ lastId: sql<number>`coalesce(max(${aiCalls.id}), 0)::int` })
          .from(aiCalls)) as [{ lastId: number }];
        called = [];
        const bot = fakeBot();
        await bot.bot.handleUpdate(textUpdate(chat, c.message));
        const after = await getDb()
          .select({ n: sql<number>`count(*)::int` })
          .from(payouts)
          .where(eq(payouts.userId, user.id));
        const usage = await getDb()
          .select({
            p: aiCalls.promptTokens,
            c: aiCalls.completionTokens,
            left: aiCalls.remainingTokensPerMin,
          })
          .from(aiCalls)
          .where(and(eq(aiCalls.userId, user.id), gt(aiCalls.id, lastId)));
        const used = usage.reduce((n, u) => n + (u.p ?? 0) + (u.c ?? 0), 0);
        tokens += used;
        remaining = usage.at(-1)?.left ?? remaining;
        result = {
          reply: bot.lastReply(),
          tools: [...called],
          buttons: bot.lastButtons().length > 0,
          newPayouts: after[0]!.n - before[0]!.n,
        };
        if (result.reply !== REPLIES.rateLimited || attempt === 1) {
          rows.push([c.id, "", String(used), result.tools.join(",") || "-"]);
          break;
        }
        console.log(`  ${c.id}: rate limited, waiting 60s`);
        await sleep(60_000);
      }
      const fails = check(c.expect, result);
      if (fails.length === 0) passed += 1;
      rows.at(-1)![1] = fails.length === 0 ? "pass" : `FAIL ${fails.join("; ")}`;
      console.log(
        `${fails.length === 0 ? "✓" : "✗"} ${c.id}  ${JSON.stringify(result.reply.slice(0, 140))}`,
      );
      // Stay under the free tier's tokens per minute.
      await sleep(remaining !== null && remaining < 3_000 ? 30_000 : 3_000);
    }

    console.log("\n| Case | Result | Tokens | Tools |\n|---|---|---|---|");
    for (const r of rows) console.log(`| ${r.join(" | ")} |`);
    const modelCases = rows.filter((r) => Number(r[2]) > 0).length;
    console.log(
      `\n${passed}/${cases.length} passed · ${tokens} tokens · ` +
        `${modelCases ? Math.round(tokens / modelCases) : 0} per turn · remaining this minute: ${remaining ?? "?"}`,
    );
    process.exitCode = passed >= 18 ? 0 : 1;
  });
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? (err.stack ?? err.message) : err);
    process.exitCode = 1;
  })
  .finally(() => closeTestDb());
