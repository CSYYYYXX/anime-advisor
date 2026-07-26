import type { Metadata } from "next";
import { LandingPage } from "@/components/landing-page";
import { getSubjectCount } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "动画参谋 | 找到下一部值得看的动画",
  description: "基于 Bangumi 条目证据与自然语言偏好的三语动画推荐系统。",
};

export default function Home() {
  return <LandingPage subjectCount={getSubjectCount()} />;
}
