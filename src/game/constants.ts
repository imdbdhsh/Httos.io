import type {
  AudioSettings,
  ControlSettings,
  GraphicsSettings,
  MapTheme,
  PlayerSaveData,
  ShapeKind,
  ShapeSpawnPreset,
  StatKey,
  TeamColorId,
  UiPreferences,
} from '../types/game.ts';

export const GAME_VERSION = '2.0.0';

/**
 * Internal tunable physics constants.
 * Designed for smooth, floaty momentum with responsive aiming.
 */
export const PHYSICS_CONFIG = {
  fixedDt: 1 / 60,
  maxFrameDt: 0.1,
  maxSubsteps: 6,
  baseMoveSpeed: 196,
  moveSpeedPerStat: 19,
  levelSpeedDragFactor: 0.004,
  tankAccelFactor: 4.1,
  tankDragRate: 3.0,
  tankTurnRate: 13.5,
  wallBounce: 0.26,
  knockbackImpulseScale: 1.45,
  knockbackBaseImpulse: 26,
  knockbackBlendRate: 9.0,
  tankBodyPushForce: 90,
  projectileSpeedScale: 0.88,
  projectileDragRate: 0.16,
  trapDragRate: 2.5,
  droneAccelFactor: 3.3,
  shapeDragRate: 0.65,
  crasherAccel: 240,
  sentryAccel: 190,
};

export const TEAM_COLORS: Record<
  TeamColorId,
  { name: string; fill: string; stroke: string; glow: string; text: string }
> = {
  red: { name: 'Red', fill: '#ef4444', stroke: '#991b1b', glow: 'rgba(239,68,68,0.35)', text: '#fca5a5' },
  blue: { name: 'Blue', fill: '#38bdf8', stroke: '#0369a1', glow: 'rgba(56,189,248,0.35)', text: '#7dd3fc' },
  green: { name: 'Green', fill: '#22c55e', stroke: '#15803d', glow: 'rgba(34,197,94,0.35)', text: '#86efac' },
  purple: { name: 'Purple', fill: '#a855f7', stroke: '#6b21a8', glow: 'rgba(168,85,247,0.35)', text: '#d8b4fe' },
  yellow: { name: 'Yellow', fill: '#eab308', stroke: '#a16207', glow: 'rgba(234,179,8,0.35)', text: '#fde047' },
  orange: { name: 'Orange', fill: '#f97316', stroke: '#c2410c', glow: 'rgba(249,115,22,0.35)', text: '#fdba74' },
  cyan: { name: 'Cyan', fill: '#06b6d4', stroke: '#0e7490', glow: 'rgba(6,182,212,0.35)', text: '#67e8f9' },
  pink: { name: 'Pink', fill: '#ec4899', stroke: '#9d174d', glow: 'rgba(236,72,153,0.35)', text: '#f9a8d4' },
  white: { name: 'White', fill: '#f1f5f9', stroke: '#64748b', glow: 'rgba(241,245,249,0.3)', text: '#f8fafc' },
  black: { name: 'Black', fill: '#334155', stroke: '#0f172a', glow: 'rgba(51,65,85,0.45)', text: '#94a3b8' },
};

export const ALL_TEAM_COLOR_IDS: TeamColorId[] = [
  'red',
  'blue',
  'green',
  'purple',
  'yellow',
  'orange',
  'cyan',
  'pink',
  'white',
  'black',
];

export const MAP_THEMES: Record<
  MapTheme,
  {
    name: string;
    bg: string;
    outerBg: string;
    grid: string;
    border: string;
    showGrid: boolean;
    neonGlow: boolean;
  }
> = {
  classic: {
    name: 'Light',
    bg: '#f1f5f9',
    outerBg: '#dbe4f0',
    grid: 'rgba(15, 23, 42, 0.075)',
    border: '#94a3b8',
    showGrid: true,
    neonGlow: false,
  },
  dark: {
    name: 'Dark',
    bg: '#0f172a',
    outerBg: '#020617',
    grid: 'rgba(148, 163, 184, 0.09)',
    border: '#334155',
    showGrid: true,
    neonGlow: false,
  },
  neon: {
    name: 'Neon',
    bg: '#070b14',
    outerBg: '#03050a',
    grid: 'rgba(56, 189, 248, 0.14)',
    border: '#0284c7',
    showGrid: true,
    neonGlow: true,
  },
  minimal: {
    name: 'Slate',
    bg: '#1e293b',
    outerBg: '#0f172a',
    grid: 'rgba(255, 255, 255, 0.04)',
    border: '#475569',
    showGrid: true,
    neonGlow: false,
  },
  gridless: {
    name: 'Gridless',
    bg: '#111827',
    outerBg: '#030712',
    grid: 'transparent',
    border: '#374151',
    showGrid: false,
    neonGlow: false,
  },
};

