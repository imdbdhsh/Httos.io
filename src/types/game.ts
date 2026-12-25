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

export type DecorativeShape =
  | 'circle'
  | 'rect'
  | 'square'
  | 'triangle'
  | 'pentagon'
  | 'hexagon'
  | 'star'
  | 'diamond'
  | 'ring'
  | 'cross';

export interface DecorativePart {
  id: string;
  name: string;
  groupId?: string;
  shape: DecorativeShape;
  offsetX: number; // px relative to tank center (facing +X)
  offsetY: number; // px lateral offset
  width: number; // px
  height: number; // px
  rotation: number; // radians
  color?: string;
  strokeColor?: string;
  strokeWidth?: number;
  opacity?: number; // 0..1
  zIndex: number; // <0 behind body/barrels, >=0 above body
  locked?: boolean;
  visible?: boolean;
}

export interface TankTextDecoration {
  id: string;
  char: string; // single character (or short glyph)
  color: string;
  x: number; // offset px relative to tank center
  y: number; // offset px relative to tank center
  size: number; // font size px
  rotation?: number; // radians
  visible?: boolean;
}

export interface LayerGroup {
  id: string;
  name: string;
  collapsed?: boolean;
  visible?: boolean;
  order: number;
}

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
  | 'movementSpeed'
  | 'healingPower';

export type AbilityType = 'healing_aura' | 'explosion' | 'poison' | 'homing';
export type AbilityActivation = 'active' | 'passive' | 'on_hit' | 'on_death' | 'interval';

export interface TankAbilityConfig {
  id: string;
  type: AbilityType;
  enabled: boolean;
  activation: AbilityActivation;
  cooldown: number; // seconds
  duration: number; // seconds
  radius: number; // px
  strength: number; // heal/s, explosion dmg, poison dmg/s, or homing turn rate
  color?: string;
}

export interface HealingAuraConfig {
  radius: number;
  healPerSec: number;
  shapeDamagePerSec: number;
  color?: string;
}

export interface ExplodingBulletsPowerConfig {
  enabled: boolean;
  radius: number; // 40..420 px
  damage: number; // 5..250
  color: string; // hex color for blast ring (60% transparent)
  triggerOn: 'hit' | 'expire' | 'both';
  friendlyFire?: boolean;
}

export interface PoisonBulletsPowerConfig {
  enabled: boolean;
  dps: number; // 1..150
  duration: number; // 0.5..15 s
  color: string; // hex color for poison ring
  stacks?: boolean;
}

export interface StealthPowerConfig {
  enabled: boolean;
  delay: number; // 0.1..8 s stationary before stealth starts
  transparency: number; // 0.05..0.995 (0.995 = 99.5% transparent -> 0.005 opacity)
  fadeSpeed: number; // 0.2..4.0 opacity/sec
  allowMoveWhileStealthed: boolean;
  moveGraceDuration: number; // 0.5..12 s moving while keeping stealth
  breakOnFire: boolean;
  ignoreBulletHits?: boolean; // when true, enemy bullet hits do not break stealth
  shareBulletVisibility?: boolean; // when true, fired bullets share shooter opacity
}

export interface HealingBulletsPowerConfig {
  enabled: boolean;
  healAmount: number; // 2..120 base heal per hit
  scaleWithHealingPower: boolean;
  color: string; // hex color
  pierceAllies?: boolean;
  canStillDamageEnemies?: boolean;
}

// --- v1.1 New Projectile Passive Effects (10) ---
export interface FreezingBulletsPowerConfig {
  enabled: boolean;
  slowAmount: number; // 0.15..0.7 (fraction speed reduction)
  duration: number; // 0.5..6 s
}

export interface ChainLightningPowerConfig {
  enabled: boolean;
  range: number; // 80..340 px
  maxHops: number; // 1..6 jumps
  damageRatio: number; // 0.2..1.0 fraction of bullet damage
}

export interface SplittingBulletsPowerConfig {
  enabled: boolean;
  count: number; // 2..5 smaller projectiles
  damageRatio: number; // 0.2..0.75
}

