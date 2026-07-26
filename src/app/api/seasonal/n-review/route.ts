import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession, hasSameOrigin } from "@/lib/admin-session";
import { saveNReview, validSeason } from "@/lib/seasonal";

export const runtime = "nodejs";

const schema = z.object({
  subjectId: z.number().int().positive(),
  year: z.number().int(),
  month: z.number().int(),
  locale: z.enum(["zh", "ja", "en"]),
  score: z.number().min(0).max(10).nullable(),
  content: z.object({
    headline: z.string().trim().min(2).max(80),
    body: z.string().trim().min(10).max(420),
    verdict: z.string().trim().min(2).max(100),
    highlights: z.array(z.string().trim().min(1).max(32)).min(1).max(4),
    caution: z.string().trim().max(120).nullable(),
  }),
});

export async function POST(request: Request) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getAdminSession(request);
  if (!session) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  try {
    const body = schema.parse(await request.json());
    if (!validSeason(body.year, body.month)) return NextResponse.json({ error: "Invalid season" }, { status: 400 });
    saveNReview({ ...body, month: body.month, userId: session.user.id });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Save failed" }, { status: 400 });
  }
}
