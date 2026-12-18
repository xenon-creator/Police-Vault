package com.example.feature.more

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Analytics
import androidx.compose.material.icons.outlined.AssignmentTurnedIn
import androidx.compose.material.icons.outlined.Backup
import androidx.compose.material.icons.outlined.Book
import androidx.compose.material.icons.outlined.CameraAlt
import androidx.compose.material.icons.outlined.FolderSpecial
import androidx.compose.material.icons.outlined.GraphicEq
import androidx.compose.material.icons.outlined.Input
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.PrivacyTip
import androidx.compose.material.icons.outlined.Stop
import androidx.compose.material.icons.outlined.VerifiedUser
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.example.core.common.IdGenerator
import com.example.core.common.TimeUtil
import com.example.core.common.VaultResult
import com.example.core.database.AuditEventEntity
import com.example.core.database.AudioNoteEntity
import com.example.core.database.VaultRepository
import com.example.core.database.WorkflowTaskEntity
import com.example.core.designsystem.AlertAmber
import com.example.core.designsystem.CrimsonAlert
import com.example.core.designsystem.DevanagariFontFamily
import com.example.core.designsystem.DisclaimerBanner
import com.example.core.designsystem.EmeraldVerified
import com.example.core.designsystem.Gold
import com.example.core.designsystem.HashChip
import com.example.core.designsystem.SectionHeader
import com.example.core.designsystem.StatusPill
import com.example.core.security.AuditChainVerification
import com.example.core.security.PinLockManager
import com.example.core.security.SecuritySettings
import com.example.core.storage.VaultStorageStats
import com.example.engine.speech.AudioNoteRecorder
import com.example.engine.speech.OfflineTtsController
import kotlinx.coroutines.launch
import java.io.File

@Composable
fun MoreHubScreen(
  onOpenRegisters: () -> Unit,
  onOpenCaseVault: () -> Unit,
  onOpenIncomingShare: () -> Unit,
  onOpenEvidenceCamera: () -> Unit,
  onOpenForensics: () -> Unit,
  onOpenGovernance: (Int) -> Unit,
) {
  LazyColumn(
    modifier = Modifier.fillMaxSize().testTag("more_lazy_list"),
    contentPadding = PaddingValues(16.dp),
    verticalArrangement = Arrangement.spacedBy(10.dp),
  ) {
    item {
      SectionHeader("Workspaces & Operations")
    }
    item {
      MoreMenuCard("Case & Evidence Vault", "CR records, legal hold, immutable exhibits", Icons.Outlined.FolderSpecial, "more_cases", onOpenCaseVault)
    }
    item {
      MoreMenuCard("Digital Registers & Batch", "7 station registers + CSV/PDF/Batch DOCX", Icons.Outlined.Book, "more_registers", onOpenRegisters)
    }
    item {
      MoreMenuCard("Evidence Camera & Map", "Foreground GPS, mock/clock flags, accuracy circles", Icons.Outlined.CameraAlt, "more_evcam", onOpenEvidenceCamera)
    }
    item {
      MoreMenuCard("Incoming Share & Import", "Untrusted R3 sanitization & duplicate check", Icons.Outlined.Input, "more_share", onOpenIncomingShare)
    }
    item {
      MoreMenuCard("Forensic Analyzer Suite", "CDR, IPDR, Cell-Site, Timeline & Graph", Icons.Outlined.Analytics, "more_forensics", onOpenForensics)
    }

    item {
      Spacer(modifier = Modifier.height(6.dp))
      SectionHeader("Governance, Speech & Security")
    }
    item {
      MoreMenuCard("Workflow & Review Queue", "Draft -> Review -> Approval tasks & reminders", Icons.Outlined.AssignmentTurnedIn, "more_workflow") {
        onOpenGovernance(0)
      }
    }
    item {
      MoreMenuCard("Audio Notes & Offline TTS", "Hashed voice notes + Hindi/Marathi/English TTS", Icons.Outlined.GraphicEq, "more_audio") {
        onOpenGovernance(1)
      }
    }
    item {
      MoreMenuCard("Privacy, Backup & Accessibility", "Auto-lock, high contrast, encrypted backup drill", Icons.Outlined.PrivacyTip, "more_privacy") {
        onOpenGovernance(2)
      }
    }
    item {
      MoreMenuCard("Tamper-Evident Audit Log", "Hash-chained event log & integrity check", Icons.Outlined.VerifiedUser, "more_audit") {
        onOpenGovernance(3)
      }
    }
  }
}

