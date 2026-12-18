package com.example.core.security

import android.content.Context
import android.util.Base64
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

private val Context.vaultPrefsDataStore by preferencesDataStore(name = "police_vault_security_prefs")

data class SecuritySettings(
  val isPinConfigured: Boolean = false,
  val biometricEnabled: Boolean = false,
  val autoLockTimeoutSeconds: Int = 60,
  val failedAttempts: Int = 0,
  val lockedUntilElapsedMs: Long = 0L,
  val highContrastMode: Boolean = false,
  val reducedMotionMode: Boolean = false,
  val flagSecureEnabled: Boolean = true,
  val officerDisplayName: String = "Duty Officer",
  val officerStation: String = "Station Unit-01",
  val officerRole: String = "L4_OFFICER",
)

/**
 * PBKDF2-HMAC-SHA256 salted PIN hashing + exponential backoff lockout FSM + DataStore prefs (P1-S1).
 */
class PinLockManager(private val context: Context) {
  companion object {
    private const val PBKDF2_ALGO = "PBKDF2WithHmacSHA256"
    private const val PBKDF2_ITERATIONS = 100_000
    private const val KEY_BITS = 256
    private const val SALT_BYTES = 16

    private val KEY_PIN_HASH = stringPreferencesKey("pin_hash_b64")
    private val KEY_PIN_SALT = stringPreferencesKey("pin_salt_b64")
    private val KEY_BIOMETRIC = booleanPreferencesKey("biometric_enabled")
    private val KEY_TIMEOUT_SEC = intPreferencesKey("auto_lock_timeout_sec")
    private val KEY_FAILED_ATTEMPTS = intPreferencesKey("failed_attempts")
    private val KEY_LOCKOUT_UNTIL = longPreferencesKey("lockout_until_ms")
    private val KEY_HIGH_CONTRAST = booleanPreferencesKey("high_contrast_mode")
    private val KEY_REDUCED_MOTION = booleanPreferencesKey("reduced_motion_mode")
    private val KEY_FLAG_SECURE = booleanPreferencesKey("flag_secure_enabled")
    private val KEY_OFFICER_NAME = stringPreferencesKey("officer_name")
    private val KEY_OFFICER_STATION = stringPreferencesKey("officer_station")
    private val KEY_OFFICER_ROLE = stringPreferencesKey("officer_role")

    fun computeBackoffDurationMs(failedAttempts: Int): Long {
      return when {
        failedAttempts < 3 -> 0L
        failedAttempts == 3 -> 15_000L
        failedAttempts == 4 -> 30_000L
        failedAttempts == 5 -> 60_000L
        else -> 300_000L
      }
    }

    fun hashPin(pin: String, salt: ByteArray, iterations: Int = PBKDF2_ITERATIONS): ByteArray {
      val spec = PBEKeySpec(pin.toCharArray(), salt, iterations, KEY_BITS)
      val factory = SecretKeyFactory.getInstance(PBKDF2_ALGO)
      return factory.generateSecret(spec).encoded
    }
  }

  private val random = SecureRandom()

  val settingsFlow: Flow<SecuritySettings> = context.vaultPrefsDataStore.data.map { prefs ->
    SecuritySettings(
      isPinConfigured = !prefs[KEY_PIN_HASH].isNullOrBlank() && !prefs[KEY_PIN_SALT].isNullOrBlank(),
      biometricEnabled = prefs[KEY_BIOMETRIC] ?: false,
      autoLockTimeoutSeconds = prefs[KEY_TIMEOUT_SEC] ?: 60,
      failedAttempts = prefs[KEY_FAILED_ATTEMPTS] ?: 0,
      lockedUntilElapsedMs = prefs[KEY_LOCKOUT_UNTIL] ?: 0L,
      highContrastMode = prefs[KEY_HIGH_CONTRAST] ?: false,
      reducedMotionMode = prefs[KEY_REDUCED_MOTION] ?: false,
      flagSecureEnabled = prefs[KEY_FLAG_SECURE] ?: true,
      officerDisplayName = prefs[KEY_OFFICER_NAME] ?: "Duty Officer",
      officerStation = prefs[KEY_OFFICER_STATION] ?: "Station Unit-01",
      officerRole = prefs[KEY_OFFICER_ROLE] ?: "L4_OFFICER",
    )
  }

