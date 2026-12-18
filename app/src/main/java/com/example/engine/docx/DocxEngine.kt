package com.example.engine.docx

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream
import javax.xml.parsers.DocumentBuilderFactory

enum class ParagraphAlign { LEFT, CENTER, RIGHT, JUSTIFY }

data class DocxParagraph(
  val text: String,
  val isHeading: Boolean = false,
  val bold: Boolean = false,
  val italic: Boolean = false,
  val align: ParagraphAlign = ParagraphAlign.LEFT,
)

data class DocxTable(
  val rows: List<List<String>>,
)

data class DocxDocumentModel(
  val title: String,
  val headerText: String = "",
  val footerText: String = "Police Vault Offline Workspace",
  val paragraphs: List<DocxParagraph>,
  val tables: List<DocxTable> = emptyList(),
  val unsupportedElementWarnings: List<String> = emptyList(),
)

/**
 * OOXML (.docx) generation, template-fill (with split-run placeholder merging),
 * and reader engine (P3-S2 & P3-S4).
 */
object DocxEngine {

  fun generateDocxBytes(model: DocxDocumentModel): ByteArray {
    val baos = ByteArrayOutputStream()
    ZipOutputStream(baos).use { zos ->
      writeZipEntry(zos, "[Content_Types].xml", CONTENT_TYPES_XML)
      writeZipEntry(zos, "_rels/.rels", ROOT_RELS_XML)
      writeZipEntry(zos, "word/_rels/document.xml.rels", DOC_RELS_XML)
      writeZipEntry(zos, "word/styles.xml", STYLES_XML)
      writeZipEntry(zos, "word/header1.xml", buildHeaderFooterXml("hdr", model.headerText.ifBlank { model.title }))
      writeZipEntry(zos, "word/footer1.xml", buildHeaderFooterXml("ftr", model.footerText))
      writeZipEntry(zos, "word/document.xml", buildDocumentXml(model))
    }
    return baos.toByteArray()
  }

  /**
   * Reads a .docx stream into DocxDocumentModel, warning on unsupported OOXML elements
   * rather than silently dropping information (P3-S4 principle).
   */
  fun readDocx(input: InputStream, fallbackTitle: String = "Document"): DocxDocumentModel {
    var docXmlBytes: ByteArray? = null
    val warnings = mutableListOf<String>()
    ZipInputStream(input).use { zis ->
      while (true) {
        val entry = zis.nextEntry ?: break
        when (entry.name.lowercase()) {
          "word/document.xml" -> docXmlBytes = zis.readBytes()
          else -> {
            if (entry.name.startsWith("word/media/")) {
              warnings += "Embedded image (${entry.name}) preserved in original file; text view edits text only."
            }
          }
        }
        zis.closeEntry()
      }
    }
    val xml = docXmlBytes ?: return DocxDocumentModel(
      title = fallbackTitle,
      paragraphs = listOf(DocxParagraph("Unable to read word/document.xml")),
      unsupportedElementWarnings = listOf("Missing word/document.xml"),
    )

    val factory = DocumentBuilderFactory.newInstance().apply {
      isNamespaceAware = true
      setFeature("http://apache.org/xml/features/disallow-doctype-decl", true)
    }
    val dom = factory.newDocumentBuilder().parse(ByteArrayInputStream(xml))
    val body = dom.getElementsByTagNameNS("*", "body").item(0)
      ?: return DocxDocumentModel(fallbackTitle, paragraphs = emptyList())

    val paragraphs = mutableListOf<DocxParagraph>()
    val tables = mutableListOf<DocxTable>()
    val children = body.childNodes
    for (i in 0 until children.length) {
      val node = children.item(i)
      when (node.localName) {
        "p" -> {
          val text = extractParagraphText(node)
          val xmlSnippet = node.textContent ?: ""
          val isBold = node.toString().contains("w:b") || hasChildNamed(node, "b")
          val isHeading = hasStyleStartingWith(node, "Heading")
          if (hasChildNamed(node, "drawing") || hasChildNamed(node, "pict")) {
            warnings += "Drawing/shape element detected; open in external Word/WPS to edit vector shapes."
          }
          if (text.isNotEmpty() || xmlSnippet.isNotEmpty()) {
            paragraphs += DocxParagraph(
              text = text,
              isHeading = isHeading,
              bold = isBold,
            )
          }
        }
        "tbl" -> {
          val rows = mutableListOf<List<String>>()
          val trs = node.childNodes
          for (r in 0 until trs.length) {
            val tr = trs.item(r)
            if (tr.localName == "tr") {
              val cells = mutableListOf<String>()
              val tcs = tr.childNodes
              for (c in 0 until tcs.length) {
                val tc = tcs.item(c)
                if (tc.localName == "tc") {
                  cells += tc.textContent?.trim().orEmpty()
                }
              }
              if (cells.isNotEmpty()) rows += cells
            }
          }
          if (rows.isNotEmpty()) tables += DocxTable(rows)
        }
      }
    }
    return DocxDocumentModel(
      title = fallbackTitle,
      paragraphs = paragraphs,
      tables = tables,
      unsupportedElementWarnings = warnings.distinct(),
    )
  }

