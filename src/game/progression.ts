import { MAX_PLAYER_LEVEL, MAX_STAT_LEVEL, PHYSICS_CONFIG } from './constants.ts';
import { TANK_CLASSES } from './tanks.ts';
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
  };
}

export function xpRequiredForLevel(level: number): number {
  if (level <= 1) return 0;
  // Smooth Diep-style curve reaching ~23,500 XP at Level 45
  return Math.round(12 * Math.pow(level - 1, 2.02) + 25 * (level - 1));
}

export function upgradePointsEarnedForLevel(level: number): number {
  // 1 point per level up to 28, then every 2 levels up to 45 -> max 33 points total
  if (level <= 1) return 0;
  let pts = 0;
  for (let lv = 2; lv <= level; lv++) {
    if (lv <= 28 || lv % 2 === 0 || lv === 45) {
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
    stats.movementSpeed
  );
}

export function computeMaxHp(level: number, stats: TankStats, tankClass: TankClassConfig): number {
  const base = 50 + (level - 1) * 2 + stats.maxHealth * 22;
  return Math.round(base * tankClass.healthMultiplier);
}

export function computeRegenPerSec(maxHp: number, stats: TankStats, tankClass: TankClassConfig): number {
  const baseRate = 0.008 + stats.healthRegen * 0.0075;
  return maxHp * baseRate * tankClass.regenMultiplier;
}

export function computeBodyDamage(stats: TankStats, tankClass: TankClassConfig): number {
  return (22 + stats.bodyDamage * 9.5) * tankClass.bodyDamageMultiplier;
}

export function computeMoveSpeed(level: number, stats: TankStats, tankClass: TankClassConfig): number {
  const levelDrag = Math.max(0.76, 1 - (level - 1) * PHYSICS_CONFIG.levelSpeedDragFactor);
  const base = (PHYSICS_CONFIG.baseMoveSpeed + stats.movementSpeed * PHYSICS_CONFIG.moveSpeedPerStat) * levelDrag;
  return base * tankClass.speedMultiplier;
}

export function computeReloadTime(barrel: BarrelConfig, stats: TankStats): number {
  const factor = Math.pow(0.915, stats.reload);
  return Math.max(0.06, barrel.reloadTime * factor);
}

export function computeBulletStats(barrel: BarrelConfig, stats: TankStats): {
  speed: number;
  damage: number;
  penetration: number;
} {
  const speed = barrel.bulletSpeed * PHYSICS_CONFIG.projectileSpeedScale * (1 + stats.bulletSpeed * 0.11);
  const damage = (11 + stats.bulletDamage * 4.2) * barrel.damageMultiplier;
  const penetration = barrel.penetration * (1 + stats.bulletPenetration * 0.24);
  return { speed, damage, penetration };
}

export function applyXpAndLevelUp(
  tank: TankEntity,
  xpGain: number,
  tankClass: TankClassConfig,
  levelCap = MAX_PLAYER_LEVEL,
): { leveledUp: boolean; newLevel: number } {
  const prevLevel = tank.level;
  const cap = Math.max(1, Math.min(MAX_PLAYER_LEVEL, levelCap));
  tank.xp += Math.max(0, xpGain);

  while (tank.level < cap && tank.xp >= xpRequiredForLevel(tank.level + 1)) {
    tank.level++;
  }

  if (tank.level !== prevLevel) {
    const earned = upgradePointsEarnedForLevel(tank.level);
    const spent = totalPointsSpent(tank.stats);
    tank.upgradePoints = Math.max(0, earned - spent);

    const prevMax = tank.maxHp;
    const nextMax = computeMaxHp(tank.level, tank.stats, tankClass);
    tank.maxHp = nextMax;
    if (nextMax > prevMax) {
      tank.hp = Math.min(nextMax, tank.hp + (nextMax - prevMax));
    }
    tank.radius = tankClass.bodySize * (1 + (tank.level - 1) * 0.0055);
  }

  return { leveledUp: tank.level > prevLevel, newLevel: tank.level };
}

export function setTankLevelDirectly(
  tank: TankEntity,
  targetLevel: number,
  tankClass: TankClassConfig,
): void {
  const lv = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.round(targetLevel)));
  tank.level = lv;
  tank.xp = xpRequiredForLevel(lv);
  tank.score = Math.max(tank.score, tank.xp);
  const earned = upgradePointsEarnedForLevel(lv);
  const spent = totalPointsSpent(tank.stats);
  tank.upgradePoints = Math.max(0, earned - spent);
  tank.maxHp = computeMaxHp(lv, tank.stats, tankClass);
  tank.hp = tank.maxHp;
  tank.radius = tankClass.bodySize * (1 + (lv - 1) * 0.0055);
}

export function upgradeTankStat(
  tank: TankEntity,
  stat: StatKey,
  tankClass: TankClassConfig,
): boolean {
  if (tank.upgradePoints <= 0) return false;
  if (tank.stats[stat] >= MAX_STAT_LEVEL) return false;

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
): TankClassConfig[] {
  const current = TANK_CLASSES[tank.classId];
  if (!current) return [];
  const options: TankClassConfig[] = [];
  for (const nextId of current.upgradesTo) {
    const nextClass = TANK_CLASSES[nextId];
    if (nextClass && tank.level >= nextClass.unlockLevel) {
      options.push(nextClass);
    }
  }
  // If level >= 15 and tank has no direct upgrades left, keep list empty
  if (tank.isPlayer && customTanks.length > 0 && tank.customConfig) {
    // custom tanks don't evolve mid-run unless explicitly desired
  }
  return options;
}

export function evolveTankClass(
  tank: TankEntity,
  nextClassId: string,
  customTanks: TankClassConfig[] = [],
  bypassUnlock = false,
): boolean {
  const current = TANK_CLASSES[tank.classId];
  const target = TANK_CLASSES[nextClassId] || customTanks.find((t) => t.id === nextClassId);
  if (!target) return false;

  if (!bypassUnlock) {
    if (!current || !current.upgradesTo.includes(nextClassId)) return false;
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
  tank.radius = target.bodySize * (1 + (tank.level - 1) * 0.0055);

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
