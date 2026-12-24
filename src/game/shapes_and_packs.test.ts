import assert from 'node:assert/strict';
import test from 'node:test';
import { SHAPE_SPECS } from './constants.ts';
import { GameEngine } from './engine.ts';
import {
  GAME_PACK_FORMAT,
  PACK_FORMAT_VERSION,
  addOrUpdateShapeInPack,
  addOrUpdateTypeInPack,
  combineGamePacks,
  createGamePack,
  deleteShapeFromPack,
  exportPackJson,
  importPackJson,
  restoreAllVanillaInPack,
  restoreVanillaShapeInPack,
  sanitizePack,
} from './packs.ts';
import {
  BUILT_IN_SHAPE_TYPES,
  SUPER_RARE_SHAPE_KINDS,
  applyShapeType,
  createDefaultCustomShape,
  exportSingleShapeJson,
  importSingleShapeJson,
  resolveTypeColorForShape,
  validateAndSanitizeCustomShape,
} from './shapes.ts';
import {
  USER_ID_COOKIE_NAME,
  USER_ID_LENGTH,
  buildUserIdSetCookieHeader,
  generateSecureUserId,
  hashUserIdForOwnership,
  isLocalModeRequest,
  isValidUserId,
  readUserIdCookie,
  verifyOriginForCsrf,
  verifyOwnershipHash,
} from '../server/userId.ts';
import type { ArenaConfig, ShapeEntity } from '../types/game.ts';

function makeArena(overrides: Partial<ArenaConfig> = {}): ArenaConfig {
  return {
    mode: 'sandbox',
    width: 2400,
    height: 2400,
    xpMultiplier: 1,
    shapeDensity: 1,
    rareShapeMultiplier: 1,
    botCount: 0,
    botDifficulty: 'normal',
    bossEnabled: false,
    friendlyFire: false,
    allowCustomTanks: true,
    teamColors: ['blue', 'red'],
    obstaclesEnabled: false,
    mapTheme: 'classic',
    levelCap: 45,
    ...overrides,
  };
}

test('exactly 8 new super-rare shapes exist with rarities strictly between 1 in 9,000 and 1 in 99,999', () => {
  assert.equal(SUPER_RARE_SHAPE_KINDS.length, 8);
  const rarities = new Set<number>();
  for (const kind of SUPER_RARE_SHAPE_KINDS) {
    const spec = SHAPE_SPECS[kind];
    assert.ok(spec, `Missing spec for ${kind}`);
    assert.equal(spec.isSuperRare, true, `${kind} must be flagged isSuperRare`);
    assert.ok(typeof spec.rarityOneIn === 'number', `${kind} must define rarityOneIn`);
    assert.ok(
      spec.rarityOneIn! >= 9000 && spec.rarityOneIn! <= 99999,
      `${kind} rarityOneIn (${spec.rarityOneIn}) must be in [9000, 99999]`,
    );
    assert.ok(spec.hp > 0 && spec.xp > 0, `${kind} must have positive HP and XP`);
    rarities.add(spec.rarityOneIn!);
  }
  assert.equal(rarities.size, 8, 'All 8 super-rare shapes should have distinct rarities');
});

test('all 8 super-rare shapes can spawn via GameEngine', () => {
  const engine = new GameEngine(makeArena(), {}, true);
  for (const kind of SUPER_RARE_SHAPE_KINDS) {
    const spawned = engine.spawnRandomShape(kind, 1200, 1200);
    assert.equal(spawned.kind, kind);
    assert.equal(spawned.isSuperRare, true);
    assert.equal(spawned.rarityOneIn, SHAPE_SPECS[kind].rarityOneIn);
  }
  assert.equal(engine.shapes.length, 8);
});

