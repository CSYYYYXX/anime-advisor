import "server-only";

import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

let connection: Database.Database | null = null;

const PROVIDERS = [
  ["bilibili", "哔哩哔哩", "Bilibili", "https://www.bilibili.com/anime/", ["CN"]],
  ["tencent-video", "腾讯视频", "腾讯", "https://v.qq.com/channel/cartoon", ["CN"]],
  ["iqiyi", "爱奇艺", "爱奇艺", "https://www.iqiyi.com/dongman/", ["CN"]],
  ["youku", "优酷", "优酷", "https://www.youku.com/channel/webcomic", ["CN"]],
  ["mgtv", "芒果TV", "芒果", "https://www.mgtv.com/cartoon/", ["CN"]],
  ["danime", "dアニメストア", "dアニメ", "https://animestore.docomo.ne.jp/", ["JP"]],
  ["abema", "ABEMA", "ABEMA", "https://abema.tv/video/genre/animation", ["JP"]],
  ["unext", "U-NEXT", "U-NEXT", "https://video.unext.jp/genre/anime", ["JP"]],
  ["amazon-prime-video", "Amazon Prime Video", "Prime Video", "https://www.primevideo.com/", ["JP", "US", "HK", "TW"]],
  ["netflix", "Netflix", "Netflix", "https://www.netflix.com/browse/genre/7424", ["JP", "US", "HK", "TW"]],
  ["disney-plus", "Disney+", "Disney+", "https://www.disneyplus.com/", ["JP", "US", "HK", "TW"]],
  ["crunchyroll", "Crunchyroll", "Crunchyroll", "https://www.crunchyroll.com/videos/anime", ["US"]],
  ["hidive", "HIDIVE", "HIDIVE", "https://www.hidive.com/", ["US"]],
  ["hulu", "Hulu", "Hulu", "https://www.hulu.com/hub/anime", ["US", "JP"]],
  ["bilibili-global", "Bilibili Global", "Bilibili", "https://www.bilibili.tv/", ["HK", "TW", "US"]],
  ["bahamut-anime", "巴哈姆特動畫瘋", "動畫瘋", "https://ani.gamer.com.tw/", ["TW"]],
  ["myvideo", "MyVideo", "MyVideo", "https://www.myvideo.net.tw/", ["TW"]],
  ["viu", "Viu", "Viu", "https://www.viu.com/", ["HK"]],
] as const;

export function getAvailabilityDb(): Database.Database {
  if (connection) return connection;
  const databasePath = path.join(/* turbopackIgnore: true */ process.cwd(), "data", "availability.db");
  connection = new Database(databasePath);
  connection.pragma("journal_mode = WAL");
  connection.pragma("busy_timeout = 5000");
  connection.pragma("foreign_keys = ON");
  fs.chmodSync(databasePath, 0o600);
  connection.exec(`
    CREATE TABLE IF NOT EXISTS subject_external_id (
      subject_id INTEGER NOT NULL,
      source TEXT NOT NULL,
      external_id TEXT NOT NULL,
      source_url TEXT NOT NULL DEFAULT '',
      mapping_confidence REAL NOT NULL DEFAULT 0 CHECK(mapping_confidence >= 0 AND mapping_confidence <= 1),
      review_status TEXT NOT NULL DEFAULT 'pending' CHECK(review_status IN ('accepted', 'pending', 'rejected')),
      locked INTEGER NOT NULL DEFAULT 0 CHECK(locked IN (0, 1)),
      reviewed_by TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY(subject_id, source)
    );
    CREATE INDEX IF NOT EXISTS subject_external_id_review
      ON subject_external_id(source, review_status, mapping_confidence DESC);

    CREATE TABLE IF NOT EXISTS streaming_provider (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      homepage_url TEXT NOT NULL,
      countries_json TEXT NOT NULL DEFAULT '[]',
      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS streaming_offer (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subject_id INTEGER NOT NULL,
      country_code TEXT NOT NULL CHECK(length(country_code) = 2),
      provider_id TEXT NOT NULL REFERENCES streaming_provider(id),
      offer_type TEXT NOT NULL CHECK(offer_type IN ('flatrate', 'free', 'ads', 'rent', 'buy')),
      source TEXT NOT NULL,
      source_offer_id TEXT NOT NULL DEFAULT '',
      source_url TEXT NOT NULL,
      checked_at TEXT NOT NULL,
      expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(subject_id, country_code, provider_id, offer_type, source)
    );
    CREATE INDEX IF NOT EXISTS streaming_offer_subject_country
      ON streaming_offer(subject_id, country_code, checked_at DESC);
    CREATE INDEX IF NOT EXISTS streaming_offer_provider_country
      ON streaming_offer(provider_id, country_code, subject_id);

    CREATE TABLE IF NOT EXISTS availability_override (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subject_id INTEGER NOT NULL,
      country_code TEXT NOT NULL CHECK(length(country_code) = 2),
      provider_id TEXT NOT NULL REFERENCES streaming_provider(id),
      status TEXT NOT NULL CHECK(status IN ('available', 'unavailable')),
      offer_type TEXT CHECK(offer_type IS NULL OR offer_type IN ('flatrate', 'free', 'ads', 'rent', 'buy')),
      source_url TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
      actor_user_id TEXT NOT NULL,
      checked_at TEXT NOT NULL,
      expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(subject_id, country_code, provider_id)
    );
    CREATE INDEX IF NOT EXISTS availability_override_subject_country
      ON availability_override(subject_id, country_code, active);

    CREATE TABLE IF NOT EXISTS availability_report (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reporter_user_id TEXT NOT NULL,
      subject_id INTEGER NOT NULL,
      country_code TEXT NOT NULL CHECK(length(country_code) = 2),
      provider_id TEXT REFERENCES streaming_provider(id),
      report_type TEXT NOT NULL CHECK(report_type IN ('missing', 'incorrect', 'expired', 'other')),
      message TEXT NOT NULL DEFAULT '',
      source_url TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'accepted', 'rejected')),
      reviewed_by TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS availability_report_status
      ON availability_report(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS availability_sync_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT NOT NULL,
      task TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('running', 'success', 'failed', 'skipped')),
      processed_count INTEGER NOT NULL DEFAULT 0,
      changed_count INTEGER NOT NULL DEFAULT 0,
      request_count INTEGER NOT NULL DEFAULT 0,
      remaining_quota INTEGER,
      error TEXT,
      started_at TEXT NOT NULL,
      finished_at TEXT
    );
    CREATE INDEX IF NOT EXISTS availability_sync_log_started
      ON availability_sync_log(started_at DESC);
  `);
  const syncLogColumns = new Set(
    (connection.prepare("PRAGMA table_info(availability_sync_log)").all() as Array<{ name: string }>).map((column) => column.name),
  );
  if (!syncLogColumns.has("request_count")) {
    connection.exec("ALTER TABLE availability_sync_log ADD COLUMN request_count INTEGER NOT NULL DEFAULT 0");
  }
  const seed = connection.prepare(`
    INSERT INTO streaming_provider(id, name, short_name, homepage_url, countries_json, updated_at)
    VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      short_name = excluded.short_name,
      homepage_url = excluded.homepage_url,
      countries_json = excluded.countries_json,
      updated_at = excluded.updated_at
  `);
  connection.transaction(() => {
    for (const [id, name, shortName, homepageUrl, countries] of PROVIDERS) {
      seed.run(id, name, shortName, homepageUrl, JSON.stringify(countries));
    }
  })();
  return connection;
}