  /**
   * Fills {{KEY}} placeholders in an existing DOCX XML even when Word split the placeholder
   * across multiple <w:r><w:t> runs (P3-S2 split-run test).
   */
  fun fillTemplateDocxBytes(templateDocxBytes: ByteArray, values: Map<String, String>): ByteArray {
    val baos = ByteArrayOutputStream()
    ZipInputStream(ByteArrayInputStream(templateDocxBytes)).use { zis ->
      ZipOutputStream(baos).use { zos ->
        while (true) {
          val entry = zis.nextEntry ?: break
          val content = zis.readBytes()
          zos.putNextEntry(ZipEntry(entry.name))
          if (entry.name.equals("word/document.xml", ignoreCase = true) ||
            entry.name.startsWith("word/header") ||
            entry.name.startsWith("word/footer")
          ) {
            val xml = String(content, Charsets.UTF_8)
            val mergedAndFilled = mergeSplitRunsAndReplace(xml, values)
            zos.write(mergedAndFilled.toByteArray(Charsets.UTF_8))
          } else {
            zos.write(content)
          }
          zos.closeEntry()
          zis.closeEntry()
        }
      }
    }
    return baos.toByteArray()
  }

  /**
   * Collapses adjacent plain <w:r><w:t>...</w:t></w:r> boundaries inside a paragraph
   * when a placeholder like {{FIELD}} is fragmented across runs, then replaces keys XML-safely.
   */
  fun mergeSplitRunsAndReplace(xml: String, values: Map<String, String>): String {
    // Merge adjacent identical-free run tags: </w:t></w:r><w:r><w:t> or with <w:t xml:space="preserve">
    var merged = xml.replace(
      Regex("</w:t>\\s*</w:r>\\s*<w:r(?:\\s+[^>]*)?>\\s*(?:<w:rPr>.*?</w:rPr>\\s*)?<w:t(?:\\s+[^>]*)?>", RegexOption.DOT_MATCHES_ALL),
      ""
    )
    for ((key, rawVal) in values) {
      val token = "{{$key}}"
      merged = merged.replace(token, escapeXml(rawVal))
    }
    return merged
  }

