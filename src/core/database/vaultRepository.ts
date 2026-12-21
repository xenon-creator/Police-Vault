import JSZip from 'jszip';
import {
  type AuditEventEntity,
  type AudioNoteEntity,
  type CaseEntity,
  type DocumentEntity,
  type DocumentVersionEntity,
  type EvidenceCaptureEntity,
  type EvidenceItemEntity,
  type ForensicDatasetEntity,
  type ForensicRecordEntity,
  type ImportRecordEntity,
  type OcrResultEntity,
  type OsintResearchEntity,
  type RbacPolicySettings,
  type RbacUserEntity,
  type RegisterEntity,
  type RegisterRowEntity,
  type TemplateEntity,
  type TemplateFieldDef,
  type WorkflowTaskEntity,
} from '../types';
import { captureTimestamp, formatUtcDisplay, newId } from '../timeAndId';
import { decryptVaultBytes, encryptVaultBytes, sha256Bytes, sha256Text } from '../security/crypto';
import { createNextAuditEvent } from '../security/auditLogger';
import { buildDefaultRbacUsers, DEFAULT_RBAC_POLICY } from '../security/rbacManager';
import {
  inspectIncomingFile,
  MAX_DOC_BYTES,
  MAX_FORENSIC_BYTES,
  sanitizeFileName,
  type SanitizedImportReport,
} from '../security/importSanitizer';
import {
  deleteBlobByPath,
  getAllBlobRecords,
  readVaultBlobBytes,
  restoreEncryptedBlob,
  verifyObjectIntegrity,
  writeDerivativeBlob,
  writeOriginalBlob,
  type IntegrityCheckResult,
} from '../storage/vaultFileStore';
import { buildDefaultTemplates, detectFields } from '../../engines/builtInTemplates';
import { docxModelToPlainText, generateDocxBytes, readDocxBytes } from '../../engines/docxEngine';
import { htmlToDocxModel } from '../../engines/richDocEngine';
import { extractPdfText } from '../../engines/pdfRenderEngine';
import { generateRasterizedRedactedPdfBytes, generateRichPdfBytes, generateTextPdfBytes, type NormalizedRedactionRect } from '../../engines/pdfEngine';
import {
  parseCdrCsv,
  parseIpdrCsv,
  SYNTHETIC_FORENSIC_FIXTURES,
  type DataQualityReport,
} from '../../engines/forensicEngine';
import { createStampedDerivativeDataUrl, dataUrlToBytes } from '../../engines/ocrAndSpeechEngine';

const DB_STORAGE_KEY = 'police_vault_relational_store_v1';

export interface VaultDatabaseState {
  cases: CaseEntity[];
  documents: DocumentEntity[];
  documentVersions: DocumentVersionEntity[];
  importRecords: ImportRecordEntity[];
  evidenceItems: EvidenceItemEntity[];
  evidenceCaptures: EvidenceCaptureEntity[];
  ocrResults: OcrResultEntity[];
  templates: TemplateEntity[];
  registers: RegisterEntity[];
  registerRows: RegisterRowEntity[];
  workflowTasks: WorkflowTaskEntity[];
  auditEvents: AuditEventEntity[];
  forensicDatasets: ForensicDatasetEntity[];
  forensicRecords: ForensicRecordEntity[];
  audioNotes: AudioNoteEntity[];
  rbacUsers: RbacUserEntity[];
  rbacPolicy: RbacPolicySettings;
  osintResearch: OsintResearchEntity[];
}

export interface ImportedFileOutcome {
  importRecord: ImportRecordEntity;
  report: SanitizedImportReport;
  isDuplicateOfDocId: string | null;
  createdDocId: string | null;
}

export function createEmptyDatabase(): VaultDatabaseState {
  return {
    cases: [],
    documents: [],
    documentVersions: [],
    importRecords: [],
    evidenceItems: [],
    evidenceCaptures: [],
    ocrResults: [],
    templates: [],
    registers: [],
    registerRows: [],
    workflowTasks: [],
    auditEvents: [],
    forensicDatasets: [],
    forensicRecords: [],
    audioNotes: [],
    rbacUsers: [],
    rbacPolicy: { ...DEFAULT_RBAC_POLICY },
    osintResearch: [],
  };
}

export function loadDatabaseState(): VaultDatabaseState {
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY);
    if (!raw) return createEmptyDatabase();
    const parsed = JSON.parse(raw) as Partial<VaultDatabaseState>;
    return { ...createEmptyDatabase(), ...parsed };
  } catch {
    return createEmptyDatabase();
  }
}

export function persistDatabaseState(state: VaultDatabaseState): void {
  localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(state));
}

function buildDefaultRegisters(): RegisterEntity[] {
  const now = Date.now();
  const defs: Array<[string, string, string, string[]]> = [
    ['reg_inward_outward', 'Inward Register', 'INWARD', ['Date', 'Direction', 'From / To', 'Subject', 'Ref No', 'Remarks']],
    ['reg_outward', 'Outward Register', 'OUTWARD', ['Date', 'Outward No', 'To', 'Subject', 'Ref No', 'Mode', 'Remarks']],
    ['reg_visitor', 'Visitor Register', 'VISITOR', ['Date & Time', 'Visitor Name', 'ID Ref', 'Purpose', 'Met Officer', 'Out Time']],
    ['reg_duty', 'Duty Roster Register', 'DUTY', ['Date', 'Shift', 'Officer', 'Post / Beat', 'Briefing Notes']],
    ['reg_movement', 'Movement Register', 'MOVEMENT', ['Date', 'Officer', 'Departure Time', 'Destination', 'Purpose', 'Return Time']],
    ['reg_property', 'Property / Malkhana Register', 'PROPERTY', ['Date', 'Case Ref', 'Item Description', 'Seal / Hash Ref', 'Custodian']],
    ['reg_dispatch', 'Dispatch Register', 'DISPATCH', ['Date', 'Dispatch No', 'Addressee', 'Mode', 'Tracking / Ack']],
    ['reg_pending', 'Pending Work Register', 'PENDING_WORK', ['Date Logged', 'Case / File Ref', 'Pending Action', 'Assignee', 'Target Date']],
  ];
  return defs.map(([registerId, name, type, cols]) => ({
    registerId,
    name,
    type,
    columnsJson: JSON.stringify(cols),
    createdAt: now,
  }));
}

export async function ensureSeededDatabase(state: VaultDatabaseState): Promise<VaultDatabaseState> {
  let next = state;
  let changed = false;
  if (next.templates.length === 0) {
    const templates = await buildDefaultTemplates();
    next = { ...next, templates };
    changed = true;
  }
  if (next.registers.length === 0) {
    next = { ...next, registers: buildDefaultRegisters() };
    changed = true;
  } else if (!next.registers.some((r) => r.registerId === 'reg_outward')) {
    // Migration: split the combined Inward / Outward register into two registers.
    const now = Date.now();
    const renamed = next.registers.map((r) =>
      r.registerId === 'reg_inward_outward' && r.name === 'Inward / Outward Register'
        ? { ...r, name: 'Inward Register' }
        : r,
    );
    next = {
      ...next,
      registers: [
        ...renamed,
        {
          registerId: 'reg_outward',
          name: 'Outward Register',
          type: 'OUTWARD',
          columnsJson: JSON.stringify(['Date', 'Outward No', 'To', 'Subject', 'Ref No', 'Mode', 'Remarks']),
          createdAt: now,
        },
      ],
    };
    changed = true;
  }
  if (!next.rbacUsers || next.rbacUsers.length === 0) {
    next = { ...next, rbacUsers: buildDefaultRbacUsers('Duty Officer', 'Station Unit-01') };
    changed = true;
  }
  if (!next.rbacPolicy) {
    next = { ...next, rbacPolicy: { ...DEFAULT_RBAC_POLICY } };
    changed = true;
  }
  if (!next.osintResearch) {
    next = { ...next, osintResearch: [] };
    changed = true;
  }
  if (changed) {
    persistDatabaseState(next);
  }
  return next;
}

