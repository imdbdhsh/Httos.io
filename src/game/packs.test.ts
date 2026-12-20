import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ARENA_SIZES,
  DEFAULT_BOT_COUNTS,
  DEFAULT_CONFIGURED_LEVEL_LIMIT,
  HARD_MAX_PLAYER_LEVEL,
} from './constants.ts';
import { GameEngine } from './engine.ts';
import {
  DEFAULT_PACK_ID,
  addUpgradeLink,
  buildTankRegistry,
  computeEffectiveLevelLimit,
  computePackServerMetadata,
  copyTankBlueprint,
  createPack,
  deletePackFromList,
  deleteTankFromPack,
  duplicatePack,
  duplicateTankInPack,
  exportPackJson,
  importPackJson,
  moveTankToPack,
  pasteTankIntoPack,
  renamePack,
  replaceTankInPack,
  toggleStarterTank,
} from './packs.ts';
import {
  applyXpAndLevelUp,
  createDefaultStats,
  getAvailableEvolutions,
  setTankLevelDirectly,
  xpRequiredForLevel,
} from './progression.ts';
import { TANK_CLASSES } from './tanks.ts';
import { mergeSaveWithDefaults } from '../storage/saveSystem.ts';
import type { TankClassConfig, TankEntity } from '../types/game.ts';

function makeCustomTank(overrides: Partial<TankClassConfig> = {}): TankClassConfig {
  const base = structuredClone(TANK_CLASSES.tank);
  const id = overrides.id ?? `custom_${Math.random().toString(36).slice(2, 8)}`;
  return {
    ...base,
    id,
    name: overrides.name ?? 'Custom Striker',
    description: overrides.description ?? 'Test custom tank',
    tier: overrides.tier ?? 4,
    unlockLevel: overrides.unlockLevel ?? 60,
    parentIds: overrides.parentIds ?? ['tank'],
    upgradesTo: overrides.upgradesTo ?? [],
    isCustom: true,
    ...overrides,
  };
}

function makeTankEntity(classId: string, level: number, startingTreeRootId?: string): TankEntity {
  const cls = TANK_CLASSES[classId] ?? TANK_CLASSES.tank;
  return {
    id: 'p_test',
    name: 'Tester',
    isPlayer: true,
    isBot: false,
    teamId: 'ffa-1',
    teamColor: 'blue',
    classId,
    startingTreeRootId,
    x: 1000,
    y: 1000,
    vx: 0,
    vy: 0,
    angle: 0,
    radius: cls.bodySize,
    hp: 50,
    maxHp: 50,
    xp: xpRequiredForLevel(level),
    level,
    score: 0,
    kills: 0,
    deaths: 0,
    upgradePoints: 0,
    stats: createDefaultStats(),
    barrelTimers: [0],
    barrelBurstLeft: [0],
    barrelBurstTimer: [0],
    autoTurretAngles: [],
    hitFlash: 0,
    opacity: 1,
    idleTime: 0,
    invincibleTimer: 0,
    autoFire: false,
    autoSpin: false,
    firing: false,
    altFiring: false,
    aimWorldX: 1100,
    aimWorldY: 1000,
    moveX: 0,
    moveY: 0,
    spawnTime: 0,
  };
}

test('legacy flat customTanks save migrates into Default Pack without data loss', () => {
  const legacyA = makeCustomTank({ id: 'custom_legacy_a', name: 'Legacy Alpha', unlockLevel: 60 });
  const legacyB = makeCustomTank({ id: 'custom_legacy_b', name: 'Legacy Beta', unlockLevel: 90, parentIds: ['custom_legacy_a'] });
  const migrated = mergeSaveWithDefaults({
    playerName: 'Veteran',
    customTanks: [legacyA, legacyB],
  });

  assert.equal(migrated.packs.length, 1);
  assert.equal(migrated.packs[0].id, DEFAULT_PACK_ID);
  assert.equal(migrated.activePackId, DEFAULT_PACK_ID);
  assert.equal(migrated.packs[0].tanks.length, 2);
  assert.equal(migrated.customTanks.length, 2);
  assert.equal(migrated.sandboxConfiguredLevelLimit, DEFAULT_CONFIGURED_LEVEL_LIMIT);
  assert.equal(migrated.packs[0].tanks[0].name, 'Legacy Alpha');
  assert.equal(migrated.packs[0].tanks[1].name, 'Legacy Beta');
});