@Composable
private fun MoreMenuCard(
  title: String,
  subtitle: String,
  icon: ImageVector,
  tag: String,
  onClick: () -> Unit,
) {
  Card(
    modifier = Modifier.fillMaxWidth().clickable(onClick = onClick).testTag(tag),
    shape = RoundedCornerShape(14.dp),
    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
  ) {
    Row(
      modifier = Modifier.padding(14.dp),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
      Icon(icon, contentDescription = title, tint = Gold, modifier = Modifier.size(24.dp))
      Column(modifier = Modifier.weight(1f)) {
        Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
        Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
      }
    }
  }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun GovernanceWorkspaceScreen(
  initialTab: Int,
  tasks: List<WorkflowTaskEntity>,
  audioNotes: List<AudioNoteEntity>,
  auditEvents: List<AuditEventEntity>,
  auditVerification: AuditChainVerification?,
  storageStats: VaultStorageStats,
  settings: SecuritySettings,
  pinLockManager: PinLockManager,
  ttsController: OfflineTtsController,
  repository: VaultRepository,
  onVerifyAudit: () -> Unit,
  onShareFile: (File, String) -> Unit,
  onStatusMessage: (String) -> Unit,
  onBack: () -> Unit,
) {
  val context = LocalContext.current
  val scope = rememberCoroutineScope()
  var tab by remember { mutableStateOf(initialTab.coerceIn(0, 3)) }
  var showAddTask by remember { mutableStateOf(false) }

  Scaffold(
    topBar = {
      TopAppBar(
        title = { Text("Governance & Security") },
        navigationIcon = {
          IconButton(onClick = onBack) {
            Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Back")
          }
        },
      )
    },
  ) { pad ->
    Column(modifier = Modifier.fillMaxSize().padding(pad)) {
      TabRow(selectedTabIndex = tab) {
        Tab(selected = tab == 0, onClick = { tab = 0 }, text = { Text("Workflow") })
        Tab(selected = tab == 1, onClick = { tab = 1 }, text = { Text("Audio/TTS") })
        Tab(selected = tab == 2, onClick = { tab = 2 }, text = { Text("Privacy") })
        Tab(selected = tab == 3, onClick = { tab = 3 }, text = { Text("Audit") })
      }

      when (tab) {
        0 -> {
          LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
          ) {
            item {
              DisclaimerBanner(
                text = "Digital workflow approval tracks internal review status only and is NOT a legally valid digital signature.",
              )
            }
            item {
              Button(
                onClick = { showAddTask = true },
                modifier = Modifier.fillMaxWidth().height(48.dp).testTag("workflow_add_task_btn"),
              ) {
                Text("Add Workflow Task")
              }
            }
            items(tasks, key = { it.taskId }) { task ->
              val nextStatus = when (task.status) {
                "DRAFT" -> "REVIEW"
                "REVIEW" -> "APPROVED"
                "APPROVED" -> "DISPATCH"
                else -> "COMPLETED"
              }
              Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
              ) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                  Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(task.title, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                    StatusPill(task.status, if (task.status == "COMPLETED") EmeraldVerified else Gold)
                  }
                  Text("Assignee: ${task.assignee} • Priority: ${task.priority} • Due: ${TimeUtil.formatUtcDisplay(task.dueDate).take(10)}", style = MaterialTheme.typography.labelMedium)
                  if (task.status != "COMPLETED") {
                    OutlinedButton(
                      onClick = {
                        scope.launch {
                          repository.upsertTask(task.copy(status = nextStatus), settings.officerDisplayName)
                        }
                      },
                      modifier = Modifier.height(48.dp),
                    ) {
                      Text("Advance -> $nextStatus")
                    }
                  }
                }
              }
            }
          }
        }

        1 -> {
          val ttsReady by ttsController.isReady.collectAsState()
          val ttsSpeaking by ttsController.isSpeaking.collectAsState()
          val langStatuses by ttsController.languageStatuses.collectAsState()
          var ttsLang by remember { mutableStateOf("hi") }
          var ttsRate by remember { mutableFloatStateOf(1.0f) }
          var ttsSampleText by remember {
            mutableStateOf("पुलिस वॉल्ट ऑफलाइन कार्यक्षेत्र। दस्तावेज़ सुरक्षा जाँच पूर्ण।")
          }
          var hasAudioPerm by remember {
            mutableStateOf(
              ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
                PackageManager.PERMISSION_GRANTED
            )
          }
          val audioRecorder = remember { AudioNoteRecorder(context) }
          var isRecording by remember { mutableStateOf(false) }
          var noteSubject by remember { mutableStateOf("Field Voice Memo") }
          var noteDraft by remember { mutableStateOf("") }

          val micLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            hasAudioPerm = granted
          }

          LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
          ) {
            item {
              SectionHeader("Offline TTS & Language Pack Status")
              Spacer(modifier = Modifier.height(6.dp))
              langStatuses.forEach { st ->
                Text(
                  text = "• ${st.label}: ${if (st.offlineReady) "Offline Ready" else st.detail}",
                  style = MaterialTheme.typography.bodySmall,
                  color = if (st.offlineReady) EmeraldVerified else AlertAmber,
                  fontFamily = DevanagariFontFamily,
                )
              }
            }
            item {
              Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("en" to "English", "hi" to "Hindi", "mr" to "Marathi").forEach { (c, l) ->
                  FilterChip(selected = ttsLang == c, onClick = { ttsLang = c }, label = { Text(l) })
                }
              }
              OutlinedTextField(
                value = ttsSampleText,
                onValueChange = { ttsSampleText = it },
                label = { Text("Read-Aloud Text (EN / HI / MR)") },
                textStyle = MaterialTheme.typography.bodyMedium.copy(fontFamily = DevanagariFontFamily),
                minLines = 2,
                modifier = Modifier.fillMaxWidth(),
              )
              Text("Speech Speed: ${"%.1f".format(ttsRate)}x", style = MaterialTheme.typography.labelMedium)
              Slider(value = ttsRate, onValueChange = { ttsRate = it }, valueRange = 0.6f..1.6f)
              Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                Button(
                  onClick = { ttsController.speak(ttsSampleText, ttsLang, ttsRate) },
                  enabled = ttsReady,
                  modifier = Modifier.weight(1f).height(48.dp).testTag("tts_play_btn"),
                ) {
                  Icon(Icons.Outlined.PlayArrow, contentDescription = null)
                  Spacer(modifier = Modifier.width(4.dp))
                  Text(if (ttsSpeaking) "Speaking…" else "Speak")
                }
                OutlinedButton(
                  onClick = { ttsController.stop() },
                  modifier = Modifier.height(48.dp),
                ) {
                  Icon(Icons.Outlined.Stop, contentDescription = null)
                  Text("Stop")
                }
              }
            }

            item {
              SectionHeader("Encrypted Audio Notes (Original Hashed)")
              Spacer(modifier = Modifier.height(6.dp))
              OutlinedTextField(
                value = noteSubject,
                onValueChange = { noteSubject = it },
                label = { Text("Audio Note Subject") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
              )
              Spacer(modifier = Modifier.height(6.dp))
              OutlinedTextField(
                value = noteDraft,
                onValueChange = { noteDraft = it },
                label = { Text("Manual Transcript Draft (Editable)") },
                minLines = 2,
                modifier = Modifier.fillMaxWidth(),
              )
              Spacer(modifier = Modifier.height(8.dp))
              Button(
                onClick = {
                  if (!hasAudioPerm) {
                    micLauncher.launch(Manifest.permission.RECORD_AUDIO)
                  } else if (!isRecording) {
                    runCatching {
                      audioRecorder.startRecording()
                      isRecording = true
                    }.onFailure { onStatusMessage("Mic unavailable: ${it.message}") }
                  } else {
                    val stopped = audioRecorder.stopRecording()
                    isRecording = false
                    if (stopped != null) {
                      scope.launch {
                        repository.saveAudioNote(
                          subject = noteSubject,
                          tempAudioFile = stopped.first,
                          durationMs = stopped.second,
                          transcriptDraft = noteDraft,
                          caseId = null,
                          actor = settings.officerDisplayName,
                        )
                        onStatusMessage("Audio note encrypted & hashed in vault.")
                      }
                    }
                  }
                },
                modifier = Modifier.fillMaxWidth().height(48.dp).testTag("audio_record_btn"),
              ) {
                Icon(Icons.Outlined.Mic, contentDescription = null)
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                  when {
                    !hasAudioPerm -> "Grant Microphone Permission"
                    isRecording -> "Stop & Save Encrypted Audio"
                    else -> "Record Audio Note"
                  }
                )
              }
            }

            items(audioNotes, key = { it.noteId }) { n ->
              Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
              ) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                  Text("${n.subject} (${n.durationMs / 1000}s)", fontWeight = FontWeight.SemiBold)
                  HashChip(sha256 = n.sha256)
                  if (n.transcriptDraft.isNotBlank()) {
                    Text(n.transcriptDraft, style = MaterialTheme.typography.bodySmall)
                  }
                }
              }
            }
          }
        }

        2 -> {
          var lastBackupFile by remember { mutableStateOf<File?>(null) }
          LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
          ) {
            item {
              SectionHeader("Encrypted Storage Breakdown")
              Spacer(modifier = Modifier.height(6.dp))
              Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
              ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                  Text("Total Vault Files: ${storageStats.fileCount}", fontWeight = FontWeight.SemiBold)
                  Text("Originals (Immutable): ${storageStats.originalsBytes / 1024} KB", style = MaterialTheme.typography.bodySmall)
                  Text("Derivatives: ${storageStats.derivativesBytes / 1024} KB", style = MaterialTheme.typography.bodySmall)
                  Text("Working Copies: ${storageStats.workingBytes / 1024} KB", style = MaterialTheme.typography.bodySmall)
                  Text("Transient Exports: ${storageStats.exportsBytes / 1024} KB", style = MaterialTheme.typography.bodySmall)
                }
              }
            }

            item {
              SectionHeader("Auto-Lock & Accessibility")
              Spacer(modifier = Modifier.height(6.dp))
              Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(0 to "Immediate", 30 to "30s", 60 to "1m", 300 to "5m").forEach { (sec, lbl) ->
                  FilterChip(
                    selected = settings.autoLockTimeoutSeconds == sec,
                    onClick = { scope.launch { pinLockManager.updateAutoLockTimeout(sec) } },
                    label = { Text(lbl) },
                  )
                }
              }
              Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
              ) {
                Text("High Contrast Mode (Accessibility)")
                Switch(
                  checked = settings.highContrastMode,
                  onCheckedChange = { hc ->
                    scope.launch { pinLockManager.setAccessibilityFlags(hc, settings.reducedMotionMode) }
                  },
                  modifier = Modifier.testTag("privacy_high_contrast_switch"),
                )
              }
              Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
              ) {
                Text("Reduced Motion")
                Switch(
                  checked = settings.reducedMotionMode,
                  onCheckedChange = { rm ->
                    scope.launch { pinLockManager.setAccessibilityFlags(settings.highContrastMode, rm) }
                  },
                )
              }
            }

            item {
              SectionHeader("Encrypted Backup & Restore Drill (P6-S5)")
              Spacer(modifier = Modifier.height(6.dp))
              Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                Button(
                  onClick = {
                    scope.launch {
                      when (val res = repository.createEncryptedBackupArchive(settings.officerDisplayName)) {
                        is VaultResult.Success -> {
                          lastBackupFile = res.data
                          onStatusMessage("Encrypted backup created: ${res.data.name}")
                        }
                        is VaultResult.Error -> onStatusMessage(res.message)
                      }
                    }
                  },
                  modifier = Modifier.weight(1f).height(48.dp).testTag("privacy_backup_btn"),
                ) {
                  Icon(Icons.Outlined.Backup, contentDescription = null)
                  Spacer(modifier = Modifier.width(6.dp))
                  Text("Create Backup")
                }
                OutlinedButton(
                  onClick = {
                    val f = lastBackupFile
                    if (f == null) {
                      onStatusMessage("Create a backup first to run restore verification.")
                    } else {
                      scope.launch {
                        when (val res = repository.verifyBackupRestoreDrill(f, settings.officerDisplayName)) {
                          is VaultResult.Success -> onStatusMessage(res.data)
                          is VaultResult.Error -> onStatusMessage(res.message)
                        }
                      }
                    }
                  },
                  modifier = Modifier.weight(1f).height(48.dp).testTag("privacy_restore_drill_btn"),
                ) {
                  Text("Restore Drill")
                }
              }
            }
          }
        }

        3 -> {
          LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
          ) {
            item {
              DisclaimerBanner(
                text = "Local hash-chained audit log is tamper-evident (any altered row breaks the SHA-256 chain), not tamper-proof without a remote audit server.",
              )
            }
            item {
              Button(
                onClick = onVerifyAudit,
                modifier = Modifier.fillMaxWidth().height(48.dp).testTag("audit_verify_chain_btn"),
              ) {
                Icon(Icons.Outlined.VerifiedUser, contentDescription = null)
                Spacer(modifier = Modifier.width(6.dp))
                Text("Verify Audit Hash Chain (${auditEvents.size} events)")
              }
            }
            if (auditVerification != null) {
              item {
                DisclaimerBanner(
                  text = auditVerification.message,
                  isWarning = !auditVerification.isValid,
                )
              }
            }
            items(auditEvents, key = { it.auditId }) { ev ->
              Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
              ) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                  Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text("#${ev.seqNo} • ${ev.action}", fontWeight = FontWeight.SemiBold, color = Gold)
                    StatusPill(
                      ev.outcome,
                      when (ev.outcome) {
                        "SUCCESS" -> EmeraldVerified
                        "DENIED" -> AlertAmber
                        else -> CrimsonAlert
                      },
                    )
                  }
                  Text("${ev.actor} -> ${ev.objectRef}", style = MaterialTheme.typography.bodySmall)
                  Text(ev.detail, style = MaterialTheme.typography.bodySmall)
                  Text("${TimeUtil.formatUtcDisplay(ev.timestamp)} • Hash ${ev.entryHash.take(16)}…", style = MaterialTheme.typography.labelSmall)
                }
              }
            }
          }
        }
      }
    }
  }

  if (showAddTask) {
    var title by remember { mutableStateOf("") }
    var priority by remember { mutableStateOf("NORMAL") }
    AlertDialog(
      onDismissRequest = { showAddTask = false },
      title = { Text("New Workflow Task") },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("Task Title") }, singleLine = true)
          Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("HIGH", "NORMAL", "LOW").forEach { p ->
              FilterChip(selected = priority == p, onClick = { priority = p }, label = { Text(p) })
            }
          }
        }
      },
      confirmButton = {
        TextButton(
          onClick = {
            if (title.isNotBlank()) {
              scope.launch {
                repository.upsertTask(
                  WorkflowTaskEntity(
                    taskId = IdGenerator.newId("tsk"),
                    title = title,
                    assignee = settings.officerDisplayName,
                    dueDate = System.currentTimeMillis() + 86_400_000L,
                    status = "DRAFT",
                    priority = priority,
                  ),
                  settings.officerDisplayName,
                )
                showAddTask = false
              }
            }
          },
        ) { Text("Save") }
      },
      dismissButton = { TextButton(onClick = { showAddTask = false }) { Text("Cancel") } },
    )
  }
}
