import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserSession, hasSameOrigin } from "@/lib/admin-session";
import { getLibraryState, saveLibraryState } from "@/lib/library";

export const runtime = "nodejs";

const schema = z.object({ episodeProgress: z.number().min(0).max(100000) });

export async function POST(request: Request, context: { params: Promise<{ subjectId: string }> }) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getUserSession(request);
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const subjectId = Number((await context.params).subjectId);
  if (!Number.isInteger(subjectId) || subjectId <= 0) {
    return NextResponse.json({ error: "Invalid subject ID" }, { status: 400 });
  }
  try {
    const body = schema.parse(await request.json());
    const current = getLibraryState(session.user.id, subjectId);
    if (!current) return NextResponse.json({ error: "Subject is not in the library" }, { status: 404 });
    return NextResponse.json({
      state: saveLibraryState(session.user.id, subjectId, {
        status: current.status === "wish" ? "watching" : current.status,
        episodeProgress: body.episodeProgress,
      }),
    });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Invalid episode progress" }, { status: 400 });
    if (error instanceof Error && error.message === "PROGRESS_EXCEEDS_TOTAL") {
      return NextResponse.json({ error: "Episode progress exceeds total episodes", code: "PROGRESS_EXCEEDS_TOTAL" }, { status: 400 });
    }
    if (error instanceof Error && error.message === "SUBJECT_NOT_FOUND") {
      return NextResponse.json({ error: "Subject not found" }, { status: 404 });
    }
    console.error("[library-progress]", error);
    return NextResponse.json({ error: "Unable to update episode progress" }, { status: 500 });
  }
}
