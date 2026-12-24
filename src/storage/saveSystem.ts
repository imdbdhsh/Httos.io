import {
  DEFAULT_CONFIGURED_LEVEL_LIMIT,
  DEFAULT_MOBILE_LAYOUT,
  DEFAULT_SAVE_DATA,
  HARD_MAX_PLAYER_LEVEL,
} from '../game/constants.ts';
import { DEFAULT_PACK_ID, DEFAULT_PACK_NAME, createPack, sanitizePack } from '../game/packs.ts';
import { validateAndSanitizeCustomShape, validateAndSanitizeShapeType } from '../game/shapes.ts';
import { validateAndSanitizeTankConfig } from '../game/tanks.ts';
import type {
  MobileControlElementId,
  MobileControlLayout,
  PlayerSaveData,
  TankClassConfig,
  TankPack,
} from '../types/game.ts';

export function sanitizeMobileLayout(raw: unknown): MobileControlLayout {
  const keys = Object.keys(DEFAULT_MOBILE_LAYOUT) as MobileControlElementId[];
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out = {} as MobileControlLayout;
  for (const k of keys) {
    const def = DEFAULT_MOBILE_LAYOUT[k];
    const item = src[k] && typeof src[k] === 'object' ? (src[k] as Record<string, unknown>) : {};
    const x = typeof item.x === 'number' && Number.isFinite(item.x) ? Math.max(4, Math.min(96, item.x)) : def.x;
    const y = typeof item.y === 'number' && Number.isFinite(item.y) ? Math.max(4, Math.min(96, item.y)) : def.y;
    const scale =
      typeof item.scale === 'number' && Number.isFinite(item.scale)
        ? Math.max(0.5, Math.min(1.8, Math.round(item.scale * 20) / 20))
        : def.scale;
    out[k] = { x, y, scale };
  }
  return out;
}

