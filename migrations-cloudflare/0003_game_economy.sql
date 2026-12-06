-- SW4G migration 0003: card-game economy and platform records.
-- Additive only. Do not apply remotely until the existing staging schema
-- has a verified Wrangler migration-ledger baseline and a restorable backup.

CREATE TABLE IF NOT EXISTS game_profiles (
  telegram_user_id TEXT PRIMARY KEY,
  username TEXT,
  display_name TEXT NOT NULL DEFAULT '',
  xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
  elo INTEGER NOT NULL DEFAULT 1000 CHECK (elo >= 0),
  rank_code TEXT NOT NULL DEFAULT 'rookie' CHECK (length(rank_code) BETWEEN 1 AND 40),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS token_wallets (
  telegram_user_id TEXT PRIMARY KEY REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- The ledger is append-only. Wallet balance is changed only by its insert trigger.
CREATE TABLE IF NOT EXISTS game_token_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_ref TEXT NOT NULL UNIQUE,
  telegram_user_id TEXT NOT NULL REFERENCES token_wallets(telegram_user_id) ON DELETE RESTRICT,
  delta INTEGER NOT NULL CHECK (delta <> 0),
  reason TEXT NOT NULL CHECK (reason IN (
    'game_reward',
    'daily_bonus',
    'wheel_reward',
    'token_pack_purchase',
    'cosmetic_spend',
    'admin_adjustment'
  )),
  source_ref TEXT NOT NULL CHECK (length(source_ref) BETWEEN 1 AND 160),
  metadata_json TEXT CHECK (metadata_json IS NULL OR json_valid(metadata_json)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (reason, source_ref)
);

CREATE INDEX IF NOT EXISTS idx_game_token_ledger_user_created
  ON game_token_ledger(telegram_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_game_token_ledger_source
  ON game_token_ledger(source_ref);

CREATE TRIGGER IF NOT EXISTS trg_game_token_ledger_validate
BEFORE INSERT ON game_token_ledger
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM token_wallets WHERE telegram_user_id = NEW.telegram_user_id
    ) THEN RAISE(ABORT, 'token_wallet_missing')
  END;
  SELECT CASE
    WHEN (
      SELECT balance FROM token_wallets WHERE telegram_user_id = NEW.telegram_user_id
    ) + NEW.delta < 0 THEN RAISE(ABORT, 'insufficient_tokens')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_game_token_ledger_apply
AFTER INSERT ON game_token_ledger
BEGIN
  UPDATE token_wallets
  SET balance = balance + NEW.delta,
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE telegram_user_id = NEW.telegram_user_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_game_token_ledger_no_update
BEFORE UPDATE ON game_token_ledger
BEGIN
  SELECT RAISE(ABORT, 'game_token_ledger_immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_game_token_ledger_no_delete
BEFORE DELETE ON game_token_ledger
BEGIN
  SELECT RAISE(ABORT, 'game_token_ledger_immutable');
END;

CREATE TABLE IF NOT EXISTS game_catalog (
  game_code TEXT PRIMARY KEY,
  title_fa TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('classic','original','arcade')),
  access_tier TEXT NOT NULL DEFAULT 'free' CHECK (access_tier IN ('free','premium')),
  is_active INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0,1)),
  rules_version INTEGER NOT NULL DEFAULT 1 CHECK (rules_version >= 1),
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT OR IGNORE INTO game_catalog
  (game_code, title_fa, category, access_tier, is_active, rules_version, sort_order)
VALUES
  ('seven-khabith', 'هفت‌خبیث SW4G', 'classic', 'free', 1, 1, 10),
  ('hokm', 'حکم', 'classic', 'premium', 0, 1, 20),
  ('rami', 'رامی', 'classic', 'premium', 0, 1, 30),
  ('trap-chess', 'ترپ چس', 'original', 'premium', 0, 1, 100);

CREATE TABLE IF NOT EXISTS game_product_offers (
  product_id INTEGER PRIMARY KEY REFERENCES products(id) ON DELETE RESTRICT,
  offer_type TEXT NOT NULL CHECK (offer_type IN ('token_pack','game_unlock','cosmetic')),
  token_amount INTEGER,
  game_code TEXT REFERENCES game_catalog(game_code) ON DELETE RESTRICT,
  cosmetic_code TEXT,
  CHECK (
    (offer_type = 'token_pack' AND token_amount > 0 AND game_code IS NULL AND cosmetic_code IS NULL)
    OR
    (offer_type = 'game_unlock' AND token_amount IS NULL AND game_code IS NOT NULL AND cosmetic_code IS NULL)
    OR
    (offer_type = 'cosmetic' AND token_amount IS NULL AND game_code IS NULL AND length(cosmetic_code) BETWEEN 1 AND 80)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_game_product_offers_game_unlock
  ON game_product_offers(game_code) WHERE offer_type = 'game_unlock';

CREATE TABLE IF NOT EXISTS game_entitlements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  game_code TEXT NOT NULL REFERENCES game_catalog(game_code) ON DELETE RESTRICT,
  source_order_ref TEXT NOT NULL UNIQUE REFERENCES orders(order_ref) ON DELETE RESTRICT,
  granted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (telegram_user_id, game_code)
);

CREATE INDEX IF NOT EXISTS idx_game_entitlements_user
  ON game_entitlements(telegram_user_id, granted_at DESC);

CREATE TABLE IF NOT EXISTS player_cosmetics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  cosmetic_code TEXT NOT NULL CHECK (length(cosmetic_code) BETWEEN 1 AND 80),
  source_order_ref TEXT NOT NULL UNIQUE REFERENCES orders(order_ref) ON DELETE RESTRICT,
  granted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (telegram_user_id, cosmetic_code)
);

CREATE TABLE IF NOT EXISTS wheel_reward_config (
  reward_code TEXT PRIMARY KEY,
  token_amount INTEGER NOT NULL CHECK (token_amount >= 0),
  weight INTEGER NOT NULL CHECK (weight > 0),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS wheel_spins (
  spin_ref TEXT PRIMARY KEY,
  telegram_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  spin_date TEXT NOT NULL,
  reward_code TEXT NOT NULL REFERENCES wheel_reward_config(reward_code) ON DELETE RESTRICT,
  token_amount INTEGER NOT NULL CHECK (token_amount >= 0),
  ledger_entry_ref TEXT UNIQUE REFERENCES game_token_ledger(entry_ref) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (telegram_user_id, spin_date)
);

CREATE INDEX IF NOT EXISTS idx_wheel_spins_user_date
  ON wheel_spins(telegram_user_id, spin_date DESC);

CREATE TABLE IF NOT EXISTS game_sessions (
  session_id TEXT PRIMARY KEY,
  telegram_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  game_code TEXT NOT NULL REFERENCES game_catalog(game_code) ON DELETE RESTRICT,
  mode TEXT NOT NULL CHECK (mode IN ('solo','bot','online')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','abandoned')),
  score INTEGER NOT NULL DEFAULT 0 CHECK (score >= 0),
  xp_awarded INTEGER NOT NULL DEFAULT 0 CHECK (xp_awarded >= 0),
  finish_request_ref TEXT UNIQUE,
  result_json TEXT CHECK (result_json IS NULL OR json_valid(result_json)),
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_game_sessions_user_started
  ON game_sessions(telegram_user_id, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_game_sessions_game_status
  ON game_sessions(game_code, status, started_at DESC);

CREATE TABLE IF NOT EXISTS game_rooms (
  room_code TEXT PRIMARY KEY,
  game_code TEXT NOT NULL REFERENCES game_catalog(game_code) ON DELETE RESTRICT,
  owner_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','active','finished','expired')),
  max_players INTEGER NOT NULL DEFAULT 4 CHECK (max_players BETWEEN 2 AND 4),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_game_rooms_status_expiry
  ON game_rooms(status, expires_at);

CREATE TABLE IF NOT EXISTS game_room_players (
  room_code TEXT NOT NULL REFERENCES game_rooms(room_code) ON DELETE CASCADE,
  telegram_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  seat INTEGER NOT NULL CHECK (seat BETWEEN 0 AND 3),
  joined_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  left_at TEXT,
  PRIMARY KEY (room_code, telegram_user_id),
  UNIQUE (room_code, seat)
);

CREATE TABLE IF NOT EXISTS heartbreak_submissions (
  submission_id TEXT PRIMARY KEY,
  telegram_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  submission_text TEXT NOT NULL CHECK (length(submission_text) BETWEEN 1 AND 1200),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','reviewed','rejected')),
  owner_score INTEGER CHECK (owner_score IS NULL OR owner_score BETWEEN 0 AND 100),
  owner_note TEXT CHECK (owner_note IS NULL OR length(owner_note) <= 500),
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_heartbreak_submissions_status_created
  ON heartbreak_submissions(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_heartbreak_submissions_user_created
  ON heartbreak_submissions(telegram_user_id, created_at DESC);
