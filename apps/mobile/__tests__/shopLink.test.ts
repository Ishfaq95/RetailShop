import { formatPkr, parseShopSlug } from "../src/shopLink";

test("parses slug, shop path, and deep link", () => {
  expect(parseShopSlug("ali-mart")).toBe("ali-mart");
  expect(parseShopSlug("/shop/ali-mart")).toBe("ali-mart");
  expect(parseShopSlug("retailshop://shop/ali-mart")).toBe("ali-mart");
  expect(parseShopSlug("not a shop")).toBeNull();
});

test("formats paisa as PKR", () => {
  expect(formatPkr(18000)).toBe("PKR 180.00");
});