test('pack CRUD, export/import, and duplicate ID collision remapping preserve references', () => {
  const a = makeCustomTank({ id: 'c_start', name: 'Pack Starter', tier: 0, unlockLevel: 1, parentIds: [], upgradesTo: ['c_mid'], isStarter: true });
  const b = makeCustomTank({ id: 'c_mid', name: 'Pack Mid', tier: 2, unlockLevel: 30, parentIds: ['c_start'], upgradesTo: ['c_end'] });
  const c = makeCustomTank({ id: 'c_end', name: 'Pack Apex', tier: 6, unlockLevel: 90, parentIds: ['c_mid'], upgradesTo: [] });

  let pack = createPack('Alpha Pack', 'Test pack', [a, b, c]);
  pack = renamePack(pack, 'Alpha Pack v2', 'Updated description');
  assert.equal(pack.name, 'Alpha Pack v2');
  assert.deepEqual(pack.starterTankIds, ['c_start']);

  const dup = duplicatePack(pack, 'Alpha Copy');
  assert.notEqual(dup.id, pack.id);
  assert.equal(dup.tanks.length, 3);
  const dupStarterId = dup.starterTankIds[0];
  assert.ok(dupStarterId && dupStarterId !== 'c_start');
  const dupStarter = dup.tanks.find((t) => t.id === dupStarterId)!;
  const dupMid = dup.tanks.find((t) => t.id === dupStarter.upgradesTo[0])!;
  const dupEnd = dup.tanks.find((t) => t.id === dupMid.upgradesTo[0])!;
  assert.equal(dupEnd.name, 'Pack Apex');

  // Export & import colliding into existing pack list
  const json = exportPackJson(pack);
  const imported = importPackJson(json, [pack]);
  assert.equal(imported.ok, true);
  assert.ok(imported.pack);
  assert.equal(imported.remappedIds, 3);
  const impStarter = imported.pack!.tanks.find((t) => t.isStarter)!;
  assert.ok(imported.pack!.starterTankIds.includes(impStarter.id));
  const impMid = imported.pack!.tanks.find((t) => t.id === impStarter.upgradesTo[0])!;
  assert.ok(impMid.parentIds.includes(impStarter.id));

  // Delete pack updates nextActiveId
  const delRes = deletePackFromList([pack, dup], pack.id);
  assert.equal(delRes.packs.length, 1);
  assert.equal(delRes.nextActiveId, dup.id);
});

test('tank duplicate, copy/paste, move, toggle starter, upgrade link, and delete leave zero orphans', () => {
  const t1 = makeCustomTank({ id: 't_one', name: 'One', parentIds: [], upgradesTo: [] });
  const t2 = makeCustomTank({ id: 't_two', name: 'Two', parentIds: [], upgradesTo: [] });
  let packA = createPack('Pack A', '', [t1, t2]);
  const packB = createPack('Pack B', '', []);

  packA = addUpgradeLink(packA, 't_one', 't_two');
  packA = toggleStarterTank(packA, 't_one', true);
  assert.ok(packA.starterTankIds.includes('t_one'));
  assert.ok(packA.tanks.find((t) => t.id === 't_one')!.upgradesTo.includes('t_two'));
  assert.ok(packA.tanks.find((t) => t.id === 't_two')!.parentIds.includes('t_one'));

  const dupRes = duplicateTankInPack(packA, 't_one');
  assert.ok(dupRes.created);
  packA = dupRes.pack;

  const clip = copyTankBlueprint(t2);
  const pasted = pasteTankIntoPack(packA, clip, 'Two Pasted');
  packA = pasted.pack;
  assert.equal(packA.tanks.length, 4);

  const moved = moveTankToPack([packA, packB], packA.id, packB.id, pasted.created.id);
  assert.equal(moved[0].tanks.length, 3);
  assert.equal(moved[1].tanks.length, 1);

  const cleaned = deleteTankFromPack(moved[0], 't_one');
  assert.equal(cleaned.starterTankIds.includes('t_one'), false);
  for (const t of cleaned.tanks) {
    assert.equal(t.parentIds.includes('t_one'), false);
    assert.equal(t.upgradesTo.includes('t_one'), false);
  }
});

