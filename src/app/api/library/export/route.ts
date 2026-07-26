import { NextResponse } from "next/server";
import { getUserSession } from "@/lib/admin-session";
import { getViewingPreferences, listLibrary } from "@/lib/library";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getUserSession(request);
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const body = {
    version: 1,
    exportedAt: new Date().toISOString(),
    viewingPreferences: getViewingPreferences(session.user.id),
    library: listLibrary(session.user.id).items,
  };
  return new NextResponse(`${JSON.stringify(body, null, 2)}\n`, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="anime-advisor-library-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "private, no-store",
    },
  });
}
