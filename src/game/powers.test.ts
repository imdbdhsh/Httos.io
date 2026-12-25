import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_ARENA_SIZES, DEFAULT_MOBILE_LAYOUT } from './constants.ts';
import { GameEngine } from './engine.ts';
import { computeBulletStats, createDefaultStats } from './progression.ts';
import { validateAndSanitizeTankConfig } from './tanks.ts';
import { sanitizeMobileLayout } from '../storage/saveSystem.ts';
import type { ArenaConfig, BarrelConfig, TankClassConfig } from '../types/game.ts';

function makeSandboxConfig(): ArenaConfig {
  return {
    mode: 'sandbox',
    width: DEFAULT_ARENA_SIZES.small,
    height: DEFAULT_ARENA_SIZES.small,
    xpMultiplier: 1,
    shapeDensity: 0,
    botCount: 0,
    botDifficulty: 'easy',
    bossEnabled: false,
    friendlyFire: false,
    allowCustomTanks: true,
    teamColors: ['blue', 'red'],
    obstaclesEnabled: false,
    mapTheme: 'classic',
    levelCap: 120,
  };
}

function makeBaseBarrel(patch: Partial<BarrelConfig> = {}): BarrelConfig {
  return {
    id: 'b1',
    angleOffset: 0,
    offsetX: 0,
    offsetY: 0,
    length: 44,
    width: 24,
    shape: 'rect',
    delay: 0,
    projectileType: 'bullet',
    weaponBehavior: 'standard',
    damageMultiplier: 1,
    reloadTime: 0.4,
    bulletSpeed: 500,
    bulletSize: 10,
    bulletLifespan: 1.5,
    penetration: 10,
    recoil: 0,
    spread: 0,
    burstCount: 1,
    projectileCount: 1,
    autoFire: false,
    ...patch,
  };
}

test('barrel width directly controls bullet size unless bulletSizeOverride is true', () => {
  const stats = createDefaultStats();
  const autoBarrel = makeBaseBarrel({ width: 32, bulletSize: 6, bulletSizeOverride: false });
  assert.equal(computeBulletStats(autoBarrel, stats).size, 16);

  const wideAuto = makeBaseBarrel({ width: 44, bulletSize: 6 });
  assert.equal(computeBulletStats(wideAuto, stats).size, 22);

  const overridden = makeBaseBarrel({ width: 32, bulletSize: 7.5, bulletSizeOverride: true });
  assert.equal(computeBulletStats(overridden, stats).size, 7.5);
});

test('validateAndSanitizeTankConfig preserves custom colors, bullet shape, and all 4 passive Powers', () => {
  const res = validateAndSanitizeTankConfig({
    name: 'Power Tank',
    bodyShape: 'hexagon',
    color: '#112233',
    outlineColor: '#445566',
    bulletColor: '#778899',
    bulletOutlineColor: '#aabbcc',
    bulletShape: 'star',
    barrels: [
      {
        id: 'b0',
        width: 28,
        bulletSizeOverride: true,
        bulletSize: 11,
        outlineColor: '#123456',
        bulletColor: '#ff00aa',
        bulletOutlineColor: '#660044',
        bulletShape: 'diamond',
      },
    ],
    powers: {
      explodingBullets: { enabled: true, radius: 999, damage: 80, color: '#00aaff', triggerOn: 'both', friendlyFire: true },
      poisonBullets: { enabled: true, dps: 22, duration: 5, color: '#84cc16', stacks: true },
      stealth: {
        enabled: true,
        delay: 0.5,
        transparency: 0.9,
        fadeSpeed: 2,
        allowMoveWhileStealthed: true,
        moveGraceDuration: 4,
        breakOnFire: false,
      },
      healingBullets: {
        enabled: true,
        healAmount: 25,
        scaleWithHealingPower: false,
        color: '#10b981',
        pierceAllies: true,
        canStillDamageEnemies: false,
      },
    },
  });

  assert.equal(res.valid, true);
  const cfg = res.config!;
  assert.equal(cfg.color, '#112233');
  assert.equal(cfg.outlineColor, '#445566');
  assert.equal(cfg.bulletColor, '#778899');
  assert.equal(cfg.bulletOutlineColor, '#aabbcc');
  assert.equal(cfg.bulletShape, 'star');
  assert.equal(cfg.barrels[0].bulletSizeOverride, true);
  assert.equal(cfg.barrels[0].bulletSize, 11);
  assert.equal(cfg.barrels[0].outlineColor, '#123456');
  assert.equal(cfg.barrels[0].bulletOutlineColor, '#660044');
  assert.equal(cfg.powers?.explodingBullets?.radius, 420); // clamped max
  assert.equal(cfg.powers?.explodingBullets?.triggerOn, 'both');
  assert.equal(cfg.powers?.explodingBullets?.color, '#00aaff');
  assert.equal(cfg.powers?.poisonBullets?.stacks, true);
  assert.equal(cfg.powers?.stealth?.allowMoveWhileStealthed, true);
  assert.equal(cfg.powers?.stealth?.moveGraceDuration, 4);
  assert.equal(cfg.powers?.healingBullets?.pierceAllies, true);
  assert.equal(cfg.powers?.healingBullets?.canStillDamageEnemies, false);
});

