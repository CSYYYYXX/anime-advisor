import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserSession } from "@/lib/admin-session";
import { getSubject } from "@/lib/db";
import { getSeries } from "@/lib/series";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ subjectId: string }> }) {
  if (!(await getUserSession(request))) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  try {
    const subjectId = z.coerce.number().int().positive().parse((await context.params).subjectId);
    if (!getSubject(subjectId)) return NextResponse.json({ error: "Subject not found" }, { status: 404 });
    return NextResponse.json(getSeries(subjectId), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Invalid subject ID" }, { status: 400 });
    console.error("[series]", error);
    return NextResponse.json({ error: "Unable to load series" }, { status: 500 });
  }
}
