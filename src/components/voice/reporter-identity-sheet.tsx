"use client";

import { useState } from "react";
import { ShieldCheck, Trash2, User, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import {
  REPORTER_ROLES,
  REPORTER_ROLE_LABELS,
  type ReporterRole,
} from "@/lib/domain/constants";

export interface SavedReporterIdentity {
  name: string;
  role: ReporterRole;
  contact: string;
}

const IDENTITY_STORAGE_KEY = "hazmap_reporter_identity_v1";

export function loadSavedReporterIdentity(): SavedReporterIdentity | null {
  try {
    const raw = localStorage.getItem(IDENTITY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedReporterIdentity>;
    if (
      typeof parsed.name === "string" &&
      parsed.name.trim().length >= 2 &&
      typeof parsed.role === "string" &&
      (REPORTER_ROLES as readonly string[]).includes(parsed.role)
    ) {
      return {
        name: parsed.name.trim().slice(0, 80),
        role: parsed.role as ReporterRole,
        contact: typeof parsed.contact === "string" ? parsed.contact.trim().slice(0, 20) : "",
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveReporterIdentity(identity: SavedReporterIdentity): void {
  try {
    localStorage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify(identity));
  } catch {
    // Ignore storage failures (private browsing / quota exceeded)
  }
}

export function clearSavedReporterIdentity(): void {
  try {
    localStorage.removeItem(IDENTITY_STORAGE_KEY);
  } catch {
    // Ignore storage failures
  }
}

interface ReporterIdentitySheetProps {
  open: boolean;
  initialValue: SavedReporterIdentity | null;
  onSave: (identity: SavedReporterIdentity) => void;
  onClear?: () => void;
  onClose?: () => void;
  inline?: boolean;
}

export function ReporterIdentitySheet({
  open,
  initialValue,
  onSave,
  onClear,
  onClose,
  inline = false,
}: ReporterIdentitySheetProps) {
  const [name, setName] = useState(initialValue?.name ?? "");
  const [role, setRole] = useState<ReporterRole>(initialValue?.role ?? "teknisi");
  const [contact, setContact] = useState(initialValue?.contact ?? "");
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const cleanedName = name.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
    if (cleanedName.length < 2 || cleanedName.length > 80) {
      setError("Nama lengkap wajib diisi (2–80 karakter).");
      return;
    }
    const cleanedContact = contact.replace(/<[^>]*>/g, "").trim();
    if (cleanedContact) {
      const digits = cleanedContact.replace(/\D/g, "");
      if (!/^[0-9+\-()\s]+$/.test(cleanedContact) || digits.length < 7 || digits.length > 15) {
        setError("Nomor HP/WA tidak valid (isi 7–15 digit angka atau kosongkan).");
        return;
      }
    }

    const next: SavedReporterIdentity = {
      name: cleanedName,
      role,
      contact: cleanedContact,
    };
    saveReporterIdentity(next);
    setError(null);
    onSave(next);
  }

  function handleForget() {
    clearSavedReporterIdentity();
    setName("");
    setRole("teknisi");
    setContact("");
    setError(null);
    onClear?.();
  }

  const cardBody = (
    <form
      onSubmit={handleSave}
      className="w-full space-y-4 rounded-2xl border border-border bg-card p-5 shadow-lg"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 text-amber-600" aria-hidden="true" />
            <h2 className="text-base font-extrabold text-foreground">Identitas Pelapor</h2>
          </div>
          <p className="text-xs text-muted-foreground">
            Cukup diisi sekali dan diingat di perangkat ini agar laporan berikutnya cukup satu ketukan.
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel identitas"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border text-muted-foreground hover:bg-muted cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200"
        >
          {error}
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="voice-reporter-name">Nama Lengkap (Wajib)</Label>
        <Input
          id="voice-reporter-name"
          required
          minLength={2}
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Misal: Budi Santoso"
          className="h-12 text-base"
        />
      </div>

      <div className="space-y-2">
        <Label>Peran di Bengkel</Label>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {REPORTER_ROLES.map((r) => {
            const active = role === r;
            return (
              <button
                key={r}
                type="button"
                onClick={() => setRole(r)}
                aria-pressed={active}
                className={`min-h-[48px] rounded-xl border px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                  active
                    ? "border-amber-600 bg-amber-500/15 text-amber-900 dark:text-amber-300"
                    : "border-border bg-background text-foreground hover:bg-muted"
                }`}
              >
                {REPORTER_ROLE_LABELS[r]}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="voice-reporter-contact">
          No. HP / WhatsApp (Opsional — untuk konfirmasi tindak lanjut)
        </Label>
        <Input
          id="voice-reporter-contact"
          type="tel"
          value={contact}
          onChange={(e) => setContact(e.target.value)}
          placeholder="Misal: 081234567890"
          className="h-12 text-base"
        />
      </div>

      <div className="flex items-start gap-2 rounded-xl bg-teal-50/70 px-3 py-2.5 text-xs text-teal-900 dark:bg-teal-950/35 dark:text-teal-200">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
        <span>
          Nama Anda hanya dilihat petugas K3 untuk tindak lanjut, bukan untuk menyalahkan.
        </span>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" size="lg" className="min-h-[56px] flex-1 text-base font-bold">
          Simpan Identitas &amp; Lanjutkan
        </Button>
        {initialValue && (
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={handleForget}
            className="min-h-[56px] gap-1.5 text-xs"
          >
            <Trash2 className="h-4 w-4 text-red-600" />
            <span>Hapus data saya dari perangkat ini</span>
          </Button>
        )}
      </div>
    </form>
  );

  if (inline) {
    return cardBody;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 backdrop-blur-xs sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Pengaturan Identitas Pelapor"
    >
      <div className="w-full max-w-lg">{cardBody}</div>
    </div>
  );
}
