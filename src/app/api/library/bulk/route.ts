import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserSession, hasSameOrigin } from "@/lib/admin-session";
import { bulkSaveLibrary } from "@/lib/library";

export const runtime = "nodejs";

const schema = z.object({
  items: z.array(z.object({
    subjectId: z.number().int().positive(),
    status: z.enum(["wish", "watching", "completed", "paused", "dropped", "not_interested"]),
    episodeProgress: z.number().min(0).max(100000).optional(),
    userScore: z.number().min(0).max(10).nullable().optional(),
    notes: z.string().max(2000).optional(),
  })).min(1).max(200),
});

export async function POST(request: Request) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getUserSession(request);
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  try {
    const body = schema.parse(await request.json());
    return NextResponse.json({ states: bulkSaveLibrary(session.user.id, body.items) });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Invalid bulk request" }, { status: 400 });
    console.error("[library-bulk]", error);
    return NextResponse.json({ error: "Unable to import library items" }, { status: 500 });
  }
}
