import type {
  BarrelConfig,
  BodyShape,
  DecorativePart,
  DecorativeShape,
  LayerGroup,
  StatKey,
  TankClassConfig,
  TankTextDecoration,
} from '../types/game.ts';

function b(
  id: string,
  overrides: Partial<BarrelConfig> = {},
): BarrelConfig {
  return {
    id,
    angleOffset: 0,
    offsetX: 0,
    offsetY: 0,
    length: 40,
    width: 18,
    shape: 'rect',
    delay: 0,
    projectileType: 'bullet',
    weaponBehavior: 'standard',
    damageMultiplier: 1,
    reloadTime: 0.42,
    bulletSpeed: 540,
    bulletSize: 9,
    bulletLifespan: 2.0,
    penetration: 12,
    recoil: 35,
    spread: 0.04,
    burstCount: 1,
    projectileCount: 1,
    autoFire: false,
    ...overrides,
  };
}

const DEG = Math.PI / 180;

export const TANK_CLASSES: Record<string, TankClassConfig> = {
  // 1. TANK (Tier 0 - Lv 1)
  tank: {
    id: 'tank',
    name: 'Tank',
    description: 'Balanced starter chassis with a reliable forward cannon.',
    tier: 0,
    unlockLevel: 1,
    parentIds: [],
    upgradesTo: ['twin', 'sniper', 'director', 'tri_angle'],
    bodyShape: 'circle',
    bodySize: 24,
    speedMultiplier: 1,
    healthMultiplier: 1,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1,
    stealthFactor: 0,
    barrels: [b('main', { length: 42, width: 19, damageMultiplier: 1, reloadTime: 0.4 })],
  },

  // 2. TWIN (Tier 1 - Lv 15)
  twin: {
    id: 'twin',
    name: 'Twin',
    description: 'Dual parallel cannons alternating rapid fire.',
    tier: 1,
    unlockLevel: 15,
    parentIds: ['tank'],
    upgradesTo: ['triple_shot', 'twin_flank', 'gunner', 'sprayer'],
    bodyShape: 'circle',
    bodySize: 24,
    speedMultiplier: 1,
    healthMultiplier: 1,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1,
    stealthFactor: 0,
    barrels: [
      b('left', { offsetY: -10, length: 42, width: 16, delay: 0, damageMultiplier: 0.65, reloadTime: 0.36, bulletSize: 8 }),
      b('right', { offsetY: 10, length: 42, width: 16, delay: 0.5, damageMultiplier: 0.65, reloadTime: 0.36, bulletSize: 8 }),
    ],
  },

  // 3. TRIPLE SHOT (Tier 2 - Lv 30)
  triple_shot: {
    id: 'triple_shot',
    name: 'Triple Shot',
    description: 'Three diverging forward barrels for wide area suppression.',
    tier: 2,
    unlockLevel: 30,
    parentIds: ['twin'],
    upgradesTo: ['penta_shot', 'spread_shot'],
    bodyShape: 'circle',
    bodySize: 25,
    speedMultiplier: 0.98,
    healthMultiplier: 1.05,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1.03,
    stealthFactor: 0,
    barrels: [
      b('c', { angleOffset: 0, length: 44, width: 17, damageMultiplier: 0.72, reloadTime: 0.42 }),
      b('l', { angleOffset: -35 * DEG, length: 42, width: 16, damageMultiplier: 0.72, reloadTime: 0.42 }),
      b('r', { angleOffset: 35 * DEG, length: 42, width: 16, damageMultiplier: 0.72, reloadTime: 0.42 }),
    ],
  },

  // 4. TRIPLE TWIN (Tier 3 - Lv 45)
  triple_twin: {
    id: 'triple_twin',
    name: 'Triple Twin',
    description: 'Three sets of twin cannons arranged at 120-degree intervals.',
    tier: 3,
    unlockLevel: 45,
    parentIds: ['twin_flank'],
    upgradesTo: [],
    bodyShape: 'circle',
    bodySize: 26,
    speedMultiplier: 0.96,
    healthMultiplier: 1.1,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1.05,
    stealthFactor: 0,
    barrels: [
      b('f1', { angleOffset: 0, offsetY: -9, length: 42, width: 14, delay: 0, damageMultiplier: 0.55, reloadTime: 0.4, bulletSize: 7.5, recoil: 10 }),
      b('f2', { angleOffset: 0, offsetY: 9, length: 42, width: 14, delay: 0.5, damageMultiplier: 0.55, reloadTime: 0.4, bulletSize: 7.5, recoil: 10 }),
      b('l1', { angleOffset: 120 * DEG, offsetY: -9, length: 42, width: 14, delay: 0, damageMultiplier: 0.55, reloadTime: 0.4, bulletSize: 7.5, recoil: 10 }),
      b('l2', { angleOffset: 120 * DEG, offsetY: 9, length: 42, width: 14, delay: 0.5, damageMultiplier: 0.55, reloadTime: 0.4, bulletSize: 7.5, recoil: 10 }),
      b('r1', { angleOffset: -120 * DEG, offsetY: -9, length: 42, width: 14, delay: 0, damageMultiplier: 0.55, reloadTime: 0.4, bulletSize: 7.5, recoil: 10 }),
      b('r2', { angleOffset: -120 * DEG, offsetY: 9, length: 42, width: 14, delay: 0.5, damageMultiplier: 0.55, reloadTime: 0.4, bulletSize: 7.5, recoil: 10 }),
    ],
  },

  // 5. TWIN FLANK (Tier 2 - Lv 30)
  twin_flank: {
    id: 'twin_flank',
    name: 'Twin Flank',
    description: 'Front and rear twin barrels guarding both flanks simultaneously.',
    tier: 2,
    unlockLevel: 30,
    parentIds: ['twin'],
    upgradesTo: ['triple_twin', 'octo_tank'],
    bodyShape: 'circle',
    bodySize: 25,
    speedMultiplier: 1,
    healthMultiplier: 1.05,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1.02,
    stealthFactor: 0,
    barrels: [
      b('f1', { angleOffset: 0, offsetY: -9, length: 42, width: 15, delay: 0, damageMultiplier: 0.62, reloadTime: 0.38, recoil: 12 }),
      b('f2', { angleOffset: 0, offsetY: 9, length: 42, width: 15, delay: 0.5, damageMultiplier: 0.62, reloadTime: 0.38, recoil: 12 }),
      b('b1', { angleOffset: Math.PI, offsetY: -9, length: 42, width: 15, delay: 0, damageMultiplier: 0.62, reloadTime: 0.38, recoil: 12 }),
      b('b2', { angleOffset: Math.PI, offsetY: 9, length: 42, width: 15, delay: 0.5, damageMultiplier: 0.62, reloadTime: 0.38, recoil: 12 }),
    ],
  },

  // 6. PENTA SHOT (Tier 3 - Lv 45)
  penta_shot: {
    id: 'penta_shot',
    name: 'Penta Shot',
    description: 'Five-barrel fan firing a relentless wall of heavy bullets with strong recoil thrust.',
    tier: 3,
    unlockLevel: 45,
    parentIds: ['triple_shot'],
    upgradesTo: [],
    bodyShape: 'circle',
    bodySize: 26,
    speedMultiplier: 0.96,
    healthMultiplier: 1.12,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1.06,
    stealthFactor: 0,
    barrels: [
      b('m', { angleOffset: 0, length: 48, width: 18, delay: 0, damageMultiplier: 0.72, reloadTime: 0.42, recoil: 32 }),
      b('l1', { angleOffset: -20 * DEG, length: 44, width: 17, delay: 0.25, damageMultiplier: 0.7, reloadTime: 0.42, recoil: 26 }),
      b('r1', { angleOffset: 20 * DEG, length: 44, width: 17, delay: 0.25, damageMultiplier: 0.7, reloadTime: 0.42, recoil: 26 }),
      b('l2', { angleOffset: -42 * DEG, length: 40, width: 16, delay: 0.5, damageMultiplier: 0.68, reloadTime: 0.42, recoil: 22 }),
      b('r2', { angleOffset: 42 * DEG, length: 40, width: 16, delay: 0.5, damageMultiplier: 0.68, reloadTime: 0.42, recoil: 22 }),
    ],
  },

  // 7. SPREAD SHOT (Tier 3 - Lv 45)
  spread_shot: {
    id: 'spread_shot',
    name: 'Spread Shot',
    description: 'One heavy center cannon flanked by ten rapid micro-barrels sweeping a 150-degree arc.',
    tier: 3,
    unlockLevel: 45,
    parentIds: ['triple_shot'],
    upgradesTo: [],
    bodyShape: 'circle',
    bodySize: 26,
    speedMultiplier: 0.97,
    healthMultiplier: 1.1,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1.06,
    stealthFactor: 0,
    barrels: [
      b('c', { angleOffset: 0, length: 46, width: 19, delay: 0, damageMultiplier: 0.9, reloadTime: 0.45, bulletSize: 9.5 }),
      ...[-1, 1, -2, 2, -3, 3, -4, 4, -5, 5].map((n) =>
        b(`s${n}`, {
          angleOffset: n * 15 * DEG,
          length: 42 - Math.abs(n) * 2.5,
          width: 11,
          delay: (Math.abs(n) * 0.14) % 1,
          damageMultiplier: 0.34,
          reloadTime: 0.38,
          bulletSize: 5.5,
          penetration: 7,
          recoil: 6,
        }),
      ),
    ],
  },

  // 8. OCTO TANK (Tier 3 - Lv 45)
  octo_tank: {
    id: 'octo_tank',
    name: 'Octo Tank',
    description: 'Eight omnidirectional barrels creating a 360-degree bullet storm.',
    tier: 3,
    unlockLevel: 45,
    parentIds: ['twin_flank', 'tri_angle'],
    upgradesTo: [],
    bodyShape: 'circle',
    bodySize: 26,
    speedMultiplier: 0.96,
    healthMultiplier: 1.12,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1.05,
    stealthFactor: 0,
    barrels: Array.from({ length: 8 }, (_, i) =>
      b(`o${i}`, {
        angleOffset: i * 45 * DEG,
        length: 40,
        width: 16,
        delay: (i % 2) * 0.5,
        damageMultiplier: 0.56,
        reloadTime: 0.4,
        bulletSize: 7.5,
        recoil: 0,
      }),
    ),
  },

  // 9. SNIPER (Tier 1 - Lv 15)
  sniper: {
    id: 'sniper',
    name: 'Sniper',
    description: 'Long-range precision barrel with faster bullets and expanded battlefield vision.',
    tier: 1,
    unlockLevel: 15,
    parentIds: ['tank'],
    upgradesTo: ['assassin', 'hunter', 'overseer'],
    bodyShape: 'circle',
    bodySize: 24,
    speedMultiplier: 0.98,
    healthMultiplier: 1,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1.22,
    stealthFactor: 0,
    barrels: [
      b('main', {
        length: 52,
        width: 18,
        damageMultiplier: 1.25,
        reloadTime: 0.58,
        bulletSpeed: 740,
        penetration: 16,
        spread: 0.01,
        bulletLifespan: 2.5,
        recoil: 45,
      }),
    ],
  },

  // 10. ASSASSIN (Tier 2 - Lv 30)
  assassin: {
    id: 'assassin',
    name: 'Assassin',
    description: 'Extended marksman rifle delivering lethal high-velocity rounds across vast distances.',
    tier: 2,
    unlockLevel: 30,
    parentIds: ['sniper'],
    upgradesTo: ['ranger', 'stalker'],
    bodyShape: 'circle',
    bodySize: 24,
    speedMultiplier: 0.98,
    healthMultiplier: 1,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1.38,
    stealthFactor: 0,
    barrels: [
      b('main', {
        length: 60,
        width: 18,
        damageMultiplier: 1.55,
        reloadTime: 0.7,
        bulletSpeed: 880,
        penetration: 20,
        spread: 0.005,
        bulletLifespan: 2.8,
        recoil: 55,
      }),
    ],
  },

  // 11. HUNTER (Tier 2 - Lv 30)
  hunter: {
    id: 'hunter',
    name: 'Hunter',
    description: 'Double-stage barrel firing a fast lead round immediately followed by a heavy slug.',
    tier: 2,
    unlockLevel: 30,
    parentIds: ['sniper'],
    upgradesTo: ['streamliner', 'ranger'],
    bodyShape: 'circle',
    bodySize: 24,
    speedMultiplier: 0.98,
    healthMultiplier: 1.04,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1.3,
    stealthFactor: 0,
    barrels: [
      b('outer', {
        length: 48,
        width: 23,
        delay: 0.15,
        damageMultiplier: 1.05,
        reloadTime: 0.65,
        bulletSpeed: 680,
        bulletSize: 11,
        penetration: 16,
        spread: 0.02,
      }),
      b('inner', {
        length: 56,
        width: 16,
        delay: 0,
        damageMultiplier: 0.9,
        reloadTime: 0.65,
        bulletSpeed: 810,
        bulletSize: 8,
        penetration: 14,
        spread: 0.01,
      }),
    ],
  },

  // 12. RANGER (Tier 3 - Lv 45)
  ranger: {
    id: 'ranger',
    name: 'Ranger',
    description: 'Maximum-optics sniper cannon with extreme bullet velocity and armor piercing.',
    tier: 3,
    unlockLevel: 45,
    parentIds: ['assassin', 'hunter'],
    upgradesTo: [],
    bodyShape: 'circle',
    bodySize: 25,
    speedMultiplier: 0.97,
    healthMultiplier: 1.08,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1.54,
    stealthFactor: 0,
    barrels: [
      b('base', { length: 34, width: 25, shape: 'trapezoid', damageMultiplier: 0, reloadTime: 99, autoFire: false }),
      b('main', {
        length: 66,
        width: 18,
        damageMultiplier: 1.8,
        reloadTime: 0.74,
        bulletSpeed: 980,
        penetration: 24,
        spread: 0.003,
        bulletLifespan: 3.1,
        recoil: 60,
      }),
    ],
  },

  // 13. STALKER (Tier 3 - Lv 45)
  stalker: {
    id: 'stalker',
    name: 'Stalker',
    description: 'Cloaks into near-invisibility when stationary to ambush unsuspecting rivals.',
    tier: 3,
    unlockLevel: 45,
    parentIds: ['assassin'],
    upgradesTo: [],
    bodyShape: 'circle',
    bodySize: 24,
    speedMultiplier: 0.99,
    healthMultiplier: 1.06,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1.15,
    fovMultiplier: 1.42,
    stealthFactor: 0.92,
    barrels: [
      b('main', {
        length: 62,
        width: 21,
        shape: 'trapezoid',
        damageMultiplier: 1.68,
        reloadTime: 0.72,
        bulletSpeed: 910,
        penetration: 22,
        spread: 0.004,
        bulletLifespan: 2.9,
        weaponBehavior: 'stealth_shot',
      }),
    ],
  },

  // 14. OVERSEER (Tier 2 - Lv 30)
  overseer: {
    id: 'overseer',
    name: 'Overseer',
    description: 'Dual drone spawners deploying up to 6 cursor-guided combat drones.',
    tier: 2,
    unlockLevel: 30,
    parentIds: ['sniper', 'director'],
    upgradesTo: ['overlord', 'manager', 'necromancer', 'factory', 'battleship'],
    bodyShape: 'circle',
    bodySize: 25,
    speedMultiplier: 1.02,
    healthMultiplier: 1.08,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1.24,
    stealthFactor: 0,
    barrels: [
      b('d1', {
        angleOffset: Math.PI / 2,
        length: 34,
        width: 24,
        shape: 'drone_spawner',
        projectileType: 'drone',
        weaponBehavior: 'homing',
        damageMultiplier: 1.25,
        reloadTime: 1.35,
        bulletSpeed: 390,
        bulletSize: 12,
        bulletLifespan: 30,
        penetration: 20,
        maxDrones: 3,
        autoFire: true,
      }),
      b('d2', {
        angleOffset: -Math.PI / 2,
        length: 34,
        width: 24,
        shape: 'drone_spawner',
        projectileType: 'drone',
        weaponBehavior: 'homing',
        damageMultiplier: 1.25,
        reloadTime: 1.35,
        bulletSpeed: 390,
        bulletSize: 12,
        bulletLifespan: 30,
        penetration: 20,
        maxDrones: 3,
        autoFire: true,
      }),
    ],
  },

  // 15. OVERLORD (Tier 3 - Lv 45)
  overlord: {
    id: 'overlord',
    name: 'Overlord',
    description: 'Quad-spawner drone commander guiding up to 6 fast tactical drones.',
    tier: 3,
    unlockLevel: 45,
    parentIds: ['overseer'],
    upgradesTo: [],
    bodyShape: 'circle',
    bodySize: 26,
    speedMultiplier: 1.02,
    healthMultiplier: 1.12,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1.3,
    stealthFactor: 0,
    barrels: [0, 90, 180, 270].map((deg, idx) =>
      b(`ov${idx}`, {
        angleOffset: deg * DEG,
        length: 34,
        width: 24,
        shape: 'drone_spawner',
        projectileType: 'drone',
        weaponBehavior: 'homing',
        damageMultiplier: 1.25,
        reloadTime: 1.45,
        bulletSpeed: 410,
        bulletSize: 12,
        bulletLifespan: 35,
        penetration: 22,
        maxDrones: idx % 2 === 0 ? 2 : 1,
        autoFire: true,
      }),
    ),
  },

  // 16. MANAGER (Tier 3 - Lv 45)
  manager: {
    id: 'manager',
    name: 'Manager',
    description: 'Stealth drone carrier that vanishes while holding still as drones patrol nearby.',
    tier: 3,
    unlockLevel: 45,
    parentIds: ['overseer'],
    upgradesTo: [],
    bodyShape: 'circle',
    bodySize: 25,
    speedMultiplier: 1.01,
    healthMultiplier: 1.1,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1.28,
    stealthFactor: 0.9,
    barrels: [
      b('d1', {
        angleOffset: 0,
        length: 36,
        width: 26,
        shape: 'drone_spawner',
        projectileType: 'drone',
        weaponBehavior: 'homing',
        damageMultiplier: 1.3,
        reloadTime: 0.95,
        bulletSpeed: 410,
        bulletSize: 12,
        bulletLifespan: 35,
        penetration: 22,
        maxDrones: 5,
        autoFire: true,
      }),
    ],
  },

  // 17. NECROMANCER (Tier 3 - Lv 45)
  necromancer: {
    id: 'necromancer',
    name: 'Necromancer',
    description: 'Square-hulled drone sovereign commanding fleets of up to 8 square drones.',
    tier: 3,
    unlockLevel: 45,
    parentIds: ['overseer'],
    upgradesTo: [],
    bodyShape: 'square',
    bodySize: 26,
    speedMultiplier: 1.04,
    healthMultiplier: 1.14,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1.1,
    fovMultiplier: 1.28,
    stealthFactor: 0,
    barrels: [
      b('n1', {
        angleOffset: Math.PI / 2,
        length: 32,
        width: 26,
        shape: 'drone_spawner',
        projectileType: 'drone',
        weaponBehavior: 'homing',
        damageMultiplier: 0.9,
        reloadTime: 0.85,
        bulletSpeed: 370,
        bulletSize: 13,
        bulletLifespan: 40,
        penetration: 18,
        maxDrones: 4,
        autoFire: true,
      }),
      b('n2', {
        angleOffset: -Math.PI / 2,
        length: 32,
        width: 26,
        shape: 'drone_spawner',
        projectileType: 'drone',
        weaponBehavior: 'homing',
        damageMultiplier: 0.9,
        reloadTime: 0.85,
        bulletSpeed: 370,
        bulletSize: 13,
        bulletLifespan: 40,
        penetration: 18,
        maxDrones: 4,
        autoFire: true,
      }),
    ],
  },

  // 18. FACTORY (Tier 3 - Lv 45)
  factory: {
    id: 'factory',
    name: 'Factory',
    description: 'Deploys up to 3 autonomous mini-tank minions that fire bullets while obeying orders.',
    tier: 3,
    unlockLevel: 45,
    parentIds: ['overseer', 'director'],
    upgradesTo: [],
    bodyShape: 'square',
    bodySize: 27,
    speedMultiplier: 0.96,
    healthMultiplier: 1.18,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1.05,
    fovMultiplier: 1.24,
    stealthFactor: 0,
    barrels: [
      b('f_bay', {
        angleOffset: 0,
        length: 36,
        width: 28,
        shape: 'drone_spawner',
        projectileType: 'minion',
        weaponBehavior: 'homing',
        damageMultiplier: 1.1,
        reloadTime: 1.65,
        bulletSpeed: 340,
        bulletSize: 15,
        bulletLifespan: 45,
        penetration: 26,
        maxDrones: 3,
        autoFire: true,
      }),
    ],
  },

  // 19. DIRECTOR (Tier 1 - Lv 15)
  director: {
    id: 'director',
    name: 'Director',
    description: 'Single heavy drone bay guiding up to 4 versatile tactical drones.',
    tier: 1,
    unlockLevel: 15,
    parentIds: ['tank'],
    upgradesTo: ['overseer', 'destroyer', 'factory', 'battleship'],
    bodyShape: 'circle',
    bodySize: 24,
    speedMultiplier: 1,
    healthMultiplier: 1.04,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1.16,
    stealthFactor: 0,
    barrels: [
      b('dir', {
        angleOffset: 0,
        length: 35,
        width: 25,
        shape: 'drone_spawner',
        projectileType: 'drone',
        weaponBehavior: 'homing',
        damageMultiplier: 1.2,
        reloadTime: 1.05,
        bulletSpeed: 380,
        bulletSize: 12,
        bulletLifespan: 30,
        penetration: 18,
        maxDrones: 4,
        autoFire: true,
      }),
    ],
  },

  // 20. GUNNER (Tier 2 - Lv 30)
  gunner: {
    id: 'gunner',
    name: 'Gunner',
    description: 'Four compact rapid-fire barrels laying down high-volume suppressive fire.',
    tier: 2,
    unlockLevel: 30,
    parentIds: ['twin'],
    upgradesTo: ['streamliner', 'sprayer'],
    bodyShape: 'circle',
    bodySize: 24,
    speedMultiplier: 1,
    healthMultiplier: 1.04,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1.05,
    stealthFactor: 0,
    barrels: [
      b('g1', { offsetY: -13, length: 34, width: 10, delay: 0, damageMultiplier: 0.38, reloadTime: 0.25, bulletSize: 5.5, penetration: 8, recoil: 8 }),
      b('g2', { offsetY: -5, length: 42, width: 10, delay: 0.25, damageMultiplier: 0.38, reloadTime: 0.25, bulletSize: 5.5, penetration: 8, recoil: 8 }),
      b('g3', { offsetY: 5, length: 42, width: 10, delay: 0.5, damageMultiplier: 0.38, reloadTime: 0.25, bulletSize: 5.5, penetration: 8, recoil: 8 }),
      b('g4', { offsetY: 13, length: 34, width: 10, delay: 0.75, damageMultiplier: 0.38, reloadTime: 0.25, bulletSize: 5.5, penetration: 8, recoil: 8 }),
    ],
  },

  // 21. STREAMLINER (Tier 3 - Lv 45)
  streamliner: {
    id: 'streamliner',
    name: 'Streamliner',
    description: 'Five telescopic stacked barrels unleashing a continuous laser-tight bullet beam.',
    tier: 3,
    unlockLevel: 45,
    parentIds: ['gunner', 'hunter'],
    upgradesTo: [],
    bodyShape: 'circle',
    bodySize: 25,
    speedMultiplier: 0.99,
    healthMultiplier: 1.08,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1.24,
    stealthFactor: 0,
    barrels: [0, 1, 2, 3, 4].map((i) =>
      b(`st${i}`, {
        length: 56 - i * 4.5,
        width: 14,
        delay: i * 0.2,
        damageMultiplier: 0.42,
        reloadTime: 0.28,
        bulletSpeed: 680,
        bulletSize: 6.5,
        penetration: 10,
        spread: 0.015,
        recoil: 7,
      }),
    ),
  },

  // 22. SPRAYER (Tier 3 - Lv 45)
  sprayer: {
    id: 'sprayer',
    name: 'Sprayer',
    description: 'Combines a flared scattergun muzzle with an ultra-fast inner auto-cannon.',
    tier: 3,
    unlockLevel: 45,
    parentIds: ['twin', 'gunner'],
    upgradesTo: [],
    bodyShape: 'circle',
    bodySize: 26,
    speedMultiplier: 0.98,
    healthMultiplier: 1.1,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1.06,
    stealthFactor: 0,
    barrels: [
      b('cone', {
        length: 44,
        width: 24,
        shape: 'flared',
        delay: 0,
        damageMultiplier: 0.56,
        reloadTime: 0.2,
        bulletSpeed: 540,
        bulletSize: 8.5,
        spread: 0.28,
        recoil: 18,
      }),
      b('stream', {
        length: 50,
        width: 13,
        delay: 0.5,
        damageMultiplier: 0.46,
        reloadTime: 0.22,
        bulletSpeed: 620,
        bulletSize: 6,
        spread: 0.14,
        recoil: 10,
      }),
    ],
  },

  // 23. DESTROYER (Tier 2 - Lv 30)
  destroyer: {
    id: 'destroyer',
    name: 'Destroyer',
    description: 'Massive wide-bore artillery firing devastating slow shells with heavy recoil.',
    tier: 2,
    unlockLevel: 30,
    parentIds: ['director'],
    upgradesTo: ['hybrid', 'annihilator', 'skimmer'],
    bodyShape: 'circle',
    bodySize: 26,
    speedMultiplier: 0.96,
    healthMultiplier: 1.14,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1.1,
    fovMultiplier: 1.06,
    stealthFactor: 0,
    barrels: [
      b('cannon', {
        length: 46,
        width: 34,
        damageMultiplier: 3.1,
        reloadTime: 1.15,
        bulletSpeed: 440,
        bulletSize: 21,
        penetration: 42,
        recoil: 210,
        spread: 0.01,
        bulletLifespan: 2.3,
      }),
    ],
  },

  // 24. HYBRID (Tier 3 - Lv 45)
  hybrid: {
    id: 'hybrid',
    name: 'Hybrid',
    description: 'Destroyer cannon paired with a rear automated drone bay for close-quarters defense.',
    tier: 3,
    unlockLevel: 45,
    parentIds: ['destroyer'],
    upgradesTo: [],
    bodyShape: 'circle',
    bodySize: 27,
    speedMultiplier: 0.97,
    healthMultiplier: 1.16,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1.1,
    fovMultiplier: 1.1,
    stealthFactor: 0,
    barrels: [
      b('cannon', {
        length: 47,
        width: 34,
        damageMultiplier: 3.15,
        reloadTime: 1.15,
        bulletSpeed: 450,
        bulletSize: 21,
        penetration: 44,
        recoil: 210,
      }),
      b('rear_drone', {
        angleOffset: Math.PI,
        length: 30,
        width: 22,
        shape: 'drone_spawner',
        projectileType: 'drone',
        weaponBehavior: 'homing',
        damageMultiplier: 1.0,
        reloadTime: 1.3,
        bulletSpeed: 380,
        bulletSize: 11,
        bulletLifespan: 30,
        penetration: 18,
        maxDrones: 2,
        autoFire: true,
      }),
    ],
  },

  // 25. ANNIHILATOR (Tier 3 - Lv 45)
  annihilator: {
    id: 'annihilator',
    name: 'Annihilator',
    description: 'The largest caliber cannon in the arena—obliterates targets and propels itself backward.',
    tier: 3,
    unlockLevel: 45,
    parentIds: ['destroyer'],
    upgradesTo: [],
    bodyShape: 'circle',
    bodySize: 28,
    speedMultiplier: 0.95,
    healthMultiplier: 1.2,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1.15,
    fovMultiplier: 1.1,
    stealthFactor: 0,
    barrels: [
      b('mega', {
        length: 48,
        width: 44,
        damageMultiplier: 3.7,
        reloadTime: 1.22,
        bulletSpeed: 465,
        bulletSize: 27,
        penetration: 54,
        recoil: 280,
        spread: 0.01,
      }),
    ],
  },

  // 26. SKIMMER (Tier 3 - Lv 45)
  skimmer: {
    id: 'skimmer',
    name: 'Skimmer',
    description: 'Launches spinning rocket-shells that spray lateral thrusters mid-flight.',
    tier: 3,
    unlockLevel: 45,
    parentIds: ['destroyer'],
    upgradesTo: [],
    bodyShape: 'circle',
    bodySize: 27,
    speedMultiplier: 0.97,
    healthMultiplier: 1.15,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1.05,
    fovMultiplier: 1.12,
    stealthFactor: 0,
    barrels: [
      b('skimmer_tube', {
        length: 46,
        width: 30,
        shape: 'flared',
        projectileType: 'missile',
        weaponBehavior: 'split',
        damageMultiplier: 2.2,
        reloadTime: 1.05,
        bulletSpeed: 420,
        bulletSize: 17,
        bulletLifespan: 2.8,
        penetration: 34,
        recoil: 145,
      }),
    ],
  },

  // 27. FIGHTER (Tier 3 - Lv 45)
  fighter: {
    id: 'fighter',
    name: 'Fighter',
    description: 'High-speed interceptor armed with front cannon, broadside guns, and twin rear thrusters.',
    tier: 3,
    unlockLevel: 45,
    parentIds: ['tri_angle'],
    upgradesTo: [],
    bodyShape: 'circle',
    bodySize: 25,
    speedMultiplier: 1.12,
    healthMultiplier: 1.1,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1.12,
    fovMultiplier: 1.08,
    stealthFactor: 0,
    barrels: [
      b('front', { angleOffset: 0, length: 44, width: 18, delay: 0, damageMultiplier: 0.95, reloadTime: 0.36, recoil: 20 }),
      b('side_l', { angleOffset: -90 * DEG, length: 38, width: 16, delay: 0.25, damageMultiplier: 0.72, reloadTime: 0.38, recoil: 0 }),
      b('side_r', { angleOffset: 90 * DEG, length: 38, width: 16, delay: 0.25, damageMultiplier: 0.72, reloadTime: 0.38, recoil: 0 }),
      b('rear_l', { angleOffset: -150 * DEG, length: 36, width: 15, delay: 0.5, damageMultiplier: 0.45, reloadTime: 0.34, recoil: 58 }),
      b('rear_r', { angleOffset: 150 * DEG, length: 36, width: 15, delay: 0.5, damageMultiplier: 0.45, reloadTime: 0.34, recoil: 58 }),
    ],
  },

  // 28. BOOSTER (Tier 3 - Lv 45)
  booster: {
    id: 'booster',
    name: 'Booster',
    description: 'Four rear thruster cannons propel this ramming interceptor at blistering speed.',
    tier: 3,
    unlockLevel: 45,
    parentIds: ['tri_angle'],
    upgradesTo: [],
    bodyShape: 'circle',
    bodySize: 25,
    speedMultiplier: 1.18,
    healthMultiplier: 1.12,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1.25,
    fovMultiplier: 1.06,
    stealthFactor: 0,
    barrels: [
      b('front', { angleOffset: 0, length: 42, width: 18, delay: 0, damageMultiplier: 0.9, reloadTime: 0.36, recoil: 18 }),
      b('r1', { angleOffset: -140 * DEG, length: 34, width: 14, delay: 0.25, damageMultiplier: 0.36, reloadTime: 0.3, recoil: 55 }),
      b('r2', { angleOffset: 140 * DEG, length: 34, width: 14, delay: 0.25, damageMultiplier: 0.36, reloadTime: 0.3, recoil: 55 }),
      b('r3', { angleOffset: -162 * DEG, length: 38, width: 15, delay: 0.5, damageMultiplier: 0.4, reloadTime: 0.3, recoil: 62 }),
      b('r4', { angleOffset: 162 * DEG, length: 38, width: 15, delay: 0.5, damageMultiplier: 0.4, reloadTime: 0.3, recoil: 62 }),
    ],
  },

  // 29. TRI-ANGLE (Tier 1 - Lv 15)
  tri_angle: {
    id: 'tri_angle',
    name: 'Tri-Angle',
    description: 'Agile thrust-propelled flanker using dual rear cannons for rapid acceleration.',
    tier: 1,
    unlockLevel: 15,
    parentIds: ['tank'],
    upgradesTo: ['fighter', 'booster', 'octo_tank'],
    bodyShape: 'circle',
    bodySize: 24,
    speedMultiplier: 1.1,
    healthMultiplier: 1.04,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1.1,
    fovMultiplier: 1.03,
    stealthFactor: 0,
    barrels: [
      b('front', { angleOffset: 0, length: 42, width: 18, delay: 0, damageMultiplier: 0.92, reloadTime: 0.38, recoil: 20 }),
      b('rl', { angleOffset: -150 * DEG, length: 36, width: 16, delay: 0.5, damageMultiplier: 0.45, reloadTime: 0.34, recoil: 58 }),
      b('rr', { angleOffset: 150 * DEG, length: 36, width: 16, delay: 0.5, damageMultiplier: 0.45, reloadTime: 0.34, recoil: 58 }),
    ],
  },

  // 30. BATTLESHIP (Tier 3 - Lv 45)
  battleship: {
    id: 'battleship',
    name: 'Battleship',
    description: 'Four swarm bays launching controlled bursts of up to 8 homing micro-drones.',
    tier: 3,
    unlockLevel: 45,
    parentIds: ['overseer', 'director'],
    upgradesTo: [],
    bodyShape: 'circle',
    bodySize: 26,
    speedMultiplier: 1.02,
    healthMultiplier: 1.12,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    fovMultiplier: 1.28,
    stealthFactor: 0,
    barrels: [
      b('sw1', {
        angleOffset: 90 * DEG,
        offsetY: -8,
        length: 30,
        width: 14,
        shape: 'drone_spawner',
        projectileType: 'swarm',
        weaponBehavior: 'homing',
        delay: 0,
        damageMultiplier: 0.44,
        reloadTime: 0.42,
        bulletSpeed: 480,
        bulletSize: 7,
        bulletLifespan: 2.5,
        penetration: 9,
        maxDrones: 2,
        autoFire: true,
      }),
      b('sw2', {
        angleOffset: 90 * DEG,
        offsetY: 8,
        length: 30,
        width: 14,
        shape: 'drone_spawner',
        projectileType: 'swarm',
        weaponBehavior: 'homing',
        delay: 0.5,
        damageMultiplier: 0.44,
        reloadTime: 0.42,
        bulletSpeed: 480,
        bulletSize: 7,
        bulletLifespan: 2.5,
        penetration: 9,
        maxDrones: 2,
        autoFire: true,
      }),
      b('sw3', {
        angleOffset: -90 * DEG,
        offsetY: -8,
        length: 30,
        width: 14,
        shape: 'drone_spawner',
        projectileType: 'swarm',
        weaponBehavior: 'homing',
        delay: 0.25,
        damageMultiplier: 0.44,
        reloadTime: 0.42,
        bulletSpeed: 480,
        bulletSize: 7,
        bulletLifespan: 2.5,
        penetration: 9,
        maxDrones: 2,
        autoFire: true,
      }),
      b('sw4', {
        angleOffset: -90 * DEG,
        offsetY: 8,
        length: 30,
        width: 14,
        shape: 'drone_spawner',
        projectileType: 'swarm',
        weaponBehavior: 'homing',
        delay: 0.75,
        damageMultiplier: 0.44,
        reloadTime: 0.42,
        bulletSpeed: 480,
        bulletSize: 7,
        bulletLifespan: 2.5,
        penetration: 9,
        maxDrones: 2,
        autoFire: true,
      }),
    ],
  },

  // --- TEAM HEALER PROGRESSION TREE ---
  medic: {
    id: 'medic',
    name: 'Medic',
    description:
      'A basic support tank that fires green healing bullets to restore friendly teammates. Its projectiles can also deal very small amounts of damage to enemies and shapes.',
    tier: 1,
    unlockLevel: 1,
    parentIds: [],
    upgradesTo: ['field_surgeon', 'vitalizer'],
    bodyShape: 'circle',
    bodySize: 23,
    speedMultiplier: 1.0,
    healthMultiplier: 1.02,
    regenMultiplier: 1.15,
    bodyDamageMultiplier: 0.9,
    healingPowerMultiplier: 1.0,
    fovMultiplier: 1.08,
    stealthFactor: 0,
    color: '#22c55e',
    isHealer: true,
    barrels: [
      b('m1', {
        length: 44,
        width: 19,
        shape: 'rounded',
        color: '#86efac',
        damageMultiplier: 0.42,
        reloadTime: 0.46,
        bulletSpeed: 540,
        bulletSize: 10,
        bulletLifespan: 2.3,
        penetration: 10,
        recoil: 18,
        spread: 0.03,
        bulletColor: '#22c55e',
        isHealing: true,
      }),
    ],
  },
  field_surgeon: {
    id: 'field_surgeon',
    name: 'Field Surgeon',
    description:
      'An upgraded support tank equipped with two barrels, allowing it to fire two healing bullets simultaneously with improved healing power.',
    tier: 2,
    unlockLevel: 15,
    parentIds: ['medic'],
    upgradesTo: ['combat_medic'],
    bodyShape: 'circle',
    bodySize: 24,
    speedMultiplier: 0.98,
    healthMultiplier: 1.08,
    regenMultiplier: 1.2,
    bodyDamageMultiplier: 0.9,
    healingPowerMultiplier: 1.32,
    fovMultiplier: 1.12,
    stealthFactor: 0,
    color: '#16a34a',
    isHealer: true,
    barrels: [
      b('fs1', {
        offsetY: -10,
        length: 46,
        width: 16,
        shape: 'rounded',
        color: '#86efac',
        delay: 0,
        damageMultiplier: 0.46,
        reloadTime: 0.48,
        bulletSpeed: 570,
        bulletSize: 9.5,
        bulletLifespan: 2.3,
        penetration: 11,
        recoil: 16,
        spread: 0.025,
        bulletColor: '#22c55e',
        isHealing: true,
      }),
      b('fs2', {
        offsetY: 10,
        length: 46,
        width: 16,
        shape: 'rounded',
        color: '#86efac',
        delay: 0,
        damageMultiplier: 0.46,
        reloadTime: 0.48,
        bulletSpeed: 570,
        bulletSize: 9.5,
        bulletLifespan: 2.3,
        penetration: 11,
        recoil: 16,
        spread: 0.025,
        bulletColor: '#22c55e',
        isHealing: true,
      }),
    ],
  },
  combat_medic: {
    id: 'combat_medic',
    name: 'Combat Medic',
    description:
      'The ultimate evolution of the Field Surgeon. Its enhanced dual barrels now fire twice per attack, dramatically improving its healing output and offensive capabilities.',
    tier: 3,
    unlockLevel: 30,
    parentIds: ['field_surgeon'],
    upgradesTo: [],
    bodyShape: 'hexagon',
    bodySize: 25,
    speedMultiplier: 1.02,
    healthMultiplier: 1.18,
    regenMultiplier: 1.28,
    bodyDamageMultiplier: 0.95,
    healingPowerMultiplier: 1.68,
    fovMultiplier: 1.18,
    stealthFactor: 0,
    color: '#15803d',
    isHealer: true,
    barrels: [
      b('cm1', {
        offsetY: -11,
        length: 50,
        width: 17,
        shape: 'twin_rail',
        color: '#86efac',
        delay: 0,
        burstCount: 2,
        damageMultiplier: 0.62,
        reloadTime: 0.52,
        bulletSpeed: 620,
        bulletSize: 10,
        bulletLifespan: 2.5,
        penetration: 14,
        recoil: 18,
        spread: 0.03,
        bulletColor: '#22c55e',
        isHealing: true,
      }),
      b('cm2', {
        offsetY: 11,
        length: 50,
        width: 17,
        shape: 'twin_rail',
        color: '#86efac',
        delay: 0,
        burstCount: 2,
        damageMultiplier: 0.62,
        reloadTime: 0.52,
        bulletSpeed: 620,
        bulletSize: 10,
        bulletLifespan: 2.5,
        penetration: 14,
        recoil: 18,
        spread: 0.03,
        bulletColor: '#22c55e',
        isHealing: true,
      }),
    ],
  },
  vitalizer: {
    id: 'vitalizer',
    name: 'Vitalizer',
    description:
      'A specialized support tank that generates a green healing field around itself, continuously restoring nearby teammates while damaging nearby shapes.',
    tier: 2,
    unlockLevel: 15,
    parentIds: ['medic'],
    upgradesTo: ['lifeweaver'],
    bodyShape: 'pentagon',
    bodySize: 25,
    speedMultiplier: 0.98,
    healthMultiplier: 1.14,
    regenMultiplier: 1.25,
    bodyDamageMultiplier: 0.95,
    healingPowerMultiplier: 1.35,
    fovMultiplier: 1.16,
    stealthFactor: 0,
    color: '#10b981',
    isHealer: true,
    auraConfig: {
      radius: 175,
      healPerSec: 12,
      shapeDamagePerSec: 16,
      color: '#22c55e',
    },
    barrels: [
      b('v1', {
        length: 36,
        width: 17,
        shape: 'flared',
        color: '#6ee7b7',
        damageMultiplier: 0.35,
        reloadTime: 0.56,
        bulletSpeed: 490,
        bulletSize: 9,
        bulletLifespan: 1.9,
        penetration: 8,
        recoil: 12,
        bulletColor: '#22c55e',
        isHealing: true,
      }),
    ],
  },
  lifeweaver: {
    id: 'lifeweaver',
    name: 'Lifeweaver',
    description:
      'The ultimate aura-based healer. Generates a significantly larger and stronger healing field, restoring teammates while damaging nearby shapes.',
    tier: 3,
    unlockLevel: 30,
    parentIds: ['vitalizer'],
    upgradesTo: [],
    bodyShape: 'star',
    bodySize: 27,
    speedMultiplier: 1.0,
    healthMultiplier: 1.28,
    regenMultiplier: 1.38,
    bodyDamageMultiplier: 1.0,
    healingPowerMultiplier: 2.05,
    fovMultiplier: 1.26,
    stealthFactor: 0,
    color: '#059669',
    isHealer: true,
    auraConfig: {
      radius: 280,
      healPerSec: 22,
      shapeDamagePerSec: 34,
      color: '#22c55e',
    },
    barrels: [
      b('lw1', {
        angleOffset: 0,
        length: 38,
        width: 18,
        shape: 'flared',
        color: '#6ee7b7',
        damageMultiplier: 0.38,
        reloadTime: 0.52,
        bulletSpeed: 520,
        bulletSize: 10,
        bulletLifespan: 2.1,
        penetration: 10,
        recoil: 10,
        bulletColor: '#22c55e',
        isHealing: true,
      }),
      b('lw2', {
        angleOffset: Math.PI,
        length: 38,
        width: 18,
        shape: 'flared',
        color: '#6ee7b7',
        delay: 0.5,
        damageMultiplier: 0.38,
        reloadTime: 0.52,
        bulletSpeed: 520,
        bulletSize: 10,
        bulletLifespan: 2.1,
        penetration: 10,
        recoil: 10,
        bulletColor: '#22c55e',
        isHealing: true,
      }),
    ],
  },
};

