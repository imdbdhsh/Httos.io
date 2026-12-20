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
  HEALER_STAT_DEFINITIONS,
  STAT_DEFINITIONS,
} from './src/game/constants.ts';
import { GameEngine } from './src/game/engine.ts';
import { computeEffectiveLevelLimit, computePackServerMetadata } from './src/game/packs.ts';
import { setTankLevelDirectly, upgradeTankStat } from './src/game/progression.ts';
import { getTankClass, validateAndSanitizeTankConfig } from './src/game/tanks.ts';
import type {
  AbilityType,
  ArenaConfig,
  BossType,
  ChatMessage,
  LobbyPlayerInfo,
  LobbySettings,
  ServerListing,
  ShapeKind,
  ShapeSpawnPreset,
  StatKey,
  TankClassConfig,
  TeamColorId,
} from './src/types/game.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const FORCE_NO_CHEATS = process.env.NO_CHEATS === '1' || process.env.NO_CHEATS === 'true';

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

function createArenaConfigFromLobby(settings: LobbySettings): ArenaConfig {
  const dim = mapSizeToDimensions(settings.mapSize);
  const botCount = Number.isFinite(Number(settings.botCount))
    ? Math.max(0, Math.min(20, Math.round(Number(settings.botCount))))
    : (settings.mode === 'sandbox' ? DEFAULT_BOT_COUNTS.sandbox : DEFAULT_BOT_COUNTS.fallback);
  const noCheats = Boolean(settings.noCheats || FORCE_NO_CHEATS);
  // Custom tanks are strictly restricted to Sandbox mode and disabled in No Cheats lobbies
  const allowCustomTanks = !noCheats && settings.mode === 'sandbox' && Boolean(settings.allowCustomTanks);
  const activeTanks = allowCustomTanks ? (settings.activePackTanks ?? []) : [];
  const capDisabled = !noCheats && settings.mode === 'sandbox' && settings.levelCapEnabled === false;
  const configuredLimit = Math.max(
    15,
    Math.min(HARD_MAX_PLAYER_LEVEL, Math.round(settings.configuredLevelLimit ?? settings.maxLevel ?? DEFAULT_CONFIGURED_LEVEL_LIMIT)),
  );
  const limitState = computeEffectiveLevelLimit(
    capDisabled ? HARD_MAX_PLAYER_LEVEL : configuredLimit,
    activeTanks,
    HARD_MAX_PLAYER_LEVEL,
  );
  const packMeta = computePackServerMetadata(null, activeTanks);
  return {
    mode: settings.mode,
    width: dim,
    height: dim,
    xpMultiplier: Math.max(0.25, Math.min(10, settings.xpMultiplier || 1)),
    shapeDensity: Math.max(0.25, Math.min(3, settings.shapeSpawnRate || 1)),
    shapePreset: settings.shapePreset ?? 'standard',
    rareShapeMultiplier: Math.max(0, Math.min(4, Number(settings.rareShapeMultiplier) || 1)),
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
    activePackId: packMeta.hasCustomTanks ? (settings.activePackId ?? null) : null,
    activePackName: packMeta.hasCustomTanks ? (settings.activePackName ?? null) : null,
    customTankCount: packMeta.customTankCount,
    hasCustomTanks: packMeta.hasCustomTanks,
  };
}

