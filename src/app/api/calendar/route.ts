import { NextResponse } from "next/server";
import { getUserSession } from "@/lib/admin-session";
import { getCalendar } from "@/lib/calendar";
import { getAppDb } from "@/lib/app-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function validDate(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export async function GET(request: Request) {
  const session = await getUserSession(request);
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const from = params.get("from");
  const to = params.get("to");
  if (!validDate(from) || !validDate(to)) {
    return NextResponse.json({ error: "Valid from and to dates are required" }, { status: 400 });
  }
  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  const days = Math.round((end.getTime() - start.getTime()) / 86_400_000);
  if (days < 0 || days > 42) {
    return NextResponse.json({ error: "Calendar range must be between 1 and 43 days" }, { status: 400 });
  }
  const value = getCalendar(session.user.id, from, to);
  getAppDb().prepare(
    `INSERT INTO product_event(user_id, event_type, details_json)
     VALUES (?, 'calendar_view', ?)`,
  ).run(session.user.id, JSON.stringify({ from, to }));
  return NextResponse.json(value, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