test('replaceTankInPack remaps references, supports preserveOriginal backup, and stock overrides', () => {
  const p = makeCustomTank({ id: 'parent_t', name: 'Parent', tier: 1, unlockLevel: 15, parentIds: [], upgradesTo: ['old_t'] });
  const oldT = makeCustomTank({ id: 'old_t', name: 'Old Tank', tier: 2, unlockLevel: 30, parentIds: ['parent_t'], upgradesTo: ['child_t'] });
  const childT = makeCustomTank({ id: 'child_t', name: 'Child', tier: 3, unlockLevel: 45, parentIds: ['old_t'], upgradesTo: [] });
  const newT = makeCustomTank({ id: 'new_t', name: 'New Tank', tier: 2, unlockLevel: 30, parentIds: [], upgradesTo: [] });

  const pack = createPack('Replace Pack', '', [p, oldT, childT, newT]);
  const res = replaceTankInPack(pack, 'old_t', 'new_t', { preserveOriginal: true });
  assert.ok(res.preservedTank);
  assert.equal(res.pack.tanks.some((t) => t.id === 'old_t'), false);
  assert.ok(res.pack.tanks.find((t) => t.id === 'parent_t')!.upgradesTo.includes('new_t'));
  assert.ok(res.pack.tanks.find((t) => t.id === 'child_t')!.parentIds.includes('new_t'));
  assert.ok(res.pack.tanks.find((t) => t.id === res.preservedTank!.id));

  // Stock override
  const overrideRes = replaceTankInPack(res.pack, 'twin', 'new_t');
  const overridden = overrideRes.pack.tanks.find((t) => t.id === 'new_t')!;
  assert.equal(overridden.replacesStockId, 'twin');
  const reg = buildTankRegistry(overrideRes.pack.tanks);
  assert.equal(reg.twin.name, 'New Tank');
});

test('extended progression tiers (Lv 15..120) gate upgrades strictly until unlockLevel', () => {
  const chain: TankClassConfig[] = [
    makeCustomTank({ id: 'tier4', name: 'Tier 4', tier: 4, unlockLevel: 60, parentIds: ['tank'], upgradesTo: ['tier5'] }),
    makeCustomTank({ id: 'tier5', name: 'Tier 5', tier: 5, unlockLevel: 75, parentIds: ['tier4'], upgradesTo: ['tier6'] }),
    makeCustomTank({ id: 'tier6', name: 'Tier 6', tier: 6, unlockLevel: 90, parentIds: ['tier5'], upgradesTo: ['tier7'] }),
    makeCustomTank({ id: 'tier7', name: 'Tier 7', tier: 7, unlockLevel: 105, parentIds: ['tier6'], upgradesTo: ['tier8'] }),
    makeCustomTank({ id: 'tier8', name: 'Tier 8', tier: 8, unlockLevel: 120, parentIds: ['tier7'], upgradesTo: [] }),
  ];

  // Blocked at Lv 59
  const lv59 = makeTankEntity('tank', 59, 'tank');
  assert.equal(getAvailableEvolutions(lv59, chain, true).some((t) => t.id === 'tier4'), false);

  // Allowed at Lv 60 when custom trees enabled
  const lv60 = makeTankEntity('tank', 60, 'tank');
  assert.equal(getAvailableEvolutions(lv60, chain, true).some((t) => t.id === 'tier4'), true);
  // Blocked when allowCustomInTree is false (normal mode)
  assert.equal(getAvailableEvolutions(lv60, chain, false).some((t) => t.id === 'tier4'), false);

  // Leveling works up to 120 and beyond to hard max 500
  const p = makeTankEntity('tank', 1, 'tank');
  applyXpAndLevelUp(p, xpRequiredForLevel(120), TANK_CLASSES.tank, 120);
  assert.equal(p.level, 120);
  setTankLevelDirectly(p, 150, TANK_CLASSES.tank, 150);
  assert.equal(p.level, 150);
  setTankLevelDirectly(p, 999, TANK_CLASSES.tank, HARD_MAX_PLAYER_LEVEL);
  assert.equal(p.level, HARD_MAX_PLAYER_LEVEL);
});

