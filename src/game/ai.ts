import { evolveTankClass, getAvailableEvolutions, upgradeTankStat } from './progression.ts';
import { TANK_CLASSES, getTankClass } from './tanks.ts';
import type {
  BotDifficulty,
  BotPersonality,
  BossEntity,
  ProjectileEntity,
  ShapeEntity,
  StatKey,
  TankClassConfig,
  TankEntity,
} from '../types/game.ts';

export type TankCombatRole = 'sniper' | 'destroyer' | 'drone' | 'rusher' | 'spammer' | 'balanced';

export interface BotMemory {
  wanderAngle: number;
  wanderTimer: number;
  targetId: string | null;
  targetKind: 'tank' | 'shape' | 'boss' | null;
  strafeDir: number;
  strafeTimer: number;
  upgradeCooldown: number;
  burstWaitTimer: number;
  droneSweepTimer: number;
  repelTimer: number;
  cloakPauseTimer: number;
}

const PERSONALITY_BUILD_ORDER: Record<BotPersonality, StatKey[]> = {
  aggressive: ['bulletDamage', 'bulletPenetration', 'reload', 'bulletSpeed', 'movementSpeed', 'maxHealth', 'bodyDamage', 'healthRegen'],
  defensive: ['maxHealth', 'healthRegen', 'bodyDamage', 'reload', 'bulletPenetration', 'bulletDamage', 'movementSpeed', 'bulletSpeed'],
  passive: ['movementSpeed', 'healthRegen', 'maxHealth', 'reload', 'bulletDamage', 'bulletPenetration', 'bulletSpeed', 'bodyDamage'],
  sniper: ['bulletSpeed', 'bulletDamage', 'bulletPenetration', 'reload', 'movementSpeed', 'maxHealth', 'healthRegen', 'bodyDamage'],
  hunter: ['bulletSpeed', 'bulletDamage', 'reload', 'movementSpeed', 'bulletPenetration', 'maxHealth', 'healthRegen', 'bodyDamage'],
  balanced: ['bulletDamage', 'bulletPenetration', 'reload', 'bulletSpeed', 'maxHealth', 'movementSpeed', 'healthRegen', 'bodyDamage'],
};

const PERSONALITY_EVOLUTION_PREF: Record<BotPersonality, string[]> = {
  aggressive: ['twin', 'triple_shot', 'penta_shot', 'spread_shot', 'director', 'destroyer', 'annihilator', 'sprayer'],
  defensive: ['twin', 'twin_flank', 'octo_tank', 'triple_twin', 'director', 'overseer', 'factory'],
  passive: ['tri_angle', 'booster', 'sniper', 'assassin', 'stalker', 'manager'],
  sniper: ['sniper', 'assassin', 'hunter', 'ranger', 'stalker', 'streamliner'],
  hunter: ['tri_angle', 'fighter', 'booster', 'sniper', 'hunter', 'director', 'overseer', 'overlord'],
  balanced: ['twin', 'gunner', 'streamliner', 'tri_angle', 'fighter', 'director', 'overseer'],
};

const DIFFICULTY_CONFIG: Record<
  BotDifficulty,
  {
    aimJitter: number;
    reactionRange: number;
    dodgeWeight: number;
    fireProb: number;
    leadScale: number;
  }
> = {
  easy: { aimJitter: 0.24, reactionRange: 480, dodgeWeight: 0.45, fireProb: 0.72, leadScale: 0.45 },
  normal: { aimJitter: 0.11, reactionRange: 640, dodgeWeight: 0.85, fireProb: 0.88, leadScale: 0.75 },
  hard: { aimJitter: 0.045, reactionRange: 780, dodgeWeight: 1.25, fireProb: 0.96, leadScale: 0.95 },
  expert: { aimJitter: 0.014, reactionRange: 940, dodgeWeight: 1.6, fireProb: 1.0, leadScale: 1.05 },
};

