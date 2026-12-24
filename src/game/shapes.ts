import { ALL_SHAPE_KINDS, SHAPE_SPECS } from './constants.ts';
import {
  computeEntityScaleForLevel,
  computeLevelDamageScale,
  resolveLevelFromXp,
} from './progression.ts';
import type {
  CustomShapeBehavior,
  CustomShapeConfig,
  ShapeEntity,
  ShapeKind,
  ShapeLayer,
  ShapeLayerPrimitive,
  ShapeNode,
  ShapeTypeConfig,
  ShapeTypeVisualEffect,
  SuperRareShapeKind,
} from '../types/game.ts';

export const SUPER_RARE_SHAPE_KINDS: SuperRareShapeKind[] = [
  'astral_diamond',
  'void_prism',
  'solar_relic',
  'cobalt_obelisk',
  'crimson_nova',
  'ether_lotus',
  'quantum_cube',
  'celestial_crown',
];

export const BUILT_IN_SHAPE_TYPES: ShapeTypeConfig[] = [
  {
    id: 'shiny',
    name: 'Shiny',
    description: 'Glowing emerald sheen preserved from the classic Shiny Shapes system.',
    color: '#4ade80',
    outlineColor: '#15803d',
    healthMultiplier: 1.5,
    healthBonus: 0,
    xpMultiplier: 10,
    xpBonus: 0,
    rarityOneIn: 1400,
    visualEffect: 'shiny_pulse',
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'legendary',
    name: 'Legendary',
    description: 'Pure white radiant finish (pitch black for Eggs). +32% Health and +800% XP.',
    color: '#ffffff',
    outlineColor: '#cbd5e1',
    overridesByShapeKind: {
      egg: '#000000',
    },
    healthMultiplier: 1.32, // +32% HP
    healthBonus: 0,
    xpMultiplier: 9.0, // +800% XP (base + 800% = 9x)
    xpBonus: 0,
    rarityOneIn: 6500,
    visualEffect: 'legendary_aura',
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'rainbow',
    name: 'Rainbow',
    description: 'Mythic prismatic animation. 2× Health and +8,000% XP.',
    color: '#ff4df0',
    outlineColor: '#ffffff',
    healthMultiplier: 2.0, // 2× normal health
    healthBonus: 0,
    xpMultiplier: 81.0, // +8,000% XP (base + 8,000% = 81x)
    xpBonus: 0,
    rarityOneIn: 843217,
    visualEffect: 'rainbow_cycle',
    enabled: true,
    isBuiltIn: true,
  },
];

export const BUILT_IN_SHAPE_TYPE_MAP: Record<string, ShapeTypeConfig> = Object.fromEntries(
  BUILT_IN_SHAPE_TYPES.map((t) => [t.id, t]),
);

const SHAPE_BEHAVIORS: CustomShapeBehavior[] = [
  'static',
  'drift',
  'chase',
  'regen',
  'burst_death',
  'phase',
];

const SHAPE_LAYER_PRIMITIVES: ShapeLayerPrimitive[] = [
  'polygon',
  'circle',
  'rect',
  'star',
  'diamond',
  'ring',
  'custom_nodes',
];

const SHAPE_TYPE_EFFECTS: ShapeTypeVisualEffect[] = [
  'none',
  'shiny_pulse',
  'legendary_aura',
  'rainbow_cycle',
  'sparkle',
  'ring',
];

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeHexColor(v: unknown, fallback: string): string {
  if (typeof v !== 'string') return fallback;
  const trimmed = v.trim();
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed)) return trimmed.toLowerCase();
  return fallback;
}

function genShapeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Unbiased floating-point unit roll [0, 1) using CSPRNG where available.
 * Keeps super-rare and Rainbow rarity rolls cryptographically fair on servers.
 */
export function rollRandomUnit(): number {
  const c = (globalThis as { crypto?: { getRandomValues?: (arr: Uint32Array) => Uint32Array } }).crypto;
  if (c && typeof c.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    c.getRandomValues(buf);
    return buf[0] / 4294967296;
  }
  return Math.random();
}

export function generatePolygonNodes(sides: number, scale = 1): ShapeNode[] {
  const safeSides = Math.max(3, Math.min(20, Math.round(sides)));
  const nodes: ShapeNode[] = [];
  for (let i = 0; i < safeSides; i++) {
    const a = (i * Math.PI * 2) / safeSides - Math.PI / 2;
    nodes.push({
      id: `n_${i}`,
      x: Math.round(Math.cos(a) * scale * 1000) / 1000,
      y: Math.round(Math.sin(a) * scale * 1000) / 1000,
    });
  }
  return nodes;
}

