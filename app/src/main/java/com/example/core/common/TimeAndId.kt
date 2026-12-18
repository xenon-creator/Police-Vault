package com.example.core.common

import android.os.SystemClock
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID

sealed interface VaultResult<out T> {
  data class Success<T>(val data: T) : VaultResult<T>
  data class Error(val message: String, val actionableHint: String, val cause: Throwable? = null) :
    VaultResult<Nothing>
}

object IdGenerator {
  fun newId(prefix: String = ""): String {
    val raw = UUID.randomUUID().toString().replace("-", "").take(16)
    return if (prefix.isBlank()) raw else "${prefix}_$raw"
  }
}

data class TrustedTimestamp(
  val utcMillis: Long,
  val tzOffset: String,
  val deviceTimeRaw: String,
  val monotonicElapsedMs: Long,
  val clockFlag: String, // "OK" or "SUSPICIOUS_DRIFT"
)

object TimeUtil {
  private var baselineWallMs: Long? = null
  private var baselineElapsedMs: Long? = null

  fun captureTimestamp(nowWallMs: Long = System.currentTimeMillis(), elapsedMs: Long = SystemClock.elapsedRealtime()): TrustedTimestamp {
    val wall = nowWallMs
    val offsetFormat = SimpleDateFormat("XXX", Locale.US).apply { timeZone = TimeZone.getDefault() }
    val isoFormat = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", Locale.US).apply {
      timeZone = TimeZone.getDefault()
    }
    val clockFlag = evaluateClockConsistency(wall, elapsedMs)
    return TrustedTimestamp(
      utcMillis = wall,
      tzOffset = offsetFormat.format(Date(wall)),
      deviceTimeRaw = isoFormat.format(Date(wall)),
      monotonicElapsedMs = elapsedMs,
      clockFlag = clockFlag,
    )
  }

  /**
   * Detects backward wall-clock jumps or large drift relative to monotonic elapsed time (D9).
   * Never claims cryptographic time trust; flags suspicious device clock changes honestly.
   */
  fun evaluateClockConsistency(wallMs: Long, elapsedMs: Long): String {
    val prevWall = baselineWallMs
    val prevElapsed = baselineElapsedMs
    if (prevWall == null || prevElapsed == null) {
      baselineWallMs = wallMs
      baselineElapsedMs = elapsedMs
      return if (wallMs < 1_700_000_000_000L) "SUSPICIOUS_OLD_CLOCK" else "DEVICE_UNVERIFIED"
    }
    val wallDelta = wallMs - prevWall
    val elapsedDelta = elapsedMs - prevElapsed
    val drift = kotlin.math.abs(wallDelta - elapsedDelta)
    baselineWallMs = wallMs
    baselineElapsedMs = elapsedMs
    return when {
      wallDelta < -5_000L -> "SUSPICIOUS_BACKWARD_JUMP"
      drift > 120_000L -> "SUSPICIOUS_DRIFT"
      else -> "DEVICE_UNVERIFIED"
    }
  }

  fun formatUtcDisplay(millis: Long): String {
    val fmt = SimpleDateFormat("yyyy-MM-dd HH:mm:ss z", Locale.US)
    return fmt.format(Date(millis))
  }

  fun currentYearString(millis: Long = System.currentTimeMillis()): String {
    val fmt = SimpleDateFormat("yyyy", Locale.US)
    return fmt.format(Date(millis))
  }

  fun formatDurationSeconds(seconds: Long): String {
    val hrs = seconds / 3600
    val mins = (seconds % 3600) / 60
    val secs = seconds % 60
    return if (hrs > 0) String.format(Locale.US, "%02d:%02d:%02d", hrs, mins, secs)
    else String.format(Locale.US, "%02d:%02d", mins, secs)
  }
}
