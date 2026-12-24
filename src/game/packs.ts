import {
  DEFAULT_CONFIGURED_LEVEL_LIMIT,
  HARD_MAX_PLAYER_LEVEL,
  PROGRESSION_TIERS,
  SHAPE_SPECS,
} from './constants.ts';
import {
  BUILT_IN_SHAPE_TYPE_MAP,
  getAllBaselineEditableShapes,
  getAllBaselineShapeTypes,
  validateAndSanitizeCustomShape,
  validateAndSanitizeShapeType,
  vanillaShapeToEditable,
} from './shapes.ts';
import { TANK_CLASSES, validateAndSanitizeTankConfig } from './tanks.ts';
import type {
  CustomShapeConfig,
  GamePackContentToggles,
  LevelLimitState,
  ShapeKind,
  ShapeTypeConfig,
  TankClassConfig,
  TankPack,
  TankPackExportPayload,
} from '../types/game.ts';

export const PACK_FORMAT_VERSION = 3;
export const GAME_PACK_FORMAT = 'httos-io-game-pack';
export const DEFAULT_PACK_ID = 'pack_default';
export const DEFAULT_PACK_NAME = 'My Custom Game Pack';
export const PACK_STORAGE_LIMIT_BYTES = 4 * 1024 * 1024; // 4 MB budget indicator

export const DEFAULT_CONTENT_TOGGLES: GamePackContentToggles = {
  tanks: true,
  shapes: true,
  types: true,
  upgrades: true,
};

function genId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function getTierLabel(tier: number): string {
  const found = PROGRESSION_TIERS.find((t) => t.tier === tier);
  if (found) return found.label;
  return `Tier ${Math.max(0, tier)}`;
}

export function getUnlockLevelForTier(tier: number): number {
  const clamped = Math.max(0, Math.round(tier));
  if (clamped === 0) return 1;
  return clamped * 15;
}

export function getTierForLevel(level: number): number {
  if (level <= 1) return 0;
  return Math.max(1, Math.floor(level / 15));
}

export function createPack(
  name: string,
  description = '',
  initialTanks: TankClassConfig[] = [],
  forcedId?: string,
  options?: {
    includeVanilla?: boolean;
    initialShapes?: CustomShapeConfig[];
    initialTypes?: ShapeTypeConfig[];
    isGamePack?: boolean;
  },
): TankPack {
  const now = Date.now();
  const id = forcedId || genId('pack');
  let tanks = initialTanks.map((t) => ({ ...structuredClone(t), packId: id, isCustom: true }));
  let shapes: CustomShapeConfig[] = (options?.initialShapes ?? []).map((s) => ({ ...structuredClone(s), packId: id, isCustom: true }));
  let types = options?.initialTypes ? options.initialTypes.map((ty) => structuredClone(ty)) : undefined;

  if (options?.includeVanilla) {
    // Auto-populate editable vanilla tanks and vanilla shapes (baseline stays protected)
    const vanillaTanks = Object.values(TANK_CLASSES).map((vt) => ({
      ...structuredClone(vt),
      packId: id,
      isCustom: true,
      replacesStockId: vt.id,
      id: `vanilla_${vt.id}`,
      createdAt: now,
      updatedAt: now,
    }));
    const existingReplaces = new Set(tanks.map((t) => t.replacesStockId).filter(Boolean));
    tanks = [...vanillaTanks.filter((vt) => !existingReplaces.has(vt.replacesStockId)), ...tanks];

    const vanillaShapes = getAllBaselineEditableShapes(id);
    const existingShapeReplaces = new Set(shapes.map((s) => s.replacesStockKind).filter(Boolean));
    shapes = [...vanillaShapes.filter((vs) => !existingShapeReplaces.has(vs.replacesStockKind)), ...shapes];

    if (!types || types.length === 0) {
      types = getAllBaselineShapeTypes();
    }
  }

  const starterTankIds = tanks.filter((t) => t.isStarter).map((t) => t.id);
  return {
    id,
    name: name.trim().slice(0, 48) || 'Untitled Game Pack',
    description: description.trim().slice(0, 200),
    version: PACK_FORMAT_VERSION,
    tanks,
    starterTankIds,
    shapes,
    types: types ?? getAllBaselineShapeTypes(),
    deletedStockTankIds: [],
    deletedStockShapeIds: [],
    deletedTypeIds: [],
    contentEnabled: { ...DEFAULT_CONTENT_TOGGLES },
    isGamePack: options?.isGamePack ?? true,
    createdAt: now,
    updatedAt: now,
    metadata: {},
  };
}

export function createGamePack(
  name: string,
  description = '',
  includeVanillaOrOpts: boolean | { includeVanilla?: boolean } = true,
): TankPack {
  const includeVanilla =
    typeof includeVanillaOrOpts === 'boolean'
      ? includeVanillaOrOpts
      : includeVanillaOrOpts.includeVanilla !== false;
  return createPack(name, description, [], undefined, { includeVanilla, isGamePack: true });
}

export function renamePack(pack: TankPack, name: string, description?: string): TankPack {
  return {
    ...pack,
    name: name.trim().slice(0, 48) || pack.name,
    description: description !== undefined ? description.trim().slice(0, 200) : pack.description,
    updatedAt: Date.now(),
  };
}

/**
 * Duplicates a pack with brand-new pack ID and remapped internal tank IDs
 * so all parent/upgrade/starter relationships remain completely intact.
 */
