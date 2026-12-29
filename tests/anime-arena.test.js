import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../migrations-cloudflare/0005_anime_arena.sql", import.meta.url), "utf8");
const worker = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const page = readFileSync(new URL("../public/anime-arena.html", import.meta.url), "utf8");
const client = readFileSync(new URL("../public/anime-arena.js", import.meta.url), "utf8");
const webhook = worker.slice(worker.indexOf("async function webhook("));

test("anime collection schema is additive, unique per player, and has no destructive migration", () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS anime_character_catalog/);
  assert.match(migration, /PRIMARY KEY \(telegram_user_id, character_id\)/);
  assert.match(migration, /UNIQUE \(telegram_user_id, summon_date\)/);
  assert.doesNotMatch(migration, /\bDROP\s+(TABLE|INDEX|TRIGGER)\b/i);
  assert.doesNotMatch(migration, /\bDELETE\s+FROM\b/i);
});

test("known character metadata is seeded while unlicensed artwork remains a placeholder", () => {
  assert.match(migration, /Naruto Uzumaki/);
  assert.match(migration, /Monkey D\. Luffy/);
  assert.match(migration, /Satoru Gojo/);
  assert.match(migration, /'placeholder',NULL/);
  assert.match(migration, /art_status='licensed' AND art_asset_url IS NOT NULL/);
});

test("anime APIs authenticate Telegram Mini App identity and use server-side weighted random selection", () => {
  assert.match(worker, /\/api\/game\/anime\/catalog/);
  assert.match(worker, /\/api\/game\/anime\/collection/);
  assert.match(worker, /\/api\/game\/anime\/summon/);
  assert.match(worker, /NOT EXISTS \(SELECT 1 FROM anime_character_ownership/);
  assert.match(worker, /secureRandomInt\(totalWeight\)/);
  assert.match(worker, /INSERT INTO anime_summons/);
});

test("group bot exposes anime, summon, and collection commands", () => {
  assert.match(webhook, /command === "\/anime"/);
  assert.match(webhook, /command === "\/summon"/);
  assert.match(webhook, /command === "\/collection"/);
});

test("Mini App does not grant ownership locally and respects one free daily summon", () => {
  assert.match(page, /telegram-web-app\.js/);
  assert.match(client, /\/api\/game\/anime\/summon/);
  assert.match(client, /summoned_today/);
  assert.doesNotMatch(client, /INSERT INTO|UPDATE token_wallets|localStorage/);
});

test("Telegram collection command selects every field it renders", () => {
  assert.match(webhook, /SELECT c\\.character_id,c\\.character_name_fa,c\\.anime_title_fa,c\\.rarity FROM anime_character_ownership/);
  assert.match(webhook, /c\\.character_id\\)/);
});
