package com.example.feature.forensics

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.material.icons.outlined.Analytics
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material.icons.outlined.Science
import androidx.compose.material.icons.outlined.UploadFile
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.ForensicWorkspaceState
import com.example.core.common.IdGenerator
import com.example.core.common.TimeUtil
import com.example.core.database.ForensicDatasetEntity
import com.example.core.database.VaultRepository
import com.example.core.designsystem.AlertAmber
import com.example.core.designsystem.CrimsonAlert
import com.example.core.designsystem.DisclaimerBanner
import com.example.core.designsystem.EmptyVaultState
import com.example.core.designsystem.EmeraldVerified
import com.example.core.designsystem.Gold
import com.example.core.designsystem.SectionHeader
import com.example.core.designsystem.StatusPill
import com.example.core.designsystem.Steel
import com.example.engine.docx.DocxDocumentModel
import com.example.engine.docx.DocxEngine
import com.example.engine.docx.DocxParagraph
import com.example.engine.forensics.CautionLibrary
import com.example.engine.forensics.DataQualityReport
import com.example.engine.pdf.PdfEngine
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import java.io.File
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ForensicSuiteScreen(
  datasets: List<ForensicDatasetEntity>,
  state: ForensicWorkspaceState,
  repository: VaultRepository,
  actorName: String,
  onLoadSyntheticFixtures: () -> Unit,
  onAnalyzeDataset: (String) -> Unit,
  onShareFile: (File, String) -> Unit,
  onStatusMessage: (String) -> Unit,
  onBack: () -> Unit,
) {
  val context = LocalContext.current
  val scope = rememberCoroutineScope()
  val json = remember { Json { ignoreUnknownKeys = true } }
  var tab by remember { mutableStateOf(0) }
  var importKind by remember { mutableStateOf("CDR") }
  var maskIdentifiers by remember { mutableStateOf(true) }

  val csvPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
    if (uri != null) {
      scope.launch {
        val text = withContext(Dispatchers.IO) {
          context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }.orEmpty()
        }
        if (text.isNotBlank()) {
          val ds = repository.importForensicCsvText(
            title = uri.lastPathSegment ?: "Imported $importKind",
            kind = importKind,
            provider = "User Imported CSV",
            authority = "Case Scope",
            csvText = text,
            actor = actorName,
          )
          onAnalyzeDataset(ds.datasetId)
          onStatusMessage("Imported & normalized ${ds.title}.")
        }
      }
    }
  }

  Scaffold(
    topBar = {
      TopAppBar(
        title = { Text("Forensic Analyzer Suite") },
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
        Tab(selected = tab == 0, onClick = { tab = 0 }, text = { Text("Data") })
        Tab(selected = tab == 1, onClick = { tab = 1 }, text = { Text("CDR/IPDR") })
        Tab(selected = tab == 2, onClick = { tab = 2 }, text = { Text("Towers/Time") })
        Tab(selected = tab == 3, onClick = { tab = 3 }, text = { Text("Graph") })
      }

      when (tab) {
        0 -> {
          LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
          ) {
            item {
              DisclaimerBanner(
                text = "Rule R4 & R9: Raw records are immutable; every analytic drills down to source file + row. No automated guilt scoring or suspect ranking.",
              )
            }
            item {
              Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("CDR", "IPDR", "TOWER_REF").forEach { k ->
                  FilterChip(selected = importKind == k, onClick = { importKind = k }, label = { Text(k) })
                }
              }
            }
            item {
              Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                Button(
                  onClick = { csvPicker.launch(arrayOf("text/*", "text/csv", "*/*")) },
                  modifier = Modifier.weight(1f).height(48.dp).testTag("forensic_import_csv_btn"),
                ) {
                  Icon(Icons.Outlined.UploadFile, contentDescription = null)
                  Spacer(modifier = Modifier.width(6.dp))
                  Text("Import $importKind CSV")
                }
                OutlinedButton(
                  onClick = onLoadSyntheticFixtures,
                  modifier = Modifier.weight(1f).height(48.dp).testTag("forensic_load_synthetic_btn"),
                ) {
                  Icon(Icons.Outlined.Science, contentDescription = null)
                  Spacer(modifier = Modifier.width(6.dp))
                  Text("Load Synthetic")
                }
              }
            }

            if (datasets.isEmpty()) {
              item {
                EmptyVaultState(
                  title = "No Forensic Datasets Loaded",
                  hint = "Import a CDR/IPDR/Tower CSV or tap 'Load Synthetic' to inspect Rule R12 synthetic test fixtures.",
                  icon = Icons.Outlined.Analytics,
                )
              }
            } else {
              item {
                SectionHeader("Datasets (${datasets.size})")
              }
              items(datasets, key = { it.datasetId }) { ds ->
                val qr = runCatching { json.decodeFromString<DataQualityReport>(ds.qualityReportJson) }.getOrNull()
                Card(
                  colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                  border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                ) {
                  Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                      Text(ds.title, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                      StatusPill(ds.kind, Gold)
                    }
                    Text("Provider: ${ds.provider} • SHA-256: ${ds.sha256.take(16)}…", style = MaterialTheme.typography.labelSmall)
                    if (qr != null) {
                      Text(
                        "Quality: ${qr.parsedRows}/${qr.totalRows} parsed, ${qr.rejectedRows} rejected, ${qr.duplicateRows} duplicates, ${qr.timezoneAmbiguityCount} TZ ambiguous",
                        style = MaterialTheme.typography.bodySmall,
                        color = if (qr.rejectedRows > 0 || qr.timezoneAmbiguityCount > 0) AlertAmber else EmeraldVerified,
                      )
                    }
                    Button(
                      onClick = {
                        onAnalyzeDataset(ds.datasetId)
                        tab = 1
                      },
                      modifier = Modifier.fillMaxWidth().height(48.dp).testTag("forensic_analyze_${ds.kind}"),
                    ) {
                      Text("Run Derived Analysis")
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
              Row(horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                FilterChip(
                  selected = maskIdentifiers,
                  onClick = { maskIdentifiers = !maskIdentifiers },
                  label = { Text(if (maskIdentifiers) "Identifiers Masked" else "Identifiers Unmasked") },
                )
                OutlinedButton(
                  onClick = {
                    scope.launch {
                      val reportLines = buildForensicReportLines(state, datasets)
                      val pdfBytes = withContext(Dispatchers.IO) {
                        PdfEngine.generateTextPdfBytes(context, "Forensic Analysis Report (Derived)", reportLines)
                      }
                      val f = repository.fileStore.createExportFile(IdGenerator.newId("frep"), "forensic_report.pdf", pdfBytes)
                      onShareFile(f, "application/pdf")
                    }
                  },
                  modifier = Modifier.height(48.dp).testTag("forensic_export_pdf_btn"),
                ) {
                  Icon(Icons.Outlined.PictureAsPdf, contentDescription = null)
                  Spacer(modifier = Modifier.width(4.dp))
                  Text("Report PDF")
                }
              }
            }
            item {
              OutlinedButton(
                onClick = {
                  scope.launch {
                    val lines = buildForensicReportLines(state, datasets)
                    val docxBytes = DocxEngine.generateDocxBytes(
                      DocxDocumentModel("Forensic Analysis Report", paragraphs = lines.map { DocxParagraph(it) })
                    )
                    val f = repository.fileStore.createExportFile(IdGenerator.newId("frepd"), "forensic_report.docx", docxBytes)
                    onShareFile(f, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
                  }
                },
                modifier = Modifier.fillMaxWidth().height(48.dp).testTag("forensic_export_docx_btn"),
              ) {
                Text("Export Forensic Report (DOCX)")
              }
            }

            val cdr = state.cdrResult
            if (cdr != null) {
              item {
                SectionHeader("CDR Summary (${cdr.totalRecords} calls, ${TimeUtil.formatDurationSeconds(cdr.totalDurationSec)})")
                Spacer(modifier = Modifier.height(6.dp))
                // 24-Hour Distribution Bar Chart
                Card(
                  colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                  border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                  modifier = Modifier.fillMaxWidth().height(110.dp),
                ) {
                  val maxBucket = (cdr.hourlyDistribution.maxOrNull() ?: 1).coerceAtLeast(1)
                  Canvas(modifier = Modifier.fillMaxSize().padding(12.dp)) {
                    val barW = size.width / 24f
                    cdr.hourlyDistribution.forEachIndexed { hr, count ->
                      val h = (count.toFloat() / maxBucket) * size.height
                      drawRect(
                        color = Gold,
                        topLeft = Offset(hr * barW + 2f, size.height - h),
                        size = androidx.compose.ui.geometry.Size(maxOf(2f, barW - 4f), h),
                      )
                    }
                  }
                }
              }
              items(cdr.contactSummaries) { s ->
                Card(
                  colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                  border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                ) {
                  Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(maskId(s.number, maskIdentifiers), fontWeight = FontWeight.SemiBold, color = Gold)
                    Text("Calls: ${s.totalCalls} (In ${s.incomingCount} / Out ${s.outgoingCount} / Missed ${s.missedCount}) • Dur: ${s.totalDurationSec}s", style = MaterialTheme.typography.bodySmall)
                    Text("Source Drill-down: ${s.sourceRows.joinToString(", ")}", style = MaterialTheme.typography.labelSmall, color = Steel)
                  }
                }
              }
              if (cdr.anomalyFlags.isNotEmpty()) {
                item { SectionHeader("Rule-Based Anomaly Flags (Human Review)") }
                items(cdr.anomalyFlags) { flag ->
                  Card(
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    border = BorderStroke(1.dp, AlertAmber.copy(alpha = 0.6f)),
                  ) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                      Text("${flag.ruleName} (${flag.threshold})", color = AlertAmber, fontWeight = FontWeight.SemiBold)
                      Text("Observed: ${flag.observedValue}", style = MaterialTheme.typography.bodySmall)
                      Text("Caution: ${CautionLibrary.cautions[flag.cautionKey]}", style = MaterialTheme.typography.labelMedium)
                      Text("Sources: ${flag.sourceRows.joinToString(", ")}", style = MaterialTheme.typography.labelSmall)
                    }
                  }
                }
              }
            }

            val ipdr = state.ipdrResult
            if (ipdr != null) {
              item {
                SectionHeader("IPDR Sessions (${ipdr.totalSessions}, ${ipdr.totalBytes} bytes)")
                Spacer(modifier = Modifier.height(6.dp))
                ipdr.limitations.forEach { lim ->
                  DisclaimerBanner(text = lim, isWarning = true)
                  Spacer(modifier = Modifier.height(6.dp))
                }
              }
            }
          }
        }

        2 -> {
          LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
          ) {
            item {
              DisclaimerBanner(
                text = "Cell-site shows radio coverage association only, not exact handset location. Unmapped Cell IDs are never guessed.",
              )
            }
            item { SectionHeader("Cell-Site Mapping (${state.cellEvents.size})") }
            items(state.cellEvents) { ev ->
              val mapped = ev.mappedTower
              Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, if (mapped == null) CrimsonAlert.copy(alpha = 0.5f) else MaterialTheme.colorScheme.outline),
              ) {
                Column(modifier = Modifier.padding(12.dp)) {
                  Text("${maskId(ev.identifier, maskIdentifiers)} • Cell ${ev.cellId}", fontWeight = FontWeight.SemiBold)
                  Text(
                    text = if (mapped != null) {
                      "${mapped.areaLabel} (${mapped.lacOrTac}/${mapped.sector}, ~${mapped.approxRadiusM}m coverage radius)"
                    } else {
                      "UNMAPPED (No tower reference entry — location not fabricated)"
                    },
                    color = if (mapped != null) EmeraldVerified else CrimsonAlert,
                    style = MaterialTheme.typography.bodySmall,
                  )
                  Text("Source: ${ev.sourceFile}:${ev.rowNo} • ${ev.tsOriginal}", style = MaterialTheme.typography.labelSmall)
                }
              }
            }
            item { SectionHeader("Unified Correlation Timeline (${state.timeline.size})") }
            items(state.timeline) { item ->
              Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
              ) {
                Column(modifier = Modifier.padding(12.dp)) {
                  Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(item.tsDisplay, style = MaterialTheme.typography.labelSmall, color = Gold)
                    StatusPill(item.sourceKind, Steel)
                  }
                  Text(item.summary, style = MaterialTheme.typography.bodySmall)
                  item.clockOrTzWarning?.let { Text("Limitation: $it", style = MaterialTheme.typography.labelSmall, color = AlertAmber) }
                  Text("Source: ${item.sourceRef}", style = MaterialTheme.typography.labelSmall)
                }
              }
            }
          }
        }

        3 -> {
          CommunicationGraphTab(
            state = state,
            maskIdentifiers = maskIdentifiers,
          )
        }
      }
    }
  }
}