export function duplicatePack(source: TankPack, newName?: string): TankPack {
  const now = Date.now();
  const newPackId = genId('pack');
  const idMap = new Map<string, string>();
  for (const t of source.tanks) {
    idMap.set(t.id, genId('custom'));
  }

  const tanks = source.tanks.map((t) => {
    const cloned = structuredClone(t);
    const nextId = idMap.get(t.id) ?? genId('custom');
    return {
      ...cloned,
      id: nextId,
      packId: newPackId,
      parentIds: cloned.parentIds.map((pid) => idMap.get(pid) ?? pid),
      upgradesTo: cloned.upgradesTo.map((cid) => idMap.get(cid) ?? cid),
      createdAt: now,
      updatedAt: now,
    };
  });

  const starterTankIds = source.starterTankIds
    .map((sid) => idMap.get(sid))
    .filter((id): id is string => Boolean(id));

  const shapes = (source.shapes ?? []).map((s) => ({
    ...structuredClone(s),
    id: s.isVanillaDerived && s.replacesStockKind ? `vanilla_${s.replacesStockKind}` : genId('shape'),
    packId: newPackId,
    createdAt: now,
    updatedAt: now,
  }));

  const types = (source.types ?? getAllBaselineShapeTypes()).map((ty) => structuredClone(ty));

  return {
    id: newPackId,
    name: (newName ?? `${source.name} Copy`).trim().slice(0, 48),
    description: source.description,
    version: PACK_FORMAT_VERSION,
    tanks,
    starterTankIds,
    shapes,
    types,
    deletedStockTankIds: [...(source.deletedStockTankIds ?? [])],
    deletedStockShapeIds: [...(source.deletedStockShapeIds ?? [])],
    deletedTypeIds: [...(source.deletedTypeIds ?? [])],
    contentEnabled: { ...DEFAULT_CONTENT_TOGGLES, ...(source.contentEnabled ?? {}) },
    isGamePack: true,
    createdAt: now,
    updatedAt: now,
    metadata: source.metadata ? structuredClone(source.metadata) : {},
  };
}

export function copyPack(source: TankPack): TankPack {
  return duplicatePack(source, source.name);
}

export function deletePackFromList(
  packs: TankPack[],
  packId: string,
): { packs: TankPack[]; nextActiveId: string | null } {
  const filtered = packs.filter((p) => p.id !== packId);
  return {
    packs: filtered,
    nextActiveId: filtered.length > 0 ? filtered[0].id : null,
  };
}

export function sanitizePack(raw: unknown, fallbackName = 'Imported Pack'): TankPack | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const now = Date.now();
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 48) : genId('pack');
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 48) : fallbackName;
  const description = typeof obj.description === 'string' ? obj.description.trim().slice(0, 200) : '';
  const version = typeof obj.version === 'number' && Number.isFinite(obj.version) ? Math.max(1, Math.round(obj.version)) : 1;

  const rawTanks = Array.isArray(obj.tanks) ? obj.tanks : [];
  const tanks: TankClassConfig[] = [];
  const seenIds = new Set<string>();
  const dedupMap = new Map<string, string>();

  for (const rt of rawTanks) {
    const check = validateAndSanitizeTankConfig(rt);
    if (!check.valid || !check.config) continue;
    let nextId = check.config.id;
    if (seenIds.has(nextId)) {
      const oldId = nextId;
      nextId = genId('custom');
      dedupMap.set(oldId, nextId);
    }
    seenIds.add(nextId);
    tanks.push({
      ...check.config,
      id: nextId,
      packId: id,
      isCustom: true,
    });
  }

  // Remap duplicate references inside the pack
  if (dedupMap.size > 0) {
    for (const t of tanks) {
      t.parentIds = t.parentIds.map((pid) => dedupMap.get(pid) ?? pid);
      t.upgradesTo = t.upgradesTo.map((cid) => dedupMap.get(cid) ?? cid);
    }
  }

  const starterTankIds = Array.isArray(obj.starterTankIds)
    ? Array.from(
        new Set(
          obj.starterTankIds
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .map((s) => dedupMap.get(s) ?? s)
            .filter((s) => seenIds.has(s) || Boolean(TANK_CLASSES[s])),
        ),
      )
    : tanks.filter((t) => t.isStarter).map((t) => t.id);

  // Sync isStarter flag on tanks
  const starterSet = new Set(starterTankIds);
  for (const t of tanks) {
    if (starterSet.has(t.id)) t.isStarter = true;
  }

  // Sanitize shapes
  const shapes: CustomShapeConfig[] = [];
  const seenShapeIds = new Set<string>();
  if (Array.isArray(obj.shapes)) {
    for (const rs of obj.shapes.slice(0, 128)) {
      const check = validateAndSanitizeCustomShape(rs);
      if (!check.valid || !check.config) continue;
      let sid = check.config.id;
      if (seenShapeIds.has(sid)) sid = genId('shape');
      seenShapeIds.add(sid);
      shapes.push({ ...check.config, id: sid, packId: id, isCustom: true });
    }
  }

  // Sanitize Shape Types
  const types: ShapeTypeConfig[] = [];
  const seenTypeIds = new Set<string>();
  if (Array.isArray(obj.types)) {
    for (const rty of obj.types.slice(0, 32)) {
      const check = validateAndSanitizeShapeType(rty);
      if (!check.valid || !check.config) continue;
      if (seenTypeIds.has(check.config.id)) continue;
      seenTypeIds.add(check.config.id);
      types.push(check.config);
    }
  }

  const deletedStockTankIds = Array.isArray(obj.deletedStockTankIds)
    ? Array.from(new Set(obj.deletedStockTankIds.filter((s): s is string => typeof s === 'string' && Boolean(TANK_CLASSES[s]))))
    : [];
  const deletedStockShapeIds = Array.isArray(obj.deletedStockShapeIds)
    ? Array.from(new Set(obj.deletedStockShapeIds.filter((s): s is string => typeof s === 'string' && Boolean(SHAPE_SPECS[s as ShapeKind]))))
    : [];
  const deletedTypeIds = Array.isArray(obj.deletedTypeIds)
    ? Array.from(new Set(obj.deletedTypeIds.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).map((s) => s.slice(0, 32))))
    : [];

  const rawContent = obj.contentEnabled && typeof obj.contentEnabled === 'object'
    ? (obj.contentEnabled as Partial<GamePackContentToggles>)
    : {};
  const contentEnabled: GamePackContentToggles = {
    tanks: rawContent.tanks !== false,
    shapes: rawContent.shapes !== false,
    types: rawContent.types !== false,
    upgrades: rawContent.upgrades !== false,
  };

  // Strip any unexpected/sensitive metadata keys (never allow userId inside a Game Pack!)
  const safeMetadata: Record<string, unknown> = {};
  if (obj.metadata && typeof obj.metadata === 'object') {
    for (const [k, v] of Object.entries(obj.metadata as Record<string, unknown>)) {
      const low = k.toLowerCase();
      if (low.includes('userid') || low.includes('user_id') || low.includes('cookie') || low.includes('secret') || low.includes('token')) {
        continue;
      }
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        safeMetadata[k.slice(0, 32)] = typeof v === 'string' ? v.slice(0, 200) : v;
      }
    }
  }

  return {
    id,
    name,
    description,
    version: Math.max(PACK_FORMAT_VERSION, version),
    tanks,
    starterTankIds,
    shapes,
    types: types.length > 0 ? types : getAllBaselineShapeTypes(),
    deletedStockTankIds,
    deletedStockShapeIds,
    deletedTypeIds,
    contentEnabled,
    isGamePack: obj.isGamePack !== false,
    createdAt: typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt) ? obj.createdAt : now,
    updatedAt: typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : now,
    metadata: safeMetadata,
  };
}

