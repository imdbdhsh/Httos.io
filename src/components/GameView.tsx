import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Eye,
  FastForward,
  GitBranch,
  Maximize2,
  MessageSquare,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Shield,
  Sliders,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine.ts';
import { ALL_BOSS_TYPES, BOSS_SPECS } from '../game/bosses.ts';
import {
  ALL_SHAPE_KINDS,
  MAP_THEMES,
  MAX_STAT_LEVEL,
  SHAPE_PRESET_LABELS,
  SHAPE_SPECS,
  STAT_DEFINITIONS,
  TEAM_COLORS,
} from '../game/constants.ts';
import { GameEngine } from '../game/engine.ts';
import { darkenHexColor } from '../game/physics.ts';
import { getAvailableEvolutions, setTankLevelDirectly, upgradeTankStat, xpRequiredForLevel } from '../game/progression.ts';
import { drawTankPreview, renderGameWorld } from '../game/renderer.ts';
import { ALL_TANK_LIST, TANK_CLASSES, getTankClass } from '../game/tanks.ts';
import type { MultiplayerClient, NetworkSnapshot } from '../network/multiplayerClient.ts';
import type {
  ArenaConfig,
  BossType,
  ChatMessage,
  GameMode,
  KillFeedItem,
  LeaderboardEntry,
  MapTheme,
  PlayerSaveData,
  ShapeKind,
  ShapeSpawnPreset,
  StatKey,
  TankClassConfig,
  TankEntity,
} from '../types/game.ts';
import { MobileControls } from './MobileControls.tsx';
import { TankUpgradeTree } from './TankUpgradeTree.tsx';