export const BOT_NAMES = [
  'Liam', 'Maya', 'Noah', 'Chloe', 'Ethan', 'Zoe',
  'Caleb', 'Hannah', 'Lucas', 'Nora', 'Owen', 'Ruby',
  'Dylan', 'Tessa', 'Gavin', 'Leah', 'Mason', 'Claire',
  'Nate', 'Sienna', 'Cole', 'Aria', 'Jude', 'Kira',
  'Sam', 'Elena', 'Blake', 'Mila', 'Ryan', 'Jade',
];

export function classifyTankRole(cls: TankClassConfig): TankCombatRole {
  const id = cls.id;
  if (id === 'sniper' || id === 'assassin' || id === 'hunter' || id === 'ranger' || id === 'stalker' || id === 'streamliner') {
    return 'sniper';
  }
  if (id === 'destroyer' || id === 'hybrid' || id === 'annihilator' || id === 'skimmer') {
    return 'destroyer';
  }
  if (id === 'director' || id === 'overseer' || id === 'overlord' || id === 'manager' || id === 'necromancer' || id === 'factory' || id === 'battleship') {
    return 'drone';
  }
  if (id === 'tri_angle' || id === 'fighter' || id === 'booster') {
    return 'rusher';
  }
  if (cls.barrels.length >= 3) {
    return 'spammer';
  }
  return 'balanced';
}

function estimateThreatLevel(bot: TankEntity, enemy: TankEntity, dist: number, cls: TankClassConfig): number {
  const lvRatio = (enemy.level + 4) / Math.max(4, bot.level + 4);
  const hpRatio = enemy.hp / Math.max(1, enemy.maxHp);
  const role = classifyTankRole(cls);
  const classFactor =
    role === 'destroyer' || role === 'drone' ? 1.25 :
    role === 'rusher' && dist < 340 ? 1.3 :
    1.0;
  const distFactor = Math.max(0.25, 1 - dist / 950);
  return lvRatio * (0.55 + hpRatio * 0.45) * classFactor * distFactor;
}

