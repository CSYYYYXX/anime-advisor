import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { CalendarDesk } from "@/components/calendar-desk";
import { auth } from "@/lib/auth";
import { getMetadata, getSubjectCount } from "@/lib/db";

export const metadata: Metadata = {
  title: "追番日历 | 动画参谋",
  description: "查看关注动画的本周更新与观看进度。",
};

export default async function CalendarPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/?auth=login");
  return <CalendarDesk subjectCount={getSubjectCount()} archiveDate={getMetadata("archive_date")} />;
}
