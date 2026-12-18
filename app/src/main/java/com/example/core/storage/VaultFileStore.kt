package com.example.core.storage

import android.content.Context
import com.example.core.common.IdGenerator
import com.example.core.common.TimeUtil
import com.example.core.security.CryptoManager
import com.example.core.security.HashUtil
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream

data class StoredVaultBlob(
  val id: String,
  val relativePath: String,
  val sha256: String,
  val sizeBytes: Long,
  val immutable: Boolean,
  val parentSha256: String? = null,
)

/**
 * App-private encrypted Vault File Store enforcing Section 4.1 & Rule R1/R2:
 * - originals/<yyyy>/<id>.<ext>.enc are immutable, read-only after write, never overwritten.
 * - derivatives/<parent_id>/<derivative_id>.<ext>.enc record parentSha256.
 * - working/<doc_id>/current.<ext>.enc hold editable working copies.
 * - exports/<export_id>/... hold transient decrypted exports for FileProvider sharing.
 */
class VaultFileStore(
  private val context: Context,
  private val cryptoManager: CryptoManager,
) {
  val vaultRoot: File
    get() = File(context.filesDir, "vault").apply { mkdirs() }

  private val originalsDir: File get() = File(vaultRoot, "originals").apply { mkdirs() }
  private val derivativesDir: File get() = File(vaultRoot, "derivatives").apply { mkdirs() }
  private val workingDir: File get() = File(vaultRoot, "working").apply { mkdirs() }
  private val exportsDir: File get() = File(vaultRoot, "exports").apply { mkdirs() }

  fun resolveRelative(relativePath: String): File {
    val target = File(vaultRoot, relativePath).canonicalFile
    val rootCanon = vaultRoot.canonicalFile
    require(target.path.startsWith(rootCanon.path)) {
      "Path traversal outside vault is forbidden: $relativePath"
    }
    return target
  }

  /**
   * Rule R1 + R2: Computes SHA-256 on plaintext bytes, encrypts into originals/<yyyy>/<id>.<ext>.enc,
   * sets read-only permission, and refuses to overwrite any existing original.
   */
  fun writeOriginal(id: String, ext: String, bytes: ByteArray): StoredVaultBlob {
    return writeOriginalStream(id, ext, ByteArrayInputStream(bytes))
  }

  fun writeOriginalStream(id: String, ext: String, plainStream: InputStream): StoredVaultBlob {
    val year = TimeUtil.currentYearString()
    val cleanExt = ext.trimStart('.').ifBlank { "bin" }
    val relPath = "originals/$year/$id.$cleanExt.enc"
    val dest = resolveRelative(relPath)
    if (dest.exists()) {
      throw IllegalStateException("Original $id is immutable and cannot be overwritten (Rule R1).")
    }
    dest.parentFile?.mkdirs()

    // Stage plaintext temporarily only if stream isn't seekable, computing SHA-256 in a single pass
    val staging = File.createTempFile("orig_stage_", ".$cleanExt", context.cacheDir)
    return try {
      val sha = FileOutputStream(staging).use { stageOut ->
        val md = java.security.MessageDigest.getInstance("SHA-256")
        val buf = ByteArray(64 * 1024)
        while (true) {
          val n = plainStream.read(buf)
          if (n <= 0) break
          md.update(buf, 0, n)
          stageOut.write(buf, 0, n)
        }
        md.digest().joinToString("") { "%02x".format(it) }
      }
      val plainSize = staging.length()
      cryptoManager.encryptFile(staging, dest)
      dest.setReadOnly()
      StoredVaultBlob(
        id = id,
        relativePath = relPath,
        sha256 = sha,
        sizeBytes = plainSize,
        immutable = true,
      )
    } finally {
      staging.delete()
    }
  }

  fun writeDerivative(
    parentId: String,
    parentSha256: String,
    derivativeId: String = IdGenerator.newId("drv"),
    ext: String,
    bytes: ByteArray,
  ): StoredVaultBlob {
    val cleanExt = ext.trimStart('.').ifBlank { "bin" }
    val relPath = "derivatives/$parentId/$derivativeId.$cleanExt.enc"
    val dest = resolveRelative(relPath)
    dest.parentFile?.mkdirs()
    val sha = HashUtil.sha256(bytes)
    FileOutputStream(dest).use { cryptoManager.encryptStream(ByteArrayInputStream(bytes), it) }
    return StoredVaultBlob(
      id = derivativeId,
      relativePath = relPath,
      sha256 = sha,
      sizeBytes = bytes.size.toLong(),
      immutable = false,
      parentSha256 = parentSha256,
    )
  }

  fun writeWorkingCopy(docId: String, ext: String, bytes: ByteArray): StoredVaultBlob {
    val cleanExt = ext.trimStart('.').ifBlank { "txt" }
    val relPath = "working/$docId/current.$cleanExt.enc"
    val dest = resolveRelative(relPath)
    dest.parentFile?.mkdirs()
    val sha = HashUtil.sha256(bytes)
    FileOutputStream(dest).use { cryptoManager.encryptStream(ByteArrayInputStream(bytes), it) }
    return StoredVaultBlob(
      id = docId,
      relativePath = relPath,
      sha256 = sha,
      sizeBytes = bytes.size.toLong(),
      immutable = false,
    )
  }

  fun readBytes(relativePath: String): ByteArray {
    val src = resolveRelative(relativePath)
    require(src.exists()) { "Vault blob not found: $relativePath" }
    val out = ByteArrayOutputStream()
    FileInputStream(src).use { cryptoManager.decryptStream(it, out) }
    return out.toByteArray()
  }

  fun decryptToTempFile(relativePath: String, suffix: String = ".tmp"): File {
    val src = resolveRelative(relativePath)
    require(src.exists()) { "Vault blob not found: $relativePath" }
    val temp = File.createTempFile("vault_read_", suffix, context.cacheDir)
    cryptoManager.decryptFile(src, temp)
    return temp
  }

  fun createExportFile(exportId: String, fileName: String, bytes: ByteArray): File {
    val dir = File(exportsDir, exportId).apply { mkdirs() }
    val safeName = fileName.replace(Regex("[^A-Za-z0-9._\\-]"), "_")
    val outFile = File(dir, safeName)
    outFile.writeBytes(bytes)
    return outFile
  }

  fun deleteNonOriginal(relativePath: String): Boolean {
    if (relativePath.startsWith("originals/")) {
      throw IllegalStateException("Originals are immutable and cannot be deleted via standard delete (Rule R1).")
    }
    val file = resolveRelative(relativePath)
    return if (file.exists()) file.delete() else false
  }

  fun computeStorageStats(): VaultStorageStats {
    return VaultStorageStats(
      originalsBytes = dirSize(originalsDir),
      derivativesBytes = dirSize(derivativesDir),
      workingBytes = dirSize(workingDir),
      exportsBytes = dirSize(exportsDir),
      fileCount = countFiles(vaultRoot),
    )
  }

  fun purgeOldExports(maxAgeMs: Long = 24 * 60 * 60 * 1000L): Int {
    val cutoff = System.currentTimeMillis() - maxAgeMs
    var deleted = 0
    exportsDir.listFiles()?.forEach { dir ->
      if (dir.lastModified() < cutoff && dir.deleteRecursively()) deleted++
    }
    return deleted
  }

  private fun dirSize(dir: File): Long {
    if (!dir.exists()) return 0L
    return dir.walkTopDown().filter { it.isFile }.sumOf { it.length() }
  }

  private fun countFiles(dir: File): Int {
    if (!dir.exists()) return 0
    return dir.walkTopDown().count { it.isFile }
  }
}

data class VaultStorageStats(
  val originalsBytes: Long,
  val derivativesBytes: Long,
  val workingBytes: Long,
  val exportsBytes: Long,
  val fileCount: Int,
) {
  val totalBytes: Long get() = originalsBytes + derivativesBytes + workingBytes + exportsBytes
}
