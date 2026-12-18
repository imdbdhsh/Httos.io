import { MAP_THEMES, TEAM_COLORS } from './constants.ts';
import { darkenHexColor, lerpAngle } from './physics.ts';
import { getTankClass } from './tanks.ts';
import type {
  BarrelConfig,
  BodyShape,
  BossEntity,
  BulletShape,
  ColorblindPattern,
  GraphicsSettings,
  MapTheme,
  ObstacleEntity,
  Particle,
  ProjectileEntity,
  ShapeEntity,
  TankClassConfig,
  TankEntity,
  TeamColorId,
} from '../types/game.ts';

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface RenderWorldInput {
  width: number;
  height: number;
  tanks: TankEntity[];
  shapes: ShapeEntity[];
  bosses: BossEntity[];
  obstacles: ObstacleEntity[];
  projectiles: ProjectileEntity[];
  particles?: Particle[];
  customTanks: TankClassConfig[];
  mapTheme: MapTheme;
  graphics: GraphicsSettings;
  colorblindPattern: ColorblindPattern;
  shakeTrauma: number;
  camera: CameraState;
  simTime: number;
  interpAlpha?: number;
}

function getInterpolatedPose(
  entity: { x: number; y: number; angle: number; prevX?: number; prevY?: number; prevAngle?: number },
  alpha: number,
): { x: number; y: number; angle: number } {
  if (
    alpha >= 0.999 ||
    entity.prevX === undefined ||
    entity.prevY === undefined ||
    Math.hypot(entity.x - entity.prevX, entity.y - entity.prevY) > 180
  ) {
    return { x: entity.x, y: entity.y, angle: entity.angle };
  }
  return {
    x: entity.prevX + (entity.x - entity.prevX) * alpha,
    y: entity.prevY + (entity.y - entity.prevY) * alpha,
    angle: entity.prevAngle !== undefined ? lerpAngle(entity.prevAngle, entity.angle, alpha) : entity.angle,
  };
}