export interface RicochetBulletsPowerConfig {
  enabled: boolean;
  bounces: number; // 1..6 bounces off walls/obstacles/shapes
}

export interface VampireBulletsPowerConfig {
  enabled: boolean;
  healRatio: number; // 0.05..0.6 fraction of damage dealt returned as HP
}

export interface GravityBulletsPowerConfig {
  enabled: boolean;
  radius: number; // 60..280 px
  strength: number; // 80..520 pull acceleration
  duration: number; // 0.4..4 s
}

export interface GlitchBulletsPowerConfig {
  enabled: boolean;
  duration: number; // 0.4..4 s
}

export interface ClusterBulletsPowerConfig {
  enabled: boolean;
  count: number; // 3..8 radial sub-munitions
  damageRatio: number; // 0.15..0.65
}

export interface DelayedDetonationPowerConfig {
  enabled: boolean;
  delay: number; // 0.4..3.5 s countdown
  radius: number; // 45..260 px
  damage: number; // 10..220
}

export interface BoomerangBulletsPowerConfig {
  enabled: boolean;
  returnAt: number; // 0.2..0.7 fraction of lifespan before returning
}

// --- v1.1 New Tank & Support Passive Effects (10) ---
export interface DamageAuraPowerConfig {
  enabled: boolean;
  radius: number; // 60..320 px
  dps: number; // 5..140
}

export interface DroneHealingAuraPowerConfig {
  enabled: boolean;
  radius: number; // 70..340 px
  healPerSec: number; // 5..150 (ONLY friendly drones/swarms/minions)
}

export interface ShieldGeneratorPowerConfig {
  enabled: boolean;
  radius: number; // 80..360 px
  shieldAmount: number; // 20..260 max shield HP
  regenPerSec: number; // 4..60 shield regen/s
}

export interface DeathExplosionPowerConfig {
  enabled: boolean;
  radius: number; // 80..420 px
  damage: number; // 20..320
}

export interface TeleportationPowerConfig {
  enabled: boolean;
  cooldown: number; // 2..16 s
  distance: number; // 90..380 px
}

export interface DecoyGeneratorPowerConfig {
  enabled: boolean;
  cooldown: number; // 3..20 s
  duration: number; // 2..12 s
  maxDecoys: number; // 1..3
}

export interface RepairDronesPowerConfig {
  enabled: boolean;
  maxDrones: number; // 1..4
  healPerSec: number; // 8..100
  range: number; // 160..520 px
}

export interface MineLayerPowerConfig {
  enabled: boolean;
  interval: number; // 1.2..10 s
  maxMines: number; // 2..10
  triggerRadius: number; // 32..110 px
  explosionRadius: number; // 50..220 px
  damage: number; // 15..220
}

export interface OrbitingShardsPowerConfig {
  enabled: boolean;
  count: number; // 2..8
  radius: number; // 42..140 px orbit radius
  damage: number; // 8..120 per hit
}

export interface ProjectileInterceptorsPowerConfig {
  enabled: boolean;
  count: number; // 1..6
  radius: number; // 38..120 px orbit radius
  rechargeTime: number; // 0.8..8 s per orb
}

export interface TankPowersConfig {
  // Existing 4 core passive powers
  explodingBullets?: ExplodingBulletsPowerConfig;
  poisonBullets?: PoisonBulletsPowerConfig;
  stealth?: StealthPowerConfig;
  healingBullets?: HealingBulletsPowerConfig;
  // 10 New Projectile Modifications (v1.1)
  freezingBullets?: FreezingBulletsPowerConfig;
  chainLightning?: ChainLightningPowerConfig;
  splittingBullets?: SplittingBulletsPowerConfig;
  ricochetBullets?: RicochetBulletsPowerConfig;
  vampireBullets?: VampireBulletsPowerConfig;
  gravityBullets?: GravityBulletsPowerConfig;
  glitchBullets?: GlitchBulletsPowerConfig;
  clusterBullets?: ClusterBulletsPowerConfig;
  delayedDetonation?: DelayedDetonationPowerConfig;
  boomerangBullets?: BoomerangBulletsPowerConfig;
  // 10 New Tank & Support Modifications (v1.1)
  damageAura?: DamageAuraPowerConfig;
  droneHealingAura?: DroneHealingAuraPowerConfig;
  shieldGenerator?: ShieldGeneratorPowerConfig;
  deathExplosion?: DeathExplosionPowerConfig;
  teleportation?: TeleportationPowerConfig;
  decoyGenerator?: DecoyGeneratorPowerConfig;
  repairDrones?: RepairDronesPowerConfig;
  mineLayer?: MineLayerPowerConfig;
  orbitingShards?: OrbitingShardsPowerConfig;
  projectileInterceptors?: ProjectileInterceptorsPowerConfig;
}

