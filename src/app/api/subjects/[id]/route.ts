import { NextResponse } from "next/server";
import { getUserSession } from "@/lib/admin-session";
import { fetchSubject } from "@/lib/bangumi";
import { getSubject, updateSubjectImage } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await getUserSession(request))) {
    return NextResponse.json({ error: "请登录后使用动画参谋", code: "AUTH_REQUIRED" }, { status: 401 });
  }
  const { id: rawId } = await context.params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "无效的条目 ID" }, { status: 400 });
  }
  try {
    const local = getSubject(id);
    const live = await fetchSubject(id).catch(() => null);
    const subject = live ? { ...local, ...live, endDate: live.endDate ?? local?.endDate ?? null } : local;
    if (!subject) return NextResponse.json({ error: "没有找到该条目" }, { status: 404 });
    if (live?.image) updateSubjectImage(id, live.image);
    return NextResponse.json(subject);
  } catch (error) {
    console.error("[subject]", error);
    return NextResponse.json({ error: "暂时无法加载条目" }, { status: 500 });
  }
}
