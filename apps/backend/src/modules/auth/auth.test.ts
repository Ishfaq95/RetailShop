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
});

describe("auth foundation", () => {
  let mongoUri = "";

  beforeAll(async () => {
    mongoUri = await startTestMongo();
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

  it("registers, returns the current user, and rejects anonymous access", async () => {
    const server = app();
    const register = await request(server).post("/api/v1/auth/register").send({
      name: "Ayesha Khan",
      email: "ayesha@example.com",
      password: "Password123",
    });

    expect(register.status).toBe(201);
    expect(register.body.data.user.email).toBe("ayesha@example.com");
    expect(register.body.data.tokens.accessToken).toBeTruthy();
    expect(register.body.meta.requestId).toBeTruthy();

    const me = await request(server)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${register.body.data.tokens.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.data.user.name).toBe("Ayesha Khan");
    expect(me.body.data.memberships).toEqual([]);
    expect(me.body.data.customer).toBe(true);

    const anonymous = await request(server).get("/api/v1/auth/me");
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("logs in, rotates refresh tokens, and rejects a reused refresh token", async () => {
    const server = app();
    await request(server).post("/api/v1/auth/register").send({
      name: "Omar Ali",
      phone: "+923001112233",
      password: "Password123",
    });

    const login = await request(server).post("/api/v1/auth/login").send({
      phone: "+923001112233",
      password: "Password123",
    });
    expect(login.status).toBe(200);

    const refresh = await request(server).post("/api/v1/auth/refresh").send({
      refreshToken: login.body.data.tokens.refreshToken,
    });
    expect(refresh.status).toBe(200);
    expect(refresh.body.data.tokens.refreshToken).not.toBe(login.body.data.tokens.refreshToken);

    const reused = await request(server).post("/api/v1/auth/refresh").send({
      refreshToken: login.body.data.tokens.refreshToken,
    });
    expect(reused.status).toBe(401);
  });

  it("rejects invalid registration payloads and duplicate emails", async () => {
    const server = app();
    const invalid = await request(server).post("/api/v1/auth/register").send({
      name: "A",
      password: "short",
    });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe("VALIDATION_ERROR");

    await request(server).post("/api/v1/auth/register").send({
      name: "Sara Ahmed",
      email: "sara@example.com",
      password: "Password123",
    });
    const duplicate = await request(server).post("/api/v1/auth/register").send({
      name: "Sara Ahmed",
      email: "sara@example.com",
      password: "Password123",
    });
    expect(duplicate.status).toBe(409);
  });

  it("resets a password and revokes existing sessions", async () => {
    const server = app();
    const register = await request(server).post("/api/v1/auth/register").send({
      name: "Hassan Raza",
      email: "hassan@example.com",
      password: "Password123",
    });

    const forgot = await request(server).post("/api/v1/auth/password/forgot").send({
      email: "hassan@example.com",
    });
    expect(forgot.status).toBe(200);
    expect(forgot.body.data.resetToken).toBeUndefined();
    expect(forgot.body.data.delivery).toBe("email");

    const mailer = server.locals.mailer as { messages: Array<{ to: string; text: string }> };
    const otp = mailer.messages.at(-1)?.text.match(/\b(\d{6})\b/)?.[1];
    expect(otp).toBeTruthy();
    expect(mailer.messages.at(-1)?.to).toBe("hassan@example.com");

    const reset = await request(server).post("/api/v1/auth/password/reset").send({
      email: "hassan@example.com",
      otp,
      password: "NewPassword123",
    });
    expect(reset.status).toBe(200);

    const oldMe = await request(server)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${register.body.data.tokens.accessToken}`);
    expect(oldMe.status).toBe(401);

    const login = await request(server).post("/api/v1/auth/login").send({
      email: "hassan@example.com",
      password: "NewPassword123",
    });
    expect(login.status).toBe(200);
  });

  it("reports health and readiness", async () => {
    const server = app();
    const health = await request(server).get("/health");
    expect(health.status).toBe(200);
    expect(health.body.data.status).toBe("ok");

    const live = await request(server).get("/health/live");
    expect(live.status).toBe(200);
    expect(live.body.data.status).toBe("ok");

    const ready = await request(server).get("/health/ready");
    expect(ready.status).toBe(200);
    expect(ready.body.data.status).toBe("ready");

    const metrics = await request(server).get("/health/metrics");
    expect(metrics.status).toBe(200);
    expect(metrics.body.data.mongoReady).toBe(true);
    expect(metrics.body.data.uptimeSeconds).toBeGreaterThanOrEqual(0);
  });
});