export function updateBotAI(
  bot: TankEntity,
  mem: BotMemory,
  dt: number,
  arenaWidth: number,
  arenaHeight: number,
  tanks: TankEntity[],
  shapes: ShapeEntity[],
  bosses: BossEntity[],
  projectiles: ProjectileEntity[],
  customTanks: TankClassConfig[],
  friendlyFire: boolean,
): void {
  const personality: BotPersonality = bot.botPersonality ?? 'balanced';
  const difficulty: BotDifficulty = bot.botDifficulty ?? 'normal';
  const diff = DIFFICULTY_CONFIG[difficulty];
  const botCls = getTankClass(bot.classId, customTanks, bot.customConfig);
  const role = classifyTankRole(botCls);

  mem.wanderTimer -= dt;
  mem.strafeTimer -= dt;
  mem.upgradeCooldown -= dt;
  mem.burstWaitTimer = Math.max(0, mem.burstWaitTimer - dt);
  mem.droneSweepTimer -= dt;
  mem.repelTimer = Math.max(0, mem.repelTimer - dt);
  mem.cloakPauseTimer = Math.max(0, mem.cloakPauseTimer - dt);

  if (mem.wanderTimer <= 0) {
    mem.wanderTimer = 1.8 + Math.random() * 2.4;
    mem.wanderAngle += (Math.random() - 0.5) * 2.0;
  }
  if (mem.strafeTimer <= 0) {
    mem.strafeTimer = 1.1 + Math.random() * 1.9;
    mem.strafeDir = Math.random() < 0.5 ? -1 : 1;
  }
  if (mem.droneSweepTimer <= 0) {
    mem.droneSweepTimer = 2.6 + Math.random() * 1.6;
  }

  // Stat upgrading & tank evolution (dt-gated)
  if (mem.upgradeCooldown <= 0) {
    mem.upgradeCooldown = difficulty === 'easy' ? 1.4 : 0.42;
    if (bot.upgradePoints > 0) {
      const order = PERSONALITY_BUILD_ORDER[personality];
      for (const stat of order) {
        if (bot.stats[stat] < 7) {
          upgradeTankStat(bot, stat, botCls);
          break;
        }
      }
    }
    const evos = getAvailableEvolutions(bot, customTanks);
    if (evos.length > 0) {
      const prefs = PERSONALITY_EVOLUTION_PREF[personality];
      const preferred = evos.find((e) => prefs.includes(e.id)) ?? evos[Math.floor(Math.random() * evos.length)];
      evolveTankClass(bot, preferred.id, customTanks);
    }
  }

  // Base wander vector + arena margin safety
  let moveX = Math.cos(mem.wanderAngle) * 0.75;
  let moveY = Math.sin(mem.wanderAngle) * 0.75;
  const margin = 290;
  if (bot.x < margin) moveX += 1.6;
  if (bot.x > arenaWidth - margin) moveX -= 1.6;
  if (bot.y < margin) moveY += 1.6;
  if (bot.y > arenaHeight - margin) moveY -= 1.6;

  // 1. Ray-based projectile avoidance (look ahead up to 0.45s along incoming velocity)
  let dodgeX = 0;
  let dodgeY = 0;
  for (let i = 0; i < projectiles.length; i++) {
    const p = projectiles[i];
    if (!p.active || p.ownerId === bot.id) continue;
    if (!friendlyFire && p.teamId === bot.teamId) continue;

    const relX = bot.x - p.x;
    const relY = bot.y - p.y;
    const distSq = relX * relX + relY * relY;
    if (distSq > 340 * 340 || distSq < 1) continue;

    const vMagSq = p.vx * p.vx + p.vy * p.vy;
    if (vMagSq < 100) {
      // Slow trap or stationary hazard
      if (distSq < 120 * 120) {
        const d = Math.sqrt(distSq);
        dodgeX += (relX / d) * 1.4 * diff.dodgeWeight;
        dodgeY += (relY / d) * 1.4 * diff.dodgeWeight;
      }
      continue;
    }

    // Time of closest approach t* = (rel . v) / |v|^2
    const tStar = Math.max(0, Math.min(0.45, (relX * p.vx + relY * p.vy) / vMagSq));
    if (tStar <= 0.005) continue;

    const closestX = p.x + p.vx * tStar;
    const closestY = p.y + p.vy * tStar;
    const missDx = bot.x - closestX;
    const missDy = bot.y - closestY;
    const missDist = Math.hypot(missDx, missDy);
    const dangerRadius = bot.radius + p.radius + 36;

    if (missDist < dangerRadius) {
      const urgency = (1 - missDist / dangerRadius) * diff.dodgeWeight * (p.radius >= 16 ? 2.6 : 1.9);
      if (missDist > 0.5) {
        dodgeX += (missDx / missDist) * urgency;
        dodgeY += (missDy / missDist) * urgency;
      } else {
        const pLen = Math.sqrt(vMagSq);
        dodgeX += (-p.vy / pLen) * mem.strafeDir * urgency;
        dodgeY += (p.vx / pLen) * mem.strafeDir * urgency;
      }
    }
  }

  // 2. Avoid high-contact-damage shapes & pursuing crashers
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    if (
      s.kind !== 'alpha_pentagon' &&
      s.kind !== 'beta_pentagon' &&
      s.kind !== 'octagon' &&
      s.kind !== 'nonagon' &&
      s.kind !== 'decagon' &&
      s.kind !== 'hendecagon' &&
      s.kind !== 'dodecagon' &&
      s.kind !== 'tridecagon' &&
      s.kind !== 'heptagon' &&
      s.kind !== 'crasher' &&
      s.kind !== 'sentry_crasher'
    ) {
      continue;
    }
    const dx = bot.x - s.x;
    const dy = bot.y - s.y;
    const safeDist = s.radius + bot.radius + (s.kind === 'sentry_crasher' ? 110 : 85);
    const distSq = dx * dx + dy * dy;
    if (distSq < safeDist * safeDist && distSq > 0.1) {
      const dist = Math.sqrt(distSq);
      dodgeX += (dx / dist) * 1.9;
      dodgeY += (dy / dist) * 1.9;
    }
  }

  // 3. Team awareness & enemy threat/opportunity scoring
  let nearbyAllies = 0;
  let allyCenterX = 0;
  let allyCenterY = 0;
  let nearbyEnemies = 0;
  let primaryThreat: TankEntity | null = null;
  let highestThreatScore = 0;
  let bestTargetEnemy: TankEntity | null = null;
  let bestTargetScore = -Infinity;
  let bestTargetDist = diff.reactionRange;

  const myHpRatio = bot.hp / Math.max(1, bot.maxHp);

  for (let i = 0; i < tanks.length; i++) {
    const other = tanks[i];
    if (other.id === bot.id || other.hp <= 0) continue;
    const d = Math.hypot(other.x - bot.x, other.y - bot.y);

    if (!friendlyFire && other.teamId === bot.teamId) {
      if (d < 600) {
        nearbyAllies++;
        allyCenterX += other.x;
        allyCenterY += other.y;
      }
      continue;
    }

    if (other.opacity < 0.25) continue;
    if (d > diff.reactionRange) continue;

    nearbyEnemies++;
    const otherCls = getTankClass(other.classId, customTanks, other.customConfig);
    const threat = estimateThreatLevel(bot, other, d, otherCls);
    if (threat > highestThreatScore) {
      highestThreatScore = threat;
      primaryThreat = other;
    }

    // Target opportunity score: favor low HP targets, closer targets, and manageable levels
    const otherHpRatio = other.hp / Math.max(1, other.maxHp);
    const finishBonus = (1 - otherHpRatio) * 1.4;
    const levelEdge = Math.max(-0.5, Math.min(0.6, (bot.level - other.level) * 0.04));
    const oppScore = finishBonus + levelEdge + (1 - d / diff.reactionRange) * 0.9 - threat * 0.25;
    if (oppScore > bestTargetScore) {
      bestTargetScore = oppScore;
      bestTargetEnemy = other;
      bestTargetDist = d;
    }
  }

  // 4. Evaluate boss presence
  let bestBoss: BossEntity | null = null;
  let bestBossDist = diff.reactionRange * 0.95;
  for (let i = 0; i < bosses.length; i++) {
    const boss = bosses[i];
    if (boss.hp <= 0) continue;
    const dist = Math.hypot(boss.x - bot.x, boss.y - bot.y);
    if (dist < bestBossDist) {
      bestBossDist = dist;
      bestBoss = boss;
    }
  }

  // 5. Smart shape farming (pick high XP/HP efficiency shapes matched to bot level)
  let bestShape: ShapeEntity | null = null;
  let bestShapeScore = -Infinity;
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    const dist = Math.hypot(s.x - bot.x, s.y - bot.y);
    if (dist > 680) continue;
    if (
      bot.level < 12 &&
      (s.kind === 'alpha_pentagon' ||
        s.kind === 'octagon' ||
        s.kind === 'nonagon' ||
        s.kind === 'decagon' ||
        s.kind === 'hendecagon' ||
        s.kind === 'dodecagon' ||
        s.kind === 'tridecagon' ||
        s.kind === 'heptagon')
    ) {
      continue; // Don't waste 30s chipping an Alpha Pentagon at level 3
    }
    const efficiency = s.xpValue / Math.max(6, Math.sqrt(s.hp));
    const rareBonus =
      s.kind === 'shiny_pentagon' || s.kind === 'green_gem' ? 180 :
      s.kind === 'shiny_triangle' || s.kind === 'shiny_square' ? 110 : 0;
    const score = efficiency * 6 + rareBonus - dist * 0.22;
    if (score > bestShapeScore) {
      bestShapeScore = score;
      bestShape = s;
    }
  }

  // Count own active drones if drone-class
  let activeDrones = 0;
  if (role === 'drone') {
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      if (p.active && p.ownerId === bot.id && (p.type === 'drone' || p.type === 'minion')) {
        activeDrones++;
      }
    }
  }

  // Decide tactical state: Retreat vs Engage vs Farm
  const retreatHpThreshold =
    personality === 'passive' ? 0.65 :
    personality === 'defensive' ? 0.52 :
    role === 'sniper' ? 0.42 :
    personality === 'aggressive' || role === 'rusher' ? 0.24 : 0.34;

  const outnumbered = nearbyEnemies >= nearbyAllies + 2;
  const overlyDangerous =
    primaryThreat !== null &&
    (highestThreatScore > 1.35 || (primaryThreat.level >= bot.level + 10 && myHpRatio < 0.75) || outnumbered);

  const shouldRetreat =
    (primaryThreat !== null && myHpRatio < retreatHpThreshold) ||
    (overlyDangerous && personality !== 'aggressive');

  let aimX = bot.x + Math.cos(bot.angle) * 240;
  let aimY = bot.y + Math.sin(bot.angle) * 240;
  let shouldFire = false;
  let shouldAltFire = false;

  // Estimate bot's main projectile speed for accurate intercept prediction
  const leadBarrel = botCls.barrels[0];
  const estProjSpeed = (leadBarrel?.bulletSpeed ?? 520) * 0.88 * (1 + bot.stats.bulletSpeed * 0.11);

  if (shouldRetreat && primaryThreat) {
    // Smart retreat: kite away from strongest threat while weaving and suppressing
    const threatDist = Math.max(1, Math.hypot(primaryThreat.x - bot.x, primaryThreat.y - bot.y));
    const awayX = (bot.x - primaryThreat.x) / threatDist;
    const awayY = (bot.y - primaryThreat.y) / threatDist;
    const perpX = -awayY * mem.strafeDir * 0.45;
    const perpY = awayX * mem.strafeDir * 0.45;

    moveX = awayX * 1.45 + perpX;
    moveY = awayY * 1.45 + perpY;

    // Head toward nearby allies if in team mode
    if (nearbyAllies > 0) {
      const ax = allyCenterX / nearbyAllies - bot.x;
      const ay = allyCenterY / nearbyAllies - bot.y;
      const ad = Math.hypot(ax, ay) || 1;
      moveX += (ax / ad) * 0.55;
      moveY += (ay / ad) * 0.55;
    }

    if (role === 'rusher') {
      // Tri-Angle/Booster aims opposite to escape direction to boost away faster!
      aimX = bot.x - moveX * 280;
      aimY = bot.y - moveY * 280;
      shouldFire = true;
    } else if (role === 'drone') {
      // Keep drones guarding between bot and threat
      aimX = (bot.x + primaryThreat.x) * 0.5;
      aimY = (bot.y + primaryThreat.y) * 0.5;
      shouldFire = true;
      shouldAltFire = threatDist < 220;
    } else {
      // Suppress pursuer with lead shot
      const leadT = Math.min(0.65, threatDist / Math.max(200, estProjSpeed)) * diff.leadScale;
      aimX = primaryThreat.x + primaryThreat.vx * leadT;
      aimY = primaryThreat.y + primaryThreat.vy * leadT;
      shouldFire = Math.random() < diff.fireProb;
    }
  } else if (bestTargetEnemy && !(personality === 'passive' && myHpRatio < 0.7)) {
    const dist = Math.max(1, bestTargetDist);
    const leadT = Math.min(0.75, dist / Math.max(220, estProjSpeed)) * diff.leadScale;
    const predX = bestTargetEnemy.x + bestTargetEnemy.vx * leadT;
    const predY = bestTargetEnemy.y + bestTargetEnemy.vy * leadT;
    const jitter = (Math.random() - 0.5) * diff.aimJitter;
    const aimAngle = Math.atan2(predY - bot.y, predX - bot.x) + jitter;

    const nx = (bestTargetEnemy.x - bot.x) / dist;
    const ny = (bestTargetEnemy.y - bot.y) / dist;
    const perpX = -ny * mem.strafeDir;
    const perpY = nx * mem.strafeDir;

    // Tank-class-specific engagement tactics
    if (role === 'sniper') {
      const desired = 510;
      if (dist > desired + 50) {
        moveX = nx * 0.75 + perpX * 0.55;
        moveY = ny * 0.75 + perpY * 0.55;
      } else if (dist < desired - 60) {
        moveX = -nx * 1.05 + perpX * 0.65;
        moveY = -ny * 1.05 + perpY * 0.65;
      } else {
        moveX = perpX;
        moveY = perpY;
      }
      aimX = bot.x + Math.cos(aimAngle) * 380;
      aimY = bot.y + Math.sin(aimAngle) * 380;
      shouldFire = Math.random() < diff.fireProb;
    } else if (role === 'destroyer') {
      const desired = 310;
      moveX = dist > desired + 45 ? nx * 0.9 + perpX * 0.45 : dist < desired - 55 ? -nx * 0.85 + perpX * 0.7 : perpX;
      moveY = dist > desired + 45 ? ny * 0.9 + perpY * 0.45 : dist < desired - 55 ? -ny * 0.85 + perpY * 0.7 : perpY;
      aimX = bot.x + Math.cos(aimAngle) * 350;
      aimY = bot.y + Math.sin(aimAngle) * 350;
      // Wait for clean alignment before firing big Destroyer shells
      let angleDiff = Math.abs(aimAngle - bot.angle);
      while (angleDiff > Math.PI) angleDiff = Math.abs(angleDiff - Math.PI * 2);
      shouldFire = angleDiff < 0.28 && Math.random() < diff.fireProb;
    } else if (role === 'drone') {
      const desired = 390;
      moveX = dist > desired + 50 ? nx * 0.7 + perpX * 0.6 : dist < desired - 60 ? -nx * 1.0 + perpX * 0.6 : perpX;
      moveY = dist > desired + 50 ? ny * 0.7 + perpY * 0.6 : dist < desired - 60 ? -ny * 1.0 + perpY * 0.6 : perpY;
      if (activeDrones >= 4 || mem.droneSweepTimer < 1.5) {
        // Send drones directly onto predicted enemy intercept
        aimX = predX;
        aimY = predY;
        shouldFire = true;
      } else {
        // Recall/orbit briefly to gather drones before pushing
        aimX = bot.x + Math.cos(aimAngle) * 260;
        aimY = bot.y + Math.sin(aimAngle) * 260;
        shouldFire = false;
      }
      if (dist < 160 && activeDrones < 2) {
        shouldAltFire = true;
      }
    } else if (role === 'rusher') {
      // Flank / chase vulnerable targets closely using rear thrusters
      const enemyWeak = bestTargetEnemy.hp / Math.max(1, bestTargetEnemy.maxHp) < 0.45 || bestTargetEnemy.level <= bot.level;
      if (enemyWeak && dist > 140) {
        // Turn slightly sideways/forward while firing rear thrusters for surge!
        moveX = nx * 1.2 + perpX * 0.35;
        moveY = ny * 1.2 + perpY * 0.35;
      } else {
        moveX = perpX * 1.1 + (dist > 260 ? nx * 0.6 : -nx * 0.4);
        moveY = perpY * 1.1 + (dist > 260 ? ny * 0.6 : -ny * 0.4);
      }
      aimX = bot.x + Math.cos(aimAngle) * 320;
      aimY = bot.y + Math.sin(aimAngle) * 320;
      shouldFire = true;
    } else {
      // Bullet spammers & balanced brawlers
      const desired = personality === 'aggressive' ? 240 : 320;
      moveX = dist > desired + 45 ? nx * 0.85 + perpX * 0.55 : dist < desired - 45 ? -nx * 0.85 + perpX * 0.65 : perpX;
      moveY = dist > desired + 45 ? ny * 0.85 + perpY * 0.55 : dist < desired - 45 ? -ny * 0.85 + perpY * 0.65 : perpY;
      aimX = bot.x + Math.cos(aimAngle) * 330;
      aimY = bot.y + Math.sin(aimAngle) * 330;
      shouldFire = Math.random() < diff.fireProb;
    }
  } else if (bestBoss && myHpRatio > 0.55 && bot.level >= 18) {
    const angleTo = Math.atan2(bestBoss.y - bot.y, bestBoss.x - bot.x);
    aimX = bot.x + Math.cos(angleTo) * 340;
    aimY = bot.y + Math.sin(angleTo) * 340;
    shouldFire = true;
    const nx = (bestBoss.x - bot.x) / Math.max(1, bestBossDist);
    const ny = (bestBoss.y - bot.y) / Math.max(1, bestBossDist);
    if (bestBossDist < 380) {
      moveX = -nx + -ny * mem.strafeDir * 0.7;
      moveY = -ny + nx * mem.strafeDir * 0.7;
    } else {
      moveX = nx * 0.65 + -ny * mem.strafeDir * 0.6;
      moveY = ny * 0.65 + nx * mem.strafeDir * 0.6;
    }
  } else if (bestShape) {
    const dist = Math.hypot(bestShape.x - bot.x, bestShape.y - bot.y);
    const aimAngle =
      Math.atan2(bestShape.y + bestShape.vy * 0.15 - bot.y, bestShape.x + bestShape.vx * 0.15 - bot.x) +
      (Math.random() - 0.5) * diff.aimJitter * 0.6;
    aimX = role === 'drone' ? bestShape.x : bot.x + Math.cos(aimAngle) * 280;
    aimY = role === 'drone' ? bestShape.y : bot.y + Math.sin(aimAngle) * 280;
    shouldFire = true;

    const idealFarmDist = role === 'sniper' ? 320 : 200;
    const nx = (bestShape.x - bot.x) / Math.max(1, dist);
    const ny = (bestShape.y - bot.y) / Math.max(1, dist);
    if (dist > idealFarmDist + 40) {
      moveX = nx * 0.9 - ny * mem.strafeDir * 0.25;
      moveY = ny * 0.9 + nx * mem.strafeDir * 0.25;
    } else if (dist < idealFarmDist - 55) {
      moveX = -nx * 0.85 - ny * mem.strafeDir * 0.4;
      moveY = -ny * 0.85 + nx * mem.strafeDir * 0.4;
    } else {
      moveX = -ny * mem.strafeDir * 0.7;
      moveY = nx * mem.strafeDir * 0.7;
    }
  } else if (botCls.stealthFactor > 0 && myHpRatio > 0.75 && Math.random() < 0.01) {
    // Stealth tanks (Stalker/Manager) occasionally hold position to cloak
    mem.cloakPauseTimer = 2.5;
  }

  if (mem.cloakPauseTimer > 0 && !bestTargetEnemy && dodgeX === 0 && dodgeY === 0) {
    moveX = 0;
    moveY = 0;
    shouldFire = false;
  }

  moveX += dodgeX;
  moveY += dodgeY;
  const len = Math.hypot(moveX, moveY);
  if (len > 0.01) {
    bot.moveX = moveX / len;
    bot.moveY = moveY / len;
  } else {
    bot.moveX = 0;
    bot.moveY = 0;
  }

  bot.aimWorldX = aimX;
  bot.aimWorldY = aimY;
  bot.firing = shouldFire;
  bot.altFiring = shouldAltFire;
}
