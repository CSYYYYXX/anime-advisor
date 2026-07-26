import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserSession, hasSameOrigin } from "@/lib/admin-session";
import { deleteLibraryState, getLibraryState, saveLibraryState } from "@/lib/library";

export const runtime = "nodejs";

const mutationSchema = z.object({
  status: z.enum(["wish", "watching", "completed", "paused", "dropped", "not_interested"]),
  episodeProgress: z.number().min(0).max(100000).optional(),
  userScore: z.number().min(0).max(10).nullable().optional(),
  notes: z.string().max(2000).optional(),
});

function subjectIdFrom(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function GET(request: Request, context: { params: Promise<{ subjectId: string }> }) {
  const session = await getUserSession(request);
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const id = subjectIdFrom((await context.params).subjectId);
  if (!id) return NextResponse.json({ error: "Invalid subject ID" }, { status: 400 });
  return NextResponse.json({ state: getLibraryState(session.user.id, id) }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function PUT(request: Request, context: { params: Promise<{ subjectId: string }> }) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getUserSession(request);
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const id = subjectIdFrom((await context.params).subjectId);
  if (!id) return NextResponse.json({ error: "Invalid subject ID" }, { status: 400 });
  try {
    const mutation = mutationSchema.parse(await request.json());
    return NextResponse.json({ state: saveLibraryState(session.user.id, id, mutation) });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Invalid library state" }, { status: 400 });
    if (error instanceof Error && error.message === "SUBJECT_NOT_FOUND") {
      return NextResponse.json({ error: "Subject not found" }, { status: 404 });
    }
    if (error instanceof Error && error.message === "PROGRESS_EXCEEDS_TOTAL") {
      return NextResponse.json({ error: "Episode progress exceeds total episodes", code: "PROGRESS_EXCEEDS_TOTAL" }, { status: 400 });
    }
    console.error("[library-save]", error);
    return NextResponse.json({ error: "Unable to save library state" }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ subjectId: string }> }) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getUserSession(request);
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const id = subjectIdFrom((await context.params).subjectId);
  if (!id) return NextResponse.json({ error: "Invalid subject ID" }, { status: 400 });
  return NextResponse.json({ deleted: deleteLibraryState(session.user.id, id) });
}
