"use client";

import { useEffect, useState } from "react";
import { Bookmark, CalendarClock, CheckCircle2, CircleX, ExternalLink, Minus, Play, Plus, Trash2, Tv2, X } from "lucide-react";
import { localizePlatform, localizeTag, secondarySubjectTitle, subjectTitle, useI18n } from "@/lib/i18n";
import type { EpisodeSchedule, LibraryStatus, SeriesResponse, Subject, SubjectAvailability, UserSubjectState, ViewingPreferences } from "@/lib/types";
import { CoverImage } from "./cover-image";
import { ScoreRing } from "./score-ring";
import { trackProviderClick } from "@/lib/client-events";

const DRAWER_TEXT = {
  zh: { library: "我的观看状态", wish: "想看", watching: "开始追番", completed: "标记看完", progress: "已看到", remove: "移出片单", nextEpisode: "下一话播出", episode: "第 {number} 话", where: "在哪里看", series: "系列观看顺序", related: "关联作品", current: "当前", loading: "正在核对", unknown: "当前地区的平台数据尚未核对。未知不代表没有正版观看渠道。", unavailable: (current: number, stale: number) => `${current ? `${current} 个平台已确认不可用` : ""}${current && stale ? "；" : ""}${stale ? `${stale} 条旧记录需要复核` : ""}。其他平台仍为未知。`, unavailableStatus: "已确认不可用", staleUnavailable: "旧记录，需重新核对", settings: "查看地区与平台设置", stale: "信息可能已变化", source: "核对来源", checked: "核对日期", editor: "站长核对", types: { flatrate: "会员可看", free: "免费", ads: "广告可看", rent: "租赁", buy: "购买" } },
  ja: { library: "視聴ステータス", wish: "観たい", watching: "視聴を開始", completed: "視聴完了", progress: "視聴済み", remove: "リストから削除", nextEpisode: "次回放送", episode: "第{number}話", where: "配信サービス", series: "シリーズ視聴順", related: "関連作品", current: "現在", loading: "確認中", unknown: "この地域の配信情報はまだ確認されていません。未確認は配信なしを意味しません。", unavailable: (current: number, stale: number) => `${current ? `${current}件は配信なしを確認済み` : ""}${current && stale ? "。" : ""}${stale ? `${stale}件の旧情報は再確認が必要` : ""}。その他のサービスは未確認です。`, unavailableStatus: "配信なしを確認済み", staleUnavailable: "旧情報・再確認が必要", settings: "地域とサービスの設定", stale: "情報が変わっている可能性があります", source: "確認元", checked: "確認日", editor: "運営確認", types: { flatrate: "見放題", free: "無料", ads: "広告付き", rent: "レンタル", buy: "購入" } },
  en: { library: "My viewing status", wish: "Want to watch", watching: "Start watching", completed: "Mark completed", progress: "Watched", remove: "Remove from list", nextEpisode: "Next episode", episode: "Episode {number}", where: "Where to watch", series: "Series watch order", related: "Related titles", current: "Current", loading: "Checking", unknown: "Availability has not been verified for this region. Unknown does not mean unavailable.", unavailable: (current: number, stale: number) => `${current ? `${current} provider${current === 1 ? " is" : "s are"} confirmed unavailable` : ""}${current && stale ? "; " : ""}${stale ? `${stale} older record${stale === 1 ? " needs" : "s need"} rechecking` : ""}. Other providers remain unknown.`, unavailableStatus: "Confirmed unavailable", staleUnavailable: "Older record, recheck needed", settings: "Region and provider settings", stale: "This record may have changed", source: "Checked via", checked: "checked", editor: "site editor", types: { flatrate: "Subscription", free: "Free", ads: "Ad-supported", rent: "Rent", buy: "Buy" } },
} as const;

type DrawerData = {
  subjectId: number;
  state: UserSubjectState | null;
  availability: SubjectAvailability;
  episodeSchedule: EpisodeSchedule;
  series: SeriesResponse;
};

