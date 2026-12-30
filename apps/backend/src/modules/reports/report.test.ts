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

describe("dashboard, operational reports, and audit", () => {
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

  it("returns real dashboard figures, operational reports, and audit rows for an owner", async () => {
    const server = app();
    const token = await register(server, "reports.owner@example.com");
    const shop = await onboard(server, token, "reports-shop");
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
        variants: [{ sku: "TEA-REPORT", defaultPriceMinor: 18000, costMinor: 12000 }],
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
      });
    await request(server)
      .post("/api/v1/pos/sales")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.branch.id,
        lines: [{ variantId, quantity: "1" }],
        payments: [{ method: "cash", amountMinor: 18000 }],
      });

    const access = await request(server).get("/api/v1/access").set("Authorization", `Bearer ${token}`);
    expect(access.status).toBe(200);
    expect(access.body.data.permissions).toContain("reports.operational");

    const dashboard = await request(server).get("/api/v1/dashboard").set("Authorization", `Bearer ${token}`);
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.data.pendingIncluded).toBe(false);
    const salesCard = dashboard.body.data.cards.find((card: { key: string }) => card.key === "pos-sales-total");
    expect(salesCard.value).toBe(18000);

    const summary = await request(server)
      .get("/api/v1/reports/sales-summary")
      .set("Authorization", `Bearer ${token}`);
    expect(summary.status).toBe(200);
    expect(summary.body.data.pendingIncluded).toBe(false);
    expect(summary.body.data.totals.posTotalMinor).toBe(18000);

    const profit = await request(server)
      .get("/api/v1/reports/profit-loss")
      .set("Authorization", `Bearer ${token}`);
    expect(profit.status).toBe(200);
    expect(profit.body.data.revenueMinor).toBe(18000);

    const audit = await request(server).get("/api/v1/audit").set("Authorization", `Bearer ${token}`);
    expect(audit.status).toBe(200);
    expect(audit.body.data.length).toBeGreaterThan(0);
  });

  it("blocks a cashier from operational reports and the audit log", async () => {
    const server = app();
    const ownerToken = await register(server, "reports.owner2@example.com");
    await onboard(server, ownerToken, "reports-shop-2");
    const roles = await request(server).get("/api/v1/roles").set("Authorization", `Bearer ${ownerToken}`);
    const cashier = roles.body.data.find((role: { name: string }) => role.name === "Cashier");
    const invite = await request(server)
      .post("/api/v1/staff")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "Cashier Two", email: "reports.cashier@example.com", roleIds: [cashier.id] });
    await request(server).post("/api/v1/staff/accept").send({
      token: invite.body.data.inviteToken,
      password: "Password123",
    });
    const cashierLogin = await request(server).post("/api/v1/auth/login").send({
      email: "reports.cashier@example.com",
      password: "Password123",
    });
    const cashierToken = cashierLogin.body.data.tokens.accessToken as string;

    const reports = await request(server)
      .get("/api/v1/reports/sales-summary")
      .set("Authorization", `Bearer ${cashierToken}`);
    expect(reports.status).toBe(403);

    const audit = await request(server).get("/api/v1/audit").set("Authorization", `Bearer ${cashierToken}`);
    expect(audit.status).toBe(403);

    const dashboard = await request(server).get("/api/v1/dashboard").set("Authorization", `Bearer ${cashierToken}`);
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.data.cards.some((card: { key: string }) => card.key === "profit")).toBe(false);
  });

  it("filters posted profit by the requested dates", async () => {
    const server = app();
    const token = await register(server, "reports.dates@example.com");
    const shop = await onboard(server, token, "reports-dates");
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
        variants: [{ sku: "TEA-DATES", defaultPriceMinor: 18000, costMinor: 12000 }],
      });
    const variantId = product.body.data.variants[0].id as string;
    await request(server)
      .post("/api/v1/inventory/adjustments")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.branch.id,
        variantId,
        quantity: "2",
        direction: "increase",
        type: "opening",
        unitCostMinor: 12000,
      });
    await request(server)
      .post("/api/v1/pos/sales")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.branch.id,
        lines: [{ variantId, quantity: "1" }],
        payments: [{ method: "cash", amountMinor: 18000 }],
      });

    const today = new Date().toISOString().slice(0, 10);
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const inRange = await request(server)
      .get(`/api/v1/reports/profit-loss?from=${today}&to=${today}`)
      .set("Authorization", `Bearer ${token}`);
    expect(inRange.status).toBe(200);
    expect(inRange.body.data.revenueMinor).toBe(18000);
    expect(inRange.body.data.profitMinor).toBe(6000);

    const later = await request(server)
      .get(`/api/v1/reports/profit-loss?from=${tomorrow}&to=${tomorrow}`)
      .set("Authorization", `Bearer ${token}`);
    expect(later.status).toBe(200);
    expect(later.body.data.revenueMinor).toBe(0);
    expect(later.body.data.profitMinor).toBe(0);
  });
});
