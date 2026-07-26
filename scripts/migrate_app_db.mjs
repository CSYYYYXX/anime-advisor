#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const root = path.resolve(import.meta.dirname, "..");
const databasePath = path.join(root, "data", "app.db");
const availabilityPath = path.join(root, "data", "availability.db");
const schemaPath = path.join(root, "src", "lib", "app-schema.sql");
const availabilitySchemaPath = path.join(root, "src", "lib", "availability-schema.sql");
const database = new Database(databasePath);
database.pragma("journal_mode = WAL");
database.pragma("busy_timeout = 5000");
database.pragma("foreign_keys = ON");
database.exec(fs.readFileSync(schemaPath, "utf8"));
const preferenceColumns = new Set(database.prepare("PRAGMA table_info(user_viewing_preference)").all().map((column) => column.name));
if (!preferenceColumns.has("preferred_offer_types_json")) {
  database.exec("ALTER TABLE user_viewing_preference ADD COLUMN preferred_offer_types_json TEXT NOT NULL DEFAULT '[]'");
}
if (!preferenceColumns.has("episode_notifications_enabled")) {
  database.exec("ALTER TABLE user_viewing_preference ADD COLUMN episode_notifications_enabled INTEGER NOT NULL DEFAULT 1 CHECK (episode_notifications_enabled IN (0, 1))");
}
if (!preferenceColumns.has("availability_notifications_enabled")) {
  database.exec("ALTER TABLE user_viewing_preference ADD COLUMN availability_notifications_enabled INTEGER NOT NULL DEFAULT 1 CHECK (availability_notifications_enabled IN (0, 1))");
}
const integrity = database.pragma("integrity_check", { simple: true });
const tables = database.prepare(
  `SELECT count(*) AS count FROM sqlite_master WHERE type = 'table'
   AND name IN ('user_subject_state', 'user_subject_event', 'user_viewing_preference', 'in_app_notification', 'recommendation_events')`,
).get().count;
database.close();
fs.chmodSync(databasePath, 0o600);
if (integrity !== "ok" || tables !== 5) throw new Error(`app.db migration verification failed: integrity=${integrity}, tables=${tables}`);
const availability = new Database(availabilityPath);
availability.pragma("journal_mode = WAL");
availability.pragma("busy_timeout = 5000");
availability.exec(fs.readFileSync(availabilitySchemaPath, "utf8"));
const syncLogColumns = new Set(availability.prepare("PRAGMA table_info(availability_sync_log)").all().map((column) => column.name));
if (!syncLogColumns.has("request_count")) availability.exec("ALTER TABLE availability_sync_log ADD COLUMN request_count INTEGER NOT NULL DEFAULT 0");
const availabilityIntegrity = availability.pragma("integrity_check", { simple: true });
availability.close();
fs.chmodSync(availabilityPath, 0o600);
if (availabilityIntegrity !== "ok") throw new Error(`availability.db migration verification failed: integrity=${availabilityIntegrity}`);
console.log(JSON.stringify({ status: "success", integrity, trackingTables: tables, availabilityIntegrity, syncRequestCount: true }));
