// The shared test database stays clean while files run in parallel (TESTING.md §2).
import { uuidv7 } from "uuidv7";
import { afterAll, describe, expect, it } from "vitest";
import { accounts } from "../src/db/schema";
import { closeTestDb, withCommittedTestDb } from "./db";

afterAll(async () => closeTestDb());

describe("withCommittedTestDb", () => {
  it("refuses to save rows outside a *.committed.test.ts file", async () => {
    const write = withCommittedTestDb((db) =>
      db.insert(accounts).values({ id: uuidv7(), ownerId: null, kind: "kobo_fees" }),
    );
    // 25006: read_only_sql_transaction
    await expect(write).rejects.toMatchObject({ cause: { code: "25006" } });
  });
});
