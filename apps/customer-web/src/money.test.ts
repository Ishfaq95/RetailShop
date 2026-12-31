import { describe, expect, it } from "vitest";
import { formatDuePkr, formatPkr } from "./money";

describe("formatPkr", () => {
  it("formats paisa as rupees", () => {
    expect(formatPkr(18000)).toBe("PKR 180.00");
  });
});

describe("formatDuePkr", () => {
  it("shows unpaid balance as a negative amount", () => {
    expect(formatDuePkr(1500)).toBe("-PKR 15.00");
    expect(formatDuePkr(0)).toBe("PKR 0.00");
  });
});
