export function cleanText(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

export function truncate(input: string, limit: number): string {
  if (input.length <= limit) return input;
  return `${input.slice(0, limit - 3)}...`;
}

export const VAGUE_PATTERNS: RegExp[] = [
  /\bmaybe\b/i, /\bkind of\b/i, /\bprobably\b/i, /\bwe think\b/i,
  /\bsoon\b/i, /\betc\b/i, /\blater\b/i, /\bpossibly\b/i,
  /\bsomewhat\b/i, /\bsometime\b/i, /\bsignificant\b/i,
  /\bsubstantial\b/i, /\bi believe\b/i, /\bhopefully\b/i,
  /\bin the future\b/i, /\bgoing forward\b/i, /\baround\b/i,
  /\ba lot\b/i, /\bpretty much\b/i, /\bsort of\b/i
];

export function containsQuantSignal(input: string): boolean {
  return /(\$\d|\d+%|\d+\s?(months?|weeks?|days?|quarters?|years?))/i.test(input);
}

export function countKeywordHits(input: string, keywords: string[]): number {
  const lower = input.toLowerCase();
  return keywords.reduce((acc, keyword) => {
    return lower.includes(keyword.toLowerCase()) ? acc + 1 : acc;
  }, 0);
}

export function safeAverage(values: number[]): number {
  if (values.length === 0) return 0;
  const total = values.reduce((acc, value) => acc + value, 0);
  return total / values.length;
}

// ---------------------------------------------------------------------------
// File extraction helpers
// ---------------------------------------------------------------------------

/** Maximum file size in bytes (10MB) */
const MAX_FILE_SIZE = 10 * 1024 * 1024;

/** Maximum extracted text size in bytes (500KB) */
const MAX_TEXT_SIZE = 500 * 1024;

/**
 * Detect file type from buffer magic bytes.
 * PDF: starts with %PDF (0x25504446)
 * DOCX: starts with PK (0x504B) -- ZIP container
 * Otherwise: check if valid UTF-8 text -> txt, else unknown
 */
export function detectFileType(buffer: Buffer): "pdf" | "docx" | "txt" | "unknown" {
  if (buffer.length < 4) {
    // Too small to be PDF or DOCX, try as text
    return isValidUtf8Text(buffer) ? "txt" : "unknown";
  }

  // PDF: %PDF magic bytes
  if (buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46) {
    return "pdf";
  }

  // DOCX/ZIP: PK magic bytes (0x504B0304)
  if (buffer[0] === 0x50 && buffer[1] === 0x4b) {
    return "docx";
  }

  // Check if it looks like UTF-8 text
  if (isValidUtf8Text(buffer)) {
    return "txt";
  }

  return "unknown";
}

/**
 * Check if a buffer appears to be valid UTF-8 text content.
 * Samples first 1024 bytes and checks for non-printable/non-text bytes.
 */
function isValidUtf8Text(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, 1024);
  const text = sample.toString("utf-8");

  // Count characters that are clearly not text
  let nonTextCount = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    // Allow printable ASCII, common whitespace, and extended Unicode
    if (code < 32 && code !== 9 && code !== 10 && code !== 13) {
      nonTextCount++;
    }
  }

  return nonTextCount / text.length < 0.05;
}

/**
 * Extract text from a PDF buffer using pdf-parse.
 * Validates magic bytes and enforces 10MB size limit.
 */
export async function extractTextFromPdf(buffer: Buffer): Promise<string> {
  if (buffer.length > MAX_FILE_SIZE) {
    throw new Error("File exceeds 10MB size limit");
  }

  if (!(buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46)) {
    throw new Error("Invalid PDF: missing %PDF magic bytes");
  }

  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  const result = await parser.getText();
  await parser.destroy();
  return sanitizeExtractedText(result.text);
}

/**
 * Extract text from a DOCX buffer using mammoth.
 * Validates PK magic bytes and enforces 10MB size limit.
 */
export async function extractTextFromDocx(buffer: Buffer): Promise<string> {
  if (buffer.length > MAX_FILE_SIZE) {
    throw new Error("File exceeds 10MB size limit");
  }

  if (!(buffer[0] === 0x50 && buffer[1] === 0x4b)) {
    throw new Error("Invalid DOCX: missing PK magic bytes");
  }

  const mammoth = await import("mammoth");
  const result = await mammoth.extractRawText({ buffer });
  return sanitizeExtractedText(result.value);
}

/**
 * Extract text from a TXT buffer (UTF-8 decoding).
 * Enforces 10MB size limit.
 */
export async function extractTextFromTxt(buffer: Buffer): Promise<string> {
  if (buffer.length > MAX_FILE_SIZE) {
    throw new Error("File exceeds 10MB size limit");
  }

  return sanitizeExtractedText(buffer.toString("utf-8"));
}

/**
 * Sanitize extracted text: strip null bytes, limit to 500KB.
 */
export function sanitizeExtractedText(text: string): string {
  // Strip null bytes
  const cleaned = text.replace(/\0/g, "");
  // Cap at 500KB
  if (cleaned.length > MAX_TEXT_SIZE) {
    return cleaned.slice(0, MAX_TEXT_SIZE);
  }
  return cleaned;
}
