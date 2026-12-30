import { describe, expect, it } from "vitest";
import { formatPkr } from "./money";

describe("formatPkr", () => {
  it("formats paisa as rupees", () => {
    expect(formatPkr(18000)).toBe("PKR 180.00");
  });
});