export function createDefaultCustomShape(
  name = 'Custom Crystal',
  overrides: Partial<CustomShapeConfig> = {},
): CustomShapeConfig {
  const now = Date.now();
  const sides = overrides.sides ?? 5;
  return {
    id: overrides.id ?? genShapeId('shape'),
    name: name.trim().slice(0, 36) || 'Custom Shape',
    description: overrides.description ?? 'Custom shape created in the Httos.io Shape Editor.',
    isCustom: true,
    isVanillaDerived: overrides.isVanillaDerived ?? false,
    replacesStockKind: overrides.replacesStockKind,
    isSuperRare: overrides.isSuperRare ?? false,
    sides,
    radius: overrides.radius ?? 26,
    hp: overrides.hp ?? 90,
    damage: overrides.damage ?? 12,
    xp: overrides.xp ?? 120,
    score: overrides.score ?? 120,
    mass: overrides.mass ?? 1.6,
    color: overrides.color ?? '#38bdf8',
    outlineColor: overrides.outlineColor,
    outlineWidth: overrides.outlineWidth ?? 3,
    opacity: overrides.opacity ?? 1,
    nodes: overrides.nodes ? structuredClone(overrides.nodes) : generatePolygonNodes(sides),
    collisionMode: overrides.collisionMode ?? 'circle',
    collisionRadiusScale: overrides.collisionRadiusScale ?? 1,
    layers: overrides.layers ? structuredClone(overrides.layers) : [],
    behavior: overrides.behavior ?? 'drift',
    angularVel: overrides.angularVel ?? 0.55,
    rarityOneIn: overrides.rarityOneIn,
    spawnWeight: overrides.spawnWeight ?? 2.5,
    centerBias: overrides.centerBias ?? false,
    allowedTypeIds: overrides.allowedTypeIds ? [...overrides.allowedTypeIds] : undefined,
    packId: overrides.packId,
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now,
  };
}

/**
 * Converts a built-in vanilla or super-rare ShapeKind into an editable CustomShapeConfig
 * while leaving the protected SHAPE_SPECS baseline completely untouched.
 */
export function vanillaShapeToEditable(kind: ShapeKind, packId?: string): CustomShapeConfig {
  const spec = SHAPE_SPECS[kind];
  const now = Date.now();
  return {
    id: `vanilla_${kind}`,
    name: spec.name,
    description: spec.description ?? `Editable copy of baseline ${spec.name}.`,
    isCustom: true,
    isVanillaDerived: true,
    replacesStockKind: kind,
    isSuperRare: Boolean(spec.isSuperRare),
    sides: spec.sides,
    radius: spec.radius,
    hp: spec.hp,
    damage: spec.damage,
    xp: spec.xp,
    score: spec.score,
    mass: spec.mass,
    color: spec.color,
    outlineColor: spec.outlineColor,
    outlineWidth: Math.max(2, Math.min(6, Math.round(spec.radius * 0.14))),
    opacity: 1,
    nodes:
      kind === 'egg'
        ? generatePolygonNodes(12, 1).map((n) => ({ ...n, x: Math.round(n.x * 0.84 * 1000) / 1000, y: Math.round(n.y * 1.14 * 1000) / 1000 }))
        : generatePolygonNodes(spec.sides, 1),
    collisionMode: 'circle',
    collisionRadiusScale: 1,
    layers: [],
    behavior: spec.behavior ?? (kind === 'crasher' || kind === 'sentry_crasher' ? 'chase' : 'drift'),
    angularVel:
      kind === 'crasher' || kind === 'sentry_crasher'
        ? 1.4
        : kind === 'octagon' ||
          kind === 'nonagon' ||
          kind === 'decagon' ||
          kind === 'hendecagon' ||
          kind === 'dodecagon' ||
          kind === 'tridecagon'
        ? 0.3
        : 0.65,
    rarityOneIn: spec.rarityOneIn,
    spawnWeight: spec.spawnWeight,
    centerBias:
      kind === 'alpha_pentagon' ||
      kind === 'beta_pentagon' ||
      kind === 'pentagon' ||
      kind === 'heptagon' ||
      kind === 'octagon' ||
      kind === 'nonagon' ||
      kind === 'decagon' ||
      kind === 'hendecagon' ||
      kind === 'dodecagon' ||
      kind === 'tridecagon' ||
      kind === 'crasher' ||
      kind === 'sentry_crasher',
    packId,
    createdAt: now,
    updatedAt: now,
  };
}

