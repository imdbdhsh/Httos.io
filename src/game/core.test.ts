import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_SHAPE_KINDS, DEFAULT_STOCK_PACK_ID, SHAPE_SPECS } from './constants.ts';
import { mergeSaveWithDefaults } from '../storage/saveSystem.ts';
import {
  SpatialHash,
  checkCircleCollision,
  clampToArena,
  darkenHexColor,
  normalizeAngle,
} from './physics.ts';
import {
  applyXpAndLevelUp,
  computeBulletStats,
  computeMaxHp,
  computeMoveSpeed,
  computeReloadTime,
  createDefaultStats,
  evolveTankClass,
  getAvailableEvolutions,
  upgradeTankStat,
  xpRequiredForLevel,
} from './progression.ts';
import {
  ALL_TANK_LIST,
  TANK_CLASSES,
  getEvolutionPreviewList,
  getStartingTankOptions,
  isClassInStartingTree,
  validateAndSanitizeTankConfig,
} from './tanks.ts';
import type { TankEntity } from '../types/game.ts';

function makeDummyTank(level = 1): TankEntity {
  const cls = TANK_CLASSES.tank;
  return {
    id: 't1',
    name: 'Tester',
    isPlayer: true,
    isBot: false,
    teamId: 'ffa-1',
    teamColor: 'blue',
    classId: 'tank',
    x: 500,
    y: 500,
    vx: 0,
    vy: 0,
    angle: 0,
    radius: cls.bodySize,
    hp: 50,
    maxHp: 50,
    xp: 0,
    level,
    score: 0,
    kills: 0,
    deaths: 0,
    upgradePoints: 0,
    stats: createDefaultStats(),
    barrelTimers: [0],
    barrelBurstLeft: [0],
    barrelBurstTimer: [0],
    autoTurretAngles: [0],
    hitFlash: 0,
    opacity: 1,
    idleTime: 0,
    invincibleTimer: 0,
    autoFire: false,
    autoSpin: false,
    firing: false,
    altFiring: false,
    aimWorldX: 600,
    aimWorldY: 500,
    moveX: 0,
    moveY: 0,
    spawnTime: 0,
  };
}

test('All 35 requested tank classes (including Team Healer tree) exist and have barrels', () => {
  assert.equal(ALL_TANK_LIST.length, 35);
  const required = [
    'tank', 'twin', 'triple_shot', 'triple_twin', 'twin_flank',
    'penta_shot', 'spread_shot', 'octo_tank', 'sniper', 'assassin',
    'hunter', 'ranger', 'stalker', 'overseer', 'overlord',
    'manager', 'necromancer', 'factory', 'director', 'gunner',
    'streamliner', 'sprayer', 'destroyer', 'hybrid', 'annihilator',
    'skimmer', 'fighter', 'booster', 'tri_angle', 'battleship',
    'medic', 'field_surgeon', 'combat_medic', 'vitalizer', 'lifeweaver',
  ];
  for (const id of required) {
    assert.ok(TANK_CLASSES[id], `Missing tank class: ${id}`);
    assert.ok(TANK_CLASSES[id].barrels.length > 0, `Tank ${id} has no barrels`);
  }
});

test('SpatialHash finds overlapping entities and ignores distant ones', () => {
  const hash = new SpatialHash<{ id: string; x: number; y: number; radius: number }>(120);
  hash.insert({ id: 'near', x: 110, y: 110, radius: 20 });
  hash.insert({ id: 'far', x: 900, y: 900, radius: 20 });
  const hits = hash.query(100, 100, 30);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, 'near');
});

test('Circle collision and arena clamping behave accurately', () => {
  const c1 = checkCircleCollision(0, 0, 20, 30, 0, 20);
  assert.equal(c1.colliding, true);
  assert.equal(c1.overlap, 10);
  assert.equal(c1.nx, 1);

  const ent = { x: -10, y: 500, vx: -100, vy: 0, radius: 24 };
  const hit = clampToArena(ent, 1000, 1000, 0.5);
  assert.equal(hit, true);
  assert.equal(ent.x, 24);
  assert.equal(ent.vx, 50);

  assert.ok(Math.abs(normalizeAngle(Math.PI * 3) - Math.PI) < 0.001);
});

test('XP leveling, stat upgrades, and tank evolution path work end to end', () => {
  const tank = makeDummyTank(1);
  const res = applyXpAndLevelUp(tank, xpRequiredForLevel(15), TANK_CLASSES.tank);
  assert.equal(res.leveledUp, true);
  assert.equal(tank.level, 15);
  assert.ok(tank.upgradePoints >= 14);

  const upgraded = upgradeTankStat(tank, 'bulletDamage', TANK_CLASSES.tank);
  assert.equal(upgraded, true);
  assert.equal(tank.stats.bulletDamage, 1);

  const evos = getAvailableEvolutions(tank);
  assert.ok(evos.some((e) => e.id === 'twin'));
  assert.ok(evos.some((e) => e.id === 'sniper'));

  const evolved = evolveTankClass(tank, 'twin');
  assert.equal(evolved, true);
  assert.equal(tank.classId, 'twin');
  assert.equal(tank.barrelTimers.length, 2);
});

