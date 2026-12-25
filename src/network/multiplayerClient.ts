import type {
  AbilityType,
  AreaEffect,
  ArenaConfig,
  ChatMessage,
  CustomShapeConfig,
  DecoyEntity,
  DelayedChargeEntity,
  GamePackContentToggles,
  GravityWellEntity,
  LobbyPlayerInfo,
  LobbySettings,
  MineEntity,
  RepairDroneEntity,
  ServerListing,
  ShapeKind,
  ShapeTypeConfig,
  ShapeTypeId,
  ShapeTypeVisualEffect,
  StatKey,
  TankClassConfig,
  TeamColorId,
  TeamZone,
} from '../types/game.ts';

export interface NetworkSnapshot {
  simTime: number;
  tanks: Array<{
    id: string;
    name: string;
    teamId: string;
    teamColor: TeamColorId;
    classId: string;
    customConfig?: TankClassConfig;
    x: number;
    y: number;
    vx: number;
    vy: number;
    angle: number;
    radius: number;
    hp: number;
    maxHp: number;
    xp: number;
    level: number;
    score: number;
    kills: number;
    upgradePoints: number;
    stats: Record<StatKey, number>;
    opacity: number;
    hitFlash: number;
    invincibleTimer: number;
    healFlash?: number;
    poisonTimer?: number;
    freezeTimer?: number;
    glitchTimer?: number;
    shieldHp?: number;
    maxShieldHp?: number;
    shieldFlash?: number;
    shardAngle?: number;
    interceptorAngle?: number;
    interceptorCooldowns?: number[];
    autoTurretAngles?: number[];
    activeAuraRadius?: number;
    activeAuraColor?: string;
  }>;
  shapes: Array<{
    id: string;
    kind: ShapeKind;
    customShapeId?: string;
    x: number;
    y: number;
    angle: number;
    radius: number;
    hp: number;
    maxHp: number;
    color: string;
    outlineColor?: string;
    outlineWidth?: number;
    opacity?: number;
    sides: number;
    isSuperRare?: boolean;
    rarityOneIn?: number;
    shapeTypeId?: ShapeTypeId;
    shapeTypeName?: string;
    shapeTypeEffect?: ShapeTypeVisualEffect;
    hitFlash: number;
    poisonTimer?: number;
    freezeTimer?: number;
    glitchTimer?: number;
    level?: number;
  }>;
  bosses: Array<{
    id: string;
    type: 'guardian' | 'summoner' | 'destroyer_boss' | 'overlord_king' | 'fortress' | 'colossus';
    name: string;
    x: number;
    y: number;
    angle: number;
    radius: number;
    hp: number;
    maxHp: number;
    color: string;
    telegraphTimer: number;
    hitFlash: number;
    poisonTimer?: number;
    freezeTimer?: number;
    glitchTimer?: number;
    turretAngles: number[];
  }>;
  projectiles: Array<{
    id: string;
    ownerId: string;
    teamColor: TeamColorId;
    type: 'bullet' | 'rocket' | 'drone' | 'trap' | 'minion' | 'swarm' | 'missile';
    shape?: 'circle' | 'square' | 'triangle' | 'pentagon' | 'star' | 'diamond';
    color?: string;
    outlineColor?: string;
    isHealing?: boolean;
    fxFlags?: number;
    opacity?: number;
    x: number;
    y: number;
    angle: number;
    radius: number;
  }>;
  areaEffects?: AreaEffect[];
  mines?: MineEntity[];
  decoys?: DecoyEntity[];
  repairDrones?: RepairDroneEntity[];
  gravityWells?: GravityWellEntity[];
  delayedCharges?: DelayedChargeEntity[];
  teamZones?: TeamZone[];
  teamKills?: Record<string, number>;
  killFeed: Array<{
    id: string;
    killerName: string;
    victimName: string;
    weaponName: string;
    timestamp: number;
  }>;
  levelLimitState?: {
    configuredLevelLimit: number;
    effectiveLevelLimit: number;
    autoExpanded: boolean;
    highestRequiredCustomLevel: number;
    infiniteLevels?: boolean;
  };
}

export interface HostInfo {
  port: number;
  host?: string;
  publicUrl?: string | null;
  wsUrl?: string | null;
  lanAddresses: string[];
  wsPath: string;
  mode: string;
  noCheatsDefault?: boolean;
  defaultGameMode?: string;
  defaultLevelLimit?: number;
  maxPlayersDefault?: number;
  enableCustomTanksDefault?: boolean;
  enableBotsDefault?: boolean;
}

export interface LobbyStatePayload {
  roomId: string;
  status: 'waiting' | 'playing';
  locked: boolean;
  ownerId: string;
  settings: LobbySettings;
  players: LobbyPlayerInfo[];
  bannedPlayers?: Array<{ id: string; name: string }>;
  chat: ChatMessage[];
}

