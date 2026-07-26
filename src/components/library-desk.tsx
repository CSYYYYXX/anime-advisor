"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowUpDown, CheckCheck, ChevronDown, Download, Info, Minus, Plus, Search, Trash2, Upload, X } from "lucide-react";
import { CoverImage } from "./cover-image";
import { SubjectDrawer } from "./subject-drawer";
import { WorkspaceFooter, WorkspaceHeader } from "./workspace-header";
import { secondarySubjectTitle, subjectTitle, useI18n } from "@/lib/i18n";
import type { LibraryItem, LibraryResponse, LibraryStatus, Subject, UserSubjectState } from "@/lib/types";

const TEXT = {
  zh: {
    eyebrow: "MY ANIME / マイリスト", title: "我的片单", subtitle: "继续看、稍后看，以及已经告一段落的作品。",
    all: "全部", search: "搜索片单", empty: "这个分类还没有作品。", loading: "正在整理片单", failed: "片单暂时无法加载。",
    progress: "观看进度", episodes: "话", unknown: "总话数未知", finish: "标记看完", remove: "从片单移除", details: "查看详情", import: "批量导入", export: "导出", clear: "清空片单", confirmClear: "再次点击确认清空", importTitle: "导入 Bangumi 条目", importHint: "粘贴 Bangumi 条目 ID 或条目链接，每行一条。", importPlaceholder: "400602\nhttps://bgm.tv/subject/253", importAction: "导入片单", invalidImport: "没有识别到有效条目，或一次超过 200 条。", selectAll: "选择当前结果", selected: "已选择", apply: "批量修改", removeSelected: "移除所选",
    sort: "排序", sorts: { status: "按片单状态", recent: "最近更新", title: "按标题", year: "按年份", score: "按评分", progress: "按进度" },
    statuses: { wish: "想看", watching: "在看", completed: "已看完", paused: "搁置", dropped: "放弃", not_interested: "不感兴趣" },
  },
  ja: {
    eyebrow: "MY ANIME / マイリスト", title: "マイリスト", subtitle: "視聴中、あとで観る作品、そして見終えた作品。",
    all: "すべて", search: "リストを検索", empty: "この分類にはまだ作品がありません。", loading: "リストを整理しています", failed: "マイリストを読み込めませんでした。",
    progress: "視聴進捗", episodes: "話", unknown: "総話数不明", finish: "視聴完了", remove: "リストから削除", details: "詳細を見る", import: "一括インポート", export: "エクスポート", clear: "リストを消去", confirmClear: "もう一度押して消去", importTitle: "Bangumi 作品をインポート", importHint: "Bangumi の作品 ID または作品 URL を1行ずつ貼り付けてください。", importPlaceholder: "400602\nhttps://bgm.tv/subject/253", importAction: "リストに追加", invalidImport: "有効な作品がないか、1回の上限200件を超えています。", selectAll: "表示中を選択", selected: "選択中", apply: "一括変更", removeSelected: "選択を削除",
    sort: "並び順", sorts: { status: "ステータス順", recent: "更新順", title: "タイトル順", year: "年代順", score: "評価順", progress: "進捗順" },
    statuses: { wish: "観たい", watching: "視聴中", completed: "視聴済み", paused: "一時停止", dropped: "中断", not_interested: "興味なし" },
  },
  en: {
    eyebrow: "MY ANIME / マイリスト", title: "My list", subtitle: "What you are watching, saving for later, and have finished.",
    all: "All", search: "Search your list", empty: "There are no titles in this section yet.", loading: "Loading your list", failed: "Your list could not be loaded.",
    progress: "Progress", episodes: "eps", unknown: "Total unknown", finish: "Mark completed", remove: "Remove from list", details: "View details", import: "Bulk import", export: "Export", clear: "Clear list", confirmClear: "Click again to clear", importTitle: "Import Bangumi titles", importHint: "Paste one Bangumi subject ID or subject URL per line.", importPlaceholder: "400602\nhttps://bgm.tv/subject/253", importAction: "Add to list", invalidImport: "No valid titles were found, or the 200-title limit was exceeded.", selectAll: "Select visible", selected: "selected", apply: "Bulk update", removeSelected: "Remove selected",
    sort: "Sort", sorts: { status: "List status", recent: "Recently updated", title: "Title", year: "Year", score: "Rating", progress: "Progress" },
    statuses: { wish: "Want to watch", watching: "Watching", completed: "Completed", paused: "Paused", dropped: "Dropped", not_interested: "Not interested" },
  },
} as const;

