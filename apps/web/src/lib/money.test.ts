import { describe, expect, it } from "vitest";
import { formatPkr, rupeesToMinor } from "./money";

describe("money helpers", () => {
  it("formats paisa as PKR", () => {
    expect(formatPkr(18000)).toBe("PKR 180.00");
  });

  it("converts rupee input to integer paisa", () => {
    expect(rupeesToMinor("180.50")).toBe(18050);
  });
});
