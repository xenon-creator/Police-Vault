package com.example.engine.templates

import com.example.core.database.TemplateEntity
import com.example.core.security.HashUtil
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

@Serializable
data class TemplateFieldDef(
  val key: String,
  val label: String,
  val type: String = "TEXT", // TEXT, DATE, NUMBER, MULTILINE, SIGNATURE
  val required: Boolean = true,
)

data class PreflightFinding(
  val severity: String, // WARNING, INFO
  val title: String,
  val detail: String,
)

data class DiffLine(
  val kind: String, // UNCHANGED, ADDED, REMOVED
  val text: String,
)

object BuiltInTemplates {
  private val json = Json { encodeDefaults = true }

  fun defaultTemplates(): List<TemplateEntity> {
    val defs = listOf(
      Triple("tpl_case_diary", "Case Diary", "Investigation") to """
        CASE DIARY (PLACEHOLDER TEMPLATE — DRAFT)
        Station: {{STATION}} | Case Ref / CR No: {{CR_NO}} | Date: {{DATE}}
        Investigating Officer: {{OFFICER_NAME}}

        1. Time & Place of Action:
        {{PLACE_TIME}}

        2. Summary of Facts Observed (दिनांक / घटनाक्रम):
        {{SUMMARY}}

        3. Witnesses / Statements Recorded:
        {{WITNESSES}}

        4. Next Action / Follow-up:
        {{NEXT_ACTION}}

        Signature Placeholder: ______________________ ({{OFFICER_NAME}})
      """.trimIndent(),
      Triple("tpl_investigation_report", "Investigation Report", "Investigation") to """
        INVESTIGATION REPORT (DRAFT PLACEHOLDER)
        Case Ref: {{CR_NO}} | Station: {{STATION}} | Date: {{DATE}}
        Submitting Officer: {{OFFICER_NAME}}

        Scope & Reference:
        {{SCOPE}}

        Observed Evidence & Records:
        {{FINDINGS}}

        Assumptions & Limitations:
        {{LIMITATIONS}}

        Signature Placeholder: ______________________
      """.trimIndent(),
      Triple("tpl_incident_report", "Incident Report", "Field") to """
        INCIDENT REPORT (DRAFT PLACEHOLDER)
        Incident ID: {{INCIDENT_ID}} | Date/Time: {{DATE}} | Station: {{STATION}}
        Reporting Officer: {{OFFICER_NAME}}

        Location / Landmark Note: {{LOCATION}}
        Incident Narrative:
        {{NARRATIVE}}

        Immediate Measures Taken:
        {{ACTION_TAKEN}}

        Signature Placeholder: ______________________
      """.trimIndent(),
      Triple("tpl_aavhal", "Aavhal (अहवाल)", "Marathi/Hindi") to """
        अहवाल / रिपोर्ट (प्रारूप मसुदा)
        पोलीस ठाणे: {{STATION}} | संदर्भ क्र.: {{CR_NO}} | दिनांक: {{DATE}}
        प्रति, {{RECIPIENT}}

        विषय: {{SUBJECT}}

        सविस्तर तपशील:
        {{DETAILS}}

        स्वाक्षरी: ______________________ ({{OFFICER_NAME}})
      """.trimIndent(),
      Triple("tpl_daily_report", "Daily Report", "Operations") to """
        DAILY STATION SUMMARY REPORT (PLACEHOLDER)
        Station: {{STATION}} | Shift Date: {{DATE}} | Duty Officer: {{OFFICER_NAME}}

        Key Entries & Patrol Summary:
        {{SUMMARY}}

        Pending Urgent Tasks:
        {{PENDING}}

        Signature Placeholder: ______________________
      """.trimIndent(),
      Triple("tpl_spot_report", "Spot Report", "Field") to """
        SPOT INSPECTION REPORT (PLACEHOLDER)
        Case / Incident Ref: {{CR_NO}} | Date & Time: {{DATE}}
        Spot Location: {{LOCATION}} | Officer: {{OFFICER_NAME}}

        Physical Observations at Scene:
        {{OBSERVATIONS}}

        Photos / Exhibits Captured:
        {{EXHIBITS}}

        Signature Placeholder: ______________________
      """.trimIndent(),
      Triple("tpl_official_letter", "Official Letter", "Correspondence") to """
        OFFICIAL CORRESPONDENCE DRAFT (PLACEHOLDER)
        Ref No: {{REF_NO}} | Date: {{DATE}}
        From: {{OFFICER_NAME}}, {{STATION}}
        To: {{RECIPIENT}}

        Subject: {{SUBJECT}}

        Sir/Madam,
        {{BODY}}

        Yours faithfully,
        {{OFFICER_NAME}}
        Signature Placeholder: ______________________
      """.trimIndent(),
      Triple("tpl_notice", "Notice", "Correspondence") to """
        NOTICE DRAFT (PLACEHOLDER — REVIEW BEFORE ISSUE)
        Notice Ref: {{REF_NO}} | Case Ref: {{CR_NO}} | Date: {{DATE}}
        To: {{RECIPIENT_NAME}}, {{ADDRESS}}

        You are hereby requested to appear / furnish records regarding:
        {{MATTER}}

        Date & Place of Appearance: {{APPEARANCE_DATE}} at {{STATION}}
        Issuing Officer: {{OFFICER_NAME}}
        Signature Placeholder: ______________________
      """.trimIndent(),
      Triple("tpl_panchnama", "Panchnama (पंचनामा)", "Field") to """
        SPOT / SEIZURE PANCHNAMA DRAFT (PLACEHOLDER)
        Case Ref: {{CR_NO}} | Station: {{STATION}} | Date: {{DATE}}
        Location: {{LOCATION}}
        Panch Witnesses: {{PANCHAS}}

        Details of Proceedings:
        {{DETAILS}}

        Panch Signatures: 1) ____________  2) ____________
        Officer Signature: ______________________ ({{OFFICER_NAME}})
      """.trimIndent(),
      Triple("tpl_seizure_memo", "Seizure Memo", "Evidence") to """
        SEIZURE MEMO DRAFT (PLACEHOLDER)
        Case Ref: {{CR_NO}} | Station: {{STATION}} | Date: {{DATE}}
        Seized From: {{PERSON_NAME}} | Location: {{LOCATION}}

        Itemized Property Description:
        {{ITEMS}}

        Seal & Hash Reference (if digital): {{HASH_REF}}
        Signature Placeholder: ______________________ ({{OFFICER_NAME}})
      """.trimIndent(),
      Triple("tpl_statement", "Statement", "Investigation") to """
        RECORDED STATEMENT DRAFT (PLACEHOLDER)
        Case Ref: {{CR_NO}} | Date: {{DATE}} | Station: {{STATION}}
        Deponent Name & Details: {{WITNESS_NAME}}

        Statement Text:
        {{STATEMENT_TEXT}}

        Read over and admitted correct.
        Deponent Sign: ____________ | Recorded By: {{OFFICER_NAME}}
      """.trimIndent(),
      Triple("tpl_court_submission", "Court Submission", "Judicial") to """
        SUBMISSION / COMPLIANCE DRAFT (PLACEHOLDER)
        Case Ref: {{CR_NO}} | Station: {{STATION}} | Date: {{DATE}}
        Before: {{COURT_NAME}}

        Subject: {{SUBJECT}}

        Brief Submission:
        {{SUBMISSION_BODY}}

        Submitted by: {{OFFICER_NAME}}
        Signature Placeholder: ______________________
      """.trimIndent(),
      Triple("tpl_compliance_report", "Compliance Report", "Operations") to """
        COMPLIANCE REPORT DRAFT (PLACEHOLDER)
        Reference Order: {{REF_NO}} | Date: {{DATE}} | Station: {{STATION}}
        Compliance Officer: {{OFFICER_NAME}}

        Actions Completed:
        {{ACTIONS}}

        Supporting Attachments: {{ATTACHMENTS}}
        Signature Placeholder: ______________________
      """.trimIndent(),
      Triple("tpl_leave_app", "Leave Application", "Admin") to """
        LEAVE APPLICATION DRAFT (PLACEHOLDER)
        Date: {{DATE}} | Station/Unit: {{STATION}}
        Applicant: {{OFFICER_NAME}}

        Leave Type & Period: {{LEAVE_PERIOD}}
        Reason: {{REASON}}
        Alternate Charge Arrangement: {{ALTERNATE}}

        Applicant Signature: ______________________
      """.trimIndent(),
      Triple("tpl_duty_order", "Duty Order", "Admin") to """
        DUTY ORDER DRAFT (PLACEHOLDER)
        Order No: {{REF_NO}} | Date: {{DATE}} | Station: {{STATION}}
        Assigned Officer(s): {{OFFICER_NAME}}

        Duty Assignment & Shift: {{DUTY_DETAILS}}
        Reporting Time & Location: {{REPORT_TIME}}

        Issuing Authority Signature: ______________________
      """.trimIndent(),
    )

    return defs.map { (meta, body) ->
      val (id, name, cat) = meta
      val fields = detectFields(body)
      TemplateEntity(
        templateId = id,
        name = name,
        category = cat,
        version = 1,
        effectiveDate = "2026-12-01",
        owner = "Police Vault Placeholder Library",
        checksum = HashUtil.sha256(body.toByteArray(Charsets.UTF_8)),
        bodyTemplate = body,
        fieldsJson = json.encodeToString(fields),
        isBuiltIn = true,
      )
    }
  }

