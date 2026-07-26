import "server-only";

import { fetchSubjects } from "./bangumi";
import { getDb, getMetadata, getSubjectCount, rowToSubject, updateSubjectImage } from "./db";
import type { DiscoverResponse } from "./types";

const FALLBACK_IDS = [253, 326, 218971, 115908, 265, 8];

function dedupeSeries<T extends { name: string; nameCn: string }>(subjects: T[], limit = 8): T[] {
  const seen = new Set<string>();
  return subjects.filter((subject) => {
    const key = (subject.nameCn || subject.name)
      .toLocaleLowerCase("zh-CN")
      .replace(/[\s\p{P}\p{S}]+/gu, "")
      .replace(/第[一二三四五六七八九十0-9]+[季期章]/g, "")
      .replace(/(?:season|part)\d*/gi, "")
      .slice(0, 12);
    if (key.length >= 4 && seen.has(key)) return false;
    if (key.length >= 4) seen.add(key);
    return seen.size <= limit;
  }).slice(0, limit);
}

export async function getDiscover(): Promise<DiscoverResponse> {
  const db = getDb();
  const subjectCount = getSubjectCount();
  let picks = db
    ? (
        db
          .prepare(
            `SELECT * FROM subjects
             WHERE nsfw = 0 AND score >= 7.6 AND votes >= 800 AND year >= 2018
             ORDER BY (score * 1.5 + min(votes, 20000) / 10000.0) DESC
             LIMIT 24`,
          )
          .all() as Parameters<typeof rowToSubject>[0][]
      ).map(rowToSubject)
    : [];

  picks = dedupeSeries(picks);

  if (!picks.length) picks = await fetchSubjects(FALLBACK_IDS);
  else {
    const live = await fetchSubjects(picks.map((subject) => subject.id));
    const liveById = new Map(live.map((subject) => [subject.id, subject]));
    picks = picks.map((subject) => {
      const fresh = liveById.get(subject.id);
      return fresh ? { ...subject, ...fresh, endDate: fresh.endDate ?? subject.endDate } : subject;
    });
    picks.forEach((subject) => subject.image && updateSubjectImage(subject.id, subject.image));
  }

  return {
    picks,
    databaseReady: Boolean(db),
    subjectCount,
    archiveDate: getMetadata("archive_date"),
  };
}
