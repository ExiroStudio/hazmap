import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth/guards";
import { runWeeklySummaryAi } from "@/lib/ai/features";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { actions, inspections, reports, settings, zones } from "@/lib/db/schema";
import { getIsoWeekKey, getSlaState } from "@/lib/domain/escalation";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const auth = await requireApiSession();
  if (!auth.ok) return auth.response;

  const ip = getClientIp(request);
  const rl = checkRateLimit(`ai:weekly:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Batas permintaan ringkasan AI tercapai." },
      { status: 429 }
    );
  }

  let force = false;
  try {
    const body = (await request.json()) as { force?: boolean };
    force = Boolean(body?.force);
  } catch {
    force = false;
  }

  ensureMigrated();
  const db = getDb();
  const now = Date.now();
  const weekKey = getIsoWeekKey(now);
  const cacheKey = `ai_weekly_summary_${weekKey}`;

  if (!force) {
    const cached = db.select().from(settings).where(eq(settings.key, cacheKey)).get();
    if (cached) {
      try {
        return NextResponse.json({
          ok: true,
          cached: true,
          weekKey,
          summary: JSON.parse(cached.value),
        });
      } catch {
        // fall through to regenerate
      }
    }
  }

  const cutoff7d = now - 7 * 24 * 60 * 60 * 1000;
  const allZones = db.select().from(zones).all();
  const zoneById = new Map(allZones.map((z) => [z.id, z.name]));
  const allReports = db.select().from(reports).all();
  const recentReports = allReports.filter((r) => r.reportedAt >= cutoff7d);

  const byCategory: Record<string, number> = {};
  const byZone: Record<string, number> = {};
  const verificationCounts: Record<string, number> = {
    terverifikasi: 0,
    belum_diverifikasi: 0,
    perlu_info: 0,
    tidak_terbukti: 0,
  };
  let overdueCount = 0;

  for (const r of recentReports) {
    byCategory[r.category] = (byCategory[r.category] ?? 0) + 1;
    const zName = zoneById.get(r.zoneId) ?? "Lainnya";
    byZone[zName] = (byZone[zName] ?? 0) + 1;
  }
  for (const r of allReports) {
    verificationCounts[r.verificationStatus] =
      (verificationCounts[r.verificationStatus] ?? 0) + 1;
    if (
      getSlaState(
        {
          escalationLevel: r.escalationLevel,
          reportedAt: r.reportedAt,
          dueAt: r.dueAt,
          status: r.status,
          disnakerReportedAt: r.disnakerReportedAt,
        },
        now
      ) === "overdue"
    ) {
      overdueCount += 1;
    }
  }

  const pendingActions = db
    .select()
    .from(actions)
    .all()
    .filter((a) => a.status !== "done").length;

  const weekInspections = db
    .select()
    .from(inspections)
    .where(eq(inspections.weekKey, weekKey))
    .all().length;

  const statsPayload = {
    minggu: weekKey,
    total_laporan_7_hari: recentReports.length,
    laporan_per_kategori: byCategory,
    laporan_per_zona: byZone,
    status_verifikasi_agregat: verificationCounts,
    total_laporan_lewat_sla_aktif: overdueCount,
    tindak_lanjut_tertunda: pendingActions,
    inspeksi_minggu_ini: `${weekInspections} dari ${allZones.length} zona`,
  };

  const aiRes = await runWeeklySummaryAi({ statsPayload });
  if (!aiRes.ok) {
    return NextResponse.json(
      { ok: false, disabled: aiRes.disabled, error: aiRes.error, statsPayload },
      { status: aiRes.disabled ? 200 : 502 }
    );
  }

  const serialized = JSON.stringify(aiRes.data);
  const existing = db.select().from(settings).where(eq(settings.key, cacheKey)).get();
  if (existing) {
    db.update(settings)
      .set({ value: serialized, updatedAt: now })
      .where(eq(settings.key, cacheKey))
      .run();
  } else {
    db.insert(settings)
      .values({ key: cacheKey, value: serialized, updatedAt: now })
      .run();
  }

  return NextResponse.json({
    ok: true,
    cached: false,
    weekKey,
    summary: aiRes.data,
  });
}
