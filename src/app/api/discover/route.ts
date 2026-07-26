import { NextResponse } from "next/server";
import { getDiscover } from "@/lib/discover";
import { getUserSession } from "@/lib/admin-session";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!(await getUserSession(request))) {
    return NextResponse.json({ error: "请登录后使用动画参谋", code: "AUTH_REQUIRED" }, { status: 401 });
  }
  try {
    return NextResponse.json(await getDiscover());
  } catch (error) {
    console.error("[discover]", error);
    return NextResponse.json({ error: "暂时无法加载番剧数据" }, { status: 500 });
  }
}
