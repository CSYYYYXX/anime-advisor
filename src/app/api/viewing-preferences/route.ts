import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserSession, hasSameOrigin } from "@/lib/admin-session";
import { getViewingPreferences, saveViewingPreferences } from "@/lib/library";
import { getAvailabilityDb } from "@/lib/availability-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const country = z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).nullable();
const schema = z.object({
  homeCountry: country,
  temporaryCountry: country,
  preferredProviders: z.array(z.string().trim().min(1).max(80)).max(50),
  hiddenProviders: z.array(z.string().trim().min(1).max(80)).max(50),
  availabilityMode: z.enum(["ignore", "prefer", "require"]),
  preferredOfferTypes: z.array(z.enum(["flatrate", "free", "ads", "rent", "buy"])).max(5).default([]),
  episodeNotificationsEnabled: z.boolean().default(true),
  availabilityNotificationsEnabled: z.boolean().default(true),
});

function detectedCountry(request: Request): string | null {
  const value = request.headers.get("cf-ipcountry")?.toUpperCase() || "";
  return /^[A-Z]{2}$/.test(value) && value !== "XX" ? value : null;
}

export async function GET(request: Request) {
  const session = await getUserSession(request);
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  return NextResponse.json({
    preferences: getViewingPreferences(session.user.id),
    detectedCountry: detectedCountry(request),
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PUT(request: Request) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getUserSession(request);
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  try {
    const body = schema.parse(await request.json());
    const overlap = body.preferredProviders.some((provider) => body.hiddenProviders.includes(provider));
    if (overlap) return NextResponse.json({ error: "A provider cannot be both preferred and hidden" }, { status: 400 });
    const requestedProviders = [...new Set([...body.preferredProviders, ...body.hiddenProviders])];
    if (requestedProviders.length) {
      const placeholders = requestedProviders.map(() => "?").join(",");
      const known = Number((getAvailabilityDb().prepare(
        `SELECT count(*) AS count FROM streaming_provider WHERE active = 1 AND id IN (${placeholders})`,
      ).get(...requestedProviders) as { count: number }).count);
      if (known !== requestedProviders.length) return NextResponse.json({ error: "Unknown viewing provider" }, { status: 400 });
    }
    return NextResponse.json({ preferences: saveViewingPreferences(session.user.id, body) });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Invalid viewing preferences" }, { status: 400 });
    console.error("[viewing-preferences]", error);
    return NextResponse.json({ error: "Unable to save viewing preferences" }, { status: 500 });
  }
}
