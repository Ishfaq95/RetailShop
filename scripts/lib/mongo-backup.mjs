import { createHash } from "node:crypto";
import { cp, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { EJSON } from "bson";
import { MongoClient } from "mongodb";

export async function dumpDatabase(uri, outputDir, storageDir) {
  const client = new MongoClient(uri);
  await client.connect();
  try {
    const db = client.db();
    const collections = (await db.listCollections().toArray())
      .map((entry) => entry.name)
      .filter((name) => !name.startsWith("system."))
      .sort();

    await mkdir(join(outputDir, "collections"), { recursive: true });
    const counts = {};
    const checksums = {};

    for (const name of collections) {
      const docs = await db.collection(name).find({}).toArray();
      const body = EJSON.stringify(docs, { relaxed: false });
      const file = join(outputDir, "collections", `${name}.json`);
      await writeFile(file, body);
      counts[name] = docs.length;
      checksums[name] = createHash("sha256").update(body).digest("hex");
    }

    let uploadsCopied = false;
    if (storageDir && existsSync(storageDir)) {
      await cp(storageDir, join(outputDir, "uploads"), { recursive: true });
      uploadsCopied = true;
    }

    const manifest = {
      createdAt: new Date().toISOString(),
      database: db.databaseName,
      collections: counts,
      checksums,
      uploadsCopied,
    };
    await writeFile(join(outputDir, "manifest.json"), JSON.stringify(manifest, null, 2));
    return manifest;
  } finally {
    await client.close();
  }
}

export async function restoreDatabase(uri, inputDir, { replace = false, storageDir } = {}) {
  const manifest = JSON.parse(await readFile(join(inputDir, "manifest.json"), "utf8"));
  const client = new MongoClient(uri);
  await client.connect();
  try {
    const db = client.db();
    const existing = await db.listCollections().toArray();
    if (existing.length > 0 && !replace) {
      throw new Error("Target database is not empty. Re-run with --replace to overwrite it.");
    }

    const files = (await readdir(join(inputDir, "collections"))).filter((name) => name.endsWith(".json"));
    const restored = {};
    for (const file of files) {
      const name = file.replace(/\.json$/, "");
      const body = await readFile(join(inputDir, "collections", file), "utf8");
      const expected = manifest.checksums?.[name];
      const actual = createHash("sha256").update(body).digest("hex");
      if (expected && expected !== actual) {
        throw new Error(`Checksum mismatch for collection ${name}`);
      }
      const docs = EJSON.parse(body);
      await db.collection(name).deleteMany({});
      if (docs.length > 0) {
        await db.collection(name).insertMany(docs);
      }
      restored[name] = await db.collection(name).countDocuments();
      if (manifest.collections?.[name] !== undefined && restored[name] !== manifest.collections[name]) {
        throw new Error(`Count mismatch for collection ${name}`);
      }
    }

    if (storageDir && existsSync(join(inputDir, "uploads"))) {
      await cp(join(inputDir, "uploads"), storageDir, { recursive: true });
    }

    return { database: db.databaseName, collections: restored };
  } finally {
    await client.close();
  }
}