test('Exploding Bullets and Poison Bullets powers trigger on hit and expire with custom colors', () => {
  const customTank: TankClassConfig = {
    id: 'custom_exp_poison',
    name: 'Blast Venom',
    description: '',
    tier: 1,
    unlockLevel: 1,
    parentIds: [],
    upgradesTo: [],
    bodyShape: 'circle',
    bodySize: 24,
    speedMultiplier: 1,
    healthMultiplier: 1,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1,
    stealthFactor: 0,
    isCustom: true,
    bulletColor: '#ff5500',
    bulletOutlineColor: '#441100',
    bulletShape: 'diamond',
    barrels: [makeBaseBarrel({ width: 20, reloadTime: 0.2, bulletLifespan: 0.15, bulletSpeed: 400 })],
    powers: {
      explodingBullets: { enabled: true, radius: 120, damage: 40, color: '#ff3366', triggerOn: 'both', friendlyFire: false },
      poisonBullets: { enabled: true, dps: 15, duration: 4, color: '#84cc16', stacks: true },
    },
  };

  const engine = new GameEngine(makeSandboxConfig(), {}, true);
  engine.setActiveCustomTanks([customTank]);
  const shooter = engine.spawnPlayer('Shooter', customTank.id, 'blue');
  shooter.x = 1000;
  shooter.y = 1000;
  shooter.angle = 0;
  shooter.aimWorldX = 1200;
  shooter.aimWorldY = 1000;
  shooter.firing = true;
  shooter.barrelTimers = [1];

  const target = engine.spawnPlayer('Target', 'tank', 'red');
  target.x = 1085;
  target.y = 1000;
  target.invincibleTimer = 0;
  const startHp = target.hp;

  for (let i = 0; i < 8; i++) engine.step(1 / 60);

  assert.ok(target.hp < startHp - 40, 'Target should take bullet + explosion damage');
  assert.ok((target.poisonTimer ?? 0) > 0, 'Target should be poisoned');
  assert.ok((target.poisonDps ?? 0) >= 15, 'Poison DPS should match power');
  assert.ok(
    engine.areaEffects.some((fx) => fx.kind === 'explosion' && fx.color === '#ff3366'),
    'Explosion area effect should use custom color',
  );

  // Confirm snapshot preserves custom bullet outline color
  const snap = engine.serializeSnapshot();
  const shot = snap.projectiles.find((p) => p.ownerId === shooter.id);
  if (shot) {
    assert.equal(shot.outlineColor, '#441100');
  }

  // Test expire explosion with no target in path
  shooter.x = 500;
  shooter.y = 500;
  shooter.angle = Math.PI;
  shooter.aimWorldX = 200;
  shooter.aimWorldY = 500;
  shooter.barrelTimers = [1];
  engine.areaEffects = [];
  for (let i = 0; i < 20; i++) engine.step(1 / 60);
  assert.ok(
    engine.areaEffects.some((fx) => fx.kind === 'explosion' && fx.color === '#ff3366'),
    'Bullet with triggerOn=both should explode when expiring',
  );
});

