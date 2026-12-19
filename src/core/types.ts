export type CaseStatus = 'OPEN' | 'UNDER_REVIEW' | 'CLOSED';

export interface CaseEntity {
  caseId: string;
  crNo: string;
  station: string;
  type: string;
  status: CaseStatus;
  assignedOfficer: string;
  createdAt: number;
  tags: string;
  legalHold: boolean;
  notes: string;
}

export type DocumentType = 'SCAN' | 'DOCX' | 'PDF' | 'TEMPLATE_OUT' | 'TEXT' | 'JPEG' | 'PNG' | 'WEBP' | 'CSV' | 'JSON';
export type OcrStatus = 'NONE' | 'DONE' | 'CORRECTED';

export interface DocumentEntity {
  docId: string;
  caseId: string | null;
  title: string;
  type: string;
  mime: string;
  originalPath: string;
  originalSha256: string;
  currentVersionId: string;
  createdAt: number;
  updatedAt: number;
  ocrStatus: OcrStatus;
  searchableText: string;
  tags: string;
  integrityStatus: 'VERIFIED' | 'MISMATCH';
  isFavorite?: boolean;
  folder?: string;
}

export interface DocumentVersionEntity {
  versionId: string;
  docId: string;
  parentVersionId: string | null;
  filePath: string;
  sha256: string;
  parentSha256: string | null;
  createdAt: number;
  action: string;
  textSnapshot: string;
  richHtml?: string | null;
  appVersion: string;
}

export type ImportStatus = 'ACCEPTED' | 'DUPLICATE' | 'REJECTED';

export interface ImportRecordEntity {
  importId: string;
  sourceName: string;
  originalFileName: string;
  mime: string;
  detectedType: string;
  sizeBytes: number;
  sha256: string;
  importedAt: number;
  status: ImportStatus;
  reason: string;
  routedDocId: string | null;
}

export interface EvidenceItemEntity {
  evidenceId: string;
  caseId: string | null;
  kind: string;
  title: string;
  originalPath: string;
  sha256: string;
  importedAt: number;
  metadataJson: string;
  immutable: boolean;
  integrityStatus: string;
}

export interface EvidenceCaptureEntity {
  captureId: string;
  caseId: string | null;
  incidentId: string | null;
  originalPath: string;
  originalSha256: string;
  stampedDerivativePath: string | null;
  stampedDerivativeSha256: string | null;
  capturedAt: number;
  tzOffset: string;
  deviceTimeRaw: string;
  clockFlag: string;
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
  officerRef: string;
}

export interface OcrResultEntity {
  ocrId: string;
  docId: string;
  pageNo: number;
  lang: string;
  rawText: string;
  avgConfidence: number;
  wordConfidenceJson: string;
  correctedText: string | null;
  updatedAt: number;
}

export type TemplateFieldType =
  | 'TEXT'
  | 'DATE'
  | 'NUMBER'
  | 'MULTILINE'
  | 'SIGNATURE'
  | 'DROPDOWN'
  | 'CHECKBOX'
  | 'ATTACHMENT';

export interface TemplateFieldDef {
  key: string;
  label: string;
  type: TemplateFieldType;
  required: boolean;
  options?: string[];
  defaultValue?: string;
}

export interface TemplateEntity {
  templateId: string;
  name: string;
  category: string;
  version: number;
  effectiveDate: string;
  owner: string;
  checksum: string;
  bodyTemplate: string;
  fieldsJson: string;
  isBuiltIn: boolean;
  scope?: 'PERSONAL' | 'STATION' | 'DEPARTMENT';
}

export interface RegisterEntity {
  registerId: string;
  name: string;
  type: string;
  columnsJson: string;
  createdAt: number;
}

export interface RegisterRowEntity {
  rowId: string;
  registerId: string;
  serialNo: number;
  valuesJson: string;
  editedAt: number;
  historyJson: string;
}

export type WorkflowStatus = 'DRAFT' | 'REVIEW' | 'APPROVED' | 'DISPATCH' | 'COMPLETED';
export type TaskPriority = 'HIGH' | 'NORMAL' | 'LOW';

export interface WorkflowTaskEntity {
  taskId: string;
  title: string;
  linkedRecord: string | null;
  assignee: string;
  dueDate: number;
  status: WorkflowStatus;
  priority: TaskPriority;
  repeatRule: string;
  reviewComment: string;
}

export interface AuditEventEntity {
  auditId: string;
  seqNo: number;
  actor: string;
  action: string;
  objectRef: string;
  detail: string;
  timestamp: number;
  device: string;
  outcome: 'SUCCESS' | 'DENIED' | 'FAILED' | 'TAMPER_DETECTED';
  prevHash: string;
  entryHash: string;
}

