// Global vitest setup for API tests (docs/TESTING.md §2, TEST-3).
// Drops and recreates `public` on TEST_DATABASE_URL and runs all Drizzle migrations.
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoEnvPath = path.resolve(__dirname, "../../../.env");
const migrationsFolder = path.resolve(__dirname, "../drizzle");

export default async function setup(): Promise<void> {
  if (existsSync(repoEnvPath)) {
    process.loadEnvFile(repoEnvPath);
  }

  const testUrl = process.env.TEST_DATABASE_URL?.trim();
  const devUrl = process.env.DATABASE_URL?.trim();

  if (!testUrl) {
    throw new Error(
      "[test/setup] TEST_DATABASE_URL is not set. Point it at a throwaway Postgres database (TEST-3).",
    );
  }
  if (devUrl && testUrl === devUrl) {
    throw new Error(
      "[test/setup] Refusing to run: TEST_DATABASE_URL must not equal DATABASE_URL (TEST-3).",
    );
  }

  const client = postgres(testUrl, { max: 1, prepare: false, onnotice: () => {} });
  try {
    await client.unsafe(
      "DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public;",
    );
    const db = drizzle(client);
    await migrate(db, { migrationsFolder });
    // System accounts, committed once so tests (each in a rolled-back transaction) share them.
    await client.unsafe(
      `insert into accounts (id, owner_id, kind)
       select gen_random_uuid(), null, k
       from unnest(array['novac_clearing','payout_clearing','kobo_fees','fraud_loss']) as k
       on conflict do nothing`,
    );
  } finally {
    await client.end({ timeout: 5 });
  }
}