  fun detectFields(body: String): List<TemplateFieldDef> {
    val regex = Regex("\\{\\{([A-Za-z0-9_]+)\\}\\}")
    return regex.findAll(body)
      .map { it.groupValues[1] }
      .distinct()
      .map { key ->
        val label = key.replace('_', ' ').lowercase().replaceFirstChar { it.uppercase() }
        val type = when {
          key.contains("DATE") -> "DATE"
          key.contains("SUMMARY") || key.contains("DETAILS") || key.contains("BODY") ||
            key.contains("TEXT") || key.contains("FINDINGS") || key.contains("ITEMS") -> "MULTILINE"
          else -> "TEXT"
        }
        TemplateFieldDef(key = key, label = label, type = type, required = true)
      }.toList()
  }

  fun parseFieldsJson(fieldsJson: String): List<TemplateFieldDef> {
    return runCatching { json.decodeFromString<List<TemplateFieldDef>>(fieldsJson) }.getOrDefault(emptyList())
  }

  fun renderBody(bodyTemplate: String, values: Map<String, String>): String {
    var result = bodyTemplate
    for ((k, v) in values) {
      result = result.replace("{{$k}}", v)
    }
    return result
  }
}

/**
 * Assistive preflight quality checker & two-version line diff (P3-S8).
 * Always labels output as assistive and never certifies legal correctness (Rule R7).
 */
