import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

// Uploaded images go to S3-compatible storage when S3_BUCKET is set (AWS S3, Cloudflare R2,
// DigitalOcean Spaces, MinIO…), otherwise to ./uploads on local disk, served by
// src/app/uploads/[file]/route.ts.

export const UPLOAD_DIR = path.join(process.cwd(), "uploads");
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

let s3: S3Client | undefined;
function s3Client() {
  s3 ??= new S3Client({
    region: process.env.S3_REGION ?? "auto",
    endpoint: process.env.S3_ENDPOINT || undefined,
    forcePathStyle: Boolean(process.env.S3_ENDPOINT),
    credentials:
      process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY
        ? { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY }
        : undefined,
  });
  return s3;
}

export const usingCloudStorage = () => Boolean(process.env.S3_BUCKET && process.env.S3_PUBLIC_URL);

/** Picks the non-empty files from a multi-file input. */
export const filesFrom = (fd: FormData, name: string) =>
  fd.getAll(name).filter((f): f is File => f instanceof File && f.size > 0);

/** Does the file start with the signature ("magic bytes") of the image type it claims to be? */
function hasImageSignature(type: string, b: Uint8Array) {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  switch (type) {
    case "image/jpeg":
      return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    case "image/png":
      return [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v);
    case "image/gif":
      return ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a";
    case "image/webp":
      return ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
    default:
      return false;
  }
}

/**
 * Returns an error message if any file is not an allowed image or is too large.
 * The browser-supplied type is not trusted: the file's first bytes must match it.
 */
export async function checkImages(files: File[]): Promise<string | null> {
  for (const f of files) {
    if (!IMAGE_TYPES[f.type]) return `“${f.name}” is not a JPG, PNG, WebP or GIF image.`;
    if (f.size > MAX_UPLOAD_BYTES) return `“${f.name}” is larger than 5 MB.`;
    const head = new Uint8Array(await f.slice(0, 12).arrayBuffer());
    if (!hasImageSignature(f.type, head)) return `“${f.name}” is not a valid ${IMAGE_TYPES[f.type].toUpperCase()} image.`;
  }
  return null;
}

/** Saves already-checked images and returns their public URLs. */
export async function saveImages(files: File[]): Promise<string[]> {
  if (files.length === 0) return [];
  if (usingCloudStorage()) {
    const base = process.env.S3_PUBLIC_URL!.replace(/\/$/, "");
    return Promise.all(
      files.map(async (f) => {
        const key = `uploads/${randomUUID()}.${IMAGE_TYPES[f.type]}`;
        await s3Client().send(
          new PutObjectCommand({
            Bucket: process.env.S3_BUCKET,
            Key: key,
            Body: Buffer.from(await f.arrayBuffer()),
            ContentType: f.type,
            CacheControl: "public, max-age=31536000, immutable",
          }),
        );
        return `${base}/${key}`;
      }),
    );
  }
  await mkdir(UPLOAD_DIR, { recursive: true });
  return Promise.all(
    files.map(async (f) => {
      const name = `${randomUUID()}.${IMAGE_TYPES[f.type]}`;
      await writeFile(path.join(UPLOAD_DIR, name), Buffer.from(await f.arrayBuffer()));
      return `/uploads/${name}`;
    }),
  );
}
