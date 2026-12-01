import "server-only";

import { createHash } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { assertValidContentKey } from "@/server/storage/signing";

/**
 * Public image store (DEC-22, AC-20.07, AC-53.08): images are readable by
 * anyone without a signature. Keys are content hashes, so uploading the same
 * file twice yields one object that several articles can share.
 */
export interface MediaStore {
  put(bytes: Uint8Array, contentType: ImageType): Promise<string>;
  read(key: string): Promise<Uint8Array | null>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  urlFor(key: string): string;
  /** The key behind a public URL of this store, or null for any other URL. */
  keyFromUrl(url: string): string | null;
}

export const imageTypes = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
} as const;
export type ImageType = keyof typeof imageTypes;

/** Detects the real type from magic bytes; the browser-declared type is not trusted. */
export function sniffImageType(bytes: Uint8Array): ImageType | null {
  const b = bytes;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "image/webp";
  if (b.length >= 6 && String.fromCharCode(...b.slice(0, 4)) === "GIF8") return "image/gif";
  return null;
}

export const contentTypeForKey = (key: string): ImageType | null => {
  const ext = key.split(".").pop();
  return (Object.entries(imageTypes).find(([, e]) => e === ext)?.[0] as ImageType | undefined) ?? null;
};

/** Content-addressed key: the same bytes always get the same key. */
export function mediaKeyFor(bytes: Uint8Array, contentType: ImageType): string {
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 32);
  return `images/${hash}.${imageTypes[contentType]}`;
}

/** The key behind `url` if it starts with one of `baseUrls`, else null. */
export function keyFromPublicUrl(url: string, baseUrls: string[]): string | null {
  const prefix = baseUrls.map((base) => `${base}/`).find((p) => url?.startsWith(p));
  if (!prefix) return null;
  const key = url.slice(prefix.length).split(/[?#]/)[0];
  try {
    assertValidContentKey(key);
    return key;
  } catch {
    return null;
  }
}

export class LocalMediaStore implements MediaStore {
  private readonly root: string;

  constructor(private readonly options: { dir: string; baseUrl: string }) {
    this.root = path.resolve(options.dir);
  }

  private file(key: string) {
    assertValidContentKey(key);
    const file = path.resolve(this.root, ...key.split("/"));
    if (!file.startsWith(this.root + path.sep)) throw new Error(`Invalid media key: ${key}`);
    return file;
  }

  async put(bytes: Uint8Array, contentType: ImageType): Promise<string> {
    const key = mediaKeyFor(bytes, contentType);
    const file = this.file(key);
    await mkdir(path.dirname(file), { recursive: true });
    if (!(await this.exists(key))) await writeFile(file, bytes);
    return key;
  }

  async read(key: string): Promise<Uint8Array | null> {
    try {
      return await readFile(this.file(key));
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.file(key), { force: true });
  }

  async exists(key: string): Promise<boolean> {
    try {
      return (await stat(this.file(key))).isFile();
    } catch {
      return false;
    }
  }

  urlFor(key: string): string {
    return `${this.options.baseUrl}/${key}`;
  }

  keyFromUrl(url: string): string | null {
    return keyFromPublicUrl(url, [this.options.baseUrl]);
  }
}
