import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_CONFIGURED_LEVEL_LIMIT,
  HARD_MAX_PLAYER_LEVEL,
  SHAPE_SPECS,
} from './constants.ts';
import { GameEngine } from './engine.ts';
import {
  applyXpAndLevelUp,
  computeBodyDamage,
  computeBulletStats,
  computeEntityScaleForLevel,
  computeLevelDamageScale,
  setTankLevelDirectly,
  upgradePointsEarnedForLevel,
  xpRequiredForLevel,
} from './progression.ts';
import {
  applyShapePlayerKillReward,
  claimShapeAccumulatedRewards,
  computeShapeEffectiveRegenRate,
  ensureShapeBaseStats,
  recomputeShapeStatsFromLevel,
  SHAPE_HP_BONUS_PER_LEVEL,
  SHAPE_PLAYER_KILL_REWARD_RATIO,
  SHAPE_REGEN_BONUS_PER_LEVEL,
  SUPER_RARE_SHAPE_KINDS,
  validateAndSanitizeCustomShape,
} from './shapes.ts';
import { getTankClass } from './tanks.ts';
import { mergeSaveWithDefaults } from '../storage/saveSystem.ts';
import type { ArenaConfig, ShapeKind } from '../types/game.ts';

function createTestConfig(overrides: Partial<ArenaConfig> = {}): ArenaConfig {
  return {
    mode: 'sandbox',
    width: 3000,
    height: 3000,
    xpMultiplier: 1,
    shapeDensity: 0,
    botCount: 0,
    botDifficulty: 'normal',
    bossEnabled: false,
    friendlyFire: false,
    allowCustomTanks: true,
    allowAdminMode: true,
    noCheats: false,
    teamColors: ['blue', 'red'],
    obstaclesEnabled: false,
    mapTheme: 'classic',
    levelCap: DEFAULT_CONFIGURED_LEVEL_LIMIT,
    configuredLevelLimit: DEFAULT_CONFIGURED_LEVEL_LIMIT,
    effectiveLevelLimit: DEFAULT_CONFIGURED_LEVEL_LIMIT,
    levelCapEnabled: true,
    instantMaxLevel: false,
    infiniteLevels: false,
    ...overrides,
  };
}

test('Infinite Levels allows progression far past HARD_MAX_PLAYER_LEVEL without extra manual upgrade points', () => {
  const engine = new GameEngine(createTestConfig({ infiniteLevels: true }));
  const tank = engine.spawnPlayer('Tester', 'tank', 'blue');
  const cls = getTankClass(tank.classId, engine.customTanks, tank.customConfig);
  const maxAllowedPoints = upgradePointsEarnedForLevel(DEFAULT_CONFIGURED_LEVEL_LIMIT);

  // Jump straight to Lv 500
  setTankLevelDirectly(tank, 500, cls, DEFAULT_CONFIGURED_LEVEL_LIMIT, true);
  assert.equal(tank.level, 500, 'Player should reach Lv 500 when infiniteLevels is true');
  assert.equal(tank.upgradePoints, maxAllowedPoints, 'Manual upgrade points must stay strictly capped at effectiveLevelLimit');
  assert.ok(tank.xp >= xpRequiredForLevel(500) && Number.isFinite(tank.xp), 'XP must be finite and valid');

  // Award more XP to cross Lv 501
  const nextReq = xpRequiredForLevel(501);
  const leveled = applyXpAndLevelUp(
    tank,
    nextReq - tank.xp + 10,
    cls,
    DEFAULT_CONFIGURED_LEVEL_LIMIT,
    true,
  );
  assert.equal(leveled.leveledUp, true, 'Player should continue leveling up past Lv 500');
  assert.equal(tank.level, 501);
  assert.equal(tank.upgradePoints, maxAllowedPoints, 'Extra levels past cap must grant 0 manual upgrade points');

  // Jump to Lv 1000 fast-path
  setTankLevelDirectly(tank, 1000, cls, DEFAULT_CONFIGURED_LEVEL_LIMIT, true);
  assert.equal(tank.level, 1000);
  assert.equal(tank.upgradePoints, maxAllowedPoints);

  // Automatic size and damage scaling grow with level when infiniteLevels is enabled
  const baseRadius = tank.radius;
  setTankLevelDirectly(tank, 50, cls, DEFAULT_CONFIGURED_LEVEL_LIMIT, true);
  assert.ok(baseRadius > tank.radius, 'Higher level tanks must have larger radius');
  assert.ok(computeEntityScaleForLevel(500, true) > computeEntityScaleForLevel(45, true));
  assert.ok(computeLevelDamageScale(500, true) > computeLevelDamageScale(45, true));
  assert.ok(computeBodyDamage(tank.stats, cls, 500, true) > computeBodyDamage(tank.stats, cls, 45, true));
  const b500 = computeBulletStats(cls.barrels[0], tank.stats, cls, 500, true);
  const b45 = computeBulletStats(cls.barrels[0], tank.stats, cls, 45, true);
  assert.ok(b500.damage > b45.damage, 'Bullet damage must scale automatically with infinite level');

  // When infiniteLevels is disabled, cap and normal damage scaling are preserved
  const normalEngine = new GameEngine(createTestConfig({ infiniteLevels: false }));
  const normalTank = normalEngine.spawnPlayer('Normal', 'tank', 'blue');
  setTankLevelDirectly(normalTank, HARD_MAX_PLAYER_LEVEL + 50, cls, DEFAULT_CONFIGURED_LEVEL_LIMIT, false);
  assert.equal(normalTank.level, DEFAULT_CONFIGURED_LEVEL_LIMIT, 'Normal cap must hold when infiniteLevels is false');
  assert.equal(computeLevelDamageScale(500, false), 1);
  assert.equal(computeBodyDamage(normalTank.stats, cls, 500, false), computeBodyDamage(normalTank.stats, cls, 45, false));
});