export type MobileControlElementId =
  | 'moveJoystick'
  | 'aimJoystick'
  | 'autoAltButtons'
  | 'abilityButtons'
  | 'statusHud'
  | 'utilityBar';

export interface MobileControlPlacement {
  x: number; // 0..100 (% from left edge of screen, center anchor)
  y: number; // 0..100 (% from top edge of screen, center anchor)
  scale: number; // 0.5..1.8
}

export type MobileControlLayout = Record<MobileControlElementId, MobileControlPlacement>;

export type AreaEffectKind =
  | 'explosion'
  | 'heal_aura'
  | 'heal_pulse'
  | 'poison_pulse'
  | 'lightning_arc'
  | 'vampire_trail'
  | 'gravity_vortex'
  | 'delayed_bomb'
  | 'teleport_out'
  | 'teleport_in'
  | 'damage_aura_pulse'
  | 'drone_heal_pulse'
  | 'shield_pulse'
  | 'ricochet_spark'
  | 'freeze_burst'
  | 'glitch_burst'
  | 'death_shockwave'
  | 'repair_beam'
  | 'intercept_flash';

export interface AreaEffect {
  id: string;
  kind: AreaEffectKind;
  x: number;
  y: number;
  tx?: number; // optional target X for arcs/beams/siphon trails
  ty?: number; // optional target Y for arcs/beams/siphon trails
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
  age: number;
  lifespan: number;
}

export interface MineEntity {
  id: string;
  ownerId: string;
  teamId: string;
  teamColor: TeamColorId;
  x: number;
  y: number;
  radius: number;
  triggerRadius: number;
  explosionRadius: number;
  damage: number;
  armTimer: number;
  age: number;
  lifespan: number;
}

export interface DecoyEntity {
  id: string;
  ownerId: string;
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
  age: number;
  lifespan: number;
}

export interface RepairDroneEntity {
  id: string;
  ownerId: string;
  teamId: string;
  teamColor: TeamColorId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  healPerSec: number;
  range: number;
  targetId?: string;
  beamX?: number;
  beamY?: number;
  age: number;
  lifespan: number;
}

export interface GravityWellEntity {
  id: string;
  ownerId: string;
  teamId: string;
  x: number;
  y: number;
  radius: number;
  strength: number;
  age: number;
  lifespan: number;
}

export interface DelayedChargeEntity {
  id: string;
  ownerId: string;
  teamId: string;
  x: number;
  y: number;
  attachedType?: 'tank' | 'shape' | 'boss';
  attachedId?: string;
  radius: number;
  damage: number;
  age: number;
  lifespan: number;
}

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
  | 'nonagon'
  | 'decagon'
  | 'hendecagon'
  | 'dodecagon'
  | 'tridecagon'
  | 'crasher'
  | 'sentry_crasher'
  | 'shiny_square'
  | 'shiny_triangle'
  | 'shiny_pentagon'
  | 'green_gem'
  // 8 Super-Rare Shapes (1 in 9,000 to 1 in 99,999)
  | 'astral_diamond'
  | 'void_prism'
  | 'solar_relic'
  | 'cobalt_obelisk'
  | 'crimson_nova'
  | 'ether_lotus'
  | 'quantum_cube'
  | 'celestial_crown';