export const ALL_TANK_LIST: TankClassConfig[] = Object.values(TANK_CLASSES);

export function getStartingTankOptions(customTanks: TankClassConfig[] = []): TankClassConfig[] {
  const map = resolveLookupMap(customTanks);
  const stockBranchIds = Array.from(
    new Set([
      ...TANK_CLASSES.tank.upgradesTo,
      ...ALL_TANK_LIST.filter(
        (t) => !t.isCustom && t.tier === 1 && (t.parentIds.includes('tank') || t.parentIds.length === 0),
      ).map((t) => t.id),
    ]),
  );
  const resolvedStock = stockBranchIds
    .map((id) => map[id])
    .filter((t): t is TankClassConfig => Boolean(t));
  const customStarters = customTanks.filter((t) => t.isStarter);
  const result: TankClassConfig[] = [...resolvedStock];
  for (const cs of customStarters) {
    if (!result.some((r) => r.id === cs.id)) {
      result.push(cs);
    }
  }
  return result;
}

function resolveLookupMap(customTanks: TankClassConfig[] = []): Record<string, TankClassConfig> {
  const map: Record<string, TankClassConfig> = {};
  for (const [id, cls] of Object.entries(TANK_CLASSES)) {
    map[id] = {
      ...cls,
      parentIds: [...cls.parentIds],
      upgradesTo: [...cls.upgradesTo],
    };
  }
  for (const c of customTanks) {
    map[c.id] = {
      ...c,
      parentIds: [...c.parentIds],
      upgradesTo: [...c.upgradesTo],
    };
  }
  for (const c of customTanks) {
    if (c.replacesStockId && TANK_CLASSES[c.replacesStockId]) {
      const base = TANK_CLASSES[c.replacesStockId];
      map[c.replacesStockId] = {
        ...c,
        id: c.replacesStockId,
        parentIds: Array.from(new Set([...base.parentIds, ...c.parentIds])),
        upgradesTo: Array.from(new Set([...base.upgradesTo, ...c.upgradesTo])),
      };
    }
  }
  for (const c of customTanks) {
    for (const pid of c.parentIds) {
      if (map[pid] && !map[pid].upgradesTo.includes(c.id) && c.replacesStockId !== pid) {
        map[pid].upgradesTo.push(c.id);
      }
    }
  }
  return map;
}

