import 'dotenv/config';
import express from 'express';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { ALL_BOSS_TYPES } from './src/game/bosses.ts';
import {
  ALL_SHAPE_KINDS,
  DEFAULT_ARENA_SIZES,
  DEFAULT_BOT_COUNTS,
  DEFAULT_CONFIGURED_LEVEL_LIMIT,
  HARD_MAX_PLAYER_LEVEL,
  getActiveStatDefinitions,
  getStatCapForTank,
} from './src/game/constants.ts';
import { GameEngine } from './src/game/engine.ts';
import { computeEffectiveLevelLimit, computePackServerMetadata, DEFAULT_CONTENT_TOGGLES } from './src/game/packs.ts';
import { setTankLevelDirectly, upgradeTankStat } from './src/game/progression.ts';
import { validateAndSanitizeCustomShape, validateAndSanitizeShapeType } from './src/game/shapes.ts';
import { getTankClass, validateAndSanitizeTankConfig } from './src/game/tanks.ts';
import {
  CONTROL_MESSAGE_TYPES,
  consumeControlMessageToken,
  consumeGeneralMessageToken,
  createRateLimiterState,
  type MessageRateLimiterState,
} from './src/server/rateLimiter.ts';
import {
  generateSecureUserId,
  getOrCreateLocalStandaloneUserId,
  getUserIdStatus,
  hashUserIdForOwnership,
  isLocalModeRequest,
  isLocalUserIdCheckDisabled,
  issueUserIdCookie,
  readUserIdCookie,
  verifyOriginForCsrf,
  verifyOwnershipHash,
} from './src/server/userId.ts';
import type {
  AbilityType,
  ArenaConfig,
  BossType,
  ChatMessage,
  CustomShapeConfig,
  GameMode,
  GamePackContentToggles,
  LobbyPackRequirement,
  LobbyPlayerInfo,
  LobbySettings,
  ServerListing,
  ShapeKind,
  ShapeSpawnPreset,
  ShapeTypeConfig,
  ShapeTypeId,
  StatKey,
  TankClassConfig,
  TeamColorId,
} from './src/types/game.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const HOST = (process.env.HOST || '0.0.0.0').trim() || '0.0.0.0';
const PUBLIC_URL = (process.env.PUBLIC_URL || '').trim() || null;
const WS_URL = (process.env.WS_URL || '').trim() || null;
const IS_PROD = process.env.NODE_ENV === 'production';
const FORCE_NO_CHEATS = process.env.NO_CHEATS === '1' || process.env.NO_CHEATS === 'true';
const ENV_ENABLE_CUSTOM_TANKS = process.env.ENABLE_CUSTOM_TANKS === undefined
  ? true
  : process.env.ENABLE_CUSTOM_TANKS !== '0' && process.env.ENABLE_CUSTOM_TANKS !== 'false';
const ENV_ENABLE_BOTS = process.env.ENABLE_BOTS === undefined
  ? true
  : process.env.ENABLE_BOTS !== '0' && process.env.ENABLE_BOTS !== 'false';
const ENV_MAX_PLAYERS = Math.max(2, Math.min(64, Number(process.env.MAX_PLAYERS) || 24));
const ENV_DEFAULT_GAME_MODE: GameMode =
  process.env.DEFAULT_GAME_MODE === 'two_teams' ||
  process.env.DEFAULT_GAME_MODE === 'four_teams' ||
  process.env.DEFAULT_GAME_MODE === 'sandbox'
    ? process.env.DEFAULT_GAME_MODE
    : 'ffa';
const ENV_DEFAULT_LEVEL_LIMIT = Math.max(
  15,
  Math.min(HARD_MAX_PLAYER_LEVEL, Number(process.env.DEFAULT_LEVEL_LIMIT) || DEFAULT_CONFIGURED_LEVEL_LIMIT),
);

interface ConnectedClient {
  id: string;
  ws: WebSocket;
  remoteKey: string;
  name: string;
  roomId: string | null;
  tankId: string | null;
  teamColor: TeamColorId;
  desiredTankId: string;
  customConfig?: TankClassConfig;
  ready: boolean;
  lastMsgTime: number;
  lastChatTime: number;
  rateLimiter: MessageRateLimiterState;
  lastMatchXp?: number;
  lastMatchLevel?: number;
}

interface BannedEntry {
  id: string;
  name: string;
  remoteKey: string;
}

interface GameRoom {
  id: string;
  settings: LobbySettings;
  status: 'waiting' | 'playing';
  locked: boolean;
  ownerId: string;
  ownerIdHash?: string;
  ownerName: string;
  adminIds: Set<string>;
  bannedEntries: Map<string, BannedEntry>;
  isOfficial: boolean;
  clients: Map<string, ConnectedClient>;
  engine: GameEngine;
  chat: ChatMessage[];
  lastEmptyAt: number;
}

const clients = new Map<string, ConnectedClient>();
const rooms = new Map<string, GameRoom>();
let nextClientSeq = 1;
let nextRoomSeq = 1;

function mapSizeToDimensions(size: LobbySettings['mapSize']): number {
  if (size === 'small') return DEFAULT_ARENA_SIZES.small;
  if (size === 'large') return DEFAULT_ARENA_SIZES.large;
  return DEFAULT_ARENA_SIZES.medium;
}

function sanitizeCustomTankList(rawList: unknown): TankClassConfig[] {
  if (!Array.isArray(rawList)) return [];
  const out: TankClassConfig[] = [];
  for (const item of rawList.slice(0, 64)) {
    const check = validateAndSanitizeTankConfig(item);
    if (check.valid && check.config) {
      out.push(check.config);
    }
  }
  return out;
}

function sanitizeCustomShapeList(rawList: unknown): CustomShapeConfig[] {
  if (!Array.isArray(rawList)) return [];
  const out: CustomShapeConfig[] = [];
  for (const item of rawList.slice(0, 64)) {
    const check = validateAndSanitizeCustomShape(item);
    if (check.valid && check.config) {
      out.push(check.config);
    }
  }
  return out;
}

function sanitizeShapeTypeList(rawList: unknown): ShapeTypeConfig[] {
  if (!Array.isArray(rawList)) return [];
  const out: ShapeTypeConfig[] = [];
  for (const item of rawList.slice(0, 32)) {
    const check = validateAndSanitizeShapeType(item);
    if (check.valid && check.config) {
      out.push(check.config);
    }
  }
  return out;
}

function sanitizeIdList(raw: unknown, max = 64): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    .map((id) => id.trim().slice(0, 64))
    .slice(0, max);
}

function sanitizeContentToggles(raw: unknown): GamePackContentToggles {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<GamePackContentToggles>;
  return {
    tanks: obj.tanks !== false,
    shapes: obj.shapes !== false,
    types: obj.types !== false,
    upgrades: obj.upgrades !== false,
  };
}

function sanitizePackMetaList(raw: unknown): LobbyPackRequirement[] {
  if (!Array.isArray(raw)) return [];
  const out: LobbyPackRequirement[] = [];
  for (const item of raw.slice(0, 16)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<LobbyPackRequirement>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 48) : '';
    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 48) : '';
    if (!id || !name) continue;
    const version = Number.isFinite(Number(obj.version)) ? Math.max(1, Math.round(Number(obj.version))) : 1;
    const tankCount = Number.isFinite(Number(obj.tankCount)) ? Math.max(0, Math.round(Number(obj.tankCount))) : 0;
    const shapeCount = Number.isFinite(Number(obj.shapeCount)) ? Math.max(0, Math.round(Number(obj.shapeCount))) : 0;
    const typeCount = Number.isFinite(Number(obj.typeCount)) ? Math.max(0, Math.round(Number(obj.typeCount))) : 0;
    out.push({ id, name, version, tankCount, shapeCount, typeCount, isGamePack: Boolean(obj.isGamePack) });
  }
  return out;
}

