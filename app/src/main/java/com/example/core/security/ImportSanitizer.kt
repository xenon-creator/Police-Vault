package com.example.core.security

import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileInputStream
import java.io.InputStream
import java.util.Locale
import java.util.zip.ZipInputStream

enum class DetectedFileKind {
  DOCX,
  PDF,
  JPEG,
  PNG,
  WEBP,
  CSV,
  JSON,
  TEXT,
  UNKNOWN,
}

data class SanitizedImportReport(
  val accepted: Boolean,
  val detectedKind: DetectedFileKind,
  val sanitizedFileName: String,
  val sizeBytes: Long,
  val sha256: String,
  val warnings: List<String> = emptyList(),
  val rejectionReason: String? = null,
)

/**
 * Untrusted incoming file hardening pipeline (Rule R3 & Section 6.3).
 * Checks size caps, magic bytes, extension/MIME agreement, ZIP bomb bounds,
 * OOXML macro/external-relationship rejection, and PDF JS/encryption hazards.
 */
object ImportSanitizer {
  const val MAX_IMAGE_BYTES = 25L * 1024 * 1024
  const val MAX_DOC_BYTES = 50L * 1024 * 1024
  const val MAX_FORENSIC_BYTES = 100L * 1024 * 1024

  private const val MAX_ZIP_ENTRIES = 1000
  private const val MAX_ZIP_UNCOMPRESSED = 100L * 1024 * 1024
  private const val MAX_ZIP_RATIO = 100.0

  fun inspectFile(
    stagedFile: File,
    originalName: String,
    declaredMime: String?,
    maxAllowedBytes: Long = MAX_DOC_BYTES,
  ): SanitizedImportReport {
    val cleanName = sanitizeFileName(originalName)
    if (!stagedFile.exists() || stagedFile.length() == 0L) {
      return rejected(cleanName, 0L, "File is empty or unreadable. Choose another file.")
    }
    val size = stagedFile.length()
    if (size > maxAllowedBytes) {
      return rejected(
        cleanName,
        size,
        "File exceeds ${maxAllowedBytes / (1024 * 1024)} MB safety cap. Split or compress before importing.",
      )
    }

    val header = ByteArray(16)
    val readCount = FileInputStream(stagedFile).use { it.read(header) }
    val magic = header.copyOf(maxOf(0, readCount))
    val ext = cleanName.substringAfterLast('.', "").lowercase(Locale.US)
    val sha = HashUtil.sha256(stagedFile)
    val warnings = mutableListOf<String>()

    val kind = sniffKind(magic, ext, declaredMime)
    if (kind == DetectedFileKind.UNKNOWN) {
      return SanitizedImportReport(
        accepted = false,
        detectedKind = DetectedFileKind.UNKNOWN,
        sanitizedFileName = cleanName,
        sizeBytes = size,
        sha256 = sha,
        rejectionReason = "Unrecognized or unsupported file signature (extension .$ext, MIME ${declaredMime ?: "unknown"}).",
      )
    }

    // Cross-check extension vs magic bytes for binary formats
    if (kind == DetectedFileKind.PDF && ext.isNotEmpty() && ext != "pdf") {
      return rejected(cleanName, size, "File signature is PDF but extension is .$ext (spoofed extension rejected).", sha)
    }
    if (kind == DetectedFileKind.DOCX && ext.isNotEmpty() && ext !in setOf("docx", "zip")) {
      return rejected(cleanName, size, "OOXML archive does not match extension .$ext.", sha)
    }
    if ((kind == DetectedFileKind.JPEG || kind == DetectedFileKind.PNG || kind == DetectedFileKind.WEBP) &&
      ext.isNotEmpty() && ext !in setOf("jpg", "jpeg", "png", "webp")
    ) {
      return rejected(cleanName, size, "Image signature ($kind) disagrees with extension .$ext.", sha)
    }

    // Type-specific safety checks
    when (kind) {
      DetectedFileKind.DOCX -> {
        val zipIssue = FileInputStream(stagedFile).use { validateSafeOoxmlZip(it, size) }
        if (zipIssue != null) return rejected(cleanName, size, zipIssue, sha)
      }
      DetectedFileKind.PDF -> {
        val pdfCheck = inspectPdfSafety(stagedFile)
        if (pdfCheck.isEncrypted) {
          return rejected(
            cleanName,
            size,
            "Password-protected PDF rejected. Unlock or print to standard PDF before importing.",
            sha,
          )
        }
        if (pdfCheck.hasJavaScriptOrLaunch) {
          warnings += "PDF contains /JS or /Launch actions. Interactive scripts are disabled in viewer."
        }
      }
      else -> Unit
    }

    return SanitizedImportReport(
      accepted = true,
      detectedKind = kind,
      sanitizedFileName = cleanName,
      sizeBytes = size,
      sha256 = sha,
      warnings = warnings,
    )
  }

  fun sanitizeFileName(raw: String): String {
    val base = raw.substringAfterLast('/').substringAfterLast('\\').trim()
    val cleaned = base.replace(Regex("[^A-Za-z0-9._\\- ]"), "_")
    return cleaned.ifBlank { "imported_file" }
  }

