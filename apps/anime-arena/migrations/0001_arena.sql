-- SW4G ANIME ARENA staging schema v1.
-- Additive and isolated to the dedicated arena D1 database.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS arena_players (
  player_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT 'Rift Runner' CHECK(length(display_name) BETWEEN 2 AND 24),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS arena_characters (
  character_id TEXT PRIMARY KEY,
  name_fa TEXT NOT NULL,
  name_en TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('vanguard','striker','support','controller')),
  element TEXT NOT NULL CHECK(element IN ('ember','tide','gale','stone','void','radiant')),
  rarity TEXT NOT NULL CHECK(rarity IN ('common','rare','epic','legendary')),
  base_hp INTEGER NOT NULL CHECK(base_hp > 0),
  base_power INTEGER NOT NULL CHECK(base_power > 0),
  base_armor INTEGER NOT NULL CHECK(base_armor >= 0),
  base_speed INTEGER NOT NULL CHECK(base_speed > 0),
  art_key TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1))
);

CREATE TABLE IF NOT EXISTS arena_player_roster (
  player_id TEXT NOT NULL REFERENCES arena_players(player_id) ON DELETE CASCADE,
  character_id TEXT NOT NULL REFERENCES arena_characters(character_id) ON DELETE RESTRICT,
  level INTEGER NOT NULL DEFAULT 1 CHECK(level BETWEEN 1 AND 100),
  xp INTEGER NOT NULL DEFAULT 0 CHECK(xp >= 0),
  unlocked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(player_id, character_id)
);

CREATE TABLE IF NOT EXISTS arena_encounters (
  encounter_id TEXT PRIMARY KEY,
  chapter_no INTEGER NOT NULL,
  title_fa TEXT NOT NULL,
  title_en TEXT NOT NULL,
  difficulty INTEGER NOT NULL CHECK(difficulty BETWEEN 1 AND 10),
  boss_id TEXT REFERENCES arena_characters(character_id) ON DELETE RESTRICT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1))
);

CREATE TABLE IF NOT EXISTS arena_encounter_enemies (
  encounter_id TEXT NOT NULL REFERENCES arena_encounters(encounter_id) ON DELETE CASCADE,
  slot_no INTEGER NOT NULL CHECK(slot_no BETWEEN 1 AND 6),
  character_id TEXT NOT NULL REFERENCES arena_characters(character_id) ON DELETE RESTRICT,
  lane TEXT NOT NULL CHECK(lane IN ('front','middle','back')),
  hp_override INTEGER,
  PRIMARY KEY(encounter_id, slot_no)
);

CREATE TABLE IF NOT EXISTS arena_battles (
  battle_id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES arena_players(player_id) ON DELETE RESTRICT,
  encounter_id TEXT NOT NULL REFERENCES arena_encounters(encounter_id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK(status IN ('active','won','lost','abandoned')),
  round_no INTEGER NOT NULL DEFAULT 1 CHECK(round_no > 0),
  seed INTEGER NOT NULL,
  state_json TEXT NOT NULL,
  request_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS arena_battle_events (
  battle_id TEXT NOT NULL REFERENCES arena_battles(battle_id) ON DELETE CASCADE,
  sequence_no INTEGER NOT NULL CHECK(sequence_no > 0),
  event_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(battle_id, sequence_no)
);

CREATE TABLE IF NOT EXISTS arena_progress (
  player_id TEXT NOT NULL REFERENCES arena_players(player_id) ON DELETE CASCADE,
  encounter_id TEXT NOT NULL REFERENCES arena_encounters(encounter_id) ON DELETE RESTRICT,
  best_stars INTEGER NOT NULL DEFAULT 0 CHECK(best_stars BETWEEN 0 AND 3),
  completed_at TEXT,
  PRIMARY KEY(player_id, encounter_id)
);

CREATE INDEX IF NOT EXISTS idx_arena_battles_player_updated ON arena_battles(player_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_arena_events_battle_sequence ON arena_battle_events(battle_id, sequence_no);
CREATE INDEX IF NOT EXISTS idx_arena_encounters_chapter ON arena_encounters(chapter_no, is_active);

INSERT OR IGNORE INTO arena_characters
(character_id,name_fa,name_en,role,element,rarity,base_hp,base_power,base_armor,base_speed,art_key)
VALUES
('astra','آسترا','Astra','vanguard','radiant','rare',170,38,16,25,'hero-astra'),
('kael','کائل','Kael','striker','ember','epic',145,46,10,34,'hero-kael'),
('nira','نیرا','Nira','support','tide','rare',132,29,13,28,'hero-nira'),
('veyra','ویرا','Veyra','controller','gale','epic',126,34,9,36,'hero-veyra'),
('orin','اورین','Orin','vanguard','stone','common',188,31,20,18,'hero-orin'),
('soren','سورن','Soren','striker','void','legendary',138,51,8,39,'hero-soren'),
('ash-warden','نگهبان خاکستر','Ash Warden','vanguard','ember','rare',210,24,15,14,'enemy-ash-warden'),
('rift-scribe','کاتب شکاف','Rift Scribe','controller','void','epic',155,31,8,27,'enemy-rift-scribe'),
('rift-beast','جانور شکاف','Rift Beast','striker','stone','rare',190,28,12,21,'enemy-rift-beast'),
('hollow-regent','فرمانروای تهی','The Hollow Regent','controller','void','legendary',640,42,22,31,'boss-hollow-regent');

INSERT OR IGNORE INTO arena_encounters(encounter_id,chapter_no,title_fa,title_en,difficulty,boss_id)
VALUES
('first-rift',1,'شکاف بی‌نهایت','The First Rift',1,NULL),
('hollow-regent',1,'ظهور فرمانروای تهی','The Hollow Regent',4,'hollow-regent');

INSERT OR IGNORE INTO arena_encounter_enemies(encounter_id,slot_no,character_id,lane)
VALUES
('first-rift',1,'ash-warden','front'),
('first-rift',2,'rift-scribe','back'),
('first-rift',3,'rift-beast','front'),
('hollow-regent',1,'hollow-regent','front'),
('hollow-regent',2,'rift-scribe','back');
