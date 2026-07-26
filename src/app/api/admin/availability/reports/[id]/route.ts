import { NextResponse } from "next/server";
import { z } from "zod";
import { reviewAvailabilityReport } from "@/lib/availability-admin";
import { getAdminSession, hasSameOrigin } from "@/lib/admin-session";

export const runtime = "nodejs";

const schema = z.object({ status: z.enum(["accepted", "rejected"]) });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getAdminSession(request);
  if (!session) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  try {
    const id = z.coerce.number().int().positive().parse((await context.params).id);
    reviewAvailabilityReport(session.user.id, id, schema.parse(await request.json()).status);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Invalid review" }, { status: 400 });
    if (error instanceof Error && error.message === "REPORT_NOT_FOUND") return NextResponse.json({ error: "Report not found or already reviewed" }, { status: 404 });
    console.error("[availability-report-review]", error);
    return NextResponse.json({ error: "Unable to review report" }, { status: 500 });
  }
}