interface GameViewProps {
  mode: GameMode;
  online: boolean;
  onlineIsOwner?: boolean;
  mpClient: MultiplayerClient | null;
  onlineArenaConfig: ArenaConfig | null;
  onlineMyTankId: string | null;
  onlineChat: ChatMessage[];
  save: PlayerSaveData;
  testTankConfig?: TankClassConfig;
  onUpdateSave: (updater: (prev: PlayerSaveData) => PlayerSaveData) => void;
  onExitToMenu: () => void;
  onReturnToEditor?: () => void;
  onRecordMatch: (result: { score: number; level: number; kills: number; durationSec: number; tankName: string; mode: GameMode; online: boolean }) => void;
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
  upgradePoints: number;
  stats: TankEntity['stats'];
  evolutions: TankClassConfig[];
  leaderboard: LeaderboardEntry[];
  teamScores: Array<{ color: string; score: number; count: number }>;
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
  alive: boolean;
}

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
  mpClient,
  onlineArenaConfig,
  onlineMyTankId,
  onlineChat,
  save,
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
    score: number;
    level: number;
    kills: number;
    survivalSec: number;
  } | null>(null);

  const [sandboxOpen, setSandboxOpen] = useState(false);
  const [upgradeTreeOpen, setUpgradeTreeOpen] = useState(false);
  const upgradeTreeOpenRef = useRef(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [scoreboardExpanded, setScoreboardExpanded] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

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
    },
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

    setHud({
      hp: Math.round(p?.hp ?? 0),
      maxHp: Math.round(p?.maxHp ?? 50),
      xp: Math.round(p?.xp ?? 0),
      xpCurrentLevel: xpRequiredForLevel(lv),
      xpNextLevel: xpRequiredForLevel(Math.min(45, lv + 1)),
      level: lv,
      score: Math.round(p?.score ?? 0),
      kills: p?.kills ?? 0,
      classId: cls.id,
      className: cls.name,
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
          },
      evolutions: evos,
      leaderboard: engine.getLeaderboard(8),
      teamScores: engine.getTeamScores(),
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
      alive: Boolean(p && p.hp > 0),
    });
  }, [mpClient]);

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
      onGameStarted: ({ myTankId }) => {
        playerIdRef.current = myTankId;
        setDeathSummary(null);
        setSpectating(false);
        setGameState('playing');
      },
      onPlayerDied: (summary) => {
        setDeathSummary(summary);
        setGameState('gameover');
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

    const arenaConfig: ArenaConfig = online && onlineArenaConfig
      ? onlineArenaConfig
      : {
          mode,
          width: mode === 'test_arena' ? 1800 : mode === 'sandbox' ? 2600 : 3200,
          height: mode === 'test_arena' ? 1800 : mode === 'sandbox' ? 2600 : 3200,
          xpMultiplier: mode === 'sandbox' ? 2.5 : 1.25,
          shapeDensity: mode === 'sandbox' ? 1.1 : 1.15,
          shapePreset: saveRef.current.ui.shapePreset ?? 'standard',
          rareShapeMultiplier: saveRef.current.ui.rareShapeMultiplier ?? 1,
          botCount: mode === 'test_arena' ? 0 : mode === 'sandbox' ? savedSandboxBots : 11,
          botDifficulty: 'normal',
          bossEnabled: mode !== 'test_arena' && mode !== 'sandbox',
          friendlyFire: false,
          allowCustomTanks: true,
          teamColors: ['red', 'blue', 'green', 'purple', 'yellow', 'orange', 'cyan', 'pink', 'white', 'black'],
          obstaclesEnabled: mode === 'four_teams',
          mapTheme: resolveEffectiveMapTheme(saveRef.current.ui),
          levelCap: 45,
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
            kills: summary.kills,
            durationSec: summary.survivalSec,
            tankName: getTankClass(
              engine.tanks.find((t) => t.id === playerIdRef.current)?.classId ?? saveRef.current.selectedTankId,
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

    engine.customTanks = [...saveRef.current.customTanks];
    if (testTankConfig) {
      engine.customTanks.push(testTankConfig);
    }

    if (!online) {
      engine.initializeWorld(true);
      const startId = testTankConfig ? testTankConfig.id : saveRef.current.selectedTankId;
      const player = engine.spawnPlayer(
        saveRef.current.playerName,
        startId,
        saveRef.current.selectedColor,
        testTankConfig ?? saveRef.current.customTanks.find((t) => t.id === startId),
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
      const q = saveRef.current.graphics.renderQuality;
      const dpr = Math.min(window.devicePixelRatio || 1, 2) * q;
      canvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
      canvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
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
                autoTurretAngles: [],
                hitFlash: st.hitFlash,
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

          engine.shapes = snap.shapes.map((s) => ({
            ...s,
            vx: 0,
            vy: 0,
            angularVel: 0,
            damage: 10,
            xpValue: 10,
            scoreValue: 10,
            mass: 1,
            actionTimer: 0,
          }));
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
              slot.x = sp.x;
              slot.y = sp.y;
              slot.angle = sp.angle;
              slot.radius = sp.radius;
            } else {
              slot.active = false;
              slot.shape = undefined;
              slot.color = undefined;
            }
          }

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

      const q = saveRef.current.graphics.renderQuality;
      const dpr = Math.min(window.devicePixelRatio || 1, 2) * q;
      ctx.save();
      ctx.scale(dpr, dpr);
      renderGameWorld(ctx, window.innerWidth, window.innerHeight, {
        width: engine.config.width,
        height: engine.config.height,
        tanks: engine.tanks,
        shapes: engine.shapes,
        bosses: engine.bosses,
        obstacles: engine.obstacles,
        projectiles: engine.projectiles,
        particles: engine.particles,
        customTanks: engine.customTanks,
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
      } else if (e.key >= '1' && e.key <= '8') {
        const idx = Number(e.key);
        const def = STAT_DEFINITIONS.find((s) => s.index === idx);
        if (def && playerIdRef.current) {
          if (online && mpClient) {
            mpClient.sendUpgradeStat(def.key);
          } else if (engine.upgradePlayerStat(playerIdRef.current, def.key)) {
            syncHudFromEngine();
          }
        }
      } else if (online && e.code === 'Enter') {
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
  }, [mode, online, onlineArenaConfig, mpClient, testTankConfig, syncHudFromEngine]);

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
      mpClient.sendRespawn();
    } else if (engineRef.current) {
      const startId = testTankConfig ? testTankConfig.id : save.selectedTankId;
      const player = engineRef.current.spawnPlayer(
        save.playerName,
        startId,
        save.selectedColor,
        testTankConfig ?? save.customTanks.find((t) => t.id === startId),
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
  const xpProgress = hud.level >= 45 ? 1 : Math.max(0, Math.min(1, (hud.xp - hud.xpCurrentLevel) / xpSpan));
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
              {mode === 'sandbox' && (
                <button
                  type="button"
                  data-testid="open-sandbox-btn"
                  onClick={() => setSandboxOpen((v) => !v)}
                  className="px-2 py-0.5 rounded bg-sky-500 text-white font-sans font-bold hover:bg-sky-400 flex items-center gap-1"
                >
                  <Sliders className="w-3 h-3" />
                  <span>Sandbox</span>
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

          {/* Top-Center (Full width row on mobile, center column on desktop): 8 Big Colored Stat Upgrade Buttons + Boss Health */}
          <div className="order-3 col-span-2 sm:order-2 sm:flex-1 flex flex-col items-center gap-1.5 max-w-4xl min-w-0 mx-auto w-full">
            {/* Stat Upgrade Strip at Top of Screen */}
            <div
              data-testid="top-stat-bar"
              className={`pointer-events-auto w-full rounded-2xl p-2 ${hudCardClass}`}
            >
              <div className="flex items-center justify-between px-1 pb-1.5 text-xs font-bold">
                <span className="text-slate-700 dark:text-slate-200">Upgrades (1–8)</span>
                <span
                  data-testid="upgrade-points-badge"
                  className={`font-mono font-extrabold px-2 py-0.5 rounded-md ${
                    hud.upgradePoints > 0
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Points: {hud.upgradePoints}
                </span>
              </div>
              <div className="grid grid-cols-4 lg:grid-cols-8 gap-1.5">
                {STAT_DEFINITIONS.map((def) => {
                  const val = hud.stats[def.key] ?? 0;
                  const isMaxed = val >= MAX_STAT_LEVEL;
                  const canUpgrade = hud.upgradePoints > 0 && !isMaxed && hud.alive;
                  const borderHex = darkenHexColor(def.color, 0.28);
                  return (
                    <button
                      key={def.key}
                      type="button"
                      data-testid={`stat-btn-${def.key}`}
                      disabled={!canUpgrade}
                      onClick={() => handleUpgradeStat(def.key)}
                      title={`${def.label} — Level ${val}/${MAX_STAT_LEVEL}`}
                      style={{
                        backgroundColor: def.color,
                        backgroundImage:
                          'linear-gradient(180deg, rgba(255,255,255,0.12) 0%, rgba(0,0,0,0.28) 100%)',
                        borderColor: borderHex,
                      }}
                      className={`min-h-[54px] sm:min-h-[60px] px-2 py-1.5 rounded-xl border-2 text-left transition-all flex flex-col justify-between gap-1 min-w-0 text-white ${
                        canUpgrade
                          ? 'ring-2 ring-white/85 dark:ring-white/75 hover:brightness-110 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer shadow-md'
                          : isMaxed
                          ? 'opacity-95 cursor-default shadow-sm'
                          : 'opacity-80 cursor-default shadow-xs'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[10px] leading-none font-mono font-extrabold">
                        <span className="px-1.5 py-0.5 rounded bg-black/30 text-white">
                          {def.index}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-black/30 text-white tabular-nums">
                          {isMaxed ? 'MAX' : `Lv ${val}/${MAX_STAT_LEVEL}`}
                        </span>
                      </div>
                      <div className="text-[11px] sm:text-xs font-extrabold leading-tight truncate drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)]">
                        {def.label}
                      </div>
                      <div className="grid grid-cols-7 gap-[2px] w-full h-1.5">
                        {Array.from({ length: MAX_STAT_LEVEL }, (_, i) => (
                          <span
                            key={i}
                            className="rounded-[2px] h-full"
                            style={{
                              backgroundColor: i < val ? 'rgba(255,255,255,0.95)' : 'rgba(0,0,0,0.28)',
                            }}
                          />
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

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
            <div className="pointer-events-auto flex items-center gap-1.5">
              {online && (
                <button
                  type="button"
                  aria-label="Toggle Chat"
                  onClick={() => setChatOpen((v) => !v)}
                  className={`w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center ${hudCardClass}`}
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
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center ${hudCardClass}`}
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
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-lg hidden sm:flex items-center justify-center ${hudCardClass}`}
              >
                <Maximize2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Pause Game"
                onClick={() => setGameState((prev) => (prev === 'playing' ? 'paused' : 'playing'))}
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center ${hudCardClass}`}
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
                  <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-2 text-[11px] font-mono">
                    {hud.teamScores.map((ts) => (
                      <span key={ts.color} style={{ color: TEAM_COLORS[ts.color as keyof typeof TEAM_COLORS]?.fill ?? '#64748b' }}>
                        {ts.color.toUpperCase()}: {ts.score.toLocaleString()}
                      </span>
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

        {/* BOTTOM ROW: Centered Player Health / Level / Score + Right Minimap */}
        <div className="flex items-end justify-between gap-3">
          <div className="hidden sm:block sm:w-[132px]" />

          {/* Bottom-Center: Player Health, Level, XP & Score Bar */}
          <div className={`pointer-events-auto flex flex-col items-center gap-1.5 w-full max-w-sm mx-auto rounded-xl px-3 py-2 ${hudCardClass}`}>
            <div className="flex items-center justify-between w-full text-xs font-bold px-0.5">
              <span>
                Level {hud.level} · {hud.className}
              </span>
              <span className="font-mono tabular-nums">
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
            customTanks={save.customTanks}
            canSelect={hud.alive}
            sandboxBypass={mode === 'sandbox' && !online}
            onSelectClass={(classId) => {
              handleEvolve(classId);
              setUpgradeTreeOpen(false);
            }}
            onClose={() => setUpgradeTreeOpen(false)}
          />
        </div>
      )}

      {/* Online Chat Drawer */}
      {online && chatOpen && (
        <div className={`fixed left-4 top-28 z-30 w-72 rounded-xl p-3 flex flex-col gap-2 shadow-2xl ${hudCardClass}`}>
          <div className="flex items-center justify-between text-xs font-bold">
            <span>Chat</span>
            <button type="button" onClick={() => setChatOpen(false)} className="text-slate-500 hover:text-slate-900 dark:hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="h-36 overflow-y-auto flex flex-col gap-1 text-xs">
            {onlineChat.map((m) => (
              <div key={m.id} className="break-words">
                <span className="font-bold" style={{ color: TEAM_COLORS[m.teamColor].fill }}>
                  {m.sender}:{' '}
                </span>
                <span>{m.text}</span>
              </div>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!chatInput.trim() || !mpClient) return;
              mpClient.sendChat(chatInput.trim());
              setChatInput('');
            }}
            className="flex gap-1.5"
          >
            <input
              type="text"
              maxLength={140}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Message..."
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

      {/* Sandbox Control Drawer */}
      {mode === 'sandbox' && sandboxOpen && (
        <aside className="fixed left-3 top-14 z-30 w-80 max-h-[78vh] overflow-y-auto bg-white/95 dark:bg-slate-950/95 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-2xl p-4 shadow-2xl flex flex-col gap-3.5 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-sm">Sandbox</h3>
            <button type="button" onClick={() => setSandboxOpen(false)} className="text-slate-500 hover:text-slate-900 dark:hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Sandbox Bot Count Slider (0 Default) */}
          <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between font-semibold mb-1.5">
              <span>Bots</span>
              <span className="font-mono font-bold text-sky-600 dark:text-sky-400">{hud.botCount}</span>
            </div>
            {!online || onlineIsOwner ? (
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
                Only the host can change bots in this room.
              </p>
            )}
          </div>

          {!online && (
            <>
              <div>
                <div className="text-slate-500 dark:text-slate-400 font-semibold mb-1.5">Level</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 15, 30, 45].map((lv) => (
                    <button
                      key={lv}
                      type="button"
                      onClick={() =>
                        sandboxMutate((eng, p) => {
                          if (!p) return;
                          setTankLevelDirectly(p, lv, getTankClass(p.classId, eng.customTanks, p.customConfig));
                        })
                      }
                      className="py-1.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-mono font-bold"
                    >
                      Lv {lv}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    sandboxMutate((eng, p) => {
                      if (!p) return;
                      const cls = getTankClass(p.classId, eng.customTanks, p.customConfig);
                      p.upgradePoints = 56;
                      for (const def of STAT_DEFINITIONS) {
                        while (p.stats[def.key] < 7) upgradeTankStat(p, def.key, cls);
                      }
                    })
                  }
                  className="mt-1.5 w-full py-1.5 rounded bg-amber-500/20 border border-amber-500/50 text-amber-700 dark:text-amber-300 font-bold hover:bg-amber-500/30"
                >
                  Max All Stats
                </button>
              </div>

              <div>
                <div className="text-slate-500 dark:text-slate-400 font-semibold mb-1.5">Tank</div>
                <select
                  value={hud.classId}
                  onChange={(e) => handleEvolve(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                >
                  {ALL_TANK_LIST.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} (Tier {t.tier})
                    </option>
                  ))}
                  {save.customTanks.map((ct) => (
                    <option key={ct.id} value={ct.id}>
                      [Custom] {ct.name}
                    </option>
                  ))}
                </select>
              </div>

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

              <div>
                <div className="text-slate-500 dark:text-slate-400 font-semibold mb-1.5">Spawn Shapes</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {ALL_SHAPE_KINDS.map((kind: ShapeKind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() =>
                        sandboxMutate((eng, p) => {
                          const sx = p ? p.x + 180 : eng.config.width / 2;
                          const sy = p ? p.y : eng.config.height / 2;
                          eng.spawnRandomShape(kind, sx, sy);
                        })
                      }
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
                      onClick={() =>
                        sandboxMutate((eng, p) => {
                          eng.spawnBoss(bt, (p?.x ?? eng.config.width / 2) + 380, p?.y ?? eng.config.height / 2);
                        })
                      }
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
                    onClick={() =>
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
                      })
                    }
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
                    onClick={() =>
                      sandboxMutate((_eng, p) => {
                        const next = !sandboxCheatsRef.current.infiniteHp;
                        sandboxCheatsRef.current.infiniteHp = next;
                        if (p) {
                          p.infiniteHp = next;
                          if (next) {
                            p.hp = p.maxHp;
                          }
                        }
                      })
                    }
                    className={`py-1.5 px-2 rounded font-semibold ${
                      hud.infiniteHp ? 'bg-emerald-500 text-white' : 'bg-slate-100 dark:bg-slate-800'
                    }`}
                  >
                    Infinite HP
                  </button>
                  <button
                    type="button"
                    data-testid="sandbox-fast-reload-btn"
                    onClick={() =>
                      sandboxMutate((_eng, p) => {
                        const next = !sandboxCheatsRef.current.infiniteAmmo;
                        sandboxCheatsRef.current.infiniteAmmo = next;
                        if (p) p.infiniteAmmo = next;
                      })
                    }
                    className={`py-1.5 px-2 rounded font-semibold ${
                      hud.infiniteAmmo ? 'bg-amber-500 text-slate-950' : 'bg-slate-100 dark:bg-slate-800'
                    }`}
                  >
                    Fast Reload
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSandboxBotCountChange(hud.botCount + 1)}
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
                      onClick={() =>
                        sandboxMutate((eng) => {
                          eng.gameSpeed = spd;
                        })
                      }
                      className={`flex-1 py-1.5 rounded font-mono font-bold ${
                        hud.gameSpeed === spd ? 'bg-sky-500 text-white' : 'bg-slate-100 dark:bg-slate-800'
                      }`}
                    >
                      <FastForward className="w-3 h-3 inline mr-0.5" />
                      {spd}x
                    </button>
                  ))}
                </div>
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
                <button
                  type="button"
                  onClick={() =>
                    sandboxMutate((eng) => {
                      eng.config.botCount = Math.max(0, Math.min(25, saveRef.current.sandboxBotCount ?? 0));
                      eng.initializeWorld(true);
                      const startId = saveRef.current.selectedTankId;
                      const p = eng.spawnPlayer(
                        saveRef.current.playerName,
                        startId,
                        saveRef.current.selectedColor,
                        saveRef.current.customTanks.find((t) => t.id === startId),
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
                    })
                  }
                  className="w-full py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center justify-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Arena</span>
                </button>
              </div>
            </>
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

      {/* Game Over / Death Recap Modal */}
      {gameState === 'gameover' && deathSummary && !spectating && (
        <div className="fixed inset-0 z-40 bg-slate-950/65 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-2xl p-6 shadow-2xl flex flex-col gap-5 text-center">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-rose-500 mb-1">
                Game Over
              </div>
              <h2 className="font-display text-2xl font-bold">
                Destroyed by {deathSummary.killerName}
              </h2>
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
