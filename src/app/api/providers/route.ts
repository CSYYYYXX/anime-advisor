import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserSession } from "@/lib/admin-session";
import { getProviderOverview } from "@/lib/availability";
import { listLibrary } from "@/lib/library";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const querySchema = z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/);

export async function GET(request: Request) {
  const session = await getUserSession(request);
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  try {
    const country = querySchema.parse(new URL(request.url).searchParams.get("country") || "JP");
    const trackedIds = listLibrary(session.user.id).items
      .filter((item) => item.status === "watching" || item.status === "wish")
      .map((item) => item.subjectId);
    return NextResponse.json(getProviderOverview(trackedIds, country), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Invalid country" }, { status: 400 });
    console.error("[providers]", error);
    return NextResponse.json({ error: "Unable to load providers" }, { status: 500 });
  }
}