test('all level-cap auto-expansion scenarios preserve configured limit and never lower player level', () => {
  // 1) Configured 60 with no custom tanks -> effective 60
  const s1 = computeEffectiveLevelLimit(60, []);
  assert.equal(s1.configuredLevelLimit, 60);
  assert.equal(s1.effectiveLevelLimit, 60);
  assert.equal(s1.autoExpanded, false);

  // 2) Configured 60 + Lv 90 custom tank -> effective 90, configured remains 60
  const c90 = makeCustomTank({ id: 'c90', unlockLevel: 90 });
  const s2 = computeEffectiveLevelLimit(60, [c90]);
  assert.equal(s2.configuredLevelLimit, 60);
  assert.equal(s2.effectiveLevelLimit, 90);
  assert.equal(s2.autoExpanded, true);

  // 3) Configured 120 + Lv 150 custom tank -> effective 150, configured remains 120
  const c150 = makeCustomTank({ id: 'c150', unlockLevel: 150 });
  const s3 = computeEffectiveLevelLimit(120, [c150]);
  assert.equal(s3.configuredLevelLimit, 120);
  assert.equal(s3.effectiveLevelLimit, 150);
  assert.equal(s3.autoExpanded, true);

  // 4) Multiple custom tanks -> picks highest
  const c75 = makeCustomTank({ id: 'c75', unlockLevel: 75 });
  const s4 = computeEffectiveLevelLimit(60, [c75, c90, c150]);
  assert.equal(s4.highestRequiredCustomLevel, 150);
  assert.equal(s4.effectiveLevelLimit, 150);

  // 5) Dynamic mid-session add/remove does NOT lower existing player level or overwrite configured limit
  const engine = new GameEngine(
    {
      mode: 'sandbox',
      width: 4400,
      height: 4400,
      xpMultiplier: 1,
      shapeDensity: 0,
      botCount: 0,
      botDifficulty: 'normal',
      bossEnabled: false,
      friendlyFire: false,
      allowCustomTanks: true,
      teamColors: ['blue', 'red'],
      obstaclesEnabled: false,
      mapTheme: 'classic',
      levelCap: 60,
      configuredLevelLimit: 60,
      levelCapEnabled: true,
    },
    {},
    true,
  );
  const player = engine.spawnPlayer('Tester', 'tank', 'blue');
  engine.setActiveCustomTanks([c90], 'pack_1', 'Pack 1', 60);
  assert.equal(engine.configuredLevelLimit, 60);
  assert.equal(engine.effectiveLevelLimit, 90);
  assert.equal(engine.autoExpandedLevelLimit, true);

  setTankLevelDirectly(player, 85, TANK_CLASSES.tank, engine.effectiveLevelLimit);
  assert.equal(player.level, 85);

  // Remove the Lv 90 custom tank mid-session -> effective reverts to 60, player stays at 85!
  engine.setActiveCustomTanks([], null, null);
  assert.equal(engine.configuredLevelLimit, 60);
  assert.equal(engine.effectiveLevelLimit, 60);
  assert.equal(engine.autoExpandedLevelLimit, false);
  assert.equal(player.level, 85);
});

test('default arena dimensions are doubled, bot counts reduced by 2, and CUSTOM metadata ignores server name', () => {
  assert.equal(DEFAULT_ARENA_SIZES.small, 4400);
  assert.equal(DEFAULT_ARENA_SIZES.medium, 6000);
  assert.equal(DEFAULT_ARENA_SIZES.large, 8400);

  assert.equal(DEFAULT_BOT_COUNTS.fallback, 4);
  assert.equal(DEFAULT_BOT_COUNTS.ffa, 6);
  assert.equal(DEFAULT_BOT_COUNTS.two_teams, 6);
  assert.equal(DEFAULT_BOT_COUNTS.four_teams, 10);
  assert.equal(DEFAULT_BOT_COUNTS.offline, 9);
  assert.equal(DEFAULT_BOT_COUNTS.menuPreview, 5);
  assert.equal(DEFAULT_BOT_COUNTS.sandbox, 0);

  // Stock-only server named "CUSTOM" still has hasCustomTanks === false
  const stockMeta = computePackServerMetadata(null, []);
  assert.equal(stockMeta.hasCustomTanks, false);
  assert.equal(stockMeta.customTankCount, 0);

  // Empty pack has hasCustomTanks === false
  const emptyPack = createPack('CUSTOM PACK EMPTY', '', []);
  const emptyMeta = computePackServerMetadata(emptyPack);
  assert.equal(emptyMeta.hasCustomTanks, false);
  assert.equal(emptyMeta.customTankCount, 0);

  // Pack with actual custom tanks triggers hasCustomTanks === true
  const filledPack = createPack('Fun Pack', '', [makeCustomTank({ name: 'Hydra' })]);
  const filledMeta = computePackServerMetadata(filledPack);
  assert.equal(filledMeta.hasCustomTanks, true);
  assert.equal(filledMeta.customTankCount, 1);
  assert.equal(filledMeta.activePackName, 'Fun Pack');
});
