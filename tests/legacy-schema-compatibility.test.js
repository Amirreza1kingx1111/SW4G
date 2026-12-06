import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../migrations-cloudflare/0003_game_economy.sql", import.meta.url), "utf8");
const worker = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

test("game economy uses a separate append-only ledger and preserves the legacy token_ledger", () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS game_token_ledger/);
  assert.match(migration, /ON game_token_ledger\(telegram_user_id, created_at DESC\)/);
  assert.match(migration, /REFERENCES game_token_ledger\(entry_ref\)/);
  assert.doesNotMatch(migration, /CREATE TABLE IF NOT EXISTS token_ledger\s*\(/);
  assert.match(worker, /INSERT INTO game_token_ledger/);
  assert.match(worker, /INSERT OR IGNORE INTO game_token_ledger/);
});

test("Worker accepts both the current bot webhook path and the new API route", () => {
  assert.match(worker, /path === "\/api\/telegram\/webhook" \|\| path === "\/telegram\/webhook"/);
  assert.match(worker, /legacyExpected = appUrl\(env\) \+ "\/telegram\/webhook"/);
  assert.match(worker, /matches_expected_url:webhookInfo\.url===expected \|\| webhookInfo\.url===legacyExpected/);
});
