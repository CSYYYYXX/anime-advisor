import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserSession } from "@/lib/admin-session";
import { getSubjectAvailability } from "@/lib/availability";
import { getSubject } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const countrySchema = z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/);

export async function GET(request: Request, context: { params: Promise<{ subjectId: string }> }) {
  const session = await getUserSession(request);
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  try {
    const subjectId = z.coerce.number().int().positive().parse((await context.params).subjectId);
    const country = countrySchema.parse(new URL(request.url).searchParams.get("country") || "JP");
    if (!getSubject(subjectId)) return NextResponse.json({ error: "Subject not found" }, { status: 404 });
    return NextResponse.json(getSubjectAvailability(subjectId, country), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    console.error("[availability]", error);
    return NextResponse.json({ error: "Unable to load availability" }, { status: 500 });
  }
}
