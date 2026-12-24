import { TANK_CLASSES, validateAndSanitizeTankConfig } from './tanks.ts';
import type { GameMode, TankClassConfig } from '../types/game.ts';

/**
 * Lightweight, safe source-code modding registry for Httos.io.
 *
 * Modders can register validated custom tanks or gameplay preset overrides
 * at build time without modifying core simulation code. Imported JSON/configs
 * are always sanitized through `validateAndSanitizeTankConfig` so untrusted
 * values or code can never execute inside the engine or server.
 *
 * Note: For multiplayer parity, client and server builds should import and
 * register the same mod modules. Stock-only (`noCheats`) lobbies still block
 * custom/mod tanks unless custom tanks are enabled for that room.
 */
export interface ModModeOverride {
  xpMultiplier?: number;
  shapeDensity?: number;
}

export interface HttosModDefinition {
  id: string;
  name: string;
  version: string;
  author?: string;
  description?: string;
  tanks?: TankClassConfig[];
  modeOverrides?: Partial<Record<GameMode, ModModeOverride>>;
}

const VALID_GAME_MODES: ReadonlySet<string> = new Set<GameMode>([
  'ffa',
  'two_teams',
  'four_teams',
  'sandbox',
  'test_arena',
]);

const MOD_ID_REGEX = /^[a-z0-9_-]{2,48}$/i;
const registeredMods = new Map<string, HttosModDefinition>();

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function sanitizeModeOverrides(
  rawOverrides: unknown,
  modId: string,
): { ok: true; value?: Partial<Record<GameMode, ModModeOverride>> } | { ok: false; error: string } {
  if (rawOverrides === undefined) return { ok: true, value: undefined };
  if (!rawOverrides || typeof rawOverrides !== 'object' || Array.isArray(rawOverrides)) {
    return { ok: false, error: `Invalid modeOverrides in mod "${modId}": expected an object.` };
  }

  const out: Partial<Record<GameMode, ModModeOverride>> = {};
  for (const [modeKey, rawEntry] of Object.entries(rawOverrides as Record<string, unknown>)) {
    if (!VALID_GAME_MODES.has(modeKey)) {
      return { ok: false, error: `Unknown game mode "${modeKey}" in mod "${modId}".` };
    }
    if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) {
      return { ok: false, error: `Invalid override for mode "${modeKey}" in mod "${modId}".` };
    }
    const entry = rawEntry as Record<string, unknown>;
    const sanitized: ModModeOverride = {};

    if (entry.xpMultiplier !== undefined) {
      const xp = Number(entry.xpMultiplier);
      if (!Number.isFinite(xp) || xp <= 0) {
        return {
          ok: false,
          error: `Invalid xpMultiplier for mode "${modeKey}" in mod "${modId}": must be a finite positive number.`,
        };
      }
      sanitized.xpMultiplier = clamp(xp, 0.25, 10);
    }

    if (entry.shapeDensity !== undefined) {
      const density = Number(entry.shapeDensity);
      if (!Number.isFinite(density) || density <= 0) {
        return {
          ok: false,
          error: `Invalid shapeDensity for mode "${modeKey}" in mod "${modId}": must be a finite positive number.`,
        };
      }
      sanitized.shapeDensity = clamp(density, 0.25, 3);
    }

    if (sanitized.xpMultiplier !== undefined || sanitized.shapeDensity !== undefined) {
      out[modeKey as GameMode] = sanitized;
    }
  }

  return { ok: true, value: Object.keys(out).length > 0 ? out : undefined };
}

