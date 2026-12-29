import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ARENA_MAX_PLAYERS, resolveArenaRound } from "../src/anime-group-arena.js";

const fighters = () => [
  { user_id:"u1", token:"aaaaaaaa", hp:180, max_hp:180, power:180, speed:30, energy:60, alive:1 },
  { user_id:"u2", token:"bbbbbbbb", hp:180, max_hp:180, power:140, speed:20, energy:60, alive:1 },
  { user_id:"u3", token:"cccccccc", hp:180, max_hp:180, power:120, speed:10, energy:60, alive:1 }
];

test("group arena is capped at eight players", () => {
  assert.equal(ARENA_MAX_PLAYERS, 8);
  assert.throws(() => resolveArenaRound({
    players:Array.from({length:9},(_,i)=>({user_id:"u"+i,token:"token"+i,hp:100,max_hp:100,power:100,speed:1,energy:50,alive:1})),
    actions:[], seed:7
  }), /invalid_arena_roster/);
});

test("hybrid resolution is deterministic for the same locked actions and seed", () => {
  const players=fighters();
  const actions=[
    {user_id:"u1",action_code:"attack",target_token:"bbbbbbbb"},
    {user_id:"u2",action_code:"guard",target_token:null},
    {user_id:"u3",action_code:"special",target_token:"aaaaaaaa"}
  ];
  const first=resolveArenaRound({players,actions,seed:123456});
  const second=resolveArenaRound({players,actions,seed:123456});
  assert.deepEqual(first,second);
  assert.equal(first.events.length,3);
  assert.deepEqual(first.events.map(event=>event.actor_user_id),["u1","u2","u3"]);
});

test("guard action reduces damage received during the same speed-ordered round", () => {
  const players=fighters();
  players[0].speed=10;
  players[1].speed=30;
  players[2].speed=5;
  const actions=[
    {user_id:"u1",action_code:"attack",target_token:"bbbbbbbb"},
    {user_id:"u2",action_code:"guard",target_token:null},
    {user_id:"u3",action_code:"guard",target_token:null}
  ];
  const result=resolveArenaRound({players,actions,seed:88});
  const hit=result.events.find(event=>event.actor_user_id==="u1");
  assert.ok(hit.damage < Math.floor(180*0.30));
  assert.equal(result.players.find(player=>player.user_id==="u2").energy,80);
});

test("simultaneous guard protects against a faster attacker resolving first", () => {
  const players=fighters();
  players[0].speed=40;
  players[1].speed=10;
  players[2].speed=5;
  const actions=[
    {user_id:"u1",action_code:"attack",target_token:"bbbbbbbb"},
    {user_id:"u2",action_code:"guard",target_token:null},
    {user_id:"u3",action_code:"guard",target_token:null}
  ];
  const result=resolveArenaRound({players,actions,seed:88});
  const hit=result.events.find(event=>event.actor_user_id==="u1");
  assert.ok(hit.damage < Math.floor(180*0.30));
  assert.equal(result.events[0].actor_user_id,"u1");
  assert.equal(result.players.find(player=>player.user_id==="u2").energy,80);
});

test("special action spends energy and falls back to a normal strike when energy is insufficient", () => {
  const players=fighters();
  players[0].energy=10;
  const actions=[
    {user_id:"u1",action_code:"special",target_token:"bbbbbbbb"},
    {user_id:"u2",action_code:"guard",target_token:null},
    {user_id:"u3",action_code:"guard",target_token:null}
  ];
  const result=resolveArenaRound({players,actions,seed:44});
  const special=result.events.find(event=>event.actor_user_id==="u1");
  assert.equal(special.action_code,"attack");
  assert.equal(result.players.find(player=>player.user_id==="u1").energy,20);
});

test("rejects incomplete or duplicate action sets and invalid targets", () => {
  const players=fighters();
  assert.throws(() => resolveArenaRound({
    players, actions:[{user_id:"u1",action_code:"attack",target_token:"bbbbbbbb"}], seed:1
  }), /invalid_arena_actions/);
  assert.throws(() => resolveArenaRound({
    players, actions:[
      {user_id:"u1",action_code:"attack",target_token:"bbbbbbbb"},
      {user_id:"u1",action_code:"guard",target_token:null},
      {user_id:"u3",action_code:"guard",target_token:null}
    ], seed:1
  }), /invalid_arena_actions/);
  assert.throws(() => resolveArenaRound({
    players, actions:[
      {user_id:"u1",action_code:"attack",target_token:"not-a-player"},
      {user_id:"u2",action_code:"guard",target_token:null},
      {user_id:"u3",action_code:"guard",target_token:null}
    ], seed:1
  }), /invalid_arena_target/);
});

test("staging schema enforces eight-player rooms, private round actions, and idempotent rewards", () => {
  const migration=readFileSync(new URL("../migrations-cloudflare/0008_anime_group_arena.sql",import.meta.url),"utf8");
  assert.match(migration,/max_players INTEGER NOT NULL DEFAULT 8 CHECK\(max_players=8\)/);
  assert.match(migration,/PRIMARY KEY\(room_id,round_no,telegram_user_id\)/);
  assert.match(migration,/UNIQUE\(room_id,round_no,sequence_no\)/);
  assert.match(migration,/trg_anime_arena_capacity/);
  assert.match(migration,/trg_anime_arena_reward_apply/);
  assert.match(migration,/image_message_id INTEGER/);
});

test("staging Worker schedules expiry sweeps without changing production config", () => {
  const worker=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  const config=readFileSync(new URL("../wrangler.staging.jsonc",import.meta.url),"utf8");
  assert.ok(worker.includes("async scheduled(_controller, env, ctx)"));
  assert.ok(worker.includes("sweepExpiredArenaRooms(env)"));
  assert.ok(config.includes('"crons": ["* * * * *"]'));
});

test("arena round timeout auto-locks missing actions as guard and rejects stale callbacks", () => {
  const worker=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  assert.ok(worker.includes('"timeout:"+roomId+":"+room.round_no+":"+player.telegram_user_id'));
  assert.ok(worker.includes("action_code,target_token,request_id) VALUES(?,?,?,'guard',NULL,?)"));
  assert.ok(worker.includes("status='selecting' AND expires_at<=?"));
  assert.ok(worker.includes("AND expires_at>?)"));
  assert.ok(worker.includes('room.expires_at<=dateUtc()'));
});

test("Worker exposes Telegram group-only lobby, join, start, leave, and callback actions", () => {
  const worker=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  for(const command of ['command==="/arena"','command==="/join"','command==="/startarena"','command==="/leavearena"']) {
    assert.ok(worker.includes(command),command);
  }
  assert.ok(worker.includes('data.startsWith("sw4g_arena:")'));
  assert.ok(worker.includes("answerCallbackQuery"));
  assert.ok(worker.includes("editMessageText"));
  assert.ok(worker.includes("sendPhoto"));
  assert.ok(worker.includes("editMessageMedia"));
});
