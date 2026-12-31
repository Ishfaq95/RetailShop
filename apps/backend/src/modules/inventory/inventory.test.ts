import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { loadConfig } from "../../config/env.js";
import { createLogger } from "../../config/logger.js";
import { connectDatabase, disconnectDatabase } from "../../db/connect.js";
import { startTestMongo, stopTestMongo } from "../../test/mongo.js";
import { StockReservationModel } from "./inventory.models.js";
import { weightedAverageCost } from "./quantity.js";

const env = loadConfig({
  NODE_ENV: "test",
  MONGO_URI: "mongodb://127.0.0.1:27017/placeholder",
  JWT_ACCESS_SECRET: "test-access-secret-value-32chars!",
  LOG_LEVEL: "silent",
  STORAGE_DIR: "tmp/test-uploads",
});

describe("inventory, counts, transfers, and reservations", () => {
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
        variants: [{ sku: "TEA-1", defaultPriceMinor: 18000, costMinor: 12000, lowStockThreshold: "2" }],
      });
    return {
      variantId: product.body.data.variants[0].id as string,
    };
  }

  it("computes moving weighted average with half-up rounding", () => {
    expect(weightedAverageCost("10", 100, "10", 300)).toBe(200);
    expect(weightedAverageCost("1", 100, "1", 101)).toBe(101);
  });

  it("posts opening stock, rejects a decrease without reason, and blocks negative available stock", async () => {
    const server = app();
    const token = await register(server, "stock.owner@example.com");
    const shop = await onboard(server, token, "stock-shop");
    const { variantId } = await createTrackedProduct(server, token);

    const opening = await request(server)
      .post("/api/v1/inventory/adjustments")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.branch.id,
        variantId,
        quantity: "5",
        direction: "increase",
        type: "opening",
        unitCostMinor: 12000,
      });
    expect(opening.status).toBe(201);
    expect(opening.body.data.onHand).toBe("5");
    expect(opening.body.data.available).toBe("5");

    const openingMovements = await request(server)
      .get("/api/v1/inventory/movements")
      .set("Authorization", `Bearer ${token}`);
    expect(openingMovements.body.data[0].type).toBe("opening");

    const missingReason = await request(server)
      .post("/api/v1/inventory/adjustments")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.branch.id,
        variantId,
        quantity: "1",
        direction: "decrease",
        type: "damage",
      });
    expect(missingReason.status).toBe(400);

    const tooMuch = await request(server)
      .post("/api/v1/inventory/adjustments")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.branch.id,
        variantId,
        quantity: "9",
        direction: "decrease",
        type: "loss",
        reason: "Shrinkage",
      });
    expect(tooMuch.status).toBe(409);
    expect(tooMuch.body.error.code).toBe("INSUFFICIENT_STOCK");

    const damaged = await request(server)
      .post("/api/v1/inventory/adjustments")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.branch.id,
        variantId,
        quantity: "1",
        direction: "decrease",
        type: "damage",
        reason: "Broken pack",
      });
    expect(damaged.status).toBe(201);
    expect(damaged.body.data.onHand).toBe("4");

    const movements = await request(server)
      .get("/api/v1/inventory/movements")
      .set("Authorization", `Bearer ${token}`);
    expect(movements.body.data[0].type).toBe("damage");
  });

  it("lets only one reservation take the last item and releases stock exactly once", async () => {
    const server = app();
    const token = await register(server, "reserve.owner@example.com");
    const shop = await onboard(server, token, "reserve-shop");
    const { variantId } = await createTrackedProduct(server, token);

    await request(server)
      .post("/api/v1/inventory/adjustments")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.branch.id,
        variantId,
        quantity: "1",
        direction: "increase",
        type: "opening",
        unitCostMinor: 12000,
      });

    const [first, second] = await Promise.all([
      request(server)
        .post("/api/v1/inventory/reservations")
        .set("Authorization", `Bearer ${token}`)
        .send({ branchId: shop.branch.id, variantId, quantity: "1", idempotencyKey: "last-item-a" }),
      request(server)
        .post("/api/v1/inventory/reservations")
        .set("Authorization", `Bearer ${token}`)
        .send({ branchId: shop.branch.id, variantId, quantity: "1", idempotencyKey: "last-item-b" }),
    ]);

    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([201, 409]);
    const winner = first.status === 201 ? first : second;

    const balances = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(balances.body.data[0].onHand).toBe("1");
    expect(balances.body.data[0].reserved).toBe("1");
    expect(balances.body.data[0].available).toBe("0");

    const released = await request(server)
      .post(`/api/v1/inventory/reservations/${winner.body.data.id}/release`)
      .set("Authorization", `Bearer ${token}`)
      .send({});
    expect(released.status).toBe(200);
    expect(released.body.data.status).toBe("released");

    const again = await request(server)
      .post(`/api/v1/inventory/reservations/${winner.body.data.id}/release`)
      .set("Authorization", `Bearer ${token}`)
      .send({});
    expect(again.status).toBe(409);

    const afterRelease = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(afterRelease.body.data[0].available).toBe("1");
    expect(afterRelease.body.data[0].reserved).toBe("0");

    const held = await request(server)
      .post("/api/v1/inventory/reservations")
      .set("Authorization", `Bearer ${token}`)
      .send({ branchId: shop.branch.id, variantId, quantity: "1" });
    expect(held.status).toBe(201);

    const consumed = await request(server)
      .post(`/api/v1/inventory/reservations/${held.body.data.id}/consume`)
      .set("Authorization", `Bearer ${token}`)
      .send({});
    expect(consumed.status).toBe(200);
    expect(consumed.body.data.status).toBe("consumed");

    const afterConsume = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(afterConsume.body.data[0].onHand).toBe("0");
    expect(afterConsume.body.data[0].reserved).toBe("0");
    expect(afterConsume.body.data[0].available).toBe("0");
  });

  it("expires a due reservation once, posts count variance, and transfers stock between branches", async () => {
    const server = app();
    const token = await register(server, "ops.owner@example.com");
    const shop = await onboard(server, token, "ops-shop");
    const { variantId } = await createTrackedProduct(server, token);
    const second = await request(server)
      .post("/api/v1/branches")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Second", code: "BR2" });

    await request(server)
      .post("/api/v1/inventory/adjustments")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.branch.id,
        variantId,
        quantity: "6",
        direction: "increase",
        type: "opening",
        unitCostMinor: 10000,
      });

    const reservation = await request(server)
      .post("/api/v1/inventory/reservations")
      .set("Authorization", `Bearer ${token}`)
      .send({ branchId: shop.branch.id, variantId, quantity: "1" });
    await StockReservationModel.updateOne(
      { _id: reservation.body.data.id },
      { expiresAt: new Date(Date.now() - 1000) },
    );
    const expired = await request(server)
      .post("/api/v1/inventory/reservations/expire")
      .set("Authorization", `Bearer ${token}`)
      .send({});
    expect(expired.body.data.expired).toBe(1);
    const expiredAgain = await request(server)
      .post("/api/v1/inventory/reservations/expire")
      .set("Authorization", `Bearer ${token}`)
      .send({});
    expect(expiredAgain.body.data.expired).toBe(0);

    const count = await request(server)
      .post("/api/v1/inventory/counts")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.branch.id,
        lines: [{ variantId, countedQuantity: "4" }],
      });
    expect(count.status).toBe(201);
    expect(count.body.data.lines[0].variance).toBe("-2");

    const transfer = await request(server)
      .post("/api/v1/inventory/transfers")
      .set("Authorization", `Bearer ${token}`)
      .send({
        fromBranchId: shop.branch.id,
        toBranchId: second.body.data.id,
        lines: [{ variantId, quantity: "1" }],
      });
    expect(transfer.status).toBe(201);

    const source = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${token}`);
    const destination = await request(server)
      .get(`/api/v1/inventory/balances?branchId=${second.body.data.id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(source.body.data[0].onHand).toBe("3");
    expect(destination.body.data[0].onHand).toBe("1");
    expect(destination.body.data[0].avgCostMinor).toBe(10000);

    const publicProducts = await request(server).get("/api/v1/public/shops/ops-shop/products");
    expect(publicProducts.body.data[0].variants[0].stock.status).toBe("available");
    expect(publicProducts.body.data[0].variants[0].costMinor).toBeUndefined();
  });

  it("blocks cashiers and other businesses from changing stock", async () => {
    const server = app();
    const token = await register(server, "secure.stock@example.com");
    const shop = await onboard(server, token, "secure-stock");
    const { variantId } = await createTrackedProduct(server, token);

    const roles = await request(server).get("/api/v1/roles").set("Authorization", `Bearer ${token}`);
    const cashier = roles.body.data.find((role: { name: string }) => role.name === "Cashier");
    const invite = await request(server)
      .post("/api/v1/staff")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Cashier", email: "stock.cashier@example.com", roleIds: [cashier.id] });
    await request(server).post("/api/v1/staff/accept").send({
      token: invite.body.data.inviteToken,
      password: "Password123",
    });
    const cashierLogin = await request(server).post("/api/v1/auth/login").send({
      email: "stock.cashier@example.com",
      password: "Password123",
    });
    const balances = await request(server)
      .get("/api/v1/inventory/balances")
      .set("Authorization", `Bearer ${cashierLogin.body.data.tokens.accessToken}`);
    expect(balances.status).toBe(403);

    const denied = await request(server)
      .post("/api/v1/inventory/adjustments")
      .set("Authorization", `Bearer ${cashierLogin.body.data.tokens.accessToken}`)
      .send({
        branchId: shop.branch.id,
        variantId,
        quantity: "1",
        direction: "increase",
        type: "opening",
        unitCostMinor: 100,
      });
    expect(denied.status).toBe(403);

    const otherToken = await register(server, "other.stock@example.com");
    await onboard(server, otherToken, "other-stock");
    const stolen = await request(server)
      .post("/api/v1/inventory/adjustments")
      .set("Authorization", `Bearer ${otherToken}`)
      .send({
        branchId: shop.branch.id,
        variantId,
        quantity: "1",
        direction: "increase",
        type: "opening",
        unitCostMinor: 100,
      });
    expect(stolen.status).toBe(404);
  });

  it("shows exact available quantity on the public catalogue after stock changes", async () => {
    const server = app();
    const token = await register(server, "public.stock@example.com");
    const shop = await onboard(server, token, "public-stock");
    const { variantId } = await createTrackedProduct(server, token);

    const hidden = await request(server).get("/api/v1/public/shops/public-stock/products");
    expect(hidden.body.data[0].variants[0].stock.available).toBeUndefined();
    expect(hidden.body.data[0].variants[0].stock.status).toBe("out_of_stock");

    const settings = await request(server)
      .patch("/api/v1/businesses/current/settings")
      .set("Authorization", `Bearer ${token}`)
      .send({ stockVisibility: "exact" });
    expect(settings.status).toBe(200);

    const empty = await request(server).get("/api/v1/public/shops/public-stock/products");
    expect(empty.body.data[0].variants[0].stock).toEqual({ visibility: "exact", available: "0" });
    expect(empty.body.data[0].variants[0].costMinor).toBeUndefined();

    const opening = await request(server)
      .post("/api/v1/inventory/adjustments")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.branch.id,
        variantId,
        quantity: "5",
        direction: "increase",
        type: "opening",
        unitCostMinor: 12000,
      });
    expect(opening.status).toBe(201);

    const stocked = await request(server).get("/api/v1/public/shops/public-stock/products");
    expect(stocked.body.data[0].variants[0].stock.available).toBe("5");

    const soldDown = await request(server)
      .post("/api/v1/inventory/adjustments")
      .set("Authorization", `Bearer ${token}`)
      .send({
        branchId: shop.branch.id,
        variantId,
        quantity: "2",
        direction: "decrease",
        type: "damage",
        reason: "Broken packs",
      });
    expect(soldDown.status).toBe(201);

    const updated = await request(server).get("/api/v1/public/shops/public-stock/products");
    expect(updated.body.data[0].variants[0].stock.available).toBe("3");
  });
});
