import { HARD_MAX_PLAYER_LEVEL, MAX_PLAYER_LEVEL, MAX_STAT_LEVEL, PHYSICS_CONFIG, getStatCapForTank } from './constants.ts';
import { buildTankRegistry } from './packs.ts';
import { isClassInStartingTree } from './tanks.ts';
import type { BarrelConfig, StatKey, TankClassConfig, TankEntity, TankStats } from '../types/game.ts';

export function createDefaultStats(): TankStats {
  return {
    healthRegen: 0,
    maxHealth: 0,
    bodyDamage: 0,
    bulletSpeed: 0,
    bulletPenetration: 0,
    bulletDamage: 0,
    reload: 0,
    movementSpeed: 0,
    healingPower: 0,
  };
}

export function xpRequiredForLevel(level: number): number {
  if (!Number.isFinite(level) || level <= 1) return 0;
  // Smooth Diep-style curve reaching ~23,500 XP at Level 45; clamped safely to prevent overflow
  const lv = Math.max(1, Math.min(1_000_000, Math.floor(level)));
  const raw = 12 * Math.pow(lv - 1, 2.02) + 25 * (lv - 1);
  return Number.isFinite(raw) ? Math.min(Number.MAX_SAFE_INTEGER, Math.round(raw)) : Number.MAX_SAFE_INTEGER;
}

/**
 * Shared level-based size scaling used by both Infinite-Level tanks and progressed shapes.
 * Matches existing 1 + (lv - 1) * 0.0055 curve up to Lv 120, then grows smoothly without
 * covering the entire arena at extreme levels.
 */
export function computeEntityScaleForLevel(level: number, allowInfinite = false): number {
  const safeLv = Math.max(1, Number.isFinite(level) ? level : 1);
  const base = 1 + (safeLv - 1) * 0.0055;
  if (!allowInfinite || base <= 1.65) {
    return Math.min(1.65, base);
  }
  return 1.65 + Math.log1p((safeLv - 120) * 0.08) * 0.35;
}

/**
 * Shared level-based damage scaling used automatically by Infinite-Level tanks and progressed shapes.
 * Returns 1 when infinite scaling is disabled so normal progression stays unchanged.
 */
export function computeLevelDamageScale(level: number, allowInfinite = false): number {
  if (!allowInfinite) return 1;
  const safeLv = Math.max(1, Number.isFinite(level) ? level : 1);
  const scale = 1 + (safeLv - 1) * 0.01;
  return Number.isFinite(scale) ? Math.min(1_000_000, scale) : 1_000_000;
}

/**
 * Resolves the highest level achievable for the given total XP without hanging on huge jumps.
 */
export function resolveLevelFromXp(currentLevel: number, totalXp: number, maxLevel?: number): number {
  const cap = maxLevel !== undefined && Number.isFinite(maxLevel) ? Math.max(1, Math.floor(maxLevel)) : 1_000_000;
  let lv = Math.max(1, Math.floor(Number.isFinite(currentLevel) ? currentLevel : 1));
  if (!Number.isFinite(totalXp) || lv >= cap) return lv;
  if (totalXp < xpRequiredForLevel(lv + 1)) return lv;

  // Exponential upper bound search
  let low = lv;
  let step = 1;
  let high = Math.min(cap, lv + step);
  while (high < cap && totalXp >= xpRequiredForLevel(high + 1)) {
    low = high;
    step *= 2;
    high = Math.min(cap, lv + step);
  }

  // Binary search inside [low, high]
  let ans = low;
  let lo = low;
  let hi = high;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (totalXp >= xpRequiredForLevel(mid)) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return Math.min(cap, Math.max(lv, ans));
}

export function upgradePointsEarnedForLevel(level: number): number {
  // 1 point per level up to 28, then every 2 levels up to 45 -> 36 points at Lv 45;
  // beyond 45 continues every 3 levels so extended tiers keep rewarding progression smoothly.
  if (level <= 1) return 0;
  let pts = 0;
  const clamped = Math.min(HARD_MAX_PLAYER_LEVEL, Math.floor(level));
  for (let lv = 2; lv <= clamped; lv++) {
    if (lv <= 28 || (lv <= 45 && (lv % 2 === 0 || lv === 45)) || (lv > 45 && lv % 3 === 0)) {
      pts++;
    }
  }
  return pts;
}