  fun sniffKind(magic: ByteArray, ext: String, mime: String?): DetectedFileKind {
    // PDF: %PDF-
    if (magic.size >= 5 &&
      magic[0] == 0x25.toByte() && magic[1] == 0x50.toByte() &&
      magic[2] == 0x44.toByte() && magic[3] == 0x46.toByte() && magic[4] == 0x2D.toByte()
    ) {
      return DetectedFileKind.PDF
    }
    // ZIP / DOCX: PK\x03\x04
    if (magic.size >= 4 &&
      magic[0] == 0x50.toByte() && magic[1] == 0x4B.toByte() &&
      magic[2] == 0x03.toByte() && magic[3] == 0x04.toByte()
    ) {
      return DetectedFileKind.DOCX
    }
    // JPEG: FF D8 FF
    if (magic.size >= 3 &&
      magic[0] == 0xFF.toByte() && magic[1] == 0xD8.toByte() && magic[2] == 0xFF.toByte()
    ) {
      return DetectedFileKind.JPEG
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (magic.size >= 8 &&
      magic[0] == 0x89.toByte() && magic[1] == 0x50.toByte() &&
      magic[2] == 0x4E.toByte() && magic[3] == 0x47.toByte()
    ) {
      return DetectedFileKind.PNG
    }
    // WEBP: RIFF....WEBP
    if (magic.size >= 12 &&
      magic[0] == 'R'.code.toByte() && magic[1] == 'I'.code.toByte() &&
      magic[2] == 'F'.code.toByte() && magic[3] == 'F'.code.toByte() &&
      magic[8] == 'W'.code.toByte() && magic[9] == 'E'.code.toByte() &&
      magic[10] == 'B'.code.toByte() && magic[11] == 'P'.code.toByte()
    ) {
      return DetectedFileKind.WEBP
    }
    // Text-based formats (UTF-8 / ASCII without null bytes)
    val looksBinary = magic.any { it == 0.toByte() }
    if (!looksBinary) {
      val mimeL = mime?.lowercase(Locale.US).orEmpty()
      return when {
        ext == "csv" || ext == "tsv" || mimeL.contains("csv") -> DetectedFileKind.CSV
        ext == "json" || mimeL.contains("json") -> DetectedFileKind.JSON
        ext in setOf("txt", "md", "log", "xml") || mimeL.startsWith("text/") -> DetectedFileKind.TEXT
        else -> DetectedFileKind.UNKNOWN
      }
    }
    return DetectedFileKind.UNKNOWN
  }

  /**
   * Validates ZIP/OOXML structure against zip bombs, path traversal, macros, and external rels.
   */
  fun validateSafeOoxmlZip(input: InputStream, compressedSize: Long): String? {
    var entryCount = 0
    var totalUncompressed = 0L
    var hasDocumentXml = false
    val buffer = ByteArray(8192)
    ZipInputStream(input).use { zis ->
      while (true) {
        val entry = zis.nextEntry ?: break
        entryCount++
        if (entryCount > MAX_ZIP_ENTRIES) {
          return "Archive exceeds maximum entry count ($MAX_ZIP_ENTRIES)."
        }
        val name = entry.name
        if (name.startsWith("/") || name.contains("..") || name.contains("\\")) {
          return "Unsafe path traversal entry detected in archive: $name"
        }
        val lower = name.lowercase(Locale.US)
        if (lower.endsWith("vbaproject.bin") || lower.endsWith(".docm")) {
          return "Macro-enabled OOXML ($name) is rejected for security."
        }
        if (lower == "word/document.xml") {
          hasDocumentXml = true
        }
        var entryBytes = 0L
        val relContent = if (lower.endsWith(".rels")) StringBuilder() else null
        while (true) {
          val n = zis.read(buffer)
          if (n <= 0) break
          entryBytes += n
          totalUncompressed += n
          if (totalUncompressed > MAX_ZIP_UNCOMPRESSED) {
            return "Archive uncompressed size exceeds 100 MB safety cap (possible zip bomb)."
          }
          if (relContent != null && relContent.length < 64 * 1024) {
            relContent.append(String(buffer, 0, n, Charsets.UTF_8))
          }
        }
        if (relContent != null && relContent.toString().contains("TargetMode=\"External\"", ignoreCase = true)) {
          return "OOXML contains external network relationship in $name; rejected offline safety policy."
        }
        zis.closeEntry()
      }
    }
    if (compressedSize > 0 && totalUncompressed.toDouble() / compressedSize.toDouble() > MAX_ZIP_RATIO) {
      return "Suspicious compression ratio detected (possible zip bomb)."
    }
    if (!hasDocumentXml) {
      return "Archive is not a valid Word (.docx) document (missing word/document.xml)."
    }
    return null
  }

  data class PdfSafetyInfo(val isEncrypted: Boolean, val hasJavaScriptOrLaunch: Boolean)

  fun inspectPdfSafety(file: File): PdfSafetyInfo {
    val maxScan = minOf(file.length().toInt(), 2 * 1024 * 1024)
    val bytes = ByteArray(maxScan)
    FileInputStream(file).use { it.read(bytes) }
    val text = String(bytes, Charsets.ISO_8859_1)
    val encrypted = text.contains("/Encrypt")
    val jsOrLaunch = text.contains("/JavaScript") || text.contains("/JS ") || text.contains("/Launch")
    return PdfSafetyInfo(isEncrypted = encrypted, hasJavaScriptOrLaunch = jsOrLaunch)
  }

  fun validateZipBytesForTest(zipBytes: ByteArray): String? {
    return validateSafeOoxmlZip(ByteArrayInputStream(zipBytes), zipBytes.size.toLong())
  }

  private fun rejected(name: String, size: Long, reason: String, sha: String = ""): SanitizedImportReport {
    return SanitizedImportReport(
      accepted = false,
      detectedKind = DetectedFileKind.UNKNOWN,
      sanitizedFileName = name,
      sizeBytes = size,
      sha256 = sha,
      rejectionReason = reason,
    )
  }
}
