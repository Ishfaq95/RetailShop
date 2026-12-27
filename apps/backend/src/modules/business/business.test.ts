import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { loadConfig } from "../../config/env.js";
import { createLogger } from "../../config/logger.js";
import { connectDatabase, disconnectDatabase } from "../../db/connect.js";
import { startTestMongo, stopTestMongo } from "../../test/mongo.js";
import { UserModel } from "../auth/user.model.js";

const env = loadConfig({
  NODE_ENV: "test",
  MONGO_URI: "mongodb://127.0.0.1:27017/placeholder",
  JWT_ACCESS_SECRET: "test-access-secret-value-32chars!",
  LOG_LEVEL: "silent",
});

describe("business onboarding and isolation", () => {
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

  it("creates a business, owner membership, initial branch, and public shop slug", async () => {
    const server = app();
    const token = await register(server, "owner.a@example.com");

    const created = await request(server)
      .post("/api/v1/businesses")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Ali Mart", slug: "ali-mart" });

    expect(created.status).toBe(201);
    expect(created.body.data.business.slug).toBe("ali-mart");
    expect(created.body.data.branch.code).toBe("MAIN");
    expect(created.body.data.membership.status).toBe("active");

    const me = await request(server).get("/api/v1/auth/me").set("Authorization", `Bearer ${token}`);
    expect(me.body.data.memberships).toHaveLength(1);

    const current = await request(server)
      .get("/api/v1/businesses/current")
      .set("Authorization", `Bearer ${token}`);
    expect(current.status).toBe(200);
    expect(current.body.data.slug).toBe("ali-mart");

    const shop = await request(server).get("/api/v1/public/shops/ali-mart");
    expect(shop.status).toBe(200);
    expect(shop.body.data.shopPath).toBe("/shop/ali-mart");
  });

  it("lists active public shops, supports name search, and hides a suspended shop", async () => {
    const server = app();
    const tokenA = await register(server, "owner.list.a@example.com");
    const tokenB = await register(server, "owner.list.b@example.com");
    await request(server)
      .post("/api/v1/businesses")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ name: "Ali Mart", slug: "ali-mart" });
    const shopB = await request(server)
      .post("/api/v1/businesses")
      .set("Authorization", `Bearer ${tokenB}`)
      .send({ name: "Bazaar Shop", slug: "bazaar-shop" });

    const listed = await request(server).get("/api/v1/public/shops");
    expect(listed.status).toBe(200);
    expect(listed.body.data).toHaveLength(2);
    expect(listed.body.meta.total).toBe(2);
    expect(listed.body.data[0].name).toBe("Ali Mart");
    expect(listed.body.data[0].branches[0].name).toBeTruthy();
    expect(listed.body.data[0].owner).toBeUndefined();
    expect(listed.body.data[0].settings).toBeUndefined();
    expect(listed.body.data[0].staff).toBeUndefined();
    expect(listed.body.data[1].slug).toBe("bazaar-shop");
    expect(JSON.stringify(listed.body.data)).not.toMatch(/cost|ledger|password/i);

    const searched = await request(server).get("/api/v1/public/shops").query({ q: "bazaar" });
    expect(searched.body.data).toHaveLength(1);
    expect(searched.body.data[0].slug).toBe("bazaar-shop");

    const adminToken = await register(server, "admin.list@example.com");
    await UserModel.updateOne({ email: "admin.list@example.com" }, { $set: { platformRole: "platform_admin" } });
    await request(server)
      .post(`/api/v1/platform/businesses/${shopB.body.data.business.id}/suspend`)
      .set("Authorization", `Bearer ${adminToken}`);

    const afterSuspend = await request(server).get("/api/v1/public/shops");
    expect(afterSuspend.body.data).toHaveLength(1);
    expect(afterSuspend.body.data[0].slug).toBe("ali-mart");
  });

  it("prevents one business owner from reading another business branch", async () => {
    const server = app();
    const tokenA = await register(server, "owner.a@example.com");
    const tokenB = await register(server, "owner.b@example.com");

    const businessA = await request(server)
      .post("/api/v1/businesses")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ name: "Shop A", slug: "shop-a" });
    const businessB = await request(server)
      .post("/api/v1/businesses")
      .set("Authorization", `Bearer ${tokenB}`)
      .send({ name: "Shop B", slug: "shop-b" });

    const foreignBranchId = businessB.body.data.branch.id as string;
    const update = await request(server)
      .patch(`/api/v1/branches/${foreignBranchId}`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ name: "Hijacked Branch" });

    expect(update.status).toBe(404);

    const listA = await request(server).get("/api/v1/branches").set("Authorization", `Bearer ${tokenA}`);
    expect(listA.body.data).toHaveLength(1);
    expect(listA.body.data[0].id).toBe(businessA.body.data.branch.id);
  });

  it("lets a platform admin suspend a business and then blocks owner writes", async () => {
    const server = app();
    const ownerToken = await register(server, "owner.c@example.com");
    const created = await request(server)
      .post("/api/v1/businesses")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "Suspend Me", slug: "suspend-me" });

    const adminToken = await register(server, "admin@example.com");
    await UserModel.updateOne({ email: "admin@example.com" }, { $set: { platformRole: "platform_admin" } });

    const forbidden = await request(server)
      .get("/api/v1/platform/businesses")
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(forbidden.status).toBe(403);

    const list = await request(server)
      .get("/api/v1/platform/businesses")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);

    const suspended = await request(server)
      .post(`/api/v1/platform/businesses/${created.body.data.business.id}/suspend`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(suspended.status).toBe(200);
    expect(suspended.body.data.status).toBe("suspended");

    const write = await request(server)
      .post("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "Second Branch", code: "BR2" });
    expect(write.status).toBe(403);
    expect(write.body.error.code).toBe("BUSINESS_SUSPENDED");

    const stillReadable = await request(server)
      .get("/api/v1/businesses/current")
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(stillReadable.status).toBe(200);
    expect(stillReadable.body.data.status).toBe("suspended");
  });
});