function createArenaConfigFromLobby(settings: LobbySettings): ArenaConfig {
  const dim = mapSizeToDimensions(settings.mapSize);
  const botCount = !ENV_ENABLE_BOTS
    ? 0
    : Number.isFinite(Number(settings.botCount))
    ? Math.max(0, Math.min(20, Math.round(Number(settings.botCount))))
    : (settings.mode === 'sandbox' ? DEFAULT_BOT_COUNTS.sandbox : DEFAULT_BOT_COUNTS.fallback);
  const noCheats = Boolean(settings.noCheats || FORCE_NO_CHEATS);
  // Custom tanks are allowed in ALL non-NoCheats custom lobbies (FFA, Team, Sandbox, Local Hosted)
  const allowCustomTanks = !noCheats && ENV_ENABLE_CUSTOM_TANKS && Boolean(settings.allowCustomTanks);
  const activeTanks = allowCustomTanks ? (settings.activePackTanks ?? []) : [];
  const contentEnabled = sanitizeContentToggles(settings.activeContentEnabled);
  const activeShapes = !noCheats && contentEnabled.shapes ? (settings.activePackShapes ?? []) : [];
  const activeTypes = !noCheats && contentEnabled.types ? (settings.activePackTypes ?? []) : [];
  const deletedShapeIds = !noCheats && contentEnabled.shapes ? (settings.activeDeletedShapeIds ?? []) : [];
  const deletedTankIds = !noCheats && contentEnabled.tanks ? (settings.activeDeletedTankIds ?? []) : [];
  const capDisabled = !noCheats && settings.mode === 'sandbox' && settings.levelCapEnabled === false;
  const configuredLimit = Math.max(
    15,
    Math.min(HARD_MAX_PLAYER_LEVEL, Math.round(settings.configuredLevelLimit ?? settings.maxLevel ?? ENV_DEFAULT_LEVEL_LIMIT)),
  );
  const limitState = computeEffectiveLevelLimit(
    capDisabled ? HARD_MAX_PLAYER_LEVEL : configuredLimit,
    activeTanks,
    HARD_MAX_PLAYER_LEVEL,
  );
  const packMeta = computePackServerMetadata(null, activeTanks);
  const hasPackContent = packMeta.hasCustomTanks || activeShapes.length > 0 || activeTypes.length > 0;
  return {
    mode: settings.mode,
    width: dim,
    height: dim,
    xpMultiplier: Math.max(0.25, Math.min(10, settings.xpMultiplier || 1)),
    shapeDensity: Math.max(0.25, Math.min(3, settings.shapeSpawnRate || 1)),
    shapePreset: settings.shapePreset ?? 'standard',
    rareShapeMultiplier: Math.max(0, Math.min(10, Number(settings.rareShapeMultiplier) || 1)),
    botCount,
    botDifficulty: 'normal',
    bossEnabled: Boolean(settings.bossSpawn),
    friendlyFire: Boolean(settings.friendlyFire),
    allowCustomTanks,
    allowAdminMode: !noCheats && settings.allowAdminMode !== false,
    noCheats,
    teamColors: settings.teamColors.length >= 2 ? settings.teamColors : ['red', 'blue', 'green', 'purple'],
    obstaclesEnabled: false,
    mapTheme: 'classic',
    levelCap: limitState.effectiveLevelLimit,
    configuredLevelLimit: configuredLimit,
    effectiveLevelLimit: limitState.effectiveLevelLimit,
    autoExpandedLevelLimit: capDisabled ? false : limitState.autoExpanded,
    highestRequiredCustomLevel: limitState.highestRequiredCustomLevel,
    levelCapEnabled: noCheats ? true : settings.levelCapEnabled !== false,
    instantMaxLevel: !noCheats && settings.mode === 'sandbox' && Boolean(settings.instantMaxLevel),
    infiniteLevels: !noCheats && Boolean(settings.infiniteLevels),
    activePackId: hasPackContent ? (settings.activePackId ?? null) : null,
    activePackName: hasPackContent ? (settings.activePackName ?? null) : null,
    activePackIds: hasPackContent ? (settings.activePackIds ?? []) : [],
    activePackTanks: packMeta.hasCustomTanks ? activeTanks : [],
    activePackShapes: activeShapes,
    activePackTypes: activeTypes,
    activeDeletedShapeIds: deletedShapeIds,
    activeDeletedTankIds: deletedTankIds,
    activeContentEnabled: contentEnabled,
    customTankCount: packMeta.customTankCount,
    customShapeCount: activeShapes.filter((s) => !s.replacesStockKind).length,
    hasCustomTanks: packMeta.hasCustomTanks,
  };
}

function createRoom(
  settings: LobbySettings,
  ownerId: string,
  ownerName: string,
  isOfficial = false,
  autoStart = false,
  ownerIdHash?: string,
): GameRoom {
  const id = isOfficial ? `official_${nextRoomSeq++}` : `lobby_${nextRoomSeq++}`;
  const arenaConfig = createArenaConfigFromLobby(settings);
  let roomRef: GameRoom | null = null;
  const engine = new GameEngine(
    arenaConfig,
    {
      onPlayerDeath: (summary) => {
        if (!roomRef) return;
        handleRoomPlayerDeath(roomRef, summary);
      },
    },
    true,
  );
  engine.setActiveGamePackContent({
    tanks: arenaConfig.allowCustomTanks ? (settings.activePackTanks ?? []) : [],
    shapes: arenaConfig.activePackShapes ?? [],
    types: arenaConfig.activePackTypes ?? [],
    deletedStockShapeIds: arenaConfig.activeDeletedShapeIds ?? [],
    deletedStockTankIds: arenaConfig.activeDeletedTankIds ?? [],
    contentEnabled: arenaConfig.activeContentEnabled ?? DEFAULT_CONTENT_TOGGLES,
    packId: arenaConfig.activePackId ?? null,
    packName: arenaConfig.activePackName ?? null,
    configuredLevelLimit: arenaConfig.configuredLevelLimit,
  });
  if (autoStart) {
    engine.initializeWorld(true);
  }
  const room: GameRoom = {
    id,
    settings,
    status: autoStart ? 'playing' : 'waiting',
    locked: false,
    ownerId,
    ownerIdHash,
    ownerName,
    adminIds: new Set<string>(),
    bannedEntries: new Map<string, BannedEntry>(),
    isOfficial,
    clients: new Map(),
    engine,
    chat: [],
    lastEmptyAt: Date.now(),
  };
  roomRef = room;
  rooms.set(id, room);
  return room;
}

// Seed 4 real authoritative multiplayer arenas with 2x dimensions and reduced default bot counts (-2)
createRoom(
  {
    name: 'US-East Official FFA Arena',
    mode: 'ffa',
    maxPlayers: 24,
    hasPassword: false,
    mapSize: 'medium',
    xpMultiplier: 1.5,
    shapeSpawnRate: 1.2,
    botCount: DEFAULT_BOT_COUNTS.ffa,
    bossSpawn: true,
    friendlyFire: false,
    allowCustomTanks: false,
    maxLevel: DEFAULT_CONFIGURED_LEVEL_LIMIT,
    configuredLevelLimit: DEFAULT_CONFIGURED_LEVEL_LIMIT,
    teamBalancing: true,
    isPublic: true,
    region: 'US-East',
    teamColors: ['blue', 'red', 'green', 'purple', 'cyan', 'orange'],
  },
  'system',
  'Official Host',
  true,
  true,
);

createRoom(
  {
    name: 'Team Siege · Red vs Blue',
    mode: 'two_teams',
    maxPlayers: 20,
    hasPassword: false,
    mapSize: 'medium',
    xpMultiplier: 1.5,
    shapeSpawnRate: 1.1,
    botCount: DEFAULT_BOT_COUNTS.two_teams,
    bossSpawn: true,
    friendlyFire: false,
    allowCustomTanks: false,
    maxLevel: DEFAULT_CONFIGURED_LEVEL_LIMIT,
    configuredLevelLimit: DEFAULT_CONFIGURED_LEVEL_LIMIT,
    teamBalancing: true,
    isPublic: true,
    region: 'US-West',
    teamColors: ['red', 'blue'],
  },
  'system',
  'Official Host',
  true,
  true,
);

