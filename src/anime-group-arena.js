export const ARENA_MAX_PLAYERS = 8;
export const ARENA_MIN_PLAYERS = 2;
const MAX_ENERGY = 100;
const SPECIAL_COST = 35;

function integer(value, fallback, min, max) {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function seededRandom(seed) {
  let state = (Number(seed) >>> 0) || 0x9e3779b9;
  return max => {
    if (!Number.isSafeInteger(max) || max < 1) throw new RangeError("invalid_random_range");
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) % max;
  };
}

function normalizePlayers(input) {
  if (!Array.isArray(input) || input.length < ARENA_MIN_PLAYERS || input.length > ARENA_MAX_PLAYERS) {
    throw new RangeError("invalid_arena_roster");
  }
  const ids = new Set();
  const tokens = new Set();
  return input.map(player => {
    const userId = String(player?.user_id || "");
    const token = String(player?.token || "");
    if (!userId || !/^[a-zA-Z0-9_-]{4,16}$/.test(token) || ids.has(userId) || tokens.has(token)) {
      throw new TypeError("invalid_arena_player");
    }
    ids.add(userId);
    tokens.add(token);
    const hp = integer(player.hp, 0, 0, 100000);
    const maxHp = integer(player.max_hp, 0, 1, 100000);
    const power = integer(player.power, 0, 1, 2500);
    if (hp > maxHp || power < 1) throw new TypeError("invalid_arena_player_stats");
    return {
      ...player,
      user_id:userId,
      token,
      hp,
      max_hp:maxHp,
      power,
      speed:integer(player.speed, 1, 1, 1000),
      energy:integer(player.energy, 0, 0, MAX_ENERGY),
      alive:player.alive === 0 || hp === 0 ? 0 : 1
    };
  });
}

export function resolveArenaRound({ players:inputPlayers, actions, seed }) {
  const players = normalizePlayers(inputPlayers);
  const living = players.filter(player => player.alive === 1);
  if (!Number.isSafeInteger(seed) || !Array.isArray(actions) || actions.length !== living.length) {
    throw new TypeError("invalid_arena_actions");
  }
  const byUser = new Map();
  for (const action of actions) {
    const userId = String(action?.user_id || "");
    if (!userId || byUser.has(userId) || !living.some(player => player.user_id === userId)) {
      throw new TypeError("invalid_arena_actions");
    }
    const code = String(action.action_code || "");
    if (!["attack","special","guard"].includes(code)) throw new TypeError("invalid_arena_actions");
    byUser.set(userId, {user_id:userId,action_code:code,target_token:action.target_token ? String(action.target_token) : null});
  }
  if (byUser.size !== living.length) throw new TypeError("invalid_arena_actions");

  const byToken = new Map(players.map(player => [player.token,player]));
  for (const action of byUser.values()) {
    if (action.action_code === "guard") continue;
    const target = byToken.get(action.target_token);
    if (!target || target.alive !== 1 || target.user_id === action.user_id) {
      throw new TypeError("invalid_arena_target");
    }
  }

  const randomInt = seededRandom(seed);
  const order = living.map(player => ({player, tie:randomInt(0x100000)}))
    .sort((a,b) => b.player.speed-a.player.speed || a.tie-b.tie);
  // Actions are selected simultaneously, so a guard must be active for the whole round,
  // even when a faster attacker resolves before the defender's own turn.
  const guarded = new Set(players
    .filter(player => byUser.get(player.user_id)?.action_code === "guard")
    .map(player => player.token));
  const events = [];

  for (const entry of order) {
    const actor = players.find(player => player.user_id === entry.player.user_id);
    const action = byUser.get(actor.user_id);
    if (actor.alive !== 1) continue;

    if (action.action_code === "guard") {
      actor.energy = Math.min(MAX_ENERGY, actor.energy + 20);
      events.push({
        sequence:events.length+1,
        actor_user_id:actor.user_id,
        target_user_id:null,
        action_code:"guard",
        damage:0,
        critical:false,
        target_hp_after:null,
        text_code:"guard"
      });
      continue;
    }

    const target = byToken.get(action.target_token);
    if (!target || target.alive !== 1) {
      actor.energy = Math.min(MAX_ENERGY, actor.energy + 10);
      events.push({
        sequence:events.length+1,
        actor_user_id:actor.user_id,
        target_user_id:target?.user_id || null,
        action_code:action.action_code,
        damage:0,
        critical:false,
        target_hp_after:target?.hp ?? null,
        text_code:"target_evaded"
      });
      continue;
    }

    const useSpecial = action.action_code === "special" && actor.energy >= SPECIAL_COST;
    const resolvedAction = useSpecial ? "special" : "attack";
    if (useSpecial) actor.energy -= SPECIAL_COST;

    const critical = randomInt(100) < (useSpecial ? 18 : 12);
    const scale = useSpecial ? 0.40 : 0.25;
    const variance = randomInt(Math.max(1,Math.floor(actor.power*0.08)+1));
    const raw = Math.floor(actor.power*scale) + variance + (critical ? Math.floor(actor.power*0.18) : 0);
    const mitigation = Math.floor(target.power*0.05);
    let damage = Math.max(8,raw-mitigation);
    if (guarded.has(target.token)) {
      damage = Math.max(4,Math.floor(damage*0.55));
      guarded.delete(target.token);
    }
    target.hp = Math.max(0,target.hp-damage);
    if (target.hp === 0) target.alive = 0;
    actor.energy = Math.min(MAX_ENERGY,actor.energy+10);

    events.push({
      sequence:events.length+1,
      actor_user_id:actor.user_id,
      target_user_id:target.user_id,
      action_code:resolvedAction,
      damage,
      critical,
      target_hp_after:target.hp,
      text_code:target.alive ? (critical ? "critical_hit" : resolvedAction) : "knockout"
    });
  }

  const survivors = players.filter(player => player.alive === 1);
  return {
    players,
    events,
    alive_count:survivors.length,
    winner_user_id:survivors.length === 1 ? survivors[0].user_id : null,
    completed:survivors.length <= 1
  };
}
