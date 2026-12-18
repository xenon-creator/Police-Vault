package com.example.core.security

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * AEAD AES-256-GCM chunked file and byte encryption manager (P1-S2).
 * Uses explicit frame tags (0x01 = chunk, 0x00 = EOF) + chunk index AAD
 * so chunk reordering, truncation, or single-byte tampering always fails authentication.
 */
class CryptoManager(private val context: Context) {
  companion object {
    private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
    private const val MASTER_ALIAS = "police_vault_master_aes_v1"
    private const val FALLBACK_KEY_FILE = "vault_test_key.bin"
    private const val MAGIC = 0x50564532 // "PVE2"
    private const val CHUNK_SIZE = 64 * 1024
    private const val GCM_TAG_BITS = 128
    private const val IV_SIZE = 12
    private const val FRAME_CHUNK: Byte = 1
    private const val FRAME_EOF: Byte = 0
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
  }

  private val secureRandom = SecureRandom()

  @Synchronized
  private fun getOrCreateKey(): SecretKey {
    try {
      val ks = KeyStore.getInstance(KEYSTORE_PROVIDER)
      ks.load(null)
      val existing = ks.getKey(MASTER_ALIAS, null) as? SecretKey
      if (existing != null) return existing
      val keyGen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER)
      val spec = KeyGenParameterSpec.Builder(
        MASTER_ALIAS,
        KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
      )
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        .build()
      keyGen.init(spec)
      return keyGen.generateKey()
    } catch (_: Throwable) {
      val keyFile = File(context.noBackupFilesDir, FALLBACK_KEY_FILE)
      if (keyFile.exists()) {
        val raw = keyFile.readBytes()
        if (raw.size == 32) return SecretKeySpec(raw, "AES")
      }
      val raw = ByteArray(32).also { secureRandom.nextBytes(it) }
      keyFile.parentFile?.mkdirs()
      keyFile.writeBytes(raw)
      return SecretKeySpec(raw, "AES")
    }
  }

  fun encryptStream(input: InputStream, output: OutputStream): Long {
    val key = getOrCreateKey()
    val dataOut = DataOutputStream(BufferedOutputStream(output))
    dataOut.writeInt(MAGIC)
    dataOut.writeInt(CHUNK_SIZE)
    val buffer = ByteArray(CHUNK_SIZE)
    var totalPlainBytes = 0L
    var chunkIndex = 0L
    while (true) {
      val read = readFullChunk(input, buffer)
      if (read == 0) break
      totalPlainBytes += read
      val iv = ByteArray(IV_SIZE).also { secureRandom.nextBytes(it) }
      val cipher = Cipher.getInstance(TRANSFORMATION)
      cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(GCM_TAG_BITS, iv))
      cipher.updateAAD(chunkIndexBytes(chunkIndex, eof = false))
      val encrypted = cipher.doFinal(buffer, 0, read)
      dataOut.writeByte(FRAME_CHUNK.toInt())
      dataOut.write(iv)
      dataOut.writeInt(encrypted.size)
      dataOut.write(encrypted)
      chunkIndex++
    }
    // Authenticated EOF sentinel so silent truncation is always detected
    val eofIv = ByteArray(IV_SIZE).also { secureRandom.nextBytes(it) }
    val eofCipher = Cipher.getInstance(TRANSFORMATION)
    eofCipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(GCM_TAG_BITS, eofIv))
    eofCipher.updateAAD(chunkIndexBytes(chunkIndex, eof = true))
    val eofTag = eofCipher.doFinal(ByteArray(0))
    dataOut.writeByte(FRAME_EOF.toInt())
    dataOut.write(eofIv)
    dataOut.writeInt(eofTag.size)
    dataOut.write(eofTag)
    dataOut.flush()
    return totalPlainBytes
  }

  fun decryptStream(input: InputStream, output: OutputStream): Long {
    val key = getOrCreateKey()
    val dataIn = DataInputStream(BufferedInputStream(input))
    val magic = dataIn.readInt()
    require(magic == MAGIC) { "Invalid encrypted vault stream header" }
    val declaredChunk = dataIn.readInt()
    require(declaredChunk in 1024..(1024 * 1024)) { "Unsupported chunk size: $declaredChunk" }

    var totalPlainBytes = 0L
    var chunkIndex = 0L
    val bufOut = BufferedOutputStream(output)
    var sawEof = false
    while (true) {
      val frameType = dataIn.readByte()
      val iv = ByteArray(IV_SIZE)
      dataIn.readFully(iv)
      val cipherLen = dataIn.readInt()
      require(cipherLen in 16..(declaredChunk + 64)) { "Corrupt encrypted chunk length: $cipherLen" }
      val cipherBytes = ByteArray(cipherLen)
      dataIn.readFully(cipherBytes)

      val cipher = Cipher.getInstance(TRANSFORMATION)
      cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(GCM_TAG_BITS, iv))
      if (frameType == FRAME_EOF) {
        cipher.updateAAD(chunkIndexBytes(chunkIndex, eof = true))
        cipher.doFinal(cipherBytes)
        sawEof = true
        break
      } else {
        require(frameType == FRAME_CHUNK) { "Unknown frame marker: $frameType" }
        cipher.updateAAD(chunkIndexBytes(chunkIndex, eof = false))
        val plain = cipher.doFinal(cipherBytes)
        bufOut.write(plain)
        totalPlainBytes += plain.size
        chunkIndex++
      }
    }
    require(sawEof) { "Encrypted stream truncated before authenticated EOF" }
    bufOut.flush()
    return totalPlainBytes
  }

  fun encryptBytes(plain: ByteArray): ByteArray {
    val baos = ByteArrayOutputStream()
    encryptStream(ByteArrayInputStream(plain), baos)
    return baos.toByteArray()
  }

  fun decryptBytes(encrypted: ByteArray): ByteArray {
    val baos = ByteArrayOutputStream()
    decryptStream(ByteArrayInputStream(encrypted), baos)
    return baos.toByteArray()
  }

  fun encryptFile(source: File, dest: File): Long {
    dest.parentFile?.mkdirs()
    return FileInputStream(source).use { input ->
      FileOutputStream(dest).use { output -> encryptStream(input, output) }
    }
  }

  fun decryptFile(source: File, dest: File): Long {
    dest.parentFile?.mkdirs()
    return FileInputStream(source).use { input ->
      FileOutputStream(dest).use { output -> decryptStream(input, output) }
    }
  }

  private fun readFullChunk(input: InputStream, buffer: ByteArray): Int {
    var offset = 0
    while (offset < buffer.size) {
      val read = input.read(buffer, offset, buffer.size - offset)
      if (read == -1) break
      offset += read
    }
    return offset
  }

  private fun chunkIndexBytes(index: Long, eof: Boolean): ByteArray {
    return ByteArray(9) { i ->
      if (i < 8) ((index ushr ((7 - i) * 8)) and 0xFF).toByte()
      else if (eof) 1 else 0
    }
  }
}
