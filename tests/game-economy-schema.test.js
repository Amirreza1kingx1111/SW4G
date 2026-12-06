import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../migrations-cloudflare/0003_game_economy.sql", import.meta.url), "utf8");

test("game economy migration is additive and does not drop existing data", () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS game_profiles/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS token_wallets/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS game_token_ledger/);
  assert.doesNotMatch(migration, /\bDROP\s+(TABLE|INDEX|TRIGGER)\b/i);
  assert.doesNotMatch(migration, /\bDELETE\s+FROM\b/i);
});

test("token ledger rejects negative balances and is append-only", () => {
  assert.match(migration, /RAISE\(ABORT, 'insufficient_tokens'\)/);
  assert.match(migration, /trg_game_token_ledger_apply/);
  assert.match(migration, /trg_game_token_ledger_no_update/);
  assert.match(migration, /trg_game_token_ledger_no_delete/);
});

test("wheel has one spin per player per date and only configured rewards", () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS wheel_reward_config/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS wheel_spins/);
  assert.match(migration, /UNIQUE \(telegram_user_id, spin_date\)/);
});

test("Stars offers are fixed digital goods, not paid chance entries", () => {
  assert.match(migration, /offer_type IN \('token_pack','game_unlock','cosmetic'\)/);
  assert.doesNotMatch(migration, /paid_spin|wager|cashout|bet_entry/i);
});

test("multiplayer rooms and private owner-reviewed submissions have isolated records", () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS game_rooms/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS game_room_players/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS heartbreak_submissions/);
  assert.match(migration, /owner_score INTEGER/);
});
