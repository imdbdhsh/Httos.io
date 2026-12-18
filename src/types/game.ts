export type GameMode = 'ffa' | 'two_teams' | 'four_teams' | 'sandbox' | 'test_arena';

export type TeamColorId =
  | 'red'
  | 'blue'
  | 'green'
  | 'purple'
  | 'yellow'
  | 'orange'
  | 'cyan'
  | 'pink'
  | 'white'
  | 'black';

export type ColorblindPattern = 'none' | 'stripes' | 'dots' | 'crosshatch' | 'chevron';

export type MapTheme = 'classic' | 'dark' | 'neon' | 'minimal' | 'gridless';

export type UiTheme = 'light' | 'dark';

export type ShapeSpawnPreset = 'standard' | 'classic_only' | 'abundant_rare' | 'heavy_polygons';

export type BodyShape = 'circle' | 'square' | 'triangle' | 'pentagon' | 'hexagon' | 'star';

export type BarrelShape =
  | 'rect'
  | 'trapezoid'
  | 'flared'
  | 'auto_turret'
  | 'drone_spawner'
  | 'twin_rail'
  | 'rounded'
  | 'gatling';

export type BulletShape = 'circle' | 'square' | 'triangle' | 'pentagon' | 'star' | 'diamond';

export type ProjectileType =
  | 'bullet'
  | 'rocket'
  | 'drone'
  | 'trap'
  | 'minion'
  | 'swarm'
  | 'missile';

export type WeaponBehavior = 'standard' | 'homing' | 'split' | 'boomer' | 'thruster' | 'stealth_shot';

export type StatKey =
  | 'healthRegen'
  | 'maxHealth'
  | 'bodyDamage'
  | 'bulletSpeed'
  | 'bulletPenetration'
  | 'bulletDamage'
  | 'reload'
  | 'movementSpeed';

export type BotPersonality = 'aggressive' | 'defensive' | 'passive' | 'sniper' | 'hunter' | 'balanced';
export type BotDifficulty = 'easy' | 'normal' | 'hard' | 'expert';

export type ShapeKind =
  | 'egg'
  | 'square'
  | 'triangle'
  | 'pentagon'
  | 'beta_pentagon'
  | 'alpha_pentagon'
  | 'hexagon'
  | 'heptagon'
  | 'octagon'
  | 'crasher'
  | 'sentry_crasher'
  | 'shiny_square'
  | 'shiny_triangle'
  | 'shiny_pentagon'
  | 'green_gem';

export type BossType =
  | 'guardian'
  | 'summoner'
  | 'destroyer_boss'
  | 'overlord_king'
  | 'fortress'
  | 'colossus';

export interface BarrelConfig {
  id: string;
  angleOffset: number; // radians relative to tank facing
  offsetX: number; // forward offset multiplier or px
  offsetY: number; // lateral offset px
  length: number;
  width: number;
  shape: BarrelShape;
  color?: string;
  delay: number; // 0..1 phase offset in reload cycle
  projectileType: ProjectileType;
  weaponBehavior: WeaponBehavior;
  damageMultiplier: number;
  reloadTime: number; // seconds base
  bulletSpeed: number; // px/s base
  bulletSize: number; // radius px
  bulletLifespan: number; // seconds
  penetration: number; // base health of projectile
  recoil: number; // impulse
  spread: number; // radians
  burstCount: number;
  projectileCount: number; // pellets per shot
  autoFire: boolean;
  isAutoTurret?: boolean;
  maxDrones?: number;
  bulletShape?: BulletShape;
  bulletColor?: string;
  bulletTrail?: boolean;
  bulletKnockback?: number;
  bulletSpin?: number;
}