export function getAllBaselineEditableShapes(packId?: string): CustomShapeConfig[] {
  return ALL_SHAPE_KINDS.map((kind) => vanillaShapeToEditable(kind, packId));
}

export function getAllBaselineShapeTypes(): ShapeTypeConfig[] {
  return BUILT_IN_SHAPE_TYPES.map((t) => ({
    ...structuredClone(t),
    isVanillaDerived: true,
  }));
}

export function sanitizeShapeNodes(raw: unknown, fallbackSides = 4): ShapeNode[] {
  if (!Array.isArray(raw)) return generatePolygonNodes(fallbackSides);
  const out: ShapeNode[] = [];
  for (let i = 0; i < Math.min(32, raw.length); i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<ShapeNode>;
    out.push({
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 24) : `n_${i}`,
      x: Math.round(clampNum(obj.x, -2.5, 2.5, 0) * 1000) / 1000,
      y: Math.round(clampNum(obj.y, -2.5, 2.5, 0) * 1000) / 1000,
    });
  }
  return out.length >= 3 ? out : generatePolygonNodes(fallbackSides);
}

export function sanitizeShapeLayer(raw: unknown, idx = 0): ShapeLayer | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<ShapeLayer>;
  const primitive: ShapeLayerPrimitive = SHAPE_LAYER_PRIMITIVES.includes(obj.primitive as ShapeLayerPrimitive)
    ? (obj.primitive as ShapeLayerPrimitive)
    : 'polygon';
  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 32) : genShapeId('lyr'),
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 32) : `Layer ${idx + 1}`,
    primitive,
    sides: obj.sides !== undefined ? Math.round(clampNum(obj.sides, 3, 20, 4)) : 4,
    color: sanitizeHexColor(obj.color, '#ffffff'),
    outlineColor: typeof obj.outlineColor === 'string' && obj.outlineColor.trim() ? sanitizeHexColor(obj.outlineColor, '#0f172a') : undefined,
    outlineWidth: clampNum(obj.outlineWidth, 0, 12, 2),
    offsetX: clampNum(obj.offsetX, -2, 2, 0),
    offsetY: clampNum(obj.offsetY, -2, 2, 0),
    scale: clampNum(obj.scale, 0.1, 3.0, 0.6),
    rotation: clampNum(obj.rotation, -Math.PI * 2, Math.PI * 2, 0),
    opacity: clampNum(obj.opacity, 0, 1, 0.85),
    zIndex: Math.round(clampNum(obj.zIndex, -10, 10, 1)),
    visible: obj.visible !== false,
    nodes: primitive === 'custom_nodes' ? sanitizeShapeNodes(obj.nodes, 4) : undefined,
  };
}

export function validateAndSanitizeCustomShape(raw: unknown): {
  valid: boolean;
  config?: CustomShapeConfig;
  error?: string;
} {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Shape must be a JSON object.' };
  }
  const obj = raw as Partial<CustomShapeConfig>;
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 36) : '';
  if (!name) return { valid: false, error: 'Shape name is required.' };

  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 48) : genShapeId('shape');
  const sides = Math.round(clampNum(obj.sides, 3, 20, 4));
  const nodes = sanitizeShapeNodes(obj.nodes, sides);
  const layers: ShapeLayer[] = [];
  if (Array.isArray(obj.layers)) {
    for (let i = 0; i < Math.min(16, obj.layers.length); i++) {
      const sanitized = sanitizeShapeLayer(obj.layers[i], i);
      if (sanitized) layers.push(sanitized);
    }
  }

  const replacesStockKind =
    typeof obj.replacesStockKind === 'string' && ALL_SHAPE_KINDS.includes(obj.replacesStockKind as ShapeKind)
      ? (obj.replacesStockKind as ShapeKind)
      : undefined;

  const behavior: CustomShapeBehavior = SHAPE_BEHAVIORS.includes(obj.behavior as CustomShapeBehavior)
    ? (obj.behavior as CustomShapeBehavior)
    : 'drift';

  const rarityOneIn =
    typeof obj.rarityOneIn === 'number' && Number.isFinite(obj.rarityOneIn) && obj.rarityOneIn >= 1
      ? Math.min(100_000_000, Math.round(obj.rarityOneIn))
      : undefined;

  const allowedTypeIds = Array.isArray(obj.allowedTypeIds)
    ? obj.allowedTypeIds
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.trim().slice(0, 32))
        .slice(0, 24)
    : undefined;

  const config: CustomShapeConfig = {
    id,
    name,
    description: typeof obj.description === 'string' ? obj.description.trim().slice(0, 200) : '',
    isCustom: true,
    isVanillaDerived: Boolean(obj.isVanillaDerived),
    replacesStockKind,
    isSuperRare: Boolean(obj.isSuperRare),
    sides,
    radius: clampNum(obj.radius, 6, 400, 26),
    hp: clampNum(obj.hp, 1, 100000, 90),
    damage: clampNum(obj.damage, 0, 500, 12),
    xp: clampNum(obj.xp, 0, 5_000_000, 120),
    score: clampNum(obj.score, 0, 5_000_000, clampNum(obj.xp, 0, 5_000_000, 120)),
    mass: clampNum(obj.mass, 0.2, 30, 1.6),
    color: sanitizeHexColor(obj.color, '#38bdf8'),
    outlineColor: typeof obj.outlineColor === 'string' && obj.outlineColor.trim() ? sanitizeHexColor(obj.outlineColor, '#0369a1') : undefined,
    outlineWidth: clampNum(obj.outlineWidth, 0, 14, 3),
    opacity: clampNum(obj.opacity, 0.05, 1, 1),
    nodes,
    collisionMode: obj.collisionMode === 'polygon' ? 'polygon' : 'circle',
    collisionRadiusScale: clampNum(obj.collisionRadiusScale, 0.4, 1.8, 1),
    layers,
    behavior,
    angularVel: clampNum(obj.angularVel, -4, 4, 0.55),
    rarityOneIn,
    spawnWeight: clampNum(obj.spawnWeight, 0, 100, 2.5),
    centerBias: Boolean(obj.centerBias),
    allowedTypeIds,
    packId: typeof obj.packId === 'string' ? obj.packId.trim().slice(0, 48) : undefined,
    createdAt: typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt) ? obj.createdAt : Date.now(),
    updatedAt: typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now(),
  };

  return { valid: true, config };
}

