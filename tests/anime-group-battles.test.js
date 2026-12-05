import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../migrations-cloudflare/0007_anime_group_combat.sql", import.meta.url), "utf8");
const worker = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

test("group battles persist server-owned state, revisions, and idempotent events", () => {
  assert.ok(migration.includes("CREATE TABLE IF NOT EXISTS anime_group_battles"));
  assert.ok(migration.includes("UNIQUE(battle_id,revision)"));
  assert.ok(migration.includes("UNIQUE(battle_id,request_id)"));
  assert.ok(worker.includes('command==="/duel"'));
  assert.ok(worker.includes('command==="/accept"'));
  assert.ok(worker.includes('command==="/strike"'));
  assert.ok(worker.includes("revision=revision+1"));
});

test("only battle completion awards XP and clan-war points", () => {
  assert.ok(migration.includes("anime_group_battle_rewards"));
  assert.ok(migration.includes("trg_anime_battle_reward_apply"));
  assert.ok(migration.includes("trg_clan_war_score_from_battle"));
  assert.ok(worker.includes("battle_mode='clan_war'"));
});

test("clan membership is unique per Telegram user and group", () => {
  assert.ok(migration.includes("trg_clan_one_membership_per_group"));
  assert.ok(worker.includes('command==="/clanwar"'));
  assert.ok(worker.includes('["leader","officer"].includes(own.role)'));
});

test("group command parsing supports normal whitespace-separated arguments", () => {
  assert.ok(worker.includes("split(/\\s+/)"));
  assert.ok(!worker.includes("split(/\\\\s+/)"));
});
