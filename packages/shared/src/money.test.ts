import { describe, expect, it } from "vitest";
import { formatKobo, naira } from "./money";

describe("naira", () => {
  it("converts naira to integer kobo", () => {
    expect(naira(12.5)).toBe(1250);
    expect(naira(500)).toBe(50_000);
  });
});

describe("formatKobo", () => {
  it("drops decimals when there are no kobo", () => {
    expect(formatKobo(1_250_000)).toBe("₦12,500");
    expect(formatKobo(0)).toBe("₦0");
  });

  it("shows two decimals when there are kobo", () => {
    expect(formatKobo(129_350)).toBe("₦1,293.50");
    expect(formatKobo(5)).toBe("₦0.05");
  });

  it("groups thousands", () => {
    expect(formatKobo(123_456_789_00)).toBe("₦123,456,789");
  });

  it("puts the sign before the naira sign", () => {
    expect(formatKobo(-50_000)).toBe("-₦500");
  });

  it("refuses non-integer kobo", () => {
    expect(() => formatKobo(12.5)).toThrow(RangeError);
  });
});