const STATUS_ORDER: LibraryStatus[] = ["watching", "wish", "paused", "completed", "dropped", "not_interested"];
type LibrarySort = "status" | "recent" | "title" | "year" | "score" | "progress";
const SORT_ORDER: LibrarySort[] = ["status", "recent", "title", "year", "score", "progress"];

export function LibraryDesk({ subjectCount, archiveDate }: { subjectCount: number; archiveDate: string | null }) {
  const { locale } = useI18n();
  const text = TEXT[locale];
  const [data, setData] = useState<LibraryResponse | null>(null);
  const [status, setStatus] = useState<LibraryStatus | "all">("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<LibrarySort>("status");
  const [busy, setBusy] = useState<Set<number>>(new Set());
  const [selected, setSelected] = useState<Subject | null>(null);
  const [error, setError] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importStatus, setImportStatus] = useState<LibraryStatus>("wish");
  const [bulkStatus, setBulkStatus] = useState<LibraryStatus>("watching");
  const [bulkWorking, setBulkWorking] = useState(false);
  const [clearArmed, setClearArmed] = useState(false);

  async function load() {
    setError("");
    try {
      const response = await fetch("/api/library", { cache: "no-store" });
      if (!response.ok) throw new Error("load failed");
      setData(await response.json() as LibraryResponse);
    } catch {
      setError(text.failed);
    }
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/library", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("load failed");
        return response.json() as Promise<LibraryResponse>;
      })
      .then((value) => { if (!cancelled) setData(value); })
      .catch(() => { if (!cancelled) setError(text.failed); });
    return () => { cancelled = true; };
  }, [text.failed]);

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    const filtered = (data?.items || []).filter((item) => {
      if (status !== "all" && item.status !== status) return false;
      if (!needle) return true;
      return `${item.subject.name} ${item.subject.nameCn}`.toLocaleLowerCase().includes(needle);
    });
    return [...filtered].sort((left, right) => {
      if (sort === "status") return 0;
      if (sort === "recent") return right.updatedAt.localeCompare(left.updatedAt);
      if (sort === "title") return subjectTitle(left.subject, locale).localeCompare(subjectTitle(right.subject, locale), locale);
      if (sort === "year") return (right.subject.year || 0) - (left.subject.year || 0);
      if (sort === "score") return (right.subject.score || 0) - (left.subject.score || 0);
      const leftProgress = left.subject.episodeCount ? left.episodeProgress / left.subject.episodeCount : left.episodeProgress;
      const rightProgress = right.subject.episodeCount ? right.episodeProgress / right.subject.episodeCount : right.episodeProgress;
      return rightProgress - leftProgress;
    });
  }, [data, locale, query, sort, status]);

  function setBusyFor(id: number, value: boolean) {
    setBusy((current) => {
      const next = new Set(current);
      if (value) next.add(id); else next.delete(id);
      return next;
    });
  }

  async function update(item: LibraryItem, patch: Partial<Pick<UserSubjectState, "status" | "episodeProgress">>) {
    if (busy.has(item.subjectId)) return;
    const nextStatus = patch.status || item.status;
    const nextProgress = patch.episodeProgress ?? item.episodeProgress;
    setBusyFor(item.subjectId, true);
    setData((current) => current ? {
      ...current,
      items: current.items.map((entry) => entry.subjectId === item.subjectId ? { ...entry, status: nextStatus, episodeProgress: nextProgress } : entry),
    } : current);
    try {
      const response = await fetch(`/api/library/${item.subjectId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus, episodeProgress: nextProgress }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "save failed");
      const saved = result.state as UserSubjectState;
      setData((current) => current ? {
        ...current,
        items: current.items.map((entry) => entry.subjectId === item.subjectId ? { ...entry, ...saved } : entry),
        counts: STATUS_ORDER.reduce((counts, key) => ({ ...counts, [key]: current.items.filter((entry) => (entry.subjectId === item.subjectId ? saved.status : entry.status) === key).length }), current.counts),
      } : current);
    } catch {
      setError(text.failed);
      await load();
    } finally {
      setBusyFor(item.subjectId, false);
    }
  }

  async function remove(item: LibraryItem) {
    if (busy.has(item.subjectId)) return;
    setBusyFor(item.subjectId, true);
    try {
      const response = await fetch(`/api/library/${item.subjectId}`, { method: "DELETE" });
      if (!response.ok) throw new Error("delete failed");
      setData((current) => current ? {
        ...current,
        items: current.items.filter((entry) => entry.subjectId !== item.subjectId),
        counts: { ...current.counts, [item.status]: Math.max(0, current.counts[item.status] - 1) },
      } : current);
    } catch {
      setError(text.failed);
    } finally {
      setBusyFor(item.subjectId, false);
    }
  }

  function toggleSelected(subjectId: number) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(subjectId)) next.delete(subjectId); else next.add(subjectId);
      return next;
    });
  }

  async function bulkUpdateSelected() {
    if (!data || !selectedIds.size || bulkWorking) return;
    setBulkWorking(true);
    setError("");
    try {
      const response = await fetch("/api/library/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: data.items.filter((item) => selectedIds.has(item.subjectId)).map((item) => ({ subjectId: item.subjectId, status: bulkStatus, episodeProgress: item.episodeProgress })) }),
      });
      if (!response.ok) throw new Error("bulk failed");
      setSelectedIds(new Set());
      await load();
    } catch {
      setError(text.failed);
    } finally {
      setBulkWorking(false);
    }
  }

  async function bulkRemoveSelected() {
    if (!selectedIds.size || bulkWorking) return;
    setBulkWorking(true);
    setError("");
    try {
      const responses = await Promise.all([...selectedIds].map((subjectId) => fetch(`/api/library/${subjectId}`, { method: "DELETE" })));
      if (responses.some((response) => !response.ok)) throw new Error("bulk delete failed");
      setSelectedIds(new Set());
      await load();
    } catch {
      setError(text.failed);
    } finally {
      setBulkWorking(false);
    }
  }

  async function importSubjects() {
    const ids = [...new Set([...importText.matchAll(/(?:subject\/)?(\d{1,9})/g)].map((match) => Number(match[1])).filter((id) => id > 0))];
    if (!ids.length || ids.length > 200) {
      setError(text.invalidImport);
      return;
    }
    setBulkWorking(true);
    setError("");
    try {
      const response = await fetch("/api/library/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: ids.map((subjectId) => ({ subjectId, status: importStatus })) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "import failed");
      setImportText("");
      setImportOpen(false);
      await load();
    } catch {
      setError(text.failed);
    } finally {
      setBulkWorking(false);
    }
  }

  async function exportLibrary() {
    const response = await fetch("/api/library/export", { cache: "no-store" });
    if (!response.ok) {
      setError(text.failed);
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `anime-advisor-library-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function clearLibrary() {
    if (!clearArmed) {
      setClearArmed(true);
      window.setTimeout(() => setClearArmed(false), 5000);
      return;
    }
    setBulkWorking(true);
    try {
      const response = await fetch("/api/library", { method: "DELETE" });
      if (!response.ok) throw new Error("clear failed");
      setClearArmed(false);
      setSelectedIds(new Set());
      await load();
    } catch {
      setError(text.failed);
    } finally {
      setBulkWorking(false);
    }
  }

  return (
    <div className={`app-shell locale-${locale}`}>
      <WorkspaceHeader active="library" subjectCount={subjectCount} />
      <main className="workspace tracking-workspace">
        <section className="tracking-heading">
          <div><small>{text.eyebrow}</small><h1>{text.title}</h1><p>{text.subtitle}</p></div>
          <div className="library-heading-actions"><label className="library-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={text.search} /></label><label className="library-sort"><ArrowUpDown size={15} /><span>{text.sort}</span><select value={sort} onChange={(event) => setSort(event.target.value as LibrarySort)}>{SORT_ORDER.map((key) => <option value={key} key={key}>{text.sorts[key]}</option>)}</select></label><button onClick={() => setImportOpen((value) => !value)}><Upload size={15} />{text.import}</button><button onClick={() => void exportLibrary()}><Download size={15} />{text.export}</button><button className={clearArmed ? "is-danger" : ""} disabled={!data?.items.length || bulkWorking} onClick={() => void clearLibrary()}><Trash2 size={15} />{clearArmed ? text.confirmClear : text.clear}</button></div>
        </section>

        {importOpen && <section className="library-import-band"><header><div><small>IMPORT / 一括登録</small><h2>{text.importTitle}</h2><p>{text.importHint}</p></div><button onClick={() => setImportOpen(false)} aria-label="Close"><X size={16} /></button></header><textarea value={importText} onChange={(event) => setImportText(event.target.value)} placeholder={text.importPlaceholder} rows={4} /><footer><select value={importStatus} onChange={(event) => setImportStatus(event.target.value as LibraryStatus)}>{STATUS_ORDER.map((key) => <option value={key} key={key}>{text.statuses[key]}</option>)}</select><button onClick={() => void importSubjects()} disabled={bulkWorking}><Upload size={15} />{text.importAction}</button></footer></section>}

        <div className="library-tabs" role="tablist">
          <button className={status === "all" ? "is-active" : ""} onClick={() => setStatus("all")}><span>{text.all}</span><b>{data?.items.length || 0}</b></button>
          {STATUS_ORDER.map((key) => <button key={key} className={status === key ? "is-active" : ""} onClick={() => setStatus(key)}><span>{text.statuses[key]}</span><b>{data?.counts[key] || 0}</b></button>)}
        </div>

        {data && visible.length > 0 && <div className="library-bulk-toolbar"><label><input type="checkbox" checked={visible.every((item) => selectedIds.has(item.subjectId))} onChange={(event) => setSelectedIds((current) => { const next = new Set(current); visible.forEach((item) => event.target.checked ? next.add(item.subjectId) : next.delete(item.subjectId)); return next; })} /><span>{text.selectAll}</span></label><strong>{selectedIds.size} {text.selected}</strong><select value={bulkStatus} disabled={!selectedIds.size || bulkWorking} onChange={(event) => setBulkStatus(event.target.value as LibraryStatus)}>{STATUS_ORDER.map((key) => <option value={key} key={key}>{text.statuses[key]}</option>)}</select><button disabled={!selectedIds.size || bulkWorking} onClick={() => void bulkUpdateSelected()}><CheckCheck size={15} />{text.apply}</button><button disabled={!selectedIds.size || bulkWorking} onClick={() => void bulkRemoveSelected()} title={text.removeSelected} aria-label={text.removeSelected}><Trash2 size={15} /></button></div>}

        {error && <p className="tracking-error">{error}</p>}
        {!data && !error && <div className="tracking-empty"><span className="spinner" />{text.loading}</div>}
        {data && !visible.length && <div className="tracking-empty">{text.empty}</div>}
        {data && visible.length > 0 && (
          <section className="library-list" aria-live="polite">
            {visible.map((item) => {
              const title = subjectTitle(item.subject, locale);
              const secondary = secondarySubjectTitle(item.subject, locale);
              const disabled = busy.has(item.subjectId);
              const total = item.subject.episodeCount;
              return (
                <article className="library-row" key={item.subjectId}>
                  <label className="library-row-select"><input type="checkbox" checked={selectedIds.has(item.subjectId)} onChange={() => toggleSelected(item.subjectId)} aria-label={`${text.selected}: ${title}`} /></label>
                  <button className="library-cover" onClick={() => setSelected(item.subject)} aria-label={`${text.details}: ${title}`}><CoverImage subject={item.subject} sizes="76px" /></button>
                  <div className="library-identity">
                    <p>{item.subject.year || "--"} · {item.subject.platform}{total ? ` · ${total} ${text.episodes}` : ""}</p>
                    <button onClick={() => setSelected(item.subject)}><h2>{title}</h2></button>
                    {secondary && <span>{secondary}</span>}
                  </div>
                  <label className="library-status-select">
                    <select value={item.status} disabled={disabled} onChange={(event) => void update(item, { status: event.target.value as LibraryStatus })} aria-label={text.statuses[item.status]}>
                      {STATUS_ORDER.map((key) => <option value={key} key={key}>{text.statuses[key]}</option>)}
                    </select>
                    <ChevronDown size={14} />
                  </label>
                  <div className="library-progress">
                    <span>{text.progress}</span>
                    <div>
                      <button disabled={disabled || item.episodeProgress <= 0} onClick={() => void update(item, { episodeProgress: Math.max(0, item.episodeProgress - 1) })} title="-1" aria-label="-1"><Minus size={15} /></button>
                      <strong>{item.episodeProgress}<small> / {total ?? "?"}</small></strong>
                      <button disabled={disabled || (total !== null && item.episodeProgress >= total)} onClick={() => void update(item, { status: item.status === "wish" ? "watching" : item.status, episodeProgress: item.episodeProgress + 1 })} title="+1" aria-label="+1"><Plus size={15} /></button>
                    </div>
                  </div>
                  <div className="library-actions">
                    <button disabled={disabled || item.status === "completed"} onClick={() => void update(item, { status: "completed", episodeProgress: total ?? item.episodeProgress })} title={text.finish} aria-label={text.finish}><CheckCheck size={17} /></button>
                    <button onClick={() => setSelected(item.subject)} title={text.details} aria-label={text.details}><Info size={17} /></button>
                    <button disabled={disabled} onClick={() => void remove(item)} title={text.remove} aria-label={text.remove}><Trash2 size={17} /></button>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </main>
      <WorkspaceFooter archiveDate={archiveDate} />
      <SubjectDrawer subject={selected} onClose={() => setSelected(null)} onLibraryStateChange={() => void load()} />
    </div>
  );
}