function createRoom(
  settings: LobbySettings,
  ownerId: string,
  ownerName: string,
  isOfficial = false,
  autoStart = false,
): GameRoom {
  const id = isOfficial ? `official_${nextRoomSeq++}` : `lobby_${nextRoomSeq++}`;
  const arenaConfig = createArenaConfigFromLobby(settings);
  const engine = new GameEngine(arenaConfig, {}, true);
  if (arenaConfig.allowCustomTanks && settings.activePackTanks?.length) {
    engine.setActiveCustomTanks(
      settings.activePackTanks,
      settings.activePackId ?? null,
      settings.activePackName ?? null,
      arenaConfig.configuredLevelLimit,
    );
  }
  if (autoStart) {
    engine.initializeWorld(true);
  }
  const room: GameRoom = {
    id,
    settings,
    status: autoStart ? 'playing' : 'waiting',
    locked: false,
    ownerId,
    ownerName,
    adminIds: new Set<string>(),
    bannedEntries: new Map<string, BannedEntry>(),
    isOfficial,
    clients: new Map(),
    engine,
    chat: [],
    lastEmptyAt: Date.now(),
  };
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
  const allowCustom = !noCheats && room.settings.mode === 'sandbox' && room.settings.allowCustomTanks;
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
  const mode = r.mode === 'two_teams' || r.mode === 'four_teams' || r.mode === 'sandbox' ? r.mode : 'ffa';
  const mapSize = r.mapSize === 'small' || r.mapSize === 'large' ? r.mapSize : 'medium';
  const validColors: TeamColorId[] = ['red', 'blue', 'green', 'purple', 'yellow', 'orange', 'cyan', 'pink', 'white', 'black'];
  const teamColors = Array.isArray(r.teamColors)
    ? r.teamColors.filter((c): c is TeamColorId => validColors.includes(c))
    : ['red', 'blue', 'green', 'purple'] as TeamColorId[];

  const defaultBotCount = mode === 'sandbox' ? DEFAULT_BOT_COUNTS.sandbox : DEFAULT_BOT_COUNTS.fallback;
  const rawBotCount = Number(r.botCount);
  const botCount = Number.isFinite(rawBotCount)
    ? Math.max(0, Math.min(20, Math.round(rawBotCount)))
    : defaultBotCount;

  const validPresets: ShapeSpawnPreset[] = ['standard', 'classic_only', 'abundant_rare', 'heavy_polygons'];
  const shapePreset: ShapeSpawnPreset = validPresets.includes(r.shapePreset as ShapeSpawnPreset)
    ? (r.shapePreset as ShapeSpawnPreset)
    : 'standard';

  const noCheats = Boolean(r.noCheats || FORCE_NO_CHEATS);
  const allowCustomTanks = !noCheats && mode === 'sandbox' && r.allowCustomTanks !== false;
  const activePackTanks = allowCustomTanks ? sanitizeCustomTankList(r.activePackTanks) : [];
  const rawConfigured = Number(r.configuredLevelLimit ?? r.maxLevel);
  const configuredLevelLimit = Number.isFinite(rawConfigured)
    ? Math.max(15, Math.min(HARD_MAX_PLAYER_LEVEL, Math.round(rawConfigured)))
    : DEFAULT_CONFIGURED_LEVEL_LIMIT;
  const limitState = computeEffectiveLevelLimit(
    !noCheats && mode === 'sandbox' && r.levelCapEnabled === false ? HARD_MAX_PLAYER_LEVEL : configuredLevelLimit,
    activePackTanks,
    HARD_MAX_PLAYER_LEVEL,
  );
  const packMeta = computePackServerMetadata(null, activePackTanks);

  return {
    name: typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 36) : 'Custom Room',
    mode,
    maxPlayers: Math.max(2, Math.min(40, Number(r.maxPlayers) || 16)),
    hasPassword: Boolean(r.hasPassword && typeof r.password === 'string' && r.password.trim()),
    password: typeof r.password === 'string' ? r.password.trim().slice(0, 32) : undefined,
    mapSize,
    xpMultiplier: Math.max(0.5, Math.min(5, Number(r.xpMultiplier) || 1)),
    shapeSpawnRate: Math.max(0.5, Math.min(2.5, Number(r.shapeSpawnRate) || 1)),
    shapePreset,
    rareShapeMultiplier: Number.isFinite(Number(r.rareShapeMultiplier))
      ? Math.max(0, Math.min(4, Number(r.rareShapeMultiplier)))
      : 1,
    botCount,
    bossSpawn: Boolean(r.bossSpawn),
    friendlyFire: Boolean(r.friendlyFire),
    // Custom tanks are strictly restricted to Sandbox mode and disabled in No Cheats lobbies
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
    activePackId: packMeta.hasCustomTanks && typeof r.activePackId === 'string' ? r.activePackId.slice(0, 48) : null,
    activePackName: packMeta.hasCustomTanks && typeof r.activePackName === 'string' ? r.activePackName.slice(0, 48) : null,
    activePackTanks,
    teamBalancing: r.teamBalancing !== false,
    isPublic: r.isPublic !== false,
    region: typeof r.region === 'string' && r.region.trim() ? r.region.trim().slice(0, 20) : 'US-East',
    teamColors: teamColors.length >= 2 ? teamColors : ['red', 'blue', 'green', 'purple'],
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, clients: clients.size });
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
      lanAddresses,
      wsPath: '/ws',
      mode: IS_PROD ? 'production' : 'development',
      noCheatsDefault: FORCE_NO_CHEATS,
    });
  });

  app.get('/api/servers', (_req, res) => {
    const list: ServerListing[] = [];
    for (const room of rooms.values()) {
      if (!room.settings.isPublic && !room.isOfficial) continue;
      // Authoritative CUSTOM tag computed strictly from actual active custom tanks on the server
      const meta = computePackServerMetadata(null, room.engine.customTanks);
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
        activePackId: meta.hasCustomTanks ? room.engine.activePackId : null,
        activePackName: meta.hasCustomTanks ? room.engine.activePackName : null,
        customTankCount: meta.customTankCount,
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
      lastMsgTime: Date.now(),
      lastChatTime: 0,
    };
    clients.set(clientId, client);
    sendJson(ws, { type: 'welcome', clientId });

    ws.on('message', (data) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(data.toString()) as Record<string, unknown>;
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      const msgType = msg.type;

      if (msgType === 'ping') {
        sendJson(ws, { type: 'pong', ts: msg.ts });
        return;
      }

      if (msgType === 'create_lobby') {
        leaveCurrentRoom(client);
        const playerName = typeof msg.playerName === 'string' ? msg.playerName.trim().slice(0, 20) : 'Host';
        client.name = playerName || 'Host';
        const settings = sanitizeLobbySettings(msg.settings);
        const room = createRoom(settings, client.id, client.name, false, false);
        client.roomId = room.id;
        client.teamColor = settings.teamColors[0] ?? 'blue';
        if (typeof msg.tankId === 'string') client.desiredTankId = msg.tankId;
        if (msg.customConfig && settings.mode === 'sandbox' && settings.allowCustomTanks) {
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
        if (msg.customConfig && room.settings.mode === 'sandbox' && room.settings.allowCustomTanks) {
          const check = validateAndSanitizeTankConfig(msg.customConfig);
          if (check.valid && check.config) client.customConfig = check.config;
        } else {
          client.customConfig = undefined;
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
        const text = typeof msg.text === 'string' ? msg.text.trim().slice(0, 140) : '';
        if (!text) return;
        const chatMsg: ChatMessage = {
          id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          sender: client.name,
          teamColor: client.teamColor,
          text,
          timestamp: now,
        };
        room.chat = [...room.chat.slice(-40), chatMsg];
        broadcastRoom(room, { type: 'chat_message', message: chatMsg });
        return;
      }

      // Owner-only controls
      if (msgType === 'start_game' && room.ownerId === client.id) {
        room.status = 'playing';
        room.engine.config = createArenaConfigFromLobby(room.settings);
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
        room.engine.setActiveCustomTanks(
          room.settings.allowCustomTanks ? (room.settings.activePackTanks ?? []) : [],
          room.settings.activePackId ?? null,
          room.settings.activePackName ?? null,
          room.settings.configuredLevelLimit,
        );
        if (room.status === 'playing') {
          room.engine.setBotCount(room.settings.botCount);
        }
        emitLobbyState(room);
        return;
      }

      if (msgType === 'update_lobby_pack' && isRoomAdmin(room, client.id) && room.settings.mode === 'sandbox') {
        if (room.settings.noCheats || FORCE_NO_CHEATS) {
          sendJson(ws, { type: 'error', message: 'Cheats and custom packs are disabled in this No Cheats lobby.' });
          return;
        }
        const sanitized = sanitizeCustomTankList(msg.tanks);
        const packId = typeof msg.packId === 'string' && msg.packId.trim() ? msg.packId.trim().slice(0, 48) : null;
        const packName = typeof msg.packName === 'string' && msg.packName.trim() ? msg.packName.trim().slice(0, 48) : null;
        room.settings.activePackTanks = sanitized;
        room.settings.activePackId = sanitized.length > 0 ? packId : null;
        room.settings.activePackName = sanitized.length > 0 ? packName : null;
        room.engine.setActiveCustomTanks(sanitized, room.settings.activePackId, room.settings.activePackName);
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
        if (Number.isFinite(rawCap)) {
          const clamped = Math.max(15, Math.min(HARD_MAX_PLAYER_LEVEL, Math.round(rawCap)));
          room.settings.configuredLevelLimit = clamped;
          if (typeof msg.levelCapEnabled === 'boolean') {
            room.settings.levelCapEnabled = msg.levelCapEnabled;
            room.engine.config.levelCapEnabled = msg.levelCapEnabled;
          }
          if (typeof msg.instantMaxLevel === 'boolean') {
            room.settings.instantMaxLevel = msg.instantMaxLevel;
            room.engine.config.instantMaxLevel = msg.instantMaxLevel;
          }
          room.engine.recalculateLevelLimits(clamped);
          room.settings.maxLevel = room.engine.effectiveLevelLimit;
          emitLobbyState(room);
          if (room.status === 'playing') {
            broadcastRoom(room, { type: 'snapshot', snapshot: room.engine.serializeSnapshot() });
          }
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
          const lv = Math.max(1, Math.min(room.engine.effectiveLevelLimit, Math.round(Number(msg.level) || 1)));
          setTankLevelDirectly(
            actorTank,
            lv,
            getTankClass(actorTank.classId, room.engine.customTanks, actorTank.customConfig),
            room.engine.effectiveLevelLimit,
          );
        } else if (action === 'max_stats' && actorTank) {
          const cls = getTankClass(actorTank.classId, room.engine.customTanks, actorTank.customConfig);
          const defs = cls.isHealer ? HEALER_STAT_DEFINITIONS : STAT_DEFINITIONS;
          actorTank.upgradePoints = 56;
          for (const def of defs) {
            while (actorTank.stats[def.key] < 7) upgradeTankStat(actorTank, def.key, cls);
          }
        } else if (action === 'evolve_tank' && actorTank && typeof msg.classId === 'string') {
          room.engine.evolvePlayerTank(actorTank.id, msg.classId, true);
        } else if (action === 'spawn_shape') {
          const kind = msg.kind as ShapeKind;
          if (ALL_SHAPE_KINDS.includes(kind)) {
            room.engine.spawnRandomShape(
              kind,
              (actorTank?.x ?? room.engine.config.width / 2) + 180,
              actorTank?.y ?? room.engine.config.height / 2,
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

      const beforeTanks = new Map(
        room.engine.tanks.map((t) => [
          t.id,
          {
            killerName: t.lastDamagedByName || 'Arena Rival',
            killerType: t.lastDamagedByType ?? 'hazard',
            score: t.score,
            level: t.level,
            xp: t.xp,
            kills: t.kills,
            survivalSec: Math.round(room.engine.simTime - t.spawnTime),
          },
        ]),
      );
      room.engine.update(1 / 30);

      // Notify players whose tank died during this tick
      for (const client of room.clients.values()) {
        if (client.tankId && beforeTanks.has(client.tankId)) {
          const alive = room.engine.tanks.find((t) => t.id === client.tankId);
          if (!alive) {
            const last = beforeTanks.get(client.tankId)!;
            client.lastMatchXp = last.xp;
            client.lastMatchLevel = last.level;
            client.tankId = null;
            sendJson(client.ws, {
              type: 'player_died',
              summary: {
                killerName: last.killerName,
                killerType: last.killerType,
                score: last.score,
                level: last.level,
                xp: last.xp,
                kills: last.kills,
                survivalSec: last.survivalSec,
              },
            });
          }
        }
      }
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

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Httos.io server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
