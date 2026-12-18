import type { BossEntity, BossType } from '../types/game.ts';

export interface BossSpec {
  type: BossType;
  name: string;
  radius: number;
  hp: number;
  damage: number;
  xpReward: number;
  scoreReward: number;
  color: string;
  speed: number;
  turretCount: number;
}

export const BOSS_SPECS: Record<BossType, BossSpec> = {
  guardian: {
    type: 'guardian',
    name: 'Guardian Sentinel',
    radius: 64,
    hp: 3600,
    damage: 45,
    xpReward: 9500,
    scoreReward: 12000,
    color: '#f43f5e',
    speed: 95,
    turretCount: 3,
  },
  summoner: {
    type: 'summoner',
    name: 'Amber Summoner',
    radius: 68,
    hp: 3900,
    damage: 42,
    xpReward: 10500,
    scoreReward: 13500,
    color: '#f59e0b',
    speed: 85,
    turretCount: 4,
  },
  destroyer_boss: {
    type: 'destroyer_boss',
    name: 'Iron Destroyer',
    radius: 66,
    hp: 4200,
    damage: 55,
    xpReward: 11500,
    scoreReward: 15000,
    color: '#ef4444',
    speed: 105,
    turretCount: 2,
  },
  overlord_king: {
    type: 'overlord_king',
    name: 'Overlord King',
    radius: 72,
    hp: 4600,
    damage: 48,
    xpReward: 13000,
    scoreReward: 17000,
    color: '#a855f7',
    speed: 92,
    turretCount: 4,
  },
  fortress: {
    type: 'fortress',
    name: 'Bastion Fortress',
    radius: 78,
    hp: 5400,
    damage: 52,
    xpReward: 14500,
    scoreReward: 19000,
    color: '#06b6d4',
    speed: 62,
    turretCount: 6,
  },
  colossus: {
    type: 'colossus',
    name: 'Apex Colossus',
    radius: 88,
    hp: 6800,
    damage: 65,
    xpReward: 18000,
    scoreReward: 25000,
    color: '#eab308',
    speed: 75,
    turretCount: 8,
  },
};

export const ALL_BOSS_TYPES: BossType[] = [
  'guardian',
  'summoner',
  'destroyer_boss',
  'overlord_king',
  'fortress',
  'colossus',
];

export function createBossEntity(
  id: string,
  type: BossType,
  x: number,
  y: number,
): BossEntity {
  const spec = BOSS_SPECS[type];
  return {
    id,
    type,
    name: spec.name,
    x,
    y,
    vx: 0,
    vy: 0,
    angle: 0,
    radius: spec.radius,
    hp: spec.hp,
    maxHp: spec.hp,
    damage: spec.damage,
    xpReward: spec.xpReward,
    scoreReward: spec.scoreReward,
    color: spec.color,
    phase: 1,
    attackTimer: 1.5,
    telegraphTimer: 0,
    telegraphType: '',
    hitFlash: 0,
    turretAngles: Array.from({ length: spec.turretCount }, (_, i) => (i * Math.PI * 2) / spec.turretCount),
  };
}
