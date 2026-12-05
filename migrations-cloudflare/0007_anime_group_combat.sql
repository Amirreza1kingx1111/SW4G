-- SW4G migration 0007: server-authoritative Anime Arena group battles.
-- Additive only. No production migration or webhook change is part of this change.

CREATE TABLE IF NOT EXISTS anime_group_battles (
  battle_id TEXT PRIMARY KEY,
  battle_code TEXT NOT NULL UNIQUE CHECK(length(battle_code) BETWEEN 6 AND 12),
  chat_id TEXT NOT NULL,
  challenger_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  opponent_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  challenger_character_id TEXT NOT NULL,
  opponent_character_id TEXT NOT NULL,
  challenger_hp INTEGER NOT NULL CHECK(challenger_hp >= 0),
  opponent_hp INTEGER NOT NULL CHECK(opponent_hp >= 0),
  challenger_max_hp INTEGER NOT NULL CHECK(challenger_max_hp > 0),
  opponent_max_hp INTEGER NOT NULL CHECK(opponent_max_hp > 0),
  challenger_power INTEGER NOT NULL CHECK(challenger_power BETWEEN 1 AND 2500),
  opponent_power INTEGER NOT NULL CHECK(opponent_power BETWEEN 1 AND 2500),
  battle_mode TEXT NOT NULL DEFAULT 'friendly' CHECK(battle_mode IN ('friendly','clan_war')),
  war_id TEXT REFERENCES game_clan_wars(war_id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK(status IN ('waiting','active','completed','expired','declined')),
  turn_user_id TEXT,
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0),
  winner_user_id TEXT REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK(challenger_user_id <> opponent_user_id),
  CHECK((battle_mode='friendly' AND war_id IS NULL) OR (battle_mode='clan_war' AND war_id IS NOT NULL)),
  FOREIGN KEY(challenger_user_id,challenger_character_id)
    REFERENCES anime_character_ownership(telegram_user_id,character_id) ON DELETE RESTRICT,
  FOREIGN KEY(opponent_user_id,opponent_character_id)
    REFERENCES anime_character_ownership(telegram_user_id,character_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_anime_group_battles_chat_status
  ON anime_group_battles(chat_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_anime_group_battles_players
  ON anime_group_battles(challenger_user_id,opponent_user_id,status);

CREATE TABLE IF NOT EXISTS anime_group_battle_events (
  event_id TEXT PRIMARY KEY,
  battle_id TEXT NOT NULL REFERENCES anime_group_battles(battle_id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision > 0),
  actor_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  action_code TEXT NOT NULL CHECK(action_code IN ('strike')),
  damage INTEGER NOT NULL CHECK(damage >= 0),
  defender_hp_after INTEGER NOT NULL CHECK(defender_hp_after >= 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(battle_id,request_id),
  UNIQUE(battle_id,revision)
);
CREATE INDEX IF NOT EXISTS idx_anime_battle_events_history
  ON anime_group_battle_events(battle_id,revision);

CREATE TABLE IF NOT EXISTS anime_group_battle_rewards (
  battle_id TEXT NOT NULL REFERENCES anime_group_battles(battle_id) ON DELETE RESTRICT,
  telegram_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  xp_delta INTEGER NOT NULL CHECK(xp_delta > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(battle_id,telegram_user_id)
);

CREATE TRIGGER IF NOT EXISTS trg_anime_battle_reward_apply
AFTER INSERT ON anime_group_battle_rewards
BEGIN
  UPDATE game_profiles
  SET xp=xp+NEW.xp_delta,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE telegram_user_id=NEW.telegram_user_id;
END;

-- A Telegram user may belong to only one clan in a given group.
CREATE TRIGGER IF NOT EXISTS trg_clan_one_membership_per_group
BEFORE INSERT ON game_clan_members
WHEN EXISTS (
  SELECT 1
  FROM game_clan_members existing
  JOIN game_clans existing_clan ON existing_clan.clan_id=existing.clan_id
  JOIN game_clans target_clan ON target_clan.clan_id=NEW.clan_id
  WHERE existing.telegram_user_id=NEW.telegram_user_id
    AND existing_clan.chat_id=target_clan.chat_id
)
BEGIN
  SELECT RAISE(ABORT,'clan_membership_exists_in_group');
END;

-- Only verified Anime Arena duel wins can add a clan-war point.
CREATE TRIGGER IF NOT EXISTS trg_clan_war_score_from_battle
AFTER INSERT ON game_clan_war_actions
WHEN EXISTS (
  SELECT 1 FROM game_clan_wars
  WHERE war_id=NEW.war_id AND status='active'
    AND ends_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')
)
BEGIN
  UPDATE game_clan_wars
  SET score_a=score_a+CASE WHEN clan_a_id=NEW.clan_id THEN 1 ELSE 0 END,
      score_b=score_b+CASE WHEN clan_b_id=NEW.clan_id THEN 1 ELSE 0 END
  WHERE war_id=NEW.war_id
    AND (clan_a_id=NEW.clan_id OR clan_b_id=NEW.clan_id);
END;

-- Serialize membership in an open duel even when two challenges race.
CREATE TRIGGER IF NOT EXISTS trg_anime_one_open_battle_per_player
BEFORE INSERT ON anime_group_battles
WHEN EXISTS (
  SELECT 1 FROM anime_group_battles active
  WHERE active.chat_id=NEW.chat_id
    AND active.status IN ('waiting','active')
    AND (
      active.challenger_user_id IN (NEW.challenger_user_id,NEW.opponent_user_id)
      OR active.opponent_user_id IN (NEW.challenger_user_id,NEW.opponent_user_id)
    )
)
BEGIN
  SELECT RAISE(ABORT,'anime_player_already_in_open_battle');
END;

-- Enforce one active clan war per group at the database boundary.
CREATE TRIGGER IF NOT EXISTS trg_clan_one_active_war_per_group
BEFORE INSERT ON game_clan_wars
WHEN NEW.status='active'
 AND NEW.ends_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')
 AND EXISTS (
   SELECT 1 FROM game_clan_wars active
   WHERE active.chat_id=NEW.chat_id AND active.status='active'
     AND active.ends_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')
 )
BEGIN
  SELECT RAISE(ABORT,'clan_war_already_active');
END;

-- Keep combat history and rewards append-only.
CREATE TRIGGER IF NOT EXISTS trg_anime_battle_events_no_update
BEFORE UPDATE ON anime_group_battle_events
BEGIN SELECT RAISE(ABORT,'anime_battle_events_immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_anime_battle_events_no_delete
BEFORE DELETE ON anime_group_battle_events
BEGIN SELECT RAISE(ABORT,'anime_battle_events_immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_anime_battle_rewards_no_update
BEFORE UPDATE ON anime_group_battle_rewards
BEGIN SELECT RAISE(ABORT,'anime_battle_rewards_immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_anime_battle_rewards_no_delete
BEFORE DELETE ON anime_group_battle_rewards
BEGIN SELECT RAISE(ABORT,'anime_battle_rewards_immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_clan_war_actions_no_update
BEFORE UPDATE ON game_clan_war_actions
BEGIN SELECT RAISE(ABORT,'clan_war_actions_immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_clan_war_actions_no_delete
BEFORE DELETE ON game_clan_war_actions
BEGIN SELECT RAISE(ABORT,'clan_war_actions_immutable'); END;