/**
 * Returns every tank class ID reachable from a starting tank root (including itself).
 */
export function getTreeClassIdsFromRoot(rootId: string, customTanks: TankClassConfig[] = []): Set<string> {
  const map = resolveLookupMap(customTanks);
  const visited = new Set<string>();
  const start = map[rootId];
  if (!start) return visited;
  const stack: string[] = [rootId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const cls = map[id];
    if (!cls) continue;
    for (const next of cls.upgradesTo) {
      if (!visited.has(next)) stack.push(next);
    }
  }
  return visited;
}

export function getEvolutionPreviewList(rootId: string, customTanks: TankClassConfig[] = []): TankClassConfig[] {
  const map = resolveLookupMap(customTanks);
  const ids = getTreeClassIdsFromRoot(rootId, customTanks);
  return Array.from(ids)
    .filter((id) => id !== rootId)
    .map((id) => map[id])
    .filter(Boolean);
}

export function isClassInStartingTree(
  rootId: string | undefined,
  classId: string,
  customTanks: TankClassConfig[] = [],
): boolean {
  if (!rootId) return true;
  if (rootId === 'tank') {
    const map = resolveLookupMap(customTanks);
    return Boolean(map[classId]);
  }
  return getTreeClassIdsFromRoot(rootId, customTanks).has(classId);
}

