import test from "node:test";
import assert from "node:assert/strict";
import { calculateCombatStats, getPlayerProgress, resolveCombatTurn, xpRequiredForLevel } from "../src/anime-combat.js";

test("player progression is monotonic, bounded, and reaches level 100", () => {
  assert.equal(getPlayerProgress(0).level, 1);
  assert.equal(getPlayerProgress(xpRequiredForLevel(2)).level, 2);
  assert.equal(getPlayerProgress(xpRequiredForLevel(50)).level, 50);
  assert.equal(getPlayerProgress(xpRequiredForLevel(100)).level, 100);
  assert.equal(getPlayerProgress(Number.MAX_SAFE_INTEGER).level, 100);
});

test("mythic tier and equipped techniques scale combat stats within hard limits", () => {
  const base = calculateCombatStats({tierCode:"common",characterLevel:1,playerLevel:1});
  const mythic = calculateCombatStats({tierCode:"mythic",characterLevel:100,powerBonus:500,playerLevel:100,techniquePower:520,techniqueLevel:30});
  assert.ok(mythic.power > base.power);
  assert.ok(mythic.power <= 2500);
  assert.ok(mythic.max_hp > base.max_hp);
});

test("combat turn is deterministic under an injected random source", () => {
  const values = [5, 10];
  const result = resolveCombatTurn({
    attackerHp:1000,defenderHp:1000,attackerPower:200,defenderPower:100,
    randomInt:()=>values.shift()
  });
  assert.equal(result.critical,true);
  assert.ok(result.damage > 100);
  assert.equal(result.defeated,false);
});

test("combat turn clamps defeated opponent HP to zero", () => {
  const values = [99, 0];
  const result = resolveCombatTurn({
    attackerHp:1000,defenderHp:20,attackerPower:500,defenderPower:10,
    randomInt:()=>values.shift()
  });
  assert.equal(result.defender_hp,0);
  assert.equal(result.defeated,true);
});

test("invalid or out-of-range combat state is rejected", () => {
  assert.throws(()=>calculateCombatStats({tierCode:"unknown"}),/invalid_character_tier/);
  assert.throws(()=>resolveCombatTurn({attackerHp:0,defenderHp:100,attackerPower:100,defenderPower:100,randomInt:()=>0}),/invalid_combat_state/);
});