export const STAT_DEFINITIONS: Array<{
  key: StatKey;
  index: number;
  label: string;
  shortLabel: string;
  color: string;
}> = [
  { key: 'healthRegen', index: 1, label: 'Health Regen', shortLabel: 'Regen', color: '#f97316' },
  { key: 'maxHealth', index: 2, label: 'Max Health', shortLabel: 'Max HP', color: '#ec4899' },
  { key: 'bodyDamage', index: 3, label: 'Body Damage', shortLabel: 'Body Dmg', color: '#a855f7' },
  { key: 'bulletSpeed', index: 4, label: 'Bullet Speed', shortLabel: 'B. Speed', color: '#38bdf8' },
  { key: 'bulletPenetration', index: 5, label: 'Bullet Penetration', shortLabel: 'B. Pen', color: '#eab308' },
  { key: 'bulletDamage', index: 6, label: 'Bullet Damage', shortLabel: 'B. Dmg', color: '#ef4444' },
  { key: 'reload', index: 7, label: 'Reload', shortLabel: 'Reload', color: '#22c55e' },
  { key: 'movementSpeed', index: 8, label: 'Movement Speed', shortLabel: 'Speed', color: '#06b6d4' },
];

export const HEALER_STAT_DEFINITIONS: Array<{
  key: StatKey;
  index: number;
  label: string;
  shortLabel: string;
  color: string;
}> = [
  { key: 'healingPower', index: 1, label: 'Healing Power', shortLabel: 'Heal', color: '#16a34a' },
  { key: 'reload', index: 2, label: 'Reload', shortLabel: 'Reload', color: '#22c55e' },
  { key: 'bulletDamage', index: 3, label: 'Bullet Damage', shortLabel: 'B. Dmg', color: '#ef4444' },
  { key: 'bodyDamage', index: 4, label: 'Body Damage', shortLabel: 'Body Dmg', color: '#a855f7' },
  { key: 'maxHealth', index: 5, label: 'Health', shortLabel: 'Health', color: '#ec4899' },
  { key: 'healthRegen', index: 6, label: 'Health Regeneration', shortLabel: 'Regen', color: '#f97316' },
];

export const MAX_STAT_LEVEL = 7;
export const MIN_CUSTOM_STAT_CAP = 1;
export const MAX_CUSTOM_STAT_CAP = 15;

export const ALL_STAT_DEFINITIONS: Array<{
  key: StatKey;
  index: number;
  label: string;
  shortLabel: string;
  color: string;
}> = [
  { key: 'healthRegen', index: 1, label: 'Health Regen', shortLabel: 'Regen', color: '#f97316' },
  { key: 'maxHealth', index: 2, label: 'Max Health', shortLabel: 'Max HP', color: '#ec4899' },
  { key: 'bodyDamage', index: 3, label: 'Body Damage', shortLabel: 'Body Dmg', color: '#a855f7' },
  { key: 'bulletSpeed', index: 4, label: 'Bullet Speed', shortLabel: 'B. Speed', color: '#38bdf8' },
  { key: 'bulletPenetration', index: 5, label: 'Bullet Penetration', shortLabel: 'B. Pen', color: '#eab308' },
  { key: 'bulletDamage', index: 6, label: 'Bullet Damage', shortLabel: 'B. Dmg', color: '#ef4444' },
  { key: 'reload', index: 7, label: 'Reload', shortLabel: 'Reload', color: '#22c55e' },
  { key: 'movementSpeed', index: 8, label: 'Movement Speed', shortLabel: 'Speed', color: '#06b6d4' },
  { key: 'healingPower', index: 9, label: 'Bullet Healing Power', shortLabel: 'Heal', color: '#16a34a' },
];

