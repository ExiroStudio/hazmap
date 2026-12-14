"use client";

import type { MapZoneItem } from "@/lib/db/queries/map";
import type { HeatTier } from "@/lib/domain/heatmap";

interface WorkshopFloorSvgProps {
  zones: MapZoneItem[];
  selectedSlug: string | null;
  pingingSlugs: string[];
  onSelectZone: (slug: string) => void;
  zoom?: number;
}

const TIER_STYLES: Record<
  HeatTier,
  { fill: string; stroke: string; badgeFill: string; badgeText: string; pattern?: string }
> = {
  aman: {
    fill: "#ECFDF5",
    stroke: "#0F766E",
    badgeFill: "#0F766E",
    badgeText: "#FFFFFF",
  },
  rendah: {
    fill: "#F0F9FF",
    stroke: "#0284C7",
    badgeFill: "#0369A1",
    badgeText: "#FFFFFF",
  },
  waspada: {
    fill: "#FFFBEB",
    stroke: "#D97706",
    badgeFill: "#D97706",
    badgeText: "#FFFFFF",
    pattern: "url(#hazmap-hatch-amber)",
  },
  kritis: {
    fill: "#FEF2F2",
    stroke: "#DC2626",
    badgeFill: "#DC2626",
    badgeText: "#FFFFFF",
    pattern: "url(#hazmap-hatch-red)",
  },
};

const RISK_SHORT: Record<string, string> = {
  alat_angkat: "ANGKAT",
  lantai_licin: "LICIN",
  bahan_b3: "B3",
  percikan_api: "API",
};

function renderZoneEquipment(slug: string, x: number, y: number, w: number, h: number) {
  const cx = x + w / 2;
  const cy = y + h / 2;

  if (slug.startsWith("lift-")) {
    return (
      <g opacity={0.32} stroke="#111827" fill="none" pointerEvents="none">
        {/* 2-post lift columns */}
        <rect x={x + 22} y={cy - 18} width={10} height={36} rx={2} fill="#111827" />
        <rect x={x + w - 32} y={cy - 18} width={10} height={36} rx={2} fill="#111827" />
        {/* Swing arms */}
        <line x1={x + 32} y1={cy - 8} x2={x + 58} y2={cy - 22} strokeWidth={3} />
        <line x1={x + 32} y1={cy + 8} x2={x + 58} y2={cy + 22} strokeWidth={3} />
        <line x1={x + w - 32} y1={cy - 8} x2={x + w - 58} y2={cy - 22} strokeWidth={3} />
        <line x1={x + w - 32} y1={cy + 8} x2={x + w - 58} y2={cy + 22} strokeWidth={3} />
        {/* Car silhouette */}
        <rect x={cx - 34} y={cy - 44} width={68} height={92} rx={12} strokeWidth={2} />
        <rect x={cx - 24} y={cy - 22} width={48} height={38} rx={4} strokeWidth={1.5} />
      </g>
    );
  }

  if (slug === "area-ganti-oli") {
    return (
      <g opacity={0.32} stroke="#111827" fill="none" pointerEvents="none">
        {/* Oil pit grating */}
        <rect x={cx - 55} y={cy - 25} width={110} height={50} rx={4} strokeWidth={2} />
        {[-35, -18, 0, 18, 35].map((dx) => (
          <line key={dx} x1={cx + dx} y1={cy - 25} x2={cx + dx} y2={cy + 25} strokeWidth={1.5} />
        ))}
        {/* Waste oil funnel tank */}
        <circle cx={x + w - 36} cy={y + h - 34} r={14} strokeWidth={2} />
      </g>
    );
  }

  if (slug === "area-tune-up") {
    return (
      <g opacity={0.3} stroke="#111827" fill="none" pointerEvents="none">
        <rect x={cx - 48} y={cy - 26} width={96} height={52} rx={8} strokeWidth={2} />
        {/* Exhaust extraction duct */}
        <path d={`M${cx + 48} ${cy} Q${x + w - 20} ${cy - 20} ${x + w - 18} ${y + 24}`} strokeWidth={3} strokeDasharray="5 3" />
        <circle cx={x + w - 18} cy={y + 24} r={7} fill="#111827" />
      </g>
    );
  }

  if (slug === "ruang-las") {
    return (
      <g opacity={0.32} stroke="#111827" fill="none" pointerEvents="none">
        {/* Welding bench & curtain */}
        <rect x={cx - 45} y={cy - 24} width={90} height={48} rx={4} strokeWidth={2} />
        <line x1={x + 12} y1={y + 20} x2={x + 12} y2={y + h - 20} strokeWidth={3} strokeDasharray="8 4" />
        {/* APAR extinguisher icon */}
        <circle cx={x + w - 26} cy={y + h - 26} r={9} strokeWidth={2} />
        <line x1={x + w - 26} y1={y + h - 35} x2={x + w - 20} y2={y + h - 41} strokeWidth={2} />
      </g>
    );
  }

  if (slug === "gudang-b3") {
    return (
      <g opacity={0.32} stroke="#111827" fill="none" pointerEvents="none">
        {/* Hazmat storage drums */}
        {[0, 1, 2].map((i) => (
          <circle key={i} cx={x + 56 + i * 48} cy={cy - 25} r={17} strokeWidth={2} />
        ))}
        <rect x={x + 36} y={cy + 18} width={w - 72} height={36} rx={4} strokeWidth={2} />
      </g>
    );
  }

  if (slug === "lantai-servis") {
    return (
      <g opacity={0.24} stroke="#111827" fill="none" pointerEvents="none">
        {/* Service bay dashed lane */}
        <line x1={x + 30} y1={cy} x2={x + w - 30} y2={cy} strokeWidth={2} strokeDasharray="12 8" />
        <rect x={x + 80} y={cy - 26} width={75} height={52} rx={6} strokeWidth={1.5} />
        <rect x={x + 320} y={cy - 26} width={75} height={52} rx={6} strokeWidth={1.5} />
      </g>
    );
  }

  if (slug === "meja-kepala-bengkel") {
    return (
      <g opacity={0.32} stroke="#111827" fill="none" pointerEvents="none">
        <rect x={cx - 46} y={cy - 18} width={92} height={36} rx={4} strokeWidth={2} />
        <rect x={cx - 18} y={cy - 10} width={36} height={20} rx={2} strokeWidth={1.5} />
      </g>
    );
  }

  if (slug === "pos-p3k") {
    return (
      <g opacity={0.35} fill="#0F766E" pointerEvents="none">
        <rect x={cx - 6} y={cy - 20} width={12} height={40} rx={2} />
        <rect x={cx - 20} y={cy - 6} width={40} height={12} rx={2} />
      </g>
    );
  }

  return null;
}