export interface MultiplayerEvents {
  onConnect?: (clientId: string) => void;
  onDisconnect?: () => void;
  onPing?: (pingMs: number) => void;
  onLobbyState?: (lobby: LobbyStatePayload) => void;
  onGameStarted?: (payload: {
    roomId: string;
    arenaConfig: ArenaConfig;
    myTankId: string;
    isAdmin?: boolean;
    isOwner?: boolean;
    activePackTanks?: TankClassConfig[];
    activePackShapes?: CustomShapeConfig[];
    activePackTypes?: ShapeTypeConfig[];
    activeDeletedShapeIds?: string[];
    activeContentEnabled?: GamePackContentToggles;
  }) => void;
  onGameEnded?: () => void;
  onSnapshot?: (snapshot: NetworkSnapshot) => void;
  onPlayerDied?: (summary: { killerName: string; killerType?: 'bot' | 'player' | 'boss' | 'hazard' | 'shape'; score: number; level: number; xp?: number; kills: number; survivalSec: number }) => void;
  onChat?: (msg: ChatMessage) => void;
  onMissingPack?: (packs: Array<{ id: string; name: string; version: number; reason: string }>) => void;
  onError?: (message: string) => void;
  onKicked?: (message: string) => void;
}

export function resolveWsUrl(customServerAddress?: string): string {
  if (customServerAddress && customServerAddress.trim()) {
    const trimmed = customServerAddress.trim();
    if (trimmed.startsWith('ws://') || trimmed.startsWith('wss://')) {
      return trimmed.endsWith('/ws') ? trimmed : `${trimmed.replace(/\/$/, '')}/ws`;
    }
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const wsProto = trimmed.startsWith('https://') ? 'wss://' : 'ws://';
      return `${wsProto}${trimmed.replace(/^https?:\/\//, '').replace(/\/$/, '')}/ws`;
    }
    const proto = typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'wss://' : 'ws://';
    return `${proto}${trimmed.replace(/\/$/, '')}/ws`;
  }
  if (typeof window === 'undefined') return 'ws://localhost:3000/ws';
  const proto = window.location.protocol === 'https:' ? 'wss://' : 'ws://';
  return `${proto}${window.location.host}/ws`;
}