const DEFAULT_OFFICER_NAME = 'Duty Officer';
const DEFAULT_OFFICER_STATION = 'Station Unit-01';

export function syncLocalOfficerProfile(
  state: VaultDatabaseState,
  officerName: string,
  station: string,
): VaultDatabaseState {
  const cleanName = officerName.trim();
  const cleanStation = station.trim();
  // Placeholder defaults are not real profile data. Never copy them into RBAC users.
  const usableName = cleanName && cleanName !== DEFAULT_OFFICER_NAME ? cleanName : '';
  const usableStation =
    cleanStation && cleanStation !== DEFAULT_OFFICER_STATION ? cleanStation : '';
  if (!usableName && !usableStation) return state;
  let changed = false;
  const rbacUsers = (state.rbacUsers ?? []).map((u) => {
    if (u.userId !== 'usr_primary_officer') return u;
    // Only fill a blank or still-default field. Never overwrite a custom name or station.
    const canReplaceName = !u.name.trim() || u.name === DEFAULT_OFFICER_NAME;
    const canReplaceStation =
      !u.station.trim() || u.station === DEFAULT_OFFICER_STATION;
    const nextName = usableName && canReplaceName ? usableName : u.name;
    const nextStation = usableStation && canReplaceStation ? usableStation : u.station;
    if (nextName === u.name && nextStation === u.station) return u;
    changed = true;
    return { ...u, name: nextName, station: nextStation };
  });
  return changed ? { ...state, rbacUsers } : state;
}

export async function appendAudit(
  state: VaultDatabaseState,
  actor: string,
  action: string,
  objectRef: string,
  detail: string,
  outcome: AuditEventEntity['outcome'] = 'SUCCESS',
): Promise<VaultDatabaseState> {
  const asc = [...state.auditEvents].sort((a, b) => a.seqNo - b.seqNo);
  const event = await createNextAuditEvent(asc, { actor, action, objectRef, detail, outcome });
  return {
    ...state,
    auditEvents: [event, ...state.auditEvents],
  };
}

export async function createCaseRecord(
  state: VaultDatabaseState,
  params: {
    crNo: string;
    station: string;
    type: string;
    assignedOfficer: string;
    tags: string;
    legalHold: boolean;
    notes: string;
    actor: string;
  },
): Promise<{ state: VaultDatabaseState; created: CaseEntity }> {
  const created: CaseEntity = {
    caseId: newId('case'),
    crNo: params.crNo.trim(),
    station: params.station.trim(),
    type: params.type.trim(),
    status: 'OPEN',
    assignedOfficer: params.assignedOfficer.trim(),
    createdAt: Date.now(),
    tags: params.tags.trim(),
    legalHold: params.legalHold,
    notes: params.notes.trim(),
  };
  let next: VaultDatabaseState = {
    ...state,
    cases: [created, ...state.cases],
  };
  next = await appendAudit(next, params.actor, 'CREATE', created.caseId, `Created case ${created.crNo} (${created.station})`);
  persistDatabaseState(next);
  return { state: next, created };
}

export async function toggleCaseLegalHold(
  state: VaultDatabaseState,
  caseId: string,
  actor: string,
): Promise<VaultDatabaseState> {
  const target = state.cases.find((c) => c.caseId === caseId);
  if (!target) return state;
  const updated = { ...target, legalHold: !target.legalHold };
  let next: VaultDatabaseState = {
    ...state,
    cases: state.cases.map((c) => (c.caseId === caseId ? updated : c)),
  };
  next = await appendAudit(next, actor, 'EDIT', caseId, `Legal hold set to ${updated.legalHold}`);
  persistDatabaseState(next);
  return next;
}

export async function linkDocumentToCase(
  state: VaultDatabaseState,
  docId: string,
  caseId: string,
  actor: string,
): Promise<VaultDatabaseState> {
  const doc = state.documents.find((d) => d.docId === docId);
  if (!doc) return state;
  let next: VaultDatabaseState = {
    ...state,
    documents: state.documents.map((d) =>
      d.docId === docId ? { ...d, caseId, updatedAt: Date.now() } : d,
    ),
  };
  next = await appendAudit(
    next,
    actor,
    'EDIT',
    docId,
    `Confirmed explicit link of document '${doc.title}' to case ${caseId}`,
  );
  persistDatabaseState(next);
  return next;
}

export async function saveScannedDocument(
  state: VaultDatabaseState,
  params: {
    title: string;
    pageDataUrls: string[];
    ocrTextsPerPage: string[];
    ocrConfidences: number[];
    ocrWordJsonPerPage: string[];
    languageLabel: string;
    caseId: string | null;
    actor: string;
  },
): Promise<{ state: VaultDatabaseState; doc: DocumentEntity }> {
  const docId = newId('doc');
  const now = Date.now();
  const versions: DocumentVersionEntity[] = [];
  const ocrs: OcrResultEntity[] = [];
  let firstOriginalPath = '';
  let firstOriginalSha = '';

  for (let idx = 0; idx < params.pageDataUrls.length; idx++) {
    const bytes = await dataUrlToBytes(params.pageDataUrls[idx]);
    const pageId = `${docId}_p${idx + 1}`;
    const blob = await writeOriginalBlob(pageId, 'jpg', bytes);
    if (idx === 0) {
      firstOriginalPath = blob.relativePath;
      firstOriginalSha = blob.sha256;
    }
    const verId = newId('ver');
    const rawText = params.ocrTextsPerPage[idx] ?? '';
    versions.push({
      versionId: verId,
      docId,
      parentVersionId: null,
      filePath: blob.relativePath,
      sha256: blob.sha256,
      parentSha256: null,
      createdAt: now,
      action: `ORIGINAL_SCAN_PAGE_${idx + 1}`,
      textSnapshot: rawText,
      appVersion: '1.0',
    });
    if (rawText.trim()) {
      ocrs.push({
        ocrId: newId('ocr'),
        docId,
        pageNo: idx + 1,
        lang: params.languageLabel,
        rawText,
        avgConfidence: params.ocrConfidences[idx] ?? -1,
        wordConfidenceJson: params.ocrWordJsonPerPage[idx] ?? '[]',
        correctedText: null,
        updatedAt: now,
      });
    }
  }

  const combinedText = params.ocrTextsPerPage.join('\n\n--- Page ---\n\n');
  const doc: DocumentEntity = {
    docId,
    caseId: params.caseId,
    title: params.title.trim() || `Scan ${formatUtcDisplay(now)}`,
    type: 'SCAN',
    mime: 'image/jpeg',
    originalPath: firstOriginalPath,
    originalSha256: firstOriginalSha,
    currentVersionId: versions[versions.length - 1].versionId,
    createdAt: now,
    updatedAt: now,
    ocrStatus: combinedText.trim() ? 'DONE' : 'NONE',
    searchableText: combinedText,
    tags: `scan,${params.languageLabel}`,
    integrityStatus: 'VERIFIED',
  };

  let next: VaultDatabaseState = {
    ...state,
    documents: [doc, ...state.documents],
    documentVersions: [...versions.reverse(), ...state.documentVersions],
    ocrResults: [...ocrs, ...state.ocrResults],
  };
  next = await appendAudit(
    next,
    params.actor,
    'CREATE',
    docId,
    `Saved ${params.pageDataUrls.length}-page scan (immutable originals SHA-256 ${firstOriginalSha.slice(0, 12)})`,
  );
  persistDatabaseState(next);
  return { state: next, doc };
}

