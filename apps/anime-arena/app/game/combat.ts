export type BattleAction = "strike" | "technique" | "guard";

export type CombatUnit = {
  id: string;
  name: string;
  team: "allies" | "foes";
  hp: number;
  maxHp: number;
  power: number;
  armor: number;
  energy: number;
  maxEnergy: number;
  shield: number;
  alive: boolean;
};

export type CombatState = {
  units: CombatUnit[];
  round: number;
  activeAllyId: string;
  log: string[];
  finished: boolean;
};

export type ActionResult = {
  state: CombatState;
  damage: number;
  defeated: string | null;
};

export function resolvePlayerAction(
  input: CombatState,
  action: BattleAction,
  targetId: string
): ActionResult {
  const state: CombatState = {
    ...input,
    units: input.units.map((unit) => ({ ...unit })),
    log: [...input.log]
  };
  if (state.finished) throw new Error("battle_finished");

  const actor = state.units.find((unit) => unit.id === state.activeAllyId);
  const target = state.units.find((unit) => unit.id === targetId);
  if (!actor || !actor.alive || actor.team !== "allies") throw new Error("invalid_actor");
  if (!target || !target.alive || target.team !== "foes") throw new Error("invalid_target");

  if (action === "guard") {
    actor.shield = Math.min(80, actor.shield + 34);
    actor.energy = Math.min(actor.maxEnergy, actor.energy + 18);
    state.log.push(`${actor.name} موضع دفاعی گرفت و سپر ساخت.`);
    return { state, damage: 0, defeated: null };
  }

  if (action === "technique" && actor.energy < 35) {
    throw new Error("insufficient_energy");
  }

  const multiplier = action === "technique" ? 1.75 : 1;
  if (action === "technique") actor.energy -= 35;
  else actor.energy = Math.min(actor.maxEnergy, actor.energy + 12);

  const damage = Math.max(1, Math.round(actor.power * multiplier - target.armor * 0.35));
  target.hp = Math.max(0, target.hp - damage);
  target.alive = target.hp > 0;
  const defeated = target.alive ? null : target.name;
  state.log.push(
    action === "technique"
      ? `${actor.name} تکنیک ویژه اجرا کرد: ${damage} آسیب.`
      : `${actor.name} ضربه زد: ${damage} آسیب.`
  );
  if (defeated) state.log.push(`${target.name} از میدان خارج شد.`);

  const livingFoes = state.units.some((unit) => unit.team === "foes" && unit.alive);
  if (!livingFoes) state.finished = true;

  return { state, damage, defeated };
}

export function resolveEnemyResponse(input: CombatState): CombatState {
  const state: CombatState = {
    ...input,
    units: input.units.map((unit) => ({ ...unit })),
    log: [...input.log]
  };
  if (state.finished) return state;

  const foes = state.units.filter((unit) => unit.team === "foes" && unit.alive);
  const allies = state.units
    .filter((unit) => unit.team === "allies" && unit.alive)
    .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);

  if (foes.length === 0 || allies.length === 0) {
    state.finished = true;
    return state;
  }

  for (const foe of foes) {
    const target = state.units.find((unit) => unit.id === allies[0].id);
    if (!target || !target.alive) break;
    const rawDamage = Math.max(1, Math.round(foe.power - target.armor * 0.25));
    const absorbed = Math.min(target.shield, rawDamage);
    target.shield -= absorbed;
    const damage = rawDamage - absorbed;
    target.hp = Math.max(0, target.hp - damage);
    target.alive = target.hp > 0;
    state.log.push(`${foe.name} پاسخ داد؛ ${absorbed} جذب سپر و ${damage} آسیب.`);
    if (!target.alive) state.log.push(`${target.name} فعلاً از نبرد خارج شد.`);
  }

  const livingAllies = state.units.filter((unit) => unit.team === "allies" && unit.alive);
  if (livingAllies.length === 0) state.finished = true;
  else {
    const next = livingAllies.find((unit) => unit.id > state.activeAllyId) ?? livingAllies[0];
    state.activeAllyId = next.id;
    state.round += 1;
  }
  return state;
}
