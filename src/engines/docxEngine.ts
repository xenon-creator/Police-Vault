import JSZip from 'jszip';

export type ParagraphAlign = 'LEFT' | 'CENTER' | 'RIGHT' | 'JUSTIFY';

export interface DocxParagraph {
  text: string;
  isHeading?: boolean;
  bold?: boolean;
  italic?: boolean;
  align?: ParagraphAlign;
}

export interface DocxTable {
  rows: string[][];
}

export interface DocxDocumentModel {
  title: string;
  headerText?: string;
  footerText?: string;
  paragraphs: DocxParagraph[];
  tables?: DocxTable[];
  unsupportedElementWarnings?: string[];
}

export function escapeXml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const CONTENT_TYPES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
</Types>`;

const ROOT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

const DOC_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
</Relationships>`;

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:rPr><w:rFonts w:ascii="Plus Jakarta Sans" w:hAnsi="Plus Jakarta Sans" w:cs="Noto Sans Devanagari"/><w:sz w:val="22"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:rPr><w:b/><w:sz w:val="32"/></w:rPr>
  </w:style>
</w:styles>`;

function buildHeaderFooterXml(tag: 'hdr' | 'ftr', text: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:${tag} xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:r><w:rPr><w:sz w:val="18"/><w:color w:val="666666"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>
</w:${tag}>`;
}

function buildDocumentXml(model: DocxDocumentModel): string {
  const parts: string[] = [
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`,
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">`,
    `<w:body>`,
  ];
  for (const p of model.paragraphs) {
    if (p.text === '---PAGE_BREAK---') {
      parts.push(`<w:p><w:r><w:br w:type="page"/></w:r></w:p>`);
      continue;
    }
    const jc =
      p.align === 'CENTER' ? 'center' : p.align === 'RIGHT' ? 'right' : p.align === 'JUSTIFY' ? 'both' : 'left';
    parts.push(`<w:p><w:pPr>`);
    if (p.isHeading) parts.push(`<w:pStyle w:val="Heading1"/>`);
    parts.push(`<w:jc w:val="${jc}"/></w:pPr>`);
    parts.push(`<w:r><w:rPr>`);
    parts.push(`<w:rFonts w:ascii="Plus Jakarta Sans" w:hAnsi="Plus Jakarta Sans" w:cs="Noto Sans Devanagari"/>`);
    if (p.bold || p.isHeading) parts.push(`<w:b/>`);
    if (p.italic) parts.push(`<w:i/>`);
    parts.push(`</w:rPr>`);
    parts.push(`<w:t xml:space="preserve">${escapeXml(p.text)}</w:t>`);
    parts.push(`</w:r></w:p>`);
  }

  for (const tbl of model.tables ?? []) {
    parts.push(
      `<w:tbl><w:tblPr><w:tblBorders>
        <w:top w:val="single" w:sz="4" w:space="0" w:color="444444"/>
        <w:left w:val="single" w:sz="4" w:space="0" w:color="444444"/>
        <w:bottom w:val="single" w:sz="4" w:space="0" w:color="444444"/>
        <w:right w:val="single" w:sz="4" w:space="0" w:color="444444"/>
        <w:insideH w:val="single" w:sz="4" w:space="0" w:color="888888"/>
        <w:insideV w:val="single" w:sz="4" w:space="0" w:color="888888"/>
      </w:tblBorders></w:tblPr>`,
    );
    for (const row of tbl.rows) {
      parts.push(`<w:tr>`);
      for (const cell of row) {
        parts.push(
          `<w:tc><w:p><w:r><w:rPr><w:rFonts w:cs="Noto Sans Devanagari"/></w:rPr><w:t xml:space="preserve">${escapeXml(cell)}</w:t></w:r></w:p></w:tc>`,
        );
      }
      parts.push(`</w:tr>`);
    }
    parts.push(`</w:tbl>`);
  }

  parts.push(
    `<w:sectPr>
      <w:headerReference w:type="default" r:id="rId2"/>
      <w:footerReference w:type="default" r:id="rId3"/>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>
    </w:sectPr></w:body></w:document>`,
  );
  return parts.join('');
}

export async function generateDocxBytes(model: DocxDocumentModel): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', CONTENT_TYPES_XML);
  zip.file('_rels/.rels', ROOT_RELS_XML);
  zip.file('word/_rels/document.xml.rels', DOC_RELS_XML);
  zip.file('word/styles.xml', STYLES_XML);
  zip.file('word/header1.xml', buildHeaderFooterXml('hdr', model.headerText?.trim() || model.title));
  zip.file('word/footer1.xml', buildHeaderFooterXml('ftr', model.footerText || 'Police Vault Offline Workspace'));
  zip.file('word/document.xml', buildDocumentXml(model));
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export async function readDocxBytes(bytes: Uint8Array, fallbackTitle = 'Document'): Promise<DocxDocumentModel> {
  const zip = await JSZip.loadAsync(bytes);
  const warnings: string[] = [];
  let docXml: string | null = null;
  for (const [name, entry] of Object.entries(zip.files)) {
    if (name.toLowerCase() === 'word/document.xml') {
      docXml = await entry.async('string');
    } else if (name.startsWith('word/media/')) {
      warnings.push(`Embedded image (${name}) preserved in original file; text view edits text only.`);
    }
  }
  if (!docXml) {
    return {
      title: fallbackTitle,
      paragraphs: [{ text: 'Unable to read word/document.xml' }],
      unsupportedElementWarnings: ['Missing word/document.xml'],
    };
  }
  const parser = new DOMParser();
  const dom = parser.parseFromString(docXml, 'application/xml');
  const body = dom.getElementsByTagNameNS('*', 'body')[0];
  if (!body) {
    return { title: fallbackTitle, paragraphs: [], unsupportedElementWarnings: warnings };
  }
  const paragraphs: DocxParagraph[] = [];
  const tables: DocxTable[] = [];

  for (const node of Array.from(body.childNodes)) {
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const el = node as Element;
    if (el.localName === 'p') {
      const tNodes = el.getElementsByTagNameNS('*', 't');
      const text = Array.from(tNodes)
        .map((n) => n.textContent ?? '')
        .join('');
      const hasDrawing =
        el.getElementsByTagNameNS('*', 'drawing').length > 0 || el.getElementsByTagNameNS('*', 'pict').length > 0;
      if (hasDrawing) {
        warnings.push('Drawing/shape element detected; open in external Word/WPS to edit vector shapes.');
      }
      const isBold = el.getElementsByTagNameNS('*', 'b').length > 0;
      const pStyle = el.getElementsByTagNameNS('*', 'pStyle')[0];
      const styleVal = pStyle?.getAttribute('w:val') ?? pStyle?.getAttribute('val') ?? '';
      const isHeading = styleVal.startsWith('Heading');
      if (text.length > 0) {
        paragraphs.push({ text, isHeading, bold: isBold });
      }
    } else if (el.localName === 'tbl') {
      const rows: string[][] = [];
      for (const tr of Array.from(el.getElementsByTagNameNS('*', 'tr'))) {
        const cells: string[] = [];
        for (const tc of Array.from(tr.getElementsByTagNameNS('*', 'tc'))) {
          cells.push((tc.textContent ?? '').trim());
        }
        if (cells.length > 0) rows.push(cells);
      }
      if (rows.length > 0) tables.push({ rows });
    }
  }

  return {
    title: fallbackTitle,
    paragraphs,
    tables,
    unsupportedElementWarnings: Array.from(new Set(warnings)),
  };
}