export function validateAndSanitizeShapeType(raw: unknown): {
  valid: boolean;
  config?: ShapeTypeConfig;
  error?: string;
} {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Shape Type must be a JSON object.' };
  }
  const obj = raw as Partial<ShapeTypeConfig>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 32) : '';
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 32) : '';
  if (!id || !name) return { valid: false, error: 'Shape Type id and name are required.' };

  const overridesByShapeKind: Record<string, string> = {};
  if (obj.overridesByShapeKind && typeof obj.overridesByShapeKind === 'object') {
    for (const [k, v] of Object.entries(obj.overridesByShapeKind).slice(0, 40)) {
      if (typeof v === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v.trim())) {
        overridesByShapeKind[k.slice(0, 48)] = v.trim().toLowerCase();
      }
    }
  }

  const visualEffect: ShapeTypeVisualEffect = SHAPE_TYPE_EFFECTS.includes(obj.visualEffect as ShapeTypeVisualEffect)
    ? (obj.visualEffect as ShapeTypeVisualEffect)
    : 'none';

  return {
    valid: true,
    config: {
      id,
      name,
      description: typeof obj.description === 'string' ? obj.description.trim().slice(0, 180) : undefined,
      color: sanitizeHexColor(obj.color, '#ffffff'),
      outlineColor: typeof obj.outlineColor === 'string' && obj.outlineColor.trim() ? sanitizeHexColor(obj.outlineColor, '#334155') : undefined,
      overridesByShapeKind: Object.keys(overridesByShapeKind).length > 0 ? overridesByShapeKind : undefined,
      healthMultiplier: clampNum(obj.healthMultiplier, 0.1, 100, 1),
      healthBonus: clampNum(obj.healthBonus, 0, 100000, 0),
      xpMultiplier: clampNum(obj.xpMultiplier, 0.1, 1000, 1),
      xpBonus: clampNum(obj.xpBonus, 0, 5_000_000, 0),
      rarityOneIn: Math.max(1, Math.min(100_000_000, Math.round(clampNum(obj.rarityOneIn, 1, 100_000_000, 1000)))),
      visualEffect,
      enabled: obj.enabled !== false,
      isBuiltIn: Boolean(obj.isBuiltIn || BUILT_IN_SHAPE_TYPE_MAP[id]),
      isVanillaDerived: Boolean(obj.isVanillaDerived),
    },
  };
}

export function exportSingleShapeJson(shape: CustomShapeConfig): string {
  return JSON.stringify(
    {
      format: 'httos-io-shape',
      version: 1,
      exportedAt: Date.now(),
      shape,
    },
    null,
    2,
  );
}

