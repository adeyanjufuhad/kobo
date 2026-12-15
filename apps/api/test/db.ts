// Test database helper: isolates every test inside a rolled-back transaction (docs/TESTING.md §2).
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { runWithDb, type Db, type Tx } from "../src/db/client";
import * as schema from "../src/db/schema";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoEnvPath = path.resolve(__dirname, "../../../.env");

let sqlClient: ReturnType<typeof postgres> | undefined;
let testDb: Db | undefined;

function getTestDb(): Db {
  if (!testDb) {
    if (existsSync(repoEnvPath)) {
      process.loadEnvFile(repoEnvPath);
    }
    const testUrl = process.env.TEST_DATABASE_URL?.trim();
    const devUrl = process.env.DATABASE_URL?.trim();
    if (!testUrl) {
      throw new Error("[test/db] TEST_DATABASE_URL is not set (TEST-3).");
    }
    if (devUrl && testUrl === devUrl) {
      throw new Error("[test/db] Refusing to run: TEST_DATABASE_URL equals DATABASE_URL (TEST-3).");
    }
    sqlClient = postgres(testUrl, { prepare: false });
    testDb = drizzle(sqlClient, { schema });
  }
  return testDb;
}

class RollbackSentinel extends Error {
  constructor(public readonly value: unknown) {
    super("ROLLBACK_TEST_TX");
  }
}

/**
 * Run `fn` inside a Postgres transaction bound to `getDb()`, then roll it back so every test
 * starts clean and fast. Works for both service tests (using `tx`) and `app.request()` route tests.
 */
export async function withTestTx<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const db = getTestDb();
  try {
    // REPEATABLE READ freezes the snapshot at transaction start so parallel `withCommittedTestDb`
    // tests committing/deleting postings cannot shift system-account baselines mid-test.
    await db.transaction(
      async (tx) => {
        const value = await runWithDb(tx, () => fn(tx));
        throw new RollbackSentinel(value);
      },
      { isolationLevel: "repeatable read" },
    );
  } catch (err) {
    if (err instanceof RollbackSentinel) {
      return err.value as T;
    }
    throw err;
  }
  throw new Error("[test/db] Unreachable");
}

export async function closeTestDb(): Promise<void> {
  if (sqlClient) {
    await sqlClient.end({ timeout: 5 });
    sqlClient = undefined;
    testDb = undefined;
  }
}

/**
 * Run `fn` with `getDb()` bound to the test database itself, outside any test's transaction.
 *
 * In a `*.committed.test.ts` file rows really commit, for tests that need real concurrent
 * transactions (they can't share one). Those files run alone, after all the others
 * (vitest.config.ts), because ledgerCheck totals the whole database and would see their rows.
 * Everywhere else this is read only, so a stray write fails at once instead of making some
 * other file fail now and then. Never touches DATABASE_URL.
 */
export async function withCommittedTestDb<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const db = getTestDb();
  if (process.env.KOBO_TEST_COMMITS === "1") return runWithDb(db, () => fn(db));
  return db.transaction((tx) => runWithDb(tx, () => fn(tx as unknown as Db)), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}
