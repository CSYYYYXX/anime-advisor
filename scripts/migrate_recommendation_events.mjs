import Database from "better-sqlite3";

const app = new Database("data/app.db");
const archive = new Database("data/bangumi.db", { readonly: true });
app.pragma("journal_mode = WAL");
app.pragma("busy_timeout = 5000");
app.exec(`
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

const tableExists = archive.prepare(
  "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'recommendation_events'",
).get();
if (!tableExists) {
  console.log("Archive contains no legacy recommendation events");
  process.exit(0);
}

const rows = archive.prepare(
  "SELECT id, created_at, query, intent_json, result_ids, model_used FROM recommendation_events ORDER BY id",
).all();
const insert = app.prepare(`
  INSERT OR IGNORE INTO recommendation_events(
    source_key, created_at, query, intent_json, result_ids, model_used, algorithm_version
  ) VALUES (?, ?, ?, ?, ?, ?, 'legacy-archive')
`);
const migrate = app.transaction(() => {
  let changes = 0;
  for (const row of rows) {
    changes += insert.run(
      `bangumi:${row.id}`,
      row.created_at,
      row.query,
      row.intent_json,
      row.result_ids,
      row.model_used,
    ).changes;
  }
  return changes;
});
const changes = migrate();
console.log(`Migrated ${changes} legacy recommendation events (${rows.length} available)`);
