-- Cloudflare D1 schema (SQLite)
CREATE TABLE IF NOT EXISTS prospects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  platform TEXT NOT NULL,              -- instagram | facebook
  source TEXT NOT NULL,                -- hashtag | commenter | dm
  ext_id TEXT NOT NULL UNIQUE,         -- media id / user id
  username TEXT,
  permalink TEXT,
  caption TEXT,
  hashtag TEXT,
  exam TEXT,
  score INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'new',  -- new | done | skip
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_prospects_status ON prospects(status, score DESC);

CREATE TABLE IF NOT EXISTS replies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  platform TEXT NOT NULL,
  kind TEXT NOT NULL,                  -- comment | dm
  ext_id TEXT NOT NULL UNIQUE,         -- comment id or message id
  user_id TEXT,
  exam TEXT,
  ok INTEGER NOT NULL DEFAULT 1,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_replies_user ON replies(user_id, created_at);

CREATE TABLE IF NOT EXISTS hashtags (
  name TEXT PRIMARY KEY,
  ig_id TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ran_at TEXT NOT NULL DEFAULT (datetime('now')),
  found INTEGER NOT NULL DEFAULT 0,
  inserted INTEGER NOT NULL DEFAULT 0,
  message TEXT
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
