export interface RenderedPdfPage {
  pageNo: number;
  dataUrl: string;
  width: number;
  height: number;
}

type PdfJsModule = typeof import('pdfjs-dist');

let pdfjsPromise: Promise<PdfJsModule> | null = null;

async function loadPdfjs(): Promise<PdfJsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist').then((pdfjs) => {
      // Let pdf.js own and dispose one worker per document. Sharing a single
      // workerPort breaks after the first document is destroyed.
      pdfjs.GlobalWorkerOptions.workerPort = null;
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/build/pdf.worker.min.mjs',
        import.meta.url,
      ).toString();
      return pdfjs;
    });
  }
  return pdfjsPromise;
}

export async function getPdfPageCountWithRenderer(bytes: Uint8Array): Promise<number> {
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
  const count = doc.numPages;
  void doc.destroy();
  return count;
}

/**
 * Renders PDF pages to JPEG data URLs using the offline PDF.js engine.
 * Used for the PDF viewer, scanner import and OCR of imported PDFs.
 */
export async function renderPdfToImages(
  bytes: Uint8Array,
  options: { maxPages?: number; scale?: number; quality?: number } = {},
): Promise<RenderedPdfPage[]> {
  const { maxPages = 20, scale = 1.35, quality = 0.82 } = options;
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
  const total = Math.min(doc.numPages, maxPages);
  const pages: RenderedPdfPage[] = [];
  for (let pageNo = 1; pageNo <= total; pageNo++) {
    const page = await doc.getPage(pageNo);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable for PDF rendering.');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({
      // pdf.js accepts canvasContext for compatibility across v4/v5 builds.
      canvasContext: ctx,
      viewport,
    } as Parameters<typeof page.render>[0]).promise;
    pages.push({
      pageNo,
      dataUrl: canvas.toDataURL('image/jpeg', quality),
      width: canvas.width,
      height: canvas.height,
    });
    page.cleanup();
  }
  void doc.destroy();
  return pages;
}

/**
 * Extracts embedded text from a PDF. Scanned/image-only PDFs return empty text
 * for pages with no text layer (those pages can be sent to OCR).
 */
export async function extractPdfText(bytes: Uint8Array): Promise<{ pageCount: number; text: string; textByPage: string[] }> {
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
  const textByPage: string[] = [];
  for (let pageNo = 1; pageNo <= doc.numPages; pageNo++) {
    const page = await doc.getPage(pageNo);
    const content = await page.getTextContent();
    let out = '';
    for (const item of content.items as Array<{ str?: string; hasEOL?: boolean }>) {
      if (typeof item.str !== 'string') continue;
      out += item.str;
      if (item.hasEOL) out += '\n';
    }
    textByPage.push(out.replace(/[ \t]+\n/g, '\n').trim());
    page.cleanup();
  }
  const pageCount = doc.numPages;
  void doc.destroy();
  const text = textByPage
    .map((t, idx) => (textByPage.length > 1 ? `--- Page ${idx + 1} ---\n${t}` : t))
    .join('\n\n')
    .trim();
  return { pageCount, text, textByPage };
}
