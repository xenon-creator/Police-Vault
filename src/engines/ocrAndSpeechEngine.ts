import Tesseract from 'tesseract.js';

export type OcrLanguageMode = 'AUTO' | 'ENGLISH' | 'HINDI' | 'MARATHI';

export const OCR_LANGUAGE_OPTIONS: Array<{ mode: OcrLanguageMode; label: string }> = [
  { mode: 'AUTO', label: 'Auto (EN + HI/MR)' },
  { mode: 'ENGLISH', label: 'English (Latin)' },
  { mode: 'HINDI', label: 'Hindi (Devanagari)' },
  { mode: 'MARATHI', label: 'Marathi (Devanagari)' },
];

export interface WordConfidence {
  word: string;
  confidence: number;
}

export interface OcrPageOutput {
  rawText: string;
  avgConfidence: number;
  wordConfidences: WordConfidence[];
  wordConfidenceJson: string;
  engineUsed: string;
  scriptStyle?: 'PRINTED_LIKELY' | 'HANDWRITTEN_EXPERIMENTAL';
}

export function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = dataUrl;
  });
}

export async function rotateDataUrl90(dataUrl: string): Promise<string> {
  const img = await loadImageFromDataUrl(dataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.height;
  canvas.height = img.width;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(img, -img.width / 2, -img.height / 2);
  return canvas.toDataURL('image/jpeg', 0.92);
}

export async function cropMarginsDataUrl(dataUrl: string, marginPct = 0.06): Promise<string> {
  const img = await loadImageFromDataUrl(dataUrl);
  const mx = Math.round(img.width * marginPct);
  const my = Math.round(img.height * marginPct);
  const w = Math.max(40, img.width - mx * 2);
  const h = Math.max(40, img.height - my * 2);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, mx, my, w, h, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', 0.92);
}

/**
 * Detects the document boundary against the page background and crops to it.
 * Falls back to a 6% border trim when a clear edge cannot be found.
 */
export async function autoCropDocumentDataUrl(dataUrl: string): Promise<string> {
  const img = await loadImageFromDataUrl(dataUrl);
  const workW = Math.min(img.width, 700);
  const ratio = img.width / workW;
  const workH = Math.max(1, Math.round(img.height / ratio));
  const probe = document.createElement('canvas');
  probe.width = workW;
  probe.height = workH;
  const pctx = probe.getContext('2d', { willReadFrequently: true })!;
  pctx.drawImage(img, 0, 0, workW, workH);
  const data = pctx.getImageData(0, 0, workW, workH).data;

  // Estimate background from the four corners.
  const cornerSamples: number[] = [];
  const sampleCorner = (sx: number, sy: number) => {
    for (let dy = 0; dy < 8; dy++) {
      for (let dx = 0; dx < 8; dx++) {
        const x = Math.max(0, Math.min(workW - 1, sx + dx));
        const y = Math.max(0, Math.min(workH - 1, sy + dy));
        const i = (y * workW + x) * 4;
        cornerSamples.push(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
      }
    }
  };
  sampleCorner(0, 0);
  sampleCorner(workW - 8, 0);
  sampleCorner(0, workH - 8);
  sampleCorner(workW - 8, workH - 8);
  cornerSamples.sort((a, b) => a - b);
  const bgLum = cornerSamples[Math.floor(cornerSamples.length * 0.5)] ?? 255;
  const threshold = 38;

  let minX = workW;
  let minY = workH;
  let maxX = -1;
  let maxY = -1;
  const colCounts = new Array<number>(workW).fill(0);
  const rowCounts = new Array<number>(workH).fill(0);
  for (let y = 0; y < workH; y++) {
    for (let x = 0; x < workW; x++) {
      const i = (y * workW + x) * 4;
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (Math.abs(lum - bgLum) > threshold) {
        colCounts[x] += 1;
        rowCounts[y] += 1;
      }
    }
  }
  const minColInk = Math.max(2, Math.floor(workH * 0.004));
  const minRowInk = Math.max(2, Math.floor(workW * 0.004));
  for (let x = 0; x < workW; x++) {
    if (colCounts[x] >= minColInk) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
    }
  }
  for (let y = 0; y < workH; y++) {
    if (rowCounts[y] >= minRowInk) {
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }

  if (maxX <= minX || maxY <= minY) {
    return cropMarginsDataUrl(dataUrl, 0.06);
  }
  const padX = Math.round((maxX - minX) * 0.02);
  const padY = Math.round((maxY - minY) * 0.02);
  const left = Math.max(0, minX - padX) * ratio;
  const top = Math.max(0, minY - padY) * ratio;
  const right = Math.min(workW - 1, maxX + padX) * ratio;
  const bottom = Math.min(workH - 1, maxY + padY) * ratio;
  const w = Math.max(40, Math.round(right - left));
  const h = Math.max(40, Math.round(bottom - top));
  if (w > img.width * 0.98 && h > img.height * 0.98) {
    return cropMarginsDataUrl(dataUrl, 0.06);
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, left, top, w, h, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', 0.92);
}

/**
 * Estimates small skew angles from a downscaled binarized copy using horizontal
 * projection profile variance. Returns an angle in degrees (positive = rotate CW).
 */
export function estimateSkewAngleDegrees(data: Uint8ClampedArray, width: number, height: number): number {
  const dark: number[] = [];
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    dark.push(lum < 140 ? 1 : 0);
  }
  const score = (angleDeg: number): number => {
    const rad = (angleDeg * Math.PI) / 180;
    const tan = Math.tan(rad);
    const rowSums = new Float64Array(height);
    const cx = width / 2;
    const cy = height / 2;
    for (let y = 0; y < height; y++) {
      let sum = 0;
      for (let x = 0; x < width; x++) {
        if (!dark[y * width + x]) continue;
        const ry = Math.round(y + (x - cx) * tan - (cy - cy));
        if (ry >= 0 && ry < height) sum += 1;
      }
      rowSums[y] = sum;
    }
    let mean = 0;
    for (let y = 0; y < height; y++) mean += rowSums[y];
    mean /= height;
    let variance = 0;
    for (let y = 0; y < height; y++) variance += (rowSums[y] - mean) ** 2;
    return variance;
  };
  let bestAngle = 0;
  let bestScore = -1;
  for (let a = -8; a <= 8; a += 1) {
    const s = score(a);
    if (s > bestScore) {
      bestScore = s;
      bestAngle = a;
    }
  }
  return bestAngle;
}

export async function denoiseAndDeskewDataUrl(dataUrl: string, deskewDeg = 0): Promise<string> {
  const img = await loadImageFromDataUrl(dataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  let angle = deskewDeg;
  if (!angle) {
    // Estimate skew on a downscaled probe, then rotate the full-resolution page.
    const probeW = Math.min(img.width, 360);
    const probeH = Math.max(1, Math.round((img.height / img.width) * probeW));
    const probe = document.createElement('canvas');
    probe.width = probeW;
    probe.height = probeH;
    const pctx = probe.getContext('2d', { willReadFrequently: true })!;
    pctx.fillStyle = '#FFFFFF';
    pctx.fillRect(0, 0, probeW, probeH);
    pctx.drawImage(img, 0, 0, probeW, probeH);
    const estimated = estimateSkewAngleDegrees(
      pctx.getImageData(0, 0, probeW, probeH).data,
      probeW,
      probeH,
    );
    if (Math.abs(estimated) >= 1) angle = -estimated;
  }

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.drawImage(img, -img.width / 2, -img.height / 2);
  ctx.restore();

  // Gentle shadow suppression + noise floor clamping
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const clean = lum > 195 ? 255 : lum < 55 ? Math.max(0, lum - 15) : lum;
    d[i] = clean;
    d[i + 1] = clean;
    d[i + 2] = clean;
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/jpeg', 0.92);
}

export async function enhanceDocumentContrastDataUrl(dataUrl: string): Promise<string> {
  const img = await loadImageFromDataUrl(dataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;
  const contrast = 1.45;
  const brightness = -18;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const v = Math.min(255, Math.max(0, (lum - 128) * contrast + 128 + brightness));
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/jpeg', 0.92);
}

export function createSyntheticScanDataUrl(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 1200;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, 900, 1200);
  ctx.fillStyle = '#111827';
  ctx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('SYNTHETIC TEST SCAN (RULE R12)', 60, 120);
  ctx.font = '28px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Case Ref: SYN-CR-2026-041', 60, 200);
  ctx.fillText('Station: Synthetic Training Unit', 60, 260);
  ctx.fillText('Date: 2026-12-18', 60, 320);
  ctx.fillText('Sample Note: Offline OCR verification page.', 60, 400);
  ctx.fillText('Devanagari Sample: पोलीस ठाणे अहवाल मसुदा.', 60, 470);
  return canvas.toDataURL('image/jpeg', 0.92);
}

export function createStampedDerivativeDataUrl(params: {
  originalDataUrl: string;
  captureId: string;
  tsDisplay: string;
  lat: number | null;
  lon: number | null;
  accuracyM: number | null;
  locationSource: string;
  origSha: string;
}): Promise<string> {
  return loadImageFromDataUrl(params.originalDataUrl).then((img) => {
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const barH = Math.max(96, Math.round(canvas.height * 0.14));
    ctx.fillStyle = 'rgba(9, 11, 15, 0.82)';
    ctx.fillRect(0, canvas.height - barH, canvas.width, barH);

    const primarySize = Math.max(18, Math.round(barH * 0.23));
    const subSize = Math.max(15, Math.round(barH * 0.19));
    ctx.fillStyle = '#C8A45D';
    ctx.font = `600 ${primarySize}px "JetBrains Mono", monospace`;
    const baseY = canvas.height - barH + primarySize + 10;
    ctx.fillText(`DERIVATIVE STAMP | ${params.captureId} | ${params.tsDisplay}`, 18, baseY);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `${subSize}px "JetBrains Mono", monospace`;
    const locText =
      params.lat !== null && params.lon !== null
        ? `GPS: ${params.lat.toFixed(5)}, ${params.lon.toFixed(5)} (±${params.accuracyM !== null ? Math.round(params.accuracyM) : '?'}m | ${params.locationSource})`
        : `GPS: UNAVAILABLE (${params.locationSource})`;
    ctx.fillText(locText, 18, baseY + subSize + 8);
    ctx.fillText(`Parent Original SHA-256: ${params.origSha.slice(0, 24)}…`, 18, baseY + subSize * 2 + 16);

    return canvas.toDataURL('image/jpeg', 0.9);
  });
}

export function createSyntheticSceneDataUrl(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 640;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1E242E';
  ctx.fillRect(0, 0, 960, 640);
  ctx.strokeStyle = '#343B47';
  ctx.lineWidth = 2;
  for (let x = 40; x < 960; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 640);
    ctx.stroke();
  }
  ctx.fillStyle = '#C8A45D';
  ctx.font = 'bold 30px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('SYNTHETIC EVIDENCE TEST PHOTO (R12)', 40, 120);
  ctx.fillStyle = '#E6EAF0';
  ctx.font = '24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Marker #1 · Reference Scale Card · Original Untouched', 40, 185);
  return canvas.toDataURL('image/jpeg', 0.92);
}