@Composable
private fun CommunicationGraphTab(
  state: ForensicWorkspaceState,
  maskIdentifiers: Boolean,
) {
  val nodes = remember(state.cdrRows) {
    (state.cdrRows.map { it.callingNumber } + state.cdrRows.map { it.calledNumber }).distinct()
  }
  var scale by remember { mutableStateOf(1f) }
  var pan by remember { mutableStateOf(Offset.Zero) }
  var selectedNode by remember { mutableStateOf<String?>(null) }

  Column(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
    DisclaimerBanner(
      text = "Interactive Communication Graph (pinch/drag to pan & zoom; tap node to inspect exact source rows). Shows observed call links only.",
    )
    if (nodes.isEmpty()) {
      EmptyVaultState(
        title = "No Graph Data",
        hint = "Load synthetic CDR fixtures or import a CDR CSV and run Derived Analysis first.",
      )
    } else {
      Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        modifier = Modifier.fillMaxWidth().height(280.dp),
      ) {
        var nodePositions by remember { mutableStateOf<Map<String, Offset>>(emptyMap()) }
        Box(modifier = Modifier.fillMaxSize()) {
          Canvas(
            modifier = Modifier
              .fillMaxSize()
              .pointerInput(Unit) {
                detectTransformGestures { _, panChange, zoom, _ ->
                  scale = (scale * zoom).coerceIn(0.6f, 2.5f)
                  pan += panChange
                }
              }
              .pointerInput(nodePositions) {
                detectTapGestures { tap ->
                  val hit = nodePositions.entries.minByOrNull { hypot(it.value.x - tap.x, it.value.y - tap.y) }
                  if (hit != null && hypot(hit.value.x - tap.x, hit.value.y - tap.y) < 56f) {
                    selectedNode = hit.key
                  }
                }
              },
          ) {
            val cx = size.width / 2f + pan.x
            val cy = size.height / 2f + pan.y
            val r = minOf(size.width, size.height) * 0.34f * scale
            val pos = nodes.mapIndexed { idx, id ->
              val angle = (2.0 * PI * idx / nodes.size) - PI / 2
              id to Offset((cx + r * cos(angle)).toFloat(), (cy + r * sin(angle)).toFloat())
            }.toMap()
            nodePositions = pos

            state.cdrRows.forEach { edge ->
              val a = pos[edge.callingNumber]
              val b = pos[edge.calledNumber]
              if (a != null && b != null) {
                drawLine(color = Steel.copy(alpha = 0.55f), start = a, end = b, strokeWidth = 3f)
              }
            }
            pos.forEach { (id, pt) ->
              val isSel = id == selectedNode
              drawCircle(
                color = if (isSel) EmeraldVerified else Gold,
                radius = if (isSel) 26f else 20f,
                center = pt,
              )
            }
          }
        }
      }

      if (selectedNode != null) {
        val matchingRows = state.cdrRows.filter { it.callingNumber == selectedNode || it.calledNumber == selectedNode }
        SectionHeader("Drill-down: ${maskId(selectedNode!!, maskIdentifiers)} (${matchingRows.size} rows)")
        LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp)) {
          items(matchingRows) { r ->
            Text(
              text = "${r.sourceFile}:${r.rowNo} | ${maskId(r.callingNumber, maskIdentifiers)} -> ${maskId(r.calledNumber, maskIdentifiers)} (${r.callType}, ${r.durationSec}s @ ${r.tsOriginal})",
              style = MaterialTheme.typography.bodySmall,
            )
          }
        }
      }
    }
  }
}

