"use client";

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { BellRing, Check, CircleDollarSign, ExternalLink, EyeOff, MapPin, RefreshCw, Save, Star, Tv2 } from "lucide-react";
import { subjectTitle, useI18n } from "@/lib/i18n";
import type { AvailabilityMode, OfferType, ProviderOverview, StreamingProvider, Subject, ViewingPreferences } from "@/lib/types";
import { WorkspaceFooter, WorkspaceHeader } from "./workspace-header";
import { trackProviderClick } from "@/lib/client-events";
import { SubjectDrawer } from "./subject-drawer";

const COUNTRIES = ["CN", "JP", "US", "HK", "TW"] as const;
const OFFER_TYPES: OfferType[] = ["flatrate", "free", "ads", "rent", "buy"];
const TEXT = {
  zh: {
    eyebrow: "WATCH ACCESS / 配信サービス", title: "观看平台", subtitle: "按你所在的地区整理片单中的正版观看选择。",
    region: "使用地区", home: "常住地区", temporary: "本次所在地区", noTemporary: "与常住地区相同", detected: "网络地区建议",
    mode: "推荐中的平台条件", modes: { ignore: "不参与排序", prefer: "优先可看", require: "只推荐已确认可看" },
    offerPreference: "观看方式偏好", offerNote: "所选方式会在推荐中优先；不选择则不限制观看方式。", offerTypes: { flatrate: "会员", free: "免费", ads: "广告可看", rent: "租赁", buy: "购买" },
    notifications: "站内提醒", notificationNote: "分别控制新一话播出和片单新增正版平台的提醒。", episodeAlerts: "新一话播出", availabilityAlerts: "新增观看平台",
    subscriptions: "常用平台", subscriptionsNote: "常用平台会在推荐时获得额外优先级。隐藏的平台不会出现在结果中。",
    preferred: "设为常用", hidden: "隐藏平台", coverage: "我的片单覆盖", tracked: "想看与在看", known: "已核对可看", unknown: "平台数据未知",
    coveredTitles: "可看作品",
    emptyCoverage: "当前片单还没有已核对的平台记录。未知不代表该地区不可观看。",
    stale: "条信息需要复核", flatrate: "会员可看", free: "免费或广告可看", save: "保存设置", saved: "设置已保存", saving: "正在保存",
    checked: "最近核对", editor: "站长核对",
    loading: "正在核对平台数据", failed: "平台数据暂时无法加载。", source: "平台信息仅显示已核对记录；版权可能变化，请以平台页面为准。",
    unsaved: "有未保存的修改", useDetected: "改用建议地区", unknownListTitle: "平台数据未知的作品", unknownHint: "打开详情页可以提交你确认过的观看平台，站长核对后会展示给所有人。",
    credits: "DATA CREDITS / 数据来源", automaticCredit: "本页自动观看平台数据由 JustWatch 提供，并通过 TMDB Watch Providers API 获取。", sourceLinks: "官方数据来源",
    countries: { CN: "中国大陆", JP: "日本", US: "美国", HK: "中国香港", TW: "中国台湾" },
  },
  ja: {
    eyebrow: "WATCH ACCESS / 配信サービス", title: "配信サービス", subtitle: "お住まいの地域に合わせて、正規の視聴先を整理します。",
    region: "利用地域", home: "居住地域", temporary: "現在の地域", noTemporary: "居住地域と同じ", detected: "接続地域の候補",
    mode: "推薦時の配信条件", modes: { ignore: "順位に反映しない", prefer: "視聴可能を優先", require: "確認済みのみ" },
    offerPreference: "視聴方法の希望", offerNote: "選択した方法を推薦で優先します。未選択の場合は視聴方法を限定しません。", offerTypes: { flatrate: "見放題", free: "無料", ads: "広告付き", rent: "レンタル", buy: "購入" },
    notifications: "サイト内通知", notificationNote: "新しいエピソードと配信サービス追加の通知を個別に設定します。", episodeAlerts: "新エピソード", availabilityAlerts: "配信サービス追加",
    subscriptions: "よく使うサービス", subscriptionsNote: "よく使うサービスを推薦で優先し、非表示のサービスは結果から除外します。",
    preferred: "よく使う", hidden: "非表示", coverage: "マイリストの配信状況", tracked: "観たい・視聴中", known: "視聴先を確認済み", unknown: "配信情報が未確認",
    coveredTitles: "視聴できる作品",
    emptyCoverage: "マイリストには確認済みの配信情報がまだありません。未確認は配信なしを意味しません。",
    stale: "件は再確認が必要", flatrate: "見放題", free: "無料・広告付き", save: "設定を保存", saved: "保存しました", saving: "保存中",
    checked: "最終確認", editor: "運営確認",
    loading: "配信情報を確認しています", failed: "配信情報を読み込めませんでした。", source: "確認できた情報のみ表示します。最新の配信状況は各サービスでご確認ください。",
    unsaved: "未保存の変更があります", useDetected: "候補地域を使う", unknownListTitle: "配信情報が未確認の作品", unknownHint: "詳細ページから確認済みの配信先を報告できます。運営の確認後に全員へ公開されます。",
    credits: "DATA CREDITS / データ出典", automaticCredit: "このページの自動配信情報は JustWatch により提供され、TMDB Watch Providers API を通じて取得しています。", sourceLinks: "公式データ提供元",
    countries: { CN: "中国大陸", JP: "日本", US: "アメリカ", HK: "香港", TW: "台湾" },
  },
  en: {
    eyebrow: "WATCH ACCESS / 配信サービス", title: "Where to watch", subtitle: "Official viewing options for your list, checked for your region.",
    region: "Viewing region", home: "Home region", temporary: "Current region", noTemporary: "Same as home region", detected: "Network region suggestion",
    mode: "Availability in recommendations", modes: { ignore: "Ignore availability", prefer: "Prefer available", require: "Confirmed available only" },
    offerPreference: "Viewing preference", offerNote: "Selected access types are prioritized. Leave all clear to accept any viewing type.", offerTypes: { flatrate: "Subscription", free: "Free", ads: "With ads", rent: "Rent", buy: "Buy" },
    notifications: "In-app alerts", notificationNote: "Control episode releases and newly verified providers separately.", episodeAlerts: "New episodes", availabilityAlerts: "New providers",
    subscriptions: "Preferred services", subscriptionsNote: "Preferred services receive a ranking boost. Hidden services are omitted from results.",
    preferred: "Mark preferred", hidden: "Hide service", coverage: "Coverage for my list", tracked: "Want to watch and watching", known: "Confirmed available", unknown: "Availability unknown",
    coveredTitles: "Available titles",
    emptyCoverage: "There are no confirmed provider records for your list yet. Unknown does not mean unavailable.",
    stale: "records need rechecking", flatrate: "Included with subscription", free: "Free or ad-supported", save: "Save settings", saved: "Settings saved", saving: "Saving",
    checked: "Last checked", editor: "site editor",
    loading: "Checking provider data", failed: "Provider data could not be loaded.", source: "Only verified records are shown. Rights can change, so confirm on the provider site.",
    unsaved: "Unsaved changes", useDetected: "Use suggested region", unknownListTitle: "Titles without provider data", unknownHint: "Open a title to report a provider you have confirmed; verified reports become visible to everyone.",
    credits: "DATA CREDITS / SOURCES", automaticCredit: "Automated streaming availability on this page is provided by JustWatch through the TMDB Watch Providers API.", sourceLinks: "Official data sources",
    countries: { CN: "Mainland China", JP: "Japan", US: "United States", HK: "Hong Kong", TW: "Taiwan" },
  },
} as const;

