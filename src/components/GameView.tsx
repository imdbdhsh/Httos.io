import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Ban,
  Crosshair,
  Eye,
  FastForward,
  GitBranch,
  Heart,
  Maximize2,
  MessageSquare,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Settings,
  Shield,
  Sliders,
  Sparkles,
  UserX,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine.ts';
import { ALL_BOSS_TYPES, BOSS_SPECS } from '../game/bosses.ts';
import {
  ALL_SHAPE_KINDS,
  DEFAULT_BOT_COUNTS,
  DEFAULT_CONFIGURED_LEVEL_LIMIT,
  DEFAULT_MOBILE_LAYOUT,
  HARD_MAX_PLAYER_LEVEL,
  LEVEL_LIMIT_PRESETS,
  MAP_THEMES,
  SHAPE_PRESET_LABELS,
  SHAPE_SPECS,
  TEAM_COLORS,
  getActiveStatDefinitions,
  getStatCapForTank,
} from '../game/constants.ts';
import { GameEngine } from '../game/engine.ts';
import { computeEffectiveLevelLimit } from '../game/packs.ts';
import { getAvailableEvolutions, setTankLevelDirectly, upgradeTankStat, xpRequiredForLevel } from '../game/progression.ts';
import { drawTankPreview, renderGameWorld } from '../game/renderer.ts';
import { ALL_TANK_LIST, TANK_CLASSES, getTankClass } from '../game/tanks.ts';
import type { MultiplayerClient, NetworkSnapshot } from '../network/multiplayerClient.ts';
import type {
  AbilityType,
  ArenaConfig,
  BossType,
  ChatMessage,
  GameMode,
  KillFeedItem,
  LeaderboardEntry,
  LobbyPlayerInfo,
  MapTheme,
  PlayerSaveData,
  ShapeKind,
  ShapeSpawnPreset,
  StatKey,
  TankClassConfig,
  TankEntity,
  TeamColorId,
} from '../types/game.ts';
import { MobileControls } from './MobileControls.tsx';
import { SettingsModal } from './SettingsModal.tsx';
import { TankUpgradeTree } from './TankUpgradeTree.tsx';

interface GameViewProps {
  mode: GameMode;
  online: boolean;
  onlineIsOwner?: boolean;
  onlineIsAdmin?: boolean;
  onlineIsOfficial?: boolean;
  onlineLobbyPlayers?: LobbyPlayerInfo[];
  onlineBannedPlayers?: Array<{ id: string; name: string }>;
  mpClient: MultiplayerClient | null;
  onlineArenaConfig: ArenaConfig | null;
  onlineMyTankId: string | null;
  onlineChat: ChatMessage[];
  save: PlayerSaveData;
  startingTankId?: string;
  testTankConfig?: TankClassConfig;
  onUpdateSave: (updater: (prev: PlayerSaveData) => PlayerSaveData) => void;
  onExitToMenu: () => void;
  onReturnToEditor?: () => void;
  onRecordMatch: (result: { score: number; level: number; xp?: number; kills: number; durationSec: number; tankName: string; mode: GameMode; online: boolean }) => void;
}

interface HudActiveAbility {
  id: string;
  type: AbilityType;
  label: string;
  color: string;
  cooldown: number;
  cooldownLeft: number;
}

interface HudSnapshot {
  hp: number;
  maxHp: number;
  xp: number;
  xpCurrentLevel: number;
  xpNextLevel: number;
  level: number;
  score: number;
  kills: number;
  classId: string;
  className: string;
  isHealer: boolean;
  startingTreeRootId?: string;
  activeAbilities: HudActiveAbility[];
  upgradePoints: number;
  stats: TankEntity['stats'];
  activeStatDefs: Array<{ key: StatKey; index: number; label: string; shortLabel: string; color: string; cap: number }>;
  evolutions: TankClassConfig[];
  leaderboard: LeaderboardEntry[];
  teamScores: Array<{ color: string; score: number; count: number; kills: number }>;
  bosses: Array<{ id: string; name: string; hp: number; maxHp: number; color: string }>;
  killFeed: KillFeedItem[];
  fps: number;
  ping: number;
  autoFire: boolean;
  invincible: boolean;
  infiniteHp: boolean;
  infiniteAmmo: boolean;
  gameSpeed: number;
  botCount: number;
  configuredLevelLimit: number;
  effectiveLevelLimit: number;
  autoExpandedLevelLimit: boolean;
  highestRequiredCustomLevel: number;
  infiniteLevels: boolean;
  alive: boolean;
}

const ABILITY_SHORT_LABELS: Record<AbilityType, string> = {
  healing_aura: 'Heal Pulse',
  explosion: 'Blue Blast',
  poison: 'Poison',
  homing: 'Homing',
};

function resolveEffectiveMapTheme(ui: PlayerSaveData['ui']): MapTheme {
  if (ui.uiTheme === 'light' && (ui.mapTheme === 'dark' || ui.mapTheme === 'minimal')) {
    return 'classic';
  }
  return ui.mapTheme;
}

