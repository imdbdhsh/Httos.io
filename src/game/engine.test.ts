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