test('Super-rare shapes are renamed, enlarged, have higher XP, and keep exact IDs & rarities', () => {
  const expected: Record<ShapeKind, { name: string; rarityOneIn: number; minRadius: number }> = {
    astral_diamond: { name: 'Diamond', rarityOneIn: 9500, minRadius: 60 },
    void_prism: { name: 'Void Hexagon', rarityOneIn: 14500, minRadius: 340 },
    solar_relic: { name: 'Oranagon', rarityOneIn: 21000, minRadius: 74 },
    cobalt_obelisk: { name: 'Spike', rarityOneIn: 33000, minRadius: 82 },
    crimson_nova: { name: 'Nova', rarityOneIn: 48000, minRadius: 78 },
    ether_lotus: { name: 'Megagon', rarityOneIn: 64000, minRadius: 172 },
    quantum_cube: { name: 'Purple Gem', rarityOneIn: 82000, minRadius: 90 },
    celestial_crown: { name: 'Star', rarityOneIn: 99500, minRadius: 100 },
  } as Record<ShapeKind, { name: string; rarityOneIn: number; minRadius: number }>;

  assert.equal(SUPER_RARE_SHAPE_KINDS.length, 8);
  for (const kind of SUPER_RARE_SHAPE_KINDS) {
    const spec = SHAPE_SPECS[kind];
    const exp = expected[kind];
    assert.equal(spec.name, exp.name, `ID ${kind} should be named ${exp.name}`);
    assert.equal(spec.rarityOneIn, exp.rarityOneIn, `ID ${kind} rarity must be preserved`);
    assert.ok(spec.radius >= exp.minRadius, `ID ${kind} radius should be enlarged`);
    assert.ok(spec.xp >= 23000, `ID ${kind} XP reward should be elevated`);
  }

  assert.equal(SHAPE_SPECS.void_prism.radius, 340);
  assert.equal(SHAPE_SPECS.void_prism.hp, 8400);
  assert.equal(SHAPE_SPECS.void_prism.xp, 280000);
  assert.equal(SHAPE_SPECS.void_prism.score, 288000);
  assert.equal(SHAPE_SPECS.ether_lotus.radius, 172);
  assert.equal(SHAPE_SPECS.ether_lotus.mass, 14.8);

  const customBig = validateAndSanitizeCustomShape({ name: 'Giant Custom', radius: 340, hp: 8400, xp: 1000 });
  assert.equal(customBig.valid, true);
  assert.equal(customBig.config?.radius, 340);

  // Tank collision via SpatialHash catches giant 340px Void Hexagon from outer rim
  const engine = new GameEngine(createTestConfig());
  const voidHex = engine.spawnRandomShape('void_prism', 1500, 1500);
  assert.ok(voidHex);
  assert.equal(voidHex.radius, 340);
  const tank = engine.spawnPlayer('Collider', 'tank', 'blue');
  tank.x = 1500 + 340 + tank.radius - 10;
  tank.y = 1500;
  const hpBefore = voidHex.hp;
  engine.step(0.05);
  assert.ok(voidHex.hp < hpBefore, 'Tank touching outer rim of 340px Void Hexagon must register collision');
});

