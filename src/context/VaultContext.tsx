import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppRoute,
  DocumentEntity,
  FontScaleMode,
  ForensicDatasetEntity,
  OsintResearchEntity,
  RbacPermission,
  RbacPolicySettings,
  RbacRoleLevel,
  RbacUserEntity,
  SecuritySettings,
  TemplateEntity,
  TemplateFieldDef,
  UiLanguageMode,
  VaultStorageStats,
  WorkflowTaskEntity,
} from '../core/types';
import {
  addRegisterCustomColumn,
  addRegisterRow,
  appendAudit,
  createCaseRecord,
  createCustomTemplate,
  createEncryptedBackupArchive,
  createOrUpdateDocumentFromText,
  editRegisterRow,
  ensureSeededDatabase,
  exportDocumentBytes,
  exportRedactedPdf,
  importEncryptedBackupArchive,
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
  secureDeleteDocument,
  setDocumentFolder,
  syncLocalOfficerProfile,
  toggleCaseLegalHold,
  toggleDocumentFavorite,
  updateRbacPolicy,
  upsertOsintResearch,
  upsertRbacUser,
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
import { hasRbacPermission } from '../core/security/rbacManager';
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
  autoCropDocumentDataUrl,
  createSyntheticScanDataUrl,
  denoiseAndDeskewDataUrl,
  enhanceDocumentContrastDataUrl,
  rotateDataUrl90,
  runOcrOnDataUrl,
  type OcrLanguageMode,
  type OcrPageOutput,
} from '../engines/ocrAndSpeechEngine';
import { generateSearchablePdfFromImages, type NormalizedRedactionRect } from '../engines/pdfEngine';
import { newId } from '../core/timeAndId';
import {
  onNativeIncomingFiles,
  setNativeSecureFlag,
  takePendingIncomingFiles,
} from '../core/device/vaultNative';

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

  // Lock, RBAC & settings
  activeRbacUser: RbacUserEntity | undefined;
  can: (perm: RbacPermission) => boolean;
  setupInitialPin: (pin: string, enableBiometric: boolean, officerName: string, station: string) => Promise<void>;
  attemptPinUnlock: (pin: string) => Promise<void>;
  lockNow: () => void;
  updateAutoLockTimeout: (seconds: number) => void;
  setAccessibilityFlags: (highContrast: boolean, reducedMotion: boolean) => void;
  setExtendedPreferences: (patch: {
    fontScale?: FontScaleMode;
    uiLanguage?: UiLanguageMode;
    lowEndPerformanceMode?: boolean;
    autosaveEnabled?: boolean;
    letterheadStation?: string;
    letterheadSignOff?: string;
  }) => void;
  switchActiveRbacUser: (userId: string) => Promise<void>;
  saveRbacUser: (user: RbacUserEntity) => Promise<void>;
  saveRbacPolicy: (policy: RbacPolicySettings) => Promise<void>;
  updateOfficerRoleLocal: (roleLevel: RbacRoleLevel) => void;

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
    caseId?: string | null;
  }) => Promise<void>;
  verifyIntegrity: (objectId: string, path: string, expectedSha: string) => Promise<IntegrityCheckResult>;

  // Security overlay
  isPrivacyCovered: boolean;

  // Documents & Editor
  saveDocumentText: (p: { existingDocId: string | null; title: string; text: string; type: string; caseId?: string | null; tags?: string; richHtml?: string | null }) => Promise<DocumentEntity>;
  saveDocOcrCorrection: (docId: string, pageNo: number, correctedText: string, richHtml?: string | null) => Promise<void>;
  exportDoc: (
    docId: string,
    asPdf: boolean,
    draft?: { title?: string; text?: string; richHtml?: string | null } | null,
  ) => Promise<void>;
  exportRedactedDocPdf: (
    docId: string,
    title: string,
    bodyText: string,
    redactions: NormalizedRedactionRect[],
    richHtml?: string | null,
  ) => Promise<void>;
  toggleDocFavorite: (docId: string) => Promise<void>;
  moveDocFolder: (docId: string, folder: string) => Promise<void>;
  deleteDocumentSecure: (docId: string, reason: string) => Promise<{ deleted: boolean; message: string }>;

  // Scanner & OCR
  scanPages: ScanPageItem[];
  ocrBusy: boolean;
  addScanDataUrl: (dataUrl: string) => void;
  addScanFile: (file: File) => Promise<void>;
  addSyntheticScanPage: () => void;
  rotateScanPage: (pageId: string) => Promise<void>;
  cropScanPage: (pageId: string) => Promise<void>;
  denoiseScanPage: (pageId: string, deskewDeg?: number) => Promise<void>;
  enhanceScanPage: (pageId: string) => Promise<void>;
  moveScanPageUp: (pageId: string) => void;
  removeScanPage: (pageId: string) => void;
  runOfflineOcr: (mode: OcrLanguageMode) => Promise<void>;
  exportSearchableScanPdf: (title: string) => Promise<void>;
  saveScanSession: (title: string, langLabel: string) => Promise<string | null>;

  // Incoming Share / Safe Import
  pendingImports: PendingImportItem[];
  lastImportOutcomes: ImportedFileOutcome[];
  enqueueImportFiles: (files: File[], source?: string) => void;
  processPendingImports: () => Promise<void>;
  clearPendingImports: () => void;

  // Templates & Registers
  createTemplate: (name: string, category: string, body: string, fieldsOverride?: TemplateFieldDef[], scope?: TemplateEntity['scope']) => Promise<void>;
  addRegisterEntry: (registerId: string, values: Record<string, string>) => Promise<void>;
  addCustomRegisterColumn: (registerId: string, columnName: string) => Promise<void>;
  updateRegisterRow: (rowId: string, values: Record<string, string>) => Promise<void>;

  // Forensics & OSINT
  forensicState: ForensicWorkspaceState;
  importForensicCsv: (title: string, kind: ForensicDatasetEntity['kind'], csvText: string) => Promise<ForensicDatasetEntity>;
  loadSyntheticForensics: () => Promise<void>;
  analyzeForensicDataset: (datasetId: string) => void;
  saveOsintResearch: (item: OsintResearchEntity) => Promise<void>;

  // Governance, Audio, Backup, Audit
  saveWorkflowTask: (task: WorkflowTaskEntity) => Promise<void>;
  recordAndSaveAudioNote: (subject: string, audioBytes: Uint8Array, durationMs: number, transcriptDraft: string) => Promise<void>;
  auditVerification: AuditChainVerification | null;
  storageStats: VaultStorageStats;
  refreshAuditAndStats: () => Promise<void>;
  lastBackupArchive: { bytes: Uint8Array; name: string } | null;
  runEncryptedBackup: () => Promise<void>;
  runRestoreDrill: (overrideBytes?: Uint8Array) => Promise<void>;
  importBackupArchiveFile: (bytes: Uint8Array) => Promise<void>;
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
  const [isPrivacyCovered, setIsPrivacyCovered] = useState(false);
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
  const lastActivityRef = useRef<number>(Date.now());
  const dbRef = useRef(db);
  dbRef.current = db;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const route = routeStack[routeStack.length - 1];

  useEffect(() => {
    void (async () => {
      const currentSettings = loadSecuritySettings();
      if (
        currentSettings.isPinConfigured &&
        currentSettings.letterheadStation?.startsWith('Station Unit-01')
      ) {
        setSettings(
          saveSecuritySettings({
            ...currentSettings,
            letterheadStation: `${currentSettings.officerStation} · Official Police Correspondence`,
          }),
        );
      }
      const seededBase = await ensureSeededDatabase(loadDatabaseState());
      const seeded = syncLocalOfficerProfile(
        seededBase,
        currentSettings.officerDisplayName,
        currentSettings.officerStation,
      );
      if (seeded !== seededBase) {
        persistDatabaseState(seeded);
      }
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
    if (settings.lowEndPerformanceMode) root.classList.add('low-end-mode');
    else root.classList.remove('low-end-mode');
    root.classList.remove('font-scale-large', 'font-scale-xl');
    if (settings.fontScale === 'LARGE') root.classList.add('font-scale-large');
    else if (settings.fontScale === 'XL') root.classList.add('font-scale-xl');
  }, [settings.highContrastMode, settings.reducedMotionMode, settings.lowEndPerformanceMode, settings.fontScale]);

  useEffect(() => {
    void setNativeSecureFlag(settings.flagSecureEnabled !== false);
  }, [settings.flagSecureEnabled]);

  useEffect(() => {
    const onVis = () => {
      setIsPrivacyCovered(document.hidden);
      if (document.hidden) {
        hiddenAtRef.current = Date.now();
      } else if (hiddenAtRef.current !== null) {
        const elapsed = Date.now() - hiddenAtRef.current;
        hiddenAtRef.current = null;
        lastActivityRef.current = Date.now();
        if (elapsed >= settingsRef.current.autoLockTimeoutSeconds * 1000) {
          setIsUnlocked(false);
        }
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    if (isUnlocked) lastActivityRef.current = Date.now();
  }, [isUnlocked]);

  // Inactivity auto-lock while the app stays open on screen.
  useEffect(() => {
    const markActivity = () => {
      lastActivityRef.current = Date.now();
    };
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart', 'wheel'];
    events.forEach((ev) => window.addEventListener(ev, markActivity, { passive: true }));
    const timer = window.setInterval(() => {
      const timeout = settingsRef.current.autoLockTimeoutSeconds;
      if (timeout <= 0) return;
      if (Date.now() - lastActivityRef.current >= timeout * 1000) {
        setIsUnlocked((prev) => {
          if (prev) lastActivityRef.current = Date.now();
          return false;
        });
      }
    }, 2000);
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, markActivity));
      window.clearInterval(timer);
    };
  }, []);

  const receiveNativeFiles = useCallback(async () => {
    const files = await takePendingIncomingFiles();
    if (files.length === 0) return;
    setPendingImports((prev) => [
      ...prev,
      ...files.map((file) => ({ id: newId('q'), file, source: 'OpenWith/Share' })),
    ]);
    setRouteStack((prev) =>
      prev[prev.length - 1]?.name === 'incoming_share' ? prev : [...prev, { name: 'incoming_share' }],
    );
    setStatusMessage(`${files.length} shared file(s) received. Review and tap Sanitize & Import.`);
  }, []);

  useEffect(() => {
    void receiveNativeFiles();
    let removeListener: (() => void) | undefined;
    let disposed = false;
    void onNativeIncomingFiles(() => {
      void receiveNativeFiles();
    }).then((remove) => {
      if (disposed) remove();
      else removeListener = remove;
    });
    return () => {
      disposed = true;
      removeListener?.();
    };
  }, [receiveNativeFiles]);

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

  const activeRbacUser = useMemo(
    () => (db.rbacUsers ?? []).find((u) => u.userId === settings.activeUserId) ?? (db.rbacUsers ?? [])[1] ?? (db.rbacUsers ?? [])[0],
    [db.rbacUsers, settings.activeUserId],
  );

  const actor = activeRbacUser?.name || settings.officerDisplayName || 'Duty Officer';

  const can = useCallback(
    (perm: RbacPermission) => hasRbacPermission(settings.officerRole, activeRbacUser, perm, db.rbacPolicy),
    [activeRbacUser, db.rbacPolicy, settings.officerRole],
  );

  const setupInitialPin = useCallback(
    async (pin: string, enableBiometric: boolean, officerName: string, station: string) => {
      try {
        const nextSettings = await configurePinStorage(pin, enableBiometric, officerName, station);
        setSettings(nextSettings);
        setIsUnlocked(true);
        setLockError(null);
        const syncedDb = syncLocalOfficerProfile(
          dbRef.current,
          nextSettings.officerDisplayName,
          nextSettings.officerStation,
        );
        const nextDb = await appendAudit(
          syncedDb,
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

  const setExtendedPreferences = useCallback(
    (patch: {
      fontScale?: FontScaleMode;
      uiLanguage?: UiLanguageMode;
      lowEndPerformanceMode?: boolean;
      autosaveEnabled?: boolean;
      letterheadStation?: string;
      letterheadSignOff?: string;
    }) => {
      const next = saveSecuritySettings({ ...settingsRef.current, ...patch });
      setSettings(next);
    },
    [],
  );

  const updateOfficerRoleLocal = useCallback((roleLevel: RbacRoleLevel) => {
    const next = saveSecuritySettings({ ...settingsRef.current, officerRole: roleLevel });
    setSettings(next);
  }, []);

  const switchActiveRbacUser = useCallback(async (userId: string) => {
    const target = (dbRef.current.rbacUsers ?? []).find((u) => u.userId === userId);
    if (!target) return;
    const nextSettings = saveSecuritySettings({
      ...settingsRef.current,
      activeUserId: target.userId,
      officerDisplayName: target.name,
      officerStation: target.station,
      officerRole: target.roleLevel,
    });
    setSettings(nextSettings);
    const nextDb = await appendAudit(
      dbRef.current,
      target.name,
      'RBAC_SWITCH',
      target.userId,
      `Switched active session identity to ${target.name} (${target.roleLevel})`,
    );
    persistDatabaseState(nextDb);
    setDb(nextDb);
    setStatusMessage(`Active identity: ${target.name} (${target.roleLevel})`);
  }, []);

  const saveRbacUser = useCallback(
    async (user: RbacUserEntity) => {
      const next = await upsertRbacUser(dbRef.current, user, actor);
      setDb(next);
      setStatusMessage(`Saved RBAC profile for ${user.name}.`);
    },
    [actor],
  );

  const saveRbacPolicy = useCallback(
    async (policy: RbacPolicySettings) => {
      const next = await updateRbacPolicy(dbRef.current, policy, actor);
      setDb(next);
      setStatusMessage('Updated department RBAC policy.');
    },
    [actor],
  );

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
      caseId?: string | null;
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
        caseId: p.caseId ?? null,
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
      richHtml?: string | null;
    }) => {
      const res = await createOrUpdateDocumentFromText(dbRef.current, {
        existingDocId: p.existingDocId,
        title: p.title,
        text: p.text,
        type: p.type,
        caseId: p.caseId ?? null,
        tags: p.tags ?? 'draft',
        actor,
        richHtml: p.richHtml ?? null,
      });
      setDb(res.state);
      await refreshStats();
      setStatusMessage('Saved version to encrypted vault.');
      return res.doc;
    },
    [actor, refreshStats],
  );

  const saveDocOcrCorrection = useCallback(
    async (docId: string, pageNo: number, correctedText: string, richHtml?: string | null) => {
      const next = await saveOcrCorrection(dbRef.current, docId, pageNo, correctedText, actor, richHtml);
      setDb(next);
      await refreshStats();
      setStatusMessage('Saved corrected OCR as new DOCX derivative (raw OCR preserved).');
    },
    [actor, refreshStats],
  );

  const exportDoc = useCallback(
    async (
      docId: string,
      asPdf: boolean,
      draft?: { title?: string; text?: string; richHtml?: string | null } | null,
    ) => {
      const res = await exportDocumentBytes(dbRef.current, docId, asPdf, actor, draft ?? null);
      setDb(res.state);
      triggerBrowserDownload(res.bytes, res.fileName, res.mime);
      setStatusMessage(`Exported ${res.fileName}.`);
    },
    [actor],
  );

  const exportRedactedDocPdf = useCallback(
    async (
      docId: string,
      title: string,
      bodyText: string,
      redactions: NormalizedRedactionRect[],
      richHtml?: string | null,
    ) => {
      const res = await exportRedactedPdf(dbRef.current, docId, title, bodyText, redactions, actor, richHtml ?? null);
      setDb(res.state);
      triggerBrowserDownload(res.bytes, res.fileName, 'application/pdf');
      setStatusMessage(`Exported rasterized redacted PDF (${res.fileName}).`);
    },
    [actor],
  );

  const toggleDocFavorite = useCallback(
    async (docId: string) => {
      const next = await toggleDocumentFavorite(dbRef.current, docId, actor);
      setDb(next);
    },
    [actor],
  );

  const moveDocFolder = useCallback(
    async (docId: string, folder: string) => {
      const next = await setDocumentFolder(dbRef.current, docId, folder, actor);
      setDb(next);
      setStatusMessage(`Moved document to '${folder}'.`);
    },
    [actor],
  );

  const deleteDocumentSecure = useCallback(
    async (docId: string, reason: string) => {
      const res = await secureDeleteDocument(dbRef.current, docId, reason, actor);
      setDb(res.state);
      await refreshStats();
      setStatusMessage(res.message);
      return { deleted: res.deleted, message: res.message };
    },
    [actor, refreshStats],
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

  const cropScanPage = useCallback(async (pageId: string) => {
    const target = scanPages.find((p) => p.pageId === pageId);
    if (!target) return;
    const cropped = await autoCropDocumentDataUrl(target.displayDataUrl);
    setScanPages((prev) => prev.map((p) => (p.pageId === pageId ? { ...p, displayDataUrl: cropped } : p)));
    setStatusMessage('Auto-detected page edges and cropped (original retained).');
  }, [scanPages]);

  const denoiseScanPage = useCallback(async (pageId: string, deskewDeg = 0) => {
    const target = scanPages.find((p) => p.pageId === pageId);
    if (!target) return;
    const cleaned = await denoiseAndDeskewDataUrl(target.displayDataUrl, deskewDeg);
    setScanPages((prev) => prev.map((p) => (p.pageId === pageId ? { ...p, displayDataUrl: cleaned, enhanced: true } : p)));
    setStatusMessage('Applied shadow removal & auto-deskew.');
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

  const exportSearchableScanPdf = useCallback(
    async (title: string) => {
      if (scanPages.length === 0) return;
      const pdfBytes = generateSearchablePdfFromImages(
        scanPages.map((p) => ({ dataUrl: p.displayDataUrl, ocrText: p.ocrOutput?.rawText ?? '' })),
      );
      const cleanName = (title.trim() || 'police_vault_scan').replace(/[^a-zA-Z0-9._-]/g, '_');
      triggerBrowserDownload(pdfBytes, `${cleanName}_searchable.pdf`, 'application/pdf');
      const next = await appendAudit(dbRef.current, actor, 'EXPORT', cleanName, `Exported ${scanPages.length}-page searchable PDF`);
      persistDatabaseState(next);
      setDb(next);
      setStatusMessage(`Exported searchable PDF (${scanPages.length} pages).`);
    },
    [actor, scanPages],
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
    async (
      name: string,
      category: string,
      body: string,
      fieldsOverride?: TemplateFieldDef[],
      scope: TemplateEntity['scope'] = 'PERSONAL',
    ) => {
      const next = await createCustomTemplate(dbRef.current, name, category, body, actor, fieldsOverride, scope);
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

  const addCustomRegisterColumn = useCallback(
    async (registerId: string, columnName: string) => {
      const next = await addRegisterCustomColumn(dbRef.current, registerId, columnName, actor);
      setDb(next);
      setStatusMessage(`Added column '${columnName}' to register.`);
    },
    [actor],
  );

  const updateRegisterRow = useCallback(
    async (rowId: string, values: Record<string, string>) => {
      const next = await editRegisterRow(dbRef.current, rowId, values, actor);
      setDb(next);
      setStatusMessage('Updated register row (history logged).');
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

  const saveOsintResearch = useCallback(
    async (item: OsintResearchEntity) => {
      const next = await upsertOsintResearch(dbRef.current, item, actor);
      setDb(next);
      setStatusMessage('Saved OSINT case research workspace.');
    },
    [actor],
  );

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

  const runRestoreDrill = useCallback(
    async (overrideBytes?: Uint8Array) => {
      const target = overrideBytes ?? lastBackupArchive?.bytes;
      if (!target) {
        setStatusMessage('Create or upload a .pvault backup file first to run restore verification.');
        return;
      }
      const res = await verifyBackupRestoreDrill(dbRef.current, target, actor);
      setDb(res.state);
      setStatusMessage(res.message);
    },
    [actor, lastBackupArchive],
  );

  const importBackupArchiveFile = useCallback(
    async (bytes: Uint8Array) => {
      const res = await importEncryptedBackupArchive(dbRef.current, bytes, actor);
      setDb(res.state);
      await refreshStats();
      setStatusMessage(res.message);
    },
    [actor, refreshStats],
  );

  const value: VaultContextValue = {
    db,
    settings,
    isPrivacyCovered,
    isUnlocked,
    lockError,
    route,
    navigate,
    goBack,
    statusMessage,
    clearStatus: () => setStatusMessage(null),
    postStatus: setStatusMessage,
    activeRbacUser,
    can,
    setupInitialPin,
    attemptPinUnlock,
    lockNow,
    updateAutoLockTimeout,
    setAccessibilityFlags,
    setExtendedPreferences,
    switchActiveRbacUser,
    saveRbacUser,
    saveRbacPolicy,
    updateOfficerRoleLocal,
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
    toggleDocFavorite,
    moveDocFolder,
    deleteDocumentSecure,
    scanPages,
    ocrBusy,
    addScanDataUrl,
    addScanFile,
    addSyntheticScanPage,
    rotateScanPage,
    cropScanPage,
    denoiseScanPage,
    enhanceScanPage,
    moveScanPageUp,
    removeScanPage,
    runOfflineOcr,
    exportSearchableScanPdf,
    saveScanSession,
    pendingImports,
    lastImportOutcomes,
    enqueueImportFiles,
    processPendingImports,
    clearPendingImports,
    createTemplate,
    addRegisterEntry,
    addCustomRegisterColumn,
    updateRegisterRow,
    forensicState,
    importForensicCsv,
    loadSyntheticForensics,
    analyzeForensicDataset,
    saveOsintResearch,
    saveWorkflowTask,
    recordAndSaveAudioNote,
    auditVerification,
    storageStats,
    refreshAuditAndStats,
    lastBackupArchive,
    runEncryptedBackup,
    runRestoreDrill,
    importBackupArchiveFile,
  };

  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export function useVault(): VaultContextValue {
  const ctx = useContext(VaultContext);
  if (!ctx) throw new Error('useVault must be used within VaultProvider');
  return ctx;
}