export async function saveOcrCorrection(
  state: VaultDatabaseState,
  docId: string,
  pageNo: number,
  correctedText: string,
  actor: string,
  richHtml?: string | null,
): Promise<VaultDatabaseState> {
  const now = Date.now();
  const doc = state.documents.find((d) => d.docId === docId);
  if (!doc) return state;

  const existingOcr = state.ocrResults.find((o) => o.docId === docId && o.pageNo === pageNo);
  let nextOcrs: OcrResultEntity[];
  if (existingOcr) {
    nextOcrs = state.ocrResults.map((o) =>
      o.ocrId === existingOcr.ocrId ? { ...o, correctedText, updatedAt: now } : o,
    );
  } else {
    nextOcrs = [
      ...state.ocrResults,
      {
        ocrId: newId('ocr'),
        docId,
        pageNo,
        lang: 'MANUAL',
        rawText: '',
        avgConfidence: -1,
        wordConfidenceJson: '[]',
        correctedText,
        updatedAt: now,
      },
    ];
  }

  const docOcrs = nextOcrs.filter((o) => o.docId === docId).sort((a, b) => a.pageNo - b.pageNo);
  const merged = docOcrs.map((o) => o.correctedText ?? o.rawText).join('\n\n');
  const docxModel = richHtml
    ? { ...htmlToDocxModel(richHtml, doc.title), headerText: doc.title }
    : { title: doc.title, paragraphs: merged.split('\n').map((line) => ({ text: line })) };
  const docxBytes = await generateDocxBytes(docxModel);
  const deriv = await writeDerivativeBlob(docId, doc.originalSha256, 'docx', docxBytes);
  const verId = newId('ver');
  const newVer: DocumentVersionEntity = {
    versionId: verId,
    docId,
    parentVersionId: doc.currentVersionId,
    filePath: deriv.relativePath,
    sha256: deriv.sha256,
    parentSha256: doc.originalSha256,
    createdAt: now,
    action: 'OCR_CORRECTED_DOCX',
    textSnapshot: merged,
    richHtml: richHtml ?? null,
    appVersion: '1.0',
  };

  let next: VaultDatabaseState = {
    ...state,
    ocrResults: nextOcrs,
    documentVersions: [newVer, ...state.documentVersions],
    documents: state.documents.map((d) =>
      d.docId === docId
        ? { ...d, currentVersionId: verId, updatedAt: now, ocrStatus: 'CORRECTED', searchableText: merged }
        : d,
    ),
  };
  next = await appendAudit(next, actor, 'EDIT', docId, `Saved OCR correction version ${verId} (raw OCR preserved)`);
  persistDatabaseState(next);
  return next;
}

export async function createOrUpdateDocumentFromText(
  state: VaultDatabaseState,
  params: {
    existingDocId: string | null;
    title: string;
    text: string;
    type: string;
    caseId: string | null;
    tags: string;
    actor: string;
    richHtml?: string | null;
  },
): Promise<{ state: VaultDatabaseState; doc: DocumentEntity }> {
  const now = Date.now();
  const paragraphs = params.text.split('\n').map((line, idx) => ({
    text: line,
    isHeading: idx === 0 && line.length < 80,
  }));
  const richHtml = params.richHtml ?? null;
  const docxModel = richHtml
    ? { ...htmlToDocxModel(richHtml, params.title), headerText: params.title }
    : { title: params.title, paragraphs };
  const docxBytes = await generateDocxBytes(docxModel);

  if (!params.existingDocId) {
    const docId = newId('doc');
    const origBlob = await writeOriginalBlob(docId, 'docx', docxBytes);
    const verId = newId('ver');
    const ver: DocumentVersionEntity = {
      versionId: verId,
      docId,
      parentVersionId: null,
      filePath: origBlob.relativePath,
      sha256: origBlob.sha256,
      parentSha256: null,
      createdAt: now,
      action: `CREATED_${params.type}`,
      textSnapshot: params.text,
      richHtml,
      appVersion: '1.0',
    };
    const doc: DocumentEntity = {
      docId,
      caseId: params.caseId,
      title: params.title,
      type: params.type,
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      originalPath: origBlob.relativePath,
      originalSha256: origBlob.sha256,
      currentVersionId: verId,
      createdAt: now,
      updatedAt: now,
      ocrStatus: 'NONE',
      searchableText: params.text,
      tags: params.tags,
      integrityStatus: 'VERIFIED',
    };
    let next: VaultDatabaseState = {
      ...state,
      documents: [doc, ...state.documents],
      documentVersions: [ver, ...state.documentVersions],
    };
    next = await appendAudit(next, params.actor, 'CREATE', docId, `Created ${params.type} document '${params.title}'`);
    persistDatabaseState(next);
    return { state: next, doc };
  }

  const existing = state.documents.find((d) => d.docId === params.existingDocId);
  if (!existing) throw new Error('Document not found');
  const deriv = await writeDerivativeBlob(existing.docId, existing.originalSha256, 'docx', docxBytes);
  const verId = newId('ver');
  const ver: DocumentVersionEntity = {
    versionId: verId,
    docId: existing.docId,
    parentVersionId: existing.currentVersionId,
    filePath: deriv.relativePath,
    sha256: deriv.sha256,
    parentSha256: existing.originalSha256,
    createdAt: now,
    action: 'DOCX_EDIT',
    textSnapshot: params.text,
    richHtml,
    appVersion: '1.0',
  };
  const updated: DocumentEntity = {
    ...existing,
    title: params.title,
    currentVersionId: verId,
    updatedAt: now,
    searchableText: params.text,
    tags: params.tags.trim() || existing.tags,
  };
  let next: VaultDatabaseState = {
    ...state,
    documents: state.documents.map((d) => (d.docId === existing.docId ? updated : d)),
    documentVersions: [ver, ...state.documentVersions],
  };
  next = await appendAudit(
    next,
    params.actor,
    'EDIT',
    existing.docId,
    `Saved new derivative version ${verId} for '${params.title}'`,
  );
  persistDatabaseState(next);
  return { state: next, doc: updated };
}

export interface ExportDraft {
  title?: string;
  text?: string;
  richHtml?: string | null;
}

export async function exportDocumentBytes(
  state: VaultDatabaseState,
  docId: string,
  asPdf: boolean,
  actor: string,
  draft?: ExportDraft | null,
): Promise<{ state: VaultDatabaseState; bytes: Uint8Array; fileName: string; mime: string }> {
  const doc = state.documents.find((d) => d.docId === docId);
  if (!doc) throw new Error('Document not found');
  const versions = state.documentVersions.filter((v) => v.docId === docId);
  const currentVer = versions.find((v) => v.versionId === doc.currentVersionId);
  const title = draft?.title?.trim() ? draft.title.trim() : doc.title;
  const safeBase = sanitizeFileName(title) || doc.docId;
  const richHtml = draft?.richHtml ?? currentVer?.richHtml ?? null;
  const storedText = currentVer?.textSnapshot?.trim() ? currentVer.textSnapshot : doc.searchableText;
  const text = draft?.text ?? storedText;
  const hasDraft = Boolean(draft);

  let bytes: Uint8Array;
  let fileName: string;
  let mime: string;

  if (asPdf) {
    if (!hasDraft && doc.type === 'PDF' && doc.originalPath.endsWith('.pdf.enc')) {
      bytes = await readVaultBlobBytes(doc.originalPath);
    } else if (richHtml) {
      bytes = generateRichPdfBytes(title, {
        ...htmlToDocxModel(richHtml, title),
        headerText: title,
      });
    } else {
      bytes = generateTextPdfBytes(title, text.split('\n'));
    }
    fileName = `${safeBase}.pdf`;
    mime = 'application/pdf';
  } else {
    const targetPath = currentVer?.filePath ?? doc.originalPath;
    if (richHtml) {
      bytes = await generateDocxBytes({
        ...htmlToDocxModel(richHtml, title),
        headerText: title,
      });
    } else if (!hasDraft && targetPath.endsWith('.docx.enc')) {
      bytes = await readVaultBlobBytes(targetPath);
    } else {
      bytes = await generateDocxBytes({
        title,
        paragraphs: text.split('\n').map((line) => ({ text: line })),
      });
    }
    fileName = `${safeBase}.docx`;
    mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }

  const next = await appendAudit(
    state,
    actor,
    'EXPORT',
    docId,
    `Exported ${fileName} (${bytes.byteLength} bytes)`,
  );
  persistDatabaseState(next);
  return { state: next, bytes, fileName, mime };
}