export function WorkshopFloorSvg({
  zones,
  selectedSlug,
  pingingSlugs,
  onSelectZone,
  zoom = 1,
}: WorkshopFloorSvgProps) {
  return (
    <div className="relative overflow-auto rounded-xl border border-border bg-slate-100 p-2 dark:bg-slate-950">
      <div
        className="origin-top-left transition-transform duration-200"
        style={{
          width: `${zoom * 100}%`,
          minWidth: "820px",
        }}
      >
        <svg
          viewBox="0 0 1200 700"
          className="h-auto w-full select-none rounded-lg bg-white shadow-inner"
          role="img"
          aria-label="Denah Bengkel Hidup K3"
        >
          <defs>
            {/* Subtle blueprint grid */}
            <pattern id="hazmap-grid" width="30" height="30" patternUnits="userSpaceOnUse">
              <path
                d="M 30 0 L 0 0 0 30"
                fill="none"
                stroke="#E2E8F0"
                strokeWidth="0.8"
              />
            </pattern>
            {/* Non-color diagonal hatch for Waspada */}
            <pattern
              id="hazmap-hatch-amber"
              width="12"
              height="12"
              patternTransform="rotate(45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <line x1="0" y1="0" x2="0" y2="12" stroke="#F59E0B" strokeWidth="2.5" strokeOpacity="0.18" />
            </pattern>
            {/* Non-color cross-hatch for Kritis */}
            <pattern
              id="hazmap-hatch-red"
              width="10"
              height="10"
              patternTransform="rotate(45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <line x1="0" y1="0" x2="0" y2="10" stroke="#DC2626" strokeWidth="3" strokeOpacity="0.2" />
            </pattern>
            {/* Hazard stripe for Rolling Door */}
            <pattern
              id="hazmap-hazard-stripe"
              width="16"
              height="16"
              patternTransform="rotate(45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <rect width="8" height="16" fill="#111827" />
              <rect x="8" width="8" height="16" fill="#F59E0B" />
            </pattern>
          </defs>

          {/* Blueprint Grid Floor */}
          <rect x="0" y="0" width="1200" height="700" fill="url(#hazmap-grid)" />

          {/* Header Bar inside Blueprint */}
          <rect x="30" y="18" width="1140" height="34" rx="6" fill="#111827" />
          <text
            x="48"
            y="40"
            fill="#F8FAFC"
            fontSize="14"
            fontWeight="700"
            fontFamily="ui-monospace, monospace"
          >
            DENAH LANTAI BENGKEL • SKALA PROTOTYPE K3
          </text>
          <text
            x="1152"
            y="40"
            textAnchor="end"
            fill="#FBBF24"
            fontSize="12"
            fontWeight="600"
            fontFamily="ui-monospace, monospace"
          >
            TAP ZONA UNTUK DETAIL &amp; LAPOR
          </text>

          {/* Outer Workshop Walls */}
          <rect
            x="36"
            y="58"
            width="1128"
            height="594"
            rx="10"
            fill="none"
            stroke="#1E293B"
            strokeWidth="6"
          />

          {/* Rolling Door Main Entrance */}
          <g>
            <rect x="650" y="495" width="240" height="135" rx="8" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="2" strokeDasharray="6 4" />
            <rect x="662" y="638" width="216" height="16" rx="2" fill="url(#hazmap-hazard-stripe)" />
            <text x="770" y="554" textAnchor="middle" fill="#334155" fontSize="13" fontWeight="700">
              PINTU ROLLING UTAMA
            </text>
            <text x="770" y="574" textAnchor="middle" fill="#64748B" fontSize="11">
              Akses Keluar / Masuk Kendaraan
            </text>
            {/* Evacuation Path Arrow */}
            <path
              d="M 625 562 L 735 562 L 735 628"
              fill="none"
              stroke="#0F766E"
              strokeWidth="3"
              strokeDasharray="7 4"
            />
            <polygon points="735,636 728,622 742,622" fill="#0F766E" />
            <text x="770" y="612" textAnchor="middle" fill="#0F766E" fontSize="11" fontWeight="800">
              JALUR EVAKUASI DARURAT
            </text>
          </g>

          {/* Interactive Zones */}
          {zones.map((zone) => {
            const { x, y, width, height } = zone.geometry;
            const style = TIER_STYLES[zone.heat.tier];
            const isSelected = selectedSlug === zone.slug;
            const isPinging = pingingSlugs.includes(zone.slug);
            const isCritical = zone.heat.tier === "kritis";

            return (
              <g
                key={zone.id}
                role="button"
                tabIndex={0}
                aria-label={`${zone.name}: ${zone.heat.openCount} laporan terbuka, status ${zone.heat.tierLabel}`}
                onClick={() => onSelectZone(zone.slug)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectZone(zone.slug);
                  }
                }}
                className="cursor-pointer focus:outline-none"
              >
                {/* Live Ping Ring for Newly Arriving Reports */}
                {isPinging && (
                  <rect
                    x={x - 6}
                    y={y - 6}
                    width={width + 12}
                    height={height + 12}
                    rx={14}
                    fill="none"
                    stroke="#DC2626"
                    strokeWidth="4"
                    className="animate-hazmap-ping"
                    style={{ transformOrigin: `${x + width / 2}px ${y + height / 2}px` }}
                  />
                )}

                {/* Base Zone Card (stationary hitbox) */}
                <rect
                  x={x}
                  y={y}
                  width={width}
                  height={height}
                  rx={10}
                  fill={style.fill}
                  stroke={isSelected ? "#111827" : style.stroke}
                  strokeWidth={isSelected ? 4 : 2.2}
                />

                {/* Gentle Critical Pulse Indicator (non-interactive overlay) */}
                {isCritical && (
                  <rect
                    x={x + 2}
                    y={y + 2}
                    width={width - 4}
                    height={height - 4}
                    rx={8}
                    fill="none"
                    stroke="#DC2626"
                    strokeWidth="2"
                    pointerEvents="none"
                    className="animate-hazmap-pulse"
                    style={{ transformOrigin: `${x + width / 2}px ${y + height / 2}px` }}
                  />
                )}

                {/* Non-color Hatch Overlay */}
                {style.pattern && (
                  <rect
                    x={x}
                    y={y}
                    width={width}
                    height={height}
                    rx={10}
                    fill={style.pattern}
                    pointerEvents="none"
                  />
                )}

                {/* Selection Glow Outline */}
                {isSelected && (
                  <rect
                    x={x - 4}
                    y={y - 4}
                    width={width + 8}
                    height={height + 8}
                    rx={13}
                    fill="none"
                    stroke="#D97706"
                    strokeWidth="2.5"
                    pointerEvents="none"
                  />
                )}

                {/* Vector Equipment Illustration */}
                {renderZoneEquipment(zone.slug, x, y, width, height)}

                {/* Zone Title */}
                <text
                  x={x + 10}
                  y={y + 23}
                  fill="#111827"
                  fontSize={zone.name.length > 18 && width <= 245 ? "11" : "13"}
                  fontWeight="800"
                  pointerEvents="none"
                >
                  {zone.name}
                </text>

                {/* Primary Risk Tags */}
                <g pointerEvents="none">
                  {zone.riskTypes.slice(0, 2).map((rt, idx) => (
                    <g key={rt} transform={`translate(${x + 12 + idx * 62}, ${y + height - 28})`}>
                      <rect
                        width={56}
                        height={18}
                        rx={4}
                        fill="#111827"
                        fillOpacity={0.85}
                      />
                      <text
                        x={28}
                        y={12.5}
                        textAnchor="middle"
                        fill="#F8FAFC"
                        fontSize="9.5"
                        fontWeight="700"
                        fontFamily="ui-monospace, monospace"
                      >
                        {RISK_SHORT[rt] ?? rt.toUpperCase()}
                      </text>
                    </g>
                  ))}
                </g>

                {/* Weekly Inspection Status Pill */}
                <g
                  transform={`translate(${x + 12}, ${y + 34})`}
                  pointerEvents="none"
                >
                  <rect
                    width={84}
                    height={16}
                    rx={4}
                    fill={
                      zone.inspectionStatus === "aman"
                        ? "#CCFBF1"
                        : zone.inspectionStatus === "temuan"
                          ? "#FEF3C7"
                          : "#E2E8F0"
                    }
                  />
                  <text
                    x={6}
                    y={11.5}
                    fill={
                      zone.inspectionStatus === "aman"
                        ? "#0F766E"
                        : zone.inspectionStatus === "temuan"
                          ? "#92400E"
                          : "#475569"
                    }
                    fontSize="9"
                    fontWeight="700"
                  >
                    {zone.inspectionStatus === "aman"
                      ? "✓ Inspeksi Aman"
                      : zone.inspectionStatus === "temuan"
                        ? "! Temuan Inspeksi"
                        : "• Belum Inspeksi"}
                  </text>
                </g>

                {/* Open Report Count Badge (Top Right of Zone) */}
                <g
                  transform={`translate(${x + width - 44}, ${y + 10})`}
                  pointerEvents="none"
                >
                  <rect
                    width={34}
                    height={24}
                    rx={12}
                    fill={style.badgeFill}
                  />
                  <text
                    x={17}
                    y={16}
                    textAnchor="middle"
                    fill={style.badgeText}
                    fontSize="12"
                    fontWeight="800"
                    fontFamily="ui-monospace, monospace"
                  >
                    {zone.heat.openCount}
                  </text>
                </g>

                {/* Overdue Marker */}
                {zone.heat.overdueCount > 0 && (
                  <g
                    transform={`translate(${x + width - 44}, ${y + 38})`}
                    pointerEvents="none"
                  >
                    <rect width={34} height={16} rx={4} fill="#111827" />
                    <text
                      x={17}
                      y={11.5}
                      textAnchor="middle"
                      fill="#FCA5A5"
                      fontSize="9"
                      fontWeight="800"
                      fontFamily="ui-monospace, monospace"
                    >
                      !{zone.heat.overdueCount} SLA
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Bottom Legend Strip inside Blueprint */}
          <g transform="translate(36, 660)" pointerEvents="none">
            <rect width="1128" height="30" rx="6" fill="#F1F5F9" stroke="#CBD5E1" />
            <g transform="translate(16, 7)">
              <rect width="16" height="16" rx="4" fill="#ECFDF5" stroke="#0F766E" strokeWidth="2" />
              <text x="24" y="12" fill="#1E293B" fontSize="11" fontWeight="700">
                Aman (0)
              </text>
            </g>
            <g transform="translate(120, 7)">
              <rect width="16" height="16" rx="4" fill="#F0F9FF" stroke="#0284C7" strokeWidth="2" />
              <text x="24" y="12" fill="#1E293B" fontSize="11" fontWeight="700">
                Pantau (Skor 1–3)
              </text>
            </g>
            <g transform="translate(270, 7)">
              <rect width="16" height="16" rx="4" fill="#FFFBEB" stroke="#D97706" strokeWidth="2" />
              <text x="24" y="12" fill="#1E293B" fontSize="11" fontWeight="700">
                Waspada / Arsiran Oranye (4–7)
              </text>
            </g>
            <g transform="translate(500, 7)">
              <rect width="16" height="16" rx="4" fill="#FEF2F2" stroke="#DC2626" strokeWidth="2" />
              <text x="24" y="12" fill="#1E293B" fontSize="11" fontWeight="700">
                Kritis / Berdenyut / Lewat SLA (8+)
              </text>
            </g>
            <text x="1112" y="19" textAnchor="end" fill="#475569" fontSize="10.5" fontWeight="600">
              Pembaruan otomatis setiap 15 detik
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
}
