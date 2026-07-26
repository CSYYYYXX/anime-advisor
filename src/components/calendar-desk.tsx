"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarCheck, Check, ChevronLeft, ChevronRight, Clock3, RotateCcw } from "lucide-react";
import { CoverImage } from "./cover-image";
import { WorkspaceFooter, WorkspaceHeader } from "./workspace-header";
import { subjectTitle, useI18n } from "@/lib/i18n";
import type { CalendarResponse } from "@/lib/types";

const TEXT = {
  zh: { eyebrow: "ON AIR / 放送カレンダー", title: "追番日历", subtitle: "按实际播出日期整理你关注的作品。", today: "回到本周", loading: "正在核对本周更新", failed: "追番日历暂时无法加载。", empty: "这一天没有关注作品更新。", noTracking: "片单里还没有正在关注的作品。", start: "去片单添加作品", watched: "看到这里", caught: "已跟上", behind: "落后", episodes: "话", watching: "正在追", totalBehind: "待补" },
  ja: { eyebrow: "ON AIR / 放送カレンダー", title: "視聴カレンダー", subtitle: "気になる作品を実際の放送日ごとに整理します。", today: "今週に戻る", loading: "今週の放送を確認しています", failed: "カレンダーを読み込めませんでした。", empty: "この日は登録作品の放送がありません。", noTracking: "追跡中の作品はまだありません。", start: "マイリストへ", watched: "ここまで視聴", caught: "追いついています", behind: "あと", episodes: "話", watching: "視聴中", totalBehind: "未視聴" },
  en: { eyebrow: "ON AIR / 放送カレンダー", title: "Watching calendar", subtitle: "Your tracked titles, organized by their actual air dates.", today: "This week", loading: "Checking this week’s schedule", failed: "The calendar could not be loaded.", empty: "None of your tracked titles air on this day.", noTracking: "You are not tracking any titles yet.", start: "Open my list", watched: "Watched through", caught: "Caught up", behind: "behind", episodes: "eps", watching: "Watching", totalBehind: "To catch up" },
} as const;

