import { NextResponse } from "next/server";

export function badRequest(message: string, details?: unknown): NextResponse {
  return NextResponse.json(
    {
      error: message,
      details
    },
    { status: 400 }
  );
}

export function notFound(message: string): NextResponse {
  return NextResponse.json({ error: message }, { status: 404 });
}
