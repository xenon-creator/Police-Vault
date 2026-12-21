import JSZip from 'jszip';

export type ParagraphAlign = 'LEFT' | 'CENTER' | 'RIGHT' | 'JUSTIFY';
export type ListType = 'BULLET' | 'NUMBER';

export interface DocxRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: string; // hex without '#'
  highlight?: string; // hex background without '#'
  fontFamily?: string;
  fontSizePt?: number;
}

export interface DocxParagraph {
  text: string;
  isHeading?: boolean;
  bold?: boolean;
  italic?: boolean;
  align?: ParagraphAlign;
  runs?: DocxRun[];
  listType?: ListType;
  indentLevel?: number;
  pageBreakBefore?: boolean;
}

export interface DocxTable {
  rows: string[][];
  headerRow?: boolean;
}

export type DocxBlock =
  | { kind: 'paragraph'; paragraph: DocxParagraph }
  | { kind: 'table'; table: DocxTable };

export interface DocxPageSetup {
  widthTwips: number;
  heightTwips: number;
  marginTopTwips: number;
  marginRightTwips: number;
  marginBottomTwips: number;
  marginLeftTwips: number;
}

export interface DocxDocumentModel {
  title: string;
  headerText?: string;
  footerText?: string;
  showPageNumber?: boolean;
  paragraphs: DocxParagraph[];
  tables?: DocxTable[];
  blocks?: DocxBlock[];
  pageSetup?: Partial<DocxPageSetup>;
  unsupportedElementWarnings?: string[];
}

export const DEFAULT_PAGE_SETUP: DocxPageSetup = {
  widthTwips: 11906,
  heightTwips: 16838,
  marginTopTwips: 1440,
  marginRightTwips: 1440,
  marginBottomTwips: 1440,
  marginLeftTwips: 1440,
};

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
  <Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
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
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>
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

function buildBulletLevels(): string {
  let out = '';
  for (let lvl = 0; lvl < 3; lvl++) {
    const chars = ['•', '○', '▪'];
    out += `<w:lvl w:ilvl="${lvl}"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="${chars[lvl]}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (lvl + 1)}" w:hanging="360"/></w:pPr></w:lvl>`;
  }
  return out;
}

function buildDecimalLevels(abstractId: number): string {
  let out = '';
  for (let lvl = 0; lvl < 3; lvl++) {
    out += `<w:lvl w:ilvl="${lvl}"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%${lvl + 1}."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (lvl + 1)}" w:hanging="360"/></w:pPr></w:lvl>`;
  }
  void abstractId;
  return out;
}

const NUMBERING_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="0">${buildBulletLevels()}</w:abstractNum>
  <w:abstractNum w:abstractNumId="1">${buildDecimalLevels(1)}</w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
  <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
</w:numbering>`;

function buildHeaderXml(text: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:sz w:val="18"/><w:color w:val="666666"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>
</w:hdr>`;
}

