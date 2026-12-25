import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_POWERS, GAME_VERSION } from './constants.ts';
import { GameEngine } from './engine.ts';
import {
  PASSIVE_EFFECT_CATALOG,
  getIncompatibleEnabledEffect,
  resolveIncompatibleEffects,
} from './passiveEffects.ts';
import {
  TANK_CLASSES,
  createDefaultTankTurret,
  createDefaultTurretBarrels,
  sanitizePowersConfig,
  validateAndSanitizeTankConfig,
} from './tanks.ts';
import type { ArenaConfig, TankClassConfig, TankPowersConfig } from '../types/game.ts';

function makeArena(overrides: Partial<ArenaConfig> = {}): ArenaConfig {
  return {
    mode: 'sandbox',
    width: 1600,
    height: 1600,
    botCount: 0,
    botDifficulty: 'easy',
    shapeDensity: 0,
    xpMultiplier: 1,
    friendlyFire: false,
    bossEnabled: false,
    obstaclesEnabled: false,
    allowCustomTanks: true,
    levelCap: 45,
    teamColors: ['blue', 'red'],
    mapTheme: 'dark',
    ...overrides,
  };
}

function makeCustom(powers: Partial<TankPowersConfig>, barrelOverrides: Partial<TankClassConfig['barrels'][0]> = {}): TankClassConfig {
  const base: TankClassConfig = structuredClone(TANK_CLASSES.tank);
  base.id = `v11_${Math.random().toString(36).slice(2, 8)}`;
  base.isCustom = true;
  base.powers = powers as TankPowersConfig;
  base.barrels = [
    {
      ...base.barrels[0],
      reloadTime: 0.2,
      bulletSpeed: 550,
      bulletLifespan: 2.0,
      damageMultiplier: 1,
      penetration: 20,
      spread: 0,
      recoil: 0,
      ...barrelOverrides,
    },
  ];
  const res = validateAndSanitizeTankConfig(base);
  assert.ok(res.valid && res.config, res.error || 'expected valid custom tank');
  return res.config;
}

function stepFor(engine: GameEngine, seconds: number, dt = 0.05): void {
  const ticks = Math.max(1, Math.round(seconds / dt));
  for (let i = 0; i < ticks; i++) engine.step(dt);
}

test('v1.1 version and catalog metadata match requirements', () => {
  assert.equal(GAME_VERSION, '1.1');
  const newEffects = PASSIVE_EFFECT_CATALOG.filter((e) => e.isNewV11);
  assert.equal(newEffects.length, 20);
  assert.equal(newEffects.filter((e) => e.category === 'projectile').length, 10);
  assert.equal(newEffects.filter((e) => e.category === 'support').length, 10);
  // Existing core effects preserved without duplication
  assert.equal(PASSIVE_EFFECT_CATALOG.filter((e) => e.category === 'core').length, 4);
});

test('incompatible passive effect pairs are detected and resolved deterministically', () => {
  assert.ok(
    getIncompatibleEnabledEffect({ splittingBullets: { ...DEFAULT_POWERS.splittingBullets, enabled: true } }, 'clusterBullets'),
  );
  assert.ok(
    getIncompatibleEnabledEffect({ boomerangBullets: { ...DEFAULT_POWERS.boomerangBullets, enabled: true } }, 'ricochetBullets'),
  );
  const resolved = resolveIncompatibleEffects({
    splittingBullets: { ...DEFAULT_POWERS.splittingBullets, enabled: true },
    clusterBullets: { ...DEFAULT_POWERS.clusterBullets, enabled: true },
    boomerangBullets: { ...DEFAULT_POWERS.boomerangBullets, enabled: true },
    ricochetBullets: { ...DEFAULT_POWERS.ricochetBullets, enabled: true },
  });
  assert.equal(resolved.splittingBullets?.enabled, true);
  assert.equal(resolved.clusterBullets?.enabled, false);
  assert.equal(resolved.boomerangBullets?.enabled, true);
  assert.equal(resolved.ricochetBullets?.enabled, false);
});

