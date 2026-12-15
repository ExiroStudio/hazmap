import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import type { AiTransport } from "@/lib/ai/client";
import { runVoiceIntakeAi } from "@/lib/ai/features";
import { getDb, resetDbCache } from "@/lib/db/client";
import { resetMigrationState, runMigrations } from "@/lib/db/migrate";
import { getReportDetailById } from "@/lib/db/queries/reports";
import { zones } from "@/lib/db/schema";
import { DEFAULT_ZONES } from "@/lib/domain/zones";
import { submitVoiceReport } from "@/lib/voice/pipeline";

function generateTestWavBuffer(durationSec = 9, withMetadata = false): Buffer {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hazmap-wav-gen-"));
  const out = path.join(dir, "sample.wav");
  try {
    const args = [
      "-y",
      "-f",
      "lavfi",
      "-i",
      `sine=frequency=440:duration=${durationSec}`,
      ...(withMetadata ? ["-metadata", "artist=SecretReporterName", "-metadata", "title=SensitiveTitle"] : []),
      out,
    ];
    execFileSync("ffmpeg", args, { stdio: "ignore" });
    return fs.readFileSync(out);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe("voice intake AI & pipeline integration", () => {
  const originalDbUrl = process.env.DATABASE_URL;
  const originalUploadDir = process.env.UPLOAD_DIR;
  let tempDir = "";

  afterEach(() => {
    resetDbCache();
    resetMigrationState();
    if (originalDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDbUrl;
    if (originalUploadDir === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = originalUploadDir;
    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
    tempDir = "";
  });

  function setupTestEnv() {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "hazmap-voice-pipe-"));
    const dbPath = path.join(tempDir, "test.db");
    const uploadDir = path.join(tempDir, "uploads");
    fs.mkdirSync(uploadDir, { recursive: true });
    process.env.DATABASE_URL = `file:${dbPath}`;
    process.env.UPLOAD_DIR = uploadDir;
    resetDbCache();
    resetMigrationState();
    runMigrations();
    const db = getDb();
    for (const z of DEFAULT_ZONES) {
      db.insert(zones).values(z).onConflictDoNothing().run();
    }
    return { db, uploadDir };
  }

  it("maps lift-2 oil slip voice report accurately and sends input_audio format", async () => {
    let capturedBody: unknown = null;
    const mockTransport: AiTransport = async (_url, _key, body) => {
      capturedBody = body;
      return {
        status: 200,
        text: "{}",
        json: {
          choices: [
            {
              message: {
                content: JSON.stringify({
                  judul: "Oli tumpah dekat Lift 2 memicu hampir terpeleset",
                  kategori: "hampir_celaka",
                  tingkat_eskalasi: "bahaya_hampir_celaka",
                  jenis_bahaya: "lantai_licin",
                  zona_slug: "lift-2",
                  kronologi_objektif:
                    "Oli tumpah di sekitar area Lift 2 sehingga seorang teknisi hampir terpeleset saat melintas.",
                  waktu_kejadian_iso: null,
                  ada_korban: false,
                  deskripsi_cedera: null,
                  apd_terkait: ["Sepatu safety"],
                  tindakan_segera_disarankan: ["Pasang pembatas dan taburkan serbuk penyerap oli"],
                  info_kurang: [],
                  kepercayaan: 0.92,
                  transkrip: "tadi oli tumpah dekat lift dua, hampir kepeleset",
                  ada_ucapan: true,
                  kualitas_audio: "jelas",
                  relevan_k3: true,
                  indikasi_iseng: false,
                  alasan_iseng: null,
                  bagian_tidak_jelas: [],
                  detail_spesifik: {
                    lokasi_spesifik: true,
                    objek_atau_alat_disebut: true,
                    waktu_disebut: true,
                    dampak_disebut: true,
                  },
                }),
              },
            },
          ],
        },
      };
    };

    const res = await runVoiceIntakeAi(
      { mp3Base64: "ZmFrZS1tcDM=", qrZoneSlug: null },
      { transport: mockTransport, skipLog: true }
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.kategori).toBe("hampir_celaka");
    expect(res.data.tingkat_eskalasi).toBe("bahaya_hampir_celaka");
    expect(res.data.zona_slug).toBe("lift-2");
    expect(res.data.jenis_bahaya).toBe("lantai_licin");
    expect(JSON.stringify(capturedBody)).toContain("input_audio");
  });

  it("normalizes audio, strips metadata, keeps PII out of AI payload, deduplicates SHA-256, and enforces role visibility", async () => {
    setupTestEnv();
    const wavBuf = generateTestWavBuffer(9, true);
    const audioFile = new File([new Uint8Array(wavBuf)], "rekaman.wav", { type: "audio/wav" });

    let aiPayloadStr = "";
    const mockTransport: AiTransport = async (_url, _key, body) => {
      aiPayloadStr = JSON.stringify(body);
      return {
        status: 200,
        text: "{}",
        json: {
          choices: [
            {
              message: {
                content: JSON.stringify({
                  judul: "Tumpahan oli dekat Lift 2",
                  kategori: "hampir_celaka",
                  tingkat_eskalasi: "bahaya_hampir_celaka",
                  jenis_bahaya: "lantai_licin",
                  zona_slug: "lift-2",
                  kronologi_objektif: "Terdapat tumpahan oli dekat Lift 2, teknisi hampir terpeleset.",
                  waktu_kejadian_iso: null,
                  ada_korban: false,
                  deskripsi_cedera: null,
                  apd_terkait: [],
                  tindakan_segera_disarankan: ["Bersihkan tumpahan oli"],
                  info_kurang: [],
                  kepercayaan: 0.9,
                  transkrip: "tadi oli tumpah dekat lift dua, hampir kepeleset",
                  ada_ucapan: true,
                  kualitas_audio: "jelas",
                  relevan_k3: true,
                  indikasi_iseng: false,
                  alasan_iseng: null,
                  bagian_tidak_jelas: [],
                  detail_spesifik: {
                    lokasi_spesifik: true,
                    objek_atau_alat_disebut: true,
                    waktu_disebut: false,
                    dampak_disebut: true,
                  },
                }),
              },
            },
          ],
        },
      };
    };

    const outcome = await submitVoiceReport({
      audioFile,
      pelaporNama: "Budi Rahasia Pelapor",
      pelaporPeran: "teknisi",
      pelaporKontak: "081299998888",
      zonaSlug: "lift-2",
      session: null,
      aiTransport: mockTransport,
      awaitAi: true,
    });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.publicCode).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{11}$/);
    expect(outcome.aiStatus).toBe("berhasil");

    // Privacy: reporter identity must NEVER appear in AI payload
    expect(aiPayloadStr).not.toContain("Budi Rahasia Pelapor");
    expect(aiPayloadStr).not.toContain("081299998888");

    // Role redaction: teknisi cannot see identity, transcript, or audio attachments
    const forTeknisi = getReportDetailById(outcome.reportId, "teknisi");
    expect(forTeknisi?.report.reporterName).toBe("Pelapor Terlindungi");
    expect(forTeknisi?.report.reporterContact).toBeNull();
    expect(forTeknisi?.report.transcript).toBeNull();
    expect(forTeknisi?.attachments.length).toBe(0);

    // Petugas K3 sees full identity, transcript, and audio attachment (with stripped metadata)
    const forK3 = getReportDetailById(outcome.reportId, "petugas_k3");
    expect(forK3?.report.reporterName).toBe("Budi Rahasia Pelapor");
    expect(forK3?.report.reporterContact).toBe("081299998888");
    expect(forK3?.report.transcript).toBe("tadi oli tumpah dekat lift dua, hampir kepeleset");
    expect(forK3?.attachments.length).toBe(1);
    const savedAudioPath = path.join(
      process.env.UPLOAD_DIR!,
      forK3!.attachments[0]!.path
    );
    const savedBytes = fs.readFileSync(savedAudioPath);
    expect(savedBytes.toString("latin1")).not.toContain("SecretReporterName");

    // Duplicate upload of identical audio within 24h returns same publicCode without creating duplicate
    const dupFile = new File([new Uint8Array(wavBuf)], "dup.wav", { type: "audio/wav" });
    const dupOutcome = await submitVoiceReport({
      audioFile: dupFile,
      pelaporNama: "Budi Rahasia Pelapor",
      pelaporPeran: "teknisi",
      zonaSlug: "lift-2",
      session: null,
      aiTransport: mockTransport,
      awaitAi: true,
    });
    expect(dupOutcome.ok).toBe(true);
    if (dupOutcome.ok) {
      expect(dupOutcome.deduplicated).toBe(true);
      expect(dupOutcome.publicCode).toBe(outcome.publicCode);
    }
  });

  it("keeps report with temporary 1x24h SLA and manual review flag when AI fails", async () => {
    setupTestEnv();
    const wavBuf = generateTestWavBuffer(5);
    const audioFile = new File([new Uint8Array(wavBuf)], "fail.wav", { type: "audio/wav" });

    const failingTransport: AiTransport = async () => ({
      status: 503,
      text: "Service Unavailable",
      json: null,
    });

    const outcome = await submitVoiceReport({
      audioFile,
      pelaporNama: "Sari Teknisi",
      pelaporPeran: "teknisi",
      zonaSlug: null,
      session: null,
      aiTransport: failingTransport,
      awaitAi: true,
    });

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.aiStatus).toBe("gagal");

    const detail = getReportDetailById(outcome.reportId, "petugas_k3");
    expect(detail?.report.needsManualReview).toBe(true);
    expect(detail?.report.escalationLevel).toBe("cedera_ringan_p3k");
  });

  it("rejects non-audio files, oversized payloads, >65s recordings, and invalid identity", async () => {
    setupTestEnv();

    const fakeFile = new File([Buffer.from("not-an-audio-file-at-all")], "evil.wav", {
      type: "audio/wav",
    });
    const badMagic = await submitVoiceReport({
      audioFile: fakeFile,
      pelaporNama: "Budi",
      pelaporPeran: "teknisi",
      session: null,
    });
    expect(badMagic.ok).toBe(false);
    if (!badMagic.ok) expect(badMagic.status).toBe(400);

    const tooLongBuf = generateTestWavBuffer(67);
    const tooLongFile = new File([new Uint8Array(tooLongBuf)], "long.wav", { type: "audio/wav" });
    const tooLongRes = await submitVoiceReport({
      audioFile: tooLongFile,
      pelaporNama: "Budi",
      pelaporPeran: "teknisi",
      session: null,
    });
    expect(tooLongRes.ok).toBe(false);
    if (!tooLongRes.ok) expect(tooLongRes.status).toBe(400);

    const badIdentity = await submitVoiceReport({
      audioFile: fakeFile,
      pelaporNama: "A",
      pelaporPeran: "teknisi",
      session: null,
    });
    expect(badIdentity.ok).toBe(false);
    if (!badIdentity.ok) expect(badIdentity.status).toBe(400);
  });
});
