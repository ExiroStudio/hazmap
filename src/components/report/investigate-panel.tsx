"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Bot, CheckCircle2, Plus, RotateCcw, Send, Wrench } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import type { InvestigationTurnResult } from "@/lib/ai/schemas";
import { CONTROL_LEVEL_META, type ControlLevel } from "@/lib/domain/constants";

interface InvestigatePanelProps {
  reportId: string;
  initialInvestigation: {
    id: string;
    status: string;
    whys: Array<{ question: string; answer: string }>;
    rootCause: string | null;
    equipmentEvaluation: string | null;
  } | null;
  canManage: boolean;
}

export function InvestigatePanel({
  reportId,
  initialInvestigation,
  canManage,
}: InvestigatePanelProps) {
  const router = useRouter();
  const [whys, setWhys] = useState(initialInvestigation?.whys ?? []);
  const [status, setStatus] = useState(initialInvestigation?.status ?? "open");
  const [rootCause, setRootCause] = useState(initialInvestigation?.rootCause ?? "");
  const [equipmentEval, setEquipmentEval] = useState(
    initialInvestigation?.equipmentEvaluation ?? ""
  );
  const [investigationId, setInvestigationId] = useState(
    initialInvestigation?.id ?? null
  );
  const [answer, setAnswer] = useState("");
  const [manualQuestion, setManualQuestion] = useState("");
  const [manualAnswer, setManualAnswer] = useState("");
  const [manualRootCause, setManualRootCause] = useState(
    initialInvestigation?.rootCause ?? ""
  );
  const [recommendations, setRecommendations] = useState<
    NonNullable<InvestigationTurnResult["rekomendasi"]>
  >([]);
  const [loading, setLoading] = useState(false);
  const [addedIndices, setAddedIndices] = useState<number[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  const pendingQuestion =
    whys.length > 0 && !whys[whys.length - 1]!.answer
      ? whys[whys.length - 1]!.question
      : null;

  async function saveManual(payload: {
    equipmentEvaluation?: string;
    addWhy?: { question: string; answer: string };
    rootCause?: string;
    complete?: boolean;
    reset?: boolean;
  }) {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/reports/${reportId}/investigation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error || "Gagal menyimpan data investigasi.");
        return;
      }
      if (data.investigation) {
        setInvestigationId(data.investigation.id);
        setWhys(data.investigation.whys ?? []);
        setStatus(data.investigation.status);
        setRootCause(data.investigation.rootCause ?? "");
        if (payload.reset) {
          setManualRootCause("");
        } else if (data.investigation.rootCause) {
          setManualRootCause(data.investigation.rootCause);
        }
        if (data.investigation.equipmentEvaluation !== null) {
          setEquipmentEval(data.investigation.equipmentEvaluation ?? "");
        }
      }
      if (payload.addWhy) {
        setManualQuestion("");
        setManualAnswer("");
      }
      setMessage("Catatan investigasi & evaluasi alat tersimpan.");
      router.refresh();
    } catch {
      setMessage("Gagal menghubungi server.");
    } finally {
      setLoading(false);
    }
  }

  async function runTurn(opts?: { reset?: boolean; answerText?: string }) {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/ai/investigate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportId,
          answer: opts?.answerText,
          equipmentEvaluation: equipmentEval.trim() || undefined,
          reset: opts?.reset,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setMessage(
          data.error ||
            "Investigasi AI tidak tersedia saat ini. Gunakan formulir manual di bawah."
        );
        if (data.investigation) {
          setInvestigationId(data.investigation.id ?? investigationId);
          setWhys(data.investigation.whys ?? []);
        }
        return;
      }

      if (data.investigation) {
        setInvestigationId(data.investigation.id);
        setWhys(data.investigation.whys ?? []);
        setStatus(data.investigation.status);
        setRootCause(data.investigation.rootCause ?? "");
        setManualRootCause(data.investigation.rootCause ?? "");
        if (data.investigation.equipmentEvaluation) {
          setEquipmentEval(data.investigation.equipmentEvaluation);
        }
      }
      if (data.turn?.rekomendasi) {
        setRecommendations(data.turn.rekomendasi);
      }
      setAnswer("");
      router.refresh();
    } catch {
      setMessage("Gagal memproses giliran investigasi AI.");
    } finally {
      setLoading(false);
    }
  }

  async function convertRecommendation(
    idx: number,
    rec: { tingkat: ControlLevel; tindakan: string; alasan: string }
  ) {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/reports/${reportId}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          controlLevel: rec.tingkat,
          description: `${rec.tindakan} (${rec.alasan})`,
          assignee: rec.tingkat === "eliminasi" ? "Kepala Bengkel" : "Petugas K3",
          investigationId,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setMessage(data?.error || "Gagal menambahkan tindak lanjut dari rekomendasi.");
        return;
      }
      setAddedIndices((prev) => [...prev, idx]);
      router.refresh();
    } catch {
      setMessage("Gagal menghubungi server saat menambahkan tindak lanjut.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      {whys.length > 0 && (
        <ol className="space-y-2.5">
          {whys.map((w, i) => (
            <li
              key={i}
              className="rounded-lg border border-border bg-muted/30 p-3 text-sm"
            >
              <p className="font-bold text-foreground">
                Mengapa #{i + 1}: {w.question}
              </p>
              {w.answer ? (
                <p className="mt-1 text-muted-foreground">{w.answer}</p>
              ) : (
                <p className="mt-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
                  Menunggu jawaban petugas...
                </p>
              )}
            </li>
          ))}
        </ol>
      )}

      {rootCause && (
        <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-3.5 text-sm dark:border-amber-800 dark:bg-amber-950/30">
          <span className="text-xs font-bold uppercase text-amber-900 dark:text-amber-300">
            Akar Masalah Sistemik:
          </span>
          <p className="mt-1 font-semibold text-foreground">{rootCause}</p>
        </div>
      )}

      {canManage && (
        <div className="space-y-4 rounded-xl border border-border bg-background p-4">
          <div className="space-y-1.5">
            <Label htmlFor="equipEval" className="inline-flex items-center gap-1.5">
              <Wrench className="h-3.5 w-3.5 text-amber-600" />
              <span>Evaluasi Alat (Kelayakan Mesin &amp; Pemeriksaan Terakhir)</span>
            </Label>
            <Textarea
              id="equipEval"
              rows={2}
              value={equipmentEval}
              onChange={(e) => setEquipmentEval(e.target.value)}
              placeholder="Catat apakah alat/mesin terkait layak pakai dan kapan terakhir diperiksa..."
            />
            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={loading}
                onClick={() => saveManual({ equipmentEvaluation: equipmentEval.trim() })}
              >
                Simpan Evaluasi Alat
              </Button>
            </div>
          </div>

          {message && (
            <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              {message}
            </p>
          )}

          {status !== "completed" && (
            <div className="space-y-3 border-t border-border pt-3">
              {pendingQuestion ? (
                <div className="flex gap-2">
                  <Input
                    value={answer}
                    onChange={(e) => setAnswer(e.target.value)}
                    placeholder="Jawab pertanyaan Mengapa di atas secara faktual..."
                  />
                  <Button
                    type="button"
                    disabled={loading || !answer.trim()}
                    onClick={() => runTurn({ answerText: answer.trim() })}
                  >
                    <Send className="h-4 w-4" />
                    <span>Kirim</span>
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={loading}
                    onClick={() => runTurn()}
                  >
                    <Bot className="h-4 w-4" />
                    <span>
                      {loading
                        ? "Memulai Investigasi AI..."
                        : whys.length === 0
                          ? "Mulai Investigasi 5 Mengapa (AI)"
                          : "Lanjutkan Investigasi AI"}
                    </span>
                  </Button>
                </div>
              )}

              {/* Manual 5-Whys Fallback */}
              <details className="rounded-lg border border-dashed border-border bg-muted/20 p-3">
                <summary className="cursor-pointer text-xs font-bold text-muted-foreground hover:text-foreground">
                  Catat 5 Mengapa &amp; Akar Masalah Secara Manual (tanpa AI)
                </summary>
                <div className="mt-3 space-y-3">
                  {whys.filter((w) => Boolean(w.answer)).length < 5 && (
                    <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                      <Input
                        value={manualQuestion}
                        onChange={(e) => setManualQuestion(e.target.value)}
                        placeholder={`Mengapa #${whys.filter((w) => Boolean(w.answer)).length + 1} (pertanyaan)...`}
                        aria-label="Pertanyaan Mengapa manual"
                      />
                      <Input
                        value={manualAnswer}
                        onChange={(e) => setManualAnswer(e.target.value)}
                        placeholder="Jawaban faktual (alat/SOP/lingkungan)..."
                        aria-label="Jawaban Mengapa manual"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        disabled={
                          loading ||
                          manualQuestion.trim().length < 3 ||
                          manualAnswer.trim().length < 2
                        }
                        onClick={() =>
                          saveManual({
                            equipmentEvaluation: equipmentEval.trim() || undefined,
                            addWhy: {
                              question: manualQuestion.trim(),
                              answer: manualAnswer.trim(),
                            },
                          })
                        }
                      >
                        <Plus className="h-4 w-4" />
                        <span>Tambah</span>
                      </Button>
                    </div>
                  )}

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      value={manualRootCause}
                      onChange={(e) => setManualRootCause(e.target.value)}
                      placeholder="Simpulan akar masalah sistemik (tanpa menyalahkan individu)..."
                      aria-label="Akar masalah sistemik manual"
                    />
                    <Button
                      type="button"
                      disabled={loading || manualRootCause.trim().length < 5}
                      onClick={() =>
                        saveManual({
                          equipmentEvaluation: equipmentEval.trim() || undefined,
                          rootCause: manualRootCause.trim(),
                          complete: true,
                        })
                      }
                    >
                      Selesaikan Investigasi
                    </Button>
                  </div>
                </div>
              </details>
            </div>
          )}

          {whys.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={loading}
              onClick={() => {
                setRecommendations([]);
                setAddedIndices([]);
                saveManual({ reset: true });
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Ulangi Sesi 5 Mengapa</span>
            </Button>
          )}
        </div>
      )}

      {recommendations.length > 0 && (
        <div className="space-y-2.5 rounded-xl border border-teal-400/50 bg-teal-50/50 p-4 dark:bg-teal-950/25">
          <p className="text-xs font-bold uppercase tracking-wider text-teal-800 dark:text-teal-300">
            Rekomendasi Sesuai Hierarki Pengendalian (Klik untuk Jadikan Tindak Lanjut)
          </p>
          {recommendations.map((rec, idx) => {
            const added = addedIndices.includes(idx);
            return (
              <div
                key={idx}
                className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <Badge
                    variant={
                      rec.tingkat === "eliminasi"
                        ? "safe"
                        : rec.tingkat === "rekayasa_teknis"
                          ? "warning"
                          : "outline"
                    }
                  >
                    #{CONTROL_LEVEL_META[rec.tingkat].priority}{" "}
                    {CONTROL_LEVEL_META[rec.tingkat].label}
                  </Badge>
                  <p className="text-sm font-semibold text-foreground">{rec.tindakan}</p>
                  <p className="text-xs text-muted-foreground">{rec.alasan}</p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={added ? "outline" : "default"}
                  disabled={added || loading}
                  onClick={() => convertRecommendation(idx, rec)}
                >
                  {added ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 text-teal-600" />
                      <span>Ditambahkan</span>
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      <span>Jadikan Tindak Lanjut</span>
                    </>
                  )}
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
