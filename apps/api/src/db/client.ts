// Drizzle client. Created on first use so tests and the health route don't need a database.
// Driver: postgres.js for now; Habeeb confirms postgres vs @neondatabase/serverless in his TASK-01.
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { ApiError } from "../lib/errors";
import { env } from "../lib/env";
import * as schema from "./schema";

let db: ReturnType<typeof drizzle<typeof schema>> | undefined;

export function getDb() {
  if (!db) {
    if (!env.DATABASE_URL) {
      console.error("[db] DATABASE_URL is not set");
      throw new ApiError("unavailable", 503);
    }
    db = drizzle(postgres(env.DATABASE_URL, { prepare: false }), { schema });
  }
  return db;
}