test('compatible passive effect combinations persist cleanly', () => {
  const combo = makeCustom({
    freezingBullets: { enabled: true, slowAmount: 0.4, duration: 2 },
    splittingBullets: { enabled: true, count: 3, damageRatio: 0.45 },
    chainLightning: { enabled: true, range: 200, maxHops: 2, damageRatio: 0.6 },
    vampireBullets: { enabled: true, healRatio: 0.3 },
    orbitingShards: { enabled: true, count: 4, radius: 60, damage: 20 },
    shieldGenerator: { enabled: true, radius: 180, shieldAmount: 100, regenPerSec: 20 },
    droneHealingAura: { enabled: true, radius: 180, healPerSec: 25 },
    repairDrones: { enabled: true, maxDrones: 2, healPerSec: 20, range: 260 },
  });
  assert.equal(combo.powers?.freezingBullets?.enabled, true);
  assert.equal(combo.powers?.splittingBullets?.enabled, true);
  assert.equal(combo.powers?.chainLightning?.enabled, true);
  assert.equal(combo.powers?.vampireBullets?.enabled, true);
  assert.equal(combo.powers?.orbitingShards?.enabled, true);
  assert.equal(combo.powers?.shieldGenerator?.enabled, true);
  assert.equal(combo.powers?.droneHealingAura?.enabled, true);
  assert.equal(combo.powers?.repairDrones?.enabled, true);
});

test('Freezing, Chain Lightning, Splitting, and Vampire Bullets execute in gameplay', () => {
  const engine = new GameEngine(makeArena(), {}, true);
  engine.initializeWorld(false);
  const custom = makeCustom({
    freezingBullets: { enabled: true, slowAmount: 0.5, duration: 2.5 },
    chainLightning: { enabled: true, range: 260, maxHops: 2, damageRatio: 0.6 },
    splittingBullets: { enabled: true, count: 3, damageRatio: 0.4 },
    vampireBullets: { enabled: true, healRatio: 0.5 },
  });
  const shooter = engine.spawnPlayer('P1', custom.id, 'blue', custom);
  shooter.invincibleTimer = 0;
  shooter.x = 400;
  shooter.y = 400;
  shooter.aimWorldX = 700;
  shooter.aimWorldY = 400;
  shooter.angle = 0;
  shooter.hp = shooter.maxHp * 0.4;
  const startHp = shooter.hp;

  const target1 = engine.spawnBot('passive', 'easy');
  target1.invincibleTimer = 0;
  target1.teamId = 'enemy_team';
  target1.x = 500;
  target1.y = 400;
  target1.hp = 500;
  target1.maxHp = 500;

  const target2 = engine.spawnBot('passive', 'easy');
  target2.invincibleTimer = 0;
  target2.teamId = 'enemy_team';
  target2.x = 610;
  target2.y = 400;
  target2.hp = 500;
  target2.maxHp = 500;

  shooter.firing = true;
  stepFor(engine, 0.5, 0.025);
  shooter.firing = false;

  assert.ok((target1.freezeTimer ?? 0) > 0, 'target1 should be frozen');
  assert.ok(target2.hp < 500, 'chain lightning should hit nearby target2');
  assert.ok(shooter.hp > startHp, 'vampire bullets should heal shooter on hit');
  const subBullets = engine.projectiles.filter((p) => p.active && p.isSubProjectile);
  assert.ok(subBullets.length >= 2, 'splitting bullets should spawn sub-projectiles');
  assert.ok(engine.areaEffects.some((fx) => fx.kind === 'lightning_arc'), 'lightning arc effect should spawn');
  assert.ok(engine.areaEffects.some((fx) => fx.kind === 'vampire_trail'), 'vampire trail effect should spawn');
});