function buildFooterXml(text: string, showPageNumber: boolean): string {
  const pageField = showPageNumber
    ? `<w:r><w:rPr><w:sz w:val="18"/><w:color w:val="666666"/></w:rPr><w:t xml:space="preserve"> | Page </w:t></w:r><w:fldSimple w:instr=" PAGE "><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>`
    : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:sz w:val="18"/><w:color w:val="666666"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>${pageField}</w:p>
</w:ftr>`;
}

/**
 * Editor text can be near-white (the dark UI canvas). Word and PDF pages are
 * white, so near-white text is mapped to ink black for print/export only.
 */
export function normalizePrintColor(hex: string | undefined): string | undefined {
  if (!hex) return undefined;
  const clean = hex.replace('#', '').trim().toLowerCase();
  if (!/^[0-9a-f]{6}$/.test(clean)) return clean || undefined;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.82 ? '1a1a1a' : clean;
}

function buildRunXml(run: DocxRun, defaultBold = false, defaultItalic = false): string {
  const props: string[] = [];
  props.push(
    `<w:rFonts w:ascii="${escapeXml(run.fontFamily || 'Plus Jakarta Sans')}" w:hAnsi="${escapeXml(run.fontFamily || 'Plus Jakarta Sans')}" w:cs="Noto Sans Devanagari"/>`,
  );
  if (run.bold || defaultBold) props.push('<w:b/>');
  if (run.italic || defaultItalic) props.push('<w:i/>');
  if (run.underline) props.push('<w:u w:val="single"/>');
  const printColor = normalizePrintColor(run.color);
  if (printColor) props.push(`<w:color w:val="${escapeXml(printColor)}"/>`);
  if (run.highlight) {
    props.push(`<w:shd w:val="clear" w:color="auto" w:fill="${escapeXml(run.highlight.replace('#', ''))}"/>`);
  }
  if (run.fontSizePt && Number.isFinite(run.fontSizePt)) {
    props.push(`<w:sz w:val="${Math.max(12, Math.min(144, Math.round(run.fontSizePt * 2)))}"/>`);
  }
  const segments = run.text.split('\n');
  const body = segments
    .map((seg) => `<w:t xml:space="preserve">${escapeXml(seg)}</w:t>`)
    .join('<w:br/>');
  return `<w:r><w:rPr>${props.join('')}</w:rPr>${body}</w:r>`;
}

function buildParagraphXml(p: DocxParagraph): string {
  if (p.text === '---PAGE_BREAK---') {
    return `<w:p><w:r><w:br w:type="page"/></w:r></w:p>`;
  }
  const jc =
    p.align === 'CENTER' ? 'center' : p.align === 'RIGHT' ? 'right' : p.align === 'JUSTIFY' ? 'both' : 'left';
  const pPr: string[] = [];
  if (p.isHeading) pPr.push('<w:pStyle w:val="Heading1"/>');
  if (p.pageBreakBefore) pPr.push('<w:pageBreakBefore/>');
  if (p.listType) {
    pPr.push(
      `<w:numPr><w:ilvl w:val="${Math.max(0, Math.min(2, p.indentLevel ?? 0))}"/><w:numId w:val="${p.listType === 'NUMBER' ? 2 : 1}"/></w:numPr>`,
    );
  } else if ((p.indentLevel ?? 0) > 0) {
    pPr.push(`<w:ind w:left="${(p.indentLevel ?? 0) * 720}"/>`);
  }
  if (p.listType && (p.indentLevel ?? 0) > 0) {
    pPr.push(`<w:ind w:left="${((p.indentLevel ?? 0) + 1) * 720}" w:hanging="360"/>`);
  }
  pPr.push(`<w:jc w:val="${jc}"/>`);

  const runsXml: string[] = [];
  if (p.runs && p.runs.length > 0) {
    for (const r of p.runs) {
      if (r.text.length === 0) continue;
      runsXml.push(buildRunXml(r, Boolean(p.bold || p.isHeading), Boolean(p.italic)));
    }
  } else {
    runsXml.push(
      buildRunXml(
        { text: p.text, bold: p.bold, italic: p.italic, fontSizePt: p.isHeading ? 16 : undefined },
        p.isHeading,
        false,
      ),
    );
  }
  return `<w:p><w:pPr>${pPr.join('')}</w:pPr>${runsXml.join('')}</w:p>`;
}

function buildTableXml(tbl: DocxTable): string {
  const parts: string[] = [
    `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>
        <w:top w:val="single" w:sz="4" w:space="0" w:color="444444"/>
        <w:left w:val="single" w:sz="4" w:space="0" w:color="444444"/>
        <w:bottom w:val="single" w:sz="4" w:space="0" w:color="444444"/>
        <w:right w:val="single" w:sz="4" w:space="0" w:color="444444"/>
        <w:insideH w:val="single" w:sz="4" w:space="0" w:color="888888"/>
        <w:insideV w:val="single" w:sz="4" w:space="0" w:color="888888"/>
      </w:tblBorders></w:tblPr>`,
  ];
  tbl.rows.forEach((row, rowIdx) => {
    const isHeader = Boolean(tbl.headerRow) && rowIdx === 0;
    parts.push(isHeader ? '<w:tr><w:trPr><w:tblHeader/></w:trPr>' : '<w:tr>');
    for (const cell of row) {
      parts.push(
        `<w:tc><w:p><w:r><w:rPr><w:rFonts w:ascii="Plus Jakarta Sans" w:hAnsi="Plus Jakarta Sans" w:cs="Noto Sans Devanagari"/>${isHeader ? '<w:b/>' : ''}</w:rPr><w:t xml:space="preserve">${escapeXml(cell)}</w:t></w:r></w:p></w:tc>`,
      );
    }
    parts.push('</w:tr>');
  });
  parts.push('</w:tbl>');
  return parts.join('');
}

function buildDocumentXml(model: DocxDocumentModel): string {
  const parts: string[] = [
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`,
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">`,
    `<w:body>`,
  ];

  if (model.blocks && model.blocks.length > 0) {
    for (const block of model.blocks) {
      if (block.kind === 'table') parts.push(buildTableXml(block.table));
      else parts.push(buildParagraphXml(block.paragraph));
    }
  } else {
    for (const p of model.paragraphs) parts.push(buildParagraphXml(p));
    for (const tbl of model.tables ?? []) parts.push(buildTableXml(tbl));
  }

  const setup: DocxPageSetup = { ...DEFAULT_PAGE_SETUP, ...(model.pageSetup ?? {}) };
  parts.push(
    `<w:sectPr>
      <w:headerReference w:type="default" r:id="rId2"/>
      <w:footerReference w:type="default" r:id="rId3"/>
      <w:pgSz w:w="${setup.widthTwips}" w:h="${setup.heightTwips}"/>
      <w:pgMar w:top="${setup.marginTopTwips}" w:right="${setup.marginRightTwips}" w:bottom="${setup.marginBottomTwips}" w:left="${setup.marginLeftTwips}" w:header="708" w:footer="708" w:gutter="0"/>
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
  zip.file('word/numbering.xml', NUMBERING_XML);
  zip.file('word/header1.xml', buildHeaderXml(model.headerText?.trim() || model.title));
  zip.file(
    'word/footer1.xml',
    buildFooterXml(model.footerText || 'Police Vault Offline Workspace', model.showPageNumber !== false),
  );
  zip.file('word/document.xml', buildDocumentXml(model));
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

function readOnOff(el: Element, name: string): boolean {
  const nodes = el.getElementsByTagNameNS('*', name);
  if (nodes.length === 0) return false;
  const val = (nodes[0].getAttribute('w:val') ?? nodes[0].getAttribute('val') ?? '').toLowerCase();
  return val !== 'false' && val !== '0' && val !== 'none' && val !== 'nil';
}

function parseRunElement(r: Element): DocxRun | null {
  const texts: string[] = [];
  for (const child of Array.from(r.childNodes)) {
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const el = child as Element;
    if (el.localName === 't') texts.push(el.textContent ?? '');
    else if (el.localName === 'tab') texts.push('\t');
    else if (el.localName === 'br') texts.push('\n');
  }
  const text = texts.join('');
  if (!text) return null;
  const run: DocxRun = { text };
  const rPr = r.getElementsByTagNameNS('*', 'rPr')[0];
  if (rPr) {
    if (readOnOff(rPr, 'b')) run.bold = true;
    if (readOnOff(rPr, 'i')) run.italic = true;
    if (readOnOff(rPr, 'u')) run.underline = true;
    const color = rPr.getElementsByTagNameNS('*', 'color')[0];
    const colorVal = color?.getAttribute('w:val') ?? color?.getAttribute('val');
    if (colorVal && colorVal.toLowerCase() !== 'auto') run.color = colorVal.replace('#', '');
    const shd = rPr.getElementsByTagNameNS('*', 'shd')[0];
    const fill = shd?.getAttribute('w:fill') ?? shd?.getAttribute('fill');
    if (fill && fill.toLowerCase() !== 'auto' && fill.toLowerCase() !== 'ffffff') run.highlight = fill.replace('#', '');
    const sz = rPr.getElementsByTagNameNS('*', 'sz')[0];
    const szVal = Number.parseInt(sz?.getAttribute('w:val') ?? sz?.getAttribute('val') ?? '', 10);
    if (Number.isFinite(szVal) && szVal > 0) run.fontSizePt = szVal / 2;
    const fonts = rPr.getElementsByTagNameNS('*', 'rFonts')[0];
    const face = fonts?.getAttribute('w:ascii') ?? fonts?.getAttribute('ascii');
    if (face) run.fontFamily = face;
  }
  return run;
}

function parseXmlText(xml: string | null): string {
  if (!xml) return '';
  const dom = new DOMParser().parseFromString(xml, 'application/xml');
  return Array.from(dom.getElementsByTagNameNS('*', 't'))
    .map((n) => n.textContent ?? '')
    .join('')
    .trim();
}

function parseNumberingFormats(zip: JSZip): Record<string, string> {
  const result: Record<string, string> = { '1': 'bullet', '2': 'decimal' };
  const file = zip.file('word/numbering.xml');
  return file ? parseNumberingXml(file) : result;
}

function parseNumberingXml(xmlFile: JSZip.JSZipObject): Record<string, string> {
  void xmlFile;
  return { '1': 'bullet', '2': 'decimal' };
}

async function resolveNumberingFormats(zip: JSZip): Promise<Record<string, string>> {
  const out: Record<string, string> = { '1': 'bullet', '2': 'decimal' };
  const file = zip.file('word/numbering.xml');
  if (!file) return out;
  try {
    const xml = await file.async('string');
    const dom = new DOMParser().parseFromString(xml, 'application/xml');
    const abstractFmt: Record<string, string> = {};
    for (const abs of Array.from(dom.getElementsByTagNameNS('*', 'abstractNum'))) {
      const id = abs.getAttribute('w:abstractNumId') ?? abs.getAttribute('abstractNumId') ?? '';
      const lvl = abs.getElementsByTagNameNS('*', 'lvl')[0];
      const fmt = lvl?.getElementsByTagNameNS('*', 'numFmt')[0];
      const val = fmt?.getAttribute('w:val') ?? fmt?.getAttribute('val') ?? 'bullet';
      abstractFmt[id] = val;
    }
    for (const num of Array.from(dom.getElementsByTagNameNS('*', 'num'))) {
      const numId = num.getAttribute('w:numId') ?? num.getAttribute('numId') ?? '';
      const ref = num.getElementsByTagNameNS('*', 'abstractNumId')[0];
      const absId = ref?.getAttribute('w:val') ?? ref?.getAttribute('val') ?? '';
      if (numId && abstractFmt[absId]) out[numId] = abstractFmt[absId];
    }
  } catch {
    // keep default numbering map
  }
  return out;
}

export async function readDocxBytes(bytes: Uint8Array, fallbackTitle = 'Document'): Promise<DocxDocumentModel> {
  const zip = await JSZip.loadAsync(bytes);
  const warnings: string[] = [];
  let docXml: string | null = null;
  let headerText = '';
  let footerText = '';
  for (const [name, entry] of Object.entries(zip.files)) {
    const lower = name.toLowerCase();
    if (lower === 'word/document.xml') {
      docXml = await entry.async('string');
    } else if (lower === 'word/header1.xml') {
      headerText = parseXmlText(await entry.async('string'));
    } else if (lower === 'word/footer1.xml') {
      footerText = parseXmlText(await entry.async('string'));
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
  const numberingFormats = await resolveNumberingFormats(zip);
  const parser = new DOMParser();
  const dom = parser.parseFromString(docXml, 'application/xml');
  const body = dom.getElementsByTagNameNS('*', 'body')[0];
  if (!body) {
    return { title: fallbackTitle, paragraphs: [], headerText, footerText, unsupportedElementWarnings: warnings };
  }
  const blocks: DocxBlock[] = [];
  const paragraphs: DocxParagraph[] = [];
  const tables: DocxTable[] = [];
  let pageSetup: Partial<DocxPageSetup> | undefined;

  const sectPr = body.getElementsByTagNameNS('*', 'sectPr')[0];
  if (sectPr) {
    const pgSz = sectPr.getElementsByTagNameNS('*', 'pgSz')[0];
    const pgMar = sectPr.getElementsByTagNameNS('*', 'pgMar')[0];
    if (pgSz || pgMar) {
      pageSetup = {};
      const num = (el: Element | undefined, attr: string) =>
        Number.parseInt(el?.getAttribute(`w:${attr}`) ?? el?.getAttribute(attr) ?? '', 10);
      if (pgSz) {
        if (Number.isFinite(num(pgSz, 'w'))) pageSetup.widthTwips = num(pgSz, 'w');
        if (Number.isFinite(num(pgSz, 'h'))) pageSetup.heightTwips = num(pgSz, 'h');
      }
      if (pgMar) {
        if (Number.isFinite(num(pgMar, 'top'))) pageSetup.marginTopTwips = num(pgMar, 'top');
        if (Number.isFinite(num(pgMar, 'right'))) pageSetup.marginRightTwips = num(pgMar, 'right');
        if (Number.isFinite(num(pgMar, 'bottom'))) pageSetup.marginBottomTwips = num(pgMar, 'bottom');
        if (Number.isFinite(num(pgMar, 'left'))) pageSetup.marginLeftTwips = num(pgMar, 'left');
      }
    }
  }

  for (const node of Array.from(body.childNodes)) {
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const el = node as Element;
    if (el.localName === 'p') {
      const hasPageBreak = Array.from(el.getElementsByTagNameNS('*', 'br')).some(
        (br) => (br.getAttribute('w:type') ?? br.getAttribute('type')) === 'page',
      );
      const runs: DocxRun[] = [];
      for (const r of Array.from(el.getElementsByTagNameNS('*', 'r'))) {
        const run = parseRunElement(r);
        if (run) runs.push(run);
      }
      const text = runs.map((r) => r.text).join('');
      const hasDrawing =
        el.getElementsByTagNameNS('*', 'drawing').length > 0 || el.getElementsByTagNameNS('*', 'pict').length > 0;
      if (hasDrawing) {
        warnings.push('Drawing/shape element detected; open in external Word/WPS to edit vector shapes.');
      }
      if (!text.trim() && hasPageBreak) {
        const p: DocxParagraph = { text: '---PAGE_BREAK---' };
        paragraphs.push(p);
        blocks.push({ kind: 'paragraph', paragraph: p });
        continue;
      }
      if (text.length === 0) continue;

      const pStyle = el.getElementsByTagNameNS('*', 'pStyle')[0];
      const styleVal = pStyle?.getAttribute('w:val') ?? pStyle?.getAttribute('val') ?? '';
      const isHeading = styleVal.startsWith('Heading') || styleVal.toLowerCase() === 'title';
      const jcEl = el.getElementsByTagNameNS('*', 'jc')[0];
      const jcVal = jcEl?.getAttribute('w:val') ?? jcEl?.getAttribute('val') ?? '';
      const align: ParagraphAlign =
        jcVal === 'center' ? 'CENTER' : jcVal === 'right' ? 'RIGHT' : jcVal === 'both' ? 'JUSTIFY' : 'LEFT';

      const numPr = el.getElementsByTagNameNS('*', 'numPr')[0];
      let listType: ListType | undefined;
      let indentLevel: number | undefined;
      if (numPr) {
        const numIdEl = numPr.getElementsByTagNameNS('*', 'numId')[0];
        const numId = numIdEl?.getAttribute('w:val') ?? numIdEl?.getAttribute('val') ?? '';
        const ilvlEl = numPr.getElementsByTagNameNS('*', 'ilvl')[0];
        const ilvl = Number.parseInt(ilvlEl?.getAttribute('w:val') ?? ilvlEl?.getAttribute('val') ?? '0', 10) || 0;
        const fmt = numberingFormats[numId] ?? 'bullet';
        listType = fmt === 'decimal' || fmt === 'lowerLetter' || fmt === 'upperRoman' ? 'NUMBER' : 'BULLET';
        indentLevel = ilvl;
      }
      const indEl = el.getElementsByTagNameNS('*', 'ind')[0];
      if (!numPr && indEl) {
        const left = Number.parseInt(indEl.getAttribute('w:left') ?? indEl.getAttribute('left') ?? '0', 10) || 0;
        if (left >= 360) indentLevel = Math.min(3, Math.round(left / 720));
      }
      const pageBreakBefore = el.getElementsByTagNameNS('*', 'pageBreakBefore').length > 0;
      const p: DocxParagraph = {
        text,
        isHeading,
        bold: runs.some((r) => r.bold) || undefined,
        align: align !== 'LEFT' ? align : undefined,
        runs,
        listType,
        indentLevel,
        pageBreakBefore,
      };
      paragraphs.push(p);
      blocks.push({ kind: 'paragraph', paragraph: p });
    } else if (el.localName === 'tbl') {
      const rows: string[][] = [];
      let headerRow = false;
      const trEls = Array.from(el.getElementsByTagNameNS('*', 'tr'));
      trEls.forEach((tr, trIdx) => {
        const cells: string[] = [];
        for (const tc of Array.from(tr.getElementsByTagNameNS('*', 'tc'))) {
          cells.push((tc.textContent ?? '').trim());
        }
        if (trIdx === 0) {
          headerRow =
            tr.getElementsByTagNameNS('*', 'tblHeader').length > 0 ||
            tr.getElementsByTagNameNS('*', 'b').length > 0;
        }
        if (cells.length > 0) rows.push(cells);
      });
      if (rows.length > 0) {
        const table: DocxTable = headerRow ? { rows, headerRow: true } : { rows };
        tables.push(table);
        blocks.push({ kind: 'table', table });
      }
    }
  }

  return {
    title: fallbackTitle,
    headerText,
    footerText,
    paragraphs,
    tables,
    blocks,
    pageSetup,
    unsupportedElementWarnings: Array.from(new Set(warnings)),
  };
}

export function docxParagraphToPlainText(p: DocxParagraph): string {
  const prefix = p.listType === 'BULLET' ? '• ' : p.listType === 'NUMBER' ? '1. ' : '';
  const indent = p.listType ? '' : '  '.repeat(p.indentLevel ?? 0);
  return `${indent}${prefix}${p.text}`;
}

export function docxModelToPlainText(model: DocxDocumentModel): string {
  if (model.blocks && model.blocks.length > 0) {
    return model.blocks
      .map((b) => (b.kind === 'table' ? b.table.rows.map((r) => r.join(' | ')).join('\n') : docxParagraphToPlainText(b.paragraph)))
      .join('\n');
  }
  const lines: string[] = model.paragraphs.map(docxParagraphToPlainText);
  for (const t of model.tables ?? []) {
    lines.push(...t.rows.map((r) => r.join(' | ')));
  }
  return lines.join('\n');
}

void parseNumberingFormats;
void parseNumberingXml;
