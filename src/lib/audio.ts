import { execFile } from "child_process";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { promisify } from "util";
import { ulid } from "ulid";
import { resolveUploadDir } from "@/lib/uploads";

const execFileAsync = promisify(execFile);

export const MAX_AUDIO_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_AUDIO_DURATION_SEC = 65;
export const MIN_DISK_FREE_BYTES = 50 * 1024 * 1024; // 50 MB safety floor

export const ALLOWED_AUDIO_MIMES = [
  "audio/webm",
  "audio/mp4",
  "audio/ogg",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "video/webm",
] as const;

export function normalizeAudioMime(rawMime: string | undefined | null): string {
  if (!rawMime) return "";
  return rawMime.split(";")[0]?.trim().toLowerCase() ?? "";
}

/**
 * Detects audio container format using file magic bytes rather than trusting client MIME headers.
 */
export function detectAudioMimeFromMagicBytes(buf: Buffer): string | null {
  if (buf.length < 12) return null;

  // WebM / EBML: 1A 45 DF A3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return "audio/webm";
  }

  // MP4 / M4A: ....ftyp
  if (buf.subarray(4, 8).toString("ascii") === "ftyp") {
    return "audio/mp4";
  }

  // Ogg: OggS
  if (buf.subarray(0, 4).toString("ascii") === "OggS") {
    return "audio/ogg";
  }

  // WAV: RIFF....WAVE
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WAVE"
  ) {
    return "audio/wav";
  }

  // MP3: ID3 tag or MPEG audio sync frame
  if (
    buf.subarray(0, 3).toString("ascii") === "ID3" ||
    (buf[0] === 0xff && (buf[1]! & 0xe0) === 0xe0)
  ) {
    return "audio/mpeg";
  }

  return null;
}

export function resolveAudioUploadDir(): string {
  const dir = path.join(resolveUploadDir(), "audio");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function hasSufficientDiskSpace(targetDir?: string): boolean {
  try {
    const dir = targetDir ?? resolveUploadDir();
    const stat = fs.statfsSync(dir);
    const freeBytes = Number(stat.bavail) * Number(stat.bsize);
    return freeBytes >= MIN_DISK_FREE_BYTES;
  } catch {
    return true;
  }
}

export async function checkFfmpegAvailable(): Promise<boolean> {
  try {
    await execFileAsync("ffmpeg", ["-version"], { timeout: 3000 });
    await execFileAsync("ffprobe", ["-version"], { timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

export interface NormalizedAudioResult {
  fileName: string; // relative to uploadDir: audio/<ulid>.mp3
  absolutePath: string;
  mime: "audio/mpeg";
  size: number;
  durationSec: number;
  sha256: string;
  base64Mp3: string;
}

/**
 * Validates size, MIME, magic bytes, probes duration via ffprobe (<= 65s),
 * normalizes to mono 16kHz 32kbps MP3 with all metadata stripped (`-map_metadata -1`),
 * deletes raw temp file, and computes SHA-256 hash.
 */
export async function processAndSaveAudio(file: File): Promise<NormalizedAudioResult> {
  if (file.size <= 0) {
    throw new Error("Rekaman suara kosong.");
  }
  if (file.size > MAX_AUDIO_SIZE_BYTES) {
    throw new Error("Ukuran rekaman suara melebihi batas maksimal 5 MB.");
  }

  const normalizedMime = normalizeAudioMime(file.type);
  if (
    normalizedMime &&
    !ALLOWED_AUDIO_MIMES.includes(normalizedMime as (typeof ALLOWED_AUDIO_MIMES)[number])
  ) {
    throw new Error("Format rekaman suara tidak didukung.");
  }

  const rawBuffer = Buffer.from(await file.arrayBuffer());
  const detectedMime = detectAudioMimeFromMagicBytes(rawBuffer);
  if (!detectedMime) {
    throw new Error("Berkas tidak dikenali sebagai rekaman audio yang valid.");
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hazmap-audio-"));
  const ext =
    detectedMime === "audio/mp4"
      ? "mp4"
      : detectedMime === "audio/ogg"
        ? "ogg"
        : detectedMime === "audio/wav"
          ? "wav"
          : detectedMime === "audio/mpeg"
            ? "mp3"
            : "webm";

  const rawTmpPath = path.join(tmpDir, `input.${ext}`);
  const audioDir = resolveAudioUploadDir();
  const outBaseName = `${ulid()}.mp3`;
  const finalAbsPath = path.join(audioDir, outBaseName);

  try {
    await fs.promises.writeFile(rawTmpPath, rawBuffer);

    // Probe duration via ffprobe
    let durationSec = 0;
    try {
      const { stdout } = await execFileAsync(
        "ffprobe",
        [
          "-v",
          "error",
          "-show_entries",
          "format=duration",
          "-of",
          "default=noprint_wrappers=1:nokey=1",
          rawTmpPath,
        ],
        { timeout: 10_000 }
      );
      const parsed = Number.parseFloat(stdout.trim());
      if (Number.isFinite(parsed) && parsed > 0) {
        durationSec = Math.round(parsed);
      }
    } catch {
      throw new Error("Gagal membaca durasi rekaman audio.");
    }

    if (durationSec > MAX_AUDIO_DURATION_SEC) {
      throw new Error(`Durasi rekaman (${durationSec} detik) melebihi batas 65 detik.`);
    }

    // Normalize to mono 16kHz ~32kbps MP3 and strip all metadata
    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-i",
        rawTmpPath,
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-c:a",
        "libmp3lame",
        "-b:a",
        "32k",
        "-map_metadata",
        "-1",
        finalAbsPath,
      ],
      { timeout: 20_000 }
    );

    const normalizedBytes = await fs.promises.readFile(finalAbsPath);
    if (normalizedBytes.length === 0) {
      throw new Error("Hasil normalisasi audio kosong.");
    }

    // Fallback duration probe on normalized mp3 if container lacked duration header
    if (durationSec === 0) {
      try {
        const { stdout } = await execFileAsync(
          "ffprobe",
          [
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            finalAbsPath,
          ],
          { timeout: 5_000 }
        );
        const parsed = Number.parseFloat(stdout.trim());
        if (Number.isFinite(parsed) && parsed > 0) {
          durationSec = Math.round(parsed);
        }
      } catch {
        durationSec = 1;
      }
    }

    const sha256 = crypto.createHash("sha256").update(normalizedBytes).digest("hex");

    return {
      fileName: `audio/${outBaseName}`,
      absolutePath: finalAbsPath,
      mime: "audio/mpeg",
      size: normalizedBytes.length,
      durationSec: Math.max(1, durationSec),
      sha256,
      base64Mp3: normalizedBytes.toString("base64"),
    };
  } catch (err) {
    await fs.promises.unlink(finalAbsPath).catch(() => {});
    throw err;
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