export interface TankClassConfig {
  id: string;
  name: string;
  description: string;
  tier: number;
  unlockLevel: number;
  parentIds: string[];
  upgradesTo: string[];
  bodyShape: BodyShape;
  bodySize: number; // radius px (default 24)
  speedMultiplier: number;
  healthMultiplier: number;
  regenMultiplier: number;
  bodyDamageMultiplier: number;
  fovMultiplier: number;
  stealthFactor: number; // 0 = visible, 1 = full stealth when stationary
  color?: string;
  barrels: BarrelConfig[];
  isCustom?: boolean;
  createdAt?: number;
}

export type TankStats = Record<StatKey, number>;

export interface TankEntity {
  id: string;
  name: string;
  isPlayer: boolean;
  isBot: boolean;
  isRemote?: boolean;
  botPersonality?: BotPersonality;
  botDifficulty?: BotDifficulty;
  teamId: string; // 'ffa-1' or team color id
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
  deaths: number;
  upgradePoints: number;
  stats: TankStats;
  barrelTimers: number[];
  barrelBurstLeft: number[];
  barrelBurstTimer: number[];
  autoTurretAngles: number[];
  hitFlash: number;
  opacity: number; // for stalker/manager stealth
  idleTime: number;
  invincibleTimer: number;
  godMode?: boolean;
  infiniteHp?: boolean;
  infiniteAmmo?: boolean;
  autoFire: boolean;
  autoSpin: boolean;
  firing: boolean;
  altFiring: boolean;
  aimWorldX: number;
  aimWorldY: number;
  moveX: number;
  moveY: number;
  lastDamagedById?: string;
  lastDamagedByName?: string;
  spawnTime: number;
  kbVx?: number;
  kbVy?: number;
  prevX?: number;
  prevY?: number;
  prevAngle?: number;
  // Interpolation targets for network clients
  targetX?: number;
  targetY?: number;
  targetAngle?: number;
}

export interface ProjectileEntity {
  id: string;
  active: boolean;
  ownerId: string;
  teamId: string;
  teamColor: TeamColorId;
  type: ProjectileType;
  behavior: WeaponBehavior;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage: number;
  age: number;
  lifespan: number;
  speed: number;
  knockback: number;
  hitFlash: number;
  barrelIdx: number;
  shape?: BulletShape;
  color?: string;
  trail?: boolean;
  spin?: number;
  hitTargets?: Map<string, number>;
  targetX?: number;
  targetY?: number;
  subFireTimer?: number;
  prevX?: number;
  prevY?: number;
  prevAngle?: number;
}

export interface ShapeEntity {
  id: string;
  kind: ShapeKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  angularVel: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage: number;
  xpValue: number;
  scoreValue: number;
  color: string;
  sides: number;
  hitFlash: number;
  mass?: number;
  actionTimer?: number;
  prevX?: number;
  prevY?: number;
  prevAngle?: number;
}

export interface BossEntity {
  id: string;
  type: BossType;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage: number;
  xpReward: number;
  scoreReward: number;
  color: string;
  phase: number;
  attackTimer: number;
  telegraphTimer: number;
  telegraphType: string;
  hitFlash: number;
  turretAngles: number[];
  prevX?: number;
  prevY?: number;
  prevAngle?: number;
}

export interface ObstacleEntity {
  id: string;
  x: number;
  y: number;
  radius: number;
  sides: number;
  color: string;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
  age: number;
  lifespan: number;
}

export interface KillFeedItem {
  id: string;
  killerName: string;
  victimName: string;
  weaponName: string;
  timestamp: number;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  score: number;
  level: number;
  kills: number;
  classId: string;
  teamColor: TeamColorId;
}

export interface GraphicsSettings {
  preset: 'low' | 'medium' | 'high' | 'ultra';
  renderQuality: number; // 0.5 to 1.5
  antiAliasing: boolean;
  shadows: boolean;
  particles: boolean;
  bulletTrails: boolean;
  damageEffects: boolean;
  deathAnimations: boolean;
  backgroundGrid: boolean;
  shapeAnimations: boolean;
  screenShake: boolean;
  glow: boolean;
  transparency: boolean;
  fpsLimit: 0 | 30 | 60 | 120;
  showFps: boolean;
  showPing: boolean;
  reduceBackground: boolean;
  limitParticles: boolean;
  simplifiedProjectiles: boolean;
  reducedEffects: boolean;
  lowMemoryMode: boolean;
}