export function importSingleShapeJson(jsonText: string): {
  ok: boolean;
  shape?: CustomShapeConfig;
  error?: string;
} {
  try {
    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    const raw =
      parsed && typeof parsed === 'object' && parsed.shape && typeof parsed.shape === 'object'
        ? parsed.shape
        : parsed;
    const check = validateAndSanitizeCustomShape(raw);
    if (!check.valid || !check.config) {
      return { ok: false, error: check.error || 'Invalid shape file.' };
    }
    return {
      ok: true,
      shape: {
        ...check.config,
        id: genShapeId('shape'),
        isVanillaDerived: false,
        updatedAt: Date.now(),
      },
    };
  } catch {
    return { ok: false, error: 'Invalid JSON syntax in shape file.' };
  }
}

/**
 * Resolves the active Shape Type list merging built-in Types with pack overrides/customs.
 */
export function resolveActiveShapeTypes(
  customTypes: ShapeTypeConfig[] = [],
  deletedTypeIds: string[] = [],
): ShapeTypeConfig[] {
  const deletedSet = new Set(deletedTypeIds);
  const byId = new Map<string, ShapeTypeConfig>();
  for (const bt of BUILT_IN_SHAPE_TYPES) {
    if (!deletedSet.has(bt.id)) {
      byId.set(bt.id, structuredClone(bt));
    }
  }
  for (const ct of customTypes) {
    if (deletedSet.has(ct.id)) continue;
    byId.set(ct.id, structuredClone(ct));
  }
  return Array.from(byId.values());
}

/**
 * Computes effective color for a given Shape + Type combination.
 * Ensures Legendary Eggs are ALWAYS pitch black (#000000).
 */
export function resolveTypeColorForShape(
  typeConfig: ShapeTypeConfig,
  shapeKind: ShapeKind,
  customShapeId?: string,
): string {
  if (customShapeId && typeConfig.overridesByShapeKind?.[customShapeId]) {
    return typeConfig.overridesByShapeKind[customShapeId];
  }
  if (typeConfig.overridesByShapeKind?.[shapeKind]) {
    return typeConfig.overridesByShapeKind[shapeKind];
  }
  if (typeConfig.id === 'legendary' && shapeKind === 'egg') {
    return '#000000';
  }
  return typeConfig.color;
}

/**
 * Applies a Shape Type to a ShapeEntity exactly ONCE (idempotent via shape.typeApplied guard).
 * Never accidentally doubles health or XP modifiers.
 */
export function applyShapeType(shape: ShapeEntity, typeConfig: ShapeTypeConfig): ShapeEntity {
  if (shape.typeApplied) return shape;

  const hpMult = Math.max(0.1, typeConfig.healthMultiplier || 1);
  const hpBonus = Math.max(0, typeConfig.healthBonus || 0);
  const xpMult = Math.max(0.1, typeConfig.xpMultiplier || 1);
  const xpBonus = Math.max(0, typeConfig.xpBonus || 0);

  shape.maxHp = Math.max(1, Math.round(shape.maxHp * hpMult + hpBonus));
  shape.hp = shape.maxHp;
  shape.xpValue = Math.max(1, Math.round(shape.xpValue * xpMult + xpBonus));
  shape.scoreValue = Math.max(1, Math.round(shape.scoreValue * xpMult + xpBonus));

  const resolvedColor = resolveTypeColorForShape(typeConfig, shape.kind, shape.customShapeId);
  shape.color = resolvedColor;
  if (typeConfig.id === 'legendary' && shape.kind === 'egg') {
    shape.outlineColor = '#334155';
  } else if (typeConfig.outlineColor) {
    shape.outlineColor = typeConfig.outlineColor;
  }

  shape.shapeTypeId = typeConfig.id;
  shape.shapeTypeName = typeConfig.name;
  shape.shapeTypeEffect = typeConfig.visualEffect;
  shape.typeApplied = true;
  return shape;
}

/**
 * Rolls universal Shape Types from rarest to most common using CSPRNG.
 * Respects per-shape allowedTypeIds and arena rareShapeMultiplier.
 */
