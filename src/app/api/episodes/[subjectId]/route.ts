import { NextResponse } from "next/server";
import { getUserSession } from "@/lib/admin-session";
import { getEpisodeSchedule, getEpisodes } from "@/lib/calendar";
import { getSubject } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ subjectId: string }> }) {
  if (!(await getUserSession(request))) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const id = Number((await context.params).subjectId);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Invalid subject ID" }, { status: 400 });
  const subject = getSubject(id);
  if (!subject) return NextResponse.json({ error: "Subject not found" }, { status: 404 });
  return NextResponse.json({ subject, episodes: getEpisodes(id), ...getEpisodeSchedule(id) }, {
    headers: { "Cache-Control": "private, max-age=60" },
  });
}
