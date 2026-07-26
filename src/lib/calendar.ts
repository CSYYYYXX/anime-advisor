import "server-only";

import { getDb, getSubjects } from "./db";
import { listLibrary } from "./library";
import type {
  BehindItem,
  CalendarItem,
  CalendarResponse,
  Episode,
  EpisodeSchedule,
  LibraryItem,
  UserSubjectState,
} from "./types";

type EpisodeRow = {
  id: number;
  subject_id: number;
  episode_type: number;
  sort: number;
  name: string;
  name_cn: string;
  airdate: string | null;
  duration_minutes: number | null;
  description: string;
};

type ProgressRow = {
  subject_id: number;
  latest_sort: number | null;
  behind_count: number;
};

function episodeFromRow(row: EpisodeRow): Episode {
  return {
    id: row.id,
    subjectId: row.subject_id,
    type: row.episode_type,
    sort: Number(row.sort),
    name: row.name,
    nameCn: row.name_cn,
    airdate: row.airdate,
    durationMinutes: row.duration_minutes === null ? null : Number(row.duration_minutes),
    description: row.description,
  };
}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => "?").join(",");
}

function progressBySubject(items: LibraryItem[], today: string): Map<number, ProgressRow> {
  const db = getDb();
  if (!db || !items.length) return new Map();
  const values = items.map(() => "(?, ?)").join(",");
  const params = items.flatMap((item) => [item.subjectId, item.episodeProgress]);
  const rows = db.prepare(
    `WITH tracked(subject_id, progress) AS (VALUES ${values})
     SELECT
       tracked.subject_id,
       max(episodes.sort) AS latest_sort,
       sum(CASE WHEN episodes.sort > tracked.progress THEN 1 ELSE 0 END) AS behind_count
     FROM tracked
     LEFT JOIN episodes
       ON episodes.subject_id = tracked.subject_id
      AND episodes.episode_type = 0
      AND episodes.airdate IS NOT NULL
      AND episodes.airdate <= ?
     GROUP BY tracked.subject_id`,
  ).all(...params, today) as ProgressRow[];
  return new Map(rows.map((row) => [row.subject_id, {
    ...row,
    latest_sort: row.latest_sort === null ? null : Number(row.latest_sort),
    behind_count: Number(row.behind_count || 0),
  }]));
}

function trackedLibrary(userId: string): LibraryItem[] {
  return listLibrary(userId).items.filter((item) =>
    item.status === "watching" || item.status === "wish" || item.status === "paused",
  );
}

export function getEpisodes(subjectId: number, type = 0): Episode[] {
  const db = getDb();
  if (!db) return [];
  const rows = db.prepare(
    `SELECT id, subject_id, episode_type, sort, name, name_cn, airdate,
            duration_minutes, description
     FROM episodes
     WHERE subject_id = ? AND episode_type = ?
     ORDER BY sort, id`,
  ).all(subjectId, type) as EpisodeRow[];
  return rows.map(episodeFromRow);
}

export function getEpisodeSchedule(subjectId: number, today = new Date().toISOString().slice(0, 10)): EpisodeSchedule {
  const db = getDb();
  if (!db) return { latestAiredEpisode: null, nextEpisode: null, generatedAt: new Date().toISOString() };
  const select = `SELECT id, subject_id, episode_type, sort, name, name_cn, airdate,
                          duration_minutes, description
                   FROM episodes
                   WHERE subject_id = ? AND episode_type = 0 AND airdate IS NOT NULL`;
  const latest = db.prepare(`${select} AND airdate <= ? ORDER BY airdate DESC, sort DESC, id DESC LIMIT 1`).get(subjectId, today) as EpisodeRow | undefined;
  const next = db.prepare(`${select} AND airdate > ? ORDER BY airdate, sort, id LIMIT 1`).get(subjectId, today) as EpisodeRow | undefined;
  return {
    latestAiredEpisode: latest ? episodeFromRow(latest) : null,
    nextEpisode: next ? episodeFromRow(next) : null,
    generatedAt: new Date().toISOString(),
  };
}

export function getCalendar(userId: string, from: string, to: string): CalendarResponse {
  const tracked = trackedLibrary(userId);
  const today = new Date().toISOString().slice(0, 10);
  const progress = progressBySubject(tracked, today);
  if (!tracked.length) {
    return { from, to, generatedAt: new Date().toISOString(), days: [], watchingCount: 0, behindCount: 0 };
  }
  const subjectIds = tracked.map((item) => item.subjectId);
  const stateById = new Map<number, UserSubjectState>(tracked.map((item) => [item.subjectId, item]));
  const subjectsById = new Map(getSubjects(subjectIds).map((subject) => [subject.id, subject]));
  const rows = getDb()!.prepare(
    `SELECT id, subject_id, episode_type, sort, name, name_cn, airdate,
            duration_minutes, description
     FROM episodes
     WHERE episode_type = 0
       AND airdate BETWEEN ? AND ?
       AND subject_id IN (${placeholders(subjectIds.length)})
     ORDER BY airdate, sort, id`,
  ).all(from, to, ...subjectIds) as EpisodeRow[];
  const grouped = new Map<string, CalendarItem[]>();
  for (const row of rows) {
    if (!row.airdate) continue;
    const subject = subjectsById.get(row.subject_id);
    const state = stateById.get(row.subject_id);
    if (!subject || !state) continue;
    const release = progress.get(row.subject_id);
    const item: CalendarItem = {
      episode: episodeFromRow(row),
      subject,
      state,
      latestAiredEpisode: release?.latest_sort ?? null,
      behindEpisodes: release?.behind_count || 0,
    };
    grouped.set(row.airdate, [...(grouped.get(row.airdate) || []), item]);
  }
  return {
    from,
    to,
    generatedAt: new Date().toISOString(),
    days: [...grouped.entries()].map(([date, items]) => ({ date, items })),
    watchingCount: tracked.filter((item) => item.status === "watching").length,
    behindCount: tracked
      .filter((item) => item.status === "watching")
      .reduce((total, item) => total + (progress.get(item.subjectId)?.behind_count || 0), 0),
  };
}

export function getBehindLibrary(userId: string): BehindItem[] {
  const watching = listLibrary(userId, "watching").items;
  const today = new Date().toISOString().slice(0, 10);
  const progress = progressBySubject(watching, today);
  return watching.flatMap((item) => {
    const release = progress.get(item.subjectId);
    if (!release?.latest_sort || release.behind_count <= 0) return [];
    return [{ ...item, latestAiredEpisode: release.latest_sort, behindEpisodes: release.behind_count }];
  }).sort((left, right) => right.behindEpisodes - left.behindEpisodes);
}
