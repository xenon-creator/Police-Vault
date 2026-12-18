import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppRoute,
  DocumentEntity,
  ForensicDatasetEntity,
  SecuritySettings,
  VaultStorageStats,
  WorkflowTaskEntity,
} from '../core/types';
import {
  addRegisterRow,
  appendAudit,
  createCaseRecord,
  createCustomTemplate,
  createEncryptedBackupArchive,
  createOrUpdateDocumentFromText,
  ensureSeededDatabase,
  exportDocumentBytes,
  exportRedactedPdf,
  importEvidenceFile,
  importExternalFile,
  importForensicCsvText,
  linkDocumentToCase,
  loadDatabaseState,
  loadSyntheticForensicFixtures,
  persistDatabaseState,
  saveAudioNote,
  saveEvidenceCapture,
  saveOcrCorrection,
  saveScannedDocument,
  toggleCaseLegalHold,
  upsertWorkflowTask,
  verifyAndAuditObject,
  verifyBackupRestoreDrill,
  type ImportedFileOutcome,
  type VaultDatabaseState,
} from '../core/database/vaultRepository';
import {
  configurePin as configurePinStorage,
  loadSecuritySettings,
  saveSecuritySettings,
  verifyPin as verifyPinStorage,
} from '../core/security/pinLockManager';
import { verifyAuditChain, type AuditChainVerification } from '../core/security/auditLogger';
import { computeStorageStats, triggerBrowserDownload, type IntegrityCheckResult } from '../core/storage/vaultFileStore';
import {
  analyzeCdr,
  analyzeIpdr,
  buildCorrelationTimeline,
  mapCellSites,
  parseTowerReferenceCsv,
  type CdrAnalysisResult,
  type CdrNormalizedRow,
  type CellSiteEvent,
  type CorrelationTimelineItem,
  type IpdrAnalysisResult,
  type IpdrNormalizedRow,
  type TowerReference,
} from '../engines/forensicEngine';
import {
  createSyntheticScanDataUrl,
  enhanceDocumentContrastDataUrl,
  rotateDataUrl90,
  runOcrOnDataUrl,
  type OcrLanguageMode,
  type OcrPageOutput,
} from '../engines/ocrAndSpeechEngine';
import type { NormalizedRedactionRect } from '../engines/pdfEngine';
import { newId } from '../core/timeAndId';

export interface ScanPageItem {
  pageId: string;
  originalDataUrl: string;
  displayDataUrl: string;
  ocrOutput: OcrPageOutput | null;
  rotationDeg: number;
  enhanced: boolean;
}

export interface ForensicWorkspaceState {
  cdrRows: CdrNormalizedRow[];
  ipdrRows: IpdrNormalizedRow[];
  towerMap: Record<string, TowerReference>;
  cdrResult: CdrAnalysisResult | null;
  ipdrResult: IpdrAnalysisResult | null;
  cellEvents: CellSiteEvent[];
  timeline: CorrelationTimelineItem[];
}

export interface PendingImportItem {
  id: string;
  file: File;
  source: string;
}

interface VaultContextValue {
  db: VaultDatabaseState;
  settings: SecuritySettings;
  isUnlocked: boolean;
  lockError: string | null;
  route: AppRoute;
  navigate: (next: AppRoute) => void;
  goBack: () => void;
  statusMessage: string | null;
  clearStatus: () => void;
  postStatus: (msg: string) => void;

  // Lock & settings
  setupInitialPin: (pin: string, enableBiometric: boolean, officerName: string, station: string) => Promise<void>;
  attemptPinUnlock: (pin: string) => Promise<void>;
  lockNow: () => void;
  updateAutoLockTimeout: (seconds: number) => void;
  setAccessibilityFlags: (highContrast: boolean, reducedMotion: boolean) => void;

  // Search
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  searchResults: DocumentEntity[];

  // Cases & Evidence
  createCase: (p: { crNo: string; station: string; type: string; tags: string; legalHold?: boolean; notes?: string }) => Promise<void>;
  toggleLegalHold: (caseId: string) => Promise<void>;
  linkDocToCase: (docId: string, caseId: string) => Promise<void>;
  importEvidence: (file: File, caseId: string | null) => Promise<void>;
  captureEvidence: (p: {
    imageDataUrl: string;
    lat: number | null;
    lon: number | null;
    accuracyM: number | null;
    locationSource: string;
    isMockLocation: boolean;
    manualLandmarkNote: string;
    notes: string;
  }) => Promise<void>;
  verifyIntegrity: (objectId: string, path: string, expectedSha: string) => Promise<IntegrityCheckResult>;