test('Ricochet, Gravity, Glitch, Cluster, Delayed Detonation, and Boomerang Bullets execute', () => {
  // Ricochet off arena wall
  const e1 = new GameEngine(makeArena({ width: 500, height: 500 }), {}, true);
  e1.initializeWorld(false);
  const ricCustom = makeCustom({ ricochetBullets: { enabled: true, bounces: 3 } });
  const rShooter = e1.spawnPlayer('Ric', ricCustom.id, 'blue', ricCustom);
  rShooter.x = 460;
  rShooter.y = 250;
  rShooter.angle = 0;
  rShooter.aimWorldX = 600;
  rShooter.aimWorldY = 250;
  rShooter.firing = true;
  stepFor(e1, 0.25, 0.025);
  rShooter.firing = false;
  assert.ok(e1.areaEffects.some((fx) => fx.kind === 'ricochet_spark'), 'ricochet should spark on wall bounce');

  // Boomerang reverses toward shooter
  const e2 = new GameEngine(makeArena(), {}, true);
  e2.initializeWorld(false);
  const boomCustom = makeCustom({ boomerangBullets: { enabled: true, returnAt: 0.2 } }, { bulletLifespan: 1.5, reloadTime: 2 });
  const bShooter = e2.spawnPlayer('Boom', boomCustom.id, 'blue', boomCustom);
  bShooter.x = 400;
  bShooter.y = 400;
  bShooter.angle = 0;
  bShooter.aimWorldX = 800;
  bShooter.aimWorldY = 400;
  bShooter.barrelTimers[0] = 2;
  bShooter.firing = true;
  stepFor(e2, 0.1, 0.025);
  bShooter.firing = false;
  stepFor(e2, 0.55, 0.025);
  assert.ok(e2.projectiles.some((p) => p.active && p.boomerangReturning), 'boomerang should enter returning state');

  // Gravity + Glitch + Cluster + Delayed Detonation on impact
  const e3 = new GameEngine(makeArena(), {}, true);
  e3.initializeWorld(false);
  const fxCustom = makeCustom({
    gravityBullets: { enabled: true, radius: 180, strength: 300, duration: 2 },
    glitchBullets: { enabled: true, duration: 2 },
    clusterBullets: { enabled: true, count: 5, damageRatio: 0.35 },
    delayedDetonation: { enabled: true, delay: 0.4, radius: 120, damage: 60 },
  }, { reloadTime: 2 });
  const fShooter = e3.spawnPlayer('Fx', fxCustom.id, 'blue', fxCustom);
  fShooter.x = 400;
  fShooter.y = 400;
  fShooter.angle = 0;
  fShooter.aimWorldX = 700;
  fShooter.aimWorldY = 400;

  const target = e3.spawnBot('passive', 'easy');
  target.invincibleTimer = 0;
  target.teamId = 'enemy_team';
  target.x = 490;
  target.y = 400;
  target.hp = 600;
  target.maxHp = 600;
  const hpAfterHit = { val: 600 };

  fShooter.barrelTimers[0] = 2;
  fShooter.firing = true;
  stepFor(e3, 0.25, 0.025);
  fShooter.firing = false;
  hpAfterHit.val = target.hp;

  assert.ok((target.glitchTimer ?? 0) > 0, 'glitch bullets should set glitchTimer');
  assert.ok(e3.gravityWells.length >= 1, 'gravity bullets should create a gravity well');
  assert.ok(e3.projectiles.filter((p) => p.active && p.isSubProjectile).length >= 3, 'cluster bullets should spawn radial sub-munitions');
  assert.ok(e3.delayedCharges.length >= 1, 'delayed detonation should plant a charge');

  // Advance past fuse delay
  stepFor(e3, 0.55, 0.05);
  assert.equal(e3.delayedCharges.length, 0, 'delayed charge should detonate and clear');
  assert.ok(target.hp < hpAfterHit.val, 'delayed detonation should deal damage on expiry');
});

