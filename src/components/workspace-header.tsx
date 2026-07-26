"use client";

import { CalendarDays, Database, ListVideo, Sparkles, Tv2 } from "lucide-react";
import { AccountControl } from "./account-control";
import { useI18n, type Locale } from "@/lib/i18n";
import { NotificationControl } from "./notification-control";

const LABELS = {
  zh: { desk: "推荐台", library: "我的片单", calendar: "追番日历", providers: "观看平台", works: "条动画", live: "实时数据", source: "数据来源 Bangumi 番组计划" },
  ja: { desk: "推薦デスク", library: "マイリスト", calendar: "視聴カレンダー", providers: "配信サービス", works: "作品", live: "ライブデータ", source: "データ提供 Bangumi 番組計画" },
  en: { desk: "Recommendations", library: "My list", calendar: "Calendar", providers: "Where to watch", works: "titles", live: "Live data", source: "Data provided by Bangumi" },
} as const;

const LOCALES: Array<{ locale: Locale; full: string; short: string }> = [
  { locale: "zh", full: "中文", short: "中" },
  { locale: "ja", full: "日本語", short: "日" },
  { locale: "en", full: "English", short: "EN" },
];

const NAV = [
  { key: "desk", href: "/desk", icon: Sparkles },
  { key: "library", href: "/library", icon: ListVideo },
  { key: "calendar", href: "/calendar", icon: CalendarDays },
  { key: "providers", href: "/providers", icon: Tv2 },
] as const;

export type WorkspaceSection = typeof NAV[number]["key"];

export function WorkspaceHeader({
  active,
  subjectCount,
  databaseReady = true,
  onLocaleChange,
  onBrandClick,
}: {
  active: WorkspaceSection;
  subjectCount?: number;
  databaseReady?: boolean;
  onLocaleChange?: (locale: Locale) => void;
  onBrandClick?: () => void;
}) {
  const { locale, setLocale, numberLocale } = useI18n();
  const text = LABELS[locale];

  function switchLocale(next: Locale) {
    if (next === locale) return;
    setLocale(next);
    onLocaleChange?.(next);
  }

  return (
    <header className="topbar workspace-topbar">
      <a className="brand" href="/desk" onClick={onBrandClick ? (event) => { event.preventDefault(); onBrandClick(); } : undefined}>
        <span className="brand-mark">参</span>
        <span><strong>{locale === "zh" ? "动画参谋" : locale === "ja" ? "アニメ参謀" : "Anime Advisor"}</strong><small>ANIME DESK</small></span>
      </a>
      <nav className="workspace-nav" aria-label={locale === "zh" ? "工作台导航" : locale === "ja" ? "ワークスペース" : "Workspace"}>
        {NAV.map((item) => {
          const Icon = item.icon;
          return <a key={item.key} href={item.href} className={active === item.key ? "is-active" : ""} aria-current={active === item.key ? "page" : undefined}><Icon size={15} /><span>{text[item.key]}</span></a>;
        })}
      </nav>
      <div className="topbar-tools">
        <div className="data-status" title={locale === "zh" ? "Bangumi 数据状态" : "Bangumi data"}>
          <Database size={15} />
          <span>{databaseReady && subjectCount !== undefined ? `${subjectCount.toLocaleString(numberLocale)} ${text.works}` : text.live}</span>
          <i />
        </div>
        <nav className="language-switcher" aria-label={locale === "zh" ? "界面语言" : "Language"}>
          {LOCALES.map((item) => (
            <button key={item.locale} onClick={() => switchLocale(item.locale)} aria-pressed={locale === item.locale} title={item.full}>
              <span>{item.full}</span><small>{item.short}</small>
            </button>
          ))}
        </nav>
        <NotificationControl />
        <AccountControl />
      </div>
    </header>
  );
}

export function WorkspaceFooter({ archiveDate }: { archiveDate?: string | null }) {
  const { locale } = useI18n();
  const text = LABELS[locale];
  return <footer><span>{text.source}</span><span>{archiveDate ? `Archive ${archiveDate}` : "Bangumi API"}</span></footer>;
}