  // Documents & Editor
  saveDocumentText: (p: { existingDocId: string | null; title: string; text: string; type: string; caseId?: string | null; tags?: string }) => Promise<DocumentEntity>;
  saveDocOcrCorrection: (docId: string, pageNo: number, correctedText: string) => Promise<void>;
  exportDoc: (docId: string, asPdf: boolean) => Promise<void>;
  exportRedactedDocPdf: (docId: string, title: string, bodyText: string, redactions: NormalizedRedactionRect[]) => Promise<void>;

  // Scanner & OCR
  scanPages: ScanPageItem[];
  ocrBusy: boolean;
  addScanDataUrl: (dataUrl: string) => void;
  addScanFile: (file: File) => Promise<void>;
  addSyntheticScanPage: () => void;
  rotateScanPage: (pageId: string) => Promise<void>;
  enhanceScanPage: (pageId: string) => Promise<void>;
  moveScanPageUp: (pageId: string) => void;
  removeScanPage: (pageId: string) => void;
  runOfflineOcr: (mode: OcrLanguageMode) => Promise<void>;
  saveScanSession: (title: string, langLabel: string) => Promise<string | null>;

  // Incoming Share / Safe Import
  pendingImports: PendingImportItem[];
  lastImportOutcomes: ImportedFileOutcome[];
  enqueueImportFiles: (files: File[], source?: string) => void;
  processPendingImports: () => Promise<void>;
  clearPendingImports: () => void;

  // Templates & Registers
  createTemplate: (name: string, category: string, body: string) => Promise<void>;
  addRegisterEntry: (registerId: string, values: Record<string, string>) => Promise<void>;

  // Forensics
  forensicState: ForensicWorkspaceState;
  importForensicCsv: (title: string, kind: ForensicDatasetEntity['kind'], csvText: string) => Promise<ForensicDatasetEntity>;
  loadSyntheticForensics: () => Promise<void>;
  analyzeForensicDataset: (datasetId: string) => void;

  // Governance, Audio, Backup, Audit
  saveWorkflowTask: (task: WorkflowTaskEntity) => Promise<void>;
  recordAndSaveAudioNote: (subject: string, audioBytes: Uint8Array, durationMs: number, transcriptDraft: string) => Promise<void>;
  auditVerification: AuditChainVerification | null;
  storageStats: VaultStorageStats;
  refreshAuditAndStats: () => Promise<void>;
  lastBackupArchive: { bytes: Uint8Array; name: string } | null;
  runEncryptedBackup: () => Promise<void>;
  runRestoreDrill: () => Promise<void>;
}

const VaultContext = createContext<VaultContextValue | null>(null);

