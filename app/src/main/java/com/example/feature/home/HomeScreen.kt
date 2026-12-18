package com.example.feature.home

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Analytics
import androidx.compose.material.icons.outlined.CameraAlt
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.DocumentScanner
import androidx.compose.material.icons.outlined.FolderSpecial
import androidx.compose.material.icons.outlined.Input
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.WifiOff
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.core.common.TimeUtil
import com.example.core.database.CaseEntity
import com.example.core.database.DocumentEntity
import com.example.core.designsystem.AlertAmber
import com.example.core.designsystem.DevanagariFontFamily
import com.example.core.designsystem.DisclaimerBanner
import com.example.core.designsystem.EmeraldVerified
import com.example.core.designsystem.Gold
import com.example.core.designsystem.HashChip
import com.example.core.designsystem.QuickActionCard
import com.example.core.designsystem.SectionHeader
import com.example.core.designsystem.StatusPill
import com.example.core.designsystem.Steel
import com.example.core.security.SecuritySettings

@Composable
fun HomeScreen(
  settings: SecuritySettings,
  documents: List<DocumentEntity>,
  cases: List<CaseEntity>,
  pendingShareCount: Int,
  searchQuery: String,
  searchResults: List<DocumentEntity>,
  onSearchQueryChange: (String) -> Unit,
  onLockNow: () -> Unit,
  onOpenScan: () -> Unit,
  onOpenTemplates: () -> Unit,
  onOpenEvidenceCamera: () -> Unit,
  onOpenIncomingShare: () -> Unit,
  onOpenForensics: () -> Unit,
  onOpenCaseVault: () -> Unit,
  onOpenDocument: (String) -> Unit,
) {
  LazyColumn(
    modifier = Modifier.fillMaxSize(),
    contentPadding = PaddingValues(16.dp),
    verticalArrangement = Arrangement.spacedBy(16.dp),
  ) {
    item {
      // Hero Header Card
      Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, Gold.copy(alpha = 0.35f)),
      ) {
        Column(
          modifier = Modifier
            .fillMaxWidth()
            .background(
              Brush.linearGradient(
                listOf(Gold.copy(alpha = 0.14f), MaterialTheme.colorScheme.surface)
              )
            )
            .padding(16.dp),
          verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
          Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
          ) {
            Column(modifier = Modifier.weight(1f)) {
              Text(
                text = "Police Vault",
                style = MaterialTheme.typography.headlineMedium,
                color = MaterialTheme.colorScheme.onSurface,
                fontWeight = FontWeight.Bold,
              )
              Text(
                text = "${settings.officerDisplayName} • ${settings.officerStation}",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
              )
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
              StatusPill(label = "OFFLINE", color = EmeraldVerified)
              IconButton(
                onClick = onLockNow,
                modifier = Modifier.testTag("home_lock_button"),
              ) {
                Icon(Icons.Outlined.Lock, contentDescription = "Lock Vault Now", tint = Gold)
              }
            }
          }

          Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            StatusPill(label = "${documents.size} Docs", color = Steel)
            StatusPill(label = "${cases.size} Cases", color = Gold)
            if (pendingShareCount > 0) {
              StatusPill(
                label = "$pendingShareCount Incoming",
                color = AlertAmber,
                modifier = Modifier.clickable(onClick = onOpenIncomingShare),
              )
            }
          }

          // P0-S2 Multilingual Devanagari + Latin verification line
          Text(
            text = "Offline Multilingual Ready: English | हिन्दी | मराठी",
            fontFamily = DevanagariFontFamily,
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.primary,
          )
        }
      }
    }

    item {
      OutlinedTextField(
        value = searchQuery,
        onValueChange = onSearchQueryChange,
        leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = "Search") },
        placeholder = { Text("Search docs, OCR text, tags (FTS4 offline)…") },
        singleLine = true,
        shape = RoundedCornerShape(14.dp),
        modifier = Modifier.fillMaxWidth().testTag("home_search_input"),
      )
    }

    if (searchQuery.isNotBlank()) {
      item {
        SectionHeader("Search Matches (${searchResults.size})")
      }
      if (searchResults.isEmpty()) {
        item {
          Text(
            text = "No matching documents found for \"$searchQuery\".",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
          )
        }
      } else {
        items(searchResults.take(8), key = { it.docId }) { doc ->
          DocumentSummaryRow(doc = doc, onClick = { onOpenDocument(doc.docId) })
        }
      }
    }

    item {
      SectionHeader("Quick Actions")
    }

    // 6 Quick Action Cards (2 columns x 3 rows)
    item {
      Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
          QuickActionCard(
            title = "Scan & OCR",
            subtitle = "Multi-page capture + offline EN/HI/MR OCR",
            icon = Icons.Outlined.DocumentScanner,
            tag = "qa_scan_ocr",
            onClick = onOpenScan,
            modifier = Modifier.weight(1f),
          )
          QuickActionCard(
            title = "Templates",
            subtitle = "15 drafts -> DOCX & PDF export",
            icon = Icons.Outlined.Description,
            tag = "qa_templates",
            onClick = onOpenTemplates,
            modifier = Modifier.weight(1f),
          )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
          QuickActionCard(
            title = "Evidence Cam",
            subtitle = "GPS readiness, SHA-256 & stamped derivative",
            icon = Icons.Outlined.CameraAlt,
            tag = "qa_evidence_cam",
            onClick = onOpenEvidenceCamera,
            modifier = Modifier.weight(1f),
            accent = AlertAmber,
          )
          QuickActionCard(
            title = "Import / Share",
            subtitle = "Sanitize DOCX, PDF, images & text",
            icon = Icons.Outlined.Input,
            tag = "qa_import_share",
            onClick = onOpenIncomingShare,
            modifier = Modifier.weight(1f),
            accent = EmeraldVerified,
          )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
          QuickActionCard(
            title = "Forensic Suite",
            subtitle = "CDR, IPDR, Cell-Site & Timeline",
            icon = Icons.Outlined.Analytics,
            tag = "qa_forensic_suite",
            onClick = onOpenForensics,
            modifier = Modifier.weight(1f),
          )
          QuickActionCard(
            title = "Case Vault",
            subtitle = "CR index, legal hold & integrity check",
            icon = Icons.Outlined.FolderSpecial,
            tag = "qa_case_vault",
            onClick = onOpenCaseVault,
            modifier = Modifier.weight(1f),
            accent = Steel,
          )
        }
      }
    }

    if (documents.isNotEmpty()) {
      item {
        SectionHeader("Recent Vault Documents")
      }
      items(documents.take(5), key = { it.docId }) { doc ->
        DocumentSummaryRow(doc = doc, onClick = { onOpenDocument(doc.docId) })
      }
    }

    item {
      DisclaimerBanner(
        text = "Offline-first private workspace by Codelancer Cyber Security & Forensics Pvt. Ltd. Hashes support file integrity only and do not prove legal admissibility.",
      )
    }
  }
}

@Composable
fun DocumentSummaryRow(
  doc: DocumentEntity,
  onClick: () -> Unit,
) {
  Card(
    modifier = Modifier
      .fillMaxWidth()
      .clickable(onClick = onClick)
      .testTag("doc_card_${doc.docId}"),
    shape = RoundedCornerShape(14.dp),
    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
  ) {
    Column(
      modifier = Modifier.padding(14.dp),
      verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Text(
          text = doc.title,
          style = MaterialTheme.typography.titleMedium,
          fontFamily = DevanagariFontFamily,
          fontWeight = FontWeight.SemiBold,
          modifier = Modifier.weight(1f),
        )
        StatusPill(label = doc.type, color = Gold)
      }
      Text(
        text = "Updated ${TimeUtil.formatUtcDisplay(doc.updatedAt)} • OCR: ${doc.ocrStatus}",
        style = MaterialTheme.typography.labelMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
      )
      HashChip(sha256 = doc.originalSha256, verified = doc.integrityStatus == "VERIFIED")
    }
  }
}
