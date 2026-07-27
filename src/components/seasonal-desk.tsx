"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { Bot, Edit3, ExternalLink, RefreshCw, Save, ShieldCheck, Sparkles, Tv2, X } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { localizeTag, subjectTitle, useI18n } from "@/lib/i18n";
import type { Locale, SeasonReviewContent, SeasonalResponse, SeasonalSubject, Subject } from "@/lib/types";
import { CoverImage } from "./cover-image";
import { trackProviderClick } from "@/lib/client-events";

const SEASONS = [1, 4, 7, 10] as const;
const TEXT = {
  zh: { label: "SEASONAL VERDICT", subtitle: "季度新番锐评", g: "G老师如是说", n: "N老师如是说", gIntro: "GPT-5.6 Sol 综合条目事实与 Bangumi 社区观点", nIntro: "站长本人署名观点，不由 AI 代写", emptyG: "G老师正在备课，锐评尚未生成。", emptyN: "N老师还没开麦。", generate: "生成 G 评", regenerate: "重新生成", edit: "写 N 评", update: "编辑 N 评", verdict: "一句定调", watch: "已核对观看平台", adminOnly: "管理员编辑", headline: "标题", body: "正文", conclusion: "结论", highlights: "关键词（逗号分隔）", caution: "注意点（可选）", score: "评分（可选）", save: "保存", saving: "保存中", close: "关闭编辑器" },
  ja: { label: "SEASONAL VERDICT", subtitle: "シーズン新作・辛口レビュー", g: "G先生曰く", n: "N先生曰く", gIntro: "GPT-5.6 Sol が作品情報と Bangumi の声を総合", nIntro: "サイト主本人の署名レビュー。AIによる代筆なし", emptyG: "G先生は準備中です。", emptyN: "N先生はまだ語っていません。", generate: "G評を生成", regenerate: "再生成", edit: "N評を書く", update: "N評を編集", verdict: "ひとことで", watch: "確認済み配信サービス", adminOnly: "管理者編集", headline: "見出し", body: "本文", conclusion: "結論", highlights: "キーワード（カンマ区切り）", caution: "注意点（任意）", score: "評価（任意）", save: "保存", saving: "保存中", close: "エディターを閉じる" },
  en: { label: "SEASONAL VERDICT", subtitle: "Quarterly anime reviews", g: "Thus Spoke G", n: "Thus Spoke N", gIntro: "GPT-5.6 Sol synthesizes title facts and Bangumi community perspectives", nIntro: "Signed opinions by the site owner, never ghostwritten by AI", emptyG: "G is still preparing this review.", emptyN: "N has not weighed in yet.", generate: "Generate G review", regenerate: "Regenerate", edit: "Write N review", update: "Edit N review", verdict: "Bottom line", watch: "Confirmed providers", adminOnly: "Admin editor", headline: "Headline", body: "Review", conclusion: "Verdict", highlights: "Highlights (comma-separated)", caution: "Caution (optional)", score: "Score (optional)", save: "Save", saving: "Saving", close: "Close editor" },
} as const;

function initialSeason() {
  const now = new Date();
  const month = now.getMonth() + 1;
  return { year: now.getFullYear(), month: (month >= 10 ? 10 : month >= 7 ? 7 : month >= 4 ? 4 : 1) as 1 | 4 | 7 | 10 };
}

