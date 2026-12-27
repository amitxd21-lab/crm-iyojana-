import type { ParsedWorkbookResult, ParsedWorksheet } from './excelImport.ts';

export interface PdfTextSpan {
  str: string;
  x: number;
  y: number;
  width: number;
}

const HEADER_KEYWORDS = [
  'name',
  'client',
  'lead',
  'user',
  'phone',
  'mobile',
  'contact',
  'email',
  'e-mail',
  'pan',
  'dob',
  'birth',
  'city',
  'location',
  'aum',
  'invested',
  'segment',
  'source',
  'notes',
  'remarks',
];

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
const PAN_RE = /\b[A-Z]{5}\d{4}[A-Z]\b/;
const PHONE_RE = /(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b|\b\d{10}\b/;
const DATE_RE = /\b\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}\b|\b\d{4}[/\-.]\d{1,2}[/\-.]\d{1,2}\b/;

/**
 * Group positioned PDF text spans into horizontal visual lines, splitting columns on large x-gaps.
 */
export function groupPdfSpansIntoLines(spans: PdfTextSpan[]): string[][] {
  const cleaned = spans
    .map((s) => ({ ...s, str: s.str.replace(/\s+/g, ' ').trim() }))
    .filter((s) => s.str.length > 0);
  if (cleaned.length === 0) return [];

  // Sort top-to-bottom (higher y first in PDF coordinate space), then left-to-right
  cleaned.sort((a, b) => {
    if (Math.abs(a.y - b.y) > 4.5) return b.y - a.y;
    return a.x - b.x;
  });

  const rows: PdfTextSpan[][] = [];
  for (const span of cleaned) {
    const lastRow = rows[rows.length - 1];
    if (lastRow && Math.abs(lastRow[0].y - span.y) <= 4.5) {
      lastRow.push(span);
    } else {
      rows.push([span]);
    }
  }

  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    const cells: string[] = [];
    let current = row[0].str;
    let prevEnd = row[0].x + (row[0].width || row[0].str.length * 4.5);

    for (let i = 1; i < row.length; i += 1) {
      const span = row[i];
      const gap = span.x - prevEnd;
      if (gap >= 10) {
        cells.push(current.trim());
        current = span.str;
      } else {
        current = `${current} ${span.str}`;
      }
      prevEnd = span.x + (span.width || span.str.length * 4.5);
    }
    cells.push(current.trim());
    return cells.filter((c) => c.length > 0);
  });
}

function splitInlineDelimiters(cells: string[]): string[] {
  if (cells.length === 1) {
    const line = cells[0];
    if (line.includes('|')) {
      return line.split('|').map((c) => c.trim()).filter(Boolean);
    }
    if (line.includes('\t')) {
      return line.split('\t').map((c) => c.trim()).filter(Boolean);
    }
    if (/\s{2,}/.test(line)) {
      return line.split(/\s{2,}/).map((c) => c.trim()).filter(Boolean);
    }
  }
  return cells;
}

function scoreHeaderRow(cells: string[]): number {
  let score = 0;
  for (const cell of cells) {
    const lower = cell.toLowerCase();
    if (HEADER_KEYWORDS.some((kw) => lower.includes(kw))) {
      score += 1;
    }
  }
  return score;
}

function isSkippableNoiseLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (/^page\s+\d+(\s+of\s+\d+)?$/i.test(trimmed)) return true;
  if (/^[-_=*]{3,}$/.test(trimmed)) return true;
  return false;
}

function extractRecordFromFreeformLine(line: string): Record<string, string> | null {
  let working = line.trim().replace(/^\d+[.)]\s*/, '');
  if (!working || working.length < 3) return null;

  const emailMatch = working.match(EMAIL_RE);
  const email = emailMatch ? emailMatch[0] : '';
  if (email) working = working.replace(email, ' ');

  const panMatch = working.match(PAN_RE);
  const pan = panMatch ? panMatch[0] : '';
  if (pan) working = working.replace(pan, ' ');

  const dateMatch = working.match(DATE_RE);
  const dob = dateMatch ? dateMatch[0] : '';
  if (dob) working = working.replace(dob, ' ');

  const phoneMatch = working.match(PHONE_RE);
  const phone = phoneMatch ? phoneMatch[0].replace(/[\s-]/g, '') : '';
  if (phoneMatch) working = working.replace(phoneMatch[0], ' ');

  // Clean leftover separators
  const segments = working
    .split(/[|,;]+/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length > 0);

  const name = segments[0] || '';
  if (!name || name.length < 2) return null;
  // Require at least a contact signal or reasonable text name when extracting freeform
  if (!phone && !email && !pan && !dob && segments.length < 2) return null;

  const extra = segments.slice(1).join(' · ');
  return {
    'Full Name': name,
    'Phone Number': phone,
    'Email': email,
    'PAN': pan,
    'Date of Birth': dob,
    'Notes': extra,
  };
}

/**
 * Pure converter turning extracted PDF lines into a ParsedWorkbookResult compatible with ExcelImportModal.
 * Supports both tabular PDFs (with detected headers) and semi-structured directory lines.
 */
