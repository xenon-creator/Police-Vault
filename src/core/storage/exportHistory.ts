import { Capacitor } from '@capacitor/core';

export interface ExportRecord {
  id: string;
  fileName: string;
  mime: string;
  sizeBytes: number;
  exportedAt: number;
  destination: string;
  canRedownload: boolean;
}

export const EXPORT_HISTORY_EVENT = 'police-vault:exports-updated';
export const OPEN_EXPORTS_EVENT = 'police-vault:open-exports';

const IS_NATIVE_APP = Capacitor.isNativePlatform();

export const EXPORT_DESTINATION_LABEL = IS_NATIVE_APP
  ? 'Documents > Police Vault'
  : 'Browser Downloads folder';
export const EXPORT_DESTINATION_NOTE = IS_NATIVE_APP
  ? 'Exported files are saved on this phone in the Documents folder, inside "Police Vault". Open the Files app, then Documents > Police Vault to see the saved file. If the phone blocks the save, the Android share sheet opens so you can pick a location.'
  : 'Your browser saves exported files to its default Downloads folder. For privacy, browsers do not tell web apps the exact folder path. Open your browser Downloads list (Ctrl+J on desktop) to see the saved file.';

const STORAGE_KEY = 'police_vault_export_history_v1';
const MAX_HISTORY = 50;
const MAX_SESSION_BYTES = 64 * 1024 * 1024;

const sessionBytes = new Map<string, { bytes: Uint8Array; mime: string; fileName: string }>();
let sessionByteTotal = 0;

let historyCache: ExportRecord[] | null = null;

function readHistory(): ExportRecord[] {
  if (historyCache) return historyCache;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      historyCache = [];
      return historyCache;
    }
    const parsed = JSON.parse(raw) as ExportRecord[];
    if (!Array.isArray(parsed)) {
      historyCache = [];
      return historyCache;
    }
    historyCache = parsed
      .filter((r) => r && typeof r.fileName === 'string')
      .slice(0, MAX_HISTORY)
      .map((r) => ({ ...r, canRedownload: false }));
  } catch {
    historyCache = [];
  }
  return historyCache;
}

function writeHistory(list: ExportRecord[]): void {
  historyCache = list;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_HISTORY)));
  } catch {
    // localStorage may be blocked; in-memory history still works for this session
  }
}

export function getExportHistory(): ExportRecord[] {
  return readHistory().map((r) => ({ ...r, canRedownload: sessionBytes.has(r.id) }));
}

function rememberBytes(id: string, bytes: Uint8Array, fileName: string, mime: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  if (copy.byteLength > MAX_SESSION_BYTES) return;
  while (sessionByteTotal + copy.byteLength > MAX_SESSION_BYTES && sessionBytes.size > 0) {
    const oldestKey = sessionBytes.keys().next().value as string | undefined;
    if (!oldestKey) break;
    const old = sessionBytes.get(oldestKey);
    if (old) sessionByteTotal -= old.bytes.byteLength;
    sessionBytes.delete(oldestKey);
  }
  sessionBytes.set(id, { bytes: copy, mime, fileName });
  sessionByteTotal += copy.byteLength;
}

export function getExportBytes(id: string): { bytes: Uint8Array; mime: string; fileName: string } | null {
  return sessionBytes.get(id) ?? null;
}

export function clearExportHistory(): void {
  sessionBytes.clear();
  sessionByteTotal = 0;
  writeHistory([]);
  window.dispatchEvent(new CustomEvent(EXPORT_HISTORY_EVENT, { detail: {} }));
}

export function recordExport(
  meta: { fileName: string; mime: string; sizeBytes: number; destination?: string },
  bytes?: Uint8Array,
): ExportRecord {
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `exp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const record: ExportRecord = {
    id,
    fileName: meta.fileName,
    mime: meta.mime,
    sizeBytes: meta.sizeBytes,
    exportedAt: Date.now(),
    destination: meta.destination ?? EXPORT_DESTINATION_LABEL,
    canRedownload: true,
  };
  if (bytes) rememberBytes(id, bytes, meta.fileName, meta.mime);
  const next = [record, ...readHistory().filter((r) => r.id !== id)].slice(0, MAX_HISTORY);
  writeHistory(next);
  window.dispatchEvent(new CustomEvent(EXPORT_HISTORY_EVENT, { detail: { record } }));
  return record;
}

export function updateExportDestination(id: string, destination: string): void {
  const list = readHistory();
  const idx = list.findIndex((r) => r.id === id);
  if (idx < 0 || list[idx].destination === destination) return;
  const next = list.map((r, i) => (i === idx ? { ...r, destination } : r));
  writeHistory(next);
  window.dispatchEvent(new CustomEvent(EXPORT_HISTORY_EVENT, { detail: {} }));
}

export function openExportCenter(): void {
  window.dispatchEvent(new Event(OPEN_EXPORTS_EVENT));
}