export function getTankClass(
  classId: string,
  customTanks: TankClassConfig[] = [],
  customConfig?: TankClassConfig,
): TankClassConfig {
  if (customConfig && customConfig.id === classId) {
    return customConfig;
  }
  const foundCustom = customTanks.find((t) => t.id === classId);
  if (foundCustom) return foundCustom;
  const stockReplacement = customTanks.find((t) => t.replacesStockId === classId);
  if (stockReplacement) return { ...stockReplacement, id: classId };
  return TANK_CLASSES[classId] ?? TANK_CLASSES.tank;
}

const VALID_BODY_SHAPES: BodyShape[] = ['circle', 'square', 'triangle', 'pentagon', 'hexagon', 'star'];
const VALID_DECOR_SHAPES: DecorativeShape[] = [
  'circle',
  'rect',
  'square',
  'triangle',
  'pentagon',
  'hexagon',
  'star',
  'diamond',
  'ring',
  'cross',
];
const VALID_BARREL_SHAPES: BarrelConfig['shape'][] = [
  'rect',
  'trapezoid',
  'flared',
  'auto_turret',
  'drone_spawner',
  'twin_rail',
  'rounded',
  'gatling',
];
const VALID_BULLET_SHAPES: NonNullable<BarrelConfig['bulletShape']>[] = [
  'circle',
  'square',
  'triangle',
  'pentagon',
  'star',
  'diamond',
];
const VALID_PROJECTILES: BarrelConfig['projectileType'][] = ['bullet', 'rocket', 'drone', 'trap', 'minion', 'swarm', 'missile'];
const VALID_BEHAVIORS: BarrelConfig['weaponBehavior'][] = ['standard', 'homing', 'split', 'boomer', 'thruster', 'stealth_shot'];

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

