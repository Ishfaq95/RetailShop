import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { loadConfig } from "../config/env.js";
import { createLogger } from "../config/logger.js";
import { documentedOperations, openApiDocument } from "./document.js";

const env = loadConfig({
  NODE_ENV: "test",
  MONGO_URI: "mongodb://127.0.0.1:27017/placeholder",
  JWT_ACCESS_SECRET: "test-access-secret-value-32chars!",
  LOG_LEVEL: "silent",
});

const implementedOperations = [
  "GET /health",
  "GET /health/live",
  "GET /health/ready",
  "GET /health/metrics",
  "POST /api/v1/auth/register",
  "POST /api/v1/auth/login",
  "POST /api/v1/auth/refresh",
  "POST /api/v1/auth/logout",
  "POST /api/v1/auth/password/forgot",
  "POST /api/v1/auth/password/reset",
  "GET /api/v1/auth/me",
  "POST /api/v1/businesses",
  "GET /api/v1/businesses/current",
  "PATCH /api/v1/businesses/current/settings",
  "POST /api/v1/businesses/current/switch",
  "GET /api/v1/branches",
  "POST /api/v1/branches",
  "PATCH /api/v1/branches/{id}",
  "GET /api/v1/staff",
  "POST /api/v1/staff",
  "POST /api/v1/staff/accept",
  "PATCH /api/v1/staff/{membershipId}",
  "GET /api/v1/roles",
  "POST /api/v1/roles",
  "PATCH /api/v1/roles/{roleId}",
  "GET /api/v1/categories",
  "POST /api/v1/categories",
  "PATCH /api/v1/categories/{id}",
  "GET /api/v1/units",
  "POST /api/v1/units",
  "GET /api/v1/units/conversions",
  "POST /api/v1/units/conversions",
  "GET /api/v1/products",
  "POST /api/v1/products",
  "GET /api/v1/products/{id}",
  "PATCH /api/v1/products/{id}",
  "POST /api/v1/products/{id}/variants",
  "POST /api/v1/products/{id}/images",
  "GET /api/v1/files/{id}",
  "GET /api/v1/prices",
  "POST /api/v1/prices",
  "GET /api/v1/prices/resolve",
  "GET /api/v1/public/shops",
  "GET /api/v1/public/shops/{slug}",
  "GET /api/v1/public/shops/{slug}/categories",
  "GET /api/v1/public/shops/{slug}/products",
  "GET /api/v1/public/files/{id}",
  "GET /api/v1/platform/businesses",
  "POST /api/v1/platform/businesses/{id}/suspend",
  "GET /api/v1/inventory/balances",
  "GET /api/v1/inventory/movements",
  "POST /api/v1/inventory/adjustments",
  "POST /api/v1/inventory/counts",
  "POST /api/v1/inventory/transfers",
  "GET /api/v1/inventory/reservations",
  "POST /api/v1/inventory/reservations",
  "POST /api/v1/inventory/reservations/expire",
  "POST /api/v1/inventory/reservations/{id}/release",
  "POST /api/v1/inventory/reservations/{id}/consume",
  "GET /api/v1/suppliers",
  "POST /api/v1/suppliers",
  "GET /api/v1/suppliers/{id}",
  "PATCH /api/v1/suppliers/{id}",
  "GET /api/v1/suppliers/{id}/statement",
  "POST /api/v1/suppliers/{id}/adjustments",
  "GET /api/v1/purchases",
  "POST /api/v1/purchases",
  "GET /api/v1/purchases/{id}",
  "POST /api/v1/purchases/{id}/cancel",
  "POST /api/v1/purchases/{id}/receipts",
  "GET /api/v1/purchases/{id}/attachments",
  "POST /api/v1/purchases/{id}/attachments",
  "GET /api/v1/purchases/{id}/attachments/{fileId}",
  "POST /api/v1/supplier-payments",
  "POST /api/v1/supplier-returns",
  "GET /api/v1/customers",
  "POST /api/v1/customers",
  "GET /api/v1/customers/{id}",
  "PATCH /api/v1/customers/{id}",
  "GET /api/v1/customers/{id}/statement",
  "GET /api/v1/customers/{id}/wallet",
  "POST /api/v1/customers/{id}/charges",
  "POST /api/v1/customers/{id}/payments",
  "POST /api/v1/customers/{id}/adjustments",
  "POST /api/v1/wallets/topups",
  "POST /api/v1/wallets/adjustments",
  "POST /api/v1/wallets/spends",
  "POST /api/v1/pos/sales",
  "GET /api/v1/sales",
  "GET /api/v1/sales/{id}",
  "POST /api/v1/sales/{id}/returns",
  "POST /api/v1/sales/{id}/cancel",
  "GET /api/v1/customer/carts/{businessId}",
  "PUT /api/v1/customer/carts/{businessId}",
  "GET /api/v1/customer/orders",
  "POST /api/v1/customer/orders",
  "GET /api/v1/customer/orders/{id}",
  "POST /api/v1/customer/orders/{id}/checkout",
  "GET /api/v1/public/checkout/{token}",
  "POST /api/v1/payments/return/jazzcash",
  "GET /api/v1/payments/return/easypaisa",
  "POST /api/v1/payments/return/easypaisa",
  "GET /api/v1/customer/accounts",
  "GET /api/v1/customer/businesses/{businessId}/account",
  "GET /api/v1/orders",
  "GET /api/v1/orders/{id}",
  "POST /api/v1/orders/{id}/confirm",
  "POST /api/v1/orders/{id}/reject",
  "POST /api/v1/orders/{id}/status",
  "POST /api/v1/orders/{id}/fulfil",
  "POST /api/v1/orders/{id}/cancel",
  "GET /api/v1/deliveries",
  "POST /api/v1/deliveries",
  "GET /api/v1/deliveries/assignees",
  "GET /api/v1/deliveries/{id}",
  "POST /api/v1/deliveries/{id}/assign",
  "POST /api/v1/deliveries/{id}/complete",
  "POST /api/v1/deliveries/{id}/fail",
  "POST /api/v1/deliveries/{id}/return",
  "POST /api/v1/deliveries/{id}/proof",
  "GET /api/v1/deliveries/{id}/proof/{fileId}",
  "GET /api/v1/payments",
  "POST /api/v1/payments",
  "POST /api/v1/payments/intents",
  "GET /api/v1/payments/{id}",
  "POST /api/v1/payments/{id}/confirm",
  "POST /api/v1/payments/{id}/attachments",
  "GET /api/v1/payments/{id}/attachments/{fileId}",
  "GET /api/v1/refunds",
  "POST /api/v1/refunds",
  "POST /api/v1/webhooks/{provider}",
  "GET /api/v1/accounts",
  "GET /api/v1/journals",
  "POST /api/v1/journals",
  "GET /api/v1/journals/{id}",
  "POST /api/v1/journals/{id}/reverse",
  "GET /api/v1/expense-categories",
  "POST /api/v1/expense-categories",
  "GET /api/v1/expenses",
  "POST /api/v1/expenses",
  "POST /api/v1/expenses/{id}/attachments",
  "GET /api/v1/cash-sessions",
  "POST /api/v1/cash-sessions/open",
  "POST /api/v1/cash-sessions/{id}/movements",
  "POST /api/v1/cash-sessions/{id}/close",
  "GET /api/v1/reports/{reportKey}",
  "GET /api/v1/access",
  "GET /api/v1/dashboard",
  "GET /api/v1/audit",
  "GET /api/v1/notifications",
  "GET /api/v1/notifications/unread-count",
  "POST /api/v1/notifications/read-all",
  "POST /api/v1/notifications/{id}/read",
  "POST /api/v1/devices",
  "DELETE /api/v1/devices",
  "GET /api/v1/notification-preferences",
  "PUT /api/v1/notification-preferences",
];

