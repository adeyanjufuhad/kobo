// `pnpm --filter api db:seed`: system accounts always; the DEMO.md world when DEMO_SEED=1, with
// PINs from DEMO_PIN (never committed). Safe to run again: nothing is created twice.
import { randomBytes } from "node:crypto";
import { ensureSystemAccounts } from "../modules/ledger";
import { getDb } from "./client";
import { seedDemo } from "./seed-demo";

async function main(): Promise<void> {
  await ensureSystemAccounts(getDb());
  console.log("[seed] system accounts ready");
  if (process.env.DEMO_SEED !== "1") return;

  // The seeded payments are signed and settled in this run, so any issuer key works for them;
  // production's key stays in Vercel. Tolu and Kemi get no offline money here: they load it live.
  if (!process.env.ISSUER_PRIVATE_KEY) {
    process.env.ISSUER_PRIVATE_KEY = randomBytes(32).toString("hex");
    console.log("[seed] no ISSUER_PRIVATE_KEY: using a one-off key for the seeded payments only");
  }
  const logins = await seedDemo(process.env.DEMO_PIN ?? "");
  console.log("[seed] demo world ready. Log in with these phones and the PIN from DEMO_PIN:");
  for (const l of logins) console.log(`  ${l.phone}  ${l.role.padEnd(7)}  ${l.name}`);
}

main().then(
  () => process.exit(0),
  (err: unknown) => {
    console.error("[seed] failed:", err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