object PreflightChecker {
  fun checkDocument(title: String, text: String): List<PreflightFinding> {
    val findings = mutableListOf<PreflightFinding>()
    if (title.isBlank()) {
      findings += PreflightFinding("WARNING", "Missing title", "Provide a clear document title before export.")
    }
    val unresolved = Regex("\\{\\{([A-Za-z0-9_]+)\\}\\}").findAll(text).map { it.groupValues[1] }.distinct().toList()
    if (unresolved.isNotEmpty()) {
      findings += PreflightFinding(
        "WARNING",
        "Unfilled template placeholders",
        "Remaining placeholders: ${unresolved.joinToString(", ")}",
      )
    }
    if (text.trim().length < 20) {
      findings += PreflightFinding("WARNING", "Near-empty page content", "Document has fewer than 20 characters.")
    }
    val lines = text.lines().map { it.trim() }.filter { it.length > 15 }
    val duplicates = lines.groupingBy { it }.eachCount().filter { it.value > 1 }
    if (duplicates.isNotEmpty()) {
      findings += PreflightFinding(
        "INFO",
        "Duplicate paragraphs detected",
        "Repeated line(s): ${duplicates.keys.take(2).joinToString(" | ")}",
      )
    }
    if (!text.contains("Signature", ignoreCase = true) && !text.contains("स्वाक्षरी")) {
      findings += PreflightFinding(
        "INFO",
        "No signature placeholder detected",
        "Consider verifying whether an officer/witness sign-off block is needed.",
      )
    }
    findings += PreflightFinding(
      "INFO",
      "Assistive check notice",
      "Preflight checks are assistive only and do not certify legal correctness or admissibility.",
    )
    return findings
  }

  fun computeLineDiff(oldText: String, newText: String): List<DiffLine> {
    val oldLines = oldText.lines()
    val newLines = newText.lines()
    val m = oldLines.size
    val n = newLines.size
    val dp = Array(m + 1) { IntArray(n + 1) }
    for (i in m - 1 downTo 0) {
      for (j in n - 1 downTo 0) {
        dp[i][j] = if (oldLines[i] == newLines[j]) 1 + dp[i + 1][j + 1]
        else maxOf(dp[i + 1][j], dp[i][j + 1])
      }
    }
    val out = mutableListOf<DiffLine>()
    var i = 0
    var j = 0
    while (i < m && j < n) {
      when {
        oldLines[i] == newLines[j] -> {
          out += DiffLine("UNCHANGED", oldLines[i])
          i++; j++
        }
        dp[i + 1][j] >= dp[i][j + 1] -> {
          out += DiffLine("REMOVED", oldLines[i])
          i++
        }
        else -> {
          out += DiffLine("ADDED", newLines[j])
          j++
        }
      }
    }
    while (i < m) out += DiffLine("REMOVED", oldLines[i++])
    while (j < n) out += DiffLine("ADDED", newLines[j++])
    return out
  }
}
