import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyTankRole } from './ai.ts';
import { GameEngine } from './engine.ts';
import { TANK_CLASSES } from './tanks.ts';
import type { ArenaConfig } from '../types/game.ts';

const TEST_CONFIG: ArenaConfig = {
  mode: 'ffa',
  width: 2000,
  height: 2000,
  xpMultiplier: 1,
  shapeDensity: 1,
  shapePreset: 'standard',
  rareShapeMultiplier: 1,
  botCount: 4,
  botDifficulty: 'normal',
  bossEnabled: false,
  friendlyFire: false,
  allowCustomTanks: true,
  teamColors: ['blue', 'red'],
  obstaclesEnabled: false,
  mapTheme: 'classic',
  levelCap: 45,
};

test('GameEngine spawns player, shoots shape, and earns XP', () => {
  const engine = new GameEngine(TEST_CONFIG, {}, true);
  engine.initializeWorld(false);
  const player = engine.spawnPlayer('Hero', 'tank', 'blue');
  const shape = engine.spawnRandomShape('square', player.x + 120, player.y);

  player.aimWorldX = shape.x;
  player.aimWorldY = shape.y;
  player.firing = true;

  for (let i = 0; i < 60; i++) {
    engine.update(0.03);
  }

  assert.ok(player.score > 0 || shape.hp < shape.maxHp, 'Shooting at nearby square should damage or destroy it');
});

test('GameEngine supports bots, bosses, and sandbox tank switching', () => {
  const engine = new GameEngine(TEST_CONFIG, {}, true);
  engine.initializeWorld(true);
  assert.equal(engine.tanks.filter((t) => t.isBot).length, 4);
  assert.ok(engine.shapes.length > 20);

  const player = engine.spawnPlayer('Commander', 'tank', 'cyan');
  const boss = engine.spawnBoss('colossus', player.x + 300, player.y);
  assert.equal(engine.bosses.length, 1);
  assert.equal(boss.name, 'Apex Colossus');

  const ok = engine.evolvePlayerTank(player.id, 'overlord', true);
  assert.equal(ok, true);
  assert.equal(player.classId, 'overlord');
});

test('Fixed-timestep update produces FPS-independent movement across 30/60/120/144 FPS', () => {
  const simulateForDuration = (fps: number) => {
    const engine = new GameEngine({ ...TEST_CONFIG, botCount: 0, shapeDensity: 0 }, {}, true);
    engine.initializeWorld(false);
    const p = engine.spawnPlayer('Pilot', 'tank', 'blue');
    p.x = 500;
    p.y = 500;
    p.invincibleTimer = 0;
    p.moveX = 1;
    p.moveY = 0;
    p.aimWorldX = 1200;
    p.aimWorldY = 500;
    p.firing = true;

    const totalSec = 1.5;
    const steps = Math.round(totalSec * fps);
    const dt = totalSec / steps;
    for (let i = 0; i < steps; i++) {
      engine.update(dt);
    }
    return {
      dx: p.x - 500,
      simTime: engine.simTime,
    };
  };

  const r30 = simulateForDuration(30);
  const r60 = simulateForDuration(60);
  const r120 = simulateForDuration(120);
  const r144 = simulateForDuration(144);

  assert.ok(Math.abs(r30.dx - r60.dx) < 8, `30 vs 60 FPS drift too large: ${r30.dx} vs ${r60.dx}`);
  assert.ok(Math.abs(r60.dx - r120.dx) < 8, `60 vs 120 FPS drift too large: ${r60.dx} vs ${r120.dx}`);
  assert.ok(Math.abs(r60.dx - r144.dx) < 8, `60 vs 144 FPS drift too large: ${r60.dx} vs ${r144.dx}`);
  assert.ok(r60.dx > 100);
});

test('Sandbox starts with 0 bots by default and setBotCount adjusts bots live', () => {
  const sandboxEngine = new GameEngine(
    { ...TEST_CONFIG, mode: 'sandbox', botCount: 0 },
    {},
    true,
  );
  sandboxEngine.initializeWorld(true);
  sandboxEngine.spawnPlayer('Tester', 'tank', 'blue');
  assert.equal(sandboxEngine.tanks.filter((t) => t.isBot).length, 0);

  // Even after stepping, 0 bots remain when botCount is 0
  for (let i = 0; i < 60; i++) {
    sandboxEngine.update(1 / 60);
  }
  assert.equal(sandboxEngine.tanks.filter((t) => t.isBot).length, 0);

  // Live increase & removal
  sandboxEngine.setBotCount(5);
  assert.equal(sandboxEngine.tanks.filter((t) => t.isBot).length, 5);

  sandboxEngine.setBotCount(0);
  assert.equal(sandboxEngine.tanks.filter((t) => t.isBot).length, 0);
});