function drawPolygon(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, sides: number, angle: number): void {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = angle + (i * Math.PI * 2) / sides;
    const px = x + Math.cos(a) * radius;
    const py = y + Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, points: number, angle: number): void {
  ctx.beginPath();
  const total = points * 2;
  for (let i = 0; i < total; i++) {
    const r = i % 2 === 0 ? radius * 1.12 : radius * 0.56;
    const a = angle + (i * Math.PI) / points;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawShapePath(ctx: CanvasRenderingContext2D, s: ShapeEntity, x: number, y: number, angle: number): void {
  if (s.kind === 'egg') {
    ctx.beginPath();
    ctx.ellipse(x, y, s.radius * 0.84, s.radius * 1.14, angle, 0, Math.PI * 2);
    return;
  }
  drawPolygon(ctx, x, y, s.radius, s.sides, angle);
}

export function drawTankBodyShape(
  ctx: CanvasRenderingContext2D,
  shape: BodyShape,
  x: number,
  y: number,
  radius: number,
  angle: number,
): void {
  if (shape === 'circle') {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
  } else if (shape === 'square') {
    drawPolygon(ctx, x, y, radius * 1.16, 4, angle + Math.PI / 4);
  } else if (shape === 'triangle') {
    drawPolygon(ctx, x, y, radius * 1.22, 3, angle);
  } else if (shape === 'pentagon') {
    drawPolygon(ctx, x, y, radius * 1.12, 5, angle);
  } else if (shape === 'hexagon') {
    drawPolygon(ctx, x, y, radius * 1.08, 6, angle);
  } else {
    drawStar(ctx, x, y, radius, 5, angle);
  }
}

function drawColorblindMarker(
  ctx: CanvasRenderingContext2D,
  pattern: ColorblindPattern,
  x: number,
  y: number,
  radius: number,
): void {
  if (pattern === 'none') return;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 2;

  if (pattern === 'stripes') {
    ctx.beginPath();
    ctx.moveTo(x - radius * 0.45, y - radius * 0.35);
    ctx.lineTo(x + radius * 0.45, y + radius * 0.35);
    ctx.moveTo(x - radius * 0.45, y + radius * 0.15);
    ctx.lineTo(x + radius * 0.15, y + radius * 0.55);
    ctx.stroke();
  } else if (pattern === 'dots') {
    ctx.beginPath();
    ctx.arc(x - radius * 0.28, y, 2.6, 0, Math.PI * 2);
    ctx.arc(x + radius * 0.28, y, 2.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (pattern === 'crosshatch') {
    ctx.beginPath();
    ctx.moveTo(x - radius * 0.35, y - radius * 0.35);
    ctx.lineTo(x + radius * 0.35, y + radius * 0.35);
    ctx.moveTo(x + radius * 0.35, y - radius * 0.35);
    ctx.lineTo(x - radius * 0.35, y + radius * 0.35);
    ctx.stroke();
  } else if (pattern === 'chevron') {
    ctx.beginPath();
    ctx.moveTo(x - radius * 0.35, y + radius * 0.15);
    ctx.lineTo(x, y - radius * 0.3);
    ctx.lineTo(x + radius * 0.35, y + radius * 0.15);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawBarrel(
  ctx: CanvasRenderingContext2D,
  barrel: BarrelConfig,
  scale: number,
  tankAngle: number,
  autoAngle?: number,
): void {
  const angle = barrel.isAutoTurret || barrel.shape === 'auto_turret' ? (autoAngle ?? tankAngle) : tankAngle + barrel.angleOffset;
  ctx.save();
  ctx.rotate(angle);

  const ox = barrel.offsetX * scale;
  const oy = barrel.offsetY * scale;
  const len = barrel.length * scale;
  const w = barrel.width * scale;
  const hw = w / 2;

  ctx.fillStyle = barrel.color || '#94a3b8';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = Math.max(1.5, 2.5 * scale);
  ctx.lineJoin = 'round';

  if (barrel.shape === 'twin_rail') {
    const railH = Math.max(3 * scale, w * 0.34);
    const gap = w * 0.16;
    ctx.fillRect(ox, oy - hw, len, railH);
    ctx.strokeRect(ox, oy - hw, len, railH);
    ctx.fillRect(ox, oy + hw - railH, len, railH);
    ctx.strokeRect(ox, oy + hw - railH, len, railH);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(ox, oy - gap, len * 0.48, gap * 2);
    ctx.strokeRect(ox, oy - gap, len * 0.48, gap * 2);
  } else if (barrel.shape === 'gatling') {
    ctx.beginPath();
    ctx.rect(ox, oy - hw, len * 0.88, w);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.rect(ox + len * 0.88, oy - hw * 1.08, len * 0.12, w * 1.08);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = Math.max(1, 1.5 * scale);
    for (const frac of [-0.45, 0, 0.45]) {
      ctx.beginPath();
      ctx.moveTo(ox + len * 0.12, oy + hw * frac);
      ctx.lineTo(ox + len * 0.88, oy + hw * frac);
      ctx.stroke();
    }
  } else if (barrel.shape === 'rounded') {
    ctx.beginPath();
    const r = Math.min(hw, len * 0.45);
    ctx.moveTo(ox, oy - hw);
    ctx.lineTo(ox + len - r, oy - hw);
    ctx.arcTo(ox + len, oy - hw, ox + len, oy, r);
    ctx.arcTo(ox + len, oy + hw, ox + len - r, oy + hw, r);
    ctx.lineTo(ox, oy + hw);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    if (barrel.shape === 'drone_spawner' || barrel.shape === 'flared') {
      const endHalf = hw * 1.42;
      ctx.moveTo(ox, oy - hw * 0.85);
      ctx.lineTo(ox + len, oy - endHalf);
      ctx.lineTo(ox + len, oy + endHalf);
      ctx.lineTo(ox, oy + hw * 0.85);
    } else if (barrel.shape === 'trapezoid') {
      const endHalf = hw * 0.65;
      ctx.moveTo(ox, oy - hw * 1.15);
      ctx.lineTo(ox + len, oy - endHalf);
      ctx.lineTo(ox + len, oy + endHalf);
      ctx.lineTo(ox, oy + hw * 1.15);
    } else {
      ctx.rect(ox, oy - hw, len, w);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  if (barrel.shape === 'auto_turret' || barrel.isAutoTurret) {
    ctx.beginPath();
    ctx.arc(ox, oy, hw * 0.72, 0, Math.PI * 2);
    ctx.fillStyle = '#64748b';
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

export function drawBulletShape(
  ctx: CanvasRenderingContext2D,
  shape: BulletShape | undefined,
  x: number,
  y: number,
  radius: number,
  angle: number,
): void {
  if (shape === 'square') {
    drawPolygon(ctx, x, y, radius * 1.15, 4, angle + Math.PI / 4);
  } else if (shape === 'triangle') {
    drawPolygon(ctx, x, y, radius * 1.24, 3, angle);
  } else if (shape === 'pentagon') {
    drawPolygon(ctx, x, y, radius * 1.12, 5, angle);
  } else if (shape === 'star') {
    drawStar(ctx, x, y, radius * 1.12, 5, angle);
  } else if (shape === 'diamond') {
    ctx.beginPath();
    const rx = radius * 1.38;
    const ry = radius * 0.82;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    ctx.moveTo(x + cos * rx, y + sin * rx);
    ctx.lineTo(x - sin * ry, y + cos * ry);
    ctx.lineTo(x - cos * rx, y - sin * rx);
    ctx.lineTo(x + sin * ry, y - cos * ry);
    ctx.closePath();
  } else {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
  }
}

export function drawTankPreview(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  tankClass: TankClassConfig,
  teamColor: TeamColorId,
  angle = -Math.PI / 6,
  selectedBarrelId?: string | null,
): void {
  ctx.clearRect(0, 0, width, height);
  const minDim = Math.min(width, height);
  const scale = minDim / (tankClass.bodySize * 5.2);
  const cx = width / 2;
  const cy = height / 2;

  ctx.save();
  ctx.translate(cx, cy);

  for (const barrel of tankClass.barrels) {
    drawBarrel(ctx, barrel, scale, angle);
    if (selectedBarrelId && barrel.id === selectedBarrelId) {
      ctx.save();
      ctx.rotate(angle + barrel.angleOffset);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(
        barrel.offsetX * scale - 3,
        (barrel.offsetY - barrel.width / 2) * scale - 3,
        barrel.length * scale + 6,
        barrel.width * scale + 6,
      );
      ctx.restore();
    }
  }

  const col = TEAM_COLORS[teamColor];
  ctx.fillStyle = tankClass.color || col.fill;
  ctx.strokeStyle = col.stroke;
  ctx.lineWidth = Math.max(2, 3 * scale);
  ctx.lineJoin = 'round';
  drawTankBodyShape(ctx, tankClass.bodyShape, 0, 0, tankClass.bodySize * scale, angle);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

export function renderGameWorld(
  ctx: CanvasRenderingContext2D,
  viewW: number,
  viewH: number,
  world: RenderWorldInput,
): void {
  const theme = MAP_THEMES[world.mapTheme] ?? MAP_THEMES.classic;
  const gfx = world.graphics;
  const cam = world.camera;
  const alpha = Math.max(0, Math.min(1, world.interpAlpha ?? 1));

  // Screen shake offset
  const shakePower = gfx.screenShake ? world.shakeTrauma * world.shakeTrauma * 14 : 0;
  const shakeX = shakePower > 0.1 ? (Math.random() - 0.5) * shakePower * 2 : 0;
  const shakeY = shakePower > 0.1 ? (Math.random() - 0.5) * shakePower * 2 : 0;

  // Outer void background
  ctx.fillStyle = theme.outerBg;
  ctx.fillRect(0, 0, viewW, viewH);

  ctx.save();
  ctx.translate(viewW / 2 + shakeX, viewH / 2 + shakeY);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);

  const halfW = viewW / (2 * cam.zoom) + 120;
  const halfH = viewH / (2 * cam.zoom) + 120;
  const minVisX = cam.x - halfW;
  const maxVisX = cam.x + halfW;
  const minVisY = cam.y - halfH;
  const maxVisY = cam.y + halfH;

  // Arena floor
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, world.width, world.height);

  // Arena grid
  if (theme.showGrid && gfx.backgroundGrid && !gfx.reduceBackground) {
    const gridStep = 60;
    const startX = Math.max(0, Math.floor(minVisX / gridStep) * gridStep);
    const endX = Math.min(world.width, Math.ceil(maxVisX / gridStep) * gridStep);
    const startY = Math.max(0, Math.floor(minVisY / gridStep) * gridStep);
    const endY = Math.min(world.height, Math.ceil(maxVisY / gridStep) * gridStep);

    ctx.strokeStyle = theme.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = startX; gx <= endX; gx += gridStep) {
      ctx.moveTo(gx, startY);
      ctx.lineTo(gx, endY);
    }
    for (let gy = startY; gy <= endY; gy += gridStep) {
      ctx.moveTo(startX, gy);
      ctx.lineTo(endX, gy);
    }
    ctx.stroke();
  }

  // Arena boundary
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 6;
  ctx.strokeRect(0, 0, world.width, world.height);

  // Obstacles
  for (let i = 0; i < world.obstacles.length; i++) {
    const obs = world.obstacles[i];
    if (obs.x + obs.radius < minVisX || obs.x - obs.radius > maxVisX || obs.y + obs.radius < minVisY || obs.y - obs.radius > maxVisY) {
      continue;
    }
    ctx.fillStyle = obs.color;
    ctx.strokeStyle = darkenHexColor(obs.color, 0.28);
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    drawPolygon(ctx, obs.x, obs.y, obs.radius, obs.sides, 0);
    ctx.fill();
    ctx.stroke();
  }

  // Shapes (with darkened matching outlines + Arras-inspired interior details)
  for (let i = 0; i < world.shapes.length; i++) {
    const s = world.shapes[i];
    const pose = getInterpolatedPose(s, alpha);
    if (pose.x + s.radius < minVisX || pose.x - s.radius > maxVisX || pose.y + s.radius < minVisY || pose.y - s.radius > maxVisY) {
      continue;
    }
    const drawAngle = gfx.shapeAnimations ? pose.angle : 0;
    const outlineColor = darkenHexColor(s.color, 0.22);
    const strokeW = Math.max(2, Math.min(6, s.radius * 0.14));

    if (gfx.shadows && !gfx.lowMemoryMode) {
      ctx.fillStyle = 'rgba(2, 6, 23, 0.2)';
      drawShapePath(ctx, s, pose.x + 3, pose.y + 4, drawAngle);
      ctx.fill();
    }

    // Sentry crasher front cannon
    if (s.kind === 'sentry_crasher') {
      ctx.save();
      ctx.translate(pose.x, pose.y);
      ctx.rotate(drawAngle);
      ctx.fillStyle = '#94a3b8';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = Math.max(1.8, strokeW * 0.75);
      ctx.lineJoin = 'round';
      ctx.fillRect(s.radius * 0.2, -s.radius * 0.28, s.radius * 0.92, s.radius * 0.56);
      ctx.strokeRect(s.radius * 0.2, -s.radius * 0.28, s.radius * 0.92, s.radius * 0.56);
      ctx.restore();
    }

    ctx.fillStyle = s.hitFlash > 0 && gfx.damageEffects ? '#ffffff' : s.color;
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = strokeW;
    ctx.lineJoin = 'round';
    drawShapePath(ctx, s, pose.x, pose.y, drawAngle);
    ctx.fill();
    ctx.stroke();

    // Inner facet details for special / high-tier shapes
    if (s.hitFlash <= 0) {
      if (s.kind === 'hexagon' || s.kind === 'heptagon' || s.kind === 'octagon') {
        ctx.save();
        ctx.strokeStyle = outlineColor;
        ctx.globalAlpha = 0.26;
        ctx.lineWidth = Math.max(1.5, strokeW * 0.55);
        drawPolygon(ctx, pose.x, pose.y, s.radius * 0.56, s.sides, -drawAngle * 0.5);
        ctx.stroke();
        ctx.restore();
      } else if (s.kind === 'shiny_square' || s.kind === 'shiny_triangle' || s.kind === 'shiny_pentagon') {
        ctx.save();
        const pulse = 0.68 + 0.32 * Math.sin(world.simTime * 6 + pose.x * 0.05);
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.55 * pulse;
        drawPolygon(ctx, pose.x, pose.y, s.radius * 0.38, s.sides, drawAngle + Math.PI / s.sides);
        ctx.fill();
        ctx.restore();
      } else if (s.kind === 'egg') {
        ctx.save();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.beginPath();
        ctx.arc(pose.x - s.radius * 0.22, pose.y - s.radius * 0.3, s.radius * 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    if (s.hp < s.maxHp) {
      drawHealthBar(ctx, pose.x, pose.y + s.radius + 10, Math.max(24, s.radius * 1.7), 5, s.hp / s.maxHp, '#4ade80');
    }
  }

  // Projectiles
  for (let i = 0; i < world.projectiles.length; i++) {
    const p = world.projectiles[i];
    if (!p.active) continue;
    const pose = getInterpolatedPose(p, alpha);
    if (pose.x + p.radius < minVisX || pose.x - p.radius > maxVisX || pose.y + p.radius < minVisY || pose.y - p.radius > maxVisY) {
      continue;
    }

    const col = TEAM_COLORS[p.teamColor];
    const fillHex = p.color || col.fill;
    const strokeHex = p.color ? darkenHexColor(p.color, 0.25) : col.stroke;

    if (
      (p.trail || (gfx.bulletTrails && (p.type === 'rocket' || p.type === 'missile' || p.speed > 620))) &&
      !gfx.simplifiedProjectiles
    ) {
      ctx.save();
      ctx.strokeStyle = p.color ? p.color : col.glow;
      ctx.globalAlpha = p.color ? 0.35 : 1;
      ctx.lineWidth = p.radius * 1.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pose.x, pose.y);
      ctx.lineTo(pose.x - Math.cos(pose.angle) * p.radius * 2.5, pose.y - Math.sin(pose.angle) * p.radius * 2.5);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    if (gfx.glow && theme.neonGlow) {
      ctx.fillStyle = col.glow;
      ctx.beginPath();
      ctx.arc(pose.x, pose.y, p.radius * 1.45, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = fillHex;
    ctx.strokeStyle = strokeHex;
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';

    if (gfx.simplifiedProjectiles) {
      ctx.beginPath();
      ctx.arc(pose.x, pose.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.shape) {
      drawBulletShape(ctx, p.shape, pose.x, pose.y, p.radius, pose.angle);
      ctx.fill();
      ctx.stroke();
    } else if (p.type === 'drone' || p.type === 'swarm') {
      drawPolygon(ctx, pose.x, pose.y, p.radius * 1.18, 3, pose.angle);
      ctx.fill();
      ctx.stroke();
    } else if (p.type === 'trap') {
      drawStar(ctx, pose.x, pose.y, p.radius * 1.1, 3, pose.angle);
      ctx.fill();
      ctx.stroke();
    } else if (p.type === 'minion') {
      ctx.save();
      ctx.translate(pose.x, pose.y);
      ctx.rotate(pose.angle);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(0, -p.radius * 0.42, p.radius * 1.5, p.radius * 0.84);
      ctx.strokeRect(0, -p.radius * 0.42, p.radius * 1.5, p.radius * 0.84);
      ctx.restore();
      ctx.beginPath();
      ctx.arc(pose.x, pose.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (p.type === 'rocket' || p.type === 'missile') {
      ctx.save();
      ctx.translate(pose.x, pose.y);
      ctx.rotate(pose.angle);
      ctx.beginPath();
      ctx.ellipse(0, 0, p.radius * 1.35, p.radius * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(pose.x, pose.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // Bosses
  for (let i = 0; i < world.bosses.length; i++) {
    const boss = world.bosses[i];
    if (boss.hp <= 0) continue;
    const pose = getInterpolatedPose(boss, alpha);
    drawBoss(ctx, boss, pose, gfx);
  }

  // Tanks
  for (let i = 0; i < world.tanks.length; i++) {
    const tank = world.tanks[i];
    if (tank.hp <= 0) continue;
    const pose = getInterpolatedPose(tank, alpha);
    if (pose.x + tank.radius * 3 < minVisX || pose.x - tank.radius * 3 > maxVisX || pose.y + tank.radius * 3 < minVisY || pose.y - tank.radius * 3 > maxVisY) {
      continue;
    }
    drawTankEntity(ctx, tank, pose, world.customTanks, gfx, world.colorblindPattern, world.simTime);
  }

  ctx.restore();
}

function drawTankEntity(
  ctx: CanvasRenderingContext2D,
  tank: TankEntity,
  pose: { x: number; y: number; angle: number },
  customTanks: TankClassConfig[],
  gfx: GraphicsSettings,
  colorblindPattern: ColorblindPattern,
  simTime: number,
): void {
  const cls = getTankClass(tank.classId, customTanks, tank.customConfig);
  const scale = tank.radius / Math.max(1, cls.bodySize);
  const col = TEAM_COLORS[tank.teamColor];

  ctx.save();
  if (gfx.transparency) {
    ctx.globalAlpha = Math.max(0.08, tank.opacity);
  }

  if (tank.godMode || tank.invincibleTimer > 0) {
    ctx.save();
    ctx.strokeStyle = tank.godMode ? 'rgba(250, 204, 21, 0.85)' : 'rgba(56, 189, 248, 0.7)';
    ctx.lineWidth = tank.godMode ? 3.2 : 2.5;
    ctx.setLineDash(tank.godMode ? [8, 4] : [6, 5]);
    ctx.beginPath();
    ctx.arc(pose.x, pose.y, tank.radius + 9, simTime * 2, simTime * 2 + Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(pose.x, pose.y);

  if (gfx.shadows && !gfx.lowMemoryMode) {
    ctx.fillStyle = 'rgba(2, 6, 23, 0.22)';
    drawTankBodyShape(ctx, cls.bodyShape, 3, 4, tank.radius, pose.angle);
    ctx.fill();
  }

  for (let i = 0; i < cls.barrels.length; i++) {
    drawBarrel(ctx, cls.barrels[i], scale, pose.angle, tank.autoTurretAngles[i]);
  }

  ctx.fillStyle = tank.hitFlash > 0 && gfx.damageEffects ? '#ffffff' : (cls.color || col.fill);
  ctx.strokeStyle = col.stroke;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  drawTankBodyShape(ctx, cls.bodyShape, 0, 0, tank.radius, pose.angle);
  ctx.fill();
  ctx.stroke();

  if (colorblindPattern !== 'none') {
    drawColorblindMarker(ctx, colorblindPattern, 0, 0, tank.radius);
  }
  ctx.restore();

  if (tank.opacity > 0.25) {
    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.85)';
    ctx.fillStyle = '#f8fafc';
    const labelY = pose.y - tank.radius - 14;
    ctx.strokeText(tank.name, pose.x, labelY);
    ctx.fillText(tank.name, pose.x, labelY);

    if (tank.hp < tank.maxHp || tank.teamId === 'dummy_team') {
      drawHealthBar(ctx, pose.x, pose.y + tank.radius + 12, tank.radius * 2.1, 6, tank.hp / Math.max(1, tank.maxHp), '#4ade80');
    }
  }

  ctx.restore();
}

function drawBoss(
  ctx: CanvasRenderingContext2D,
  boss: BossEntity,
  pose: { x: number; y: number; angle: number },
  gfx: GraphicsSettings,
): void {
  ctx.save();
  ctx.translate(pose.x, pose.y);

  if (boss.telegraphTimer > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, boss.radius + 18 + Math.sin(boss.telegraphTimer * 20) * 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  for (const ta of boss.turretAngles) {
    ctx.save();
    ctx.rotate(ta);
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.fillRect(boss.radius * 0.45, -12, boss.radius * 0.85, 24);
    ctx.strokeRect(boss.radius * 0.45, -12, boss.radius * 0.85, 24);
    ctx.restore();
  }

  const sides =
    boss.type === 'summoner' ? 4 :
    boss.type === 'guardian' ? 3 :
    boss.type === 'fortress' ? 6 :
    boss.type === 'colossus' ? 8 : 5;

  ctx.fillStyle = boss.hitFlash > 0 && gfx.damageEffects ? '#ffffff' : boss.color;
  ctx.strokeStyle = darkenHexColor(boss.color, 0.24);
  ctx.lineWidth = 4.5;
  ctx.lineJoin = 'round';
  drawPolygon(ctx, 0, 0, boss.radius, sides, pose.angle);
  ctx.fill();
  ctx.stroke();

  ctx.restore();

  ctx.font = '700 15px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(2, 6, 23, 0.9)';
  ctx.fillStyle = '#fef08a';
  ctx.strokeText(boss.name, pose.x, pose.y - boss.radius - 18);
  ctx.fillText(boss.name, pose.x, pose.y - boss.radius - 18);
  drawHealthBar(ctx, pose.x, pose.y + boss.radius + 16, boss.radius * 2.2, 8, boss.hp / Math.max(1, boss.maxHp), '#f43f5e');
}

function drawHealthBar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  width: number,
  height: number,
  ratio: number,
  color: string,
): void {
  const clamped = Math.max(0, Math.min(1, ratio));
  const x = cx - width / 2;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
  ctx.fillRect(x - 1, cy - 1, width + 2, height + 2);
  ctx.fillStyle = color;
  ctx.fillRect(x, cy, width * clamped, height);
}
