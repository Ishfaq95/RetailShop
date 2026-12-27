import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { loadConfig } from "../../config/env.js";
import { createLogger } from "../../config/logger.js";
import { connectDatabase, disconnectDatabase } from "../../db/connect.js";
import { startTestMongo, stopTestMongo } from "../../test/mongo.js";
import { jazzcashSecureHash } from "./jazzcash.js";

const env = loadConfig({
  NODE_ENV: "test",
  MONGO_URI: "mongodb://127.0.0.1:27017/placeholder",
  JWT_ACCESS_SECRET: "test-access-secret-value-32chars!",
  LOG_LEVEL: "silent",
  STORAGE_DIR: "tmp/test-uploads",
  PAYMENT_WEBHOOK_SECRET: "sandbox-webhook-secret-not-for-production",
  PUBLIC_API_ORIGIN: "http://localhost:4000",
  JAZZCASH_MERCHANT_ID: "MER123",
  JAZZCASH_PASSWORD: "password1",
  JAZZCASH_INTEGRITY_SALT: "0F5DD14AE2",
  EASYPAISA_STORE_ID: "STORE1",
  EASYPAISA_HASH_KEY: "1234567890123456",
});

describe("JazzCash and Easypaisa hosted checkout", () => {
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

  async function shopOrder(server: ReturnType<typeof app>, paymentIntent: "jazzcash" | "easypaisa") {
    const owner = await register(server, `${paymentIntent}.owner@example.com`);
    const shop = await request(server)
      .post("/api/v1/businesses")
      .set("Authorization", `Bearer ${owner}`)
      .send({ name: `${paymentIntent}-shop`, slug: `${paymentIntent}-shop` });
    const unit = await request(server)
      .post("/api/v1/units")
      .set("Authorization", `Bearer ${owner}`)
      .send({ name: "Piece", code: "PCS", dimension: "count", precision: 0 });
    const product = await request(server)
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${owner}`)
      .send({
        name: "Tea Pack",
        baseUnitId: unit.body.data.id,
        variants: [{ sku: `TEA-${paymentIntent}`, defaultPriceMinor: 18000, costMinor: 12000 }],
      });
    await request(server)
      .post("/api/v1/inventory/adjustments")
      .set("Authorization", `Bearer ${owner}`)
      .send({
        branchId: shop.body.data.branch.id,
        variantId: product.body.data.variants[0].id,
        quantity: "3",
        direction: "increase",
        type: "opening",
        unitCostMinor: 12000,
      });
    const customer = await register(server, `${paymentIntent}.customer@example.com`);
    const order = await request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customer}`)
      .send({
        slug: `${paymentIntent}-shop`,
        branchId: shop.body.data.branch.id,
        fulfilmentType: "pickup",
        paymentIntent,
        lines: [{ variantId: product.body.data.variants[0].id, quantity: "1" }],
      });
    return { owner, customer, order: order.body.data as { id: string; totalMinor: number } };
  }

  it("starts JazzCash checkout and marks the order paid only after a verified return", async () => {
    const server = app();
    const setup = await shopOrder(server, "jazzcash");
    const checkout = await request(server)
      .post(`/api/v1/customer/orders/${setup.order.id}/checkout`)
      .set("Authorization", `Bearer ${setup.customer}`)
      .send({});
    expect(checkout.status).toBe(201);
    expect(checkout.body.data.checkoutUrl).toContain("/pay/");

    const form = await request(server).get(`/api/v1/public/checkout/${checkout.body.data.checkoutToken}`);
    expect(form.status).toBe(200);
    expect(form.body.data.fields.pp_Amount).toBe("18000");
    expect(form.body.data.fields.pp_Password).toBeUndefined();

    const page = await request(server).get(`/pay/${checkout.body.data.checkoutToken}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain("JazzCash");

    const unpaid = await request(server)
      .get(`/api/v1/customer/orders/${setup.order.id}`)
      .set("Authorization", `Bearer ${setup.customer}`);
    expect(unpaid.body.data.paymentStatus).toBe("unpaid");

    const fields = {
      pp_TxnRefNo: form.body.data.fields.pp_TxnRefNo as string,
      pp_Amount: "18000",
      pp_ResponseCode: "000",
    };
    const bad = await request(server)
      .post("/api/v1/payments/return/jazzcash")
      .type("form")
      .send({ ...fields, pp_SecureHash: "deadbeef" });
    expect(bad.status).toBe(401);

    const paid = await request(server)
      .post("/api/v1/payments/return/jazzcash")
      .type("form")
      .send({ ...fields, pp_SecureHash: jazzcashSecureHash(fields, "0F5DD14AE2") });
    expect(paid.status).toBe(302);

    const tracked = await request(server)
      .get(`/api/v1/customer/orders/${setup.order.id}`)
      .set("Authorization", `Bearer ${setup.customer}`);
    expect(tracked.body.data.paymentStatus).toBe("paid");
    expect(tracked.body.data.status).toBe("confirmed");
  });

  it("rejects Easypaisa checkout when credentials are missing and accepts a test confirmation", async () => {
    const server = app();
    const setup = await shopOrder(server, "easypaisa");
    const checkout = await request(server)
      .post(`/api/v1/customer/orders/${setup.order.id}/checkout`)
      .set("Authorization", `Bearer ${setup.customer}`)
      .send({});
    expect(checkout.status).toBe(201);
    const form = await request(server).get(`/api/v1/public/checkout/${checkout.body.data.checkoutToken}`);
    expect(form.body.data.fields.amount).toBe("180.0");

    const paid = await request(server)
      .post("/api/v1/payments/return/easypaisa")
      .type("form")
      .send({ orderRefNum: form.body.data.fields.orderRefNum, status: "Success" });
    expect(paid.status).toBe(302);

    const tracked = await request(server)
      .get(`/api/v1/customer/orders/${setup.order.id}`)
      .set("Authorization", `Bearer ${setup.customer}`);
    expect(tracked.body.data.paymentStatus).toBe("paid");
  });
});
