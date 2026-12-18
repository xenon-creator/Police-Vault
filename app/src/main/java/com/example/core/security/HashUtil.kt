package com.example.core.security

import java.io.File
import java.io.FileInputStream
import java.io.InputStream
import java.security.MessageDigest

object HashUtil {
  private const val BUFFER_SIZE = 64 * 1024

  fun sha256(bytes: ByteArray): String = digestBytes("SHA-256", bytes)

  fun sha512(bytes: ByteArray): String = digestBytes("SHA-512", bytes)

  fun sha256(file: File): String = FileInputStream(file).use { sha256(it) }

  fun sha256(input: InputStream): String = digestStream("SHA-256", input)

  fun sha512(input: InputStream): String = digestStream("SHA-512", input)

  private fun digestBytes(algorithm: String, bytes: ByteArray): String {
    val md = MessageDigest.getInstance(algorithm)
    return md.digest(bytes).toHex()
  }

  private fun digestStream(algorithm: String, input: InputStream): String {
    val md = MessageDigest.getInstance(algorithm)
    val buffer = ByteArray(BUFFER_SIZE)
    while (true) {
      val read = input.read(buffer)
      if (read <= 0) break
      md.update(buffer, 0, read)
    }
    return md.digest().toHex()
  }

  fun ByteArray.toHex(): String = joinToString("") { "%02x".format(it) }
}
