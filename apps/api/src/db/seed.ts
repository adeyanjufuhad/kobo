// System accounts, and demo users when DEMO_SEED=1.
// Idempotent: safe to run repeatedly on any database.
import { ensureSystemAccounts } from "../modules/ledger";

async function main() {
  const accounts = await ensureSystemAccounts();
  console.log("[seed] ensured system accounts:", Object.keys(accounts).join(", "));
  process.exit(0);
}

main().catch((err) => {
  console.error("[seed] failed:", err);
  process.exit(1);
});
