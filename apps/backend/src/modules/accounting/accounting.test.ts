import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { loadConfig } from "../../config/env.js";
import { createLogger } from "../../config/logger.js";
import { connectDatabase, disconnectDatabase } from "../../db/connect.js";
import { startTestMongo, stopTestMongo } from "../../test/mongo.js";

const env = loadConfig({
  NODE_ENV: "test",
  MONGO_URI: "mongodb://127.0.0.1:27017/placeholder",
  JWT_ACCESS_SECRET: "test-access-secret-value-32chars!",
  LOG_LEVEL: "silent",
  STORAGE_DIR: "tmp/test-uploads",
});

describe("expenses, cash, journals, and reports", () => {
  beforeAll(async () => {
    const mongoUri = await startTestMongo();
    await connectDatabase(mongoUri, createLogger(env));
  });

  afterAll(async () => {
    await disconnectDatabase();
    await stopTestMongo();
  });

  beforeEach(async () => {
    const collections = mongoose.connection.collections;
    await Promise.all(Object.values(collections).map((collection) => collection.deleteMany({})));
  });

  function app() {
    return createApp(env, createLogger(env));
  }

  async function register(server: ReturnType<typeof app>, email: string) {
    const response = await request(server).post("/api/v1/auth/register").send({
      name: email.split("@")[0],
      email,
      password: "Password123",
    });
    return response.body.data.tokens.accessToken as string;
  }

  async function onboard(server: ReturnType<typeof app>, token: string, slug: string) {
    const response = await request(server)
      .post("/api/v1/businesses")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: slug, slug });
    return response.body.data as { business: { id: string }; branch: { id: string } };
  }

  it("posts a cash sale into balanced journals and profit reports", async () => {
    const server = app();
    const token = await register(server, "books.owner@example.com");
    const shop = await onboard(server, token, "books-shop");
    const unit = await request(server)
      .post("/api/v1/units")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Piece", code: "PCS", dimension: "count", precision: 0 });
    const product = await request(server)
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Tea Pack",
        baseUnitId: unit.body.data.id,
        variants: [{ sku: "TEA-BOOKS", defaultPriceMinor: 18000, costMinor: 12000 }],
      });
    const variantId = product.body.data.variants[0].id as string;
    await request(server)
      .post("/api/v1/inventory/adjustments")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.branch.id,
        variantId,
        quantity: "3",
        direction: "increase",
        type: "opening",
        unitCostMinor: 12000,
      });
    const sale = await request(server)
      .post("/api/v1/pos/sales")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.branch.id,
        lines: [{ variantId, quantity: "1" }],
        payments: [{ method: "cash", amountMinor: 18000 }],
      });
    expect(sale.status).toBe(201);

    const trial = await request(server).get("/api/v1/reports/trial-balance").set("Authorization", `Bearer ${token}`);
    expect(trial.status).toBe(200);
    expect(trial.body.data.debitMinor).toBe(trial.body.data.creditMinor);

    const profit = await request(server).get("/api/v1/reports/profit-loss").set("Authorization", `Bearer ${token}`);
    expect(profit.body.data.revenueMinor).toBe(18000);
    expect(profit.body.data.profitMinor).toBe(6000);

    const journals = await request(server).get("/api/v1/journals").set("Authorization", `Bearer ${token}`);
    expect(journals.body.data.length).toBeGreaterThan(0);
  });

  it("records an expense, opens a cash session, and blocks cashiers from reports", async () => {
    const server = app();
    const token = await register(server, "cash.owner@example.com");
    const shop = await onboard(server, token, "cash-shop");
    const category = await request(server)
      .post("/api/v1/expense-categories")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Rent" });
    const expense = await request(server)
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${token}`)
      .send({
        categoryId: category.body.data.id,
        branchId: shop.branch.id,
        amountMinor: 15000,
        paymentAccount: "cash",
        incurredOn: "2026-12-21",
        note: "Shop rent",
      });
    expect(expense.status).toBe(201);

    const opened = await request(server)
      .post("/api/v1/cash-sessions/open")
      .set("Authorization", `Bearer ${token}`)
      .send({ branchId: shop.branch.id, openingFloatMinor: 100000 });
    expect(opened.status).toBe(201);
    await request(server)
      .post(`/api/v1/cash-sessions/${opened.body.data.id}/movements`)
      .set("Authorization", `Bearer ${token}`)
      .send({ direction: "in", amountMinor: 5000, reason: "Owner added change" });
    const closed = await request(server)
      .post(`/api/v1/cash-sessions/${opened.body.data.id}/close`)
      .set("Authorization", `Bearer ${token}`)
      .send({ countedCashMinor: 105000 });
    expect(closed.body.data.status).toBe("closed");
    expect(closed.body.data.varianceMinor).toBe(0);

    const profit = await request(server).get("/api/v1/reports/profit-loss").set("Authorization", `Bearer ${token}`);
    expect(profit.body.data.expenseMinor).toBeGreaterThanOrEqual(15000);

    const roles = await request(server).get("/api/v1/roles").set("Authorization", `Bearer ${token}`);
    const cashier = roles.body.data.find((role: { name: string }) => role.name === "Cashier");
    const invite = await request(server)
      .post("/api/v1/staff")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Cashier", email: "books.cashier@example.com", roleIds: [cashier.id] });
    await request(server).post("/api/v1/staff/accept").send({
      token: invite.body.data.inviteToken,
      password: "Password123",
    });
    const cashierLogin = await request(server).post("/api/v1/auth/login").send({
      email: "books.cashier@example.com",
      password: "Password123",
    });
    const blocked = await request(server)
      .get("/api/v1/reports/trial-balance")
      .set("Authorization", `Bearer ${cashierLogin.body.data.tokens.accessToken}`);
    expect(blocked.status).toBe(403);

    const other = await register(server, "other.books@example.com");
    await onboard(server, other, "other-books");
    const stolen = await request(server).get(`/api/v1/journals/${expense.body.data.journalId}`).set("Authorization", `Bearer ${other}`);
    expect(stolen.status).toBe(404);
  });
});
