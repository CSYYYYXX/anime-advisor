import { NextResponse } from "next/server";
import { z } from "zod";
import { createAvailabilityReport } from "@/lib/availability";
import { getUserSession, hasSameOrigin } from "@/lib/admin-session";
import { getSubject } from "@/lib/db";

export const runtime = "nodejs";

const schema = z.object({
  countryCode: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/),
  providerId: z.string().trim().min(1).max(80).nullable().default(null),
  reportType: z.enum(["missing", "incorrect", "expired", "other"]),
  message: z.string().trim().max(600).default(""),
  sourceUrl: z.union([z.literal(""), z.string().url().max(500)]).default(""),
});

export async function POST(request: Request, context: { params: Promise<{ subjectId: string }> }) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getUserSession(request);
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  try {
    const subjectId = z.coerce.number().int().positive().parse((await context.params).subjectId);
    if (!getSubject(subjectId)) return NextResponse.json({ error: "Subject not found" }, { status: 404 });
    const body = schema.parse(await request.json());
    const id = createAvailabilityReport({ userId: session.user.id, subjectId, ...body });
    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Invalid report" }, { status: 400 });
    if (error instanceof Error && error.message === "PROVIDER_NOT_FOUND") return NextResponse.json({ error: "Provider not found" }, { status: 404 });
    console.error("[availability-report]", error);
    return NextResponse.json({ error: "Unable to submit report" }, { status: 500 });
  }
}