export function exportPackJson(pack: TankPack): string {
  // Never include any user/cookie/secret metadata in downloadable packs
  const safePack: TankPack = {
    ...pack,
    version: PACK_FORMAT_VERSION,
    isGamePack: true,
    metadata: {},
  };
  const payload: TankPackExportPayload = {
    format: GAME_PACK_FORMAT,
    version: PACK_FORMAT_VERSION,
    exportedAt: Date.now(),
    pack: safePack,
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Validates and imports a versioned Game Pack / legacy Tank Pack / Shape Pack JSON string.
 * Automatically resolves duplicate pack IDs and duplicate tank/shape IDs against existing packs,
 * remapping every internal parent/upgrade/starter reference cleanly.
 * Never executes arbitrary JavaScript or downloaded code.
 */
export function importPackJson(
  jsonText: string,
  existingPacks: TankPack[] = [],
): { ok: boolean; pack?: TankPack; error?: string; remappedIds?: number } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax in pack file.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Pack file must contain a JSON object.' };
  }

  const root = parsed as Record<string, unknown>;
  let rawPack: unknown = root;
  if (
    (root.format === 'httos-io-pack' || root.format === 'httos-io-game-pack') &&
    root.pack &&
    typeof root.pack === 'object'
  ) {
    rawPack = root.pack;
  } else if (root.format === 'httos-io-shape' && root.shape && typeof root.shape === 'object') {
    const sh = root.shape as Record<string, unknown>;
    rawPack = {
      name: `${String(sh.name || 'Shape').slice(0, 32)} Pack`,
      description: 'Imported from single shape blueprint.',
      version: PACK_FORMAT_VERSION,
      tanks: [],
      starterTankIds: [],
      shapes: [sh],
      isGamePack: true,
    };
  } else if (root.pack && typeof root.pack === 'object') {
    rawPack = root.pack;
  } else if (Array.isArray(root.tanks) || Array.isArray(root.shapes) || Array.isArray(root.types)) {
    rawPack = root;
  } else if (typeof root.name === 'string' && Array.isArray(root.barrels)) {
    // Allow importing a single legacy tank JSON as a 1-tank pack
    rawPack = {
      name: `${String(root.name).slice(0, 32)} Pack`,
      description: 'Imported from single tank blueprint.',
      version: PACK_FORMAT_VERSION,
      tanks: [root],
      starterTankIds: [],
    };
  } else {
    return { ok: false, error: 'Unrecognized pack format. Expected an Httos.io Game Pack or Tank Pack JSON file.' };
  }

  const sanitized = sanitizePack(rawPack);
  if (!sanitized) {
    return { ok: false, error: 'Failed to validate pack data.' };
  }

  const existingPackIds = new Set(existingPacks.map((p) => p.id));
  const existingTankIds = new Set<string>(Object.keys(TANK_CLASSES));
  for (const ep of existingPacks) {
    for (const et of ep.tanks) existingTankIds.add(et.id);
  }

  if (existingPackIds.has(sanitized.id)) {
    sanitized.id = genId('pack');
  }

  const idMap = new Map<string, string>();
  let remappedIds = 0;
  for (const t of sanitized.tanks) {
    if (existingTankIds.has(t.id)) {
      const nextId = genId('custom');
      idMap.set(t.id, nextId);
      existingTankIds.add(nextId);
      remappedIds++;
    } else {
      existingTankIds.add(t.id);
    }
  }

  if (remappedIds > 0) {
    sanitized.tanks = sanitized.tanks.map((t) => ({
      ...t,
      id: idMap.get(t.id) ?? t.id,
      packId: sanitized.id,
      parentIds: t.parentIds.map((pid) => idMap.get(pid) ?? pid),
      upgradesTo: t.upgradesTo.map((cid) => idMap.get(cid) ?? cid),
    }));
    sanitized.starterTankIds = sanitized.starterTankIds.map((sid) => idMap.get(sid) ?? sid);
  } else {
    sanitized.tanks = sanitized.tanks.map((t) => ({ ...t, packId: sanitized.id }));
  }

  return { ok: true, pack: sanitized, remappedIds };
}

