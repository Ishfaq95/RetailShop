import { describe, expect, it } from "vitest";
import { renderTemplate, resolveLocale } from "./notification.templates.js";

describe("notification templates", () => {
  it("renders English copy and falls back to English for an unsupported locale", () => {
    expect(resolveLocale("ur")).toBe("en");
    expect(resolveLocale("en-PK")).toBe("en");
    expect(renderTemplate("order.created", { orderNumber: "ORD-000001" }, "ur")).toEqual({
      title: "New order",
      body: "Order ORD-000001 was submitted.",
    });
  });
});