test('Damage Aura, Shield Generator, Death Explosion, Teleportation, Decoy, Repair Drones, Mine Layer, Orbiting Shards, Interceptors', () => {
  const engine = new GameEngine(makeArena(), {}, true);
  engine.initializeWorld(false);
  const supCustom = makeCustom({
    damageAura: { enabled: true, radius: 150, dps: 80 },
    shieldGenerator: { enabled: true, radius: 220, shieldAmount: 100, regenPerSec: 120 },
    deathExplosion: { enabled: true, radius: 200, damage: 120 },
    teleportation: { enabled: true, cooldown: 2, distance: 150 },
    decoyGenerator: { enabled: true, cooldown: 0.4, duration: 5, maxDecoys: 2 },
    repairDrones: { enabled: true, maxDrones: 2, healPerSec: 40, range: 260 },
    mineLayer: { enabled: true, interval: 0.4, maxMines: 2, triggerRadius: 60, explosionRadius: 120, damage: 80 },
    orbitingShards: { enabled: true, count: 4, radius: 60, damage: 25 },
    projectileInterceptors: { enabled: true, count: 4, radius: 55, rechargeTime: 1.5 },
  });

  const owner = engine.spawnPlayer('Sup', supCustom.id, 'blue', supCustom);
  owner.invincibleTimer = 0;
  owner.x = 500;
  owner.y = 500;
  owner.aimWorldX = 750;
  owner.aimWorldY = 500;
  owner.moveX = 1;
  const startX = owner.x;

  const ally = engine.spawnFriendlyBot(owner.teamId, 'blue', 540, 500, true);
  const allyStartHp = ally.hp;

  const enemy = engine.spawnBot('passive', 'easy');
  enemy.invincibleTimer = 0;
  enemy.teamId = 'enemy_team';
  enemy.x = 560;
  enemy.y = 500;
  enemy.hp = 500;
  enemy.maxHp = 500;

  owner.decoyTimer = 0.05;
  owner.mineTimer = 0.05;
  stepFor(engine, 1.1, 0.05);

  assert.ok(owner.x > startX + 80, 'teleportation should warp owner forward');
  assert.ok((ally.shieldHp ?? 0) > 0, 'shield generator should shield nearby friendly ally');
  assert.ok(ally.hp > allyStartHp, 'repair drones should heal injured ally');
  assert.ok(enemy.hp < 500, 'damage aura / orbiting shards should damage enemy');
  assert.ok(engine.decoys.length >= 1 && engine.decoys.length <= 2, 'decoy generator respects maxDecoys');
  assert.ok(engine.repairDrones.length >= 1 && engine.repairDrones.length <= 2, 'repair drones respect maxDrones');
  assert.ok(engine.mines.length >= 0 && engine.mines.length <= 2, 'mine layer respects maxMines');

  // Verify shield absorbs damage before HP
  const preShield = ally.shieldHp ?? 0;
  const preHp = ally.hp;
  engine.triggerExplosion(ally.x, ally.y, 120, Math.min(30, preShield), enemy);
  assert.ok((ally.shieldHp ?? 0) < preShield, 'shield should absorb explosion damage');
  assert.equal(ally.hp, preHp, 'ally HP stays intact when shield covers full hit');

  // Verify Death Explosion damages nearby enemies
  const preDeathEnemyHp = enemy.hp;
  enemy.x = owner.x + 60;
  enemy.y = owner.y;
  owner.hp = 0;
  stepFor(engine, 0.05, 0.05);
  assert.ok(enemy.hp < preDeathEnemyHp, 'deathExplosion should damage nearby enemy when owner dies');

  // Verify Projectile Interceptors destroy incoming enemy bullet
  const intCustom = makeCustom({ projectileInterceptors: { enabled: true, count: 6, radius: 50, rechargeTime: 1.5 } });
  const defender = engine.spawnPlayer('Def', intCustom.id, 'blue', intCustom);
  defender.x = 400;
  defender.y = 400;
  stepFor(engine, 0.05, 0.05);
  // Spawn an enemy bullet right on top of the first interceptor orb
  const orbAngle = defender.interceptorAngle ?? 0;
  const ox = defender.x + Math.cos(orbAngle) * 50;
  const oy = defender.y + Math.sin(orbAngle) * 50;
  const proj = engine.projectiles.find((p) => !p.active)!;
  proj.active = true;
  proj.ownerId = 'enemy_shooter';
  proj.teamId = 'enemy_team';
  proj.type = 'bullet';
  proj.x = ox;
  proj.y = oy;
  proj.vx = 0;
  proj.vy = 0;
  proj.radius = 8;
  proj.hp = 10;
  proj.maxHp = 10;
  proj.age = 0;
  proj.lifespan = 2;
  stepFor(engine, 0.05, 0.05);
  assert.equal(proj.active, false, 'projectile interceptor orb should destroy incoming enemy bullet');
});

test('Drone Healing Aura heals ONLY friendly drones/swarms/minions and NEVER tanks or shapes', () => {
  const engine = new GameEngine(makeArena(), {}, true);
  engine.initializeWorld(false);
  const custom = makeCustom({
    droneHealingAura: { enabled: true, radius: 200, healPerSec: 60 },
  });
  const owner = engine.spawnPlayer('DroneDoc', custom.id, 'blue', custom);
  owner.x = 500;
  owner.y = 500;

  const ally = engine.spawnFriendlyBot(owner.teamId, 'blue', 540, 500, true);
  const controlAlly = engine.spawnFriendlyBot(owner.teamId, 'blue', 1200, 1200, true);
  const allyStartHp = ally.hp;
  const controlStartHp = controlAlly.hp;

  const shape = engine.spawnRandomShape('square', 400, 560);
  shape.hp = shape.maxHp * 0.5;
  const shapeStartHp = shape.hp;

  const drone = engine.projectiles.find((p) => !p.active)!;
  drone.active = true;
  drone.ownerId = owner.id;
  drone.teamId = owner.teamId;
  drone.teamColor = owner.teamColor;
  drone.type = 'drone';
  drone.x = 530;
  drone.y = 500;
  drone.vx = 0;
  drone.vy = 0;
  drone.hp = 20;
  drone.maxHp = 100;
  drone.age = 0;
  drone.lifespan = 10;

  stepFor(engine, 0.5, 0.05);

  assert.ok(drone.hp > 20, 'friendly drone should be healed by Drone Healing Aura');
  // Friendly tank inside aura must match exact natural regen of control tank far outside aura (0 bonus healing!)
  assert.ok(Math.abs((ally.hp - allyStartHp) - (controlAlly.hp - controlStartHp)) < 0.01, 'friendly tank must NOT be healed by Drone Healing Aura');
  assert.equal(shape.hp, shapeStartHp, 'shape must NOT be healed by Drone Healing Aura');
});

