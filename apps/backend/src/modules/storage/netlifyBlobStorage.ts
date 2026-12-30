import { createHash } from "node:crypto";
import { getStore } from "@netlify/blobs";
import type { ObjectStorage, StoredObject } from "./objectStorage.js";

export class NetlifyBlobStorage implements ObjectStorage {
  constructor(private readonly storeName = "uploads") {}

  // Resolved per call because the Netlify access token can change between invocations.
  private store() {
    return getStore({ name: this.storeName, consistency: "strong" });
  }

  async put(key: string, body: Buffer, mime: string): Promise<StoredObject> {
    const checksum = createHash("sha256").update(body).digest("hex");
    await this.store().set(key, new Uint8Array(body).buffer, { metadata: { mime, checksum } });
    return { key, mime, size: body.length, checksum };
  }

  async read(key: string): Promise<Buffer> {
    const data: ArrayBuffer | null = await this.store().get(key, { type: "arrayBuffer" });
    if (!data) throw new Error("Stored file was not found");
    return Buffer.from(data);
  }

  async exists(key: string): Promise<boolean> {
    return (await this.store().getMetadata(key)) !== null;
  }
}
