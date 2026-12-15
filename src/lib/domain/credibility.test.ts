import { describe, expect, it } from "vitest";
import {
  compareVerificationPriority,
  computeCredibilityScore,
  countDistinctCorroborators,
} from "@/lib/domain/credibility";

describe("credibility scoring", () => {
  it("computes high credibility band when QR, clear speech, photo, corroboration, details, and match are present", () => {
    const res = computeCredibilityScore({
      qrOrigin: true,
      hasAudio: true,
      hasSpeech: true,
      durationSec: 15,
      hasPhoto: true,
      corroboratingReportsCount: 2,
      specificDetails: {
        lokasi_spesifik: true,
        objek_atau_alat_disebut: true,
        waktu_disebut: true,
        dampak_disebut: true,
      },
      spokenZoneMatchesQr: true,
      indikasiIseng: false,
      relevanK3: true,
    });

    // 25 + 15 + 20 + 20 + 10 + 5 = 95
    expect(res.score).toBe(95);
    expect(res.band).toBe("tinggi");
    expect(res.factors.length).toBe(6);
  });

  it("clamps penalties to 0-100 range and assigns Rendah/Sedang/Tinggi bands", () => {
    const prank = computeCredibilityScore({
      qrOrigin: false,
      hasAudio: true,
      hasSpeech: false,
      durationSec: 2,
      hasPhoto: false,
      corroboratingReportsCount: 0,
      indikasiIseng: true,
      relevanK3: false,
    });
    expect(prank.score).toBe(0);
    expect(prank.band).toBe("rendah");

    const medium = computeCredibilityScore({
      qrOrigin: true,
      hasAudio: true,
      hasSpeech: true,
      durationSec: 10,
      hasPhoto: false,
      corroboratingReportsCount: 0,
      specificDetails: { lokasi_spesifik: true, objek_atau_alat_disebut: true },
    });
    // 25 + 15 + 5 = 45
    expect(medium.score).toBe(45);
    expect(medium.band).toBe("sedang");
  });

  it("ignores duplicate corroborations from the same normalized reporter name", () => {
    const count = countDistinctCorroborators("Budi   Santoso", [
      "budi santoso",
      "BUDI SANTOSO",
      "Agus Wijaya",
      "agus  wijaya",
      "Rizky Pratama",
    ]);
    expect(count).toBe(2);
  });

  it("never lets a low credibility score deprioritize fatal or heavy-equipment reports", () => {
    const lowScoreFatal = {
      escalationLevel: "kecelakaan_berat_fatal" as const,
      credibilityScore: 5,
      dueAt: 5000,
    };
    const highScoreNearMiss = {
      escalationLevel: "bahaya_hampir_celaka" as const,
      credibilityScore: 95,
      dueAt: 1000,
    };
    const sorted = [highScoreNearMiss, lowScoreFatal].sort(compareVerificationPriority);
    expect(sorted[0]).toBe(lowScoreFatal);
  });
});