export type SuperRareShapeKind =
  | 'astral_diamond'
  | 'void_prism'
  | 'solar_relic'
  | 'cobalt_obelisk'
  | 'crimson_nova'
  | 'ether_lotus'
  | 'quantum_cube'
  | 'celestial_crown';

export type ShapeTypeId = 'shiny' | 'legendary' | 'rainbow' | string;

export type ShapeTypeVisualEffect =
  | 'none'
  | 'shiny_pulse'
  | 'legendary_aura'
  | 'rainbow_cycle'
  | 'sparkle'
  | 'ring';

export interface ShapeTypeConfig {
  id: ShapeTypeId;
  name: string;
  description?: string;
  color: string;
  outlineColor?: string;
  /** Optional per-shape color overrides (e.g. Legendary Eggs are pitch black '#000000'). */
  overridesByShapeKind?: Record<string, string>;
  healthMultiplier: number; // e.g. 1.32 for +32%, 2.0 for 2x
  healthBonus: number; // flat HP bonus added after multiplier
  xpMultiplier: number; // e.g. 9.0 for +800%, 81.0 for +8,000%
  xpBonus: number; // flat XP bonus added after multiplier
  rarityOneIn: number; // e.g. 843217 means 1 in 843,217 chance
  visualEffect: ShapeTypeVisualEffect;
  enabled: boolean;
  isBuiltIn?: boolean;
  isVanillaDerived?: boolean;
}

export interface ShapeNode {
  id: string;
  /** Normalized X coordinate relative to shape radius (-2.5..2.5) */
  x: number;
  /** Normalized Y coordinate relative to shape radius (-2.5..2.5) */
  y: number;
}

export type ShapeLayerPrimitive =
  | 'polygon'
  | 'circle'
  | 'rect'
  | 'star'
  | 'diamond'
  | 'ring'
  | 'custom_nodes';

export interface ShapeLayer {
  id: string;
  name: string;
  primitive: ShapeLayerPrimitive;
  sides?: number;
  color: string;
  outlineColor?: string;
  outlineWidth: number;
  /** Offset X relative to radius (-2..2) */
  offsetX: number;
  /** Offset Y relative to radius (-2..2) */
  offsetY: number;
  scale: number; // 0.1..3.0
  rotation: number; // radians
  opacity: number; // 0..1
  zIndex: number; // <0 behind main shape, >=0 in front
  visible: boolean;
  nodes?: ShapeNode[];
}

export type CustomShapeBehavior =
  | 'static'
  | 'drift'
  | 'chase'
  | 'regen'
  | 'burst_death'
  | 'phase';

export interface CustomShapeConfig {
  id: string;
  name: string;
  description: string;
  isCustom?: boolean;
  isVanillaDerived?: boolean;
  replacesStockKind?: ShapeKind;
  isSuperRare?: boolean;
  sides: number;
  radius: number;
  hp: number;
  damage: number;
  xp: number;
  score: number;
  mass: number;
  color: string;
  outlineColor?: string;
  outlineWidth: number;
  opacity: number; // 0.05..1
  nodes: ShapeNode[];
  collisionMode: 'circle' | 'polygon';
  collisionRadiusScale: number; // 0.4..1.8
  layers: ShapeLayer[];
  behavior: CustomShapeBehavior;
  angularVel: number;
  rarityOneIn?: number; // optional exact rarity (1 in N)
  spawnWeight: number;
  centerBias?: boolean;
  allowedTypeIds?: string[]; // empty/undefined = all Types allowed
  packId?: string;
  createdAt?: number;
  updatedAt?: number;
}

