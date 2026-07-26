import { NextResponse } from "next/server";
import { getUserSession, hasSameOrigin } from "@/lib/admin-session";
import { deleteAllLibraryData, LIBRARY_STATUSES, listLibrary } from "@/lib/library";
import type { LibraryStatus } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getUserSession(request);
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const status = new URL(request.url).searchParams.get("status") as LibraryStatus | null;
  if (status && !LIBRARY_STATUSES.includes(status)) {
    return NextResponse.json({ error: "Invalid library status" }, { status: 400 });
  }
  return NextResponse.json(listLibrary(session.user.id, status || undefined), {
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function DELETE(request: Request) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getUserSession(request);
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  return NextResponse.json({ deleted: deleteAllLibraryData(session.user.id) });
}
