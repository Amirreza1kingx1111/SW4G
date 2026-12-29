-- SW4G migration 0005: Anime Arena collection foundation.
-- Additive staging migration. No paid random rewards; character summons are free.
CREATE TABLE IF NOT EXISTS anime_character_catalog (
  character_id TEXT PRIMARY KEY CHECK (length(character_id) BETWEEN 3 AND 80),
  character_name_fa TEXT NOT NULL CHECK (length(character_name_fa) BETWEEN 1 AND 100),
  character_name_en TEXT NOT NULL CHECK (length(character_name_en) BETWEEN 1 AND 100),
  anime_title_fa TEXT NOT NULL CHECK (length(anime_title_fa) BETWEEN 1 AND 120),
  anime_title_en TEXT NOT NULL CHECK (length(anime_title_en) BETWEEN 1 AND 120),
  rarity TEXT NOT NULL CHECK (rarity IN ('common','rare','epic','legendary')),
  weight INTEGER NOT NULL CHECK (weight > 0),
  art_status TEXT NOT NULL DEFAULT 'placeholder' CHECK (art_status IN ('placeholder','licensed')),
  art_asset_url TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK ((art_status='placeholder' AND art_asset_url IS NULL) OR (art_status='licensed' AND art_asset_url IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_anime_catalog_active_rarity
  ON anime_character_catalog(is_active, rarity, weight);

CREATE TABLE IF NOT EXISTS anime_character_ownership (
  telegram_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  character_id TEXT NOT NULL REFERENCES anime_character_catalog(character_id) ON DELETE RESTRICT,
  first_summon_ref TEXT NOT NULL UNIQUE,
  acquired_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (telegram_user_id, character_id)
);
CREATE INDEX IF NOT EXISTS idx_anime_ownership_user_acquired
  ON anime_character_ownership(telegram_user_id, acquired_at DESC);

CREATE TABLE IF NOT EXISTS anime_summons (
  summon_ref TEXT PRIMARY KEY,
  telegram_user_id TEXT NOT NULL REFERENCES game_profiles(telegram_user_id) ON DELETE RESTRICT,
  summon_date TEXT NOT NULL,
  character_id TEXT NOT NULL REFERENCES anime_character_catalog(character_id) ON DELETE RESTRICT,
  rarity TEXT NOT NULL CHECK (rarity IN ('common','rare','epic','legendary')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (telegram_user_id, summon_date)
);
CREATE INDEX IF NOT EXISTS idx_anime_summons_user_created
  ON anime_summons(telegram_user_id, created_at DESC);

INSERT OR IGNORE INTO anime_character_catalog
(character_id,character_name_fa,character_name_en,anime_title_fa,anime_title_en,rarity,weight,art_status,art_asset_url)
VALUES
('naruto-uzumaki','ناروتو اوزوماکی','Naruto Uzumaki','ناروتو','Naruto','rare',6,'placeholder',NULL),
('sasuke-uchiha','ساسکه اوچیها','Sasuke Uchiha','ناروتو','Naruto','rare',6,'placeholder',NULL),
('sakura-haruno','ساکورا هارونو','Sakura Haruno','ناروتو','Naruto','common',13,'placeholder',NULL),
('kakashi-hatake','کاکاشی هاتاکه','Kakashi Hatake','ناروتو','Naruto','epic',3,'placeholder',NULL),
('monkey-d-luffy','مانکی دی. لوفی','Monkey D. Luffy','وان پیس','One Piece','legendary',1,'placeholder',NULL),
('roronoa-zoro','رورونوا زورو','Roronoa Zoro','وان پیس','One Piece','epic',3,'placeholder',NULL),
('nami','نامی','Nami','وان پیس','One Piece','common',13,'placeholder',NULL),
('sanji','سانجی','Sanji','وان پیس','One Piece','rare',6,'placeholder',NULL),
('son-goku','سون گوکو','Son Goku','دراگون بال','Dragon Ball','legendary',1,'placeholder',NULL),
('vegeta','وجیتا','Vegeta','دراگون بال','Dragon Ball','epic',3,'placeholder',NULL),
('gohan','گوهن','Gohan','دراگون بال','Dragon Ball','rare',6,'placeholder',NULL),
('tanjiro-kamado','تانجیرو کامادو','Tanjiro Kamado','شیطان‌کش','Demon Slayer','epic',3,'placeholder',NULL),
('nezuko-kamado','نزکو کامادو','Nezuko Kamado','شیطان‌کش','Demon Slayer','rare',6,'placeholder',NULL),
('satoru-gojo','ساتورو گوجو','Satoru Gojo','جوجوتسو کایسن','Jujutsu Kaisen','legendary',1,'placeholder',NULL),
('yuji-itadori','یوجی ایتادوری','Yuji Itadori','جوجوتسو کایسن','Jujutsu Kaisen','common',13,'placeholder',NULL),
('megumi-fushiguro','مگومی فوشیگورو','Megumi Fushiguro','جوجوتسو کایسن','Jujutsu Kaisen','common',13,'placeholder',NULL);
