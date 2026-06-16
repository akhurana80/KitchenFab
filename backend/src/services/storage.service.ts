import { randomUUID } from "crypto";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import sharp from "sharp";
import { config } from "../config";
import { query } from "../db";

const PROVIDER = "cloudflare-r2";

let cachedClient: S3Client | null = null;

function r2Configured(): boolean {
  const { accountId, accessKeyId, secretAccessKey } = config.r2;
  return Boolean(accountId && accessKeyId && secretAccessKey);
}

function getClient(): S3Client {
  if (cachedClient) return cachedClient;
  cachedClient = new S3Client({
    region: "auto",
    endpoint: `https://${config.r2.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: config.r2.accessKeyId,
      secretAccessKey: config.r2.secretAccessKey
    }
  });
  return cachedClient;
}

function stripDataUrl(data: string): Buffer {
  // Accepts both raw base64 and "data:<mime>;base64,<...>" data URLs.
  const comma = data.indexOf(",");
  const base64 = data.startsWith("data:") && comma !== -1 ? data.slice(comma + 1) : data;
  return Buffer.from(base64, "base64");
}

/**
 * Compress images to web-sized WebP. Non-images pass through untouched.
 * Falls back to the original buffer if sharp can't decode it.
 */
async function compressIfImage(buffer: Buffer, contentType: string) {
  if (!contentType.startsWith("image/")) {
    return { buffer, contentType, ext: "" };
  }
  try {
    const out = await sharp(buffer)
      .rotate() // honour EXIF orientation
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
    return { buffer: out, contentType: "image/webp", ext: "webp" };
  } catch {
    return { buffer, contentType, ext: "" };
  }
}

/**
 * Upload an asset to Cloudflare R2 and record it in file_assets.
 * Drop-in replacement for the legacy Azure Blob uploader — same return shape.
 */
export async function uploadAsset(input: {
  ownerId: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  metadata?: Record<string, unknown>;
  data?: string;
}) {
  const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, "-");
  let key = `${input.ownerId}/${randomUUID()}-${safeName}`;
  let storedContentType = input.contentType;
  let storedSize = input.sizeBytes;

  if (input.data) {
    if (!r2Configured()) {
      throw new Error("Cloudflare R2 storage is not configured (set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY).");
    }
    if (!config.r2.publicBaseUrl) {
      throw new Error("R2_PUBLIC_BASE_URL is not set — uploaded files would have no reachable URL.");
    }

    const raw = stripDataUrl(input.data);
    const { buffer, contentType, ext } = await compressIfImage(raw, input.contentType);
    if (ext) {
      key = key.replace(/\.[^.]+$/, "") + "." + ext;
    }
    storedContentType = contentType;
    storedSize = buffer.length;

    await getClient().send(new PutObjectCommand({
      Bucket: config.r2.bucket,
      Key: key,
      Body: buffer,
      ContentType: contentType,
      CacheControl: "public, max-age=31536000, immutable"
    }));
  }

  const url = `${config.r2.publicBaseUrl}/${key}`;

  const result = await query(
    `insert into file_assets (owner_id, provider, container_name, blob_name, content_type, size_bytes, url, metadata)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     returning *`,
    [input.ownerId, PROVIDER, config.r2.bucket, key, storedContentType, storedSize, url, input.metadata ?? {}]
  );

  return {
    ...result.rows[0],
    uploadMode: input.data ? "r2-uploaded" : "r2-metadata-only",
    note: input.data
      ? "Asset uploaded to Cloudflare R2."
      : "No data provided — metadata recorded only."
  };
}