test('Barrel disableManualFire, autoFire, and 1-4 Barrel Tank Turrets use own powers (not parent tank)', () => {
  const engine = new GameEngine(makeArena(), {}, true);
  engine.initializeWorld(false);

  // disableManualFire prevents player firing when autoFire is false
  const noManual = makeCustom({}, { autoFire: false, disableManualFire: true, reloadTime: 0.1 });
  const p1 = engine.spawnPlayer('NoMan', noManual.id, 'blue', noManual);
  p1.firing = true;
  p1.autoFire = true;
  stepFor(engine, 0.4, 0.05);
  assert.equal(engine.projectiles.filter((p) => p.active && p.ownerId === p1.id).length, 0, 'disableManualFire must block manual & global autoFire');

  // Arras/Diep Tank Turret counts 1, 2, 3, 4: does NOT inherit parent tank powers; uses its own powers
  for (const cnt of [1, 2, 3, 4] as const) {
    const eng = new GameEngine(makeArena(), {}, true);
    eng.initializeWorld(false);
    const turretTank = makeCustom(
      { poisonBullets: { enabled: true, dps: 25, duration: 3, stacks: false, color: '#84cc16' } },
      {
        isAutoTurret: true,
        shape: 'auto_turret',
        autoFire: true,
        turretBarrelCount: cnt,
        reloadTime: 5,
        delay: 0,
        powers: { freezingBullets: { enabled: true, slowAmount: 0.4, duration: 2 } },
      },
    );
    const p = eng.spawnPlayer(`Turret${cnt}`, turretTank.id, 'blue', turretTank);
    const enemy = eng.spawnBot('passive', 'easy');
    enemy.teamId = 'enemy_team';
    enemy.x = p.x + 180;
    enemy.y = p.y;
    p.barrelTimers[0] = 5;
    stepFor(eng, 0.05, 0.05);
    const shots = eng.projectiles.filter((pr) => pr.active && pr.ownerId === p.id && pr.fromTurret);
    assert.equal(shots.length, cnt, `${cnt}-barrel turret should fire ${cnt} projectile(s)`);
    assert.ok(shots.every((s) => (s.freezeDuration ?? 0) > 0), 'turret shots must apply turret bullet powers');
    assert.ok(shots.every((s) => !(s.poisonDuration ?? 0)), 'turret shots must NOT inherit parent tank poisonBullets');
  }
});

test('Multiplayer snapshot includes v1.1 fields and old saved tanks remain compatible', () => {
  const engine = new GameEngine(makeArena(), {}, true);
  engine.initializeWorld(false);
  const custom = makeCustom({ mineLayer: { enabled: true, interval: 1.2, maxMines: 2, triggerRadius: 40, explosionRadius: 80, damage: 50 } });
  const snapPlayer = engine.spawnPlayer('Snap', custom.id, 'blue', custom);
  snapPlayer.mineTimer = 0.05;
  stepFor(engine, 0.2, 0.05);
  const snap = engine.serializeSnapshot();
  assert.ok(Array.isArray(snap.mines));
  assert.ok(Array.isArray(snap.decoys));
  assert.ok(Array.isArray(snap.repairDrones));
  assert.ok(Array.isArray(snap.gravityWells));
  assert.ok(Array.isArray(snap.delayedCharges));
  assert.ok(snap.mines.length >= 1);

  // Backward compatibility: old saved tank without v1.1 powers or turretBarrelCount loads cleanly
  const oldTank: TankClassConfig = structuredClone(TANK_CLASSES.tank);
  oldTank.id = 'old_saved_tank';
  oldTank.isCustom = true;
  delete (oldTank as { powers?: unknown }).powers;
  delete oldTank.barrels[0].disableManualFire;
  delete oldTank.barrels[0].turretBarrelCount;
  const sanitized = validateAndSanitizeTankConfig(oldTank);
  assert.ok(sanitized.valid && sanitized.config);
  assert.equal(Boolean(sanitized.config.barrels[0].disableManualFire), false);
  assert.equal(sanitized.config.powers?.freezingBullets, undefined);
});