test('Shape progression awards 10% of real player kill bounty, +0.4% HP & +0.03% regen per level, non-compounding', () => {
  const engine = new GameEngine(createTestConfig());
  const shape = engine.spawnRandomShape('pentagon', 1000, 1000, 'shiny');
  assert.ok(shape);
  ensureShapeBaseStats(shape);

  const initialBaseMaxHp = shape.baseMaxHp!;
  const initialBaseRegen = shape.baseRegenRate!;
  const initialRadius = shape.baseRadius!;
  const initialDamage = shape.baseDamage!;

  // Give exact reward from a real player with xp=10000, score=20000
  const xp = 10000;
  const score = 20000;
  const expectedXpGain = Math.max(25, Math.round(Math.max(250, Math.round(xp * 0.45)) * SHAPE_PLAYER_KILL_REWARD_RATIO));
  const expectedScoreGain = Math.max(25, Math.round(Math.max(250, Math.round(score * 0.5)) * SHAPE_PLAYER_KILL_REWARD_RATIO));

  const gained = applyShapePlayerKillReward(shape, xp, score);
  assert.equal(gained.xpAdded, expectedXpGain);
  assert.equal(gained.scoreAdded, expectedScoreGain);
  assert.equal(shape.internalXp, expectedXpGain);
  assert.equal(shape.internalScore, expectedScoreGain);
  assert.ok((shape.level ?? 1) > 1, 'Shape should level up from accumulated player kill XP');

  // Feed massive player kills until shape reaches exactly >= 101 (100+ level-ups)
  for (let i = 0; i < 60 && (shape.level ?? 1) < 101; i++) {
    applyShapePlayerKillReward(shape, 50000, 50000);
  }
  const levelsGained = (shape.level ?? 1) - 1;
  assert.ok(levelsGained >= 10, 'Shape should gain multiple levels');

  // Verify exact non-compounding base stat scaling formulas
  const expectedMaxHp = Math.round(initialBaseMaxHp * (1 + levelsGained * SHAPE_HP_BONUS_PER_LEVEL));
  assert.equal(shape.maxHp, expectedMaxHp, 'Shape maxHp must be baseMaxHp * (1 + levelsGained * 0.004)');
  const expectedRegen = initialBaseRegen + levelsGained * SHAPE_REGEN_BONUS_PER_LEVEL;
  assert.ok(
    Math.abs(computeShapeEffectiveRegenRate(shape) - expectedRegen) < 1e-6,
    'Shape regen fraction must gain +0.0003 (+0.03%/sec) per level up',
  );
  assert.ok(shape.radius > initialRadius, 'Progressed shape must grow larger');
  assert.ok(shape.damage > initialDamage, 'Progressed shape must deal higher body damage');

  // Verify exact 100 level-ups => +40% max HP and +3.0%/sec regen
  const exact100 = engine.spawnRandomShape('square', 1100, 1100);
  ensureShapeBaseStats(exact100);
  const bHp = exact100.baseMaxHp!;
  const bRegen = exact100.baseRegenRate!;
  exact100.level = 101;
  assert.ok(Math.abs(computeShapeEffectiveRegenRate(exact100) - (bRegen + 0.03)) < 1e-6);
  recomputeShapeStatsFromLevel(exact100);
  assert.equal(exact100.maxHp, Math.round(bHp * 1.4), '100 level-ups must grant exactly +40% max HP');
});