private fun maskId(raw: String, mask: Boolean): String {
  if (!mask || raw.length <= 4) return raw
  return "••••••" + raw.takeLast(4)
}

private fun buildForensicReportLines(
  state: ForensicWorkspaceState,
  datasets: List<ForensicDatasetEntity>,
): List<String> {
  val lines = mutableListOf<String>()
  lines += "POLICE VAULT FORENSIC ANALYSIS REPORT (OFFLINE DERIVED OUTPUT)"
  lines += "Generated: ${TimeUtil.formatUtcDisplay(System.currentTimeMillis())} | Analyzer: PoliceVault-Forensic-v1.0"
  lines += ""
  lines += "1. SOURCE INDEX & INTEGRITY HASHES"
  datasets.forEach { ds ->
    lines += "- ${ds.title} (${ds.kind}) | Provider: ${ds.provider} | SHA-256: ${ds.sha256}"
  }
  lines += ""
  lines += "2. OBSERVED FACTS (DERIVED FROM SOURCE RECORDS)"
  state.cdrResult?.let { cdr ->
    lines += "CDR Total Records: ${cdr.totalRecords}, Total Duration: ${cdr.totalDurationSec}s, Missed: ${cdr.missedCount}"
    cdr.contactSummaries.take(10).forEach { s ->
      lines += "  * ${s.number}: ${s.totalCalls} calls, ${s.totalDurationSec}s [Rows: ${s.sourceRows.joinToString(",")}]"
    }
  }
  state.ipdrResult?.let { ipdr ->
    lines += "IPDR Total Sessions: ${ipdr.totalSessions}, Bytes: ${ipdr.totalBytes}, Missing Translated Ports: ${ipdr.missingPortCount}"
  }
  lines += ""
  lines += "3. ASSUMPTIONS, LIMITATIONS & CAUTION LIBRARY"
  CautionLibrary.cautions.values.forEach { lines += "- $it" }
  lines += ""
  lines += "4. REVIEWER COMMENTS & SIGN-OFF PLACEHOLDER"
  lines += "Reviewer Signature: ______________________   Date: ____________"
  return lines
}
