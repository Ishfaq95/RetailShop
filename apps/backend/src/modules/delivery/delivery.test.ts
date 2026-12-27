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

describe("pickup and delivery operations", () => {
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
    return response.body.data as { user: { id: string }; tokens: { accessToken: string } };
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
        variants: [{ sku: `TEA-${quantity}-${Date.now()}`, defaultPriceMinor: 18000, costMinor: 12000 }],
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

  async function inviteRole(server: ReturnType<typeof app>, owner: string, roleName: string, email: string) {
    const roles = await request(server).get("/api/v1/roles").set("Authorization", `Bearer ${owner}`);
    const role = roles.body.data.find((item: { name: string }) => item.name === roleName);
    const invite = await request(server)
      .post("/api/v1/staff")
      .set("Authorization", `Bearer ${owner}`)
      .send({ name: roleName, email, roleIds: [role.id] });
    await request(server).post("/api/v1/staff/accept").send({
      token: invite.body.data.inviteToken,
      password: "Password123",
    });
    const login = await request(server).post("/api/v1/auth/login").send({ email, password: "Password123" });
    const staff = await request(server).get("/api/v1/staff").set("Authorization", `Bearer ${owner}`);
    const membership = staff.body.data.find((item: { email?: string; user?: { email: string } }) => {
      return item.email === email || item.user?.email === email;
    });
    return {
      token: login.body.data.tokens.accessToken as string,
      membershipId: (membership?.id ?? membership?.membershipId) as string,
    };
  }

  it("adds the configured delivery fee and waives it above the free threshold", async () => {
    const server = app();
    const owner = await register(server, "fee.owner@example.com");
    const shop = await onboard(server, owner.tokens.accessToken, "fee-shop");
    const product = await createStockedProduct(server, owner.tokens.accessToken, shop.branch.id, "4");
    await request(server)
      .patch("/api/v1/businesses/current/settings")
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`)
      .send({ delivery: { feeMinor: 5000, freeAboveMinor: 40000 } });

    const customer = await register(server, "fee.customer@example.com");
    const charged = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customer.tokens.accessToken}`)
      .send({
        slug: "fee-shop",
        branchId: shop.branch.id,
        fulfilmentType: "delivery",
        paymentIntent: "cod",
        deliveryAddress: "Street 1, Lahore",
        deliveryContactName: "Ali",
        deliveryContactPhone: "03001234567",
        lines: [{ variantId: product.variantId, quantity: "1" }],
      });
    expect(charged.status).toBe(201);
    expect(charged.body.data.deliveryFeeMinor).toBe(5000);
    expect(charged.body.data.totalMinor).toBe(23000);

    const free = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customer.tokens.accessToken}`)
      .send({
        slug: "fee-shop",
        branchId: shop.branch.id,
        fulfilmentType: "delivery",
        paymentIntent: "cod",
        deliveryAddress: "Street 1, Lahore",
        lines: [{ variantId: product.variantId, quantity: "3" }],
      });
    expect(free.body.data.deliveryFeeMinor).toBe(0);
    expect(free.body.data.totalMinor).toBe(54000);
  });

  it("creates a pickup job on confirm and completes handover", async () => {
    const server = app();
    const owner = await register(server, "pickup.owner@example.com");
    const shop = await onboard(server, owner.tokens.accessToken, "pickup-shop");
    const product = await createStockedProduct(server, owner.tokens.accessToken, shop.branch.id, "2");
    const customer = await register(server, "pickup.customer@example.com");
    const created = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customer.tokens.accessToken}`)
      .send({
        slug: "pickup-shop",
        branchId: shop.branch.id,
        fulfilmentType: "pickup",
        paymentIntent: "pay_at_shop",
        lines: [{ variantId: product.variantId, quantity: "1" }],
      });

    await request(server)
      .post(`/api/v1/orders/${created.body.data.id}/confirm`)
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`)
      .send({});
    const jobs = await request(server)
      .get("/api/v1/deliveries")
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`);
    expect(jobs.body.data).toHaveLength(1);
    expect(jobs.body.data[0].type).toBe("pickup");

    await request(server)
      .post(`/api/v1/orders/${created.body.data.id}/status`)
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`)
      .send({ status: "processing" });
    await request(server)
      .post(`/api/v1/orders/${created.body.data.id}/status`)
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`)
      .send({ status: "ready" });

    const completed = await request(server)
      .post(`/api/v1/deliveries/${jobs.body.data[0].id}/complete`)
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`)
      .send({ proofNote: "Collected at counter" });
    expect(completed.status).toBe(200);
    expect(completed.body.data.status).toBe("completed");

    const order = await request(server)
      .get(`/api/v1/orders/${created.body.data.id}`)
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`);
    expect(order.body.data.status).toBe("completed");
    expect(order.body.data.postedMinor).toBe(18000);
  });

  it("assigns delivery staff, requires assignment before dispatch, and supports fail then return", async () => {
    const server = app();
    const owner = await register(server, "deliver.owner@example.com");
    const shop = await onboard(server, owner.tokens.accessToken, "deliver-shop");
    const product = await createStockedProduct(server, owner.tokens.accessToken, shop.branch.id, "2");
    const rider = await inviteRole(server, owner.tokens.accessToken, "Delivery", "rider@example.com");
    const customer = await register(server, "deliver.customer@example.com");
    const created = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customer.tokens.accessToken}`)
      .send({
        slug: "deliver-shop",
        branchId: shop.branch.id,
        fulfilmentType: "delivery",
        paymentIntent: "cod",
        deliveryAddress: "Street 9, Karachi",
        lines: [{ variantId: product.variantId, quantity: "1" }],
      });
    await request(server)
      .post(`/api/v1/orders/${created.body.data.id}/confirm`)
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`)
      .send({});
    await request(server)
      .post(`/api/v1/orders/${created.body.data.id}/status`)
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`)
      .send({ status: "processing" });

    const blocked = await request(server)
      .post(`/api/v1/orders/${created.body.data.id}/status`)
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`)
      .send({ status: "out_for_delivery" });
    expect(blocked.status).toBe(409);

    const jobs = await request(server)
      .get("/api/v1/deliveries")
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`);
    const assigned = await request(server)
      .post(`/api/v1/deliveries/${jobs.body.data[0].id}/assign`)
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`)
      .send({ membershipId: rider.membershipId });
    expect(assigned.body.data.status).toBe("assigned");

    const riderJobs = await request(server).get("/api/v1/deliveries").set("Authorization", `Bearer ${rider.token}`);
    expect(riderJobs.body.data).toHaveLength(1);

    await request(server)
      .post(`/api/v1/orders/${created.body.data.id}/status`)
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`)
      .send({ status: "out_for_delivery" });

    const failed = await request(server)
      .post(`/api/v1/deliveries/${jobs.body.data[0].id}/fail`)
      .set("Authorization", `Bearer ${rider.token}`)
      .send({ reason: "Customer not available" });
    expect(failed.body.data.status).toBe("failed");

    const balances = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`);
    expect(balances.body.data[0].reserved).toBe("1");
    expect(balances.body.data[0].onHand).toBe("2");

    const returned = await request(server)
      .post(`/api/v1/deliveries/${jobs.body.data[0].id}/return`)
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`)
      .send({ reason: "Back at shop" });
    expect(returned.body.data.status).toBe("returned");

    const reassigned = await request(server)
      .post(`/api/v1/deliveries/${jobs.body.data[0].id}/assign`)
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`)
      .send({ courierName: "City Courier", courierPhone: "03007654321", courierReference: "CC-1" });
    expect(reassigned.body.data.method).toBe("courier");
    expect(reassigned.body.data.status).toBe("assigned");
  });

  it("posts delivery fee on first partial handover and hides other shops", async () => {
    const server = app();
    const owner = await register(server, "partial.deliver.owner@example.com");
    const shop = await onboard(server, owner.tokens.accessToken, "partial-deliver");
    const product = await createStockedProduct(server, owner.tokens.accessToken, shop.branch.id, "3");
    await request(server)
      .patch("/api/v1/businesses/current/settings")
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`)
      .send({ delivery: { feeMinor: 4000 } });
    const customer = await register(server, "partial.deliver.customer@example.com");
    const created = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customer.tokens.accessToken}`)
      .send({
        slug: "partial-deliver",
        branchId: shop.branch.id,
        fulfilmentType: "delivery",
        paymentIntent: "cod",
        deliveryAddress: "Street 2, Islamabad",
        lines: [{ variantId: product.variantId, quantity: "2" }],
      });
    expect(created.body.data.totalMinor).toBe(40000);
    const lineId = created.body.data.lines[0].id as string;
    await request(server)
      .post(`/api/v1/orders/${created.body.data.id}/confirm`)
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`)
      .send({});
    const jobs = await request(server)
      .get("/api/v1/deliveries")
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`);
    const rider = await inviteRole(server, owner.tokens.accessToken, "Delivery", "partial.rider@example.com");
    await request(server)
      .post(`/api/v1/deliveries/${jobs.body.data[0].id}/assign`)
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`)
      .send({ membershipId: rider.membershipId });
    await request(server)
      .post(`/api/v1/orders/${created.body.data.id}/status`)
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`)
      .send({ status: "processing" });
    await request(server)
      .post(`/api/v1/orders/${created.body.data.id}/status`)
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`)
      .send({ status: "out_for_delivery" });

    const partial = await request(server)
      .post(`/api/v1/deliveries/${jobs.body.data[0].id}/complete`)
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`)
      .send({ lines: [{ lineId, quantity: "1" }], idempotencyKey: "partial-deliver-1" });
    expect(partial.body.data.status).toBe("partially_completed");

    const order = await request(server)
      .get(`/api/v1/orders/${created.body.data.id}`)
      .set("Authorization", `Bearer ${owner.tokens.accessToken}`);
    expect(order.body.data.status).toBe("partially_fulfilled");
    expect(order.body.data.postedMinor).toBe(22000);
    expect(order.body.data.deliveryFeePostedMinor).toBe(4000);

    const cashier = await inviteRole(server, owner.tokens.accessToken, "Cashier", "deliver.cashier@example.com");
    const cashierList = await request(server).get("/api/v1/deliveries").set("Authorization", `Bearer ${cashier.token}`);
    expect(cashierList.status).toBe(403);

    const other = await register(server, "other.deliver.owner@example.com");
    await onboard(server, other.tokens.accessToken, "other-deliver");
    const stolen = await request(server)
      .get(`/api/v1/deliveries/${jobs.body.data[0].id}`)
      .set("Authorization", `Bearer ${other.tokens.accessToken}`);
    expect(stolen.status).toBe(404);
  });
});