export function addTankToPack(pack: TankPack, tank: TankClassConfig): TankPack {
  const nextTank: TankClassConfig = {
    ...structuredClone(tank),
    packId: pack.id,
    isCustom: true,
    updatedAt: Date.now(),
  };
  const exists = pack.tanks.some((t) => t.id === nextTank.id);
  const tanks = exists
    ? pack.tanks.map((t) => (t.id === nextTank.id ? nextTank : t))
    : [...pack.tanks, nextTank];
  let starterTankIds = [...pack.starterTankIds];
  if (nextTank.isStarter && !starterTankIds.includes(nextTank.id)) {
    starterTankIds.push(nextTank.id);
  } else if (!nextTank.isStarter && starterTankIds.includes(nextTank.id)) {
    starterTankIds = starterTankIds.filter((id) => id !== nextTank.id);
  }
  return {
    ...pack,
    tanks,
    starterTankIds,
    updatedAt: Date.now(),
  };
}

export function updateTankInPack(pack: TankPack, tank: TankClassConfig): TankPack {
  return addTankToPack(pack, tank);
}

export function duplicateTankInPack(
  pack: TankPack,
  tankId: string,
  newName?: string,
): { pack: TankPack; created: TankClassConfig | null } {
  const source = pack.tanks.find((t) => t.id === tankId) ?? TANK_CLASSES[tankId];
  if (!source) return { pack, created: null };
  const now = Date.now();
  const created: TankClassConfig = {
    ...structuredClone(source),
    id: genId('custom'),
    name: (newName ?? `${source.name} Copy`).trim().slice(0, 32),
    packId: pack.id,
    isCustom: true,
    replacesStockId: undefined,
    parentIds: [...source.parentIds],
    upgradesTo: [],
    createdAt: now,
    updatedAt: now,
  };
  return {
    pack: addTankToPack(pack, created),
    created,
  };
}

export function copyTankBlueprint(tank: TankClassConfig): TankClassConfig {
  return structuredClone(tank);
}

export function pasteTankIntoPack(
  pack: TankPack,
  clipboardTank: TankClassConfig,
  newName?: string,
): { pack: TankPack; created: TankClassConfig } {
  const now = Date.now();
  const created: TankClassConfig = {
    ...structuredClone(clipboardTank),
    id: genId('custom'),
    name: (newName ?? `${clipboardTank.name} Copy`).trim().slice(0, 32),
    packId: pack.id,
    isCustom: true,
    replacesStockId: undefined,
    createdAt: now,
    updatedAt: now,
  };
  return {
    pack: addTankToPack(pack, created),
    created,
  };
}

export function renameTankInPack(pack: TankPack, tankId: string, newName: string): TankPack {
  const trimmed = newName.trim().slice(0, 32);
  if (!trimmed) return pack;
  return {
    ...pack,
    tanks: pack.tanks.map((t) => (t.id === tankId ? { ...t, name: trimmed, updatedAt: Date.now() } : t)),
    updatedAt: Date.now(),
  };
}

export function deleteTankFromPack(pack: TankPack, tankId: string): TankPack {
  const tanks = pack.tanks
    .filter((t) => t.id !== tankId)
    .map((t) => ({
      ...t,
      parentIds: t.parentIds.filter((id) => id !== tankId),
      upgradesTo: t.upgradesTo.filter((id) => id !== tankId),
    }));
  return {
    ...pack,
    tanks,
    starterTankIds: pack.starterTankIds.filter((id) => id !== tankId),
    updatedAt: Date.now(),
  };
}

export function moveTankToPack(
  packs: TankPack[],
  sourcePackId: string,
  targetPackId: string,
  tankId: string,
): TankPack[] {
  if (sourcePackId === targetPackId) return packs;
  const source = packs.find((p) => p.id === sourcePackId);
  const target = packs.find((p) => p.id === targetPackId);
  if (!source || !target) return packs;
  const tank = source.tanks.find((t) => t.id === tankId);
  if (!tank) return packs;

  return packs.map((p) => {
    if (p.id === sourcePackId) return deleteTankFromPack(p, tankId);
    if (p.id === targetPackId) {
      return addTankToPack(p, {
        ...tank,
        packId: targetPackId,
        parentIds: [],
        upgradesTo: [],
      });
    }
    return p;
  });
}

