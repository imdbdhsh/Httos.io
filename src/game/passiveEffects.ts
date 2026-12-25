import type { TankPowersConfig } from '../types/game.ts';

export type PassiveEffectKey = keyof TankPowersConfig;

export interface PassiveEffectMeta {
  key: PassiveEffectKey;
  name: string;
  category: 'projectile' | 'support' | 'core';
  description: string;
  accent: string; // Tailwind color family label
  hex: string;
  incompatibleWith?: PassiveEffectKey[];
  isNewV11?: boolean;
}

/**
 * Canonical catalog of all Passive Tank Effects (4 existing + 20 new in v1.1).
 * Drives the Custom Tank Editor UI, compatibility checks, and icons.
 */
export const PASSIVE_EFFECT_CATALOG: PassiveEffectMeta[] = [
  // --- Existing Core Powers (preserved, not duplicated) ---
  {
    key: 'explodingBullets',
    name: 'Exploding Bullets',
    category: 'core',
    description: 'Bullets detonate in a blast ring on hit or expiry.',
    accent: 'blue',
    hex: '#3b82f6',
  },
  {
    key: 'poisonBullets',
    name: 'Poison Bullets',
    category: 'core',
    description: 'Bullets inflict toxic damage over time (optional stacking).',
    accent: 'lime',
    hex: '#84cc16',
  },
  {
    key: 'stealth',
    name: 'Stealth',
    category: 'core',
    description: 'Turn transparent after standing still with optional move grace.',
    accent: 'indigo',
    hex: '#6366f1',
  },
  {
    key: 'healingBullets',
    name: 'Healing Bullets',
    category: 'core',
    description: 'Restore teammate HP on hit with optional pierce.',
    accent: 'emerald',
    hex: '#22c55e',
  },

  // --- A. 10 New Projectile Modifications (v1.1) ---
  {
    key: 'freezingBullets',
    name: 'Freezing Bullets',
    category: 'projectile',
    description: 'Slows enemies hit with icy trails and a frost shell.',
    accent: 'cyan',
    hex: '#38bdf8',
    isNewV11: true,
  },
  {
    key: 'chainLightning',
    name: 'Chain Lightning',
    category: 'projectile',
    description: 'Arcs electrical damage between nearby enemies on hit.',
    accent: 'yellow',
    hex: '#facc15',
    isNewV11: true,
  },
  {
    key: 'splittingBullets',
    name: 'Splitting Bullets',
    category: 'projectile',
    description: 'Splits into smaller glowing bullets after hitting a target.',
    accent: 'sky',
    hex: '#0ea5e9',
    incompatibleWith: ['clusterBullets'],
    isNewV11: true,
  },
  {
    key: 'ricochetBullets',
    name: 'Ricochet Bullets',
    category: 'projectile',
    description: 'Bounces off arena walls, obstacles, and zone borders with sparks.',
    accent: 'slate',
    hex: '#cbd5e1',
    incompatibleWith: ['boomerangBullets'],
    isNewV11: true,
  },
  {
    key: 'vampireBullets',
    name: 'Vampire Bullets',
    category: 'projectile',
    description: 'Siphons red energy back to heal the shooter on enemy hits.',
    accent: 'rose',
    hex: '#f43f5e',
    isNewV11: true,
  },
  {
    key: 'gravityBullets',
    name: 'Gravity Bullets',
    category: 'projectile',
    description: 'Pulls nearby enemies and shapes into a purple vortex on impact.',
    accent: 'purple',
    hex: '#a855f7',
    isNewV11: true,
  },
  {
    key: 'glitchBullets',
    name: 'Glitch Bullets',
    category: 'projectile',
    description: 'Disrupts enemy movement with digital distortion fragments.',
    accent: 'fuchsia',
    hex: '#e879f9',
    isNewV11: true,
  },
  {
    key: 'clusterBullets',
    name: 'Cluster Bullets',
    category: 'projectile',
    description: 'Bursts into a radial spray of sub-munitions on impact.',
    accent: 'amber',
    hex: '#f59e0b',
    incompatibleWith: ['splittingBullets'],
    isNewV11: true,
  },
  {
    key: 'delayedDetonation',
    name: 'Delayed Detonation',
    category: 'projectile',
    description: 'Plants a ticking countdown charge before exploding.',
    accent: 'orange',
    hex: '#f97316',
    isNewV11: true,
  },
  {
    key: 'boomerangBullets',
    name: 'Boomerang Bullets',
    category: 'projectile',
    description: 'Curves outward and arcs back toward the shooter.',
    accent: 'teal',
    hex: '#14b8a6',
    incompatibleWith: ['ricochetBullets'],
    isNewV11: true,
  },

  // --- B. 10 New Tank & Support Modifications (v1.1) ---
  {
    key: 'damageAura',
    name: 'Damage Aura',
    category: 'support',
    description: 'Red energy field that continuously damages nearby enemies.',
    accent: 'red',
    hex: '#ef4444',
    isNewV11: true,
  },
  {
    key: 'droneHealingAura',
    name: 'Drone Healing Aura',
    category: 'support',
    description: 'Green field that heals ONLY friendly drones, swarms, and minions.',
    accent: 'green',
    hex: '#4ade80',
    isNewV11: true,
  },
  {
    key: 'shieldGenerator',
    name: 'Shield Generator',
    category: 'support',
    description: 'Surrounds nearby friendly teammates with protective blue bubbles.',
    accent: 'blue',
    hex: '#60a5fa',
    isNewV11: true,
  },
  {
    key: 'deathExplosion',
    name: 'Death Explosion',
    category: 'support',
    description: 'Detonates a large shockwave damaging nearby enemies when destroyed.',
    accent: 'orange',
    hex: '#fb923c',
    isNewV11: true,
  },
  {
    key: 'teleportation',
    name: 'Teleportation',
    category: 'support',
    description: 'Periodically blinks a short distance toward aim with warp effects.',
    accent: 'violet',
    hex: '#8b5cf6',
    isNewV11: true,
  },
  {
    key: 'decoyGenerator',
    name: 'Decoy Generator',
    category: 'support',
    description: 'Spawns translucent fading tank decoys to confuse enemies.',
    accent: 'sky',
    hex: '#7dd3fc',
    isNewV11: true,
  },
  {
    key: 'repairDrones',
    name: 'Repair Drones',
    category: 'support',
    description: 'Dispatches mechanical drones that beam green repairs to teammates.',
    accent: 'emerald',
    hex: '#34d399',
    isNewV11: true,
  },
  {
    key: 'mineLayer',
    name: 'Mine Layer',
    category: 'support',
    description: 'Drops armed proximity mines along your path with warning lights.',
    accent: 'red',
    hex: '#dc2626',
    isNewV11: true,
  },
  {
    key: 'orbitingShards',
    name: 'Orbiting Shards',
    category: 'support',
    description: 'Spinning geometric blades orbit your tank and slash enemies.',
    accent: 'cyan',
    hex: '#22d3ee',
    isNewV11: true,
  },
  {
    key: 'projectileInterceptors',
    name: 'Projectile Interceptors',
    category: 'support',
    description: 'Orbiting shield orbs destroy incoming enemy projectiles.',
    accent: 'sky',
    hex: '#38bdf8',
    isNewV11: true,
  },
];

