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

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

describe("catalogue, units, and prices", () => {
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

  it("creates units, conversions, products, prices, and hides cost from the public catalogue", async () => {
    const server = app();
    const token = await register(server, "catalog.owner@example.com");
    const shop = await onboard(server, token, "catalog-shop");

    const piece = await request(server)
      .post("/api/v1/units")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Piece", code: "PCS", dimension: "count", precision: 0 });
    const kg = await request(server)
      .post("/api/v1/units")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Kilogram", code: "KG", dimension: "weight", precision: 3 });
    const gram = await request(server)
      .post("/api/v1/units")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Gram", code: "G", dimension: "weight", precision: 0 });
    expect(piece.status).toBe(201);
    expect(kg.status).toBe(201);
    expect(gram.status).toBe(201);

    const badConversion = await request(server)
      .post("/api/v1/units/conversions")
      .set("Authorization", `Bearer ${token}`)
      .send({ fromUnitId: kg.body.data.id, toUnitId: piece.body.data.id, factor: "1000" });
    expect(badConversion.status).toBe(400);

    const conversion = await request(server)
      .post("/api/v1/units/conversions")
      .set("Authorization", `Bearer ${token}`)
      .send({ fromUnitId: kg.body.data.id, toUnitId: gram.body.data.id, factor: "1000" });
    expect(conversion.status).toBe(201);

    const category = await request(server)
      .post("/api/v1/categories")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Grocery" });
    expect(category.status).toBe(201);

    const product = await request(server)
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Basmati Rice",
        categoryId: category.body.data.id,
        baseUnitId: kg.body.data.id,
        saleUnitId: gram.body.data.id,
        variants: [
          {
            sku: "RICE-1KG",
            barcode: "1234567890123",
            defaultPriceMinor: 25000,
            costMinor: 18000,
            lowStockThreshold: "2.5",
          },
        ],
      });
    expect(product.status).toBe(201);
    const variantId = product.body.data.variants[0].id as string;

    const extraVariant = await request(server)
      .post(`/api/v1/products/${product.body.data.id}/variants`)
      .set("Authorization", `Bearer ${token}`)
      .send({ sku: "RICE-5KG", defaultPriceMinor: 110000, costMinor: 85000 });
    expect(extraVariant.status).toBe(201);
    expect(extraVariant.body.data.sku).toBe("RICE-5KG");

    const duplicate = await request(server)
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Duplicate Rice",
        baseUnitId: kg.body.data.id,
        variants: [{ sku: "RICE-1KG", defaultPriceMinor: 26000 }],
      });
    expect(duplicate.status).toBe(409);

    const image = await request(server)
      .post(`/api/v1/products/${product.body.data.id}/images`)
      .set("Authorization", `Bearer ${token}`)
      .attach("image", png, { filename: "rice.png", contentType: "image/png" });
    expect(image.status).toBe(201);

    const staffFile = await request(server)
      .get(image.body.data.url)
      .set("Authorization", `Bearer ${token}`);
    expect(staffFile.status).toBe(200);
    expect(staffFile.headers["content-type"]).toContain("image/png");

    const override = await request(server)
      .post("/api/v1/prices")
      .set("Authorization", `Bearer ${token}`)
      .send({ variantId, branchId: shop.branch.id, priceMinor: 24000 });
    expect(override.status).toBe(200);
    expect(override.body.data.source).toBe("branch");
    expect(override.body.data.priceMinor).toBe(24000);

    const resolved = await request(server)
      .get(`/api/v1/prices/resolve?variantId=${variantId}&branchId=${shop.branch.id}`)
      .set("Authorization", `Bearer ${token}`);
    expect(resolved.body.data.priceMinor).toBe(24000);

    const history = await request(server)
      .get(`/api/v1/prices?variantId=${variantId}`)
      .set("Authorization", `Bearer ${token}`);
    expect(history.body.data.length).toBeGreaterThanOrEqual(2);

    const publicProducts = await request(server).get("/api/v1/public/shops/catalog-shop/products");
    expect(publicProducts.status).toBe(200);
    expect(publicProducts.body.data[0].variants[0].costMinor).toBeUndefined();
    expect(publicProducts.body.data[0].images[0].url).toContain("/api/v1/public/files/");

    const publicFile = await request(server).get(publicProducts.body.data[0].images[0].url);
    expect(publicFile.status).toBe(200);
  });

  it("blocks cashiers from managing the catalogue and isolates another business", async () => {
    const server = app();
    const ownerToken = await register(server, "catalog.owner2@example.com");
    await onboard(server, ownerToken, "secure-shop");

    const kg = await request(server)
      .post("/api/v1/units")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "Kilogram", code: "KG", dimension: "weight", precision: 3 });

    const product = await request(server)
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        name: "Sugar",
        baseUnitId: kg.body.data.id,
        variants: [{ sku: "SUGAR-1", defaultPriceMinor: 15000, costMinor: 9000 }],
      });
    expect(product.status).toBe(201);

    const roles = await request(server).get("/api/v1/roles").set("Authorization", `Bearer ${ownerToken}`);
    const cashier = roles.body.data.find((role: { name: string }) => role.name === "Cashier");
    const invite = await request(server)
      .post("/api/v1/staff")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "Cashier", email: "catalog.cashier@example.com", roleIds: [cashier.id] });
    await request(server).post("/api/v1/staff/accept").send({
      token: invite.body.data.inviteToken,
      password: "Password123",
    });
    const cashierLogin = await request(server).post("/api/v1/auth/login").send({
      email: "catalog.cashier@example.com",
      password: "Password123",
    });
    const cashierToken = cashierLogin.body.data.tokens.accessToken as string;
    const cashierAccess = await request(server).get("/api/v1/access").set("Authorization", `Bearer ${cashierToken}`);
    expect(cashierAccess.body.data.permissions).not.toContain("catalog.read");
    expect(cashierAccess.body.data.permissions).not.toContain("catalog.manage");
    expect(cashierAccess.body.data.permissions).not.toContain("inventory.read");

    const readable = await request(server).get("/api/v1/products").set("Authorization", `Bearer ${cashierToken}`);
    expect(readable.status).toBe(200);

    const denied = await request(server)
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${cashierToken}`)
      .send({
        name: "Nope",
        baseUnitId: kg.body.data.id,
        variants: [{ sku: "NOPE", defaultPriceMinor: 100 }],
      });
    expect(denied.status).toBe(403);

    const otherToken = await register(server, "other.catalog@example.com");
    await onboard(server, otherToken, "other-catalog");
    const otherList = await request(server).get("/api/v1/products").set("Authorization", `Bearer ${otherToken}`);
    expect(otherList.body.data).toEqual([]);

    const stolen = await request(server)
      .get(`/api/v1/products/${product.body.data.id}`)
      .set("Authorization", `Bearer ${otherToken}`);
    expect(stolen.status).toBe(404);
  });

  it("paginates products and searches by name or SKU", async () => {
    const server = app();
    const token = await register(server, "catalog.page@example.com");
    await onboard(server, token, "page-shop");
    const unit = await request(server)
      .post("/api/v1/units")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Piece", code: "PCS", dimension: "count", precision: 0 });

    for (let index = 1; index <= 21; index += 1) {
      const created = await request(server)
        .post("/api/v1/products")
        .set("Authorization", `Bearer ${token}`)
        .send({
          name: `Item ${String(index).padStart(2, "0")}`,
          baseUnitId: unit.body.data.id,
          variants: [{ sku: `SKU-${index}`, defaultPriceMinor: 1000 + index }],
        });
      expect(created.status).toBe(201);
    }

    const firstPage = await request(server)
      .get("/api/v1/products?page=1&limit=20")
      .set("Authorization", `Bearer ${token}`);
    expect(firstPage.status).toBe(200);
    expect(firstPage.body.data).toHaveLength(20);
    expect(firstPage.body.meta.total).toBe(21);
    expect(firstPage.body.meta.page).toBe(1);
    expect(firstPage.body.meta.limit).toBe(20);

    const secondPage = await request(server)
      .get("/api/v1/products?page=2&limit=20")
      .set("Authorization", `Bearer ${token}`);
    expect(secondPage.body.data).toHaveLength(1);

    const byName = await request(server)
      .get("/api/v1/products?q=Item%2003")
      .set("Authorization", `Bearer ${token}`);
    expect(byName.body.data).toHaveLength(1);
    expect(byName.body.data[0].name).toBe("Item 03");

    const bySku = await request(server)
      .get("/api/v1/products?q=SKU-21")
      .set("Authorization", `Bearer ${token}`);
    expect(bySku.body.data).toHaveLength(1);
    expect(bySku.body.data[0].variants[0].sku).toBe("SKU-21");

    const publicPage = await request(server).get("/api/v1/public/shops/page-shop/products?limit=5");
    expect(publicPage.body.data).toHaveLength(5);
    expect(publicPage.body.meta.total).toBe(21);

    const invalid = await request(server)
      .get("/api/v1/products?limit=200")
      .set("Authorization", `Bearer ${token}`);
    expect(invalid.status).toBe(400);
  });
});
