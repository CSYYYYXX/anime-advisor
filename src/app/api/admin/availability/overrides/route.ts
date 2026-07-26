import { NextResponse } from "next/server";
import { z } from "zod";
import { saveAvailabilityOverride } from "@/lib/availability-admin";
import { getAdminSession, hasSameOrigin } from "@/lib/admin-session";

export const runtime = "nodejs";

const schema = z.object({
  subjectId: z.number().int().positive(),
  countryCode: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/),
  providerId: z.string().trim().min(1).max(80),
  status: z.enum(["available", "unavailable"]),
  offerType: z.enum(["flatrate", "free", "ads", "rent", "buy"]).nullable().default(null),
  sourceUrl: z.union([z.literal(""), z.string().url().max(500)]).default(""),
  note: z.string().trim().max(600).default(""),
  expiresAt: z.string().datetime().nullable().default(null),
});

export async function POST(request: Request) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getAdminSession(request);
  if (!session) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  try {
    saveAvailabilityOverride({ actorUserId: session.user.id, ...schema.parse(await request.json()) });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Invalid override" }, { status: 400 });
    if (error instanceof Error && error.message === "SUBJECT_NOT_FOUND") return NextResponse.json({ error: "Subject not found" }, { status: 404 });
    if (error instanceof Error && error.message === "PROVIDER_NOT_FOUND") return NextResponse.json({ error: "Provider not found" }, { status: 404 });
    console.error("[availability-override]", error);
    return NextResponse.json({ error: "Unable to save override" }, { status: 500 });
  }
}
