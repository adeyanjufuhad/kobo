// Drizzle client. Created on first use so tests and the health route don't need a database.
// Driver: postgres.js for now; Habeeb confirms postgres vs @neondatabase/serverless in his TASK-01.
import { AsyncLocalStorage } from "node:async_hooks";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "../lib/env";
import { ApiError } from "../lib/errors";
import * as schema from "./schema";

export type Db = ReturnType<typeof drizzle<typeof schema>>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;

let db: Db | undefined;
const txStorage = new AsyncLocalStorage<DbOrTx>();

/** Run a callback with a bound DB/transaction (used by `withTestTx` in tests). */
export function runWithDb<T>(handle: DbOrTx, fn: () => T): T {
  return txStorage.run(handle, fn);
}

export function getDb(tx?: DbOrTx): DbOrTx {
  if (tx) return tx;
  const scoped = txStorage.getStore();
  if (scoped) return scoped;
  if (!db) {
    const url = process.env.DATABASE_URL || env.DATABASE_URL;
    if (!url) {
      console.error("[db] DATABASE_URL is not set");
      throw new ApiError("unavailable", 503);
    }
    db = drizzle(postgres(url, { prepare: false }), { schema });
  }
  return db;
}
