import { mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { dumpDatabase } from "./lib/mongo-backup.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const uri = process.env.MONGO_URI ?? "mongodb://127.0.0.1:27017/retail_shop?replicaSet=rs0";
const storageDir = resolve(root, process.env.STORAGE_DIR ?? "uploads");
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const outputDir = resolve(root, "backups", stamp);

await mkdir(outputDir, { recursive: true });
const manifest = await dumpDatabase(uri, outputDir, storageDir);
console.log(`Backup written to ${outputDir}`);
console.log(JSON.stringify(manifest.collections, null, 2));