test('Legendary Type has white color, pitch-black Egg override, +32% HP, and +800% XP', () => {
  const legendary = BUILT_IN_SHAPE_TYPES.find((t) => t.id === 'legendary');
  assert.ok(legendary, 'Legendary Type must exist');
  assert.equal(legendary!.color.toLowerCase(), '#ffffff');
  assert.equal(legendary!.healthMultiplier, 1.32);
  assert.equal(legendary!.xpMultiplier, 9.0);
  assert.equal(resolveTypeColorForShape(legendary!, 'square'), '#ffffff');
  assert.equal(resolveTypeColorForShape(legendary!, 'pentagon'), '#ffffff');
  assert.equal(resolveTypeColorForShape(legendary!, 'egg'), '#000000');

  const egg: ShapeEntity = {
    id: 'test_egg',
    kind: 'egg',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    angularVel: 0,
    radius: 12,
    sides: 12,
    hp: 100,
    maxHp: 100,
    damage: 4,
    xpValue: 100,
    scoreValue: 100,
    color: '#ffffff',
    hitFlash: 0,
    mass: 0.4,
  };
  applyShapeType(egg, legendary!);
  assert.equal(egg.color, '#000000');
  assert.equal(egg.maxHp, 132);
  assert.equal(egg.hp, 132);
  assert.equal(egg.xpValue, 900);
  assert.equal(egg.shapeTypeId, 'legendary');
});

test('Rainbow Type has rarity 1 in 843,217, 2x HP, +8,000% XP, and rainbow_cycle visual effect', () => {
  const rainbow = BUILT_IN_SHAPE_TYPES.find((t) => t.id === 'rainbow');
  assert.ok(rainbow, 'Rainbow Type must exist');
  assert.equal(rainbow!.rarityOneIn, 843217);
  assert.equal(rainbow!.healthMultiplier, 2.0);
  assert.equal(rainbow!.xpMultiplier, 81.0);
  assert.equal(rainbow!.visualEffect, 'rainbow_cycle');
});

test('applyShapeType is idempotent and never double-applies modifiers', () => {
  const legendary = BUILT_IN_SHAPE_TYPES.find((t) => t.id === 'legendary')!;
  const rainbow = BUILT_IN_SHAPE_TYPES.find((t) => t.id === 'rainbow')!;
  const shape: ShapeEntity = {
    id: 'idem',
    kind: 'square',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    angularVel: 0,
    radius: 20,
    sides: 4,
    hp: 100,
    maxHp: 100,
    damage: 8,
    xpValue: 100,
    scoreValue: 100,
    color: '#ffe869',
    hitFlash: 0,
    mass: 1,
  };
  applyShapeType(shape, legendary);
  applyShapeType(shape, legendary);
  applyShapeType(shape, rainbow);
  assert.equal(shape.maxHp, 132);
  assert.equal(shape.xpValue, 900);
  assert.equal(shape.shapeTypeId, 'legendary');
});

test('custom shape validation, visual layers, and single-shape JSON export/import round-trip', () => {
  const custom = createDefaultCustomShape('Prism Beacon', {
    color: '#22d3ee',
    outlineColor: '#0e7490',
    outlineWidth: 4,
    opacity: 0.85,
    hp: 450,
    xp: 600,
    behavior: 'regen',
    rarityOneIn: 12000,
    layers: [
      {
        id: 'l1',
        name: 'Inner Ring',
        primitive: 'ring',
        color: '#ffffff',
        outlineWidth: 2,
        offsetX: 0,
        offsetY: 0,
        scale: 0.6,
        rotation: 0,
        opacity: 0.9,
        zIndex: 1,
        visible: true,
      },
    ],
  });
  const check = validateAndSanitizeCustomShape(custom);
  assert.equal(check.valid, true);
  assert.equal(check.config?.layers.length, 1);
  assert.equal(check.config?.behavior, 'regen');

  const json = exportSingleShapeJson(custom);
  const imported = importSingleShapeJson(json);
  assert.equal(imported.ok, true);
  assert.equal(imported.shape?.name, 'Prism Beacon');
  assert.equal(imported.shape?.hp, 450);
  assert.equal(imported.shape?.layers.length, 1);
  assert.notEqual(imported.shape?.id, custom.id, 'Imported shape must receive fresh unique ID');
});

