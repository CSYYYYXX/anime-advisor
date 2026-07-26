import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppDb } from "@/lib/app-db";
import { getAdminSession, hasSameOrigin } from "@/lib/admin-session";
import { auth } from "@/lib/auth";

export const runtime = "nodejs";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("role"), role: z.enum(["admin", "user"]) }),
  z.object({ action: z.literal("ban"), reason: z.string().trim().max(160).optional() }),
  z.object({ action: z.literal("unban") }),
  z.object({ action: z.literal("revokeSessions") }),
]);

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!hasSameOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getAdminSession(request);
  if (!session) return NextResponse.json({ error: "Admin access required" }, { status: 403 });

  try {
    const { id } = await context.params;
    const action = actionSchema.parse(await request.json());
    const appDb = getAppDb();
    const target = appDb.prepare(
      "SELECT id, name, COALESCE(role, 'user') AS role FROM user WHERE id = ?",
    ).get(id) as { id: string; name: string; role: string } | undefined;
    if (!target) return NextResponse.json({ error: "用户不存在" }, { status: 404 });
    if (target.id === session.user.id) {
      return NextResponse.json({ error: "不能在控制台修改自己的权限或会话" }, { status: 400 });
    }

    if (action.action === "role") {
      if (target.role === "admin" && action.role === "user") {
        const adminCount = (appDb.prepare(
          "SELECT count(*) AS count FROM user WHERE COALESCE(role, 'user') = 'admin'",
        ).get() as { count: number }).count;
        if (adminCount <= 1) return NextResponse.json({ error: "至少需要保留一名管理员" }, { status: 400 });
      }
      await auth.api.setRole({ headers: request.headers, body: { userId: id, role: action.role } });
    } else if (action.action === "ban") {
      if (target.role === "admin") return NextResponse.json({ error: "请先取消管理员角色再封禁" }, { status: 400 });
      await auth.api.banUser({
        headers: request.headers,
        body: { userId: id, banReason: action.reason || "由站长在控制台封禁" },
      });
    } else if (action.action === "unban") {
      await auth.api.unbanUser({ headers: request.headers, body: { userId: id } });
    } else {
      if (target.role === "admin") return NextResponse.json({ error: "不能撤销其他管理员的全部会话" }, { status: 400 });
      await auth.api.revokeUserSessions({ headers: request.headers, body: { userId: id } });
    }

    const details = action.action === "role"
      ? { role: action.role }
      : action.action === "ban"
        ? { reason: action.reason || "由站长在控制台封禁" }
        : {};
    appDb.prepare(
      `INSERT INTO admin_audit_log(actor_user_id, target_user_id, action, details_json)
       VALUES (?, ?, ?, ?)`,
    ).run(session.user.id, id, action.action, JSON.stringify(details));
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "操作参数无效" }, { status: 400 });
    }
    console.error("[admin-user-action]", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "操作失败" }, { status: 500 });
  }
}
