import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-session";
import { getAvailabilityAdminData } from "@/lib/availability-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!(await getAdminSession(request))) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  return NextResponse.json(getAvailabilityAdminData(), { headers: { "Cache-Control": "private, no-store" } });
}
