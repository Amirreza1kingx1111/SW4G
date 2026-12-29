-- SW4G migration 0004: durable multiplayer match history.
-- Additive only. Remote application remains blocked until the staging
-- migration ledger is safely baselined and a restorable backup is verified.

CREATE TABLE IF NOT EXISTS game_matches (
  match_id TEXT PRIMARY KEY,
  room_code TEXT NOT NULL UNIQUE REFERENCES game_rooms(room_code) ON DELETE RESTRICT,
  game_code TEXT NOT NULL REFERENCES game_catalog(game_code) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','abandoned')),
  winner_user_id TEXT REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  completed_at TEXT,
  result_json TEXT CHECK (result_json IS NULL OR json_valid(result_json))
);

CREATE INDEX IF NOT EXISTS idx_game_matches_game_started
  ON game_matches(game_code, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_game_matches_status_started
  ON game_matches(status, started_at DESC);

CREATE TABLE IF NOT EXISTS game_match_players (
  match_id TEXT NOT NULL REFERENCES game_matches(match_id) ON DELETE RESTRICT,
  telegram_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  seat INTEGER NOT NULL CHECK (seat BETWEEN 0 AND 3),
  score INTEGER NOT NULL DEFAULT 0 CHECK (score >= 0),
  xp_delta INTEGER NOT NULL DEFAULT 0 CHECK (xp_delta >= 0),
  elo_before INTEGER NOT NULL DEFAULT 1000 CHECK (elo_before >= 0),
  elo_after INTEGER NOT NULL DEFAULT 1000 CHECK (elo_after >= 0),
  token_delta INTEGER NOT NULL DEFAULT 0 CHECK (token_delta >= 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (match_id, telegram_user_id),
  UNIQUE (match_id, seat)
);

CREATE INDEX IF NOT EXISTS idx_game_match_players_user
  ON game_match_players(telegram_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_game_match_players_elo
  ON game_match_players(elo_after DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS game_match_events (
  event_ref TEXT PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES game_matches(match_id) ON DELETE RESTRICT,
  event_type TEXT NOT NULL CHECK (event_type IN ('match_started','match_completed','match_abandoned')),
  payload_json TEXT CHECK (payload_json IS NULL OR json_valid(payload_json)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_game_match_events_match_created
  ON game_match_events(match_id, created_at ASC);