export interface GamePackContentToggles {
  tanks: boolean;
  shapes: boolean;
  types: boolean;
  upgrades: boolean;
}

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
  outlineColor?: string;
  delay: number; // 0..1 phase offset in reload cycle
  projectileType: ProjectileType;
  weaponBehavior: WeaponBehavior;
  damageMultiplier: number;
  reloadTime: number; // seconds base
  bulletSpeed: number; // px/s base
  bulletSize: number; // radius px (used when bulletSizeOverride is true)
  bulletSizeOverride?: boolean; // when false/undefined, barrel.width / 2 determines bullet size
  bulletLifespan: number; // seconds
  penetration: number; // base health of projectile
  recoil: number; // impulse
  spread: number; // radians
  burstCount: number;
  projectileCount: number; // pellets per shot
  autoFire: boolean;
  disableManualFire?: boolean; // when true, player click/space/global auto-fire cannot trigger this barrel
  isAutoTurret?: boolean;
  turretBarrelCount?: 1 | 2 | 3 | 4; // legacy/preset rotating turret barrel count (1..4)
  turretSize?: number; // mini-tank turret body radius in px (default 12)
  turretBodyColor?: string; // optional override for mini-tank body color
  turretBodyOutlineColor?: string; // optional override for mini-tank body outline color
  turretBarrels?: BarrelConfig[]; // customizable barrels mounted on the mini-tank turret
  powers?: TankPowersConfig; // optional bullet powers scoped to this individual barrel or turret
  maxDrones?: number;
  bulletShape?: BulletShape;
  bulletColor?: string;
  bulletOutlineColor?: string;
  bulletTrail?: boolean;
  bulletKnockback?: number;
  bulletSpin?: number;
  isHealing?: boolean;
  label?: string;
  groupId?: string;
  locked?: boolean;
  visible?: boolean;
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
  reloadMultiplier?: number;
  bulletDamageMultiplier?: number;
  bulletSpeedMultiplier?: number;
  bulletPenetrationMultiplier?: number;
  bulletSizeMultiplier?: number;
  droneCountBonus?: number;
  droneSpeedMultiplier?: number;
  healingPowerMultiplier?: number;
  fovMultiplier: number;
  stealthFactor: number; // 0 = visible, 1 = full stealth when stationary
  color?: string;
  outlineColor?: string;
  bulletColor?: string;
  bulletOutlineColor?: string;
  bulletShape?: BulletShape;
  barrels: BarrelConfig[];
  isHealer?: boolean;
  auraConfig?: HealingAuraConfig;
  abilities?: TankAbilityConfig[];
  powers?: TankPowersConfig;
  isCustom?: boolean;
  isStarter?: boolean;
  replacesStockId?: string;
  packId?: string;
  bodyLabel?: string;
  bodyLocked?: boolean;
  bodyVisible?: boolean;
  decorativeParts?: DecorativePart[];
  textDecorations?: TankTextDecoration[];
  enabledUpgrades?: StatKey[];
  statCapOverride?: number;
  statCaps?: Partial<Record<StatKey, number>>;
  layerGroups?: LayerGroup[];
  createdAt?: number;
  updatedAt?: number;
}

export interface TankPack {
  id: string;
  name: string;
  description: string;
  version: number;
  tanks: TankClassConfig[];
  starterTankIds: string[];
  shapes?: CustomShapeConfig[];
  types?: ShapeTypeConfig[];
  deletedStockTankIds?: string[];
  deletedStockShapeIds?: string[];
  deletedTypeIds?: string[];
  contentEnabled?: GamePackContentToggles;
  isGamePack?: boolean;
  createdAt: number;
  updatedAt: number;
  metadata?: Record<string, unknown>;
}

export type GamePack = TankPack;

export interface TankPackExportPayload {
  format: 'httos-io-pack' | 'httos-io-game-pack';
  version: number;
  exportedAt: number;
  pack: TankPack;
}