test('Stealth power honors delay, transparency, and allowMoveWhileStealthed grace duration', () => {
  const stealthTank: TankClassConfig = {
    id: 'custom_ghost',
    name: 'Ghost',
    description: '',
    tier: 1,
    unlockLevel: 1,
    parentIds: [],
    upgradesTo: [],
    bodyShape: 'triangle',
    bodySize: 24,
    speedMultiplier: 1,
    healthMultiplier: 1,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1,
    stealthFactor: 0,
    isCustom: true,
    barrels: [makeBaseBarrel()],
    powers: {
      stealth: {
        enabled: true,
        delay: 0.4,
        transparency: 0.8, // target opacity 0.2
        fadeSpeed: 2.0,
        allowMoveWhileStealthed: true,
        moveGraceDuration: 0.5,
        breakOnFire: true,
      },
    },
  };

  const engine = new GameEngine(makeSandboxConfig(), {}, true);
  engine.setActiveCustomTanks([stealthTank]);
  const ghost = engine.spawnPlayer('Ghost', stealthTank.id, 'blue');
  ghost.x = 1000;
  ghost.y = 1000;
  ghost.firing = false;
  ghost.autoFire = false;

  // Before delay finishes, still fully opaque
  for (let i = 0; i < 15; i++) engine.step(1 / 60);
  assert.equal(ghost.opacity, 1);

  // Stay still long enough to reach target transparency (opacity ~0.2)
  for (let i = 0; i < 60; i++) engine.step(1 / 60);
  assert.ok(ghost.opacity <= 0.22, `Expected opacity <= 0.22, got ${ghost.opacity}`);

  // Start moving: should KEEP stealth during grace duration (0.5s)
  ghost.moveX = 1;
  for (let i = 0; i < 12; i++) engine.step(1 / 60);
  assert.ok(ghost.opacity <= 0.25, `Expected stealth preserved while moving during grace, got ${ghost.opacity}`);

  // Keep moving past grace duration: should fade back toward visible
  for (let i = 0; i < 45; i++) engine.step(1 / 60);
  assert.ok(ghost.opacity > 0.6, `Expected tank to reveal after move grace expires, got ${ghost.opacity}`);
});

test('Healing Bullets power heals teammates and respects canStillDamageEnemies=false', () => {
  const healerTank: TankClassConfig = {
    id: 'custom_power_medic',
    name: 'Power Medic',
    description: '',
    tier: 1,
    unlockLevel: 1,
    parentIds: [],
    upgradesTo: [],
    bodyShape: 'circle',
    bodySize: 24,
    speedMultiplier: 1,
    healthMultiplier: 1,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1,
    stealthFactor: 0,
    isCustom: true,
    isHealer: true,
    barrels: [makeBaseBarrel({ width: 20, reloadTime: 0.25, bulletSpeed: 500, isHealing: false })],
    powers: {
      healingBullets: {
        enabled: true,
        healAmount: 24,
        scaleWithHealingPower: false,
        color: '#22c55e',
        pierceAllies: true,
        canStillDamageEnemies: false,
      },
    },
  };

  const cfg = makeSandboxConfig();
  cfg.mode = 'two_teams';
  const engine = new GameEngine(cfg, {}, true);
  engine.setActiveCustomTanks([healerTank]);
  const medic = engine.spawnPlayer('Medic', healerTank.id, 'blue');
  medic.teamId = 'team_blue';
  medic.teamColor = 'blue';
  medic.x = 1000;
  medic.y = 1000;
  medic.angle = 0;
  medic.aimWorldX = 1300;
  medic.aimWorldY = 1000;
  medic.firing = true;
  medic.barrelTimers = [1];

  const ally = engine.spawnPlayer('Ally', 'tank', 'blue');
  ally.teamId = 'team_blue';
  ally.teamColor = 'blue';
  ally.x = 1080;
  ally.y = 1000;
  ally.hp = ally.maxHp * 0.4;
  ally.invincibleTimer = 0;
  const allyStartHp = ally.hp;

  const enemy = engine.spawnPlayer('Enemy', 'tank', 'red');
  enemy.teamId = 'team_red';
  enemy.teamColor = 'red';
  enemy.x = 1150;
  enemy.y = 1000;
  enemy.invincibleTimer = 0;
  const enemyStartHp = enemy.hp;

  for (let i = 0; i < 20; i++) engine.step(1 / 60);

  assert.ok(ally.hp > allyStartHp, `Expected ally to be healed (${allyStartHp} -> ${ally.hp})`);
  assert.ok(enemy.hp >= enemyStartHp, `Expected enemy not to be damaged when canStillDamageEnemies=false (${enemyStartHp} -> ${enemy.hp})`);
});

