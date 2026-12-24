import { MAP_THEMES, TEAM_COLORS } from './constants.ts';
import { darkenHexColor, lerpAngle } from './physics.ts';
import { getTankClass } from './tanks.ts';
import type {
  AreaEffect,
  BarrelConfig,
  BodyShape,
  BossEntity,
  BulletShape,
  ColorblindPattern,
  DecorativePart,
  GraphicsSettings,
  MapTheme,
  ObstacleEntity,
  Particle,
  ProjectileEntity,
  ShapeEntity,
  ShapeKind,
  ShapeLayer,
  ShapeNode,
  TankClassConfig,
  TankEntity,
  TankTextDecoration,
  TeamColorId,
  TeamZone,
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
  areaEffects?: AreaEffect[];
  teamZones?: TeamZone[];
  customTanks: TankClassConfig[];
  mapTheme: MapTheme;
  graphics: GraphicsSettings;
  colorblindPattern: ColorblindPattern;
  shakeTrauma: number;
  camera: CameraState;
  simTime: number;
  interpAlpha?: number;
  showTeammateNames?: boolean;
  localTankId?: string;
  localTeamId?: string;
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

function drawCustomNodesPath(
  ctx: CanvasRenderingContext2D,
  nodes: ShapeNode[],
  x: number,
  y: number,
  radius: number,
  angle: number,
): void {
  if (nodes.length < 3) {
    drawPolygon(ctx, x, y, radius, 4, angle);
    return;
  }
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  ctx.beginPath();
  for (let i = 0; i < nodes.length; i++) {
    const nx = nodes[i].x * radius;
    const ny = nodes[i].y * radius;
    const px = x + nx * cos - ny * sin;
    const py = y + nx * sin + ny * cos;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawShapeLayer(
  ctx: CanvasRenderingContext2D,
  layer: ShapeLayer,
  baseX: number,
  baseY: number,
  baseRadius: number,
  baseAngle: number,
): void {
  if (!layer.visible || layer.opacity <= 0) return;
  const r = baseRadius * layer.scale;
  const cos = Math.cos(baseAngle);
  const sin = Math.sin(baseAngle);
  const ox = layer.offsetX * baseRadius;
  const oy = layer.offsetY * baseRadius;
  const lx = baseX + ox * cos - oy * sin;
  const ly = baseY + ox * sin + oy * cos;
  const a = baseAngle + layer.rotation;

  ctx.save();
  ctx.globalAlpha *= layer.opacity;
  ctx.fillStyle = layer.color;
  ctx.strokeStyle = layer.outlineColor || darkenHexColor(layer.color, 0.25);
  ctx.lineWidth = layer.outlineWidth;
  ctx.lineJoin = 'round';

  if (layer.primitive === 'circle') {
    ctx.beginPath();
    ctx.arc(lx, ly, r, 0, Math.PI * 2);
    ctx.fill();
    if (layer.outlineWidth > 0) ctx.stroke();
  } else if (layer.primitive === 'ring') {
    ctx.beginPath();
    ctx.arc(lx, ly, r, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(2, layer.outlineWidth || 3);
    ctx.strokeStyle = layer.color;
    ctx.stroke();
  } else if (layer.primitive === 'rect') {
    ctx.translate(lx, ly);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.rect(-r, -r * 0.6, r * 2, r * 1.2);
    ctx.fill();
    if (layer.outlineWidth > 0) ctx.stroke();
  } else if (layer.primitive === 'star') {
    drawStar(ctx, lx, ly, r, Math.max(4, layer.sides ?? 5), a);
    ctx.fill();
    if (layer.outlineWidth > 0) ctx.stroke();
  } else if (layer.primitive === 'diamond') {
    ctx.beginPath();
    const dcos = Math.cos(a);
    const dsin = Math.sin(a);
    const pts = [
      { x: 0, y: -r * 1.2 },
      { x: r * 0.78, y: 0 },
      { x: 0, y: r * 1.2 },
      { x: -r * 0.78, y: 0 },
    ];
    pts.forEach((p, idx) => {
      const px = lx + p.x * dcos - p.y * dsin;
      const py = ly + p.x * dsin + p.y * dcos;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fill();
    if (layer.outlineWidth > 0) ctx.stroke();
  } else if (layer.primitive === 'custom_nodes' && layer.nodes && layer.nodes.length >= 3) {
    drawCustomNodesPath(ctx, layer.nodes, lx, ly, r, a);
    ctx.fill();
    if (layer.outlineWidth > 0) ctx.stroke();
  } else {
    drawPolygon(ctx, lx, ly, r, Math.max(3, layer.sides ?? 4), a);
    ctx.fill();
    if (layer.outlineWidth > 0) ctx.stroke();
  }
  ctx.restore();
}

function getRainbowColor(simTime: number, offset = 0): string {
  const hue = (simTime * 110 + offset) % 360;
  return `hsl(${Math.round(hue)}, 92%, 62%)`;
}

function drawShapePath(ctx: CanvasRenderingContext2D, s: ShapeEntity, x: number, y: number, angle: number): void {
  if (s.nodes && s.nodes.length >= 3) {
    drawCustomNodesPath(ctx, s.nodes, x, y, s.radius, angle);
    return;
  }
  if (s.kind === 'egg') {
    ctx.beginPath();
    ctx.ellipse(x, y, s.radius * 0.84, s.radius * 1.14, angle, 0, Math.PI * 2);
    return;
  }
  if (s.kind === 'astral_diamond' || s.kind === 'cobalt_obelisk') {
    const stretch = s.kind === 'cobalt_obelisk' ? 1.38 : 1.24;
    const widthScale = s.kind === 'cobalt_obelisk' ? 0.62 : 0.82;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const pts = [
      { x: 0, y: -s.radius * stretch },
      { x: s.radius * widthScale, y: 0 },
      { x: 0, y: s.radius * stretch },
      { x: -s.radius * widthScale, y: 0 },
    ];
    ctx.beginPath();
    pts.forEach((p, idx) => {
      const px = x + p.x * cos - p.y * sin;
      const py = y + p.x * sin + p.y * cos;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    return;
  }
  if (s.kind === 'crimson_nova') {
    drawStar(ctx, x, y, s.radius, 8, angle);
    return;
  }
  if (s.kind === 'celestial_crown') {
    drawStar(ctx, x, y, s.radius, 5, angle - Math.PI / 2);
    return;
  }
  drawPolygon(ctx, x, y, s.radius, s.sides, angle);
}

/**
 * Reusable preview renderer for the Shape Collection codex & Shape Editor thumbnail.
 */
export function drawShapePreview(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  shape: Partial<ShapeEntity> & { kind: ShapeKind; radius: number; sides: number; color: string },
  simTime = 0,
): void {
  ctx.clearRect(0, 0, width, height);
  const cx = width / 2;
  const cy = height / 2;
  const maxR = Math.min(width, height) * 0.34;
  const drawR = Math.min(maxR, Math.max(10, shape.radius));
  const entity: ShapeEntity = {
    id: 'preview',
    x: cx,
    y: cy,
    vx: 0,
    vy: 0,
    angle: shape.angle ?? simTime * 0.45,
    angularVel: 0,
    hp: 100,
    maxHp: 100,
    damage: 0,
    xpValue: 0,
    scoreValue: 0,
    hitFlash: 0,
    ...shape,
    radius: drawR,
  };
  drawSingleShapeEntity(ctx, entity, cx, cy, entity.angle, simTime, false, true);
}

function drawSingleShapeEntity(
  ctx: CanvasRenderingContext2D,
  s: ShapeEntity,
  px: number,
  py: number,
  drawAngle: number,
  simTime: number,
  lowDetailMode: boolean,
  isPreview = false,
): void {
  const isCrasher = s.kind === 'crasher' || s.kind === 'sentry_crasher';
  // Crashers always keep their exact texture regardless of low-detail or other graphics settings
  const effectiveLowDetail = isCrasher ? false : lowDetailMode;

  const isRainbow = s.shapeTypeEffect === 'rainbow_cycle' || s.shapeTypeId === 'rainbow';
  const isLegendary = s.shapeTypeEffect === 'legendary_aura' || s.shapeTypeId === 'legendary';
  const isShinyEffect =
    s.shapeTypeEffect === 'shiny_pulse' ||
    s.kind === 'shiny_square' ||
    s.kind === 'shiny_triangle' ||
    s.kind === 'shiny_pentagon';
  const isLegendaryEgg = isLegendary && s.kind === 'egg';

  const fillCol =
    s.hitFlash > 0 && !effectiveLowDetail
      ? '#ffffff'
      : isRainbow
      ? getRainbowColor(simTime, px * 0.3)
      : isLegendaryEgg
      ? '#000000'
      : s.color;

  const outlineCol =
    isRainbow
      ? '#ffffff'
      : isLegendaryEgg
      ? '#334155'
      : isLegendary
      ? '#cbd5e1'
      : s.outlineColor || darkenHexColor(s.color, 0.22);
  const strokeW = s.outlineWidth !== undefined ? s.outlineWidth : effectiveLowDetail ? 1.5 : Math.max(2, Math.min(6, s.radius * 0.14));

  ctx.save();
  if (s.opacity !== undefined && s.opacity < 1) {
    ctx.globalAlpha = Math.max(0.05, Math.min(1, s.opacity));
  }

  // Back visual layers (zIndex < 0)
  if (s.layers && s.layers.length > 0 && !effectiveLowDetail) {
    const backs = s.layers.filter((l) => l.visible && l.zIndex < 0).sort((a, b) => a.zIndex - b.zIndex);
    for (const l of backs) drawShapeLayer(ctx, l, px, py, s.radius, drawAngle);
  }

  // Type aura ring (Legendary / Rainbow)
  if (!lowDetailMode && (isRainbow || isLegendary)) {
    ctx.save();
    const pulse = 0.55 + 0.45 * Math.sin(simTime * (isRainbow ? 7 : 3.5) + px * 0.02);
    ctx.strokeStyle = isRainbow ? getRainbowColor(simTime, 180) : isLegendaryEgg ? '#475569' : '#e2e8f0';
    ctx.lineWidth = isRainbow ? 3.5 : 2.5;
    ctx.globalAlpha = 0.5 * pulse;
    ctx.beginPath();
    ctx.arc(px, py, s.radius + 7 + pulse * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Sentry crasher front cannon
  if (s.kind === 'sentry_crasher') {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(drawAngle);
    ctx.fillStyle = '#94a3b8';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = Math.max(1.8, strokeW * 0.75);
    ctx.lineJoin = 'round';
    ctx.fillRect(s.radius * 0.2, -s.radius * 0.28, s.radius * 0.92, s.radius * 0.56);
    ctx.strokeRect(s.radius * 0.2, -s.radius * 0.28, s.radius * 0.92, s.radius * 0.56);
    ctx.restore();
  }

  ctx.fillStyle = fillCol;
  ctx.strokeStyle = outlineCol;
  ctx.lineWidth = strokeW;
  ctx.lineJoin = 'round';
  drawShapePath(ctx, s, px, py, drawAngle);
  ctx.fill();
  if (strokeW > 0) ctx.stroke();

  // Front visual layers (zIndex >= 0)
  if (s.layers && s.layers.length > 0 && !lowDetailMode) {
    const fronts = s.layers.filter((l) => l.visible && l.zIndex >= 0).sort((a, b) => a.zIndex - b.zIndex);
    for (const l of fronts) drawShapeLayer(ctx, l, px, py, s.radius, drawAngle);
  }

  // Inner geometric details for vanilla & the 8 super-rare shapes
  if ((s.hitFlash <= 0 || isPreview) && !lowDetailMode) {
    if (s.kind === 'beta_pentagon') {
      // Visual-only mini rotated pentagon clones inside Beta Pentagon (2 clones)
      ctx.save();
      const miniStroke = Math.max(1.2, strokeW * 0.45);
      ctx.lineWidth = miniStroke;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = outlineCol;
      ctx.fillStyle = fillCol;

      ctx.globalAlpha = 0.55;
      drawPolygon(ctx, px, py, s.radius * 0.56, 5, -drawAngle * 1.15 + Math.PI / 5);
      ctx.fill();
      ctx.stroke();

      ctx.globalAlpha = 0.8;
      drawPolygon(ctx, px, py, s.radius * 0.28, 5, drawAngle * 1.7 + Math.PI / 2.5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (s.kind === 'alpha_pentagon') {
      // Visual-only mini rotated pentagon clones inside Alpha Pentagon (5 clones: 4 orbital + 1 center)
      ctx.save();
      const miniStroke = Math.max(1.2, strokeW * 0.42);
      ctx.lineWidth = miniStroke;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = outlineCol;
      ctx.fillStyle = fillCol;

      ctx.globalAlpha = 0.35;
      drawPolygon(ctx, px, py, s.radius * 0.72, 5, -drawAngle * 0.75 + Math.PI / 5);
      ctx.stroke();

      const orbitDist = s.radius * 0.46;
      const miniR = s.radius * 0.21;
      ctx.globalAlpha = 0.7;
      for (let i = 0; i < 4; i++) {
        const oa = -drawAngle * 0.8 + (i * Math.PI) / 2;
        const ox = px + Math.cos(oa) * orbitDist;
        const oy = py + Math.sin(oa) * orbitDist;
        drawPolygon(ctx, ox, oy, miniR, 5, drawAngle * 1.6 + i * 0.75);
        ctx.fill();
        ctx.stroke();
      }

      ctx.globalAlpha = 0.88;
      drawPolygon(ctx, px, py, s.radius * 0.25, 5, -drawAngle * 1.9 + Math.PI / 5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (s.kind === 'hexagon' || s.kind === 'heptagon' || s.kind === 'octagon') {
      ctx.save();
      ctx.strokeStyle = outlineCol;
      ctx.globalAlpha = 0.26;
      ctx.lineWidth = Math.max(1.5, strokeW * 0.55);
      drawPolygon(ctx, px, py, s.radius * 0.56, s.sides, -drawAngle * 0.5);
      ctx.stroke();
      ctx.restore();
    } else if (
      s.kind === 'nonagon' ||
      s.kind === 'decagon' ||
      s.kind === 'hendecagon' ||
      s.kind === 'dodecagon' ||
      s.kind === 'tridecagon'
    ) {
      ctx.save();
      ctx.strokeStyle = outlineCol;
      ctx.lineWidth = Math.max(1.8, strokeW * 0.52);
      ctx.globalAlpha = 0.34;
      drawPolygon(ctx, px, py, s.radius * 0.68, s.sides, -drawAngle * 0.65);
      ctx.stroke();
      if (s.sides >= 11) {
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = outlineCol;
        drawPolygon(ctx, px, py, s.radius * 0.44, s.sides, drawAngle * 1.15);
        ctx.stroke();
      }
      if (s.sides >= 10) {
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = '#ffffff';
        drawPolygon(ctx, px, py, s.radius * (s.sides >= 13 ? 0.24 : 0.18), s.sides, -drawAngle * 1.5);
        ctx.fill();
      }
      ctx.restore();
    } else if (s.kind === 'astral_diamond') {
      ctx.save();
      ctx.fillStyle = '#e0f2fe';
      ctx.globalAlpha = 0.72;
      drawStar(ctx, px, py, s.radius * 0.44, 4, -drawAngle);
      ctx.fill();
      ctx.restore();
    } else if (s.kind === 'void_prism') {
      ctx.save();
      const pulse = 0.7 + 0.3 * Math.sin(simTime * 4);
      ctx.fillStyle = '#c084fc';
      ctx.globalAlpha = 0.65 * pulse;
      drawPolygon(ctx, px, py, s.radius * 0.45, 3, -drawAngle * 1.4);
      ctx.fill();
      ctx.restore();
    } else if (s.kind === 'solar_relic') {
      ctx.save();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2.4;
      ctx.globalAlpha = 0.85;
      drawStar(ctx, px, py, s.radius * 0.62, 8, -drawAngle * 0.8);
      ctx.stroke();
      ctx.fillStyle = '#fffbeb';
      ctx.beginPath();
      ctx.arc(px, py, s.radius * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (s.kind === 'cobalt_obelisk') {
      ctx.save();
      ctx.strokeStyle = '#dbeafe';
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.75;
      for (const sc of [0.68, 0.38]) {
        const cos = Math.cos(drawAngle);
        const sin = Math.sin(drawAngle);
        const pts = [
          { x: 0, y: -s.radius * 1.38 * sc },
          { x: s.radius * 0.62 * sc, y: 0 },
          { x: 0, y: s.radius * 1.38 * sc },
          { x: -s.radius * 0.62 * sc, y: 0 },
        ];
        ctx.beginPath();
        pts.forEach((p, idx) => {
          const lx = px + p.x * cos - p.y * sin;
          const ly = py + p.x * sin + p.y * cos;
          if (idx === 0) ctx.moveTo(lx, ly);
          else ctx.lineTo(lx, ly);
        });
        ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();
    } else if (s.kind === 'crimson_nova') {
      ctx.save();
      ctx.fillStyle = '#ffe4e6';
      ctx.globalAlpha = 0.82;
      drawPolygon(ctx, px, py, s.radius * 0.34, 6, -drawAngle * 2);
      ctx.fill();
      ctx.restore();
    } else if (s.kind === 'ether_lotus') {
      ctx.save();
      ctx.fillStyle = '#99f6e4';
      ctx.globalAlpha = 0.68;
      drawPolygon(ctx, px, py, s.radius * 0.64, 6, -drawAngle + Math.PI / 6);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.72;
      drawStar(ctx, px, py, s.radius * 0.34, 6, drawAngle * 1.5);
      ctx.fill();
      ctx.restore();
    } else if (s.kind === 'quantum_cube') {
      ctx.save();
      ctx.strokeStyle = '#f5f3ff';
      ctx.lineWidth = 2.2;
      drawPolygon(ctx, px, py, s.radius * 0.62, 4, drawAngle + Math.PI / 4);
      ctx.stroke();
      ctx.fillStyle = '#ddd6fe';
      ctx.globalAlpha = 0.75;
      drawPolygon(ctx, px, py, s.radius * 0.3, 4, -drawAngle * 1.8);
      ctx.fill();
      ctx.restore();
    } else if (s.kind === 'celestial_crown') {
      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.85;
      drawPolygon(ctx, px, py, s.radius * 0.34, 5, -drawAngle);
      ctx.fill();
      for (let i = 0; i < 3; i++) {
        const oa = simTime * 2.2 + (i * Math.PI * 2) / 3;
        const ox = px + Math.cos(oa) * (s.radius * 0.92);
        const oy = py + Math.sin(oa) * (s.radius * 0.92);
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.arc(ox, oy, Math.max(3, s.radius * 0.12), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (isShinyEffect) {
      ctx.save();
      const pulse = 0.68 + 0.32 * Math.sin(simTime * 6 + px * 0.05);
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.55 * pulse;
      drawPolygon(ctx, px, py, s.radius * 0.38, s.sides, drawAngle + Math.PI / s.sides);
      ctx.fill();
      ctx.restore();
    } else if (s.kind === 'egg' && !isLegendaryEgg) {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.beginPath();
      ctx.arc(px - s.radius * 0.22, py - s.radius * 0.3, s.radius * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (s.shapeTypeEffect === 'sparkle' || s.shapeTypeEffect === 'ring') {
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, s.radius + 5, simTime * 2, simTime * 2 + Math.PI * 1.4);
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.restore();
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
  fallbackOutlineColor?: string,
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
  ctx.strokeStyle = barrel.outlineColor || fallbackOutlineColor || '#334155';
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

export function drawDecorativePart(
  ctx: CanvasRenderingContext2D,
  part: DecorativePart,
  scale: number,
  tankAngle: number,
): void {
  if (part.visible === false) return;
  ctx.save();
  ctx.rotate(tankAngle);
  ctx.translate(part.offsetX * scale, part.offsetY * scale);
  ctx.rotate(part.rotation);
  if (part.opacity !== undefined && part.opacity < 1) {
    ctx.globalAlpha *= Math.max(0.05, Math.min(1, part.opacity));
  }
  const w = part.width * scale;
  const h = part.height * scale;
  const r = Math.max(w, h) * 0.5;
  ctx.fillStyle = part.color || '#cbd5e1';
  ctx.strokeStyle = part.strokeColor || '#334155';
  ctx.lineWidth = Math.max(0, (part.strokeWidth ?? 2) * scale);
  ctx.lineJoin = 'round';

  if (part.shape === 'rect') {
    ctx.beginPath();
    ctx.rect(-w / 2, -h / 2, w, h);
    ctx.fill();
    if (ctx.lineWidth > 0) ctx.stroke();
  } else if (part.shape === 'square') {
    const s = Math.max(w, h);
    ctx.beginPath();
    ctx.rect(-s / 2, -s / 2, s, s);
    ctx.fill();
    if (ctx.lineWidth > 0) ctx.stroke();
  } else if (part.shape === 'ring') {
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.max(1, w / 2), Math.max(1, h / 2), 0, 0, Math.PI * 2);
    ctx.strokeStyle = part.color || part.strokeColor || '#38bdf8';
    ctx.lineWidth = Math.max(1.5, (part.strokeWidth ?? 3) * scale);
    ctx.stroke();
  } else if (part.shape === 'cross') {
    const armW = Math.max(2 * scale, w * 0.34);
    const armH = Math.max(2 * scale, h * 0.34);
    ctx.beginPath();
    ctx.rect(-armW / 2, -h / 2, armW, h);
    ctx.rect(-w / 2, -armH / 2, w, armH);
    ctx.fill();
    if (ctx.lineWidth > 0) ctx.stroke();
  } else if (part.shape === 'diamond') {
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(0, h / 2);
    ctx.lineTo(-w / 2, 0);
    ctx.lineTo(0, -h / 2);
    ctx.closePath();
    ctx.fill();
    if (ctx.lineWidth > 0) ctx.stroke();
  } else if (part.shape === 'triangle') {
    drawPolygon(ctx, 0, 0, r, 3, 0);
    ctx.fill();
    if (ctx.lineWidth > 0) ctx.stroke();
  } else if (part.shape === 'pentagon') {
    drawPolygon(ctx, 0, 0, r, 5, 0);
    ctx.fill();
    if (ctx.lineWidth > 0) ctx.stroke();
  } else if (part.shape === 'hexagon') {
    drawPolygon(ctx, 0, 0, r, 6, 0);
    ctx.fill();
    if (ctx.lineWidth > 0) ctx.stroke();
  } else if (part.shape === 'star') {
    drawStar(ctx, 0, 0, r, 5, 0);
    ctx.fill();
    if (ctx.lineWidth > 0) ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.max(1, w / 2), Math.max(1, h / 2), 0, 0, Math.PI * 2);
    ctx.fill();
    if (ctx.lineWidth > 0) ctx.stroke();
  }
  ctx.restore();
}

export function drawMedicPlusIcon(
  ctx: CanvasRenderingContext2D,
  bodyRadius: number,
  teamColorFill: string,
  teamColorStroke: string,
): void {
  const badgeR = bodyRadius * 0.56;
  const armLen = bodyRadius * 0.4;
  const armThick = Math.max(2.5, bodyRadius * 0.22);

  ctx.save();
  // Crisp white backing circle so the team-colored "+" always stands out clearly
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = teamColorStroke;
  ctx.lineWidth = Math.max(1.2, bodyRadius * 0.08);
  ctx.beginPath();
  ctx.arc(0, 0, badgeR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Team-colored "+" icon right in the center
  ctx.fillStyle = teamColorFill;
  ctx.fillRect(-armThick / 2, -armLen, armThick, armLen * 2);
  ctx.fillRect(-armLen, -armThick / 2, armLen * 2, armThick);
  ctx.restore();
}

export function drawTankTextDecorations(
  ctx: CanvasRenderingContext2D,
  decorations: TankTextDecoration[] | undefined,
  scale: number,
  tankAngle: number,
): void {
  if (!decorations || decorations.length === 0) return;
  ctx.save();
  ctx.rotate(tankAngle);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const td of decorations) {
    if (td.visible === false || !td.char) continue;
    const ch = td.char.trim().slice(0, 16);
    if (!ch) continue;
    const fontSize = Math.max(6, (td.size || 18) * scale);
    ctx.save();
    ctx.translate(td.x * scale, td.y * scale);
    if (td.rotation) ctx.rotate(td.rotation);
    ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.lineWidth = Math.max(1.5, fontSize * 0.16);
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.72)';
    ctx.fillStyle = td.color || '#ffffff';
    ctx.strokeText(ch, 0, 0);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  }
  ctx.restore();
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

  const hiddenGroups = new Set((tankClass.layerGroups ?? []).filter((g) => g.visible === false).map((g) => g.id));
  const sortedParts = [...(tankClass.decorativeParts ?? [])]
    .filter((p) => p.visible !== false && (!p.groupId || !hiddenGroups.has(p.groupId)))
    .sort((a, b) => a.zIndex - b.zIndex);

  for (const part of sortedParts) {
    if (part.zIndex < 0) drawDecorativePart(ctx, part, scale, angle);
  }

  for (const barrel of tankClass.barrels) {
    if (barrel.visible === false || (barrel.groupId && hiddenGroups.has(barrel.groupId))) continue;
    drawBarrel(ctx, barrel, scale, angle, undefined, tankClass.outlineColor);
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

  if (tankClass.bodyVisible !== false) {
    const col = TEAM_COLORS[teamColor];
    ctx.fillStyle = tankClass.color || col.fill;
    ctx.strokeStyle = tankClass.outlineColor || col.stroke;
    ctx.lineWidth = Math.max(2, 3 * scale);
    ctx.lineJoin = 'round';
    drawTankBodyShape(ctx, tankClass.bodyShape, 0, 0, tankClass.bodySize * scale, angle);
    ctx.fill();
    ctx.stroke();
  }

  if (tankClass.bodyVisible !== false && tankClass.isHealer) {
    const col = TEAM_COLORS[teamColor];
    drawMedicPlusIcon(ctx, tankClass.bodySize * scale, col.fill, tankClass.outlineColor || col.stroke);
  }

  for (const part of sortedParts) {
    if (part.zIndex >= 0) drawDecorativePart(ctx, part, scale, angle);
  }

  drawTankTextDecorations(ctx, tankClass.textDecorations, scale, angle);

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
  if (theme.showGrid && gfx.backgroundGrid && !gfx.reduceBackground && !gfx.lowDetailMode) {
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

  // Team Spawn Zones (team games only)
  if (world.teamZones && world.teamZones.length > 0) {
    for (let i = 0; i < world.teamZones.length; i++) {
      const z = world.teamZones[i];
      if (z.x + z.width < minVisX || z.x > maxVisX || z.y + z.height < minVisY || z.y > maxVisY) {
        continue;
      }
      const col = TEAM_COLORS[z.teamColor];
      ctx.save();
      ctx.fillStyle = col.fill;
      ctx.globalAlpha = 0.16;
      ctx.fillRect(z.x, z.y, z.width, z.height);

      ctx.strokeStyle = col.stroke;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 4;
      ctx.setLineDash([14, 10]);
      ctx.strokeRect(z.x + 2, z.y + 2, z.width - 4, z.height - 4);
      ctx.setLineDash([]);

      if (!gfx.lowDetailMode) {
        ctx.fillStyle = col.stroke;
        ctx.globalAlpha = 0.28;
        ctx.font = 'bold 28px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${col.name.toUpperCase()} BASE`, z.x + z.width / 2, z.y + z.height / 2);
      }
      ctx.restore();
    }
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

  // Persistent Healing Auras (drawn beneath tanks/shapes for clean layering)
  for (let i = 0; i < world.tanks.length; i++) {
    const t = world.tanks[i];
    if (t.hp <= 0 || !t.activeAuraRadius || t.activeAuraRadius <= 0) continue;
    const pose = getInterpolatedPose(t, alpha);
    const r = t.activeAuraRadius;
    if (pose.x + r < minVisX || pose.x - r > maxVisX || pose.y + r < minVisY || pose.y - r > maxVisY) {
      continue;
    }
    const pulse = 0.94 + Math.sin(world.simTime * 3.2) * 0.06;
    const color = t.activeAuraColor || '#22c55e';
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(pose.x, pose.y, r * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(pose.x, pose.y, r, world.simTime * 0.35, world.simTime * 0.35 + Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Shapes (vanilla + 8 super-rare + custom node/layer shapes + universal Types)
  for (let i = 0; i < world.shapes.length; i++) {
    const s = world.shapes[i];
    const pose = getInterpolatedPose(s, alpha);
    const cullR = s.radius + 36;
    if (pose.x + cullR < minVisX || pose.x - cullR > maxVisX || pose.y + cullR < minVisY || pose.y - cullR > maxVisY) {
      continue;
    }
    const isCrasher = s.kind === 'crasher' || s.kind === 'sentry_crasher';
    // Crashers always visually rotate and keep exact texture regardless of graphics settings
    const drawAngle = isCrasher
      ? pose.angle
      : gfx.shapeAnimations && !gfx.lowDetailMode
      ? pose.angle
      : 0;

    if (!isCrasher && gfx.shadows && !gfx.lowMemoryMode && !gfx.lowDetailMode) {
      ctx.fillStyle = 'rgba(2, 6, 23, 0.2)';
      drawShapePath(ctx, s, pose.x + 3, pose.y + 4, drawAngle);
      ctx.fill();
    }

    const shapeLevel = s.level ?? 1;
    if (shapeLevel > 1) {
      const pulse = 0.72 + Math.sin(world.simTime * 5 + i) * 0.28;
      ctx.save();
      ctx.strokeStyle = shapeLevel >= 20 ? '#ef4444' : '#f59e0b';
      ctx.globalAlpha = gfx.lowDetailMode ? 0.5 : 0.42 * pulse + 0.25;
      ctx.lineWidth = shapeLevel >= 20 ? 3.2 : 2.4;
      ctx.beginPath();
      ctx.arc(pose.x, pose.y, s.radius + 8 + (gfx.lowDetailMode ? 0 : Math.sin(world.simTime * 4 + i) * 2.5), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    drawSingleShapeEntity(
      ctx,
      s,
      pose.x,
      pose.y,
      drawAngle,
      world.simTime,
      isCrasher ? false : Boolean(gfx.lowDetailMode),
      false,
    );

    if (s.poisonTimer && s.poisonTimer > 0) {
      ctx.save();
      ctx.strokeStyle = '#84cc16';
      ctx.lineWidth = 3;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(pose.x, pose.y, s.radius + 5, world.simTime * 3, world.simTime * 3 + Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (shapeLevel > 1) {
      const label = `Lv ${shapeLevel}`;
      ctx.save();
      ctx.font = 'bold 12px Inter, system-ui, sans-serif';
      const tw = ctx.measureText(label).width;
      const bw = Math.max(36, tw + 10);
      const bh = 18;
      const bx = pose.x - bw / 2;
      const by = pose.y - s.radius - bh - 10;
      const isDarkMap = world.mapTheme !== 'classic';
      ctx.fillStyle = isDarkMap ? 'rgba(15, 23, 42, 0.86)' : 'rgba(255, 255, 255, 0.92)';
      ctx.strokeStyle = shapeLevel >= 20 ? '#ef4444' : '#f59e0b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isDarkMap
        ? (shapeLevel >= 20 ? '#fca5a5' : '#fcd34d')
        : (shapeLevel >= 20 ? '#dc2626' : '#d97706');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, pose.x, by + bh / 2 + 0.5);
      ctx.restore();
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
    const strokeHex = p.outlineColor || (p.color ? darkenHexColor(p.color, 0.25) : col.stroke);

    const isDroneUnit = p.type === 'drone' || p.type === 'swarm' || p.type === 'minion';

    if (
      !isDroneUnit &&
      (p.trail || (gfx.bulletTrails && (p.type === 'rocket' || p.type === 'missile' || p.speed > 620))) &&
      !gfx.simplifiedProjectiles &&
      !gfx.lowDetailMode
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
    // Drones, swarms, and minions always keep their exact texture regardless of graphics settings
    if (!isDroneUnit && gfx.glow && theme.neonGlow && !gfx.lowDetailMode) {
      ctx.fillStyle = col.glow;
      ctx.beginPath();
      ctx.arc(pose.x, pose.y, p.radius * 1.45, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = isDroneUnit ? col.fill : fillHex;
    ctx.strokeStyle = isDroneUnit ? col.stroke : strokeHex;
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';

    if (!isDroneUnit && (gfx.simplifiedProjectiles || gfx.lowDetailMode)) {
      ctx.beginPath();
      ctx.arc(pose.x, pose.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.type === 'drone' || p.type === 'swarm') {
      drawPolygon(ctx, pose.x, pose.y, p.radius * 1.18, 3, pose.angle);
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
    } else if (p.shape) {
      drawBulletShape(ctx, p.shape, pose.x, pose.y, p.radius, pose.angle);
      ctx.fill();
      ctx.stroke();
    } else if (p.type === 'trap') {
      drawStar(ctx, pose.x, pose.y, p.radius * 1.1, 3, pose.angle);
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

    if (p.isHealing && (isDroneUnit || !gfx.simplifiedProjectiles)) {
      // Crisp white plus sign inside green healing bullets & healing drones
      const arm = Math.max(2.5, p.radius * 0.52);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.6, p.radius * 0.24);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pose.x - arm, pose.y);
      ctx.lineTo(pose.x + arm, pose.y);
      ctx.moveTo(pose.x, pose.y - arm);
      ctx.lineTo(pose.x, pose.y + arm);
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
    drawTankEntity(
      ctx,
      tank,
      pose,
      world.customTanks,
      gfx,
      world.colorblindPattern,
      world.simTime,
      world.showTeammateNames !== false,
      world.localTankId,
      world.localTeamId,
    );
  }

  // Area Effects (60% transparent blue explosion circles, healing/poison pulses)
  if (world.areaEffects && world.areaEffects.length > 0) {
    for (let i = 0; i < world.areaEffects.length; i++) {
      const fx = world.areaEffects[i];
      if (fx.x + fx.maxRadius < minVisX || fx.x - fx.maxRadius > maxVisX || fx.y + fx.maxRadius < minVisY || fx.y - fx.maxRadius > maxVisY) {
        continue;
      }
      const progress = Math.max(0, Math.min(1, fx.age / Math.max(0.01, fx.lifespan)));
      const fade = 1 - progress * 0.85;
      ctx.save();
      if (fx.kind === 'explosion') {
        // 60% transparent explosion circle (0.4 opacity) in custom color or blue
        const exColor = fx.color || '#3b82f6';
        ctx.fillStyle = exColor;
        ctx.globalAlpha = 0.4 * fade;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, fx.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 0.72 * fade;
        ctx.strokeStyle = darkenHexColor(exColor, 0.24);
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, fx.radius, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = fx.color;
        ctx.globalAlpha = fx.alpha * fade;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, fx.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = Math.min(0.85, fx.alpha * 1.8) * fade;
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, fx.radius, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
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
  showTeammateNames = true,
  localTankId?: string,
  localTeamId?: string,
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

  if (tank.healFlash && tank.healFlash > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(34, 197, 94, 0.85)';
    ctx.lineWidth = 3.5;
    ctx.globalAlpha = Math.min(1, tank.healFlash * 4);
    ctx.beginPath();
    ctx.arc(pose.x, pose.y, tank.radius + 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (tank.poisonTimer && tank.poisonTimer > 0) {
    ctx.save();
    ctx.strokeStyle = '#84cc16';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(pose.x, pose.y, tank.radius + 7, simTime * 3.5, simTime * 3.5 + Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(pose.x, pose.y);

  if (gfx.shadows && !gfx.lowMemoryMode && !gfx.lowDetailMode) {
    ctx.fillStyle = 'rgba(2, 6, 23, 0.22)';
    drawTankBodyShape(ctx, cls.bodyShape, 3, 4, tank.radius, pose.angle);
    ctx.fill();
  }

  const hiddenGroups = cls.layerGroups
    ? new Set(cls.layerGroups.filter((g) => g.visible === false).map((g) => g.id))
    : null;
  const sortedParts = !gfx.lowDetailMode && cls.decorativeParts && cls.decorativeParts.length > 0
    ? [...cls.decorativeParts]
        .filter((p) => p.visible !== false && (!p.groupId || !hiddenGroups?.has(p.groupId)))
        .sort((a, b) => a.zIndex - b.zIndex)
    : null;

  if (sortedParts) {
    for (const part of sortedParts) {
      if (part.zIndex < 0) drawDecorativePart(ctx, part, scale, pose.angle);
    }
  }

  for (let i = 0; i < cls.barrels.length; i++) {
    const b = cls.barrels[i];
    if (b.visible === false || (b.groupId && hiddenGroups?.has(b.groupId))) continue;
    drawBarrel(ctx, b, scale, pose.angle, tank.autoTurretAngles[i], cls.outlineColor);
  }

  if (cls.bodyVisible !== false) {
    ctx.fillStyle = tank.hitFlash > 0 && gfx.damageEffects ? '#ffffff' : (cls.color || col.fill);
    ctx.strokeStyle = cls.outlineColor || col.stroke;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    drawTankBodyShape(ctx, cls.bodyShape, 0, 0, tank.radius, pose.angle);
    ctx.fill();
    ctx.stroke();
  }

  if (cls.bodyVisible !== false && cls.isHealer) {
    drawMedicPlusIcon(ctx, tank.radius, col.fill, cls.outlineColor || col.stroke);
  }

  if (sortedParts) {
    for (const part of sortedParts) {
      if (part.zIndex >= 0) drawDecorativePart(ctx, part, scale, pose.angle);
    }
  }

  drawTankTextDecorations(ctx, cls.textDecorations, scale, pose.angle);

  if (colorblindPattern !== 'none') {
    drawColorblindMarker(ctx, colorblindPattern, 0, 0, tank.radius);
  }
  ctx.restore();

  if (tank.opacity > 0.25) {
    const isTeammate =
      Boolean(localTeamId) &&
      tank.id !== localTankId &&
      tank.teamId === localTeamId &&
      !tank.teamId.startsWith('solo_') &&
      !tank.teamId.startsWith('ffa_') &&
      tank.teamId !== 'dummy_team';
    const hasHpBar = tank.hp < tank.maxHp || tank.teamId === 'dummy_team';
    if (hasHpBar) {
      drawHealthBar(ctx, pose.x, pose.y + tank.radius + 12, tank.radius * 2.1, 6, tank.hp / Math.max(1, tank.maxHp), '#4ade80');
    }

    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.85)';
    ctx.fillStyle = isTeammate ? col.text : '#f8fafc';

    if (isTeammate && showTeammateNames) {
      const belowY = pose.y + tank.radius + (hasHpBar ? 28 : 18);
      ctx.strokeText(tank.name, pose.x, belowY);
      ctx.fillText(tank.name, pose.x, belowY);
    } else if (!isTeammate) {
      const labelY = pose.y - tank.radius - 14;
      ctx.strokeText(tank.name, pose.x, labelY);
      ctx.fillText(tank.name, pose.x, labelY);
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

  if (boss.poisonTimer && boss.poisonTimer > 0) {
    ctx.save();
    ctx.strokeStyle = '#84cc16';
    ctx.lineWidth = 4;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(pose.x, pose.y, boss.radius + 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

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
