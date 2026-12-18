import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GameEngine } from './src/game/engine.ts';
import { validateAndSanitizeTankConfig } from './src/game/tanks.ts';
import type {
  ArenaConfig,
  ChatMessage,
  LobbyPlayerInfo,
  LobbySettings,
  ServerListing,
  ShapeSpawnPreset,
  StatKey,
  TankClassConfig,
  TeamColorId,
} from './src/types/game.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

interface ConnectedClient {
  id: string;
  ws: WebSocket;
  name: string;
  roomId: string | null;
  tankId: string | null;
  teamColor: TeamColorId;
  desiredTankId: string;
  customConfig?: TankClassConfig;
  ready: boolean;
  lastMsgTime: number;
  lastChatTime: number;
}

interface GameRoom {
  id: string;
  settings: LobbySettings;
  status: 'waiting' | 'playing';
  locked: boolean;
  ownerId: string;
  ownerName: string;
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
  if (size === 'small') return 2200;
  if (size === 'large') return 4200;
  return 3000;
}

function createArenaConfigFromLobby(settings: LobbySettings): ArenaConfig {
  const dim = mapSizeToDimensions(settings.mapSize);
  const botCount = Number.isFinite(Number(settings.botCount))
    ? Math.max(0, Math.min(20, Math.round(Number(settings.botCount))))
    : (settings.mode === 'sandbox' ? 0 : 6);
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
    allowCustomTanks: Boolean(settings.allowCustomTanks),
    teamColors: settings.teamColors.length >= 2 ? settings.teamColors : ['red', 'blue', 'green', 'purple'],
    obstaclesEnabled: false,
    mapTheme: 'classic',
    levelCap: Math.max(15, Math.min(45, settings.maxLevel || 45)),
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
    isOfficial,
    clients: new Map(),
    engine,
    chat: [],
    lastEmptyAt: Date.now(),
  };
  rooms.set(id, room);
  return room;
}

