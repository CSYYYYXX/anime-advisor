import { NextResponse } from "next/server";
import { getUserSession } from "@/lib/admin-session";
import { getBehindLibrary } from "@/lib/calendar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getUserSession(request);
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  return NextResponse.json({ items: getBehindLibrary(session.user.id) }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
