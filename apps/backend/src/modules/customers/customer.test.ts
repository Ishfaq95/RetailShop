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

describe("customers, receivables, and wallets", () => {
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
    return {
      token: response.body.data.tokens.accessToken as string,
      userId: response.body.data.user.id as string,
    };
  }

  async function onboard(server: ReturnType<typeof app>, token: string, slug: string) {
    await request(server).post("/api/v1/businesses").set("Authorization", `Bearer ${token}`).send({ name: slug, slug });
  }

  it("keeps wallet advances and unpaid credit as separate balances", async () => {
    const server = app();
    const owner = await register(server, "wallet.owner@example.com");
    await onboard(server, owner.token, "wallet-shop");

    const customer = await request(server)
      .post("/api/v1/customers")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ name: "Ali Customer", phone: "03001112233", openingReceivableMinor: 5000 });
    expect(customer.status).toBe(201);
    expect(customer.body.data.receivableMinor).toBe(5000);
    expect(customer.body.data.walletMinor).toBe(0);
    expect(customer.body.data.netBalanceMinor).toBeUndefined();

    const topup = await request(server)
      .post("/api/v1/wallets/topups")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ customerId: customer.body.data.id, amountMinor: 3000, method: "cash" });
    expect(topup.status).toBe(201);
    expect(topup.body.data.walletMinor).toBe(3000);
    expect(topup.body.data.receivableMinor).toBe(5000);

    const paid = await request(server)
      .post(`/api/v1/customers/${customer.body.data.id}/payments`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amountMinor: 2000, method: "cash" });
    expect(paid.status).toBe(201);
    expect(paid.body.data.receivableMinor).toBe(3000);
    expect(paid.body.data.walletMinor).toBe(3000);

    const spent = await request(server)
      .post("/api/v1/wallets/spends")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ customerId: customer.body.data.id, amountMinor: 1000 });
    expect(spent.status).toBe(201);
    expect(spent.body.data.walletMinor).toBe(2000);
    expect(spent.body.data.receivableMinor).toBe(3000);

    const overspend = await request(server)
      .post("/api/v1/wallets/spends")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ customerId: customer.body.data.id, amountMinor: 5000 });
    expect(overspend.status).toBe(409);

    const overpay = await request(server)
      .post(`/api/v1/customers/${customer.body.data.id}/payments`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ amountMinor: 9000, method: "bank" });
    expect(overpay.status).toBe(409);

    const statement = await request(server)
      .get(`/api/v1/customers/${customer.body.data.id}/statement`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(statement.body.data.receivableMinor).toBe(3000);
    expect(statement.body.data.entries.map((entry: { type: string }) => entry.type)).toEqual(["opening", "payment"]);

    const wallet = await request(server)
      .get(`/api/v1/customers/${customer.body.data.id}/wallet`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(wallet.body.data.walletMinor).toBe(2000);
    expect(wallet.body.data.entries.map((entry: { type: string }) => entry.type)).toEqual(["top_up", "spend"]);
  });

  it("keeps the same person's wallets separate across businesses", async () => {
    const server = app();
    const person = await register(server, "shared.person@example.com");
    const first = await register(server, "first.owner@example.com");
    const second = await register(server, "second.owner@example.com");
    await onboard(server, first.token, "first-wallet");
    await onboard(server, second.token, "second-wallet");

    const firstCustomer = await request(server)
      .post("/api/v1/customers")
      .set("Authorization", `Bearer ${first.token}`)
      .send({ name: "Shared Person", userId: person.userId });
    const secondCustomer = await request(server)
      .post("/api/v1/customers")
      .set("Authorization", `Bearer ${second.token}`)
      .send({ name: "Shared Person", userId: person.userId });
    expect(firstCustomer.status).toBe(201);
    expect(secondCustomer.status).toBe(201);

    await request(server)
      .post("/api/v1/wallets/topups")
      .set("Authorization", `Bearer ${first.token}`)
      .send({ customerId: firstCustomer.body.data.id, amountMinor: 4000, method: "cash" });

    const firstWallet = await request(server)
      .get(`/api/v1/customers/${firstCustomer.body.data.id}/wallet`)
      .set("Authorization", `Bearer ${first.token}`);
    const secondWallet = await request(server)
      .get(`/api/v1/customers/${secondCustomer.body.data.id}/wallet`)
      .set("Authorization", `Bearer ${second.token}`);
    expect(firstWallet.body.data.walletMinor).toBe(4000);
    expect(secondWallet.body.data.walletMinor).toBe(0);

    const stolen = await request(server)
      .get(`/api/v1/customers/${firstCustomer.body.data.id}`)
      .set("Authorization", `Bearer ${second.token}`);
    expect(stolen.status).toBe(404);
  });

  it("lets a signed-in customer read only their own shop wallet", async () => {
    const server = app();
    const owner = await register(server, "wallet.customer.owner@example.com");
    await onboard(server, owner.token, "wallet-customer-shop");
    const current = await request(server).get("/api/v1/businesses/current").set("Authorization", `Bearer ${owner.token}`);
    const customer = await register(server, "wallet.customer@example.com");
    const other = await register(server, "wallet.other.customer@example.com");
    const account = await request(server)
      .get(`/api/v1/customer/businesses/${current.body.data.id}/account`)
      .set("Authorization", `Bearer ${customer.token}`);
    expect(account.status).toBe(200);
    const topup = await request(server)
      .post("/api/v1/wallets/topups")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ customerId: account.body.data.id, amountMinor: 2500, method: "cash" });
    expect(topup.status).toBe(201);

    const mine = await request(server).get("/api/v1/customer/accounts").set("Authorization", `Bearer ${customer.token}`);
    expect(mine.status).toBe(200);
    expect(mine.body.data).toHaveLength(1);
    expect(mine.body.data[0].walletMinor).toBe(2500);
    expect(mine.body.data[0].slug).toBe("wallet-customer-shop");

    const theirs = await request(server).get("/api/v1/customer/accounts").set("Authorization", `Bearer ${other.token}`);
    expect(theirs.status).toBe(200);
    expect(theirs.body.data).toHaveLength(0);
  });

  it("lets a cashier add a customer, record a payment, and top up a wallet", async () => {
    const server = app();
    const owner = await register(server, "customer.owner@example.com");
    await onboard(server, owner.token, "customer-shop");
    const customer = await request(server)
      .post("/api/v1/customers")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ name: "Walk In", openingReceivableMinor: 2000 });

    const roles = await request(server).get("/api/v1/roles").set("Authorization", `Bearer ${owner.token}`);
    const cashier = roles.body.data.find((role: { name: string }) => role.name === "Cashier");
    const invite = await request(server)
      .post("/api/v1/staff")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ name: "Cashier", email: "customer.cashier@example.com", roleIds: [cashier.id] });
    await request(server).post("/api/v1/staff/accept").send({
      token: invite.body.data.inviteToken,
      password: "Password123",
    });
    const login = await request(server).post("/api/v1/auth/login").send({
      email: "customer.cashier@example.com",
      password: "Password123",
    });
    const cashierToken = login.body.data.tokens.accessToken as string;

    const listed = await request(server).get("/api/v1/customers").set("Authorization", `Bearer ${cashierToken}`);
    expect(listed.status).toBe(200);

    const created = await request(server)
      .post("/api/v1/customers")
      .set("Authorization", `Bearer ${cashierToken}`)
      .send({ name: "Counter Customer", phone: "03001234567" });
    expect(created.status).toBe(201);

    const paid = await request(server)
      .post(`/api/v1/customers/${customer.body.data.id}/payments`)
      .set("Authorization", `Bearer ${cashierToken}`)
      .send({ amountMinor: 500, method: "cash" });
    expect(paid.status).toBe(201);
    expect(paid.body.data.receivableMinor).toBe(1500);

    const topup = await request(server)
      .post("/api/v1/wallets/topups")
      .set("Authorization", `Bearer ${cashierToken}`)
      .send({ customerId: customer.body.data.id, amountMinor: 1000, method: "cash" });
    expect(topup.status).toBe(201);
    expect(topup.body.data.walletMinor).toBe(1000);

    const wallet = await request(server)
      .get(`/api/v1/customers/${customer.body.data.id}/wallet`)
      .set("Authorization", `Bearer ${cashierToken}`);
    expect(wallet.status).toBe(200);
    expect(wallet.body.data.walletMinor).toBe(1000);

    const adjustDenied = await request(server)
      .post("/api/v1/wallets/adjustments")
      .set("Authorization", `Bearer ${cashierToken}`)
      .send({ customerId: customer.body.data.id, direction: "decrease", amountMinor: 100, reason: "Cashier adjust" });
    expect(adjustDenied.status).toBe(403);
  });
});
