import type { VaultStorageStats } from '../types';
import { decryptVaultBytes, encryptVaultBytes, sha256Bytes } from '../security/crypto';
import { NATIVE_DOWNLOAD_FOLDER_LABEL, isNativeApp, saveBytesOnDevice } from './nativeExport';
import { recordExport, updateExportDestination } from './exportHistory';

export interface StoredVaultBlob {
  relativePath: string;
  sha256: string;
  sizeBytes: number;
}

export interface IntegrityCheckResult {
  matches: boolean;
  expectedSha256: string;
  actualSha256: string;
  message: string;
}

interface BlobRecord {
  path: string;
  category: 'originals' | 'derivatives' | 'working' | 'exports';
  encryptedBase64?: string;
  encryptedBytes: Uint8Array;
  plainSize: number;
}

const DB_NAME = 'police_vault_blobs_v1';
const STORE_NAME = 'blobs';

const memoryBlobs = new Map<string, BlobRecord>();

function openBlobDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'path' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function putBlobRecord(rec: BlobRecord): Promise<void> {
  memoryBlobs.set(rec.path, rec);
  try {
    const db = await openBlobDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Fallback to in-memory store if IndexedDB blocked
  }
}

async function getBlobRecord(path: string): Promise<BlobRecord | null> {
  const mem = memoryBlobs.get(path);
  if (mem) return mem;
  try {
    const db = await openBlobDb();
    const rec = await new Promise<BlobRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(path);
      req.onsuccess = () => resolve((req.result as BlobRecord | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    if (rec) memoryBlobs.set(path, rec);
    return rec;
  } catch {
    return null;
  }
}

export async function getAllBlobRecords(): Promise<BlobRecord[]> {
  try {
    const db = await openBlobDb();
    const recs = await new Promise<BlobRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as BlobRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    for (const r of recs) {
      memoryBlobs.set(r.path, r);
    }
    return recs;
  } catch {
    return Array.from(memoryBlobs.values());
  }
}

export async function writeOriginalBlob(id: string, ext: string, plainBytes: Uint8Array): Promise<StoredVaultBlob> {
  const sha256 = await sha256Bytes(plainBytes);
  const path = `originals/${id}.${ext}.enc`;
  const existing = await getBlobRecord(path);
  if (existing) {
    throw new Error(`Immutable original already exists at ${path}`);
  }
  const encryptedBytes = await encryptVaultBytes(plainBytes);
  await putBlobRecord({
    path,
    category: 'originals',
    encryptedBytes,
    plainSize: plainBytes.byteLength,
  });
  return { relativePath: path, sha256, sizeBytes: plainBytes.byteLength };
}

export async function writeDerivativeBlob(
  parentId: string,
  parentSha256: string,
  ext: string,
  plainBytes: Uint8Array,
): Promise<StoredVaultBlob> {
  const sha256 = await sha256Bytes(plainBytes);
  const uniq =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 6)
      : Math.random().toString(36).slice(2, 8);
  const path = `derivatives/${parentId}_${Date.now()}_${uniq}_${parentSha256.slice(0, 8)}.${ext}.enc`;
  const encryptedBytes = await encryptVaultBytes(plainBytes);
  await putBlobRecord({
    path,
    category: 'derivatives',
    encryptedBytes,
    plainSize: plainBytes.byteLength,
  });
  return { relativePath: path, sha256, sizeBytes: plainBytes.byteLength };
}

export async function readVaultBlobBytes(relativePath: string): Promise<Uint8Array> {
  const rec = await getBlobRecord(relativePath);
  if (!rec) {
    throw new Error(`Vault blob missing: ${relativePath}`);
  }
  return decryptVaultBytes(rec.encryptedBytes);
}

export async function verifyObjectIntegrity(
  relativePath: string,
  expectedSha256: string,
): Promise<IntegrityCheckResult> {
  try {
    const plain = await readVaultBlobBytes(relativePath);
    const actualSha256 = await sha256Bytes(plain);
    const matches = actualSha256 === expectedSha256;
    return {
      matches,
      expectedSha256,
      actualSha256,
      message: matches
        ? 'SHA-256 verified intact against immutable original. (Note: Hash verifies file integrity only, not legal admissibility.)'
        : `HASH MISMATCH: File integrity compromised! Expected ${expectedSha256.slice(0, 12)}…, got ${actualSha256.slice(0, 12)}…`,
    };
  } catch (err) {
    return {
      matches: false,
      expectedSha256,
      actualSha256: 'UNREADABLE',
      message: `Integrity check failed: ${err instanceof Error ? err.message : 'missing or corrupt blob'}`,
    };
  }
}

export async function computeStorageStats(): Promise<VaultStorageStats> {
  const recs = await getAllBlobRecords();
  let originalsBytes = 0;
  let derivativesBytes = 0;
  let workingBytes = 0;
  let exportsBytes = 0;
  for (const r of recs) {
    if (r.category === 'originals') originalsBytes += r.encryptedBytes.byteLength;
    else if (r.category === 'derivatives') derivativesBytes += r.encryptedBytes.byteLength;
    else if (r.category === 'working') workingBytes += r.encryptedBytes.byteLength;
    else exportsBytes += r.encryptedBytes.byteLength;
  }
  return {
    fileCount: recs.length,
    originalsBytes,
    derivativesBytes,
    workingBytes,
    exportsBytes,
  };
}

function saveBytesInBrowser(bytes: Uint8Array, fileName: string, mime: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function saveBytesToDownloads(
  bytes: Uint8Array,
  fileName: string,
  mime: string,
  recordId?: string,
): void {
  if (isNativeApp()) {
    void saveBytesOnDevice(bytes, fileName)
      .then((res) => {
        if (recordId) updateExportDestination(recordId, res.destination);
      })
      .catch(() => {
        if (recordId) updateExportDestination(recordId, 'Save failed. Use Save Again.');
      });
    return;
  }
  saveBytesInBrowser(bytes, fileName, mime);
}

export function triggerBrowserDownload(bytes: Uint8Array, fileName: string, mime: string): void {
  if (isNativeApp()) {
    const record = recordExport(
      {
        fileName,
        mime,
        sizeBytes: bytes.byteLength,
        destination: NATIVE_DOWNLOAD_FOLDER_LABEL,
      },
      bytes,
    );
    saveBytesToDownloads(bytes, fileName, mime, record.id);
    return;
  }
  saveBytesToDownloads(bytes, fileName, mime);
  recordExport({ fileName, mime, sizeBytes: bytes.byteLength }, bytes);
}

export async function deleteBlobByPath(path: string): Promise<void> {
  memoryBlobs.delete(path);
  try {
    const db = await openBlobDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(path);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore if IDB unavailable
  }
}

export async function restoreEncryptedBlob(path: string, encryptedBytes: Uint8Array): Promise<void> {
  const category: BlobRecord['category'] = path.startsWith('originals/')
    ? 'originals'
    : path.startsWith('derivatives/')
      ? 'derivatives'
      : path.startsWith('working/')
        ? 'working'
        : 'exports';
  await putBlobRecord({
    path,
    category,
    encryptedBytes,
    plainSize: encryptedBytes.byteLength,
  });
}
