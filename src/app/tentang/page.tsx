import {
  CATEGORY_META,
  CONTROL_LEVELS,
  CONTROL_LEVEL_META,
  FORM_COMPONENTS,
  HAZARD_META,
  HAZARD_TYPES,
  REGULATIONS_NOTE,
  REPORTING_STAGES,
  REPORT_CATEGORIES,
} from "@/lib/domain/constants";
import { ESCALATION_MATRIX } from "@/lib/domain/escalation";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function TentangPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
      <div className="section-bar space-y-2">
        <Badge variant="warning">Prototype Edukasi K3</Badge>
        <h1 className="text-3xl font-extrabold tracking-tight">
          Tentang Hazmap &amp; Acuan Materi K3 Bengkel Mobil
        </h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Aplikasi ini adalah prototype edukasi berdasarkan materi kuliah{" "}
          <strong>Sistem Pelaporan K3 Bengkel Mobil</strong>, mengacu pada{" "}
          <strong>{REGULATIONS_NOTE.disnakerBasis}</strong> dan{" "}
          <strong>{REGULATIONS_NOTE.smk3Basis}</strong>. Aplikasi ini bukan pengganti konsultasi
          resmi dengan ahli K3 atau Disnaker.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>4 Potensi Bahaya Bengkel</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {HAZARD_TYPES.map((h) => (
              <div key={h} className="rounded-lg bg-muted/40 p-2.5">
                <strong>{HAZARD_META[h].label}:</strong> {HAZARD_META[h].description}
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>4 Kategori Kejadian Wajib Lapor</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {REPORT_CATEGORIES.map((c) => (
              <div key={c} className="rounded-lg bg-muted/40 p-2.5">
                <strong>{CATEGORY_META[c].label}</strong> — Contoh: {CATEGORY_META[c].example}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Matriks Batas Waktu Pelaporan (Eskalasi)</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-xs uppercase text-muted-foreground">
              <tr>
                <th className="py-2 pr-4">Kategori Kejadian</th>
                <th className="py-2 pr-4">Batas Waktu</th>
                <th className="py-2 pr-4">Penerima Laporan</th>
                <th className="py-2">Media Pelaporan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {Object.values(ESCALATION_MATRIX).map((row) => (
                <tr key={row.level}>
                  <td className="py-2.5 pr-4 font-bold">{row.categoryLabel}</td>
                  <td className="py-2.5 pr-4 font-mono text-xs">{row.deadlineLabel}</td>
                  <td className="py-2.5 pr-4">{row.recipientLabel}</td>
                  <td className="py-2.5">{row.mediaLabel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Alur Pelaporan (5 Tahap)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {REPORTING_STAGES.map((s) => (
              <div key={s.number}>
                <strong>
                  {s.number}. {s.title}:
                </strong>{" "}
                {s.description}
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>4 Komponen Formulir Resmi</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {FORM_COMPONENTS.map((c) => (
              <div key={c.number}>
                <strong>
                  {c.number}. {c.title}:
                </strong>{" "}
                {c.description}
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Hierarki Pengendalian (3 Tingkat)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {CONTROL_LEVELS.map((cl) => (
              <div key={cl}>
                <strong>
                  {CONTROL_LEVEL_META[cl].priority}. {CONTROL_LEVEL_META[cl].label}:
                </strong>{" "}
                {CONTROL_LEVEL_META[cl].description}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card className="border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/20">
        <CardContent className="pt-5 text-center">
          <p className="text-base font-extrabold text-foreground">
            &ldquo;{REGULATIONS_NOTE.closingPrinciple}&rdquo;
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
