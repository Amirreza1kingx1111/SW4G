import test from "node:test";
import assert from "node:assert/strict";
import { resolvePlayerAction, resolveEnemyResponse, type CombatState } from "../app/game/combat.ts";

function fixture(): CombatState {
  return {
    units: [
      { id:"astra",name:"Astra",team:"allies",hp:100,maxHp:100,power:40,armor:12,energy:70,maxEnergy:100,shield:0,alive:true },
      { id:"warden",name:"Warden",team:"foes",hp:120,maxHp:120,power:24,armor:10,energy:0,maxEnergy:0,shield:0,alive:true }
    ],
    round:1,activeAllyId:"astra",log:[],finished:false
  };
}

test("basic strike damages only the selected foe and restores energy", () => {
  const result = resolvePlayerAction(fixture(),"strike","warden");
  const hero = result.state.units.find(unit=>unit.id==="astra")!;
  const foe = result.state.units.find(unit=>unit.id==="warden")!;
  assert.equal(result.damage,37);
  assert.equal(hero.energy,82);
  assert.equal(foe.hp,83);
});

test("technique spends energy and applies its tactical multiplier", () => {
  const result = resolvePlayerAction(fixture(),"technique","warden");
  assert.equal(result.state.units.find(unit=>unit.id==="astra")!.energy,35);
  assert.ok(result.damage > 37);
});

test("guard creates a shield and cannot exceed the shield cap", () => {
  const state=fixture();
  state.units[0].shield=70;
  const result=resolvePlayerAction(state,"guard","warden");
  assert.equal(result.state.units[0].shield,80);
  assert.equal(result.state.units[0].energy,88);
  assert.equal(result.damage,0);
});

test("invalid target and insufficient energy are rejected", () => {
  assert.throws(()=>resolvePlayerAction(fixture(),"strike","astra"),/invalid_target/);
  const state=fixture();
  state.units[0].energy=10;
  assert.throws(()=>resolvePlayerAction(state,"technique","warden"),/insufficient_energy/);
});

test("enemy response absorbs shield before reducing health", () => {
  const state=fixture();
  state.units[0].shield=10;
  const result=resolveEnemyResponse(state);
  assert.equal(result.units[0].shield,0);
  assert.equal(result.units[0].hp,88);
});

test("defeating the final foe ends the battle", () => {
  const state=fixture();
  state.units[0].power=200;
  const result=resolvePlayerAction(state,"technique","warden");
  assert.equal(result.state.finished,true);
});