createRoom(
  {
    name: 'Four-Faction Arena',
    mode: 'four_teams',
    maxPlayers: 32,
    hasPassword: false,
    mapSize: 'large',
    xpMultiplier: 2,
    shapeSpawnRate: 1.3,
    botCount: DEFAULT_BOT_COUNTS.four_teams,
    bossSpawn: true,
    friendlyFire: false,
    allowCustomTanks: false,
    maxLevel: DEFAULT_CONFIGURED_LEVEL_LIMIT,
    configuredLevelLimit: DEFAULT_CONFIGURED_LEVEL_LIMIT,
    teamBalancing: true,
    isPublic: true,
    region: 'EU-Central',
    teamColors: ['red', 'blue', 'green', 'purple'],
  },
  'system',
  'Official Host',
  true,
  true,
);

createRoom(
  {
    name: 'Official Sandbox Arena',
    mode: 'sandbox',
    maxPlayers: 16,
    hasPassword: false,
    mapSize: 'medium',
    xpMultiplier: 2.5,
    shapeSpawnRate: 1.1,
    botCount: DEFAULT_BOT_COUNTS.sandbox,
    bossSpawn: false,
    friendlyFire: false,
    allowCustomTanks: true,
    maxLevel: DEFAULT_CONFIGURED_LEVEL_LIMIT,
    configuredLevelLimit: DEFAULT_CONFIGURED_LEVEL_LIMIT,
    levelCapEnabled: true,
    instantMaxLevel: false,
    teamBalancing: false,
    isPublic: true,
    region: 'US-East',
    teamColors: ['blue', 'red', 'green', 'purple', 'cyan', 'orange'],
  },
  'system',
  'Official Host',
  true,
  true,
);

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room: GameRoom, payload: unknown): void {
  const encoded = JSON.stringify(payload);
  for (const c of room.clients.values()) {
    if (c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(encoded);
    }
  }
}

function handleRoomPlayerDeath(
  room: GameRoom,
  summary: {
    tankId?: string;
    killerName: string;
    killerType?: 'bot' | 'player' | 'boss' | 'shape' | 'hazard';
    score: number;
    level: number;
    xp: number;
    kills: number;
    survivalSec: number;
  },
): void {
  if (!summary.tankId) return;
  for (const client of room.clients.values()) {
    if (client.tankId !== summary.tankId) continue;
    client.lastMatchXp = summary.xp;
    client.lastMatchLevel = summary.level;
    client.tankId = null;
    sendJson(client.ws, {
      type: 'player_died',
      summary: {
        killerName: summary.killerName || 'Arena Hazard',
        killerType: summary.killerType ?? 'hazard',
        score: summary.score,
        level: summary.level,
        xp: summary.xp,
        kills: summary.kills,
        survivalSec: summary.survivalSec,
      },
    });
    break;
  }
}

function isRoomAdmin(room: GameRoom, clientId: string): boolean {
  return room.ownerId === clientId || room.adminIds.has(clientId);
}

function getLobbyPlayers(room: GameRoom): LobbyPlayerInfo[] {
  return Array.from(room.clients.values()).map((c) => ({
    id: c.id,
    name: c.name,
    teamColor: c.teamColor,
    tankId: c.desiredTankId,
    isOwner: c.id === room.ownerId,
    isAdmin: isRoomAdmin(room, c.id),
    ready: c.ready,
    ping: 0,
  }));
}

function emitLobbyState(room: GameRoom): void {
  const safeSettings: LobbySettings = {
    ...room.settings,
    password: '',
    configuredLevelLimit: room.engine.configuredLevelLimit,
    effectiveLevelLimit: room.engine.effectiveLevelLimit,
    autoExpandedLevelLimit: room.engine.autoExpandedLevelLimit,
    highestRequiredCustomLevel: room.engine.highestRequiredCustomLevel,
    maxLevel: room.engine.effectiveLevelLimit,
    infiniteLevels: !room.settings.noCheats && !FORCE_NO_CHEATS && Boolean(room.engine.config.infiniteLevels),
    activePackId: room.engine.activePackId,
    activePackName: room.engine.activePackName,
  };
  const players = getLobbyPlayers(room);
  const bannedPublic = Array.from(room.bannedEntries.values()).map((b) => ({ id: b.id, name: b.name }));
  for (const c of room.clients.values()) {
    if (c.ws.readyState !== WebSocket.OPEN) continue;
    sendJson(c.ws, {
      type: 'lobby_state',
      roomId: room.id,
      status: room.status,
      locked: room.locked,
      ownerId: room.ownerId,
      settings: safeSettings,
      players,
      bannedPlayers: isRoomAdmin(room, c.id) ? bannedPublic : [],
      chat: room.chat.slice(-30),
    });
  }
}

function spawnClientTankInRoom(client: ConnectedClient, room: GameRoom): void {
  // Remove existing tank if any
  const existingIdx = room.engine.tanks.findIndex((t) => t.id === client.tankId);
  if (existingIdx !== -1) {
    room.engine.tanks.splice(existingIdx, 1);
  }
  const noCheats = Boolean(room.settings.noCheats || FORCE_NO_CHEATS);
  const allowCustom = !noCheats && ENV_ENABLE_CUSTOM_TANKS && Boolean(room.settings.allowCustomTanks);
  const carryOver =
    room.settings.mode !== 'test_arena' && (client.lastMatchXp || client.lastMatchLevel)
      ? {
          xp: Math.floor((client.lastMatchXp ?? 0) * 0.2),
          level: Math.max(1, Math.floor((client.lastMatchLevel ?? 1) * 0.2)),
        }
      : undefined;
  const tank = room.engine.spawnPlayer(
    client.name,
    client.desiredTankId,
    client.teamColor,
    allowCustom ? client.customConfig : undefined,
    `mp_${client.id}`,
    carryOver,
  );
  tank.isAdmin = isRoomAdmin(room, client.id);
  client.tankId = tank.id;
  client.teamColor = tank.teamColor;
}

function leaveCurrentRoom(client: ConnectedClient): void {
  if (!client.roomId) return;
  const room = rooms.get(client.roomId);
  client.roomId = null;
  if (!room) return;

  room.clients.delete(client.id);
  room.adminIds.delete(client.id);
  if (client.tankId) {
    const idx = room.engine.tanks.findIndex((t) => t.id === client.tankId);
    if (idx !== -1) room.engine.tanks.splice(idx, 1);
    client.tankId = null;
  }

  if (room.clients.size === 0) {
    room.lastEmptyAt = Date.now();
    if (!room.isOfficial) {
      rooms.delete(room.id);
      return;
    }
  } else if (room.ownerId === client.id) {
    const nextOwner = room.clients.values().next().value;
    if (nextOwner) {
      room.ownerId = nextOwner.id;
      room.ownerName = nextOwner.name;
      room.adminIds.delete(nextOwner.id);
    }
  }

  emitLobbyState(room);
}