export async function exportRedactedPdf(
  state: VaultDatabaseState,
  docId: string,
  title: string,
  bodyText: string,
  redactions: NormalizedRedactionRect[],
  actor: string,
  richHtml?: string | null,
): Promise<{ state: VaultDatabaseState; bytes: Uint8Array; fileName: string }> {
  const doc = state.documents.find((d) => d.docId === docId);
  if (!doc) throw new Error('Document not found');
  const redactedBytes = richHtml
    ? generateRichPdfBytes(title, { ...htmlToDocxModel(richHtml, title), headerText: title }, {
        footerDisclaimer: 'Rasterized Redacted Derivative — Underlying text removed.',
        redactions,
      })
    : generateRasterizedRedactedPdfBytes(title, bodyText.split('\n'), redactions);
  const deriv = await writeDerivativeBlob(docId, doc.originalSha256, 'pdf', redactedBytes);
  const verId = newId('ver');
  const ver: DocumentVersionEntity = {
    versionId: verId,
    docId,
    parentVersionId: doc.currentVersionId,
    filePath: deriv.relativePath,
    sha256: deriv.sha256,
    parentSha256: doc.originalSha256,
    createdAt: Date.now(),
    action: 'REDACTED_RASTER_PDF',
    textSnapshot: `[Rasterized Redacted PDF - ${redactions.length} region(s) masked]`,
    appVersion: '1.0',
  };
  let next: VaultDatabaseState = {
    ...state,
    documentVersions: [ver, ...state.documentVersions],
  };
  next = await appendAudit(
    next,
    actor,
    'EXPORT',
    docId,
    `Exported rasterized redacted PDF (${redactions.length} region(s)); original untouched`,
  );
  persistDatabaseState(next);
  return {
    state: next,
    bytes: redactedBytes,
    fileName: `${sanitizeFileName(doc.title)}_redacted.pdf`,
  };
}

export async function importExternalFile(
  state: VaultDatabaseState,
  file: File,
  sourceLabel: string,
  actor: string,
): Promise<{ state: VaultDatabaseState; outcome: ImportedFileOutcome }> {
  const ab = await file.arrayBuffer();
  const bytes = new Uint8Array(ab);
  const isForensic = /\.(csv|json)$/i.test(file.name);
  const report = await inspectIncomingFile(
    bytes,
    file.name,
    file.type || undefined,
    isForensic ? MAX_FORENSIC_BYTES : MAX_DOC_BYTES,
  );
  const now = Date.now();

  if (!report.accepted) {
    const rec: ImportRecordEntity = {
      importId: newId('imp'),
      sourceName: sourceLabel,
      originalFileName: report.sanitizedFileName,
      mime: file.type || 'application/octet-stream',
      detectedType: report.detectedKind,
      sizeBytes: report.sizeBytes,
      sha256: report.sha256,
      importedAt: now,
      status: 'REJECTED',
      reason: report.rejectionReason ?? 'Validation failed',
      routedDocId: null,
    };
    let next: VaultDatabaseState = {
      ...state,
      importRecords: [rec, ...state.importRecords],
    };
    next = await appendAudit(
      next,
      actor,
      'IMPORT',
      rec.importId,
      `Rejected ${report.sanitizedFileName}: ${rec.reason}`,
      'DENIED',
    );
    persistDatabaseState(next);
    return {
      state: next,
      outcome: { importRecord: rec, report, isDuplicateOfDocId: null, createdDocId: null },
    };
  }

  const duplicateDoc = state.documents.find((d) => d.originalSha256 === report.sha256);
  const docId = newId('doc');
  const extMap: Record<string, string> = {
    PDF: 'pdf',
    DOCX: 'docx',
    JPEG: 'jpg',
    PNG: 'png',
    WEBP: 'webp',
    CSV: 'csv',
    JSON: 'json',
    TEXT: 'txt',
  };
  const ext = extMap[report.detectedKind] ?? 'bin';
  const stored = await writeOriginalBlob(docId, ext, bytes);

  let extractedText = '';
  if (report.detectedKind === 'DOCX') {
    try {
      const model = await readDocxBytes(bytes, report.sanitizedFileName);
      extractedText = docxModelToPlainText(model);
    } catch {
      extractedText = '';
    }
  } else if (report.detectedKind === 'PDF') {
    try {
      const pdfInfo = await extractPdfText(bytes);
      extractedText = pdfInfo.text;
    } catch {
      extractedText = '';
    }
  } else if (['TEXT', 'CSV', 'JSON'].includes(report.detectedKind)) {
    extractedText = new TextDecoder('utf-8').decode(bytes.subarray(0, 100_000));
  }

  const verId = newId('ver');
  const ver: DocumentVersionEntity = {
    versionId: verId,
    docId,
    parentVersionId: null,
    filePath: stored.relativePath,
    sha256: stored.sha256,
    parentSha256: null,
    createdAt: now,
    action: `IMPORT_${sourceLabel}`,
    textSnapshot: extractedText,
    appVersion: '1.0',
  };
  const doc: DocumentEntity = {
    docId,
    caseId: null,
    title: report.sanitizedFileName,
    type: report.detectedKind,
    mime: file.type || 'application/octet-stream',
    originalPath: stored.relativePath,
    originalSha256: stored.sha256,
    currentVersionId: verId,
    createdAt: now,
    updatedAt: now,
    ocrStatus: 'NONE',
    searchableText: extractedText,
    tags: `imported,${sourceLabel},${report.detectedKind.toLowerCase()}`,
    integrityStatus: 'VERIFIED',
  };

  const status = duplicateDoc ? 'DUPLICATE' : 'ACCEPTED';
  const reasonParts: string[] = [];
  if (duplicateDoc) reasonParts.push(`Exact SHA-256 match with '${duplicateDoc.title}'.`);
  if (report.warnings.length > 0) reasonParts.push(report.warnings.join(' '));
  if (reasonParts.length === 0) reasonParts.push('Validated and encrypted into immutable originals.');

  const rec: ImportRecordEntity = {
    importId: newId('imp'),
    sourceName: sourceLabel,
    originalFileName: report.sanitizedFileName,
    mime: doc.mime,
    detectedType: report.detectedKind,
    sizeBytes: report.sizeBytes,
    sha256: report.sha256,
    importedAt: now,
    status,
    reason: reasonParts.join(' '),
    routedDocId: docId,
  };

  let next: VaultDatabaseState = {
    ...state,
    documents: [doc, ...state.documents],
    documentVersions: [ver, ...state.documentVersions],
    importRecords: [rec, ...state.importRecords],
  };
  next = await appendAudit(
    next,
    actor,
    'IMPORT',
    docId,
    `Imported ${report.sanitizedFileName} (${status}, SHA-256 ${report.sha256.slice(0, 12)})`,
  );
  persistDatabaseState(next);
  return {
    state: next,
    outcome: { importRecord: rec, report, isDuplicateOfDocId: duplicateDoc?.docId ?? null, createdDocId: docId },
  };
}