export function duplicateTankToPack(
  packs: TankPack[],
  targetPackId: string,
  tank: TankClassConfig,
): { packs: TankPack[]; created: TankClassConfig | null } {
  const target = packs.find((p) => p.id === targetPackId);
  if (!target) return { packs, created: null };
  const pasted = pasteTankIntoPack(target, tank, tank.name);
  return {
    packs: packs.map((p) => (p.id === targetPackId ? pasted.pack : p)),
    created: pasted.created,
  };
}

export function toggleStarterTank(pack: TankPack, tankId: string, makeStarter?: boolean): TankPack {
  const current = pack.starterTankIds.includes(tankId);
  const next = makeStarter !== undefined ? makeStarter : !current;
  const starterTankIds = next
    ? Array.from(new Set([...pack.starterTankIds, tankId]))
    : pack.starterTankIds.filter((id) => id !== tankId);
  return {
    ...pack,
    starterTankIds,
    tanks: pack.tanks.map((t) =>
      t.id === tankId
        ? {
            ...t,
            isStarter: next,
            unlockLevel: next ? 1 : t.unlockLevel,
            tier: next ? 0 : t.tier,
            updatedAt: Date.now(),
          }
        : t,
    ),
    updatedAt: Date.now(),
  };
}

export function addUpgradeLink(pack: TankPack, parentId: string, childId: string): TankPack {
  if (parentId === childId) return pack;
  let hasParentInPack = false;
  let hasChildInPack = false;

  const tanks = pack.tanks.map((t) => {
    if (t.id === parentId) {
      hasParentInPack = true;
      return {
        ...t,
        upgradesTo: Array.from(new Set([...t.upgradesTo, childId])),
        updatedAt: Date.now(),
      };
    }
    if (t.id === childId) {
      hasChildInPack = true;
      return {
        ...t,
        parentIds: Array.from(new Set([...t.parentIds, parentId])),
        updatedAt: Date.now(),
      };
    }
    return t;
  });

  // If parent is a stock tank not yet in pack, child keeps parentIds=[parentId] and registry resolves it dynamically
  void hasParentInPack;
  void hasChildInPack;

  return { ...pack, tanks, updatedAt: Date.now() };
}

export function removeUpgradeLink(pack: TankPack, parentId: string, childId: string): TankPack {
  const tanks = pack.tanks.map((t) => {
    if (t.id === parentId) {
      return {
        ...t,
        upgradesTo: t.upgradesTo.filter((id) => id !== childId),
        updatedAt: Date.now(),
      };
    }
    if (t.id === childId) {
      return {
        ...t,
        parentIds: t.parentIds.filter((id) => id !== parentId),
        updatedAt: Date.now(),
      };
    }
    return t;
  });
  return { ...pack, tanks, updatedAt: Date.now() };
}

export function removeFromUpgradeTree(pack: TankPack, tankId: string): TankPack {
  const tanks = pack.tanks.map((t) => {
    if (t.id === tankId) {
      return {
        ...t,
        parentIds: [],
        upgradesTo: [],
        isStarter: false,
        updatedAt: Date.now(),
      };
    }
    return {
      ...t,
      parentIds: t.parentIds.filter((id) => id !== tankId),
      upgradesTo: t.upgradesTo.filter((id) => id !== tankId),
    };
  });
  return {
    ...pack,
    tanks,
    starterTankIds: pack.starterTankIds.filter((id) => id !== tankId),
    updatedAt: Date.now(),
  };
}

/**
 * Replaces a target tank (custom tank ID or stock tank ID) with a replacement tank inside the pack.
 * Updates every ID reference across parentIds, upgradesTo, and starterTankIds so zero orphaned links remain.
 * Optionally preserves the original custom tank as a standalone duplicate.
 */
