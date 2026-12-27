import { describe, expect, it } from "vitest";
import { isSwaggerEnabled, loadConfig } from "./env.js";

const base = {
  MONGO_URI: "mongodb://127.0.0.1:27017/retail_shop?replicaSet=rs0",
  JWT_ACCESS_SECRET: "test-access-secret-value-32chars!",
  PAYMENT_WEBHOOK_SECRET: "production-webhook-secret",
};

describe("environment configuration", () => {
  it("refuses production start with placeholder secrets", () => {
    expect(() =>
      loadConfig({
        ...base,
        NODE_ENV: "production",
        JWT_ACCESS_SECRET: "replace-with-a-long-random-access-secret",
      }),
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it("requires a webhook secret in production and disables Swagger by default", () => {
    expect(() =>
      loadConfig({
        ...base,
        NODE_ENV: "production",
        PAYMENT_WEBHOOK_SECRET: undefined,
      }),
    ).toThrow(/PAYMENT_WEBHOOK_SECRET/);

    const env = loadConfig({
      ...base,
      NODE_ENV: "production",
    });
    expect(isSwaggerEnabled(env)).toBe(false);
    expect(isSwaggerEnabled(loadConfig({ ...base, NODE_ENV: "test" }))).toBe(true);
  });
});
