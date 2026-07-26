import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AdminConsole } from "@/components/admin-console";
import { getAdminDashboardData } from "@/lib/admin-dashboard";
import { auth } from "@/lib/auth";

export const metadata: Metadata = {
  title: "站长控制台 | 动画参谋",
  description: "动画参谋站长专用管理控制台",
};

export default async function AdminPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/?auth=login");
  if (session.user.role !== "admin") redirect("/desk");
  const data = await getAdminDashboardData();
  return <AdminConsole initialData={data} currentUserId={session.user.id} />;
}