function sanitizeLobbySettings(raw: unknown): LobbySettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<LobbySettings>;
  const mode = r.mode === 'two_teams' || r.mode === 'four_teams' || r.mode === 'sandbox' || r.mode === 'ffa'
    ? r.mode
    : ENV_DEFAULT_GAME_MODE;
  const mapSize = r.mapSize === 'small' || r.mapSize === 'large' ? r.mapSize : 'medium';
  const validColors: TeamColorId[] = ['red', 'blue', 'green', 'purple', 'yellow', 'orange', 'cyan', 'pink', 'white', 'black'];
  const teamColors = Array.isArray(r.teamColors)
    ? r.teamColors.filter((c): c is TeamColorId => validColors.includes(c))
    : ['red', 'blue', 'green', 'purple'] as TeamColorId[];

  const defaultBotCount = !ENV_ENABLE_BOTS
    ? 0
    : mode === 'sandbox' ? DEFAULT_BOT_COUNTS.sandbox : DEFAULT_BOT_COUNTS.fallback;
  const rawBotCount = Number(r.botCount);
  const botCount = !ENV_ENABLE_BOTS
    ? 0
    : Number.isFinite(rawBotCount)
    ? Math.max(0, Math.min(20, Math.round(rawBotCount)))
    : defaultBotCount;

  const validPresets: ShapeSpawnPreset[] = ['standard', 'classic_only', 'abundant_rare', 'heavy_polygons'];
  const shapePreset: ShapeSpawnPreset = validPresets.includes(r.shapePreset as ShapeSpawnPreset)
    ? (r.shapePreset as ShapeSpawnPreset)
    : 'standard';

  const noCheats = Boolean(r.noCheats || FORCE_NO_CHEATS);
  // Allow custom tanks & Game Packs in ALL non-NoCheats custom lobbies (FFA, 2 Teams, 4 Teams, Sandbox, Local Hosted)
  const allowCustomTanks = !noCheats && ENV_ENABLE_CUSTOM_TANKS && Boolean(r.allowCustomTanks);
  const activeContentEnabled = sanitizeContentToggles(r.activeContentEnabled);
  const activePackTanks = allowCustomTanks && activeContentEnabled.tanks ? sanitizeCustomTankList(r.activePackTanks) : [];
  const activePackShapes = !noCheats && activeContentEnabled.shapes ? sanitizeCustomShapeList(r.activePackShapes) : [];
  const activePackTypes = !noCheats && activeContentEnabled.types ? sanitizeShapeTypeList(r.activePackTypes) : [];
  const activeDeletedShapeIds = !noCheats && activeContentEnabled.shapes ? sanitizeIdList(r.activeDeletedShapeIds) : [];
  const activeDeletedTankIds = !noCheats && activeContentEnabled.tanks ? sanitizeIdList(r.activeDeletedTankIds) : [];
  const activePackMeta = !noCheats ? sanitizePackMetaList(r.activePackMeta) : [];
  const activePackIds = !noCheats && Array.isArray(r.activePackIds)
    ? r.activePackIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0).slice(0, 16)
    : [];
  const rawConfigured = Number(r.configuredLevelLimit ?? r.maxLevel);
  const configuredLevelLimit = Number.isFinite(rawConfigured)
    ? Math.max(15, Math.min(HARD_MAX_PLAYER_LEVEL, Math.round(rawConfigured)))
    : ENV_DEFAULT_LEVEL_LIMIT;
  const limitState = computeEffectiveLevelLimit(
    !noCheats && mode === 'sandbox' && r.levelCapEnabled === false ? HARD_MAX_PLAYER_LEVEL : configuredLevelLimit,
    activePackTanks,
    HARD_MAX_PLAYER_LEVEL,
  );
  const packMeta = computePackServerMetadata(null, activePackTanks);
  const hasPackContent = packMeta.hasCustomTanks || activePackShapes.length > 0 || activePackTypes.length > 0;

  return {
    name: typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 36) : 'Custom Room',
    mode,
    maxPlayers: Math.max(2, Math.min(ENV_MAX_PLAYERS, Number(r.maxPlayers) || Math.min(16, ENV_MAX_PLAYERS))),
    hasPassword: Boolean(r.hasPassword && typeof r.password === 'string' && r.password.trim()),
    password: typeof r.password === 'string' ? r.password.trim().slice(0, 32) : undefined,
    mapSize,
    xpMultiplier: Math.max(0.5, Math.min(5, Number(r.xpMultiplier) || 1)),
    shapeSpawnRate: Math.max(0.5, Math.min(2.5, Number(r.shapeSpawnRate) || 1)),
    shapePreset,
    rareShapeMultiplier: Number.isFinite(Number(r.rareShapeMultiplier))
      ? Math.max(0, Math.min(10, Number(r.rareShapeMultiplier)))
      : 1,
    botCount,
    bossSpawn: Boolean(r.bossSpawn),
    friendlyFire: Boolean(r.friendlyFire),
    allowCustomTanks,
    allowAdminMode: !noCheats && r.allowAdminMode !== false,
    noCheats,
    maxLevel: limitState.effectiveLevelLimit,
    configuredLevelLimit,
    effectiveLevelLimit: limitState.effectiveLevelLimit,
    autoExpandedLevelLimit: !noCheats && mode === 'sandbox' && r.levelCapEnabled === false ? false : limitState.autoExpanded,
    highestRequiredCustomLevel: limitState.highestRequiredCustomLevel,
    levelCapEnabled: noCheats ? true : r.levelCapEnabled !== false,
    instantMaxLevel: !noCheats && mode === 'sandbox' && Boolean(r.instantMaxLevel),
    infiniteLevels: !noCheats && Boolean(r.infiniteLevels),
    activePackId: hasPackContent && typeof r.activePackId === 'string' ? r.activePackId.slice(0, 48) : null,
    activePackName: hasPackContent && typeof r.activePackName === 'string' ? r.activePackName.slice(0, 48) : null,
    activePackIds: hasPackContent ? activePackIds : [],
    activePackMeta: hasPackContent ? activePackMeta : [],
    activePackTanks,
    activePackShapes,
    activePackTypes,
    activeDeletedShapeIds,
    activeDeletedTankIds,
    activeContentEnabled,
    teamBalancing: r.teamBalancing !== false,
    isPublic: r.isPublic !== false,
    region: typeof r.region === 'string' && r.region.trim() ? r.region.trim().slice(0, 20) : 'US-East',
    teamColors: teamColors.length >= 2 ? teamColors : ['red', 'blue', 'green', 'purple'],
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, clients: clients.size });
  });

  // Safe User ID status endpoint — returns booleans only, never exposes any raw User ID
  app.get('/api/user-id/status', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(getUserIdStatus(req));
  });

  // Issues a cryptographically random 40-char alphanumeric User ID strictly in an HttpOnly cookie.
  // Never returns the ID in the response body or exposes it to client-side JavaScript.
  app.post('/api/user-id/init', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!verifyOriginForCsrf(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin request rejected.' });
      return;
    }
    const localMode = isLocalModeRequest(req);
    const overrideActive = isLocalUserIdCheckDisabled();
    if (localMode || overrideActive) {
      // Keep standalone local-mode storage separate from website cookies
      getOrCreateLocalStandaloneUserId();
      res.json({
        ok: true,
        enabled: false,
        localMode,
        overrideActive,
        hasSession: false,
        cookieScope: 'local-standalone',
      });
      return;
    }
    let userId = readUserIdCookie(req);
    if (!userId) {
      userId = generateSecureUserId();
      issueUserIdCookie(res, req, userId);
    }
    res.json({
      ok: true,
      enabled: true,
      localMode: false,
      overrideActive: false,
      hasSession: true,
      cookieScope: 'website-httponly',
    });
  });

  // Server-side ownership verification using HMAC-SHA256 digest (ignores any raw client-supplied userId)
  app.post('/api/ownership/verify', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!verifyOriginForCsrf(req)) {
      res.status(403).json({ ok: false, isOwner: false, error: 'Cross-origin request rejected.' });
      return;
    }
    const roomId = typeof req.body?.roomId === 'string' ? req.body.roomId.trim() : '';
    const room = roomId ? rooms.get(roomId) : undefined;
    if (!room) {
      res.status(404).json({ ok: false, isOwner: false, error: 'Room not found.' });
      return;
    }
    const localMode = isLocalModeRequest(req);
    const overrideActive = isLocalUserIdCheckDisabled();
    if (localMode || overrideActive) {
      res.json({ ok: true, isOwner: true, localBypass: true });
      return;
    }
    const cookieUserId = readUserIdCookie(req);
    const isOwner = Boolean(cookieUserId && room.ownerIdHash && verifyOwnershipHash(cookieUserId, room.ownerIdHash));
    res.json({ ok: true, isOwner, localBypass: false });
  });

  // Read-only local hosting helper info (exposes no secrets or env values)
  app.get('/api/host-info', (_req, res) => {
    const lanAddresses: string[] = [];
    const nets = os.networkInterfaces();
    for (const entries of Object.values(nets)) {
      if (!entries) continue;
      for (const info of entries) {
        if (info.family === 'IPv4' && !info.internal) {
          lanAddresses.push(info.address);
        }
      }
    }
    res.json({
      port: PORT,
      host: HOST,
      publicUrl: PUBLIC_URL,
      wsUrl: WS_URL,
      lanAddresses,
      wsPath: '/ws',
      mode: IS_PROD ? 'production' : 'development',
      noCheatsDefault: FORCE_NO_CHEATS,
      defaultGameMode: ENV_DEFAULT_GAME_MODE,
      defaultLevelLimit: ENV_DEFAULT_LEVEL_LIMIT,
      maxPlayersDefault: ENV_MAX_PLAYERS,
      enableCustomTanksDefault: ENV_ENABLE_CUSTOM_TANKS,
      enableBotsDefault: ENV_ENABLE_BOTS,
      localUserIdCheckDisabled: isLocalUserIdCheckDisabled(),
    });
  });

  app.get('/api/servers', (_req, res) => {
    const list: ServerListing[] = [];
    for (const room of rooms.values()) {
      if (!room.settings.isPublic && !room.isOfficial) continue;
      // Authoritative CUSTOM tag computed strictly from actual active custom tanks on the server
      const meta = computePackServerMetadata(null, room.engine.customTanks);
      const customShapeCount = room.engine.customShapes.filter((s) => !s.replacesStockKind).length;
      list.push({
        id: room.id,
        name: room.settings.name,
        mode: room.settings.mode,
        playerCount: room.clients.size,
        maxPlayers: room.settings.maxPlayers,
        ping: 18,
        mapSize: room.settings.mapSize,
        region: room.settings.region,
        hasPassword: room.settings.hasPassword,
        allowCustomTanks: room.settings.allowCustomTanks,
        noCheats: Boolean(room.settings.noCheats || FORCE_NO_CHEATS),
        bossSpawn: room.settings.bossSpawn,
        status: room.status,
        ownerName: room.ownerName,
        isOfficial: room.isOfficial,
        hasCustomTanks: meta.hasCustomTanks,
        activePackId: (meta.hasCustomTanks || customShapeCount > 0) ? room.engine.activePackId : null,
        activePackName: (meta.hasCustomTanks || customShapeCount > 0) ? room.engine.activePackName : null,
        activePackMeta: (meta.hasCustomTanks || customShapeCount > 0) ? (room.settings.activePackMeta ?? []) : [],
        customTankCount: meta.customTankCount,
        customShapeCount,
        configuredLevelLimit: room.engine.configuredLevelLimit,
        effectiveLevelLimit: room.engine.effectiveLevelLimit,
      });
    }
    res.json({ servers: list });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 512 * 1024 });

  wss.on('connection', (ws, req) => {
    const clientId = `c_${nextClientSeq++}`;
    const rawAddr = req.socket.remoteAddress || clientId;
    const connectedAt = Date.now();
    const client: ConnectedClient = {
      id: clientId,
      ws,
      remoteKey: rawAddr,
      name: `Player-${clientId}`,
      roomId: null,
      tankId: null,
      teamColor: 'blue',
      desiredTankId: 'tank',
      ready: true,
      lastMsgTime: connectedAt,
      lastChatTime: 0,
      rateLimiter: createRateLimiterState(connectedAt),
    };
    clients.set(clientId, client);
    sendJson(ws, { type: 'welcome', clientId });

    ws.on('message', (data) => {
      const now = Date.now();
      const generalDecision = consumeGeneralMessageToken(client.rateLimiter, now);
      client.lastMsgTime = client.rateLimiter.lastMsgTime;
      if (!generalDecision.allowed) {
        if (generalDecision.disconnect) {
          ws.close(1008, 'Rate limit exceeded');
        }
        return;
      }

      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(data.toString()) as Record<string, unknown>;
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      const msgType = msg.type;
      if (CONTROL_MESSAGE_TYPES.has(msgType)) {
        const controlDecision = consumeControlMessageToken(client.rateLimiter, now);
        if (!controlDecision.allowed) {
          if (controlDecision.disconnect) {
            ws.close(1008, 'Rate limit exceeded');
          }
          return;
        }
      }

      if (msgType === 'ping') {
        sendJson(ws, { type: 'pong', ts: msg.ts });
        return;
      }

      if (msgType === 'create_lobby') {
        leaveCurrentRoom(client);
        const playerName = typeof msg.playerName === 'string' ? msg.playerName.trim().slice(0, 20) : 'Host';
        client.name = playerName || 'Host';
        const settings = sanitizeLobbySettings(msg.settings);
        // Derive ownership digest strictly from the HttpOnly cookie on the WS upgrade request
        const ownerCookieUid = !isLocalModeRequest(req) ? readUserIdCookie(req) : null;
        const ownerIdHash = ownerCookieUid ? hashUserIdForOwnership(ownerCookieUid) : undefined;
        const room = createRoom(settings, client.id, client.name, false, false, ownerIdHash);
        client.roomId = room.id;
        client.teamColor = settings.teamColors[0] ?? 'blue';
        if (typeof msg.tankId === 'string') client.desiredTankId = msg.tankId;
        if (msg.customConfig && settings.allowCustomTanks && !settings.noCheats) {
          const check = validateAndSanitizeTankConfig(msg.customConfig);
          if (check.valid && check.config) client.customConfig = check.config;
        } else {
          client.customConfig = undefined;
        }
        room.clients.set(client.id, client);
        emitLobbyState(room);
        return;
      }

      if (msgType === 'join_lobby') {
        const roomId = typeof msg.roomId === 'string' ? msg.roomId : '';
        const room = rooms.get(roomId);
        if (!room) {
          sendJson(ws, { type: 'error', message: 'Lobby not found.' });
          return;
        }
        const playerNameClean = typeof msg.playerName === 'string' && msg.playerName.trim()
          ? msg.playerName.trim().slice(0, 20)
          : `Pilot-${client.id}`;
        const isBanned = Array.from(room.bannedEntries.values()).some(
          (b) =>
            (client.remoteKey !== client.id && b.remoteKey === client.remoteKey && b.name.toLowerCase() === playerNameClean.toLowerCase()) ||
            b.name.toLowerCase() === playerNameClean.toLowerCase(),
        );
        if (isBanned) {
          sendJson(ws, { type: 'error', message: 'You are banned from this lobby.' });
          return;
        }
        if (room.locked && !isRoomAdmin(room, client.id)) {
          sendJson(ws, { type: 'error', message: 'Lobby is locked by the host.' });
          return;
        }
        if (room.clients.size >= room.settings.maxPlayers) {
          sendJson(ws, { type: 'error', message: 'Lobby is full.' });
          return;
        }
        if (room.settings.hasPassword) {
          const provided = typeof msg.password === 'string' ? msg.password.trim() : '';
          if (provided !== room.settings.password) {
            sendJson(ws, { type: 'error', message: 'Incorrect lobby password.' });
            return;
          }
        }

        leaveCurrentRoom(client);
        client.name = playerNameClean;
        client.desiredTankId = typeof msg.tankId === 'string' ? msg.tankId : 'tank';
        const validColors: TeamColorId[] = ['red', 'blue', 'green', 'purple', 'yellow', 'orange', 'cyan', 'pink', 'white', 'black'];
        if (validColors.includes(msg.teamColor as TeamColorId)) {
          client.teamColor = msg.teamColor as TeamColorId;
        }
        if (msg.customConfig && room.settings.allowCustomTanks && !room.settings.noCheats) {
          const check = validateAndSanitizeTankConfig(msg.customConfig);
          if (check.valid && check.config) client.customConfig = check.config;
        } else {
          client.customConfig = undefined;
        }

        // Check client pack compatibility & notify if required packs are missing/outdated (while still syncing server tanks)
        const requiredPacks = room.settings.activePackMeta ?? [];
        if (requiredPacks.length > 0 && msg.clientPackVersions && typeof msg.clientPackVersions === 'object') {
          const versions = msg.clientPackVersions as Record<string, unknown>;
          const missing: Array<{ id: string; name: string; version: number; reason: string }> = [];
          for (const reqPack of requiredPacks) {
            const clientVer = Number(versions[reqPack.id]);
            if (!Number.isFinite(clientVer)) {
              missing.push({ id: reqPack.id, name: reqPack.name, version: reqPack.version, reason: 'missing' });
            } else if (clientVer < reqPack.version) {
              missing.push({ id: reqPack.id, name: reqPack.name, version: reqPack.version, reason: 'outdated' });
            }
          }
          if (missing.length > 0) {
            sendJson(ws, { type: 'missing_pack', packs: missing });
          }
        }

        client.roomId = room.id;
        room.clients.set(client.id, client);

        if (room.status === 'playing') {
          spawnClientTankInRoom(client, room);
          sendJson(ws, {
            type: 'game_started',
            roomId: room.id,
            arenaConfig: room.engine.config,
            myTankId: client.tankId,
            isAdmin: isRoomAdmin(room, client.id),
            isOwner: room.ownerId === client.id,
            activePackTanks: room.engine.customTanks,
            activePackShapes: room.engine.customShapes,
            activePackTypes: room.engine.shapeTypes,
            activeDeletedShapeIds: room.engine.deletedShapeIds,
            activeContentEnabled: room.engine.contentEnabled,
          });
        }
        emitLobbyState(room);
        return;
      }

      if (msgType === 'leave_lobby') {
        leaveCurrentRoom(client);
        return;
      }

      const room = client.roomId ? rooms.get(client.roomId) : undefined;
      if (!room) return;

      if (msgType === 'chat') {
        const now = Date.now();
        if (now - client.lastChatTime < 350) return;
        client.lastChatTime = now;
        const text = typeof msg.text === 'string' ? msg.text.replace(/\s+/g, ' ').trim().slice(0, 140) : '';
        if (!text) return;
        const isTeamMode = room.settings.mode === 'two_teams' || room.settings.mode === 'four_teams';
        const channel: 'all' | 'team' = isTeamMode && msg.channel === 'team' ? 'team' : 'all';
        const chatMsg: ChatMessage = {
          id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          sender: client.name,
          teamColor: client.teamColor,
          text,
          timestamp: now,
          channel,
        };
        if (channel === 'team') {
          for (const c of room.clients.values()) {
            if (c.teamColor === client.teamColor && c.ws.readyState === WebSocket.OPEN) {
              sendJson(c.ws, { type: 'chat_message', message: chatMsg });
            }
          }
        } else {
          room.chat = [...room.chat.slice(-40), chatMsg];
          broadcastRoom(room, { type: 'chat_message', message: chatMsg });
        }
        return;
      }

      // Owner-only controls
      if (msgType === 'start_game' && room.ownerId === client.id) {
        room.status = 'playing';
        room.engine.config = createArenaConfigFromLobby(room.settings);
        room.engine.setActiveGamePackContent({
          tanks: room.engine.config.allowCustomTanks ? (room.settings.activePackTanks ?? []) : [],
          shapes: room.engine.config.activePackShapes ?? [],
          types: room.engine.config.activePackTypes ?? [],
          deletedStockShapeIds: room.engine.config.activeDeletedShapeIds ?? [],
          deletedStockTankIds: room.engine.config.activeDeletedTankIds ?? [],
          contentEnabled: room.engine.config.activeContentEnabled ?? DEFAULT_CONTENT_TOGGLES,
          packId: room.engine.config.activePackId ?? null,
          packName: room.engine.config.activePackName ?? null,
          configuredLevelLimit: room.engine.config.configuredLevelLimit,
        });
        room.engine.initializeWorld(true);
        for (const c of room.clients.values()) {
          spawnClientTankInRoom(c, room);
          sendJson(c.ws, {
            type: 'game_started',
            roomId: room.id,
            arenaConfig: room.engine.config,
            myTankId: c.tankId,
            isAdmin: isRoomAdmin(room, c.id),
            isOwner: room.ownerId === c.id,
            activePackTanks: room.engine.customTanks,
            activePackShapes: room.engine.customShapes,
            activePackTypes: room.engine.shapeTypes,
            activeDeletedShapeIds: room.engine.deletedShapeIds,
            activeContentEnabled: room.engine.contentEnabled,
          });
        }
        emitLobbyState(room);
        return;
      }

      if (msgType === 'end_game' && room.ownerId === client.id) {
        room.status = 'waiting';
        room.engine.tanks = [];
        for (const c of room.clients.values()) {
          c.tankId = null;
        }
        broadcastRoom(room, { type: 'game_ended' });
        emitLobbyState(room);
        return;
      }

      if (msgType === 'lock_lobby' && room.ownerId === client.id) {
        room.locked = Boolean(msg.locked);
        emitLobbyState(room);
        return;
      }

      if (msgType === 'set_admin' && room.ownerId === client.id) {
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const target = room.clients.get(targetId);
        if (target && target.id !== room.ownerId) {
          if (msg.isAdmin) {
            room.adminIds.add(target.id);
          } else {
            room.adminIds.delete(target.id);
          }
          const tTank = room.engine.tanks.find((t) => t.id === target.tankId);
          if (tTank) tTank.isAdmin = isRoomAdmin(room, target.id);
          emitLobbyState(room);
        }
        return;
      }

      if (msgType === 'kick_player' && isRoomAdmin(room, client.id)) {
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const target = room.clients.get(targetId);
        if (
          target &&
          target.id !== client.id &&
          target.id !== room.ownerId &&
          (room.ownerId === client.id || !room.adminIds.has(target.id))
        ) {
          sendJson(target.ws, { type: 'kicked', message: 'You were removed by a lobby admin.' });
          leaveCurrentRoom(target);
        }
        return;
      }

      if (msgType === 'ban_player' && isRoomAdmin(room, client.id)) {
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const target = room.clients.get(targetId);
        if (
          target &&
          target.id !== client.id &&
          target.id !== room.ownerId &&
          (room.ownerId === client.id || !room.adminIds.has(target.id))
        ) {
          const banId = `ban_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          room.bannedEntries.set(banId, {
            id: banId,
            name: target.name,
            remoteKey: target.remoteKey,
          });
          sendJson(target.ws, { type: 'kicked', message: 'You were banned from this lobby.' });
          leaveCurrentRoom(target);
        }
        return;
      }

      if (msgType === 'unban_player' && isRoomAdmin(room, client.id)) {
        const banId = typeof msg.banId === 'string' ? msg.banId : '';
        if (room.bannedEntries.delete(banId)) {
          emitLobbyState(room);
        }
        return;
      }

      if (msgType === 'transfer_owner' && room.ownerId === client.id) {
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const target = room.clients.get(targetId);
        if (target) {
          room.ownerId = target.id;
          room.ownerName = target.name;
          room.adminIds.delete(target.id);
          emitLobbyState(room);
        }
        return;
      }

      if (msgType === 'update_settings' && room.ownerId === client.id) {
        room.settings = sanitizeLobbySettings(msg.settings);
        room.engine.config = createArenaConfigFromLobby(room.settings);
        room.engine.setActiveGamePackContent({
          tanks: room.engine.config.allowCustomTanks ? (room.settings.activePackTanks ?? []) : [],
          shapes: room.engine.config.activePackShapes ?? [],
          types: room.engine.config.activePackTypes ?? [],
          deletedStockShapeIds: room.engine.config.activeDeletedShapeIds ?? [],
          deletedStockTankIds: room.engine.config.activeDeletedTankIds ?? [],
          contentEnabled: room.engine.config.activeContentEnabled ?? DEFAULT_CONTENT_TOGGLES,
          packId: room.settings.activePackId ?? null,
          packName: room.settings.activePackName ?? null,
          configuredLevelLimit: room.settings.configuredLevelLimit,
        });
        if (room.status === 'playing') {
          room.engine.setBotCount(room.settings.botCount);
        }
        emitLobbyState(room);
        return;
      }

      if (msgType === 'update_lobby_pack' && isRoomAdmin(room, client.id)) {
        if (room.settings.noCheats || FORCE_NO_CHEATS || !ENV_ENABLE_CUSTOM_TANKS) {
          sendJson(ws, { type: 'error', message: 'Cheats and custom packs are disabled in this lobby.' });
          return;
        }
        const sanitizedTanks = sanitizeCustomTankList(msg.tanks);
        const sanitizedShapes = sanitizeCustomShapeList(msg.shapes);
        const sanitizedTypes = sanitizeShapeTypeList(msg.types);
        const deletedShapeIds = sanitizeIdList(msg.deletedStockShapeIds);
        const deletedTankIds = sanitizeIdList(msg.deletedStockTankIds);
        const contentEnabled = sanitizeContentToggles(msg.contentEnabled);
        const packId = typeof msg.packId === 'string' && msg.packId.trim() ? msg.packId.trim().slice(0, 48) : null;
        const packName = typeof msg.packName === 'string' && msg.packName.trim() ? msg.packName.trim().slice(0, 48) : null;
        const hasAnyContent = sanitizedTanks.length > 0 || sanitizedShapes.length > 0 || sanitizedTypes.length > 0;
        room.settings.allowCustomTanks = sanitizedTanks.length > 0 && contentEnabled.tanks;
        room.settings.activePackTanks = contentEnabled.tanks ? sanitizedTanks : [];
        room.settings.activePackShapes = contentEnabled.shapes ? sanitizedShapes : [];
        room.settings.activePackTypes = contentEnabled.types ? sanitizedTypes : [];
        room.settings.activeDeletedShapeIds = contentEnabled.shapes ? deletedShapeIds : [];
        room.settings.activeDeletedTankIds = contentEnabled.tanks ? deletedTankIds : [];
        room.settings.activeContentEnabled = contentEnabled;
        room.settings.activePackId = hasAnyContent ? packId : null;
        room.settings.activePackName = hasAnyContent ? packName : null;
        room.engine.config.allowCustomTanks = room.settings.allowCustomTanks;
        room.engine.setActiveGamePackContent({
          tanks: room.settings.activePackTanks,
          shapes: room.settings.activePackShapes,
          types: room.settings.activePackTypes,
          deletedStockShapeIds: room.settings.activeDeletedShapeIds,
          deletedStockTankIds: room.settings.activeDeletedTankIds,
          contentEnabled,
          packId: room.settings.activePackId,
          packName: room.settings.activePackName,
        });
        emitLobbyState(room);
        if (room.status === 'playing') {
          broadcastRoom(room, { type: 'snapshot', snapshot: room.engine.serializeSnapshot() });
        }
        return;
      }

      if (msgType === 'set_level_limit' && isRoomAdmin(room, client.id)) {
        if (room.settings.noCheats || FORCE_NO_CHEATS) {
          sendJson(ws, { type: 'error', message: 'Cheats are disabled in this No Cheats lobby.' });
          return;
        }
        const rawCap = Number(msg.configuredLevelLimit);
        const clamped = Number.isFinite(rawCap)
          ? Math.max(15, Math.min(HARD_MAX_PLAYER_LEVEL, Math.round(rawCap)))
          : room.settings.configuredLevelLimit ?? room.engine.configuredLevelLimit;
        room.settings.configuredLevelLimit = clamped;
        if (typeof msg.levelCapEnabled === 'boolean') {
          room.settings.levelCapEnabled = msg.levelCapEnabled;
          room.engine.config.levelCapEnabled = msg.levelCapEnabled;
        }
        if (typeof msg.instantMaxLevel === 'boolean') {
          room.settings.instantMaxLevel = msg.instantMaxLevel;
          room.engine.config.instantMaxLevel = msg.instantMaxLevel;
        }
        if (typeof msg.infiniteLevels === 'boolean') {
          room.settings.infiniteLevels = msg.infiniteLevels;
          room.engine.config.infiniteLevels = msg.infiniteLevels;
        }
        room.engine.recalculateLevelLimits(clamped);
        room.settings.maxLevel = room.engine.effectiveLevelLimit;
        emitLobbyState(room);
        if (room.status === 'playing') {
          broadcastRoom(room, { type: 'snapshot', snapshot: room.engine.serializeSnapshot() });
        }
        return;
      }

      if (msgType === 'set_sandbox_bots' && isRoomAdmin(room, client.id) && (room.settings.mode === 'sandbox' || !room.isOfficial)) {
        if (room.settings.noCheats || FORCE_NO_CHEATS) {
          sendJson(ws, { type: 'error', message: 'Cheats are disabled in this No Cheats lobby.' });
          return;
        }
        const nextCount = Math.max(0, Math.min(20, Math.round(Number(msg.botCount) || 0)));
        room.settings.botCount = nextCount;
        room.engine.setBotCount(nextCount);
        emitLobbyState(room);
        if (room.status === 'playing') {
          broadcastRoom(room, { type: 'snapshot', snapshot: room.engine.serializeSnapshot() });
        }
        return;
      }

      // Admin Mode actions (Sandbox-style powers in custom hosted lobbies for Owner & Admins ONLY)
      if (msgType === 'admin_action' && !room.isOfficial && isRoomAdmin(room, client.id) && room.status === 'playing') {
        if (room.settings.noCheats || FORCE_NO_CHEATS || room.settings.allowAdminMode === false) {
          sendJson(ws, { type: 'error', message: 'Cheats are disabled in this No Cheats lobby.' });
          return;
        }
        const action = typeof msg.action === 'string' ? msg.action : '';
        const actorTank = room.engine.tanks.find((t) => t.id === client.tankId);
        if (action === 'set_level' && actorTank) {
          const allowInf = !room.settings.noCheats && !FORCE_NO_CHEATS && Boolean(room.engine.config.infiniteLevels);
          const maxAllowed = allowInf ? 1_000_000 : room.engine.effectiveLevelLimit;
          const lv = Math.max(1, Math.min(maxAllowed, Math.round(Number(msg.level) || 1)));
          setTankLevelDirectly(
            actorTank,
            lv,
            getTankClass(actorTank.classId, room.engine.customTanks, actorTank.customConfig),
            room.engine.effectiveLevelLimit,
            allowInf,
          );
        } else if (action === 'max_stats' && actorTank) {
          const cls = getTankClass(actorTank.classId, room.engine.customTanks, actorTank.customConfig);
          const defs = getActiveStatDefinitions(cls);
          actorTank.upgradePoints = 120;
          for (const def of defs) {
            const cap = getStatCapForTank(cls, def.key);
            while (actorTank.stats[def.key] < cap) upgradeTankStat(actorTank, def.key, cls);
          }
        } else if (action === 'evolve_tank' && actorTank && typeof msg.classId === 'string') {
          room.engine.evolvePlayerTank(actorTank.id, msg.classId, true);
        } else if (action === 'spawn_shape') {
          const kind = msg.kind as ShapeKind;
          const forcedTypeId = typeof msg.typeId === 'string' ? (msg.typeId as ShapeTypeId) : undefined;
          if (ALL_SHAPE_KINDS.includes(kind)) {
            room.engine.spawnRandomShape(
              kind,
              (actorTank?.x ?? room.engine.config.width / 2) + 180,
              actorTank?.y ?? room.engine.config.height / 2,
              forcedTypeId,
            );
          }
        } else if (action === 'spawn_custom_shape') {
          const shapeId = typeof msg.customShapeId === 'string' ? msg.customShapeId : '';
          const forcedTypeId = typeof msg.typeId === 'string' ? (msg.typeId as ShapeTypeId) : undefined;
          const customCfg = room.engine.customShapes.find((s) => s.id === shapeId);
          if (customCfg) {
            room.engine.spawnCustomShape(
              customCfg,
              (actorTank?.x ?? room.engine.config.width / 2) + 180,
              actorTank?.y ?? room.engine.config.height / 2,
              forcedTypeId,
            );
          }
        } else if (action === 'spawn_boss') {
          const bt = msg.bossType as BossType;
          if (ALL_BOSS_TYPES.includes(bt)) {
            room.engine.spawnBoss(
              bt,
              (actorTank?.x ?? room.engine.config.width / 2) + 340,
              actorTank?.y ?? room.engine.config.height / 2,
            );
          }
        } else if (action === 'spawn_ally' && actorTank) {
          room.engine.spawnFriendlyBot(actorTank.teamId, actorTank.teamColor, actorTank.x + 110, actorTank.y, true);
        } else if (action === 'spawn_bot') {
          room.engine.setBotCount(Math.min(20, room.engine.tanks.filter((t) => t.isBot).length + 1));
        } else if (action === 'clear_shapes') {
          room.engine.shapes = [];
        } else if (action === 'clear_projectiles') {
          for (const pr of room.engine.projectiles) pr.active = false;
        } else if (action === 'heal_full' && actorTank) {
          actorTank.hp = actorTank.maxHp;
          actorTank.poisonTimer = 0;
        } else if (action === 'toggle_god' && actorTank) {
          actorTank.godMode = !actorTank.godMode;
          actorTank.invincibleTimer = actorTank.godMode ? 99999 : 0;
          if (actorTank.godMode) actorTank.hp = actorTank.maxHp;
        } else if (action === 'toggle_inf_hp' && actorTank) {
          actorTank.infiniteHp = !actorTank.infiniteHp;
          if (actorTank.infiniteHp) actorTank.hp = actorTank.maxHp;
        } else if (action === 'toggle_fast_reload' && actorTank) {
          actorTank.infiniteAmmo = !actorTank.infiniteAmmo;
        } else if (action === 'set_speed') {
          const spd = Number(msg.speed);
          if ([0.5, 1, 1.5, 2].includes(spd)) room.engine.gameSpeed = spd;
        } else if (action === 'trigger_ability' && actorTank) {
          const abType = msg.abilityType as AbilityType;
          if (['healing_aura', 'explosion', 'poison', 'homing'].includes(abType)) {
            room.engine.triggerSandboxAbility(actorTank.id, abType);
          }
        } else if (action === 'reset_arena') {
          room.engine.initializeWorld(true);
          for (const c of room.clients.values()) {
            spawnClientTankInRoom(c, room);
            sendJson(c.ws, {
              type: 'game_started',
              roomId: room.id,
              arenaConfig: room.engine.config,
              myTankId: c.tankId,
              isAdmin: isRoomAdmin(room, c.id),
              isOwner: room.ownerId === c.id,
            });
          }
        }
        broadcastRoom(room, { type: 'snapshot', snapshot: room.engine.serializeSnapshot() });
        return;
      }

      // Gameplay inputs (validated server-side)
      if (room.status !== 'playing') return;

      if (msgType === 'respawn') {
        if (typeof msg.tankId === 'string' && msg.tankId.trim()) {
          client.desiredTankId = msg.tankId.trim();
        }
        spawnClientTankInRoom(client, room);
        sendJson(ws, {
          type: 'game_started',
          roomId: room.id,
          arenaConfig: room.engine.config,
          myTankId: client.tankId,
          isAdmin: isRoomAdmin(room, client.id),
          isOwner: room.ownerId === client.id,
          activePackTanks: room.engine.customTanks,
        });
        return;
      }

      const tank = room.engine.tanks.find((t) => t.id === client.tankId);
      if (!tank) return;

      if (msgType === 'input') {
        const mx = Number(msg.moveX);
        const my = Number(msg.moveY);
        if (Number.isFinite(mx) && Number.isFinite(my)) {
          const mag = Math.hypot(mx, my);
          tank.moveX = mag > 1 ? mx / mag : mx;
          tank.moveY = mag > 1 ? my / mag : my;
        }
        const ax = Number(msg.aimX);
        const ay = Number(msg.aimY);
        if (Number.isFinite(ax) && Number.isFinite(ay)) {
          tank.aimWorldX = Math.max(-500, Math.min(room.engine.config.width + 500, ax));
          tank.aimWorldY = Math.max(-500, Math.min(room.engine.config.height + 500, ay));
        }
        tank.firing = Boolean(msg.firing);
        tank.altFiring = Boolean(msg.altFiring);
        tank.autoFire = Boolean(msg.autoFire);
        tank.autoSpin = Boolean(msg.autoSpin);
      } else if (msgType === 'upgrade_stat') {
        const stat = msg.stat as StatKey;
        const validStats: StatKey[] = [
          'healthRegen', 'maxHealth', 'bodyDamage', 'bulletSpeed',
          'bulletPenetration', 'bulletDamage', 'reload', 'movementSpeed', 'healingPower',
        ];
        if (validStats.includes(stat) && room.engine.upgradePlayerStat(tank.id, stat)) {
          sendJson(ws, { type: 'snapshot', snapshot: room.engine.serializeSnapshot() });
        }
      } else if (msgType === 'evolve') {
        const nextId = typeof msg.classId === 'string' ? msg.classId : '';
        if (room.engine.evolvePlayerTank(tank.id, nextId, false)) {
          sendJson(ws, { type: 'snapshot', snapshot: room.engine.serializeSnapshot() });
        }
      } else if (msgType === 'trigger_ability') {
        const abilityId = typeof msg.abilityId === 'string' ? msg.abilityId : undefined;
        if (room.engine.triggerTankAbility(tank.id, abilityId)) {
          broadcastRoom(room, { type: 'snapshot', snapshot: room.engine.serializeSnapshot() });
        }
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(client);
      clients.delete(clientId);
    });
  });

  // Authoritative simulation loop (30 Hz ticks stepped through fixed 1/60s accumulator)
  setInterval(() => {
    for (const room of rooms.values()) {
      if (room.status !== 'playing') continue;
      // Only tick official rooms when at least 1 player is inside (saves CPU)
      if (room.clients.size === 0) continue;

      // Engine emits authoritative player_died events via onPlayerDeath at exact moment of death
      room.engine.update(1 / 30);
    }
  }, 33);

  // Network snapshot broadcast loop (20 Hz)
  setInterval(() => {
    for (const room of rooms.values()) {
      if (room.status !== 'playing' || room.clients.size === 0) continue;
      const snapshot = room.engine.serializeSnapshot();
      broadcastRoom(room, { type: 'snapshot', snapshot });
    }
  }, 50);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const httpServer = server.listen(PORT, HOST, () => {
    console.log(`Httos.io server listening on http://${HOST}:${PORT}`);
    if (PUBLIC_URL) console.log(`Public URL: ${PUBLIC_URL}`);
  });

  const gracefulShutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down Httos.io server gracefully...`);
    wss.clients.forEach((ws) => {
      try {
        ws.close(1001, 'Server shutting down');
      } catch {
        // ignore
      }
    });
    wss.close(() => {
      httpServer.close(() => {
        process.exit(0);
      });
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