export interface ForensicDatasetEntity {
  datasetId: string;
  caseId: string | null;
  kind: 'CDR' | 'IPDR' | 'TOWER_REF' | 'CELL_SITE' | 'TOWER_DUMP' | 'EXIF_BATCH';
  title: string;
  provider: string;
  requestingAuthority: string;
  receiptDate: string;
  scopeNotes: string;
  sha256: string;
  importProfile: string;
  qualityReportJson: string;
  importedAt: number;
}

export interface ForensicRecordEntity {
  recordId: string;
  datasetId: string;
  sourceFile: string;
  rowOrPage: number;
  rawJson: string;
  normalizedJson: string;
  tsUtc: number | null;
  tsOriginal: string;
  tzOffset: string;
}

export interface AudioNoteEntity {
  noteId: string;
  caseId: string | null;
  subject: string;
  filePath: string;
  sha256: string;
  durationMs: number;
  transcriptDraft: string;
  createdAt: number;
}

export type RbacRoleLevel =
  | 'L0_SUPER_ADMIN'
  | 'L1_DEPT_ADMIN'
  | 'L2_SENIOR_OFFICER'
  | 'L3_STATION_ADMIN'
  | 'L4_OFFICER'
  | 'L5_AUDITOR';

export type RbacPermission =
  | 'VIEW'
  | 'CREATE'
  | 'EDIT'
  | 'EXPORT'
  | 'SHARE'
  | 'DELETE_REQUEST'
  | 'APPROVE'
  | 'MANAGE_USERS'
  | 'FORENSIC_ANALYZER'
  | 'OSINT_MODULE';

export interface RbacUserEntity {
  userId: string;
  name: string;
  badgeOrId: string;
  roleLevel: RbacRoleLevel;
  department: string;
  commissionerate: string;
  station: string;
  permissions: RbacPermission[];
  assignedCaseIds: string[];
  status: 'ACTIVE' | 'PENDING' | 'SUSPENDED';
  grantedBy: string;
  expiresAt: number | null;
  createdAt: number;
}

export interface RbacPolicySettings {
  mfaRequired: boolean;
  allowExport: boolean;
  allowDeviceTransfer: boolean;
  retentionDays: number;
  offlineOnlyMode: boolean;
}

export type OsintTargetType = 'DOMAIN_URL' | 'IP' | 'EMAIL_USER' | 'PHONE_ID' | 'PUBLIC_NOTE';

export interface OsintResearchEntity {
  researchId: string;
  caseId: string | null;
  title: string;
  purpose: string;
  scope: string;
  authorizationRef: string;
  targetType: OsintTargetType;
  targetValue: string;
  observationsJson: string;
  analystNotes: string;
  verifiedByAnalyst: boolean;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

export type FontScaleMode = 'NORMAL' | 'LARGE' | 'XL';
export type UiLanguageMode = 'EN' | 'HI' | 'MR';

export interface SecuritySettings {
  isPinConfigured: boolean;
  pinHashB64: string;
  pinSaltB64: string;
  biometricEnabled: boolean;
  autoLockTimeoutSeconds: number;
  failedAttempts: number;
  lockedUntilElapsedMs: number;
  highContrastMode: boolean;
  reducedMotionMode: boolean;
  flagSecureEnabled: boolean;
  officerDisplayName: string;
  officerStation: string;
  officerRole: RbacRoleLevel;
  activeUserId?: string;
  fontScale?: FontScaleMode;
  uiLanguage?: UiLanguageMode;
  lowEndPerformanceMode?: boolean;
  autosaveEnabled?: boolean;
  letterheadStation?: string;
  letterheadSignOff?: string;
}

export interface VaultStorageStats {
  fileCount: number;
  originalsBytes: number;
  derivativesBytes: number;
  workingBytes: number;
  exportsBytes: number;
}

export type AppRoute =
  | { name: 'home' }
  | { name: 'documents' }
  | { name: 'scan' }
  | { name: 'templates' }
  | { name: 'more' }
  | { name: 'document_editor'; docId: string | null }
  | { name: 'template_fill'; templateId: string }
  | { name: 'incoming_share' }
  | { name: 'evidence_camera' }
  | { name: 'case_vault' }
  | { name: 'registers' }
  | { name: 'forensic_suite' }
  | { name: 'governance'; initialTab: number }
  | { name: 'pdf_utilities' }
  | { name: 'rbac_admin' }
  | { name: 'osint_workspace' };
