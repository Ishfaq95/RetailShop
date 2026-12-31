import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { loadConfig } from "../../config/env.js";
import { createLogger } from "../../config/logger.js";
import { connectDatabase, disconnectDatabase } from "../../db/connect.js";
import { startTestMongo, stopTestMongo } from "../../test/mongo.js";
import { StockReservationModel } from "../inventory/inventory.models.js";

const env = loadConfig({
  NODE_ENV: "test",
  MONGO_URI: "mongodb://127.0.0.1:27017/placeholder",
  JWT_ACCESS_SECRET: "test-access-secret-value-32chars!",
  LOG_LEVEL: "silent",
  STORAGE_DIR: "tmp/test-uploads",
});

describe("customer carts and orders", () => {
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

  async function createStockedProduct(server: ReturnType<typeof app>, token: string, branchId: string, quantity: string) {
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
        variants: [{ sku: `TEA-${quantity}`, defaultPriceMinor: 18000, costMinor: 12000 }],
      });
    const variantId = product.body.data.variants[0].id as string;
    await request(server)
      .post("/api/v1/inventory/adjustments")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId,
        variantId,
        quantity,
        direction: "increase",
        type: "opening",
        unitCostMinor: 12000,
      });
    return { variantId };
  }

  it("keeps carts separate per shop and submits a reserved pending order", async () => {
    const server = app();
    const owner = await register(server, "order.owner@example.com");
    const shop = await onboard(server, owner, "order-shop");
    const product = await createStockedProduct(server, owner, shop.branch.id, "2");
    const customer = await register(server, "order.customer@example.com");

    const otherOwner = await register(server, "other.order@example.com");
    const otherShop = await onboard(server, otherOwner, "other-order");

    const cart = await request(server)
      .put(`/api/v1/customer/carts/${shop.business.id}`)
      .set("Authorization", `Bearer ${customer}`)
      .send({ branchId: shop.branch.id, lines: [{ variantId: product.variantId, quantity: "1" }] });
    expect(cart.status).toBe(200);

    const otherCart = await request(server)
      .get(`/api/v1/customer/carts/${otherShop.business.id}`)
      .set("Authorization", `Bearer ${customer}`);
    expect(otherCart.body.data.lines).toHaveLength(0);

    const order = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customer}`)
      .send({
        slug: "order-shop",
        branchId: shop.branch.id,
        fulfilmentType: "pickup",
        paymentIntent: "cod",
        idempotencyKey: "order-submit-01",
      });
    expect(order.status).toBe(201);
    expect(order.body.data.status).toBe("pending");
    expect(order.body.data.paymentStatus).toBe("unpaid");
    expect(order.body.data.totalMinor).toBe(18000);

    const replay = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customer}`)
      .send({
        slug: "order-shop",
        branchId: shop.branch.id,
        fulfilmentType: "pickup",
        paymentIntent: "cod",
        idempotencyKey: "order-submit-01",
      });
    expect(replay.body.data.id).toBe(order.body.data.id);

    const balances = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${owner}`);
    expect(balances.body.data[0].onHand).toBe("2");
    expect(balances.body.data[0].reserved).toBe("1");
    expect(balances.body.data[0].available).toBe("1");

    const tracked = await request(server)
      .get(`/api/v1/customer/orders/${order.body.data.id}`)
      .set("Authorization", `Bearer ${customer}`);
    expect(tracked.status).toBe(200);

    const stolen = await request(server)
      .get(`/api/v1/customer/orders/${order.body.data.id}`)
      .set("Authorization", `Bearer ${owner}`);
    expect(stolen.status).toBe(404);
  });

  it("creates neither order nor reservation when stock is insufficient", async () => {
    const server = app();
    const owner = await register(server, "stock.owner@example.com");
    const shop = await onboard(server, owner, "stock-order");
    const product = await createStockedProduct(server, owner, shop.branch.id, "1");
    const first = await register(server, "first.customer@example.com");
    const second = await register(server, "second.customer@example.com");

    const winner = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${first}`)
      .send({
        slug: "stock-order",
        branchId: shop.branch.id,
        fulfilmentType: "pickup",
        paymentIntent: "pay_at_shop",
        lines: [{ variantId: product.variantId, quantity: "1" }],
      });
    expect(winner.status).toBe(201);

    const loser = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${second}`)
      .send({
        slug: "stock-order",
        branchId: shop.branch.id,
        fulfilmentType: "pickup",
        paymentIntent: "cod",
        lines: [{ variantId: product.variantId, quantity: "1" }],
      });
    expect(loser.status).toBe(409);

    const orders = await request(server).get("/api/v1/customer/orders").set("Authorization", `Bearer ${second}`);
    expect(orders.body.data).toHaveLength(0);

    const balances = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${owner}`);
    expect(balances.body.data[0].reserved).toBe("1");
    expect(balances.body.data[0].available).toBe("0");
  });

  it("confirms an order, stops expiry, and lets staff reject or cancel with stock released", async () => {
    const server = app();
    const owner = await register(server, "staff.order.owner@example.com");
    const shop = await onboard(server, owner, "staff-order");
    const product = await createStockedProduct(server, owner, shop.branch.id, "2");
    const customer = await register(server, "staff.order.customer@example.com");

    const created = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customer}`)
      .send({
        slug: "staff-order",
        branchId: shop.branch.id,
        fulfilmentType: "pickup",
        paymentIntent: "cod",
        lines: [{ variantId: product.variantId, quantity: "1" }],
      });
    expect(created.status).toBe(201);

    const confirmed = await request(server)
      .post(`/api/v1/orders/${created.body.data.id}/confirm`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ reason: "Stock checked" });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.data.status).toBe("confirmed");

    await StockReservationModel.updateMany({ orderId: created.body.data.id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    const expired = await request(server)
      .post("/api/v1/inventory/reservations/expire")
      .set("Authorization", `Bearer ${owner}`)
      .send({});
    expect(expired.status).toBe(200);

    const afterExpire = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${owner}`);
    expect(afterExpire.body.data[0].reserved).toBe("1");
    expect(afterExpire.body.data[0].onHand).toBe("2");

    const ready = await request(server)
      .post(`/api/v1/orders/${created.body.data.id}/status`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ status: "ready" });
    expect(ready.body.data.status).toBe("ready");

    const cancelled = await request(server)
      .post(`/api/v1/orders/${created.body.data.id}/cancel`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ reason: "Customer asked to cancel" });
    expect(cancelled.body.data.status).toBe("cancelled");

    const released = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${owner}`);
    expect(released.body.data[0].reserved).toBe("0");
    expect(released.body.data[0].available).toBe("2");

    const second = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customer}`)
      .send({
        slug: "staff-order",
        branchId: shop.branch.id,
        fulfilmentType: "pickup",
        paymentIntent: "pay_at_shop",
        lines: [{ variantId: product.variantId, quantity: "1" }],
      });
    const rejected = await request(server)
      .post(`/api/v1/orders/${second.body.data.id}/reject`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ reason: "Cannot supply today" });
    expect(rejected.body.data.status).toBe("rejected");
  });

  it("partially fulfils an order, posts only fulfilled stock and receivable, and replays idempotently", async () => {
    const server = app();
    const owner = await register(server, "fulfil.owner@example.com");
    const shop = await onboard(server, owner, "fulfil-shop");
    const product = await createStockedProduct(server, owner, shop.branch.id, "3");
    const customer = await register(server, "fulfil.customer@example.com");

    const created = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customer}`)
      .send({
        slug: "fulfil-shop",
        branchId: shop.branch.id,
        fulfilmentType: "pickup",
        paymentIntent: "cod",
        lines: [{ variantId: product.variantId, quantity: "2" }],
      });
    expect(created.body.data.totalMinor).toBe(36000);
    const lineId = created.body.data.lines[0].id as string;

    await request(server)
      .post(`/api/v1/orders/${created.body.data.id}/confirm`)
      .set("Authorization", `Bearer ${owner}`)
      .send({});

    const partial = await request(server)
      .post(`/api/v1/orders/${created.body.data.id}/fulfil`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ lines: [{ lineId, quantity: "1" }], idempotencyKey: "fulfil-partial-1" });
    expect(partial.status).toBe(200);
    expect(partial.body.data.status).toBe("partially_fulfilled");
    expect(partial.body.data.lines[0].fulfilledQuantity).toBe("1");
    expect(partial.body.data.postedMinor).toBe(18000);

    const replay = await request(server)
      .post(`/api/v1/orders/${created.body.data.id}/fulfil`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ lines: [{ lineId, quantity: "1" }], idempotencyKey: "fulfil-partial-1" });
    expect(replay.body.data.postedMinor).toBe(18000);

    const balances = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${owner}`);
    expect(balances.body.data[0].onHand).toBe("2");
    expect(balances.body.data[0].reserved).toBe("1");

    const account = await request(server)
      .get(`/api/v1/customer/businesses/${shop.business.id}/account`)
      .set("Authorization", `Bearer ${customer}`);
    expect(account.body.data.receivableMinor).toBe(18000);
    expect(account.body.data.walletMinor).toBe(0);

    const rest = await request(server)
      .post(`/api/v1/orders/${created.body.data.id}/fulfil`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ lines: [{ lineId, quantity: "1" }] });
    expect(rest.body.data.status).toBe("completed");
    expect(rest.body.data.postedMinor).toBe(36000);

    const finished = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${owner}`);
    expect(finished.body.data[0].onHand).toBe("1");
    expect(finished.body.data[0].reserved).toBe("0");
  });

  it("lets a cashier manage orders and blocks other businesses", async () => {
    const server = app();
    const owner = await register(server, "secure.order.owner@example.com");
    const shop = await onboard(server, owner, "secure-order");
    const product = await createStockedProduct(server, owner, shop.branch.id, "1");
    const customer = await register(server, "secure.order.customer@example.com");
    const created = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customer}`)
      .send({
        slug: "secure-order",
        branchId: shop.branch.id,
        fulfilmentType: "pickup",
        paymentIntent: "cod",
        lines: [{ variantId: product.variantId, quantity: "1" }],
      });

    const roles = await request(server).get("/api/v1/roles").set("Authorization", `Bearer ${owner}`);
    const cashier = roles.body.data.find((role: { name: string }) => role.name === "Cashier");
    const invite = await request(server)
      .post("/api/v1/staff")
      .set("Authorization", `Bearer ${owner}`)
      .send({ name: "Cashier", email: "order.cashier@example.com", roleIds: [cashier.id] });
    await request(server).post("/api/v1/staff/accept").send({
      token: invite.body.data.inviteToken,
      password: "Password123",
    });
    const cashierLogin = await request(server).post("/api/v1/auth/login").send({
      email: "order.cashier@example.com",
      password: "Password123",
    });
    const cashierToken = cashierLogin.body.data.tokens.accessToken as string;
    const cashierList = await request(server).get("/api/v1/orders").set("Authorization", `Bearer ${cashierToken}`);
    expect(cashierList.status).toBe(200);
    expect(cashierList.body.data.some((row: { id: string }) => row.id === created.body.data.id)).toBe(true);

    const cashierConfirm = await request(server)
      .post(`/api/v1/orders/${created.body.data.id}/confirm`)
      .set("Authorization", `Bearer ${cashierToken}`)
      .send({});
    expect(cashierConfirm.status).toBe(200);
    expect(cashierConfirm.body.data.status).toBe("confirmed");

    const otherOwner = await register(server, "other.secure.order@example.com");
    await onboard(server, otherOwner, "other-secure-order");
    const stolen = await request(server)
      .get(`/api/v1/orders/${created.body.data.id}`)
      .set("Authorization", `Bearer ${otherOwner}`);
    expect(stolen.status).toBe(404);
  });
});
