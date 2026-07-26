import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ProvidersDesk } from "@/components/providers-desk";
import { auth } from "@/lib/auth";
import { getMetadata, getSubjectCount } from "@/lib/db";

export const metadata: Metadata = {
  title: "观看平台 | 动画参谋",
  description: "按所在地区核对片单中的正版动画观看平台。",
};

export default async function ProvidersPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/?auth=login");
  return <ProvidersDesk subjectCount={getSubjectCount()} archiveDate={getMetadata("archive_date")} />;
}