export function replaceTankInPack(
  pack: TankPack,
  targetId: string,
  replacementId: string,
  options: { preserveOriginal?: boolean } = {},
): { pack: TankPack; preservedTank?: TankClassConfig } {
  const replacement = pack.tanks.find((t) => t.id === replacementId) ?? TANK_CLASSES[replacementId];
  if (!replacement || targetId === replacementId) return { pack };

  const targetCustom = pack.tanks.find((t) => t.id === targetId);
  const targetStock = TANK_CLASSES[targetId];
  const now = Date.now();

  let preservedTank: TankClassConfig | undefined;
  let nextTanks = pack.tanks.map((t) => structuredClone(t));
  let nextStarters = [...pack.starterTankIds];

  // Case A: Replacing a stock tank entry using a custom override inside this pack
  if (!targetCustom && targetStock) {
    const repInPack = nextTanks.find((t) => t.id === replacementId);
    if (repInPack) {
      repInPack.replacesStockId = targetId;
      repInPack.tier = targetStock.tier;
      repInPack.unlockLevel = repInPack.unlockLevel > 0 ? repInPack.unlockLevel : targetStock.unlockLevel;
      repInPack.parentIds = Array.from(new Set([...repInPack.parentIds, ...targetStock.parentIds]));
      repInPack.upgradesTo = Array.from(new Set([...repInPack.upgradesTo, ...targetStock.upgradesTo]));
      repInPack.updatedAt = now;
    } else {
      nextTanks.push({
        ...structuredClone(replacement),
        id: genId('custom'),
        packId: pack.id,
        isCustom: true,
        replacesStockId: targetId,
        tier: targetStock.tier,
        unlockLevel: targetStock.unlockLevel,
        parentIds: [...targetStock.parentIds],
        upgradesTo: [...targetStock.upgradesTo],
        updatedAt: now,
      });
    }
    return {
      pack: { ...pack, tanks: nextTanks, starterTankIds: nextStarters, updatedAt: now },
    };
  }

  // Case B: Replacing an existing custom tank inside the pack
  if (targetCustom) {
    if (options.preserveOriginal) {
      preservedTank = {
        ...structuredClone(targetCustom),
        id: genId('custom'),
        name: `${targetCustom.name} Backup`.slice(0, 32),
        parentIds: [],
        upgradesTo: [],
        isStarter: false,
        replacesStockId: undefined,
        createdAt: now,
        updatedAt: now,
      };
    }

    // Update all references pointing at targetId to point at replacementId
    nextTanks = nextTanks.map((t) => {
      if (t.id === targetId) return t;
      const parentIds = Array.from(
        new Set(t.parentIds.map((pid) => (pid === targetId ? replacementId : pid)).filter((pid) => pid !== t.id)),
      );
      const upgradesTo = Array.from(
        new Set(t.upgradesTo.map((cid) => (cid === targetId ? replacementId : cid)).filter((cid) => cid !== t.id)),
      );
      if (t.id === replacementId) {
        return {
          ...t,
          parentIds: Array.from(new Set([...parentIds, ...targetCustom.parentIds])).filter((pid) => pid !== replacementId),
          upgradesTo: Array.from(new Set([...upgradesTo, ...targetCustom.upgradesTo])).filter((cid) => cid !== replacementId),
          isStarter: t.isStarter || targetCustom.isStarter,
          replacesStockId: t.replacesStockId ?? targetCustom.replacesStockId,
          updatedAt: now,
        };
      }
      return { ...t, parentIds, upgradesTo };
    });

    // If replacement was a stock tank (not yet in pack), add a copy inheriting the links
    if (!nextTanks.some((t) => t.id === replacementId) && TANK_CLASSES[replacementId]) {
      nextTanks.push({
        ...structuredClone(TANK_CLASSES[replacementId]),
        id: replacementId,
        packId: pack.id,
        isCustom: true,
        parentIds: [...targetCustom.parentIds],
        upgradesTo: [...targetCustom.upgradesTo],
        isStarter: targetCustom.isStarter,
        updatedAt: now,
      });
    }

    // Remove the replaced custom tank entry
    nextTanks = nextTanks.filter((t) => t.id !== targetId);

    // Update starter list
    nextStarters = Array.from(new Set(nextStarters.map((sid) => (sid === targetId ? replacementId : sid))));

    if (preservedTank) {
      nextTanks.push(preservedTank);
    }
  }

  return {
    pack: {
      ...pack,
      tanks: nextTanks,
      starterTankIds: nextStarters,
      updatedAt: now,
    },
    preservedTank,
  };
}

export function estimatePackBytes(pack: TankPack): number {
  try {
    return new TextEncoder().encode(JSON.stringify(pack)).length;
  } catch {
    return JSON.stringify(pack).length;
  }
}

