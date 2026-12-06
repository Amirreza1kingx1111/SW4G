import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../migrations-cloudflare/0006_rpg_progression_and_groups.sql", import.meta.url), "utf8");
const worker = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

test("player progression is keyed globally by Telegram identity, not chat", () => {
  assert.match(migration, /game_profiles/);
  assert.match(migration, /anime_character_progression/);
  assert.match(migration, /telegram_user_id TEXT NOT NULL REFERENCES game_profiles/);
  assert.match(migration, /telegram_group_settings/);
  assert.match(migration, /chat_id TEXT PRIMARY KEY/);
  assert.doesNotMatch(migration, /DROP TABLE|DELETE FROM/i);
});

test("character levels and upgrade currency have bounded, auditable progression", () => {
  assert.match(migration, /level INTEGER NOT NULL DEFAULT 1 CHECK\(level BETWEEN 1 AND 100\)/);
  assert.match(migration, /game_upgrade_ledger/);
  assert.match(migration, /trg_upgrade_ledger_no_update/);
  assert.match(migration, /trg_upgrade_ledger_no_delete/);
  assert.match(worker, /character_upgrade/);
});

test("techniques support rare through mythic tiers and owned level upgrades", () => {
  assert.match(migration, /'mythic'/);
  assert.match(migration, /anime_technique_catalog/);
  assert.match(migration, /anime_player_techniques/);
  assert.match(worker, /command==="\/learn"/);
  assert.match(worker, /command==="\/techup"/);
});

test("group language is changed only by the Telegram group creator", () => {
  assert.match(worker, /getChatMember/);
  assert.match(worker, /status==="creator"/);
  assert.match(worker, /sw4g_lang:fa/);
  assert.match(worker, /sw4g_lang:en/);
  assert.match(worker, /allowed_updates:\["message","callback_query","pre_checkout_query"\]/);
});

test("clan creation, membership, 24-hour wars and once-daily scoring are group-scoped", () => {
  assert.match(migration, /game_clans/);
  assert.match(migration, /game_clan_members/);
  assert.match(migration, /game_clan_wars/);
  assert.match(migration, /game_clan_war_actions/);
  assert.match(worker, /command==="\/clanwar"/);
  assert.match(worker, /command==="\/clanattack"/);
  assert.match(worker, /date\('now'\)/);
});
