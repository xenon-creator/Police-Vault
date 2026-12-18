package com.example.feature.lock

import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Backspace
import androidx.compose.material.icons.outlined.Fingerprint
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import com.example.core.designsystem.DisclaimerBanner
import com.example.core.designsystem.Gold
import com.example.core.security.SecuritySettings

@Composable
fun VaultLockGateScreen(
  settings: SecuritySettings,
  lockError: String?,
  onSetupPin: (pin: String, enableBiometric: Boolean, officerName: String, station: String) -> Unit,
  onAttemptUnlock: (pin: String) -> Unit,
  onBiometricSuccess: () -> Unit,
) {
  val context = LocalContext.current
  val canUseBiometric = remember(context) {
    val bm = BiometricManager.from(context)
    bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL) ==
      BiometricManager.BIOMETRIC_SUCCESS
  }

  fun launchBiometricPrompt() {
    val activity = context as? FragmentActivity ?: return
    val executor = ContextCompat.getMainExecutor(activity)
    val prompt = BiometricPrompt(
      activity,
      executor,
      object : BiometricPrompt.AuthenticationCallback() {
        override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
          onBiometricSuccess()
        }
      },
    )
    val info = BiometricPrompt.PromptInfo.Builder()
      .setTitle("Unlock Police Vault")
      .setSubtitle("Offline workspace authentication")
      .setAllowedAuthenticators(
        BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL
      )
      .build()
    prompt.authenticate(info)
  }

  LaunchedEffect(settings.isPinConfigured, settings.biometricEnabled) {
    if (settings.isPinConfigured && settings.biometricEnabled && canUseBiometric) {
      launchBiometricPrompt()
    }
  }

  Box(
    modifier = Modifier
      .fillMaxSize()
      .background(MaterialTheme.colorScheme.background)
      .systemBarsPadding()
      .padding(20.dp),
    contentAlignment = Alignment.Center,
  ) {
    Column(
      modifier = Modifier
        .widthIn(max = 460.dp)
        .verticalScroll(rememberScrollState()),
      horizontalAlignment = Alignment.CenterHorizontally,
      verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
      Box(
        modifier = Modifier
          .size(64.dp)
          .clip(RoundedCornerShape(18.dp))
          .background(MaterialTheme.colorScheme.primaryContainer)
          .border(1.dp, Gold.copy(alpha = 0.5f), RoundedCornerShape(18.dp)),
        contentAlignment = Alignment.Center,
      ) {
        Icon(
          imageVector = if (settings.isPinConfigured) Icons.Outlined.Lock else Icons.Outlined.Shield,
          contentDescription = "Vault Lock",
          tint = Gold,
          modifier = Modifier.size(32.dp),
        )
      }

      Text(
        text = if (settings.isPinConfigured) "Police Vault Locked" else "Initialize Offline Vault",
        style = MaterialTheme.typography.headlineMedium,
        color = MaterialTheme.colorScheme.onBackground,
        textAlign = TextAlign.Center,
      )
      Text(
        text = if (settings.isPinConfigured) {
          "Enter your vault PIN or authenticate with device biometrics."
        } else {
          "Set a 4–8 digit PIN to protect encrypted local cases, scans, and forensic records."
        },
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        textAlign = TextAlign.Center,
      )

      if (!settings.isPinConfigured) {
        var pin by remember { mutableStateOf("") }
        var confirmPin by remember { mutableStateOf("") }
        var officerName by remember { mutableStateOf("Duty Officer") }
        var station by remember { mutableStateOf("Unit-01") }
        var biometricToggle by remember { mutableStateOf(canUseBiometric) }
        var localErr by remember { mutableStateOf<String?>(null) }

        OutlinedTextField(
          value = officerName,
          onValueChange = { officerName = it },
          label = { Text("Officer Display Name") },
          singleLine = true,
          modifier = Modifier.fillMaxWidth().testTag("setup_officer_input"),
        )
        OutlinedTextField(
          value = station,
          onValueChange = { station = it },
          label = { Text("Station / Unit Reference") },
          singleLine = true,
          modifier = Modifier.fillMaxWidth().testTag("setup_station_input"),
        )
        OutlinedTextField(
          value = pin,
          onValueChange = { if (it.length <= 8 && it.all(Char::isDigit)) pin = it },
          label = { Text("Vault PIN (4–8 digits)") },
          singleLine = true,
          modifier = Modifier.fillMaxWidth().testTag("setup_pin_input"),
        )
        OutlinedTextField(
          value = confirmPin,
          onValueChange = { if (it.length <= 8 && it.all(Char::isDigit)) confirmPin = it },
          label = { Text("Confirm PIN") },
          singleLine = true,
          modifier = Modifier.fillMaxWidth().testTag("setup_pin_confirm_input"),
        )

        if (canUseBiometric) {
          Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
          ) {
            Text("Enable Biometric Unlock", style = MaterialTheme.typography.bodyMedium)
            Switch(
              checked = biometricToggle,
              onCheckedChange = { biometricToggle = it },
              modifier = Modifier.testTag("setup_biometric_switch"),
            )
          }
        }

        val err = localErr ?: lockError
        if (err != null) {
          Text(err, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium)
        }

        Button(
          onClick = {
            when {
              pin.length < 4 -> localErr = "PIN must be at least 4 digits."
              pin != confirmPin -> localErr = "PIN entries do not match."
              else -> {
                localErr = null
                onSetupPin(pin, biometricToggle, officerName, station)
              }
            }
          },
          modifier = Modifier.fillMaxWidth().height(50.dp).testTag("setup_vault_button"),
        ) {
          Text("Create Encrypted Vault", fontWeight = FontWeight.SemiBold)
        }
      } else {
        var enteredPin by remember { mutableStateOf("") }

        // PIN dots indicator
        Row(
          horizontalArrangement = Arrangement.spacedBy(12.dp),
          modifier = Modifier.padding(vertical = 8.dp),
        ) {
          val slots = maxOf(4, enteredPin.length)
          repeat(slots) { idx ->
            val filled = idx < enteredPin.length
            Box(
              modifier = Modifier
                .size(16.dp)
                .clip(CircleShape)
                .background(if (filled) Gold else MaterialTheme.colorScheme.surfaceVariant)
                .border(1.dp, Gold.copy(alpha = 0.5f), CircleShape)
            )
          }
        }

        if (lockError != null) {
          Text(
            text = lockError,
            color = MaterialTheme.colorScheme.error,
            style = MaterialTheme.typography.bodyMedium,
            textAlign = TextAlign.Center,
            modifier = Modifier.testTag("lock_error_text"),
          )
        }

        // Tactile 48dp+ numeric keypad
        val rows = listOf(
          listOf("1", "2", "3"),
          listOf("4", "5", "6"),
          listOf("7", "8", "9"),
        )
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
          rows.forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
              row.forEach { digit ->
                PinKeyButton(
                  label = digit,
                  tag = "pin_key_$digit",
                  onClick = {
                    if (enteredPin.length < 8) enteredPin += digit
                  },
                )
              }
            }
          }
          Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            PinKeyButton(
              label = "CLR",
              tag = "pin_key_clear",
              onClick = { enteredPin = "" },
            )
            PinKeyButton(
              label = "0",
              tag = "pin_key_0",
              onClick = { if (enteredPin.length < 8) enteredPin += "0" },
            )
            Surface(
              onClick = { if (enteredPin.isNotEmpty()) enteredPin = enteredPin.dropLast(1) },
              shape = CircleShape,
              color = MaterialTheme.colorScheme.surfaceVariant,
              modifier = Modifier.size(64.dp).testTag("pin_key_backspace"),
            ) {
              Box(contentAlignment = Alignment.Center) {
                Icon(Icons.AutoMirrored.Outlined.Backspace, contentDescription = "Backspace")
              }
            }
          }
        }

        Spacer(modifier = Modifier.height(4.dp))
        Button(
          onClick = {
            val candidate = enteredPin
            enteredPin = ""
            onAttemptUnlock(candidate)
          },
          enabled = enteredPin.length >= 4,
          modifier = Modifier.fillMaxWidth().height(50.dp).testTag("unlock_pin_button"),
        ) {
          Text("Unlock Vault", fontWeight = FontWeight.SemiBold)
        }

        if (settings.biometricEnabled && canUseBiometric) {
          OutlinedButton(
            onClick = { launchBiometricPrompt() },
            modifier = Modifier.fillMaxWidth().height(48.dp).testTag("unlock_biometric_button"),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = Gold),
          ) {
            Icon(Icons.Outlined.Fingerprint, contentDescription = null, modifier = Modifier.size(20.dp))
            Spacer(modifier = Modifier.size(8.dp))
            Text("Use Biometrics / Device Lock")
          }
        }
      }

      DisclaimerBanner(
        text = "Independent offline workspace by Codelancer Cyber Security & Forensics Pvt. Ltd. Screen capture is blocked on sensitive views (FLAG_SECURE).",
      )
    }
  }
}

@Composable
private fun PinKeyButton(
  label: String,
  tag: String,
  onClick: () -> Unit,
) {
  Surface(
    onClick = onClick,
    shape = CircleShape,
    color = MaterialTheme.colorScheme.surfaceVariant,
    modifier = Modifier.size(64.dp).testTag(tag),
  ) {
    Box(contentAlignment = Alignment.Center) {
      Text(
        text = label,
        style = MaterialTheme.typography.titleLarge,
        fontWeight = FontWeight.SemiBold,
        color = MaterialTheme.colorScheme.onSurface,
      )
    }
  }
}