test('New Arras-inspired shapes spawn and AI classifies distinct tank roles', () => {
  const engine = new GameEngine(TEST_CONFIG, {}, true);
  engine.initializeWorld(false);
  const oct = engine.spawnRandomShape('octagon', 600, 600);
  const sentry = engine.spawnRandomShape('sentry_crasher', 700, 700);
  const shiny = engine.spawnRandomShape('shiny_pentagon', 800, 800);

  assert.equal(oct.sides, 8);
  assert.equal(sentry.kind, 'sentry_crasher');
  assert.equal(shiny.kind, 'shiny_pentagon');

  assert.equal(classifyTankRole(TANK_CLASSES.ranger), 'sniper');
  assert.equal(classifyTankRole(TANK_CLASSES.overlord), 'drone');
  assert.equal(classifyTankRole(TANK_CLASSES.annihilator), 'destroyer');
  assert.equal(classifyTankRole(TANK_CLASSES.booster), 'rusher');
  assert.equal(classifyTankRole(TANK_CLASSES.penta_shot), 'spammer');
});

test('High-penetration projectile damages each target tank once instead of every tick', () => {
  const engine = new GameEngine({ ...TEST_CONFIG, mode: 'sandbox', botCount: 0, shapeDensity: 0 }, {}, true);
  engine.initializeWorld(false);
  const attacker = engine.spawnPlayer('Sniper', 'annihilator', 'blue');
  const victim = engine.spawnPlayer('Target', 'tank', 'red');
  attacker.x = 500;
  attacker.y = 500;
  attacker.invincibleTimer = 0;
  victim.x = 660;
  victim.y = 500;
  victim.invincibleTimer = 0;
  victim.maxHp = 500;
  victim.hp = 500;
  victim.stats.healthRegen = 0;

  attacker.aimWorldX = victim.x;
  attacker.aimWorldY = victim.y;
  attacker.firing = true;
  let activeShot = undefined;
  for (let i = 0; i < 120; i++) {
    engine.update(1 / 60);
    activeShot = engine.projectiles.find((p) => p.active && p.ownerId === attacker.id);
    if (activeShot) {
      attacker.firing = false;
      break;
    }
  }

  assert.ok(activeShot, 'Attacker should fire a projectile');
  const singleHitDamage = activeShot!.damage;

  for (let i = 0; i < 45; i++) {
    engine.update(1 / 60);
  }

  const damageTaken = 500 - victim.hp;
  assert.ok(damageTaken > 0, 'Target should take damage');
  assert.ok(
    damageTaken <= singleHitDamage + 2,
    `Expected single-hit damage <= ${singleHitDamage + 2}, got ${damageTaken}`,
  );
});

test('God Mode and Infinite HP protect player against bosses and enemy tanks', () => {
  const engine = new GameEngine({ ...TEST_CONFIG, mode: 'sandbox', botCount: 0, shapeDensity: 0 }, {}, true);
  engine.initializeWorld(false);
  const player = engine.spawnPlayer('Cheater', 'tank', 'blue');
  player.x = 800;
  player.y = 800;
  player.invincibleTimer = 0;
  player.godMode = true;

  const boss = engine.spawnBoss('colossus', 810, 800);
  for (let i = 0; i < 60; i++) {
    engine.update(1 / 60);
  }
  assert.equal(player.hp, player.maxHp);
  assert.equal(player.kbVx, 0);
  assert.equal(player.kbVy, 0);
  assert.ok(boss.hp > 0);

  player.godMode = false;
  player.infiniteHp = true;
  for (let i = 0; i < 60; i++) {
    engine.update(1 / 60);
  }
  assert.equal(player.hp, player.maxHp);
});

