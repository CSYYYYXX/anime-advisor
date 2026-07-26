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
