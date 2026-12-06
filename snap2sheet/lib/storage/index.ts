import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { getServerConfig } from "../config";

/** Swap LocalFsStore for an R2/S3 implementation at deploy; nothing else changes. */
export interface ImageStore {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
}

const KEY_RE = /^[a-f0-9-]{36}\.jpg$/;

export class LocalFsStore implements ImageStore {
  constructor(private dir: string) {}

  private file(key: string) {
    // Keys are server-generated UUIDs; refuse anything else so a key can never escape the directory.
    if (!KEY_RE.test(key)) throw new Error("Invalid image key");
    return path.join(this.dir, key);
  }

  async put(key: string, data: Buffer) {
    await mkdir(this.dir, { recursive: true });
    await writeFile(this.file(key), data);
  }

  async get(key: string) {
    try {
      return await readFile(this.file(key));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  }

  async delete(key: string) {
    await rm(this.file(key), { force: true });
  }
}

let cached: ImageStore | undefined;
export function getImageStore(): ImageStore {
  cached ??= new LocalFsStore(path.resolve(getServerConfig().IMAGE_DIR));
  return cached;
}

export const newImageKey = () => `${crypto.randomUUID()}.jpg`;
