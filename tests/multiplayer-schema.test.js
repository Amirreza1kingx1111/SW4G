import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const migrationUrl = new URL("../migrations-cloudflare/0004_multiplayer_matches.sql", import.meta.url);

test("multiplayer migration creates durable match and player history", () => {
  assert.equal(existsSync(migrationUrl), true, "migration 0004 must exist");
  if (!existsSync(migrationUrl)) return;
  const sql = readFileSync(migrationUrl, "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS game_matches/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS game_match_players/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS game_match_events/);
});

test("match history is idempotent and supports player leaderboards", () => {
  if (!existsSync(migrationUrl)) return;
  const sql = readFileSync(migrationUrl, "utf8");
  assert.match(sql, /room_code TEXT NOT NULL UNIQUE/);
  assert.match(sql, /PRIMARY KEY \(match_id, telegram_user_id\)/);
  assert.match(sql, /UNIQUE \(match_id, seat\)/);
  assert.match(sql, /event_ref TEXT PRIMARY KEY/);
  assert.match(sql, /idx_game_match_players_user/);
  assert.match(sql, /idx_game_match_players_elo/);
});

test("match records cannot store negative score or token deltas and migration is additive", () => {
  assert.equal(existsSync(migrationUrl), true, "migration 0004 must exist");
  if (!existsSync(migrationUrl)) return;
  const sql = readFileSync(migrationUrl, "utf8");
  assert.match(sql, /score INTEGER NOT NULL DEFAULT 0 CHECK \(score >= 0\)/);
  assert.match(sql, /token_delta INTEGER NOT NULL DEFAULT 0 CHECK \(token_delta >= 0\)/);
  assert.doesNotMatch(sql, /\bDROP\s+(TABLE|INDEX|TRIGGER)\b/i);
  assert.doesNotMatch(sql, /\bDELETE\s+FROM\b/i);
});
