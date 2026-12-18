package com.example.feature.templates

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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material.icons.outlined.Save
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
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.core.common.VaultResult
import com.example.core.database.TemplateEntity
import com.example.core.database.VaultRepository
import com.example.core.designsystem.DevanagariFontFamily
import com.example.core.designsystem.DisclaimerBanner
import com.example.core.designsystem.Gold
import com.example.core.designsystem.SectionHeader
import com.example.core.designsystem.StatusPill
import com.example.engine.templates.BuiltInTemplates
import kotlinx.coroutines.launch
import java.io.File

@Composable
fun TemplatesStudioScreen(
  templates: List<TemplateEntity>,
  onOpenTemplate: (String) -> Unit,
  onCreateCustomTemplate: (name: String, category: String, body: String) -> Unit,
) {
  var showCustomDialog by remember { mutableStateOf(false) }

  Scaffold(
    floatingActionButton = {
      FloatingActionButton(
        onClick = { showCustomDialog = true },
        containerColor = Gold,
        modifier = Modifier.testTag("templates_add_fab"),
      ) {
        Icon(Icons.Outlined.Add, contentDescription = "Create Custom Template")
      }
    },
  ) { pad ->
    LazyColumn(
      modifier = Modifier.fillMaxSize().padding(pad),
      contentPadding = PaddingValues(16.dp),
      verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
      item {
        SectionHeader("Templates Studio (${templates.size})")
        Spacer(modifier = Modifier.height(6.dp))
        DisclaimerBanner(
          text = "Built-in templates are structural placeholders pending official station formats. Use + to build custom {{FIELD}} templates.",
        )
      }
      items(templates, key = { it.templateId }) { tpl ->
        Card(
          modifier = Modifier
            .fillMaxWidth()
            .clickable { onOpenTemplate(tpl.templateId) }
            .testTag("tpl_card_${tpl.templateId}"),
          shape = RoundedCornerShape(14.dp),
          colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
          border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        ) {
          Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(
              modifier = Modifier.fillMaxWidth(),
              horizontalArrangement = Arrangement.SpaceBetween,
              verticalAlignment = Alignment.CenterVertically,
            ) {
              Text(
                text = tpl.name,
                style = MaterialTheme.typography.titleMedium,
                fontFamily = DevanagariFontFamily,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
              )
              StatusPill(label = tpl.category, color = Gold)
            }
            Text(
              text = "v${tpl.version} • Effective ${tpl.effectiveDate} • Checksum ${tpl.checksum.take(10)}…",
              style = MaterialTheme.typography.labelSmall,
              color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
          }
        }
      }
    }
  }

  if (showCustomDialog) {
    var name by remember { mutableStateOf("") }
    var category by remember { mutableStateOf("Station Custom") }
    var body by remember { mutableStateOf("REPORT DRAFT\nStation: {{STATION}}\nDate: {{DATE}}\nDetails:\n{{DETAILS}}") }
    AlertDialog(
      onDismissRequest = { showCustomDialog = false },
      title = { Text("Custom Template Builder") },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Template Name") }, singleLine = true)
          OutlinedTextField(value = category, onValueChange = { category = it }, label = { Text("Category") }, singleLine = true)
          OutlinedTextField(
            value = body,
            onValueChange = { body = it },
            label = { Text("Body with {{FIELD_NAME}} placeholders") },
            minLines = 5,
            textStyle = MaterialTheme.typography.bodyMedium.copy(fontFamily = DevanagariFontFamily),
          )
        }
      },
      confirmButton = {
        TextButton(
          onClick = {
            if (name.isNotBlank() && body.isNotBlank()) {
              onCreateCustomTemplate(name, category, body)
              showCustomDialog = false
            }
          },
        ) {
          Text("Save Template")
        }
      },
      dismissButton = {
        TextButton(onClick = { showCustomDialog = false }) { Text("Cancel") }
      },
    )
  }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TemplateFillScreen(
  template: TemplateEntity?,
  defaultOfficer: String,
  defaultStation: String,
  repository: VaultRepository,
  onBack: () -> Unit,
  onSavedDocument: (String) -> Unit,
  onShareFile: (File, String) -> Unit,
  onStatusMessage: (String) -> Unit,
) {
  val scope = rememberCoroutineScope()
  val fields = remember(template) {
    template?.let { BuiltInTemplates.parseFieldsJson(it.fieldsJson) }.orEmpty()
  }
  val values = remember(template) {
    mutableStateMapOf<String, String>().apply {
      fields.forEach { f ->
        put(
          f.key,
          when (f.key) {
            "OFFICER_NAME" -> defaultOfficer
            "STATION" -> defaultStation
            "DATE" -> "2026-12-18"
            else -> ""
          },
        )
      }
    }
  }
  val rendered = remember(template, values.toMap()) {
    template?.let { BuiltInTemplates.renderBody(it.bodyTemplate, values) }.orEmpty()
  }

  Scaffold(
    topBar = {
      TopAppBar(
        title = { Text(template?.name ?: "Template") },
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
      verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
      items(fields, key = { it.key }) { field ->
        OutlinedTextField(
          value = values[field.key].orEmpty(),
          onValueChange = { values[field.key] = it },
          label = { Text(field.label) },
          minLines = if (field.type == "MULTILINE") 3 else 1,
          textStyle = MaterialTheme.typography.bodyMedium.copy(fontFamily = DevanagariFontFamily),
          modifier = Modifier.fillMaxWidth().testTag("tpl_field_${field.key}"),
        )
      }
      item {
        SectionHeader("Live Preview")
        Spacer(modifier = Modifier.height(6.dp))
        Card(
          colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
          border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        ) {
          Text(
            text = rendered,
            fontFamily = DevanagariFontFamily,
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.padding(14.dp),
          )
        }
      }
      item {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
          Button(
            onClick = {
              val tpl = template ?: return@Button
              scope.launch {
                val doc = repository.createOrUpdateDocumentFromText(
                  existingDocId = null,
                  title = "${tpl.name} - ${values["CR_NO"]?.ifBlank { values["DATE"] } ?: "Draft"}",
                  text = rendered,
                  type = "TEMPLATE_OUT",
                  caseId = null,
                  tags = "template,${tpl.category.lowercase()}",
                  actor = defaultOfficer,
                )
                onStatusMessage("Generated editable DOCX in vault.")
                onSavedDocument(doc.docId)
              }
            },
            modifier = Modifier.weight(1f).height(50.dp).testTag("tpl_save_docx_btn"),
          ) {
            Icon(Icons.Outlined.Save, contentDescription = null)
            Spacer(modifier = Modifier.width(6.dp))
            Text("Save DOCX")
          }
          OutlinedButton(
            onClick = {
              val tpl = template ?: return@OutlinedButton
              scope.launch {
                val doc = repository.createOrUpdateDocumentFromText(
                  existingDocId = null,
                  title = "${tpl.name} Export",
                  text = rendered,
                  type = "TEMPLATE_OUT",
                  caseId = null,
                  tags = "template,pdf",
                  actor = defaultOfficer,
                )
                when (val pdfRes = repository.exportDocumentFile(doc.docId, asPdf = true, actor = defaultOfficer)) {
                  is VaultResult.Success -> onShareFile(pdfRes.data, "application/pdf")
                  is VaultResult.Error -> onStatusMessage(pdfRes.message)
                }
              }
            },
            modifier = Modifier.weight(1f).height(50.dp).testTag("tpl_export_pdf_btn"),
          ) {
            Icon(Icons.Outlined.PictureAsPdf, contentDescription = null)
            Spacer(modifier = Modifier.width(6.dp))
            Text("Export PDF")
          }
        }
      }
    }
  }
}
