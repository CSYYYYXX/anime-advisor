import { NextResponse } from "next/server";
import { z } from "zod";
import { saveExternalMapping } from "@/lib/availability-admin";
import { getAdminSession, hasSameOrigin } from "@/lib/admin-session";

export const runtime = "nodejs";

const schema = z.object({
  source: z.string().trim().regex(/^[a-z0-9_-]{2,32}$/),
  externalId: z.string().trim().min(1).max(100),
  sourceUrl: z.union([z.literal(""), z.string().url().max(500)]).default(""),
  confidence: z.number().min(0).max(1),
  status: z.enum(["accepted", "pending", "rejected"]),
  locked: z.boolean().default(false),
});

export async function POST(request: Request, context: { params: Promise<{ subjectId: string }> }) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getAdminSession(request);
  if (!session) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  try {
    const subjectId = z.coerce.number().int().positive().parse((await context.params).subjectId);
    saveExternalMapping({ actorUserId: session.user.id, subjectId, ...schema.parse(await request.json()) });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Invalid mapping" }, { status: 400 });
    if (error instanceof Error && error.message === "SUBJECT_NOT_FOUND") return NextResponse.json({ error: "Subject not found" }, { status: 404 });
    console.error("[availability-mapping]", error);
    return NextResponse.json({ error: "Unable to save mapping" }, { status: 500 });
  }
}
