package com.example.core.security

import java.io.File
import java.io.OutputStream
import java.security.DigestOutputStream
import java.security.MessageDigest

data class IntegrityCheckResult(
  val expectedSha256: String,
  val actualSha256: String,
  val matches: Boolean,
  val message: String,
)

class IntegrityVerifier(private val cryptoManager: CryptoManager) {
  /**
   * Streams decryption directly into a SHA-256 MessageDigest with O(1) memory,
   * safely verifying 100 MB+ vault objects without OOM.
   */
  fun verifyEncryptedVaultFile(encryptedFile: File, expectedSha256: String): IntegrityCheckResult {
    if (!encryptedFile.exists()) {
      return IntegrityCheckResult(
        expectedSha256 = expectedSha256,
        actualSha256 = "MISSING_FILE",
        matches = false,
        message = "Vault object missing on storage.",
      )
    }
    return try {
      val md = MessageDigest.getInstance("SHA-256")
      val nullOut = object : OutputStream() {
        override fun write(b: Int) {}
        override fun write(b: ByteArray, off: Int, len: Int) {}
      }
      DigestOutputStream(nullOut, md).use { digestOut ->
        encryptedFile.inputStream().use { cryptoManager.decryptStream(it, digestOut) }
      }
      val actual = md.digest().joinToString("") { "%02x".format(it) }
      val ok = actual.equals(expectedSha256, ignoreCase = true)
      IntegrityCheckResult(
        expectedSha256 = expectedSha256,
        actualSha256 = actual,
        matches = ok,
        message = if (ok) {
          "SHA-256 matches stored digest. Supports file integrity only; does not prove chain of custody or admissibility."
        } else {
          "TAMPER ALERT: Recomputed SHA-256 does not match stored digest!"
        },
      )
    } catch (t: Throwable) {
      IntegrityCheckResult(
        expectedSha256 = expectedSha256,
        actualSha256 = "AEAD_AUTH_FAILED",
        matches = false,
        message = "TAMPER ALERT: Encrypted file failed AEAD authentication (${t.message}).",
      )
    }
  }
}
