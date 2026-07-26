import "server-only";

import fs from "node:fs";
import Database from "better-sqlite3";
import { getDatabasePath } from "./server-config";
import type { Subject, SubjectTag } from "./types";

type SubjectRow = {
  id: number;
  name: string;
  name_cn: string;
  summary: string;
  date: string | null;
  end_date: string | null;
  year: number | null;
  platform: string;
  score: number;
  rank: number;
  votes: number;
  favorite: number;
  episode_count: number | null;
  tags_json: string;
  meta_tags_json: string;
  image: string | null;
};

let connection: Database.Database | null = null;

export function isDatabaseReady(): boolean {
  const file = getDatabasePath();
  return fs.existsSync(file) && fs.statSync(file).size > 4096;
}

export function getDb(): Database.Database | null {
  if (!isDatabaseReady()) return null;
  if (!connection) {
    connection = new Database(getDatabasePath());
    connection.pragma("journal_mode = WAL");
    connection.pragma("busy_timeout = 5000");
  }
  return connection;
}

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function rowToSubject(row: SubjectRow): Subject {
  return {
    id: row.id,
    name: row.name,
    nameCn: row.name_cn,
    summary: row.summary,
    date: row.date,
    endDate: row.end_date,
    year: row.year,
    platform: row.platform,
    score: row.score,
    rank: row.rank,
    votes: row.votes,
    favorite: row.favorite,
    episodeCount: row.episode_count,
    tags: parseJson<SubjectTag[]>(row.tags_json, []),
    metaTags: parseJson<string[]>(row.meta_tags_json, []),
    image: row.image,
    url: `https://bgm.tv/subject/${row.id}`,
  };
}

export function getSubject(id: number): Subject | null {
  const db = getDb();
  if (!db) return null;
  const row = db.prepare("SELECT * FROM subjects WHERE id = ?").get(id) as
    | SubjectRow
    | undefined;
  return row ? rowToSubject(row) : null;
}

export function getSubjects(ids: number[]): Subject[] {
  const db = getDb();
  const uniqueIds = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))];
  if (!db || !uniqueIds.length) return [];
  const placeholders = uniqueIds.map(() => "?").join(",");
  const rows = db.prepare(`SELECT * FROM subjects WHERE id IN (${placeholders})`).all(...uniqueIds) as SubjectRow[];
  const byId = new Map(rows.map((row) => [row.id, rowToSubject(row)]));
  return uniqueIds.flatMap((id) => {
    const subject = byId.get(id);
    return subject ? [subject] : [];
  });
}

export function getMetadata(key: string): string | null {
  const db = getDb();
  if (!db) return null;
  const row = db.prepare("SELECT value FROM metadata WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
}

export function getSubjectCount(): number {
  const db = getDb();
  if (!db) return 0;
  return (db.prepare("SELECT count(*) AS count FROM subjects").get() as { count: number }).count;
}

export function updateSubjectImage(id: number, image: string): void {
  getDb()?.prepare("UPDATE subjects SET image = ? WHERE id = ?").run(image, id);
}
