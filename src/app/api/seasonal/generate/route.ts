import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession, hasSameOrigin } from "@/lib/admin-session";
import { generateGReview, validSeason } from "@/lib/seasonal";

export const runtime = "nodejs";
export const maxDuration = 120;

const schema = z.object({ subjectId: z.number().int().positive(), year: z.number().int(), month: z.number().int() });

export async function POST(request: Request) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getAdminSession(request);
  if (!session) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  try {
    const body = schema.parse(await request.json());
    if (!validSeason(body.year, body.month)) return NextResponse.json({ error: "Invalid season" }, { status: 400 });
    return NextResponse.json({ review: await generateGReview(body.subjectId, body.year, body.month) });
  } catch (error) {
    console.error("[seasonal-generate]", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Generation failed" }, { status: 500 });
  }
}
