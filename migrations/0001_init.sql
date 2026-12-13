-- D1 schema matching juru-website SQLite stores (audits, ranking_entries, daily_domain_quota)

CREATE TABLE IF NOT EXISTS audits (
  id TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  inserted_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS audits_expires ON audits(expires_at);

CREATE TABLE IF NOT EXISTS ranking_entries (
  domain TEXT NOT NULL,
  category TEXT NOT NULL,
  day TEXT NOT NULL,
  month TEXT NOT NULL,
  site_name TEXT NOT NULL,
  score REAL NOT NULL,
  grade TEXT NOT NULL,
  pillars TEXT NOT NULL,
  audited_at TEXT NOT NULL,
  PRIMARY KEY (domain, category, day)
);
CREATE INDEX IF NOT EXISTS idx_ranking_cat_month ON ranking_entries (category, month);

CREATE TABLE IF NOT EXISTS daily_domain_quota (
  domain TEXT NOT NULL,
  category TEXT NOT NULL,
  strategy TEXT NOT NULL,
  day_key TEXT NOT NULL,
  test_count INTEGER NOT NULL DEFAULT 0,
  last_report_json TEXT,
  last_audited_at TEXT,
  PRIMARY KEY (domain, category, strategy, day_key)
);
CREATE INDEX IF NOT EXISTS idx_daily_quota_day ON daily_domain_quota (day_key);