test('Level 3 summoner tanks respect strict active drone and minion caps', () => {
  const cases: Array<[string, number]> = [
    ['battleship', 8],
    ['necromancer', 8],
    ['factory', 3],
    ['overlord', 6],
  ];

  for (const [classId, cap] of cases) {
    const engine = new GameEngine({ ...TEST_CONFIG, mode: 'sandbox', botCount: 0, shapeDensity: 0 }, {}, true);
    engine.initializeWorld(false);
    const player = engine.spawnPlayer('Summoner', classId, 'blue');
    assert.equal(player.classId, classId);
    player.aimWorldX = player.x + 250;
    player.aimWorldY = player.y;
    player.firing = true;

    for (let i = 0; i < 360; i++) {
      engine.update(1 / 60);
    }

    const activeMinions = engine.projectiles.filter(
      (p) =>
        p.active &&
        p.ownerId === player.id &&
        (p.type === 'drone' || p.type === 'minion' || p.type === 'swarm'),
    ).length;

    assert.ok(
      activeMinions <= cap,
      `${classId} active minions (${activeMinions}) exceeded cap (${cap})`,
    );
    assert.ok(activeMinions > 0, `${classId} should spawn at least 1 minion`);
  }
});

test('Healing bullets restore friendly HP without damaging them, and Vitalizer aura heals allies & damages shapes', () => {
  const engine = new GameEngine({ ...TEST_CONFIG, mode: 'two_teams', botCount: 0, shapeDensity: 0 }, {}, true);
  engine.initializeWorld(false);
  const medic = engine.spawnPlayer('Doc', 'medic', 'blue');
  const ally = engine.spawnFriendlyBot(medic.teamId, medic.teamColor, medic.x + 140, medic.y, true);
  ally.maxHp = 200;
  ally.hp = 60;
  ally.invincibleTimer = 0;
  ally.stats.healthRegen = 0;
  medic.invincibleTimer = 0;

  medic.aimWorldX = ally.x;
  medic.aimWorldY = ally.y;
  medic.firing = true;
  for (let i = 0; i < 90; i++) engine.update(1 / 60);
  assert.ok(ally.hp > 60, `Expected Medic bullets to heal ally above 60 HP, got ${ally.hp}`);

  // Vitalizer aura heals teammates and damages nearby shapes
  engine.evolvePlayerTank(medic.id, 'vitalizer', true);
  const shape = engine.spawnRandomShape('pentagon', medic.x - 100, medic.y);
  const beforeShapeHp = shape.hp;
  ally.x = medic.x + 80;
  ally.y = medic.y;
  ally.hp = 50;
  medic.firing = false;
  for (let i = 0; i < 90; i++) engine.update(1 / 60);
  assert.ok(ally.hp > 50, `Expected Vitalizer aura to heal ally, got ${ally.hp}`);
  assert.ok(shape.hp < beforeShapeHp, 'Expected Vitalizer aura to damage nearby shape');
});

test('Custom tanks are strictly blocked outside Sandbox and blue explosion / poison abilities work', () => {
  const custom = {
    ...TANK_CLASSES.tank,
    id: 'custom_test_1',
    name: 'Test Blaster',
    isCustom: true,
    abilities: [
      { id: 'ab_exp', type: 'explosion' as const, enabled: true, activation: 'active' as const, cooldown: 3, duration: 0.5, radius: 190, strength: 60, color: '#3b82f6' },
      { id: 'ab_poi', type: 'poison' as const, enabled: true, activation: 'active' as const, cooldown: 3, duration: 3, radius: 220, strength: 20, color: '#84cc16' },
    ],
  };

  // Non-sandbox must reject custom tank
  const ffaEngine = new GameEngine({ ...TEST_CONFIG, mode: 'ffa', botCount: 0, shapeDensity: 0 }, {}, true);
  ffaEngine.customTanks = [custom];
  const ffaPlayer = ffaEngine.spawnPlayer('NoCheat', custom.id, 'blue', custom);
  assert.notEqual(ffaPlayer.classId, custom.id);
  assert.equal(ffaPlayer.customConfig, undefined);

  // Sandbox allows custom tank + abilities
  const sbEngine = new GameEngine({ ...TEST_CONFIG, mode: 'sandbox', allowCustomTanks: true, botCount: 0, shapeDensity: 0 }, {}, true);
  sbEngine.customTanks = [custom];
  const sbPlayer = sbEngine.spawnPlayer('Builder', custom.id, 'blue', custom);
  assert.equal(sbPlayer.classId, custom.id);

  const shape = sbEngine.spawnRandomShape('pentagon', sbPlayer.x + 80, sbPlayer.y);
  const startHp = shape.hp;
  assert.equal(sbEngine.triggerTankAbility(sbPlayer.id, 'ab_exp'), true);
  assert.ok(sbEngine.areaEffects.some((e) => e.color === '#3b82f6' && Math.abs(e.alpha - 0.4) < 0.01));
  assert.ok(shape.hp < startHp);

  assert.equal(sbEngine.triggerTankAbility(sbPlayer.id, 'ab_poi'), true);
  assert.ok((shape.poisonTimer ?? 0) > 0);
});