export function getStatCapForTank(
  tankClass: { statCapOverride?: number; statCaps?: Partial<Record<StatKey, number>> } | undefined,
  stat: StatKey,
): number {
  const specific = tankClass?.statCaps?.[stat];
  if (typeof specific === 'number' && Number.isFinite(specific)) {
    return Math.max(MIN_CUSTOM_STAT_CAP, Math.min(MAX_CUSTOM_STAT_CAP, Math.round(specific)));
  }
  const base = tankClass?.statCapOverride;
  if (typeof base === 'number' && Number.isFinite(base)) {
    return Math.max(MIN_CUSTOM_STAT_CAP, Math.min(MAX_CUSTOM_STAT_CAP, Math.round(base)));
  }
  return MAX_STAT_LEVEL;
}

export function getActiveStatDefinitions(
  tankClass: { isHealer?: boolean; enabledUpgrades?: StatKey[] } | undefined,
): Array<{ key: StatKey; index: number; label: string; shortLabel: string; color: string }> {
  if (tankClass?.enabledUpgrades && Array.isArray(tankClass.enabledUpgrades)) {
    const allowed = new Set<StatKey>(tankClass.enabledUpgrades);
    const list = ALL_STAT_DEFINITIONS.filter((d) => allowed.has(d.key));
    return list.map((d, i) => ({ ...d, index: i + 1 }));
  }
  return tankClass?.isHealer ? HEALER_STAT_DEFINITIONS : STAT_DEFINITIONS;
}

export const MAX_PLAYER_LEVEL = 120;
export const HARD_MAX_PLAYER_LEVEL = 500;
export const DEFAULT_CONFIGURED_LEVEL_LIMIT = 120;
export const CLASSIC_LEVEL_LIMIT = 45;
export const LEVEL_LIMIT_PRESETS = [45, 60, 75, 90, 120] as const;

export const DEFAULT_STOCK_PACK_ID = 'pack_stock_defaults';
export const DEFAULT_STOCK_PACK_NAME = 'Default Tanks';

export const PROGRESSION_TIERS: Array<{ tier: number; label: string; unlockLevel: number }> = [
  { tier: 0, label: 'Starter', unlockLevel: 1 },
  { tier: 1, label: 'Tier 1', unlockLevel: 15 },
  { tier: 2, label: 'Tier 2', unlockLevel: 30 },
  { tier: 3, label: 'Tier 3', unlockLevel: 45 },
  { tier: 4, label: 'Tier 4', unlockLevel: 60 },
  { tier: 5, label: 'Tier 5', unlockLevel: 75 },
  { tier: 6, label: 'Tier 6', unlockLevel: 90 },
  { tier: 7, label: 'Tier 7', unlockLevel: 105 },
  { tier: 8, label: 'Tier 8', unlockLevel: 120 },
];

/** Default bot-lobby arena dimensions (2x width and 2x height vs legacy 2200/3000/4200). */
export const DEFAULT_ARENA_SIZES = {
  small: 4400,
  medium: 6000,
  large: 8400,
} as const;

/** Default bot counts reduced by 2 across all default bot-containing lobbies. */
export const DEFAULT_BOT_COUNTS = {
  fallback: 4, // was 6
  ffa: 6, // was 8
  two_teams: 6, // was 8
  four_teams: 10, // was 12
  offline: 9, // was 11
  menuPreview: 5, // was 7
  sandbox: 0, // unchanged
} as const;

export interface ShapeSpec {
  name: string;
  sides: number;
  radius: number;
  hp: number;
  damage: number;
  xp: number;
  score: number;
  color: string;
  spawnWeight: number;
  mass: number;
  isRare?: boolean;
  isShiny?: boolean;
}