export function SeasonalDesk({ onOpenSubject }: { onOpenSubject?: (subject: Subject) => void } = {}) {
  const { locale } = useI18n();
  const text = TEXT[locale];
  const { data: session } = authClient.useSession();
  const [season, setSeason] = useState(initialSeason);
  const [source, setSource] = useState<"g" | "n">("g");
  const [loaded, setLoaded] = useState<{ key: string; data: SeasonalResponse } | null>(null);
  const [workingId, setWorkingId] = useState<number | null>(null);
  const [editor, setEditor] = useState<SeasonalSubject | null>(null);
  const [requestedEditId, setRequestedEditId] = useState<number | null>(null);
  const key = `${season.year}-${season.month}-${locale}`;
  const data = loaded?.key === key ? loaded.data : null;
  const isAdmin = session?.user.role === "admin";

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const [rawYear, rawMonth] = (params.get("season") || "").split("-");
    const nextYear = Number(rawYear);
    const nextMonth = Number(rawMonth);
    const editId = Number(params.get("edit"));
    const frame = window.requestAnimationFrame(() => {
      if (Number.isInteger(nextYear) && [1, 4, 7, 10].includes(nextMonth)) {
        setSeason({ year: nextYear, month: nextMonth as 1 | 4 | 7 | 10 });
      }
      if (params.get("critic") === "n" || params.get("critic") === "g") setSource(params.get("critic") as "g" | "n");
      if (Number.isInteger(editId) && editId > 0) setRequestedEditId(editId);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!isAdmin || source !== "n" || !requestedEditId || !data || editor) return;
    const subject = data.items.find((item) => item.id === requestedEditId);
    if (!subject) return;
    const frame = window.requestAnimationFrame(() => {
      setEditor(subject);
      setRequestedEditId(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [data, editor, isAdmin, requestedEditId, source]);

  useEffect(() => {
    let active = true;
    fetch(`/api/seasonal?year=${season.year}&month=${season.month}&locale=${locale}`)
      .then((response) => response.ok ? response.json() as Promise<SeasonalResponse> : Promise.reject(new Error("load failed")))
      .then((next) => { if (active) setLoaded({ key, data: next }); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [key, locale, season.month, season.year]);

  async function generate(subjectId: number) {
    setWorkingId(subjectId);
    try {
      const response = await fetch("/api/seasonal/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subjectId, year: season.year, month: season.month }),
      });
      if (!response.ok) throw new Error((await response.json()).error || "Generation failed");
      const refreshed = await fetch(`/api/seasonal?year=${season.year}&month=${season.month}&locale=${locale}`).then((item) => item.json());
      setLoaded({ key, data: refreshed });
    } finally {
      setWorkingId(null);
    }
  }

  const years = useMemo(() => [initialSeason().year, initialSeason().year - 1, initialSeason().year - 2], []);

  return (
    <section className="seasonal-zone" id="seasonal">
      <div className="seasonal-heading">
        <div><div className="section-label"><span>03</span> {text.label}</div><h2>N老师如是说</h2><p>{text.subtitle}</p></div>
        <div className="season-picker">
          <select value={season.year} onChange={(event) => setSeason({ ...season, year: Number(event.target.value) })} aria-label="Year">
            {years.map((year) => <option key={year}>{year}</option>)}
          </select>
          <div>{SEASONS.map((month) => <button key={month} aria-pressed={season.month === month} onClick={() => setSeason({ ...season, month })}>{month}月</button>)}</div>
        </div>
      </div>
      <div className="critic-tabs">
        <button aria-pressed={source === "g"} onClick={() => setSource("g")}><Bot size={17} /><span><strong>{text.g}</strong><small>{text.gIntro}</small></span></button>
        <button aria-pressed={source === "n"} onClick={() => setSource("n")}><ShieldCheck size={17} /><span><strong>{text.n}</strong><small>{text.nIntro}</small></span></button>
      </div>
      <div className="season-review-grid">
        {(data?.items || []).slice(0, 9).map((subject) => {
          const review = source === "g" ? subject.gReview : subject.nReview;
          return (
            <article className="season-review" key={subject.id}>
              <div className="season-review-cover">
                {onOpenSubject ? (
                  <button className="cover-button" onClick={() => onOpenSubject(subject)} aria-label={subjectTitle(subject, locale)}>
                    <CoverImage subject={subject} sizes="110px" eager />
                  </button>
                ) : (
                  <CoverImage subject={subject} sizes="110px" eager />
                )}
              </div>
              <div className="season-review-copy">
                <div className="season-review-title">
                  <span>{subject.year} · {review?.score !== null && review?.score !== undefined ? `${review.source.toUpperCase()} ${review.score.toFixed(1)}` : `BGM ${subject.score.toFixed(1)}`}</span>
                  {onOpenSubject ? (
                    <button className="title-button" onClick={() => onOpenSubject(subject)}><h3>{subjectTitle(subject, locale)}</h3></button>
                  ) : (
                    <h3>{subjectTitle(subject, locale)}</h3>
                  )}
                </div>
                {review ? (
                  <>
                    <h4>{review.content.headline}</h4>
                    <p>{review.content.body}</p>
                    <div className="season-verdict"><small>{text.verdict}</small><strong>{review.content.verdict}</strong></div>
                    <div className="season-highlights">{review.content.highlights.map((tag) => <span key={tag}>{localizeTag(tag, locale)}</span>)}</div>
                  </>
                ) : <p className="season-empty">{source === "g" ? text.emptyG : text.emptyN}</p>}
                {subject.availability?.offers[0] && <a className="season-watch-link" href={subject.availability.offers[0].sourceUrl || subject.availability.offers[0].provider.homepageUrl} target="_blank" rel="noreferrer" onClick={() => trackProviderClick({ subjectId: subject.id, providerId: subject.availability!.offers[0].provider.id, countryCode: subject.availability!.countryCode, surface: "seasonal" })} title={text.watch}><Tv2 size={13} /><span>{subject.availability.offers[0].provider.shortName}</span><ExternalLink size={11} /></a>}
                {isAdmin && source === "g" && <button className="critic-admin-action" disabled={workingId === subject.id} onClick={() => generate(subject.id)}>{workingId === subject.id ? <RefreshCw className="spin-icon" size={14} /> : <Sparkles size={14} />}{review ? text.regenerate : text.generate}</button>}
                {isAdmin && source === "n" && <button className="critic-admin-action" onClick={() => setEditor(subject)}><Edit3 size={14} />{review ? text.update : text.edit}</button>}
              </div>
            </article>
          );
        })}
      </div>
      {!data && <div className="season-loading">季節のページを準備しています…</div>}
      {editor && <NReviewEditor subject={editor} year={season.year} month={season.month} locale={locale} text={text} onClose={() => setEditor(null)} onSaved={async () => {
        const refreshed = await fetch(`/api/seasonal?year=${season.year}&month=${season.month}&locale=${locale}`).then((item) => item.json());
        setLoaded({ key, data: refreshed });
        setEditor(null);
      }} />}
    </section>
  );
}

function NReviewEditor({ subject, year, month, locale, text, onClose, onSaved }: {
  subject: SeasonalSubject;
  year: number;
  month: 1 | 4 | 7 | 10;
  locale: Locale;
  text: typeof TEXT[Locale];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const existing = subject.nReview?.contentLocale === locale ? subject.nReview.content : null;
  const [headline, setHeadline] = useState(existing?.headline || "");
  const [body, setBody] = useState(existing?.body || "");
  const [verdict, setVerdict] = useState(existing?.verdict || "");
  const [highlights, setHighlights] = useState(existing?.highlights.join(", ") || "");
  const [caution, setCaution] = useState(existing?.caution || "");
  const [score, setScore] = useState(subject.nReview?.score?.toString() || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const content: SeasonReviewContent = {
      headline,
      body,
      verdict,
      highlights: highlights.split(/[,，、]/).map((item) => item.trim()).filter(Boolean).slice(0, 4),
      caution: caution.trim() || null,
    };
    try {
      const response = await fetch("/api/seasonal/n-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subjectId: subject.id, year, month, locale, content, score: score ? Number(score) : null }),
      });
      if (!response.ok) throw new Error((await response.json()).error || "Save failed");
      await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="critic-editor-layer" role="dialog" aria-modal="true" aria-label={text.adminOnly}>
      <button className="account-backdrop" onClick={onClose} aria-label={text.close} />
      <form className="critic-editor" onSubmit={submit}>
        <header><div><small>{text.adminOnly} / {locale.toUpperCase()}</small><h3>{subjectTitle(subject, locale)}</h3></div><button type="button" onClick={onClose} aria-label={text.close}><X size={19} /></button></header>
        <label><span>{text.headline}</span><input value={headline} onChange={(event) => setHeadline(event.target.value)} required minLength={2} maxLength={80} /></label>
        <label><span>{text.body}</span><textarea value={body} onChange={(event) => setBody(event.target.value)} required minLength={10} maxLength={420} rows={6} /></label>
        <label><span>{text.conclusion}</span><input value={verdict} onChange={(event) => setVerdict(event.target.value)} required minLength={2} maxLength={100} /></label>
        <div className="critic-editor-row"><label><span>{text.highlights}</span><input value={highlights} onChange={(event) => setHighlights(event.target.value)} required /></label><label><span>{text.score}</span><input type="number" min="0" max="10" step="0.1" value={score} onChange={(event) => setScore(event.target.value)} /></label></div>
        <label><span>{text.caution}</span><input value={caution} onChange={(event) => setCaution(event.target.value)} maxLength={120} /></label>
        {error && <p className="account-error">{error}</p>}
        <button className="account-submit" disabled={saving}><Save size={16} />{saving ? text.saving : text.save}</button>
      </form>
    </div>
  );
}