export const PASSIVE_EFFECT_BY_KEY: Record<PassiveEffectKey, PassiveEffectMeta> = PASSIVE_EFFECT_CATALOG.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<PassiveEffectKey, PassiveEffectMeta>,
);

/**
 * Checks whether enabling `key` conflicts with any currently enabled effect.
 * Returns the conflicting effect metadata (or null if compatible).
 */
export function getIncompatibleEnabledEffect(
  powers: TankPowersConfig | undefined,
  key: PassiveEffectKey,
): PassiveEffectMeta | null {
  if (!powers) return null;
  const meta = PASSIVE_EFFECT_BY_KEY[key];
  if (!meta?.incompatibleWith?.length) return null;
  for (const otherKey of meta.incompatibleWith) {
    if (powers[otherKey]?.enabled) {
      return PASSIVE_EFFECT_BY_KEY[otherKey];
    }
  }
  return null;
}

/**
 * Resolves any incompatible enabled effect pairs deterministically
 * (used during JSON import/sanitization so loaded configs never break).
 */
export function resolveIncompatibleEffects(powers: TankPowersConfig): TankPowersConfig {
  const out: TankPowersConfig = { ...powers };
  if (out.splittingBullets?.enabled && out.clusterBullets?.enabled) {
    out.clusterBullets = { ...out.clusterBullets, enabled: false };
  }
  if (out.boomerangBullets?.enabled && out.ricochetBullets?.enabled) {
    out.ricochetBullets = { ...out.ricochetBullets, enabled: false };
  }
  return out;
}

export function countEnabledPassiveEffects(powers: TankPowersConfig | undefined): number {
  if (!powers) return 0;
  let count = 0;
  for (const meta of PASSIVE_EFFECT_CATALOG) {
    if (powers[meta.key]?.enabled) count++;
  }
  return count;
}