export const GameView: React.FC<GameViewProps> = ({
  mode,
  online,
  onlineIsOwner = false,
  onlineIsAdmin = false,
  onlineIsOfficial = false,
  onlineLobbyPlayers = [],
  onlineBannedPlayers = [],
  mpClient,
  onlineArenaConfig,
  onlineMyTankId,
  onlineChat,
  save,
  startingTankId,
  testTankConfig,
  onUpdateSave,
  onExitToMenu,
  onReturnToEditor,
  onRecordMatch,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);

  const saveRef = useRef(save);
  saveRef.current = save;

  const [gameState, setGameState] = useState<'playing' | 'paused' | 'gameover'>('playing');
  const gameStateRef = useRef<'playing' | 'paused' | 'gameover'>('playing');
  const [spectating, setSpectating] = useState(false);
  const spectatingRef = useRef(false);

  const [deathSummary, setDeathSummary] = useState<{
    killerName: string;
    killerType?: 'bot' | 'player' | 'boss' | 'hazard' | 'shape';
    score: number;
    level: number;
    kills: number;
    survivalSec: number;
  } | null>(null);

  const [sandboxOpen, setSandboxOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsOpenRef = useRef(false);
  settingsOpenRef.current = settingsOpen;
  const [upgradeTreeOpen, setUpgradeTreeOpen] = useState(false);
  const upgradeTreeOpenRef = useRef(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatChannel, setChatChannel] = useState<'all' | 'team'>('all');
  const [localSandboxChat, setLocalSandboxChat] = useState<ChatMessage[]>([]);
  const chatAvailable = online || mode === 'sandbox';
  const isTeamMode = mode === 'two_teams' || mode === 'four_teams';
  const visibleChatMessages = online ? onlineChat : localSandboxChat;
  const [scoreboardExpanded, setScoreboardExpanded] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  const [isOwnerLive, setIsOwnerLive] = useState(onlineIsOwner);
  const [isAdminLive, setIsAdminLive] = useState(onlineIsOwner || onlineIsAdmin);
  const [lobbyPlayersLive, setLobbyPlayersLive] = useState<LobbyPlayerInfo[]>(onlineLobbyPlayers);
  const [bannedPlayersLive, setBannedPlayersLive] = useState<Array<{ id: string; name: string }>>(onlineBannedPlayers);

  useEffect(() => {
    setIsOwnerLive(onlineIsOwner);
    setIsAdminLive(onlineIsOwner || onlineIsAdmin);
  }, [onlineIsOwner, onlineIsAdmin]);
  useEffect(() => {
    setLobbyPlayersLive(onlineLobbyPlayers);
  }, [onlineLobbyPlayers]);
  useEffect(() => {
    setBannedPlayersLive(onlineBannedPlayers);
  }, [onlineBannedPlayers]);

  const noCheatsActive = Boolean(online && onlineArenaConfig?.noCheats);
  const canOpenAdminOrSandbox =
    mode === 'sandbox' || (online && !onlineIsOfficial && !noCheatsActive && (isOwnerLive || isAdminLive));
  const isOnlineAdminDrawer = online && !onlineIsOfficial && !noCheatsActive && (isOwnerLive || isAdminLive);

  const engineRef = useRef<GameEngine | null>(null);
  const playerIdRef = useRef<string | null>(online ? onlineMyTankId : null);
  const prevEvoCountRef = useRef(0);
  const currentFpsRef = useRef(60);
  const onRecordMatchRef = useRef(onRecordMatch);
  onRecordMatchRef.current = onRecordMatch;
  const onUpdateSaveRef = useRef(onUpdateSave);
  onUpdateSaveRef.current = onUpdateSave;

  useEffect(() => {
    if (online && onlineMyTankId) {
      playerIdRef.current = onlineMyTankId;
    }
  }, [online, onlineMyTankId]);

  const netSnapshotRef = useRef<NetworkSnapshot | null>(null);
  const interpTanksRef = useRef<Map<string, TankEntity>>(new Map());
  const keysPressedRef = useRef<Set<string>>(new Set());
  const pointerClientRef = useRef<{ x: number; y: number; active: boolean }>({ x: 0, y: 0, active: false });
  const mouseDownRef = useRef(false);
  const altDownRef = useRef(false);
  const mobileMoveRef = useRef({ x: 0, y: 0 });
  const mobileAimRef = useRef({ x: 0, y: 0, firing: false, active: false });
  const autoFireRef = useRef(false);
  const autoSpinRef = useRef(false);
  const sandboxCheatsRef = useRef({ godMode: false, infiniteHp: false, infiniteAmmo: false });

  const [hud, setHud] = useState<HudSnapshot>({
    hp: 50,
    maxHp: 50,
    xp: 0,
    xpCurrentLevel: 0,
    xpNextLevel: 37,
    level: 1,
    score: 0,
    kills: 0,
    classId: 'tank',
    className: 'Tank',
    isHealer: false,
    startingTreeRootId: startingTankId,
    activeAbilities: [],
    upgradePoints: 0,
    stats: {
      healthRegen: 0,
      maxHealth: 0,
      bodyDamage: 0,
      bulletSpeed: 0,
      bulletPenetration: 0,
      bulletDamage: 0,
      reload: 0,
      movementSpeed: 0,
      healingPower: 0,
    },
    activeStatDefs: getActiveStatDefinitions(TANK_CLASSES.tank).map((d) => ({
      ...d,
      cap: getStatCapForTank(TANK_CLASSES.tank, d.key),
    })),
    evolutions: [],
    leaderboard: [],
    teamScores: [],
    bosses: [],
    killFeed: [],
    fps: 60,
    ping: 0,
    autoFire: false,
    invincible: false,
    infiniteHp: false,
    infiniteAmmo: false,
    gameSpeed: 1,
    botCount: mode === 'sandbox' ? save.sandboxBotCount : 0,
    configuredLevelLimit:
      onlineArenaConfig?.configuredLevelLimit ??
      (mode === 'sandbox' ? save.sandboxConfiguredLevelLimit ?? DEFAULT_CONFIGURED_LEVEL_LIMIT : DEFAULT_CONFIGURED_LEVEL_LIMIT),
    effectiveLevelLimit:
      onlineArenaConfig?.effectiveLevelLimit ??
      (mode === 'sandbox' ? save.sandboxConfiguredLevelLimit ?? DEFAULT_CONFIGURED_LEVEL_LIMIT : DEFAULT_CONFIGURED_LEVEL_LIMIT),
    autoExpandedLevelLimit: Boolean(onlineArenaConfig?.autoExpandedLevelLimit),
    highestRequiredCustomLevel: onlineArenaConfig?.highestRequiredCustomLevel ?? 0,
    infiniteLevels: Boolean(
      onlineArenaConfig?.infiniteLevels ?? (mode === 'sandbox' && save.sandboxInfiniteLevels),
    ),
    alive: true,
  });

  const syncHudFromEngine = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const p = engine.tanks.find((t) => t.id === playerIdRef.current);
    const cls = p ? getTankClass(p.classId, engine.customTanks, p.customConfig) : TANK_CLASSES.tank;
    const lv = p?.level ?? 1;
    const evos = p && !p.customConfig ? getAvailableEvolutions(p, engine.customTanks) : [];

    if (evos.length > 0 && prevEvoCountRef.current === 0 && p && p.hp > 0) {
      setBannerMsg('Tank Upgrade Ready!');
      window.setTimeout(() => setBannerMsg(null), 2600);
    }
    prevEvoCountRef.current = evos.length;

    const activeAbilities: HudActiveAbility[] = (cls.abilities ?? [])
      .filter((a) => a.enabled && a.activation === 'active')
      .map((a) => ({
        id: a.id,
        type: a.type,
        label: ABILITY_SHORT_LABELS[a.type] ?? a.type,
        color: a.color || (a.type === 'explosion' ? '#3b82f6' : a.type === 'healing_aura' ? '#22c55e' : a.type === 'poison' ? '#84cc16' : '#a855f7'),
        cooldown: a.cooldown,
        cooldownLeft: Math.max(0, p?.abilityCooldowns?.[a.id] ?? 0),
      }));

    const netLimits = online ? netSnapshotRef.current?.levelLimitState : undefined;
    const configuredCap = netLimits?.configuredLevelLimit ?? engine.configuredLevelLimit;
    const effectiveCap = netLimits?.effectiveLevelLimit ?? engine.effectiveLevelLimit;
    const autoExpandedCap = netLimits?.autoExpanded ?? engine.autoExpandedLevelLimit;
    const highestCustomReq = netLimits?.highestRequiredCustomLevel ?? engine.highestRequiredCustomLevel;
    const infiniteLevelsActive = Boolean(
      !engine.config.noCheats && (netLimits?.infiniteLevels ?? engine.config.infiniteLevels),
    );

    setHud({
      hp: Math.round(p?.hp ?? 0),
      maxHp: Math.round(p?.maxHp ?? 50),
      xp: Math.round(p?.xp ?? 0),
      xpCurrentLevel: xpRequiredForLevel(lv),
      xpNextLevel: xpRequiredForLevel(infiniteLevelsActive ? lv + 1 : Math.min(effectiveCap, lv + 1)),
      level: lv,
      score: Math.round(p?.score ?? 0),
      kills: p?.kills ?? 0,
      classId: cls.id,
      className: cls.name,
      isHealer: Boolean(cls.isHealer),
      startingTreeRootId: p?.startingTreeRootId,
      activeAbilities,
      upgradePoints: p?.upgradePoints ?? 0,
      stats: p
        ? { ...p.stats }
        : {
            healthRegen: 0,
            maxHealth: 0,
            bodyDamage: 0,
            bulletSpeed: 0,
            bulletPenetration: 0,
            bulletDamage: 0,
            reload: 0,
            movementSpeed: 0,
            healingPower: 0,
          },
      activeStatDefs: getActiveStatDefinitions(cls).map((d) => ({
        ...d,
        cap: getStatCapForTank(cls, d.key),
      })),
      evolutions: evos,
      leaderboard: engine.getLeaderboard(8),
      teamScores: (() => {
        const base = engine.getTeamScores();
        const netKills = online ? netSnapshotRef.current?.teamKills : undefined;
        if (!netKills) return base;
        const merged = base.map((ts) => ({
          ...ts,
          kills: Math.max(ts.kills, Number(netKills[ts.color] ?? 0)),
        }));
        for (const [color, k] of Object.entries(netKills)) {
          if (!merged.some((m) => m.color === color) && Number(k) > 0) {
            merged.push({ color: color as TeamColorId, score: 0, count: 0, kills: Number(k) });
          }
        }
        return merged;
      })(),
      bosses: engine.bosses.map((b) => ({ id: b.id, name: b.name, hp: b.hp, maxHp: b.maxHp, color: b.color })),
      killFeed: engine.killFeed.slice(0, 4),
      fps: currentFpsRef.current,
      ping: mpClient?.pingMs ?? 0,
      autoFire: autoFireRef.current,
      invincible: Boolean(p?.godMode || (p?.invincibleTimer ?? 0) > 10),
      infiniteHp: Boolean(p?.infiniteHp),
      infiniteAmmo: Boolean(p?.infiniteAmmo),
      gameSpeed: engine.gameSpeed,
      botCount: engine.tanks.filter((t) => t.isBot).length,
      configuredLevelLimit: configuredCap,
      effectiveLevelLimit: effectiveCap,
      autoExpandedLevelLimit: autoExpandedCap,
      highestRequiredCustomLevel: highestCustomReq,
      infiniteLevels: infiniteLevelsActive,
      alive: Boolean(p && p.hp > 0),
    });
  }, [mpClient, online]);

  // Sync body[data-state]
  useEffect(() => {
    document.body.dataset.state = gameState;
    gameStateRef.current = gameState;
  }, [gameState]);

  useEffect(() => {
    spectatingRef.current = spectating;
  }, [spectating]);

  useEffect(() => {
    upgradeTreeOpenRef.current = upgradeTreeOpen;
  }, [upgradeTreeOpen]);

  useEffect(() => {
    const updateTouch = () => {
      const touch =
        typeof window !== 'undefined' &&
        ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 768);
      setIsTouchDevice(touch || save.controls.forceMobileControls);
    };
    updateTouch();
    window.addEventListener('resize', updateTouch);
    return () => window.removeEventListener('resize', updateTouch);
  }, [save.controls.forceMobileControls]);

  // Keep engine shape preset & rare multiplier synced when changed mid-match
  useEffect(() => {
    if (!online && engineRef.current) {
      engineRef.current.config.shapePreset = save.ui.shapePreset;
      engineRef.current.config.rareShapeMultiplier = save.ui.rareShapeMultiplier;
      engineRef.current.config.mapTheme = resolveEffectiveMapTheme(save.ui);
    }
  }, [online, save.ui.shapePreset, save.ui.rareShapeMultiplier, save.ui.mapTheme, save.ui.uiTheme]);

  // Listen to multiplayer snapshots if online
  useEffect(() => {
    if (!online || !mpClient) return;
    mpClient.setEvents({
      onSnapshot: (snap) => {
        netSnapshotRef.current = snap;
      },
      onLobbyState: (lobbyState) => {
        setLobbyPlayersLive(lobbyState.players);
        setBannedPlayersLive(lobbyState.bannedPlayers ?? []);
        const ownerBool = lobbyState.ownerId === mpClient.clientId;
        const me = lobbyState.players.find((p) => p.id === mpClient.clientId);
        setIsOwnerLive(ownerBool);
        setIsAdminLive(ownerBool || Boolean(me?.isAdmin));
      },
      onGameStarted: ({
        myTankId,
        isAdmin,
        isOwner,
        activePackTanks,
        activePackShapes,
        activePackTypes,
        activeDeletedShapeIds,
        activeContentEnabled,
      }) => {
        playerIdRef.current = myTankId;
        if (typeof isOwner === 'boolean') setIsOwnerLive(isOwner);
        if (typeof isAdmin === 'boolean') setIsAdminLive(isAdmin);
        if (engineRef.current && (activePackTanks || activePackShapes || activePackTypes)) {
          engineRef.current.setActiveGamePackContent({
            tanks: activePackTanks,
            shapes: activePackShapes,
            types: activePackTypes,
            deletedStockShapeIds: activeDeletedShapeIds,
            contentEnabled: activeContentEnabled,
          });
        }
        setDeathSummary(null);
        setSpectating(false);
        setGameState('playing');
      },
      onPlayerDied: (summary) => {
        setDeathSummary(summary);
        setGameState('gameover');
        onRecordMatchRef.current({
          score: summary.score,
          level: summary.level,
          xp: (summary as { xp?: number }).xp ?? 0,
          kills: summary.kills,
          durationSec: summary.survivalSec,
          tankName: getTankClass(
            engineRef.current?.tanks.find((t) => t.id === playerIdRef.current)?.classId ?? startingTankId ?? 'tank',
            saveRef.current.customTanks,
            testTankConfig,
          ).name,
          mode,
          online: true,
        });
      },
      onKicked: () => {
        onExitToMenu();
      },
      onPing: () => {},
      onGameEnded: () => {
        onExitToMenu();
      },
    });
  }, [online, mpClient, onExitToMenu]);

  // Main Simulation & Render Loop (mounted once per session)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const savedSandboxBots = Math.max(0, Math.min(25, saveRef.current.sandboxBotCount ?? 0));
    const allowOfflineCustom = mode === 'sandbox' || mode === 'test_arena';
    const activePack =
      saveRef.current.packs.find((pk) => pk.id === saveRef.current.activePackId) ??
      saveRef.current.packs[0] ??
      null;
    const offlineCustomPool = allowOfflineCustom
      ? [
          ...(activePack ? activePack.tanks : saveRef.current.customTanks),
          ...(testTankConfig ? [testTankConfig] : []),
        ]
      : [];
    const offlineConfiguredLimit =
      mode === 'sandbox'
        ? (saveRef.current.sandboxConfiguredLevelLimit ?? DEFAULT_CONFIGURED_LEVEL_LIMIT)
        : DEFAULT_CONFIGURED_LEVEL_LIMIT;
    const offlineCapDisabled = mode === 'sandbox' && saveRef.current.sandboxLevelCapEnabled === false;
    const offlineLimitCalc = computeEffectiveLevelLimit(
      offlineCapDisabled ? HARD_MAX_PLAYER_LEVEL : offlineConfiguredLimit,
      offlineCustomPool,
    );

    const arenaConfig: ArenaConfig = online && onlineArenaConfig
      ? onlineArenaConfig
      : {
          mode,
          width: mode === 'test_arena' ? 1800 : mode === 'sandbox' ? 5200 : 6400,
          height: mode === 'test_arena' ? 1800 : mode === 'sandbox' ? 5200 : 6400,
          xpMultiplier: mode === 'sandbox' ? 2.5 : 1.25,
          shapeDensity: mode === 'sandbox' ? 1.1 : 1.15,
          shapePreset: saveRef.current.ui.shapePreset ?? 'standard',
          rareShapeMultiplier: saveRef.current.ui.rareShapeMultiplier ?? 1,
          botCount: mode === 'test_arena' ? 0 : mode === 'sandbox' ? savedSandboxBots : DEFAULT_BOT_COUNTS.offline,
          botDifficulty: 'normal',
          bossEnabled: mode !== 'test_arena' && mode !== 'sandbox',
          friendlyFire: false,
          allowCustomTanks: allowOfflineCustom,
          teamColors: ['red', 'blue', 'green', 'purple', 'yellow', 'orange', 'cyan', 'pink', 'white', 'black'],
          obstaclesEnabled: mode === 'four_teams',
          mapTheme: resolveEffectiveMapTheme(saveRef.current.ui),
          levelCap: offlineLimitCalc.effectiveLevelLimit,
          configuredLevelLimit: offlineConfiguredLimit,
          effectiveLevelLimit: offlineLimitCalc.effectiveLevelLimit,
          autoExpandedLevelLimit: offlineCapDisabled ? false : offlineLimitCalc.autoExpanded,
          highestRequiredCustomLevel: offlineLimitCalc.highestRequiredCustomLevel,
          levelCapEnabled: !offlineCapDisabled,
          instantMaxLevel: mode === 'sandbox' && Boolean(saveRef.current.sandboxInstantMax),
          infiniteLevels: mode === 'sandbox' && Boolean(saveRef.current.sandboxInfiniteLevels),
          activePackId: allowOfflineCustom ? (activePack?.id ?? null) : null,
          activePackName: allowOfflineCustom ? (activePack?.name ?? null) : null,
        };

    const engine = new GameEngine(
      arenaConfig,
      {
        onBossEvent: (type, bossName) => {
          setBannerMsg(type === 'spawn' ? `Boss Inbound: ${bossName}` : `Boss Defeated: ${bossName}`);
          setTimeout(() => setBannerMsg(null), 3500);
        },
        onPlayerDeath: (summary) => {
          setDeathSummary(summary);
          setGameState('gameover');
          onRecordMatchRef.current({
            score: summary.score,
            level: summary.level,
            xp: summary.xp,
            kills: summary.kills,
            durationSec: summary.survivalSec,
            tankName: getTankClass(
              engine.tanks.find((t) => t.id === playerIdRef.current)?.classId ?? startingTankId ?? 'tank',
              saveRef.current.customTanks,
              testTankConfig,
            ).name,
            mode,
            online: false,
          });
        },
      },
      false,
    );

    if (online && onlineArenaConfig) {
      const netCustomPool = onlineArenaConfig.allowCustomTanks && !onlineArenaConfig.noCheats
        ? (onlineArenaConfig.activePackTanks ?? [])
        : [];
      engine.setActiveGamePackContent({
        tanks: netCustomPool,
        shapes: onlineArenaConfig.activePackShapes ?? [],
        types: onlineArenaConfig.activePackTypes ?? [],
        deletedStockShapeIds: onlineArenaConfig.activeDeletedShapeIds ?? [],
        deletedStockTankIds: onlineArenaConfig.activeDeletedTankIds ?? [],
        contentEnabled: onlineArenaConfig.activeContentEnabled,
        packId: onlineArenaConfig.activePackId ?? null,
        packName: onlineArenaConfig.activePackName ?? null,
        configuredLevelLimit: onlineArenaConfig.configuredLevelLimit,
      });
    } else {
      const offlineShapes = activePack?.shapes ?? saveRef.current.customShapes ?? [];
      const offlineTypes = activePack?.types ?? saveRef.current.customShapeTypes ?? [];
      engine.setActiveGamePackContent({
        tanks: offlineCustomPool,
        shapes: offlineShapes,
        types: offlineTypes,
        deletedStockShapeIds: activePack?.deletedStockShapeIds ?? [],
        deletedStockTankIds: activePack?.deletedStockTankIds ?? [],
        contentEnabled: activePack?.contentEnabled,
        packId: allowOfflineCustom ? (activePack?.id ?? null) : null,
        packName: allowOfflineCustom ? (activePack?.name ?? null) : null,
        configuredLevelLimit: offlineConfiguredLimit,
      });
    }

    if (!online) {
      engine.initializeWorld(true);
      const isSandbox = mode === 'sandbox' || mode === 'test_arena';
      const startId = testTankConfig
        ? testTankConfig.id
        : startingTankId || 'tank';
      const startCustom = isSandbox
        ? (testTankConfig ?? saveRef.current.customTanks.find((t) => t.id === startId))
        : undefined;
      const carryOver =
        mode !== 'test_arena'
          ? {
              xp: Math.floor((saveRef.current.lastMatchXp ?? 0) * 0.2),
              level: Math.max(1, Math.floor((saveRef.current.lastMatchLevel ?? 1) * 0.2)),
            }
          : undefined;
      const player = engine.spawnPlayer(
        saveRef.current.playerName,
        startId,
        saveRef.current.selectedColor,
        startCustom,
        undefined,
        carryOver,
      );
      playerIdRef.current = player.id;
    }

    engineRef.current = engine;
    soundEngine.startMusic();
    syncHudFromEngine();

    const camera = {
      x: arenaConfig.width / 2,
      y: arenaConfig.height / 2,
      zoom: 1,
    };

    const updateCanvasSize = () => {
      const gfx = saveRef.current.graphics;
      if (gfx.customResolutionEnabled) {
        const cw = Math.max(320, Math.min(3840, Math.round(gfx.customResolutionWidth ?? 1280)));
        const ch = Math.max(200, Math.min(2160, Math.round(gfx.customResolutionHeight ?? 720)));
        canvas.width = cw;
        canvas.height = ch;
      } else {
        const q = gfx.renderQuality;
        const dpr = Math.min(window.devicePixelRatio || 1, 2) * q;
        canvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
        canvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
      }
    };
    updateCanvasSize();
    const ro = new ResizeObserver(updateCanvasSize);
    ro.observe(canvas);
    window.addEventListener('resize', updateCanvasSize);

    const screenToWorld = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left - rect.width / 2;
      const sy = clientY - rect.top - rect.height / 2;
      return {
        x: camera.x + sx / camera.zoom,
        y: camera.y + sy / camera.zoom,
      };
    };

    let rafId = 0;
    let lastTime = performance.now();
    let lastRenderTime = lastTime;
    let hudTimer = 0;
    let netInputTimer = 0;
    let fpsAccum = 0;
    let fpsFrames = 0;

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);

      const fpsLimit = saveRef.current.graphics.fpsLimit;
      if (fpsLimit > 0) {
        const minFrameMs = 1000 / fpsLimit;
        if (now - lastRenderTime < minFrameMs * 0.92) {
          return;
        }
      }
      lastRenderTime = now;

      const rawDt = Math.min((now - lastTime) / 1000, 0.08);
      lastTime = now;

      fpsAccum += rawDt;
      fpsFrames++;
      if (fpsAccum >= 0.5) {
        currentFpsRef.current = Math.round(fpsFrames / fpsAccum);
        fpsAccum = 0;
        fpsFrames = 0;
      }

      const ctrl = saveRef.current.controls;
      const keys = keysPressedRef.current;
      let mx = mobileMoveRef.current.x;
      let my = mobileMoveRef.current.y;
      if (keys.has(ctrl.moveUp) || keys.has('ArrowUp')) my -= 1;
      if (keys.has(ctrl.moveDown) || keys.has('ArrowDown')) my += 1;
      if (keys.has(ctrl.moveLeft) || keys.has('ArrowLeft')) mx -= 1;
      if (keys.has(ctrl.moveRight) || keys.has('ArrowRight')) mx += 1;

      const mag = Math.hypot(mx, my);
      if (mag > 1) {
        mx /= mag;
        my /= mag;
      }

      let activePlayer: TankEntity | undefined;

      if (!online) {
        if (gameStateRef.current === 'playing') {
          activePlayer = engine.tanks.find((t) => t.id === playerIdRef.current);
          if (activePlayer) {
            activePlayer.moveX = mx;
            activePlayer.moveY = my;
            activePlayer.autoFire = autoFireRef.current;
            activePlayer.autoSpin = autoSpinRef.current;
            activePlayer.altFiring = altDownRef.current;

            if (mobileAimRef.current.active) {
              activePlayer.aimWorldX = activePlayer.x + mobileAimRef.current.x * 260;
              activePlayer.aimWorldY = activePlayer.y + mobileAimRef.current.y * 260;
              activePlayer.firing = mobileAimRef.current.firing;
            } else {
              if (pointerClientRef.current.active) {
                const worldPt = screenToWorld(pointerClientRef.current.x, pointerClientRef.current.y);
                activePlayer.aimWorldX = worldPt.x;
                activePlayer.aimWorldY = worldPt.y;
              }
              activePlayer.firing = mouseDownRef.current;
            }
          }
          // Fixed-timestep physics update with accumulator + interpolation alpha
          engine.update(rawDt);
        }
      } else {
        // Online mode: reconcile snapshot + interpolate entities
        const snap = netSnapshotRef.current;
        if (snap) {
          engine.simTime = snap.simTime;
          engine.killFeed = snap.killFeed;

          const seenIds = new Set<string>();
          for (const st of snap.tanks) {
            seenIds.add(st.id);
            let local = interpTanksRef.current.get(st.id);
            if (!local) {
              local = {
                id: st.id,
                name: st.name,
                isPlayer: st.id === playerIdRef.current,
                isBot: false,
                isRemote: true,
                teamId: st.teamId,
                teamColor: st.teamColor,
                classId: st.classId,
                customConfig: st.customConfig,
                x: st.x,
                y: st.y,
                vx: st.vx,
                vy: st.vy,
                angle: st.angle,
                radius: st.radius,
                hp: st.hp,
                maxHp: st.maxHp,
                xp: st.xp,
                level: st.level,
                score: st.score,
                kills: st.kills,
                deaths: 0,
                upgradePoints: st.upgradePoints,
                stats: st.stats,
                barrelTimers: [],
                barrelBurstLeft: [],
                barrelBurstTimer: [],
                autoTurretAngles: st.autoTurretAngles ?? [],
                hitFlash: st.hitFlash,
                healFlash: st.healFlash,
                poisonTimer: st.poisonTimer,
                freezeTimer: st.freezeTimer,
                glitchTimer: st.glitchTimer,
                shieldHp: st.shieldHp,
                maxShieldHp: st.maxShieldHp,
                shieldFlash: st.shieldFlash,
                shardAngle: st.shardAngle,
                interceptorAngle: st.interceptorAngle,
                interceptorCooldowns: st.interceptorCooldowns,
                activeAuraRadius: st.activeAuraRadius,
                activeAuraColor: st.activeAuraColor,
                opacity: st.opacity,
                idleTime: 0,
                invincibleTimer: st.invincibleTimer,
                autoFire: autoFireRef.current,
                autoSpin: autoSpinRef.current,
                firing: false,
                altFiring: false,
                aimWorldX: st.x + 100,
                aimWorldY: st.y,
                moveX: 0,
                moveY: 0,
                spawnTime: 0,
                targetX: st.x,
                targetY: st.y,
                targetAngle: st.angle,
              };
              interpTanksRef.current.set(st.id, local);
            } else {
              local.name = st.name;
              local.teamId = st.teamId;
              local.teamColor = st.teamColor;
              local.classId = st.classId;
              local.customConfig = st.customConfig;
              local.targetX = st.x;
              local.targetY = st.y;
              local.targetAngle = st.angle;
              local.vx = st.vx;
              local.vy = st.vy;
              local.radius = st.radius;
              local.hp = st.hp;
              local.maxHp = st.maxHp;
              local.xp = st.xp;
              local.level = st.level;
              local.score = st.score;
              local.kills = st.kills;
              local.upgradePoints = st.upgradePoints;
              local.stats = st.stats;
              local.opacity = st.opacity;
              local.hitFlash = st.hitFlash;
              local.healFlash = st.healFlash;
              local.poisonTimer = st.poisonTimer;
              local.freezeTimer = st.freezeTimer;
              local.glitchTimer = st.glitchTimer;
              local.shieldHp = st.shieldHp;
              local.maxShieldHp = st.maxShieldHp;
              local.shieldFlash = st.shieldFlash;
              local.shardAngle = st.shardAngle;
              local.interceptorAngle = st.interceptorAngle;
              local.interceptorCooldowns = st.interceptorCooldowns;
              if (st.autoTurretAngles) local.autoTurretAngles = st.autoTurretAngles;
              local.activeAuraRadius = st.activeAuraRadius;
              local.activeAuraColor = st.activeAuraColor;
              local.invincibleTimer = st.invincibleTimer;
            }
          }
          for (const key of interpTanksRef.current.keys()) {
            if (!seenIds.has(key)) interpTanksRef.current.delete(key);
          }

          const lerpT = 1 - Math.exp(-16 * rawDt);
          engine.tanks = Array.from(interpTanksRef.current.values());
          for (const t of engine.tanks) {
            if (t.targetX !== undefined && t.targetY !== undefined) {
              t.x += (t.targetX - t.x) * lerpT;
              t.y += (t.targetY - t.y) * lerpT;
            }
            if (t.targetAngle !== undefined) {
              let diff = t.targetAngle - t.angle;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              t.angle += diff * lerpT;
            }
          }

          engine.shapes = snap.shapes.map((s) => {
            const customDef = s.customShapeId
              ? engine.customShapes.find((cs) => cs.id === s.customShapeId)
              : undefined;
            return {
              ...s,
              nodes: customDef?.nodes,
              layers: customDef?.layers,
              vx: 0,
              vy: 0,
              angularVel: 0,
              damage: 10,
              xpValue: 10,
              scoreValue: 10,
              mass: 1,
              actionTimer: 0,
            };
          });
          engine.bosses = snap.bosses.map((b) => ({
            ...b,
            vx: 0,
            vy: 0,
            damage: 40,
            xpReward: 10000,
            scoreReward: 10000,
            phase: 1,
            attackTimer: 1,
            telegraphType: b.type,
          }));

          for (let i = 0; i < engine.projectiles.length; i++) {
            const sp = snap.projectiles[i];
            const slot = engine.projectiles[i];
            if (sp) {
              slot.active = true;
              slot.id = sp.id;
              slot.ownerId = sp.ownerId;
              slot.teamColor = sp.teamColor;
              slot.type = sp.type;
              slot.shape = sp.shape;
              slot.color = sp.color;
              slot.outlineColor = sp.outlineColor;
              slot.isHealing = sp.isHealing;
              (slot as typeof slot & { fxFlags?: number }).fxFlags = sp.fxFlags;
              slot.opacity = sp.opacity;
              slot.x = sp.x;
              slot.y = sp.y;
              slot.angle = sp.angle;
              slot.radius = sp.radius;
            } else {
              slot.active = false;
              slot.shape = undefined;
              slot.color = undefined;
              slot.outlineColor = undefined;
              slot.isHealing = undefined;
              slot.opacity = undefined;
              (slot as typeof slot & { fxFlags?: number }).fxFlags = undefined;
            }
          }
          engine.areaEffects = snap.areaEffects ?? [];
          engine.mines = snap.mines ?? [];
          engine.decoys = snap.decoys ?? [];
          engine.repairDrones = snap.repairDrones ?? [];
          engine.gravityWells = snap.gravityWells ?? [];
          engine.delayedCharges = snap.delayedCharges ?? [];

          activePlayer = engine.tanks.find((t) => t.id === playerIdRef.current);
        }

        netInputTimer += rawDt;
        if (netInputTimer >= 0.033 && mpClient && gameStateRef.current === 'playing' && activePlayer) {
          netInputTimer = 0;
          let aimX = activePlayer.x + Math.cos(activePlayer.angle) * 200;
          let aimY = activePlayer.y + Math.sin(activePlayer.angle) * 200;
          let firing = mouseDownRef.current;

          if (mobileAimRef.current.active) {
            aimX = activePlayer.x + mobileAimRef.current.x * 260;
            aimY = activePlayer.y + mobileAimRef.current.y * 260;
            firing = mobileAimRef.current.firing;
          } else if (pointerClientRef.current.active) {
            const worldPt = screenToWorld(pointerClientRef.current.x, pointerClientRef.current.y);
            aimX = worldPt.x;
            aimY = worldPt.y;
          }

          mpClient.sendInput({
            moveX: mx,
            moveY: my,
            aimX,
            aimY,
            firing,
            altFiring: altDownRef.current,
            autoFire: autoFireRef.current,
            autoSpin: autoSpinRef.current,
          });
        }
      }

      let camTarget = activePlayer;
      if ((!camTarget || spectatingRef.current) && engine.tanks.length > 0) {
        camTarget = [...engine.tanks].sort((a, b) => b.score - a.score)[0];
      }
      if (camTarget) {
        const cls = getTankClass(camTarget.classId, engine.customTanks, camTarget.customConfig);
        const baseScale = window.innerWidth < 768 ? 0.72 : 1;
        const desiredZoom = (baseScale / cls.fovMultiplier) * Math.max(0.84, 1 - (camTarget.level - 1) * 0.0025);
        camera.x += (camTarget.x - camera.x) * (1 - Math.exp(-10 * rawDt));
        camera.y += (camTarget.y - camera.y) * (1 - Math.exp(-10 * rawDt));
        camera.zoom += (desiredZoom - camera.zoom) * (1 - Math.exp(-6 * rawDt));
      }

      const gfxNow = saveRef.current.graphics;
      if (gfxNow.customResolutionEnabled) {
        const cw = Math.max(320, Math.min(3840, Math.round(gfxNow.customResolutionWidth ?? 1280)));
        const ch = Math.max(200, Math.min(2160, Math.round(gfxNow.customResolutionHeight ?? 720)));
        if (canvas.width !== cw || canvas.height !== ch) {
          canvas.width = cw;
          canvas.height = ch;
        }
      }
      const scaleX = canvas.width / Math.max(1, window.innerWidth);
      const scaleY = canvas.height / Math.max(1, window.innerHeight);
      ctx.save();
      ctx.imageSmoothingEnabled = !gfxNow.lowDetailMode && gfxNow.antiAliasing;
      ctx.scale(scaleX, scaleY);
      renderGameWorld(ctx, window.innerWidth, window.innerHeight, {
        width: engine.config.width,
        height: engine.config.height,
        tanks: engine.tanks,
        shapes: engine.shapes,
        bosses: engine.bosses,
        obstacles: engine.obstacles,
        projectiles: engine.projectiles,
        particles: engine.particles,
        areaEffects: engine.areaEffects,
        mines: engine.mines,
        decoys: engine.decoys,
        repairDrones: engine.repairDrones,
        gravityWells: engine.gravityWells,
        delayedCharges: engine.delayedCharges,
        teamZones: engine.getTeamZones(),
        customTanks: engine.customTanks,
        showTeammateNames: saveRef.current.ui.showTeammateNames !== false,
        localTankId: playerIdRef.current ?? undefined,
        localTeamId: engine.tanks.find((t) => t.id === playerIdRef.current)?.teamId ?? undefined,
        mapTheme: online
          ? (onlineArenaConfig?.mapTheme ?? resolveEffectiveMapTheme(saveRef.current.ui))
          : resolveEffectiveMapTheme(saveRef.current.ui),
        graphics: saveRef.current.graphics,
        colorblindPattern: saveRef.current.ui.colorblindPattern,
        shakeTrauma: engine.shakeTrauma,
        camera,
        simTime: engine.simTime,
        interpAlpha: online ? 1 : engine.interpAlpha,
      });
      ctx.restore();

      const mini = minimapRef.current;
      if (mini && saveRef.current.ui.showMinimap) {
        const mCtx = mini.getContext('2d');
        if (mCtx) {
          const mw = mini.width;
          const mh = mini.height;
          mCtx.clearRect(0, 0, mw, mh);
          mCtx.fillStyle = 'rgba(15, 23, 42, 0.85)';
          mCtx.fillRect(0, 0, mw, mh);
          const sx = mw / engine.config.width;
          const sy = mh / engine.config.height;

          const miniZones = engine.getTeamZones();
          for (const z of miniZones) {
            mCtx.save();
            mCtx.fillStyle = TEAM_COLORS[z.teamColor].fill;
            mCtx.globalAlpha = 0.35;
            mCtx.fillRect(z.x * sx, z.y * sy, z.width * sx, z.height * sy);
            mCtx.strokeStyle = TEAM_COLORS[z.teamColor].stroke;
            mCtx.globalAlpha = 0.7;
            mCtx.lineWidth = 1;
            mCtx.strokeRect(z.x * sx, z.y * sy, z.width * sx, z.height * sy);
            mCtx.restore();
          }

          mCtx.fillStyle = '#475569';
          for (const obs of engine.obstacles) {
            mCtx.beginPath();
            mCtx.arc(obs.x * sx, obs.y * sy, Math.max(2, obs.radius * sx), 0, Math.PI * 2);
            mCtx.fill();
          }

          for (const b of engine.bosses) {
            mCtx.fillStyle = b.color;
            mCtx.beginPath();
            mCtx.arc(b.x * sx, b.y * sy, 4.5, 0, Math.PI * 2);
            mCtx.fill();
          }

          for (const t of engine.tanks) {
            if (t.opacity < 0.25) continue;
            const isMe = t.id === playerIdRef.current;
            mCtx.fillStyle = isMe ? '#ffffff' : TEAM_COLORS[t.teamColor].fill;
            mCtx.beginPath();
            mCtx.arc(t.x * sx, t.y * sy, isMe ? 3.5 : 2, 0, Math.PI * 2);
            mCtx.fill();
          }
        }
      }

      hudTimer += rawDt;
      if (hudTimer >= 0.1) {
        hudTimer = 0;
        syncHudFromEngine();
      }
    };

    rafId = requestAnimationFrame(frame);

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const ctrl = saveRef.current.controls;
      if (e.code === ctrl.pauseKey || e.code === 'KeyP' || e.code === 'Escape') {
        e.preventDefault();
        if (settingsOpenRef.current) {
          setSettingsOpen(false);
          return;
        }
        if (upgradeTreeOpenRef.current) {
          setUpgradeTreeOpen(false);
          return;
        }
        setGameState((prev) => (prev === 'playing' ? 'paused' : prev === 'paused' ? 'playing' : prev));
        return;
      }

      if (e.code === 'KeyU') {
        e.preventDefault();
        setUpgradeTreeOpen((v) => !v);
        return;
      }

      if (e.code === ctrl.scoreboardToggle || e.code === 'Tab') {
        e.preventDefault();
        setScoreboardExpanded(true);
        return;
      }

      if (gameStateRef.current !== 'playing') return;

      keysPressedRef.current.add(e.code);

      if (e.code === ctrl.altFire) {
        altDownRef.current = true;
      } else if (e.code === ctrl.autoFireToggle) {
        autoFireRef.current = !autoFireRef.current;
        syncHudFromEngine();
      } else if (e.code === ctrl.minimapToggle) {
        onUpdateSaveRef.current((prev) => ({
          ...prev,
          ui: { ...prev.ui, showMinimap: !prev.ui.showMinimap },
        }));
      } else if (e.code === 'KeyQ' && playerIdRef.current) {
        const p = engine.tanks.find((t) => t.id === playerIdRef.current);
        const cls = p ? getTankClass(p.classId, engine.customTanks, p.customConfig) : undefined;
        const firstActive = cls?.abilities?.find((a) => a.enabled && a.activation === 'active');
        if (firstActive) {
          if (online && mpClient) {
            mpClient.triggerAbility(firstActive.id);
          } else if (engine.triggerTankAbility(playerIdRef.current, firstActive.id)) {
            syncHudFromEngine();
          }
        }
      } else if (e.key >= '1' && e.key <= '9') {
        const idx = Number(e.key);
        const p = engine.tanks.find((t) => t.id === playerIdRef.current);
        const cls = p ? getTankClass(p.classId, engine.customTanks, p.customConfig) : undefined;
        const activeDefs = getActiveStatDefinitions(cls);
        const def = activeDefs.find((s) => s.index === idx);
        if (def && playerIdRef.current) {
          if (online && mpClient) {
            mpClient.sendUpgradeStat(def.key);
          } else if (engine.upgradePlayerStat(playerIdRef.current, def.key)) {
            syncHudFromEngine();
          }
        }
      } else if ((online || mode === 'sandbox') && e.code === 'Enter') {
        setChatOpen(true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(e.code);
      const ctrl = saveRef.current.controls;
      if (e.code === ctrl.altFire) {
        altDownRef.current = false;
      }
      if (e.code === ctrl.scoreboardToggle || e.code === 'Tab') {
        setScoreboardExpanded(false);
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      pointerClientRef.current = { x: e.clientX, y: e.clientY, active: true };
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.target !== canvas) return;
      if (e.button === 0) mouseDownRef.current = true;
      if (e.button === 2) altDownRef.current = true;
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) mouseDownRef.current = false;
      if (e.button === 2) altDownRef.current = false;
    };

    const clearInputs = () => {
      keysPressedRef.current.clear();
      mouseDownRef.current = false;
      altDownRef.current = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('blur', clearInputs);
    document.addEventListener('visibilitychange', clearInputs);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      soundEngine.stopMusic();
      window.removeEventListener('resize', updateCanvasSize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('blur', clearInputs);
      document.removeEventListener('visibilitychange', clearInputs);
    };
  }, [mode, online, onlineArenaConfig, mpClient, testTankConfig, startingTankId, syncHudFromEngine]);

  const handleUpgradeStat = (stat: StatKey) => {
    if (online && mpClient) {
      mpClient.sendUpgradeStat(stat);
    } else if (engineRef.current && playerIdRef.current) {
      if (engineRef.current.upgradePlayerStat(playerIdRef.current, stat)) {
        syncHudFromEngine();
      }
    }
  };

  const handleEvolve = (classId: string) => {
    if (online && mpClient) {
      mpClient.sendEvolve(classId);
    } else if (engineRef.current && playerIdRef.current) {
      engineRef.current.evolvePlayerTank(playerIdRef.current, classId, mode === 'sandbox');
      syncHudFromEngine();
    }
  };

  const handleSandboxBotCountChange = (nextRaw: number) => {
    const maxBots = online ? 20 : 25;
    const count = Math.max(0, Math.min(maxBots, Math.round(nextRaw)));
    onUpdateSave((prev) => ({ ...prev, sandboxBotCount: count }));

    if (online && mpClient) {
      mpClient.setSandboxBots(count);
    } else if (engineRef.current) {
      engineRef.current.setBotCount(count);
      syncHudFromEngine();
    }
  };

  const handleRespawn = () => {
    setDeathSummary(null);
    setSpectating(false);
    setGameState('playing');
    if (online && mpClient) {
      mpClient.sendRespawn(startingTankId);
    } else if (engineRef.current) {
      const isSandbox = mode === 'sandbox' || mode === 'test_arena';
      const startId = testTankConfig
        ? testTankConfig.id
        : startingTankId || 'tank';
      const startCustom = isSandbox
        ? (testTankConfig ?? save.customTanks.find((t) => t.id === startId))
        : undefined;
      const carryOver =
        mode !== 'test_arena'
          ? {
              xp: Math.floor((saveRef.current.lastMatchXp ?? 0) * 0.2),
              level: Math.max(1, Math.floor((saveRef.current.lastMatchLevel ?? 1) * 0.2)),
            }
          : undefined;
      const player = engineRef.current.spawnPlayer(
        save.playerName,
        startId,
        save.selectedColor,
        startCustom,
        undefined,
        carryOver,
      );
      if (mode === 'test_arena' || sandboxCheatsRef.current.godMode) {
        player.godMode = true;
        player.invincibleTimer = 99999;
      }
      if (sandboxCheatsRef.current.infiniteHp) {
        player.infiniteHp = true;
      }
      if (sandboxCheatsRef.current.infiniteAmmo) {
        player.infiniteAmmo = true;
      }
      if (player.godMode || player.infiniteHp) {
        player.hp = player.maxHp;
      }
      playerIdRef.current = player.id;
      syncHudFromEngine();
    }
  };

  const xpSpan = Math.max(1, hud.xpNextLevel - hud.xpCurrentLevel);
  const xpProgress =
    !hud.infiniteLevels && hud.level >= hud.effectiveLevelLimit
      ? 1
      : Math.max(0, Math.min(1, (hud.xp - hud.xpCurrentLevel) / xpSpan));
  const hpProgress = Math.max(0, Math.min(1, hud.hp / Math.max(1, hud.maxHp)));

  const sandboxMutate = (fn: (engine: GameEngine, player?: TankEntity) => void) => {
    const engine = engineRef.current;
    if (!engine) return;
    const player = engine.tanks.find((t) => t.id === playerIdRef.current);
    fn(engine, player);
    syncHudFromEngine();
  };

  const hudCardClass =
    'bg-white/92 dark:bg-slate-950/85 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 shadow-lg backdrop-blur-sm';

  return (
    <div
      className="fixed inset-0 w-full h-full overflow-hidden bg-slate-100 dark:bg-slate-950 select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Isolated Gameplay Canvas */}
      <canvas
        ref={canvasRef}
        data-testid="game-canvas"
        className="block w-full h-full cursor-crosshair"
      />

      {/* Pointer-Pass-Through HUD Layer */}
      <div className="fixed inset-0 pointer-events-none z-20 p-2 sm:p-3 flex flex-col justify-between gap-2">
        {/* TOP AREA */}
        <div className="grid grid-cols-2 sm:flex sm:items-start sm:justify-between gap-2 w-full">
          {/* Top-Left: Status / Tree / Sandbox / Evolutions */}
          <div className="order-1 flex flex-col gap-1.5 items-start min-w-0">
            <div className={`pointer-events-auto flex flex-wrap items-center gap-1.5 text-xs font-mono rounded-lg px-2 py-1.5 ${hudCardClass}`}>
              {save.graphics.showFps && <span className="font-semibold">FPS {hud.fps}</span>}
              {online && save.graphics.showPing && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className={hud.ping > 140 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}>
                    {hud.ping} ms
                  </span>
                </>
              )}
              <button
                type="button"
                data-testid="open-upgrade-tree-btn"
                onClick={() => setUpgradeTreeOpen((v) => !v)}
                className={`px-2 py-0.5 rounded font-sans font-semibold flex items-center gap-1 transition-colors ${
                  hud.evolutions.length > 0
                    ? 'bg-emerald-500 text-white hover:bg-emerald-400'
                    : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100'
                }`}
              >
                <GitBranch className="w-3 h-3" />
                <span>Tree</span>
                {hud.evolutions.length > 0 && (
                  <span className="px-1 rounded-full bg-white/25 text-[10px] font-mono">
                    {hud.evolutions.length}
                  </span>
                )}
              </button>
              {mode === 'test_arena' && onReturnToEditor && (
                <button
                  type="button"
                  onClick={onReturnToEditor}
                  className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-sans font-bold hover:bg-amber-400"
                >
                  Exit Test
                </button>
              )}
              {canOpenAdminOrSandbox && (
                <button
                  type="button"
                  data-testid="open-sandbox-btn"
                  onClick={() => setSandboxOpen((v) => !v)}
                  className={`px-3 py-1 rounded font-sans font-bold flex items-center gap-1 ${
                    isOnlineAdminDrawer
                      ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                      : 'bg-sky-500 text-white hover:bg-sky-400'
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>{isOnlineAdminDrawer ? 'Admin' : 'Sandbox'}</span>
                </button>
              )}
            </div>

            {mode === 'test_arena' && (
              <div className="pointer-events-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    sandboxMutate((eng, p) => {
                      if (p) eng.spawnDummyTarget(p.x + 240, p.y);
                    })
                  }
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold ${hudCardClass} hover:bg-slate-100 dark:hover:bg-slate-800`}
                >
                  + Target Dummy
                </button>
              </div>
            )}

            {/* Highlighted Tank Upgrade Cards */}
            {hud.evolutions.length > 0 && hud.alive && (
              <div className={`pointer-events-auto rounded-xl p-2 max-w-[260px] border-2 border-emerald-500/80 ${hudCardClass}`}>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Upgrade Ready!</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUpgradeTreeOpen(true)}
                    className="text-[10px] font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                  >
                    View Tree
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {hud.evolutions.map((evo) => (
                    <EvolutionButton
                      key={evo.id}
                      tank={evo}
                      color={save.selectedColor}
                      onSelect={() => handleEvolve(evo.id)}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Top-Center: Conditional High-Contrast Stat Upgrade Bar (ONLY visible when upgradePoints > 0, alive, and not all stats maxed) */}
          <div className="order-3 col-span-2 sm:order-2 sm:flex-1 flex flex-col items-center gap-1.5 max-w-4xl min-w-0 mx-auto w-full">
            {hud.upgradePoints > 0 && hud.alive && (() => {
              const activeDefs = hud.activeStatDefs;
              if (activeDefs.length === 0) return null;
              const hasAvailableStat = activeDefs.some((d) => (hud.stats[d.key] ?? 0) < d.cap);
              if (!hasAvailableStat) return null;
              const maxKey = activeDefs.length;
              return (
                <div
                  data-testid="top-stat-bar"
                  className="pointer-events-auto w-full rounded-2xl p-2 bg-white/95 dark:bg-slate-950/92 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 shadow-xl backdrop-blur-sm"
                >
                  <div className="flex items-center justify-between px-1 pb-1.5 text-xs font-bold">
                    <span className="flex items-center gap-1.5 text-slate-800 dark:text-slate-100">
                      {hud.isHealer && <Heart className="w-3.5 h-3.5 text-emerald-500" />}
                      <span>
                        {hud.isHealer ? `Healer Upgrades (1–${maxKey})` : `Upgrades (1–${maxKey})`}
                      </span>
                    </span>
                    <span
                      data-testid="upgrade-points-badge"
                      className="font-mono font-extrabold px-2.5 py-0.5 rounded-md bg-amber-400 text-slate-950"
                    >
                      {hud.upgradePoints} {hud.upgradePoints === 1 ? 'Point' : 'Points'}
                    </span>
                  </div>
                  <div
                    className={`grid gap-1.5 ${
                      activeDefs.length <= 6
                        ? 'grid-cols-3 lg:grid-cols-6'
                        : activeDefs.length === 9
                        ? 'grid-cols-3 sm:grid-cols-5 lg:grid-cols-9'
                        : 'grid-cols-4 lg:grid-cols-8'
                    }`}
                  >
                    {activeDefs.map((def) => {
                      const val = hud.stats[def.key] ?? 0;
                      const cap = def.cap;
                      const isMaxed = val >= cap;
                      const canUpgrade = hud.upgradePoints > 0 && !isMaxed && hud.alive;
                      return (
                        <button
                          key={def.key}
                          type="button"
                          data-testid={`stat-btn-${def.key}`}
                          disabled={!canUpgrade}
                          onClick={() => handleUpgradeStat(def.key)}
                          title={`${def.label} — Level ${val}/${cap}`}
                          className={`min-h-[58px] sm:min-h-[64px] rounded-xl border-2 text-left transition-all flex flex-col justify-between overflow-hidden min-w-0 bg-white dark:bg-slate-900 ${
                            canUpgrade
                              ? 'border-slate-300 dark:border-slate-600 hover:border-sky-500 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer shadow-md'
                              : 'border-slate-200 dark:border-slate-800 opacity-70 cursor-default'
                          }`}
                        >
                          <div
                            className="h-1.5 w-full shrink-0"
                            style={{ backgroundColor: def.color }}
                          />
                          <div className="px-2 pb-1.5 pt-1 flex flex-col justify-between gap-1 flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-1 text-[10px] leading-none font-mono font-extrabold">
                              <span
                                className="px-1.5 py-0.5 rounded text-white shadow-xs"
                                style={{ backgroundColor: def.color }}
                              >
                                {def.index}
                              </span>
                              <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                                {isMaxed ? 'MAX' : `Lv ${val}/${cap}`}
                              </span>
                            </div>
                            <div className="text-[11px] sm:text-xs font-extrabold leading-tight truncate text-slate-900 dark:text-white">
                              {def.label}
                            </div>
                            <div
                              className="grid gap-[2px] w-full h-1.5"
                              style={{ gridTemplateColumns: `repeat(${Math.min(15, cap)}, minmax(0, 1fr))` }}
                            >
                              {Array.from({ length: cap }, (_, i) => (
                                <span
                                  key={i}
                                  className="rounded-[2px] h-full"
                                  style={{
                                    backgroundColor:
                                      i < val ? def.color : 'rgba(148, 163, 184, 0.35)',
                                  }}
                                />
                              ))}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {bannerMsg && (
              <div className="px-4 py-1 rounded-lg bg-emerald-600 text-white font-display font-bold text-xs sm:text-sm shadow-lg">
                {bannerMsg}
              </div>
            )}

            {hud.bosses.map((boss) => (
              <div key={boss.id} className={`w-full max-w-md rounded-lg px-3 py-1.5 ${hudCardClass}`}>
                <div className="flex items-center justify-between text-xs font-bold mb-1">
                  <span className="text-amber-600 dark:text-amber-300">{boss.name}</span>
                  <span className="font-mono tabular-nums">
                    {Math.max(0, Math.round(boss.hp)).toLocaleString()} / {boss.maxHp.toLocaleString()}
                  </span>
                </div>
                <div className="h-2 w-full rounded bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full transition-all duration-100"
                    style={{
                      width: `${Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100))}%`,
                      backgroundColor: boss.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Top-Right: Utility Controls + Leaderboard + Kill Feed */}
          <div className="order-2 sm:order-3 flex flex-col items-end gap-1.5 shrink-0">
            <div
              className={
                isTouchDevice
                  ? 'pointer-events-auto fixed z-30 flex items-center gap-1.5'
                  : 'pointer-events-auto flex items-center gap-1.5'
              }
              style={
                isTouchDevice
                  ? {
                      left: `${(save.controls.mobileLayout?.utilityBar ?? DEFAULT_MOBILE_LAYOUT.utilityBar).x}%`,
                      top: `${(save.controls.mobileLayout?.utilityBar ?? DEFAULT_MOBILE_LAYOUT.utilityBar).y}%`,
                      transform: `translate(-50%, -50%) scale(${(save.controls.mobileLayout?.utilityBar ?? DEFAULT_MOBILE_LAYOUT.utilityBar).scale})`,
                    }
                  : undefined
              }
            >
              {chatAvailable && (
                <button
                  type="button"
                  aria-label="Toggle Chat"
                  onClick={() => setChatOpen((v) => !v)}
                  className={`w-10 h-10 rounded-xl flex items-center justify-center ${hudCardClass}`}
                >
                  <MessageSquare className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                aria-label={save.audio.masterEnabled ? 'Mute Audio' : 'Unmute Audio'}
                onClick={() =>
                  onUpdateSave((prev) => ({
                    ...prev,
                    audio: { ...prev.audio, masterEnabled: !prev.audio.masterEnabled },
                  }))
                }
                className={`w-10 h-10 rounded-xl flex items-center justify-center ${hudCardClass}`}
              >
                {save.audio.masterEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-rose-500" />}
              </button>
              <button
                type="button"
                aria-label="Toggle Fullscreen"
                onClick={() => {
                  if (!document.fullscreenElement) {
                    document.documentElement.requestFullscreen?.().catch(() => {});
                  } else {
                    document.exitFullscreen?.().catch(() => {});
                  }
                }}
                className={`w-10 h-10 rounded-xl hidden sm:flex items-center justify-center ${hudCardClass}`}
              >
                <Maximize2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Pause Game"
                onClick={() => setGameState((prev) => (prev === 'playing' ? 'paused' : 'playing'))}
                className={`w-10 h-10 rounded-xl flex items-center justify-center ${hudCardClass}`}
              >
                <Pause className="w-4 h-4" />
              </button>
            </div>

            {save.ui.showLeaderboard && hud.leaderboard.length > 0 && (
              <div className={`hidden sm:block rounded-xl p-2.5 w-48 lg:w-52 ${hudCardClass}`}>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 flex justify-between">
                  <span>Leaderboard</span>
                  <span>Score</span>
                </div>
                <div className="flex flex-col gap-1">
                  {hud.leaderboard.slice(0, scoreboardExpanded ? 8 : 5).map((entry, idx) => (
                    <div key={entry.id} className="flex items-center justify-between text-xs gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: TEAM_COLORS[entry.teamColor].fill }}
                        />
                        <span
                          className={`truncate ${
                            entry.id === playerIdRef.current
                              ? 'font-bold text-sky-600 dark:text-sky-300'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {idx + 1}. {entry.name}
                        </span>
                      </div>
                      <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
                        {entry.score >= 1000 ? `${(entry.score / 1000).toFixed(1)}k` : entry.score}
                      </span>
                    </div>
                  ))}
                </div>
                {(mode === 'two_teams' || mode === 'four_teams') && hud.teamScores.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-1 text-[11px] font-mono">
                    {hud.teamScores.map((ts) => (
                      <div key={ts.color} className="flex items-center justify-between gap-2">
                        <span
                          className="font-bold"
                          style={{ color: TEAM_COLORS[ts.color as keyof typeof TEAM_COLORS]?.fill ?? '#64748b' }}
                        >
                          {ts.color.toUpperCase()}
                        </span>
                        <span className="tabular-nums text-slate-600 dark:text-slate-300">
                          {ts.score.toLocaleString()} · {ts.kills} {ts.kills === 1 ? 'kill' : 'kills'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {save.ui.showKillFeed && hud.killFeed.length > 0 && (
              <div className="hidden sm:flex flex-col items-end gap-1">
                {hud.killFeed.map((kf) => (
                  <div key={kf.id} className={`rounded px-2 py-0.5 text-[11px] ${hudCardClass}`}>
                    <span className="text-sky-600 dark:text-sky-300 font-semibold">{kf.killerName}</span>
                    <span className="mx-1 text-slate-400">eliminated</span>
                    <span className="text-rose-600 dark:text-rose-300 font-semibold">{kf.victimName}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* BOTTOM ROW: Active Abilities + Centered Player Health / Level / Score + Right Minimap */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 sm:gap-3">
          {hud.alive && hud.activeAbilities.length > 0 ? (
            <div
              data-testid="hud-ability-buttons"
              className={
                isTouchDevice
                  ? 'fixed z-30 flex flex-col gap-1.5 items-center'
                  : 'flex flex-wrap sm:flex-col gap-1.5 sm:w-[152px] items-start justify-center sm:justify-start'
              }
              style={
                isTouchDevice
                  ? {
                      left: `${(save.controls.mobileLayout?.abilityButtons ?? DEFAULT_MOBILE_LAYOUT.abilityButtons).x}%`,
                      top: `${(save.controls.mobileLayout?.abilityButtons ?? DEFAULT_MOBILE_LAYOUT.abilityButtons).y}%`,
                      transform: `translate(-50%, -50%) scale(${(save.controls.mobileLayout?.abilityButtons ?? DEFAULT_MOBILE_LAYOUT.abilityButtons).scale})`,
                    }
                  : undefined
              }
            >
              {hud.activeAbilities.map((ab, idx) => {
                const ready = ab.cooldownLeft <= 0.05;
                return (
                  <button
                    key={ab.id}
                    type="button"
                    disabled={!ready}
                    onClick={() => {
                      if (online && mpClient) {
                        mpClient.triggerAbility(ab.id);
                      } else if (engineRef.current && playerIdRef.current) {
                        if (engineRef.current.triggerTankAbility(playerIdRef.current, ab.id)) {
                          syncHudFromEngine();
                        }
                      }
                    }}
                    className={`pointer-events-auto h-11 px-3 rounded-xl border-2 text-xs font-bold flex items-center gap-2 shadow-lg transition-all ${
                      ready
                        ? 'bg-white/95 dark:bg-slate-900/95 border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white hover:-translate-y-0.5 cursor-pointer'
                        : 'bg-white/75 dark:bg-slate-950/75 border-slate-200 dark:border-slate-800 text-slate-400 cursor-default'
                    }`}
                  >
                    <span
                      className="w-5 h-5 rounded-md flex items-center justify-center text-white font-mono text-[10px] font-extrabold shrink-0"
                      style={{ backgroundColor: ab.color }}
                    >
                      {idx === 0 ? 'Q' : idx + 1}
                    </span>
                    <span className="truncate">{ab.label}</span>
                    {!ready && (
                      <span className="font-mono text-[10px] tabular-nums">
                        {ab.cooldownLeft.toFixed(1)}s
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="hidden sm:block sm:w-[152px]" />
          )}

          {/* Bottom-Center: Player Health, Level, XP & Score Bar */}
          <div
            data-testid="hud-status-bar"
            className={
              isTouchDevice
                ? `pointer-events-auto fixed z-30 flex flex-col items-center gap-1.5 w-[90vw] max-w-sm rounded-xl px-3 py-2 ${hudCardClass}`
                : `pointer-events-auto flex flex-col items-center gap-1.5 w-full max-w-sm mx-auto rounded-xl px-3 py-2 ${hudCardClass}`
            }
            style={
              isTouchDevice
                ? {
                    left: `${(save.controls.mobileLayout?.statusHud ?? DEFAULT_MOBILE_LAYOUT.statusHud).x}%`,
                    top: `${(save.controls.mobileLayout?.statusHud ?? DEFAULT_MOBILE_LAYOUT.statusHud).y}%`,
                    transform: `translate(-50%, -50%) scale(${(save.controls.mobileLayout?.statusHud ?? DEFAULT_MOBILE_LAYOUT.statusHud).scale})`,
                  }
                : undefined
            }
          >
            <div className="flex items-center justify-between w-full text-xs font-bold px-0.5 gap-2">
              <span className="truncate">
                Lv {hud.level}{hud.infiniteLevels ? '/∞' : `/${hud.effectiveLevelLimit}`} · {hud.className}
                {hud.autoExpandedLevelLimit && !hud.infiniteLevels && (
                  <span className="ml-1 text-[10px] font-semibold text-amber-600 dark:text-amber-400" title={`Auto-expanded from Lv ${hud.configuredLevelLimit} for custom tanks`}>
                    (auto)
                  </span>
                )}
              </span>
              <span className="font-mono tabular-nums shrink-0">
                Score {hud.score.toLocaleString()} · Kills {hud.kills}
              </span>
            </div>
            <div className="w-full h-3 rounded-full bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 overflow-hidden relative">
              <div
                className="h-full bg-emerald-500 transition-all duration-100"
                style={{ width: `${hpProgress * 100}%` }}
              />
              <span className="absolute inset-0 flex items-center justify-center text-[10px] font-mono font-bold text-slate-950 dark:text-white drop-shadow-sm">
                Health {hud.hp} / {hud.maxHp}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-150"
                style={{ width: `${xpProgress * 100}%` }}
              />
            </div>
          </div>

          {/* Bottom-Right: Minimap */}
          <div className="hidden sm:flex flex-col items-end gap-1.5">
            {save.ui.showMinimap && (
              <div className="pointer-events-auto rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 shadow-lg bg-slate-950/85">
                <canvas ref={minimapRef} width={132} height={132} className="block w-[132px] h-[132px]" />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Dual-Joystick Overlay */}
      {isTouchDevice && gameState === 'playing' && (
        <MobileControls
          controls={save.controls}
          autoFire={hud.autoFire}
          onMoveVector={(x, y) => {
            mobileMoveRef.current = { x, y };
          }}
          onAimVector={(x, y, firing) => {
            mobileAimRef.current = { x, y, firing, active: Math.hypot(x, y) > 0.08 };
          }}
          onToggleAutoFire={() => {
            autoFireRef.current = !autoFireRef.current;
            syncHudFromEngine();
          }}
          onAltFireChange={(active) => {
            altDownRef.current = active;
          }}
        />
      )}

      {/* Tank Upgrade Tree Modal */}
      {upgradeTreeOpen && (
        <div className="fixed inset-0 z-40 bg-slate-950/55 flex items-center justify-center p-3 sm:p-5">
          <TankUpgradeTree
            currentClassId={hud.classId}
            playerLevel={hud.level}
            teamColor={save.selectedColor}
            customTanks={
              mode === 'sandbox' || mode === 'test_arena' || onlineArenaConfig?.allowCustomTanks
                ? (online && onlineArenaConfig?.activePackTanks?.length
                    ? onlineArenaConfig.activePackTanks
                    : save.customTanks)
                : []
            }
            canSelect={hud.alive}
            sandboxBypass={(mode === 'sandbox' && !online) || isOnlineAdminDrawer}
            startingTreeRootId={hud.startingTreeRootId}
            onSelectClass={(classId) => {
              handleEvolve(classId);
              setUpgradeTreeOpen(false);
            }}
            onClose={() => setUpgradeTreeOpen(false)}
          />
        </div>
      )}

      {/* Lobby & Sandbox Chat Drawer */}
      {chatAvailable && chatOpen && (
        <div className={`fixed left-4 top-28 z-30 w-80 max-w-[92vw] rounded-xl p-3 flex flex-col gap-2 shadow-2xl ${hudCardClass}`}>
          <div className="flex items-center justify-between text-xs font-bold gap-2">
            <div className="flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-sky-500" />
              <span>{online ? 'Lobby Chat' : 'Sandbox Chat'}</span>
            </div>
            <div className="flex items-center gap-1">
              {online && isTeamMode && (
                <div className="flex rounded-md overflow-hidden border border-slate-300 dark:border-slate-700 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setChatChannel('all')}
                    className={`px-2 py-0.5 font-bold ${
                      chatChannel === 'all' ? 'bg-sky-500 text-white' : 'bg-transparent text-slate-500 dark:text-slate-300'
                    }`}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setChatChannel('team')}
                    className={`px-2 py-0.5 font-bold ${
                      chatChannel === 'team' ? 'bg-emerald-500 text-white' : 'bg-transparent text-slate-500 dark:text-slate-300'
                    }`}
                  >
                    Team
                  </button>
                </div>
              )}
              <button type="button" onClick={() => setChatOpen(false)} className="text-slate-500 hover:text-slate-900 dark:hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="h-40 overflow-y-auto flex flex-col gap-1.5 text-xs pr-1">
            {visibleChatMessages.length === 0 ? (
              <div className="text-slate-400 text-[11px] py-2">No messages yet.</div>
            ) : (
              visibleChatMessages.map((m) => (
                <div key={m.id} className="break-words flex items-baseline gap-1.5">
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                    {new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                  <div className="min-w-0">
                    {m.channel === 'team' && (
                      <span className="mr-1 px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[9px] font-extrabold uppercase">
                        Team
                      </span>
                    )}
                    <span className="font-bold" style={{ color: TEAM_COLORS[m.teamColor].fill }}>
                      {m.sender}:{' '}
                    </span>
                    <span>{m.text}</span>
                  </div>
                </div>
              ))
            )}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const text = chatInput.trim();
              if (!text) return;
              if (online && mpClient) {
                mpClient.sendChat(text, isTeamMode ? chatChannel : 'all');
              } else {
                const msg: ChatMessage = {
                  id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  sender: saveRef.current.playerName || 'Commander',
                  teamColor: saveRef.current.selectedColor,
                  text: text.slice(0, 140),
                  timestamp: Date.now(),
                  channel: 'all',
                };
                setLocalSandboxChat((prev) => [...prev.slice(-49), msg]);
              }
              setChatInput('');
            }}
            className="flex gap-1.5"
          >
            <input
              type="text"
              maxLength={140}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={online && isTeamMode && chatChannel === 'team' ? 'Team message...' : 'Message...'}
              className="flex-1 h-8 px-2.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs focus:outline-none focus:border-sky-500"
            />
            <button
              type="submit"
              className="px-2.5 h-8 rounded-lg bg-sky-500 text-white text-xs font-bold"
            >
              Send
            </button>
          </form>
        </div>
      )}

      {/* Sandbox / Admin Mode Control Drawer */}
      {canOpenAdminOrSandbox && sandboxOpen && (
        <aside className="fixed left-3 top-14 z-30 w-80 max-h-[80vh] overflow-y-auto bg-white/95 dark:bg-slate-950/95 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-2xl p-4 shadow-2xl flex flex-col gap-3.5 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
              {isOnlineAdminDrawer && <Shield className="w-4 h-4 text-amber-500" />}
              <span>{isOnlineAdminDrawer ? 'Admin Mode' : 'Sandbox'}</span>
            </h3>
            <button type="button" onClick={() => setSandboxOpen(false)} className="text-slate-500 hover:text-slate-900 dark:hover:text-white p-1">
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Sandbox Abilities Grid (Offline Sandbox & Online Admin Mode) */}
          {(!online || isOnlineAdminDrawer) && (
            <div>
              <div className="text-slate-500 dark:text-slate-400 font-semibold mb-1.5 flex items-center gap-1">
                <Zap className="w-3.5 h-3.5 text-sky-500" />
                <span>Abilities</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (isOnlineAdminDrawer && mpClient) {
                      mpClient.adminAction({ action: 'trigger_ability', abilityType: 'explosion' });
                    } else {
                      sandboxMutate((eng, p) => {
                        if (p) eng.triggerSandboxAbility(p.id, 'explosion');
                      });
                    }
                  }}
                  className="py-2 px-2 rounded-lg bg-blue-500/20 border border-blue-500/45 text-blue-700 dark:text-blue-200 hover:bg-blue-500/30 font-bold"
                >
                  Blue Explosion
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (isOnlineAdminDrawer && mpClient) {
                      mpClient.adminAction({ action: 'trigger_ability', abilityType: 'healing_aura' });
                    } else {
                      sandboxMutate((eng, p) => {
                        if (p) eng.triggerSandboxAbility(p.id, 'healing_aura');
                      });
                    }
                  }}
                  className="py-2 px-2 rounded-lg bg-emerald-500/20 border border-emerald-500/45 text-emerald-700 dark:text-emerald-200 hover:bg-emerald-500/30 font-bold"
                >
                  Healing Pulse
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (isOnlineAdminDrawer && mpClient) {
                      mpClient.adminAction({ action: 'trigger_ability', abilityType: 'poison' });
                    } else {
                      sandboxMutate((eng, p) => {
                        if (p) eng.triggerSandboxAbility(p.id, 'poison');
                      });
                    }
                  }}
                  className="py-2 px-2 rounded-lg bg-lime-500/20 border border-lime-500/45 text-lime-700 dark:text-lime-200 hover:bg-lime-500/30 font-bold"
                >
                  Poison Nova
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (isOnlineAdminDrawer && mpClient) {
                      mpClient.adminAction({ action: 'trigger_ability', abilityType: 'homing' });
                    } else {
                      sandboxMutate((eng, p) => {
                        if (p) eng.triggerSandboxAbility(p.id, 'homing');
                      });
                    }
                  }}
                  className="py-2 px-2 rounded-lg bg-purple-500/20 border border-purple-500/45 text-purple-700 dark:text-purple-200 hover:bg-purple-500/30 font-bold"
                >
                  Homing Volley
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (isOnlineAdminDrawer && mpClient) {
                      mpClient.adminAction({ action: 'spawn_ally' });
                    } else {
                      sandboxMutate((eng, p) => {
                        if (p) eng.spawnFriendlyBot(p.teamId, p.teamColor, p.x + 110, p.y, true);
                      });
                    }
                  }}
                  className="py-2 px-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold"
                >
                  + Friendly Ally
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (isOnlineAdminDrawer && mpClient) {
                      mpClient.adminAction({ action: 'heal_full' });
                    } else {
                      sandboxMutate((_eng, p) => {
                        if (p) {
                          p.hp = p.maxHp;
                          p.poisonTimer = 0;
                        }
                      });
                    }
                  }}
                  className="py-2 px-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold"
                >
                  Heal Full
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (isOnlineAdminDrawer && mpClient) {
                      mpClient.adminAction({ action: 'clear_shapes' });
                    } else {
                      sandboxMutate((eng) => {
                        eng.shapes = [];
                      });
                    }
                  }}
                  className="py-2 px-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold"
                >
                  Clear Shapes
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (isOnlineAdminDrawer && mpClient) {
                      mpClient.adminAction({ action: 'clear_projectiles' });
                    } else {
                      sandboxMutate((eng) => {
                        for (const pr of eng.projectiles) pr.active = false;
                      });
                    }
                  }}
                  className="py-2 px-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold"
                >
                  Clear Shots
                </button>
              </div>
            </div>
          )}

          {/* Sandbox Bot Count Slider */}
          <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between font-semibold mb-1.5">
              <span>Bots</span>
              <span className="font-mono font-bold text-sky-600 dark:text-sky-400">{hud.botCount}</span>
            </div>
            {!online || isOwnerLive || isAdminLive ? (
              <>
                <input
                  type="range"
                  aria-label="Sandbox Bot Count"
                  min={0}
                  max={online ? 20 : 25}
                  value={hud.botCount}
                  onChange={(e) => handleSandboxBotCountChange(Number(e.target.value))}
                  className="w-full accent-sky-500 mb-2"
                />
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSandboxBotCountChange(hud.botCount - 1)}
                    className="px-2.5 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold flex items-center gap-1"
                  >
                    <Minus className="w-3 h-3" /> 1
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSandboxBotCountChange(hud.botCount + 1)}
                    className="px-2.5 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" /> 1
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSandboxBotCountChange(0)}
                    className="ml-auto px-2.5 py-1 rounded bg-rose-500/15 text-rose-600 dark:text-rose-300 font-semibold hover:bg-rose-500/25"
                  >
                    Clear (0)
                  </button>
                </div>
              </>
            ) : (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Only the host or admins can change bots in this room.
              </p>
            )}
          </div>

          {(!online || isOnlineAdminDrawer) && (
            <>
              <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col gap-2">
                <div className="flex items-center justify-between font-semibold">
                  <span>Level Limit</span>
                  <span className="font-mono font-bold text-sky-600 dark:text-sky-400">
                    Lv {hud.effectiveLevelLimit}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {LEVEL_LIMIT_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        if (online && mpClient) {
                          mpClient.setLevelLimit(preset);
                        } else {
                          onUpdateSave((prev) => ({ ...prev, sandboxConfiguredLevelLimit: preset }));
                          sandboxMutate((eng) => {
                            eng.recalculateLevelLimits(preset);
                          });
                        }
                      }}
                      className={`px-2 py-1 rounded font-mono text-[10px] font-bold border ${
                        hud.configuredLevelLimit === preset
                          ? 'bg-sky-500 text-white border-sky-500'
                          : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="range"
                  aria-label="Configured Level Limit"
                  min={15}
                  max={200}
                  step={1}
                  value={Math.min(200, hud.configuredLevelLimit)}
                  onChange={(e) => {
                    const nextCap = Number(e.target.value);
                    if (online && mpClient) {
                      mpClient.setLevelLimit(nextCap);
                    } else {
                      onUpdateSave((prev) => ({ ...prev, sandboxConfiguredLevelLimit: nextCap }));
                      sandboxMutate((eng) => {
                        eng.recalculateLevelLimits(nextCap);
                      });
                    }
                  }}
                  className="w-full accent-sky-500"
                />
                {(isOnlineAdminDrawer || (!online && mode === 'sandbox')) && (
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-indigo-700 dark:text-indigo-300">
                      <input
                        type="checkbox"
                        checked={hud.infiniteLevels}
                        onChange={(e) => {
                          const enabled = e.target.checked;
                          if (isOnlineAdminDrawer && mpClient) {
                            mpClient.setLevelLimit(hud.configuredLevelLimit, { infiniteLevels: enabled });
                          } else {
                            onUpdateSave((prev) => ({ ...prev, sandboxInfiniteLevels: enabled }));
                            sandboxMutate((eng) => {
                              eng.config.infiniteLevels = enabled;
                            });
                          }
                        }}
                        className="accent-indigo-500"
                      />
                      <span>Infinite Levels</span>
                    </label>
                    {!online && mode === 'sandbox' && (
                      <>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={save.sandboxLevelCapEnabled !== false}
                            onChange={(e) => {
                              const enabled = e.target.checked;
                              onUpdateSave((prev) => ({ ...prev, sandboxLevelCapEnabled: enabled }));
                              sandboxMutate((eng) => {
                                eng.config.levelCapEnabled = enabled;
                                eng.recalculateLevelLimits();
                              });
                            }}
                            className="accent-sky-500"
                          />
                          <span>Cap Enabled</span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(save.sandboxInstantMax)}
                            onChange={(e) => {
                              const instant = e.target.checked;
                              onUpdateSave((prev) => ({ ...prev, sandboxInstantMax: instant }));
                              sandboxMutate((eng) => {
                                eng.config.instantMaxLevel = instant;
                              });
                            }}
                            className="accent-sky-500"
                          />
                          <span>Instant Max</span>
                        </label>
                      </>
                    )}
                  </div>
                )}
                {hud.autoExpandedLevelLimit && !hud.infiniteLevels && (
                  <div className="text-[10px] text-amber-700 dark:text-amber-300 font-medium">
                    Auto-expanded from {hud.configuredLevelLimit} to {hud.effectiveLevelLimit} for custom tanks.
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 font-semibold mb-1.5">
                  <span>Set Level</span>
                  <span className="font-mono text-[10px]">
                    {hud.infiniteLevels ? `∞ (upgrades cap ${hud.effectiveLevelLimit})` : `max ${hud.effectiveLevelLimit}`}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(hud.infiniteLevels
                    ? [1, 45, 90, 120, 200, 350, 500, 1000]
                    : [1, 15, 30, 45, 60, 75, 90, 120].filter((lv) => lv <= Math.max(45, hud.effectiveLevelLimit))
                  ).map((lv) => (
                    <button
                      key={lv}
                      type="button"
                      onClick={() => {
                        const targetLv = hud.infiniteLevels ? lv : Math.min(hud.effectiveLevelLimit, lv);
                        if (isOnlineAdminDrawer && mpClient) {
                          mpClient.adminAction({ action: 'set_level', level: targetLv });
                        } else {
                          sandboxMutate((eng, p) => {
                            if (!p) return;
                            setTankLevelDirectly(
                              p,
                              targetLv,
                              getTankClass(p.classId, eng.customTanks, p.customConfig),
                              eng.effectiveLevelLimit,
                              Boolean(eng.config.infiniteLevels),
                            );
                          });
                        }
                      }}
                      className="py-1.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-mono font-bold"
                    >
                      Lv {lv}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (isOnlineAdminDrawer && mpClient) {
                      mpClient.adminAction({ action: 'max_stats' });
                    } else {
                      sandboxMutate((eng, p) => {
                        if (!p) return;
                        const cls = getTankClass(p.classId, eng.customTanks, p.customConfig);
                        const defs = getActiveStatDefinitions(cls);
                        p.upgradePoints = 120;
                        for (const def of defs) {
                          const cap = getStatCapForTank(cls, def.key);
                          while (p.stats[def.key] < cap) upgradeTankStat(p, def.key, cls);
                        }
                      });
                    }
                  }}
                  className="mt-1.5 w-full py-1.5 rounded bg-amber-500/20 border border-amber-500/50 text-amber-700 dark:text-amber-300 font-bold hover:bg-amber-500/30"
                >
                  Max All Stats
                </button>
              </div>

              <div>
                <div className="text-slate-500 dark:text-slate-400 font-semibold mb-1.5">Tank</div>
                <select
                  value={hud.classId}
                  onChange={(e) => {
                    if (isOnlineAdminDrawer && mpClient) {
                      mpClient.adminAction({ action: 'evolve_tank', classId: e.target.value });
                    } else {
                      handleEvolve(e.target.value);
                    }
                  }}
                  className="w-full h-9 px-2.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                >
                  {ALL_TANK_LIST.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} (Tier {t.tier})
                    </option>
                  ))}
                  {!online &&
                    save.customTanks.map((ct) => (
                      <option key={ct.id} value={ct.id}>
                        [Custom] {ct.name}
                      </option>
                    ))}
                </select>
              </div>

              {!online && (
                <div>
                  <div className="text-slate-500 dark:text-slate-400 font-semibold mb-1.5">Shape Settings</div>
                  <select
                    value={save.ui.shapePreset}
                    onChange={(e) =>
                      onUpdateSave((prev) => ({
                        ...prev,
                        ui: { ...prev.ui, shapePreset: e.target.value as ShapeSpawnPreset },
                      }))
                    }
                    className="w-full h-8 px-2 rounded bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 mb-2"
                  >
                    {(Object.keys(SHAPE_PRESET_LABELS) as ShapeSpawnPreset[]).map((preset) => (
                      <option key={preset} value={preset}>
                        Shapes: {SHAPE_PRESET_LABELS[preset]}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                    <span>Rare Shapes</span>
                    <span className="font-mono font-bold">{save.ui.rareShapeMultiplier.toFixed(1)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={4}
                    step={0.5}
                    value={save.ui.rareShapeMultiplier}
                    onChange={(e) =>
                      onUpdateSave((prev) => ({
                        ...prev,
                        ui: { ...prev.ui, rareShapeMultiplier: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-sky-500"
                  />
                </div>
              )}

              <div>
                <div className="text-slate-500 dark:text-slate-400 font-semibold mb-1.5">Spawn Shapes</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {ALL_SHAPE_KINDS.map((kind: ShapeKind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => {
                        if (isOnlineAdminDrawer && mpClient) {
                          mpClient.adminAction({ action: 'spawn_shape', kind });
                        } else {
                          sandboxMutate((eng, p) => {
                            const sx = p ? p.x + 180 : eng.config.width / 2;
                            const sy = p ? p.y : eng.config.height / 2;
                            eng.spawnRandomShape(kind, sx, sy);
                          });
                        }
                      }}
                      className="py-1.5 px-2 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-medium flex items-center gap-1.5 truncate"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: SHAPE_SPECS[kind].color }}
                      />
                      <span className="truncate">{SHAPE_SPECS[kind].name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-slate-500 dark:text-slate-400 font-semibold mb-1.5">Spawn Bosses</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {ALL_BOSS_TYPES.map((bt: BossType) => (
                    <button
                      key={bt}
                      type="button"
                      onClick={() => {
                        if (isOnlineAdminDrawer && mpClient) {
                          mpClient.adminAction({ action: 'spawn_boss', bossType: bt });
                        } else {
                          sandboxMutate((eng, p) => {
                            eng.spawnBoss(bt, (p?.x ?? eng.config.width / 2) + 380, p?.y ?? eng.config.height / 2);
                          });
                        }
                      }}
                      className="py-1.5 px-2 rounded bg-rose-500/15 border border-rose-500/40 text-rose-700 dark:text-rose-200 hover:bg-rose-500/25 truncate"
                    >
                      + {BOSS_SPECS[bt].name}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-slate-500 dark:text-slate-400 font-semibold mb-1.5">Tools</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="sandbox-god-mode-btn"
                    onClick={() => {
                      if (isOnlineAdminDrawer && mpClient) {
                        mpClient.adminAction({ action: 'toggle_god' });
                      } else {
                        sandboxMutate((_eng, p) => {
                          const next = !sandboxCheatsRef.current.godMode;
                          sandboxCheatsRef.current.godMode = next;
                          if (p) {
                            p.godMode = next;
                            p.invincibleTimer = next ? 99999 : 0;
                            if (next) {
                              p.hp = p.maxHp;
                              p.kbVx = 0;
                              p.kbVy = 0;
                            }
                          }
                        });
                      }
                    }}
                    className={`py-1.5 px-2 rounded font-semibold ${
                      hud.invincible ? 'bg-sky-500 text-white' : 'bg-slate-100 dark:bg-slate-800'
                    }`}
                  >
                    <Shield className="w-3 h-3 inline mr-1" />
                    God Mode
                  </button>
                  <button
                    type="button"
                    data-testid="sandbox-infinite-hp-btn"
                    onClick={() => {
                      if (isOnlineAdminDrawer && mpClient) {
                        mpClient.adminAction({ action: 'toggle_inf_hp' });
                      } else {
                        sandboxMutate((_eng, p) => {
                          const next = !sandboxCheatsRef.current.infiniteHp;
                          sandboxCheatsRef.current.infiniteHp = next;
                          if (p) {
                            p.infiniteHp = next;
                            if (next) p.hp = p.maxHp;
                          }
                        });
                      }
                    }}
                    className={`py-1.5 px-2 rounded font-semibold ${
                      hud.infiniteHp ? 'bg-emerald-500 text-white' : 'bg-slate-100 dark:bg-slate-800'
                    }`}
                  >
                    Infinite HP
                  </button>
                  <button
                    type="button"
                    data-testid="sandbox-fast-reload-btn"
                    onClick={() => {
                      if (isOnlineAdminDrawer && mpClient) {
                        mpClient.adminAction({ action: 'toggle_fast_reload' });
                      } else {
                        sandboxMutate((_eng, p) => {
                          const next = !sandboxCheatsRef.current.infiniteAmmo;
                          sandboxCheatsRef.current.infiniteAmmo = next;
                          if (p) p.infiniteAmmo = next;
                        });
                      }
                    }}
                    className={`py-1.5 px-2 rounded font-semibold ${
                      hud.infiniteAmmo ? 'bg-amber-500 text-slate-950' : 'bg-slate-100 dark:bg-slate-800'
                    }`}
                  >
                    Fast Reload
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (isOnlineAdminDrawer && mpClient) {
                        mpClient.adminAction({ action: 'spawn_bot' });
                      } else {
                        handleSandboxBotCountChange(hud.botCount + 1);
                      }
                    }}
                    className="py-1.5 px-2 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold"
                  >
                    +1 Bot
                  </button>
                </div>
              </div>

              <div>
                <div className="text-slate-500 dark:text-slate-400 font-semibold mb-1.5">Speed & Map</div>
                <div className="flex gap-1.5 mb-2">
                  {[0.5, 1, 1.5, 2].map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => {
                        if (isOnlineAdminDrawer && mpClient) {
                          mpClient.adminAction({ action: 'set_speed', speed: spd });
                        } else {
                          sandboxMutate((eng) => {
                            eng.gameSpeed = spd;
                          });
                        }
                      }}
                      className={`flex-1 py-1.5 rounded font-mono font-bold ${
                        hud.gameSpeed === spd ? 'bg-sky-500 text-white' : 'bg-slate-100 dark:bg-slate-800'
                      }`}
                    >
                      <FastForward className="w-3 h-3 inline mr-0.5" />
                      {spd}x
                    </button>
                  ))}
                </div>
                {!online && (
                  <select
                    value={save.ui.mapTheme}
                    onChange={(e) =>
                      onUpdateSave((prev) => ({
                        ...prev,
                        ui: { ...prev.ui, mapTheme: e.target.value as MapTheme },
                      }))
                    }
                    className="w-full h-8 px-2 rounded bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 mb-2"
                  >
                    {(Object.keys(MAP_THEMES) as MapTheme[]).map((theme) => (
                      <option key={theme} value={theme}>
                        Map: {MAP_THEMES[theme].name}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (isOnlineAdminDrawer && mpClient) {
                      mpClient.adminAction({ action: 'reset_arena' });
                    } else {
                      sandboxMutate((eng) => {
                        eng.config.botCount = Math.max(0, Math.min(25, saveRef.current.sandboxBotCount ?? 0));
                        eng.initializeWorld(true);
                        const startId = testTankConfig ? testTankConfig.id : (startingTankId || 'tank');
                        const p = eng.spawnPlayer(
                          saveRef.current.playerName,
                          startId,
                          saveRef.current.selectedColor,
                          testTankConfig ?? saveRef.current.customTanks.find((t) => t.id === startId),
                        );
                        if (sandboxCheatsRef.current.godMode) {
                          p.godMode = true;
                          p.invincibleTimer = 99999;
                        }
                        if (sandboxCheatsRef.current.infiniteHp) {
                          p.infiniteHp = true;
                        }
                        if (sandboxCheatsRef.current.infiniteAmmo) {
                          p.infiniteAmmo = true;
                        }
                        if (p.godMode || p.infiniteHp) {
                          p.hp = p.maxHp;
                        }
                        playerIdRef.current = p.id;
                      });
                    }
                  }}
                  className="w-full py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center justify-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Arena</span>
                </button>
              </div>
            </>
          )}

          {/* Online Players & Moderation Section (Owner & Admins in custom hosted lobbies) */}
          {isOnlineAdminDrawer && mpClient && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-2">
              <div className="text-slate-500 dark:text-slate-400 font-semibold">
                Players & Moderation ({lobbyPlayersLive.length})
              </div>
              <div className="flex flex-col gap-1.5">
                {lobbyPlayersLive.map((lp) => {
                  const isMe = lp.id === mpClient.clientId;
                  const canModerate = !isMe && !lp.isOwner && (isOwnerLive || !lp.isAdmin);
                  return (
                    <div
                      key={lp.id}
                      className="p-2 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col gap-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold truncate">{lp.name}</span>
                        <span className="text-[10px] font-bold text-slate-500 shrink-0">
                          {lp.isOwner ? 'Host' : lp.isAdmin ? 'Admin' : isMe ? 'You' : 'Player'}
                        </span>
                      </div>
                      {canModerate && (
                        <div className="flex flex-wrap gap-1">
                          {isOwnerLive && (
                            <button
                              type="button"
                              onClick={() => mpClient.setAdmin(lp.id, !lp.isAdmin)}
                              className="px-2 py-1 rounded bg-sky-500/20 text-sky-700 dark:text-sky-200 font-bold text-[10px]"
                            >
                              {lp.isAdmin ? 'Remove Admin' : 'Make Admin'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => mpClient.kickPlayer(lp.id)}
                            className="px-2 py-1 rounded bg-amber-500/20 text-amber-700 dark:text-amber-200 font-bold text-[10px] flex items-center gap-0.5"
                          >
                            <UserX className="w-3 h-3" /> Kick
                          </button>
                          <button
                            type="button"
                            onClick={() => mpClient.banPlayer(lp.id)}
                            className="px-2 py-1 rounded bg-rose-500/20 text-rose-700 dark:text-rose-200 font-bold text-[10px] flex items-center gap-0.5"
                          >
                            <Ban className="w-3 h-3" /> Ban
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {bannedPlayersLive.length > 0 && (
                <div className="pt-1 flex flex-col gap-1">
                  <div className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                    Banned ({bannedPlayersLive.length})
                  </div>
                  {bannedPlayersLive.map((bp) => (
                    <div
                      key={bp.id}
                      className="flex items-center justify-between px-2 py-1.5 rounded bg-rose-500/10 border border-rose-500/25"
                    >
                      <span className="truncate font-semibold">{bp.name}</span>
                      <button
                        type="button"
                        onClick={() => mpClient.unbanPlayer(bp.id)}
                        className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[10px] font-bold"
                      >
                        Unban
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </aside>
      )}

      {/* Pause Modal */}
      {gameState === 'paused' && (
        <div className="fixed inset-0 z-40 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-2xl p-6 shadow-2xl flex flex-col gap-4 text-center">
            <h2 className="font-display text-2xl font-bold">Paused</h2>
            <div className="grid grid-cols-3 gap-2 text-xs bg-slate-100 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              <div>
                <div className="text-slate-500 dark:text-slate-400">Level</div>
                <div className="font-mono text-base font-bold tabular-nums">{hud.level}</div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Score</div>
                <div className="font-mono text-base font-bold text-sky-600 dark:text-sky-400 tabular-nums">
                  {hud.score.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Kills</div>
                <div className="font-mono text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {hud.kills}
                </div>
              </div>
            </div>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => setGameState('playing')}
                className="h-11 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-bold flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Resume</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  autoFireRef.current = !autoFireRef.current;
                  syncHudFromEngine();
                }}
                className="h-10 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-semibold flex items-center justify-center gap-2"
              >
                <Crosshair className="w-4 h-4" />
                <span>Auto-Fire: {hud.autoFire ? 'ON' : 'OFF'}</span>
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="h-10 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-semibold flex items-center justify-center gap-2"
              >
                <Settings className="w-4 h-4" />
                <span>Settings</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (online && mpClient) mpClient.leaveLobby();
                  if (onReturnToEditor && mode === 'test_arena') onReturnToEditor();
                  else onExitToMenu();
                }}
                className="h-10 rounded-xl bg-rose-500/15 border border-rose-500/40 hover:bg-rose-500/25 text-rose-700 dark:text-rose-200 text-sm font-semibold"
              >
                {mode === 'test_arena' ? 'Back to Editor' : 'Exit to Menu'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-Game Settings Overlay (opened from Pause menu) */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <SettingsModal
            save={save}
            onUpdateSave={onUpdateSave}
            onBack={() => setSettingsOpen(false)}
            backLabel="Back"
          />
        </div>
      )}

      {/* Game Over / Death Recap Modal */}
      {gameState === 'gameover' && deathSummary && !spectating && (
        <div className="fixed inset-0 z-40 bg-slate-950/65 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-2xl p-6 shadow-2xl flex flex-col gap-5 text-center">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-rose-500 mb-1">
                Game Over
              </div>
              <h2 className="font-display text-2xl font-bold">
                Eliminated by {deathSummary.killerName}
              </h2>
              <div className="mt-2 flex items-center justify-center">
                {deathSummary.killerType === 'bot' ? (
                  <span className="px-2.5 py-0.5 rounded-md bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-bold uppercase tracking-wide">
                    Bot
                  </span>
                ) : deathSummary.killerType === 'player' ? (
                  <span className="px-2.5 py-0.5 rounded-md bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-sky-500/30 text-[11px] font-bold uppercase tracking-wide">
                    Real Player
                  </span>
                ) : deathSummary.killerType === 'boss' ? (
                  <span className="px-2.5 py-0.5 rounded-md bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[11px] font-bold uppercase tracking-wide">
                    Boss
                  </span>
                ) : deathSummary.killerType === 'shape' ? (
                  <span className="px-2.5 py-0.5 rounded-md bg-orange-500/20 text-orange-700 dark:text-orange-300 border border-orange-500/30 text-[11px] font-bold uppercase tracking-wide">
                    Shape
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-md bg-rose-500/15 text-rose-600 dark:text-rose-300 text-[11px] font-bold uppercase tracking-wide">
                    Arena Hazard
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 bg-slate-100 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Score</div>
                <div className="font-mono text-lg font-bold text-sky-600 dark:text-sky-400 tabular-nums">
                  {deathSummary.score.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Level</div>
                <div className="font-mono text-lg font-bold tabular-nums">{deathSummary.level}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Kills</div>
                <div className="font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {deathSummary.kills}
                </div>
              </div>
            </div>

            {(mode === 'two_teams' || mode === 'four_teams') && hud.teamScores.length > 0 && (
              <div className="bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl p-3 text-left">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Team Kills
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-xs font-mono">
                  {hud.teamScores.map((ts) => (
                    <div key={ts.color} className="flex items-center justify-between px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                      <span
                        className="font-bold"
                        style={{ color: TEAM_COLORS[ts.color as keyof typeof TEAM_COLORS]?.fill ?? '#64748b' }}
                      >
                        {ts.color.toUpperCase()}
                      </span>
                      <span className="tabular-nums font-semibold">
                        {ts.kills} {ts.kills === 1 ? 'kill' : 'kills'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                data-start="true"
                onClick={handleRespawn}
                className="flex-1 h-11 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-bold flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Play Again</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSpectating(true);
                  setGameState('playing');
                }}
                className="h-11 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-semibold flex items-center justify-center gap-2"
              >
                <Eye className="w-4 h-4" />
                <span>Spectate</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (online && mpClient) mpClient.leaveLobby();
                  onExitToMenu();
                }}
                className="h-11 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-semibold"
              >
                Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Spectator Exit Pill */}
      {spectating && (
        <div className={`fixed top-24 left-1/2 -translate-x-1/2 z-30 pointer-events-auto flex items-center gap-2 rounded-xl px-4 py-2 ${hudCardClass}`}>
          <Eye className="w-4 h-4 text-sky-500" />
          <span className="text-xs font-semibold">Spectating</span>
          <button
            type="button"
            onClick={handleRespawn}
            className="ml-2 px-3 py-1 rounded-lg bg-sky-500 text-white text-xs font-bold hover:bg-sky-400"
          >
            Play
          </button>
        </div>
      )}
    </div>
  );
};

const EvolutionButton: React.FC<{
  tank: TankClassConfig;
  color: PlayerSaveData['selectedColor'];
  onSelect: () => void;
}> = ({ tank, color, onSelect }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (ctx) drawTankPreview(ctx, c.width, c.height, tank, color, -Math.PI / 6);
  }, [tank, color]);

  return (
    <button
      type="button"
      onClick={onSelect}
      className="flex flex-col items-center gap-0.5 p-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 transition-colors"
    >
      <canvas ref={ref} width={40} height={40} className="w-10 h-10" />
      <span className="text-[11px] font-bold truncate max-w-full">{tank.name}</span>
      <span className="text-[9px] text-slate-500 dark:text-slate-400">
        {tank.upgradesTo.length > 0 ? `${tank.upgradesTo.length} paths` : `Lv ${tank.unlockLevel}`}
      </span>
    </button>
  );
};
