import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import { createDevice, createUser } from "../../../test/fixtures";
import { users } from "./schema";
import {
  freezeUser,
  getBankDetails,
  getDevice,
  getUser,
  getUserByTelegramChat,
  login,
  recordSync,
  register,
  setBankDetails,
  setTelegramChat,
  unfreezeUser,
  verifyPin,
} from "./service";

afterAll(async () => {
  await closeTestDb();
});

describe("auth/service", () => {
  it("normalises Nigerian phone numbers on register", async () => {
    await withTestTx(async (tx) => {
      const a = await register(
        {
          name: "Tolu Adebayo",
          phone: "0803 123 4567",
          matric: "CSC/2022/123",
          pin: "4821",
          role: "student",
          businessName: null,
        },
        tx,
      );
      expect(a.user.phone).toBe("+2348031234567");

      const b = await register(
        {
          name: "Bola Akin",
          phone: "8031234568",
          matric: null,
          pin: "5920",
          role: "student",
          businessName: null,
        },
        tx,
      );
      expect(b.user.phone).toBe("+2348031234568");
    });
  });

  it("rejects duplicate phone with 409 phone_taken", async () => {
    await withTestTx(async (tx) => {
      await register(
        {
          name: "First User",
          phone: "08031234500",
          matric: null,
          pin: "4821",
          role: "student",
          businessName: null,
        },
        tx,
      );

      await expect(
        register(
          {
            name: "Second User",
            phone: "+2348031234500",
            matric: null,
            pin: "5821",
            role: "student",
            businessName: null,
          },
          tx,
        ),
      ).rejects.toMatchObject({ code: "phone_taken", status: 409 });
    });
  });

  it("refuses weak or non-4-digit PINs", async () => {
    await withTestTx(async (tx) => {
      for (const badPin of ["0000", "1234", "1111", "7777", "123", "abcd"]) {
        await expect(
          register(
            {
              name: "Tolu Adebayo",
              phone: "08031234501",
              matric: null,
              pin: badPin,
              role: "student",
              businessName: null,
            },
            tx,
          ),
        ).rejects.toMatchObject({ code: "invalid_input", status: 400 });
      }
    });
  });

  it("stores PIN hashed (not equal to plaintext) and verifies it", async () => {
    await withTestTx(async (tx) => {
      const { user } = await register(
        {
          name: "Tolu Adebayo",
          phone: "08031234502",
          matric: null,
          pin: "4821",
          role: "student",
          businessName: null,
        },
        tx,
      );

      const [row] = await tx.select().from(users).where(eq(users.id, user.id));
      expect(row).toBeDefined();
      expect(row!.pinHash).not.toBe("4821");
      expect(row!.pinHash.length).toBeGreaterThan(20);
      expect(await verifyPin("4821", row!.pinHash)).toBe(true);
      expect(await verifyPin("9999", row!.pinHash)).toBe(false);
    });
  });

  it("locks account after 5 wrong PINs and resets count on a correct PIN", async () => {
    await withTestTx(async (tx) => {
      const u1 = await createUser(tx, { phone: "08031234503", pin: "4821" });

      // 2 wrong PINs, then correct PIN resets the counter.
      await expect(login({ phone: u1.phone, pin: "9999" }, tx)).rejects.toMatchObject({
        code: "wrong_pin",
        status: 401,
        message: "That PIN isn't right. 4 tries left.",
      });
      await expect(login({ phone: u1.phone, pin: "9999" }, tx)).rejects.toMatchObject({
        code: "wrong_pin",
        status: 401,
        message: "That PIN isn't right. 3 tries left.",
      });

      const ok = await login({ phone: u1.phone, pin: "4821" }, tx);
      expect(ok.user.id).toBe(u1.id);

      const [afterReset] = await tx.select().from(users).where(eq(users.id, u1.id));
      expect(afterReset!.failedPinCount).toBe(0);
      expect(afterReset!.pinLockedUntil).toBeNull();

      // Now 5 consecutive wrong PINs trigger pin_locked (429).
      for (let i = 1; i <= 4; i++) {
        const left = 5 - i;
        await expect(login({ phone: u1.phone, pin: "9999" }, tx)).rejects.toMatchObject({
          code: "wrong_pin",
          status: 401,
          message: `That PIN isn't right. ${left} ${left === 1 ? "try" : "tries"} left.`,
        });
      }
      await expect(login({ phone: u1.phone, pin: "9999" }, tx)).rejects.toMatchObject({
        code: "pin_locked",
        status: 429,
      });

      // Even the right PIN is blocked while locked.
      await expect(login({ phone: u1.phone, pin: "4821" }, tx)).rejects.toMatchObject({
        code: "pin_locked",
        status: 429,
      });
    });
  });

  it("freezes idempotently and unfreezes cleanly", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx);
      expect(user.frozen).toBe(false);

      await freezeUser(user.id, "double_spend", tx);
      const [first] = await tx.select().from(users).where(eq(users.id, user.id));
      expect(first!.frozenAt).not.toBeNull();
      expect(first!.frozenReason).toBe("double_spend");

      // Second freeze call is a no-op and preserves original reason/timestamp.
      await freezeUser(user.id, "other_reason", tx);
      const [second] = await tx.select().from(users).where(eq(users.id, user.id));
      expect(second!.frozenAt?.getTime()).toBe(first!.frozenAt?.getTime());
      expect(second!.frozenReason).toBe("double_spend");

      const fetched = await getUser(user.id, tx);
      expect(fetched?.frozen).toBe(true);

      await unfreezeUser(user.id, tx);
      const unfrozen = await getUser(user.id, tx);
      expect(unfrozen?.frozen).toBe(false);
    });
  });

  it("manages telegram chat, sync state, devices, and bank details", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx, { role: "vendor" });

      expect(await getUserByTelegramChat(123456789, tx)).toBeNull();
      await setTelegramChat(user.id, 123456789, tx);
      const linked = await getUserByTelegramChat(123456789, tx);
      expect(linked?.id).toBe(user.id);
      expect(linked?.telegramLinked).toBe(true);
      await setTelegramChat(user.id, null, tx);
      expect(await getUserByTelegramChat(123456789, tx)).toBeNull();

      await recordSync(user.id, 3, tx);
      const [synced] = await tx.select().from(users).where(eq(users.id, user.id));
      expect(synced!.lastSyncAt).not.toBeNull();
      expect(synced!.lastSyncPendingCount).toBe(3);

      expect(await getBankDetails(user.id, tx)).toBeNull();
      await setBankDetails(
        user.id,
        {
          bankCode: "058",
          bankName: "GTBank",
          accountNumber: "0123456789",
          accountName: "MAMA TOLU FOODS",
        },
        tx,
      );
      expect(await getBankDetails(user.id, tx)).toEqual({
        bankCode: "058",
        bankName: "GTBank",
        accountNumber: "0123456789",
        accountName: "MAMA TOLU FOODS",
      });

      const device = await createDevice(tx, user.id);
      const fetchedDevice = await getDevice(device.deviceId, tx);
      expect(fetchedDevice).not.toBeNull();
      expect(fetchedDevice!.userId).toBe(user.id);
      expect(Buffer.from(fetchedDevice!.publicKey)).toEqual(Buffer.from(device.publicKey));
    });
  });
});
