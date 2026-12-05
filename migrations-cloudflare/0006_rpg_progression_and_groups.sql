-- SW4G migration 0006: persistent RPG progression and group configuration.
-- All player-owned records are keyed by Telegram user ID, never by group ID.
-- Group IDs are used only for group-local settings and clan arenas.

ALTER TABLE anime_character_catalog ADD COLUMN tier_code TEXT NOT NULL DEFAULT 'rare'
  CHECK (tier_code IN ('common','rare','epic','legendary','mythic'));
UPDATE anime_character_catalog SET tier_code=rarity;
UPDATE anime_character_catalog SET tier_code='mythic' WHERE character_id IN ('monkey-d-luffy','son-goku','satoru-gojo');

CREATE TABLE IF NOT EXISTS game_upgrade_wallets (
  telegram_user_id TEXT PRIMARY KEY REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  crystals INTEGER NOT NULL DEFAULT 0 CHECK (crystals >= 0),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS game_upgrade_ledger (
  entry_ref TEXT PRIMARY KEY,
  telegram_user_id TEXT NOT NULL REFERENCES game_upgrade_wallets(telegram_user_id) ON DELETE RESTRICT,
  delta INTEGER NOT NULL CHECK (delta <> 0),
  reason TEXT NOT NULL CHECK (reason IN ('starter_grant','mission_reward','arena_reward','clan_reward','character_upgrade','technique_upgrade','technique_purchase')),
  source_ref TEXT NOT NULL,
  metadata_json TEXT CHECK (metadata_json IS NULL OR json_valid(metadata_json)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(reason,source_ref)
);
CREATE INDEX IF NOT EXISTS idx_upgrade_ledger_user_created ON game_upgrade_ledger(telegram_user_id,created_at DESC);
CREATE TRIGGER IF NOT EXISTS trg_upgrade_ledger_validate
BEFORE INSERT ON game_upgrade_ledger BEGIN
  SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM game_upgrade_wallets WHERE telegram_user_id=NEW.telegram_user_id)
    THEN RAISE(ABORT,'upgrade_wallet_missing') END;
  SELECT CASE WHEN (SELECT crystals FROM game_upgrade_wallets WHERE telegram_user_id=NEW.telegram_user_id)+NEW.delta<0
    THEN RAISE(ABORT,'insufficient_crystals') END;
END;
CREATE TRIGGER IF NOT EXISTS trg_upgrade_ledger_apply
AFTER INSERT ON game_upgrade_ledger BEGIN
  UPDATE game_upgrade_wallets SET crystals=crystals+NEW.delta,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE telegram_user_id=NEW.telegram_user_id;
END;
CREATE TRIGGER IF NOT EXISTS trg_upgrade_ledger_no_update
BEFORE UPDATE ON game_upgrade_ledger BEGIN SELECT RAISE(ABORT,'upgrade_ledger_immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_upgrade_ledger_no_delete
BEFORE DELETE ON game_upgrade_ledger BEGIN SELECT RAISE(ABORT,'upgrade_ledger_immutable'); END;

CREATE TABLE IF NOT EXISTS anime_character_progression (
  telegram_user_id TEXT NOT NULL,
  character_id TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 1 CHECK(level BETWEEN 1 AND 100),
  awakening INTEGER NOT NULL DEFAULT 0 CHECK(awakening BETWEEN 0 AND 5),
  power_bonus INTEGER NOT NULL DEFAULT 0 CHECK(power_bonus BETWEEN 0 AND 1000000),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(telegram_user_id,character_id),
  FOREIGN KEY(telegram_user_id,character_id) REFERENCES anime_character_ownership(telegram_user_id,character_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS anime_technique_catalog (
  technique_code TEXT PRIMARY KEY,
  name_fa TEXT NOT NULL,
  name_en TEXT NOT NULL,
  tier_code TEXT NOT NULL CHECK(tier_code IN ('rare','epic','legendary','mythic')),
  element_code TEXT NOT NULL CHECK(element_code IN ('fire','water','wind','lightning','shadow','arcane')),
  base_power INTEGER NOT NULL CHECK(base_power BETWEEN 1 AND 100000),
  max_level INTEGER NOT NULL DEFAULT 10 CHECK(max_level BETWEEN 1 AND 30),
  crystal_cost INTEGER NOT NULL CHECK(crystal_cost >= 0),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1))
);
CREATE TABLE IF NOT EXISTS anime_player_techniques (
  telegram_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  technique_code TEXT NOT NULL REFERENCES anime_technique_catalog(technique_code) ON DELETE RESTRICT,
  level INTEGER NOT NULL DEFAULT 1 CHECK(level BETWEEN 1 AND 30),
  equipped_slot INTEGER CHECK(equipped_slot IS NULL OR equipped_slot BETWEEN 1 AND 4),
  acquired_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(telegram_user_id,technique_code),
  UNIQUE(telegram_user_id,equipped_slot)
);
CREATE INDEX IF NOT EXISTS idx_player_techniques_user_slot ON anime_player_techniques(telegram_user_id,equipped_slot);

CREATE TABLE IF NOT EXISTS telegram_group_settings (
  chat_id TEXT PRIMARY KEY,
  language TEXT NOT NULL DEFAULT 'fa' CHECK(language IN ('fa','en')),
  game_enabled INTEGER NOT NULL DEFAULT 1 CHECK(game_enabled IN (0,1)),
  owner_user_id TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS game_clans (
  clan_id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  clan_code TEXT NOT NULL,
  clan_name TEXT NOT NULL CHECK(length(clan_name) BETWEEN 2 AND 32),
  founder_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  clan_level INTEGER NOT NULL DEFAULT 1 CHECK(clan_level BETWEEN 1 AND 30),
  clan_xp INTEGER NOT NULL DEFAULT 0 CHECK(clan_xp >= 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(chat_id,clan_code),
  UNIQUE(chat_id,clan_name)
);
CREATE TABLE IF NOT EXISTS game_clan_members (
  clan_id TEXT NOT NULL REFERENCES game_clans(clan_id) ON DELETE CASCADE,
  telegram_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('leader','officer','member')),
  joined_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(clan_id,telegram_user_id)
);
CREATE INDEX IF NOT EXISTS idx_clan_members_user ON game_clan_members(telegram_user_id);
CREATE TABLE IF NOT EXISTS game_clan_wars (
  war_id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  clan_a_id TEXT NOT NULL REFERENCES game_clans(clan_id) ON DELETE RESTRICT,
  clan_b_id TEXT NOT NULL REFERENCES game_clans(clan_id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','active','completed','cancelled')),
  score_a INTEGER NOT NULL DEFAULT 0 CHECK(score_a >= 0),
  score_b INTEGER NOT NULL DEFAULT 0 CHECK(score_b >= 0),
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK(clan_a_id <> clan_b_id),
  CHECK(ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS idx_clan_wars_chat_status ON game_clan_wars(chat_id,status,starts_at);

INSERT OR IGNORE INTO anime_technique_catalog
(technique_code,name_fa,name_en,tier_code,element_code,base_power,max_level,crystal_cost)
VALUES
('ember-surge','موج آذرخش','Ember Surge','rare','fire',120,10,8),
('tidal-guard','سپر جزرومد','Tidal Guard','rare','water',110,10,8),
('gale-step','گام توفانی','Gale Step','epic','wind',190,15,14),
('thunder-lance','نیزه صاعقه','Thunder Lance','epic','lightning',220,15,16),
('eclipse-chain','زنجیر کسوف','Eclipse Chain','legendary','shadow',340,20,24),
('astral-breaker','شکننده اختر','Astral Breaker','mythic','arcane',520,30,40);

-- Every newly created profile receives a starter crystal balance exactly once.
CREATE TRIGGER IF NOT EXISTS trg_game_profile_upgrade_wallet
AFTER INSERT ON game_profiles BEGIN
  INSERT OR IGNORE INTO game_upgrade_wallets(telegram_user_id,crystals) VALUES(NEW.telegram_user_id,0);
  INSERT OR IGNORE INTO game_upgrade_ledger(entry_ref,telegram_user_id,delta,reason,source_ref,metadata_json)
    VALUES('starter:'||NEW.telegram_user_id,NEW.telegram_user_id,100,'starter_grant','profile:'||NEW.telegram_user_id,'{"source":"new_profile"}');
END;
INSERT OR IGNORE INTO game_upgrade_wallets(telegram_user_id,crystals)
SELECT telegram_user_id,0 FROM game_profiles;
INSERT OR IGNORE INTO game_upgrade_ledger(entry_ref,telegram_user_id,delta,reason,source_ref,metadata_json)
SELECT 'starter:'||telegram_user_id,telegram_user_id,100,'starter_grant','profile:'||telegram_user_id,'{"source":"migration_backfill"}'
FROM game_profiles;

CREATE TABLE IF NOT EXISTS game_clan_war_actions (
  war_id TEXT NOT NULL REFERENCES game_clan_wars(war_id) ON DELETE CASCADE,
  telegram_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  action_date TEXT NOT NULL,
  clan_id TEXT NOT NULL REFERENCES game_clans(clan_id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(war_id,telegram_user_id,action_date)
);