export async function saveEvidenceCapture(
  state: VaultDatabaseState,
  params: {
    imageDataUrl: string;
    lat: number | null;
    lon: number | null;
    accuracyM: number | null;
    locationSource: string;
    isMockLocation: boolean;
    landmarkLabel: string | null;
    landmarkStatus: string;
    landmarkSource: string | null;
    manualLandmarkNote: string;
    notes: string;
    caseId: string | null;
    officerRef: string;
  },
): Promise<{ state: VaultDatabaseState; capture: EvidenceCaptureEntity }> {
  const captureId = newId('cap');
  const ts = captureTimestamp();
  const origBytes = await dataUrlToBytes(params.imageDataUrl);
  const origBlob = await writeOriginalBlob(captureId, 'jpg', origBytes);

  const stampedUrl = await createStampedDerivativeDataUrl({
    originalDataUrl: params.imageDataUrl,
    captureId,
    tsDisplay: ts.deviceTimeRaw,
    lat: params.lat,
    lon: params.lon,
    accuracyM: params.accuracyM,
    locationSource: params.locationSource,
    origSha: origBlob.sha256,
  });
  const stampedBytes = await dataUrlToBytes(stampedUrl);
  const derivBlob = await writeDerivativeBlob(captureId, origBlob.sha256, 'jpg', stampedBytes);

  const entity: EvidenceCaptureEntity = {
    captureId,
    caseId: params.caseId,
    incidentId: `INC-${Math.floor(ts.utcMillis / 1000)}`,
    originalPath: origBlob.relativePath,
    originalSha256: origBlob.sha256,
    stampedDerivativePath: derivBlob.relativePath,
    stampedDerivativeSha256: derivBlob.sha256,
    capturedAt: ts.utcMillis,
    tzOffset: ts.tzOffset,
    deviceTimeRaw: ts.deviceTimeRaw,
    clockFlag: ts.clockFlag,
    lat: params.lat,
    lon: params.lon,
    accuracyM: params.accuracyM,
    locationSource: params.locationSource,
    isMockLocation: params.isMockLocation,
    landmarkLabel: params.landmarkLabel,
    landmarkStatus: params.landmarkStatus,
    landmarkSource: params.landmarkSource,
    manualLandmarkNote: params.manualLandmarkNote,
    notes: params.notes,
    officerRef: params.officerRef,
  };

  let next: VaultDatabaseState = {
    ...state,
    evidenceCaptures: [entity, ...state.evidenceCaptures],
  };
  next = await appendAudit(
    next,
    params.officerRef,
    'CREATE',
    captureId,
    `Captured evidence photo (mode=${params.locationSource}, SHA-256 ${origBlob.sha256.slice(0, 12)}, stamped derivative ${derivBlob.sha256.slice(0, 12)})`,
  );
  persistDatabaseState(next);
  return { state: next, capture: entity };
}

export async function importEvidenceFile(
  state: VaultDatabaseState,
  file: File,
  caseId: string | null,
  actor: string,
): Promise<{ state: VaultDatabaseState; item: EvidenceItemEntity }> {
  const ab = await file.arrayBuffer();
  const bytes = new Uint8Array(ab);
  const sha = await sha256Bytes(bytes);
  const evId = newId('ev');
  const ext = file.name.includes('.') ? file.name.split('.').pop() || 'dat' : 'dat';
  const blob = await writeOriginalBlob(evId, ext, bytes);
  const kind = file.type.startsWith('image/')
    ? 'PHOTO'
    : file.type.startsWith('video/')
      ? 'VIDEO'
      : file.type.startsWith('audio/')
        ? 'AUDIO'
        : 'FILE';
  const item: EvidenceItemEntity = {
    evidenceId: evId,
    caseId,
    kind,
    title: file.name || `Evidence ${evId}`,
    originalPath: blob.relativePath,
    sha256: sha,
    importedAt: Date.now(),
    metadataJson: JSON.stringify({ sizeBytes: bytes.byteLength, mime: file.type || 'application/octet-stream' }),
    immutable: true,
    integrityStatus: 'VERIFIED',
  };
  let next: VaultDatabaseState = {
    ...state,
    evidenceItems: [item, ...state.evidenceItems],
  };
  next = await appendAudit(
    next,
    actor,
    'IMPORT',
    evId,
    `Imported immutable evidence '${item.title}' (SHA-256 ${sha.slice(0, 12)})`,
  );
  persistDatabaseState(next);
  return { state: next, item };
}

export async function verifyAndAuditObject(
  state: VaultDatabaseState,
  objectId: string,
  relativePath: string,
  expectedSha256: string,
  actor: string,
): Promise<{ state: VaultDatabaseState; result: IntegrityCheckResult }> {
  const result = await verifyObjectIntegrity(relativePath, expectedSha256);
  const next = await appendAudit(
    state,
    actor,
    'VERIFY',
    objectId,
    result.message,
    result.matches ? 'SUCCESS' : 'TAMPER_DETECTED',
  );
  persistDatabaseState(next);
  return { state: next, result };
}

export async function addRegisterRow(
  state: VaultDatabaseState,
  registerId: string,
  values: Record<string, string>,
  actor: string,
): Promise<VaultDatabaseState> {
  const existing = state.registerRows.filter((r) => r.registerId === registerId);
  const nextSerial = existing.reduce((max, r) => Math.max(max, r.serialNo), 0) + 1;
  const now = Date.now();
  const row: RegisterRowEntity = {
    rowId: newId('row'),
    registerId,
    serialNo: nextSerial,
    valuesJson: JSON.stringify(values),
    editedAt: now,
    historyJson: JSON.stringify([]),
  };
  let next: VaultDatabaseState = {
    ...state,
    registerRows: [row, ...state.registerRows],
  };
  next = await appendAudit(next, actor, 'CREATE', `${registerId}#${nextSerial}`, `Added register entry #${nextSerial}`);
  persistDatabaseState(next);
  return next;
}

export async function createCustomTemplate(
  state: VaultDatabaseState,
  name: string,
  category: string,
  body: string,
  actor: string,
  fieldsOverride?: TemplateFieldDef[],
  scope: TemplateEntity['scope'] = 'PERSONAL',
): Promise<VaultDatabaseState> {
  const fields = fieldsOverride && fieldsOverride.length > 0 ? fieldsOverride : detectFields(body);
  const checksum = await sha256Text(body);
  const tpl: TemplateEntity = {
    templateId: newId('tpl'),
    name: name.trim(),
    category: category.trim() || 'Custom',
    version: 1,
    effectiveDate: formatUtcDisplay(Date.now()).slice(0, 10),
    owner: actor,
    checksum,
    bodyTemplate: body,
    fieldsJson: JSON.stringify(fields),
    isBuiltIn: false,
    scope,
  };
  let next: VaultDatabaseState = {
    ...state,
    templates: [...state.templates, tpl],
  };
  next = await appendAudit(next, actor, 'CREATE', tpl.templateId, `Created custom template '${tpl.name}' (${scope})`);
  persistDatabaseState(next);
  return next;
}

