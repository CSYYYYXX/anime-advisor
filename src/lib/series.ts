import "server-only";

import { getDb, getSubjects } from "./db";
import type { SeriesResponse } from "./types";

const ORDER_RELATIONS = [2, 3];
const RELATED_RELATIONS = [4, 5, 6, 11, 12, 99];

export function getSeries(subjectId: number): SeriesResponse {
  const db = getDb();
  if (!db) return { subjectId, timeline: [], related: [] };
  const timelineIds = new Set([subjectId]);
  let frontier = [subjectId];
  for (let depth = 0; depth < 8 && frontier.length; depth += 1) {
    const placeholders = frontier.map(() => "?").join(",");
    const rows = db.prepare(
      `SELECT subject_id, related_subject_id FROM subject_relations
       WHERE relation_type IN (${ORDER_RELATIONS.join(",")})
         AND (subject_id IN (${placeholders}) OR related_subject_id IN (${placeholders}))`,
    ).all(...frontier, ...frontier) as Array<{ subject_id: number; related_subject_id: number }>;
    const next = rows.flatMap((row) => [row.subject_id, row.related_subject_id]).filter((id) => !timelineIds.has(id));
    next.forEach((id) => timelineIds.add(id));
    frontier = [...new Set(next)].slice(0, 30);
  }
  const directRows = db.prepare(
    `SELECT related_subject_id, relation_type FROM subject_relations
     WHERE subject_id = ? AND relation_type IN (${RELATED_RELATIONS.join(",")})
     ORDER BY relation_type, relation_order, related_subject_id`,
  ).all(subjectId) as Array<{ related_subject_id: number; relation_type: number }>;
  const subjects = getSubjects([...timelineIds, ...directRows.map((row) => row.related_subject_id)]);
  const byId = new Map(subjects.map((subject) => [subject.id, subject]));
  const timeline = [...timelineIds].flatMap((id) => {
    const subject = byId.get(id);
    return subject ? [{ subject, current: id === subjectId }] : [];
  }).sort((left, right) => {
    const leftDate = left.subject.date || "9999-99-99";
    const rightDate = right.subject.date || "9999-99-99";
    return leftDate.localeCompare(rightDate) || left.subject.id - right.subject.id;
  });
  return {
    subjectId,
    timeline,
    related: directRows.flatMap((row) => {
      const subject = byId.get(row.related_subject_id);
      return subject && !timelineIds.has(subject.id) ? [{ subject, relationType: row.relation_type }] : [];
    }),
  };
}