describe("OpenAPI documentation", () => {
  it("documents every implemented endpoint with a title and description", async () => {
    expect(documentedOperations.sort()).toEqual([...implementedOperations].sort());

    for (const [path, methods] of Object.entries(openApiDocument.paths)) {
      for (const [method, operation] of Object.entries(methods)) {
        expect(operation.summary, `${method.toUpperCase()} ${path} needs a title`).toBeTruthy();
        expect(operation.description, `${method.toUpperCase()} ${path} needs a description`).toBeTruthy();
        expect(operation.tags?.length, `${method.toUpperCase()} ${path} needs a tag`).toBeGreaterThan(0);
        if (["post", "patch"].includes(method) && path !== "/api/v1/platform/businesses/{id}/suspend") {
          expect(operation.requestBody, `${method.toUpperCase()} ${path} needs a request body`).toBeTruthy();
        }
      }
    }

    const response = await request(createApp(env, createLogger(env))).get("/api/docs.json");
    expect(response.status).toBe(200);
    expect(response.body.paths["/api/v1/auth/login"].post.summary).toBe("Login");
  });

  it("hides Swagger in production unless it is explicitly enabled", async () => {
    const productionEnv = loadConfig({
      NODE_ENV: "production",
      MONGO_URI: "mongodb://127.0.0.1:27017/placeholder",
      JWT_ACCESS_SECRET: "test-access-secret-value-32chars!",
      PAYMENT_WEBHOOK_SECRET: "production-webhook-secret",
      LOG_LEVEL: "silent",
    });
    const hidden = await request(createApp(productionEnv, createLogger(productionEnv))).get("/api/docs.json");
    expect(hidden.status).toBe(404);

    const enabledEnv = loadConfig({
      NODE_ENV: "production",
      MONGO_URI: "mongodb://127.0.0.1:27017/placeholder",
      JWT_ACCESS_SECRET: "test-access-secret-value-32chars!",
      PAYMENT_WEBHOOK_SECRET: "production-webhook-secret",
      SWAGGER_ENABLED: true,
      LOG_LEVEL: "silent",
    });
    const shown = await request(createApp(enabledEnv, createLogger(enabledEnv))).get("/api/docs.json");
    expect(shown.status).toBe(200);
  });
});
