import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MongoClient } from "mongodb";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = join(root, "data", "mongo");
const port = 27017;
const replicaSet = "rs0";

function findMongoBinary() {
  const cacheDir = join(root, "node_modules", ".cache", "mongodb-memory-server");
  if (existsSync(cacheDir)) {
    const match = readdirSync(cacheDir).find((name) => name.startsWith("mongod") && name.endsWith(".exe"));
    if (match) {
      return join(cacheDir, match);
    }
  }

  return "mongod";
}

async function waitForMongo(uri, attempts = 30) {
  for (let index = 0; index < attempts; index += 1) {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 1000, directConnection: true });
    try {
      await client.connect();
      await client.db("admin").command({ ping: 1 });
      await client.close();
      return;
    } catch {
      await client.close().catch(() => undefined);
      await new Promise((resolveWait) => setTimeout(resolveWait, 500));
    }
  }

  throw new Error("MongoDB did not start in time");
}

async function ensureReplicaSet() {
  const client = new MongoClient(`mongodb://127.0.0.1:${port}/admin`, { directConnection: true });
  await client.connect();
  try {
    const hello = await client.db("admin").command({ hello: 1 });
    if (!hello.setName) {
      await client.db("admin").command({
        replSetInitiate: {
          _id: replicaSet,
          members: [{ _id: 0, host: `127.0.0.1:${port}` }],
        },
      });
    }
  } finally {
    await client.close();
  }

  const replicaClient = new MongoClient(`mongodb://127.0.0.1:${port}/admin?replicaSet=${replicaSet}`);
  await replicaClient.connect();
  try {
    for (let index = 0; index < 30; index += 1) {
      const hello = await replicaClient.db("admin").command({ hello: 1 });
      if (hello.isWritablePrimary || hello.ismaster) {
        return;
      }
      await new Promise((resolveWait) => setTimeout(resolveWait, 500));
    }
    throw new Error("Replica set did not become primary");
  } finally {
    await replicaClient.close();
  }
}

mkdirSync(dataDir, { recursive: true });
const mongod = findMongoBinary();
console.log(`Starting MongoDB replica set with ${mongod}`);

const child = spawn(
  mongod,
  ["--dbpath", dataDir, "--port", String(port), "--bind_ip", "127.0.0.1", "--replSet", replicaSet],
  { stdio: "inherit", windowsHide: true },
);

child.on("exit", (code) => {
  process.exit(code ?? 1);
});

await waitForMongo(`mongodb://127.0.0.1:${port}/admin`);
await ensureReplicaSet();
console.log(`MongoDB replica set ready at mongodb://127.0.0.1:${port}/retail_shop?replicaSet=${replicaSet}`);
