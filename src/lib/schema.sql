PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS subjects (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  name_cn TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  date TEXT,
  end_date TEXT,
  year INTEGER,
  platform TEXT NOT NULL DEFAULT '',
  score REAL NOT NULL DEFAULT 0,
  rank INTEGER NOT NULL DEFAULT 0,
  votes INTEGER NOT NULL DEFAULT 0,
  favorite INTEGER NOT NULL DEFAULT 0,
  episode_count INTEGER,
  tags_json TEXT NOT NULL DEFAULT '[]',
  meta_tags_json TEXT NOT NULL DEFAULT '[]',
  infobox TEXT NOT NULL DEFAULT '',
  nsfw INTEGER NOT NULL DEFAULT 0,
  image TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_subjects_quality ON subjects(score DESC, votes DESC);
CREATE INDEX IF NOT EXISTS idx_subjects_rank ON subjects(rank);
CREATE INDEX IF NOT EXISTS idx_subjects_year ON subjects(year);
CREATE INDEX IF NOT EXISTS idx_subjects_platform ON subjects(platform);

CREATE VIRTUAL TABLE IF NOT EXISTS subject_fts USING fts5(
  name,
  name_cn,
  summary,
  tags,
  content='',
  tokenize='unicode61 remove_diacritics 2'
);

CREATE TABLE IF NOT EXISTS subject_relations (
  subject_id INTEGER NOT NULL,
  related_subject_id INTEGER NOT NULL,
  relation_type TEXT NOT NULL DEFAULT '',
  relation_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (subject_id, related_subject_id, relation_type)
);

CREATE INDEX IF NOT EXISTS idx_relations_related ON subject_relations(related_subject_id);

CREATE TABLE IF NOT EXISTS episodes (
  id INTEGER PRIMARY KEY,
  subject_id INTEGER NOT NULL,
  episode_type INTEGER NOT NULL,
  sort REAL NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  name_cn TEXT NOT NULL DEFAULT '',
  airdate TEXT,
  duration_minutes INTEGER,
  description TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS episodes_subject_sort
  ON episodes(subject_id, episode_type, sort);
CREATE INDEX IF NOT EXISTS episodes_airdate
  ON episodes(airdate);

CREATE TABLE IF NOT EXISTS metadata (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
