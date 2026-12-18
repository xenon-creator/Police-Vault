package com.example.feature.documents

import android.graphics.Bitmap
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.Undo
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Block
import androidx.compose.material.icons.outlined.CompareArrows
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.FactCheck
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material.icons.outlined.Save
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.Translate
import androidx.compose.material.icons.outlined.VerifiedUser
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.core.common.TimeUtil
import com.example.core.common.VaultResult
import com.example.core.database.DocumentEntity
import com.example.core.database.DocumentVersionEntity
import com.example.core.database.OcrResultEntity
import com.example.core.database.VaultRepository
import com.example.core.designsystem.AlertAmber
import com.example.core.designsystem.CrimsonAlert
import com.example.core.designsystem.DevanagariFontFamily
import com.example.core.designsystem.DisclaimerBanner
import com.example.core.designsystem.EmptyVaultState
import com.example.core.designsystem.EmeraldVerified
import com.example.core.designsystem.Gold
import com.example.core.designsystem.SectionHeader
import com.example.core.designsystem.StatusPill
import com.example.core.security.IntegrityCheckResult
import com.example.engine.krutidev.KrutiDevEngine
import com.example.engine.ocrpipeline.WordConfidence
import com.example.engine.pdf.NormalizedRedactionRect
import com.example.engine.pdf.PdfEngine
import com.example.engine.templates.PreflightChecker
import com.example.feature.home.DocumentSummaryRow
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import java.io.File

