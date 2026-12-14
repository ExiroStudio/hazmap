"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Building2, Info, MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { BranchItem } from "@/components/network/branch-map-inner";

const BranchMapInner = dynamic(
  () => import("@/components/network/branch-map-inner"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[440px] items-center justify-center rounded-xl border border-border bg-muted/40 text-sm text-muted-foreground">
        Memuat peta OpenStreetMap...
      </div>
    ),
  }
);

export function BranchNetworkView({ branches }: { branches: BranchItem[] }) {
  const [selected, setSelected] = useState<BranchItem | null>(branches[0] ?? null);

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/60 bg-amber-50/70 px-4 py-3 text-xs font-semibold text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          Catatan: Lokasi cabang bengkel dan titik Kantor Disnaker di peta ini adalah{" "}
          <strong>data contoh (placeholder)</strong> di sekitar area Malang untuk simulasi jaringan
          multi-cabang, bukan alamat nyata.
        </span>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr] lg:items-start">
        <BranchMapInner branches={branches} onSelectBranch={(b) => setSelected(b)} />

        <div className="space-y-4">
          {selected && (
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant={selected.isDisnaker ? "navy" : "warning"}>
                    {selected.isDisnaker ? "Instansi Contoh" : "Cabang Contoh"}
                  </Badge>
                  <Badge variant="outline">data contoh</Badge>
                </div>
                <CardTitle className="mt-1 text-lg">{selected.name}</CardTitle>
                <CardDescription>{selected.address}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {!selected.isDisnaker ? (
                  <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/50 p-3">
                    <div>
                      <span className="text-xs text-muted-foreground">Skor Risiko</span>
                      <p className="font-mono text-xl font-extrabold text-amber-700 dark:text-amber-400">
                        {selected.riskScore}
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-muted-foreground">Laporan Terbuka</span>
                      <p className="font-mono text-xl font-extrabold text-foreground">
                        {selected.openReportsCount}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Titik koordinasi pelaporan kecelakaan kerja (&lt; 2 × 24 jam sesuai Permenaker
                    No. 03/MEN/1998).
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Daftar Titik Jaringan (Data Contoh)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {branches.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setSelected(b)}
                  className={`flex w-full items-center justify-between rounded-lg border p-2.5 text-left text-xs transition-colors cursor-pointer ${
                    selected?.id === b.id
                      ? "border-amber-500 bg-amber-500/10"
                      : "border-border hover:bg-muted"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {b.isDisnaker ? (
                      <Building2 className="h-4 w-4 shrink-0 text-slate-600" />
                    ) : (
                      <MapPin className="h-4 w-4 shrink-0 text-amber-600" />
                    )}
                    <span className="font-semibold text-foreground">{b.name}</span>
                  </div>
                  {!b.isDisnaker && (
                    <Badge
                      variant={
                        b.riskScore >= 12
                          ? "destructive"
                          : b.riskScore >= 6
                            ? "warning"
                            : "safe"
                      }
                    >
                      Skor {b.riskScore}
                    </Badge>
                  )}
                </button>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
