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

describe("staff roles and authorization", () => {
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
    return response.body.data as {
      business: { id: string };
      branch: { id: string };
    };
  }

  it("creates default roles and lets an owner invite a cashier who cannot manage branches", async () => {
    const server = app();
    const ownerToken = await register(server, "owner@example.com");
    await onboard(server, ownerToken, "staff-shop");

    const roles = await request(server).get("/api/v1/roles").set("Authorization", `Bearer ${ownerToken}`);
    expect(roles.status).toBe(200);
    const cashier = roles.body.data.find((role: { name: string }) => role.name === "Cashier");
    expect(cashier).toBeTruthy();

    const invite = await request(server)
      .post("/api/v1/staff")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        name: "Cashier One",
        email: "cashier@example.com",
        roleIds: [cashier.id],
      });
    expect(invite.status).toBe(201);
    expect(invite.body.data.inviteToken).toBeTruthy();

    const accepted = await request(server).post("/api/v1/staff/accept").send({
      token: invite.body.data.inviteToken,
      password: "Password123",
    });
    expect(accepted.status).toBe(200);

    const cashierLogin = await request(server).post("/api/v1/auth/login").send({
      email: "cashier@example.com",
      password: "Password123",
    });
    const cashierToken = cashierLogin.body.data.tokens.accessToken as string;

    const denied = await request(server)
      .post("/api/v1/branches")
      .set("Authorization", `Bearer ${cashierToken}`)
      .send({ name: "Nope", code: "NOPE" });
    expect(denied.status).toBe(403);

    const staffList = await request(server).get("/api/v1/staff").set("Authorization", `Bearer ${cashierToken}`);
    expect(staffList.status).toBe(403);
  });

  it("lets an owner create a cashier with a password so the cashier can sign in", async () => {
    const server = app();
    const ownerToken = await register(server, "owner.password@example.com");
    await onboard(server, ownerToken, "password-shop");
    const roles = await request(server).get("/api/v1/roles").set("Authorization", `Bearer ${ownerToken}`);
    const cashier = roles.body.data.find((role: { name: string }) => role.name === "Cashier");

    const created = await request(server)
      .post("/api/v1/staff")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        name: "Cashier Two",
        email: "cashier.password@example.com",
        roleIds: [cashier.id],
        password: "Password123",
      });
    expect(created.status).toBe(201);
    expect(created.body.data.status).toBe("active");

    const cashierLogin = await request(server).post("/api/v1/auth/login").send({
      email: "cashier.password@example.com",
      password: "Password123",
    });
    expect(cashierLogin.status).toBe(200);

    const invited = await request(server)
      .post("/api/v1/staff")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        name: "Cashier Three",
        email: "cashier.invited@example.com",
        roleIds: [cashier.id],
      });
    expect(invited.body.data.status).toBe("invited");

    const activated = await request(server)
      .patch(`/api/v1/staff/${invited.body.data.membershipId}`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ password: "Password123" });
    expect(activated.status).toBe(200);
    expect(activated.body.data.status).toBe("active");

    const invitedLogin = await request(server).post("/api/v1/auth/login").send({
      email: "cashier.invited@example.com",
      password: "Password123",
    });
    expect(invitedLogin.status).toBe(200);
  });

  it("blocks a branch-limited manager from updating another branch and rejects foreign roles", async () => {
    const server = app();
    const ownerToken = await register(server, "owner2@example.com");
    const shop = await onboard(server, ownerToken, "branch-shop");

    const second = await request(server)
      .post("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "Second", code: "BR2" });

    const roles = await request(server).get("/api/v1/roles").set("Authorization", `Bearer ${ownerToken}`);
    const manager = roles.body.data.find((role: { name: string }) => role.name === "Manager");

    const invite = await request(server)
      .post("/api/v1/staff")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        name: "Branch Manager",
        email: "manager@example.com",
        roleIds: [manager.id],
        branchIds: [shop.branch.id],
      });

    await request(server).post("/api/v1/staff/accept").send({
      token: invite.body.data.inviteToken,
      password: "Password123",
    });

    const managerLogin = await request(server).post("/api/v1/auth/login").send({
      email: "manager@example.com",
      password: "Password123",
    });
    const managerToken = managerLogin.body.data.tokens.accessToken as string;

    const ownBranch = await request(server)
      .patch(`/api/v1/branches/${shop.branch.id}`)
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ name: "Main Updated" });
    expect(ownBranch.status).toBe(200);

    const otherBranch = await request(server)
      .patch(`/api/v1/branches/${second.body.data.id}`)
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ name: "Should Fail" });
    expect(otherBranch.status).toBe(403);
    expect(otherBranch.body.error.code).toBe("BRANCH_FORBIDDEN");

    const otherOwner = await register(server, "other-owner@example.com");
    await onboard(server, otherOwner, "other-shop");
    const otherRoles = await request(server).get("/api/v1/roles").set("Authorization", `Bearer ${otherOwner}`);
    const foreignRoleId = otherRoles.body.data[0].id as string;

    const foreignInvite = await request(server)
      .post("/api/v1/staff")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        name: "Bad Role",
        email: "badrole@example.com",
        roleIds: [foreignRoleId],
      });
    expect(foreignInvite.status).toBe(400);
  });
});