// Seed 3 real authoritative multiplayer arenas so Server Browser always has active joinable rooms
createRoom(
  {
    name: 'US-East Official FFA Arena',
    mode: 'ffa',
    maxPlayers: 24,
    hasPassword: false,
    mapSize: 'medium',
    xpMultiplier: 1.5,
    shapeSpawnRate: 1.2,
    botCount: 8,
    bossSpawn: true,
    friendlyFire: false,
    allowCustomTanks: true,
    maxLevel: 45,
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
    botCount: 8,
    bossSpawn: true,
    friendlyFire: false,
    allowCustomTanks: false,
    maxLevel: 45,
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
    name: 'Four-Faction Arena · Custom OK',
    mode: 'four_teams',
    maxPlayers: 32,
    hasPassword: false,
    mapSize: 'large',
    xpMultiplier: 2,
    shapeSpawnRate: 1.3,
    botCount: 12,
    bossSpawn: true,
    friendlyFire: false,
    allowCustomTanks: true,
    maxLevel: 45,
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

function getLobbyPlayers(room: GameRoom): LobbyPlayerInfo[] {
  return Array.from(room.clients.values()).map((c) => ({
    id: c.id,
    name: c.name,
    teamColor: c.teamColor,
    tankId: c.desiredTankId,
    isOwner: c.id === room.ownerId,
    ready: c.ready,
    ping: 0,
  }));
}

function emitLobbyState(room: GameRoom): void {
  const safeSettings = { ...room.settings, password: '' };
  broadcastRoom(room, {
    type: 'lobby_state',
    roomId: room.id,
    status: room.status,
    locked: room.locked,
    ownerId: room.ownerId,
    settings: safeSettings,
    players: getLobbyPlayers(room),
    chat: room.chat.slice(-30),
  });
}

function spawnClientTankInRoom(client: ConnectedClient, room: GameRoom): void {
  // Remove existing tank if any
  const existingIdx = room.engine.tanks.findIndex((t) => t.id === client.tankId);
  if (existingIdx !== -1) {
    room.engine.tanks.splice(existingIdx, 1);
  }
  const tank = room.engine.spawnPlayer(
    client.name,
    client.desiredTankId,
    client.teamColor,
    room.settings.allowCustomTanks ? client.customConfig : undefined,
    `mp_${client.id}`,
  );
  client.tankId = tank.id;
  client.teamColor = tank.teamColor;
}

function leaveCurrentRoom(client: ConnectedClient): void {
  if (!client.roomId) return;
  const room = rooms.get(client.roomId);
  client.roomId = null;
  if (!room) return;

  room.clients.delete(client.id);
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

  const defaultBotCount = mode === 'sandbox' ? 0 : 6;
  const rawBotCount = Number(r.botCount);
  const botCount = Number.isFinite(rawBotCount)
    ? Math.max(0, Math.min(20, Math.round(rawBotCount)))
    : defaultBotCount;

  const validPresets: ShapeSpawnPreset[] = ['standard', 'classic_only', 'abundant_rare', 'heavy_polygons'];
  const shapePreset: ShapeSpawnPreset = validPresets.includes(r.shapePreset as ShapeSpawnPreset)
    ? (r.shapePreset as ShapeSpawnPreset)
    : 'standard';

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
    allowCustomTanks: r.allowCustomTanks !== false,
    maxLevel: Math.max(15, Math.min(45, Number(r.maxLevel) || 45)),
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

  app.get('/api/servers', (_req, res) => {
    const list: ServerListing[] = [];
    for (const room of rooms.values()) {
      if (!room.settings.isPublic && !room.isOfficial) continue;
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
        bossSpawn: room.settings.bossSpawn,
        status: room.status,
        ownerName: room.ownerName,
        isOfficial: room.isOfficial,
      });
    }
    res.json({ servers: list });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 32 * 1024 });

  wss.on('connection', (ws) => {
    const clientId = `c_${nextClientSeq++}`;
    const client: ConnectedClient = {
      id: clientId,
      ws,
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
        if (msg.customConfig) {
          const check = validateAndSanitizeTankConfig(msg.customConfig);
          if (check.valid && check.config) client.customConfig = check.config;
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
        if (room.locked && room.ownerId !== client.id) {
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
        client.name = typeof msg.playerName === 'string' && msg.playerName.trim()
          ? msg.playerName.trim().slice(0, 20)
          : `Pilot-${client.id}`;
        client.desiredTankId = typeof msg.tankId === 'string' ? msg.tankId : 'tank';
        const validColors: TeamColorId[] = ['red', 'blue', 'green', 'purple', 'yellow', 'orange', 'cyan', 'pink', 'white', 'black'];
        if (validColors.includes(msg.teamColor as TeamColorId)) {
          client.teamColor = msg.teamColor as TeamColorId;
        }
        if (msg.customConfig && room.settings.allowCustomTanks) {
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

      if (msgType === 'kick_player' && room.ownerId === client.id) {
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const target = room.clients.get(targetId);
        if (target && target.id !== client.id) {
          sendJson(target.ws, { type: 'kicked', message: 'You were removed by the lobby host.' });
          leaveCurrentRoom(target);
        }
        return;
      }

      if (msgType === 'transfer_owner' && room.ownerId === client.id) {
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const target = room.clients.get(targetId);
        if (target) {
          room.ownerId = target.id;
          room.ownerName = target.name;
          emitLobbyState(room);
        }
        return;
      }

      if (msgType === 'update_settings' && room.ownerId === client.id) {
        room.settings = sanitizeLobbySettings(msg.settings);
        room.engine.config = createArenaConfigFromLobby(room.settings);
        if (room.status === 'playing') {
          room.engine.setBotCount(room.settings.botCount);
        }
        emitLobbyState(room);
        return;
      }

      if (msgType === 'set_sandbox_bots' && room.ownerId === client.id && room.settings.mode === 'sandbox') {
        const nextCount = Math.max(0, Math.min(20, Math.round(Number(msg.botCount) || 0)));
        room.settings.botCount = nextCount;
        room.engine.setBotCount(nextCount);
        emitLobbyState(room);
        if (room.status === 'playing') {
          broadcastRoom(room, { type: 'snapshot', snapshot: room.engine.serializeSnapshot() });
        }
        return;
      }

      // Gameplay inputs (validated server-side)
      if (room.status !== 'playing') return;

      if (msgType === 'respawn') {
        spawnClientTankInRoom(client, room);
        sendJson(ws, {
          type: 'game_started',
          roomId: room.id,
          arenaConfig: room.engine.config,
          myTankId: client.tankId,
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
          'bulletPenetration', 'bulletDamage', 'reload', 'movementSpeed',
        ];
        if (validStats.includes(stat) && room.engine.upgradePlayerStat(tank.id, stat)) {
          sendJson(ws, { type: 'snapshot', snapshot: room.engine.serializeSnapshot() });
        }
      } else if (msgType === 'evolve') {
        const nextId = typeof msg.classId === 'string' ? msg.classId : '';
        if (room.engine.evolvePlayerTank(tank.id, nextId, false)) {
          sendJson(ws, { type: 'snapshot', snapshot: room.engine.serializeSnapshot() });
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

      const beforeIds = new Set(room.engine.tanks.map((t) => t.id));
      room.engine.update(1 / 30);

      // Notify players whose tank died during this tick
      for (const client of room.clients.values()) {
        if (client.tankId && beforeIds.has(client.tankId)) {
          const alive = room.engine.tanks.find((t) => t.id === client.tankId);
          if (!alive) {
            client.tankId = null;
            sendJson(client.ws, {
              type: 'player_died',
              summary: {
                killerName: 'Arena Rival',
                score: 0,
                level: 1,
                kills: 0,
                survivalSec: 0,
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
