#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const ROOT = path.resolve(import.meta.dirname, "..");
const app = new Database(path.join(ROOT, "data", "app.db"));
app.pragma("journal_mode = WAL");
app.pragma("busy_timeout = 5000");
const hasTracking = app.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'user_subject_state'").get();
const hasNotifications = app.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'in_app_notification'").get();
if (!hasTracking || !hasNotifications) {
  console.log(JSON.stringify({ status: "skipped", reason: "Tracking tables have not been initialized" }));
  app.close();
  process.exit(0);
}

const bangumi = new Database(path.join(ROOT, "data", "bangumi.db"), { readonly: true });
const today = new Date().toISOString().slice(0, 10);
const earliest = new Date(Date.now() - 21 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const watching = app.prepare(
  `SELECT s.user_id, s.subject_id, s.episode_progress
   FROM user_subject_state s
   LEFT JOIN user_viewing_preference p ON p.user_id = s.user_id
   WHERE s.status = 'watching' AND COALESCE(p.episode_notifications_enabled, 1) = 1`,
).all();
const completionCandidates = app.prepare(
  `SELECT s.user_id, s.subject_id, s.created_at
   FROM user_subject_state s
   LEFT JOIN user_viewing_preference p ON p.user_id = s.user_id
   WHERE s.status IN ('watching', 'wish') AND COALESCE(p.episode_notifications_enabled, 1) = 1`,
).all();
const episodes = bangumi.prepare(
  `SELECT id, subject_id, sort, name, name_cn, airdate FROM episodes
   WHERE subject_id = ? AND episode_type = 0 AND airdate BETWEEN ? AND ? AND sort > ?`,
);
const insert = app.prepare(
  `INSERT OR IGNORE INTO in_app_notification(
     user_id, type, subject_id, episode_id, dedupe_key, payload_json, created_at
   ) VALUES (?, 'episode_aired', ?, ?, ?, ?, ?)`,
);
const completedSubject = bangumi.prepare(
  `SELECT end_date, episode_count FROM subjects
   WHERE id = ? AND end_date BETWEEN ? AND ?`,
);
const insertCompleted = app.prepare(
  `INSERT OR IGNORE INTO in_app_notification(
     user_id, type, subject_id, episode_id, dedupe_key, payload_json, created_at
   ) VALUES (?, 'series_completed', ?, NULL, ?, ?, ?)`,
);
let created = 0;
app.transaction(() => {
  for (const state of watching) {
    for (const episode of episodes.all(state.subject_id, earliest, today, state.episode_progress)) {
      created += insert.run(
        state.user_id,
        state.subject_id,
        episode.id,
        `episode:${state.subject_id}:${episode.id}`,
        JSON.stringify({ episodeSort: episode.sort, episodeName: episode.name_cn || episode.name, airdate: episode.airdate }),
        `${episode.airdate}T12:00:00.000Z`,
      ).changes;
    }
  }
  for (const state of completionCandidates) {
    const subject = completedSubject.get(state.subject_id, earliest, today);
    if (!subject?.end_date || subject.end_date < String(state.created_at).slice(0, 10)) continue;
    created += insertCompleted.run(
      state.user_id,
      state.subject_id,
      `completed:${state.subject_id}:${subject.end_date}`,
      JSON.stringify({ endDate: subject.end_date, episodeCount: subject.episode_count }),
      `${subject.end_date}T12:00:00.000Z`,
    ).changes;
  }
})();

const availabilityPath = path.join(ROOT, "data", "availability.db");
if (fs.existsSync(availabilityPath)) {
  const availability = new Database(availabilityPath);
  availability.pragma("busy_timeout = 5000");
  availability.exec(fs.readFileSync(path.join(ROOT, "src", "lib", "availability-schema.sql"), "utf8"));
  const tracked = app.prepare(
    `SELECT s.user_id, s.subject_id, s.created_at,
            COALESCE(p.temporary_country, p.home_country) AS country_code,
            COALESCE(p.hidden_providers_json, '[]') AS hidden_providers_json
     FROM user_subject_state s
     JOIN user_viewing_preference p ON p.user_id = s.user_id
     WHERE s.status IN ('watching', 'wish')
       AND p.availability_notifications_enabled = 1
       AND COALESCE(p.temporary_country, p.home_country) IS NOT NULL`,
  ).all();
  const automaticOffers = availability.prepare(
    `SELECT o.provider_id, o.offer_type, o.source_url, o.checked_at, o.expires_at,
            p.name AS provider_name, p.homepage_url
     FROM streaming_offer o
     JOIN streaming_provider p ON p.id = o.provider_id AND p.active = 1
     WHERE o.subject_id = ? AND o.country_code = ?`,
  );
  const overrides = availability.prepare(
    `SELECT v.provider_id, v.status, COALESCE(v.offer_type, 'flatrate') AS offer_type,
            v.source_url, v.checked_at, v.expires_at,
            p.name AS provider_name, p.homepage_url
     FROM availability_override v
     JOIN streaming_provider p ON p.id = v.provider_id AND p.active = 1
     WHERE v.subject_id = ? AND v.country_code = ? AND v.active = 1`,
  );
  const insertAvailability = app.prepare(
    `INSERT OR IGNORE INTO in_app_notification(
       user_id, type, subject_id, episode_id, dedupe_key, payload_json, created_at
     ) VALUES (?, 'availability_added', ?, NULL, ?, ?, ?)`,
  );
  const now = Date.now();
  app.transaction(() => {
    for (const state of tracked) {
      let hidden = [];
      try { hidden = JSON.parse(state.hidden_providers_json); } catch { hidden = []; }
      const hiddenProviders = new Set(Array.isArray(hidden) ? hidden : []);
      const offersByProvider = new Map();
      for (const offer of automaticOffers.all(state.subject_id, state.country_code)) {
        offersByProvider.set(offer.provider_id, offer);
      }
      for (const override of overrides.all(state.subject_id, state.country_code)) {
        if (override.status === "unavailable") offersByProvider.delete(override.provider_id);
        else offersByProvider.set(override.provider_id, override);
      }
      for (const offer of offersByProvider.values()) {
        if (hiddenProviders.has(offer.provider_id)) continue;
        if (offer.expires_at && Date.parse(offer.expires_at) <= now) continue;
        if (offer.checked_at < state.created_at) continue;
        created += insertAvailability.run(
          state.user_id,
          state.subject_id,
          `availability:${state.subject_id}:${state.country_code}:${offer.provider_id}:${offer.offer_type}`,
          JSON.stringify({
            countryCode: state.country_code,
            providerId: offer.provider_id,
            providerName: offer.provider_name,
            offerType: offer.offer_type,
            sourceUrl: offer.source_url || offer.homepage_url,
          }),
          offer.checked_at,
        ).changes;
      }
    }
  })();
  availability.prepare(
    `INSERT INTO availability_sync_log(source, task, status, processed_count, changed_count, started_at, finished_at)
     VALUES ('internal', 'notification-builder', 'success', ?, ?, ?, ?)`,
  ).run(watching.length + completionCandidates.length + tracked.length, created, new Date().toISOString(), new Date().toISOString());
  availability.close();
}
console.log(JSON.stringify({ status: "success", users: new Set([...watching, ...completionCandidates].map((item) => item.user_id)).size, created }));
bangumi.close();
app.close();