export const SHAPE_SPECS: Record<ShapeKind, ShapeSpec> = {
  egg: {
    name: 'Egg',
    sides: 12,
    radius: 10,
    hp: 6,
    damage: 4,
    xp: 6,
    score: 5,
    color: '#e2e8f0',
    spawnWeight: 22,
    mass: 0.65,
  },
  square: {
    name: 'Square',
    sides: 4,
    radius: 17,
    hp: 16,
    damage: 8,
    xp: 12,
    score: 10,
    color: '#facc15',
    spawnWeight: 38,
    mass: 1.0,
  },
  triangle: {
    name: 'Triangle',
    sides: 3,
    radius: 21,
    hp: 36,
    damage: 11,
    xp: 30,
    score: 25,
    color: '#fb7185',
    spawnWeight: 22,
    mass: 1.25,
  },
  pentagon: {
    name: 'Pentagon',
    sides: 5,
    radius: 30,
    hp: 115,
    damage: 16,
    xp: 145,
    score: 130,
    color: '#6366f1',
    spawnWeight: 11,
    mass: 2.0,
  },
  beta_pentagon: {
    name: 'Beta Pentagon',
    sides: 5,
    radius: 48,
    hp: 450,
    damage: 24,
    xp: 650,
    score: 600,
    color: '#4f46e5',
    spawnWeight: 2.8,
    mass: 3.6,
  },
  alpha_pentagon: {
    name: 'Alpha Pentagon',
    sides: 5,
    radius: 74,
    hp: 1800,
    damage: 36,
    xp: 3200,
    score: 3000,
    color: '#3730a3',
    spawnWeight: 0.9,
    mass: 7.0,
  },
  hexagon: {
    name: 'Hexagon',
    sides: 6,
    radius: 38,
    hp: 310,
    damage: 20,
    xp: 340,
    score: 310,
    color: '#14b8a6',
    spawnWeight: 4.5,
    mass: 2.8,
  },
  heptagon: {
    name: 'Heptagon',
    sides: 7,
    radius: 52,
    hp: 740,
    damage: 28,
    xp: 960,
    score: 900,
    color: '#8b5cf6',
    spawnWeight: 1.8,
    mass: 4.6,
  },
  octagon: {
    name: 'Octagon',
    sides: 8,
    radius: 66,
    hp: 1380,
    damage: 34,
    xp: 1950,
    score: 1850,
    color: '#f59e0b',
    spawnWeight: 1.0,
    mass: 6.2,
  },
  crasher: {
    name: 'Crasher',
    sides: 3,
    radius: 13,
    hp: 24,
    damage: 14,
    xp: 22,
    score: 20,
    color: '#f43f5e',
    spawnWeight: 1.6,
    mass: 0.9,
  },
  sentry_crasher: {
    name: 'Sentry Crasher',
    sides: 3,
    radius: 20,
    hp: 95,
    damage: 18,
    xp: 165,
    score: 150,
    color: '#e11d48',
    spawnWeight: 0.9,
    mass: 1.5,
    isRare: true,
  },
  shiny_square: {
    name: 'Shiny Square',
    sides: 4,
    radius: 19,
    hp: 40,
    damage: 8,
    xp: 240,
    score: 250,
    color: '#4ade80',
    spawnWeight: 0.75,
    mass: 1.1,
    isRare: true,
    isShiny: true,
  },
  shiny_triangle: {
    name: 'Shiny Triangle',
    sides: 3,
    radius: 23,
    hp: 85,
    damage: 11,
    xp: 620,
    score: 650,
    color: '#34d399',
    spawnWeight: 0.5,
    mass: 1.3,
    isRare: true,
    isShiny: true,
  },
  shiny_pentagon: {
    name: 'Shiny Pentagon',
    sides: 5,
    radius: 34,
    hp: 280,
    damage: 16,
    xp: 3400,
    score: 3600,
    color: '#22c55e',
    spawnWeight: 0.25,
    mass: 2.2,
    isRare: true,
    isShiny: true,
  },
  green_gem: {
    name: 'Green Gem',
    sides: 6,
    radius: 24,
    hp: 95,
    damage: 6,
    xp: 1350,
    score: 1600,
    color: '#10b981',
    spawnWeight: 0.55,
    mass: 1.4,
    isRare: true,
    isShiny: true,
  },
};

export const ALL_SHAPE_KINDS = Object.keys(SHAPE_SPECS) as ShapeKind[];

export const SHAPE_PRESET_LABELS: Record<ShapeSpawnPreset, string> = {
  standard: 'All Shapes',
  classic_only: 'Classic Only',
  abundant_rare: 'High Shiny & Rare',
  heavy_polygons: 'Heavy Polygons',
};

