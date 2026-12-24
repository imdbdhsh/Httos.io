import { validateAndSanitizeTankConfig } from './tanks.ts';
import type { GameMode, TankClassConfig } from '../types/game.ts';

/**
 * Lightweight, safe source-code modding registry for Httos.io.
 *
 * Modders can register validated custom tanks or gameplay preset overrides
 * at build time without modifying core simulation code. Imported JSON/configs
 * are always sanitized through `validateAndSanitizeTankConfig` so untrusted
 * values or code can never execute inside the engine or server.
 */
export interface HttosModDefinition {
  id: string;
  name: string;
  version: string;
  author?: string;
  description?: string;
  tanks?: TankClassConfig[];
  modeOverrides?: Partial<Record<GameMode, { xpMultiplier?: number; shapeDensity?: number }>>;
}

const registeredMods = new Map<string, HttosModDefinition>();

export function registerMod(mod: HttosModDefinition): { ok: boolean; error?: string } {
  const id = mod.id?.trim();
  if (!id || !/^[a-z0-9_-]{2,48}$/i.test(id)) {
    return { ok: false, error: 'Mod id must be 2–48 alphanumeric characters, dashes, or underscores.' };
  }
  const sanitizedTanks: TankClassConfig[] = [];
  for (const raw of mod.tanks ?? []) {
    const check = validateAndSanitizeTankConfig(raw);
    if (!check.valid || !check.config) {
      return { ok: false, error: `Invalid tank in mod "${id}": ${check.error || 'validation failed'}` };
    }
    sanitizedTanks.push(check.config);
  }
  registeredMods.set(id, {
    ...mod,
    id,
    name: mod.name?.trim() || id,
    version: mod.version?.trim() || '1.0.0',
    tanks: sanitizedTanks,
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

export function unregisterMod(id: string): boolean {
  return registeredMods.delete(id);
}