const LS_KEY = 'httos_io_save_v1';
const LEGACY_LS_KEY = 'tank_io_unleashed_save_v1';
const IDB_NAME = 'HttosIoDB';
const IDB_STORE = 'saveStore';

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function mergeSaveWithDefaults(raw: unknown): PlayerSaveData {
  if (!raw || typeof raw !== 'object') {
    return structuredClone(DEFAULT_SAVE_DATA);
  }
  const obj = raw as Partial<PlayerSaveData>;

  const validLegacyCustomTanks: TankClassConfig[] = [];
  if (Array.isArray(obj.customTanks)) {
    for (const ct of obj.customTanks) {
      const res = validateAndSanitizeTankConfig(ct);
      if (res.valid && res.config) {
        validLegacyCustomTanks.push(res.config);
      }
    }
  }

  let packs: TankPack[] = [];
  if (Array.isArray(obj.packs)) {
    for (const p of obj.packs) {
      const sanitized = sanitizePack(p);
      if (sanitized) packs.push(sanitized);
    }
  }

  // Seamless legacy migration: move flat customTanks into Default Pack without deleting data
  if (packs.length === 0 && validLegacyCustomTanks.length > 0) {
    packs = [
      createPack(
        DEFAULT_PACK_NAME,
        'Migrated automatically from your previous custom tanks.',
        validLegacyCustomTanks,
        DEFAULT_PACK_ID,
      ),
    ];
  } else if (packs.length > 0 && validLegacyCustomTanks.length > 0) {
    // Ensure no legacy tank was lost if it wasn't present in any pack yet
    const existingIds = new Set<string>();
    for (const p of packs) {
      for (const t of p.tanks) existingIds.add(t.id);
    }
    const missing = validLegacyCustomTanks.filter((t) => !existingIds.has(t.id));
    if (missing.length > 0) {
      const targetPack = packs[0];
      targetPack.tanks = [...targetPack.tanks, ...missing.map((m) => ({ ...m, packId: targetPack.id }))];
      targetPack.updatedAt = Date.now();
    }
  }

  const activePackId =
    typeof obj.activePackId === 'string' && packs.some((p) => p.id === obj.activePackId)
      ? obj.activePackId
      : packs.length > 0
      ? packs[0].id
      : null;

  const loadedPackIds = Array.isArray(obj.loadedPackIds)
    ? Array.from(new Set(obj.loadedPackIds.filter((id): id is string => typeof id === 'string' && packs.some((p) => p.id === id))))
    : activePackId
    ? [activePackId]
    : [];

  if (activePackId && !loadedPackIds.includes(activePackId)) {
    loadedPackIds.unshift(activePackId);
  }

  // Mirror active pack's tanks into customTanks for backwards compatibility
  const activePack = packs.find((p) => p.id === activePackId);
  const mirroredCustomTanks = activePack ? activePack.tanks : validLegacyCustomTanks;

  const sandboxConfiguredLevelLimit =
    typeof obj.sandboxConfiguredLevelLimit === 'number' && Number.isFinite(obj.sandboxConfiguredLevelLimit)
      ? Math.max(15, Math.min(HARD_MAX_PLAYER_LEVEL, Math.round(obj.sandboxConfiguredLevelLimit)))
      : DEFAULT_CONFIGURED_LEVEL_LIMIT;

  const rawUi = (obj.ui ?? {}) as Partial<PlayerSaveData['ui']>;
  const uiTheme = rawUi.uiTheme === 'dark' ? 'dark' : 'light';

  return {
    playerName:
      typeof obj.playerName === 'string' && obj.playerName.trim()
        ? obj.playerName.slice(0, 20)
        : DEFAULT_SAVE_DATA.playerName,
    selectedTankId: typeof obj.selectedTankId === 'string' ? obj.selectedTankId : DEFAULT_SAVE_DATA.selectedTankId,
    selectedColor: obj.selectedColor ?? DEFAULT_SAVE_DATA.selectedColor,
    selectedMode: obj.selectedMode ?? DEFAULT_SAVE_DATA.selectedMode,
    sandboxBotCount:
      typeof obj.sandboxBotCount === 'number' && Number.isFinite(obj.sandboxBotCount)
        ? Math.max(0, Math.min(30, Math.round(obj.sandboxBotCount)))
        : 0,
    customTanks: mirroredCustomTanks,
    packs,
    activePackId,
    loadedPackIds,
    sandboxConfiguredLevelLimit,
    sandboxLevelCapEnabled: obj.sandboxLevelCapEnabled !== false,
    sandboxInstantMax: Boolean(obj.sandboxInstantMax),
    sandboxInfiniteLevels: Boolean(obj.sandboxInfiniteLevels),
    graphics: (() => {
      const mergedGfx = { ...DEFAULT_SAVE_DATA.graphics, ...(obj.graphics ?? {}) };
      const validFps = [0, 30, 45, 60, 90, 120, 144] as const;
      const fpsLimit = validFps.includes(mergedGfx.fpsLimit as (typeof validFps)[number])
        ? mergedGfx.fpsLimit
        : 0;
      const cw = Number(mergedGfx.customResolutionWidth);
      const ch = Number(mergedGfx.customResolutionHeight);
      return {
        ...mergedGfx,
        fpsLimit,
        lowDetailMode: Boolean(mergedGfx.lowDetailMode),
        customResolutionEnabled: Boolean(mergedGfx.customResolutionEnabled),
        customResolutionWidth: Number.isFinite(cw) ? Math.max(320, Math.min(3840, Math.round(cw))) : 1280,
        customResolutionHeight: Number.isFinite(ch) ? Math.max(200, Math.min(2160, Math.round(ch))) : 720,
      };
    })(),
    controls: {
      ...DEFAULT_SAVE_DATA.controls,
      ...(obj.controls ?? {}),
      mobileLayout: sanitizeMobileLayout(obj.controls?.mobileLayout),
    },
    audio: { ...DEFAULT_SAVE_DATA.audio, ...(obj.audio ?? {}) },
    ui: {
      ...DEFAULT_SAVE_DATA.ui,
      ...rawUi,
      uiTheme,
      showTeammateNames: rawUi.showTeammateNames !== false,
    },
    stats: { ...DEFAULT_SAVE_DATA.stats, ...(obj.stats ?? {}) },
    matchHistory: Array.isArray(obj.matchHistory) ? obj.matchHistory.slice(0, 25) : [],
    lastMatchXp:
      typeof obj.lastMatchXp === 'number' && Number.isFinite(obj.lastMatchXp)
        ? Math.max(0, Math.round(obj.lastMatchXp))
        : 0,
    lastMatchLevel:
      typeof obj.lastMatchLevel === 'number' && Number.isFinite(obj.lastMatchLevel)
        ? Math.max(1, Math.round(obj.lastMatchLevel))
        : 1,
    customShapes: Array.isArray(obj.customShapes)
      ? obj.customShapes
          .map((s) => validateAndSanitizeCustomShape(s))
          .filter((r) => r.valid && r.config)
          .map((r) => r.config!)
      : [],
    customShapeTypes: Array.isArray(obj.customShapeTypes)
      ? obj.customShapeTypes
          .map((t) => validateAndSanitizeShapeType(t))
          .filter((r) => r.valid && r.config)
          .map((r) => r.config!)
      : [],
  };
}

export async function loadSaveData(): Promise<PlayerSaveData> {
  try {
    const db = await openIdb();
    if (db) {
      const data = await new Promise<unknown>((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get('primary');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      });
      if (data) return mergeSaveWithDefaults(data);
    }
  } catch {
    // ignore IDB errors
  }

  try {
    const raw = localStorage.getItem(LS_KEY) ?? localStorage.getItem(LEGACY_LS_KEY);
    if (raw) {
      return mergeSaveWithDefaults(JSON.parse(raw));
    }
  } catch {
    // ignore corrupted JSON
  }

  return structuredClone(DEFAULT_SAVE_DATA);
}

export async function persistSaveData(data: PlayerSaveData): Promise<void> {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }

  try {
    const db = await openIdb();
    if (db) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(data, 'primary');
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
  } catch {
    // ignore IDB errors
  }
}

export function exportFullBackupJson(data: PlayerSaveData): string {
  return JSON.stringify(
    {
      format: 'httos-io-backup',
      version: 2,
      exportedAt: Date.now(),
      data,
    },
    null,
    2,
  );
}

export function importFullBackupJson(jsonText: string): { ok: boolean; data?: PlayerSaveData; error?: string } {
  try {
    const parsed = JSON.parse(jsonText);
    const payload = parsed?.data ?? parsed;
    const merged = mergeSaveWithDefaults(payload);
    return { ok: true, data: merged };
  } catch {
    return { ok: false, error: 'Invalid backup JSON file.' };
  }
}