test('sanitizeMobileLayout preserves custom positions/scales and clamps invalid values', () => {
  const layout = sanitizeMobileLayout({
    moveJoystick: { x: 22, y: 74, scale: 1.35 },
    aimJoystick: { x: 999, y: -20, scale: 5 },
  });
  assert.deepEqual(layout.moveJoystick, { x: 22, y: 74, scale: 1.35 });
  assert.deepEqual(layout.aimJoystick, { x: 96, y: 4, scale: 1.8 });
  assert.deepEqual(layout.abilityButtons, DEFAULT_MOBILE_LAYOUT.abilityButtons);
  assert.deepEqual(layout.statusHud, DEFAULT_MOBILE_LAYOUT.statusHud);
});

test('Stealth supports 99.5% transparency, ignoreBulletHits, and shareBulletVisibility', () => {
  const stealthTank: TankClassConfig = {
    id: 'custom_phantom_995',
    name: 'Phantom 99.5',
    description: '',
    tier: 1,
    unlockLevel: 1,
    parentIds: [],
    upgradesTo: [],
    bodyShape: 'triangle',
    bodySize: 24,
    speedMultiplier: 1,
    healthMultiplier: 1,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1,
    stealthFactor: 0,
    isCustom: true,
    barrels: [makeBaseBarrel({ reloadTime: 0.25, bulletSpeed: 300, recoil: 0 })],
    powers: {
      stealth: {
        enabled: true,
        delay: 0.1,
        transparency: 0.995, // target opacity 0.005
        fadeSpeed: 4.0,
        allowMoveWhileStealthed: true,
        moveGraceDuration: 2.0,
        breakOnFire: false,
        ignoreBulletHits: true,
        shareBulletVisibility: true,
      },
    },
  };

  const validated = validateAndSanitizeTankConfig(stealthTank);
  assert.ok(validated.valid && validated.config);
  assert.equal(validated.config.powers?.stealth?.transparency, 0.995);
  assert.equal(validated.config.powers?.stealth?.ignoreBulletHits, true);
  assert.equal(validated.config.powers?.stealth?.shareBulletVisibility, true);
  assert.equal(validated.config.powers?.stealth?.breakOnFire, false);

  const engine = new GameEngine(makeSandboxConfig(), {}, true);
  engine.setActiveCustomTanks([validated.config]);
  const phantom = engine.spawnPlayer('Phantom', validated.config.id, 'blue');
  phantom.x = 1000;
  phantom.y = 1000;
  phantom.invincibleTimer = 0;

  // Fade all the way to 99.5% transparent (opacity ~0.005)
  for (let i = 0; i < 45; i++) engine.step(1 / 60);
  assert.ok(
    Math.abs(phantom.opacity - 0.005) < 0.001,
    `Expected opacity ~0.005 at 99.5% transparency, got ${phantom.opacity}`,
  );

  // Firing while breakOnFire=false keeps stealth AND fired bullet shares opacity 0.005
  phantom.firing = true;
  phantom.barrelTimers = [1];
  engine.step(1 / 60);
  assert.ok(phantom.opacity <= 0.01, `Firing should not break stealth when breakOnFire=false, got ${phantom.opacity}`);
  const bullet = engine.projectiles.find((p) => p.active && p.ownerId === phantom.id);
  assert.ok(bullet, 'Expected bullet to be fired');
  assert.equal(bullet.shareOpacity, true);
  assert.ok(
    bullet.opacity !== undefined && Math.abs(bullet.opacity - 0.005) < 0.001,
    `Expected bullet opacity ~0.005, got ${bullet.opacity}`,
  );

  const snap = engine.serializeSnapshot();
  const snapBullet = snap.projectiles.find((p) => p.ownerId === phantom.id);
  assert.ok(snapBullet && snapBullet.opacity === 0.005, `Expected snapshot bullet opacity 0.005, got ${snapBullet?.opacity}`);

  // Incoming enemy bullet hit must NOT break stealth when ignoreBulletHits=true
  phantom.firing = false;
  phantom.teamId = 'blue_team';
  const phantomHpBefore = phantom.hp;
  const attacker = engine.spawnPlayer('Attacker', 'tank', 'red');
  attacker.teamId = 'red_team';
  attacker.teamColor = 'red';
  attacker.invincibleTimer = 0;
  attacker.x = phantom.x - 45;
  attacker.y = phantom.y;
  attacker.angle = 0;
  attacker.aimWorldX = phantom.x;
  attacker.aimWorldY = phantom.y;
  attacker.firing = true;
  attacker.barrelTimers = [1];
  for (let i = 0; i < 6; i++) {
    engine.step(1 / 60);
    attacker.firing = false;
  }
  assert.ok(phantom.hp < phantomHpBefore, 'Expected enemy bullet to hit phantom');
  assert.ok(
    phantom.opacity <= 0.01,
    `Enemy bullet hit must not reveal tank when ignoreBulletHits=true, got ${phantom.opacity}`,
  );
  // Existing shared bullet stays synced with owner opacity
  if (bullet.active) {
    assert.ok(bullet.opacity !== undefined && Math.abs(bullet.opacity - phantom.opacity) < 0.001);
  }

  // Control check: default ignoreBulletHits=false STILL breaks stealth on hit
  const revealTank: TankClassConfig = {
    ...structuredClone(validated.config),
    id: 'custom_reveal_on_hit',
    powers: {
      stealth: {
        ...validated.config.powers!.stealth!,
        ignoreBulletHits: false,
      },
    },
  };
  engine.setActiveCustomTanks([validated.config, revealTank]);
  const target = engine.spawnPlayer('RevealMe', revealTank.id, 'green');
  target.teamId = 'green_team';
  target.x = 1200;
  target.y = 1200;
  target.invincibleTimer = 0;
  for (let i = 0; i < 45; i++) engine.step(1 / 60);
  assert.ok(target.opacity <= 0.01);
  const targetHpBefore = target.hp;
  attacker.x = target.x - 45;
  attacker.y = target.y;
  attacker.angle = 0;
  attacker.aimWorldX = target.x;
  attacker.aimWorldY = target.y;
  attacker.firing = true;
  attacker.barrelTimers = [1];
  for (let i = 0; i < 4; i++) {
    engine.step(1 / 60);
    attacker.firing = false;
  }
  assert.ok(target.hp < targetHpBefore, 'Expected enemy bullet to hit control target');
  assert.ok(target.opacity >= 0.25, `Expected default ignoreBulletHits=false to reveal tank on hit, got ${target.opacity}`);
});

