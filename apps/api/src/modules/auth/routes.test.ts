import { fromHex, generateKeyPair, publicKeyFromPrivate, toHex } from "@kobo/engine";
import {
  IssuerKeyResponse,
  MeResponse,
  RegisterDeviceResponse,
  RegisterResponse,
} from "@kobo/shared/api";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeTestDb, withTestTx } from "../../../test/db";
import { authHeader, createUser } from "../../../test/fixtures";
import { buildApp } from "../../app";
import { rejectFrozen, requireAuth, requireRole, resetRateLimits } from "./middleware";

beforeEach(() => {
  resetRateLimits();
});

afterAll(async () => {
  await closeTestDb();
});

describe("auth/routes", () => {
  it("POST /v1/auth/register returns 201 with token + user and never leaks pin_hash or personal data in logs", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      await withTestTx(async () => {
        const app = buildApp();
        const res = await app.request("/v1/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "Tolu Adebayo",
            phone: "08031234567",
            matric: "CSC/2022/123",
            pin: "4821",
            role: "student",
            businessName: null,
          }),
        });

        expect(res.status).toBe(201);
        const body = (await res.json()) as Record<string, unknown>;
        const parsed = RegisterResponse.parse(body);
        expect(parsed.user.phone).toBe("+2348031234567");
        expect(parsed.user.frozen).toBe(false);
        expect(parsed.user.telegramLinked).toBe(false);
        expect("pin_hash" in (body.user as Record<string, unknown>)).toBe(false);
        expect("pinHash" in (body.user as Record<string, unknown>)).toBe(false);

        // SEC-2: verify PIN, JWT and phone never appear in logs.
        const allLogs = [
          ...logSpy.mock.calls.flat(),
          ...errSpy.mock.calls.flat(),
          ...warnSpy.mock.calls.flat(),
        ].join(" ");
        expect(allLogs).not.toContain("4821");
        expect(allLogs).not.toContain(parsed.token);
        expect(allLogs).not.toContain("08031234567");
        expect(allLogs).not.toContain("+2348031234567");
      });
    } finally {
      logSpy.mockRestore();
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it("POST /v1/auth/register refuses role=admin with 400 invalid_input (T11)", async () => {
    await withTestTx(async () => {
      const app = buildApp();
      const res = await app.request("/v1/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Sneaky Admin",
          phone: "08031234569",
          matric: null,
          pin: "4821",
          role: "admin",
          businessName: null,
        }),
      });
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: { code: "invalid_input" } });
    });
  });

  it("POST /v1/auth/login returns 401 wrong_pin with tries left and 200 on success", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx, { phone: "08031234570", pin: "4821" });
      const app = buildApp();

      const bad = await app.request("/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "08031234570", pin: "9999" }),
      });
      expect(bad.status).toBe(401);
      expect(await bad.json()).toEqual({
        error: { code: "wrong_pin", message: "That PIN isn't right. 4 tries left." },
      });

      const good = await app.request("/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: user.phone, pin: "4821" }),
      });
      expect(good.status).toBe(200);
      const parsed = RegisterResponse.parse(await good.json());
      expect(parsed.user.id).toBe(user.id);
    });
  });

  it("GET /v1/me requires auth (401 without token) and returns user + placeholder balances", async () => {
    await withTestTx(async (tx) => {
      const user = await createUser(tx);
      const app = buildApp();

      const unauth = await app.request("/v1/me");
      expect(unauth.status).toBe(401);
      expect(await unauth.json()).toMatchObject({ error: { code: "unauthenticated" } });

      const headers = await authHeader(user);
      const ok = await app.request("/v1/me", { headers });
      expect(ok.status).toBe(200);
      const parsed = MeResponse.parse(await ok.json());
      expect(parsed.user.id).toBe(user.id);
      expect(parsed.balances).toEqual({ walletKobo: 0, offlineReservedKobo: 0 });
      expect(parsed.openAllowances).toEqual([]);
    });
  });

  it("rejectFrozen blocks frozen users with 403 account_frozen", async () => {
    await withTestTx(async (tx) => {
      const frozen = await createUser(tx, { frozen: true, frozenReason: "double_spend" });
      const active = await createUser(tx);
      const app = buildApp();
      app.get("/protected-money", requireAuth, rejectFrozen, (c) => c.json({ ok: true }));

      const resFrozen = await app.request("/v1/protected-money", {
        headers: await authHeader(frozen),
      });
      expect(resFrozen.status).toBe(403);
      expect(await resFrozen.json()).toMatchObject({ error: { code: "account_frozen" } });

      const resActive = await app.request("/v1/protected-money", {
        headers: await authHeader(active),
      });
      expect(resActive.status).toBe(200);
    });
  });

  it("requireRole('vendor') returns 403 forbidden for students and allows vendors", async () => {
    await withTestTx(async (tx) => {
      const student = await createUser(tx, { role: "student" });
      const vendor = await createUser(tx, { role: "vendor" });
      const app = buildApp();
      app.get("/vendor-only", requireAuth, requireRole("vendor"), (c) => c.json({ ok: true }));

      const resStudent = await app.request("/v1/vendor-only", {
        headers: await authHeader(student),
      });
      expect(resStudent.status).toBe(403);
      expect(await resStudent.json()).toMatchObject({ error: { code: "forbidden" } });

      const resVendor = await app.request("/v1/vendor-only", {
        headers: await authHeader(vendor),
      });
      expect(resVendor.status).toBe(200);
    });
  });

  it("POST /v1/devices registers a key, is idempotent for same user, and returns 409 for another user", async () => {
    await withTestTx(async (tx) => {
      const alice = await createUser(tx);
      const bob = await createUser(tx);
      const app = buildApp();
      const { publicKey } = generateKeyPair();
      const keyHex = toHex(publicKey);

      const first = await app.request("/v1/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeader(alice)) },
        body: JSON.stringify({ devicePublicKey: keyHex, label: "Chrome on Android" }),
      });
      expect(first.status).toBe(201);
      const { deviceId } = RegisterDeviceResponse.parse(await first.json());

      const second = await app.request("/v1/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeader(alice)) },
        body: JSON.stringify({ devicePublicKey: keyHex }),
      });
      expect(second.status).toBe(200);
      expect(RegisterDeviceResponse.parse(await second.json()).deviceId).toBe(deviceId);

      const conflict = await app.request("/v1/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeader(bob)) },
        body: JSON.stringify({ devicePublicKey: keyHex }),
      });
      expect(conflict.status).toBe(409);

      const badKey = await app.request("/v1/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeader(alice)) },
        body: JSON.stringify({ devicePublicKey: "not-hex" }),
      });
      expect(badKey.status).toBe(400);
      expect(await badKey.json()).toMatchObject({ error: { code: "invalid_input" } });
    });
  });

  it("GET /v1/issuer-key returns the public key derived from ISSUER_PRIVATE_KEY", async () => {
    const app = buildApp();
    const res = await app.request("/v1/issuer-key");
    expect(res.status).toBe(200);
    const { publicKey } = IssuerKeyResponse.parse(await res.json());
    const expected = toHex(publicKeyFromPrivate(fromHex(process.env.ISSUER_PRIVATE_KEY!)));
    expect(publicKey).toBe(expected);
  });

  it("rate limits auth routes at 10 requests per minute", async () => {
    await withTestTx(async () => {
      const app = buildApp();
      for (let i = 0; i < 10; i++) {
        const res = await app.request("/v1/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.42" },
          body: JSON.stringify({ phone: "08039999999", pin: "9999" }),
        });
        expect(res.status).toBe(401);
      }
      const blocked = await app.request("/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.42" },
        body: JSON.stringify({ phone: "08039999999", pin: "9999" }),
      });
      expect(blocked.status).toBe(429);
      expect(await blocked.json()).toMatchObject({ error: { code: "rate_limited" } });
    });
  });
});
