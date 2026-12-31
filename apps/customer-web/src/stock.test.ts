import { describe, expect, it } from "vitest";
import { isOutOfStock, stockLabel } from "./stock";

describe("stockLabel", () => {
  it("shows the available quantity when the shop shares exact stock", () => {
    expect(stockLabel({ available: "20" })).toBe("Available 20");
    expect(isOutOfStock({ available: "20" })).toBe(false);
  });

  it("treats a zero quantity as out of stock", () => {
    expect(stockLabel({ available: "0" })).toBe("Out of stock");
    expect(stockLabel({ available: "0.000" })).toBe("Out of stock");
    expect(isOutOfStock({ available: "0" })).toBe(true);
  });

  it("keeps status-only labels when quantity is hidden", () => {
    expect(stockLabel({ status: "available" })).toBe("In stock");
    expect(stockLabel({ status: "out_of_stock" })).toBe("Out of stock");
    expect(isOutOfStock({ status: "out_of_stock" })).toBe(true);
  });
});