  private fun buildDocumentXml(model: DocxDocumentModel): String {
    val sb = StringBuilder()
    sb.append(
      """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<w:body>"""
    )
    for (p in model.paragraphs) {
      if (p.text == "---PAGE_BREAK---") {
        sb.append("""<w:p><w:r><w:br w:type="page"/></w:r></w:p>""")
        continue
      }
      val jc = when (p.align) {
        ParagraphAlign.LEFT -> "left"
        ParagraphAlign.CENTER -> "center"
        ParagraphAlign.RIGHT -> "right"
        ParagraphAlign.JUSTIFY -> "both"
      }
      sb.append("<w:p><w:pPr>")
      if (p.isHeading) sb.append("""<w:pStyle w:val="Heading1"/>""")
      sb.append("""<w:jc w:val="$jc"/></w:pPr>""")
      sb.append("<w:r><w:rPr>")
      sb.append("""<w:rFonts w:ascii="Inter" w:hAnsi="Inter" w:cs="Noto Sans Devanagari"/>""")
      if (p.bold || p.isHeading) sb.append("<w:b/>")
      if (p.italic) sb.append("<w:i/>")
      sb.append("</w:rPr>")
      sb.append("""<w:t xml:space="preserve">${escapeXml(p.text)}</w:t>""")
      sb.append("</w:r></w:p>")
    }

    for (tbl in model.tables) {
      sb.append(
        """<w:tbl><w:tblPr><w:tblBorders>
          <w:top w:val="single" w:sz="4" w:space="0" w:color="444444"/>
          <w:left w:val="single" w:sz="4" w:space="0" w:color="444444"/>
          <w:bottom w:val="single" w:sz="4" w:space="0" w:color="444444"/>
          <w:right w:val="single" w:sz="4" w:space="0" w:color="444444"/>
          <w:insideH w:val="single" w:sz="4" w:space="0" w:color="888888"/>
          <w:insideV w:val="single" w:sz="4" w:space="0" w:color="888888"/>
        </w:tblBorders></w:tblPr>"""
      )
      for (row in tbl.rows) {
        sb.append("<w:tr>")
        for (cell in row) {
          sb.append("""<w:tc><w:p><w:r><w:rPr><w:rFonts w:cs="Noto Sans Devanagari"/></w:rPr><w:t xml:space="preserve">${escapeXml(cell)}</w:t></w:r></w:p></w:tc>""")
        }
        sb.append("</w:tr>")
      }
      sb.append("</w:tbl>")
    }

    sb.append(
      """<w:sectPr>
        <w:headerReference w:type="default" r:id="rId2"/>
        <w:footerReference w:type="default" r:id="rId3"/>
        <w:pgSz w:w="11906" w:h="16838"/>
        <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>
      </w:sectPr>
    </w:body></w:document>"""
    )
    return sb.toString()
  }

  private fun buildHeaderFooterXml(tag: String, text: String): String {
    return """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:$tag xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:r><w:rPr><w:sz w:val="18"/><w:color w:val="666666"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>
</w:$tag>"""
  }

  private fun extractParagraphText(pNode: org.w3c.dom.Node): String {
    val sb = StringBuilder()
    val stack = ArrayDeque<org.w3c.dom.Node>()
    stack.add(pNode)
    while (stack.isNotEmpty()) {
      val curr = stack.removeFirst()
      if (curr.localName == "t") {
        sb.append(curr.textContent.orEmpty())
      } else {
        val nl = curr.childNodes
        for (i in nl.length - 1 downTo 0) {
          stack.addFirst(nl.item(i))
        }
      }
    }
    return sb.toString()
  }

  private fun hasChildNamed(node: org.w3c.dom.Node, localName: String): Boolean {
    val nl = node.childNodes
    for (i in 0 until nl.length) {
      val c = nl.item(i)
      if (c.localName == localName || hasChildNamed(c, localName)) return true
    }
    return false
  }

  private fun hasStyleStartingWith(pNode: org.w3c.dom.Node, prefix: String): Boolean {
    val nl = pNode.childNodes
    for (i in 0 until nl.length) {
      val c = nl.item(i)
      if (c.localName == "pPr") {
        val pPrKids = c.childNodes
        for (j in 0 until pPrKids.length) {
          val k = pPrKids.item(j)
          if (k.localName == "pStyle") {
            val attr = k.attributes?.getNamedItemNS("*", "val")?.nodeValue
              ?: k.attributes?.getNamedItem("w:val")?.nodeValue
            if (attr?.startsWith(prefix) == true) return true
          }
        }
      }
    }
    return false
  }

  private fun writeZipEntry(zos: ZipOutputStream, name: String, content: String) {
    zos.putNextEntry(ZipEntry(name))
    zos.write(content.toByteArray(Charsets.UTF_8))
    zos.closeEntry()
  }

  fun escapeXml(input: String): String {
    return input
      .replace("&", "&amp;")
      .replace("<", "&lt;")
      .replace(">", "&gt;")
      .replace("\"", "&quot;")
      .replace("'", "&apos;")
  }

  private const val CONTENT_TYPES_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
</Types>"""

  private const val ROOT_RELS_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"""

  private const val DOC_RELS_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
</Relationships>"""

  private const val STYLES_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:rPr><w:rFonts w:ascii="Inter" w:hAnsi="Inter" w:cs="Noto Sans Devanagari"/><w:sz w:val="22"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:rPr><w:b/><w:sz w:val="32"/></w:rPr>
  </w:style>
</w:styles>"""
}