export interface ControlSettings {
  moveUp: string;
  moveDown: string;
  moveLeft: string;
  moveRight: string;
  altFire: string;
  autoFireToggle: string;
  minimapToggle: string;
  scoreboardToggle: string;
  pauseKey: string;
  mouseSensitivity: number;
  mobileJoystickSize: number; // 80..160
  mobileTouchSensitivity: number; // 0.5..2.0
  mobileHudOpacity: number; // 0.3..1.0
  mobileButtonScale: number; // 0.7..1.4
  forceMobileControls: boolean;
}

export interface AudioSettings {
  masterEnabled: boolean;
  sfxVolume: number; // 0..1
  musicVolume: number; // 0..1
}

export interface UiPreferences {
  uiTheme: UiTheme;
  showMinimap: boolean;
  showLeaderboard: boolean;
  showKillFeed: boolean;
  colorblindPattern: ColorblindPattern;
  mapTheme: MapTheme;
  shapePreset: ShapeSpawnPreset;
  rareShapeMultiplier: number;
}

export interface MatchRecord {
  id: string;
  date: number;
  mode: GameMode;
  tankName: string;
  score: number;
  level: number;
  kills: number;
  durationSec: number;
  online: boolean;
}

export interface PlayerSaveData {
  playerName: string;
  selectedTankId: string;
  selectedColor: TeamColorId;
  selectedMode: GameMode;
  sandboxBotCount: number;
  customTanks: TankClassConfig[];
  graphics: GraphicsSettings;
  controls: ControlSettings;
  audio: AudioSettings;
  ui: UiPreferences;
  stats: {
    totalKills: number;
    totalDeaths: number;
    highScore: number;
    gamesPlayed: number;
  };
  matchHistory: MatchRecord[];
}

export interface ArenaConfig {
  mode: GameMode;
  width: number;
  height: number;
  xpMultiplier: number;
  shapeDensity: number;
  shapePreset?: ShapeSpawnPreset;
  rareShapeMultiplier?: number;
  botCount: number;
  botDifficulty: BotDifficulty;
  bossEnabled: boolean;
  friendlyFire: boolean;
  allowCustomTanks: boolean;
  teamColors: TeamColorId[];
  obstaclesEnabled: boolean;
  mapTheme: MapTheme;
  levelCap: number;
}

export interface LobbySettings {
  name: string;
  mode: GameMode;
  maxPlayers: number;
  hasPassword: boolean;
  password?: string;
  mapSize: 'small' | 'medium' | 'large';
  xpMultiplier: number;
  shapeSpawnRate: number;
  shapePreset?: ShapeSpawnPreset;
  rareShapeMultiplier?: number;
  botCount: number;
  bossSpawn: boolean;
  friendlyFire: boolean;
  allowCustomTanks: boolean;
  maxLevel: number;
  teamBalancing: boolean;
  isPublic: boolean;
  region: string;
  teamColors: TeamColorId[];
}

export interface ServerListing {
  id: string;
  name: string;
  mode: GameMode;
  playerCount: number;
  maxPlayers: number;
  ping: number;
  mapSize: 'small' | 'medium' | 'large';
  region: string;
  hasPassword: boolean;
  allowCustomTanks: boolean;
  bossSpawn: boolean;
  status: 'waiting' | 'playing';
  ownerName: string;
  isOfficial?: boolean;
}

export interface LobbyPlayerInfo {
  id: string;
  name: string;
  teamColor: TeamColorId;
  tankId: string;
  isOwner: boolean;
  ready: boolean;
  ping: number;
}

export interface ChatMessage {
  id: string;
  sender: string;
  teamColor: TeamColorId;
  text: string;
  timestamp: number;
  system?: boolean;
}
