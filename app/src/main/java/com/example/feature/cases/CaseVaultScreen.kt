package com.example.feature.cases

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
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.FolderSpecial
import androidx.compose.material.icons.outlined.Gavel
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.VerifiedUser
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.core.common.TimeUtil
import com.example.core.common.VaultResult
import com.example.core.database.CaseEntity
import com.example.core.database.DocumentEntity
import com.example.core.database.EvidenceItemEntity
import com.example.core.database.VaultRepository
import com.example.core.designsystem.AlertAmber
import com.example.core.designsystem.DisclaimerBanner
import com.example.core.designsystem.EmptyVaultState
import com.example.core.designsystem.EmeraldVerified
import com.example.core.designsystem.Gold
import com.example.core.designsystem.HashChip
import com.example.core.designsystem.SectionHeader
import com.example.core.designsystem.StatusPill
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CaseVaultScreen(
  cases: List<CaseEntity>,
  documents: List<DocumentEntity>,
  evidenceItems: List<EvidenceItemEntity>,
  repository: VaultRepository,
  actorName: String,
  defaultStation: String,
  onBack: () -> Unit,
  onStatusMessage: (String) -> Unit,
) {
  val scope = rememberCoroutineScope()
  var tab by remember { mutableStateOf(0) }
  var showCreateCase by remember { mutableStateOf(false) }
  var linkTargetCase by remember { mutableStateOf<CaseEntity?>(null) }

  val evidencePicker = rememberLauncherForActivityResult(
    ActivityResultContracts.OpenDocument()
  ) { uri ->
    if (uri != null) {
      scope.launch {
        val res = repository.importEvidenceUri(
          uri = uri,
          title = uri.lastPathSegment ?: "Evidence Exhibit",
          kind = "FILE",
          caseId = cases.firstOrNull()?.caseId,
          actor = actorName,
        )
        when (res) {
          is VaultResult.Success -> onStatusMessage("Evidence stored immutably: ${res.data.sha256.take(12)}…")
          is VaultResult.Error -> onStatusMessage(res.message)
        }
      }
    }
  }

  Scaffold(
    topBar = {
      TopAppBar(
        title = { Text("Case & Evidence Vault") },
        navigationIcon = {
          IconButton(onClick = onBack) {
            Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Back")
          }
        },
      )
    },
    floatingActionButton = {
      if (tab == 0) {
        FloatingActionButton(
          onClick = { showCreateCase = true },
          containerColor = Gold,
          modifier = Modifier.testTag("case_create_fab"),
        ) {
          Icon(Icons.Outlined.Add, contentDescription = "New Case")
        }
      }
    },
  ) { pad ->
    Column(modifier = Modifier.fillMaxSize().padding(pad)) {
      TabRow(selectedTabIndex = tab) {
        Tab(selected = tab == 0, onClick = { tab = 0 }, text = { Text("Cases (${cases.size})") })
        Tab(selected = tab == 1, onClick = { tab = 1 }, text = { Text("Evidence (${evidenceItems.size})") })
      }

      when (tab) {
        0 -> {
          LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
          ) {
            if (cases.isEmpty()) {
              item {
                EmptyVaultState(
                  title = "No Cases Created",
                  hint = "Tap + to register a synthetic/training Case CR reference. Imported files are never auto-declared evidence without confirmation.",
                  icon = Icons.Outlined.FolderSpecial,
                )
              }
            } else {
              items(cases, key = { it.caseId }) { c ->
                val linkedDocs = documents.filter { it.caseId == c.caseId }
                Card(
                  colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                  border = BorderStroke(1.dp, if (c.legalHold) AlertAmber else MaterialTheme.colorScheme.outline),
                ) {
                  Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                      modifier = Modifier.fillMaxWidth(),
                      horizontalArrangement = Arrangement.SpaceBetween,
                      verticalAlignment = Alignment.CenterVertically,
                    ) {
                      Text("${c.crNo} (${c.type})", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.titleMedium)
                      Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        if (c.legalHold) StatusPill("LEGAL HOLD", AlertAmber)
                        StatusPill(c.status, Gold)
                      }
                    }
                    Text("Station: ${c.station} • Officer: ${c.assignedOfficer}", style = MaterialTheme.typography.bodySmall)
                    Text("Linked Documents: ${linkedDocs.size} | Tags: ${c.tags.ifBlank { "none" }}", style = MaterialTheme.typography.labelMedium)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                      OutlinedButton(
                        onClick = { linkTargetCase = c },
                        modifier = Modifier.weight(1f).height(48.dp),
                      ) {
                        Icon(Icons.Outlined.Link, contentDescription = null)
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Link Doc")
                      }
                      OutlinedButton(
                        onClick = { scope.launch { repository.toggleCaseLegalHold(c.caseId, actorName) } },
                        modifier = Modifier.weight(1f).height(48.dp),
                      ) {
                        Icon(Icons.Outlined.Gavel, contentDescription = null)
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(if (c.legalHold) "Release Hold" else "Legal Hold")
                      }
                    }
                  }
                }
              }
            }
          }
        }

        1 -> {
          LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
          ) {
            item {
              DisclaimerBanner(
                text = "Rule R7: SHA-256 verification supports file integrity only and does not prove chain of custody, authenticity, or legal admissibility.",
              )
            }
            item {
              Button(
                onClick = { evidencePicker.launch(arrayOf("*/*")) },
                modifier = Modifier.fillMaxWidth().height(50.dp).testTag("evidence_import_btn"),
              ) {
                Text("Import Immutable Evidence File")
              }
            }
            items(evidenceItems, key = { it.evidenceId }) { ev ->
              Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
              ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                  Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(ev.title, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                    StatusPill(ev.kind, EmeraldVerified)
                  }
                  Text("Imported: ${TimeUtil.formatUtcDisplay(ev.importedAt)}", style = MaterialTheme.typography.labelSmall)
                  HashChip(sha256 = ev.sha256)
                  OutlinedButton(
                    onClick = {
                      scope.launch {
                        val res = repository.verifyObjectIntegrity(ev.evidenceId, ev.originalPath, ev.sha256, actorName)
                        onStatusMessage(res.message)
                      }
                    },
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                  ) {
                    Icon(Icons.Outlined.VerifiedUser, contentDescription = null)
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Re-Verify SHA-256 Integrity")
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  if (showCreateCase) {
    var crNo by remember { mutableStateOf("") }
    var station by remember { mutableStateOf(defaultStation) }
    var type by remember { mutableStateOf("Investigation") }
    var tags by remember { mutableStateOf("") }
    AlertDialog(
      onDismissRequest = { showCreateCase = false },
      title = { Text("Create Case Record") },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          OutlinedTextField(value = crNo, onValueChange = { crNo = it }, label = { Text("CR / Case Reference (Synthetic)") }, singleLine = true, modifier = Modifier.testTag("case_cr_input"))
          OutlinedTextField(value = station, onValueChange = { station = it }, label = { Text("Station / Unit") }, singleLine = true)
          OutlinedTextField(value = type, onValueChange = { type = it }, label = { Text("Case Category") }, singleLine = true)
          OutlinedTextField(value = tags, onValueChange = { tags = it }, label = { Text("Tags (comma-separated)") }, singleLine = true)
        }
      },
      confirmButton = {
        TextButton(
          onClick = {
            if (crNo.isNotBlank()) {
              scope.launch {
                repository.createCase(crNo, station, type, actorName, tags, false, "", actorName)
                showCreateCase = false
              }
            }
          },
          modifier = Modifier.testTag("case_save_btn"),
        ) { Text("Create") }
      },
      dismissButton = { TextButton(onClick = { showCreateCase = false }) { Text("Cancel") } },
    )
  }

  if (linkTargetCase != null) {
    val target = linkTargetCase!!
    val unlinked = documents.filter { it.caseId != target.caseId }
    AlertDialog(
      onDismissRequest = { linkTargetCase = null },
      title = { Text("Confirm Linking Document to ${target.crNo}") },
      text = {
        if (unlinked.isEmpty()) {
          Text("All documents are already linked or vault is empty.")
        } else {
          LazyColumn(modifier = Modifier.height(220.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            items(unlinked, key = { it.docId }) { d ->
              OutlinedButton(
                onClick = {
                  scope.launch {
                    repository.linkDocumentToCase(d.docId, target.caseId, actorName)
                    linkTargetCase = null
                    onStatusMessage("Linked '${d.title}' to ${target.crNo}.")
                  }
                },
                modifier = Modifier.fillMaxWidth().height(48.dp),
              ) {
                Text(d.title, maxLines = 1)
              }
            }
          }
        }
      },
      confirmButton = { TextButton(onClick = { linkTargetCase = null }) { Text("Close") } },
    )
  }
}
