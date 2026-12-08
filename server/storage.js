import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

const uploadsDir = path.resolve(process.cwd(), "uploads");
const publicBase = (process.env.PUBLIC_APP_URL || process.env.APP_URL || "http://localhost:3001").replace(
  /\/$/,
  "",
);

function hasS3Config() {
  return Boolean(
    process.env.AWS_ACCESS_KEY_ID &&
      process.env.AWS_SECRET_ACCESS_KEY &&
      process.env.AWS_ENDPOINT_URL_S3 &&
      process.env.S3_BUCKET,
  );
}

function s3Client() {
  return new S3Client({
    region: process.env.AWS_REGION || "us-east-2",
    endpoint: process.env.AWS_ENDPOINT_URL_S3,
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
    forcePathStyle: true,
  });
}

function safeFileName(name = "arquivo") {
  return String(name).replace(/[^\w.\-]+/g, "_");
}

/**
 * @param {{ buffer: Buffer, originalname?: string, mimetype?: string }} file
 * @returns {Promise<{ file_url: string, key: string, driver: string }>}
 */
export async function uploadFile(file) {
  if (!file?.buffer?.length) {
    throw Object.assign(new Error("Arquivo vazio"), { status: 400 });
  }

  const key = `${Date.now()}-${randomUUID()}-${safeFileName(file.originalname)}`;
  const contentType = file.mimetype || "application/octet-stream";

  if (hasS3Config()) {
    const bucket = process.env.S3_BUCKET;
    const client = s3Client();
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: file.buffer,
        ContentType: contentType,
      }),
    );
    const endpoint = process.env.AWS_ENDPOINT_URL_S3.replace(/\/$/, "");
    const file_url = process.env.S3_PUBLIC_BASE_URL
      ? `${process.env.S3_PUBLIC_BASE_URL.replace(/\/$/, "")}/${key}`
      : `${endpoint}/${bucket}/${key}`;
    return { file_url, key, driver: "s3" };
  }

  await fs.mkdir(uploadsDir, { recursive: true });
  await fs.writeFile(path.join(uploadsDir, key), file.buffer);
  return {
    file_url: `${publicBase}/uploads/${key}`,
    key,
    driver: "local",
  };
}

export function getUploadsDir() {
  return uploadsDir;
}

export function storageDriver() {
  return hasS3Config() ? "s3" : "local";
}