test('Mini-tank turrets: Auto Fire OFF by default, custom size & barrels, no nested turrets, mounted firing', () => {
  const engine = new GameEngine(makeArena(), {}, true);
  engine.initializeWorld(false);

  // Turret with autoFire: false MUST NOT auto-fire on its own
  const manualTurret = makeCustom(
    { poisonBullets: { enabled: true, dps: 20, duration: 3, stacks: false, color: '#84cc16' } },
    {
      isAutoTurret: true,
      shape: 'auto_turret',
      autoFire: false,
      offsetX: 20,
      offsetY: 0,
      turretSize: 16,
      turretBodyColor: '#ef4444',
      turretBodyOutlineColor: '#7f1d1d',
      powers: { chainLightning: { enabled: true, range: 150, maxHops: 2, damageRatio: 0.5 } },
      turretBarrels: [
        {
          ...structuredClone(TANK_CLASSES.tank.barrels[0]),
          id: 'sub1',
          angleOffset: 0,
          length: 20,
          width: 10,
          reloadTime: 0.12,
          autoFire: false,
        },
        {
          ...structuredClone(TANK_CLASSES.tank.barrels[0]),
          id: 'sub2',
          angleOffset: Math.PI,
          length: 18,
          width: 8,
          reloadTime: 0.12,
          autoFire: false,
          powers: {
            chainLightning: { enabled: false, range: 150, maxHops: 2, damageRatio: 0.5 },
            freezingBullets: { enabled: true, slowAmount: 0.4, duration: 2 },
          },
        },
      ],
    },
  );
  const sanitized = validateAndSanitizeTankConfig(manualTurret);
  assert.ok(sanitized.valid && sanitized.config);
  assert.equal(sanitized.config.barrels[0].turretSize, 16);
  assert.equal(sanitized.config.barrels[0].turretBodyColor, '#ef4444');
  assert.equal(sanitized.config.barrels[0].turretBarrels?.length, 2);
  assert.equal(sanitized.config.barrels[0].autoFire, false);

  const p = engine.spawnPlayer('MiniTurret', sanitized.config.id, 'blue', sanitized.config);
  stepFor(engine, 0.5, 0.05);
  assert.equal(
    engine.projectiles.filter((pr) => pr.active && pr.ownerId === p.id).length,
    0,
    'turret with autoFire OFF must not fire when player is not firing',
  );

  // When player manually fires, sub1 uses turret chainLightning, sub2 overrides with freezingBullets, neither inherits parent poison
  p.firing = true;
  stepFor(engine, 0.2, 0.05);
  const fired = engine.projectiles.filter((pr) => pr.active && pr.ownerId === p.id && pr.fromTurret);
  assert.ok(fired.length >= 2, 'both custom mini-tank turret barrels should fire');
  assert.ok(fired.some((pr) => (pr.chainHops ?? 0) > 0 && !(pr.freezeDuration ?? 0)), 'sub1 should use turret chainLightning');
  assert.ok(fired.some((pr) => (pr.freezeDuration ?? 0) > 0 && !(pr.chainHops ?? 0)), 'sub2 should override with freezingBullets');
  assert.ok(fired.every((pr) => !(pr.poisonDuration ?? 0)), 'turret sub-barrels must NOT inherit parent tank poisonBullets');

  // Nested auto_turret inside turretBarrels is sanitized back to rect
  const nested = structuredClone(manualTurret);
  nested.barrels[0].turretBarrels![0].shape = 'auto_turret';
  nested.barrels[0].turretBarrels![0].isAutoTurret = true;
  const nestedRes = validateAndSanitizeTankConfig(nested);
  assert.ok(nestedRes.valid && nestedRes.config);
  assert.equal(nestedRes.config.barrels[0].turretBarrels![0].shape, 'rect');
  assert.equal(nestedRes.config.barrels[0].turretBarrels![0].isAutoTurret, false);
});