test('custom shapes spawn inside GameEngine with Types and burst/regen behavior active', () => {
  const custom = createDefaultCustomShape('Solar Core', {
    hp: 200,
    xp: 500,
    behavior: 'regen',
    opacity: 0.75,
  });
  const engine = new GameEngine(makeArena(), {}, true);
  engine.setActiveGamePackContent({
    shapes: [custom],
    types: BUILT_IN_SHAPE_TYPES,
  });
  const spawned = engine.spawnCustomShape(custom, 800, 800, 'rainbow');
  assert.equal(spawned.customShapeId, custom.id);
  assert.equal(spawned.maxHp, 400); // 2x rainbow HP
  assert.equal(spawned.xpValue, 40500); // 500 * 81
  assert.equal(spawned.shapeTypeId, 'rainbow');
  assert.equal(spawned.behavior, 'regen');
  assert.equal(spawned.opacity, 0.75);

  const snapshot = engine.serializeSnapshot();
  const netShape = snapshot.shapes.find((s) => s.id === spawned.id);
  assert.ok(netShape);
  assert.equal(netShape!.customShapeId, custom.id);
  assert.equal(netShape!.shapeTypeId, 'rainbow');
  assert.equal(netShape!.shapeTypeEffect, 'rainbow_cycle');
});

test('unified Game Packs auto-include vanilla, support soft-delete/restore without mutating baselines, combine, and strip sensitive metadata', () => {
  const baseSquareHp = SHAPE_SPECS.square.hp;
  const packA = createGamePack('Alpha Pack', 'Test A', { includeVanilla: true });
  assert.equal(packA.isGamePack, true);
  assert.ok((packA.shapes?.length ?? 0) >= 28, 'Should auto-include 20 vanilla + 8 super-rare shapes');

  const editedSquare = createDefaultCustomShape('Mega Square', {
    replacesStockKind: 'square',
    isVanillaDerived: true,
    hp: 999,
  });
  let updated = addOrUpdateShapeInPack(packA, editedSquare);
  assert.equal(SHAPE_SPECS.square.hp, baseSquareHp, 'Baseline SHAPE_SPECS must never mutate');

  updated = deleteShapeFromPack(updated, editedSquare.id);
  assert.ok(updated.deletedStockShapeIds?.includes('square'));
  updated = restoreVanillaShapeInPack(updated, 'square');
  assert.ok(!updated.deletedStockShapeIds?.includes('square'));

  updated = addOrUpdateTypeInPack(updated, {
    id: 'plasma',
    name: 'Plasma',
    color: '#a855f7',
    healthMultiplier: 1.5,
    healthBonus: 0,
    xpMultiplier: 4,
    xpBonus: 0,
    rarityOneIn: 5000,
    visualEffect: 'sparkle',
    enabled: true,
  });

  const exported = exportPackJson(updated);
  const parsed = JSON.parse(exported);
  assert.equal(parsed.format, GAME_PACK_FORMAT);
  assert.equal(parsed.version, PACK_FORMAT_VERSION);

  // Inject sensitive metadata and confirm sanitizePack strips it
  const tainted = { ...parsed.pack, userId: 'LEAK_ME', cookie: 'secret_cookie', authToken: 'xyz' };
  const sanitized = sanitizePack(tainted);
  assert.ok(sanitized);
  assert.equal('userId' in (sanitized as unknown as Record<string, unknown>), false);
  assert.equal('cookie' in (sanitized as unknown as Record<string, unknown>), false);
  assert.equal('authToken' in (sanitized as unknown as Record<string, unknown>), false);

  const imported = importPackJson(exported, [updated]);
  assert.equal(imported.ok, true);
  assert.ok(imported.pack);
  assert.notEqual(imported.pack!.id, updated.id);

  const packB = createGamePack('Beta Pack', 'Test B', { includeVanilla: false });
  const combined = combineGamePacks([updated, addOrUpdateShapeInPack(packB, createDefaultCustomShape('Beta Star'))], 'Unified');
  assert.ok((combined.shapes?.length ?? 0) > 0);
  const restored = restoreAllVanillaInPack(combined);
  assert.equal(restored.deletedStockShapeIds?.length ?? 0, 0);
});

