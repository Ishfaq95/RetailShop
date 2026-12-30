import mongoose from "mongoose";
import type { Logger } from "../config/logger.js";
import { ProductVariantModel } from "../modules/catalog/catalog.models.js";

let cachedConnection: Promise<void> | null = null;

export async function connectDatabase(uri: string, logger: Logger, options: mongoose.ConnectOptions = {}) {
  mongoose.set("strictQuery", true);
  await mongoose.connect(uri, options);

  const admin = mongoose.connection.db?.admin();
  if (!admin) {
    throw new Error("MongoDB connection is not ready");
  }

  const hello = await admin.command({ hello: 1 });
  const isReplicaSet = Boolean(hello.setName) || hello.msg === "isdbgrid";
  if (!isReplicaSet) {
    await mongoose.disconnect();
    throw new Error(
      "MongoDB must run as a replica set or sharded cluster so transactions are available",
    );
  }

  await ensureCatalogIndexes();
  logger.info({ replicaSet: hello.setName ?? "sharded" }, "Connected to MongoDB");
}

// Reuses one small connection pool across serverless invocations in the same instance.
export function connectDatabaseCached(uri: string, logger: Logger) {
  cachedConnection ??= (async () => {
    try {
      await connectDatabase(uri, logger, { maxPoolSize: 5, serverSelectionTimeoutMS: 10_000 });
      // Collections and unique indexes must exist before the first transactions on an empty database.
      await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
    } catch (error) {
      cachedConnection = null;
      await mongoose.disconnect().catch(() => undefined);
      throw error;
    }
  })();
  return cachedConnection;
}

async function ensureCatalogIndexes() {
  const collection = ProductVariantModel.collection;
  const indexes = await collection.indexes().catch(() => []);
  const barcodeIndex = indexes.find((index) => index.name === "businessId_1_barcode_1");
  if (barcodeIndex && !barcodeIndex.partialFilterExpression) {
    await collection.dropIndex("businessId_1_barcode_1");
  }
  await ProductVariantModel.syncIndexes();
}

export async function disconnectDatabase() {
  cachedConnection = null;
  await mongoose.disconnect();
}

export async function withTransaction<T>(work: (session: mongoose.ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result as T;
  } finally {
    await session.endSession();
  }
}
