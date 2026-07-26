import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserSession, hasSameOrigin } from "@/lib/admin-session";
import { listNotifications, markNotificationsRead } from "@/lib/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ notificationId: z.number().int().positive().nullable() });

export async function GET(request: Request) {
  const session = await getUserSession(request);
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  return NextResponse.json(listNotifications(session.user.id), { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getUserSession(request);
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  try {
    const body = schema.parse(await request.json());
    return NextResponse.json({ changed: markNotificationsRead(session.user.id, body.notificationId) });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Invalid notification" }, { status: 400 });
    console.error("[notifications]", error);
    return NextResponse.json({ error: "Unable to update notifications" }, { status: 500 });
  }
}
