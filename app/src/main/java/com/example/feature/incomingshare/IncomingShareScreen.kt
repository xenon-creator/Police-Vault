package com.example.feature.incomingshare

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.FileOpen
import androidx.compose.material.icons.outlined.Input
import androidx.compose.material.icons.outlined.Security
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.core.common.TimeUtil
import com.example.core.database.ImportRecordEntity
import com.example.core.database.ImportedFileOutcome
import com.example.core.designsystem.AlertAmber
import com.example.core.designsystem.CrimsonAlert
import com.example.core.designsystem.DisclaimerBanner
import com.example.core.designsystem.EmptyVaultState
import com.example.core.designsystem.EmeraldVerified
import com.example.core.designsystem.Gold
import com.example.core.designsystem.SectionHeader
import com.example.core.designsystem.StatusPill

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun IncomingShareScreen(
  pendingUris: List<Pair<Uri, String>>,
  lastOutcomes: List<ImportedFileOutcome>,
  importHistory: List<ImportRecordEntity>,
  onEnqueueUris: (List<Uri>) -> Unit,
  onProcessQueue: () -> Unit,
  onClearQueue: () -> Unit,
  onOpenDocument: (String) -> Unit,
  onBack: () -> Unit,
) {
  val docPicker = rememberLauncherForActivityResult(
    ActivityResultContracts.OpenMultipleDocuments()
  ) { uris ->
    if (uris.isNotEmpty()) onEnqueueUris(uris)
  }

  Scaffold(
    topBar = {
      TopAppBar(
        title = { Text("Import & Share Review") },
        navigationIcon = {
          IconButton(onClick = onBack) {
            Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Back")
          }
        },
      )
    },
  ) { pad ->
    LazyColumn(
      modifier = Modifier.fillMaxSize().padding(pad),
      contentPadding = PaddingValues(16.dp),
      verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
      item {
        DisclaimerBanner(
          text = "Rule R3: Incoming files from WhatsApp, Gmail, Telegram, or Files are treated as untrusted. Magic bytes, extension/MIME match, ZIP bombs, OOXML macros, and PDF encryption/JS are checked before vault storage.",
        )
      }

      item {
        Button(
          onClick = {
            docPicker.launch(
              arrayOf(
                "application/pdf",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                "image/*",
                "text/*",
              )
            )
          },
          modifier = Modifier.fillMaxWidth().height(50.dp).testTag("import_saf_picker_btn"),
        ) {
          Icon(Icons.Outlined.FileOpen, contentDescription = null)
          Spacer(modifier = Modifier.width(8.dp))
          Text("Pick Files Safely (DOCX, PDF, Image, CSV, TXT)")
        }
      }

      if (pendingUris.isNotEmpty()) {
        item {
          SectionHeader("Pending Import Queue (${pendingUris.size})")
          Spacer(modifier = Modifier.height(6.dp))
          pendingUris.forEach { (uri, source) ->
            Card(
              colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
              border = BorderStroke(1.dp, Gold.copy(alpha = 0.5f)),
              modifier = Modifier.fillMaxWidth().padding(bottom = 6.dp),
            ) {
              Column(modifier = Modifier.padding(12.dp)) {
                Text("Source: $source", style = MaterialTheme.typography.labelMedium, color = Gold)
                Text(uri.lastPathSegment ?: uri.toString(), style = MaterialTheme.typography.bodySmall)
              }
            }
          }
          Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
            Button(
              onClick = onProcessQueue,
              modifier = Modifier.weight(1f).height(48.dp).testTag("import_process_queue_btn"),
            ) {
              Icon(Icons.Outlined.Security, contentDescription = null)
              Spacer(modifier = Modifier.width(6.dp))
              Text("Sanitize & Import")
            }
            OutlinedButton(onClick = onClearQueue, modifier = Modifier.height(48.dp)) {
              Text("Clear")
            }
          }
        }
      }

      if (lastOutcomes.isNotEmpty()) {
        item {
          SectionHeader("Recent Import Review Summary")
        }
        items(lastOutcomes, key = { it.importRecord.importId }) { out ->
          val rec = out.importRecord
          val statusColor = when (rec.status) {
            "ACCEPTED" -> EmeraldVerified
            "DUPLICATE" -> AlertAmber
            else -> CrimsonAlert
          }
          Card(
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, statusColor.copy(alpha = 0.5f)),
          ) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
              Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
              ) {
                Text(rec.originalFileName, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                StatusPill(label = rec.status, color = statusColor)
              }
              Text("Type: ${rec.detectedType} • Size: ${rec.sizeBytes} B • Source: ${rec.sourceName}", style = MaterialTheme.typography.labelMedium)
              Text(rec.reason, style = MaterialTheme.typography.bodySmall)
              if (rec.routedDocId != null) {
                OutlinedButton(
                  onClick = { onOpenDocument(rec.routedDocId) },
                  modifier = Modifier.height(48.dp),
                ) {
                  Text("Open Routed Document")
                }
              }
            }
          }
        }
      }

      item {
        SectionHeader("Import Audit History (${importHistory.size})")
      }
      if (importHistory.isEmpty()) {
        item {
          EmptyVaultState(
            title = "No External Imports Logged",
            hint = "Files opened via Android Share / Open-With or the file picker appear here with SHA-256 and validation status.",
            icon = Icons.Outlined.Input,
          )
        }
      } else {
        items(importHistory.take(20), key = { it.importId }) { rec ->
          val color = when (rec.status) {
            "ACCEPTED" -> EmeraldVerified
            "DUPLICATE" -> AlertAmber
            else -> CrimsonAlert
          }
          Card(
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
          ) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
              Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(rec.originalFileName, style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
                StatusPill(label = rec.status, color = color)
              }
              Text("${TimeUtil.formatUtcDisplay(rec.importedAt)} • ${rec.detectedType}", style = MaterialTheme.typography.labelSmall)
              if (rec.sha256.isNotBlank()) {
                Text("SHA-256: ${rec.sha256.take(20)}…", style = MaterialTheme.typography.labelSmall, color = EmeraldVerified)
              }
            }
          }
        }
      }
    }
  }
}
