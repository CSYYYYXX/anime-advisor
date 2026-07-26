import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppDb } from "@/lib/app-db";
import { getUserSession, hasSameOrigin } from "@/lib/admin-session";

export const runtime = "nodejs";

const schema = z.object({
  eventType: z.enum(["provider_click"]),
  subjectId: z.number().int().positive().nullable().default(null),
  providerId: z.string().trim().min(1).max(80).nullable().default(null),
  countryCode: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).nullable().default(null),
  surface: z.enum(["recommendation", "detail", "seasonal", "providers"]),
});

export async function POST(request: Request) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getUserSession(request);
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  try {
    const body = schema.parse(await request.json());
    getAppDb().prepare(
      `INSERT INTO product_event(user_id, event_type, subject_id, provider_id, country_code, details_json)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(session.user.id, body.eventType, body.subjectId, body.providerId, body.countryCode, JSON.stringify({ surface: body.surface }));
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Invalid event" }, { status: 400 });
    console.error("[product-event]", error);
    return NextResponse.json({ error: "Unable to record event" }, { status: 500 });
  }
}
