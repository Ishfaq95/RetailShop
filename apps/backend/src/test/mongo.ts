import { MongoMemoryReplSet } from "mongodb-memory-server";

let replSet: MongoMemoryReplSet | undefined;

export async function startTestMongo() {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger" },
  });
  return replSet.getUri("retail_shop_test");
}

export async function stopTestMongo() {
  if (replSet) {
    await replSet.stop();
    replSet = undefined;
  }
}