test('None of the passive powers make bullets bigger (including min-size split/cluster children)', () => {
  const baseTank = makeCustom({}, { width: 6, bulletSize: 3, bulletSizeOverride: true, reloadTime: 0.1 });
  const poweredTank = makeCustom(
    {
      freezingBullets: { enabled: true, slowAmount: 0.4, duration: 2 },
      chainLightning: { enabled: true, range: 160, maxHops: 2, damageRatio: 0.5 },
      splittingBullets: { enabled: true, count: 3, damageRatio: 0.45 },
      vampireBullets: { enabled: true, healRatio: 0.2 },
      gravityBullets: { enabled: true, radius: 140, strength: 200, duration: 2 },
      glitchBullets: { enabled: true, duration: 2 },
      delayedDetonation: { enabled: true, delay: 0.8, radius: 80, damage: 40 },
      boomerangBullets: { enabled: true, returnAt: 0.4 },
      poisonBullets: { enabled: true, dps: 12, duration: 2, stacks: false, color: '#84cc16' },
      explodingBullets: { enabled: true, radius: 80, damage: 30, color: '#3b82f6', triggerOn: 'hit', friendlyFire: false },
    },
    { width: 6, bulletSize: 3, bulletSizeOverride: true, reloadTime: 0.1 },
  );

  const eng = new GameEngine(makeArena(), {}, true);
  eng.initializeWorld(false);
  const pBase = eng.spawnPlayer('Base', baseTank.id, 'blue', baseTank);
  const pPow = eng.spawnPlayer('Powered', poweredTank.id, 'blue', poweredTank);
  pBase.x = 300;
  pBase.y = 300;
  pPow.x = 700;
  pPow.y = 300;
  pBase.firing = true;
  pPow.firing = true;
  pBase.barrelTimers[0] = 1;
  pPow.barrelTimers[0] = 1;
  stepFor(eng, 0.05, 0.05);

  const baseShot = eng.projectiles.find((pr) => pr.active && pr.ownerId === pBase.id);
  const powShot = eng.projectiles.find((pr) => pr.active && pr.ownerId === pPow.id);
  assert.ok(baseShot && powShot);
  assert.equal(powShot.radius, baseShot.radius, 'passive powers must never increase projectile radius');
  assert.equal(powShot.radius, 3);

  // Trigger split on minimum-size bullet (radius 3) and verify children are <= 3
  const target = eng.spawnBot('passive', 'easy');
  target.teamId = 'enemy_team';
  target.x = pPow.x + 55;
  target.y = pPow.y;
  target.hp = 500;
  target.maxHp = 500;
  stepFor(eng, 0.15, 0.025);
  const allPowShots = eng.projectiles.filter((pr) => pr.active && pr.ownerId === pPow.id);
  assert.ok(allPowShots.every((pr) => pr.radius <= baseShot.radius), 'split children must never exceed parent bullet radius');
});

