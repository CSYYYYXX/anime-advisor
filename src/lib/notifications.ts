import "server-only";

import { getAppDb } from "./app-db";
import { getAvailabilityForSubjects } from "./availability";
import { getDb, getSubjects } from "./db";
import { getViewingPreferences, listLibrary } from "./library";
import type { InAppNotification } from "./types";

type NotificationRow = {
  id: number;
  type: string;
  subject_id: number | null;
  episode_id: number | null;
  payload_json: string;
  read_at: string | null;
  created_at: string;
};

function parsePayload(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

export function buildUserNotifications(userId: string): number {
  const appDb = getAppDb();
  const archiveDb = getDb();
  if (!archiveDb) return 0;
  const library = listLibrary(userId).items.filter((item) => item.status === "watching" || item.status === "wish");
  if (!library.length) return 0;
  const preferences = getViewingPreferences(userId);
  const insert = appDb.prepare(
    `INSERT OR IGNORE INTO in_app_notification(
       user_id, type, subject_id, episode_id, dedupe_key, payload_json, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  let created = 0;
  const today = new Date().toISOString().slice(0, 10);
  const earliest = new Date(Date.now() - 21 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const episodes = archiveDb.prepare(
    `SELECT id, subject_id, sort, name, name_cn, airdate
     FROM episodes
     WHERE subject_id = ? AND episode_type = 0 AND airdate BETWEEN ? AND ?
       AND sort > ? ORDER BY airdate, sort`,
  );
  const transaction = appDb.transaction(() => {
    for (const item of preferences.episodeNotificationsEnabled
      ? library.filter((entry) => entry.status === "watching")
      : []) {
      const rows = episodes.all(item.subjectId, earliest, today, item.episodeProgress) as Array<{
        id: number; subject_id: number; sort: number; name: string; name_cn: string; airdate: string;
      }>;
      for (const episode of rows) {
        const result = insert.run(
          userId,
          "episode_aired",
          item.subjectId,
          episode.id,
          `episode:${item.subjectId}:${episode.id}`,
          JSON.stringify({ episodeSort: episode.sort, episodeName: episode.name_cn || episode.name, airdate: episode.airdate }),
          `${episode.airdate}T12:00:00.000Z`,
        );
        created += result.changes;
      }
    }
    if (preferences.episodeNotificationsEnabled) {
      for (const item of library) {
        if (!item.subject.endDate || item.subject.endDate < earliest || item.subject.endDate > today || item.subject.endDate < item.createdAt.slice(0, 10)) continue;
        const result = insert.run(
          userId,
          "series_completed",
          item.subjectId,
          null,
          `completed:${item.subjectId}:${item.subject.endDate}`,
          JSON.stringify({ endDate: item.subject.endDate, episodeCount: item.subject.episodeCount }),
          `${item.subject.endDate}T12:00:00.000Z`,
        );
        created += result.changes;
      }
    }
  });
  transaction();

  const country = preferences.temporaryCountry || preferences.homeCountry;
  if (country && preferences.availabilityNotificationsEnabled) {
    const availability = getAvailabilityForSubjects(library.map((item) => item.subjectId), country);
    const stateById = new Map(library.map((item) => [item.subjectId, item]));
    const availabilityTransaction = appDb.transaction(() => {
      for (const item of availability) {
        const state = stateById.get(item.subjectId);
        if (!state) continue;
        for (const offer of item.offers.filter((candidate) => !preferences.hiddenProviders.includes(candidate.provider.id))) {
          if (offer.stale || offer.checkedAt < state.createdAt) continue;
          const result = insert.run(
            userId,
            "availability_added",
            item.subjectId,
            null,
            `availability:${item.subjectId}:${country}:${offer.provider.id}:${offer.offerType}`,
            JSON.stringify({ countryCode: country, providerId: offer.provider.id, providerName: offer.provider.name, offerType: offer.offerType, sourceUrl: offer.sourceUrl }),
            offer.checkedAt,
          );
          created += result.changes;
        }
      }
    });
    availabilityTransaction();
  }

  for (const item of library) {
    appDb.prepare(
      `UPDATE in_app_notification SET read_at = COALESCE(read_at, CURRENT_TIMESTAMP)
       WHERE user_id = ? AND subject_id = ? AND type = 'episode_aired'
         AND CAST(json_extract(payload_json, '$.episodeSort') AS REAL) <= ?`,
    ).run(userId, item.subjectId, item.episodeProgress);
  }
  return created;
}

export function listNotifications(userId: string, limit = 30): { items: InAppNotification[]; unreadCount: number } {
  buildUserNotifications(userId);
  const appDb = getAppDb();
  const rows = appDb.prepare(
    `SELECT id, type, subject_id, episode_id, payload_json, read_at, created_at
     FROM in_app_notification WHERE user_id = ?
     ORDER BY read_at IS NULL DESC, created_at DESC LIMIT ?`,
  ).all(userId, Math.max(1, Math.min(100, limit))) as NotificationRow[];
  const subjects = getSubjects(rows.flatMap((row) => row.subject_id ? [row.subject_id] : []));
  const byId = new Map(subjects.map((subject) => [subject.id, subject]));
  const unreadCount = Number((appDb.prepare(
    "SELECT count(*) AS count FROM in_app_notification WHERE user_id = ? AND read_at IS NULL",
  ).get(userId) as { count: number }).count);
  return {
    unreadCount,
    items: rows.map((row) => ({
      id: row.id,
      type: row.type,
      subjectId: row.subject_id,
      episodeId: row.episode_id,
      subject: row.subject_id ? byId.get(row.subject_id) || null : null,
      payload: parsePayload(row.payload_json),
      readAt: row.read_at,
      createdAt: row.created_at,
    })),
  };
}

export function markNotificationsRead(userId: string, notificationId: number | null): number {
  const result = notificationId === null
    ? getAppDb().prepare(
      "UPDATE in_app_notification SET read_at = CURRENT_TIMESTAMP WHERE user_id = ? AND read_at IS NULL",
    ).run(userId)
    : getAppDb().prepare(
      "UPDATE in_app_notification SET read_at = CURRENT_TIMESTAMP WHERE user_id = ? AND id = ? AND read_at IS NULL",
    ).run(userId, notificationId);
  return result.changes;
}