export function totalPointsSpent(stats: TankStats): number {
  return (
    stats.healthRegen +
    stats.maxHealth +
    stats.bodyDamage +
    stats.bulletSpeed +
    stats.bulletPenetration +
    stats.bulletDamage +
    stats.reload +
    stats.movementSpeed +
    (stats.healingPower ?? 0)
  );
}

export function computeMaxHp(level: number, stats: TankStats, tankClass: TankClassConfig): number {
  const safeLv = Math.max(1, Number.isFinite(level) ? level : 1);
  const base = 50 + (safeLv - 1) * 10 + stats.maxHealth * 22;
  const raw = Math.round(base * tankClass.healthMultiplier);
  return Number.isFinite(raw) ? Math.max(1, Math.min(Number.MAX_SAFE_INTEGER, raw)) : Number.MAX_SAFE_INTEGER;
}

export function computeRegenPerSec(maxHp: number, stats: TankStats, tankClass: TankClassConfig): number {
  const baseRate = 0.008 + stats.healthRegen * 0.0075;
  return maxHp * baseRate * tankClass.regenMultiplier;
}

export function computeBodyDamage(
  stats: TankStats,
  tankClass: TankClassConfig,
  level = 1,
  infiniteLevels = false,
): number {
  return (22 + stats.bodyDamage * 9.5) * tankClass.bodyDamageMultiplier * computeLevelDamageScale(level, infiniteLevels);
}

export function computeMoveSpeed(level: number, stats: TankStats, tankClass: TankClassConfig): number {
  const levelDrag = Math.max(0.76, 1 - (level - 1) * PHYSICS_CONFIG.levelSpeedDragFactor);
  const base = (PHYSICS_CONFIG.baseMoveSpeed + stats.movementSpeed * PHYSICS_CONFIG.moveSpeedPerStat) * levelDrag;
  return base * tankClass.speedMultiplier;
}

export function computeReloadTime(
  barrel: BarrelConfig,
  stats: TankStats,
  tankClass?: TankClassConfig,
): number {
  const factor = Math.pow(0.915, stats.reload);
  const reloadMult = Math.max(0.35, tankClass?.reloadMultiplier ?? 1);
  return Math.max(0.06, (barrel.reloadTime * factor) / reloadMult);
}

export function computeBulletStats(
  barrel: BarrelConfig,
  stats: TankStats,
  tankClass?: TankClassConfig,
  level = 1,
  infiniteLevels = false,
): {
  speed: number;
  damage: number;
  penetration: number;
  size: number;
} {
  const isDroneLike =
    barrel.projectileType === 'drone' ||
    barrel.projectileType === 'minion' ||
    barrel.projectileType === 'swarm';
  const speedMult =
    (tankClass?.bulletSpeedMultiplier ?? 1) * (isDroneLike ? (tankClass?.droneSpeedMultiplier ?? 1) : 1);
  const dmgMult = (tankClass?.bulletDamageMultiplier ?? 1) * computeLevelDamageScale(level, infiniteLevels);
  const penMult = tankClass?.bulletPenetrationMultiplier ?? 1;
  const sizeMult = tankClass?.bulletSizeMultiplier ?? 1;

  const speed =
    barrel.bulletSpeed * PHYSICS_CONFIG.projectileSpeedScale * (1 + stats.bulletSpeed * 0.11) * speedMult;
  const damage = (11 + stats.bulletDamage * 4.2) * barrel.damageMultiplier * dmgMult;
  const penetration = barrel.penetration * (1 + stats.bulletPenetration * 0.24) * penMult;
  // Barrel width directly controls bullet radius unless explicitly overridden by the Bullet Size slider
  const baseBulletRadius = barrel.bulletSizeOverride
    ? barrel.bulletSize
    : Math.max(3, barrel.width * 0.5);
  const size = Math.max(3, baseBulletRadius * sizeMult);
  return { speed, damage, penetration, size };
}

