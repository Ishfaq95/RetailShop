import { createServer } from "node:http";
import mongoose from "mongoose";
import request from "supertest";
import { io as ioc, type Socket } from "socket.io-client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp, type AppLocals } from "../../app.js";
import { loadConfig } from "../../config/env.js";
import { createLogger } from "../../config/logger.js";
import { connectDatabase, disconnectDatabase } from "../../db/connect.js";
import { attachRealtime } from "../../realtime.js";
import { startTestMongo, stopTestMongo } from "../../test/mongo.js";
import { OutboxEventModel } from "./notification.models.js";

const env = loadConfig({
  NODE_ENV: "test",
  MONGO_URI: "mongodb://127.0.0.1:27017/placeholder",
  JWT_ACCESS_SECRET: "test-access-secret-value-32chars!",
  LOG_LEVEL: "silent",
  STORAGE_DIR: "tmp/test-uploads",
});

describe("notifications, outbox, and sockets", () => {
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

  function notifications(server: ReturnType<typeof app>) {
    return (server.locals as AppLocals).notifications;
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

  async function submitOrder(
    server: ReturnType<typeof app>,
    customerToken: string,
    businessId: string,
    slug: string,
    branchId: string,
    variantId: string,
  ) {
    await request(server)
      .put(`/api/v1/customer/carts/${businessId}`)
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ branchId, lines: [{ variantId, quantity: "1" }] });
    return request(server)
      .post("/api/v1/customer/orders")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({
        slug,
        branchId,
        fulfilmentType: "pickup",
        paymentIntent: "cod",
      });
  }

  function waitForEvent(socket: Socket, event: string, timeoutMs = 2000) {
    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeoutMs);
      socket.once(event, (payload) => {
        clearTimeout(timer);
        resolve(payload);
      });
    });
  }

  async function connectSocket(port: number, token: string) {
    const socket = ioc(`http://127.0.0.1:${port}`, {
      auth: { token },
      transports: ["websocket"],
      forceNew: true,
    });
    await new Promise<void>((resolve, reject) => {
      socket.on("connect", () => resolve());
      socket.on("connect_error", (error) => reject(error));
    });
    return socket;
  }

  it("writes an outbox row when a customer submits an order and publishes in-app notifications once", async () => {
    const server = app();
    const owner = await register(server, "notify.owner@example.com");
    const shop = await onboard(server, owner.token, "notify-shop");
    const product = await createStockedProduct(server, owner.token, shop.branch.id, "3");
    const customer = await register(server, "notify.customer@example.com");
    const roles = await request(server).get("/api/v1/roles").set("Authorization", `Bearer ${owner.token}`);
    const cashierRole = roles.body.data.find((role: { name: string }) => role.name === "Cashier");
    const invite = await request(server)
      .post("/api/v1/staff")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ name: "Cashier", email: "notify.cashier@example.com", roleIds: [cashierRole.id] });
    await request(server).post("/api/v1/staff/accept").send({
      token: invite.body.data.inviteToken,
      password: "Password123",
    });
    const cashierLogin = await request(server).post("/api/v1/auth/login").send({
      email: "notify.cashier@example.com",
      password: "Password123",
    });

    const order = await submitOrder(server, customer.token, shop.business.id, "notify-shop", shop.branch.id, product.variantId);
    expect(order.status).toBe(201);

    const pending = await OutboxEventModel.find({ businessId: shop.business.id, type: "order.created" });
    expect(pending).toHaveLength(1);
    expect(pending[0]?.status).toBe("pending");

    await notifications(server).publishPending(50);
    await notifications(server).publishPending(50);

    const cashierInbox = await request(server)
      .get("/api/v1/notifications")
      .set("Authorization", `Bearer ${cashierLogin.body.data.tokens.accessToken}`);

    const ownerInbox = await request(server).get("/api/v1/notifications").set("Authorization", `Bearer ${owner.token}`);
    const customerInbox = await request(server)
      .get("/api/v1/notifications")
      .set("Authorization", `Bearer ${customer.token}`);
    expect(ownerInbox.body.data.some((row: { type: string }) => row.type === "order.created")).toBe(true);
    expect(cashierInbox.body.data.some((row: { type: string }) => row.type === "order.created")).toBe(true);
    expect(customerInbox.body.data.filter((row: { type: string }) => row.type === "order.created")).toHaveLength(1);

    const unread = await request(server)
      .get("/api/v1/notifications/unread-count")
      .set("Authorization", `Bearer ${customer.token}`);
    expect(unread.body.data.unread).toBeGreaterThan(0);

    const firstId = customerInbox.body.data[0].id as string;
    const marked = await request(server)
      .post(`/api/v1/notifications/${firstId}/read`)
      .set("Authorization", `Bearer ${customer.token}`)
      .send({});
    expect(marked.status).toBe(200);
    expect(marked.body.data.readAt).toBeTruthy();
  });

  it("keeps the order committed when sandbox push fails and retries the outbox", async () => {
    const server = app();
    const owner = await register(server, "push.owner@example.com");
    const shop = await onboard(server, owner.token, "push-shop");
    const product = await createStockedProduct(server, owner.token, shop.branch.id, "2");
    const customer = await register(server, "push.customer@example.com");
    await request(server)
      .post("/api/v1/devices")
      .set("Authorization", `Bearer ${customer.token}`)
      .send({ token: "fail:device-token", platform: "android" });

    const order = await submitOrder(server, customer.token, shop.business.id, "push-shop", shop.branch.id, product.variantId);
    expect(order.status).toBe(201);

    const published = await notifications(server).publishPending(50);
    expect(published.attempted).toBeGreaterThan(0);

    const stillThere = await request(server)
      .get(`/api/v1/customer/orders/${order.body.data.id}`)
      .set("Authorization", `Bearer ${customer.token}`);
    expect(stillThere.status).toBe(200);

    const failed = await OutboxEventModel.find({ businessId: shop.business.id, status: "failed" });
    expect(failed.length).toBeGreaterThan(0);

    await OutboxEventModel.updateMany({ status: "failed" }, { $set: { availableAt: new Date(0) } });
    await request(server)
      .delete("/api/v1/devices")
      .set("Authorization", `Bearer ${customer.token}`)
      .send({ token: "fail:device-token" });
    await notifications(server).publishPending(50);
    const remainingFailed = await OutboxEventModel.countDocuments({
      businessId: shop.business.id,
      type: "order.created",
      status: "failed",
    });
    expect(remainingFailed).toBe(0);
  });

  it("does not deliver business B events to a business A socket and blocks foreign order rooms", async () => {
    const server = app();
    const logger = createLogger(env);
    const locals = server.locals as AppLocals;
    const httpServer = createServer(server);
    attachRealtime(httpServer, env, logger, locals.authService, locals.businessService, locals.notifications);
    await new Promise<void>((resolve) => httpServer.listen(0, resolve));
    const address = httpServer.address();
    const port = typeof address === "object" && address ? address.port : 0;

    const ownerA = await register(server, "sock.a@example.com");
    const shopA = await onboard(server, ownerA.token, "sock-shop-a");
    await createStockedProduct(server, ownerA.token, shopA.branch.id, "2");

    const ownerB = await register(server, "sock.b@example.com");
    const shopB = await onboard(server, ownerB.token, "sock-shop-b");
    const productB = await createStockedProduct(server, ownerB.token, shopB.branch.id, "2");
    const customerB = await register(server, "sock.customer.b@example.com");
    const customerA = await register(server, "sock.customer.a@example.com");
    await locals.notifications.publishPending(50);

    const socketA = await connectSocket(port, ownerA.token);
    const socketB = await connectSocket(port, ownerB.token);
    const customerSocketA = await connectSocket(port, customerA.token);

    const receivedA: Array<{ businessId?: string }> = [];
    socketA.on("domain.event", (payload) => receivedA.push(payload as { businessId?: string }));

    const orderB = await submitOrder(server, customerB.token, shopB.business.id, "sock-shop-b", shopB.branch.id, productB.variantId);
    expect(orderB.status).toBe(201);

    const joinForeign = await new Promise<{ ok: boolean }>((resolve) => {
      customerSocketA.emit("join", `order:${orderB.body.data.id}`, resolve);
    });
    expect(joinForeign.ok).toBe(false);

    const joinOwnBusiness = await new Promise<{ ok: boolean }>((resolve) => {
      socketA.emit("join", `business:${shopB.business.id}`, resolve);
    });
    expect(joinOwnBusiness.ok).toBe(false);

    const eventB = waitForEvent(socketB, "domain.event");
    await locals.notifications.publishPending(50);
    await eventB;
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(receivedA.filter((event) => event.businessId === shopB.business.id)).toHaveLength(0);
    expect(receivedA.filter((event) => event.businessId === shopA.business.id)).toHaveLength(0);

    socketA.close();
    socketB.close();
    customerSocketA.close();
    await new Promise<void>((resolve, reject) => httpServer.close((error) => (error ? reject(error) : resolve())));
  });
});