export function registerMod(mod: HttosModDefinition): { ok: boolean; error?: string } {
  if (!mod || typeof mod !== 'object' || Array.isArray(mod)) {
    return { ok: false, error: 'Mod definition must be an object.' };
  }

  const id = typeof mod.id === 'string' ? mod.id.trim() : '';
  if (!id || !MOD_ID_REGEX.test(id)) {
    return { ok: false, error: 'Mod id must be 2–48 alphanumeric characters, dashes, or underscores.' };
  }

  if (registeredMods.has(id)) {
    return { ok: false, error: `Mod "${id}" is already registered.` };
  }

  const name = typeof mod.name === 'string' ? mod.name.trim() : '';
  if (!name) {
    return { ok: false, error: `Mod "${id}" must specify a non-empty name.` };
  }

  if (mod.tanks !== undefined && !Array.isArray(mod.tanks)) {
    return { ok: false, error: `Invalid tanks list in mod "${id}": expected an array.` };
  }

  const existingTankIds = new Set<string>();
  for (const existingMod of registeredMods.values()) {
    for (const tank of existingMod.tanks ?? []) {
      existingTankIds.add(tank.id);
    }
  }

  const sanitizedTanks: TankClassConfig[] = [];
  const seenInMod = new Set<string>();
  for (const raw of mod.tanks ?? []) {
    const check = validateAndSanitizeTankConfig(raw);
    if (!check.valid || !check.config) {
      return { ok: false, error: `Invalid tank in mod "${id}": ${check.error || 'validation failed'}` };
    }
    const tankId = check.config.id;
    if (Object.prototype.hasOwnProperty.call(TANK_CLASSES, tankId)) {
      return {
        ok: false,
        error: `Tank id "${tankId}" in mod "${id}" collides with a built-in vanilla tank.`,
      };
    }
    if (seenInMod.has(tankId)) {
      return { ok: false, error: `Duplicate tank id "${tankId}" inside mod "${id}".` };
    }
    if (existingTankIds.has(tankId)) {
      return { ok: false, error: `Tank id "${tankId}" in mod "${id}" is already registered by another mod.` };
    }
    seenInMod.add(tankId);
    sanitizedTanks.push(check.config);
  }

  const overrideCheck = sanitizeModeOverrides(mod.modeOverrides, id);
  if (!overrideCheck.ok) {
    return { ok: false, error: overrideCheck.error };
  }

  registeredMods.set(id, {
    ...mod,
    id,
    name,
    version: typeof mod.version === 'string' && mod.version.trim() ? mod.version.trim() : '1.0.0',
    tanks: sanitizedTanks,
    modeOverrides: overrideCheck.value,
  });
  return { ok: true };
}

export function getRegisteredMods(): HttosModDefinition[] {
  return Array.from(registeredMods.values());
}

export function getRegisteredModTanks(): TankClassConfig[] {
  const out: TankClassConfig[] = [];
  for (const mod of registeredMods.values()) {
    if (mod.tanks) out.push(...mod.tanks);
  }
  return out;
}

/**
 * Merges active pack custom tanks with registered mod tanks without mutating
 * either source. Pack tanks take precedence on ID conflicts, and soft-deleted
 * tank IDs are excluded.
 */
export function mergeWithRegisteredModTanks(
  packTanks: TankClassConfig[] = [],
  deletedTankIds: string[] = [],
): TankClassConfig[] {
  const modTanks = getRegisteredModTanks();
  if (modTanks.length === 0) return packTanks;

  const excluded = new Set<string>(deletedTankIds);
  const seen = new Set<string>();
  const out: TankClassConfig[] = [];

  for (const tank of packTanks) {
    if (!tank || seen.has(tank.id)) continue;
    seen.add(tank.id);
    out.push(tank);
  }
  for (const tank of modTanks) {
    if (!tank || seen.has(tank.id) || excluded.has(tank.id)) continue;
    seen.add(tank.id);
    out.push(tank);
  }
  return out;
}

/**
 * Resolves combined modeOverrides from all registered mods for the given mode.
 * Later-registered mods override earlier ones per field.
 */
export function getModModeOverrides(mode: GameMode): ModModeOverride {
  const merged: ModModeOverride = {};
  for (const mod of registeredMods.values()) {
    const override = mod.modeOverrides?.[mode];
    if (!override) continue;
    if (override.xpMultiplier !== undefined) merged.xpMultiplier = override.xpMultiplier;
    if (override.shapeDensity !== undefined) merged.shapeDensity = override.shapeDensity;
  }
  return merged;
}

/**
 * Idempotently applies registered mod modeOverrides to an arena config object.
 */
export function applyModModeOverrides<
  T extends { mode: GameMode; xpMultiplier: number; shapeDensity: number },
>(config: T): T {
  const overrides = getModModeOverrides(config.mode);
  if (overrides.xpMultiplier !== undefined) {
    config.xpMultiplier = overrides.xpMultiplier;
  }
  if (overrides.shapeDensity !== undefined) {
    config.shapeDensity = overrides.shapeDensity;
  }
  return config;
}

export function unregisterMod(id: string): boolean {
  return registeredMods.delete(id);
}
