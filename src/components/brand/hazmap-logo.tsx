import { cn } from "@/lib/utils";

interface HazmapLogoProps {
  className?: string;
  showWordmark?: boolean;
  subtitle?: string;
}

export function HazmapLogo({
  className,
  showWordmark = true,
  subtitle = "Peta Bengkel Hidup K3",
}: HazmapLogoProps) {
  return (
    <div className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <svg
        viewBox="0 0 40 40"
        className="h-9 w-9 shrink-0"
        fill="none"
        aria-hidden="true"
      >
        <rect width="40" height="40" rx="10" fill="#111827" />
        <path
          d="M20 7L33 30H7L20 7Z"
          fill="#D97706"
          stroke="#F8FAFC"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path
          d="M20 15.5V20.5"
          stroke="#111827"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <circle cx="20" cy="24.5" r="1.8" fill="#111827" />
        <circle
          cx="30.5"
          cy="10.5"
          r="4"
          fill="#0F766E"
          stroke="#F8FAFC"
          strokeWidth="1.5"
        />
      </svg>
      {showWordmark && (
        <div className="min-w-0 leading-tight">
          <div className="flex items-center gap-1.5">
            <span className="text-base font-extrabold tracking-tight text-foreground">
              HAZMAP
            </span>
            <span className="hidden rounded bg-amber-600/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-400 sm:inline-block">
              K3
            </span>
          </div>
          {subtitle && (
            <p className="hidden text-[11px] font-medium text-muted-foreground sm:block sm:whitespace-nowrap">
              {subtitle}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