test('Real player death rewards killing shape (body & projectile), bot death grants zero, snapshot hides XP/Score', () => {
  const engine = new GameEngine(createTestConfig());
  const shape = engine.spawnRandomShape('octagon', 1200, 1200);
  ensureShapeBaseStats(shape);

  // Bot killed by shape projectile -> MUST grant 0 progression
  const bot = engine.spawnBot();
  bot.x = 1200;
  bot.y = 1200;
  bot.xp = 15000;
  bot.score = 15000;
  bot.lastDamagedByType = 'shape';
  bot.lastDamagedById = shape.id;
  bot.lastDamagedByName = 'Octagon';
  bot.hp = 0;
  engine.update(1 / 60);
  assert.equal(shape.internalXp ?? 0, 0, 'Bot death must NOT grant shape XP');
  assert.equal(shape.internalScore ?? 0, 0, 'Bot death must NOT grant shape Score');
  assert.equal(shape.level ?? 1, 1, 'Bot death must NOT level up shape');

  // Real player killed by shape -> MUST grant 10% bounty
  const victim = engine.spawnPlayer('Victim', 'tank', 'blue');
  victim.xp = 20000;
  victim.score = 20000;
  victim.lastDamagedByType = 'shape';
  victim.lastDamagedById = shape.id;
  victim.lastDamagedByName = 'Octagon';
  victim.hp = 0;
  engine.update(1 / 60);

  const accumXp = shape.internalXp ?? 0;
  const accumScore = shape.internalScore ?? 0;
  assert.equal(accumXp, Math.round(Math.max(250, Math.round(20000 * 0.45)) * 0.1));
  assert.equal(accumScore, Math.round(Math.max(250, Math.round(20000 * 0.5)) * 0.1));
  assert.ok((shape.level ?? 1) > 1);

  // Snapshot MUST expose level (>1) and NEVER expose internalXp, internalScore, xpValue, scoreValue
  const snap = engine.serializeSnapshot();
  const snapShape = snap.shapes.find((s) => s.id === shape.id) as Record<string, unknown> | undefined;
  assert.ok(snapShape);
  assert.equal(snapShape.level, shape.level);
  assert.equal('internalXp' in snapShape, false);
  assert.equal('internalScore' in snapShape, false);
  assert.equal('xpValue' in snapShape, false);
  assert.equal('scoreValue' in snapShape, false);
  assert.equal(snap.levelLimitState?.infiniteLevels, false);

  // Double-claim guard on defeat reward transfer
  const firstClaim = claimShapeAccumulatedRewards(shape);
  assert.equal(firstClaim.xp, accumXp);
  assert.equal(firstClaim.score, accumScore);
  assert.equal(shape.rewardClaimed, true);
  assert.equal(shape.internalXp, 0);
  assert.equal(shape.internalScore, 0);
  const secondClaim = claimShapeAccumulatedRewards(shape);
  assert.equal(secondClaim.xp, 0);
  assert.equal(secondClaim.score, 0);
});

test('Custom shape spawns support progression and projectile ownerId attribution works end-to-end', () => {
  const customRes = validateAndSanitizeCustomShape({
    id: 'test_orb',
    name: 'Test Orb',
    radius: 40,
    hp: 300,
    xp: 1000,
    score: 1000,
    color: '#38bdf8',
    outlineColor: '#0284c7',
    behavior: 'shooter',
  });
  assert.equal(customRes.valid, true);
  assert.ok(customRes.config);

  const engine = new GameEngine(createTestConfig());
  const spawned = engine.spawnCustomShape(customRes.config, 1500, 1500);
  assert.ok(spawned);
  ensureShapeBaseStats(spawned);

  // Simulate projectile fired by shape (`ownerId: shape:<id>`) hitting player
  const player = engine.spawnPlayer('Target', 'tank', 'blue');
  player.invincibleTimer = 0;
  player.x = 1560;
  player.y = 1500;
  player.xp = 12000;
  player.score = 12000;
  player.hp = 5;

  engine.projectiles.push({
    id: 'test_shape_proj',
    ownerId: `shape:${spawned.id}`,
    teamId: 'shapes',
    teamColor: 'yellow',
    type: 'bullet',
    behavior: 'standard',
    x: player.x,
    y: player.y,
    vx: 0,
    vy: 0,
    angle: 0,
    radius: 10,
    damage: 50,
    hp: 50,
    maxHp: 50,
    age: 0,
    lifespan: 2,
    speed: 0,
    knockback: 0,
    hitFlash: 0,
    barrelIdx: 0,
    active: true,
    color: '#38bdf8',
    outlineColor: '#0284c7',
  });

  engine.update(1 / 60);
  assert.ok((spawned.internalXp ?? 0) > 0, 'Shape projectile kill must award progression to firing shape');
  assert.ok((spawned.internalScore ?? 0) > 0);
});

test('Save migration cleanly defaults and preserves sandboxInfiniteLevels', () => {
  const legacy = mergeSaveWithDefaults({ playerName: 'OldPlayer', sandboxInstantMax: true });
  assert.equal(legacy.sandboxInfiniteLevels, false);

  const updated = mergeSaveWithDefaults({ playerName: 'NewPlayer', sandboxInfiniteLevels: true });
  assert.equal(updated.sandboxInfiniteLevels, true);
});

