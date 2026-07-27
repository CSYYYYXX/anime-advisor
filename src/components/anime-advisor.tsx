"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, Check, RotateCcw, Search, SlidersHorizontal, Sparkles } from "lucide-react";
import { localizeTag, useI18n } from "@/lib/i18n";
import type { DiscoverResponse, LibraryResponse, LibraryStatus, RecommendationFilters, RecommendationResponse, Subject, UserSubjectState } from "@/lib/types";
import { SubjectCard } from "./subject-card";
import { SubjectDrawer } from "./subject-drawer";
import { EntranceSequence } from "./entrance-sequence";
import { MascotLoading } from "./mascot-loading";
import { SeasonalDesk } from "./seasonal-desk";
import { WorkspaceFooter, WorkspaceHeader } from "./workspace-header";

const DEFAULT_FILTERS: RecommendationFilters = { era: "any", length: "any", platform: "any", minScore: 0 };
function loadNumberList(key: string): number[] {
  try {
    return JSON.parse(localStorage.getItem(key) || "[]") as number[];
  } catch {
    return [];
  }
}

export function AnimeAdvisor() {
  const { locale, copy } = useI18n();
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<RecommendationFilters>(DEFAULT_FILTERS);
  const [discover, setDiscover] = useState<DiscoverResponse | null>(null);
  const [result, setResult] = useState<RecommendationResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Subject | null>(null);
  const [libraryStates, setLibraryStates] = useState<Record<number, LibraryStatus>>({});
  const [filterOpen, setFilterOpen] = useState(false);
  const resultsRef = useRef<HTMLElement>(null);

  useEffect(() => {
    fetch("/api/discover")
      .then(async (response) => {
        if (!response.ok) throw new Error("load failed");
        return response.json() as Promise<DiscoverResponse>;
      })
      .then(setDiscover)
      .catch(() => setDiscover(null));
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadLibrary() {
      try {
        const response = await fetch("/api/library", { cache: "no-store" });
        if (!response.ok) throw new Error("library failed");
        let data = await response.json() as LibraryResponse;
        const existing = new Set(data.items.map((item) => item.subjectId));
        const legacySaved = loadNumberList("anime-advisor-saved");
        const legacyDismissed = new Set(loadNumberList("anime-advisor-dismissed"));
        const migrations = new Map<number, LibraryStatus>();
        legacySaved.forEach((subjectId) => { if (!existing.has(subjectId)) migrations.set(subjectId, "wish"); });
        legacyDismissed.forEach((subjectId) => { if (!existing.has(subjectId)) migrations.set(subjectId, "not_interested"); });
        if (migrations.size) {
          const migrated = await fetch("/api/library/bulk", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ items: [...migrations].map(([subjectId, status]) => ({ subjectId, status })) }),
          });
          if (migrated.ok) {
            const refreshed = await fetch("/api/library", { cache: "no-store" });
            if (refreshed.ok) data = await refreshed.json() as LibraryResponse;
            localStorage.removeItem("anime-advisor-saved");
            localStorage.removeItem("anime-advisor-dismissed");
          }
        } else {
          localStorage.removeItem("anime-advisor-saved");
          localStorage.removeItem("anime-advisor-dismissed");
        }
        if (!cancelled) setLibraryStates(Object.fromEntries(data.items.map((item) => [item.subjectId, item.status])));
      } catch {
        // Recommendations remain usable while the account library is temporarily unavailable.
      }
    }
    void loadLibrary();
    return () => { cancelled = true; };
  }, []);

  const dismissed = useMemo(() => Object.entries(libraryStates).filter(([, status]) => status === "not_interested").map(([id]) => Number(id)), [libraryStates]);
  const saved = useMemo(() => Object.entries(libraryStates).filter(([, status]) => status === "wish").map(([id]) => Number(id)), [libraryStates]);
  const watching = useMemo(() => Object.entries(libraryStates).filter(([, status]) => status === "watching").map(([id]) => Number(id)), [libraryStates]);

  const visibleRecommendations = useMemo(
    () => result?.recommendations.filter((subject) => !dismissed.includes(subject.id)) || [],
    [result, dismissed],
  );

  async function submit(event?: FormEvent, prompt = query) {
    event?.preventDefault();
    const clean = prompt.trim();
    if (clean.length < 2 || loading) return;
    setQuery(clean);
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: clean, filters, excludedIds: dismissed, locale }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || copy.unavailable);
      setResult(data as RecommendationResponse);
      window.setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.unavailable);
    } finally {
      setLoading(false);
    }
  }

  async function setLibraryState(subjectId: number, status: LibraryStatus | null): Promise<void> {
    const previous = libraryStates[subjectId];
    setLibraryStates((current) => {
      const next = { ...current };
      if (status) next[subjectId] = status;
      else delete next[subjectId];
      return next;
    });
    try {
      const response = await fetch(`/api/library/${subjectId}`, status ? {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      } : { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "save failed");
      if (status && data.state) {
        setLibraryStates((current) => ({ ...current, [subjectId]: (data.state as UserSubjectState).status }));
      }
    } catch {
      setLibraryStates((current) => {
        const next = { ...current };
        if (previous) next[subjectId] = previous;
        else delete next[subjectId];
        return next;
      });
      setError(copy.unavailable);
    }
  }

  function dismiss(subject: Subject) {
    void setLibraryState(subject.id, "not_interested");
  }

  function toggleSaved(subject: Subject) {
    void setLibraryState(subject.id, libraryStates[subject.id] === "wish" ? null : "wish");
  }

  function startWatching(subject: Subject) {
    if (libraryStates[subject.id] === "watching") return;
    void setLibraryState(subject.id, "watching");
  }

  function reset() {
    setResult(null);
    setQuery("");
    setError(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetForLanguage() {
    setResult(null);
    setSelected(null);
    setError(null);
  }

  const activeFilterCount = Object.entries(filters).filter(([key, value]) => value !== DEFAULT_FILTERS[key as keyof RecommendationFilters]).length;

  return (
    <div className={`app-shell locale-${locale}`}>
      <EntranceSequence />
      <WorkspaceHeader active="desk" subjectCount={discover?.subjectCount} databaseReady={discover?.databaseReady} onLocaleChange={resetForLanguage} onBrandClick={reset} />

      <main id="top" className="workspace">
        <section className="query-zone">
          <div className="section-label"><span>01</span> RECOMMENDATION BRIEF</div>
          <h1 className="advisor-title">{copy.advisorTitle}</h1>
          <form className="query-form" onSubmit={(event) => submit(event)}>
            <textarea
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={copy.queryPlaceholder}
              rows={3}
              maxLength={500}
              aria-label={copy.queryAria}
            />
            <div className="query-footer">
              <button type="button" className={`filter-trigger ${activeFilterCount ? "has-filter" : ""}`} onClick={() => setFilterOpen((open) => !open)} aria-expanded={filterOpen}>
                <SlidersHorizontal size={17} />{copy.filter}{activeFilterCount > 0 && <b>{activeFilterCount}</b>}
              </button>
              <span className="character-count">{query.length}/500</span>
              <button className="submit-button" type="submit" disabled={query.trim().length < 2 || loading} aria-label={copy.start}>
                {loading ? <span className="spinner" /> : <ArrowUp size={20} />}
              </button>
            </div>
          </form>

          {filterOpen && (
            <div className="filter-panel">
              <FilterSelect label={copy.era} value={filters.era || "any"} onChange={(value) => setFilters({ ...filters, era: value as RecommendationFilters["era"] })} options={[["any",copy.any],["recent",copy.recent],["classic",copy.classic]]} />
              <FilterSelect label={copy.length} value={filters.length || "any"} onChange={(value) => setFilters({ ...filters, length: value as RecommendationFilters["length"] })} options={[["any",copy.any],["short",copy.short],["medium",copy.medium],["long",copy.long]]} />
              <FilterSelect label={copy.format} value={filters.platform || "any"} onChange={(value) => setFilters({ ...filters, platform: value as RecommendationFilters["platform"] })} options={[["any",copy.any],["TV","TV"],["WEB","WEB"],["OVA","OVA"],["剧场版",copy.movie]]} />
              <FilterSelect label={copy.minScore} value={String(filters.minScore || 0)} onChange={(value) => setFilters({ ...filters, minScore: Number(value) as 0 | 7 | 8 })} options={[["0",copy.any],["7","7.0"],["8","8.0"]]} />
            </div>
          )}

          <div className="prompt-list">
            {copy.prompts.map((prompt) => <button key={prompt} onClick={() => submit(undefined, prompt)} disabled={loading}><Sparkles size={14} />{prompt}</button>)}
          </div>
          {error && <div className="error-banner"><span>{error}</span><button onClick={() => submit()}>{copy.retry}</button></div>}
        </section>

        {loading && <LoadingResults query={query} />}

        {!loading && result && (
          <section className="result-zone" ref={resultsRef}>
            <div className="result-heading">
              <div>
                <div className="section-label"><span>02</span> SHORTLIST</div>
                <h2>{copy.roundPicks} <small>{visibleRecommendations.length}</small></h2>
              </div>
              <button className="reset-button" onClick={reset}><RotateCcw size={16} />{copy.restart}</button>
            </div>
            <div className="intent-strip">
              <strong><Check size={15} />{result.interpretation.summary}</strong>
              {[...result.interpretation.includeTags, ...result.interpretation.mood].slice(0, 7).map((tag) => <span key={tag}>{localizeTag(tag, locale)}</span>)}
              {result.interpretation.yearFrom && <span>{locale === "zh" ? `${result.interpretation.yearFrom} 年后` : locale === "ja" ? `${result.interpretation.yearFrom}年以降` : `Since ${result.interpretation.yearFrom}`}</span>}
              {result.interpretation.maxEpisodes && <span>{locale === "zh" ? `≤ ${result.interpretation.maxEpisodes} 集` : locale === "ja" ? `${result.interpretation.maxEpisodes}話以内` : `≤ ${result.interpretation.maxEpisodes} eps`}</span>}
              {result.interpretation.countryCode && result.interpretation.availabilityMode !== "ignore" && <span>{result.interpretation.countryCode} · {result.interpretation.availabilityMode === "require" ? (locale === "zh" ? "仅限已确认可看" : locale === "ja" ? "配信確認済みのみ" : "Confirmed only") : (locale === "zh" ? "优先可看" : locale === "ja" ? "視聴可能を優先" : "Prefer available")}</span>}
            </div>
            <div className="subject-grid recommendation-grid">
              {visibleRecommendations.map((subject, index) => (
                <SubjectCard key={subject.id} subject={subject} dealIndex={index} onOpen={setSelected} onDismiss={dismiss} onSave={toggleSaved} onWatch={startWatching} saved={saved.includes(subject.id)} watching={watching.includes(subject.id)} />
              ))}
            </div>
            {!visibleRecommendations.length && <div className="all-dismissed"><p>{copy.allReviewed}</p><button onClick={() => submit()}>{copy.anotherBatch}</button></div>}
            <p className="source-note">{result.modelUsed ? copy.sourceModel : copy.sourceLocal}</p>
          </section>
        )}

        {!loading && !result && (
          <section className="discover-zone">
            <div className="discover-heading">
              <div><div className="section-label"><span>02</span> EDITOR&apos;S BOARD</div><h2>{copy.recentAcclaim}</h2></div>
              <Search size={20} />
            </div>
            {discover ? (
              <div className="subject-grid discover-grid">{discover.picks.slice(0, 6).map((subject, index) => <SubjectCard key={subject.id} subject={subject} dealIndex={index} onOpen={setSelected} onSave={toggleSaved} onWatch={startWatching} saved={saved.includes(subject.id)} watching={watching.includes(subject.id)} />)}</div>
            ) : <LoadingCards />}
          </section>
        )}
        {!loading && !result && <SeasonalDesk onOpenSubject={setSelected} />}
      </main>

      <WorkspaceFooter archiveDate={discover?.archiveDate} />
      <SubjectDrawer subject={selected} onClose={() => setSelected(null)} onLibraryStateChange={(state) => {
        if (!selected) return;
        setLibraryStates((current) => {
          const next = { ...current };
          if (state) next[selected.id] = state.status;
          else delete next[selected.id];
          return next;
        });
      }} />
    </div>
  );
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: string[][] }) {
  return <label><span>{label}</span><select value={value} onChange={(event) => onChange(event.target.value)}>{options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select></label>;
}

function LoadingResults({ query }: { query: string }) {
  return <section className="result-zone loading-zone"><MascotLoading query={query} /><LoadingCards /></section>;
}

function LoadingCards() {
  return <div className="subject-grid skeleton-grid">{Array.from({ length: 6 }, (_, index) => <div className="skeleton-card" key={index}><div /><span /><span /><p /></div>)}</div>;
}
