import { canUse, defaultExperience, remainingQuantity } from "../src/access";

test("login opens the customer shop directory", () => {
  expect(defaultExperience([])).toBe("customer");
  expect(
    defaultExperience([
      {
        id: "m1",
        businessId: "b1",
        status: "active",
        roleIds: [],
        branchIds: [],
        business: { id: "b1", name: "Shop", slug: "shop", status: "active" },
      },
    ]),
  ).toBe("customer");
});

test("permission checks hide screens the role cannot use", () => {
  expect(canUse(["orders.read"], "orders.read")).toBe(true);
  expect(canUse(["sales.read"], "orders.read")).toBe(false);
  expect(canUse(["delivery.update_assigned"], ["delivery.read", "delivery.update_assigned"])).toBe(true);
});

test("remaining order quantity stays a decimal string", () => {
  expect(remainingQuantity({ quantity: "2", fulfilledQuantity: "0.5", cancelledQuantity: "0" })).toBe("1.5");
  expect(remainingQuantity({ quantity: "1", fulfilledQuantity: "1" })).toBe("0");
});
