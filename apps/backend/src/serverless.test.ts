import type { Options } from "express-rate-limit";
import mongoose from "mongoose";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadConfig, type Env } from "./config/env.js";
import { createLogger } from "./config/logger.js";
import { connectDatabaseCached, disconnectDatabase } from "./db/connect.js";
import { MongoRateLimitStore, RateLimitModel } from "./middleware/mongoRateLimitStore.js";
import { StockReservationModel } from "./modules/inventory/inventory.models.js";
import { NotificationModel } from "./modules/notifications/notification.models.js";
import { CustomerOrderModel } from "./modules/orders/order.models.js";
import type { ObjectStorage } from "./modules/storage/objectStorage.js";
import { createServerlessHandlers, loadServerlessConfig } from "./serverless.js";
import { startTestMongo, stopTestMongo } from "./test/mongo.js";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

function memoryStorage(): ObjectStorage {
  const files = new Map<string, Buffer>();
  return {
    async put(key, body, mime) {
      files.set(key, body);
      return { key, mime, size: body.length, checksum: "test" };
    },
    async read(key) {
      return files.get(key)!;
    },
    async exists(key) {
      return files.has(key);
    },
  };
}

describe("serverless config", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("forces production mode and uses the site URL", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("MONGO_URI", "mongodb://127.0.0.1:27017/placeholder");
    vi.stubEnv("JWT_ACCESS_SECRET", "test-access-secret-value-32chars!");
    vi.stubEnv("PAYMENT_WEBHOOK_SECRET", "test-webhook-secret-value");
    vi.stubEnv("CORS_ORIGIN", "");
    vi.stubEnv("PUBLIC_API_ORIGIN", "");
    vi.stubEnv("URL", "https://shop.example.com");
    const env = loadServerlessConfig();
    expect(env.NODE_ENV).toBe("production");
    expect(env.CORS_ORIGIN).toBe("https://shop.example.com");
    expect(env.PUBLIC_API_ORIGIN).toBe("https://shop.example.com");
  });
});