export async function dataUrlToBytes(dataUrl: string): Promise<Uint8Array> {
  const res = await fetch(dataUrl);
  const ab = await res.arrayBuffer();
  return new Uint8Array(ab);
}

export function bytesToDataUrl(bytes: Uint8Array, mime = 'image/jpeg'): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(bin)}`;
}

export async function runOcrOnDataUrl(
  dataUrl: string,
  mode: OcrLanguageMode,
): Promise<OcrPageOutput> {
  const lang =
    mode === 'ENGLISH' ? 'eng' : mode === 'HINDI' ? 'hin' : mode === 'MARATHI' ? 'mar' : 'eng+hin';
  try {
    const result = await Tesseract.recognize(dataUrl, lang);
    const words: WordConfidence[] = (result.data.words ?? []).map((w) => ({
      word: w.text,
      confidence: typeof w.confidence === 'number' ? w.confidence / 100 : -1,
    }));
    const valid = words.filter((w) => w.confidence >= 0);
    const avg = valid.length > 0 ? valid.reduce((a, b) => a + b.confidence, 0) / valid.length : -1;
    const scriptStyle: OcrPageOutput['scriptStyle'] =
      avg >= 0 && avg < 0.58 ? 'HANDWRITTEN_EXPERIMENTAL' : 'PRINTED_LIKELY';
    return {
      rawText: (result.data.text ?? '').trim(),
      avgConfidence: avg,
      wordConfidences: words,
      wordConfidenceJson: JSON.stringify(words),
      engineUsed: `Tesseract.js (${lang})`,
      scriptStyle,
    };
  } catch (err) {
    return {
      rawText: '',
      avgConfidence: -1,
      wordConfidences: [],
      wordConfidenceJson: '[]',
      engineUsed: `OCR unavailable (${err instanceof Error ? err.message : 'offline language pack missing'})`,
      scriptStyle: 'PRINTED_LIKELY',
    };
  }
}

export interface TtsLanguageStatus {
  code: 'en' | 'hi' | 'mr';
  label: string;
  available: boolean;
  detail: string;
}

export function getTtsLanguageStatuses(): TtsLanguageStatus[] {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
  const voices = synth ? synth.getVoices() : [];
  const check = (prefix: string) =>
    voices.some((v) => v.lang.toLowerCase().startsWith(prefix.toLowerCase()));
  return [
    {
      code: 'en',
      label: 'English (India / Global)',
      available: Boolean(synth) && (voices.length === 0 || check('en')),
      detail: synth ? 'Browser SpeechSynthesis ready' : 'SpeechSynthesis unsupported',
    },
    {
      code: 'hi',
      label: 'Hindi (हिन्दी)',
      available: Boolean(synth) && check('hi'),
      detail: check('hi') ? 'Hindi voice available in browser' : 'Install OS Hindi voice pack for hi-IN',
    },
    {
      code: 'mr',
      label: 'Marathi (मराठी)',
      available: Boolean(synth) && check('mr'),
      detail: check('mr') ? 'Marathi voice available in browser' : 'Install OS Marathi voice pack for mr-IN',
    },
  ];
}

export function isSpeechRecognitionAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}
