import { DEFAULT_SAVE_DATA } from '../game/constants.ts';
import { validateAndSanitizeTankConfig } from '../game/tanks.ts';
import type { PlayerSaveData, TankClassConfig } from '../types/game.ts';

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

  const validCustomTanks: TankClassConfig[] = [];
  if (Array.isArray(obj.customTanks)) {
    for (const ct of obj.customTanks) {
      const res = validateAndSanitizeTankConfig(ct);
      if (res.valid && res.config) {
        validCustomTanks.push(res.config);
      }
    }
  }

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
    customTanks: validCustomTanks,
    graphics: { ...DEFAULT_SAVE_DATA.graphics, ...(obj.graphics ?? {}) },
    controls: { ...DEFAULT_SAVE_DATA.controls, ...(obj.controls ?? {}) },
    audio: { ...DEFAULT_SAVE_DATA.audio, ...(obj.audio ?? {}) },
    ui: { ...DEFAULT_SAVE_DATA.ui, ...rawUi, uiTheme },
    stats: { ...DEFAULT_SAVE_DATA.stats, ...(obj.stats ?? {}) },
    matchHistory: Array.isArray(obj.matchHistory) ? obj.matchHistory.slice(0, 25) : [],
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