@Composable
fun DocumentsListScreen(
  documents: List<DocumentEntity>,
  onCreateNew: () -> Unit,
  onOpenDocument: (String) -> Unit,
) {
  var filter by remember { mutableStateOf("ALL") }
  val filtered = remember(documents, filter) {
    if (filter == "ALL") documents else documents.filter { it.type == filter }
  }

  Scaffold(
    floatingActionButton = {
      FloatingActionButton(
        onClick = onCreateNew,
        containerColor = Gold,
        modifier = Modifier.testTag("docs_create_fab"),
      ) {
        Icon(Icons.Outlined.Add, contentDescription = "New Document")
      }
    },
  ) { pad ->
    LazyColumn(
      modifier = Modifier.fillMaxSize().padding(pad),
      contentPadding = PaddingValues(16.dp),
      verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
      item {
        SectionHeader("Document Vault (${filtered.size})")
      }
      item {
        Row(
          modifier = Modifier.horizontalScroll(rememberScrollState()),
          horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
          listOf("ALL", "SCAN", "DOCX", "PDF", "TEMPLATE_OUT").forEach { kind ->
            FilterChip(
              selected = filter == kind,
              onClick = { filter = kind },
              label = { Text(kind) },
            )
          }
        }
      }
      if (filtered.isEmpty()) {
        item {
          EmptyVaultState(
            title = "No Documents Yet",
            hint = "Scan paper documents, fill an official template, import via Share, or tap + to draft a new DOCX.",
            icon = Icons.Outlined.Description,
          )
        }
      } else {
        items(filtered, key = { it.docId }) { doc ->
          DocumentSummaryRow(doc = doc, onClick = { onOpenDocument(doc.docId) })
        }
      }
    }
  }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun DocumentEditorScreen(
  docId: String?,
  repository: VaultRepository,
  actorName: String,
  versions: List<DocumentVersionEntity>,
  ocrPages: List<OcrResultEntity>,
  onBack: () -> Unit,
  onShareFile: (File, String) -> Unit,
  onStatusMessage: (String) -> Unit,
) {
  val context = androidx.compose.ui.platform.LocalContext.current
  val scope = rememberCoroutineScope()
  val json = remember { Json { ignoreUnknownKeys = true } }
  var loadedDoc by remember { mutableStateOf<DocumentEntity?>(null) }
  var title by remember { mutableStateOf("") }
  var editorText by remember { mutableStateOf("") }
  val undoStack = remember { mutableStateListOf<String>() }

  var showKrutiDialog by remember { mutableStateOf(false) }
  var showPreflightDialog by remember { mutableStateOf(false) }
  var showDiffDialog by remember { mutableStateOf(false) }
  var showRedactionDialog by remember { mutableStateOf(false) }
  var integrityResult by remember { mutableStateOf<IntegrityCheckResult?>(null) }
  var pdfPageBitmaps by remember { mutableStateOf<List<Bitmap>>(emptyList()) }

  LaunchedEffect(docId, versions) {
    if (docId != null) {
      val doc = repository.db.documentDao().getById(docId)
      loadedDoc = doc
      if (doc != null) {
        if (title.isEmpty()) title = doc.title
        val latest = versions.firstOrNull { it.versionId == doc.currentVersionId } ?: versions.firstOrNull()
        if (editorText.isEmpty()) {
          editorText = latest?.textSnapshot?.ifBlank { doc.searchableText } ?: doc.searchableText
        }
        if (doc.type == "PDF" && pdfPageBitmaps.isEmpty()) {
          withContext(Dispatchers.IO) {
            runCatching {
              val tmp = repository.fileStore.decryptToTempFile(doc.originalPath, ".pdf")
              pdfPageBitmaps = PdfEngine.renderPageCountAndBitmaps(tmp, maxPages = 10)
              tmp.delete()
            }
          }
        }
      }
    }
  }

  Scaffold(
    topBar = {
      TopAppBar(
        title = {
          Text(
            text = if (docId == null) "New Draft DOCX" else title.ifBlank { "Document Editor" },
            maxLines = 1,
          )
        },
        navigationIcon = {
          IconButton(onClick = onBack, modifier = Modifier.testTag("editor_back_btn")) {
            Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Back")
          }
        },
        actions = {
          IconButton(
            onClick = {
              if (undoStack.isNotEmpty()) {
                editorText = undoStack.removeAt(undoStack.lastIndex)
              }
            },
            enabled = undoStack.isNotEmpty(),
            modifier = Modifier.testTag("editor_undo_btn"),
          ) {
            Icon(Icons.AutoMirrored.Outlined.Undo, contentDescription = "Undo")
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
        OutlinedTextField(
          value = title,
          onValueChange = { title = it },
          label = { Text("Document Title") },
          singleLine = true,
          modifier = Modifier.fillMaxWidth().testTag("editor_title_input"),
        )
      }

      // Action Toolbar
      item {
        FlowRow(
          horizontalArrangement = Arrangement.spacedBy(8.dp),
          verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
          OutlinedButton(
            onClick = { showKrutiDialog = true },
            modifier = Modifier.height(48.dp).testTag("editor_krutidev_btn"),
          ) {
            Icon(Icons.Outlined.Translate, contentDescription = null, modifier = Modifier.size(16.dp))
            Spacer(modifier = Modifier.width(4.dp))
            Text("Kruti Dev")
          }
          OutlinedButton(
            onClick = { showPreflightDialog = true },
            modifier = Modifier.height(48.dp).testTag("editor_preflight_btn"),
          ) {
            Icon(Icons.Outlined.FactCheck, contentDescription = null, modifier = Modifier.size(16.dp))
            Spacer(modifier = Modifier.width(4.dp))
            Text("Quality Check")
          }
          if (versions.size >= 2) {
            OutlinedButton(
              onClick = { showDiffDialog = true },
              modifier = Modifier.height(48.dp).testTag("editor_diff_btn"),
            ) {
              Icon(Icons.Outlined.CompareArrows, contentDescription = null, modifier = Modifier.size(16.dp))
              Spacer(modifier = Modifier.width(4.dp))
              Text("Diff (${versions.size})")
            }
          }
          if (loadedDoc != null) {
            OutlinedButton(
              onClick = {
                scope.launch {
                  val doc = loadedDoc ?: return@launch
                  integrityResult = repository.verifyObjectIntegrity(
                    doc.docId,
                    doc.originalPath,
                    doc.originalSha256,
                    actorName,
                  )
                }
              },
              modifier = Modifier.height(48.dp).testTag("editor_verify_btn"),
            ) {
              Icon(Icons.Outlined.VerifiedUser, contentDescription = null, modifier = Modifier.size(16.dp))
              Spacer(modifier = Modifier.width(4.dp))
              Text("Verify Hash")
            }
            OutlinedButton(
              onClick = { showRedactionDialog = true },
              modifier = Modifier.height(48.dp).testTag("editor_redact_btn"),
            ) {
              Icon(Icons.Outlined.Block, contentDescription = null, modifier = Modifier.size(16.dp))
              Spacer(modifier = Modifier.width(4.dp))
              Text("Redact PDF")
            }
          }
        }
      }

      if (integrityResult != null) {
        val res = integrityResult!!
        item {
          DisclaimerBanner(
            text = "${res.message}\nExpected: ${res.expectedSha256.take(18)}… | Actual: ${res.actualSha256.take(18)}…",
            isWarning = !res.matches,
          )
        }
      }

      // OCR Side-by-Side / Low-Confidence Highlighting (P2-S4)
      if (ocrPages.isNotEmpty()) {
        item {
          SectionHeader("OCR Correction & Low-Confidence Words (Raw OCR Preserved)")
          Spacer(modifier = Modifier.height(6.dp))
          ocrPages.forEach { ocr ->
            val lowConfWords = runCatching {
              json.decodeFromString<List<WordConfidence>>(ocr.wordConfidenceJson)
                .filter { it.confidence in 0f..0.72f }
            }.getOrDefault(emptyList())
            Card(
              colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
              border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
              modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp),
            ) {
              Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(
                  modifier = Modifier.fillMaxWidth(),
                  horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                  Text("Page ${ocr.pageNo} (${ocr.lang})", style = MaterialTheme.typography.titleSmall)
                  StatusPill(
                    label = if (ocr.avgConfidence >= 0f) "Avg ${(ocr.avgConfidence * 100).toInt()}%" else "Unverified",
                    color = Gold,
                  )
                }
                if (lowConfWords.isNotEmpty()) {
                  Text(
                    text = "Low-confidence words to verify: ${lowConfWords.take(12).joinToString(", ") { it.word }}",
                    style = MaterialTheme.typography.labelMedium,
                    color = AlertAmber,
                    fontFamily = DevanagariFontFamily,
                  )
                }
                Text(
                  text = "Raw OCR: ${ocr.rawText.take(220)}${if (ocr.rawText.length > 220) "…" else ""}",
                  style = MaterialTheme.typography.labelMedium,
                  color = MaterialTheme.colorScheme.onSurfaceVariant,
                  fontFamily = DevanagariFontFamily,
                )
              }
            }
          }
        }
      }

      if (pdfPageBitmaps.isNotEmpty()) {
        item {
          SectionHeader("PDF Preview (${pdfPageBitmaps.size} page(s))")
          Spacer(modifier = Modifier.height(6.dp))
          pdfPageBitmaps.forEachIndexed { idx, bmp ->
            Image(
              bitmap = bmp.asImageBitmap(),
              contentDescription = "PDF page ${idx + 1}",
              contentScale = ContentScale.FillWidth,
              modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 4.dp)
                .background(androidx.compose.ui.graphics.Color.White),
            )
          }
        }
      }

      item {
        OutlinedTextField(
          value = editorText,
          onValueChange = { next ->
            if (next != editorText) {
              if (undoStack.size > 25) undoStack.removeAt(0)
              undoStack.add(editorText)
              editorText = next
            }
          },
          label = { Text("Editable Document / Corrected OCR Text (EN / HI / MR)") },
          textStyle = MaterialTheme.typography.bodyLarge.copy(fontFamily = DevanagariFontFamily),
          minLines = 10,
          modifier = Modifier.fillMaxWidth().testTag("editor_body_input"),
        )
      }

      item {
        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
          Button(
            onClick = {
              scope.launch {
                if (docId != null && loadedDoc?.type == "SCAN") {
                  repository.saveOcrCorrection(docId, 1, editorText, actorName)
                  onStatusMessage("Saved corrected OCR as new DOCX derivative (raw OCR preserved).")
                } else {
                  val saved = repository.createOrUpdateDocumentFromText(
                    existingDocId = docId,
                    title = title.ifBlank { "Draft ${TimeUtil.formatUtcDisplay(System.currentTimeMillis())}" },
                    text = editorText,
                    type = loadedDoc?.type ?: "DOCX",
                    caseId = loadedDoc?.caseId,
                    tags = loadedDoc?.tags ?: "draft",
                    actor = actorName,
                  )
                  loadedDoc = saved
                  onStatusMessage("Saved version to encrypted vault.")
                }
              }
            },
            modifier = Modifier.weight(1f).height(50.dp).testTag("editor_save_btn"),
          ) {
            Icon(Icons.Outlined.Save, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(modifier = Modifier.width(6.dp))
            Text("Save New Version")
          }
        }
      }

      if (loadedDoc != null) {
        item {
          Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
          ) {
            OutlinedButton(
              onClick = {
                scope.launch {
                  when (val res = repository.exportDocumentFile(loadedDoc!!.docId, asPdf = false, actor = actorName)) {
                    is VaultResult.Success -> onShareFile(
                      res.data,
                      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    )
                    is VaultResult.Error -> onStatusMessage(res.message)
                  }
                }
              },
              modifier = Modifier.weight(1f).height(48.dp).testTag("editor_export_docx"),
            ) {
              Icon(Icons.Outlined.Share, contentDescription = null, modifier = Modifier.size(18.dp))
              Spacer(modifier = Modifier.width(4.dp))
              Text("DOCX / Word")
            }
            OutlinedButton(
              onClick = {
                scope.launch {
                  when (val res = repository.exportDocumentFile(loadedDoc!!.docId, asPdf = true, actor = actorName)) {
                    is VaultResult.Success -> onShareFile(res.data, "application/pdf")
                    is VaultResult.Error -> onStatusMessage(res.message)
                  }
                }
              },
              modifier = Modifier.weight(1f).height(48.dp).testTag("editor_export_pdf"),
            ) {
              Icon(Icons.Outlined.PictureAsPdf, contentDescription = null, modifier = Modifier.size(18.dp))
              Spacer(modifier = Modifier.width(4.dp))
              Text("Export PDF")
            }
          }
        }

        if (versions.isNotEmpty()) {
          item {
            SectionHeader("Immutable Version History (${versions.size})")
            Spacer(modifier = Modifier.height(6.dp))
            versions.forEach { ver ->
              Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                modifier = Modifier.fillMaxWidth().padding(bottom = 6.dp),
              ) {
                Column(modifier = Modifier.padding(10.dp)) {
                  Text("${ver.action} • ${TimeUtil.formatUtcDisplay(ver.createdAt)}", style = MaterialTheme.typography.labelMedium)
                  Text("SHA-256: ${ver.sha256.take(24)}…", style = MaterialTheme.typography.labelSmall, color = EmeraldVerified)
                }
              }
            }
          }
        }
      }
    }
  }

  // Kruti Dev Converter Preview Modal (P3-S3)
  if (showKrutiDialog) {
    var directionToKruti by remember { mutableStateOf(true) }
    val preview = remember(editorText, directionToKruti) {
      if (directionToKruti) KrutiDevEngine.unicodeToKrutiDev(editorText)
      else KrutiDevEngine.krutiDevToUnicode(editorText)
    }
    AlertDialog(
      onDismissRequest = { showKrutiDialog = false },
      title = { Text("Kruti Dev 010 <-> Unicode (Preview)") },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(
              selected = directionToKruti,
              onClick = { directionToKruti = true },
              label = { Text("Unicode -> Kruti") },
            )
            FilterChip(
              selected = !directionToKruti,
              onClick = { directionToKruti = false },
              label = { Text("Kruti -> Unicode") },
            )
          }
          Text(
            text = "Mode: ${if (directionToKruti) "Unicode Devanagari -> Kruti Dev 010" else "Kruti Dev 010 -> Unicode"} (Verify before applying)",
            style = MaterialTheme.typography.labelMedium,
            color = AlertAmber,
          )
          if (preview.warning != null) {
            Text(preview.warning, style = MaterialTheme.typography.labelSmall, color = CrimsonAlert)
          }
          Surface(
            color = MaterialTheme.colorScheme.background,
            shape = RoundedCornerShape(8.dp),
            modifier = Modifier.fillMaxWidth().height(160.dp),
          ) {
            Text(
              text = preview.output.ifBlank { "(Empty text)" },
              fontFamily = DevanagariFontFamily,
              modifier = Modifier.padding(10.dp),
            )
          }
        }
      },
      confirmButton = {
        TextButton(
          onClick = {
            undoStack.add(editorText)
            editorText = preview.output
            showKrutiDialog = false
          },
        ) {
          Text("Apply to Document")
        }
      },
      dismissButton = {
        TextButton(onClick = { showKrutiDialog = false }) { Text("Cancel") }
      },
    )
  }

  // Quality Preflight Modal (P3-S8)
  if (showPreflightDialog) {
    val findings = remember(title, editorText) { PreflightChecker.checkDocument(title, editorText) }
    AlertDialog(
      onDismissRequest = { showPreflightDialog = false },
      title = { Text("Preflight Quality Check") },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          findings.forEach { f ->
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)) {
              Column(modifier = Modifier.padding(10.dp)) {
                Text("${f.severity}: ${f.title}", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.labelMedium)
                Text(f.detail, style = MaterialTheme.typography.bodySmall)
              }
            }
          }
        }
      },
      confirmButton = {
        TextButton(onClick = { showPreflightDialog = false }) { Text("Close") }
      },
    )
  }

  // Two-Version Diff Modal (P3-S8)
  if (showDiffDialog && versions.size >= 2) {
    val newest = versions.first().textSnapshot
    val oldest = versions.last().textSnapshot
    val diffLines = remember(newest, oldest) { PreflightChecker.computeLineDiff(oldest, newest) }
    AlertDialog(
      onDismissRequest = { showDiffDialog = false },
      title = { Text("Version Comparison (Original vs Latest)") },
      text = {
        LazyColumn(modifier = Modifier.height(260.dp)) {
          items(diffLines) { line ->
            val prefix = when (line.kind) {
              "ADDED" -> "+ "
              "REMOVED" -> "- "
              else -> "  "
            }
            val color = when (line.kind) {
              "ADDED" -> EmeraldVerified
              "REMOVED" -> CrimsonAlert
              else -> MaterialTheme.colorScheme.onSurface
            }
            Text("$prefix${line.text}", color = color, fontFamily = DevanagariFontFamily, style = MaterialTheme.typography.bodySmall)
          }
        }
      },
      confirmButton = {
        TextButton(onClick = { showDiffDialog = false }) { Text("Close") }
      },
    )
  }

  // Rasterized Redaction Modal (P3-S9)
  if (showRedactionDialog && loadedDoc != null) {
    var redactTopPct by remember { mutableStateOf("0.20") }
    var redactBottomPct by remember { mutableStateOf("0.35") }
    AlertDialog(
      onDismissRequest = { showRedactionDialog = false },
      title = { Text("Rasterized PDF Redaction") },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Text(
            "Generates a flattened, rasterized PDF derivative with the selected vertical band permanently blacked out (zero extractable underlying text). Original remains untouched.",
            style = MaterialTheme.typography.bodySmall,
          )
          OutlinedTextField(
            value = redactTopPct,
            onValueChange = { redactTopPct = it },
            label = { Text("Top Ratio (0.0 – 0.9)") },
            singleLine = true,
          )
          OutlinedTextField(
            value = redactBottomPct,
            onValueChange = { redactBottomPct = it },
            label = { Text("Bottom Ratio (0.1 – 1.0)") },
            singleLine = true,
          )
        }
      },
      confirmButton = {
        TextButton(
          onClick = {
            val doc = loadedDoc ?: return@TextButton
            val top = redactTopPct.toFloatOrNull()?.coerceIn(0f, 0.95f) ?: 0.2f
            val bot = redactBottomPct.toFloatOrNull()?.coerceIn(top + 0.05f, 1.0f) ?: 0.35f
            showRedactionDialog = false
            scope.launch {
              val srcPdf = withContext(Dispatchers.IO) {
                if (doc.type == "PDF" && doc.originalPath.endsWith(".pdf.enc")) {
                  repository.fileStore.decryptToTempFile(doc.originalPath, ".pdf")
                } else {
                  val bytes = PdfEngine.generateTextPdfBytes(
                    context,
                    title,
                    editorText.lines(),
                  )
                  File.createTempFile("src_red_", ".pdf").apply { writeBytes(bytes) }
                }
              }
              val res = repository.exportRedactedPdf(
                docId = doc.docId,
                sourcePdfFile = srcPdf,
                redactions = listOf(NormalizedRedactionRect(0, 0.08f, top, 0.92f, bot)),
                actor = actorName,
              )
              srcPdf.delete()
              when (res) {
                is VaultResult.Success -> onShareFile(res.data, "application/pdf")
                is VaultResult.Error -> onStatusMessage(res.message)
              }
            }
          },
        ) {
          Text("Redact & Export PDF")
        }
      },
      dismissButton = {
        TextButton(onClick = { showRedactionDialog = false }) { Text("Cancel") }
      },
    )
  }
}
