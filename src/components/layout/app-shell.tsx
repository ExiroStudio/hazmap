"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  ClipboardCheck,
  FileText,
  Kanban,
  LogOut,
  Map as MapIcon,
  Menu,
  Mic,
  PlusCircle,
  QrCode,
  ShieldAlert,
  X,
} from "lucide-react";
import { HazmapLogo } from "@/components/brand/hazmap-logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { ROLE_LABELS, type UserRole } from "@/lib/domain/constants";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/rekam", label: "Lapor Suara", icon: Mic },
  { href: "/peta", label: "Denah Hidup", icon: MapIcon },
  { href: "/lapor", label: "Tulis Laporan", icon: PlusCircle },
  { href: "/laporan", label: "Buku Log", icon: FileText },
  { href: "/papan", label: "Papan Bahaya", icon: Kanban },
  { href: "/inspeksi", label: "Inspeksi", icon: ClipboardCheck },
  { href: "/dashboard", label: "KPI", icon: BarChart3 },
  { href: "/zona/qr", label: "QR", icon: QrCode },
];

interface SessionUser {
  userId: string;
  name: string;
  email: string;
  role: UserRole;
}

function AppHeader({ workshopName: initialWorkshopName }: { workshopName: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [workshopName, setWorkshopName] = useState(initialWorkshopName);

  useEffect(() => {
    let cancelled = false;
    async function loadMe() {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) {
          setUser(data.user ?? null);
          if (typeof data.workshopName === "string" && data.workshopName.trim()) {
            setWorkshopName(data.workshopName);
          }
        }
      } catch {
        // ignore network check error
      }
    }
    loadMe();
    const onAuthChange = () => loadMe();
    window.addEventListener("hazmap-auth-change", onAuthChange);
    return () => {
      cancelled = true;
      window.removeEventListener("hazmap-auth-change", onAuthChange);
    };
  }, [pathname]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    window.dispatchEvent(new Event("hazmap-auth-change"));
    router.refresh();
  }

  return (
    <header className="no-print sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6">
        <div className="flex shrink-0 items-center gap-2">
          <Link href="/" className="rounded-lg focus-visible:outline-ring">
            <HazmapLogo subtitle={workshopName} />
          </Link>
        </div>

        <nav className="hidden items-center gap-0.5 lg:flex" aria-label="Navigasi utama">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                className={cn(
                  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-2 text-xs font-medium transition-colors xl:px-2.5 xl:text-sm",
                  active
                    ? "bg-amber-600/12 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 font-semibold"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Link
            href="/darurat"
            className="inline-flex h-11 items-center gap-1 rounded-lg bg-red-600 px-3 text-xs font-bold text-white shadow-xs transition-colors hover:bg-red-700 sm:h-10 sm:gap-1.5"
          >
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            <span>DARURAT</span>
          </Link>
          <ThemeToggle />
          {user ? (
            <div className="hidden items-center gap-1.5 sm:flex">
              <Link
                href="/masuk"
                className="inline-flex flex-col rounded-lg border border-border bg-muted/50 px-2.5 py-1 text-left leading-tight hover:bg-muted"
              >
                <span className="text-[11px] font-bold text-foreground">{user.name}</span>
                <span className="text-[10px] font-medium text-teal-700 dark:text-teal-400">
                  {ROLE_LABELS[user.role]}
                </span>
              </Link>
              <button
                type="button"
                onClick={logout}
                title="Keluar"
                aria-label="Keluar"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <Link
              href="/masuk"
              className="hidden h-10 items-center rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted sm:inline-flex"
            >
              Masuk
            </Link>
          )}
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-border lg:hidden"
            aria-label={mobileOpen ? "Tutup menu" : "Buka menu"}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-border bg-card px-4 py-3 lg:hidden">
          <nav className="grid grid-cols-2 gap-2" aria-label="Menu seluler">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "flex items-center gap-2 rounded-lg border border-border px-3 py-2.5 text-sm font-medium",
                    active
                      ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 font-semibold"
                      : "text-foreground hover:bg-muted"
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
            <Link
              href="/masuk"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2 rounded-lg border border-border px-3 py-2.5 text-sm font-semibold text-foreground hover:bg-muted"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <span>{user ? `${user.name} (${ROLE_LABELS[user.role]})` : "Masuk Petugas"}</span>
            </Link>
          </nav>
        </div>
      )}
    </header>
  );
}

export function AppShell({
  children,
  workshopName = "Bengkel Contoh Nusantara",
}: {
  children: React.ReactNode;
  workshopName?: string;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Suspense fallback={<div className="h-16 border-b border-border bg-card" />}>
        <AppHeader workshopName={workshopName} />
      </Suspense>

      <main className="flex-1">{children}</main>

      <footer className="no-print border-t border-border bg-card py-8">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <p className="text-sm font-bold text-foreground">
              &ldquo;Keselamatan Dimulai dari Laporan Anda. Mari bangun budaya lapor tanpa saling
              menyalahkan.&rdquo;
            </p>
            <p className="text-xs text-muted-foreground">
              Prototype edukasi Sistem Pelaporan K3 Bengkel Mobil — mengacu pada Permenaker No.
              03/MEN/1998 (batas wajib lapor 2 × 24 jam) dan PP No. 50 Tahun 2012 (SMK3). Bukan
              pengganti konsultasi resmi dengan ahli K3 atau Disnaker.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-medium text-muted-foreground">
            <Link href="/lapor" className="hover:text-foreground">
              Lapor Cepat
            </Link>
            <Link href="/darurat" className="hover:text-foreground">
              Jalur Darurat
            </Link>
            <Link href="/jaringan" className="hover:text-foreground">
              Jaringan Cabang
            </Link>
            <Link href="/tentang" className="hover:text-foreground">
              Tentang K3
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