function localISO(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function mondayOf(date: Date): Date {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const weekday = result.getDay() || 7;
  result.setDate(result.getDate() - weekday + 1);
  return result;
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

export function CalendarDesk({ subjectCount, archiveDate }: { subjectCount: number; archiveDate: string | null }) {
  const { locale } = useI18n();
  const text = TEXT[locale];
  const [weekStart, setWeekStart] = useState(() => mondayOf(new Date()));
  const [data, setData] = useState<CalendarResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<Set<number>>(new Set());
  const dates = useMemo(() => Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)), [weekStart]);
  const from = localISO(dates[0]);
  const to = localISO(dates[6]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/calendar?from=${from}&to=${to}`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("load failed");
        return response.json() as Promise<CalendarResponse>;
      })
      .then((value) => { if (!cancelled) setData(value); })
      .catch(() => { if (!cancelled) setError(text.failed); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [from, to]); // eslint-disable-line react-hooks/exhaustive-deps

  const byDate = useMemo(() => new Map((data?.days || []).map((day) => [day.date, day.items])), [data]);
  const today = localISO(new Date());
  const localeCode = locale === "zh" ? "zh-CN" : locale === "ja" ? "ja-JP" : "en-US";

  function changeWeek(next: Date) {
    setLoading(true);
    setError("");
    setWeekStart(next);
  }

  async function markWatched(subjectId: number, episodeSort: number, status: string, total: number | null) {
    if (busy.has(subjectId)) return;
    setBusy((current) => new Set(current).add(subjectId));
    const progress = total === null ? episodeSort : Math.min(total, episodeSort);
    try {
      const response = await fetch(`/api/library/${subjectId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: status === "completed" ? "completed" : "watching", episodeProgress: progress }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "save failed");
      setData((current) => current ? {
        ...current,
        days: current.days.map((day) => ({
          ...day,
          items: day.items.map((item) => item.subject.id === subjectId ? {
            ...item,
            state: { ...item.state, ...result.state },
            behindEpisodes: Math.max(0, item.behindEpisodes - Math.max(0, progress - item.state.episodeProgress)),
          } : item),
        })),
      } : current);
    } catch {
      setError(text.failed);
    } finally {
      setBusy((current) => { const next = new Set(current); next.delete(subjectId); return next; });
    }
  }

  return (
    <div className={`app-shell locale-${locale}`}>
      <WorkspaceHeader active="calendar" subjectCount={subjectCount} />
      <main className="workspace tracking-workspace calendar-workspace">
        <section className="tracking-heading calendar-heading">
          <div><small>{text.eyebrow}</small><h1>{text.title}</h1><p>{text.subtitle}</p></div>
          <div className="week-controls">
            <button onClick={() => changeWeek(addDays(weekStart, -7))} title="Previous week" aria-label="Previous week"><ChevronLeft size={18} /></button>
            <button className="week-today" onClick={() => changeWeek(mondayOf(new Date()))}><RotateCcw size={14} />{text.today}</button>
            <button onClick={() => changeWeek(addDays(weekStart, 7))} title="Next week" aria-label="Next week"><ChevronRight size={18} /></button>
          </div>
        </section>

        <section className="calendar-summary">
          <div><CalendarCheck size={18} /><span>{text.watching}</span><b>{data?.watchingCount || 0}</b></div>
          <div><Clock3 size={18} /><span>{text.totalBehind}</span><b>{data?.behindCount || 0}</b></div>
          <strong>{new Intl.DateTimeFormat(localeCode, { month: "short", day: "numeric" }).format(dates[0])} – {new Intl.DateTimeFormat(localeCode, { month: "short", day: "numeric", year: "numeric" }).format(dates[6])}</strong>
        </section>

        {error && <p className="tracking-error">{error}</p>}
        {loading && <div className="tracking-empty"><span className="spinner" />{text.loading}</div>}
        {!loading && data?.watchingCount === 0 && data.days.length === 0 && <div className="tracking-empty"><p>{text.noTracking}</p><a href="/library">{text.start}</a></div>}
        {!loading && data && (data.watchingCount > 0 || data.days.length > 0) && (
          <section className="calendar-days">
            {dates.map((date) => {
              const key = localISO(date);
              const items = byDate.get(key) || [];
              return (
                <article className={`calendar-day ${key === today ? "is-today" : ""}`} key={key}>
                  <header><time dateTime={key}><b>{new Intl.DateTimeFormat(localeCode, { weekday: "short" }).format(date)}</b><span>{new Intl.DateTimeFormat(localeCode, { month: "short", day: "numeric" }).format(date)}</span></time><small>{items.length}</small></header>
                  <div className="calendar-day-items">
                    {!items.length && <p className="calendar-empty-day">{text.empty}</p>}
                    {items.map((item) => {
                      const watched = item.state.episodeProgress >= item.episode.sort;
                      return (
                        <div className="calendar-anime" key={item.episode.id}>
                          <div className="calendar-cover"><CoverImage subject={item.subject} sizes="52px" /></div>
                          <div className="calendar-anime-copy">
                            <p>{item.episode.sort} {text.episodes}{item.episode.durationMinutes ? ` · ${item.episode.durationMinutes} min` : ""}</p>
                            <h2>{subjectTitle(item.subject, locale)}</h2>
                            {(item.episode.nameCn || item.episode.name) && <span>{item.episode.nameCn || item.episode.name}</span>}
                          </div>
                          <div className="calendar-progress-state">
                            <span>{item.behindEpisodes > 0 ? `${text.behind} ${item.behindEpisodes}` : text.caught}</span>
                            <button className={watched ? "is-watched" : ""} disabled={watched || busy.has(item.subject.id)} onClick={() => void markWatched(item.subject.id, item.episode.sort, item.state.status, item.subject.episodeCount)}><Check size={15} />{text.watched}</button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </main>
      <WorkspaceFooter archiveDate={archiveDate} />
    </div>
  );
}
