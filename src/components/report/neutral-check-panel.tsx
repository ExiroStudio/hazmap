"use client";

import { useState } from "react";
import { Check, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { NeutralizeResult } from "@/lib/ai/schemas";

interface NeutralCheckPanelProps {
  chronology: string;
  onApplyNeutral: (neutralText: string) => void;
  disabled?: boolean;
}

export function NeutralCheckPanel({
  chronology,
  onApplyNeutral,
  disabled,
}: NeutralCheckPanelProps) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<NeutralizeResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function checkNeutral() {
    if (chronology.trim().length < 5) {
      setError("Isi kronologi minimal 5 karakter sebelum memeriksa bahasa.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/neutralize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chronology }),
      });
      const data = await res.json();
      if (!data.ok) {
        setError(data.error || "Pemeriksa bahasa netral belum tersedia.");
        return;
      }
      setResult(data.result);
    } catch {
      setError("Gagal menghubungi pemeriksa bahasa netral.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={checkNeutral}
          disabled={loading || disabled}
        >
          <Sparkles className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
          <span>{loading ? "Memeriksa Bahasa..." : "Cek Bahasa Netral"}</span>
        </Button>
        <span className="text-[11px] text-muted-foreground">
          Prinsip Wawancara Netral: ubah kalimat menyalahkan menjadi fakta objektif.
        </span>
      </div>

      {error && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {error}
        </p>
      )}

      {result && (
        <div className="space-y-3 rounded-xl border border-teal-400/50 bg-teal-50/50 p-3.5 text-xs dark:bg-teal-950/25">
          {result.catatan.length > 0 ? (
            <div className="space-y-2">
              <p className="font-bold text-foreground">
                Saran Perbaikan Bahasa ({result.catatan.length}):
              </p>
              {result.catatan.map((c, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-border bg-card p-2.5 space-y-1"
                >
                  <p className="text-red-700 line-through dark:text-red-400">
                    &ldquo;{c.kutipan}&rdquo;
                  </p>
                  <p className="text-muted-foreground">Alasan: {c.alasan}</p>
                  <p className="font-semibold text-teal-800 dark:text-teal-300">
                    Saran: &ldquo;{c.saran_netral}&rdquo;
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="font-semibold text-teal-800 dark:text-teal-300">
              Kronologi sudah objektif dan bebas bahasa saling menyalahkan.
            </p>
          )}

          <div className="space-y-1.5 rounded-lg border border-border bg-card p-3">
            <p className="font-bold text-muted-foreground">Versi Objektif Disarankan:</p>
            <p className="text-sm text-foreground">{result.versi_objektif}</p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                onApplyNeutral(result.versi_objektif);
                setResult(null);
              }}
            >
              <Check className="h-3.5 w-3.5" />
              <span>Pakai Versi Netral</span>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