export async function fetchServerList(customAddress?: string): Promise<ServerListing[]> {
  let url = '/api/servers';
  if (customAddress && customAddress.trim()) {
    const clean = customAddress.trim().replace(/^ws(s?):\/\//, 'http$1://').replace(/\/ws$/, '').replace(/\/$/, '');
    url = clean.startsWith('http') ? `${clean}/api/servers` : `http://${clean}/api/servers`;
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error('Failed to fetch server list');
  const data = (await res.json()) as { servers?: ServerListing[] };
  return data.servers ?? [];
}

export async function fetchHostInfo(): Promise<HostInfo> {
  const res = await fetch('/api/host-info');
  if (!res.ok) throw new Error('Failed to load host info');
  return (await res.json()) as HostInfo;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private events: MultiplayerEvents;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private currentUrl = '';
  private manualClose = false;
  public clientId = '';
  public pingMs = 0;

  constructor(events: MultiplayerEvents = {}) {
    this.events = events;
  }

  public setEvents(events: MultiplayerEvents): void {
    this.events = events;
  }

  public isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  public connect(customAddress?: string): Promise<void> {
    const url = resolveWsUrl(customAddress);
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.currentUrl === url) {
      return Promise.resolve();
    }
    this.disconnect();
    this.manualClose = false;
    this.currentUrl = url;

    return new Promise((resolve, reject) => {
      try {
        const ws = new WebSocket(url);
        this.ws = ws;
        let settled = false;

        ws.onopen = () => {
          this.startPingLoop();
        };

        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
            const t = msg.type;
            if (t === 'welcome') {
              this.clientId = String(msg.clientId || '');
              this.events.onConnect?.(this.clientId);
              if (!settled) {
                settled = true;
                resolve();
              }
            } else if (t === 'pong') {
              const sent = Number(msg.ts);
              if (Number.isFinite(sent)) {
                this.pingMs = Math.max(1, Math.round(performance.now() - sent));
                this.events.onPing?.(this.pingMs);
              }
            } else if (t === 'lobby_state') {
              this.events.onLobbyState?.(msg as unknown as LobbyStatePayload);
            } else if (t === 'game_started') {
              this.events.onGameStarted?.(msg as unknown as {
                roomId: string;
                arenaConfig: ArenaConfig;
                myTankId: string;
                isAdmin?: boolean;
                isOwner?: boolean;
                activePackTanks?: TankClassConfig[];
                activePackShapes?: CustomShapeConfig[];
                activePackTypes?: ShapeTypeConfig[];
                activeDeletedShapeIds?: string[];
                activeContentEnabled?: GamePackContentToggles;
              });
            } else if (t === 'missing_pack') {
              this.events.onMissingPack?.(
                Array.isArray(msg.packs)
                  ? (msg.packs as Array<{ id: string; name: string; version: number; reason: string }>)
                  : [],
              );
            } else if (t === 'game_ended') {
              this.events.onGameEnded?.();
            } else if (t === 'snapshot') {
              this.events.onSnapshot?.(msg.snapshot as NetworkSnapshot);
            } else if (t === 'player_died') {
              this.events.onPlayerDied?.(msg.summary as { killerName: string; killerType?: 'bot' | 'player' | 'boss' | 'hazard' | 'shape'; score: number; level: number; xp?: number; kills: number; survivalSec: number });
            } else if (t === 'chat_message') {
              this.events.onChat?.(msg.message as ChatMessage);
            } else if (t === 'kicked') {
              this.events.onKicked?.(String(msg.message || 'Kicked from lobby'));
            } else if (t === 'error') {
              this.events.onError?.(String(msg.message || 'Server error'));
            }
          } catch {
            // ignore malformed frame
          }
        };

        ws.onerror = () => {
          if (!settled) {
            settled = true;
            reject(new Error('WebSocket connection failed'));
          }
        };

        ws.onclose = () => {
          this.stopPingLoop();
          this.events.onDisconnect?.();
          if (!this.manualClose && this.currentUrl) {
            this.reconnectTimer = window.setTimeout(() => {
              if (!this.manualClose) this.connect(customAddress).catch(() => {});
            }, 2500);
          }
        };
      } catch (err) {
        reject(err);
      }
    });
  }

  public disconnect(): void {
    this.manualClose = true;
    this.stopPingLoop();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.send({ type: 'ping', ts: performance.now() });
    this.pingTimer = window.setInterval(() => {
      this.send({ type: 'ping', ts: performance.now() });
    }, 2500);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  public send(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public createLobby(
    playerName: string,
    settings: LobbySettings,
    tankId: string,
    customConfig?: TankClassConfig,
  ): void {
    this.send({ type: 'create_lobby', playerName, settings, tankId, customConfig });
  }

  public joinLobby(
    roomId: string,
    playerName: string,
    teamColor: TeamColorId,
    tankId: string,
    password?: string,
    customConfig?: TankClassConfig,
    clientPackVersions?: Record<string, number>,
  ): void {
    this.send({ type: 'join_lobby', roomId, playerName, teamColor, tankId, password, customConfig, clientPackVersions });
  }

  public leaveLobby(): void {
    this.send({ type: 'leave_lobby' });
  }

  public startGame(): void {
    this.send({ type: 'start_game' });
  }

  public endGame(): void {
    this.send({ type: 'end_game' });
  }

  public kickPlayer(targetId: string): void {
    this.send({ type: 'kick_player', targetId });
  }

  public banPlayer(targetId: string): void {
    this.send({ type: 'ban_player', targetId });
  }

  public unbanPlayer(banId: string): void {
    this.send({ type: 'unban_player', banId });
  }

  public setAdmin(targetId: string, isAdmin: boolean): void {
    this.send({ type: 'set_admin', targetId, isAdmin });
  }

  public adminAction(payload: Record<string, unknown>): void {
    this.send({ type: 'admin_action', ...payload });
  }

  public triggerAbility(abilityId?: string): void {
    this.send({ type: 'trigger_ability', abilityId });
  }

  public lockLobby(locked: boolean): void {
    this.send({ type: 'lock_lobby', locked });
  }

  public transferOwner(targetId: string): void {
    this.send({ type: 'transfer_owner', targetId });
  }

  public updateLobbySettings(settings: LobbySettings): void {
    this.send({ type: 'update_settings', settings });
  }

  public sendChat(text: string, channel: 'all' | 'team' = 'all'): void {
    this.send({ type: 'chat', text, channel });
  }

  public sendInput(input: {
    moveX: number;
    moveY: number;
    aimX: number;
    aimY: number;
    firing: boolean;
    altFiring: boolean;
    autoFire: boolean;
    autoSpin: boolean;
  }): void {
    this.send({ type: 'input', ...input });
  }

  public sendUpgradeStat(stat: StatKey): void {
    this.send({ type: 'upgrade_stat', stat });
  }

  public sendEvolve(classId: string): void {
    this.send({ type: 'evolve', classId });
  }

  public sendRespawn(tankId?: string): void {
    this.send({ type: 'respawn', tankId });
  }

  public setSandboxBots(botCount: number): void {
    this.send({ type: 'set_sandbox_bots', botCount });
  }

  public setLevelLimit(
    configuredLevelLimit: number,
    options?: { levelCapEnabled?: boolean; instantMaxLevel?: boolean; infiniteLevels?: boolean },
  ): void {
    this.send({
      type: 'set_level_limit',
      configuredLevelLimit,
      ...options,
    });
  }

  public updateLobbyPack(
    tanks: TankClassConfig[],
    packId: string | null,
    packName: string | null,
    options?: {
      shapes?: CustomShapeConfig[];
      types?: ShapeTypeConfig[];
      deletedStockShapeIds?: string[];
      deletedStockTankIds?: string[];
      contentEnabled?: GamePackContentToggles;
    },
  ): void {
    this.send({
      type: 'update_lobby_pack',
      tanks,
      packId,
      packName,
      shapes: options?.shapes,
      types: options?.types,
      deletedStockShapeIds: options?.deletedStockShapeIds,
      deletedStockTankIds: options?.deletedStockTankIds,
      contentEnabled: options?.contentEnabled,
    });
  }

  public triggerSandboxAbility(abilityType: AbilityType): void {
    this.send({ type: 'admin_action', action: 'trigger_ability', abilityType });
  }
}