test('Default Tank turret defaults & stat isolation, per-barrel bullet powers, and bulletOnly sanitizer', () => {
  const defaultBarrel = TANK_CLASSES.tank.barrels[0];
  const turret = createDefaultTankTurret('t_def');
  assert.equal(turret.shape, 'auto_turret');
  assert.equal(turret.isAutoTurret, true);
  assert.equal(turret.autoFire, false);
  assert.equal(turret.powers, undefined);
  const tb0 = turret.turretBarrels?.[0];
  assert.ok(tb0);
  assert.equal(tb0.length, defaultBarrel.length);
  assert.equal(tb0.width, defaultBarrel.width);
  assert.equal(tb0.reloadTime, defaultBarrel.reloadTime);
  assert.equal(tb0.bulletSpeed, defaultBarrel.bulletSpeed);
  assert.equal(tb0.damageMultiplier, defaultBarrel.damageMultiplier);
  assert.equal(tb0.penetration, defaultBarrel.penetration);
  assert.equal(tb0.autoFire, false);
  assert.equal(tb0.powers, undefined);

  const dualTurretBarrels = createDefaultTurretBarrels(2);
  assert.equal(dualTurretBarrels.length, 2);
  assert.equal(dualTurretBarrels[0].width, defaultBarrel.width);
  assert.equal(dualTurretBarrels[0].length, defaultBarrel.length);

  // Turret stats must NOT inherit parent tank class multipliers or player stat points
  const buffedTank: TankClassConfig = {
    ...makeCustom({
      poisonBullets: { enabled: true, dps: 40, duration: 3, stacks: false, color: '#84cc16' },
    }),
    bulletDamageMultiplier: 3,
    bulletSpeedMultiplier: 2,
    bulletPenetrationMultiplier: 2.5,
    bulletSizeMultiplier: 2,
    reloadMultiplier: 2.5,
    bulletColor: '#ff00ff',
    bulletShape: 'star',
    abilities: [
      { id: 'ab_homing', type: 'homing', activation: 'passive', enabled: true, cooldown: 0, duration: 0, radius: 300, strength: 6, color: '#ffffff' },
    ],
    barrels: [
      {
        ...structuredClone(defaultBarrel),
        id: 'main_b',
        length: 80,
        width: 40,
        reloadTime: 0.5,
        powers: {
          poisonBullets: { enabled: false, dps: 40, duration: 3, stacks: false, color: '#84cc16' },
          freezingBullets: { enabled: true, slowAmount: 0.5, duration: 2 },
        },
      },
      {
        ...structuredClone(defaultBarrel),
        id: 'side_b',
        reloadTime: 0.5,
      },
      turret,
    ],
  };

  // Control vanilla Default Tank with 0 stat points
  const ctrlEng = new GameEngine(makeArena(), {}, true);
  ctrlEng.initializeWorld(false);
  const ctrlP = ctrlEng.spawnPlayer('Ctrl', 'tank', 'blue');
  ctrlP.firing = true;
  ctrlP.barrelTimers[0] = 1;
  stepFor(ctrlEng, 0.05, 0.05);
  const ctrlShot = ctrlEng.projectiles.find((pr) => pr.active && pr.ownerId === ctrlP.id);
  assert.ok(ctrlShot);

  const eng = new GameEngine(makeArena(), {}, true);
  eng.initializeWorld(false);
  const p = eng.spawnPlayer('Buffed', buffedTank.id, 'blue', buffedTank);
  p.stats.bulletDamage = 7;
  p.stats.bulletSpeed = 7;
  p.stats.bulletPenetration = 7;
  p.firing = true;
  p.barrelTimers[0] = 1;
  p.barrelTimers[1] = 1;
  p.turretSubTimers = { '2:0': 1 };
  stepFor(eng, 0.05, 0.05);

  const mainShot = eng.projectiles.find((pr) => pr.active && pr.ownerId === p.id && !pr.fromTurret && pr.barrelIdx === 0);
  const sideShot = eng.projectiles.find((pr) => pr.active && pr.ownerId === p.id && !pr.fromTurret && pr.barrelIdx === 1);
  const turretShot = eng.projectiles.find((pr) => pr.active && pr.ownerId === p.id && pr.fromTurret);
  assert.ok(mainShot && sideShot && turretShot);

  // Per-barrel bullet power overrides on regular barrels
  assert.ok((mainShot.freezeDuration ?? 0) > 0, 'main barrel should gain its own freezingBullets');
  assert.ok(!(mainShot.poisonDuration ?? 0), 'main barrel should disable tank poisonBullets');
  assert.ok((sideShot.poisonDuration ?? 0) > 0, 'side barrel should keep tank poisonBullets');
  assert.ok(!(sideShot.freezeDuration ?? 0), 'side barrel must NOT get main barrel freezingBullets');

  // Turret matches Default Tank shot stats, shape, color, and lacks parent abilities/powers
  assert.equal(turretShot.radius, ctrlShot.radius, 'turret bullet radius must match Default Tank');
  assert.equal(turretShot.damage, ctrlShot.damage, 'turret bullet damage must match Default Tank');
  assert.equal(turretShot.hp, ctrlShot.hp, 'turret bullet penetration/hp must match Default Tank');
  assert.ok(Math.abs(turretShot.speed - ctrlShot.speed) < 0.01, 'turret bullet speed must match Default Tank');
  assert.notEqual(turretShot.shape, 'star', 'turret bullet must NOT inherit parent bulletShape');
  assert.notEqual(turretShot.color, '#ff00ff', 'turret bullet must NOT inherit parent bulletColor');
  assert.equal(turretShot.behavior, 'standard', 'turret must NOT inherit parent homing ability');
  assert.ok(!(turretShot.poisonDuration ?? 0), 'turret must NOT inherit parent poisonBullets');

  // sanitizePowersConfig(..., true) strips stealth and tank/support effects
  const mixed = sanitizePowersConfig(
    {
      freezingBullets: { enabled: true, slowAmount: 0.4, duration: 2 },
      explodingBullets: { enabled: true, radius: 90, damage: 40, color: '#3b82f6', triggerOn: 'hit', friendlyFire: false },
      stealth: { enabled: true, delay: 1, transparency: 0.5, fadeSpeed: 1, allowMoveWhileStealthed: false, moveGraceDuration: 2, breakOnFire: true },
      damageAura: { enabled: true, radius: 120, dps: 20 },
      droneHealingAura: { enabled: true, radius: 140, healPerSec: 25 },
      mineLayer: { enabled: true, interval: 2, maxMines: 3, triggerRadius: 40, explosionRadius: 80, damage: 50 },
    },
    true,
  );
  assert.ok(mixed?.freezingBullets?.enabled);
  assert.ok(mixed?.explodingBullets?.enabled);
  assert.equal(mixed?.stealth, undefined);
  assert.equal(mixed?.damageAura, undefined);
  assert.equal(mixed?.droneHealingAura, undefined);
  assert.equal(mixed?.mineLayer, undefined);
});