export function rollShapeType(
  shape: ShapeEntity,
  availableTypes: ShapeTypeConfig[],
  rareShapeMultiplier = 1,
  allowedTypeIds?: string[],
): ShapeTypeConfig | null {
  if (shape.typeApplied) return null;
  if (rareShapeMultiplier <= 0) return null;

  // Legacy shiny_* stock shapes already carry their shiny appearance unless upgraded to Legendary/Rainbow
  const allowedSet = allowedTypeIds && allowedTypeIds.length > 0 ? new Set(allowedTypeIds) : null;

  const candidates = availableTypes
    .filter((t) => {
      if (!t.enabled || t.rarityOneIn <= 0) return false;
      if (allowedSet && !allowedSet.has(t.id)) return false;
      if (shape.kind.startsWith('shiny_') && t.id === 'shiny') return false;
      return true;
    })
    .sort((a, b) => b.rarityOneIn - a.rarityOneIn); // rarest first

  for (const typeCfg of candidates) {
    const chance = Math.min(1, rareShapeMultiplier / Math.max(1, typeCfg.rarityOneIn));
    if (rollRandomUnit() < chance) {
      return typeCfg;
    }
  }
  return null;
}

/**
 * Formats a 1-in-N rarity chance nicely for UI display (e.g. "1 in 843,217").
 */
export function formatRarityOneIn(oneIn: number): string {
  const safe = Math.max(1, Math.round(oneIn));
  return `1 in ${safe.toLocaleString()}`;
}

/**
 * Lightweight geometry cache mapping normalized shape node key -> pixel vertex offsets.
 * Avoids recalculating cos/sin or array allocations every frame.
 */
const nodeCache = new Map<string, Array<{ x: number; y: number }>>();

export function getCachedPolygonVertices(sides: number, radius: number): Array<{ x: number; y: number }> {
  const roundedR = Math.round(radius * 2) / 2;
  const key = `${sides}:${roundedR}`;
  const hit = nodeCache.get(key);
  if (hit) return hit;

  const verts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < sides; i++) {
    const a = (i * Math.PI * 2) / sides;
    verts.push({ x: Math.cos(a) * roundedR, y: Math.sin(a) * roundedR });
  }
  if (nodeCache.size > 400) nodeCache.clear();
  nodeCache.set(key, verts);
  return verts;
}

/**
 * Returns effective spawnable shape list merging baseline vanilla shapes with Game Pack custom shapes,
 * overrides, and soft deletions. Never mutates protected baseline SHAPE_SPECS.
 */
export interface SpawnableShapeEntry {
  key: string;
  kind: ShapeKind;
  custom?: CustomShapeConfig;
  spec: {
    name: string;
    sides: number;
    radius: number;
    hp: number;
    damage: number;
    xp: number;
    score: number;
    color: string;
    outlineColor?: string;
    outlineWidth?: number;
    opacity?: number;
    spawnWeight: number;
    mass: number;
    isRare?: boolean;
    isShiny?: boolean;
    isSuperRare?: boolean;
    rarityOneIn?: number;
    centerBias?: boolean;
    behavior?: CustomShapeBehavior;
    angularVel?: number;
    nodes?: ShapeNode[];
    layers?: ShapeLayer[];
    collisionMode?: 'circle' | 'polygon';
    collisionRadiusScale?: number;
    allowedTypeIds?: string[];
  };
}