export function estimateTotalStorageBytes(packs: TankPack[]): number {
  return packs.reduce((sum, p) => sum + estimatePackBytes(p), 0);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Computes effective level limit from host-configured limit and active pack custom tanks ONLY.
 * Never overwrites configuredLevelLimit when auto-expanding.
 */
export function computeEffectiveLevelLimit(
  configuredLevelLimit: number = DEFAULT_CONFIGURED_LEVEL_LIMIT,
  activeCustomTanks: TankClassConfig[] = [],
  hardMax = HARD_MAX_PLAYER_LEVEL,
): LevelLimitState {
  const configured = Math.max(15, Math.min(hardMax, Math.round(configuredLevelLimit || DEFAULT_CONFIGURED_LEVEL_LIMIT)));
  let highestRequiredCustomLevel = 0;
  for (const t of activeCustomTanks) {
    if (!t.isCustom) continue;
    const lv = Math.max(1, Math.min(hardMax, Math.round(t.unlockLevel || 1)));
    if (lv > highestRequiredCustomLevel) highestRequiredCustomLevel = lv;
  }
  const effectiveLevelLimit = Math.max(configured, highestRequiredCustomLevel);
  return {
    configuredLevelLimit: configured,
    effectiveLevelLimit,
    autoExpanded: highestRequiredCustomLevel > configured,
    highestRequiredCustomLevel,
  };
}

/**
 * Authoritative metadata for server browser CUSTOM tag.
 * Strictly based on active pack's actual custom tanks — never server name.
 */
export function computePackServerMetadata(activePack?: TankPack | null, customTanksFallback?: TankClassConfig[]): {
  hasCustomTanks: boolean;
  activePackId: string | null;
  activePackName: string | null;
  customTankCount: number;
} {
  const tanks = activePack ? activePack.tanks : (customTanksFallback ?? []);
  const customCount = tanks.filter((t) => Boolean(t.isCustom)).length;
  return {
    hasCustomTanks: customCount > 0,
    activePackId: customCount > 0 ? (activePack?.id ?? null) : null,
    activePackName: customCount > 0 ? (activePack?.name ?? null) : null,
    customTankCount: customCount,
  };
}

/**
 * Resolves the effective tank registry merging stock classes with an active pack's tanks
 * (including stock replacements via `replacesStockId` and custom parent→child links).
 */
export function buildTankRegistry(activeCustomTanks: TankClassConfig[] = []): Record<string, TankClassConfig> {
  const map: Record<string, TankClassConfig> = {};
  for (const [id, cls] of Object.entries(TANK_CLASSES)) {
    map[id] = {
      ...cls,
      parentIds: [...cls.parentIds],
      upgradesTo: [...cls.upgradesTo],
    };
  }

  for (const custom of activeCustomTanks) {
    map[custom.id] = {
      ...custom,
      parentIds: [...custom.parentIds],
      upgradesTo: [...custom.upgradesTo],
    };
  }

  // Apply stock replacements so existing trees route to the replacement
  for (const custom of activeCustomTanks) {
    if (!custom.replacesStockId || !map[custom.replacesStockId]) continue;
    const stockId = custom.replacesStockId;
    const stockEntry = TANK_CLASSES[stockId];
    if (stockEntry) {
      map[stockId] = {
        ...custom,
        id: stockId,
        parentIds: Array.from(new Set([...stockEntry.parentIds, ...custom.parentIds])),
        upgradesTo: Array.from(new Set([...stockEntry.upgradesTo, ...custom.upgradesTo])),
      };
    }
  }

  // Wire bidirectional parentIds -> upgradesTo for custom tanks targeting stock or custom parents
  for (const custom of activeCustomTanks) {
    for (const parentId of custom.parentIds) {
      const parent = map[parentId];
      if (parent && !parent.upgradesTo.includes(custom.id) && custom.replacesStockId !== parentId) {
        parent.upgradesTo = [...parent.upgradesTo, custom.id];
      }
    }
    for (const childId of custom.upgradesTo) {
      const child = map[childId];
      if (child && !child.parentIds.includes(custom.id)) {
        child.parentIds = [...child.parentIds, custom.id];
      }
    }
  }

  return map;
}

// === UNIFIED GAME PACK CONTENT HELPERS (Shapes, Types, Vanilla Restore, Combine) ===

export function addOrUpdateShapeInPack(pack: TankPack, shape: CustomShapeConfig): TankPack {
  const nextShape: CustomShapeConfig = {
    ...structuredClone(shape),
    packId: pack.id,
    isCustom: true,
    updatedAt: Date.now(),
  };
  const existing = pack.shapes ?? [];
  const exists = existing.some((s) => s.id === nextShape.id);
  const shapes = exists
    ? existing.map((s) => (s.id === nextShape.id ? nextShape : s))
    : [...existing, nextShape];
  const deletedStockShapeIds = nextShape.replacesStockKind
    ? (pack.deletedStockShapeIds ?? []).filter((id) => id !== nextShape.replacesStockKind)
    : (pack.deletedStockShapeIds ?? []);
  return {
    ...pack,
    shapes,
    deletedStockShapeIds,
    isGamePack: true,
    updatedAt: Date.now(),
  };
}

export function deleteShapeFromPack(pack: TankPack, shapeId: string): TankPack {
  const target = (pack.shapes ?? []).find((s) => s.id === shapeId);
  const shapes = (pack.shapes ?? []).filter((s) => s.id !== shapeId);
  const deletedStockShapeIds = new Set(pack.deletedStockShapeIds ?? []);
  if (target?.replacesStockKind) {
    deletedStockShapeIds.add(target.replacesStockKind);
  }
  return {
    ...pack,
    shapes,
    deletedStockShapeIds: Array.from(deletedStockShapeIds),
    isGamePack: true,
    updatedAt: Date.now(),
  };
}

export function addOrUpdateTypeInPack(pack: TankPack, typeCfg: ShapeTypeConfig): TankPack {
  const existing = pack.types ?? getAllBaselineShapeTypes();
  const exists = existing.some((t) => t.id === typeCfg.id);
  const types = exists
    ? existing.map((t) => (t.id === typeCfg.id ? structuredClone(typeCfg) : t))
    : [...existing, structuredClone(typeCfg)];
  return {
    ...pack,
    types,
    deletedTypeIds: (pack.deletedTypeIds ?? []).filter((id) => id !== typeCfg.id),
    isGamePack: true,
    updatedAt: Date.now(),
  };
}

export function deleteTypeFromPack(pack: TankPack, typeId: string): TankPack {
  const types = (pack.types ?? getAllBaselineShapeTypes()).filter((t) => t.id !== typeId);
  const deletedTypeIds = new Set(pack.deletedTypeIds ?? []);
  if (BUILT_IN_SHAPE_TYPE_MAP[typeId]) deletedTypeIds.add(typeId);
  return {
    ...pack,
    types,
    deletedTypeIds: Array.from(deletedTypeIds),
    isGamePack: true,
    updatedAt: Date.now(),
  };
}

export function restoreVanillaTankInPack(pack: TankPack, stockId: string): TankPack {
  const stock = TANK_CLASSES[stockId];
  if (!stock) return pack;
  const now = Date.now();
  const restored: TankClassConfig = {
    ...structuredClone(stock),
    id: `vanilla_${stockId}`,
    packId: pack.id,
    isCustom: true,
    replacesStockId: stockId,
    createdAt: now,
    updatedAt: now,
  };
  const filtered = pack.tanks.filter((t) => t.replacesStockId !== stockId && t.id !== restored.id);
  return {
    ...pack,
    tanks: [restored, ...filtered],
    deletedStockTankIds: (pack.deletedStockTankIds ?? []).filter((id) => id !== stockId),
    updatedAt: now,
  };
}

export function restoreVanillaShapeInPack(pack: TankPack, kind: ShapeKind): TankPack {
  const restored = vanillaShapeToEditable(kind, pack.id);
  const filtered = (pack.shapes ?? []).filter((s) => s.replacesStockKind !== kind && s.id !== restored.id);
  return {
    ...pack,
    shapes: [restored, ...filtered],
    deletedStockShapeIds: (pack.deletedStockShapeIds ?? []).filter((id) => id !== kind),
    updatedAt: Date.now(),
  };
}

export function restoreVanillaTypeInPack(pack: TankPack, typeId: string): TankPack {
  const builtIn = BUILT_IN_SHAPE_TYPE_MAP[typeId];
  if (!builtIn) return pack;
  return addOrUpdateTypeInPack(pack, { ...structuredClone(builtIn), isVanillaDerived: true });
}

export function restoreAllVanillaInPack(pack: TankPack): TankPack {
  const now = Date.now();
  const customOnlyTanks = pack.tanks.filter((t) => !t.replacesStockId);
  const vanillaTanks: TankClassConfig[] = Object.values(TANK_CLASSES).map((vt) => ({
    ...structuredClone(vt),
    id: `vanilla_${vt.id}`,
    packId: pack.id,
    isCustom: true,
    replacesStockId: vt.id,
    createdAt: now,
    updatedAt: now,
  }));
  const customOnlyShapes = (pack.shapes ?? []).filter((s) => !s.replacesStockKind);
  const vanillaShapes = getAllBaselineEditableShapes(pack.id);
  const customOnlyTypes = (pack.types ?? []).filter((t) => !BUILT_IN_SHAPE_TYPE_MAP[t.id]);
  const vanillaTypes = getAllBaselineShapeTypes();

  return {
    ...pack,
    tanks: [...vanillaTanks, ...customOnlyTanks],
    shapes: [...vanillaShapes, ...customOnlyShapes],
    types: [...vanillaTypes, ...customOnlyTypes],
    deletedStockTankIds: [],
    deletedStockShapeIds: [],
    deletedTypeIds: [],
    updatedAt: now,
  };
}

/**
 * Combines multiple Game Packs / Tank Packs / Shape Packs into a single new Game Pack
 * with automatic ID collision remapping across tanks, upgrade links, and shapes.
 */
export function combineGamePacks(sources: TankPack[], name: string, description = ''): TankPack {
  const now = Date.now();
  const newPackId = genId('pack');
  const seenTankIds = new Set<string>(Object.keys(TANK_CLASSES));
  const seenShapeIds = new Set<string>();
  const combinedTanks: TankClassConfig[] = [];
  const combinedStarters: string[] = [];
  const combinedShapes: CustomShapeConfig[] = [];
  const typesMap = new Map<string, ShapeTypeConfig>();

  for (const bt of getAllBaselineShapeTypes()) {
    typesMap.set(bt.id, bt);
  }

  for (const src of sources) {
    const idMap = new Map<string, string>();
    for (const t of src.tanks) {
      let nextId = t.id;
      if (seenTankIds.has(nextId)) {
        nextId = genId('custom');
        idMap.set(t.id, nextId);
      }
      seenTankIds.add(nextId);
    }
    for (const t of src.tanks) {
      const cloned = structuredClone(t);
      const nextId = idMap.get(t.id) ?? t.id;
      combinedTanks.push({
        ...cloned,
        id: nextId,
        packId: newPackId,
        parentIds: cloned.parentIds.map((pid) => idMap.get(pid) ?? pid),
        upgradesTo: cloned.upgradesTo.map((cid) => idMap.get(cid) ?? cid),
      });
    }
    for (const sid of src.starterTankIds) {
      const mapped = idMap.get(sid) ?? sid;
      if (!combinedStarters.includes(mapped)) combinedStarters.push(mapped);
    }
    for (const sh of src.shapes ?? []) {
      let nextSid = sh.id;
      if (seenShapeIds.has(nextSid)) nextSid = genId('shape');
      seenShapeIds.add(nextSid);
      combinedShapes.push({ ...structuredClone(sh), id: nextSid, packId: newPackId });
    }
    for (const ty of src.types ?? []) {
      typesMap.set(ty.id, structuredClone(ty));
    }
  }

  return {
    id: newPackId,
    name: name.trim().slice(0, 48) || 'Combined Game Pack',
    description: description.trim().slice(0, 200) || `Combined from ${sources.length} packs.`,
    version: PACK_FORMAT_VERSION,
    tanks: combinedTanks,
    starterTankIds: combinedStarters,
    shapes: combinedShapes,
    types: Array.from(typesMap.values()),
    deletedStockTankIds: [],
    deletedStockShapeIds: [],
    deletedTypeIds: [],
    contentEnabled: { ...DEFAULT_CONTENT_TOGGLES },
    isGamePack: true,
    createdAt: now,
    updatedAt: now,
    metadata: {},
  };
}

export function computeGamePackSummary(pack: TankPack | null | undefined): {
  tankCount: number;
  shapeCount: number;
  typeCount: number;
  hasCustomContent: boolean;
} {
  if (!pack) return { tankCount: 0, shapeCount: 0, typeCount: 0, hasCustomContent: false };
  const tankCount = pack.tanks.length;
  const shapeCount = pack.shapes?.length ?? 0;
  const typeCount = pack.types?.length ?? 0;
  return {
    tankCount,
    shapeCount,
    typeCount,
    hasCustomContent: tankCount > 0 || shapeCount > 0 || typeCount > 0,
  };
}

