import { describe, expect, it } from "vitest";
import { ApiError } from "../../lib/errors";
import { signToken, verifyToken } from "./jwt";

describe("auth/jwt", () => {
  it("signs and verifies a valid token", async () => {
    const token = await signToken({ sub: "01930000-0000-7000-8000-000000000001", role: "student" });
    const claims = await verifyToken(token);
    expect(claims).toEqual({
      sub: "01930000-0000-7000-8000-000000000001",
      role: "student",
    });
  });

  it("rejects an expired token with 401 unauthenticated", async () => {
    const pastSec = Math.floor(Date.now() / 1000) - 3600;
    const token = await signToken(
      { sub: "01930000-0000-7000-8000-000000000002", role: "vendor" },
      { nowSec: pastSec, ttlSec: 60 },
    );

    await expect(verifyToken(token)).rejects.toMatchObject({
      code: "unauthenticated",
      status: 401,
    });
  });

  it("rejects a tampered token with 401 unauthenticated", async () => {
    const token = await signToken({ sub: "01930000-0000-7000-8000-000000000003", role: "student" });
    const [header, payload, signature] = token.split(".");
    const flippedSig = (signature![0] === "a" ? "b" : "a") + signature!.slice(1);
    const tampered = `${header}.${payload}.${flippedSig}`;

    try {
      await verifyToken(tampered);
      expect.unreachable("should have rejected tampered token");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).code).toBe("unauthenticated");
      expect((err as ApiError).status).toBe(401);
    }
  });

  it("rejects empty or malformed tokens with 401 unauthenticated", async () => {
    await expect(verifyToken("")).rejects.toMatchObject({
      code: "unauthenticated",
      status: 401,
    });
    await expect(verifyToken("not-a-jwt")).rejects.toMatchObject({
      code: "unauthenticated",
      status: 401,
    });
  });
});