export interface LevelLimitState {
  configuredLevelLimit: number;
  effectiveLevelLimit: number;
  autoExpanded: boolean;
  highestRequiredCustomLevel: number;
  capEnabled?: boolean;
  instantMax?: boolean;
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
  turretSubTimers?: Record<string, number>;
  hitFlash: number;
  opacity: number; // for stalker/manager/power stealth
  idleTime: number;
  stealthMoveGraceLeft?: number; // seconds remaining to keep stealth while moving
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
  lastDamagedByType?: 'bot' | 'player' | 'boss' | 'shape' | 'hazard';
  startingTreeRootId?: string;
  isAdmin?: boolean;
  abilityCooldowns?: Record<string, number>;
  abilityIntervalTimers?: Record<string, number>;
  poisonTimer?: number;
  poisonDps?: number;
  poisonSourceId?: string;
  poisonSourceName?: string;
  healFlash?: number;
  freezeTimer?: number;
  freezeSlow?: number;
  glitchTimer?: number;
  glitchSeed?: number;
  shieldHp?: number;
  maxShieldHp?: number;
  shieldFlash?: number;
  teleportCooldown?: number;
  decoyTimer?: number;
  repairDroneTimer?: number;
  mineTimer?: number;
  shardAngle?: number;
  interceptorAngle?: number;
  interceptorCooldowns?: number[];
  shardHitTargets?: Map<string, number>;
  damageAuraTick?: number;
  droneHealAuraTick?: number;
  recentHeals?: Array<{ sourceId: string; amount: number; time: number }>;
  activeAuraRadius?: number;
  activeAuraColor?: string;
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
  outlineColor?: string;
  trail?: boolean;
  spin?: number;
  isHealing?: boolean;
  healAmount?: number;
  healPierceAllies?: boolean;
  healCanDamageEnemies?: boolean;
  poisonDps?: number;
  poisonDuration?: number;
  poisonStacks?: boolean;
  poisonColor?: string;
  homingRadius?: number;
  homingTurnRate?: number;
  explodeRadius?: number;
  explodeDamage?: number;
  explodeColor?: string;
  explodeTriggerOn?: 'hit' | 'expire' | 'both';
  explodeFriendlyFire?: boolean;
  // v1.1 passive projectile effect properties
  fromTurret?: boolean;
  isSubProjectile?: boolean;
  shareOpacity?: boolean;
  opacity?: number;
  freezeSlow?: number;
  freezeDuration?: number;
  chainRange?: number;
  chainHops?: number;
  chainDamageRatio?: number;
  splitCount?: number;
  splitDamageRatio?: number;
  bounceLeft?: number;
  vampireRatio?: number;
  gravityRadius?: number;
  gravityStrength?: number;
  gravityDuration?: number;
  glitchDuration?: number;
  clusterCount?: number;
  clusterDamageRatio?: number;
  delayedDelay?: number;
  delayedRadius?: number;
  delayedDamage?: number;
  boomerangReturnAt?: number;
  boomerangOriginX?: number;
  boomerangOriginY?: number;
  boomerangReturning?: boolean;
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
  customShapeId?: string;
  customName?: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  angularVel: number;
  radius: number;
  collisionRadius?: number;
  collisionMode?: 'circle' | 'polygon';
  hp: number;
  maxHp: number;
  damage: number;
  xpValue: number;
  scoreValue: number;
  color: string;
  outlineColor?: string;
  outlineWidth?: number;
  opacity?: number;
  sides: number;
  nodes?: ShapeNode[];
  layers?: ShapeLayer[];
  behavior?: CustomShapeBehavior;
  isSuperRare?: boolean;
  rarityOneIn?: number;
  shapeTypeId?: ShapeTypeId;
  shapeTypeName?: string;
  shapeTypeEffect?: ShapeTypeVisualEffect;
  typeApplied?: boolean;
  hitFlash: number;
  poisonTimer?: number;
  poisonDps?: number;
  poisonSourceId?: string;
  poisonSourceName?: string;
  freezeTimer?: number;
  freezeSlow?: number;
  glitchTimer?: number;
  mass?: number;
  actionTimer?: number;
  phaseTimer?: number;
  // Shape progression (internalXp & internalScore are NEVER exposed in UI or network snapshots)
  level?: number;
  internalXp?: number;
  internalScore?: number;
  baseRadius?: number;
  baseMaxHp?: number;
  baseDamage?: number;
  baseRegenRate?: number;
  rewardClaimed?: boolean;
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
  poisonTimer?: number;
  poisonDps?: number;
  poisonSourceId?: string;
  poisonSourceName?: string;
  freezeTimer?: number;
  freezeSlow?: number;
  glitchTimer?: number;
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

export interface TeamZone {
  teamId: string;
  teamColor: TeamColorId;
  x: number;
  y: number;
  width: number;
  height: number;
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
  fpsLimit: 0 | 30 | 45 | 60 | 90 | 120 | 144;
  showFps: boolean;
  showPing: boolean;
  reduceBackground: boolean;
  limitParticles: boolean;
  simplifiedProjectiles: boolean;
  reducedEffects: boolean;
  lowMemoryMode: boolean;
  lowDetailMode?: boolean;
  customResolutionEnabled?: boolean;
  customResolutionWidth?: number;
  customResolutionHeight?: number;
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
  mobileLayout?: MobileControlLayout;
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
  showTeammateNames?: boolean;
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
  packs: TankPack[];
  activePackId: string | null;
  loadedPackIds: string[];
  sandboxConfiguredLevelLimit?: number;
  sandboxLevelCapEnabled?: boolean;
  sandboxInfiniteLevels?: boolean;
  sandboxInstantMax?: boolean;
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
  lastMatchXp?: number;
  lastMatchLevel?: number;
  customShapes?: CustomShapeConfig[];
  customShapeTypes?: ShapeTypeConfig[];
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
  allowAdminMode?: boolean;
  noCheats?: boolean;
  teamColors: TeamColorId[];
  obstaclesEnabled: boolean;
  mapTheme: MapTheme;
  levelCap: number;
  configuredLevelLimit?: number;
  effectiveLevelLimit?: number;
  autoExpandedLevelLimit?: boolean;
  highestRequiredCustomLevel?: number;
  levelCapEnabled?: boolean;
  infiniteLevels?: boolean;
  instantMaxLevel?: boolean;
  activePackId?: string | null;
  activePackName?: string | null;
  activePackIds?: string[];
  activePackTanks?: TankClassConfig[];
  activePackShapes?: CustomShapeConfig[];
  activePackTypes?: ShapeTypeConfig[];
  activeDeletedShapeIds?: string[];
  activeDeletedTankIds?: string[];
  activeContentEnabled?: GamePackContentToggles;
  customTankCount?: number;
  customShapeCount?: number;
  hasCustomTanks?: boolean;
}

export interface LobbyPackRequirement {
  id: string;
  name: string;
  version: number;
  tankCount: number;
  shapeCount?: number;
  typeCount?: number;
  isGamePack?: boolean;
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
  allowAdminMode?: boolean;
  noCheats?: boolean;
  maxLevel: number;
  configuredLevelLimit?: number;
  effectiveLevelLimit?: number;
  autoExpandedLevelLimit?: boolean;
  highestRequiredCustomLevel?: number;
  levelCapEnabled?: boolean;
  infiniteLevels?: boolean;
  instantMaxLevel?: boolean;
  activePackId?: string | null;
  activePackName?: string | null;
  activePackIds?: string[];
  activePackMeta?: LobbyPackRequirement[];
  activePackTanks?: TankClassConfig[];
  activePackShapes?: CustomShapeConfig[];
  activePackTypes?: ShapeTypeConfig[];
  activeDeletedShapeIds?: string[];
  activeDeletedTankIds?: string[];
  activeContentEnabled?: GamePackContentToggles;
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
  noCheats?: boolean;
  bossSpawn: boolean;
  status: 'waiting' | 'playing';
  ownerName: string;
  isOfficial?: boolean;
  hasCustomTanks: boolean;
  activePackId?: string | null;
  activePackName?: string | null;
  activePackMeta?: LobbyPackRequirement[];
  customTankCount: number;
  customShapeCount?: number;
  configuredLevelLimit?: number;
  effectiveLevelLimit?: number;
  infiniteLevels?: boolean;
}

export interface LobbyPlayerInfo {
  id: string;
  name: string;
  teamColor: TeamColorId;
  tankId: string;
  isOwner: boolean;
  isAdmin?: boolean;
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
  channel?: 'all' | 'team';
}
