import test from "node:test";
import assert from "node:assert/strict";
import { resolveTacticalRound } from "../src/anime-tactical-combat.js";

const roster = () => [
  { id:"hero-a", team:"player", role:"vanguard", lane:"front", hp:180, max_hp:180, power:42, defense:12, speed:30, energy:60, shield:0, statuses:[], cooldowns:{} },
  { id:"hero-b", team:"player", role:"support", lane:"back", hp:130, max_hp:130, power:25, defense:8, speed:20, energy:70, shield:0, statuses:[], cooldowns:{} },
  { id:"enemy-a", team:"enemy", role:"striker", lane:"front", hp:150, max_hp:150, power:34, defense:9, speed:24, energy:40, shield:0, statuses:[], cooldowns:{} },
  { id:"enemy-b", team:"enemy", role:"controller", lane:"back", hp:110, max_hp:110, power:22, defense:7, speed:12, energy:50, shield:0, statuses:[], cooldowns:{} }
];

test("tactical round is deterministic for the same roster, actions and seed", () => {
  const input = {
    units:roster(),
    actions:[
      { actor_id:"hero-a", type:"attack", target_id:"enemy-a" },
      { actor_id:"hero-b", type:"guard" },
      { actor_id:"enemy-a", type:"attack", target_id:"hero-a" },
      { actor_id:"enemy-b", type:"guard" }
    ],
    seed:7341
  };
  assert.deepEqual(resolveTacticalRound(input), resolveTacticalRound(input));
});

test("turn order follows speed and is returned as a visible timeline", () => {
  const result = resolveTacticalRound({
    units:roster(),
    actions:[
      { actor_id:"hero-a", type:"guard" },
      { actor_id:"hero-b", type:"guard" },
      { actor_id:"enemy-a", type:"guard" },
      { actor_id:"enemy-b", type:"guard" }
    ],
    seed:1
  });
  assert.deepEqual(result.turn_order, ["hero-a","enemy-a","hero-b","enemy-b"]);
});

test("guard grants shield before slower attacks resolve", () => {
  const units = roster();
  units[0].speed = 10;
  units[2].speed = 40;
  const result = resolveTacticalRound({
    units,
    actions:[
      { actor_id:"hero-a", type:"guard" },
      { actor_id:"hero-b", type:"guard" },
      { actor_id:"enemy-a", type:"attack", target_id:"hero-a" },
      { actor_id:"enemy-b", type:"guard" }
    ],
    seed:4
  });
  const hero = result.units.find(unit => unit.id === "hero-a");
  assert.ok(hero.shield > 0);
  assert.ok(hero.hp < hero.max_hp);
});

test("skill consumes energy and starts its declared cooldown", () => {
  const result = resolveTacticalRound({
    units:roster(),
    actions:[
      { actor_id:"hero-a", type:"skill", skill_id:"breaker", target_id:"enemy-a" },
      { actor_id:"hero-b", type:"guard" },
      { actor_id:"enemy-a", type:"guard" },
      { actor_id:"enemy-b", type:"guard" }
    ],
    skills:{ breaker:{ energy_cost:30, cooldown:2, power_multiplier:2, target:"enemy" } },
    seed:8
  });
  const hero = result.units.find(unit => unit.id === "hero-a");
  assert.equal(hero.energy, 40);
  assert.equal(hero.cooldowns.breaker, 2);
  assert.ok(result.events.some(event => event.type === "skill"));
});

test("rejects friendly fire, unknown actors, duplicate actions and unavailable skills", () => {
  const base = { units:roster(), seed:3 };
  assert.throws(() => resolveTacticalRound({...base,actions:[
    {actor_id:"hero-a",type:"attack",target_id:"hero-b"},
    {actor_id:"hero-b",type:"guard"},
    {actor_id:"enemy-a",type:"guard"},
    {actor_id:"enemy-b",type:"guard"}
  ]}), /invalid_target/);
  assert.throws(() => resolveTacticalRound({...base,actions:[
    {actor_id:"ghost",type:"guard"},
    {actor_id:"hero-b",type:"guard"},
    {actor_id:"enemy-a",type:"guard"},
    {actor_id:"enemy-b",type:"guard"}
  ]}), /invalid_actions/);
  assert.throws(() => resolveTacticalRound({...base,actions:[
    {actor_id:"hero-a",type:"guard"},
    {actor_id:"hero-a",type:"guard"},
    {actor_id:"enemy-a",type:"guard"},
    {actor_id:"enemy-b",type:"guard"}
  ]}), /invalid_actions/);
  assert.throws(() => resolveTacticalRound({...base,actions:[
    {actor_id:"hero-a",type:"skill",skill_id:"breaker",target_id:"enemy-a"},
    {actor_id:"hero-b",type:"guard"},
    {actor_id:"enemy-a",type:"guard"},
    {actor_id:"enemy-b",type:"guard"}
  ],skills:{breaker:{energy_cost:90,cooldown:3,power_multiplier:2,target:"enemy"}}}), /insufficient_energy/);
});

test("status duration ticks and boss transitions are deterministic", () => {
  const units = roster();
  units[3].statuses = [{ id:"burn", turns:1, damage:7 }];
  units[3].hp = 12;
  const result = resolveTacticalRound({
    units,
    actions:[
      {actor_id:"hero-a",type:"guard"},
      {actor_id:"hero-b",type:"guard"},
      {actor_id:"enemy-a",type:"guard"},
      {actor_id:"enemy-b",type:"guard"}
    ],
    seed:9,
    boss:{ unit_id:"enemy-b", phases:[{threshold:0.5,phase:"awakened"}] }
  });
  assert.equal(result.units.find(unit=>unit.id==="enemy-b").hp,5);
  assert.equal(result.units.find(unit=>unit.id==="enemy-b").statuses.length,0);
  assert.ok(Array.isArray(result.boss_events));
});
