package com.example.core.database

import androidx.room.Entity
import androidx.room.Fts4
import androidx.room.PrimaryKey

@Entity(tableName = "cases")
data class CaseEntity(
  @PrimaryKey val caseId: String,
  val crNo: String,
  val station: String,
  val type: String,
  val status: String, // OPEN, UNDER_REVIEW, CLOSED
  val assignedOfficer: String,
  val createdAt: Long,
  val tags: String,
  val legalHold: Boolean = false,
  val notes: String = "",
)

@Entity(tableName = "documents")
data class DocumentEntity(
  @PrimaryKey val docId: String,
  val caseId: String? = null,
  val title: String,
  val type: String, // SCAN, DOCX, PDF, TEMPLATE_OUT, TEXT
  val mime: String,
  val originalPath: String,
  val originalSha256: String,
  val currentVersionId: String,
  val createdAt: Long,
  val updatedAt: Long,
  val ocrStatus: String, // NONE, DONE, CORRECTED
  val searchableText: String = "",
  val tags: String = "",
  val integrityStatus: String = "VERIFIED",
)

@Fts4(contentEntity = DocumentEntity::class)
@Entity(tableName = "documents_fts")
data class DocumentFtsEntity(
  val title: String,
  val type: String,
  val searchableText: String,
  val tags: String,
)

@Entity(tableName = "document_versions")
data class DocumentVersionEntity(
  @PrimaryKey val versionId: String,
  val docId: String,
  val parentVersionId: String? = null,
  val filePath: String,
  val sha256: String,
  val parentSha256: String? = null,
  val createdAt: Long,
  val action: String, // ORIGINAL_IMPORT, OCR_CORRECTED, DOCX_EDIT, TEMPLATE_GEN, REDACTED_EXPORT, ENHANCED_DERIVATIVE
  val textSnapshot: String = "",
  val appVersion: String = "1.0",
)

@Entity(tableName = "import_records")
data class ImportRecordEntity(
  @PrimaryKey val importId: String,
  val sourceName: String,
  val originalFileName: String,
  val mime: String,
  val detectedType: String,
  val sizeBytes: Long,
  val sha256: String,
  val importedAt: Long,
  val status: String, // ACCEPTED, DUPLICATE, REJECTED
  val reason: String,
  val routedDocId: String? = null,
)

@Entity(tableName = "evidence_items")
data class EvidenceItemEntity(
  @PrimaryKey val evidenceId: String,
  val caseId: String? = null,
  val kind: String, // PHOTO, VIDEO, DOCUMENT, AUDIO, FORENSIC_RAW
  val title: String,
  val originalPath: String,
  val sha256: String,
  val importedAt: Long,
  val metadataJson: String,
  val immutable: Boolean = true,
  val integrityStatus: String = "VERIFIED",
)

@Entity(tableName = "evidence_captures")
data class EvidenceCaptureEntity(
  @PrimaryKey val captureId: String,
  val caseId: String? = null,
  val incidentId: String? = null,
  val originalPath: String,
  val originalSha256: String,
  val stampedDerivativePath: String? = null,
  val stampedDerivativeSha256: String? = null,
  val capturedAt: Long,
  val tzOffset: String,
  val deviceTimeRaw: String,
  val clockFlag: String,
  val lat: Double? = null,
  val lon: Double? = null,
  val accuracyM: Float? = null,
  val locationSource: String, // VERIFIED_FIX, CAPTURE_NOW, NO_LOCATION, OFFLINE, PERMISSION_DENIED
  val isMockLocation: Boolean = false,
  val landmarkLabel: String? = null,
  val landmarkStatus: String = "UNAVAILABLE", // UNAVAILABLE, APPROXIMATE, RESOLVED
  val landmarkSource: String? = null,
  val manualLandmarkNote: String = "",
  val notes: String = "",
  val officerRef: String,
)

@Entity(tableName = "ocr_results")
data class OcrResultEntity(
  @PrimaryKey val ocrId: String,
  val docId: String,
  val pageNo: Int,
  val lang: String,
  val rawText: String,
  val avgConfidence: Float,
  val wordConfidenceJson: String,
  val correctedText: String? = null,
  val updatedAt: Long,
)

@Entity(tableName = "templates")
data class TemplateEntity(
  @PrimaryKey val templateId: String,
  val name: String,
  val category: String,
  val version: Int,
  val effectiveDate: String,
  val owner: String,
  val checksum: String,
  val bodyTemplate: String,
  val fieldsJson: String,
  val isBuiltIn: Boolean = true,
)

@Entity(tableName = "registers")
data class RegisterEntity(
  @PrimaryKey val registerId: String,
  val name: String,
  val type: String, // INWARD_OUTWARD, VISITOR, DUTY, MOVEMENT, PROPERTY, DISPATCH, PENDING_WORK
  val columnsJson: String,
  val createdAt: Long,
)

@Entity(tableName = "register_rows")
data class RegisterRowEntity(
  @PrimaryKey val rowId: String,
  val registerId: String,
  val serialNo: Int,
  val valuesJson: String,
  val editedAt: Long,
  val historyJson: String,
)

@Entity(tableName = "workflow_tasks")
data class WorkflowTaskEntity(
  @PrimaryKey val taskId: String,
  val title: String,
  val linkedRecord: String? = null,
  val assignee: String,
  val dueDate: Long,
  val status: String, // DRAFT, REVIEW, APPROVED, DISPATCH, COMPLETED
  val priority: String, // HIGH, NORMAL, LOW
  val repeatRule: String = "NONE",
  val reviewComment: String = "",
)

@Entity(tableName = "audit_events")
data class AuditEventEntity(
  @PrimaryKey val auditId: String,
  val seqNo: Long,
  val actor: String,
  val action: String, // CREATE, EDIT, VIEW, EXPORT, DELETE, BACKUP, IMPORT, LOGIN, ROLE_CHANGE, VERIFY
  val objectRef: String,
  val detail: String,
  val timestamp: Long,
  val device: String,
  val outcome: String, // SUCCESS, DENIED, FAILED, TAMPER_DETECTED
  val prevHash: String,
  val entryHash: String,
)

@Entity(tableName = "forensic_datasets")
data class ForensicDatasetEntity(
  @PrimaryKey val datasetId: String,
  val caseId: String? = null,
  val kind: String, // CDR, IPDR, CELL_SITE, TOWER_DUMP, TOWER_REF, EXIF_BATCH
  val title: String,
  val provider: String,
  val requestingAuthority: String,
  val receiptDate: String,
  val scopeNotes: String,
  val sha256: String,
  val importProfile: String,
  val qualityReportJson: String,
  val importedAt: Long,
)

@Entity(tableName = "forensic_records")
data class ForensicRecordEntity(
  @PrimaryKey val recordId: String,
  val datasetId: String,
  val sourceFile: String,
  val rowOrPage: Int,
  val rawJson: String,
  val normalizedJson: String,
  val tsUtc: Long?,
  val tsOriginal: String,
  val tzOffset: String,
)

@Entity(tableName = "audio_notes")
data class AudioNoteEntity(
  @PrimaryKey val noteId: String,
  val caseId: String? = null,
  val subject: String,
  val filePath: String,
  val sha256: String,
  val durationMs: Long,
  val transcriptDraft: String,
  val createdAt: Long,
)