export function computeHealingAmount(
  barrel: BarrelConfig,
  stats: TankStats,
  tankClass?: TankClassConfig,
): number {
  const healLv = stats.healingPower ?? 0;
  const healMult = tankClass?.healingPowerMultiplier ?? 1;
  // Base healing scales with healingPower stat and tank multiplier (NOT ordinary bulletDamage)
  return (10 + healLv * 4.2) * Math.max(0.5, barrel.damageMultiplier + 0.55) * healMult;
}

export function computeAuraStats(
  tankClass: TankClassConfig,
  stats: TankStats,
): { radius: number; healPerSec: number; shapeDamagePerSec: number; color: string } | null {
  const healLv = stats.healingPower ?? 0;
  const healMult = tankClass.healingPowerMultiplier ?? 1;
  if (tankClass.auraConfig) {
    return {
      radius: tankClass.auraConfig.radius,
      healPerSec: tankClass.auraConfig.healPerSec * (1 + healLv * 0.22) * healMult,
      shapeDamagePerSec: tankClass.auraConfig.shapeDamagePerSec * (1 + stats.bulletDamage * 0.12),
      color: tankClass.auraConfig.color ?? '#22c55e',
    };
  }
  const auraAbility = tankClass.abilities?.find((a) => a.type === 'healing_aura' && a.enabled && a.activation === 'passive');
  if (auraAbility) {
    return {
      radius: auraAbility.radius,
      healPerSec: auraAbility.strength * (1 + healLv * 0.2) * healMult,
      shapeDamagePerSec: 0,
      color: auraAbility.color ?? '#22c55e',
    };
  }
  return null;
}

export function applyXpAndLevelUp(
  tank: TankEntity,
  xpGain: number,
  tankClass: TankClassConfig,
  levelCap = MAX_PLAYER_LEVEL,
  infiniteLevels = false,
): { leveledUp: boolean; newLevel: number } {
  const prevLevel = tank.level;
  const upgradeCap = Math.max(1, Math.min(HARD_MAX_PLAYER_LEVEL, Math.round(levelCap)));
  const gain = Number.isFinite(xpGain) ? Math.max(0, xpGain) : 0;
  tank.xp = Math.min(Number.MAX_SAFE_INTEGER, tank.xp + gain);

  // Never lower an existing player's level if a dynamic cap shrinks
  const nextLevel = resolveLevelFromXp(tank.level, tank.xp, infiniteLevels ? 1_000_000 : upgradeCap);
  if (nextLevel > tank.level) {
    tank.level = nextLevel;
  }

  if (tank.level !== prevLevel) {
    // IMPORTANT: Infinite Levels never grant extra manual upgrade points beyond upgradeCap
    const earned = upgradePointsEarnedForLevel(Math.min(tank.level, upgradeCap));
    const spent = totalPointsSpent(tank.stats);
    tank.upgradePoints = Math.max(0, earned - spent);

    const prevMax = tank.maxHp;
    const nextMax = computeMaxHp(tank.level, tank.stats, tankClass);
    tank.maxHp = nextMax;
    if (nextMax > prevMax) {
      tank.hp = Math.min(nextMax, tank.hp + (nextMax - prevMax));
    }
    tank.radius = tankClass.bodySize * computeEntityScaleForLevel(tank.level, infiniteLevels);
  }

  return { leveledUp: tank.level > prevLevel, newLevel: tank.level };
}

export function setTankLevelDirectly(
  tank: TankEntity,
  targetLevel: number,
  tankClass: TankClassConfig,
  levelCap = MAX_PLAYER_LEVEL,
  infiniteLevels = false,
): void {
  const upgradeCap = Math.max(1, Math.min(HARD_MAX_PLAYER_LEVEL, Math.round(levelCap)));
  const maxAllowed = infiniteLevels ? 1_000_000 : upgradeCap;
  const lv = Math.max(1, Math.min(maxAllowed, Math.round(Number.isFinite(targetLevel) ? targetLevel : 1)));
  tank.level = lv;
  tank.xp = xpRequiredForLevel(lv);
  tank.score = Math.min(Number.MAX_SAFE_INTEGER, Math.max(tank.score, tank.xp));
  // Cap manual upgrade points strictly at upgradeCap even when infiniteLevels is enabled
  const earned = upgradePointsEarnedForLevel(Math.min(lv, upgradeCap));
  const spent = totalPointsSpent(tank.stats);
  tank.upgradePoints = Math.max(0, earned - spent);
  tank.maxHp = computeMaxHp(lv, tank.stats, tankClass);
  tank.hp = tank.maxHp;
  tank.radius = tankClass.bodySize * computeEntityScaleForLevel(lv, infiniteLevels);
}

