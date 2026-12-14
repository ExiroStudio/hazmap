"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SlaState } from "@/lib/domain/escalation";
import type { EscalationLevel, ReportStatus } from "@/lib/domain/constants";

interface SlaBadgeProps {
  slaState: SlaState;
  dueAt: number;
  escalationLevel: EscalationLevel;
  status: ReportStatus;
  showCountdown?: boolean;
  className?: string;
}

function formatCountdown(diffMs: number): string {
  const abs = Math.abs(diffMs);
  const totalMinutes = Math.floor(abs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;

  if (days > 0) return `${days}h ${remHours}j`;
  if (hours > 0) return `${hours}j ${minutes}m`;
  return `${minutes}m`;
}

export function SlaBadge({
  slaState,
  dueAt,
  escalationLevel,
  status,
  showCountdown = true,
  className,
}: SlaBadgeProps) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (!showCountdown || status === "selesai") return;
    const initTimer = window.setTimeout(() => setNow(Date.now()), 0);
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(timer);
    };
  }, [showCountdown, status]);

  if (status === "selesai") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-md border border-teal-300 bg-teal-50 px-2 py-0.5 text-xs font-semibold text-teal-800 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-300",
          className
        )}
      >
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Tuntas</span>
      </span>
    );
  }

  const diff = now !== null ? dueAt - now : null;
  const isFatal = escalationLevel === "kecelakaan_berat_fatal";

  if (slaState === "overdue" || (diff !== null && diff < 0)) {
    return (
      <span
        className={cn(
          "animate-hazmap-pulse inline-flex items-center gap-1 rounded-md border border-red-400 bg-red-600 px-2 py-0.5 font-mono text-xs font-bold text-white shadow-xs",
          className
        )}
      >
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        <span>
          TERLAMBAT{showCountdown && diff !== null ? ` ${formatCountdown(diff)}` : ""}
        </span>
      </span>
    );
  }

  if (slaState === "due_soon") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-md border border-amber-400 bg-amber-100 px-2 py-0.5 font-mono text-xs font-bold text-amber-900 dark:border-amber-700 dark:bg-amber-950/70 dark:text-amber-200",
          className
        )}
      >
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        <span>
          {isFatal ? "SEGERA" : "MENDESAK"}
          {showCountdown && diff !== null ? ` • sisa ${formatCountdown(diff)}` : ""}
        </span>
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border border-teal-300 bg-teal-50 px-2 py-0.5 font-mono text-xs font-semibold text-teal-800 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-300",
        className
      )}
    >
      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
      <span>
        {showCountdown && diff !== null ? `Sisa ${formatCountdown(diff)}` : "Sesuai Target"}
      </span>
    </span>
  );
}
