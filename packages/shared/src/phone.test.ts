import { describe, expect, it } from "vitest";
import { normalisePhone } from "./phone";

describe("normalisePhone", () => {
  it.each(["08031234567", "8031234567", "+2348031234567", "2348031234567", "0803 123 4567"])(
    "accepts %s",
    (input) => {
      expect(normalisePhone(input)).toBe("+2348031234567");
    },
  );

  it.each(["12345", "", "0803123456", "+44803123456", "06031234567", "080312345678"])(
    "rejects %s",
    (input) => {
      expect(normalisePhone(input)).toBeNull();
    },
  );
});
