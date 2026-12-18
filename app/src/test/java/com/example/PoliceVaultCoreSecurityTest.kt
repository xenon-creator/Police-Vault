package com.example

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.example.core.database.PoliceVaultDatabase
import com.example.core.security.AuditLogger
import com.example.core.security.CryptoManager
import com.example.core.security.DetectedFileKind
import com.example.core.security.HashUtil
import com.example.core.security.ImportSanitizer
import com.example.core.security.IntegrityVerifier
import com.example.core.security.PinLockManager
import com.example.core.storage.VaultFileStore
import com.example.engine.docx.DocxDocumentModel
import com.example.engine.docx.DocxEngine
import com.example.engine.docx.DocxParagraph
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class PoliceVaultCoreSecurityTest {
  private lateinit var context: Context
  private lateinit var db: PoliceVaultDatabase

  @Before
  fun setUp() {
    context = ApplicationProvider.getApplicationContext()
    db = Room.inMemoryDatabaseBuilder(context, PoliceVaultDatabase::class.java)
      .allowMainThreadQueries()
      .build()
  }

  @After
  fun tearDown() {
    db.close()
  }

  @Test
  fun `sha256 matches known NIST vector`() {
    val digest = HashUtil.sha256("abc".toByteArray(Charsets.UTF_8))
    assertEquals("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", digest)
  }

  @Test
  fun `aead encryption round trip and single byte tamper detection`() {
    val crypto = CryptoManager(context)
    val plaintext = "Confidential Police Vault payload हिन्दी मराठी".toByteArray(Charsets.UTF_8)
    val encrypted = crypto.encryptBytes(plaintext)
    assertFalse(encrypted.contentEquals(plaintext))
    val decrypted = crypto.decryptBytes(encrypted)
    assertTrue(decrypted.contentEquals(plaintext))

    // Flip one byte in ciphertext payload -> must fail AEAD tag check
    val tampered = encrypted.copyOf()
    tampered[tampered.size - 10] = (tampered[tampered.size - 10].toInt() xor 0xFF).toByte()
    val threw = runCatching { crypto.decryptBytes(tampered) }.isFailure
    assertTrue("Expected AEAD failure on tampered ciphertext", threw)
  }

  @Test
  fun `vault original is immutable and verifier detects storage tampering`() {
    val crypto = CryptoManager(context)
    val store = VaultFileStore(context, crypto)
    val verifier = IntegrityVerifier(crypto)
    val data = "Immutable Original Evidence Bytes".toByteArray()
    val blob = store.writeOriginal("ev_test_01", "txt", data)

    assertTrue(blob.immutable)
    val overwriteAttempt = runCatching { store.writeOriginal("ev_test_01", "txt", data) }
    assertTrue("Overwriting an original must throw per Rule R1", overwriteAttempt.isFailure)

    val file = store.resolveRelative(blob.relativePath)
    val ok = verifier.verifyEncryptedVaultFile(file, blob.sha256)
    assertTrue(ok.matches)

    // Modify raw encrypted byte -> verifier must report tamper
    file.setWritable(true)
    val raw = file.readBytes()
    raw[raw.lastIndex] = (raw[raw.lastIndex].toInt() xor 0x01).toByte()
    file.writeBytes(raw)
    val failed = verifier.verifyEncryptedVaultFile(file, blob.sha256)
    assertFalse(failed.matches)
  }

  @Test
  fun `pin backoff schedule increases after 3 failures`() {
    assertEquals(0L, PinLockManager.computeBackoffDurationMs(1))
    assertEquals(0L, PinLockManager.computeBackoffDurationMs(2))
    assertEquals(15_000L, PinLockManager.computeBackoffDurationMs(3))
    assertEquals(30_000L, PinLockManager.computeBackoffDurationMs(4))
    assertEquals(300_000L, PinLockManager.computeBackoffDurationMs(6))
  }

  @Test
  fun `import sanitizer accepts valid docx and rejects traversal macros and spoofed pdf`() {
    val validDocx = DocxEngine.generateDocxBytes(DocxDocumentModel("Test", paragraphs = listOf(DocxParagraph("Hello"))))
    val validFile = File.createTempFile("valid_", ".docx", context.cacheDir).apply { writeBytes(validDocx) }
    val validReport = ImportSanitizer.inspectFile(validFile, "report.docx", null)
    assertTrue(validReport.accepted)
    assertEquals(DetectedFileKind.DOCX, validReport.detectedKind)
    validFile.delete()

    // Macro-enabled OOXML zip must be rejected
    val macroZip = ByteArrayOutputStream().apply {
      ZipOutputStream(this).use { zos ->
        zos.putNextEntry(ZipEntry("word/document.xml"))
        zos.write("<w:document/>".toByteArray())
        zos.closeEntry()
        zos.putNextEntry(ZipEntry("word/vbaProject.bin"))
        zos.write(byteArrayOf(1, 2, 3))
        zos.closeEntry()
      }
    }.toByteArray()
    assertNotNull(ImportSanitizer.validateZipBytesForTest(macroZip))

    // Path traversal entry must be rejected
    val traversalZip = ByteArrayOutputStream().apply {
      ZipOutputStream(this).use { zos ->
        zos.putNextEntry(ZipEntry("../../etc/passwd"))
        zos.write("bad".toByteArray())
        zos.closeEntry()
      }
    }.toByteArray()
    assertNotNull(ImportSanitizer.validateZipBytesForTest(traversalZip))

    // Encrypted PDF must be rejected
    val encPdf = File.createTempFile("enc_", ".pdf", context.cacheDir).apply {
      writeText("%PDF-1.4\n1 0 obj << /Encrypt 2 0 R >> endobj")
    }
    val encReport = ImportSanitizer.inspectFile(encPdf, "locked.pdf", "application/pdf")
    assertFalse(encReport.accepted)
    assertTrue(encReport.rejectionReason!!.contains("Password-protected", ignoreCase = true))
    encPdf.delete()
  }

  @Test
  fun `audit hash chain verifies intact and detects tampered row`() = runBlocking {
    val logger = AuditLogger(db.auditDao())
    logger.log("Officer A", "CREATE", "case_1", "Created synthetic case")
    val second = logger.log("Officer A", "EXPORT", "doc_1", "Exported PDF")
    logger.log("Officer A", "VERIFY", "ev_1", "Checked SHA-256")

    val clean = logger.verifyChain()
    assertTrue(clean.isValid)
    assertEquals(3, clean.totalEvents)

    // Tamper with middle row detail
    db.auditDao().updateForTamperTestOnly(second.copy(detail = "Altered detail"))
    val tampered = logger.verifyChain()
    assertFalse(tampered.isValid)
    assertEquals(2L, tampered.brokenSeqNo)
  }
}
