"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef } from "react";

export interface BranchItem {
  id: string;
  name: string;
  lat: number;
  lng: number;
  address: string;
  riskScore: number;
  openReportsCount: number;
  isDisnaker: boolean;
}

interface BranchMapInnerProps {
  branches: BranchItem[];
  onSelectBranch: (branch: BranchItem) => void;
}

export default function BranchMapInner({
  branches,
  onSelectBranch,
}: BranchMapInnerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [-7.9666, 112.6326],
      zoom: 12,
      scrollWheelZoom: false,
    });
    mapRef.current = map;

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 18,
    }).addTo(map);

    for (const branch of branches) {
      const color = branch.isDisnaker
        ? "#111827"
        : branch.riskScore >= 12
          ? "#DC2626"
          : branch.riskScore >= 6
            ? "#D97706"
            : "#0F766E";

      const radius = branch.isDisnaker ? 11 : Math.min(22, Math.max(10, 8 + branch.riskScore));

      // Heat halo for workshop branches
      if (!branch.isDisnaker && branch.riskScore > 0) {
        L.circle([branch.lat, branch.lng], {
          radius: Math.max(350, branch.riskScore * 55),
          color,
          fillColor: color,
          fillOpacity: 0.16,
          weight: 1,
        }).addTo(map);
      }

      const marker = L.circleMarker([branch.lat, branch.lng], {
        radius,
        color: "#FFFFFF",
        weight: 2.5,
        fillColor: color,
        fillOpacity: 0.92,
      }).addTo(map);

      marker.bindPopup(
        `<div style="min-width:180px">
          <strong>${branch.name}</strong><br/>
          <span style="font-size:12px;color:#475569">${branch.address}</span><br/>
          <span style="font-size:12px;font-weight:700">${
            branch.isDisnaker
              ? "Titik koordinasi placeholder (data contoh)"
              : `Skor Risiko: ${branch.riskScore} • Terbuka: ${branch.openReportsCount}`
          }</span>
        </div>`
      );

      marker.on("click", () => {
        onSelectBranch(branch);
      });
    }

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [branches, onSelectBranch]);

  return (
    <div
      ref={containerRef}
      className="h-[440px] w-full rounded-xl border border-border z-0"
      aria-label="Peta jaringan cabang bengkel (data contoh)"
    />
  );
}
