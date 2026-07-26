import "server-only";

import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

let connection: Database.Database | null = null;

export function getAppDb(): Database.Database {
  if (!connection) {
    const databasePath = path.join(/* turbopackIgnore: true */ process.cwd(), "data", "app.db");
    connection = new Database(databasePath);
    connection.pragma("journal_mode = WAL");
    connection.pragma("busy_timeout = 5000");
    connection.pragma("foreign_keys = ON");
    fs.chmodSync(databasePath, 0o600);
    connection.exec(fs.readFileSync(
      path.join(/* turbopackIgnore: true */ process.cwd(), "src", "lib", "app-schema.sql"),
      "utf8",
    ));
    connection.exec(`
      CREATE TABLE IF NOT EXISTS seasonal_reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subject_id INTEGER NOT NULL,
        season_year INTEGER NOT NULL,
        season_month INTEGER NOT NULL CHECK (season_month IN (1, 4, 7, 10)),
        source TEXT NOT NULL CHECK (source IN ('g', 'n')),
        content_json TEXT NOT NULL DEFAULT '{}',
        score REAL,
        author_user_id TEXT,
        model TEXT,
        community_comment_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(subject_id, source)
      );
      CREATE INDEX IF NOT EXISTS seasonal_reviews_season
        ON seasonal_reviews(season_year, season_month, source);
      CREATE TABLE IF NOT EXISTS admin_audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        actor_user_id TEXT NOT NULL,
        target_user_id TEXT,
        action TEXT NOT NULL,
        details_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS admin_audit_log_created
        ON admin_audit_log(created_at DESC);
      CREATE TABLE IF NOT EXISTS user_subject_state (
        user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
        subject_id INTEGER NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('wish', 'watching', 'completed', 'paused', 'dropped', 'not_interested')),
        episode_progress REAL NOT NULL DEFAULT 0 CHECK (episode_progress >= 0),
        user_score REAL CHECK (user_score IS NULL OR (user_score >= 0 AND user_score <= 10)),
        notes TEXT NOT NULL DEFAULT '',
        started_at TEXT,
        finished_at TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY(user_id, subject_id)
      );
      CREATE INDEX IF NOT EXISTS user_subject_state_status
        ON user_subject_state(user_id, status, updated_at DESC);
      CREATE INDEX IF NOT EXISTS user_subject_state_subject
        ON user_subject_state(subject_id, status);
      CREATE TABLE IF NOT EXISTS user_subject_event (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
        subject_id INTEGER NOT NULL,
        action TEXT NOT NULL,
        previous_status TEXT,
        next_status TEXT,
        episode_progress REAL,
        details_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS user_subject_event_user
        ON user_subject_event(user_id, created_at DESC);
      CREATE TABLE IF NOT EXISTS user_viewing_preference (
        user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
        home_country TEXT,
        temporary_country TEXT,
        preferred_providers_json TEXT NOT NULL DEFAULT '[]',
        hidden_providers_json TEXT NOT NULL DEFAULT '[]',
        availability_mode TEXT NOT NULL DEFAULT 'prefer' CHECK (availability_mode IN ('ignore', 'prefer', 'require')),
        preferred_offer_types_json TEXT NOT NULL DEFAULT '[]',
        episode_notifications_enabled INTEGER NOT NULL DEFAULT 1 CHECK (episode_notifications_enabled IN (0, 1)),
        availability_notifications_enabled INTEGER NOT NULL DEFAULT 1 CHECK (availability_notifications_enabled IN (0, 1)),
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS in_app_notification (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        subject_id INTEGER,
        episode_id INTEGER,
        dedupe_key TEXT NOT NULL,
        payload_json TEXT NOT NULL DEFAULT '{}',
        read_at TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(user_id, dedupe_key)
      );
      CREATE INDEX IF NOT EXISTS in_app_notification_user
        ON in_app_notification(user_id, read_at, created_at DESC);
      CREATE TABLE IF NOT EXISTS recommendation_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_key TEXT UNIQUE,
        user_id TEXT REFERENCES user(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        query TEXT NOT NULL,
        intent_json TEXT NOT NULL,
        result_ids TEXT NOT NULL,
        model_used INTEGER NOT NULL DEFAULT 0,
        algorithm_version TEXT NOT NULL DEFAULT 'legacy'
      );
      CREATE INDEX IF NOT EXISTS recommendation_events_created
        ON recommendation_events(created_at DESC);
      CREATE INDEX IF NOT EXISTS recommendation_events_user
        ON recommendation_events(user_id, created_at DESC);
    `);
    const preferenceColumns = new Set(
      (connection.prepare("PRAGMA table_info(user_viewing_preference)").all() as Array<{ name: string }>).map((column) => column.name),
    );
    if (!preferenceColumns.has("preferred_offer_types_json")) {
      connection.exec("ALTER TABLE user_viewing_preference ADD COLUMN preferred_offer_types_json TEXT NOT NULL DEFAULT '[]'");
    }
    if (!preferenceColumns.has("episode_notifications_enabled")) {
      connection.exec("ALTER TABLE user_viewing_preference ADD COLUMN episode_notifications_enabled INTEGER NOT NULL DEFAULT 1 CHECK (episode_notifications_enabled IN (0, 1))");
    }
    if (!preferenceColumns.has("availability_notifications_enabled")) {
      connection.exec("ALTER TABLE user_viewing_preference ADD COLUMN availability_notifications_enabled INTEGER NOT NULL DEFAULT 1 CHECK (availability_notifications_enabled IN (0, 1))");
    }
  }
  return connection;
}
