import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AnimeAdvisor } from "@/components/anime-advisor";
import { auth } from "@/lib/auth";

export const metadata: Metadata = {
  title: "推荐台 | 动画参谋",
  description: "注册成员专用的动画推荐与季度锐评工作台。",
};

export default async function DeskPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/?auth=login");
  return <AnimeAdvisor />;
}
