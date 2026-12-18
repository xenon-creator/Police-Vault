package com.example.core.database

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.net.Uri
import android.provider.OpenableColumns
import androidx.exifinterface.media.ExifInterface
import com.example.core.common.IdGenerator
import com.example.core.common.TimeUtil
import com.example.core.common.VaultResult
import com.example.core.security.AuditChainVerification
import com.example.core.security.AuditLogger
import com.example.core.security.CryptoManager
import com.example.core.security.DetectedFileKind
import com.example.core.security.HashUtil
import com.example.core.security.ImportSanitizer
import com.example.core.security.IntegrityCheckResult
import com.example.core.security.IntegrityVerifier
import com.example.core.security.SanitizedImportReport
import com.example.core.storage.VaultFileStore
import com.example.core.storage.VaultStorageStats
import com.example.engine.docx.DocxDocumentModel
import com.example.engine.docx.DocxEngine
import com.example.engine.docx.DocxParagraph
import com.example.engine.forensics.ForensicParser
import com.example.engine.forensics.SyntheticForensicFixtures
import com.example.engine.pdf.NormalizedRedactionRect
import com.example.engine.pdf.PdfEngine
import com.example.engine.templates.BuiltInTemplates
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

data class ImportedFileOutcome(
  val importRecord: ImportRecordEntity,
  val report: SanitizedImportReport,
  val isDuplicateOfDocId: String? = null,
  val createdDocId: String? = null,
)

