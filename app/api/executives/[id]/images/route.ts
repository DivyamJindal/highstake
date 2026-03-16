import { NextResponse } from "next/server";
import { notFound } from "@/lib/utils/http";
import {
  getExecutiveById,
  listImagesForExecutive,
  listSourcesForExecutive,
  replaceExecutiveImages
} from "@/lib/store/repository";
import { gatherExecutiveImageCandidates } from "@/lib/services/avatar";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;
  const executive = await getExecutiveById(id);

  if (!executive) {
    return notFound("Executive not found");
  }

  let images = await listImagesForExecutive(id);
  const onlyDefaultImages =
    images.length > 0 &&
    images.every((image) => image.isDefault || image.sourceUrl === "default");
  const selectedImage = images.find((image) => image.isDefault) ?? images[0];
  const staleLinkedInPostDefault =
    Boolean(selectedImage) &&
    /linkedin\.com\/(posts\/|feed\/update\/|company\/)/i.test(selectedImage.sourceUrl);

  if (images.length === 0 || onlyDefaultImages || staleLinkedInPostDefault) {
    const sources = await listSourcesForExecutive(id);
    const candidates = await gatherExecutiveImageCandidates(sources);
    images = await replaceExecutiveImages({ executiveId: id, images: candidates });
  }

  const defaultImage = images.find((image) => image.isDefault) ?? images[0];

  return NextResponse.json(
    { images, defaultImage },
    {
      headers: {
        "Cache-Control": "no-cache, no-store, must-revalidate",
        "Pragma": "no-cache"
      }
    }
  );
}