export async function upsertWorkflowTask(
  state: VaultDatabaseState,
  task: WorkflowTaskEntity,
  actor: string,
): Promise<VaultDatabaseState> {
  const exists = state.workflowTasks.some((t) => t.taskId === task.taskId);
  const workflowTasks = exists
    ? state.workflowTasks.map((t) => (t.taskId === task.taskId ? task : t))
    : [task, ...state.workflowTasks];
  let next: VaultDatabaseState = { ...state, workflowTasks };
  next = await appendAudit(next, actor, 'EDIT', task.taskId, `Task '${task.title}' -> ${task.status}`);
  persistDatabaseState(next);
  return next;
}

export async function saveAudioNote(
  state: VaultDatabaseState,
  params: {
    subject: string;
    audioBytes: Uint8Array;
    durationMs: number;
    transcriptDraft: string;
    caseId: string | null;
    actor: string;
  },
): Promise<{ state: VaultDatabaseState; note: AudioNoteEntity }> {
  const noteId = newId('audnote');
  const blob = await writeOriginalBlob(noteId, 'webm', params.audioBytes);
  const note: AudioNoteEntity = {
    noteId,
    caseId: params.caseId,
    subject: params.subject.trim() || 'Voice Note',
    filePath: blob.relativePath,
    sha256: blob.sha256,
    durationMs: params.durationMs,
    transcriptDraft: params.transcriptDraft,
    createdAt: Date.now(),
  };
  let next: VaultDatabaseState = {
    ...state,
    audioNotes: [note, ...state.audioNotes],
  };
  next = await appendAudit(
    next,
    params.actor,
    'CREATE',
    noteId,
    `Recorded audio note '${note.subject}' (SHA-256 ${blob.sha256.slice(0, 12)})`,
  );
  persistDatabaseState(next);
  return { state: next, note };
}

export async function importForensicCsvText(
  state: VaultDatabaseState,
  params: {
    title: string;
    kind: ForensicDatasetEntity['kind'];
    provider: string;
    authority: string;
    csvText: string;
    actor: string;
  },
): Promise<{ state: VaultDatabaseState; dataset: ForensicDatasetEntity }> {
  const dsId = newId('fds');
  const bytes = new TextEncoder().encode(params.csvText);
  const blob = await writeOriginalBlob(dsId, 'csv', bytes);
  const now = Date.now();
  const records: ForensicRecordEntity[] = [];
  let qualityReport: DataQualityReport;

  if (params.kind === 'CDR') {
    const res = parseCdrCsv(params.title, params.csvText);
    qualityReport = res.qualityReport;
    for (const r of res.rows) {
      records.push({
        recordId: newId('frec'),
        datasetId: dsId,
        sourceFile: r.sourceFile,
        rowOrPage: r.rowNo,
        rawJson: JSON.stringify(r),
        normalizedJson: JSON.stringify(r),
        tsUtc: r.tsUtcMillis,
        tsOriginal: r.tsOriginal,
        tzOffset: r.tzOffset,
      });
    }
  } else if (params.kind === 'IPDR') {
    const res = parseIpdrCsv(params.title, params.csvText);
    qualityReport = res.qualityReport;
    for (const r of res.rows) {
      records.push({
        recordId: newId('frec'),
        datasetId: dsId,
        sourceFile: r.sourceFile,
        rowOrPage: r.rowNo,
        rawJson: JSON.stringify(r),
        normalizedJson: JSON.stringify(r),
        tsUtc: r.tsUtcMillis,
        tsOriginal: r.tsOriginal,
        tzOffset: r.tzOffset,
      });
    }
  } else {
    const count = Math.max(0, params.csvText.split(/\r?\n/).filter((l) => l.trim()).length - 1);
    qualityReport = {
      totalRows: count,
      parsedRows: count,
      rejectedRows: 0,
      duplicateRows: 0,
      missingTimestampRows: 0,
      invalidNumberRows: 0,
      timezoneAmbiguityCount: 0,
      rowErrors: [],
    };
    records.push({
      recordId: newId('frec'),
      datasetId: dsId,
      sourceFile: params.title,
      rowOrPage: 1,
      rawJson: params.csvText,
      normalizedJson: params.csvText,
      tsUtc: now,
      tsOriginal: formatUtcDisplay(now),
      tzOffset: '+00:00',
    });
  }

  const dataset: ForensicDatasetEntity = {
    datasetId: dsId,
    caseId: null,
    kind: params.kind,
    title: params.title,
    provider: params.provider,
    requestingAuthority: params.authority,
    receiptDate: formatUtcDisplay(now).slice(0, 10),
    scopeNotes: 'Imported into immutable forensic vault; derived analytics only.',
    sha256: blob.sha256,
    importProfile: 'CSV_AUTO_V1',
    qualityReportJson: JSON.stringify(qualityReport),
    importedAt: now,
  };

  let next: VaultDatabaseState = {
    ...state,
    forensicDatasets: [dataset, ...state.forensicDatasets],
    forensicRecords: [...state.forensicRecords, ...records],
  };
  next = await appendAudit(
    next,
    params.actor,
    'IMPORT',
    dsId,
    `Imported forensic dataset '${params.title}' (${params.kind}, ${records.length} normalized rows)`,
  );
  persistDatabaseState(next);
  return { state: next, dataset };
}

export async function loadSyntheticForensicFixtures(
  state: VaultDatabaseState,
  actor: string,
): Promise<VaultDatabaseState> {
  let next = state;
  const r1 = await importForensicCsvText(next, {
    title: '[SYNTHETIC TEST DATA] Sample CDR Set',
    kind: 'CDR',
    provider: 'SynthTel (Rule R12 Fixture)',
    authority: 'Synthetic Validation',
    csvText: SYNTHETIC_FORENSIC_FIXTURES.sampleCdrCsv,
    actor,
  });
  next = r1.state;
  const r2 = await importForensicCsvText(next, {
    title: '[SYNTHETIC TEST DATA] Sample IPDR Set',
    kind: 'IPDR',
    provider: 'SynthNet (Rule R12 Fixture)',
    authority: 'Synthetic Validation',
    csvText: SYNTHETIC_FORENSIC_FIXTURES.sampleIpdrCsv,
    actor,
  });
  next = r2.state;
  const r3 = await importForensicCsvText(next, {
    title: '[SYNTHETIC TEST DATA] Tower Reference Table',
    kind: 'TOWER_REF',
    provider: 'SynthTel (Rule R12 Fixture)',
    authority: 'Synthetic Validation',
    csvText: SYNTHETIC_FORENSIC_FIXTURES.sampleTowerRefCsv,
    actor,
  });
  return r3.state;
}

export async function createEncryptedBackupArchive(
  state: VaultDatabaseState,
  actor: string,
): Promise<{ state: VaultDatabaseState; archiveBytes: Uint8Array; fileCount: number }> {
  const zip = new JSZip();
  const blobs = await getAllBlobRecords();
  const manifest: string[] = [];

  for (const b of blobs) {
    const sha = await sha256Bytes(b.encryptedBytes);
    manifest.push(`${b.path}|${sha}|${b.encryptedBytes.byteLength}`);
    zip.file(`files/${b.path}`, b.encryptedBytes);
  }
  const dbJson = JSON.stringify(state);
  const dbBytes = new TextEncoder().encode(dbJson);
  zip.file('vault_db.json', dbBytes);
  manifest.push(`vault_db.json|${await sha256Bytes(dbBytes)}|${dbBytes.byteLength}`);
  zip.file('manifest.txt', manifest.join('\n'));

  const plainZip = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  const encryptedArchive = await encryptVaultBytes(plainZip);
  const next = await appendAudit(
    state,
    actor,
    'BACKUP',
    newId('bkp'),
    `Created encrypted backup archive (${manifest.length} vault files)`,
  );
  persistDatabaseState(next);
  return { state: next, archiveBytes: encryptedArchive, fileCount: manifest.length };
}