export const VaultProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<VaultDatabaseState>(() => loadDatabaseState());
  const [settings, setSettings] = useState<SecuritySettings>(() => loadSecuritySettings());
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [lockError, setLockError] = useState<string | null>(null);
  const [routeStack, setRouteStack] = useState<AppRoute[]>([{ name: 'home' }]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [scanPages, setScanPages] = useState<ScanPageItem[]>([]);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [pendingImports, setPendingImports] = useState<PendingImportItem[]>([]);
  const [lastImportOutcomes, setLastImportOutcomes] = useState<ImportedFileOutcome[]>([]);
  const [auditVerification, setAuditVerification] = useState<AuditChainVerification | null>(null);
  const [storageStats, setStorageStats] = useState<VaultStorageStats>({
    fileCount: 0,
    originalsBytes: 0,
    derivativesBytes: 0,
    workingBytes: 0,
    exportsBytes: 0,
  });
  const [lastBackupArchive, setLastBackupArchive] = useState<{ bytes: Uint8Array; name: string } | null>(null);
  const [forensicState, setForensicState] = useState<ForensicWorkspaceState>({
    cdrRows: [],
    ipdrRows: [],
    towerMap: {},
    cdrResult: null,
    ipdrResult: null,
    cellEvents: [],
    timeline: [],
  });

  const hiddenAtRef = useRef<number | null>(null);
  const dbRef = useRef(db);
  dbRef.current = db;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const route = routeStack[routeStack.length - 1];

  useEffect(() => {
    void (async () => {
      const seeded = await ensureSeededDatabase(loadDatabaseState());
      setDb(seeded);
      if (seeded.forensicDatasets.length > 0) {
        analyzeForensicDatasetWithDb(seeded);
      }
      const stats = await computeStorageStats();
      setStorageStats(stats);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.highContrastMode) root.classList.add('high-contrast');
    else root.classList.remove('high-contrast');
    if (settings.reducedMotionMode) root.classList.add('reduced-motion');
    else root.classList.remove('reduced-motion');
  }, [settings.highContrastMode, settings.reducedMotionMode]);

  useEffect(() => {
    const onVis = () => {
      if (document.hidden) {
        hiddenAtRef.current = Date.now();
      } else if (hiddenAtRef.current !== null) {
        const elapsed = Date.now() - hiddenAtRef.current;
        hiddenAtRef.current = null;
        if (elapsed >= settingsRef.current.autoLockTimeoutSeconds * 1000) {
          setIsUnlocked(false);
        }
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const navigate = useCallback((next: AppRoute) => {
    setRouteStack((prev) => {
      const topLevel = new Set(['home', 'documents', 'scan', 'templates', 'more']);
      if (topLevel.has(next.name)) {
        return [next];
      }
      return [...prev, next];
    });
  }, []);

  const goBack = useCallback(() => {
    setRouteStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  }, []);

  const refreshStats = useCallback(async () => {
    const stats = await computeStorageStats();
    setStorageStats(stats);
  }, []);

  const refreshAuditAndStats = useCallback(async () => {
    const asc = [...dbRef.current.auditEvents].sort((a, b) => a.seqNo - b.seqNo);
    const ver = await verifyAuditChain(asc);
    setAuditVerification(ver);
    await refreshStats();
  }, [refreshStats]);

  const actor = settings.officerDisplayName || 'Duty Officer';

  const setupInitialPin = useCallback(
    async (pin: string, enableBiometric: boolean, officerName: string, station: string) => {
      try {
        const nextSettings = await configurePinStorage(pin, enableBiometric, officerName, station);
        setSettings(nextSettings);
        setIsUnlocked(true);
        setLockError(null);
        const nextDb = await appendAudit(
          dbRef.current,
          nextSettings.officerDisplayName,
          'LOGIN',
          'vault_lock',
          `Configured offline PIN lock (biometric=${enableBiometric})`,
        );
        persistDatabaseState(nextDb);
        setDb(nextDb);
      } catch (err) {
        setLockError(err instanceof Error ? err.message : 'Invalid PIN');
      }
    },
    [],
  );

  const attemptPinUnlock = useCallback(async (pin: string) => {
    const res = await verifyPinStorage(pin);
    setSettings(res.settings);
    if (res.kind === 'SUCCESS') {
      setIsUnlocked(true);
      setLockError(null);
      const nextDb = await appendAudit(
        dbRef.current,
        res.settings.officerDisplayName,
        'LOGIN',
        'vault_lock',
        'Unlocked vault with PIN',
      );
      persistDatabaseState(nextDb);
      setDb(nextDb);
    } else if (res.kind === 'FAILED') {
      setLockError(
        res.lockoutMs > 0
          ? `Incorrect PIN (${res.attempts} attempts). Locked for ${Math.round(res.lockoutMs / 1000)}s.`
          : `Incorrect PIN (attempt ${res.attempts}).`,
      );
      const nextDb = await appendAudit(
        dbRef.current,
        res.settings.officerDisplayName,
        'LOGIN',
        'vault_lock',
        `Failed PIN attempt #${res.attempts}`,
        'DENIED',
      );
      persistDatabaseState(nextDb);
      setDb(nextDb);
    } else if (res.kind === 'LOCKED_OUT') {
      setLockError(`Too many failed attempts. Wait ${Math.ceil(res.remainingMs / 1000)}s.`);
    } else {
      setLockError('Set a vault PIN first.');
    }
  }, []);

  const lockNow = useCallback(() => {
    setIsUnlocked(false);
    setLockError(null);
  }, []);

  const updateAutoLockTimeout = useCallback((seconds: number) => {
    const next = saveSecuritySettings({ ...settingsRef.current, autoLockTimeoutSeconds: seconds });
    setSettings(next);
  }, []);

  const setAccessibilityFlags = useCallback((highContrast: boolean, reducedMotion: boolean) => {
    const next = saveSecuritySettings({
      ...settingsRef.current,
      highContrastMode: highContrast,
      reducedMotionMode: reducedMotion,
    });
    setSettings(next);
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    return db.documents.filter((doc) => {
      const haystack = `${doc.title} ${doc.type} ${doc.searchableText} ${doc.tags}`.toLowerCase();
      return tokens.every((t) => haystack.includes(t));
    });
  }, [db.documents, searchQuery]);

  const createCase = useCallback(
    async (p: { crNo: string; station: string; type: string; tags: string; legalHold?: boolean; notes?: string }) => {
      const res = await createCaseRecord(dbRef.current, {
        crNo: p.crNo,
        station: p.station,
        type: p.type,
        assignedOfficer: actor,
        tags: p.tags,
        legalHold: Boolean(p.legalHold),
        notes: p.notes ?? '',
        actor,
      });
      setDb(res.state);
      setStatusMessage(`Created case ${res.created.crNo}.`);
    },
    [actor],
  );

  const toggleLegalHold = useCallback(
    async (caseId: string) => {
      const next = await toggleCaseLegalHold(dbRef.current, caseId, actor);
      setDb(next);
    },
    [actor],
  );

  const linkDocToCase = useCallback(
    async (docId: string, caseId: string) => {
      const next = await linkDocumentToCase(dbRef.current, docId, caseId, actor);
      setDb(next);
      setStatusMessage('Linked document to case.');
    },
    [actor],
  );

  const importEvidence = useCallback(
    async (file: File, caseId: string | null) => {
      const res = await importEvidenceFile(dbRef.current, file, caseId, actor);
      setDb(res.state);
      await refreshStats();
      setStatusMessage(`Evidence stored immutably: ${res.item.sha256.slice(0, 12)}…`);
    },
    [actor, refreshStats],
  );

  const captureEvidence = useCallback(
    async (p: {
      imageDataUrl: string;
      lat: number | null;
      lon: number | null;
      accuracyM: number | null;
      locationSource: string;
      isMockLocation: boolean;
      manualLandmarkNote: string;
      notes: string;
    }) => {
      const res = await saveEvidenceCapture(dbRef.current, {
        imageDataUrl: p.imageDataUrl,
        lat: p.lat,
        lon: p.lon,
        accuracyM: p.accuracyM,
        locationSource: p.locationSource,
        isMockLocation: p.isMockLocation,
        landmarkLabel: p.manualLandmarkNote.trim() || null,
        landmarkStatus: p.manualLandmarkNote.trim() ? 'MANUAL_ONLY' : 'UNAVAILABLE',
        landmarkSource: p.manualLandmarkNote.trim() ? 'OFFICER_MANUAL' : null,
        manualLandmarkNote: p.manualLandmarkNote,
        notes: p.notes,
        caseId: null,
        officerRef: actor,
      });
      setDb(res.state);
      await refreshStats();
      setStatusMessage(
        `Captured immutable original (${res.capture.originalSha256.slice(0, 12)}…) + stamped derivative.`,
      );
    },
    [actor, refreshStats],
  );

  const verifyIntegrity = useCallback(
    async (objectId: string, path: string, expectedSha: string) => {
      const res = await verifyAndAuditObject(dbRef.current, objectId, path, expectedSha, actor);
      setDb(res.state);
      return res.result;
    },
    [actor],
  );

  const saveDocumentText = useCallback(
    async (p: {
      existingDocId: string | null;
      title: string;
      text: string;
      type: string;
      caseId?: string | null;
      tags?: string;
    }) => {
      const res = await createOrUpdateDocumentFromText(dbRef.current, {
        existingDocId: p.existingDocId,
        title: p.title,
        text: p.text,
        type: p.type,
        caseId: p.caseId ?? null,
        tags: p.tags ?? 'draft',
        actor,
      });
      setDb(res.state);
      await refreshStats();
      setStatusMessage('Saved version to encrypted vault.');
      return res.doc;
    },
    [actor, refreshStats],
  );

  const saveDocOcrCorrection = useCallback(
    async (docId: string, pageNo: number, correctedText: string) => {
      const next = await saveOcrCorrection(dbRef.current, docId, pageNo, correctedText, actor);
      setDb(next);
      await refreshStats();
      setStatusMessage('Saved corrected OCR as new DOCX derivative (raw OCR preserved).');
    },
    [actor, refreshStats],
  );

  const exportDoc = useCallback(
    async (docId: string, asPdf: boolean) => {
      const res = await exportDocumentBytes(dbRef.current, docId, asPdf, actor);
      setDb(res.state);
      triggerBrowserDownload(res.bytes, res.fileName, res.mime);
      setStatusMessage(`Exported ${res.fileName}.`);
    },
    [actor],
  );

  const exportRedactedDocPdf = useCallback(
    async (docId: string, title: string, bodyText: string, redactions: NormalizedRedactionRect[]) => {
      const res = await exportRedactedPdf(dbRef.current, docId, title, bodyText, redactions, actor);
      setDb(res.state);
      triggerBrowserDownload(res.bytes, res.fileName, 'application/pdf');
      setStatusMessage(`Exported rasterized redacted PDF (${res.fileName}).`);
    },
    [actor],
  );

  const addScanDataUrl = useCallback((dataUrl: string) => {
    setScanPages((prev) => [
      ...prev,
      {
        pageId: newId('pg'),
        originalDataUrl: dataUrl,
        displayDataUrl: dataUrl,
        ocrOutput: null,
        rotationDeg: 0,
        enhanced: false,
      },
    ]);
  }, []);

  const addScanFile = useCallback(
    async (file: File) => {
      await new Promise<void>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            addScanDataUrl(reader.result);
          }
          resolve();
        };
        reader.onerror = () => reject(reader.error ?? new Error('Failed to read image file'));
        reader.readAsDataURL(file);
      });
    },
    [addScanDataUrl],
  );

  const addSyntheticScanPage = useCallback(() => {
    addScanDataUrl(createSyntheticScanDataUrl());
  }, [addScanDataUrl]);

  const rotateScanPage = useCallback(async (pageId: string) => {
    const target = scanPages.find((p) => p.pageId === pageId);
    if (!target) return;
    const rotated = await rotateDataUrl90(target.displayDataUrl);
    setScanPages((prev) =>
      prev.map((p) =>
        p.pageId === pageId ? { ...p, displayDataUrl: rotated, rotationDeg: (p.rotationDeg + 90) % 360 } : p,
      ),
    );
  }, [scanPages]);

  const enhanceScanPage = useCallback(async (pageId: string) => {
    const target = scanPages.find((p) => p.pageId === pageId);
    if (!target) return;
    const enhanced = await enhanceDocumentContrastDataUrl(target.displayDataUrl);
    setScanPages((prev) =>
      prev.map((p) => (p.pageId === pageId ? { ...p, displayDataUrl: enhanced, enhanced: true } : p)),
    );
  }, [scanPages]);

  const moveScanPageUp = useCallback((pageId: string) => {
    setScanPages((prev) => {
      const idx = prev.findIndex((p) => p.pageId === pageId);
      if (idx <= 0) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(idx - 1, 0, item);
      return copy;
    });
  }, []);

  const removeScanPage = useCallback((pageId: string) => {
    setScanPages((prev) => prev.filter((p) => p.pageId !== pageId));
  }, []);

  const runOfflineOcr = useCallback(
    async (mode: OcrLanguageMode) => {
      if (scanPages.length === 0) return;
      setOcrBusy(true);
      try {
        const updated = await Promise.all(
          scanPages.map(async (page) => ({
            ...page,
            ocrOutput: await runOcrOnDataUrl(page.displayDataUrl, mode),
          })),
        );
        setScanPages(updated);
        setStatusMessage(`OCR completed across ${updated.length} page(s).`);
      } catch (err) {
        setStatusMessage(`OCR error: ${err instanceof Error ? err.message : 'failed'}`);
      } finally {
        setOcrBusy(false);
      }
    },
    [scanPages],
  );

  const saveScanSession = useCallback(
    async (title: string, langLabel: string) => {
      if (scanPages.length === 0) return null;
      const res = await saveScannedDocument(dbRef.current, {
        title,
        pageDataUrls: scanPages.map((p) => p.originalDataUrl),
        ocrTextsPerPage: scanPages.map((p) => p.ocrOutput?.rawText ?? ''),
        ocrConfidences: scanPages.map((p) => p.ocrOutput?.avgConfidence ?? -1),
        ocrWordJsonPerPage: scanPages.map((p) => p.ocrOutput?.wordConfidenceJson ?? '[]'),
        languageLabel: langLabel,
        caseId: null,
        actor,
      });
      setDb(res.state);
      setScanPages([]);
      await refreshStats();
      setStatusMessage('Saved immutable scan + OCR to vault.');
      return res.doc.docId;
    },
    [actor, refreshStats, scanPages],
  );

  const enqueueImportFiles = useCallback((files: File[], source = 'FilePicker') => {
    setPendingImports((prev) => [
      ...prev,
      ...files.map((file) => ({ id: newId('q'), file, source })),
    ]);
  }, []);

  const processPendingImports = useCallback(async () => {
    if (pendingImports.length === 0) return;
    let currentDb = dbRef.current;
    const outcomes: ImportedFileOutcome[] = [];
    for (const item of pendingImports) {
      const res = await importExternalFile(currentDb, item.file, item.source, actor);
      currentDb = res.state;
      outcomes.push(res.outcome);
    }
    setDb(currentDb);
    setLastImportOutcomes((prev) => [...outcomes, ...prev]);
    setPendingImports([]);
    await refreshStats();
    const acc = outcomes.filter((o) => o.importRecord.status === 'ACCEPTED').length;
    const dup = outcomes.filter((o) => o.importRecord.status === 'DUPLICATE').length;
    const rej = outcomes.filter((o) => o.importRecord.status === 'REJECTED').length;
    setStatusMessage(`Import complete: ${acc} accepted, ${dup} duplicate, ${rej} rejected.`);
  }, [actor, pendingImports, refreshStats]);

  const clearPendingImports = useCallback(() => {
    setPendingImports([]);
  }, []);

  const createTemplate = useCallback(
    async (name: string, category: string, body: string) => {
      const next = await createCustomTemplate(dbRef.current, name, category, body, actor);
      setDb(next);
      setStatusMessage(`Created custom template '${name}'.`);
    },
    [actor],
  );

  const addRegisterEntry = useCallback(
    async (registerId: string, values: Record<string, string>) => {
      const next = await addRegisterRow(dbRef.current, registerId, values, actor);
      setDb(next);
      setStatusMessage('Added entry to register.');
    },
    [actor],
  );

  const analyzeForensicDatasetWithDb = useCallback((database: VaultDatabaseState) => {
    const cdrs: CdrNormalizedRow[] = [];
    const ipdrs: IpdrNormalizedRow[] = [];
    let towerMap: Record<string, TowerReference> = {};
    for (const ds of database.forensicDatasets) {
      const recs = database.forensicRecords.filter((r) => r.datasetId === ds.datasetId);
      if (ds.kind === 'CDR') {
        for (const r of recs) {
          try {
            cdrs.push(JSON.parse(r.normalizedJson) as CdrNormalizedRow);
          } catch {
            // ignore
          }
        }
      } else if (ds.kind === 'IPDR') {
        for (const r of recs) {
          try {
            ipdrs.push(JSON.parse(r.normalizedJson) as IpdrNormalizedRow);
          } catch {
            // ignore
          }
        }
      } else if (ds.kind === 'TOWER_REF') {
        const csv = recs[0]?.rawJson ?? '';
        if (csv.trim()) towerMap = parseTowerReferenceCsv(csv);
      }
    }
    const cdrResult = cdrs.length > 0 ? analyzeCdr(cdrs) : null;
    const ipdrResult = ipdrs.length > 0 ? analyzeIpdr(ipdrs) : null;
    const cellEvents = mapCellSites(cdrs, towerMap);
    const timeline = buildCorrelationTimeline(cdrs, ipdrs, towerMap);
    setForensicState({ cdrRows: cdrs, ipdrRows: ipdrs, towerMap, cdrResult, ipdrResult, cellEvents, timeline });
  }, []);

  const analyzeForensicDataset = useCallback(() => {
    analyzeForensicDatasetWithDb(dbRef.current);
  }, [analyzeForensicDatasetWithDb]);

  const importForensicCsv = useCallback(
    async (title: string, kind: ForensicDatasetEntity['kind'], csvText: string) => {
      const res = await importForensicCsvText(dbRef.current, {
        title,
        kind,
        provider: 'User Imported CSV',
        authority: 'Case Scope',
        csvText,
        actor,
      });
      setDb(res.state);
      analyzeForensicDatasetWithDb(res.state);
      await refreshStats();
      setStatusMessage(`Imported & normalized ${res.dataset.title}.`);
      return res.dataset;
    },
    [actor, analyzeForensicDatasetWithDb, refreshStats],
  );

  const loadSyntheticForensics = useCallback(async () => {
    const next = await loadSyntheticForensicFixtures(dbRef.current, actor);
    setDb(next);
    if (next.forensicDatasets.length > 0) {
      analyzeForensicDatasetWithDb(next);
    }
    await refreshStats();
    setStatusMessage('Loaded Rule R12 synthetic CDR/IPDR/Tower fixtures.');
  }, [actor, analyzeForensicDatasetWithDb, refreshStats]);

  const saveWorkflowTask = useCallback(
    async (task: WorkflowTaskEntity) => {
      const next = await upsertWorkflowTask(dbRef.current, task, actor);
      setDb(next);
    },
    [actor],
  );

  const recordAndSaveAudioNote = useCallback(
    async (subject: string, audioBytes: Uint8Array, durationMs: number, transcriptDraft: string) => {
      const res = await saveAudioNote(dbRef.current, {
        subject,
        audioBytes,
        durationMs,
        transcriptDraft,
        caseId: null,
        actor,
      });
      setDb(res.state);
      await refreshStats();
      setStatusMessage('Audio note encrypted & hashed in vault.');
    },
    [actor, refreshStats],
  );

  const runEncryptedBackup = useCallback(async () => {
    const res = await createEncryptedBackupArchive(dbRef.current, actor);
    setDb(res.state);
    const name = 'police_vault_encrypted_backup.pvault';
    setLastBackupArchive({ bytes: res.archiveBytes, name });
    triggerBrowserDownload(res.archiveBytes, name, 'application/octet-stream');
    setStatusMessage(`Encrypted backup created (${res.fileCount} vault entries).`);
  }, [actor]);

  const runRestoreDrill = useCallback(async () => {
    if (!lastBackupArchive) {
      setStatusMessage('Create a backup first to run restore verification.');
      return;
    }
    const res = await verifyBackupRestoreDrill(dbRef.current, lastBackupArchive.bytes, actor);
    setDb(res.state);
    setStatusMessage(res.message);
  }, [actor, lastBackupArchive]);

  const value: VaultContextValue = {
    db,
    settings,
    isUnlocked,
    lockError,
    route,
    navigate,
    goBack,
    statusMessage,
    clearStatus: () => setStatusMessage(null),
    postStatus: setStatusMessage,
    setupInitialPin,
    attemptPinUnlock,
    lockNow,
    updateAutoLockTimeout,
    setAccessibilityFlags,
    searchQuery,
    setSearchQuery,
    searchResults,
    createCase,
    toggleLegalHold,
    linkDocToCase,
    importEvidence,
    captureEvidence,
    verifyIntegrity,
    saveDocumentText,
    saveDocOcrCorrection,
    exportDoc,
    exportRedactedDocPdf,
    scanPages,
    ocrBusy,
    addScanDataUrl,
    addScanFile,
    addSyntheticScanPage,
    rotateScanPage,
    enhanceScanPage,
    moveScanPageUp,
    removeScanPage,
    runOfflineOcr,
    saveScanSession,
    pendingImports,
    lastImportOutcomes,
    enqueueImportFiles,
    processPendingImports,
    clearPendingImports,
    createTemplate,
    addRegisterEntry,
    forensicState,
    importForensicCsv,
    loadSyntheticForensics,
    analyzeForensicDataset,
    saveWorkflowTask,
    recordAndSaveAudioNote,
    auditVerification,
    storageStats,
    refreshAuditAndStats,
    lastBackupArchive,
    runEncryptedBackup,
    runRestoreDrill,
  };

  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export function useVault(): VaultContextValue {
  const ctx = useContext(VaultContext);
  if (!ctx) throw new Error('useVault must be used within VaultProvider');
  return ctx;
}
