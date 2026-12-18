package com.example.feature.registers

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.AutoAwesomeMotion
import androidx.compose.material.icons.outlined.Download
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
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.core.common.IdGenerator
import com.example.core.common.TimeUtil
import com.example.core.database.RegisterEntity
import com.example.core.database.RegisterRowEntity
import com.example.core.database.VaultRepository
import com.example.core.designsystem.DevanagariFontFamily
import com.example.core.designsystem.Gold
import com.example.core.designsystem.SectionHeader
import com.example.engine.docx.DocxDocumentModel
import com.example.engine.docx.DocxEngine
import com.example.engine.docx.DocxParagraph
import com.example.engine.forensics.ForensicParser
import com.example.engine.pdf.PdfEngine
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import java.io.File

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RegistersScreen(
  registers: List<RegisterEntity>,
  repository: VaultRepository,
  actorName: String,
  onBack: () -> Unit,
  onShareFile: (File, String) -> Unit,
  onStatusMessage: (String) -> Unit,
) {
  val context = LocalContext.current
  val scope = rememberCoroutineScope()
  val json = remember { Json { ignoreUnknownKeys = true } }
  var selectedReg by remember(registers) { mutableStateOf(registers.firstOrNull()) }
  val activeReg = selectedReg ?: registers.firstOrNull()
  val rowsFlow = remember(activeReg?.registerId) {
    activeReg?.let { repository.db.registerDao().observeRows(it.registerId) }
  }
  val rows by (rowsFlow?.collectAsState(initial = emptyList()) ?: remember { mutableStateOf(emptyList()) })

  var showAddRowDialog by remember { mutableStateOf(false) }
  var showBatchDialog by remember { mutableStateOf(false) }

  Scaffold(
    topBar = {
      TopAppBar(
        title = { Text("Digital Registers & Batch Docs") },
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
        Row(
          modifier = Modifier.horizontalScroll(rememberScrollState()),
          horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
          registers.forEach { reg ->
            FilterChip(
              selected = activeReg?.registerId == reg.registerId,
              onClick = { selectedReg = reg },
              label = { Text(reg.name) },
              modifier = Modifier.testTag("reg_chip_${reg.type}"),
            )
          }
        }
      }

      if (activeReg != null) {
        val cols = runCatching { json.decodeFromString<List<String>>(activeReg.columnsJson) }.getOrDefault(emptyList())
        item {
          Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
            Button(
              onClick = { showAddRowDialog = true },
              modifier = Modifier.weight(1f).height(48.dp).testTag("reg_add_entry_btn"),
            ) {
              Icon(Icons.Outlined.Add, contentDescription = null)
              Spacer(modifier = Modifier.width(4.dp))
              Text("Add Entry")
            }
            OutlinedButton(
              onClick = { showBatchDialog = true },
              modifier = Modifier.weight(1f).height(48.dp).testTag("reg_batch_gen_btn"),
            ) {
              Icon(Icons.Outlined.AutoAwesomeMotion, contentDescription = null)
              Spacer(modifier = Modifier.width(4.dp))
              Text("Batch Docs")
            }
          }
        }
        item {
          Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
            OutlinedButton(
              onClick = {
                scope.launch {
                  val csv = buildRegisterCsv(cols, rows, json)
                  val f = repository.fileStore.createExportFile(IdGenerator.newId("regcsv"), "${activeReg.type.lowercase()}.csv", csv.toByteArray())
                  onShareFile(f, "text/csv")
                }
              },
              modifier = Modifier.weight(1f).height(48.dp),
            ) {
              Icon(Icons.Outlined.Download, contentDescription = null)
              Spacer(modifier = Modifier.width(4.dp))
              Text("Export CSV")
            }
            OutlinedButton(
              onClick = {
                scope.launch {
                  val lines = rows.map { r ->
                    val vals = runCatching { json.decodeFromString<Map<String, String>>(r.valuesJson) }.getOrDefault(emptyMap())
                    "#${r.serialNo}: " + cols.joinToString(" | ") { c -> "$c=${vals[c].orEmpty()}" }
                  }
                  val bytes = withContext(Dispatchers.IO) {
                    PdfEngine.generateTextPdfBytes(context, activeReg.name, lines.ifEmpty { listOf("No register entries.") })
                  }
                  val f = repository.fileStore.createExportFile(IdGenerator.newId("regpdf"), "${activeReg.type.lowercase()}.pdf", bytes)
                  onShareFile(f, "application/pdf")
                }
              },
              modifier = Modifier.weight(1f).height(48.dp),
            ) {
              Text("Export PDF")
            }
          }
        }

        item {
          SectionHeader("${activeReg.name} (${rows.size} rows)")
        }

        items(rows, key = { it.rowId }) { row ->
          val vals = runCatching { json.decodeFromString<Map<String, String>>(row.valuesJson) }.getOrDefault(emptyMap())
          Card(
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
          ) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
              Text("Serial #${row.serialNo} • ${TimeUtil.formatUtcDisplay(row.editedAt)}", fontWeight = FontWeight.SemiBold, color = Gold)
              cols.forEach { col ->
                Text("$col: ${vals[col].orEmpty()}", style = MaterialTheme.typography.bodySmall, fontFamily = DevanagariFontFamily)
              }
            }
          }
        }
      }
    }
  }

  if (showAddRowDialog && activeReg != null) {
    val cols = runCatching { json.decodeFromString<List<String>>(activeReg.columnsJson) }.getOrDefault(emptyList())
    val values = remember(activeReg.registerId) { mutableStateMapOf<String, String>() }
    AlertDialog(
      onDismissRequest = { showAddRowDialog = false },
      title = { Text("New ${activeReg.name} Entry") },
      text = {
        LazyColumn(modifier = Modifier.height(280.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
          items(cols) { col ->
            OutlinedTextField(
              value = values[col].orEmpty(),
              onValueChange = { values[col] = it },
              label = { Text(col) },
              singleLine = true,
            )
          }
        }
      },
      confirmButton = {
        TextButton(
          onClick = {
            scope.launch {
              repository.addRegisterRow(activeReg.registerId, values.toMap(), actorName)
              showAddRowDialog = false
            }
          },
        ) { Text("Save Entry") }
      },
      dismissButton = { TextButton(onClick = { showAddRowDialog = false }) { Text("Cancel") } },
    )
  }

  if (showBatchDialog) {
    var batchCsv by remember {
      mutableStateOf("RECIPIENT_NAME,ADDRESS,CR_NO,APPEARANCE_DATE\nSynthetic Person A,Unit 1 Lane,SYN-01,2026-12-22\nSynthetic Person B,Unit 2 Road,SYN-02,2026-12-23")
    }
    AlertDialog(
      onDismissRequest = { showBatchDialog = false },
      title = { Text("Batch Notice Generator (CSV -> DOCX)") },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Text("Streams rows individually to prevent OOM even at 500+ rows; errors are listed per row.", style = MaterialTheme.typography.bodySmall)
          OutlinedTextField(
            value = batchCsv,
            onValueChange = { batchCsv = it },
            label = { Text("CSV Rows (Header = {{KEY}})") },
            minLines = 5,
          )
        }
      },
      confirmButton = {
        TextButton(
          onClick = {
            scope.launch(Dispatchers.IO) {
              val lines = batchCsv.lines().filter { it.isNotBlank() }
              if (lines.size < 2) return@launch
              val headers = ForensicParser.splitCsvLine(lines.first())
              val batchId = IdGenerator.newId("batch")
              var ok = 0
              val errs = mutableListOf<String>()
              for (i in 1 until lines.size) {
                val cols = ForensicParser.splitCsvLine(lines[i])
                if (cols.size != headers.size) {
                  errs += "Row ${i + 1}: column count mismatch"
                  continue
                }
                val map = headers.zip(cols).toMap()
                val body = "NOTICE DRAFT\nCase: ${map["CR_NO"]}\nTo: ${map["RECIPIENT_NAME"]}, ${map["ADDRESS"]}\nAppear: ${map["APPEARANCE_DATE"]}"
                val bytes = DocxEngine.generateDocxBytes(DocxDocumentModel("Notice_${i}", paragraphs = body.lines().map { DocxParagraph(it) }))
                repository.fileStore.createExportFile(batchId, "notice_$i.docx", bytes)
                ok++
              }
              withContext(Dispatchers.Main) {
                showBatchDialog = false
                onStatusMessage("Batch generated $ok DOCX file(s); ${errs.size} row error(s).")
              }
            }
          },
        ) { Text("Generate Batch") }
      },
      dismissButton = { TextButton(onClick = { showBatchDialog = false }) { Text("Cancel") } },
    )
  }
}

private fun buildRegisterCsv(
  cols: List<String>,
  rows: List<RegisterRowEntity>,
  json: Json,
): String {
  val sb = StringBuilder()
  sb.append("Serial,").append(cols.joinToString(",") { "\"${it.replace("\"", "\"\"")}\"" }).append('\n')
  rows.forEach { r ->
    val vals = runCatching { json.decodeFromString<Map<String, String>>(r.valuesJson) }.getOrDefault(emptyMap())
    sb.append(r.serialNo).append(',')
    sb.append(cols.joinToString(",") { c -> "\"${vals[c].orEmpty().replace("\"", "\"\"")}\"" }).append('\n')
  }
  return sb.toString()
}