export function parsePdfLinesToWorkbook(
  fileName: string,
  allPagesLines: string[][][]
): ParsedWorkbookResult {
  const flatLines: string[][] = [];
  for (const pageLines of allPagesLines) {
    for (const rawCells of pageLines) {
      const cells = splitInlineDelimiters(rawCells).filter((c) => c.trim().length > 0);
      if (cells.length === 0) continue;
      if (cells.length === 1 && isSkippableNoiseLine(cells[0])) continue;
      flatLines.push(cells);
    }
  }

  if (flatLines.length === 0) {
    throw new Error(
      'No selectable text found in this PDF. If this is a scanned image PDF, please upload an Excel/CSV file or a text-based PDF.'
    );
  }

  // Look for the best header row in the first 12 lines
  let bestHeaderIdx = -1;
  let bestScore = 0;
  const searchLimit = Math.min(flatLines.length, 12);
  for (let i = 0; i < searchLimit; i += 1) {
    if (flatLines[i].length < 2) continue;
    const score = scoreHeaderRow(flatLines[i]);
    if (score >= 2 && score > bestScore) {
      bestScore = score;
      bestHeaderIdx = i;
    }
  }

  let worksheet: ParsedWorksheet;

  if (bestHeaderIdx >= 0) {
    const rawHeaders = flatLines[bestHeaderIdx];
    const headerCounts = new Map<string, number>();
    const headers = rawHeaders.map((h, idx) => {
      const base = h.trim() || `Column ${idx + 1}`;
      const seen = headerCounts.get(base) || 0;
      headerCounts.set(base, seen + 1);
      return seen > 0 ? `${base} ${seen + 1}` : base;
    });

    const headerSig = headers.join('|').toLowerCase();
    const rows: Record<string, string>[] = [];

    for (let i = bestHeaderIdx + 1; i < flatLines.length; i += 1) {
      const cells = flatLines[i];
      // Skip repeated page headers
      if (cells.join('|').toLowerCase() === headerSig) continue;
      if (cells.length === 1 && isSkippableNoiseLine(cells[0])) continue;

      const rowObj: Record<string, string> = {};
      let nonEmpty = 0;
      for (let c = 0; c < headers.length; c += 1) {
        const val = (cells[c] ?? '').trim();
        rowObj[headers[c]] = val;
        if (val) nonEmpty += 1;
      }
      if (cells.length > headers.length) {
        const overflow = cells.slice(headers.length).join(' ').trim();
        const lastKey = headers[headers.length - 1];
        rowObj[lastKey] = [rowObj[lastKey], overflow].filter(Boolean).join(' ');
      }
      if (nonEmpty > 0) {
        rows.push(rowObj);
      }
    }

    worksheet = {
      name: 'PDF Extracted Table',
      headers,
      rows,
      headerRowIndex: bestHeaderIdx,
      skippedTitleBanner: bestHeaderIdx > 0 ? flatLines[0].join(' ') : undefined,
    };
  } else {
    // Fallback: smart free-form extraction for client/lead directory PDFs without standard header row
    const extracted: Record<string, string>[] = [];
    for (const cells of flatLines) {
      const joined = cells.join(' | ');
      const rec = extractRecordFromFreeformLine(joined);
      if (rec) extracted.push(rec);
    }

    if (extracted.length === 0) {
      throw new Error(
        'Could not detect client or lead rows in this PDF. Please ensure it contains selectable text rows with names, phone numbers, or emails (or upload Excel/CSV).'
      );
    }

    worksheet = {
      name: 'PDF Directory Extract',
      headers: ['Full Name', 'Phone Number', 'Email', 'PAN', 'Date of Birth', 'Notes'],
      rows: extracted,
      headerRowIndex: 0,
    };
  }

  return {
    fileName,
    sheets: [worksheet],
  };
}

/**
 * Browser-side PDF parser powered by pdfjs-dist.
 * Extracts text rows from text-based PDFs and converts them into ParsedWorkbookResult.
 */
export async function parsePdfArrayBuffer(
  fileName: string,
  data: ArrayBuffer | Uint8Array
): Promise<ParsedWorkbookResult> {
  const pdfjs = await import('pdfjs-dist');
  const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  if (pdfjs.GlobalWorkerOptions && workerModule?.default) {
    pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default;
  }

  const uint8 = data instanceof Uint8Array ? data : new Uint8Array(data);
  const loadingTask = pdfjs.getDocument({ data: uint8 });
  const pdfDoc = await loadingTask.promise;

  const allPagesLines: string[][][] = [];
  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum += 1) {
    const page = await pdfDoc.getPage(pageNum);
    const content = await page.getTextContent();
    const spans: PdfTextSpan[] = [];

    for (const item of content.items as Array<{
      str?: string;
      transform?: number[];
      width?: number;
    }>) {
      if (typeof item.str !== 'string' || !item.str.trim()) continue;
      const t = item.transform || [1, 0, 0, 1, 0, 0];
      spans.push({
        str: item.str,
        x: Number(t[4]) || 0,
        y: Number(t[5]) || 0,
        width: Number(item.width) || 0,
      });
    }

    allPagesLines.push(groupPdfSpansIntoLines(spans));
  }

  return parsePdfLinesToWorkbook(fileName, allPagesLines);
}