export function buildSpawnableShapeRegistry(
  customShapes: CustomShapeConfig[] = [],
  deletedStockShapeIds: string[] = [],
): SpawnableShapeEntry[] {
  const deletedSet = new Set(deletedStockShapeIds);
  const overrideByStock = new Map<ShapeKind, CustomShapeConfig>();
  const standaloneCustoms: CustomShapeConfig[] = [];

  for (const cs of customShapes) {
    if (cs.replacesStockKind) {
      overrideByStock.set(cs.replacesStockKind, cs);
    } else {
      standaloneCustoms.push(cs);
    }
  }

  const out: SpawnableShapeEntry[] = [];

  for (const kind of ALL_SHAPE_KINDS) {
    if (deletedSet.has(kind)) continue;
    const ov = overrideByStock.get(kind);
    if (ov) {
      out.push({
        key: ov.id,
        kind,
        custom: ov,
        spec: {
          name: ov.name,
          sides: ov.sides,
          radius: ov.radius,
          hp: ov.hp,
          damage: ov.damage,
          xp: ov.xp,
          score: ov.score,
          color: ov.color,
          outlineColor: ov.outlineColor,
          outlineWidth: ov.outlineWidth,
          opacity: ov.opacity,
          spawnWeight: ov.spawnWeight,
          mass: ov.mass,
          isRare: Boolean(SHAPE_SPECS[kind].isRare || ov.isSuperRare),
          isShiny: Boolean(SHAPE_SPECS[kind].isShiny),
          isSuperRare: Boolean(ov.isSuperRare ?? SHAPE_SPECS[kind].isSuperRare),
          rarityOneIn: ov.rarityOneIn ?? SHAPE_SPECS[kind].rarityOneIn,
          centerBias: ov.centerBias,
          behavior: ov.behavior,
          angularVel: ov.angularVel,
          nodes: ov.nodes,
          layers: ov.layers,
          collisionMode: ov.collisionMode,
          collisionRadiusScale: ov.collisionRadiusScale,
          allowedTypeIds: ov.allowedTypeIds,
        },
      });
    } else {
      const base = SHAPE_SPECS[kind];
      out.push({
        key: kind,
        kind,
        spec: {
          name: base.name,
          sides: base.sides,
          radius: base.radius,
          hp: base.hp,
          damage: base.damage,
          xp: base.xp,
          score: base.score,
          color: base.color,
          outlineColor: base.outlineColor,
          spawnWeight: base.spawnWeight,
          mass: base.mass,
          isRare: base.isRare,
          isShiny: base.isShiny,
          isSuperRare: base.isSuperRare,
          rarityOneIn: base.rarityOneIn,
          behavior: base.behavior,
          centerBias:
            kind === 'alpha_pentagon' ||
            kind === 'beta_pentagon' ||
            kind === 'pentagon' ||
            kind === 'heptagon' ||
            kind === 'octagon' ||
            kind === 'nonagon' ||
            kind === 'decagon' ||
            kind === 'hendecagon' ||
            kind === 'dodecagon' ||
            kind === 'tridecagon' ||
            kind === 'crasher' ||
            kind === 'sentry_crasher',
        },
      });
    }
  }

  for (const cs of standaloneCustoms) {
    out.push({
      key: cs.id,
      kind: 'square', // fallback kind for legacy networking/AI classification
      custom: cs,
      spec: {
        name: cs.name,
        sides: cs.sides,
        radius: cs.radius,
        hp: cs.hp,
        damage: cs.damage,
        xp: cs.xp,
        score: cs.score,
        color: cs.color,
        outlineColor: cs.outlineColor,
        outlineWidth: cs.outlineWidth,
        opacity: cs.opacity,
        spawnWeight: cs.spawnWeight,
        mass: cs.mass,
        isRare: Boolean(cs.isSuperRare || (cs.rarityOneIn && cs.rarityOneIn >= 100)),
        isSuperRare: cs.isSuperRare,
        rarityOneIn: cs.rarityOneIn,
        centerBias: cs.centerBias,
        behavior: cs.behavior,
        angularVel: cs.angularVel,
        nodes: cs.nodes,
        layers: cs.layers,
        collisionMode: cs.collisionMode,
        collisionRadiusScale: cs.collisionRadiusScale,
        allowedTypeIds: cs.allowedTypeIds,
      },
    });
  }

  return out;
}

// === SHAPE SCORE & LEVEL PROGRESSION ===
// Shapes gain exactly 10% (90% less) of the equivalent player kill bounty, ONLY from defeating real players.
// Internal XP and Score are NEVER exposed in UI or network snapshots.
export const SHAPE_PLAYER_KILL_REWARD_RATIO = 0.1;
export const SHAPE_HP_BONUS_PER_LEVEL = 0.004; // +0.4% max HP per level up
export const SHAPE_REGEN_BONUS_PER_LEVEL = 0.0003; // +0.03% HP regen per level up

export function getShapeBaseRegenRate(shape: ShapeEntity): number {
  if (shape.baseRegenRate !== undefined) return shape.baseRegenRate;
  if (shape.kind === 'heptagon' || shape.behavior === 'regen') {
    return shape.isSuperRare ? 0.028 : 0.014;
  }
  return 0;
}

/**
 * Snapshots a shape's base statistics (after any universal Shape Type multiplier is applied)
 * so repeated level-ups always compute bonuses from base values instead of compounding.
 */
export function ensureShapeBaseStats(shape: ShapeEntity): void {
  if (shape.baseMaxHp === undefined) shape.baseMaxHp = Math.max(1, shape.maxHp);
  if (shape.baseRadius === undefined) shape.baseRadius = Math.max(4, shape.radius);
  if (shape.baseDamage === undefined) shape.baseDamage = Math.max(0, shape.damage);
  if (shape.baseRegenRate === undefined) shape.baseRegenRate = getShapeBaseRegenRate(shape);
  if (shape.level === undefined) shape.level = 1;
  if (shape.internalXp === undefined) shape.internalXp = 0;
  if (shape.internalScore === undefined) shape.internalScore = 0;
}

/**
 * Effective health regeneration fraction per second: base regen + 0.03% per level up.
 * Example: 100 level ups => +0.03 (3.0%/sec) added regeneration.
 */