export function validateAndSanitizeTankConfig(input: unknown): {
  valid: boolean;
  error?: string;
  config?: TankClassConfig;
} {
  if (!input || typeof input !== 'object') {
    return { valid: false, error: 'Tank configuration must be a JSON object.' };
  }
  const raw = input as Record<string, unknown>;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 32) : '';
  if (!name) {
    return { valid: false, error: 'Tank name is required.' };
  }

  if (!Array.isArray(raw.barrels) || raw.barrels.length === 0) {
    return { valid: false, error: 'Tank must have at least 1 barrel.' };
  }
  if (raw.barrels.length > 24) {
    return { valid: false, error: 'Tank cannot exceed 24 barrels.' };
  }

  const barrels: BarrelConfig[] = raw.barrels.map((item, idx) => {
    const rb = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      id: typeof rb.id === 'string' && rb.id.trim() ? rb.id.slice(0, 24) : `b_${idx}`,
      angleOffset: clampNum(rb.angleOffset, -Math.PI * 2, Math.PI * 2, 0),
      offsetX: clampNum(rb.offsetX, -40, 60, 0),
      offsetY: clampNum(rb.offsetY, -50, 50, 0),
      length: clampNum(rb.length, 10, 95, 42),
      width: clampNum(rb.width, 4, 56, 18),
      shape: VALID_BARREL_SHAPES.includes(rb.shape as BarrelConfig['shape'])
        ? (rb.shape as BarrelConfig['shape'])
        : 'rect',
      color: typeof rb.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(rb.color) ? rb.color : undefined,
      delay: clampNum(rb.delay, 0, 1, 0),
      projectileType: VALID_PROJECTILES.includes(rb.projectileType as BarrelConfig['projectileType'])
        ? (rb.projectileType as BarrelConfig['projectileType'])
        : 'bullet',
      weaponBehavior: VALID_BEHAVIORS.includes(rb.weaponBehavior as BarrelConfig['weaponBehavior'])
        ? (rb.weaponBehavior as BarrelConfig['weaponBehavior'])
        : 'standard',
      damageMultiplier: clampNum(rb.damageMultiplier, 0, 6, 1),
      reloadTime: clampNum(rb.reloadTime, 0.08, 5, 0.42),
      bulletSpeed: clampNum(rb.bulletSpeed, 80, 1400, 540),
      bulletSize: clampNum(rb.bulletSize, 3, 40, 9),
      bulletLifespan: clampNum(rb.bulletLifespan, 0.3, 45, 2.2),
      penetration: clampNum(rb.penetration, 1, 100, 12),
      recoil: clampNum(rb.recoil, 0, 350, 30),
      spread: clampNum(rb.spread, 0, 1.5, 0.04),
      burstCount: Math.round(clampNum(rb.burstCount, 1, 6, 1)),
      projectileCount: Math.round(clampNum(rb.projectileCount, 1, 8, 1)),
      autoFire: Boolean(rb.autoFire),
      isAutoTurret: Boolean(rb.isAutoTurret),
      maxDrones: Math.round(clampNum(rb.maxDrones, 1, 20, 6)),
      bulletShape: VALID_BULLET_SHAPES.includes(rb.bulletShape as NonNullable<BarrelConfig['bulletShape']>)
        ? (rb.bulletShape as BarrelConfig['bulletShape'])
        : undefined,
      bulletColor:
        typeof rb.bulletColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(rb.bulletColor)
          ? rb.bulletColor
          : undefined,
      bulletTrail: typeof rb.bulletTrail === 'boolean' ? rb.bulletTrail : undefined,
      bulletKnockback:
        typeof rb.bulletKnockback === 'number' ? clampNum(rb.bulletKnockback, 0, 3, 1) : undefined,
      bulletSpin:
        typeof rb.bulletSpin === 'number' ? clampNum(rb.bulletSpin, -12, 12, 0) : undefined,
      isHealing: typeof rb.isHealing === 'boolean' ? rb.isHealing : undefined,
      label: typeof rb.label === 'string' && rb.label.trim() ? rb.label.trim().slice(0, 32) : undefined,
      groupId: typeof rb.groupId === 'string' && rb.groupId.trim() ? rb.groupId.trim().slice(0, 32) : undefined,
      locked: typeof rb.locked === 'boolean' ? rb.locked : undefined,
      visible: typeof rb.visible === 'boolean' ? rb.visible : undefined,
    };
  });

  const bodyShape = VALID_BODY_SHAPES.includes(raw.bodyShape as BodyShape)
    ? (raw.bodyShape as BodyShape)
    : 'circle';

  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim().slice(0, 48)
      : `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const VALID_ABILITY_TYPES = ['healing_aura', 'explosion', 'poison', 'homing'] as const;
  const VALID_ACTIVATIONS = ['active', 'passive', 'on_hit', 'on_death', 'interval'] as const;

  const abilities = Array.isArray(raw.abilities)
    ? raw.abilities.slice(0, 8).map((ab, idx) => {
        const ra = (ab && typeof ab === 'object' ? ab : {}) as Record<string, unknown>;
        const abType = VALID_ABILITY_TYPES.includes(ra.type as (typeof VALID_ABILITY_TYPES)[number])
          ? (ra.type as (typeof VALID_ABILITY_TYPES)[number])
          : 'explosion';
        const activation = VALID_ACTIVATIONS.includes(ra.activation as (typeof VALID_ACTIVATIONS)[number])
          ? (ra.activation as (typeof VALID_ACTIVATIONS)[number])
          : abType === 'healing_aura'
          ? 'passive'
          : abType === 'poison' || abType === 'homing'
          ? 'on_hit'
          : 'active';
        return {
          id: typeof ra.id === 'string' && ra.id.trim() ? ra.id.slice(0, 24) : `ab_${idx}_${abType}`,
          type: abType,
          enabled: typeof ra.enabled === 'boolean' ? ra.enabled : true,
          activation,
          cooldown: clampNum(ra.cooldown, 0.5, 30, abType === 'explosion' ? 5 : 4),
          duration: clampNum(ra.duration, 0.2, 12, abType === 'poison' ? 3 : 1),
          radius: clampNum(ra.radius, 40, 480, abType === 'healing_aura' ? 190 : abType === 'explosion' ? 160 : 320),
          strength: clampNum(ra.strength, 1, 200, abType === 'explosion' ? 60 : abType === 'healing_aura' ? 18 : abType === 'poison' ? 14 : 6),
          color: typeof ra.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(ra.color) ? ra.color : undefined,
        };
      })
    : undefined;

  const decorativeParts: DecorativePart[] | undefined = Array.isArray(raw.decorativeParts)
    ? raw.decorativeParts.slice(0, 48).map((dp, idx) => {
        const rd = (dp && typeof dp === 'object' ? dp : {}) as Record<string, unknown>;
        const shape = VALID_DECOR_SHAPES.includes(rd.shape as DecorativeShape)
          ? (rd.shape as DecorativeShape)
          : 'circle';
        return {
          id: typeof rd.id === 'string' && rd.id.trim() ? rd.id.trim().slice(0, 32) : `dec_${idx}`,
          name: typeof rd.name === 'string' && rd.name.trim() ? rd.name.trim().slice(0, 32) : `Part ${idx + 1}`,
          groupId: typeof rd.groupId === 'string' && rd.groupId.trim() ? rd.groupId.trim().slice(0, 32) : undefined,
          shape,
          offsetX: clampNum(rd.offsetX, -120, 120, 0),
          offsetY: clampNum(rd.offsetY, -120, 120, 0),
          width: clampNum(rd.width, 4, 140, 18),
          height: clampNum(rd.height, 4, 140, 18),
          rotation: clampNum(rd.rotation, -Math.PI * 2, Math.PI * 2, 0),
          color: typeof rd.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(rd.color) ? rd.color : undefined,
          strokeColor: typeof rd.strokeColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(rd.strokeColor) ? rd.strokeColor : undefined,
          strokeWidth: typeof rd.strokeWidth === 'number' ? clampNum(rd.strokeWidth, 0, 10, 2) : 2,
          opacity: typeof rd.opacity === 'number' ? clampNum(rd.opacity, 0.05, 1, 1) : 1,
          zIndex: Math.round(clampNum(rd.zIndex, -100, 100, 1)),
          locked: typeof rd.locked === 'boolean' ? rd.locked : false,
          visible: typeof rd.visible === 'boolean' ? rd.visible : true,
        };
      })
    : undefined;

  const layerGroups: LayerGroup[] | undefined = Array.isArray(raw.layerGroups)
    ? raw.layerGroups.slice(0, 16).map((lg, idx) => {
        const rg = (lg && typeof lg === 'object' ? lg : {}) as Record<string, unknown>;
        return {
          id: typeof rg.id === 'string' && rg.id.trim() ? rg.id.trim().slice(0, 32) : `grp_${idx}`,
          name: typeof rg.name === 'string' && rg.name.trim() ? rg.name.trim().slice(0, 32) : `Group ${idx + 1}`,
          collapsed: Boolean(rg.collapsed),
          visible: rg.visible !== false,
          order: typeof rg.order === 'number' && Number.isFinite(rg.order) ? Math.round(rg.order) : idx,
        };
      })
    : undefined;

  const rawTier = typeof raw.tier === 'number' && Number.isFinite(raw.tier) ? Math.round(clampNum(raw.tier, 0, 12, 3)) : 3;
  const rawUnlock = typeof raw.unlockLevel === 'number' && Number.isFinite(raw.unlockLevel)
    ? Math.round(clampNum(raw.unlockLevel, 1, 500, 1))
    : 1;
  const parentIds = Array.isArray(raw.parentIds)
    ? Array.from(new Set(raw.parentIds.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).map((s) => s.trim().slice(0, 48))))
    : [];
  const upgradesTo = Array.isArray(raw.upgradesTo)
    ? Array.from(new Set(raw.upgradesTo.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).map((s) => s.trim().slice(0, 48))))
    : [];

  const config: TankClassConfig = {
    id,
    name,
    description:
      typeof raw.description === 'string'
        ? raw.description.trim().slice(0, 140)
        : 'Custom engineered tank blueprint.',
    tier: rawTier,
    unlockLevel: rawUnlock,
    parentIds,
    upgradesTo,
    bodyShape,
    bodySize: clampNum(raw.bodySize, 14, 42, 24),
    speedMultiplier: clampNum(raw.speedMultiplier, 0.5, 2.0, 1),
    healthMultiplier: clampNum(raw.healthMultiplier, 0.5, 3.0, 1),
    regenMultiplier: clampNum(raw.regenMultiplier, 0.2, 3.5, 1),
    bodyDamageMultiplier: clampNum(raw.bodyDamageMultiplier, 0.5, 3.0, 1),
    reloadMultiplier: clampNum(raw.reloadMultiplier, 0.4, 2.5, 1),
    bulletDamageMultiplier: clampNum(raw.bulletDamageMultiplier, 0.3, 3.0, 1),
    bulletSpeedMultiplier: clampNum(raw.bulletSpeedMultiplier, 0.4, 2.5, 1),
    bulletPenetrationMultiplier: clampNum(raw.bulletPenetrationMultiplier, 0.4, 3.0, 1),
    bulletSizeMultiplier: clampNum(raw.bulletSizeMultiplier, 0.5, 2.5, 1),
    droneCountBonus: Math.round(clampNum(raw.droneCountBonus, 0, 12, 0)),
    droneSpeedMultiplier: clampNum(raw.droneSpeedMultiplier, 0.5, 2.5, 1),
    healingPowerMultiplier: clampNum(raw.healingPowerMultiplier, 0.2, 3.5, 1),
    fovMultiplier: clampNum(raw.fovMultiplier, 0.8, 1.6, 1.05),
    stealthFactor: clampNum(raw.stealthFactor, 0, 0.95, 0),
    color: typeof raw.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.color) ? raw.color : undefined,
    barrels,
    abilities,
    isHealer: typeof raw.isHealer === 'boolean' ? raw.isHealer : undefined,
    isCustom: true,
    isStarter: typeof raw.isStarter === 'boolean' ? raw.isStarter : undefined,
    replacesStockId: typeof raw.replacesStockId === 'string' && raw.replacesStockId.trim() ? raw.replacesStockId.trim().slice(0, 48) : undefined,
    packId: typeof raw.packId === 'string' && raw.packId.trim() ? raw.packId.trim().slice(0, 48) : undefined,
    bodyLabel: typeof raw.bodyLabel === 'string' && raw.bodyLabel.trim() ? raw.bodyLabel.trim().slice(0, 32) : undefined,
    bodyLocked: typeof raw.bodyLocked === 'boolean' ? raw.bodyLocked : undefined,
    bodyVisible: typeof raw.bodyVisible === 'boolean' ? raw.bodyVisible : undefined,
    decorativeParts,
    textDecorations: Array.isArray(raw.textDecorations)
      ? raw.textDecorations
          .slice(0, 32)
          .filter((td): td is Record<string, unknown> => Boolean(td && typeof td === 'object'))
          .map((td, idx): TankTextDecoration => ({
            id: typeof td.id === 'string' && td.id.trim() ? td.id.trim().slice(0, 48) : `txt_${idx}`,
            char: typeof td.char === 'string' ? Array.from(td.char.trim())[0] || 'A' : 'A',
            color: typeof td.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(td.color) ? td.color : '#ffffff',
            x: clampNum(td.x, -120, 120, 0),
            y: clampNum(td.y, -120, 120, 0),
            size: clampNum(td.size, 8, 72, 18),
            rotation: clampNum(td.rotation, -Math.PI * 2, Math.PI * 2, 0),
            visible: td.visible !== false,
          }))
      : undefined,
    enabledUpgrades: Array.isArray(raw.enabledUpgrades)
      ? (() => {
          const validKeys = new Set<StatKey>([
            'healthRegen',
            'maxHealth',
            'bodyDamage',
            'bulletSpeed',
            'bulletPenetration',
            'bulletDamage',
            'reload',
            'movementSpeed',
            'healingPower',
          ]);
          const list = Array.from(
            new Set(raw.enabledUpgrades.filter((k): k is StatKey => typeof k === 'string' && validKeys.has(k as StatKey))),
          );
          return list.length > 0 ? list : undefined;
        })()
      : undefined,
    statCapOverride:
      typeof raw.statCapOverride === 'number' && Number.isFinite(raw.statCapOverride)
        ? Math.max(1, Math.min(15, Math.round(raw.statCapOverride)))
        : undefined,
    statCaps:
      raw.statCaps && typeof raw.statCaps === 'object'
        ? (() => {
            const validKeys: StatKey[] = [
              'healthRegen',
              'maxHealth',
              'bodyDamage',
              'bulletSpeed',
              'bulletPenetration',
              'bulletDamage',
              'reload',
              'movementSpeed',
              'healingPower',
            ];
            const out: Partial<Record<StatKey, number>> = {};
            const src = raw.statCaps as Record<string, unknown>;
            for (const k of validKeys) {
              const v = src[k];
              if (typeof v === 'number' && Number.isFinite(v)) {
                out[k] = Math.max(1, Math.min(15, Math.round(v)));
              }
            }
            return Object.keys(out).length > 0 ? out : undefined;
          })()
        : undefined,
    layerGroups,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
  };

  return { valid: true, config };
}
