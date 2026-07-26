#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const root = path.resolve(import.meta.dirname, "..");
const dataDir = path.join(root, "data");
const backupRoot = path.join(dataDir, "backups");

function latestBackup() {
  const entries = fs.readdirSync(backupRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith("backup-"))
    .map((entry) => entry.name)
    .sort()
    .reverse();
  if (!entries.length) throw new Error("No backup is available for restore verification");
  return path.join(backupRoot, entries[0]);
}

const requested = process.argv[2] ? path.resolve(process.argv[2]) : latestBackup();
const relative = path.relative(backupRoot, requested);
if (relative.startsWith("..") || path.isAbsolute(relative)) throw new Error("Backup path must be inside data/backups");
const manifestPath = path.join(requested, "manifest.json");
if (!fs.existsSync(manifestPath)) throw new Error("Backup manifest is missing");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

const expectations = {
  "app.db": {
    tables: ["user", "session", "user_subject_state", "user_subject_event", "user_viewing_preference", "in_app_notification", "recommendation_events", "product_event"],
    counts: { users: "SELECT count(*) AS count FROM user", libraryStates: "SELECT count(*) AS count FROM user_subject_state" },
  },
  "availability.db": {
    tables: ["subject_external_id", "streaming_provider", "streaming_offer", "availability_override", "availability_report", "availability_sync_log"],
    counts: { mappings: "SELECT count(*) AS count FROM subject_external_id", offers: "SELECT count(*) AS count FROM streaming_offer" },
  },
};

const temporary = fs.mkdtempSync(path.join(dataDir, "restore-check-"));
fs.chmodSync(temporary, 0o700);
const results = {};
try {
  for (const [name, expectation] of Object.entries(expectations)) {
    const source = path.join(requested, name);
    if (!fs.existsSync(source) || !manifest.databases?.[name]) throw new Error(`${name} is missing from the backup`);
    if (fs.statSync(source).size !== Number(manifest.databases[name].bytes)) throw new Error(`${name} size does not match its manifest`);
    const restored = path.join(temporary, name);
    fs.copyFileSync(source, restored);
    fs.chmodSync(restored, 0o600);
    const database = new Database(restored);
    database.pragma("foreign_keys = ON");
    const integrity = database.pragma("integrity_check", { simple: true });
    const foreignKeyErrors = database.pragma("foreign_key_check").length;
    const tables = new Set(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name));
    const missingTables = expectation.tables.filter((table) => !tables.has(table));
    if (integrity !== "ok") throw new Error(`${name} restore integrity check failed: ${integrity}`);
    if (foreignKeyErrors) throw new Error(`${name} restore has ${foreignKeyErrors} foreign key errors`);
    if (missingTables.length) throw new Error(`${name} restore is missing tables: ${missingTables.join(", ")}`);
    database.exec("BEGIN IMMEDIATE; CREATE TABLE __restore_write_probe(value INTEGER NOT NULL); INSERT INTO __restore_write_probe VALUES (1); ROLLBACK;");
    const probeRemained = Boolean(database.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '__restore_write_probe'").get());
    if (probeRemained) throw new Error(`${name} restore write probe did not roll back`);
    const counts = Object.fromEntries(Object.entries(expectation.counts).map(([key, sql]) => [key, Number(database.prepare(sql).get().count)]));
    database.close();
    results[name] = { integrity, foreignKeyErrors, missingTables, writeRollback: "ok", counts };
  }
  console.log(JSON.stringify({ status: "passed", backup: path.basename(requested), createdAt: manifest.createdAt, databases: results }, null, 2));
} finally {
  fs.rmSync(temporary, { recursive: true, force: true });
}
