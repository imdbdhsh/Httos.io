import test from 'node:test';
import assert from 'node:assert/strict';
import { GameEngine } from './engine.ts';
import {
  getModModeOverrides,
  getRegisteredModTanks,
  registerMod,
  unregisterMod,
} from './modRegistry.ts';
import { TANK_CLASSES, getTankClass } from './tanks.ts';
import type { ArenaConfig, TankClassConfig } from '../types/game.ts';

const BASE_CONFIG: ArenaConfig = {
  mode: 'ffa',
  width: 2400,
  height: 2400,
  xpMultiplier: 1,
  shapeDensity: 1,
  botCount: 0,
  botDifficulty: 'normal',
  bossEnabled: false,
  friendlyFire: false,
  allowCustomTanks: true,
  noCheats: false,
  teamColors: ['blue', 'red'],
  obstaclesEnabled: false,
  mapTheme: 'classic',
  levelCap: 45,
};

function makeTestTank(id: string, name: string): TankClassConfig {
  return {
    ...TANK_CLASSES.tank,
    id,
    name,
    isCustom: true,
    unlockLevel: 1,
    tier: 1,
    parentIds: [],
    upgradesTo: [],
  };
}

test('modRegistry rejects duplicate IDs, stock tank collisions, duplicate tank IDs, and invalid modeOverrides', () => {
  const idA = 'mod_dup_test_a';
  const idB = 'mod_dup_test_b';
  try {
    assert.equal(registerMod({ id: '', name: 'Empty', version: '1.0.0' }).ok, false);
    assert.equal(registerMod({ id: 'bad id!', name: 'Bad', version: '1.0.0' }).ok, false);
    assert.equal(registerMod({ id: 'no_name_mod', name: '   ', version: '1.0.0' }).ok, false);
    assert.equal(
      registerMod({ id: 'stock_clash', name: 'Clash', version: '1.0.0', tanks: [makeTestTank('tank', 'Fake Tank')] }).ok,
      false,
    );
    assert.equal(
      registerMod({
        id: 'self_dup_tanks',
        name: 'Self Dup',
        version: '1.0.0',
        tanks: [makeTestTank('mod_self_x', 'X1'), makeTestTank('mod_self_x', 'X2')],
      }).ok,
      false,
    );
    assert.equal(
      registerMod({
        id: 'bad_mode_key',
        name: 'Bad Mode',
        version: '1.0.0',
        modeOverrides: { invalid_mode: { xpMultiplier: 2 } } as never,
      }).ok,
      false,
    );
    assert.equal(
      registerMod({
        id: 'bad_xp_val',
        name: 'Bad XP',
        version: '1.0.0',
        modeOverrides: { ffa: { xpMultiplier: -1 } },
      }).ok,
      false,
    );
    assert.equal(
      registerMod({
        id: 'bad_density_val',
        name: 'Bad Density',
        version: '1.0.0',
        modeOverrides: { ffa: { shapeDensity: Number.NaN } },
      }).ok,
      false,
    );

    assert.equal(registerMod({ id: idA, name: 'Mod A', version: '1.0.0', tanks: [makeTestTank('mod_shared_t', 'Shared')] }).ok, true);
    // Duplicate mod ID
    assert.equal(registerMod({ id: idA, name: 'Mod A Again', version: '2.0.0' }).ok, false);
    // Duplicate tank ID across different mods
    assert.equal(registerMod({ id: idB, name: 'Mod B', version: '1.0.0', tanks: [makeTestTank('mod_shared_t', 'Hijack')] }).ok, false);
  } finally {
    unregisterMod(idA);
    unregisterMod(idB);
  }
});

test('GameEngine integrates registered mod tanks and modeOverrides idempotently while respecting noCheats and pack precedence', () => {
  const modId = 'mod_engine_integration_test';
  const modTank = makeTestTank('mod_vanguard', 'Vanguard Mod');

  try {
    const reg = registerMod({
      id: modId,
      name: 'Engine Integration Mod',
      version: '1.0.0',
      tanks: [modTank],
      modeOverrides: {
        ffa: { xpMultiplier: 2.5, shapeDensity: 1.7 },
        sandbox: { xpMultiplier: 40 }, // clamped to 10
      },
    });
    assert.equal(reg.ok, true);
    assert.ok(getRegisteredModTanks().some((t) => t.id === 'mod_vanguard'));
    assert.equal(getModModeOverrides('sandbox').xpMultiplier, 10);

    // 1. Custom-enabled FFA engine loads mod tank and applies modeOverrides
    const engine = new GameEngine({ ...BASE_CONFIG, mode: 'ffa', allowCustomTanks: true, noCheats: false }, {}, true);
    assert.equal(engine.config.xpMultiplier, 2.5);
    assert.equal(engine.config.shapeDensity, 1.7);
    assert.equal(getTankClass('mod_vanguard', engine.customTanks).name, 'Vanguard Mod');

    const spawned = engine.spawnPlayer('ModPilot', 'mod_vanguard', 'blue');
    assert.equal(spawned.classId, 'mod_vanguard');

    // Re-initializing world must apply modeOverrides idempotently (no compounding)
    engine.initializeWorld(false);
    assert.equal(engine.config.xpMultiplier, 2.5);
    assert.equal(engine.config.shapeDensity, 1.7);

    // 2. Pack tank with same ID takes precedence over mod tank without losing mod tanks on pack update
    const packOverride = { ...makeTestTank('mod_vanguard', 'Pack Vanguard Override') };
    const packOther = makeTestTank('pack_custom_extra', 'Pack Extra');
    engine.setActiveGamePackContent({ tanks: [packOverride, packOther], packId: 'p1', packName: 'Pack 1' });
    assert.equal(getTankClass('mod_vanguard', engine.customTanks).name, 'Pack Vanguard Override');
    assert.equal(getTankClass('pack_custom_extra', engine.customTanks).name, 'Pack Extra');

    // 3. Clearing pack tanks keeps registered mod tank available
    engine.setActiveCustomTanks([], null, null);
    assert.equal(getTankClass('mod_vanguard', engine.customTanks).name, 'Vanguard Mod');

    // 4. Stock-only noCheats room blocks spawning mod tank
    const stockEngine = new GameEngine({ ...BASE_CONFIG, mode: 'ffa', allowCustomTanks: false, noCheats: true }, {}, true);
    const stockPlayer = stockEngine.spawnPlayer('StockPilot', 'mod_vanguard', 'blue');
    assert.equal(stockPlayer.classId, 'tank');
  } finally {
    unregisterMod(modId);
  }

  // After unregistration, fresh engine matches untouched v1.0 defaults
  const cleanEngine = new GameEngine({ ...BASE_CONFIG, mode: 'ffa' }, {}, true);
  assert.equal(cleanEngine.config.xpMultiplier, 1);
  assert.equal(cleanEngine.config.shapeDensity, 1);
  assert.equal(cleanEngine.customTanks.length, 0);
});
