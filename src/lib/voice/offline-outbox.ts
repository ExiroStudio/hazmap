import type { ReporterRole } from "@/lib/domain/constants";

export interface OfflineVoiceItem {
  id: string;
  audioBlob: Blob;
  mimeType: string;
  durationSec: number;
  reporterName: string;
  reporterRole: ReporterRole;
  reporterContact: string;
  zoneSlug: string | null;
  createdAt: number;
}

const DB_NAME = "hazmap_voice_offline_db";
const STORE_NAME = "voice_outbox";
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB not supported"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open IndexedDB"));
  });
}

export async function enqueueOfflineVoiceReport(item: OfflineVoiceItem): Promise<boolean> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to store voice report"));
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function listOfflineVoiceReports(): Promise<OfflineVoiceItem[]> {
  try {
    const db = await openDb();
    const items = await new Promise<OfflineVoiceItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as OfflineVoiceItem[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error("Failed to list voice outbox"));
    });
    db.close();
    return items.sort((a, b) => a.createdAt - b.createdAt);
  } catch {
    return [];
  }
}

export async function removeOfflineVoiceReport(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to delete voice outbox item"));
    });
    db.close();
  } catch {
    // ignore
  }
}
