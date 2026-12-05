const TIER_POWER = Object.freeze({
  common: 85,
  rare: 110,
  epic: 145,
  legendary: 190,
  mythic: 245
});

function integer(value, fallback, min, max) {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

export function xpRequiredForLevel(level) {
  const target = integer(level, 1, 1, 100);
  const step = target - 1;
  return 100 * step + 25 * step * Math.max(0, step - 1);
}

export function getPlayerProgress(totalXp) {
  const xp = integer(totalXp, 0, 0, Number.MAX_SAFE_INTEGER);
  let level = 1;
  while (level < 100 && xp >= xpRequiredForLevel(level + 1)) level += 1;
  const currentThreshold = xpRequiredForLevel(level);
  const nextThreshold = level === 100 ? currentThreshold : xpRequiredForLevel(level + 1);
  const intoLevel = xp - currentThreshold;
  const span = Math.max(1, nextThreshold - currentThreshold);
  return {
    level,
    xp,
    current_level_xp: intoLevel,
    next_level_xp: level === 100 ? 0 : nextThreshold - currentThreshold,
    total_xp_for_next_level: nextThreshold,
    progress_percent: level === 100 ? 100 : Math.min(100, Math.floor(intoLevel * 100 / span))
  };
}

export function calculateCombatStats({
  tierCode = "common",
  characterLevel = 1,
  powerBonus = 0,
  playerLevel = 1,
  techniquePower = 0,
  techniqueLevel = 0
} = {}) {
  const tier = String(tierCode).toLowerCase();
  if (!Object.hasOwn(TIER_POWER, tier)) throw new TypeError("invalid_character_tier");
  const level = integer(characterLevel, 1, 1, 100);
  const pLevel = integer(playerLevel, 1, 1, 100);
  const bonus = integer(powerBonus, 0, 0, 1000);
  const techniqueBase = integer(techniquePower, 0, 0, 100000);
  const techniqueRank = integer(techniqueLevel, 0, 0, 30);
  const techniqueBonus = Math.floor(techniqueBase * (0.1 + techniqueRank * 0.02));
  const power = Math.min(2500, TIER_POWER[tier] + (level - 1) * 5 + bonus + techniqueBonus);
  const maxHp = 700 + pLevel * 8 + level * 10;
  return { power, max_hp: maxHp, tier_code: tier, character_level: level, player_level: pLevel };
}

export function resolveCombatTurn({
  attackerHp,
  defenderHp,
  attackerPower,
  defenderPower,
  randomInt
}) {
  const aHp = integer(attackerHp, -1, 0, 100000);
  const dHp = integer(defenderHp, -1, 0, 100000);
  const aPower = integer(attackerPower, -1, 1, 2500);
  const dPower = integer(defenderPower, -1, 1, 2500);
  if (aHp < 1 || dHp < 1 || aPower < 1 || dPower < 1 || typeof randomInt !== "function") {
    throw new TypeError("invalid_combat_state");
  }
  const critical = randomInt(100);
  const variation = randomInt(21);
  if (!Number.isSafeInteger(critical) || critical < 0 || critical >= 100 ||
      !Number.isSafeInteger(variation) || variation < 0 || variation > 20) {
    throw new RangeError("invalid_combat_randomness");
  }
  const isCritical = critical < 12;
  const baseDamage = Math.floor(aPower * 0.28) + variation;
  const criticalBonus = isCritical ? Math.floor(aPower * 0.35) : 0;
  const mitigation = Math.floor(dPower * 0.06);
  const damage = Math.max(10, baseDamage + criticalBonus - mitigation);
  const remainingHp = Math.max(0, dHp - damage);
  return {
    damage,
    critical: isCritical,
    defender_hp: remainingHp,
    defeated: remainingHp === 0
  };
}
