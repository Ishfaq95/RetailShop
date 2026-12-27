import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ObjectStorage, StoredObject } from "./objectStorage.js";

export class LocalDiskStorage implements ObjectStorage {
  constructor(private readonly rootDir: string) {}

  async put(key: string, body: Buffer, mime: string): Promise<StoredObject> {
    const absolute = this.resolve(key);
    await mkdir(path.dirname(absolute), { recursive: true });
    await writeFile(absolute, body);
    return {
      key,
      mime,
      size: body.length,
      checksum: createHash("sha256").update(body).digest("hex"),
    };
  }

  async read(key: string): Promise<Buffer> {
    return readFile(this.resolve(key));
  }

  async exists(key: string): Promise<boolean> {
    try {
      await stat(this.resolve(key));
      return true;
    } catch {
      return false;
    }
  }

  private resolve(key: string) {
    const absolute = path.resolve(this.rootDir, key);
    const root = path.resolve(this.rootDir);
    if (!absolute.startsWith(root)) {
      throw new Error("Invalid storage key");
    }
    return absolute;
  }
}
