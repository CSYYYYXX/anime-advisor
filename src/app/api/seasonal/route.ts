import { NextResponse } from "next/server";
import { getUserSession } from "@/lib/admin-session";
import { currentSeason, getSeasonal, validSeason } from "@/lib/seasonal";
import type { Locale } from "@/lib/types";
import { getViewingPreferences } from "@/lib/library";
import { getAvailabilityForSubjects } from "@/lib/availability";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const session = await getUserSession(request);
  if (!session) {
    return NextResponse.json({ error: "请登录后使用动画参谋", code: "AUTH_REQUIRED" }, { status: 401 });
  }
  const url = new URL(request.url);
  const fallback = currentSeason();
  const year = Number(url.searchParams.get("year") || fallback.year);
  const month = Number(url.searchParams.get("month") || fallback.month);
  const rawLocale = url.searchParams.get("locale");
  const locale: Locale = rawLocale === "ja" || rawLocale === "en" ? rawLocale : "zh";
  if (!validSeason(year, month)) return NextResponse.json({ error: "Invalid season" }, { status: 400 });
  const result = await getSeasonal(year, month, locale);
  const preferences = getViewingPreferences(session.user.id);
  const country = preferences.temporaryCountry || preferences.homeCountry;
  if (!country || preferences.availabilityMode === "ignore") return NextResponse.json(result);
  const byId = new Map(getAvailabilityForSubjects(result.items.map((item) => item.id), country).map((item) => [item.subjectId, item]));
  return NextResponse.json({
    ...result,
    items: result.items.map((item) => ({ ...item, availability: byId.get(item.id) || null })),
  });
}
