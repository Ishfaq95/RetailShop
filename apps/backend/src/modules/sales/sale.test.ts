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

describe("POS sales, receipts, payments, and returns", () => {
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

  async function createStockedProduct(server: ReturnType<typeof app>, token: string, branchId: string) {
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
    const variantId = product.body.data.variants[0].id as string;
    await request(server)
      .post("/api/v1/inventory/adjustments")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId,
        variantId,
        quantity: "5",
        direction: "increase",
        type: "opening",
        unitCostMinor: 12000,
      });
    return { unitId: unit.body.data.id as string, variantId };
  }

  it("prices a cash sale on the server, deducts stock, and ignores a client total", async () => {
    const server = app();
    const token = await register(server, "pos.owner@example.com");
    const shop = await onboard(server, token, "pos-shop");
    const product = await createStockedProduct(server, token, shop.branch.id);

    const sale = await request(server)
      .post("/api/v1/pos/sales")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.branch.id,
        lines: [{ variantId: product.variantId, quantity: "2", unitId: product.unitId }],
        payments: [{ method: "cash", amountMinor: 36000 }],
        totalMinor: 1,
      });
    expect(sale.status).toBe(400);

    const created = await request(server)
      .post("/api/v1/pos/sales")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.branch.id,
        lines: [{ variantId: product.variantId, quantity: "2", unitId: product.unitId }],
        payments: [{ method: "cash", amountMinor: 36000 }],
        idempotencyKey: "pos-sale-0001",
      });
    expect(created.status).toBe(201);
    expect(created.body.data.totalMinor).toBe(36000);
    expect(created.body.data.paymentStatus).toBe("paid");
    expect(created.body.data.cogsMinor).toBe(24000);
    expect(created.body.data.receipt.receiptNumber).toBe("POS-000001");

    const replay = await request(server)
      .post("/api/v1/pos/sales")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.branch.id,
        lines: [{ variantId: product.variantId, quantity: "2", unitId: product.unitId }],
        payments: [{ method: "cash", amountMinor: 36000 }],
        idempotencyKey: "pos-sale-0001",
      });
    expect(replay.status).toBe(201);
    expect(replay.body.data.id).toBe(created.body.data.id);

    const balances = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(balances.body.data[0].onHand).toBe("3");
  });

  it("keeps wallet and credit separate on a mixed POS sale", async () => {
    const server = app();
    const token = await register(server, "mixed.owner@example.com");
    const shop = await onboard(server, token, "mixed-shop");
    const product = await createStockedProduct(server, token, shop.branch.id);
    const customer = await request(server)
      .post("/api/v1/customers")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Ali Customer" });
    await request(server)
      .post("/api/v1/wallets/topups")
      .set("Authorization", `Bearer ${token}`)
      .send({ customerId: customer.body.data.id, amountMinor: 10000, method: "cash" });

    const sale = await request(server)
      .post("/api/v1/pos/sales")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.branch.id,
        customerId: customer.body.data.id,
        lines: [{ variantId: product.variantId, quantity: "2" }],
        payments: [
          { method: "wallet", amountMinor: 10000 },
          { method: "cash", amountMinor: 16000 },
        ],
      });
    expect(sale.status).toBe(201);
    expect(sale.body.data.totalMinor).toBe(36000);
    expect(sale.body.data.paidMinor).toBe(26000);
    expect(sale.body.data.creditMinor).toBe(10000);
    expect(sale.body.data.paymentStatus).toBe("partially_paid");

    const profile = await request(server)
      .get(`/api/v1/customers/${customer.body.data.id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(profile.body.data.walletMinor).toBe(0);
    expect(profile.body.data.receivableMinor).toBe(10000);

    const later = await request(server)
      .post(`/api/v1/customers/${customer.body.data.id}/payments`)
      .set("Authorization", `Bearer ${token}`)
      .send({ amountMinor: 10000, method: "cash" });
    expect(later.status).toBe(201);
    expect(later.body.data.receivableMinor).toBe(0);
    expect(later.body.data.walletMinor).toBe(0);
  });

  it("rejects a walk-in credit sale and a sale with insufficient stock", async () => {
    const server = app();
    const token = await register(server, "reject.owner@example.com");
    const shop = await onboard(server, token, "reject-shop");
    const product = await createStockedProduct(server, token, shop.branch.id);

    const credit = await request(server)
      .post("/api/v1/pos/sales")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.branch.id,
        lines: [{ variantId: product.variantId, quantity: "1" }],
        payments: [],
      });
    expect(credit.status).toBe(400);

    const tooMany = await request(server)
      .post("/api/v1/pos/sales")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.branch.id,
        lines: [{ variantId: product.variantId, quantity: "9" }],
        payments: [{ method: "cash", amountMinor: 162000 }],
      });
    expect(tooMany.status).toBe(409);

    const sales = await request(server).get("/api/v1/sales").set("Authorization", `Bearer ${token}`);
    expect(sales.body.data).toHaveLength(0);
  });

  it("restocks a return, records damage without sellable stock, and cancels a clean sale", async () => {
    const server = app();
    const token = await register(server, "return.owner@example.com");
    const shop = await onboard(server, token, "return-shop");
    const product = await createStockedProduct(server, token, shop.branch.id);

    const sale = await request(server)
      .post("/api/v1/pos/sales")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.branch.id,
        lines: [{ variantId: product.variantId, quantity: "2" }],
        payments: [{ method: "cash", amountMinor: 36000 }],
      });
    const saleLineId = sale.body.data.lines[0].id as string;

    const restock = await request(server)
      .post(`/api/v1/sales/${sale.body.data.id}/returns`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        reason: "Customer changed mind",
        lines: [{ saleLineId, quantity: "1", disposition: "restock" }],
        refunds: [{ method: "cash", amountMinor: 18000 }],
      });
    expect(restock.status).toBe(201);

    const afterRestock = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(afterRestock.body.data[0].onHand).toBe("4");

    const damage = await request(server)
      .post(`/api/v1/sales/${sale.body.data.id}/returns`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        reason: "Opened pack",
        lines: [{ saleLineId, quantity: "1", disposition: "damage" }],
        refunds: [{ method: "cash", amountMinor: 18000 }],
      });
    expect(damage.status).toBe(201);

    const afterDamage = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(afterDamage.body.data[0].onHand).toBe("4");

    const second = await request(server)
      .post("/api/v1/pos/sales")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.branch.id,
        lines: [{ variantId: product.variantId, quantity: "1" }],
        payments: [{ method: "cash", amountMinor: 18000 }],
      });
    const cancelled = await request(server)
      .post(`/api/v1/sales/${second.body.data.id}/cancel`)
      .set("Authorization", `Bearer ${token}`)
      .send({ reason: "Entered by mistake" });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.status).toBe("cancelled");

    const afterCancel = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(afterCancel.body.data[0].onHand).toBe("4");
  });

  it("lets a cashier sell, blocks inventory staff, and hides another business sale", async () => {
    const server = app();
    const owner = await register(server, "sale.owner@example.com");
    const shop = await onboard(server, owner, "sale-shop");
    const product = await createStockedProduct(server, owner, shop.branch.id);

    const roles = await request(server).get("/api/v1/roles").set("Authorization", `Bearer ${owner}`);
    const cashier = roles.body.data.find((role: { name: string }) => role.name === "Cashier");
    const inventory = roles.body.data.find((role: { name: string }) => role.name === "Inventory");
    const cashierInvite = await request(server)
      .post("/api/v1/staff")
      .set("Authorization", `Bearer ${owner}`)
      .send({ name: "Cashier", email: "sale.cashier@example.com", roleIds: [cashier.id] });
    const inventoryInvite = await request(server)
      .post("/api/v1/staff")
      .set("Authorization", `Bearer ${owner}`)
      .send({ name: "Stock", email: "sale.stock@example.com", roleIds: [inventory.id] });
    await request(server).post("/api/v1/staff/accept").send({
      token: cashierInvite.body.data.inviteToken,
      password: "Password123",
    });
    await request(server).post("/api/v1/staff/accept").send({
      token: inventoryInvite.body.data.inviteToken,
      password: "Password123",
    });
    const cashierLogin = await request(server).post("/api/v1/auth/login").send({
      email: "sale.cashier@example.com",
      password: "Password123",
    });
    const inventoryLogin = await request(server).post("/api/v1/auth/login").send({
      email: "sale.stock@example.com",
      password: "Password123",
    });

    const sold = await request(server)
      .post("/api/v1/pos/sales")
      .set("Authorization", `Bearer ${cashierLogin.body.data.tokens.accessToken}`)
      .send({
        branchId: shop.branch.id,
        lines: [{ variantId: product.variantId, quantity: "1" }],
        payments: [{ method: "cash", amountMinor: 18000 }],
      });
    expect(sold.status).toBe(201);

    const blocked = await request(server)
      .post("/api/v1/pos/sales")
      .set("Authorization", `Bearer ${inventoryLogin.body.data.tokens.accessToken}`)
      .send({
        branchId: shop.branch.id,
        lines: [{ variantId: product.variantId, quantity: "1" }],
        payments: [{ method: "cash", amountMinor: 18000 }],
      });
    expect(blocked.status).toBe(403);

    const other = await register(server, "other.sale@example.com");
    await onboard(server, other, "other-sale");
    const stolen = await request(server)
      .get(`/api/v1/sales/${sold.body.data.id}`)
      .set("Authorization", `Bearer ${other}`);
    expect(stolen.status).toBe(404);
  });
});