async function verifyArchiveManifest(zip: JSZip): Promise<number> {
  const manifestFile = zip.file('manifest.txt');
  if (!manifestFile) throw new Error('Manifest missing inside backup archive.');
  const manifestText = await manifestFile.async('string');
  const lines = manifestText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) throw new Error('Backup manifest is empty.');
  const seen = new Set<string>();
  for (const line of lines) {
    const match = line.match(/^(.*)\|([0-9a-fA-F]{64})\|(\d+)$/);
    if (!match) throw new Error(`Malformed manifest entry: ${line.slice(0, 60)}`);
    const [, entryPath, expectedSha, sizeText] = match;
    const entry = zip.file(entryPath) ?? zip.file(`files/${entryPath}`);
    if (!entry || entry.dir) throw new Error(`Manifest entry missing from archive: ${entryPath}`);
    const bytes = await entry.async('uint8array');
    const actualSha = await sha256Bytes(bytes);
    if (actualSha !== expectedSha.toLowerCase()) {
      throw new Error(`Manifest hash mismatch for ${entryPath}.`);
    }
    const declaredSize = Number(sizeText);
    const legacyCharLength =
      entryPath === 'vault_db.json' ? new TextDecoder().decode(bytes).length : -1;
    if (bytes.byteLength !== declaredSize && legacyCharLength !== declaredSize) {
      throw new Error(`Manifest size mismatch for ${entryPath}.`);
    }
    seen.add(entryPath);
  }
  if (!seen.has('vault_db.json') || !zip.file('vault_db.json')) {
    throw new Error('Backup manifest does not include vault_db.json.');
  }
  return seen.size;
}

export async function verifyBackupRestoreDrill(
  state: VaultDatabaseState,
  archiveBytes: Uint8Array,
  actor: string,
): Promise<{ state: VaultDatabaseState; message: string; ok: boolean }> {
  try {
    const plainZip = await decryptVaultBytes(archiveBytes);
    const zip = await JSZip.loadAsync(plainZip);
    const verifiedEntries = await verifyArchiveManifest(zip);
    const msg = `Restore drill passed: AES-GCM decryption and ${verifiedEntries} manifest hash(es) verified.`;
    const next = await appendAudit(state, actor, 'BACKUP', 'restore_drill', msg, 'SUCCESS');
    persistDatabaseState(next);
    return { state: next, message: msg, ok: true };
  } catch (err) {
    const msg = `Restore drill failed: ${err instanceof Error ? err.message : 'corrupt archive'}`;
    const next = await appendAudit(state, actor, 'BACKUP', 'restore_drill', msg, 'FAILED');
    persistDatabaseState(next);
    return { state: next, message: msg, ok: false };
  }
}

export async function importEncryptedBackupArchive(
  state: VaultDatabaseState,
  archiveBytes: Uint8Array,
  actor: string,
): Promise<{ state: VaultDatabaseState; message: string; ok: boolean }> {
  try {
    const plainZip = await decryptVaultBytes(archiveBytes);
    const zip = await JSZip.loadAsync(plainZip);
    const dbEntry = zip.file('vault_db.json');
    const manifestEntry = zip.file('manifest.txt');
    if (!dbEntry || !manifestEntry) {
      throw new Error('Archive missing vault_db.json or manifest.txt');
    }
    await verifyArchiveManifest(zip);
    const importedDb = JSON.parse(await dbEntry.async('string')) as Partial<VaultDatabaseState>;

    // Verify every entry against the SHA-256 manifest before importing anything.
    const manifestText = await manifestEntry.async('string');
    const manifestHashes = new Map<string, string>();
    for (const line of manifestText.split(/\r?\n/)) {
      const [entryPath, sha] = line.split('|');
      if (entryPath && sha) manifestHashes.set(entryPath, sha);
    }
    const mismatches: string[] = [];
    const checkManifest = async (entryPath: string, bytes: Uint8Array) => {
      const expected = manifestHashes.get(entryPath);
      if (!expected) {
        mismatches.push(`${entryPath} (missing from manifest)`);
        return;
      }
      const actual = await sha256Bytes(bytes);
      if (actual !== expected) mismatches.push(entryPath);
    };
    await checkManifest('vault_db.json', await dbEntry.async('uint8array'));
    const stagedBlobs: Array<{ relPath: string; encBytes: Uint8Array }> = [];
    for (const [entryPath, fileObj] of Object.entries(zip.files)) {
      if (!fileObj.dir && entryPath.startsWith('files/')) {
        const relPath = entryPath.slice('files/'.length);
        const encBytes = await fileObj.async('uint8array');
        await checkManifest(relPath, encBytes);
        stagedBlobs.push({ relPath, encBytes });
      }
    }
    if (mismatches.length > 0) {
      throw new Error(
        `Integrity check failed for ${mismatches.length} entry(ies): ${mismatches.slice(0, 3).join(', ')}`,
      );
    }

    let blobsRestored = 0;
    for (const { relPath, encBytes } of stagedBlobs) {
      await restoreEncryptedBlob(relPath, encBytes);
      blobsRestored += 1;
    }

    const mergeById = <T>(existing: T[], incoming: T[] | undefined, keyFn: (x: T) => string): T[] => {
      if (!incoming || incoming.length === 0) return existing;
      const seen = new Set(existing.map(keyFn));
      const extras = incoming.filter((item) => !seen.has(keyFn(item)));
      return [...extras, ...existing];
    };

    let next: VaultDatabaseState = {
      ...state,
      cases: mergeById(state.cases, importedDb.cases, (c) => c.caseId),
      documents: mergeById(state.documents, importedDb.documents, (d) => d.docId),
      documentVersions: mergeById(state.documentVersions, importedDb.documentVersions, (v) => v.versionId),
      evidenceItems: mergeById(state.evidenceItems, importedDb.evidenceItems, (e) => e.evidenceId),
      evidenceCaptures: mergeById(state.evidenceCaptures, importedDb.evidenceCaptures, (c) => c.captureId),
      ocrResults: mergeById(state.ocrResults, importedDb.ocrResults, (o) => o.ocrId),
      templates: mergeById(state.templates, importedDb.templates, (t) => t.templateId),
      registers: mergeById(state.registers, importedDb.registers, (r) => r.registerId),
      registerRows: mergeById(state.registerRows, importedDb.registerRows, (r) => r.rowId),
      workflowTasks: mergeById(state.workflowTasks, importedDb.workflowTasks, (w) => w.taskId),
      audioNotes: mergeById(state.audioNotes, importedDb.audioNotes, (a) => a.noteId),
      osintResearch: mergeById(state.osintResearch ?? [], importedDb.osintResearch, (r) => r.researchId),
      importRecords: mergeById(state.importRecords, importedDb.importRecords, (r) => r.importId),
      forensicDatasets: mergeById(state.forensicDatasets, importedDb.forensicDatasets, (d) => d.datasetId),
      forensicRecords: mergeById(state.forensicRecords, importedDb.forensicRecords, (r) => r.recordId),
      rbacUsers: mergeById(state.rbacUsers, importedDb.rbacUsers, (u) => u.userId),
      rbacPolicy: importedDb.rbacPolicy ?? state.rbacPolicy,
    };
    const msg = `Device-to-device .pvault merge complete: restored ${blobsRestored} encrypted blob(s); duplicates preserved safely.`;
    next = await appendAudit(next, actor, 'BACKUP_IMPORT', 'pvault_transfer', msg, 'SUCCESS');
    persistDatabaseState(next);
    return { state: next, message: msg, ok: true };
  } catch (err) {
    const msg = `Encrypted package import failed: ${err instanceof Error ? err.message : 'decrypt error'}`;
    const next = await appendAudit(state, actor, 'BACKUP_IMPORT', 'pvault_transfer', msg, 'FAILED');
    persistDatabaseState(next);
    return { state: next, message: msg, ok: false };
  }
}

