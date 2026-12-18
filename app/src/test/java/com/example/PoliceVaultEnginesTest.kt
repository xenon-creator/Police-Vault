package com.example

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import com.example.engine.docx.DocxDocumentModel
import com.example.engine.docx.DocxEngine
import com.example.engine.docx.DocxParagraph
import com.example.engine.docx.DocxTable
import com.example.engine.forensics.ForensicAnalyzers
import com.example.engine.forensics.ForensicParser
import com.example.engine.forensics.SyntheticForensicFixtures
import com.example.engine.krutidev.KrutiDevEngine
import com.example.engine.pdf.NormalizedRedactionRect
import com.example.engine.pdf.PdfEngine
import com.example.engine.templates.BuiltInTemplates
import com.example.engine.templates.PreflightChecker
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.ByteArrayInputStream
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class PoliceVaultEnginesTest {

  @Test
  fun `kruti dev round trip regression corpus passes`() {
    val corpus = listOf(
      "पुलिस",
      "निरीक्षक",
      "अहवाल",
      "प्रकरण",
      "दिनांक",
      "क्र.",
      "कार्रवाई",
    )
    for (word in corpus) {
      val kruti = KrutiDevEngine.unicodeToKrutiDev(word)
      assertTrue("Expected no unmapped chars for $word", kruti.unmappedCharacters.isEmpty())
      val back = KrutiDevEngine.krutiDevToUnicode(kruti.output)
      assertEquals("Round trip failed for $word (kruti=${kruti.output})", word, back.output)
    }
  }

  @Test
  fun `docx engine writes valid ooxml reads back and fills split run placeholders`() {
    val model = DocxDocumentModel(
      title = "Spot Report",
      paragraphs = listOf(
        DocxParagraph("SPOT REPORT", isHeading = true),
        DocxParagraph("अहवाल क्रमांक 41 — English + Marathi"),
      ),
      tables = listOf(DocxTable(listOf(listOf("Item", "Hash"), listOf("Exhibit A", "abc123")))),
    )
    val bytes = DocxEngine.generateDocxBytes(model)
    val parsed = DocxEngine.readDocx(ByteArrayInputStream(bytes), "Spot Report")
    assertEquals(2, parsed.paragraphs.size)
    assertTrue(parsed.paragraphs[1].text.contains("अहवाल क्रमांक 41"))
    assertEquals(1, parsed.tables.size)

    // Split-run placeholder test (P3-S2)
    val splitXml = "<w:p><w:r><w:t>{{CR_</w:t></w:r><w:r><w:t>NO}}</w:t></w:r></w:p>"
    val filled = DocxEngine.mergeSplitRunsAndReplace(splitXml, mapOf("CR_NO" to "SYN-2026-99"))
    assertTrue(filled.contains("SYN-2026-99"))
    assertFalse(filled.contains("{{CR_NO}}"))
  }

  @Test
  fun `forensic cdr ipdr and cell site analyzers match manual totals and flag limitations`() {
    val (cdrRows, cdrQuality) = ForensicParser.parseCdrCsv("synth_cdr.csv", SyntheticForensicFixtures.sampleCdrCsv)
    assertEquals(7, cdrQuality.parsedRows)
    assertEquals(0, cdrQuality.rejectedRows)

    val cdrRes = ForensicAnalyzers.analyzeCdr(cdrRows, highFreqThreshold = 5)
    assertEquals(7, cdrRes.totalRecords)
    assertEquals(145L + 62 + 0 + 310 + 90 + 180 + 55, cdrRes.totalDurationSec)
    assertEquals(1, cdrRes.missedCount)
    assertTrue(cdrRes.commonContactsBetweenTargets.contains("+919000000202"))
    assertTrue(cdrRes.anomalyFlags.any { it.ruleName == "HIGH_FREQUENCY_CONTACT" })

    val (ipdrRows, ipdrQuality) = ForensicParser.parseIpdrCsv("synth_ipdr.csv", SyntheticForensicFixtures.sampleIpdrCsv)
    assertEquals(3, ipdrQuality.parsedRows)
    val ipdrRes = ForensicAnalyzers.analyzeIpdr(ipdrRows)
    assertEquals(1, ipdrRes.missingPortCount)
    assertEquals(1, ipdrRes.ambiguousTzCount)

    val towerMap = ForensicParser.parseTowerReferenceCsv(SyntheticForensicFixtures.sampleTowerRefCsv)
    val cellEvents = ForensicAnalyzers.mapCellSites(cdrRows, towerMap)
    val unmapped = cellEvents.find { it.cellId == "CELL_SYN_99" }
    assertNull("Unmapped cell ID must remain null (never fabricated)", unmapped?.mappedTower)
  }

  @Test
  fun `built in 15 templates preflight checker and diff work`() {
    val templates = BuiltInTemplates.defaultTemplates()
    assertEquals(15, templates.size)
    val findings = PreflightChecker.checkDocument("Draft", "Hello {{CR_NO}}")
    assertTrue(findings.any { it.title.contains("Unfilled") })
    val diff = PreflightChecker.computeLineDiff("Line 1\nLine 2", "Line 1\nLine 2 Edited\nLine 3")
    assertTrue(diff.any { it.kind == "ADDED" })
    assertTrue(diff.any { it.kind == "REMOVED" })
  }

  @Test
  fun `pdf generation and rasterized redaction produce valid pdf bytes`() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val pdfBytes = PdfEngine.generateTextPdfBytes(
      context,
      "Police Vault Test PDF",
      listOf("Confidential Witness Name: Synthetic Person", "हिन्दी और मराठी परीक्षण पाठ"),
    )
    assertTrue(String(pdfBytes.copyOfRange(0, 5), Charsets.US_ASCII) == "%PDF-")

    val tmp = File.createTempFile("red_src_", ".pdf", context.cacheDir).apply { writeBytes(pdfBytes) }
    val redacted = PdfEngine.redactPdfRasterized(
      tmp,
      listOf(NormalizedRedactionRect(0, 0.05f, 0.1f, 0.95f, 0.3f)),
    )
    tmp.delete()
    assertTrue(String(redacted.copyOfRange(0, 5), Charsets.US_ASCII) == "%PDF-")
  }
}
