import { NextResponse } from "next/server";
import { badRequest, notFound } from "@/lib/utils/http";
import { getExecutiveById, addDiscoveredSources, updateSource } from "@/lib/store/repository";
import {
  detectFileType,
  extractTextFromPdf,
  extractTextFromDocx,
  extractTextFromTxt,
  sanitizeExtractedText
} from "@/lib/utils/text";

export const runtime = "nodejs";

/** Max upload size: 10MB */
const MAX_UPLOAD_SIZE = 10 * 1024 * 1024;

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;
  const executive = await getExecutiveById(id);

  if (!executive) {
    return notFound("Executive not found");
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return badRequest("Invalid multipart/form-data request");
  }

  const file = formData.get("file") as File | null;
  const pastedText = formData.get("text") as string | null;
  const userTitle = formData.get("title") as string | null;

  if (!file && !pastedText) {
    return badRequest("Either 'file' or 'text' must be provided");
  }

  // Handle pasted text
  if (pastedText && !file) {
    const sanitized = sanitizeExtractedText(pastedText);
    if (sanitized.trim().length === 0) {
      return badRequest("Text content is empty");
    }

    const title = userTitle || `Notes (${new Date().toISOString().slice(0, 10)})`;
    const url = `paste://${Date.now()}`;

    const sources = await addDiscoveredSources({
      executiveId: id,
      sources: [{
        url,
        sourceType: "other",
        title,
        qualityScore: 0.5,
        provider: "manual"
      }]
    });

    if (sources.length === 0) {
      return badRequest("Failed to create source record");
    }

    const source = sources[0];
    const updated = await updateSource(source.id, (current) => ({
      ...current,
      rawText: sanitized,
      status: "ingested" as const,
      metadata: {
        ...current.metadata,
        charCount: sanitized.length,
        fileType: "text"
      }
    }));

    return NextResponse.json(updated, { status: 201 });
  }

  // Handle file upload
  if (file) {
    if (file.size > MAX_UPLOAD_SIZE) {
      return badRequest(`File exceeds 10MB size limit (${Math.round(file.size / 1024 / 1024)}MB)`);
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const fileType = detectFileType(buffer);

    if (fileType === "unknown") {
      return badRequest("Unsupported file type. Accepted: PDF, DOCX, TXT");
    }

    let extractedText: string;
    try {
      switch (fileType) {
        case "pdf":
          extractedText = await extractTextFromPdf(buffer);
          break;
        case "docx":
          extractedText = await extractTextFromDocx(buffer);
          break;
        case "txt":
          extractedText = await extractTextFromTxt(buffer);
          break;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Text extraction failed";
      return badRequest(`Failed to extract text from file: ${message}`);
    }

    if (extractedText.trim().length === 0) {
      return badRequest("No text could be extracted from the file");
    }

    const sanitized = sanitizeExtractedText(extractedText);
    const originalFilename = file.name || "unnamed";
    const title = userTitle || originalFilename;
    const url = `upload://${originalFilename}`;

    const sources = await addDiscoveredSources({
      executiveId: id,
      sources: [{
        url,
        sourceType: "other",
        title,
        qualityScore: 0.5,
        provider: "manual"
      }]
    });

    if (sources.length === 0) {
      return badRequest("Failed to create source record");
    }

    const source = sources[0];
    const updated = await updateSource(source.id, (current) => ({
      ...current,
      rawText: sanitized,
      status: "ingested" as const,
      metadata: {
        ...current.metadata,
        originalFilename,
        fileType,
        charCount: sanitized.length
      }
    }));

    return NextResponse.json(updated, { status: 201 });
  }

  return badRequest("Invalid request");
}
