export interface SpatialItem {
  id: string;
  x: number;
  y: number;
  radius: number;
}

export class SpatialHash<T extends SpatialItem> {
  private cellSize: number;
  private buckets: Map<number, T[]> = new Map();

  constructor(cellSize = 140) {
    this.cellSize = cellSize;
  }

  clear(): void {
    this.buckets.clear();
  }

  private hash(cx: number, cy: number): number {
    // Cantors / bit-safe hash for grid coordinates
    return ((cx + 4096) << 14) | (cy + 4096);
  }

  insert(item: T): void {
    const minCx = Math.floor((item.x - item.radius) / this.cellSize);
    const maxCx = Math.floor((item.x + item.radius) / this.cellSize);
    const minCy = Math.floor((item.y - item.radius) / this.cellSize);
    const maxCy = Math.floor((item.y + item.radius) / this.cellSize);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const key = this.hash(cx, cy);
        let bucket = this.buckets.get(key);
        if (!bucket) {
          bucket = [];
          this.buckets.set(key, bucket);
        }
        bucket.push(item);
      }
    }
  }

  query(x: number, y: number, radius: number): T[] {
    const minCx = Math.floor((x - radius) / this.cellSize);
    const maxCx = Math.floor((x + radius) / this.cellSize);
    const minCy = Math.floor((y - radius) / this.cellSize);
    const maxCy = Math.floor((y + radius) / this.cellSize);

    const seen = new Set<string>();
    const results: T[] = [];

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const bucket = this.buckets.get(this.hash(cx, cy));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          if (!seen.has(item.id)) {
            seen.add(item.id);
            results.push(item);
          }
        }
      }
    }
    return results;
  }
}

export interface CircleCollision {
  colliding: boolean;
  nx: number;
  ny: number;
  overlap: number;
  dist: number;
}

export function checkCircleCollision(
  ax: number,
  ay: number,
  ar: number,
  bx: number,
  by: number,
  br: number,
): CircleCollision {
  const dx = bx - ax;
  const dy = by - ay;
  const minDist = ar + br;
  const distSq = dx * dx + dy * dy;

  if (distSq >= minDist * minDist) {
    return { colliding: false, nx: 0, ny: 0, overlap: 0, dist: Math.sqrt(distSq) };
  }

  const dist = Math.sqrt(distSq);
  if (dist < 0.0001) {
    return { colliding: true, nx: 1, ny: 0, overlap: minDist, dist: 0 };
  }

  return {
    colliding: true,
    nx: dx / dist,
    ny: dy / dist,
    overlap: minDist - dist,
    dist,
  };
}

export function clampToArena(
  entity: { x: number; y: number; vx: number; vy: number; radius: number },
  arenaWidth: number,
  arenaHeight: number,
  bounce = 0.2,
): boolean {
  let hitWall = false;
  const minX = entity.radius;
  const maxX = arenaWidth - entity.radius;
  const minY = entity.radius;
  const maxY = arenaHeight - entity.radius;

  if (entity.x < minX) {
    entity.x = minX;
    if (entity.vx < 0) entity.vx = -entity.vx * bounce;
    hitWall = true;
  } else if (entity.x > maxX) {
    entity.x = maxX;
    if (entity.vx > 0) entity.vx = -entity.vx * bounce;
    hitWall = true;
  }

  if (entity.y < minY) {
    entity.y = minY;
    if (entity.vy < 0) entity.vy = -entity.vy * bounce;
    hitWall = true;
  } else if (entity.y > maxY) {
    entity.y = maxY;
    if (entity.vy > 0) entity.vy = -entity.vy * bounce;
    hitWall = true;
  }

  return hitWall;
}

export function resolveMutualDamage(
  aHp: number,
  aDmgPerSec: number,
  bHp: number,
  bDmgPerSec: number,
  dt: number,
): { aDamageTaken: number; bDamageTaken: number } {
  const step = Math.max(0, dt);
  const bDamageTaken = Math.min(bHp, aDmgPerSec * step);
  const aDamageTaken = Math.min(aHp, bDmgPerSec * step);
  return { aDamageTaken, bDamageTaken };
}

export function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function lerpAngle(from: number, to: number, t: number): number {
  const diff = normalizeAngle(to - from);
  return from + diff * Math.max(0, Math.min(1, t));
}

const DARKEN_CACHE = new Map<string, string>();

/**
 * Darkens a #rrggbb hex color by `amount` (default 0.22 = 22% darker).
 * Cached to avoid per-frame allocations during Canvas rendering.
 */
export function darkenHexColor(hex: string, amount = 0.22): string {
  const key = `${hex}_${amount}`;
  const cached = DARKEN_CACHE.get(key);
  if (cached) return cached;

  const clean = hex.trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return '#475569';
  }
  const factor = Math.max(0, Math.min(1, 1 - amount));
  const r = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  const out = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
  DARKEN_CACHE.set(key, out);
  return out;
}