test('Starting tree lock prevents evolving outside chosen Tier 1 tree in normal modes', () => {
  const engine = new GameEngine({ ...TEST_CONFIG, mode: 'ffa', botCount: 0, shapeDensity: 0 }, {}, true);
  engine.initializeWorld(false);
  const player = engine.spawnPlayer('MedicMain', 'medic', 'green');
  player.level = 30;
  assert.equal(player.startingTreeRootId, 'medic');
  assert.equal(engine.evolvePlayerTank(player.id, 'overseer', false), false);
  assert.equal(engine.evolvePlayerTank(player.id, 'field_surgeon', false), true);
  assert.equal(player.classId, 'field_surgeon');
});

test('Team Zones exist in team modes, spawn teams inside, and block enemy tanks and bullets', () => {
  const engine2 = new GameEngine({ ...TEST_CONFIG, mode: 'two_teams', teamColors: ['blue', 'red'], botCount: 0, shapeDensity: 0 }, {}, true);
  engine2.initializeWorld(false);
  const zones2 = engine2.getTeamZones();
  assert.equal(zones2.length, 2);
  const blueZone = zones2[0];
  const redZone = zones2[1];

  const pBlue = engine2.spawnPlayer('Blue', 'tank', 'blue');
  assert.ok(pBlue.x >= blueZone.x && pBlue.x <= blueZone.x + blueZone.width, `Blue player spawned outside blue zone: x=${pBlue.x}`);

  const pRed = engine2.spawnPlayer('Red', 'tank', 'red');
  assert.ok(pRed.x >= redZone.x && pRed.x <= redZone.x + redZone.width, `Red player spawned outside red zone: x=${pRed.x}`);

  // Push enemy red tank out of blue zone
  pRed.x = blueZone.x + blueZone.width - 20;
  pRed.y = 500;
  pRed.vx = -200;
  pRed.moveX = -1;
  engine2.update(1 / 60);
  assert.ok(pRed.x >= blueZone.x + blueZone.width + pRed.radius - 0.5, `Expected red tank pushed out of blue zone, got x=${pRed.x}`);

  // Enemy bullet entering blue zone is blocked/deactivated
  const enemyProj = engine2.projectiles.find((p) => !p.active)!;
  enemyProj.active = true;
  enemyProj.ownerId = pRed.id;
  enemyProj.teamId = pRed.teamId;
  enemyProj.teamColor = pRed.teamColor;
  enemyProj.type = 'bullet';
  enemyProj.x = blueZone.x + blueZone.width - 10;
  enemyProj.y = 500;
  enemyProj.vx = -100;
  enemyProj.vy = 0;
  enemyProj.radius = 6;
  enemyProj.hp = 10;
  enemyProj.damage = 10;
  enemyProj.age = 0;
  enemyProj.lifespan = 3;
  engine2.update(1 / 60);
  assert.equal(enemyProj.active, false, 'Enemy bullet entering team zone should be deactivated');

  // Friendly bullet inside blue zone stays active
  const friendlyProj = engine2.projectiles.find((p) => !p.active && p !== enemyProj)!;
  friendlyProj.active = true;
  friendlyProj.ownerId = pBlue.id;
  friendlyProj.teamId = pBlue.teamId;
  friendlyProj.teamColor = pBlue.teamColor;
  friendlyProj.type = 'bullet';
  friendlyProj.x = blueZone.x + 80;
  friendlyProj.y = 500;
  friendlyProj.vx = 100;
  friendlyProj.vy = 0;
  friendlyProj.radius = 6;
  friendlyProj.hp = 10;
  friendlyProj.damage = 10;
  friendlyProj.age = 0;
  friendlyProj.lifespan = 3;
  engine2.update(1 / 60);
  assert.equal(friendlyProj.active, true, 'Friendly bullet inside own team zone should stay active');

  // Four-teams mode creates 4 corner zones
  const engine4 = new GameEngine({ ...TEST_CONFIG, mode: 'four_teams', teamColors: ['blue', 'red', 'green', 'purple'], botCount: 0, shapeDensity: 0 }, {}, true);
  assert.equal(engine4.getTeamZones().length, 4);
});