describe("serverless handlers", () => {
  let env: Env;
  let handlers: ReturnType<typeof createServerlessHandlers>;
  let pending: Promise<unknown>[];

  beforeAll(async () => {
    env = loadConfig({
      NODE_ENV: "test",
      MONGO_URI: await startTestMongo(),
      JWT_ACCESS_SECRET: "test-access-secret-value-32chars!",
      LOG_LEVEL: "silent",
      AUTH_RATE_LIMIT_MAX: "20",
      CORS_ORIGIN: "https://shop.example.com",
    });
  });

  afterAll(async () => {
    await disconnectDatabase();
    await stopTestMongo();
  });

  beforeEach(async () => {
    pending = [];
    handlers = createServerlessHandlers({ env, storage: memoryStorage() });
    await connectDatabaseCached(env.MONGO_URI, createLogger(env));
    await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
  });

  async function call(method: string, path: string, options: { token?: string; body?: unknown; ip?: string; headers?: Record<string, string> } = {}) {
    const headers: Record<string, string> = { ...options.headers };
    if (options.token) headers.authorization = `Bearer ${options.token}`;
    const isForm = options.body instanceof FormData;
    if (options.body !== undefined && !isForm) headers["content-type"] = "application/json";
    const request = new Request(`https://shop.example.com${path}`, {
      method,
      headers,
      ...(options.body === undefined ? {} : { body: isForm ? (options.body as FormData) : JSON.stringify(options.body) }),
    });
    const context = {
      ip: options.ip ?? "203.0.113.1",
      requestId: "test-request",
      waitUntil: (promise: Promise<unknown>) => pending.push(promise),
    } as unknown as Parameters<typeof handlers.handle>[1];
    const response = await handlers.handle(request, context);
    await Promise.all(pending);
    return response;
  }

  async function data(method: string, path: string, token?: string, body?: unknown) {
    const response = await call(method, path, { ...(token ? { token } : {}), ...(body === undefined ? {} : { body }) });
    const json = (await response.json()) as { data: any };
    expect(response.status, JSON.stringify(json)).toBeLessThan(300);
    return json.data;
  }

  async function register(email: string) {
    return (await data("POST", "/api/v1/auth/register", undefined, { name: "Test User", email, password: "Password123" }))
      .tokens.accessToken as string;
  }

  async function shopWithProduct() {
    const owner = await register("owner@example.com");
    const shop = await data("POST", "/api/v1/businesses", owner, { name: "Serverless Shop", slug: "serverless-shop" });
    const unit = await data("POST", "/api/v1/units", owner, { name: "Piece", code: "PCS", dimension: "count", precision: 0 });
    const product = await data("POST", "/api/v1/products", owner, {
      name: "Tea & Rice 50%",
      baseUnitId: unit.id,
      variants: [{ sku: "TEA-1", defaultPriceMinor: 18000, costMinor: 12000 }],
    });
    const variantId = product.variants[0].id as string;
    await data("POST", "/api/v1/inventory/adjustments", owner, {
      branchId: shop.branch.id,
      variantId,
      quantity: "2",
      direction: "increase",
      type: "opening",
      unitCostMinor: 12000,
    });
    return { owner, shop, product, variantId };
  }

  it("serves health, errors, CORS, and conditional requests", async () => {
    const ready = await call("GET", "/health/ready", { headers: { origin: "https://shop.example.com", "x-request-id": "fixed" } });
    expect(ready.status).toBe(200);
    expect(ready.headers.get("access-control-allow-origin")).toBe("https://shop.example.com");
    const etag = ready.headers.get("etag")!;
    expect((await call("GET", "/health/ready", { headers: { "if-none-match": etag, "x-request-id": "fixed" } })).status).toBe(304);
    expect((await call("GET", "/api/v1/missing")).status).toBe(404);
    expect((await call("GET", "/pay/result?status=paid")).headers.get("content-type")).toContain("text/html");
  });

  it("returns 503 when the API cannot start", async () => {
    vi.stubEnv("URL", "");
    vi.stubEnv("CORS_ORIGIN", "");
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    handlers = createServerlessHandlers();
    expect((await call("GET", "/health/ready")).status).toBe(503);
    spy.mockRestore();
    vi.unstubAllEnvs();
  });

  it("round-trips uploads and encoded query strings", async () => {
    const { owner, product } = await shopWithProduct();
    const form = new FormData();
    form.append("image", new Blob([new Uint8Array(png)], { type: "image/png" }), "tea.png");
    const image = await data("POST", `/api/v1/products/${product.id}/images`, owner, form);
    const file = await call("GET", image.url, { token: owner });
    expect(file.status).toBe(200);
    expect(Buffer.from(await file.arrayBuffer()).equals(png)).toBe(true);

    const found = await data("GET", `/api/v1/products?search=${encodeURIComponent("Tea & Rice")}`, owner);
    expect(found).toHaveLength(1);
  });

  it("publishes notifications after writes and expires orders in maintenance", async () => {
    const { shop, variantId } = await shopWithProduct();
    const customer = await register("customer@example.com");
    const order = await data("POST", "/api/v1/customer/orders", customer, {
      slug: "serverless-shop",
      branchId: shop.branch.id,
      fulfilmentType: "pickup",
      paymentIntent: "cod",
      lines: [{ variantId, quantity: "1" }],
    });
    expect(await NotificationModel.countDocuments({ channel: "in_app" })).toBeGreaterThan(0);

    const past = new Date(Date.now() - 1000);
    await StockReservationModel.updateMany({}, { $set: { expiresAt: past } });
    await CustomerOrderModel.updateMany({}, { $set: { expiresAt: past } });
    expect(await handlers.maintenance()).toMatchObject({ reservations: 1, orders: 1 });
    expect((await CustomerOrderModel.findById(order.id))?.status).toBe("expired");
  });

  it("shares the auth rate limit across instances per client IP", async () => {
    const limited = { ...env, AUTH_RATE_LIMIT_MAX: 2 };
    const body = { email: "nobody@example.com", password: "Password123" };
    handlers = createServerlessHandlers({ env: limited, storage: memoryStorage() });
    expect((await call("POST", "/api/v1/auth/login", { body })).status).toBe(401);
    expect((await call("POST", "/api/v1/auth/login", { body })).status).toBe(401);
    handlers = createServerlessHandlers({ env: limited, storage: memoryStorage() });
    expect((await call("POST", "/api/v1/auth/login", { body, headers: { "x-forwarded-for": "198.51.100.9" } })).status).toBe(429);
    expect((await call("POST", "/api/v1/auth/login", { body, ip: "203.0.113.2" })).status).toBe(401);

    const store = new MongoRateLimitStore("test");
    store.init({ windowMs: 60_000 } as Options);
    await store.increment("a");
    await RateLimitModel.updateMany({}, { $set: { resetAt: new Date(Date.now() - 1) } });
    expect((await store.increment("a")).totalHits).toBe(1);
  });
});
