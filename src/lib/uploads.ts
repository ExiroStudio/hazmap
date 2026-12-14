import fs from "fs";
import path from "path";
import sharp from "sharp";
import { ulid } from "ulid";
import { getEnv } from "@/lib/env";

export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_FILES_PER_REPORT = 5;
export const ALLOWED_IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp"] as const;

export function detectImageMimeFromMagicBytes(buf: Buffer): string | null {
  if (buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

export function resolveUploadDir(): string {
  const dir = getEnv().UPLOAD_DIR;
  const resolved = path.isAbsolute(dir)
    ? dir
    : path.resolve(/*turbopackIgnore: true*/ process.cwd(), dir);
  fs.mkdirSync(resolved, { recursive: true });
  return resolved;
}

export interface ProcessedImageResult {
  fileName: string;
  absolutePath: string;
  mime: "image/webp";
  size: number;
  width: number;
  height: number;
}

export async function processAndSaveImage(file: File): Promise<ProcessedImageResult> {
  if (file.size <= 0) {
    throw new Error("File foto kosong.");
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error("Ukuran foto melebihi batas maksimal 5 MB per file.");
  }

  const declaredMime = file.type;
  if (
    declaredMime &&
    !ALLOWED_IMAGE_MIMES.includes(declaredMime as (typeof ALLOWED_IMAGE_MIMES)[number])
  ) {
    throw new Error("Format foto harus JPEG, PNG, atau WebP.");
  }

  const rawBuffer = Buffer.from(await file.arrayBuffer());
  const detectedMime = detectImageMimeFromMagicBytes(rawBuffer);
  if (!detectedMime) {
    throw new Error("Isi file bukan gambar JPEG, PNG, atau WebP yang valid.");
  }

  // Resize max 1600px, auto-rotate based on EXIF then strip EXIF metadata, convert to WebP
  const { data, info } = await sharp(rawBuffer)
    .rotate()
    .resize({
      width: 1600,
      height: 1600,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });

  const uploadDir = resolveUploadDir();
  const fileName = `${ulid()}.webp`;
  const absolutePath = path.join(uploadDir, fileName);

  await fs.promises.writeFile(absolutePath, data);

  return {
    fileName,
    absolutePath,
    mime: "image/webp",
    size: info.size,
    width: info.width,
    height: info.height,
  };
}