export function upgradeTankStat(
  tank: TankEntity,
  stat: StatKey,
  tankClass: TankClassConfig,
): boolean {
  if (tank.upgradePoints <= 0) return false;
  if (tankClass.enabledUpgrades && !tankClass.enabledUpgrades.includes(stat)) return false;
  const maxForStat = getStatCapForTank(tankClass, stat);
  if (tank.stats[stat] >= maxForStat) return false;

  tank.stats[stat]++;
  tank.upgradePoints--;

  if (stat === 'maxHealth') {
    const prevMax = tank.maxHp;
    const nextMax = computeMaxHp(tank.level, tank.stats, tankClass);
    tank.maxHp = nextMax;
    tank.hp = Math.min(nextMax, tank.hp + Math.max(0, nextMax - prevMax));
  }
  return true;
}

export function getAvailableEvolutions(
  tank: TankEntity,
  customTanks: TankClassConfig[] = [],
  allowCustomInTree = false,
): TankClassConfig[] {
  const registry = buildTankRegistry(allowCustomInTree ? customTanks : []);
  const current = registry[tank.classId] ?? tank.customConfig;
  if (!current) return [];
  const candidateIds = new Set<string>(current.upgradesTo);
  if (allowCustomInTree) {
    for (const ct of customTanks) {
      if (ct.parentIds.includes(tank.classId)) {
        candidateIds.add(ct.id);
      }
    }
  }
  const options: TankClassConfig[] = [];
  for (const nextId of candidateIds) {
    const nextClass = registry[nextId];
    if (
      nextClass &&
      (allowCustomInTree || !nextClass.isCustom) &&
      tank.level >= nextClass.unlockLevel &&
      isClassInStartingTree(tank.startingTreeRootId, nextId, allowCustomInTree ? customTanks : [])
    ) {
      options.push(nextClass);
    }
  }
  return options;
}

export function evolveTankClass(
  tank: TankEntity,
  nextClassId: string,
  customTanks: TankClassConfig[] = [],
  bypassUnlock = false,
  allowCustomInTree = false,
): boolean {
  const registry = buildTankRegistry(customTanks);
  const current = registry[tank.classId] ?? tank.customConfig;
  const target = registry[nextClassId] ?? customTanks.find((t) => t.id === nextClassId);
  if (!target) return false;

  if (!bypassUnlock) {
    if (target.isCustom && !allowCustomInTree) return false;
    const linked = Boolean(
      current && (current.upgradesTo.includes(nextClassId) || target.parentIds.includes(tank.classId)),
    );
    if (!linked) return false;
    if (!isClassInStartingTree(tank.startingTreeRootId, nextClassId, allowCustomInTree ? customTanks : [])) return false;
    if (tank.level < target.unlockLevel) return false;
  }

  tank.classId = target.id;
  if (target.isCustom) {
    tank.customConfig = target;
  } else {
    tank.customConfig = undefined;
  }
  tank.barrelTimers = target.barrels.map((b) => -b.delay * b.reloadTime);
  tank.barrelBurstLeft = target.barrels.map(() => 0);
  tank.barrelBurstTimer = target.barrels.map(() => 0);
  tank.autoTurretAngles = target.barrels.map((b) => tank.angle + b.angleOffset);
  tank.radius = target.bodySize * computeEntityScaleForLevel(tank.level, tank.level > MAX_PLAYER_LEVEL);

  const prevMax = tank.maxHp;
  const nextMax = computeMaxHp(tank.level, tank.stats, target);
  tank.maxHp = nextMax;
  if (tank.godMode || tank.infiniteHp) {
    tank.hp = nextMax;
  } else if (nextMax > prevMax) {
    tank.hp = Math.min(nextMax, tank.hp + (nextMax - prevMax));
  } else {
    tank.hp = Math.min(nextMax, tank.hp);
  }
  return true;
}
