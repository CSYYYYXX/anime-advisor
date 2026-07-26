import { NextResponse } from "next/server";
import { getAdminDashboardData } from "@/lib/admin-dashboard";
import { getAdminSession } from "@/lib/admin-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!(await getAdminSession(request))) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }
  return NextResponse.json(await getAdminDashboardData(), {
    headers: { "Cache-Control": "private, no-store" },
  });
}
