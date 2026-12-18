import { BOT_NAMES, type BotMemory, updateBotAI } from './ai.ts';
import { ALL_BOSS_TYPES, BOSS_SPECS, createBossEntity } from './bosses.ts';
import { PHYSICS_CONFIG, SHAPE_SPECS, TEAM_COLORS } from './constants.ts';
import {
  SpatialHash,
  checkCircleCollision,
  clampToArena,
  lerpAngle,
  resolveMutualDamage,
} from './physics.ts';
import {
  applyXpAndLevelUp,
  computeBodyDamage,
  computeBulletStats,
  computeMaxHp,
  computeMoveSpeed,
  computeRegenPerSec,
  computeReloadTime,
  createDefaultStats,
  evolveTankClass,
  setTankLevelDirectly,
  upgradeTankStat,
} from './progression.ts';
import { TANK_CLASSES, getTankClass } from './tanks.ts';
import type {
  ArenaConfig,
  BarrelConfig,
  BossEntity,
  BossType,
  BotDifficulty,
  BotPersonality,
  KillFeedItem,
  LeaderboardEntry,
  ObstacleEntity,
  Particle,
  ProjectileEntity,
  ShapeEntity,
  ShapeKind,
  StatKey,
  TankClassConfig,
  TankEntity,
  TeamColorId,
} from '../types/game.ts';

export interface EngineCallbacks {
  onKillFeed?: (item: KillFeedItem) => void;
  onPlayerDeath?: (summary: { killerName: string; score: number; level: number; kills: number; survivalSec: number }) => void;
  onBossEvent?: (type: 'spawn' | 'defeat', bossName: string) => void;
}

const MAX_PROJECTILES = 850;

export class GameEngine {
  public config: ArenaConfig;
  public customTanks: TankClassConfig[] = [];
  public tanks: TankEntity[] = [];
  public shapes: ShapeEntity[] = [];
  public bosses: BossEntity[] = [];
  public obstacles: ObstacleEntity[] = [];
  public projectiles: ProjectileEntity[] = [];
  public particles: Particle[] = [];
  public killFeed: KillFeedItem[] = [];

  public simTime = 0;
  public gameSpeed = 1;
  public hitstopTimer = 0;
  public shakeTrauma = 0;
  public bossSpawnTimer = 45;
  public isHeadless = false;
  public accumulator = 0;
  public interpAlpha = 1;

  private callbacks: EngineCallbacks;
  private botMemories: Map<string, BotMemory> = new Map();
  private nextId = 1;
  private shapeHash = new SpatialHash<ShapeEntity>(150);
  private tankHash = new SpatialHash<TankEntity>(150);
  private projHash = new SpatialHash<ProjectileEntity>(120);
  private projCursor = 0;
  private shapeRespawnTimer = 0;
  private botRespawnTimer = 0;

  constructor(config: ArenaConfig, callbacks: EngineCallbacks = {}, isHeadless = false) {
    this.config = { ...config };
    this.callbacks = callbacks;
    this.isHeadless = isHeadless;

    for (let i = 0; i < MAX_PROJECTILES; i++) {
      this.projectiles.push({
        id: `p_${i}`,
        active: false,
        ownerId: '',
        teamId: '',
        teamColor: 'blue',
        type: 'bullet',
        behavior: 'standard',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        angle: 0,
        radius: 8,
        hp: 0,
        maxHp: 0,
        damage: 0,
        age: 0,
        lifespan: 2,
        speed: 400,
        knockback: 20,
        hitFlash: 0,
        barrelIdx: 0,
        hitTargets: new Map(),
      });
    }
  }

  private genId(prefix: string): string {
    return `${prefix}_${this.nextId++}`;
  }

  public initializeWorld(spawnInitialEntities = true): void {
    this.tanks = [];
    this.shapes = [];
    this.bosses = [];
    this.obstacles = [];
    this.killFeed = [];
    this.botMemories.clear();
    this.simTime = 0;
    this.accumulator = 0;
    this.interpAlpha = 1;
    this.hitstopTimer = 0;
    this.shakeTrauma = 0;
    this.bossSpawnTimer = 50;

    for (const p of this.projectiles) p.active = false;

    if (this.config.obstaclesEnabled) {
      const obsCount = Math.max(4, Math.round((this.config.width * this.config.height) / 1_400_000));
      for (let i = 0; i < obsCount; i++) {
        this.obstacles.push({
          id: this.genId('obs'),
          x: 350 + Math.random() * (this.config.width - 700),
          y: 350 + Math.random() * (this.config.height - 700),
          radius: 46 + Math.random() * 28,
          sides: Math.random() < 0.5 ? 6 : 8,
          color: '#475569',
        });
      }
    }

    if (!spawnInitialEntities) return;

    if (this.config.mode === 'test_arena') {
      // Spawn several shooting target dummies in the test arena
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2;
        const dist = 360 + (i % 2) * 140;
        const dummy = this.spawnDummyTarget(
          this.config.width / 2 + Math.cos(angle) * dist,
          this.config.height / 2 + Math.sin(angle) * dist,
        );
        void dummy;
      }
      for (let i = 0; i < 24; i++) {
        this.spawnRandomShape();
      }
      return;
    }

    const targetShapes = this.getTargetShapeCount();
    for (let i = 0; i < targetShapes; i++) {
      this.spawnRandomShape();
    }