test('End-to-end: destroying a progressed shape gives accumulated rewards to a human player, NOT a bot', () => {
  // Helper: spawn a pentagon and let it earn real player-kill progression through engine.update
  const createProgressedShape = (engine: GameEngine, x: number, y: number) => {
    const shape = engine.spawnRandomShape('pentagon', x, y);
    assert.ok(shape);
    ensureShapeBaseStats(shape);

    // Feed it a real player kill via simulation tick
    const victim = engine.spawnPlayer('RichVictim', 'tank', 'blue');
    victim.invincibleTimer = 0;
    victim.x = x + 300;
    victim.y = y;
    victim.xp = 40000;
    victim.score = 60000;
    victim.hp = 0;
    victim.lastDamagedByType = 'shape';
    victim.lastDamagedById = shape.id;
    victim.lastDamagedByName = 'Pentagon';
    engine.update(1 / 60);

    assert.ok((shape.internalXp ?? 0) > 0, 'Progressed shape must accumulate internalXp');
    assert.ok((shape.internalScore ?? 0) > 0, 'Progressed shape must accumulate internalScore');
    assert.ok((shape.level ?? 1) > 1, 'Progressed shape must level up');
    return shape;
  };

  // --- Case 1: Human player destroys the progressed shape via projectile ---
  const humanEngine = new GameEngine(createTestConfig({ xpMultiplier: 1, botCount: 0, shapeDensity: 0 }));
  const humanShape = createProgressedShape(humanEngine, 1000, 1000);
  const expectedAccumXp = humanShape.internalXp ?? 0;
  const expectedAccumScore = humanShape.internalScore ?? 0;
  const baseXp = humanShape.xpValue;
  const baseScore = Math.round(humanShape.scoreValue);

  const human = humanEngine.spawnPlayer('ShapeHunter', 'tank', 'green');
  human.invincibleTimer = 0;
  human.x = 700;
  human.y = 1000;
  const humanStartXp = human.xp;
  const humanStartScore = human.score;
  humanShape.hp = 10;

  const hp = humanEngine.projectiles.find((pr) => !pr.active)!;
  hp.hitTargets?.clear();
  hp.active = true;
  hp.ownerId = human.id;
  hp.teamId = human.teamId;
  hp.teamColor = human.teamColor;
  hp.type = 'bullet';
  hp.x = humanShape.x;
  hp.y = humanShape.y;
  hp.vx = 0;
  hp.vy = 0;
  hp.radius = 16;
  hp.damage = 500;
  hp.hp = 500;
  hp.maxHp = 500;
  hp.age = 0;
  hp.lifespan = 2;

  humanEngine.update(1 / 60);
  assert.equal(humanShape.rewardClaimed, true, 'Human kill must mark shape rewardClaimed');
  assert.equal(
    human.score - humanStartScore,
    baseScore + Math.round(expectedAccumScore),
    'Human must receive base score plus 100% of accumulated shape score',
  );
  assert.equal(
    human.xp - humanStartXp,
    baseXp + expectedAccumXp,
    'Human must receive base XP plus 100% of accumulated shape XP',
  );

  // --- Case 2: Bot destroys an identically progressed shape via projectile ---
  const botEngine = new GameEngine(createTestConfig({ xpMultiplier: 1, botCount: 0, shapeDensity: 0 }));
  const botShape = createProgressedShape(botEngine, 1000, 1000);
  assert.equal(botShape.internalXp, expectedAccumXp);
  assert.equal(botShape.internalScore, expectedAccumScore);

  const bot = botEngine.spawnBot('aggressive', 'normal');
  bot.invincibleTimer = 0;
  bot.x = 700;
  bot.y = 1000;
  const botStartXp = bot.xp;
  const botStartScore = bot.score;
  botShape.hp = 10;

  const bp = botEngine.projectiles.find((pr) => !pr.active)!;
  bp.hitTargets?.clear();
  bp.active = true;
  bp.ownerId = bot.id;
  bp.teamId = bot.teamId;
  bp.teamColor = bot.teamColor;
  bp.type = 'bullet';
  bp.x = botShape.x;
  bp.y = botShape.y;
  bp.vx = 0;
  bp.vy = 0;
  bp.radius = 16;
  bp.damage = 500;
  bp.hp = 500;
  bp.maxHp = 500;
  bp.age = 0;
  bp.lifespan = 2;

  botEngine.update(1 / 60);
  assert.equal(botShape.rewardClaimed, true, 'Bot kill must still clear shape rewardClaimed to prevent double claims');
  assert.equal(
    bot.score - botStartScore,
    baseScore,
    'Bot must receive ONLY base shape score (zero accumulated score)',
  );
  const expectedBotBaseXp = baseXp / 1.4;
  assert.ok(
    Math.abs((bot.xp - botStartXp) - expectedBotBaseXp) < 1e-6,
    'Bot must receive ONLY base shape XP with bot penalty (zero accumulated XP)',
  );
});

