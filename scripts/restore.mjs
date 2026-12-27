import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { restoreDatabase } from "./lib/mongo-backup.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const fromFlag = args.findIndex((arg) => arg === "--from");
const from = fromFlag >= 0 ? args[fromFlag + 1] : undefined;
const replace = args.includes("--replace");

if (!from) {
  console.error("Usage: node scripts/restore.mjs --from backups/<stamp> [--replace]");
  process.exit(1);
}

const uri = process.env.MONGO_URI ?? "mongodb://127.0.0.1:27017/retail_shop?replicaSet=rs0";
const storageDir = resolve(root, process.env.STORAGE_DIR ?? "uploads");
const result = await restoreDatabase(uri, resolve(root, from), { replace, storageDir });
console.log(`Restored ${result.database}`);
console.log(JSON.stringify(result.collections, null, 2));