test('User ID helper generates 40-char CSPRNG alphanumeric IDs, sets HttpOnly cookies, and verifies HMAC ownership securely', () => {
  const uid1 = generateSecureUserId();
  const uid2 = generateSecureUserId();
  assert.equal(uid1.length, USER_ID_LENGTH);
  assert.equal(isValidUserId(uid1), true);
  assert.notEqual(uid1, uid2);
  assert.equal(isValidUserId('short'), false);
  assert.equal(isValidUserId('bad!chars@' + 'a'.repeat(30)), false);

  const httpsCookie = buildUserIdSetCookieHeader(uid1, true);
  assert.ok(httpsCookie.includes(`${USER_ID_COOKIE_NAME}=`));
  assert.ok(httpsCookie.includes('HttpOnly'));
  assert.ok(httpsCookie.includes('Secure'));
  assert.ok(httpsCookie.includes('SameSite=None'));
  assert.ok(httpsCookie.includes('Partitioned'));
  assert.ok(httpsCookie.includes('Path=/'));
  assert.ok(!httpsCookie.includes('Path=/api'));

  const httpCookie = buildUserIdSetCookieHeader(uid1, false);
  assert.ok(httpCookie.includes('Path=/'));
  assert.ok(!httpCookie.includes('Path=/api'));
  assert.ok(httpCookie.includes('HttpOnly'));
  assert.ok(httpCookie.includes('SameSite=Lax'));
  assert.ok(!httpCookie.includes('; Secure'));

  const fakeReq = { headers: { cookie: `${USER_ID_COOKIE_NAME}=${uid1}` } } as Parameters<typeof readUserIdCookie>[0];
  assert.equal(readUserIdCookie(fakeReq), uid1);

  const digest = hashUserIdForOwnership(uid1);
  assert.notEqual(digest, uid1);
  assert.equal(verifyOwnershipHash(uid1, digest), true);
  assert.equal(verifyOwnershipHash(uid2, digest), false);
  assert.equal(verifyOwnershipHash('forged_client_id', digest), false);
});

test('User ID local-mode detection, DISABLE_LOCAL_USER_ID_CHECK override, and CSRF origin checks', () => {
  const prev = process.env.DISABLE_LOCAL_USER_ID_CHECK;
  try {
    delete process.env.DISABLE_LOCAL_USER_ID_CHECK;
    const localReq = {
      headers: { host: 'localhost:3000' },
      socket: { remoteAddress: '127.0.0.1' },
    } as unknown as Parameters<typeof isLocalModeRequest>[0];
    assert.equal(isLocalModeRequest(localReq), true);

    const publicReq = {
      headers: {
        host: 'httos.example.com',
        'x-forwarded-proto': 'https',
        'x-forwarded-for': '203.0.113.9',
      },
      socket: { remoteAddress: '10.0.0.1' },
    } as unknown as Parameters<typeof isLocalModeRequest>[0];
    assert.equal(isLocalModeRequest(publicReq), false);

    process.env.DISABLE_LOCAL_USER_ID_CHECK = 'true';
    assert.equal(isLocalModeRequest(publicReq), true);

    delete process.env.DISABLE_LOCAL_USER_ID_CHECK;
    const sameOriginReq = {
      headers: { host: 'httos.example.com', origin: 'https://httos.example.com' },
      socket: { remoteAddress: '203.0.113.9' },
    } as unknown as Parameters<typeof verifyOriginForCsrf>[0];
    assert.equal(verifyOriginForCsrf(sameOriginReq), true);

    const crossOriginReq = {
      headers: { host: 'httos.example.com', origin: 'https://evil.example.com' },
      socket: { remoteAddress: '203.0.113.9' },
    } as unknown as Parameters<typeof verifyOriginForCsrf>[0];
    assert.equal(verifyOriginForCsrf(crossOriginReq), false);
  } finally {
    if (prev === undefined) delete process.env.DISABLE_LOCAL_USER_ID_CHECK;
    else process.env.DISABLE_LOCAL_USER_ID_CHECK = prev;
  }
});
