"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, LogIn, ShieldCheck, UserCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { ROLE_LABELS, USER_ROLES, type UserRole } from "@/lib/domain/constants";

interface LoginFormProps {
  demoMode: boolean;
  nextPath: string;
  initialError?: string;
  currentUser: { name: string; email: string; role: UserRole } | null;
}

const DEMO_DESCRIPTIONS: Record<UserRole, string> = {
  teknisi: "Pelaporan, lihat papan, & inspeksi ringan",
  kepala_bengkel: "Tinjau laporan, kelola QR zona & ringkasan",
  petugas_k3: "Investigasi 5 Mengapa, tindak lanjut & inspeksi",
  manajemen: "Dashboard KPI, eskalasi alat berat & fatal",
};

export function LoginForm({
  demoMode,
  nextPath,
  initialError,
  currentUser,
}: LoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    initialError === "akses_ditolak"
      ? "Peran Anda tidak memiliki akses ke halaman tersebut. Silakan masuk dengan akun berwenang."
      : null
  );

  async function submitCredentials(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "credentials", email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal masuk.");
        return;
      }
      window.dispatchEvent(new Event("hazmap-auth-change"));
      router.push(nextPath || "/peta");
      router.refresh();
    } catch {
      setError("Koneksi bermasalah saat mencoba masuk.");
    } finally {
      setLoading(false);
    }
  }

  async function loginAsDemo(role: UserRole) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "demo", role }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal masuk mode demo.");
        return;
      }
      window.dispatchEvent(new Event("hazmap-auth-change"));
      router.push(nextPath || "/peta");
      router.refresh();
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    setLoading(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      window.dispatchEvent(new Event("hazmap-auth-change"));
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      {currentUser && (
        <Card className="border-teal-500/40 bg-teal-50/70 dark:bg-teal-950/30">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserCheck className="h-5 w-5 text-teal-700 dark:text-teal-400" />
                <CardTitle>Sesi Aktif: {currentUser.name}</CardTitle>
              </div>
              <Badge variant="safe">{ROLE_LABELS[currentUser.role]}</Badge>
            </div>
            <CardDescription>{currentUser.email}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={() => router.push("/peta")}>
              Buka Denah Hidup
            </Button>
            <Button type="button" variant="outline" onClick={handleLogout} disabled={loading}>
              Keluar dari Akun
            </Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="section-bar">
            <CardTitle className="text-xl font-extrabold">Masuk Sistem Hazmap</CardTitle>
            <CardDescription className="mt-1">
              Halaman manajemen denah, Buku Log K3, investigasi, dan KPI memerlukan akun petugas.
              Pelaporan cepat teknisi lewat <span className="font-semibold">Kode QR / /lapor</span>{" "}
              tetap dapat diakses tanpa login.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={submitCredentials} className="space-y-4">
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200"
              >
                {error}
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="email">Email Petugas</Label>
              <Input
                id="email"
                type="email"
                required
                autoComplete="email"
                placeholder="nama@bengkel.local"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Kata Sandi</Label>
              <Input
                id="password"
                type="password"
                required
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={loading}>
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>{loading ? "Memverifikasi..." : "Masuk dengan Akun"}</span>
            </Button>
          </form>
        </CardContent>
      </Card>

      {demoMode && (
        <Card className="border-amber-400/50 bg-amber-50/50 dark:bg-amber-950/20">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-amber-700 dark:text-amber-400" />
                <CardTitle>Pemilih Peran Cepat (Mode Demo)</CardTitle>
              </div>
              <Badge variant="warning">DEMO_MODE=true</Badge>
            </div>
            <CardDescription>
              Khusus simulasi dan presentasi kuliah. Nonaktifkan <code className="font-mono">DEMO_MODE</code> di
              lingkungan produksi.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2.5 sm:grid-cols-2">
            {USER_ROLES.map((role) => (
              <button
                key={role}
                type="button"
                disabled={loading}
                onClick={() => loginAsDemo(role)}
                className="flex flex-col items-start gap-1 rounded-xl border border-border bg-card p-3.5 text-left transition-all hover:border-amber-500 hover:shadow-xs disabled:opacity-50 cursor-pointer"
              >
                <div className="flex w-full items-center justify-between">
                  <span className="text-sm font-bold text-foreground">{ROLE_LABELS[role]}</span>
                  <ShieldCheck className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                </div>
                <span className="text-xs text-muted-foreground">{DEMO_DESCRIPTIONS[role]}</span>
              </button>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