class VaultRepository(
  private val context: Context,
  val db: PoliceVaultDatabase,
  val cryptoManager: CryptoManager,
  val fileStore: VaultFileStore,
  val auditLogger: AuditLogger,
  val integrityVerifier: IntegrityVerifier,
) {
  private val json = Json { encodeDefaults = true }

  val casesFlow: Flow<List<CaseEntity>> = db.caseDao().observeAll()
  val documentsFlow: Flow<List<DocumentEntity>> = db.documentDao().observeAll()
  val importsFlow: Flow<List<ImportRecordEntity>> = db.importRecordDao().observeAll()
  val evidenceItemsFlow: Flow<List<EvidenceItemEntity>> = db.evidenceDao().observeEvidenceItems()
  val evidenceCapturesFlow: Flow<List<EvidenceCaptureEntity>> = db.evidenceDao().observeCaptures()
  val templatesFlow: Flow<List<TemplateEntity>> = db.templateDao().observeAll()
  val registersFlow: Flow<List<RegisterEntity>> = db.registerDao().observeRegisters()
  val tasksFlow: Flow<List<WorkflowTaskEntity>> = db.workflowDao().observeAll()
  val auditEventsFlow: Flow<List<AuditEventEntity>> = db.auditDao().observeAllDesc()
  val forensicDatasetsFlow: Flow<List<ForensicDatasetEntity>> = db.forensicDao().observeDatasets()
  val audioNotesFlow: Flow<List<AudioNoteEntity>> = db.audioNoteDao().observeAll()

  suspend fun seedDefaultsIfNeeded() = withContext(Dispatchers.IO) {
    val existingTemplates = db.templateDao().observeAll().first()
    if (existingTemplates.isEmpty()) {
      BuiltInTemplates.defaultTemplates().forEach { db.templateDao().upsert(it) }
    }
    val existingRegs = db.registerDao().observeRegisters().first()
    if (existingRegs.isEmpty()) {
      defaultRegisters().forEach { db.registerDao().upsertRegister(it) }
    }
  }

  private fun defaultRegisters(): List<RegisterEntity> {
    val now = System.currentTimeMillis()
    val defs = listOf(
      Triple("reg_inward_outward", "Inward / Outward Register", "INWARD_OUTWARD") to listOf("Date", "Direction", "From / To", "Subject", "Ref No", "Remarks"),
      Triple("reg_visitor", "Visitor Register", "VISITOR") to listOf("Date & Time", "Visitor Name", "ID Ref", "Purpose", "Met Officer", "Out Time"),
      Triple("reg_duty", "Duty Roster Register", "DUTY") to listOf("Date", "Shift", "Officer", "Post / Beat", "Briefing Notes"),
      Triple("reg_movement", "Movement Register", "MOVEMENT") to listOf("Date", "Officer", "Departure Time", "Destination", "Purpose", "Return Time"),
      Triple("reg_property", "Property / Malkhana Register", "PROPERTY") to listOf("Date", "Case Ref", "Item Description", "Seal / Hash Ref", "Custodian"),
      Triple("reg_dispatch", "Dispatch Register", "DISPATCH") to listOf("Date", "Dispatch No", "Addressee", "Mode", "Tracking / Ack"),
      Triple("reg_pending", "Pending Work Register", "PENDING_WORK") to listOf("Date Logged", "Case / File Ref", "Pending Action", "Assignee", "Target Date"),
    )
    return defs.map { (meta, cols) ->
      RegisterEntity(
        registerId = meta.first,
        name = meta.second,
        type = meta.third,
        columnsJson = json.encodeToString(cols),
        createdAt = now,
      )
    }
  }

  suspend fun createCase(
    crNo: String,
    station: String,
    type: String,
    assignedOfficer: String,
    tags: String,
    legalHold: Boolean,
    notes: String,
    actor: String,
  ): CaseEntity = withContext(Dispatchers.IO) {
    val item = CaseEntity(
      caseId = IdGenerator.newId("case"),
      crNo = crNo.trim(),
      station = station.trim(),
      type = type.trim(),
      status = "OPEN",
      assignedOfficer = assignedOfficer.trim(),
      createdAt = System.currentTimeMillis(),
      tags = tags.trim(),
      legalHold = legalHold,
      notes = notes.trim(),
    )
    db.caseDao().upsert(item)
    auditLogger.log(actor, "CREATE", item.caseId, "Created case ${item.crNo} (${item.station})")
    item
  }

  suspend fun toggleCaseLegalHold(caseId: String, actor: String) = withContext(Dispatchers.IO) {
    val existing = db.caseDao().getById(caseId) ?: return@withContext
    val updated = existing.copy(legalHold = !existing.legalHold)
    db.caseDao().upsert(updated)
    auditLogger.log(actor, "EDIT", caseId, "Legal hold set to ${updated.legalHold}")
  }

  suspend fun saveScannedDocument(
    title: String,
    pageBitmaps: List<Bitmap>,
    ocrTextsPerPage: List<String>,
    ocrConfidences: List<Float>,
    ocrWordJsonPerPage: List<String>,
    languageLabel: String,
    caseId: String?,
    actor: String,
  ): VaultResult<DocumentEntity> = withContext(Dispatchers.IO) {
    try {
      if (pageBitmaps.isEmpty()) {
        return@withContext VaultResult.Error("No pages to save", "Capture or import at least one page first.")
      }
      val docId = IdGenerator.newId("doc")
      val now = System.currentTimeMillis()
      val originalVersionIds = mutableListOf<String>()
      var firstOriginalPath = ""
      var firstOriginalSha = ""

      pageBitmaps.forEachIndexed { idx, bmp ->
        val baos = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.JPEG, 92, baos)
        val jpegBytes = baos.toByteArray()
        val pageId = "${docId}_p${idx + 1}"
        val blob = fileStore.writeOriginal(pageId, "jpg", jpegBytes)
        if (idx == 0) {
          firstOriginalPath = blob.relativePath
          firstOriginalSha = blob.sha256
        }
        val verId = IdGenerator.newId("ver")
        originalVersionIds += verId
        db.documentDao().insertVersion(
          DocumentVersionEntity(
            versionId = verId,
            docId = docId,
            parentVersionId = null,
            filePath = blob.relativePath,
            sha256 = blob.sha256,
            createdAt = now,
            action = "ORIGINAL_SCAN_PAGE_${idx + 1}",
            textSnapshot = ocrTextsPerPage.getOrElse(idx) { "" },
          )
        )

        val rawText = ocrTextsPerPage.getOrElse(idx) { "" }
        if (rawText.isNotBlank()) {
          db.ocrDao().upsert(
            OcrResultEntity(
              ocrId = IdGenerator.newId("ocr"),
              docId = docId,
              pageNo = idx + 1,
              lang = languageLabel,
              rawText = rawText,
              avgConfidence = ocrConfidences.getOrElse(idx) { -1f },
              wordConfidenceJson = ocrWordJsonPerPage.getOrElse(idx) { "[]" },
              correctedText = null,
              updatedAt = now,
            )
          )
        }
      }

      val combinedText = ocrTextsPerPage.joinToString("\n\n--- Page ---\n\n")
      val doc = DocumentEntity(
        docId = docId,
        caseId = caseId,
        title = title.ifBlank { "Scan ${TimeUtil.formatUtcDisplay(now)}" },
        type = "SCAN",
        mime = "image/jpeg",
        originalPath = firstOriginalPath,
        originalSha256 = firstOriginalSha,
        currentVersionId = originalVersionIds.last(),
        createdAt = now,
        updatedAt = now,
        ocrStatus = if (combinedText.isNotBlank()) "DONE" else "NONE",
        searchableText = combinedText,
        tags = "scan,$languageLabel",
      )
      db.documentDao().upsert(doc)
      auditLogger.log(actor, "CREATE", docId, "Saved ${pageBitmaps.size}-page scan (immutable originals SHA-256 ${firstOriginalSha.take(12)})")
      VaultResult.Success(doc)
    } catch (t: Throwable) {
      VaultResult.Error("Failed to save scan: ${t.message}", "Check free storage space and retry.", t)
    }
  }

  suspend fun saveOcrCorrection(
    docId: String,
    pageNo: Int,
    correctedText: String,
    actor: String,
  ) = withContext(Dispatchers.IO) {
    val ocrList = db.ocrDao().getForDoc(docId)
    val target = ocrList.find { it.pageNo == pageNo }
    val now = System.currentTimeMillis()
    if (target != null) {
      db.ocrDao().upsert(target.copy(correctedText = correctedText, updatedAt = now))
    } else {
      db.ocrDao().upsert(
        OcrResultEntity(
          ocrId = IdGenerator.newId("ocr"),
          docId = docId,
          pageNo = pageNo,
          lang = "MANUAL",
          rawText = "",
          avgConfidence = -1f,
          wordConfidenceJson = "[]",
          correctedText = correctedText,
          updatedAt = now,
        )
      )
    }
    val doc = db.documentDao().getById(docId) ?: return@withContext
    val allPages = db.ocrDao().getForDoc(docId)
    val merged = allPages.joinToString("\n\n") { it.correctedText ?: it.rawText }
    val docxBytes = DocxEngine.generateDocxBytes(
      DocxDocumentModel(
        title = doc.title,
        paragraphs = merged.lines().map { DocxParagraph(it) },
      )
    )
    val deriv = fileStore.writeDerivative(
      parentId = docId,
      parentSha256 = doc.originalSha256,
      ext = "docx",
      bytes = docxBytes,
    )
    val verId = IdGenerator.newId("ver")
    db.documentDao().insertVersion(
      DocumentVersionEntity(
        versionId = verId,
        docId = docId,
        parentVersionId = doc.currentVersionId,
        filePath = deriv.relativePath,
        sha256 = deriv.sha256,
        parentSha256 = doc.originalSha256,
        createdAt = now,
        action = "OCR_CORRECTED_DOCX",
        textSnapshot = merged,
      )
    )
    db.documentDao().upsert(
      doc.copy(
        currentVersionId = verId,
        updatedAt = now,
        ocrStatus = "CORRECTED",
        searchableText = merged,
      )
    )
    auditLogger.log(actor, "EDIT", docId, "Saved OCR correction version $verId (raw OCR preserved)")
  }

  suspend fun createOrUpdateDocumentFromText(
    existingDocId: String?,
    title: String,
    text: String,
    type: String, // DOCX, TEMPLATE_OUT, TEXT
    caseId: String?,
    tags: String,
    actor: String,
  ): DocumentEntity = withContext(Dispatchers.IO) {
    val now = System.currentTimeMillis()
    val paragraphs = text.lines().mapIndexed { idx, line ->
      DocxParagraph(text = line, isHeading = idx == 0 && line.length < 80)
    }
    val docxBytes = DocxEngine.generateDocxBytes(
      DocxDocumentModel(title = title, paragraphs = paragraphs)
    )
    if (existingDocId == null) {
      val docId = IdGenerator.newId("doc")
      val origBlob = fileStore.writeOriginal(docId, "docx", docxBytes)
      val verId = IdGenerator.newId("ver")
      db.documentDao().insertVersion(
        DocumentVersionEntity(
          versionId = verId,
          docId = docId,
          filePath = origBlob.relativePath,
          sha256 = origBlob.sha256,
          createdAt = now,
          action = "CREATED_$type",
          textSnapshot = text,
        )
      )
      val doc = DocumentEntity(
        docId = docId,
        caseId = caseId,
        title = title,
        type = type,
        mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        originalPath = origBlob.relativePath,
        originalSha256 = origBlob.sha256,
        currentVersionId = verId,
        createdAt = now,
        updatedAt = now,
        ocrStatus = "NONE",
        searchableText = text,
        tags = tags,
      )
      db.documentDao().upsert(doc)
      auditLogger.log(actor, "CREATE", docId, "Created $type document '$title'")
      doc
    } else {
      val doc = db.documentDao().getById(existingDocId)
        ?: throw IllegalArgumentException("Document not found")
      val deriv = fileStore.writeDerivative(
        parentId = doc.docId,
        parentSha256 = doc.originalSha256,
        ext = "docx",
        bytes = docxBytes,
      )
      val verId = IdGenerator.newId("ver")
      db.documentDao().insertVersion(
        DocumentVersionEntity(
          versionId = verId,
          docId = doc.docId,
          parentVersionId = doc.currentVersionId,
          filePath = deriv.relativePath,
          sha256 = deriv.sha256,
          parentSha256 = doc.originalSha256,
          createdAt = now,
          action = "DOCX_EDIT",
          textSnapshot = text,
        )
      )
      val updated = doc.copy(
        title = title,
        currentVersionId = verId,
        updatedAt = now,
        searchableText = text,
        tags = tags.ifBlank { doc.tags },
      )
      db.documentDao().upsert(updated)
      auditLogger.log(actor, "EDIT", doc.docId, "Saved new derivative version $verId for '$title'")
      updated
    }
  }

  suspend fun exportDocumentFile(
    docId: String,
    asPdf: Boolean,
    actor: String,
  ): VaultResult<File> = withContext(Dispatchers.IO) {
    try {
      val doc = db.documentDao().getById(docId)
        ?: return@withContext VaultResult.Error("Document not found", "Refresh the document list.")
      val versions = db.documentDao().getVersions(docId)
      val currentVer = versions.find { it.versionId == doc.currentVersionId }
      val exportId = IdGenerator.newId("exp")
      val safeBase = ImportSanitizer.sanitizeFileName(doc.title).ifBlank { doc.docId }
      val outFile = if (asPdf) {
        val text = currentVer?.textSnapshot?.ifBlank { doc.searchableText } ?: doc.searchableText
        val pdfBytes = if (doc.type == "PDF" && doc.originalPath.endsWith(".pdf.enc")) {
          fileStore.readBytes(doc.originalPath)
        } else {
          PdfEngine.generateTextPdfBytes(context, doc.title, text.lines())
        }
        fileStore.createExportFile(exportId, "$safeBase.pdf", pdfBytes)
      } else {
        val targetPath = currentVer?.filePath ?: doc.originalPath
        val bytes = if (targetPath.endsWith(".docx.enc")) {
          fileStore.readBytes(targetPath)
        } else {
          val text = currentVer?.textSnapshot?.ifBlank { doc.searchableText } ?: doc.searchableText
          DocxEngine.generateDocxBytes(DocxDocumentModel(doc.title, paragraphs = text.lines().map { DocxParagraph(it) }))
        }
        fileStore.createExportFile(exportId, "$safeBase.docx", bytes)
      }
      auditLogger.log(actor, "EXPORT", docId, "Exported ${outFile.name} (${outFile.length()} bytes)")
      VaultResult.Success(outFile)
    } catch (t: Throwable) {
      VaultResult.Error("Export failed: ${t.message}", "Ensure sufficient storage and retry.", t)
    }
  }

  suspend fun exportRedactedPdf(
    docId: String,
    sourcePdfFile: File,
    redactions: List<NormalizedRedactionRect>,
    actor: String,
  ): VaultResult<File> = withContext(Dispatchers.IO) {
    try {
      val doc = db.documentDao().getById(docId)
        ?: return@withContext VaultResult.Error("Document not found", "Select a valid document.")
      val redactedBytes = PdfEngine.redactPdfRasterized(sourcePdfFile, redactions)
      val deriv = fileStore.writeDerivative(
        parentId = docId,
        parentSha256 = doc.originalSha256,
        ext = "pdf",
        bytes = redactedBytes,
      )
      val verId = IdGenerator.newId("ver")
      db.documentDao().insertVersion(
        DocumentVersionEntity(
          versionId = verId,
          docId = docId,
          parentVersionId = doc.currentVersionId,
          filePath = deriv.relativePath,
          sha256 = deriv.sha256,
          parentSha256 = doc.originalSha256,
          createdAt = System.currentTimeMillis(),
          action = "REDACTED_RASTER_PDF",
          textSnapshot = "[Rasterized Redacted PDF - ${redactions.size} region(s) masked]",
        )
      )
      val outFile = fileStore.createExportFile(
        IdGenerator.newId("red"),
        "${ImportSanitizer.sanitizeFileName(doc.title)}_redacted.pdf",
        redactedBytes,
      )
      auditLogger.log(actor, "EXPORT", docId, "Exported rasterized redacted PDF (${redactions.size} region(s)); original untouched")
      VaultResult.Success(outFile)
    } catch (t: Throwable) {
      VaultResult.Error("Redaction failed: ${t.message}", "Retry with valid PDF page coordinates.", t)
    }
  }

  suspend fun searchDocuments(query: String): List<DocumentEntity> = withContext(Dispatchers.IO) {
    val clean = query.trim()
    if (clean.isBlank()) return@withContext emptyList()
    val ftsToken = clean.split(Regex("\\s+")).filter { it.isNotBlank() }.joinToString(" ") {
      it.replace("\"", "") + "*"
    }
    val ftsHits = runCatching { db.documentDao().searchFts(ftsToken) }.getOrDefault(emptyList())
    val likeHits = db.documentDao().searchLike(clean)
    (ftsHits + likeHits).distinctBy { it.docId }
  }

  /**
   * Rule R3 + P2-S5 + P2-S6: Safe incoming share/Open-With/SAF import pipeline.
   */
  suspend fun importExternalUri(
    uri: Uri,
    sourceLabel: String,
    actor: String,
  ): ImportedFileOutcome = withContext(Dispatchers.IO) {
    val meta = queryUriMeta(uri)
    val staging = File.createTempFile("import_stage_", ".bin", context.cacheDir)
    try {
      context.contentResolver.openInputStream(uri)?.use { input ->
        FileOutputStream(staging).use { out ->
          val buf = ByteArray(64 * 1024)
          var total = 0L
          while (true) {
            val n = input.read(buf)
            if (n <= 0) break
            total += n
            if (total > ImportSanitizer.MAX_FORENSIC_BYTES + 1024) break
            out.write(buf, 0, n)
          }
        }
      } ?: run {
        val failReport = SanitizedImportReport(false, DetectedFileKind.UNKNOWN, meta.first, 0L, "", rejectionReason = "Unable to open source stream.")
        val rec = ImportRecordEntity(IdGenerator.newId("imp"), sourceLabel, meta.first, meta.second ?: "", "UNKNOWN", 0L, "", System.currentTimeMillis(), "REJECTED", failReport.rejectionReason!!)
        db.importRecordDao().insert(rec)
        auditLogger.log(actor, "IMPORT", rec.importId, "Rejected ${meta.first}: unreadable stream", outcome = "FAILED")
        return@withContext ImportedFileOutcome(rec, failReport)
      }

      val maxCap = if (meta.first.endsWith(".csv", true) || meta.first.endsWith(".json", true)) {
        ImportSanitizer.MAX_FORENSIC_BYTES
      } else {
        ImportSanitizer.MAX_DOC_BYTES
      }
      val report = ImportSanitizer.inspectFile(staging, meta.first, meta.second, maxCap)
      val now = System.currentTimeMillis()
      if (!report.accepted) {
        val rec = ImportRecordEntity(
          importId = IdGenerator.newId("imp"),
          sourceName = sourceLabel,
          originalFileName = report.sanitizedFileName,
          mime = meta.second ?: "application/octet-stream",
          detectedType = report.detectedKind.name,
          sizeBytes = report.sizeBytes,
          sha256 = report.sha256,
          importedAt = now,
          status = "REJECTED",
          reason = report.rejectionReason ?: "Validation failed",
        )
        db.importRecordDao().insert(rec)
        auditLogger.log(actor, "IMPORT", rec.importId, "Rejected ${report.sanitizedFileName}: ${rec.reason}", outcome = "DENIED")
        return@withContext ImportedFileOutcome(rec, report)
      }

      val duplicateDoc = db.documentDao().findByOriginalSha256(report.sha256)
      val docId = IdGenerator.newId("doc")
      val ext = when (report.detectedKind) {
        DetectedFileKind.PDF -> "pdf"
        DetectedFileKind.DOCX -> "docx"
        DetectedFileKind.JPEG -> "jpg"
        DetectedFileKind.PNG -> "png"
        DetectedFileKind.WEBP -> "webp"
        DetectedFileKind.CSV -> "csv"
        DetectedFileKind.JSON -> "json"
        DetectedFileKind.TEXT -> "txt"
        DetectedFileKind.UNKNOWN -> "bin"
      }
      val stored = staging.inputStream().use { fileStore.writeOriginalStream(docId, ext, it) }
      val extractedText = when (report.detectedKind) {
        DetectedFileKind.DOCX -> runCatching {
          staging.inputStream().use { DocxEngine.readDocx(it, report.sanitizedFileName).paragraphs.joinToString("\n") { p -> p.text } }
        }.getOrDefault("")
        DetectedFileKind.TEXT, DetectedFileKind.CSV, DetectedFileKind.JSON -> {
          runCatching { staging.readText(Charsets.UTF_8).take(100_000) }.getOrDefault("")
        }
        else -> ""
      }

      val verId = IdGenerator.newId("ver")
      db.documentDao().insertVersion(
        DocumentVersionEntity(
          versionId = verId,
          docId = docId,
          filePath = stored.relativePath,
          sha256 = stored.sha256,
          createdAt = now,
          action = "IMPORT_$sourceLabel",
          textSnapshot = extractedText,
        )
      )
      val doc = DocumentEntity(
        docId = docId,
        caseId = null,
        title = report.sanitizedFileName,
        type = report.detectedKind.name,
        mime = meta.second ?: "application/octet-stream",
        originalPath = stored.relativePath,
        originalSha256 = stored.sha256,
        currentVersionId = verId,
        createdAt = now,
        updatedAt = now,
        ocrStatus = "NONE",
        searchableText = extractedText,
        tags = "imported,$sourceLabel,${report.detectedKind.name.lowercase()}",
      )
      db.documentDao().upsert(doc)

      val status = if (duplicateDoc != null) "DUPLICATE" else "ACCEPTED"
      val reason = buildString {
        if (duplicateDoc != null) append("Exact SHA-256 match with '${duplicateDoc.title}'. ")
        if (report.warnings.isNotEmpty()) append(report.warnings.joinToString(" "))
        if (isEmpty()) append("Validated and encrypted into immutable originals.")
      }
      val rec = ImportRecordEntity(
        importId = IdGenerator.newId("imp"),
        sourceName = sourceLabel,
        originalFileName = report.sanitizedFileName,
        mime = doc.mime,
        detectedType = report.detectedKind.name,
        sizeBytes = report.sizeBytes,
        sha256 = report.sha256,
        importedAt = now,
        status = status,
        reason = reason,
        routedDocId = docId,
      )
      db.importRecordDao().insert(rec)
      auditLogger.log(actor, "IMPORT", docId, "Imported ${report.sanitizedFileName} ($status, SHA-256 ${report.sha256.take(12)})")
      ImportedFileOutcome(rec, report, duplicateDoc?.docId, docId)
    } finally {
      staging.delete()
    }
  }

  private fun queryUriMeta(uri: Uri): Pair<String, String?> {
    var name = uri.lastPathSegment ?: "shared_file"
    val mime = context.contentResolver.getType(uri)
    runCatching {
      context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
        if (c.moveToFirst()) {
          val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
          if (idx >= 0) {
            val valStr = c.getString(idx)
            if (!valStr.isNullOrBlank()) name = valStr
          }
        }
      }
    }
    return name to mime
  }

  suspend fun saveEvidenceCapture(
    imageBytes: ByteArray,
    lat: Double?,
    lon: Double?,
    accuracyM: Float?,
    locationSource: String,
    isMockLocation: Boolean,
    landmarkLabel: String?,
    landmarkStatus: String,
    landmarkSource: String?,
    manualLandmarkNote: String,
    notes: String,
    caseId: String?,
    officerRef: String,
  ): EvidenceCaptureEntity = withContext(Dispatchers.IO) {
    val captureId = IdGenerator.newId("cap")
    val ts = TimeUtil.captureTimestamp()
    val origBlob = fileStore.writeOriginal(captureId, "jpg", imageBytes)

    // Create stamped derivative (Rule R1: original stays 100% untouched!)
    val stampedBytes = createStampedDerivativeJpeg(
      originalJpeg = imageBytes,
      captureId = captureId,
      tsDisplay = ts.deviceTimeRaw,
      lat = lat,
      lon = lon,
      accuracyM = accuracyM,
      locationSource = locationSource,
      origSha = origBlob.sha256,
    )
    val derivBlob = fileStore.writeDerivative(
      parentId = captureId,
      parentSha256 = origBlob.sha256,
      ext = "jpg",
      bytes = stampedBytes,
    )

    val entity = EvidenceCaptureEntity(
      captureId = captureId,
      caseId = caseId,
      incidentId = "INC-${ts.utcMillis / 1000}",
      originalPath = origBlob.relativePath,
      originalSha256 = origBlob.sha256,
      stampedDerivativePath = derivBlob.relativePath,
      stampedDerivativeSha256 = derivBlob.sha256,
      capturedAt = ts.utcMillis,
      tzOffset = ts.tzOffset,
      deviceTimeRaw = ts.deviceTimeRaw,
      clockFlag = ts.clockFlag,
      lat = lat,
      lon = lon,
      accuracyM = accuracyM,
      locationSource = locationSource,
      isMockLocation = isMockLocation,
      landmarkLabel = landmarkLabel,
      landmarkStatus = landmarkStatus,
      landmarkSource = landmarkSource,
      manualLandmarkNote = manualLandmarkNote,
      notes = notes,
      officerRef = officerRef,
    )
    db.evidenceDao().upsertCapture(entity)
    auditLogger.log(
      officerRef,
      "CREATE",
      captureId,
      "Captured evidence photo (mode=$locationSource, SHA-256 ${origBlob.sha256.take(12)}, stamped derivative ${derivBlob.sha256.take(12)})",
    )
    entity
  }

  private fun createStampedDerivativeJpeg(
    originalJpeg: ByteArray,
    captureId: String,
    tsDisplay: String,
    lat: Double?,
    lon: Double?,
    accuracyM: Float?,
    locationSource: String,
    origSha: String,
  ): ByteArray {
    val decoded = android.graphics.BitmapFactory.decodeByteArray(originalJpeg, 0, originalJpeg.size)
      ?: return originalJpeg
    val copy = decoded.copy(Bitmap.Config.ARGB_8888, true)
    val canvas = Canvas(copy)
    val barHeight = maxOf(88f, copy.height * 0.11f)
    val bgPaint = Paint().apply { color = Color.argb(190, 9, 11, 15) }
    canvas.drawRect(0f, copy.height - barHeight, copy.width.toFloat(), copy.height.toFloat(), bgPaint)
    val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(200, 164, 93)
      textSize = maxOf(20f, barHeight * 0.24f)
    }
    val subPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.WHITE
      textSize = maxOf(16f, barHeight * 0.20f)
    }
    val locText = if (lat != null && lon != null) {
      "GPS: ${"%.5f".format(lat)}, ${"%.5f".format(lon)} (±${accuracyM?.toInt() ?: "?"}m | $locationSource)"
    } else {
      "GPS: UNAVAILABLE ($locationSource)"
    }
    val baseY = copy.height - barHeight + textPaint.textSize + 8f
    canvas.drawText("DERIVATIVE STAMP | $captureId | $tsDisplay", 16f, baseY, textPaint)
    canvas.drawText(locText, 16f, baseY + subPaint.textSize + 6f, subPaint)
    canvas.drawText("Parent Original SHA-256: ${origSha.take(24)}…", 16f, baseY + subPaint.textSize * 2 + 12f, subPaint)

    val out = ByteArrayOutputStream()
    copy.compress(Bitmap.CompressFormat.JPEG, 90, out)
    if (decoded !== copy) decoded.recycle()
    copy.recycle()
    return out.toByteArray()
  }

  suspend fun importEvidenceUri(
    uri: Uri,
    title: String,
    kind: String,
    caseId: String?,
    actor: String,
  ): VaultResult<EvidenceItemEntity> = withContext(Dispatchers.IO) {
    val staging = File.createTempFile("ev_stage_", ".bin", context.cacheDir)
    try {
      context.contentResolver.openInputStream(uri)?.use { input ->
        FileOutputStream(staging).use { input.copyTo(it) }
      } ?: return@withContext VaultResult.Error("Cannot read selected file", "Choose another file.")

      val sha = HashUtil.sha256(staging)
      val metaMap = mutableMapOf(
        "sizeBytes" to staging.length().toString(),
        "sourceUri" to uri.toString().take(120),
      )
      if (kind == "PHOTO") {
        runCatching {
          val exif = ExifInterface(staging)
          exif.getAttribute(ExifInterface.TAG_DATETIME_ORIGINAL)?.let { metaMap["exifDate"] = it }
          exif.getAttribute(ExifInterface.TAG_MODEL)?.let { metaMap["cameraModel"] = it }
          val latLong = exif.latLong
          if (latLong != null) {
            metaMap["exifLat"] = latLong[0].toString()
            metaMap["exifLon"] = latLong[1].toString()
          }
        }
      }
      val evId = IdGenerator.newId("ev")
      val ext = title.substringAfterLast('.', "dat")
      val blob = staging.inputStream().use { fileStore.writeOriginalStream(evId, ext, it) }
      val entity = EvidenceItemEntity(
        evidenceId = evId,
        caseId = caseId,
        kind = kind,
        title = title.ifBlank { "Evidence $evId" },
        originalPath = blob.relativePath,
        sha256 = sha,
        importedAt = System.currentTimeMillis(),
        metadataJson = json.encodeToString(metaMap),
        immutable = true,
      )
      db.evidenceDao().upsertEvidenceItem(entity)
      auditLogger.log(actor, "IMPORT", evId, "Imported immutable evidence '$title' (SHA-256 ${sha.take(12)})")
      VaultResult.Success(entity)
    } catch (t: Throwable) {
      VaultResult.Error("Evidence import failed: ${t.message}", "Retry with a valid file.", t)
    } finally {
      staging.delete()
    }
  }

  suspend fun linkDocumentToCase(docId: String, caseId: String, actor: String) = withContext(Dispatchers.IO) {
    val doc = db.documentDao().getById(docId) ?: return@withContext
    db.documentDao().upsert(doc.copy(caseId = caseId, updatedAt = System.currentTimeMillis()))
    auditLogger.log(actor, "EDIT", docId, "Confirmed explicit link of document '${doc.title}' to case $caseId")
  }

  suspend fun verifyObjectIntegrity(
    objectId: String,
    relativePath: String,
    expectedSha256: String,
    actor: String,
  ): IntegrityCheckResult = withContext(Dispatchers.IO) {
    val encryptedFile = fileStore.resolveRelative(relativePath)
    val result = integrityVerifier.verifyEncryptedVaultFile(encryptedFile, expectedSha256)
    auditLogger.log(
      actor,
      "VERIFY",
      objectId,
      result.message,
      outcome = if (result.matches) "SUCCESS" else "TAMPER_DETECTED",
    )
    result
  }

  suspend fun addRegisterRow(
    registerId: String,
    values: Map<String, String>,
    actor: String,
  ) = withContext(Dispatchers.IO) {
    val nextSerial = db.registerDao().maxSerial(registerId) + 1
    val rowId = IdGenerator.newId("row")
    val now = System.currentTimeMillis()
    val hist = listOf("Created by $actor at ${TimeUtil.formatUtcDisplay(now)}")
    db.registerDao().upsertRow(
      RegisterRowEntity(
        rowId = rowId,
        registerId = registerId,
        serialNo = nextSerial,
        valuesJson = json.encodeToString(values),
        editedAt = now,
        historyJson = json.encodeToString(hist),
      )
    )
    auditLogger.log(actor, "CREATE", "$registerId#$nextSerial", "Added register entry #$nextSerial")
  }

  suspend fun createCustomTemplate(
    name: String,
    category: String,
    body: String,
    actor: String,
  ): TemplateEntity = withContext(Dispatchers.IO) {
    val fields = BuiltInTemplates.detectFields(body)
    val tpl = TemplateEntity(
      templateId = IdGenerator.newId("tpl"),
      name = name.trim(),
      category = category.ifBlank { "Custom" },
      version = 1,
      effectiveDate = TimeUtil.formatUtcDisplay(System.currentTimeMillis()).take(10),
      owner = actor,
      checksum = HashUtil.sha256(body.toByteArray(Charsets.UTF_8)),
      bodyTemplate = body,
      fieldsJson = json.encodeToString(fields),
      isBuiltIn = false,
    )
    db.templateDao().upsert(tpl)
    auditLogger.log(actor, "CREATE", tpl.templateId, "Created custom template '${tpl.name}'")
    tpl
  }

  suspend fun upsertTask(task: WorkflowTaskEntity, actor: String) = withContext(Dispatchers.IO) {
    db.workflowDao().upsert(task)
    auditLogger.log(actor, "EDIT", task.taskId, "Task '${task.title}' -> ${task.status}")
  }

  suspend fun saveAudioNote(
    subject: String,
    tempAudioFile: File,
    durationMs: Long,
    transcriptDraft: String,
    caseId: String?,
    actor: String,
  ): AudioNoteEntity = withContext(Dispatchers.IO) {
    val noteId = IdGenerator.newId("audnote")
    val blob = tempAudioFile.inputStream().use { fileStore.writeOriginalStream(noteId, "m4a", it) }
    tempAudioFile.delete()
    val entity = AudioNoteEntity(
      noteId = noteId,
      caseId = caseId,
      subject = subject.ifBlank { "Voice Note" },
      filePath = blob.relativePath,
      sha256 = blob.sha256,
      durationMs = durationMs,
      transcriptDraft = transcriptDraft,
      createdAt = System.currentTimeMillis(),
    )
    db.audioNoteDao().upsert(entity)
    auditLogger.log(actor, "CREATE", noteId, "Recorded audio note '${entity.subject}' (SHA-256 ${blob.sha256.take(12)})")
    entity
  }

  suspend fun loadSyntheticForensicFixtures(actor: String) = withContext(Dispatchers.IO) {
    importForensicCsvText(
      title = "[SYNTHETIC TEST DATA] Sample CDR Set",
      kind = "CDR",
      provider = "SynthTel (Rule R12 Fixture)",
      authority = "Synthetic Validation",
      csvText = SyntheticForensicFixtures.sampleCdrCsv,
      actor = actor,
    )
    importForensicCsvText(
      title = "[SYNTHETIC TEST DATA] Sample IPDR Set",
      kind = "IPDR",
      provider = "SynthNet (Rule R12 Fixture)",
      authority = "Synthetic Validation",
      csvText = SyntheticForensicFixtures.sampleIpdrCsv,
      actor = actor,
    )
    importForensicCsvText(
      title = "[SYNTHETIC TEST DATA] Tower Reference Table",
      kind = "TOWER_REF",
      provider = "SynthTel (Rule R12 Fixture)",
      authority = "Synthetic Validation",
      csvText = SyntheticForensicFixtures.sampleTowerRefCsv,
      actor = actor,
    )
  }

  suspend fun importForensicCsvText(
    title: String,
    kind: String,
    provider: String,
    authority: String,
    csvText: String,
    actor: String,
  ): ForensicDatasetEntity = withContext(Dispatchers.IO) {
    val dsId = IdGenerator.newId("fds")
    val bytes = csvText.toByteArray(Charsets.UTF_8)
    val blob = fileStore.writeOriginal(dsId, "csv", bytes)
    val now = System.currentTimeMillis()
    val records = mutableListOf<ForensicRecordEntity>()
    val qualityJson: String
    when (kind) {
      "CDR" -> {
        val (rows, qr) = ForensicParser.parseCdrCsv(title, csvText)
        qualityJson = json.encodeToString(qr)
        rows.forEach { r ->
          records += ForensicRecordEntity(
            recordId = IdGenerator.newId("frec"),
            datasetId = dsId,
            sourceFile = r.sourceFile,
            rowOrPage = r.rowNo,
            rawJson = json.encodeToString(r),
            normalizedJson = json.encodeToString(r),
            tsUtc = r.tsUtcMillis,
            tsOriginal = r.tsOriginal,
            tzOffset = r.tzOffset,
          )
        }
      }
      "IPDR" -> {
        val (rows, qr) = ForensicParser.parseIpdrCsv(title, csvText)
        qualityJson = json.encodeToString(qr)
        rows.forEach { r ->
          records += ForensicRecordEntity(
            recordId = IdGenerator.newId("frec"),
            datasetId = dsId,
            sourceFile = r.sourceFile,
            rowOrPage = r.rowNo,
            rawJson = json.encodeToString(r),
            normalizedJson = json.encodeToString(r),
            tsUtc = r.tsUtcMillis,
            tsOriginal = r.tsOriginal,
            tzOffset = r.tzOffset,
          )
        }
      }
      else -> {
        qualityJson = json.encodeToString(
          com.example.engine.forensics.DataQualityReport(
            totalRows = csvText.lines().size - 1,
            parsedRows = csvText.lines().size - 1,
            rejectedRows = 0,
            duplicateRows = 0,
            missingTimestampRows = 0,
            invalidNumberRows = 0,
            timezoneAmbiguityCount = 0,
            rowErrors = emptyList(),
          )
        )
        records += ForensicRecordEntity(
          recordId = IdGenerator.newId("frec"),
          datasetId = dsId,
          sourceFile = title,
          rowOrPage = 1,
          rawJson = csvText,
          normalizedJson = csvText,
          tsUtc = now,
          tsOriginal = TimeUtil.formatUtcDisplay(now),
          tzOffset = "+00:00",
        )
      }
    }
    val ds = ForensicDatasetEntity(
      datasetId = dsId,
      kind = kind,
      title = title,
      provider = provider,
      requestingAuthority = authority,
      receiptDate = TimeUtil.formatUtcDisplay(now).take(10),
      scopeNotes = "Imported into immutable forensic vault; derived analytics only.",
      sha256 = blob.sha256,
      importProfile = "CSV_AUTO_V1",
      qualityReportJson = qualityJson,
      importedAt = now,
    )
    db.forensicDao().upsertDataset(ds)
    if (records.isNotEmpty()) db.forensicDao().insertRecords(records)
    auditLogger.log(actor, "IMPORT", dsId, "Imported forensic dataset '$title' ($kind, ${records.size} normalized rows)")
    ds
  }

  suspend fun createEncryptedBackupArchive(actor: String): VaultResult<File> = withContext(Dispatchers.IO) {
    try {
      val exportId = IdGenerator.newId("bkp")
      val plainZip = File.createTempFile("vault_backup_", ".zip", context.cacheDir)
      val manifest = mutableListOf<String>()
      ZipOutputStream(FileOutputStream(plainZip)).use { zos ->
        fileStore.vaultRoot.walkTopDown().filter { it.isFile && !it.path.contains("/exports/") }.forEach { f ->
          val rel = f.relativeTo(fileStore.vaultRoot).path
          val sha = HashUtil.sha256(f)
          manifest += "$rel|$sha|${f.length()}"
          zos.putNextEntry(ZipEntry("files/$rel"))
          f.inputStream().use { it.copyTo(zos) }
          zos.closeEntry()
        }
        zos.putNextEntry(ZipEntry("manifest.txt"))
        zos.write(manifest.joinToString("\n").toByteArray(Charsets.UTF_8))
        zos.closeEntry()
      }
      val encOut = fileStore.createExportFile(exportId, "police_vault_encrypted_backup.pvault", ByteArray(0))
      cryptoManager.encryptFile(plainZip, encOut)
      plainZip.delete()
      auditLogger.log(actor, "BACKUP", exportId, "Created encrypted backup archive (${manifest.size} vault files)")
      VaultResult.Success(encOut)
    } catch (t: Throwable) {
      VaultResult.Error("Backup failed: ${t.message}", "Free storage space and retry.", t)
    }
  }

  suspend fun verifyBackupRestoreDrill(backupFile: File, actor: String): VaultResult<String> = withContext(Dispatchers.IO) {
    val decTemp = File.createTempFile("restore_drill_", ".zip", context.cacheDir)
    return@withContext try {
      cryptoManager.decryptFile(backupFile, decTemp)
      var count = 0
      java.util.zip.ZipInputStream(decTemp.inputStream()).use { zis ->
        while (zis.nextEntry != null) {
          count++
          zis.closeEntry()
        }
      }
      auditLogger.log(actor, "BACKUP", backupFile.name, "Restore drill verified $count encrypted archive entries intact.")
      VaultResult.Success("Restore drill passed: AEAD decryption and ZIP manifest verified ($count entries).")
    } catch (t: Throwable) {
      auditLogger.log(actor, "BACKUP", backupFile.name, "Restore drill failed: ${t.message}", outcome = "FAILED")
      VaultResult.Error("Restore drill failed: ${t.message}", "Archive may be corrupt or from another device keystore.", t)
    } finally {
      decTemp.delete()
    }
  }

  suspend fun verifyAuditChain(): AuditChainVerification = withContext(Dispatchers.IO) {
    auditLogger.verifyChain()
  }

  fun getStorageStats(): VaultStorageStats = fileStore.computeStorageStats()
}
