import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { loadConfig } from "../../config/env.js";
import { createLogger } from "../../config/logger.js";
import { connectDatabase, disconnectDatabase } from "../../db/connect.js";
import { startTestMongo, stopTestMongo } from "../../test/mongo.js";
import { proportionalMinor, taxMinorFromRate } from "../inventory/quantity.js";

const env = loadConfig({
  NODE_ENV: "test",
  MONGO_URI: "mongodb://127.0.0.1:27017/placeholder",
  JWT_ACCESS_SECRET: "test-access-secret-value-32chars!",
  LOG_LEVEL: "silent",
  STORAGE_DIR: "tmp/test-uploads",
});

describe("suppliers, purchases, receipts, payments, and returns", () => {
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
    return response.body.data as { branch: { id: string } };
  }

  async function createTrackedProduct(server: ReturnType<typeof app>, token: string) {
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
        variants: [{ sku: "TEA-1", defaultPriceMinor: 18000, costMinor: 12000 }],
      });
    return {
      unitId: unit.body.data.id as string,
      variantId: product.body.data.variants[0].id as string,
    };
  }

  it("computes tax and partial receipt allocation with half-up rounding", () => {
    expect(taxMinorFromRate(9000, 1000)).toBe(900);
    expect(proportionalMinor(10000, "4", "10")).toBe(4000);
    expect(proportionalMinor(1000, "1", "3")).toBe(333);
  });

  it("does not increase stock when a purchase order is created, then posts only received quantities", async () => {
    const server = app();
    const token = await register(server, "buy.owner@example.com");
    const shop = await onboard(server, token, "buy-shop");
    const { unitId, variantId } = await createTrackedProduct(server, token);

    const supplier = await request(server)
      .post("/api/v1/suppliers")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Tea Supplier", openingBalanceMinor: 5000 });
    expect(supplier.status).toBe(201);
    expect(supplier.body.data.balanceMinor).toBe(5000);

    const purchase = await request(server)
      .post("/api/v1/purchases")
      .set("Authorization", `Bearer ${token}`)
      .send({
        supplierId: supplier.body.data.id,
        branchId: shop.branch.id,
        invoiceNumber: "INV-1",
        invoiceDate: "2026-12-21",
        lines: [
          {
            variantId,
            quantity: "10",
            unitId,
            unitCostMinor: 1000,
            discountMinor: 0,
            taxRateBps: 0,
          },
        ],
      });
    expect(purchase.status).toBe(201);
    expect(purchase.body.data.status).toBe("open");
    expect(purchase.body.data.totalMinor).toBe(10000);

    const emptyStock = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(emptyStock.body.data).toEqual([]);

    const afterOrder = await request(server)
      .get(`/api/v1/suppliers/${supplier.body.data.id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(afterOrder.body.data.balanceMinor).toBe(5000);

    const partial = await request(server)
      .post(`/api/v1/purchases/${purchase.body.data.id}/receipts`)
      .set("Authorization", `Bearer ${token}`)
      .send({ lines: [{ variantId, quantity: "4" }] });
    expect(partial.status).toBe(201);
    expect(partial.body.data.purchase.status).toBe("partial");
    expect(partial.body.data.purchase.receivedValueMinor).toBe(4000);

    const afterPartial = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(afterPartial.body.data[0].onHand).toBe("4");

    const over = await request(server)
      .post(`/api/v1/purchases/${purchase.body.data.id}/receipts`)
      .set("Authorization", `Bearer ${token}`)
      .send({ lines: [{ variantId, quantity: "7" }] });
    expect(over.status).toBe(409);

    const rest = await request(server)
      .post(`/api/v1/purchases/${purchase.body.data.id}/receipts`)
      .set("Authorization", `Bearer ${token}`)
      .send({ lines: [{ variantId, quantity: "6" }] });
    expect(rest.status).toBe(201);
    expect(rest.body.data.purchase.status).toBe("received");

    const fullStock = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(fullStock.body.data[0].onHand).toBe("10");
    expect(fullStock.body.data[0].avgCostMinor).toBe(1000);

    const statement = await request(server)
      .get(`/api/v1/suppliers/${supplier.body.data.id}/statement`)
      .set("Authorization", `Bearer ${token}`);
    expect(statement.body.data.balanceMinor).toBe(15000);
    expect(statement.body.data.entries.map((entry: { type: string }) => entry.type)).toEqual([
      "opening",
      "purchase_receipt",
      "purchase_receipt",
    ]);
  });

  it("pays a supplier, returns goods, and converts purchase units into base stock", async () => {
    const server = app();
    const token = await register(server, "pay.owner@example.com");
    const shop = await onboard(server, token, "pay-shop");
    const gram = await request(server)
      .post("/api/v1/units")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Gram", code: "G", dimension: "weight", precision: 0 });
    const kg = await request(server)
      .post("/api/v1/units")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Kilogram", code: "KG", dimension: "weight", precision: 3 });
    await request(server)
      .post("/api/v1/units/conversions")
      .set("Authorization", `Bearer ${token}`)
      .send({ fromUnitId: kg.body.data.id, toUnitId: gram.body.data.id, factor: "1000" });
    const product = await request(server)
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Sugar",
        baseUnitId: gram.body.data.id,
        purchaseUnitId: kg.body.data.id,
        variants: [{ sku: "SUG-1", defaultPriceMinor: 200, costMinor: 100 }],
      });
    const variantId = product.body.data.variants[0].id as string;

    const supplier = await request(server)
      .post("/api/v1/suppliers")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Sugar Supplier" });

    const purchase = await request(server)
      .post("/api/v1/purchases")
      .set("Authorization", `Bearer ${token}`)
      .send({
        supplierId: supplier.body.data.id,
        branchId: shop.branch.id,
        receiveNow: true,
        lines: [
          {
            variantId,
            quantity: "1",
            unitId: kg.body.data.id,
            unitCostMinor: 20000,
            discountMinor: 1000,
            taxRateBps: 1000,
          },
        ],
      });
    expect(purchase.status).toBe(201);
    expect(purchase.body.data.status).toBe("received");
    expect(purchase.body.data.totalMinor).toBe(20900);

    const stock = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(stock.body.data[0].onHand).toBe("1000");

    const paid = await request(server)
      .post("/api/v1/supplier-payments")
      .set("Authorization", `Bearer ${token}`)
      .send({
        supplierId: supplier.body.data.id,
        amountMinor: 9000,
        method: "cash",
        purchaseId: purchase.body.data.id,
      });
    expect(paid.status).toBe(201);
    expect(paid.body.data.balanceMinor).toBe(11900);

    const overpay = await request(server)
      .post("/api/v1/supplier-payments")
      .set("Authorization", `Bearer ${token}`)
      .send({
        supplierId: supplier.body.data.id,
        amountMinor: 20000,
        method: "bank",
      });
    expect(overpay.status).toBe(409);

    const returned = await request(server)
      .post("/api/v1/supplier-returns")
      .set("Authorization", `Bearer ${token}`)
      .send({
        supplierId: supplier.body.data.id,
        branchId: shop.branch.id,
        purchaseId: purchase.body.data.id,
        reason: "Damaged bag",
        lines: [{ variantId, quantity: "100", unitId: gram.body.data.id }],
      });
    expect(returned.status).toBe(201);

    const afterReturn = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(afterReturn.body.data[0].onHand).toBe("900");

    const statement = await request(server)
      .get(`/api/v1/suppliers/${supplier.body.data.id}/statement`)
      .set("Authorization", `Bearer ${token}`);
    expect(statement.body.data.balanceMinor).toBe(paid.body.data.balanceMinor - returned.body.data.totalMinor);
    expect(statement.body.data.entries.at(-1).type).toBe("supplier_return");
  });

  it("blocks cashiers and other businesses, and lets inventory staff receive but not pay", async () => {
    const server = app();
    const token = await register(server, "secure.buy@example.com");
    const shop = await onboard(server, token, "secure-buy");
    const { unitId, variantId } = await createTrackedProduct(server, token);
    const supplier = await request(server)
      .post("/api/v1/suppliers")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Secure Supplier" });
    const purchase = await request(server)
      .post("/api/v1/purchases")
      .set("Authorization", `Bearer ${token}`)
      .send({
        supplierId: supplier.body.data.id,
        branchId: shop.branch.id,
        lines: [{ variantId, quantity: "2", unitId, unitCostMinor: 1000 }],
      });

    const roles = await request(server).get("/api/v1/roles").set("Authorization", `Bearer ${token}`);
    const cashier = roles.body.data.find((role: { name: string }) => role.name === "Cashier");
    const inventory = roles.body.data.find((role: { name: string }) => role.name === "Inventory");

    const cashierInvite = await request(server)
      .post("/api/v1/staff")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Cashier", email: "buy.cashier@example.com", roleIds: [cashier.id] });
    await request(server).post("/api/v1/staff/accept").send({
      token: cashierInvite.body.data.inviteToken,
      password: "Password123",
    });
    const cashierLogin = await request(server).post("/api/v1/auth/login").send({
      email: "buy.cashier@example.com",
      password: "Password123",
    });
    const cashierDenied = await request(server)
      .post("/api/v1/purchases")
      .set("Authorization", `Bearer ${cashierLogin.body.data.tokens.accessToken}`)
      .send({
        supplierId: supplier.body.data.id,
        branchId: shop.branch.id,
        lines: [{ variantId, quantity: "1", unitId, unitCostMinor: 1000 }],
      });
    expect(cashierDenied.status).toBe(403);

    const inventoryInvite = await request(server)
      .post("/api/v1/staff")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Stock Clerk", email: "buy.inventory@example.com", roleIds: [inventory.id] });
    await request(server).post("/api/v1/staff/accept").send({
      token: inventoryInvite.body.data.inviteToken,
      password: "Password123",
    });
    const inventoryLogin = await request(server).post("/api/v1/auth/login").send({
      email: "buy.inventory@example.com",
      password: "Password123",
    });
    const inventoryToken = inventoryLogin.body.data.tokens.accessToken as string;
    const received = await request(server)
      .post(`/api/v1/purchases/${purchase.body.data.id}/receipts`)
      .set("Authorization", `Bearer ${inventoryToken}`)
      .send({ lines: [{ variantId, quantity: "2" }] });
    expect(received.status).toBe(201);

    const payDenied = await request(server)
      .post("/api/v1/supplier-payments")
      .set("Authorization", `Bearer ${inventoryToken}`)
      .send({ supplierId: supplier.body.data.id, amountMinor: 1000, method: "cash" });
    expect(payDenied.status).toBe(403);

    const otherToken = await register(server, "other.buy@example.com");
    await onboard(server, otherToken, "other-buy");
    const stolen = await request(server)
      .get(`/api/v1/suppliers/${supplier.body.data.id}`)
      .set("Authorization", `Bearer ${otherToken}`);
    expect(stolen.status).toBe(404);
  });
});
