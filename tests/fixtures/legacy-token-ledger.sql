CREATE TABLE players (
  telegram_id TEXT PRIMARY KEY,
  username TEXT,
  first_name TEXT,
  tokens INTEGER NOT NULL DEFAULT 100,
  level INTEGER NOT NULL DEFAULT 1,
  xp INTEGER NOT NULL DEFAULT 0,
  daily_claimed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE token_ledger (
  entry_id TEXT PRIMARY KEY,
  telegram_id TEXT NOT NULL,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (telegram_id) REFERENCES players(telegram_id)
);

CREATE INDEX idx_ledger_player_date ON token_ledger(telegram_id, created_at);

INSERT INTO players (telegram_id, username, first_name)
VALUES ('legacy-test-user', 'legacy', 'Legacy');

INSERT INTO token_ledger (entry_id, telegram_id, delta, reason)
VALUES ('legacy-seed', 'legacy-test-user', 25, 'legacy_seed');
