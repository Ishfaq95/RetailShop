import { createHmac } from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { loadConfig } from "../../config/env.js";
import { createLogger } from "../../config/logger.js";
import { connectDatabase, disconnectDatabase } from "../../db/connect.js";
import { startTestMongo, stopTestMongo } from "../../test/mongo.js";
import { CustomerOrderModel } from "../orders/order.models.js";
import { StockReservationModel } from "../inventory/inventory.models.js";
import { UserModel } from "../auth/user.model.js";

const webhookSecret = "sandbox-webhook-secret-not-for-production";

const env = loadConfig({
  NODE_ENV: "test",
  MONGO_URI: "mongodb://127.0.0.1:27017/placeholder",
  JWT_ACCESS_SECRET: "test-access-secret-value-32chars!",
  LOG_LEVEL: "silent",
  STORAGE_DIR: "tmp/test-uploads",
  PAYMENT_WEBHOOK_SECRET: webhookSecret,
});

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

describe("phase 19 QA, security, concurrency, and restore", () => {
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

  function app(overrides: Partial<Record<string, string | number>> = {}) {
    return createApp(
      loadConfig({
        NODE_ENV: "test",
        MONGO_URI: "mongodb://127.0.0.1:27017/placeholder",
        JWT_ACCESS_SECRET: "test-access-secret-value-32chars!",
        LOG_LEVEL: "silent",
        STORAGE_DIR: "tmp/test-uploads",
        PAYMENT_WEBHOOK_SECRET: webhookSecret,
        ...overrides,
      }),
      createLogger(env),
    );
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
        variants: [{ sku: `TEA-${slugSafe(quantity)}`, defaultPriceMinor: 18000, costMinor: 12000 }],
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
    return { productId: product.body.data.id as string, variantId };
  }

  it("lets only one concurrent customer order take the last item", async () => {
    const server = app();
    const owner = await register(server, "last.owner@example.com");
    const shop = await onboard(server, owner, "last-item-shop");
    const product = await createStockedProduct(server, owner, shop.branch.id, "1");
    const first = await register(server, "last.one@example.com");
    const second = await register(server, "last.two@example.com");

    const [left, right] = await Promise.all([
      request(server)
        .post("/api/v1/customer/orders")
        .set("Authorization", `Bearer ${first}`)
        .send({
          slug: "last-item-shop",
          branchId: shop.branch.id,
          fulfilmentType: "pickup",
          paymentIntent: "cod",
          lines: [{ variantId: product.variantId, quantity: "1" }],
        }),
      request(server)
        .post("/api/v1/customer/orders")
        .set("Authorization", `Bearer ${second}`)
        .send({
          slug: "last-item-shop",
          branchId: shop.branch.id,
          fulfilmentType: "pickup",
          paymentIntent: "pay_at_shop",
          lines: [{ variantId: product.variantId, quantity: "1" }],
        }),
    ]);

    expect([left.status, right.status].sort()).toEqual([201, 409]);
    const balances = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${owner}`);
    expect(balances.body.data[0].reserved).toBe("1");
    expect(balances.body.data[0].available).toBe("0");
  });

  it("expires a pending order and releases stock once when the worker path runs", async () => {
    const server = app();
    const owner = await register(server, "expire.owner@example.com");
    const shop = await onboard(server, owner, "expire-shop");
    const product = await createStockedProduct(server, owner, shop.branch.id, "1");
    const customer = await register(server, "expire.customer@example.com");
    const order = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customer}`)
      .send({
        slug: "expire-shop",
        branchId: shop.branch.id,
        fulfilmentType: "pickup",
        paymentIntent: "cod",
        lines: [{ variantId: product.variantId, quantity: "1" }],
      });
    expect(order.status).toBe(201);

    const past = new Date(Date.now() - 1000);
    await StockReservationModel.updateMany({ orderId: order.body.data.id }, { $set: { expiresAt: past } });
    await CustomerOrderModel.updateOne({ _id: order.body.data.id }, { $set: { expiresAt: past } });

    const locals = server.locals as {
      inventoryService: { expireDueReservations: () => Promise<{ expired: number }> };
      orderService: { expirePendingOrders: () => Promise<{ expired: number }> };
    };
    await locals.inventoryService.expireDueReservations();
    const expired = await locals.orderService.expirePendingOrders();
    expect(expired.expired).toBe(1);

    const again = await locals.orderService.expirePendingOrders();
    expect(again.expired).toBe(0);

    const tracked = await request(server)
      .get(`/api/v1/customer/orders/${order.body.data.id}`)
      .set("Authorization", `Bearer ${customer}`);
    expect(tracked.body.data.status).toBe("expired");

    const balances = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${owner}`);
    expect(balances.body.data[0].reserved).toBe("0");
    expect(balances.body.data[0].available).toBe("1");
  });

  it("does not expire another shop's pending orders from a staff expiry request", async () => {
    const server = app();
    const ownerA = await register(server, "expire.a@example.com");
    const shopA = await onboard(server, ownerA, "expire-a");
    const productA = await createStockedProduct(server, ownerA, shopA.branch.id, "1");
    const customerA = await register(server, "expire.cust.a@example.com");
    const orderA = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customerA}`)
      .send({
        slug: "expire-a",
        branchId: shopA.branch.id,
        fulfilmentType: "pickup",
        paymentIntent: "cod",
        lines: [{ variantId: productA.variantId, quantity: "1" }],
      });

    const ownerB = await register(server, "expire.b@example.com");
    const shopB = await onboard(server, ownerB, "expire-b");
    const productB = await createStockedProduct(server, ownerB, shopB.branch.id, "1");
    const customerB = await register(server, "expire.cust.b@example.com");
    const orderB = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customerB}`)
      .send({
        slug: "expire-b",
        branchId: shopB.branch.id,
        fulfilmentType: "pickup",
        paymentIntent: "cod",
        lines: [{ variantId: productB.variantId, quantity: "1" }],
      });

    const past = new Date(Date.now() - 1000);
    await StockReservationModel.updateMany({}, { $set: { expiresAt: past } });
    await CustomerOrderModel.updateMany({}, { $set: { expiresAt: past } });

    const expired = await request(server)
      .post("/api/v1/inventory/reservations/expire")
      .set("Authorization", `Bearer ${ownerA}`)
      .send({});
    expect(expired.status).toBe(200);

    const stillB = await request(server)
      .get(`/api/v1/customer/orders/${orderB.body.data.id}`)
      .set("Authorization", `Bearer ${customerB}`);
    expect(stillB.body.data.status).toBe("pending");

    const expiredA = await request(server)
      .get(`/api/v1/customer/orders/${orderA.body.data.id}`)
      .set("Authorization", `Bearer ${customerA}`);
    expect(expiredA.body.data.status).toBe("expired");
  });

  it("rejects a new customer order for a suspended shop and keeps existing records readable", async () => {
    const server = app();
    const owner = await register(server, "suspend.owner@example.com");
    const shop = await onboard(server, owner, "suspend-shop");
    const product = await createStockedProduct(server, owner, shop.branch.id, "2");
    const customer = await register(server, "suspend.customer@example.com");
    const order = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customer}`)
      .send({
        slug: "suspend-shop",
        branchId: shop.branch.id,
        fulfilmentType: "pickup",
        paymentIntent: "cod",
        lines: [{ variantId: product.variantId, quantity: "1" }],
      });
    expect(order.status).toBe(201);

    const admin = await register(server, "suspend.admin@example.com");
    await UserModel.updateOne({ email: "suspend.admin@example.com" }, { $set: { platformRole: "platform_admin" } });
    const suspended = await request(server)
      .post(`/api/v1/platform/businesses/${shop.business.id}/suspend`)
      .set("Authorization", `Bearer ${admin}`);
    expect(suspended.status).toBe(200);

    const blocked = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customer}`)
      .send({
        slug: "suspend-shop",
        branchId: shop.branch.id,
        fulfilmentType: "pickup",
        paymentIntent: "cod",
        lines: [{ variantId: product.variantId, quantity: "1" }],
      });
    expect(blocked.status).toBe(404);

    const readable = await request(server)
      .get(`/api/v1/customer/orders/${order.body.data.id}`)
      .set("Authorization", `Bearer ${customer}`);
    expect(readable.status).toBe(200);
    expect(readable.body.data.id).toBe(order.body.data.id);
  });

  it("rejects an unsigned token, a spoofed image upload, and a foreign product file", async () => {
    const server = app();
    const owner = await register(server, "secure.owner@example.com");
    const shop = await onboard(server, owner, "secure-shop");
    const product = await createStockedProduct(server, owner, shop.branch.id, "1");

    const noneToken = `${Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url")}.${Buffer.from(
      JSON.stringify({ userId: "x", sessionId: "y" }),
    ).toString("base64url")}.`;
    const forged = await request(server).get("/api/v1/auth/me").set("Authorization", `Bearer ${noneToken}`);
    expect(forged.status).toBe(401);

    const spoofed = await request(server)
      .post(`/api/v1/products/${product.productId}/images`)
      .set("Authorization", `Bearer ${owner}`)
      .attach("image", Buffer.from("<html>not-an-image</html>"), { filename: "rice.png", contentType: "image/png" });
    expect(spoofed.status).toBe(400);

    const image = await request(server)
      .post(`/api/v1/products/${product.productId}/images`)
      .set("Authorization", `Bearer ${owner}`)
      .attach("image", png, { filename: "rice.png", contentType: "image/png" });
    expect(image.status).toBe(201);

    const other = await register(server, "secure.other@example.com");
    await onboard(server, other, "secure-other");
    const stolen = await request(server).get(image.body.data.url).set("Authorization", `Bearer ${other}`);
    expect(stolen.status).toBe(404);
  });

  it("keeps a pending order reserved when payment cannot be collected yet, then leaves a fulfilled order unpaid after a failed webhook", async () => {
    const server = app();
    const owner = await register(server, "fail.owner@example.com");
    const shop = await onboard(server, owner, "fail-shop");
    const product = await createStockedProduct(server, owner, shop.branch.id, "1");
    const customer = await register(server, "fail.customer@example.com");
    const order = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customer}`)
      .send({
        slug: "fail-shop",
        branchId: shop.branch.id,
        fulfilmentType: "pickup",
        paymentIntent: "cod",
        lines: [{ variantId: product.variantId, quantity: "1" }],
      });
    expect(order.status).toBe(201);

    const earlyIntent = await request(server)
      .post("/api/v1/payments/intents")
      .set("Authorization", `Bearer ${owner}`)
      .send({
        customerId: order.body.data.customerId,
        orderId: order.body.data.id,
        amountMinor: 18000,
        idempotencyKey: "fail-intent-early",
      });
    expect(earlyIntent.status).toBe(409);

    const pending = await request(server)
      .get(`/api/v1/customer/orders/${order.body.data.id}`)
      .set("Authorization", `Bearer ${customer}`);
    expect(pending.body.data.status).toBe("pending");
    expect(pending.body.data.paymentStatus).toBe("unpaid");

    const reserved = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${owner}`);
    expect(reserved.body.data[0].reserved).toBe("1");

    await request(server)
      .post(`/api/v1/orders/${order.body.data.id}/confirm`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ reason: "Ready to collect" });
    const lineId = order.body.data.lines[0].id as string;
    const fulfilled = await request(server)
      .post(`/api/v1/orders/${order.body.data.id}/fulfil`)
      .set("Authorization", `Bearer ${owner}`)
      .send({ lines: [{ lineId, quantity: "1" }] });
    expect(fulfilled.status).toBe(200);

    const intent = await request(server)
      .post("/api/v1/payments/intents")
      .set("Authorization", `Bearer ${owner}`)
      .send({
        customerId: order.body.data.customerId,
        orderId: order.body.data.id,
        amountMinor: 18000,
        idempotencyKey: "fail-intent-01",
      });
    expect(intent.status).toBe(201);

    const payload = {
      eventId: "evt_fail_1",
      paymentId: intent.body.data.id,
      status: "failed",
      amountMinor: 18000,
    };
    const raw = JSON.stringify(payload);
    const signature = createHmac("sha256", webhookSecret).update(raw).digest("hex");
    const failed = await request(server)
      .post("/api/v1/webhooks/sandbox")
      .set("Content-Type", "application/json")
      .set("X-Sandbox-Signature", signature)
      .send(raw);
    expect(failed.status).toBe(200);
    expect(failed.body.data.payment.status).toBe("failed");

    const tracked = await request(server)
      .get(`/api/v1/customer/orders/${order.body.data.id}`)
      .set("Authorization", `Bearer ${customer}`);
    expect(tracked.body.data.paymentStatus).toBe("unpaid");
    expect(tracked.body.data.paidMinor).toBe(0);
  });

  it("rate-limits public catalogue traffic when the configured maximum is exceeded", async () => {
    const server = app({ PUBLIC_RATE_LIMIT_MAX: 2, PUBLIC_RATE_LIMIT_WINDOW_MS: 60000 });
    const owner = await register(server, "limit.owner@example.com");
    await onboard(server, owner, "limit-shop");

    const first = await request(server).get("/api/v1/public/shops");
    const second = await request(server).get("/api/v1/public/shops");
    const third = await request(server).get("/api/v1/public/shops");
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe("RATE_LIMITED");
  });

  it("restores dumped collections so a user record survives a wipe", async () => {
    const server = app();
    await register(server, "restore.owner@example.com");
    const db = mongoose.connection.db;
    if (!db) throw new Error("Database is not ready");

    const users = await db.collection("users").find({}).toArray();
    expect(users.length).toBeGreaterThan(0);
    const dumped = mongoose.mongo.BSON.EJSON.stringify(users);
    await db.collection("users").deleteMany({});
    expect(await db.collection("users").countDocuments()).toBe(0);

    const restored = mongoose.mongo.BSON.EJSON.parse(dumped) as typeof users;
    await db.collection("users").insertMany(restored);
    const found = await db.collection("users").findOne({ email: "restore.owner@example.com" });
    expect(found?.email).toBe("restore.owner@example.com");
  });
});

function slugSafe(value: string) {
  return value.replace(/[^a-zA-Z0-9]/g, "");
}
