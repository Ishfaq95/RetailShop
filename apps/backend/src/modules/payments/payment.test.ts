import { createHmac } from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { loadConfig } from "../../config/env.js";
import { createLogger } from "../../config/logger.js";
import { connectDatabase, disconnectDatabase } from "../../db/connect.js";
import { startTestMongo, stopTestMongo } from "../../test/mongo.js";

const webhookSecret = "sandbox-webhook-secret-not-for-production";

const env = loadConfig({
  NODE_ENV: "test",
  MONGO_URI: "mongodb://127.0.0.1:27017/placeholder",
  JWT_ACCESS_SECRET: "test-access-secret-value-32chars!",
  LOG_LEVEL: "silent",
  STORAGE_DIR: "tmp/test-uploads",
  PAYMENT_WEBHOOK_SECRET: webhookSecret,
});

describe("payments, webhooks, and refunds", () => {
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
        variants: [{ sku: `TEA-${Date.now()}`, defaultPriceMinor: 18000, costMinor: 12000 }],
      });
    const variantId = product.body.data.variants[0].id as string;
    await request(server)
      .post("/api/v1/inventory/adjustments")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId,
        variantId,
        quantity: "3",
        direction: "increase",
        type: "opening",
        unitCostMinor: 12000,
      });
    return { variantId };
  }

  async function fulfilledOrder(server: ReturnType<typeof app>, owner: string, slug: string) {
    const shop = await onboard(server, owner, slug);
    const product = await createStockedProduct(server, owner, shop.branch.id);
    const customerToken = await register(server, `${slug}.customer@example.com`);
    const created = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({
        slug,
        branchId: shop.branch.id,
        fulfilmentType: "pickup",
        paymentIntent: "cod",
        lines: [{ variantId: product.variantId, quantity: "1" }],
      });
    await request(server).post(`/api/v1/orders/${created.body.data.id}/confirm`).set("Authorization", `Bearer ${owner}`).send({});
    const lineId = created.body.data.lines[0].id as string;
    const fulfilled = await request(server)
      .post(`/api/v1/orders/${created.body.data.id}/fulfil`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ lines: [{ lineId, quantity: "1" }] });
    return {
      shop,
      customerToken,
      order: fulfilled.body.data as { id: string; customerId: string; postedMinor: number },
    };
  }

  it("records a cash payment against a fulfilled order and keeps wallet separate", async () => {
    const server = app();
    const owner = await register(server, "pay.owner@example.com");
    const setup = await fulfilledOrder(server, owner, "pay-shop");

    const unpaid = await request(server)
      .post("/api/v1/payments")
      .set("Authorization", `Bearer ${owner}`)
      .send({
        customerId: setup.order.customerId,
        orderId: setup.order.id,
        method: "cash",
        amountMinor: 18000,
        idempotencyKey: "pay-cash-01",
      });
    expect(unpaid.status).toBe(201);
    expect(unpaid.body.data.status).toBe("paid");

    const replay = await request(server)
      .post("/api/v1/payments")
      .set("Authorization", `Bearer ${owner}`)
      .send({
        customerId: setup.order.customerId,
        orderId: setup.order.id,
        method: "cash",
        amountMinor: 18000,
        idempotencyKey: "pay-cash-01",
      });
    expect(replay.body.data.id).toBe(unpaid.body.data.id);

    const order = await request(server).get(`/api/v1/orders/${setup.order.id}`).set("Authorization", `Bearer ${owner}`);
    expect(order.body.data.paymentStatus).toBe("paid");
    expect(order.body.data.paidMinor).toBe(18000);

    const account = await request(server)
      .get(`/api/v1/customer/businesses/${setup.shop.business.id}/account`)
      .set("Authorization", `Bearer ${setup.customerToken}`);
    expect(account.body.data.receivableMinor).toBe(0);
    expect(account.body.data.walletMinor).toBe(0);
  });

  it("keeps a pending bank payment unpaid until staff confirm it", async () => {
    const server = app();
    const owner = await register(server, "bank.owner@example.com");
    const setup = await fulfilledOrder(server, owner, "bank-shop");
    const pending = await request(server)
      .post("/api/v1/payments")
      .set("Authorization", `Bearer ${owner}`)
      .send({
        customerId: setup.order.customerId,
        orderId: setup.order.id,
        method: "bank",
        amountMinor: 18000,
        pending: true,
        reference: "BANK-1",
      });
    expect(pending.body.data.status).toBe("pending");

    const before = await request(server)
      .get(`/api/v1/customer/businesses/${setup.shop.business.id}/account`)
      .set("Authorization", `Bearer ${setup.customerToken}`);
    expect(before.body.data.receivableMinor).toBe(18000);

    const confirmed = await request(server)
      .post(`/api/v1/payments/${pending.body.data.id}/confirm`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ note: "Transfer matched" });
    expect(confirmed.body.data.status).toBe("paid");
  });

  it("creates a sandbox intent, rejects a bad webhook, and applies a verified webhook once", async () => {
    const server = app();
    const owner = await register(server, "hook.owner@example.com");
    const setup = await fulfilledOrder(server, owner, "hook-shop");
    const intent = await request(server)
      .post("/api/v1/payments/intents")
      .set("Authorization", `Bearer ${owner}`)
      .send({
        customerId: setup.order.customerId,
        orderId: setup.order.id,
        amountMinor: 18000,
        idempotencyKey: "intent-01",
      });
    expect(intent.status).toBe(201);
    expect(intent.body.data.status).toBe("pending");

    const staffConfirm = await request(server)
      .post(`/api/v1/payments/${intent.body.data.id}/confirm`)
      .set("Authorization", `Bearer ${owner}`)
      .send({});
    expect(staffConfirm.status).toBe(409);

    const payload = {
      eventId: "evt_1001",
      paymentId: intent.body.data.id,
      status: "paid",
      amountMinor: 18000,
    };
    const raw = JSON.stringify(payload);
    const bad = await request(server).post("/api/v1/webhooks/sandbox").set("X-Sandbox-Signature", "deadbeef").send(payload);
    expect(bad.status).toBe(401);

    const signature = createHmac("sha256", webhookSecret).update(raw).digest("hex");
    const first = await request(server)
      .post("/api/v1/webhooks/sandbox")
      .set("Content-Type", "application/json")
      .set("X-Sandbox-Signature", signature)
      .send(raw);
    expect(first.status).toBe(200);
    expect(first.body.data.duplicate).toBe(false);
    expect(first.body.data.payment.status).toBe("paid");

    const second = await request(server)
      .post("/api/v1/webhooks/sandbox")
      .set("Content-Type", "application/json")
      .set("X-Sandbox-Signature", signature)
      .send(raw);
    expect(second.status).toBe(200);
    expect(second.body.data.duplicate).toBe(true);

    const account = await request(server)
      .get(`/api/v1/customer/businesses/${setup.shop.business.id}/account`)
      .set("Authorization", `Bearer ${setup.customerToken}`);
    expect(account.body.data.receivableMinor).toBe(0);
  });

  it("refunds a paid payment, restores receivable, and blocks cashiers from refunding", async () => {
    const server = app();
    const owner = await register(server, "refund.owner@example.com");
    const setup = await fulfilledOrder(server, owner, "refund-shop");
    const payment = await request(server)
      .post("/api/v1/payments")
      .set("Authorization", `Bearer ${owner}`)
      .send({
        customerId: setup.order.customerId,
        orderId: setup.order.id,
        method: "cash",
        amountMinor: 18000,
      });

    const refund = await request(server)
      .post("/api/v1/refunds")
      .set("Authorization", `Bearer ${owner}`)
      .send({
        paymentId: payment.body.data.id,
        amountMinor: 18000,
        method: "cash",
        reason: "Customer returned goods",
        idempotencyKey: "refund-01",
      });
    expect(refund.status).toBe(201);

    const account = await request(server)
      .get(`/api/v1/customer/businesses/${setup.shop.business.id}/account`)
      .set("Authorization", `Bearer ${setup.customerToken}`);
    expect(account.body.data.receivableMinor).toBe(18000);

    const roles = await request(server).get("/api/v1/roles").set("Authorization", `Bearer ${owner}`);
    const cashier = roles.body.data.find((role: { name: string }) => role.name === "Cashier");
    const invite = await request(server)
      .post("/api/v1/staff")
      .set("Authorization", `Bearer ${owner}`)
      .send({ name: "Cashier", email: "pay.cashier@example.com", roleIds: [cashier.id] });
    await request(server).post("/api/v1/staff/accept").send({
      token: invite.body.data.inviteToken,
      password: "Password123",
    });
    const cashierLogin = await request(server).post("/api/v1/auth/login").send({
      email: "pay.cashier@example.com",
      password: "Password123",
    });
    const cashierRefund = await request(server)
      .post("/api/v1/refunds")
      .set("Authorization", `Bearer ${cashierLogin.body.data.tokens.accessToken}`)
      .send({
        paymentId: payment.body.data.id,
        amountMinor: 1000,
        method: "cash",
        reason: "Cashier refund",
      });
    expect(cashierRefund.status).toBe(403);

    const other = await register(server, "other.pay.owner@example.com");
    await onboard(server, other, "other-pay");
    const stolen = await request(server)
      .get(`/api/v1/payments/${payment.body.data.id}`)
      .set("Authorization", `Bearer ${other}`);
    expect(stolen.status).toBe(404);
  });

  it("collects a partial payment and then the remaining posted amount", async () => {
    const server = app();
    const owner = await register(server, "partial.pay.owner@example.com");
    const setup = await fulfilledOrder(server, owner, "partial-pay-shop");

    const first = await request(server)
      .post("/api/v1/payments")
      .set("Authorization", `Bearer ${owner}`)
      .send({
        customerId: setup.order.customerId,
        orderId: setup.order.id,
        method: "cash",
        amountMinor: 8000,
      });
    expect(first.status).toBe(201);

    const mid = await request(server).get(`/api/v1/orders/${setup.order.id}`).set("Authorization", `Bearer ${owner}`);
    expect(mid.body.data.paymentStatus).toBe("partially_paid");
    expect(mid.body.data.paidMinor).toBe(8000);

    const second = await request(server)
      .post("/api/v1/payments")
      .set("Authorization", `Bearer ${owner}`)
      .send({
        customerId: setup.order.customerId,
        orderId: setup.order.id,
        method: "card",
        amountMinor: 10000,
      });
    expect(second.status).toBe(201);

    const order = await request(server).get(`/api/v1/orders/${setup.order.id}`).set("Authorization", `Bearer ${owner}`);
    expect(order.body.data.paymentStatus).toBe("paid");
    expect(order.body.data.paidMinor).toBe(18000);
  });

  it("collects remaining credit on a POS sale without changing wallet", async () => {
    const server = app();
    const owner = await register(server, "sale.pay.owner@example.com");
    const shop = await onboard(server, owner, "sale-pay-shop");
    const product = await createStockedProduct(server, owner, shop.branch.id);
    const customer = await request(server)
      .post("/api/v1/customers")
      .set("Authorization", `Bearer ${owner}`)
      .send({ name: "Credit Customer" });
    const sale = await request(server)
      .post("/api/v1/pos/sales")
      .set("Authorization", `Bearer ${owner}`)
      .send({
        branchId: shop.branch.id,
        customerId: customer.body.data.id,
        lines: [{ variantId: product.variantId, quantity: "1" }],
        payments: [],
      });
    expect(sale.status).toBe(201);
    expect(sale.body.data.creditRemainingMinor).toBe(18000);

    const payment = await request(server)
      .post("/api/v1/payments")
      .set("Authorization", `Bearer ${owner}`)
      .send({
        customerId: customer.body.data.id,
        saleId: sale.body.data.id,
        method: "bank",
        amountMinor: 18000,
        reference: "SALE-BANK-1",
      });
    expect(payment.status).toBe(201);

    const updated = await request(server).get(`/api/v1/sales/${sale.body.data.id}`).set("Authorization", `Bearer ${owner}`);
    expect(updated.body.data.creditRemainingMinor).toBe(0);
    expect(updated.body.data.paymentStatus).toBe("paid");

    const profile = await request(server)
      .get(`/api/v1/customers/${customer.body.data.id}`)
      .set("Authorization", `Bearer ${owner}`);
    expect(profile.body.data.receivableMinor).toBe(0);
    expect(profile.body.data.walletMinor).toBe(0);
  });

  it("refuses JazzCash checkout when merchant credentials are not configured", async () => {
    const server = app();
    const owner = await register(server, "jazz.missing.owner@example.com");
    const shopRecord = await onboard(server, owner, "jazz-missing-shop");
    const product = await createStockedProduct(server, owner, shopRecord.branch.id);
    const customer = await register(server, "jazz.missing.customer@example.com");
    const order = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customer}`)
      .send({
        slug: "jazz-missing-shop",
        branchId: shopRecord.branch.id,
        fulfilmentType: "pickup",
        paymentIntent: "jazzcash",
        lines: [{ variantId: product.variantId, quantity: "1" }],
      });
    expect(order.status).toBe(409);
    expect(order.body.error.message).toMatch(/JazzCash merchant credentials are not configured/);
    const shop = await request(server).get("/api/v1/public/shops/jazz-missing-shop");
    expect(shop.body.data.payments).toEqual({ jazzcash: false, easypaisa: false });
    const stock = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shopRecord.branch.id}`)
      .set("Authorization", `Bearer ${owner}`);
    expect(stock.body.data[0].available).toBe("3");
  });
});