export function createGraphicsPreset(preset: GraphicsSettings['preset']): GraphicsSettings {
  if (preset === 'low') {
    return {
      preset: 'low',
      renderQuality: 0.75,
      antiAliasing: false,
      shadows: false,
      particles: false,
      bulletTrails: false,
      damageEffects: true,
      deathAnimations: false,
      backgroundGrid: true,
      shapeAnimations: false,
      screenShake: false,
      glow: false,
      transparency: false,
      fpsLimit: 60,
      showFps: true,
      showPing: true,
      reduceBackground: true,
      limitParticles: false,
      simplifiedProjectiles: true,
      reducedEffects: true,
      lowMemoryMode: true,
      lowDetailMode: true,
      customResolutionEnabled: false,
      customResolutionWidth: 1280,
      customResolutionHeight: 720,
    };
  }
  if (preset === 'medium') {
    return {
      preset: 'medium',
      renderQuality: 1,
      antiAliasing: true,
      shadows: false,
      particles: false,
      bulletTrails: false,
      damageEffects: true,
      deathAnimations: true,
      backgroundGrid: true,
      shapeAnimations: true,
      screenShake: true,
      glow: false,
      transparency: true,
      fpsLimit: 60,
      showFps: true,
      showPing: true,
      reduceBackground: false,
      limitParticles: false,
      simplifiedProjectiles: false,
      reducedEffects: false,
      lowMemoryMode: false,
      lowDetailMode: false,
      customResolutionEnabled: false,
      customResolutionWidth: 1280,
      customResolutionHeight: 720,
    };
  }
  if (preset === 'ultra') {
    return {
      preset: 'ultra',
      renderQuality: 1.25,
      antiAliasing: true,
      shadows: true,
      particles: false,
      bulletTrails: true,
      damageEffects: true,
      deathAnimations: true,
      backgroundGrid: true,
      shapeAnimations: true,
      screenShake: true,
      glow: true,
      transparency: true,
      fpsLimit: 0,
      showFps: true,
      showPing: true,
      reduceBackground: false,
      limitParticles: false,
      simplifiedProjectiles: false,
      reducedEffects: false,
      lowMemoryMode: false,
      lowDetailMode: false,
      customResolutionEnabled: false,
      customResolutionWidth: 1280,
      customResolutionHeight: 720,
    };
  }
  return {
    preset: 'high',
    renderQuality: 1,
    antiAliasing: true,
    shadows: true,
    particles: false,
    bulletTrails: true,
    damageEffects: true,
    deathAnimations: true,
    backgroundGrid: true,
    shapeAnimations: true,
    screenShake: true,
    glow: true,
    transparency: true,
    fpsLimit: 0,
    showFps: true,
    showPing: true,
    reduceBackground: false,
    limitParticles: false,
    simplifiedProjectiles: false,
    reducedEffects: false,
    lowMemoryMode: false,
    lowDetailMode: false,
    customResolutionEnabled: false,
    customResolutionWidth: 1280,
    customResolutionHeight: 720,
  };
}

export const DEFAULT_CONTROLS: ControlSettings = {
  moveUp: 'KeyW',
  moveDown: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  altFire: 'Space',
  autoFireToggle: 'KeyE',
  minimapToggle: 'KeyM',
  scoreboardToggle: 'Tab',
  pauseKey: 'Escape',
  mouseSensitivity: 1,
  mobileJoystickSize: 116,
  mobileTouchSensitivity: 1,
  mobileHudOpacity: 0.82,
  mobileButtonScale: 1,
  forceMobileControls: false,
};

export const DEFAULT_AUDIO: AudioSettings = {
  masterEnabled: true,
  sfxVolume: 0.55,
  musicVolume: 0.25,
};

export const DEFAULT_UI_PREFS: UiPreferences = {
  uiTheme: 'light',
  showMinimap: true,
  showLeaderboard: true,
  showKillFeed: true,
  showTeammateNames: true,
  colorblindPattern: 'none',
  mapTheme: 'classic',
  shapePreset: 'standard',
  rareShapeMultiplier: 1,
};

export const BOSS_SPAWN_COOLDOWN_SEC = 20 * 60; // 20 minutes

export const DEFAULT_SAVE_DATA: PlayerSaveData = {
  playerName: 'Player',
  selectedTankId: 'tank',
  selectedColor: 'blue',
  selectedMode: 'ffa',
  sandboxBotCount: 0,
  customTanks: [],
  packs: [],
  activePackId: null,
  loadedPackIds: [],
  sandboxConfiguredLevelLimit: DEFAULT_CONFIGURED_LEVEL_LIMIT,
  sandboxLevelCapEnabled: true,
  sandboxInstantMax: false,
  graphics: createGraphicsPreset('high'),
  controls: DEFAULT_CONTROLS,
  audio: DEFAULT_AUDIO,
  ui: DEFAULT_UI_PREFS,
  stats: {
    totalKills: 0,
    totalDeaths: 0,
    highScore: 0,
    gamesPlayed: 0,
  },
  matchHistory: [],
  lastMatchXp: 0,
  lastMatchLevel: 1,
};