test('Custom tank validator rejects invalid inputs and sanitizes valid blueprints', () => {
  const bad = validateAndSanitizeTankConfig({ name: '', barrels: [] });
  assert.equal(bad.valid, false);

  const good = validateAndSanitizeTankConfig({
    name: 'Hyperion',
    bodyShape: 'hexagon',
    bodySize: 28,
    barrels: [
      { angleOffset: 0, length: 50, width: 20, projectileType: 'rocket', damageMultiplier: 2 },
    ],
  });
  assert.equal(good.valid, true);
  assert.equal(good.config?.name, 'Hyperion');
  assert.equal(good.config?.barrels[0].projectileType, 'rocket');
});

test('All 15 arena shapes exist and darkenHexColor produces darker matching outlines', () => {
  assert.equal(ALL_SHAPE_KINDS.length, 15);
  const newShapes = [
    'egg', 'hexagon', 'heptagon', 'octagon',
    'shiny_square', 'shiny_triangle', 'shiny_pentagon', 'sentry_crasher',
  ] as const;
  for (const kind of newShapes) {
    assert.ok(SHAPE_SPECS[kind], `Missing new shape: ${kind}`);
    assert.ok(SHAPE_SPECS[kind].hp > 0);
    assert.ok(SHAPE_SPECS[kind].xp > 0);
  }

  const squareOutline = darkenHexColor(SHAPE_SPECS.square.color, 0.22);
  assert.match(squareOutline, /^#[0-9a-f]{6}$/i);
  assert.notEqual(squareOutline.toLowerCase(), SHAPE_SPECS.square.color.toLowerCase());
});

test('Stat upgrades immediately change live health, speed, bullet stats, and reload', () => {
  const tank = makeDummyTank(10);
  tank.upgradePoints = 10;
  const cls = TANK_CLASSES.tank;
  const barrel = cls.barrels[0];

  const baseHp = tank.maxHp;
  const baseSpeed = computeMoveSpeed(tank.level, tank.stats, cls);
  const baseBullet = computeBulletStats(barrel, tank.stats);
  const baseReload = computeReloadTime(barrel, tank.stats);

  upgradeTankStat(tank, 'maxHealth', cls);
  upgradeTankStat(tank, 'movementSpeed', cls);
  upgradeTankStat(tank, 'bulletDamage', cls);
  upgradeTankStat(tank, 'bulletSpeed', cls);
  upgradeTankStat(tank, 'bulletPenetration', cls);
  upgradeTankStat(tank, 'reload', cls);

  assert.ok(computeMaxHp(tank.level, tank.stats, cls) > baseHp);
  assert.ok(tank.maxHp > baseHp);
  assert.ok(computeMoveSpeed(tank.level, tank.stats, cls) > baseSpeed);
  const upgradedBullet = computeBulletStats(barrel, tank.stats);
  assert.ok(upgradedBullet.damage > baseBullet.damage);
  assert.ok(upgradedBullet.speed > baseBullet.speed);
  assert.ok(upgradedBullet.penetration > baseBullet.penetration);
  assert.ok(computeReloadTime(barrel, tank.stats) < baseReload);
});

test('Validator preserves new barrel shapes and bullet customization fields', () => {
  const res = validateAndSanitizeTankConfig({
    name: 'Prism Rail',
    barrels: [
      {
        shape: 'twin_rail',
        bulletShape: 'diamond',
        bulletColor: '#ec4899',
        bulletTrail: true,
        bulletKnockback: 2.2,
        bulletSpin: 6,
        weaponBehavior: 'stealth_shot',
      },
      {
        shape: 'gatling',
        bulletShape: 'star',
        bulletSpin: -10,
      },
    ],
  });
  assert.equal(res.valid, true);
  assert.equal(res.config?.barrels[0].shape, 'twin_rail');
  assert.equal(res.config?.barrels[0].bulletShape, 'diamond');
  assert.equal(res.config?.barrels[0].bulletColor, '#ec4899');
  assert.equal(res.config?.barrels[0].bulletTrail, true);
  assert.equal(res.config?.barrels[0].bulletKnockback, 2.2);
  assert.equal(res.config?.barrels[0].bulletSpin, 6);
  assert.equal(res.config?.barrels[0].weaponBehavior, 'stealth_shot');
  assert.equal(res.config?.barrels[1].shape, 'gatling');
  assert.equal(res.config?.barrels[1].bulletShape, 'star');
});

test('evolveTankClass preserves full HP when godMode or infiniteHp is enabled', () => {
  const tank = makeDummyTank(45);
  tank.godMode = true;
  tank.hp = 10;
  assert.equal(evolveTankClass(tank, 'destroyer', [], true), true);
  assert.equal(tank.hp, tank.maxHp);

  tank.godMode = false;
  tank.infiniteHp = true;
  tank.hp = 5;
  assert.equal(evolveTankClass(tank, 'annihilator', [], true), true);
  assert.equal(tank.hp, tank.maxHp);
});

test('Starting tank selection helpers include Medic and lock evolutions to the chosen tree', () => {
  const starters = getStartingTankOptions();
  const starterIds = starters.map((s) => s.id);
  assert.ok(starterIds.includes('twin'));
  assert.ok(starterIds.includes('sniper'));
  assert.ok(starterIds.includes('director'));
  assert.ok(starterIds.includes('tri_angle'));
  assert.ok(starterIds.includes('medic'));

  assert.equal(isClassInStartingTree('medic', 'field_surgeon'), true);
  assert.equal(isClassInStartingTree('medic', 'combat_medic'), true);
  assert.equal(isClassInStartingTree('medic', 'vitalizer'), true);
  assert.equal(isClassInStartingTree('medic', 'lifeweaver'), true);
  assert.equal(isClassInStartingTree('medic', 'overlord'), false);

  const medicPreview = getEvolutionPreviewList('medic').map((t) => t.id);
  assert.ok(medicPreview.includes('combat_medic'));
  assert.ok(medicPreview.includes('lifeweaver'));
});

test('Custom tank validator preserves all 12 expanded stats, healing bullets, and abilities', () => {
  const res = validateAndSanitizeTankConfig({
    name: 'Support Nova',
    healthMultiplier: 1.4,
    bodyDamageMultiplier: 1.2,
    speedMultiplier: 1.15,
    reloadMultiplier: 1.3,
    bulletDamageMultiplier: 0.9,
    bulletSpeedMultiplier: 1.25,
    bulletPenetrationMultiplier: 1.5,
    bulletSizeMultiplier: 1.35,
    droneCountBonus: 3,
    droneSpeedMultiplier: 1.4,
    healingPowerMultiplier: 2.0,
    regenMultiplier: 1.8,
    barrels: [{ isHealing: true, bulletSize: 12 }],
    abilities: [
      { type: 'explosion', enabled: true, activation: 'active', cooldown: 5, duration: 0.5, radius: 180, strength: 60, color: '#3b82f6' },
      { type: 'poison', enabled: true, activation: 'on_hit', cooldown: 4, duration: 3, radius: 150, strength: 12, color: '#84cc16' },
    ],
  });
  assert.equal(res.valid, true);
  assert.equal(res.config?.healingPowerMultiplier, 2.0);
  assert.equal(res.config?.droneCountBonus, 3);
  assert.equal(res.config?.droneSpeedMultiplier, 1.4);
  assert.equal(res.config?.bulletSizeMultiplier, 1.35);
  assert.equal(res.config?.barrels[0].isHealing, true);
  assert.equal(res.config?.abilities?.length, 2);
  assert.equal(res.config?.abilities?.[0].color, '#3b82f6');
});

test('Level scaling significantly increases tank Max HP and GraphicsSettings migrate safely', () => {
  const stats = createDefaultStats();
  const baseCls = TANK_CLASSES.tank;
  const hpLv1 = computeMaxHp(1, stats, baseCls);
  const hpLv45 = computeMaxHp(45, stats, baseCls);
  const hpLv120 = computeMaxHp(120, stats, baseCls);

  assert.equal(hpLv1, 50);
  assert.equal(hpLv45, 490);
  assert.equal(hpLv120, 1240);
  assert.ok(hpLv45 > hpLv1 * 8);
  assert.equal(DEFAULT_STOCK_PACK_ID, 'pack_stock_defaults');

  const migrated = mergeSaveWithDefaults({
    graphics: {
      fpsLimit: 90,
      lowDetailMode: true,
      customResolutionEnabled: true,
      customResolutionWidth: 960,
      customResolutionHeight: 540,
    },
  });
  assert.equal(migrated.graphics.fpsLimit, 90);
  assert.equal(migrated.graphics.lowDetailMode, true);
  assert.equal(migrated.graphics.customResolutionEnabled, true);
  assert.equal(migrated.graphics.customResolutionWidth, 960);
  assert.equal(migrated.graphics.customResolutionHeight, 540);

  const clamped = mergeSaveWithDefaults({
    graphics: {
      fpsLimit: 999,
      customResolutionWidth: 50,
      customResolutionHeight: 99999,
    },
  });
  assert.equal(clamped.graphics.fpsLimit, 0);
  assert.equal(clamped.graphics.customResolutionWidth, 320);
  assert.equal(clamped.graphics.customResolutionHeight, 2160);
});