export async function toggleDocumentFavorite(
  state: VaultDatabaseState,
  docId: string,
  actor: string,
): Promise<VaultDatabaseState> {
  const target = state.documents.find((d) => d.docId === docId);
  if (!target) return state;
  const nextFav = !target.isFavorite;
  let next: VaultDatabaseState = {
    ...state,
    documents: state.documents.map((d) => (d.docId === docId ? { ...d, isFavorite: nextFav } : d)),
  };
  next = await appendAudit(next, actor, 'EDIT', docId, `${nextFav ? 'Starred' : 'Unstarred'} document '${target.title}'`);
  persistDatabaseState(next);
  return next;
}

export async function setDocumentFolder(
  state: VaultDatabaseState,
  docId: string,
  folder: string,
  actor: string,
): Promise<VaultDatabaseState> {
  const target = state.documents.find((d) => d.docId === docId);
  if (!target) return state;
  const cleanFolder = folder.trim() || 'General';
  let next: VaultDatabaseState = {
    ...state,
    documents: state.documents.map((d) => (d.docId === docId ? { ...d, folder: cleanFolder } : d)),
  };
  next = await appendAudit(next, actor, 'EDIT', docId, `Moved document '${target.title}' to folder '${cleanFolder}'`);
  persistDatabaseState(next);
  return next;
}

export async function secureDeleteDocument(
  state: VaultDatabaseState,
  docId: string,
  reason: string,
  actor: string,
): Promise<{ state: VaultDatabaseState; deleted: boolean; message: string }> {
  const doc = state.documents.find((d) => d.docId === docId);
  if (!doc) return { state, deleted: false, message: 'Document not found.' };

  if (doc.caseId) {
    const linkedCase = state.cases.find((c) => c.caseId === doc.caseId);
    if (linkedCase?.legalHold) {
      const msg = `Blocked secure deletion of '${doc.title}': linked case ${linkedCase.crNo} is under Legal Hold.`;
      const next = await appendAudit(state, actor, 'DELETE', docId, msg, 'DENIED');
      persistDatabaseState(next);
      return { state: next, deleted: false, message: msg };
    }
  }

  const versions = state.documentVersions.filter((v) => v.docId === docId);
  await deleteBlobByPath(doc.originalPath);
  for (const v of versions) {
    await deleteBlobByPath(v.filePath);
  }

  let next: VaultDatabaseState = {
    ...state,
    documents: state.documents.filter((d) => d.docId !== docId),
    documentVersions: state.documentVersions.filter((v) => v.docId !== docId),
    ocrResults: state.ocrResults.filter((o) => o.docId !== docId),
  };
  const msg = `Securely deleted '${doc.title}' and ${versions.length} version blob(s). Reason: ${reason || 'Officer confirmed'}`;
  next = await appendAudit(next, actor, 'DELETE', docId, msg, 'SUCCESS');
  persistDatabaseState(next);
  return { state: next, deleted: true, message: msg };
}

export async function addRegisterCustomColumn(
  state: VaultDatabaseState,
  registerId: string,
  columnName: string,
  actor: string,
): Promise<VaultDatabaseState> {
  const clean = columnName.trim();
  if (!clean) return state;
  const target = state.registers.find((r) => r.registerId === registerId);
  if (!target) return state;
  const cols = JSON.parse(target.columnsJson) as string[];
  if (cols.some((c) => c.toLowerCase() === clean.toLowerCase())) return state;
  const updatedCols = [...cols, clean];
  let next: VaultDatabaseState = {
    ...state,
    registers: state.registers.map((r) =>
      r.registerId === registerId ? { ...r, columnsJson: JSON.stringify(updatedCols) } : r,
    ),
  };
  next = await appendAudit(next, actor, 'EDIT', registerId, `Added custom column '${clean}' to ${target.name}`);
  persistDatabaseState(next);
  return next;
}

export async function editRegisterRow(
  state: VaultDatabaseState,
  rowId: string,
  updatedValues: Record<string, string>,
  actor: string,
): Promise<VaultDatabaseState> {
  const row = state.registerRows.find((r) => r.rowId === rowId);
  if (!row) return state;
  const now = Date.now();
  let history: unknown[] = [];
  let prevValues: Record<string, string> = {};
  try {
    history = JSON.parse(row.historyJson) as unknown[];
  } catch {
    history = [];
  }
  try {
    prevValues = JSON.parse(row.valuesJson) as Record<string, string>;
  } catch {
    prevValues = {};
  }
  const nextHistory = [{ editedAt: now, actor, previous: prevValues }, ...history];
  let next: VaultDatabaseState = {
    ...state,
    registerRows: state.registerRows.map((r) =>
      r.rowId === rowId
        ? { ...r, valuesJson: JSON.stringify(updatedValues), editedAt: now, historyJson: JSON.stringify(nextHistory) }
        : r,
    ),
  };
  next = await appendAudit(next, actor, 'EDIT', `${row.registerId}#${row.serialNo}`, `Updated register row #${row.serialNo}`);
  persistDatabaseState(next);
  return next;
}

export async function upsertRbacUser(
  state: VaultDatabaseState,
  user: RbacUserEntity,
  actor: string,
): Promise<VaultDatabaseState> {
  const exists = state.rbacUsers.some((u) => u.userId === user.userId);
  const rbacUsers = exists
    ? state.rbacUsers.map((u) => (u.userId === user.userId ? user : u))
    : [user, ...state.rbacUsers];
  let next: VaultDatabaseState = { ...state, rbacUsers };
  next = await appendAudit(
    next,
    actor,
    'RBAC',
    user.userId,
    `${exists ? 'Updated' : 'Provisioned'} user '${user.name}' (${user.roleLevel}, station=${user.station}, status=${user.status})`,
  );
  persistDatabaseState(next);
  return next;
}

export async function updateRbacPolicy(
  state: VaultDatabaseState,
  policy: RbacPolicySettings,
  actor: string,
): Promise<VaultDatabaseState> {
  let next: VaultDatabaseState = { ...state, rbacPolicy: policy };
  next = await appendAudit(
    next,
    actor,
    'POLICY',
    'rbac_global_policy',
    `Updated policy: export=${policy.allowExport}, transfer=${policy.allowDeviceTransfer}, mfa=${policy.mfaRequired}, retention=${policy.retentionDays}d`,
  );
  persistDatabaseState(next);
  return next;
}

export async function upsertOsintResearch(
  state: VaultDatabaseState,
  item: OsintResearchEntity,
  actor: string,
): Promise<VaultDatabaseState> {
  const existing = state.osintResearch ?? [];
  const exists = existing.some((r) => r.researchId === item.researchId);
  const osintResearch = exists
    ? existing.map((r) => (r.researchId === item.researchId ? item : r))
    : [item, ...existing];
  let next: VaultDatabaseState = { ...state, osintResearch };
  next = await appendAudit(
    next,
    actor,
    'OSINT_RESEARCH',
    item.researchId,
    `${exists ? 'Updated' : 'Created'} offline OSINT research note '${item.title}' (auth=${item.authorizationRef || 'none'})`,
  );
  persistDatabaseState(next);
  return next;
}