  suspend fun configurePin(pin: String, enableBiometric: Boolean, officerName: String, station: String) {
    require(pin.length in 4..8 && pin.all { it.isDigit() }) {
      "PIN must be 4 to 8 digits"
    }
    val (salt, digest) = withContext(Dispatchers.Default) {
      val s = ByteArray(SALT_BYTES).also { random.nextBytes(it) }
      s to hashPin(pin, s)
    }
    context.vaultPrefsDataStore.edit { prefs ->
      prefs[KEY_PIN_HASH] = Base64.encodeToString(digest, Base64.NO_WRAP)
      prefs[KEY_PIN_SALT] = Base64.encodeToString(salt, Base64.NO_WRAP)
      prefs[KEY_BIOMETRIC] = enableBiometric
      prefs[KEY_FAILED_ATTEMPTS] = 0
      prefs[KEY_LOCKOUT_UNTIL] = 0L
      if (officerName.isNotBlank()) prefs[KEY_OFFICER_NAME] = officerName.trim()
      if (station.isNotBlank()) prefs[KEY_OFFICER_STATION] = station.trim()
    }
  }

  sealed interface PinVerifyOutcome {
    data object Success : PinVerifyOutcome
    data class Failed(val attempts: Int, val lockoutMs: Long) : PinVerifyOutcome
    data class LockedOut(val remainingMs: Long) : PinVerifyOutcome
    data object NotConfigured : PinVerifyOutcome
  }

  suspend fun verifyPin(pin: String, nowWallMs: Long = System.currentTimeMillis()): PinVerifyOutcome {
    val prefs = context.vaultPrefsDataStore.data.first()
    val hashB64 = prefs[KEY_PIN_HASH] ?: return PinVerifyOutcome.NotConfigured
    val saltB64 = prefs[KEY_PIN_SALT] ?: return PinVerifyOutcome.NotConfigured
    val lockoutUntil = prefs[KEY_LOCKOUT_UNTIL] ?: 0L
    if (lockoutUntil > nowWallMs) {
      return PinVerifyOutcome.LockedOut(lockoutUntil - nowWallMs)
    }

    val salt = Base64.decode(saltB64, Base64.NO_WRAP)
    val expected = Base64.decode(hashB64, Base64.NO_WRAP)
    val actual = withContext(Dispatchers.Default) { hashPin(pin, salt) }
    val matches = MessageDigest.isEqual(expected, actual)
    return if (matches) {
      context.vaultPrefsDataStore.edit {
        it[KEY_FAILED_ATTEMPTS] = 0
        it[KEY_LOCKOUT_UNTIL] = 0L
      }
      PinVerifyOutcome.Success
    } else {
      val nextAttempts = (prefs[KEY_FAILED_ATTEMPTS] ?: 0) + 1
      val penalty = computeBackoffDurationMs(nextAttempts)
      val nextUntil = if (penalty > 0L) nowWallMs + penalty else 0L
      context.vaultPrefsDataStore.edit {
        it[KEY_FAILED_ATTEMPTS] = nextAttempts
        it[KEY_LOCKOUT_UNTIL] = nextUntil
      }
      PinVerifyOutcome.Failed(nextAttempts, penalty)
    }
  }

  suspend fun resetLockoutAfterBiometric() {
    context.vaultPrefsDataStore.edit {
      it[KEY_FAILED_ATTEMPTS] = 0
      it[KEY_LOCKOUT_UNTIL] = 0L
    }
  }

  suspend fun updateAutoLockTimeout(seconds: Int) {
    context.vaultPrefsDataStore.edit { it[KEY_TIMEOUT_SEC] = seconds }
  }

  suspend fun setBiometricEnabled(enabled: Boolean) {
    context.vaultPrefsDataStore.edit { it[KEY_BIOMETRIC] = enabled }
  }

  suspend fun setAccessibilityFlags(highContrast: Boolean, reducedMotion: Boolean) {
    context.vaultPrefsDataStore.edit {
      it[KEY_HIGH_CONTRAST] = highContrast
      it[KEY_REDUCED_MOTION] = reducedMotion
    }
  }

  suspend fun setOfficerProfile(name: String, station: String, role: String) {
    context.vaultPrefsDataStore.edit {
      it[KEY_OFFICER_NAME] = name
      it[KEY_OFFICER_STATION] = station
      it[KEY_OFFICER_ROLE] = role
    }
  }
}
