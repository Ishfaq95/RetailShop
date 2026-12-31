import { describe, expect, it } from "vitest";
import { onlyAvailableShop } from "./shopDirectory";

describe("onlyAvailableShop", () => {
  it("opens the shop when it is the only available shop", () => {
    expect(onlyAvailableShop([{ slug: "al-madina-karyana" }], 1, "")).toEqual({ slug: "al-madina-karyana" });
  });

  it("keeps the shop list when more than one shop is available", () => {
    expect(onlyAvailableShop([{ slug: "one" }, { slug: "two" }], 2, "")).toBeNull();
  });

  it("does not auto-open a searched shop list", () => {
    expect(onlyAvailableShop([{ slug: "al-madina-karyana" }], 1, "madina")).toBeNull();
  });
});