test('Bots earn 1.4x less XP than players for the same shape kill', () => {
  const engine = new GameEngine({ ...TEST_CONFIG, mode: 'ffa', botCount: 0, shapeDensity: 0 }, {}, true);
  engine.initializeWorld(false);
  const player = engine.spawnPlayer('Human', 'tank', 'blue');
  const bot = engine.spawnBot('balanced', 'normal');
  bot.xp = 0;
  bot.level = 1;
  bot.upgradePoints = 0;

  const s1 = engine.spawnRandomShape('pentagon', player.x + 60, player.y);
  const s2 = engine.spawnRandomShape('pentagon', bot.x + 60, bot.y);
  s1.hp = 1;
  s2.hp = 1;

  // Trigger shape death award via private collision damage path
  const pBullet = engine.projectiles.find((p) => !p.active)!;
  pBullet.active = true;
  pBullet.ownerId = player.id;
  pBullet.teamId = player.teamId;
  pBullet.teamColor = player.teamColor;
  pBullet.type = 'bullet';
  pBullet.x = s1.x;
  pBullet.y = s1.y;
  pBullet.vx = 0;
  pBullet.vy = 0;
  pBullet.radius = 12;
  pBullet.hp = 50;
  pBullet.damage = 50;
  pBullet.age = 0;
  pBullet.lifespan = 2;

  const bBullet = engine.projectiles.find((p) => !p.active && p !== pBullet)!;
  bBullet.active = true;
  bBullet.ownerId = bot.id;
  bBullet.teamId = bot.teamId;
  bBullet.teamColor = bot.teamColor;
  bBullet.type = 'bullet';
  bBullet.x = s2.x;
  bBullet.y = s2.y;
  bBullet.vx = 0;
  bBullet.vy = 0;
  bBullet.radius = 12;
  bBullet.hp = 50;
  bBullet.damage = 50;
  bBullet.age = 0;
  bBullet.lifespan = 2;

  engine.update(1 / 60);
  assert.ok(player.xp > 0, 'Player should gain XP from shape kill');
  assert.ok(bot.xp > 0, 'Bot should gain XP from shape kill');
  const ratio = player.xp / bot.xp;
  assert.ok(Math.abs(ratio - 1.4) < 0.05, `Expected player/bot XP ratio ~1.4, got ${ratio}`);
});

test('Boss cooldown is 20 minutes (1200 seconds) and resets to 1200 after spawn', () => {
  const engine = new GameEngine({ ...TEST_CONFIG, mode: 'ffa', bossEnabled: true, botCount: 0, shapeDensity: 0 }, {}, true);
  assert.equal(engine.bossSpawnTimer, 1200);
  engine.initializeWorld(false);
  assert.equal(engine.bossSpawnTimer, 1200);
  engine.bossSpawnTimer = 0.01;
  engine.update(1 / 30);
  assert.equal(engine.bosses.length, 1);
  assert.equal(engine.bossSpawnTimer, 1200);
});

test('spawnPlayer applies 20% XP and level carryover', () => {
  const engine = new GameEngine({ ...TEST_CONFIG, mode: 'ffa', botCount: 0, shapeDensity: 0 }, {}, true);
  engine.initializeWorld(false);
  const lastXp = 10000;
  const lastLevel = 30;
  const player = engine.spawnPlayer('Returner', 'tank', 'blue', undefined, undefined, {
    xp: Math.floor(lastXp * 0.2),
    level: Math.max(1, Math.floor(lastLevel * 0.2)),
  });
  assert.ok(player.xp >= 2000, `Expected at least 2000 carried XP, got ${player.xp}`);
  assert.ok(player.level >= 6, `Expected at least level 6 carried over, got ${player.level}`);
  assert.ok(player.upgradePoints > 0, 'Carried level should grant upgrade points');
});



