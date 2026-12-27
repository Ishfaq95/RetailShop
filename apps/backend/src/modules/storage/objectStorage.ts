export type StoredObject = {
  key: string;
  mime: string;
  size: number;
  checksum: string;
};

export interface ObjectStorage {
  put(key: string, body: Buffer, mime: string): Promise<StoredObject>;
  read(key: string): Promise<Buffer>;
  exists(key: string): Promise<boolean>;
}
