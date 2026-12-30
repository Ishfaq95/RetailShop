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

describe("purchase, sale, expense, and profit alignment", () => {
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

  it("keeps purchase cost out of profit until the goods are sold, then subtracts COGS and expenses", async () => {
    const server = app();
    const token = await register(server, "align.owner@example.com");
    const shop = await request(server)
      .post("/api/v1/businesses")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "align-shop", slug: "align-shop" });
    const branchId = shop.body.data.branch.id as string;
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
        variants: [{ sku: "TEA-ALIGN", defaultPriceMinor: 18000, costMinor: 1000 }],
      });
    const variantId = product.body.data.variants[0].id as string;
    const supplier = await request(server)
      .post("/api/v1/suppliers")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Align Supplier" });

    const purchase = await request(server)
      .post("/api/v1/purchases")
      .set("Authorization", `Bearer ${token}`)
      .send({
        supplierId: supplier.body.data.id,
        branchId,
        receiveNow: true,
        lines: [{ variantId, quantity: "10", unitId: unit.body.data.id, unitCostMinor: 1000 }],
      });
    expect(purchase.status).toBe(201);
    expect(purchase.body.data.receivedValueMinor).toBe(10000);

    const afterPurchase = await request(server).get("/api/v1/reports/profit-loss").set("Authorization", `Bearer ${token}`);
    expect(afterPurchase.body.data.revenueMinor).toBe(0);
    expect(afterPurchase.body.data.expenseMinor).toBe(0);
    expect(afterPurchase.body.data.profitMinor).toBe(0);

    const inventoryAfterPurchase = await request(server)
      .get("/api/v1/reports/inventory")
      .set("Authorization", `Bearer ${token}`);
    expect(inventoryAfterPurchase.body.data.totalMinor).toBe(10000);
    const payablesAfterPurchase = await request(server)
      .get("/api/v1/reports/payables")
      .set("Authorization", `Bearer ${token}`);
    expect(payablesAfterPurchase.body.data.totalMinor).toBe(10000);

    const sale = await request(server)
      .post("/api/v1/pos/sales")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId,
        lines: [{ variantId, quantity: "2" }],
        payments: [{ method: "cash", amountMinor: 36000 }],
      });
    expect(sale.status).toBe(201);
    expect(sale.body.data.totalMinor).toBe(36000);
    expect(sale.body.data.cogsMinor).toBe(2000);

    const afterSale = await request(server).get("/api/v1/reports/profit-loss").set("Authorization", `Bearer ${token}`);
    expect(afterSale.body.data.revenueMinor).toBe(36000);
    expect(afterSale.body.data.expenseMinor).toBe(2000);
    expect(afterSale.body.data.profitMinor).toBe(34000);

    const stock = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${branchId}`)
      .set("Authorization", `Bearer ${token}`);
    expect(stock.body.data[0].onHand).toBe("8");
    const inventoryAfterSale = await request(server).get("/api/v1/reports/inventory").set("Authorization", `Bearer ${token}`);
    expect(inventoryAfterSale.body.data.totalMinor).toBe(8000);

    const paid = await request(server)
      .post("/api/v1/supplier-payments")
      .set("Authorization", `Bearer ${token}`)
      .send({
        supplierId: supplier.body.data.id,
        purchaseId: purchase.body.data.id,
        amountMinor: 10000,
        method: "cash",
      });
    expect(paid.status).toBe(201);
    const afterPay = await request(server).get("/api/v1/reports/profit-loss").set("Authorization", `Bearer ${token}`);
    expect(afterPay.body.data.profitMinor).toBe(34000);
    const payablesAfterPay = await request(server).get("/api/v1/reports/payables").set("Authorization", `Bearer ${token}`);
    expect(payablesAfterPay.body.data.totalMinor).toBe(0);

    const category = await request(server)
      .post("/api/v1/expense-categories")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Rent" });
    const expense = await request(server)
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${token}`)
      .send({
        categoryId: category.body.data.id,
        branchId,
        amountMinor: 5000,
        paymentAccount: "cash",
        incurredOn: "2026-12-30",
      });
    expect(expense.status).toBe(201);

    const afterExpense = await request(server).get("/api/v1/reports/profit-loss").set("Authorization", `Bearer ${token}`);
    expect(afterExpense.body.data.revenueMinor).toBe(36000);
    expect(afterExpense.body.data.expenseMinor).toBe(7000);
    expect(afterExpense.body.data.profitMinor).toBe(29000);

    const trial = await request(server).get("/api/v1/reports/trial-balance").set("Authorization", `Bearer ${token}`);
    expect(trial.body.data.debitMinor).toBe(trial.body.data.creditMinor);

    const dashboard = await request(server).get("/api/v1/dashboard").set("Authorization", `Bearer ${token}`);
    const profitCard = dashboard.body.data.cards.find((card: { key: string }) => card.key === "profit");
    const revenueCard = dashboard.body.data.cards.find((card: { key: string }) => card.key === "revenue");
    expect(revenueCard.value).toBe(36000);
    expect(profitCard.value).toBe(29000);

    const cashFlow = await request(server).get("/api/v1/reports/cash-flow").set("Authorization", `Bearer ${token}`);
    expect(cashFlow.body.data.cashMinor).toBe(21000);
  });

  it("does not count an unfulfilled customer order as revenue or profit", async () => {
    const server = app();
    const token = await register(server, "align.order.owner@example.com");
    const shop = await request(server)
      .post("/api/v1/businesses")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "align-order-shop", slug: "align-order-shop" });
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
        variants: [{ sku: "TEA-ORDER", defaultPriceMinor: 18000, costMinor: 12000 }],
      });
    const variantId = product.body.data.variants[0].id as string;
    await request(server)
      .post("/api/v1/inventory/adjustments")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.body.data.branch.id,
        variantId,
        quantity: "3",
        direction: "increase",
        type: "opening",
        unitCostMinor: 12000,
      });
    const customer = await register(server, "align.order.customer@example.com");
    const created = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customer}`)
      .send({
        slug: "align-order-shop",
        branchId: shop.body.data.branch.id,
        fulfilmentType: "pickup",
        paymentIntent: "cod",
        lines: [{ variantId, quantity: "1" }],
      });
    expect(created.status).toBe(201);

    const pendingProfit = await request(server).get("/api/v1/reports/profit-loss").set("Authorization", `Bearer ${token}`);
    expect(pendingProfit.body.data.revenueMinor).toBe(0);
    expect(pendingProfit.body.data.profitMinor).toBe(0);

    await request(server)
      .post(`/api/v1/orders/${created.body.data.id}/confirm`)
      .set("Authorization", `Bearer ${token}`)
      .send({});
    const fulfilled = await request(server)
      .post(`/api/v1/orders/${created.body.data.id}/fulfil`)
      .set("Authorization", `Bearer ${token}`)
      .send({ lines: [{ lineId: created.body.data.lines[0].id, quantity: "1" }] });
    expect(fulfilled.body.data.status).toBe("completed");
    expect(fulfilled.body.data.postedMinor).toBe(18000);

    const postedProfit = await request(server).get("/api/v1/reports/profit-loss").set("Authorization", `Bearer ${token}`);
    expect(postedProfit.body.data.revenueMinor).toBe(18000);
    expect(postedProfit.body.data.expenseMinor).toBe(12000);
    expect(postedProfit.body.data.profitMinor).toBe(6000);

    const jobs = await request(server).get("/api/v1/deliveries").set("Authorization", `Bearer ${token}`);
    expect(jobs.body.data[0].status).toBe("completed");
  });
});
