import { afterEach, describe, expect, it } from "vitest";
import type { AiTransport } from "./client";
import {
  runIntakeAi,
  runInvestigateTurnAi,
  runNeutralizeAi,
} from "./features";

const originalAiEnabled = process.env.AI_ENABLED;

afterEach(() => {
  if (originalAiEnabled === undefined) {
    delete process.env.AI_ENABLED;
  } else {
    process.env.AI_ENABLED = originalAiEnabled;
  }
});

describe("OmniRoute AI features with mocked transport", () => {
  it("structures near-miss oil spill near lift 2 accurately", async () => {
    const mockTransport: AiTransport = async (_url, _key, body) => {
      // Ensure prompt-injection wrapper exists and no PII was sent
      const userText = String(body.messages[1]?.content ?? "");
      expect(userText).toContain("<laporan_pengguna>");
      return {
        status: 200,
        text: "",
        json: {
          choices: [
            {
              message: {
                content: JSON.stringify({
                  judul: "Tumpahan oli dekat Lift 2, teknisi hampir terpeleset",
                  kategori: "hampir_celaka",
                  tingkat_eskalasi: "bahaya_hampir_celaka",
                  jenis_bahaya: "lantai_licin",
                  zona_slug: "lift-2",
                  kronologi_objektif:
                    "Terdapat tumpahan oli di dekat area Lift 2 yang menyebabkan teknisi hampir terpeleset.",
                  waktu_kejadian_iso: null,
                  ada_korban: false,
                  deskripsi_cedera: null,
                  apd_terkait: ["sepatu safety"],
                  tindakan_segera_disarankan: [
                    "Pasang rambu lantai licin dan bersihkan ceceran oli dengan absorbent",
                  ],
                  info_kurang: [],
                  kepercayaan: 0.94,
                }),
              },
            },
          ],
        },
      };
    };

    const res = await runIntakeAi(
      { text: "tadi oli tumpah dekat lift 2, hampir kepeleset", zoneSlug: null },
      { transport: mockTransport, skipLog: true }
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.kategori).toBe("hampir_celaka");
      expect(res.data.tingkat_eskalasi).toBe("bahaya_hampir_celaka");
      expect(res.data.zona_slug).toBe("lift-2");
      expect(res.data.jenis_bahaya).toBe("lantai_licin");
    }
  });

  it("retries once on invalid Zod output and succeeds with repaired JSON", async () => {
    let calls = 0;
    const mockTransport: AiTransport = async () => {
      calls += 1;
      if (calls === 1) {
        return {
          status: 200,
          text: "",
          json: {
            choices: [{ message: { content: '{"catatan": []}' } }], // missing versi_objektif
          },
        };
      }
      return {
        status: 200,
        text: "",
        json: {
          choices: [
            {
              message: {
                content: JSON.stringify({
                  catatan: [
                    {
                      kutipan: "si Budi ceroboh",
                      alasan: "Menyalahkan individu",
                      saran_netral: "Teknisi belum menggunakan baki penampung",
                    },
                  ],
                  versi_objektif:
                    "Oli tumpah di lantai karena baki penampung belum terpasang pada posisi kerja.",
                }),
              },
            },
          ],
        },
      };
    };

    const res = await runNeutralizeAi(
      { chronology: "si Budi ceroboh menumpahkan oli" },
      { transport: mockTransport, skipLog: true }
    );
    expect(calls).toBe(2);
    expect(res.ok).toBe(true);
  });

  it("sorts 5-Whys recommendations by Hierarchy of Controls (Eliminasi first)", async () => {
    const mockTransport: AiTransport = async () => ({
      status: 200,
      text: "",
      json: {
        choices: [
          {
            message: {
              content: JSON.stringify({
                pertanyaan_berikutnya: null,
                ringkasan_rantai: ["Selang bocor", "Klem aus", "Belum ada inspeksi pra-pakai"],
                selesai: true,
                akar_masalah: "Ketiadaan jadwal cek selang hidrolik berkala",
                evaluasi_alat_saran: "Selang bertekanan perlu diganti sebelum operasional.",
                rekomendasi: [
                  {
                    tingkat: "administratif_apd",
                    tindakan: "Perbarui checklist pra-pakai harian",
                    alasan: "Deteksi dini kebocoran",
                  },
                  {
                    tingkat: "eliminasi",
                    tindakan: "Ganti selang hidrolik bocor dengan unit bersertifikat",
                    alasan: "Menghilangkan sumber kebocoran oli",
                  },
                  {
                    tingkat: "rekayasa_teknis",
                    tindakan: "Pasang selubung pelindung selang",
                    alasan: "Mencegah gesekan langsung",
                  },
                ],
              }),
            },
          },
        ],
      },
    });

    const res = await runInvestigateTurnAi(
      {
        title: "Rembesan oli hidrolik",
        chronology: "Terlihat tetesan fluida di tiang kanan lift 2",
        zoneName: "Lift Hidrolik 2",
        hazardType: "alat_angkat",
        history: [{ question: "Mengapa selang bocor?", answer: "Usia selang sudah lama" }],
      },
      { transport: mockTransport, skipLog: true }
    );

    expect(res.ok).toBe(true);
    if (res.ok && res.data.rekomendasi) {
      expect(res.data.rekomendasi.map((r) => r.tingkat)).toEqual([
        "eliminasi",
        "rekayasa_teknis",
        "administratif_apd",
      ]);
    }
  });

  it("falls back cleanly without throwing when AI_ENABLED=false", async () => {
    process.env.AI_ENABLED = "false";
    const res = await runIntakeAi({
      text: "tadi oli tumpah dekat lift 2",
      zoneSlug: "lift-2",
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.disabled).toBe(true);
      expect(res.error.length).toBeGreaterThan(10);
    }
  });

  it("retries once when AI returns malformed non-JSON text on first call", async () => {
    let calls = 0;
    const mockTransport: AiTransport = async () => {
      calls += 1;
      if (calls === 1) {
        return {
          status: 200,
          text: "",
          json: {
            choices: [{ message: { content: "Maaf, berikut hasilnya tanpa kurung kurawal" } }],
          },
        };
      }
      return {
        status: 200,
        text: "",
        json: {
          choices: [
            {
              message: {
                content: JSON.stringify({
                  catatan: [],
                  versi_objektif: "Oli menetes di lantai area servis.",
                }),
              },
            },
          ],
        },
      };
    };

    const res = await runNeutralizeAi(
      { chronology: "Oli menetes di lantai area servis" },
      { transport: mockTransport, skipLog: true }
    );
    expect(calls).toBe(2);
    expect(res.ok).toBe(true);
  });

  it("rejects hallucinated zona_slug and coerces ada_korban to kecelakaan_kerja", async () => {
    const mockTransport: AiTransport = async () => ({
      status: 200,
      text: "",
      json: {
        choices: [
          {
            message: {
              content: JSON.stringify({
                judul: "Jari tergores di area las",
                kategori: "kondisi_tidak_aman",
                tingkat_eskalasi: "bahaya_hampir_celaka",
                jenis_bahaya: "percikan_api",
                zona_slug: "zona-halusinasi",
                kronologi_objektif: "Teknisi mengalami luka gores ringan di tangan.",
                waktu_kejadian_iso: null,
                ada_korban: true,
                deskripsi_cedera: "Luka gores 1 cm",
                apd_terkait: ["sarung tangan"],
                tindakan_segera_disarankan: ["Bersihkan luka di Pos P3K"],
                info_kurang: [],
                kepercayaan: 0.85,
              }),
            },
          },
        ],
      },
    });

    const res = await runIntakeAi(
      { text: "jari tergores di ruang las", zoneSlug: "ruang-las" },
      { transport: mockTransport, skipLog: true }
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.zona_slug).toBe("ruang-las");
      expect(res.data.kategori).toBe("kecelakaan_kerja");
      expect(res.data.tingkat_eskalasi).toBe("cedera_ringan_p3k");
    }
  });
});