export function SubjectDrawer({
  subject,
  onClose,
  onLibraryStateChange,
}: {
  subject: Subject | null;
  onClose: () => void;
  onLibraryStateChange?: (state: UserSubjectState | null) => void;
}) {
  const { locale, copy, numberLocale } = useI18n();
  const text = DRAWER_TEXT[locale];
  const [data, setData] = useState<DrawerData | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!subject) return;
    let cancelled = false;
    const subjectId = subject.id;
    async function load() {
      try {
        const [libraryResponse, preferenceResponse, seriesResponse, episodeResponse] = await Promise.all([
          fetch(`/api/library/${subjectId}`, { cache: "no-store" }),
          fetch("/api/viewing-preferences", { cache: "no-store" }),
          fetch(`/api/series/${subjectId}`, { cache: "no-store" }),
          fetch(`/api/episodes/${subjectId}`, { cache: "no-store" }),
        ]);
        if (!libraryResponse.ok || !preferenceResponse.ok || !seriesResponse.ok || !episodeResponse.ok) throw new Error("load failed");
        const library = await libraryResponse.json() as { state: UserSubjectState | null };
        const preferenceData = await preferenceResponse.json() as { preferences: ViewingPreferences; detectedCountry: string | null };
        const country = preferenceData.preferences.temporaryCountry || preferenceData.preferences.homeCountry || preferenceData.detectedCountry || "JP";
        const availabilityResponse = await fetch(`/api/availability/${subjectId}?country=${country}`, { cache: "no-store" });
        if (!availabilityResponse.ok) throw new Error("availability failed");
        const availability = await availabilityResponse.json() as SubjectAvailability;
        const series = await seriesResponse.json() as SeriesResponse;
        const episodeSchedule = await episodeResponse.json() as EpisodeSchedule;
        if (!cancelled) setData({ subjectId, state: library.state, availability, episodeSchedule, series });
      } catch {
        if (!cancelled) setError(copy.unavailable);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [subject?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!subject) return null;
  const title = subjectTitle(subject, locale);
  const secondaryTitle = secondarySubjectTitle(subject, locale);
  const current = data?.subjectId === subject.id ? data : null;
  const unavailableProviders = current?.availability.unavailableProviders || [];
  const currentUnavailableCount = unavailableProviders.filter((record) => !record.stale).length;
  const staleUnavailableCount = unavailableProviders.length - currentUnavailableCount;
  const nextEpisode = current?.episodeSchedule.nextEpisode || null;
  const nextEpisodeTitle = nextEpisode ? (locale === "zh" ? nextEpisode.nameCn || nextEpisode.name : nextEpisode.name || nextEpisode.nameCn) : "";

  async function saveState(status: LibraryStatus | null, episodeProgress?: number) {
    if (busy || !subject) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/library/${subject.id}`, status ? {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, episodeProgress: episodeProgress ?? current?.state?.episodeProgress ?? 0 }),
      } : { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "save failed");
      const state = status ? result.state as UserSubjectState : null;
      setData((existing) => existing && existing.subjectId === subject.id ? { ...existing, state } : existing);
      onLibraryStateChange?.(state);
    } catch {
      setError(copy.unavailable);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="drawer-layer" role="dialog" aria-modal="true" aria-label={`${copy.details}: ${title}`}>
      <button className="drawer-backdrop" onClick={onClose} aria-label={copy.close} />
      <aside className="subject-drawer">
        <div className="drawer-toolbar">
          <p>{locale === "zh" ? "条目" : locale === "ja" ? "作品" : "Subject"} #{subject.id}</p>
          <button className="close-button" onClick={onClose} aria-label={copy.close}><X size={20} /></button>
        </div>
        <div className="drawer-lead">
          <div className="drawer-cover">
            <CoverImage subject={subject} sizes="180px" />
          </div>
          <div className="drawer-title">
            <ScoreRing score={subject.score} />
            <p>{subject.year || copy.unknownYear} · {localizePlatform(subject.platform, locale)}</p>
            <h2>{title}</h2>
            {secondaryTitle && <span>{secondaryTitle}</span>}
          </div>
        </div>
        <dl className="fact-grid">
          <div><dt>{copy.communityRank}</dt><dd>{subject.rank ? `#${subject.rank}` : "--"}</dd></div>
          <div><dt>{copy.voteCount}</dt><dd>{subject.votes ? subject.votes.toLocaleString(numberLocale) : "--"}</dd></div>
          <div><dt>{copy.episodes}</dt><dd>{subject.episodeCount ? `${subject.episodeCount} ${locale === "zh" ? "集" : locale === "ja" ? "話" : "eps"}` : "--"}</dd></div>
          <div><dt>{copy.airDate}</dt><dd>{subject.date || "--"}</dd></div>
        </dl>
        {nextEpisode?.airdate && <div className="drawer-next-episode"><CalendarClock size={18} /><span>{text.nextEpisode}</span><strong>{nextEpisode.airdate}</strong><small>{text.episode.replace("{number}", String(nextEpisode.sort))}{nextEpisodeTitle ? ` · ${nextEpisodeTitle}` : ""}</small></div>}
        <section className="drawer-library-section">
          <h3>{text.library}</h3>
          <div className="drawer-state-buttons">
            <button className={current?.state?.status === "wish" ? "is-active" : ""} disabled={busy} onClick={() => void saveState("wish")}><Bookmark size={16} />{text.wish}</button>
            <button className={current?.state?.status === "watching" ? "is-active" : ""} disabled={busy} onClick={() => void saveState("watching")}><Play size={16} />{text.watching}</button>
            <button className={current?.state?.status === "completed" ? "is-active" : ""} disabled={busy} onClick={() => void saveState("completed", subject.episodeCount ?? current?.state?.episodeProgress ?? 0)}><CheckCircle2 size={16} />{text.completed}</button>
          </div>
          {current?.state && (
            <div className="drawer-progress-row">
              <span>{text.progress}</span>
              <div><button disabled={busy || current.state.episodeProgress <= 0} onClick={() => void saveState(current.state!.status, Math.max(0, current.state!.episodeProgress - 1))} aria-label="-1"><Minus size={15} /></button><strong>{current.state.episodeProgress}<small> / {subject.episodeCount ?? "?"}</small></strong><button disabled={busy || (subject.episodeCount !== null && current.state.episodeProgress >= subject.episodeCount)} onClick={() => void saveState(current.state!.status === "wish" ? "watching" : current.state!.status, current.state!.episodeProgress + 1)} aria-label="+1"><Plus size={15} /></button></div>
              <button className="drawer-remove-state" disabled={busy} onClick={() => void saveState(null)} title={text.remove} aria-label={text.remove}><Trash2 size={16} /></button>
            </div>
          )}
          {error && <p className="drawer-inline-error">{error}</p>}
        </section>
        <section className="drawer-availability-section">
          <div className="drawer-availability-title"><h3>{text.where}</h3><span>{current?.availability.countryCode || "--"}</span></div>
          {!current && <p className="drawer-availability-loading"><span className="spinner" />{text.loading}</p>}
          {current?.availability.state === "unknown" && <div className="drawer-availability-unknown"><Tv2 size={18} /><p>{unavailableProviders.length ? text.unavailable(currentUnavailableCount, staleUnavailableCount) : text.unknown}</p><a href="/providers">{text.settings}</a></div>}
          {current?.availability.offers.map((offer) => (
            <a className="drawer-offer-row" href={offer.sourceUrl || offer.provider.homepageUrl} target="_blank" rel="noreferrer" key={`${offer.provider.id}-${offer.offerType}`} onClick={() => trackProviderClick({ subjectId: subject.id, providerId: offer.provider.id, countryCode: current.availability.countryCode, surface: "detail" })}>
              <span>{offer.provider.shortName.slice(0, 1)}</span>
              <div><strong>{offer.provider.name}</strong><small>{text.types[offer.offerType]} · {text.source} {offer.manual ? (locale === "ja" ? "運営確認" : locale === "en" ? "site editor" : "站长核对") : offer.source} · {text.checked} {offer.checkedAt.slice(0, 10)}{offer.stale ? ` · ${text.stale}` : ""}</small></div>
              <ExternalLink size={15} />
            </a>
          ))}
          {unavailableProviders.map((record) => (
            <a className={`drawer-unavailable-row ${record.stale ? "is-stale" : ""}`} href={record.sourceUrl || record.provider.homepageUrl} target="_blank" rel="noreferrer" key={record.provider.id}>
              <span><CircleX size={16} /></span>
              <div><strong>{record.provider.name}</strong><small>{record.stale ? text.staleUnavailable : text.unavailableStatus} · {text.source} {record.manual ? text.editor : record.source} · {text.checked} {record.checkedAt.slice(0, 10)}</small></div>
              <ExternalLink size={15} />
            </a>
          ))}
        </section>
        {current && current.series.timeline.length > 1 && <section className="drawer-series-section"><h3>{text.series}</h3><ol>{current.series.timeline.map((item, index) => <li className={item.current ? "is-current" : ""} key={item.subject.id}><span>{String(index + 1).padStart(2, "0")}</span><a href={item.subject.url} target="_blank" rel="noreferrer"><strong>{subjectTitle(item.subject, locale)}</strong><small>{item.subject.date || "--"}{item.current ? ` · ${text.current}` : ""}</small></a></li>)}</ol></section>}
        {current && current.series.related.length > 0 && <section className="drawer-series-section drawer-related-section"><h3>{text.related}</h3><div>{current.series.related.slice(0, 5).map((item) => <a href={item.subject.url} target="_blank" rel="noreferrer" key={item.subject.id}>{subjectTitle(item.subject, locale)}<ExternalLink size={11} /></a>)}</div></section>}
        <section className="drawer-section">
          <h3>{copy.introduction}</h3>
          <p>{subject.summary || copy.noSummary}</p>
        </section>
        <section className="drawer-section">
          <h3>{copy.tags}</h3>
          <div className="drawer-tags">{subject.tags.slice(0, 18).map((tag) => <span key={tag.name}>{localizeTag(tag.name, locale)}<small>{tag.count || ""}</small></span>)}</div>
        </section>
        <a className="bangumi-link" href={subject.url} target="_blank" rel="noreferrer">{copy.bangumiPage}<ExternalLink size={16} /></a>
      </aside>
    </div>
  );
}