export function computeShapeEffectiveRegenRate(shape: ShapeEntity): number {
  const baseRate = getShapeBaseRegenRate(shape);
  const levelUps = Math.max(0, (shape.level ?? 1) - 1);
  return baseRate + levelUps * SHAPE_REGEN_BONUS_PER_LEVEL;
}

/**
 * Recomputes a shape's active gameplay stats strictly from its captured base stats.
 */
export function recomputeShapeStatsFromLevel(shape: ShapeEntity): void {
  ensureShapeBaseStats(shape);
  const lv = Math.max(1, Math.min(1_000_000, Math.floor(shape.level ?? 1)));
  const levelsGained = lv - 1;
  const colRatio =
    shape.baseRadius! > 0 && shape.collisionRadius !== undefined && shape.radius > 0
      ? Math.max(0.4, Math.min(1.8, shape.collisionRadius / shape.radius))
      : 1;

  const prevMaxHp = shape.maxHp;
  const nextMaxHp = Math.min(
    Number.MAX_SAFE_INTEGER,
    Math.max(1, Math.round(shape.baseMaxHp! * (1 + levelsGained * SHAPE_HP_BONUS_PER_LEVEL))),
  );
  shape.maxHp = nextMaxHp;
  if (nextMaxHp > prevMaxHp && shape.hp > 0) {
    shape.hp = Math.min(nextMaxHp, shape.hp + (nextMaxHp - prevMaxHp));
  } else {
    shape.hp = Math.min(nextMaxHp, shape.hp);
  }

  // Keep progressed shapes visibly larger while capping extreme radius for playability
  const sizeScale = Math.min(3.5, computeEntityScaleForLevel(lv, true));
  shape.radius = Math.round(shape.baseRadius! * sizeScale * 10) / 10;
  shape.collisionRadius = Math.round(shape.radius * colRatio * 10) / 10;

  // Scale body damage using the shared level-based damage scaling curve
  shape.damage = Math.min(
    1_000_000,
    Math.round(shape.baseDamage! * computeLevelDamageScale(lv, true) * 10) / 10,
  );
}

/**
 * Applies rewards when a shape defeats a REAL player (never bots).
 * Awards exactly 10% (90% less) of the equivalent player kill XP & Score reward.
 */
export function applyShapePlayerKillReward(
  shape: ShapeEntity,
  victimXp: number,
  victimScore: number,
): { leveledUp: boolean; newLevel: number; xpAdded: number; scoreAdded: number } {
  ensureShapeBaseStats(shape);
  const safeVictimXp = Number.isFinite(victimXp) ? Math.max(0, victimXp) : 0;
  const safeVictimScore = Number.isFinite(victimScore) ? Math.max(0, victimScore) : 0;

  // Matches player kill bounty formulas in engine.ts, reduced by 90% (x 0.1)
  const equivPlayerXp = Math.max(250, Math.round(safeVictimXp * 0.45));
  const equivPlayerScore = Math.max(250, Math.round(safeVictimScore * 0.5));
  const xpAdded = Math.max(1, Math.round(equivPlayerXp * SHAPE_PLAYER_KILL_REWARD_RATIO));
  const scoreAdded = Math.max(1, Math.round(equivPlayerScore * SHAPE_PLAYER_KILL_REWARD_RATIO));

  const prevLevel = shape.level ?? 1;
  shape.internalXp = Math.min(Number.MAX_SAFE_INTEGER, (shape.internalXp ?? 0) + xpAdded);
  shape.internalScore = Math.min(Number.MAX_SAFE_INTEGER, (shape.internalScore ?? 0) + scoreAdded);

  const nextLevel = resolveLevelFromXp(prevLevel, shape.internalXp, 1_000_000);
  shape.level = nextLevel;

  if (nextLevel > prevLevel) {
    recomputeShapeStatsFromLevel(shape);
  }

  return {
    leveledUp: nextLevel > prevLevel,
    newLevel: nextLevel,
    xpAdded,
    scoreAdded,
  };
}

/**
 * Claims and clears a shape's accumulated hidden progression XP & Score exactly once.
 */
export function claimShapeAccumulatedRewards(shape: ShapeEntity): { xp: number; score: number } {
  if (shape.rewardClaimed) {
    return { xp: 0, score: 0 };
  }
  shape.rewardClaimed = true;
  const xp = Math.max(0, Number.isFinite(shape.internalXp) ? (shape.internalXp ?? 0) : 0);
  const score = Math.max(0, Number.isFinite(shape.internalScore) ? (shape.internalScore ?? 0) : 0);
  shape.internalXp = 0;
  shape.internalScore = 0;
  return { xp, score };
}