    // In sandbox mode, never spawn bots unless config.botCount > 0 was explicitly set by the user
    const initialBots = this.config.mode === 'sandbox' ? Math.max(0, this.config.botCount) : this.config.botCount;
    for (let i = 0; i < initialBots; i++) {
      this.spawnBot();
    }
  }

  private getTargetShapeCount(): number {
    const areaFactor = (this.config.width * this.config.height) / (2800 * 2800);
    return Math.round(95 * areaFactor * Math.max(0.2, this.config.shapeDensity));
  }

  public getSpawnPosition(teamIdx: number, teamCount: number): { x: number; y: number } {
    const pad = 220;
    const w = this.config.width;
    const h = this.config.height;

    if (this.config.mode === 'two_teams') {
      const xBase = teamIdx === 0 ? pad + Math.random() * 340 : w - pad - Math.random() * 340;
      const yBase = pad + Math.random() * (h - pad * 2);
      return { x: xBase, y: yBase };
    }

    if (this.config.mode === 'four_teams') {
      const corner = teamIdx % 4;
      const x = corner === 0 || corner === 2 ? pad + Math.random() * 360 : w - pad - Math.random() * 360;
      const y = corner === 0 || corner === 1 ? pad + Math.random() * 360 : h - pad - Math.random() * 360;
      return { x, y };
    }

    void teamCount;
    // Try up to 10 times to avoid spawning on top of another tank or obstacle
    for (let attempt = 0; attempt < 10; attempt++) {
      const x = pad + Math.random() * (w - pad * 2);
      const y = pad + Math.random() * (h - pad * 2);
      const tooClose =
        this.tanks.some((t) => Math.hypot(t.x - x, t.y - y) < 420) ||
        this.obstacles.some((o) => Math.hypot(o.x - x, o.y - y) < o.radius + 110);
      if (!tooClose) return { x, y };
    }
    return { x: w * 0.5 + (Math.random() - 0.5) * 400, y: h * 0.5 + (Math.random() - 0.5) * 400 };
  }

  public assignTeam(preferredColor?: TeamColorId): { teamId: string; teamColor: TeamColorId; teamIndex: number } {
    const colors = this.config.teamColors.length > 0 ? this.config.teamColors : ['blue', 'red', 'green', 'purple'] as TeamColorId[];
    if (this.config.mode === 'two_teams') {
      const teamColors = colors.slice(0, 2);
      if (teamColors.length < 2) teamColors.push('red');
      const counts = teamColors.map((c) => this.tanks.filter((t) => t.teamColor === c).length);
      const idx = counts[0] <= counts[1] ? 0 : 1;
      return { teamId: `team_${teamColors[idx]}`, teamColor: teamColors[idx], teamIndex: idx };
    }
    if (this.config.mode === 'four_teams') {
      const teamColors = colors.slice(0, 4);
      while (teamColors.length < 4) {
        const fallback: TeamColorId[] = ['red', 'blue', 'green', 'purple'];
        teamColors.push(fallback[teamColors.length]);
      }
      let minIdx = 0;
      let minCount = Infinity;
      teamColors.forEach((c, idx) => {
        const count = this.tanks.filter((t) => t.teamColor === c).length;
        if (count < minCount) {
          minCount = count;
          minIdx = idx;
        }
      });
      return { teamId: `team_${teamColors[minIdx]}`, teamColor: teamColors[minIdx], teamIndex: minIdx };
    }

    const col = preferredColor ?? colors[Math.floor(Math.random() * colors.length)];
    return { teamId: `ffa_${this.nextId}`, teamColor: col, teamIndex: 0 };
  }

  public spawnPlayer(
    name: string,
    classId = 'tank',
    preferredColor?: TeamColorId,
    customConfig?: TankClassConfig,
    existingId?: string,
  ): TankEntity {
    const allowedClass =
      this.config.allowCustomTanks && customConfig
        ? customConfig
        : getTankClass(classId, this.customTanks, customConfig);

    const startClass =
      this.config.mode === 'sandbox' || this.config.mode === 'test_arena'
        ? allowedClass
        : TANK_CLASSES[classId]?.unlockLevel === 1 || (this.config.allowCustomTanks && allowedClass.isCustom)
        ? allowedClass
        : TANK_CLASSES.tank;

    const team = this.assignTeam(preferredColor);
    const pos =
      this.config.mode === 'test_arena'
        ? { x: this.config.width / 2, y: this.config.height / 2 }
        : this.getSpawnPosition(team.teamIndex, 4);

    const stats = createDefaultStats();
    const level = this.config.mode === 'test_arena' ? 45 : 1;
    const maxHp = computeMaxHp(level, stats, startClass);

    const tank: TankEntity = {
      id: existingId ?? this.genId('player'),
      name: name.trim().slice(0, 20) || 'Commander',
      isPlayer: true,
      isBot: false,
      teamId: this.config.mode === 'ffa' || this.config.mode === 'sandbox' || this.config.mode === 'test_arena'
        ? `solo_${existingId ?? this.nextId}`
        : team.teamId,
      teamColor: team.teamColor,
      classId: startClass.id,
      customConfig: startClass.isCustom ? startClass : undefined,
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      angle: 0,
      radius: startClass.bodySize,
      hp: maxHp,
      maxHp,
      xp: 0,
      level,
      score: 0,
      kills: 0,
      deaths: 0,
      upgradePoints: 0,
      stats,
      barrelTimers: startClass.barrels.map((b) => -b.delay * b.reloadTime),
      barrelBurstLeft: startClass.barrels.map(() => 0),
      barrelBurstTimer: startClass.barrels.map(() => 0),
      autoTurretAngles: startClass.barrels.map((b) => b.angleOffset),
      hitFlash: 0,
      opacity: 1,
      idleTime: 0,
      invincibleTimer: this.config.mode === 'test_arena' ? 0 : 4.5,
      godMode: this.config.mode === 'test_arena',
      autoFire: false,
      autoSpin: false,
      firing: false,
      altFiring: false,
      aimWorldX: pos.x + 150,
      aimWorldY: pos.y,
      moveX: 0,
      moveY: 0,
      spawnTime: this.simTime,
    };

    if (this.config.mode === 'test_arena') {
      setTankLevelDirectly(tank, 45, startClass);
    }

    this.tanks.push(tank);
    return tank;
  }

  public spawnBot(
    forcedPersonality?: BotPersonality,
    forcedDifficulty?: BotDifficulty,
    forcedClassId?: string,
  ): TankEntity {
    const personalities: BotPersonality[] = ['aggressive', 'defensive', 'passive', 'sniper', 'hunter', 'balanced'];
    const personality = forcedPersonality ?? personalities[Math.floor(Math.random() * personalities.length)];
    const difficulty = forcedDifficulty ?? this.config.botDifficulty;
    const team = this.assignTeam();
    const pos = this.getSpawnPosition(team.teamIndex, 4);
    const cls = getTankClass(forcedClassId ?? 'tank', this.customTanks);
    const stats = createDefaultStats();
    const maxHp = computeMaxHp(1, stats, cls);
    const id = this.genId('bot');

    const bot: TankEntity = {
      id,
      name: BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)],
      isPlayer: false,
      isBot: true,
      botPersonality: personality,
      botDifficulty: difficulty,
      teamId: this.config.mode === 'ffa' || this.config.mode === 'sandbox' ? `solo_${id}` : team.teamId,
      teamColor: team.teamColor,
      classId: cls.id,
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      angle: Math.random() * Math.PI * 2,
      radius: cls.bodySize,
      hp: maxHp,
      maxHp,
      xp: 0,
      level: 1,
      score: 0,
      kills: 0,
      deaths: 0,
      upgradePoints: 0,
      stats,
      barrelTimers: cls.barrels.map((b) => -b.delay * b.reloadTime),
      barrelBurstLeft: cls.barrels.map(() => 0),
      barrelBurstTimer: cls.barrels.map(() => 0),
      autoTurretAngles: cls.barrels.map((b) => b.angleOffset),
      hitFlash: 0,
      opacity: 1,
      idleTime: 0,
      invincibleTimer: 1.8,
      autoFire: false,
      autoSpin: false,
      firing: false,
      altFiring: false,
      aimWorldX: pos.x + 120,
      aimWorldY: pos.y,
      moveX: 0,
      moveY: 0,
      spawnTime: this.simTime,
    };

    // Give initial bots a gentle level spread so the opening stays approachable
    const initialLv = 1 + Math.floor(Math.random() * 5);
    if (initialLv > 1) {
      setTankLevelDirectly(bot, initialLv, cls);
    }

    this.botMemories.set(id, {
      wanderAngle: Math.random() * Math.PI * 2,
      wanderTimer: 1 + Math.random() * 2,
      targetId: null,
      targetKind: null,
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      strafeTimer: 1.5,
      upgradeCooldown: 0.3,
      burstWaitTimer: 0,
      droneSweepTimer: 1.5 + Math.random() * 2,
      repelTimer: 0,
      cloakPauseTimer: 0,
    });

    this.tanks.push(bot);
    return bot;
  }

  /**
   * Adjusts active bot count immediately (used by Sandbox Bot Count slider).
   */
  public setBotCount(count: number): void {
    const clamped = Math.max(0, Math.min(30, Math.round(count)));
    this.config.botCount = clamped;
    const bots = this.tanks.filter((t) => t.isBot);
    if (bots.length < clamped) {
      const toAdd = clamped - bots.length;
      for (let i = 0; i < toAdd; i++) {
        this.spawnBot();
      }
    } else if (bots.length > clamped) {
      let toRemove = bots.length - clamped;
      for (let i = this.tanks.length - 1; i >= 0 && toRemove > 0; i--) {
        if (this.tanks[i].isBot) {
          this.botMemories.delete(this.tanks[i].id);
          this.tanks.splice(i, 1);
          toRemove--;
        }
      }
    }
  }

  public spawnDummyTarget(x: number, y: number): TankEntity {
    const cls = TANK_CLASSES.tank;
    const stats = createDefaultStats();
    stats.maxHealth = 4;
    stats.healthRegen = 4;
    const maxHp = computeMaxHp(15, stats, cls);
    const dummy: TankEntity = {
      id: this.genId('dummy'),
      name: 'Target Dummy',
      isPlayer: false,
      isBot: false,
      teamId: 'dummy_team',
      teamColor: 'orange',
      classId: 'tank',
      x,
      y,
      vx: 0,
      vy: 0,
      angle: 0,
      radius: 28,
      hp: maxHp,
      maxHp,
      xp: 0,
      level: 15,
      score: 0,
      kills: 0,
      deaths: 0,
      upgradePoints: 0,
      stats,
      barrelTimers: [0],
      barrelBurstLeft: [0],
      barrelBurstTimer: [0],
      autoTurretAngles: [0],
      hitFlash: 0,
      opacity: 1,
      idleTime: 0,
      invincibleTimer: 0,
      autoFire: false,
      autoSpin: false,
      firing: false,
      altFiring: false,
      aimWorldX: x,
      aimWorldY: y,
      moveX: 0,
      moveY: 0,
      spawnTime: this.simTime,
    };
    this.tanks.push(dummy);
    return dummy;
  }

  private getConfiguredShapeWeight(kind: ShapeKind): number {
    const spec = SHAPE_SPECS[kind];
    const preset = this.config.shapePreset ?? 'standard';
    const rareMult = Math.max(0, Math.min(10, this.config.rareShapeMultiplier ?? 1));

    if (preset === 'classic_only') {
      const classicSet: ShapeKind[] = ['square', 'triangle', 'pentagon', 'beta_pentagon', 'alpha_pentagon', 'crasher', 'green_gem'];
      if (!classicSet.includes(kind)) return 0;
    }

    let w = spec.spawnWeight;
    if (spec.isRare || spec.isShiny) {
      w *= rareMult * (preset === 'abundant_rare' ? 4.5 : 1);
    }
    if (
      preset === 'heavy_polygons' &&
      (kind === 'hexagon' || kind === 'heptagon' || kind === 'octagon' || kind === 'beta_pentagon' || kind === 'alpha_pentagon')
    ) {
      w *= 3.2;
    }
    return w;
  }

  public spawnRandomShape(forcedKind?: ShapeKind, fx?: number, fy?: number): ShapeEntity {
    let kind: ShapeKind = forcedKind ?? 'square';
    if (!forcedKind) {
      const entries = Object.keys(SHAPE_SPECS) as ShapeKind[];
      const weights = entries.map((k) => this.getConfiguredShapeWeight(k));
      const totalWeight = weights.reduce((acc, w) => acc + w, 0);
      let r = Math.random() * Math.max(0.01, totalWeight);
      for (let i = 0; i < entries.length; i++) {
        r -= weights[i];
        if (r <= 0) {
          kind = entries[i];
          break;
        }
      }
    }

    const spec = SHAPE_SPECS[kind];
    const centerBias =
      kind === 'alpha_pentagon' ||
      kind === 'beta_pentagon' ||
      kind === 'pentagon' ||
      kind === 'heptagon' ||
      kind === 'octagon' ||
      kind === 'crasher' ||
      kind === 'sentry_crasher';

    let x = fx ?? 0;
    let y = fy ?? 0;
    if (fx === undefined || fy === undefined) {
      if (centerBias) {
        const cx = this.config.width * 0.5;
        const cy = this.config.height * 0.5;
        const spread = Math.min(this.config.width, this.config.height) * 0.28;
        x = cx + (Math.random() - 0.5) * spread * 2;
        y = cy + (Math.random() - 0.5) * spread * 2;
      } else {
        x = 120 + Math.random() * (this.config.width - 240);
        y = 120 + Math.random() * (this.config.height - 240);
      }
    }

    const driftAmp = kind === 'egg' ? 46 : 26;
    const shape: ShapeEntity = {
      id: this.genId('shp'),
      kind,
      x,
      y,
      prevX: x,
      prevY: y,
      vx: (Math.random() - 0.5) * driftAmp,
      vy: (Math.random() - 0.5) * driftAmp,
      angle: Math.random() * Math.PI * 2,
      prevAngle: 0,
      angularVel: (Math.random() - 0.5) * (kind === 'octagon' ? 0.35 : 0.75),
      radius: spec.radius,
      hp: spec.hp,
      maxHp: spec.hp,
      damage: spec.damage,
      xpValue: spec.xp,
      scoreValue: spec.score,
      color: spec.color,
      sides: spec.sides,
      hitFlash: 0,
      mass: spec.mass,
      actionTimer: 1.5 + Math.random() * 2,
    };
    shape.prevAngle = shape.angle;

    this.shapes.push(shape);
    return shape;
  }

  public spawnBoss(type?: BossType, x?: number, y?: number): BossEntity {
    const chosen = type ?? ALL_BOSS_TYPES[Math.floor(Math.random() * ALL_BOSS_TYPES.length)];
    const bx = x ?? this.config.width * 0.5 + (Math.random() - 0.5) * 600;
    const by = y ?? this.config.height * 0.5 + (Math.random() - 0.5) * 600;
    const boss = createBossEntity(this.genId('boss'), chosen, bx, by);
    this.bosses.push(boss);
    this.callbacks.onBossEvent?.('spawn', boss.name);
    return boss;
  }

  private spawnProjectile(
    ownerId: string,
    teamId: string,
    teamColor: TeamColorId,
    x: number,
    y: number,
    angle: number,
    speed: number,
    radius: number,
    damage: number,
    hp: number,
    lifespan: number,
    knockback: number,
    type: ProjectileEntity['type'],
    behavior: ProjectileEntity['behavior'],
    barrelIdx: number,
    opts?: {
      shape?: ProjectileEntity['shape'];
      color?: string;
      trail?: boolean;
      spin?: number;
    },
  ): ProjectileEntity {
    // Find inactive slot or overwrite oldest
    let slot = this.projectiles[this.projCursor];
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const idx = (this.projCursor + i) % MAX_PROJECTILES;
      if (!this.projectiles[idx].active) {
        slot = this.projectiles[idx];
        this.projCursor = (idx + 1) % MAX_PROJECTILES;
        break;
      }
    }

    slot.active = true;
    slot.ownerId = ownerId;
    slot.teamId = teamId;
    slot.teamColor = teamColor;
    slot.type = type;
    slot.behavior = behavior;
    slot.x = x;
    slot.y = y;
    slot.prevX = x;
    slot.prevY = y;
    slot.vx = Math.cos(angle) * speed;
    slot.vy = Math.sin(angle) * speed;
    slot.angle = angle;
    slot.prevAngle = angle;
    slot.radius = radius;
    slot.hp = hp;
    slot.maxHp = hp;
    slot.damage = damage;
    slot.age = 0;
    slot.lifespan = lifespan;
    slot.speed = speed;
    slot.knockback = knockback;
    slot.hitFlash = 0;
    slot.barrelIdx = barrelIdx;
    slot.shape = opts?.shape;
    slot.color = opts?.color;
    slot.trail = opts?.trail ?? false;
    slot.spin = opts?.spin ?? 0;
    if (!slot.hitTargets) slot.hitTargets = new Map();
    else slot.hitTargets.clear();
    slot.subFireTimer = 0.28;
    return slot;
  }

  private isTankProtected(tank: TankEntity): boolean {
    return Boolean(tank.godMode || tank.infiniteHp || tank.invincibleTimer > 0);
  }

  private canProjectileHit(p: ProjectileEntity, targetKey: string): boolean {
    const expiry = p.hitTargets?.get(targetKey);
    if (expiry === undefined) return true;
    return this.simTime >= expiry;
  }

  private markProjectileHit(p: ProjectileEntity, targetKey: string, cooldownSec?: number): void {
    if (!p.hitTargets) p.hitTargets = new Map();
    if (cooldownSec !== undefined) {
      p.hitTargets.set(targetKey, this.simTime + cooldownSec);
      return;
    }
    const isPersistent =
      p.type === 'drone' || p.type === 'minion' || p.type === 'swarm' || p.type === 'trap';
    p.hitTargets.set(targetKey, isPersistent ? this.simTime + 0.3 : Number.POSITIVE_INFINITY);
  }

  private countOwnerProjectilesByType(ownerId: string, types: ProjectileEntity['type'][]): number {
    let count = 0;
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (p.active && p.ownerId === ownerId && types.includes(p.type)) count++;
    }
    return count;
  }

  public capturePrevState(): void {
    for (let i = 0; i < this.tanks.length; i++) {
      const t = this.tanks[i];
      t.prevX = t.x;
      t.prevY = t.y;
      t.prevAngle = t.angle;
    }
    for (let i = 0; i < this.shapes.length; i++) {
      const s = this.shapes[i];
      s.prevX = s.x;
      s.prevY = s.y;
      s.prevAngle = s.angle;
    }
    for (let i = 0; i < this.bosses.length; i++) {
      const b = this.bosses[i];
      b.prevX = b.x;
      b.prevY = b.y;
      b.prevAngle = b.angle;
    }
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (!p.active) continue;
      p.prevX = p.x;
      p.prevY = p.y;
      p.prevAngle = p.angle;
    }
  }

  /**
   * Fixed-timestep physics update with accumulator for FPS-independent consistency
   * across 30, 60, 90, 120, and 144 FPS.
   */
  public update(rawDt: number): number {
    const clamped = Math.min(Math.max(rawDt, 0), PHYSICS_CONFIG.maxFrameDt);
    this.accumulator += clamped;
    let substeps = 0;

    while (this.accumulator >= PHYSICS_CONFIG.fixedDt && substeps < PHYSICS_CONFIG.maxSubsteps) {
      this.capturePrevState();
      this.step(PHYSICS_CONFIG.fixedDt);
      this.accumulator -= PHYSICS_CONFIG.fixedDt;
      substeps++;
    }

    if (substeps >= PHYSICS_CONFIG.maxSubsteps) {
      this.accumulator = 0;
    }
    this.interpAlpha = this.accumulator / PHYSICS_CONFIG.fixedDt;
    return substeps;
  }

  public step(rawDt: number): void {
    const dt = Math.min(Math.max(rawDt, 0.0001), 0.05);

    if (this.shakeTrauma > 0) {
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 1.9);
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    const simDt = dt * this.gameSpeed;
    this.simTime += simDt;

    // 1. Update AI bots
    for (let i = 0; i < this.tanks.length; i++) {
      const tank = this.tanks[i];
      if (!tank.isBot || tank.hp <= 0) continue;
      let mem = this.botMemories.get(tank.id);
      if (!mem) {
        mem = {
          wanderAngle: Math.random() * Math.PI * 2,
          wanderTimer: 1.5,
          targetId: null,
          targetKind: null,
          strafeDir: 1,
          strafeTimer: 1.5,
          upgradeCooldown: 0.5,
          burstWaitTimer: 0,
          droneSweepTimer: 2,
          repelTimer: 0,
          cloakPauseTimer: 0,
        };
        this.botMemories.set(tank.id, mem);
      }
      updateBotAI(
        tank,
        mem,
        simDt,
        this.config.width,
        this.config.height,
        this.tanks,
        this.shapes,
        this.bosses,
        this.projectiles,
        this.customTanks,
        this.config.friendlyFire,
      );
    }

    // 2. Update tanks movement, regen, stealth, and firing
    for (let i = 0; i < this.tanks.length; i++) {
      this.updateTank(this.tanks[i], simDt);
    }

    // 3. Update shapes & Crasher/Sentry/Octagon behaviors
    for (let i = 0; i < this.shapes.length; i++) {
      this.updateShape(this.shapes[i], simDt);
    }

    // 4. Update bosses
    for (let i = 0; i < this.bosses.length; i++) {
      this.updateBoss(this.bosses[i], simDt);
    }

    // 5. Update projectiles (steering, rockets, minions, lifespan)
    this.updateProjectiles(simDt);

    // 6. Spatial hash collisions
    this.resolveCollisions(simDt);

    // 7. Cleanup dead entities & handle respawns
    this.handleDeathsAndRespawns(simDt);
  }

  private updateTank(tank: TankEntity, dt: number): void {
    if (tank.hp <= 0 && !tank.godMode && !tank.infiniteHp) return;

    const cls = getTankClass(tank.classId, this.customTanks, tank.customConfig);

    if (tank.invincibleTimer > 0) tank.invincibleTimer = Math.max(0, tank.invincibleTimer - dt);
    if (tank.hitFlash > 0) tank.hitFlash = Math.max(0, tank.hitFlash - dt);

    if (tank.godMode || tank.infiniteHp) {
      tank.hp = tank.maxHp;
    } else if (tank.hp < tank.maxHp) {
      const regen = computeRegenPerSec(tank.maxHp, tank.stats, cls);
      tank.hp = Math.min(tank.maxHp, tank.hp + regen * dt);
    }

    // Slower, smoother, floatier movement with gradual acceleration & momentum
    const moveSpeed = computeMoveSpeed(tank.level, tank.stats, cls);
    const mag = Math.hypot(tank.moveX, tank.moveY);
    const nx = mag > 1 ? tank.moveX / mag : tank.moveX;
    const ny = mag > 1 ? tank.moveY / mag : tank.moveY;

    const accel = moveSpeed * PHYSICS_CONFIG.tankAccelFactor;
    tank.vx += nx * accel * dt;
    tank.vy += ny * accel * dt;

    // Gradual knockback blending (blocked during God Mode)
    if (tank.godMode) {
      tank.kbVx = 0;
      tank.kbVy = 0;
    } else if (tank.kbVx || tank.kbVy) {
      const kbBlend = 1 - Math.exp(-PHYSICS_CONFIG.knockbackBlendRate * dt);
      const kx = (tank.kbVx ?? 0) * kbBlend;
      const ky = (tank.kbVy ?? 0) * kbBlend;
      tank.vx += kx;
      tank.vy += ky;
      tank.kbVx = (tank.kbVx ?? 0) - kx;
      tank.kbVy = (tank.kbVy ?? 0) - ky;
      if (Math.abs(tank.kbVx) < 0.1) tank.kbVx = 0;
      if (Math.abs(tank.kbVy) < 0.1) tank.kbVy = 0;
    }

    const drag = Math.exp(-PHYSICS_CONFIG.tankDragRate * dt);
    tank.vx *= drag;
    tank.vy *= drag;

    tank.x += tank.vx * dt;
    tank.y += tank.vy * dt;
    clampToArena(tank, this.config.width, this.config.height, PHYSICS_CONFIG.wallBounce);

    // Smooth turning while keeping aiming crisp and accurate
    if (tank.autoSpin) {
      tank.angle += 1.4 * dt;
    } else if (!tank.isRemote) {
      const targetAngle = Math.atan2(tank.aimWorldY - tank.y, tank.aimWorldX - tank.x);
      tank.angle = lerpAngle(tank.angle, targetAngle, 1 - Math.exp(-PHYSICS_CONFIG.tankTurnRate * dt));
    }

    // Stealth opacity (Stalker / Manager)
    const speedMag = Math.hypot(tank.vx, tank.vy);
    const wantsFire = tank.firing || tank.autoFire;
    if (cls.stealthFactor > 0 && speedMag < 18 && !wantsFire) {
      tank.idleTime += dt;
      if (tank.idleTime > 0.6) {
        tank.opacity = Math.max(1 - cls.stealthFactor, tank.opacity - dt * 0.9);
      }
    } else {
      tank.idleTime = 0;
      tank.opacity = Math.min(1, tank.opacity + dt * 3.5);
    }

    // Firing barrels
    const maxAllowedDrones = cls.barrels.reduce(
      (sum, b) => sum + (b.projectileType === 'drone' || b.projectileType === 'minion' || b.projectileType === 'swarm' ? b.maxDrones ?? 4 : 0),
      0,
    );

    for (let i = 0; i < cls.barrels.length; i++) {
      const barrel = cls.barrels[i];
      if (tank.barrelTimers[i] === undefined) tank.barrelTimers[i] = 0;

      // Auto-turret tracking
      if (barrel.isAutoTurret || barrel.shape === 'auto_turret') {
        let nearest: { x: number; y: number } | null = null;
        let bestDist = 520;
        for (const other of this.tanks) {
          if (other.id === tank.id || other.hp <= 0 || other.opacity < 0.3) continue;
          if (!this.config.friendlyFire && other.teamId === tank.teamId) continue;
          const d = Math.hypot(other.x - tank.x, other.y - tank.y);
          if (d < bestDist) {
            bestDist = d;
            nearest = other;
          }
        }
        if (!nearest) {
          for (const s of this.shapes) {
            const d = Math.hypot(s.x - tank.x, s.y - tank.y);
            if (d < bestDist) {
              bestDist = d;
              nearest = s;
            }
          }
        }
        if (nearest) {
          tank.autoTurretAngles[i] = Math.atan2(nearest.y - tank.y, nearest.x - tank.x);
        } else {
          tank.autoTurretAngles[i] = (tank.autoTurretAngles[i] ?? tank.angle) + dt * 1.4;
        }
      }

      const reload = tank.infiniteAmmo ? 0.08 : computeReloadTime(barrel, tank.stats);
      tank.barrelTimers[i] += dt;

      const isDroneSpawner =
        barrel.projectileType === 'drone' ||
        barrel.projectileType === 'minion' ||
        barrel.projectileType === 'swarm';
      const barrelWantsFire =
        wantsFire || barrel.autoFire || barrel.isAutoTurret || barrel.shape === 'auto_turret';

      if (!barrelWantsFire || barrel.damageMultiplier <= 0) {
        if (tank.barrelTimers[i] > reload) tank.barrelTimers[i] = reload;
        continue;
      }

      if (tank.barrelTimers[i] >= reload) {
        if (isDroneSpawner) {
          const activeDrones = this.countOwnerProjectilesByType(tank.id, ['drone', 'minion', 'swarm']);
          if (activeDrones >= maxAllowedDrones) {
            tank.barrelTimers[i] = reload;
            continue;
          }
        }

        tank.barrelTimers[i] -= reload;
        this.fireBarrel(tank, cls, barrel, i);
      }

      // Handle burst shots
      if (tank.barrelBurstLeft[i] > 0) {
        tank.barrelBurstTimer[i] -= dt;
        if (tank.barrelBurstTimer[i] <= 0) {
          tank.barrelBurstLeft[i]--;
          tank.barrelBurstTimer[i] = 0.065;
          this.fireBarrel(tank, cls, barrel, i, true);
        }
      }
    }
  }

  private fireBarrel(
    tank: TankEntity,
    cls: TankClassConfig,
    barrel: BarrelConfig,
    barrelIdx: number,
    isBurstFollowup = false,
  ): void {
    if (!isBurstFollowup && barrel.burstCount > 1) {
      tank.barrelBurstLeft[barrelIdx] = barrel.burstCount - 1;
      tank.barrelBurstTimer[barrelIdx] = 0.065;
    }

    const baseAngle =
      barrel.isAutoTurret || barrel.shape === 'auto_turret'
        ? (tank.autoTurretAngles[barrelIdx] ?? tank.angle)
        : tank.angle + barrel.angleOffset;

    const scale = tank.radius / Math.max(1, cls.bodySize);
    const cos = Math.cos(baseAngle);
    const sin = Math.sin(baseAngle);
    const perpX = -sin;
    const perpY = cos;

    const muzzleX = tank.x + cos * (barrel.length + barrel.offsetX) * scale + perpX * barrel.offsetY * scale;
    const muzzleY = tank.y + sin * (barrel.length + barrel.offsetX) * scale + perpY * barrel.offsetY * scale;

    const { speed, damage, penetration } = computeBulletStats(barrel, tank.stats);
    const count = Math.max(1, barrel.projectileCount);

    for (let k = 0; k < count; k++) {
      const spreadOffset =
        count > 1
          ? ((k / (count - 1)) - 0.5) * Math.max(0.12, barrel.spread) + (Math.random() - 0.5) * 0.04
          : (Math.random() - 0.5) * barrel.spread;
      const shotAngle = baseAngle + spreadOffset;

      const finalSpeed = barrel.projectileType === 'trap' ? speed * 1.15 : speed;
      const finalLife = barrel.projectileType === 'trap' ? Math.max(8, barrel.bulletLifespan) : barrel.bulletLifespan;
      const finalKb = barrel.recoil * (barrel.bulletKnockback ?? 1);

      this.spawnProjectile(
        tank.id,
        tank.teamId,
        tank.teamColor,
        muzzleX,
        muzzleY,
        shotAngle,
        finalSpeed,
        barrel.bulletSize * scale,
        damage,
        penetration,
        finalLife,
        finalKb,
        barrel.projectileType,
        barrel.weaponBehavior,
        barrelIdx,
        {
          shape: barrel.bulletShape,
          color: barrel.bulletColor,
          trail: barrel.bulletTrail,
          spin: barrel.bulletSpin,
        },
      );
    }

    // Apply gradual recoil to firing tank
    if (barrel.recoil > 0 && !tank.godMode) {
      const rScale = 0.72;
      tank.kbVx = (tank.kbVx ?? 0) - cos * barrel.recoil * rScale;
      tank.kbVy = (tank.kbVy ?? 0) - sin * barrel.recoil * rScale;
    }

    if (tank.isPlayer && barrel.bulletSize >= 18) {
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.22);
    }
  }

  private updateShape(shape: ShapeEntity, dt: number): void {
    if (shape.hitFlash > 0) shape.hitFlash = Math.max(0, shape.hitFlash - dt);
    shape.angle += shape.angularVel * dt;
    shape.actionTimer = (shape.actionTimer ?? 2) - dt;

    const spec = SHAPE_SPECS[shape.kind];

    if (shape.kind === 'crasher' || shape.kind === 'sentry_crasher') {
      let nearest: TankEntity | null = null;
      let bestDist = shape.kind === 'sentry_crasher' ? 560 : 420;
      for (const t of this.tanks) {
        if (t.hp <= 0 || t.opacity < 0.35) continue;
        const d = Math.hypot(t.x - shape.x, t.y - shape.y);
        if (d < bestDist) {
          bestDist = d;
          nearest = t;
        }
      }
      if (nearest) {
        const a = Math.atan2(nearest.y - shape.y, nearest.x - shape.x);
        const accel = shape.kind === 'sentry_crasher' ? PHYSICS_CONFIG.sentryAccel : PHYSICS_CONFIG.crasherAccel;
        shape.vx += Math.cos(a) * accel * dt;
        shape.vy += Math.sin(a) * accel * dt;
        shape.angle = lerpAngle(shape.angle, a, 1 - Math.exp(-8 * dt));

        // Sentry Crasher fires light pink defensive shots while pursuing
        if (shape.kind === 'sentry_crasher' && (shape.actionTimer ?? 0) <= 0) {
          shape.actionTimer = 1.65;
          this.spawnProjectile(
            'boss_sentry',
            'shape_sentry',
            'pink',
            shape.x + Math.cos(a) * (shape.radius + 4),
            shape.y + Math.sin(a) * (shape.radius + 4),
            a,
            340,
            6,
            10,
            10,
            1.4,
            14,
            'bullet',
            'standard',
            0,
          );
        }
      }
    } else if (shape.kind === 'heptagon') {
      // Armored Heptagons slowly regenerate if left undisturbed
      if (shape.hitFlash <= 0 && shape.hp < shape.maxHp) {
        shape.hp = Math.min(shape.maxHp, shape.hp + shape.maxHp * 0.014 * dt);
      }
    } else if (shape.kind === 'octagon') {
      // Octagons emit slow defensive bolts when damaged below 75% HP
      if (shape.hp < shape.maxHp * 0.75 && (shape.actionTimer ?? 0) <= 0) {
        shape.actionTimer = 3.2;
        for (let k = 0; k < 4; k++) {
          const sa = shape.angle + (k * Math.PI) / 2;
          this.spawnProjectile(
            'boss_octagon',
            'shape_sentry',
            'orange',
            shape.x + Math.cos(sa) * shape.radius,
            shape.y + Math.sin(sa) * shape.radius,
            sa,
            250,
            8,
            14,
            14,
            1.35,
            18,
            'bullet',
            'standard',
            k,
          );
        }
      }
    } else if (spec.isShiny) {
      if (shape.kind === 'shiny_triangle' && shape.hitFlash > 0) {
        shape.vx += Math.cos(shape.angle) * 260 * dt;
        shape.vy += Math.sin(shape.angle) * 260 * dt;
      }
    }

    shape.x += shape.vx * dt;
    shape.y += shape.vy * dt;
    const shapeDrag = Math.exp(-PHYSICS_CONFIG.shapeDragRate * dt);
    shape.vx *= shapeDrag;
    shape.vy *= shapeDrag;

    // Gentle drift keepalive (dt-timed impulses)
    if (Math.hypot(shape.vx, shape.vy) < (shape.kind === 'egg' ? 16 : 9) && (shape.actionTimer ?? 0) <= 0) {
      const kick = shape.kind === 'egg' ? 32 : 16;
      shape.vx += (Math.random() - 0.5) * kick;
      shape.vy += (Math.random() - 0.5) * kick;
      if (shape.kind !== 'sentry_crasher' && shape.kind !== 'octagon' && !spec.isShiny) {
        shape.actionTimer = 2.0 + Math.random() * 2.0;
      }
    }

    clampToArena(shape, this.config.width, this.config.height, 0.8);
  }

  private updateBoss(boss: BossEntity, dt: number): void {
    if (boss.hp <= 0) return;
    if (boss.hitFlash > 0) boss.hitFlash = Math.max(0, boss.hitFlash - dt);

    const spec = BOSS_SPECS[boss.type];
    boss.phase = boss.hp < boss.maxHp * 0.5 ? 2 : 1;

    // Find closest visible tank
    let target: TankEntity | null = null;
    let bestDist = 1100;
    for (const t of this.tanks) {
      if (t.hp <= 0 || t.opacity < 0.35) continue;
      const d = Math.hypot(t.x - boss.x, t.y - boss.y);
      if (d < bestDist) {
        bestDist = d;
        target = t;
      }
    }

    if (target) {
      const a = Math.atan2(target.y - boss.y, target.x - boss.x);
      const desiredDist = boss.type === 'fortress' ? 380 : 280;
      const dir = bestDist > desiredDist ? 1 : -0.4;
      boss.vx += Math.cos(a) * spec.speed * dir * 2.5 * dt;
      boss.vy += Math.sin(a) * spec.speed * dir * 2.5 * dt;
      boss.angle = lerpAngle(boss.angle, a, 2.5 * dt);
    } else {
      boss.angle += 0.45 * dt;
      boss.vx += Math.cos(boss.angle) * 40 * dt;
      boss.vy += Math.sin(boss.angle) * 40 * dt;
    }

    boss.vx *= Math.exp(-2.8 * dt);
    boss.vy *= Math.exp(-2.8 * dt);
    boss.x += boss.vx * dt;
    boss.y += boss.vy * dt;
    clampToArena(boss, this.config.width, this.config.height, 0.5);

    // Rotate perimeter turrets
    for (let i = 0; i < boss.turretAngles.length; i++) {
      boss.turretAngles[i] += (boss.phase === 2 ? 1.5 : 0.8) * dt;
    }

    boss.attackTimer -= dt * (boss.phase === 2 ? 1.35 : 1);
    if (boss.telegraphTimer > 0) {
      boss.telegraphTimer -= dt;
      if (boss.telegraphTimer <= 0) {
        this.executeBossSpecialAttack(boss, target);
      }
    } else if (boss.attackTimer <= 0 && target) {
      boss.telegraphTimer = 0.55;
      boss.telegraphType = boss.type;
      boss.attackTimer = boss.type === 'destroyer_boss' ? 2.4 : 1.75;
    }
  }

  private executeBossSpecialAttack(boss: BossEntity, target: TankEntity | null): void {
    const aim = target ? Math.atan2(target.y - boss.y, target.x - boss.x) : boss.angle;
    const bossActiveDrones = this.countOwnerProjectilesByType(boss.id, ['drone', 'trap']);
    if (boss.type === 'guardian') {
      if (bossActiveDrones >= 8) return;
      for (let i = -2; i <= 2; i++) {
        this.spawnProjectile(
          boss.id,
          'boss_team',
          'pink',
          boss.x + Math.cos(aim + i * 0.28) * boss.radius,
          boss.y + Math.sin(aim + i * 0.28) * boss.radius,
          aim + i * 0.28,
          360,
          13,
          20,
          26,
          7,
          25,
          'drone',
          'homing',
          i,
        );
      }
    } else if (boss.type === 'summoner') {
      if (bossActiveDrones >= 8) return;
      for (let i = 0; i < 6; i++) {
        const a = boss.angle + (i * Math.PI * 2) / 6;
        this.spawnProjectile(
          boss.id,
          'boss_team',
          'yellow',
          boss.x + Math.cos(a) * boss.radius,
          boss.y + Math.sin(a) * boss.radius,
          a,
          320,
          14,
          16,
          24,
          8,
          20,
          'drone',
          'homing',
          i,
        );
      }
    } else if (boss.type === 'destroyer_boss') {
      for (let i = -1; i <= 1; i++) {
        this.spawnProjectile(
          boss.id,
          'boss_team',
          'red',
          boss.x + Math.cos(aim + i * 0.18) * boss.radius,
          boss.y + Math.sin(aim + i * 0.18) * boss.radius,
          aim + i * 0.18,
          500,
          24,
          44,
          65,
          2.6,
          120,
          'bullet',
          'standard',
          i,
        );
      }
    } else if (boss.type === 'overlord_king') {
      if (bossActiveDrones >= 8) return;
      for (let i = 0; i < 4; i++) {
        const a = aim + (i * Math.PI) / 2;
        this.spawnProjectile(
          boss.id,
          'boss_team',
          'purple',
          boss.x + Math.cos(a) * boss.radius,
          boss.y + Math.sin(a) * boss.radius,
          a,
          390,
          14,
          22,
          32,
          9,
          20,
          'drone',
          'homing',
          i,
        );
      }
    } else if (boss.type === 'fortress') {
      if (bossActiveDrones >= 10) return;
      for (let i = 0; i < 8; i++) {
        const a = boss.angle + (i * Math.PI * 2) / 8;
        this.spawnProjectile(
          boss.id,
          'boss_team',
          'cyan',
          boss.x + Math.cos(a) * boss.radius,
          boss.y + Math.sin(a) * boss.radius,
          a,
          300,
          16,
          24,
          40,
          9,
          20,
          'trap',
          'standard',
          i,
        );
      }
    } else {
      // Colossus radial barrage
      const count = boss.phase === 2 ? 12 : 8;
      for (let i = 0; i < count; i++) {
        const a = boss.angle + (i * Math.PI * 2) / count;
        this.spawnProjectile(
          boss.id,
          'boss_team',
          'yellow',
          boss.x + Math.cos(a) * boss.radius,
          boss.y + Math.sin(a) * boss.radius,
          a,
          440,
          16,
          28,
          36,
          2.5,
          45,
          'bullet',
          'standard',
          i,
        );
      }
    }
  }

  private updateProjectiles(dt: number): void {
    const ownerMap = new Map<string, TankEntity>();
    for (const t of this.tanks) ownerMap.set(t.id, t);

    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (!p.active) continue;

      p.age += dt;
      if (p.age >= p.lifespan || p.hp <= 0) {
        p.active = false;
        continue;
      }

      if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);

      const owner = ownerMap.get(p.ownerId);

      // Special projectile physics
      if (p.type === 'trap') {
        const trapDrag = Math.exp(-PHYSICS_CONFIG.trapDragRate * dt);
        p.vx *= trapDrag;
        p.vy *= trapDrag;
        p.angle += 1.35 * dt;
      } else if (p.type === 'rocket' || p.type === 'missile' || p.behavior === 'thruster') {
        const thrust = p.speed * 1.65;
        p.vx += Math.cos(p.angle) * thrust * dt;
        p.vy += Math.sin(p.angle) * thrust * dt;
        const cap = p.speed * 1.38;
        const mag = Math.hypot(p.vx, p.vy);
        if (mag > cap) {
          p.vx = (p.vx / mag) * cap;
          p.vy = (p.vy / mag) * cap;
        }
        if (p.behavior === 'split') {
          p.subFireTimer = (p.subFireTimer ?? 0.3) - dt;
          if (p.subFireTimer <= 0) {
            p.subFireTimer = 0.28;
            // Skimmer fires perpendicular side thrusters
            for (const dir of [-1, 1]) {
              const sideAngle = p.angle + dir * (Math.PI / 2);
              this.spawnProjectile(
                p.ownerId,
                p.teamId,
                p.teamColor,
                p.x,
                p.y,
                sideAngle,
                310,
                6,
                p.damage * 0.28,
                6,
                0.7,
                10,
                'bullet',
                'standard',
                p.barrelIdx,
              );
            }
          }
        }
      } else if (p.type === 'drone' || p.type === 'minion' || p.type === 'swarm') {
        let tx = p.x + p.vx;
        let ty = p.y + p.vy;

        if (owner && owner.hp > 0) {
          if (owner.firing) {
            tx = owner.aimWorldX;
            ty = owner.aimWorldY;
          } else if (owner.altFiring) {
            // Repel away from cursor
            tx = owner.x - (owner.aimWorldX - owner.x);
            ty = owner.y - (owner.aimWorldY - owner.y);
          } else {
            // Orbit around owner or auto-target nearby enemies
            let autoTarget: { x: number; y: number } | null = null;
            let best = 360;
            for (const other of this.tanks) {
              if (other.id === owner.id || other.hp <= 0 || other.opacity < 0.35) continue;
              if (!this.config.friendlyFire && other.teamId === owner.teamId) continue;
              const d = Math.hypot(other.x - p.x, other.y - p.y);
              if (d < best) {
                best = d;
                autoTarget = other;
              }
            }
            if (autoTarget) {
              tx = autoTarget.x;
              ty = autoTarget.y;
            } else {
              const orbitAngle = this.simTime * 1.6 + (i % 8) * (Math.PI / 4);
              tx = owner.x + Math.cos(orbitAngle) * 85;
              ty = owner.y + Math.sin(orbitAngle) * 85;
            }
          }
        } else if (p.ownerId.startsWith('boss_')) {
          // Boss drone seeks nearest player/bot tank
          let nearest: TankEntity | null = null;
          let best = 650;
          for (const t of this.tanks) {
            if (t.hp <= 0 || t.opacity < 0.35) continue;
            const d = Math.hypot(t.x - p.x, t.y - p.y);
            if (d < best) {
              best = d;
              nearest = t;
            }
          }
          if (nearest) {
            tx = nearest.x;
            ty = nearest.y;
          }
        }

        const desired = Math.atan2(ty - p.y, tx - p.x);
        const accel = p.speed * PHYSICS_CONFIG.droneAccelFactor;
        p.vx += Math.cos(desired) * accel * dt;
        p.vy += Math.sin(desired) * accel * dt;
        const mag = Math.hypot(p.vx, p.vy);
        if (mag > p.speed) {
          p.vx = (p.vx / mag) * p.speed;
          p.vy = (p.vy / mag) * p.speed;
        }
        p.angle = Math.atan2(p.vy, p.vx);

        // Factory minions shoot mini-bullets toward cursor / nearest enemy (moderate rate)
        if (p.type === 'minion') {
          p.subFireTimer = (p.subFireTimer ?? 0.85) - dt;
          if (p.subFireTimer <= 0) {
            p.subFireTimer = 1.05;
            this.spawnProjectile(
              p.ownerId,
              p.teamId,
              p.teamColor,
              p.x + Math.cos(p.angle) * (p.radius + 6),
              p.y + Math.sin(p.angle) * (p.radius + 6),
              p.angle,
              480,
              6,
              p.damage * 0.4,
              7,
              1.1,
              12,
              'bullet',
              'standard',
              p.barrelIdx,
            );
          }
        }
      } else if (p.behavior === 'homing') {
        let bestTarget: { x: number; y: number } | null = null;
        let bestD = 380;
        for (const t of this.tanks) {
          if (t.id === p.ownerId || t.hp <= 0 || t.opacity < 0.35) continue;
          if (!this.config.friendlyFire && t.teamId === p.teamId) continue;
          const d = Math.hypot(t.x - p.x, t.y - p.y);
          if (d < bestD) {
            bestD = d;
            bestTarget = t;
          }
        }
        if (bestTarget) {
          const desired = Math.atan2(bestTarget.y - p.y, bestTarget.x - p.x);
          p.angle = lerpAngle(p.angle, desired, 3.0 * dt);
          const mag = Math.hypot(p.vx, p.vy) || p.speed;
          p.vx = Math.cos(p.angle) * mag;
          p.vy = Math.sin(p.angle) * mag;
        }
      } else if (p.behavior === 'boomer') {
        if (p.age > p.lifespan * 0.45 && owner) {
          const back = Math.atan2(owner.y - p.y, owner.x - p.x);
          p.vx += Math.cos(back) * p.speed * 3.2 * dt;
          p.vy += Math.sin(back) * p.speed * 3.2 * dt;
        }
      } else {
        // Gentle aerodynamic drag for smoother projectile motion
        const bDrag = Math.exp(-PHYSICS_CONFIG.projectileDragRate * dt);
        p.vx *= bDrag;
        p.vy *= bDrag;
      }

      if (p.spin && p.type !== 'drone' && p.type !== 'minion' && p.type !== 'swarm') {
        p.angle += p.spin * dt;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.x < 0 || p.x > this.config.width || p.y < 0 || p.y > this.config.height) {
        if (p.type === 'drone' || p.type === 'minion') {
          clampToArena(p, this.config.width, this.config.height, 0.5);
        } else {
          p.active = false;
        }
      }
    }
  }

  private resolveCollisions(dt: number): void {
    this.shapeHash.clear();
    for (const s of this.shapes) {
      if (s.hp > 0) this.shapeHash.insert(s);
    }

    this.tankHash.clear();
    for (const t of this.tanks) {
      if (t.hp > 0) this.tankHash.insert(t);
    }

    this.projHash.clear();
    for (const p of this.projectiles) {
      if (p.active && p.hp > 0) this.projHash.insert(p);
    }

    const tankById = new Map<string, TankEntity>();
    for (const t of this.tanks) tankById.set(t.id, t);

    // A. Tank vs Obstacles
    for (const tank of this.tanks) {
      if (tank.hp <= 0) continue;
      for (const obs of this.obstacles) {
        const col = checkCircleCollision(tank.x, tank.y, tank.radius, obs.x, obs.y, obs.radius);
        if (col.colliding) {
          tank.x -= col.nx * col.overlap;
          tank.y -= col.ny * col.overlap;
        }
      }
    }

    // B. Tank vs Tank
    for (let i = 0; i < this.tanks.length; i++) {
      const a = this.tanks[i];
      if (a.hp <= 0) continue;
      const nearby = this.tankHash.query(a.x, a.y, a.radius + 80);
      for (const b of nearby) {
        if (b.id <= a.id || b.hp <= 0) continue;
        const col = checkCircleCollision(a.x, a.y, a.radius, b.x, b.y, b.radius);
        if (!col.colliding) continue;

        a.x -= col.nx * col.overlap * 0.5;
        a.y -= col.ny * col.overlap * 0.5;
        b.x += col.nx * col.overlap * 0.5;
        b.y += col.ny * col.overlap * 0.5;

        const sameTeam = !this.config.friendlyFire && a.teamId === b.teamId;
        if (sameTeam) continue;

        const clsA = getTankClass(a.classId, this.customTanks, a.customConfig);
        const clsB = getTankClass(b.classId, this.customTanks, b.customConfig);
        const dmgA = computeBodyDamage(a.stats, clsA);
        const dmgB = computeBodyDamage(b.stats, clsB);
        const res = resolveMutualDamage(a.hp, dmgA, b.hp, dmgB, dt * 5);

        if (!this.isTankProtected(a)) {
          a.hp -= res.aDamageTaken;
          a.hitFlash = 0.08;
          a.lastDamagedById = b.id;
          a.lastDamagedByName = b.name;
        }
        if (!this.isTankProtected(b)) {
          b.hp -= res.bDamageTaken;
          b.hitFlash = 0.08;
          b.lastDamagedById = a.id;
          b.lastDamagedByName = a.name;
        }
        if (!a.godMode) {
          a.kbVx = (a.kbVx ?? 0) - col.nx * PHYSICS_CONFIG.tankBodyPushForce * dt * 8;
          a.kbVy = (a.kbVy ?? 0) - col.ny * PHYSICS_CONFIG.tankBodyPushForce * dt * 8;
        }
        if (!b.godMode) {
          b.kbVx = (b.kbVx ?? 0) + col.nx * PHYSICS_CONFIG.tankBodyPushForce * dt * 8;
          b.kbVy = (b.kbVy ?? 0) + col.ny * PHYSICS_CONFIG.tankBodyPushForce * dt * 8;
        }
      }
    }

    // C. Tank vs Shape
    for (const tank of this.tanks) {
      if (tank.hp <= 0) continue;
      const cls = getTankClass(tank.classId, this.customTanks, tank.customConfig);
      const bodyDmg = computeBodyDamage(tank.stats, cls);
      const nearbyShapes = this.shapeHash.query(tank.x, tank.y, tank.radius + 90);
      for (const shape of nearbyShapes) {
        if (shape.hp <= 0) continue;
        const col = checkCircleCollision(tank.x, tank.y, tank.radius, shape.x, shape.y, shape.radius);
        if (!col.colliding) continue;

        const shapeMass = shape.mass ?? 1;
        const tankShare = Math.min(0.85, shapeMass / (1 + shapeMass));
        tank.x -= col.nx * col.overlap * tankShare;
        tank.y -= col.ny * col.overlap * tankShare;
        shape.x += col.nx * col.overlap * (1 - tankShare);
        shape.y += col.ny * col.overlap * (1 - tankShare);

        const res = resolveMutualDamage(tank.hp, bodyDmg, shape.hp, shape.damage, dt * 6);
        if (!this.isTankProtected(tank)) {
          tank.hp -= res.aDamageTaken;
          tank.hitFlash = 0.06;
        }
        shape.hp -= res.bDamageTaken;
        shape.hitFlash = 0.08;
        if (shape.hp <= 0) {
          this.awardShapeKill(tank, shape);
        }
      }
    }

    // D. Projectiles vs Obstacles, Projectiles, Shapes, Tanks, Bosses
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (!p.active || p.hp <= 0) continue;

      // Obstacle hit
      let hitObstacle = false;
      for (const obs of this.obstacles) {
        const col = checkCircleCollision(p.x, p.y, p.radius, obs.x, obs.y, obs.radius);
        if (col.colliding) {
          if (p.type === 'drone' || p.type === 'minion') {
            p.x -= col.nx * col.overlap;
            p.y -= col.ny * col.overlap;
          } else {
            p.active = false;
            hitObstacle = true;
            break;
          }
        }
      }
      if (hitObstacle) continue;

      // Projectile vs Projectile
      const nearProjs = this.projHash.query(p.x, p.y, p.radius + 32);
      for (const other of nearProjs) {
        if (other.id <= p.id || !other.active || other.hp <= 0) continue;
        if (other.ownerId === p.ownerId) {
          // Drones push apart gently so they don't stack into one pixel
          if (p.type === 'drone' && other.type === 'drone') {
            const col = checkCircleCollision(p.x, p.y, p.radius, other.x, other.y, other.radius);
            if (col.colliding) {
              p.x -= col.nx * col.overlap * 0.4;
              p.y -= col.ny * col.overlap * 0.4;
              other.x += col.nx * col.overlap * 0.4;
              other.y += col.ny * col.overlap * 0.4;
            }
          }
          continue;
        }
        if (!this.config.friendlyFire && other.teamId === p.teamId) continue;
        if (!this.canProjectileHit(p, `proj:${other.id}`)) continue;

        const col = checkCircleCollision(p.x, p.y, p.radius, other.x, other.y, other.radius);
        if (!col.colliding) continue;

        this.markProjectileHit(p, `proj:${other.id}`, 0.14);
        this.markProjectileHit(other, `proj:${p.id}`, 0.14);

        const pDmg = p.damage;
        const oDmg = other.damage;
        p.hp -= oDmg * 0.65;
        other.hp -= pDmg * 0.65;
        if (p.hp <= 0) p.active = false;
        if (other.hp <= 0) other.active = false;
      }
      if (!p.active) continue;

      // Projectile vs Shape
      const nearShapes = this.shapeHash.query(p.x, p.y, p.radius + 85);
      for (const shape of nearShapes) {
        if (shape.hp <= 0) continue;
        if (!this.canProjectileHit(p, shape.id)) continue;
        const col = checkCircleCollision(p.x, p.y, p.radius, shape.x, shape.y, shape.radius);
        if (!col.colliding) continue;

        this.markProjectileHit(p, shape.id);

        const mass = shape.mass ?? 1;
        shape.hp -= p.damage;
        shape.hitFlash = 0.08;
        shape.vx += col.nx * (48 / mass);
        shape.vy += col.ny * (48 / mass);

        p.hp -= shape.damage * 0.7;
        if (p.hp <= 0) p.active = false;

        if (shape.hp <= 0) {
          const owner = tankById.get(p.ownerId);
          this.awardShapeKill(owner, shape);
        }
        if (!p.active) break;
      }
      if (!p.active) continue;

      // Projectile vs Tank (single-hit per projectile so high penetration never deals 60Hz stacked damage)
      const nearTanks = this.tankHash.query(p.x, p.y, p.radius + 50);
      for (const target of nearTanks) {
        if (target.hp <= 0 || target.id === p.ownerId) continue;
        if (!this.config.friendlyFire && target.teamId === p.teamId) continue;
        if (!this.canProjectileHit(p, target.id)) continue;

        const col = checkCircleCollision(p.x, p.y, p.radius, target.x, target.y, target.radius);
        if (!col.colliding) continue;

        this.markProjectileHit(p, target.id);

        if (!this.isTankProtected(target)) {
          target.hp -= p.damage;
          target.hitFlash = 0.09;
          target.opacity = Math.min(1, target.opacity + 0.5);
          // Smooth, gradual knockback accumulation
          const kbMag = p.knockback * PHYSICS_CONFIG.knockbackImpulseScale + PHYSICS_CONFIG.knockbackBaseImpulse;
          target.kbVx = (target.kbVx ?? 0) + col.nx * kbMag;
          target.kbVy = (target.kbVy ?? 0) + col.ny * kbMag;
          target.lastDamagedById = p.ownerId;
          const owner = tankById.get(p.ownerId);
          target.lastDamagedByName = owner ? owner.name : shapeOrBossName(p.ownerId);
        }

        const cls = getTankClass(target.classId, this.customTanks, target.customConfig);
        p.hp -= computeBodyDamage(target.stats, cls) * 0.55;
        if (p.hp <= 0) {
          p.active = false;
          break;
        }
      }
      if (!p.active) continue;

      // Projectile vs Boss
      if (!p.ownerId.startsWith('boss_')) {
        for (const boss of this.bosses) {
          if (boss.hp <= 0) continue;
          if (!this.canProjectileHit(p, boss.id)) continue;
          const col = checkCircleCollision(p.x, p.y, p.radius, boss.x, boss.y, boss.radius);
          if (!col.colliding) continue;
          this.markProjectileHit(p, boss.id);
          boss.hp -= p.damage;
          boss.hitFlash = 0.07;
          p.hp -= boss.damage * 0.8;
          if (p.hp <= 0) p.active = false;
          if (boss.hp <= 0) {
            const owner = tankById.get(p.ownerId);
            this.awardBossKill(owner, boss);
          }
          if (!p.active) break;
        }
      }
    }

    // E. Boss vs Tank body collision
    for (const boss of this.bosses) {
      if (boss.hp <= 0) continue;
      for (const tank of this.tanks) {
        if (tank.hp <= 0) continue;
        const col = checkCircleCollision(boss.x, boss.y, boss.radius, tank.x, tank.y, tank.radius);
        if (!col.colliding) continue;
        tank.x += col.nx * col.overlap;
        tank.y += col.ny * col.overlap;
        if (!this.isTankProtected(tank)) {
          tank.hp -= boss.damage * dt * 2.5;
          tank.hitFlash = 0.08;
          tank.lastDamagedById = boss.id;
          tank.lastDamagedByName = boss.name;
        }
      }
    }

    // Guarantee protected tanks never lose HP after collisions
    for (const tank of this.tanks) {
      if (tank.godMode || tank.infiniteHp) {
        tank.hp = tank.maxHp;
      }
    }
  }

  private awardShapeKill(killer: TankEntity | undefined, shape: ShapeEntity): void {
    // Octagon releases a parting burst of amber shards when shattered
    if (shape.kind === 'octagon') {
      for (let k = 0; k < 6; k++) {
        const a = shape.angle + (k * Math.PI) / 3;
        this.spawnProjectile(
          'boss_octagon',
          'shape_sentry',
          'orange',
          shape.x,
          shape.y,
          a,
          290,
          7,
          12,
          10,
          0.85,
          15,
          'bullet',
          'standard',
          k,
        );
      }
    }

    if (killer && killer.hp > 0) {
      const xpGain = shape.xpValue * this.config.xpMultiplier;
      killer.score += Math.round(shape.scoreValue * this.config.xpMultiplier);
      const cls = getTankClass(killer.classId, this.customTanks, killer.customConfig);
      applyXpAndLevelUp(killer, xpGain, cls, this.config.levelCap);
    }
  }

  private awardBossKill(killer: TankEntity | undefined, boss: BossEntity): void {
    this.hitstopTimer = 0.06;
    this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.65);
    this.callbacks.onBossEvent?.('defeat', boss.name);

    if (killer) {
      const xpGain = boss.xpReward * this.config.xpMultiplier;
      killer.score += Math.round(boss.scoreReward * this.config.xpMultiplier);
      killer.kills++;
      const cls = getTankClass(killer.classId, this.customTanks, killer.customConfig);
      applyXpAndLevelUp(killer, xpGain, cls, this.config.levelCap);
      this.pushKillFeed(killer.name, boss.name, getTankClass(killer.classId, this.customTanks).name);
    }
  }

  private pushKillFeed(killerName: string, victimName: string, weaponName: string): void {
    const item: KillFeedItem = {
      id: this.genId('kf'),
      killerName,
      victimName,
      weaponName,
      timestamp: Date.now(),
    };
    this.killFeed = [item, ...this.killFeed].slice(0, 6);
    this.callbacks.onKillFeed?.(item);
  }

  private handleDeathsAndRespawns(dt: number): void {
    // Cleanup dead shapes
    for (let i = this.shapes.length - 1; i >= 0; i--) {
      if (this.shapes[i].hp <= 0) {
        this.shapes.splice(i, 1);
      }
    }

    // Cleanup dead bosses
    for (let i = this.bosses.length - 1; i >= 0; i--) {
      if (this.bosses[i].hp <= 0) {
        this.bosses.splice(i, 1);
      }
    }

    // Cleanup dead tanks (never kill God Mode / Infinite HP tanks)
    for (let i = this.tanks.length - 1; i >= 0; i--) {
      const dead = this.tanks[i];
      if (dead.godMode || dead.infiniteHp) {
        dead.hp = dead.maxHp;
        continue;
      }
      if (dead.hp > 0) continue;

      dead.deaths++;

      const killer = dead.lastDamagedById ? this.tanks.find((t) => t.id === dead.lastDamagedById) : undefined;
      if (killer && killer.id !== dead.id) {
        killer.kills++;
        const xpBounty = Math.max(250, Math.round(dead.xp * 0.45));
        killer.score += Math.max(250, Math.round(dead.score * 0.5));
        const kCls = getTankClass(killer.classId, this.customTanks, killer.customConfig);
        applyXpAndLevelUp(killer, xpBounty, kCls, this.config.levelCap);
        this.pushKillFeed(killer.name, dead.name, kCls.name);
        if (killer.isPlayer) {
          this.hitstopTimer = 0.045;
          this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.35);
        }
      } else if (dead.lastDamagedByName) {
        this.pushKillFeed(dead.lastDamagedByName, dead.name, 'Collision');
      }

      if (dead.isPlayer && !this.isHeadless) {
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.7);
        this.callbacks.onPlayerDeath?.({
          killerName: dead.lastDamagedByName || 'Arena Hazard',
          score: dead.score,
          level: dead.level,
          kills: dead.kills,
          survivalSec: Math.round(this.simTime - dead.spawnTime),
        });
      }

      this.botMemories.delete(dead.id);
      this.tanks.splice(i, 1);

      // In test arena, respawn target dummy automatically
      if (this.config.mode === 'test_arena' && dead.teamId === 'dummy_team') {
        this.spawnDummyTarget(
          this.config.width / 2 + (Math.random() - 0.5) * 650,
          this.config.height / 2 + (Math.random() - 0.5) * 650,
        );
      }
    }

    // Respawn shapes gradually
    this.shapeRespawnTimer += dt;
    if (this.shapeRespawnTimer >= 0.45) {
      this.shapeRespawnTimer = 0;
      const target = this.config.mode === 'test_arena' ? 24 : this.getTargetShapeCount();
      if (this.shapes.length < target) {
        const deficit = Math.min(4, target - this.shapes.length);
        for (let i = 0; i < deficit; i++) {
          this.spawnRandomShape();
        }
      }
    }

    // Respawn bots to maintain config.botCount (in Sandbox only when botCount > 0)
    if (this.config.mode !== 'test_arena' && this.config.botCount > 0) {
      this.botRespawnTimer += dt;
      if (this.botRespawnTimer >= 1.5) {
        this.botRespawnTimer = 0;
        const currentBots = this.tanks.filter((t) => t.isBot).length;
        if (currentBots < this.config.botCount) {
          this.spawnBot();
        }
      }
    }

    // Periodic boss spawning
    if (this.config.bossEnabled && this.config.mode !== 'sandbox' && this.config.mode !== 'test_arena') {
      if (this.bosses.length === 0) {
        this.bossSpawnTimer -= dt;
        if (this.bossSpawnTimer <= 0) {
          this.bossSpawnTimer = 95;
          this.spawnBoss();
        }
      }
    }
  }

  public upgradePlayerStat(tankId: string, stat: StatKey): boolean {
    const tank = this.tanks.find((t) => t.id === tankId);
    if (!tank) return false;
    const cls = getTankClass(tank.classId, this.customTanks, tank.customConfig);
    return upgradeTankStat(tank, stat, cls);
  }

  public evolvePlayerTank(tankId: string, nextClassId: string, bypassUnlock = false): boolean {
    const tank = this.tanks.find((t) => t.id === tankId);
    if (!tank) return false;
    return evolveTankClass(tank, nextClassId, this.customTanks, bypassUnlock);
  }

  public getLeaderboard(limit = 8): LeaderboardEntry[] {
    return [...this.tanks]
      .filter((t) => t.teamId !== 'dummy_team')
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((t) => ({
        id: t.id,
        name: t.name,
        score: t.score,
        level: t.level,
        kills: t.kills,
        classId: t.classId,
        teamColor: t.teamColor,
      }));
  }

  public getTeamScores(): Array<{ color: TeamColorId; score: number; count: number }> {
    const map = new Map<TeamColorId, { score: number; count: number }>();
    for (const t of this.tanks) {
      if (t.teamId === 'dummy_team') continue;
      const cur = map.get(t.teamColor) ?? { score: 0, count: 0 };
      cur.score += t.score;
      cur.count++;
      map.set(t.teamColor, cur);
    }
    return Array.from(map.entries())
      .map(([color, val]) => ({ color, ...val }))
      .sort((a, b) => b.score - a.score);
  }

  public serializeSnapshot(): {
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
      stats: TankEntity['stats'];
      opacity: number;
      hitFlash: number;
      invincibleTimer: number;
    }>;
    shapes: Array<{
      id: string;
      kind: ShapeKind;
      x: number;
      y: number;
      angle: number;
      radius: number;
      hp: number;
      maxHp: number;
      color: string;
      sides: number;
      hitFlash: number;
    }>;
    bosses: Array<{
      id: string;
      type: BossType;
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
      turretAngles: number[];
    }>;
    projectiles: Array<{
      id: string;
      ownerId: string;
      teamColor: TeamColorId;
      type: ProjectileEntity['type'];
      shape?: ProjectileEntity['shape'];
      color?: string;
      x: number;
      y: number;
      angle: number;
      radius: number;
    }>;
    killFeed: KillFeedItem[];
  } {
    return {
      simTime: this.simTime,
      tanks: this.tanks.map((t) => ({
        id: t.id,
        name: t.name,
        teamId: t.teamId,
        teamColor: t.teamColor,
        classId: t.classId,
        customConfig: t.customConfig,
        x: Math.round(t.x * 10) / 10,
        y: Math.round(t.y * 10) / 10,
        vx: Math.round(t.vx),
        vy: Math.round(t.vy),
        angle: Math.round(t.angle * 1000) / 1000,
        radius: Math.round(t.radius * 10) / 10,
        hp: Math.round(t.hp),
        maxHp: Math.round(t.maxHp),
        xp: Math.round(t.xp),
        level: t.level,
        score: Math.round(t.score),
        kills: t.kills,
        upgradePoints: t.upgradePoints,
        stats: t.stats,
        opacity: Math.round(t.opacity * 100) / 100,
        hitFlash: t.hitFlash,
        invincibleTimer: t.invincibleTimer,
      })),
      shapes: this.shapes.map((s) => ({
        id: s.id,
        kind: s.kind,
        x: Math.round(s.x),
        y: Math.round(s.y),
        angle: Math.round(s.angle * 100) / 100,
        radius: s.radius,
        hp: Math.round(s.hp),
        maxHp: s.maxHp,
        color: s.color,
        sides: s.sides,
        hitFlash: s.hitFlash,
      })),
      bosses: this.bosses.map((b) => ({
        id: b.id,
        type: b.type,
        name: b.name,
        x: Math.round(b.x),
        y: Math.round(b.y),
        angle: Math.round(b.angle * 100) / 100,
        radius: b.radius,
        hp: Math.round(b.hp),
        maxHp: b.maxHp,
        color: b.color,
        telegraphTimer: b.telegraphTimer,
        hitFlash: b.hitFlash,
        turretAngles: b.turretAngles,
      })),
      projectiles: this.projectiles
        .filter((p) => p.active)
        .slice(0, 320)
        .map((p) => ({
          id: p.id,
          ownerId: p.ownerId,
          teamColor: p.teamColor,
          type: p.type,
          shape: p.shape,
          color: p.color,
          x: Math.round(p.x),
          y: Math.round(p.y),
          angle: Math.round(p.angle * 100) / 100,
          radius: Math.round(p.radius * 10) / 10,
        })),
      killFeed: this.killFeed,
    };
  }
}

function shapeOrBossName(ownerId: string): string {
  if (ownerId === 'boss_sentry') return 'Sentry Crasher';
  if (ownerId === 'boss_octagon') return 'Octagon';
  return 'Boss';
}