type PreferenceResponse = { preferences: ViewingPreferences; detectedCountry: string | null };

const DEFAULT_PREFERENCES: ViewingPreferences = {
  homeCountry: "JP",
  temporaryCountry: null,
  preferredProviders: [],
  hiddenProviders: [],
  availabilityMode: "prefer",
  preferredOfferTypes: [],
  episodeNotificationsEnabled: true,
  availabilityNotificationsEnabled: true,
};

function activeCountry(preferences: ViewingPreferences): string {
  return preferences.temporaryCountry || preferences.homeCountry || "JP";
}

export function ProvidersDesk({ subjectCount, archiveDate }: { subjectCount: number; archiveDate: string | null }) {
  const { locale } = useI18n();
  const text = TEXT[locale];
  const [preferences, setPreferences] = useState<ViewingPreferences | null>(null);
  const [detectedCountry, setDetectedCountry] = useState<string | null>(null);
  const [overview, setOverview] = useState<ProviderOverview | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [savedSnapshot, setSavedSnapshot] = useState("");
  const [error, setError] = useState("");
  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(null);
  const country = activeCountry(preferences || DEFAULT_PREFERENCES);
  const loading = Boolean(preferences) && overview?.countryCode !== country;
  const dirty = Boolean(preferences && savedSnapshot && JSON.stringify(preferences) !== savedSnapshot);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/viewing-preferences", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("preferences failed");
        return response.json() as Promise<PreferenceResponse>;
      })
      .then((result) => {
        if (cancelled) return;
        const detected = COUNTRIES.includes(result.detectedCountry as typeof COUNTRIES[number]) ? result.detectedCountry : null;
        setDetectedCountry(detected);
        const loadedPreferences = {
          ...result.preferences,
          homeCountry: result.preferences.homeCountry || detected || "JP",
        };
        setPreferences(loadedPreferences);
        setSavedSnapshot(JSON.stringify(loadedPreferences));
      })
      .catch(() => { if (!cancelled) setError(text.failed); });
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!preferences) return;
    let cancelled = false;
    fetch(`/api/providers?country=${country}`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("providers failed");
        return response.json() as Promise<ProviderOverview>;
      })
      .then((result) => { if (!cancelled) setOverview(result); })
      .catch(() => { if (!cancelled) setError(text.failed); })
    return () => { cancelled = true; };
  }, [country, Boolean(preferences)]); // eslint-disable-line react-hooks/exhaustive-deps

  const providers = overview?.providers || [];
  const coverageByProvider = useMemo(() => new Map((overview?.coverage || []).map((item) => [item.provider.id, item])), [overview]);
  const usesTmdbWatchProviders = overview?.attributionSources?.includes("tmdb-justwatch") || false;

  function updateProvider(provider: StreamingProvider, action: "preferred" | "hidden") {
    if (!preferences) return;
    const preferred = new Set(preferences.preferredProviders);
    const hidden = new Set(preferences.hiddenProviders);
    if (action === "preferred") {
      hidden.delete(provider.id);
      if (preferred.has(provider.id)) preferred.delete(provider.id);
      else preferred.add(provider.id);
    } else {
      preferred.delete(provider.id);
      if (hidden.has(provider.id)) hidden.delete(provider.id);
      else hidden.add(provider.id);
    }
    setSaved(false);
    setPreferences({ ...preferences, preferredProviders: [...preferred], hiddenProviders: [...hidden] });
  }

  function toggleOfferType(offerType: OfferType) {
    if (!preferences) return;
    const selected = new Set(preferences.preferredOfferTypes);
    if (selected.has(offerType)) selected.delete(offerType);
    else selected.add(offerType);
    setPreference({ preferredOfferTypes: OFFER_TYPES.filter((item) => selected.has(item)) });
  }

  async function save() {
    if (!preferences || saving) return;
    setSaving(true);
    setSaved(false);
    setError("");
    try {
      const response = await fetch("/api/viewing-preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(preferences),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "save failed");
      setPreferences(result.preferences as ViewingPreferences);
      setSavedSnapshot(JSON.stringify(result.preferences));
      setSaved(true);
    } catch {
      setError(text.failed);
    } finally {
      setSaving(false);
    }
  }

  function setPreference(patch: Partial<ViewingPreferences>) {
    if (!preferences) return;
    setSaved(false);
    setPreferences({ ...preferences, ...patch });
  }

  return (
    <div className={`app-shell locale-${locale}`}>
      <WorkspaceHeader active="providers" subjectCount={subjectCount} />
      <main className="workspace tracking-workspace providers-workspace">
        <section className="tracking-heading">
          <div><small>{text.eyebrow}</small><h1>{text.title}</h1><p>{text.subtitle}</p></div>
          <button className="provider-save" onClick={() => void save()} disabled={!preferences || saving}>
            {saving ? <RefreshCw className="spin-icon" size={16} /> : saved ? <Check size={16} /> : <Save size={16} />}
            {saving ? text.saving : saved ? text.saved : text.save}
          </button>
        </section>

        {error && <p className="tracking-error">{error}</p>}
        {!preferences && !error && <div className="tracking-empty"><span className="spinner" />{text.loading}</div>}
        {preferences && (
          <>
            <section className="provider-settings-band">
              <div className="provider-section-title"><MapPin size={18} /><div><small>01 / REGION</small><h2>{text.region}</h2></div></div>
              <div className="provider-region-fields">
                <label><span>{text.home}</span><select value={preferences.homeCountry || "JP"} onChange={(event) => setPreference({ homeCountry: event.target.value })}>{COUNTRIES.map((code) => <option key={code} value={code}>{text.countries[code]}</option>)}</select></label>
                <label><span>{text.temporary}</span><select value={preferences.temporaryCountry || ""} onChange={(event) => setPreference({ temporaryCountry: event.target.value || null })}><option value="">{text.noTemporary}</option>{COUNTRIES.map((code) => <option key={code} value={code}>{text.countries[code]}</option>)}</select></label>
                {detectedCountry && (
                  <p>
                    {text.detected}: <b>{text.countries[detectedCountry as keyof typeof text.countries] || detectedCountry}</b>
                    {detectedCountry !== preferences.homeCountry && <button className="provider-use-detected" onClick={() => setPreference({ homeCountry: detectedCountry })}>{text.useDetected}</button>}
                  </p>
                )}
              </div>
            </section>

            <section className="provider-settings-band provider-mode-band">
              <div className="provider-section-title"><Tv2 size={18} /><div><small>02 / RANKING MODE</small><h2>{text.mode}</h2></div></div>
              <div className="provider-mode" role="radiogroup">
                {(["ignore", "prefer", "require"] as AvailabilityMode[]).map((mode) => <button key={mode} role="radio" aria-checked={preferences.availabilityMode === mode} onClick={() => setPreference({ availabilityMode: mode })}>{text.modes[mode]}</button>)}
              </div>
            </section>

            <section className="provider-settings-band">
              <div className="provider-section-title"><CircleDollarSign size={18} /><div><small>03 / ACCESS TYPE</small><h2>{text.offerPreference}</h2></div></div>
              <div className="provider-choice-area">
                <p>{text.offerNote}</p>
                <div className="provider-check-grid">
                  {OFFER_TYPES.map((offerType) => <label key={offerType}><input type="checkbox" checked={preferences.preferredOfferTypes.includes(offerType)} onChange={() => toggleOfferType(offerType)} /><span>{text.offerTypes[offerType]}</span></label>)}
                </div>
              </div>
            </section>

            <section className="provider-settings-band">
              <div className="provider-section-title"><BellRing size={18} /><div><small>04 / NOTIFICATIONS</small><h2>{text.notifications}</h2></div></div>
              <div className="provider-choice-area">
                <p>{text.notificationNote}</p>
                <div className="provider-check-grid provider-notification-grid">
                  <label><input type="checkbox" checked={preferences.episodeNotificationsEnabled} onChange={(event) => setPreference({ episodeNotificationsEnabled: event.target.checked })} /><span>{text.episodeAlerts}</span></label>
                  <label><input type="checkbox" checked={preferences.availabilityNotificationsEnabled} onChange={(event) => setPreference({ availabilityNotificationsEnabled: event.target.checked })} /><span>{text.availabilityAlerts}</span></label>
                </div>
              </div>
            </section>

            <section className="provider-list-section">
              <header><div><small>05 / SERVICES</small><h2>{text.subscriptions}</h2><p>{text.subscriptionsNote}</p></div><strong>{text.countries[country as keyof typeof text.countries] || country}</strong></header>
              <div className="provider-list">
                {providers.map((provider, index) => {
                  const coverage = coverageByProvider.get(provider.id);
                  const preferred = preferences.preferredProviders.includes(provider.id);
                  const hidden = preferences.hiddenProviders.includes(provider.id);
                  return (
                    <article className={`provider-row ${hidden ? "is-hidden" : ""}`} key={provider.id}>
                      <span className={`provider-swatch swatch-${index % 6}`}>{provider.shortName.slice(0, 1)}</span>
                      <div>
                        <strong>{provider.name}</strong>
                        <a href={provider.homepageUrl} target="_blank" rel="noreferrer" onClick={() => trackProviderClick({ subjectId: null, providerId: provider.id, countryCode: country, surface: "providers" })}>{provider.shortName}<ExternalLink size={11} /></a>
                        <i className="provider-cover-bar" aria-hidden="true"><b style={{ width: `${Math.min(100, Math.round(((coverage?.subjectCount || 0) / Math.max(1, overview?.trackedSubjectCount || 0)) * 100))}%` }} /></i>
                      </div>
                      <p>{coverage ? `${coverage.subjectCount} / ${overview?.trackedSubjectCount || 0}` : `0 / ${overview?.trackedSubjectCount || 0}`}</p>
                      <div className="provider-row-actions">
                        <button className={preferred ? "is-active" : ""} onClick={() => updateProvider(provider, "preferred")} title={text.preferred} aria-label={`${text.preferred}: ${provider.name}`} aria-pressed={preferred}><Star size={16} fill={preferred ? "currentColor" : "none"} /></button>
                        <button className={hidden ? "is-active is-danger" : ""} onClick={() => updateProvider(provider, "hidden")} title={text.hidden} aria-label={`${text.hidden}: ${provider.name}`} aria-pressed={hidden}><EyeOff size={16} /></button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>

            <section className="provider-coverage-section">
              <header><div><small>06 / COVERAGE</small><h2>{text.coverage}</h2></div><span>{text.countries[country as keyof typeof text.countries] || country}</span></header>
              <div className="provider-coverage-summary">
                <div><span>{text.tracked}</span><strong>{overview?.trackedSubjectCount || 0}</strong></div>
                <div><span>{text.known}</span><strong>{overview?.knownSubjectCount || 0}</strong></div>
                <div><span>{text.unknown}</span><strong>{overview?.unknownSubjectCount || 0}</strong></div>
              </div>
              {loading && <div className="tracking-empty"><span className="spinner" />{text.loading}</div>}
              {!loading && !overview?.coverage.length && <p className="provider-unknown-note">{text.emptyCoverage}</p>}
              {!loading && Boolean(overview?.coverage.length) && <div className="provider-coverage-table">{overview?.coverage.map((item) => <div key={item.provider.id}><strong>{item.provider.name}</strong><span>{item.subjectCount} / {overview.trackedSubjectCount}</span><div className="provider-covered-titles" aria-label={text.coveredTitles}>{item.subjects.slice(0, 4).map((subject) => <button key={subject.id} onClick={() => setSelectedSubject(subject)}>{subjectTitle(subject, locale)}</button>)}{item.subjects.length > 4 && <small>+{item.subjects.length - 4}</small>}</div><small>{item.flatrateCount} {text.flatrate} · {item.freeCount} {text.free}{item.staleCount ? ` · ${item.staleCount} ${text.stale}` : ""}<br />{text.checked} {item.checkedAt?.slice(0, 10) || "--"} · {item.sources.map((source) => source === "admin" ? text.editor : source).join(" / ")}</small></div>)}</div>}
              {!loading && Boolean(overview?.unknownSubjects?.length) && (
                <div className="provider-unknown-list">
                  <header><strong>{text.unknownListTitle}</strong><span>{overview?.unknownSubjectCount}</span></header>
                  <div>{overview?.unknownSubjects.map((subject) => <button key={subject.id} onClick={() => setSelectedSubject(subject)}>{subjectTitle(subject, locale)}</button>)}</div>
                  <p>{text.unknownHint}</p>
                </div>
              )}
              <p className="provider-source-note">{text.source}</p>
              {usesTmdbWatchProviders && (
                <aside className="provider-attribution" aria-label={text.credits}>
                  <div>
                    <small>{text.credits}</small>
                    <a className="provider-tmdb-logo" href="https://www.themoviedb.org/" target="_blank" rel="noreferrer" aria-label="TMDB">
                      <Image src="/tmdb-logo.svg" alt="TMDB" width={137} height={18} />
                    </a>
                  </div>
                  <div>
                    <p>{text.automaticCredit}</p>
                    <p className="provider-tmdb-notice">This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
                    <nav aria-label={text.sourceLinks}><a href="https://www.justwatch.com/" target="_blank" rel="noreferrer">JustWatch <ExternalLink size={11} /></a><a href="https://www.themoviedb.org/" target="_blank" rel="noreferrer">TMDB <ExternalLink size={11} /></a></nav>
                  </div>
                </aside>
              )}
            </section>
          </>
        )}
      </main>
      {dirty && (
        <div className="provider-dirty-bar" role="status">
          <span>{text.unsaved}</span>
          <button onClick={() => void save()} disabled={saving}>{saving ? <RefreshCw className="spin-icon" size={14} /> : <Save size={14} />}{saving ? text.saving : text.save}</button>
        </div>
      )}
      <WorkspaceFooter archiveDate={archiveDate} />
      <SubjectDrawer subject={selectedSubject} onClose={() => setSelectedSubject(null)} />
    </div>
  );
}
