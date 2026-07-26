import "server-only";

import { getAppDb } from "./app-db";
import { getSubject, getSubjects } from "./db";
import type {
  AvailabilityMode,
  LibraryItem,
  LibraryResponse,
  LibraryStatus,
  OfferType,
  UserSubjectState,
  ViewingPreferences,
} from "./types";

export const LIBRARY_STATUSES: LibraryStatus[] = [
  "wish",
  "watching",
  "completed",
  "paused",
  "dropped",
  "not_interested",
];

type StateRow = {
  subject_id: number;
  status: LibraryStatus;
  episode_progress: number;
  user_score: number | null;
  notes: string;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
};

type PreferenceRow = {
  home_country: string | null;
  temporary_country: string | null;
  preferred_providers_json: string;
  hidden_providers_json: string;
  availability_mode: AvailabilityMode;
  preferred_offer_types_json: string;
  episode_notifications_enabled: number;
  availability_notifications_enabled: number;
};

export type LibraryMutation = {
  status: LibraryStatus;
  episodeProgress?: number;
  userScore?: number | null;
  notes?: string;
};

function parseList(value: string): string[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed)
      ? [...new Set(parsed.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean))]
      : [];
  } catch {
    return [];
  }
}

function stateFromRow(row: StateRow): UserSubjectState {
  return {
    subjectId: row.subject_id,
    status: row.status,
    episodeProgress: Number(row.episode_progress || 0),
    userScore: row.user_score === null ? null : Number(row.user_score),
    notes: row.notes,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getStateRow(userId: string, subjectId: number): StateRow | undefined {
  return getAppDb().prepare(
    `SELECT subject_id, status, episode_progress, user_score, notes,
            started_at, finished_at, created_at, updated_at
     FROM user_subject_state WHERE user_id = ? AND subject_id = ?`,
  ).get(userId, subjectId) as StateRow | undefined;
}

export function getLibraryState(userId: string, subjectId: number): UserSubjectState | null {
  const row = getStateRow(userId, subjectId);
  return row ? stateFromRow(row) : null;
}

export function listLibrary(userId: string, status?: LibraryStatus): LibraryResponse {
  const db = getAppDb();
  const rows = db.prepare(
    `SELECT subject_id, status, episode_progress, user_score, notes,
            started_at, finished_at, created_at, updated_at
     FROM user_subject_state
     WHERE user_id = ? ${status ? "AND status = ?" : ""}
     ORDER BY
       CASE status
         WHEN 'watching' THEN 0 WHEN 'wish' THEN 1 WHEN 'paused' THEN 2
         WHEN 'completed' THEN 3 WHEN 'dropped' THEN 4 ELSE 5
       END,
       updated_at DESC`,
  ).all(...(status ? [userId, status] : [userId])) as StateRow[];
  const subjects = getSubjects(rows.map((row) => row.subject_id));
  const subjectsById = new Map(subjects.map((subject) => [subject.id, subject]));
  const items: LibraryItem[] = rows.flatMap((row) => {
    const subject = subjectsById.get(row.subject_id);
    return subject ? [{ ...stateFromRow(row), subject }] : [];
  });
  const countRows = db.prepare(
    `SELECT status, count(*) AS count FROM user_subject_state
     WHERE user_id = ? GROUP BY status`,
  ).all(userId) as Array<{ status: LibraryStatus; count: number }>;
  const counts = Object.fromEntries(LIBRARY_STATUSES.map((item) => [item, 0])) as Record<LibraryStatus, number>;
  countRows.forEach((row) => { counts[row.status] = Number(row.count); });
  return { items, counts };
}

export function getRecommendationExcludedIds(userId: string): number[] {
  const rows = getAppDb().prepare(
    `SELECT subject_id FROM user_subject_state
     WHERE user_id = ? AND status IN ('watching', 'completed', 'not_interested')`,
  ).all(userId) as Array<{ subject_id: number }>;
  return rows.map((row) => row.subject_id);
}

export function saveLibraryState(userId: string, subjectId: number, mutation: LibraryMutation): UserSubjectState {
  const subject = getSubject(subjectId);
  if (!subject) throw new Error("SUBJECT_NOT_FOUND");
  const previous = getStateRow(userId, subjectId);
  const requestedProgress = mutation.episodeProgress ?? previous?.episode_progress ?? 0;
  const progress = Math.max(0, requestedProgress);
  if (subject.episodeCount !== null && progress > subject.episodeCount) {
    throw new Error("PROGRESS_EXCEEDS_TOTAL");
  }
  const now = new Date().toISOString();
  const startedAt = mutation.status === "watching"
    ? previous?.started_at || now
    : previous?.started_at || null;
  const finishedAt = mutation.status === "completed"
    ? previous?.finished_at || now
    : null;
  const score = mutation.userScore === undefined ? previous?.user_score ?? null : mutation.userScore;
  const notes = mutation.notes === undefined ? previous?.notes || "" : mutation.notes.trim();
  const db = getAppDb();
  const transaction = db.transaction(() => {
    db.prepare(
      `INSERT INTO user_subject_state(
         user_id, subject_id, status, episode_progress, user_score, notes,
         started_at, finished_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, subject_id) DO UPDATE SET
         status = excluded.status,
         episode_progress = excluded.episode_progress,
         user_score = excluded.user_score,
         notes = excluded.notes,
         started_at = excluded.started_at,
         finished_at = excluded.finished_at,
         updated_at = excluded.updated_at`,
    ).run(userId, subjectId, mutation.status, progress, score, notes, startedAt, finishedAt, previous?.created_at || now, now);
    db.prepare(
      `INSERT INTO user_subject_event(
         user_id, subject_id, action, previous_status, next_status, episode_progress, details_json
       ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      userId,
      subjectId,
      previous ? "update" : "create",
      previous?.status || null,
      mutation.status,
      progress,
      JSON.stringify({ userScore: score, notesChanged: mutation.notes !== undefined }),
    );
  });
  transaction();
  return stateFromRow(getStateRow(userId, subjectId)!);
}

export function deleteLibraryState(userId: string, subjectId: number): boolean {
  const db = getAppDb();
  const previous = getStateRow(userId, subjectId);
  if (!previous) return false;
  const transaction = db.transaction(() => {
    db.prepare("DELETE FROM user_subject_state WHERE user_id = ? AND subject_id = ?").run(userId, subjectId);
    db.prepare(
      `INSERT INTO user_subject_event(
         user_id, subject_id, action, previous_status, next_status, episode_progress
       ) VALUES (?, ?, 'delete', ?, NULL, ?)`,
    ).run(userId, subjectId, previous.status, previous.episode_progress);
  });
  transaction();
  return true;
}

export function deleteAllLibraryData(userId: string): number {
  const db = getAppDb();
  let deleted = 0;
  db.transaction(() => {
    deleted = db.prepare("DELETE FROM user_subject_state WHERE user_id = ?").run(userId).changes;
    db.prepare("DELETE FROM user_subject_event WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM in_app_notification WHERE user_id = ? AND subject_id IS NOT NULL").run(userId);
  })();
  return deleted;
}

export function bulkSaveLibrary(userId: string, items: Array<{ subjectId: number } & LibraryMutation>): UserSubjectState[] {
  if (items.length > 200) throw new Error("TOO_MANY_ITEMS");
  return items.map((item) => saveLibraryState(userId, item.subjectId, item));
}

export function getViewingPreferences(userId: string): ViewingPreferences {
  const row = getAppDb().prepare(
    `SELECT home_country, temporary_country, preferred_providers_json,
            hidden_providers_json, availability_mode, preferred_offer_types_json,
            episode_notifications_enabled, availability_notifications_enabled
     FROM user_viewing_preference WHERE user_id = ?`,
  ).get(userId) as PreferenceRow | undefined;
  return {
    homeCountry: row?.home_country || null,
    temporaryCountry: row?.temporary_country || null,
    preferredProviders: parseList(row?.preferred_providers_json || "[]"),
    hiddenProviders: parseList(row?.hidden_providers_json || "[]"),
    availabilityMode: row?.availability_mode || "prefer",
    preferredOfferTypes: parseList(row?.preferred_offer_types_json || "[]")
      .filter((item): item is OfferType => ["flatrate", "free", "ads", "rent", "buy"].includes(item)),
    episodeNotificationsEnabled: row ? Boolean(row.episode_notifications_enabled) : true,
    availabilityNotificationsEnabled: row ? Boolean(row.availability_notifications_enabled) : true,
  };
}

export function saveViewingPreferences(userId: string, preferences: ViewingPreferences): ViewingPreferences {
  const now = new Date().toISOString();
  getAppDb().prepare(
    `INSERT INTO user_viewing_preference(
       user_id, home_country, temporary_country, preferred_providers_json,
       hidden_providers_json, availability_mode, preferred_offer_types_json,
       episode_notifications_enabled, availability_notifications_enabled, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       home_country = excluded.home_country,
       temporary_country = excluded.temporary_country,
       preferred_providers_json = excluded.preferred_providers_json,
       hidden_providers_json = excluded.hidden_providers_json,
       availability_mode = excluded.availability_mode,
       preferred_offer_types_json = excluded.preferred_offer_types_json,
       episode_notifications_enabled = excluded.episode_notifications_enabled,
       availability_notifications_enabled = excluded.availability_notifications_enabled,
       updated_at = excluded.updated_at`,
  ).run(
    userId,
    preferences.homeCountry,
    preferences.temporaryCountry,
    JSON.stringify([...new Set(preferences.preferredProviders)]),
    JSON.stringify([...new Set(preferences.hiddenProviders)]),
    preferences.availabilityMode,
    JSON.stringify([...new Set(preferences.preferredOfferTypes)]),
    preferences.episodeNotificationsEnabled ? 1 : 0,
    preferences.availabilityNotificationsEnabled ? 1 : 0,
    now,
  );
  return getViewingPreferences(userId);
}
