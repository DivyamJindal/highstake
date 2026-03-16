import { describe, expect, it, vi } from "vitest";
import {
  detectFileType,
  extractTextFromPdf,
  extractTextFromDocx,
  extractTextFromTxt,
  sanitizeExtractedText
} from "@/lib/utils/text";

// ---------------------------------------------------------------------------
// Mock pdf-parse and mammoth to avoid needing real files
// ---------------------------------------------------------------------------

vi.mock("pdf-parse", () => ({
  PDFParse: vi.fn().mockImplementation(() => ({
    getText: () => Promise.resolve({ text: "Extracted PDF content for testing purposes." }),
    destroy: () => Promise.resolve()
  }))
}));

vi.mock("mammoth", () => ({
  extractRawText: vi.fn().mockImplementation(() => {
    return Promise.resolve({
      value: "Extracted DOCX content for testing purposes.",
      messages: []
    });
  })
}));

// ---------------------------------------------------------------------------
// detectFileType
// ---------------------------------------------------------------------------

describe("detectFileType", () => {
  it("detects PDF from %PDF magic bytes", () => {
    const pdfBuffer = Buffer.from("%PDF-1.4 some pdf content here", "utf-8");
    expect(detectFileType(pdfBuffer)).toBe("pdf");
  });

  it("detects DOCX from PK magic bytes", () => {
    const docxBuffer = Buffer.alloc(100);
    docxBuffer[0] = 0x50; // P
    docxBuffer[1] = 0x4b; // K
    docxBuffer[2] = 0x03;
    docxBuffer[3] = 0x04;
    expect(detectFileType(docxBuffer)).toBe("docx");
  });

  it("detects TXT from valid UTF-8 text", () => {
    const txtBuffer = Buffer.from("Hello, this is a plain text file with normal content.", "utf-8");
    expect(detectFileType(txtBuffer)).toBe("txt");
  });

  it("returns unknown for binary data that is not PDF or DOCX", () => {
    // Create a buffer with lots of non-printable bytes
    const binaryBuffer = Buffer.alloc(100);
    for (let i = 0; i < 100; i++) {
      binaryBuffer[i] = i % 8; // Low control chars
    }
    expect(detectFileType(binaryBuffer)).toBe("unknown");
  });

  it("handles very small buffers", () => {
    const tiny = Buffer.from("Hi", "utf-8");
    expect(detectFileType(tiny)).toBe("txt");
  });

  it("handles empty buffer as unknown", () => {
    const empty = Buffer.alloc(0);
    // Empty buffer is not useful content of any type
    expect(detectFileType(empty)).toBe("unknown");
  });
});

// ---------------------------------------------------------------------------
// extractTextFromPdf
// ---------------------------------------------------------------------------

describe("extractTextFromPdf", () => {
  it("extracts text from a valid PDF buffer", async () => {
    const pdfBuffer = Buffer.from("%PDF-1.4 content", "utf-8");
    const text = await extractTextFromPdf(pdfBuffer);
    expect(text).toContain("Extracted PDF content");
  });

  it("rejects non-PDF buffers", async () => {
    const notPdf = Buffer.from("This is not a PDF", "utf-8");
    await expect(extractTextFromPdf(notPdf)).rejects.toThrow("Invalid PDF: missing %PDF magic bytes");
  });

  it("rejects oversized files", async () => {
    // Create a buffer > 10MB
    const oversized = Buffer.alloc(11 * 1024 * 1024);
    oversized[0] = 0x25; // %
    oversized[1] = 0x50; // P
    oversized[2] = 0x44; // D
    oversized[3] = 0x46; // F
    await expect(extractTextFromPdf(oversized)).rejects.toThrow("File exceeds 10MB size limit");
  });
});

// ---------------------------------------------------------------------------
// extractTextFromDocx
// ---------------------------------------------------------------------------

describe("extractTextFromDocx", () => {
  it("extracts text from a valid DOCX buffer", async () => {
    const docxBuffer = Buffer.alloc(100);
    docxBuffer[0] = 0x50; // P
    docxBuffer[1] = 0x4b; // K
    const text = await extractTextFromDocx(docxBuffer);
    expect(text).toContain("Extracted DOCX content");
  });

  it("rejects non-DOCX buffers", async () => {
    const notDocx = Buffer.from("This is not a DOCX", "utf-8");
    await expect(extractTextFromDocx(notDocx)).rejects.toThrow("Invalid DOCX: missing PK magic bytes");
  });

  it("rejects oversized files", async () => {
    const oversized = Buffer.alloc(11 * 1024 * 1024);
    oversized[0] = 0x50;
    oversized[1] = 0x4b;
    await expect(extractTextFromDocx(oversized)).rejects.toThrow("File exceeds 10MB size limit");
  });
});

// ---------------------------------------------------------------------------
// extractTextFromTxt
// ---------------------------------------------------------------------------

describe("extractTextFromTxt", () => {
  it("extracts text from UTF-8 buffer", async () => {
    const buffer = Buffer.from("Hello, world! This is a test file.", "utf-8");
    const text = await extractTextFromTxt(buffer);
    expect(text).toBe("Hello, world! This is a test file.");
  });

  it("rejects oversized files", async () => {
    const oversized = Buffer.alloc(11 * 1024 * 1024);
    await expect(extractTextFromTxt(oversized)).rejects.toThrow("File exceeds 10MB size limit");
  });

  it("handles unicode content", async () => {
    const buffer = Buffer.from("Accentuated: cafe\u0301 and na\u00efve", "utf-8");
    const text = await extractTextFromTxt(buffer);
    expect(text).toContain("cafe");
  });
});

// ---------------------------------------------------------------------------
// sanitizeExtractedText
// ---------------------------------------------------------------------------

describe("sanitizeExtractedText", () => {
  it("strips null bytes from text", () => {
    const withNulls = "Hello\0 world\0!";
    const result = sanitizeExtractedText(withNulls);
    expect(result).toBe("Hello world!");
    expect(result).not.toContain("\0");
  });

  it("caps text at 500KB", () => {
    const longText = "a".repeat(600 * 1024);
    const result = sanitizeExtractedText(longText);
    expect(result.length).toBe(500 * 1024);
  });

  it("returns text as-is when under 500KB", () => {
    const shortText = "Short text content.";
    const result = sanitizeExtractedText(shortText);
    expect(result).toBe(shortText);
  });

  it("handles empty string", () => {
    expect(sanitizeExtractedText("")).toBe("");
  });
});

// ---------------------------------------------------------------------------
// File size validation (integration check via extraction functions)
// ---------------------------------------------------------------------------

describe("file size validation", () => {
  it("all extractors reject > 10MB buffers", async () => {
    const oversized = Buffer.alloc(11 * 1024 * 1024);

    // PDF with valid magic bytes
    oversized[0] = 0x25;
    oversized[1] = 0x50;
    oversized[2] = 0x44;
    oversized[3] = 0x46;
    await expect(extractTextFromPdf(oversized)).rejects.toThrow("10MB");

    // DOCX with valid magic bytes
    oversized[0] = 0x50;
    oversized[1] = 0x4b;
    await expect(extractTextFromDocx(oversized)).rejects.toThrow("10MB");

    // TXT
    const oversizedTxt = Buffer.alloc(11 * 1024 * 1024);
    await expect(extractTextFromTxt(oversizedTxt)).rejects.toThrow("10MB");
  });
});
