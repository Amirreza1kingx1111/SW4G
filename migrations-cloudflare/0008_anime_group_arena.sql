-- SW4G migration 0008: Telegram-native multiplayer Anime Group Arena.
-- Additive staging migration. It does not alter webhook configuration or existing duel tables.

CREATE TABLE IF NOT EXISTS anime_arena_rooms (
  room_id TEXT PRIMARY KEY,
  arena_code TEXT NOT NULL UNIQUE CHECK(length(arena_code)=8),
  chat_id TEXT NOT NULL,
  host_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  mode TEXT NOT NULL DEFAULT 'free_for_all' CHECK(mode IN ('free_for_all')),
  status TEXT NOT NULL DEFAULT 'lobby' CHECK(status IN ('lobby','selecting','resolving','completed','cancelled','expired')),
  max_players INTEGER NOT NULL DEFAULT 8 CHECK(max_players=8),
  round_no INTEGER NOT NULL DEFAULT 0 CHECK(round_no>=0),
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
  round_seed INTEGER NOT NULL DEFAULT 1,
  message_id INTEGER,
  image_message_id INTEGER,
  current_art_url TEXT,
  winner_user_id TEXT REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_anime_arena_one_live_room_per_group
  ON anime_arena_rooms(chat_id) WHERE status IN ('lobby','selecting','resolving');
CREATE INDEX IF NOT EXISTS idx_anime_arena_rooms_status_expiry
  ON anime_arena_rooms(status,expires_at);

CREATE TABLE IF NOT EXISTS anime_arena_players (
  room_id TEXT NOT NULL REFERENCES anime_arena_rooms(room_id) ON DELETE CASCADE,
  telegram_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  player_token TEXT NOT NULL CHECK(length(player_token) BETWEEN 8 AND 16),
  character_id TEXT NOT NULL,
  character_name TEXT NOT NULL,
  tier_code TEXT NOT NULL CHECK(tier_code IN ('common','rare','epic','legendary','mythic')),
  hp INTEGER NOT NULL CHECK(hp>=0),
  max_hp INTEGER NOT NULL CHECK(max_hp>0 AND hp<=max_hp),
  power INTEGER NOT NULL CHECK(power BETWEEN 1 AND 2500),
  speed INTEGER NOT NULL CHECK(speed BETWEEN 1 AND 1000),
  energy INTEGER NOT NULL DEFAULT 60 CHECK(energy BETWEEN 0 AND 100),
  is_alive INTEGER NOT NULL DEFAULT 1 CHECK(is_alive IN (0,1)),
  joined_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(room_id,telegram_user_id),
  UNIQUE(room_id,player_token),
  FOREIGN KEY(telegram_user_id,character_id)
    REFERENCES anime_character_ownership(telegram_user_id,character_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_anime_arena_players_alive
  ON anime_arena_players(room_id,is_alive,speed DESC);

CREATE TABLE IF NOT EXISTS anime_arena_actions (
  room_id TEXT NOT NULL REFERENCES anime_arena_rooms(room_id) ON DELETE CASCADE,
  round_no INTEGER NOT NULL CHECK(round_no>0),
  telegram_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  action_code TEXT NOT NULL CHECK(action_code IN ('attack','special','guard')),
  target_token TEXT,
  request_id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(room_id,round_no,telegram_user_id)
);
CREATE INDEX IF NOT EXISTS idx_anime_arena_actions_round
  ON anime_arena_actions(room_id,round_no);

CREATE TABLE IF NOT EXISTS anime_arena_events (
  event_id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES anime_arena_rooms(room_id) ON DELETE CASCADE,
  round_no INTEGER NOT NULL CHECK(round_no>0),
  sequence_no INTEGER NOT NULL CHECK(sequence_no>0),
  actor_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  target_user_id TEXT REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  action_code TEXT NOT NULL CHECK(action_code IN ('attack','special','guard')),
  damage INTEGER NOT NULL CHECK(damage>=0),
  critical INTEGER NOT NULL CHECK(critical IN (0,1)),
  target_hp_after INTEGER CHECK(target_hp_after>=0),
  text_code TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(room_id,round_no,sequence_no)
);
CREATE INDEX IF NOT EXISTS idx_anime_arena_events_history
  ON anime_arena_events(room_id,round_no,sequence_no);

CREATE TABLE IF NOT EXISTS anime_arena_rewards (
  room_id TEXT NOT NULL REFERENCES anime_arena_rooms(room_id) ON DELETE RESTRICT,
  telegram_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  xp_delta INTEGER NOT NULL CHECK(xp_delta>0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(room_id,telegram_user_id)
);

CREATE TRIGGER IF NOT EXISTS trg_anime_arena_capacity
BEFORE INSERT ON anime_arena_players
WHEN (SELECT COUNT(*) FROM anime_arena_players WHERE room_id=NEW.room_id) >=
     (SELECT max_players FROM anime_arena_rooms WHERE room_id=NEW.room_id)
BEGIN
  SELECT RAISE(ABORT,'anime_arena_full');
END;

CREATE TRIGGER IF NOT EXISTS trg_anime_arena_join_only_lobby
BEFORE INSERT ON anime_arena_players
WHEN NOT EXISTS (
  SELECT 1 FROM anime_arena_rooms
  WHERE room_id=NEW.room_id AND status='lobby'
)
BEGIN
  SELECT RAISE(ABORT,'anime_arena_not_joinable');
END;

CREATE TRIGGER IF NOT EXISTS trg_anime_arena_reward_apply
AFTER INSERT ON anime_arena_rewards
BEGIN
  UPDATE game_profiles
  SET xp=xp+NEW.xp_delta,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE telegram_user_id=NEW.telegram_user_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_anime_arena_events_no_update
BEFORE UPDATE ON anime_arena_events
BEGIN SELECT RAISE(ABORT,'anime_arena_events_immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_anime_arena_events_no_delete
BEFORE DELETE ON anime_arena_events
BEGIN SELECT RAISE(ABORT,'anime_arena_events_immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_anime_arena_rewards_no_update
BEFORE UPDATE ON anime_arena_rewards
BEGIN SELECT RAISE(ABORT,'anime_arena_rewards_immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_anime_arena_rewards_no_delete
BEFORE DELETE ON anime_arena_rewards
BEGIN SELECT RAISE(ABORT,'anime_arena_rewards_immutable'); END;
