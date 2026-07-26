import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { LibraryDesk } from "@/components/library-desk";
import { auth } from "@/lib/auth";
import { getMetadata, getSubjectCount } from "@/lib/db";

export const metadata: Metadata = {
  title: "我的片单 | 动画参谋",
  description: "管理想看、在看、看完与搁置的动画作品。",
};

export default async function LibraryPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/?auth=login");
  return <LibraryDesk subjectCount={getSubjectCount()} archiveDate={getMetadata("archive_date")} />;
}
