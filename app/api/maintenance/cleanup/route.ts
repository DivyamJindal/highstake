import { NextResponse } from "next/server";
import { cleanupExpiredSessions } from "@/lib/store/repository";

export const runtime = "nodejs";

export async function POST(): Promise<NextResponse> {
  const result = await cleanupExpiredSessions();
  return NextResponse.json(result);
}
