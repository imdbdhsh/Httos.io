import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bomb,
  Bot,
  CircleDot,
  Cpu,
  Crosshair,
  Droplets,
  EyeOff,
  Flame,
  Heart,
  Hexagon,
  Magnet,
  Orbit,
  RotateCcw,
  Search,
  Shield,
  Skull,
  Snowflake,
  Sparkles,
  Split,
  Sprout,
  Timer,
  Users,
  Waypoints,
  Zap,
} from 'lucide-react';
import { DEFAULT_POWERS } from '../game/constants.ts';
import {
  PASSIVE_EFFECT_CATALOG,
  countEnabledPassiveEffects,
  getIncompatibleEnabledEffect,
  type PassiveEffectKey,
  type PassiveEffectMeta,
} from '../game/passiveEffects.ts';
import type { TankClassConfig, TankPowersConfig } from '../types/game.ts';

interface TankPowersSectionProps {
  tank?: TankClassConfig;
  powersOverride?: TankPowersConfig;
  inheritedPowers?: TankPowersConfig;
  bulletOnly?: boolean;
  helperText?: string;
  compact?: boolean;
  onChange: (powers: TankPowersConfig) => void;
}

type CategoryFilter = 'all' | 'projectile' | 'support' | 'core';

const isBulletPowerMeta = (meta: PassiveEffectMeta): boolean =>
  meta.category === 'projectile' ||
  meta.key === 'explodingBullets' ||
  meta.key === 'poisonBullets' ||
  meta.key === 'healingBullets';

const EFFECT_ICONS: Record<PassiveEffectKey, React.FC<{ className?: string }>> = {
  // Core (4)
  explodingBullets: Bomb,
  poisonBullets: Skull,
  stealth: EyeOff,
  healingBullets: Heart,
  // Projectile (10)
  freezingBullets: Snowflake,
  chainLightning: Zap,
  splittingBullets: Split,
  ricochetBullets: Waypoints,
  vampireBullets: Droplets,
  gravityBullets: Magnet,
  glitchBullets: Cpu,
  clusterBullets: Sparkles,
  delayedDetonation: Timer,
  boomerangBullets: RotateCcw,
  // Support (10)
  damageAura: Flame,
  droneHealingAura: Sprout,
  shieldGenerator: Shield,
  deathExplosion: Bomb,
  teleportation: CircleDot,
  decoyGenerator: Users,
  repairDrones: Bot,
  mineLayer: Hexagon,
  orbitingShards: Orbit,
  projectileInterceptors: Crosshair,
};

const PowerSlider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix?: string;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, step, suffix = '', onChange }) => (
  <div>
    <div className="flex justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
      <span>{label}</span>
      <span className="font-mono text-sky-600 dark:text-sky-300">
        {Number.isInteger(step) ? value : value.toFixed(step < 0.1 ? 2 : 1)}
        {suffix}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-sky-500"
    />
  </div>
);

export const TankPowersSection: React.FC<TankPowersSectionProps> = ({
  tank,
  powersOverride,
  inheritedPowers,
  bulletOnly = false,
  helperText,
  compact = false,
  onChange,
}) => {
  const powers = powersOverride ?? tank?.powers ?? {};
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [query, setQuery] = useState('');

  const availableCatalog = useMemo(
    () => (bulletOnly ? PASSIVE_EFFECT_CATALOG.filter(isBulletPowerMeta) : PASSIVE_EFFECT_CATALOG),
    [bulletOnly],
  );

  const effectivePowers = useMemo(
    () => (inheritedPowers ? { ...inheritedPowers, ...powers } : powers),
    [inheritedPowers, powers],
  );

  const activeCount = useMemo(() => {
    if (!bulletOnly) return countEnabledPassiveEffects(effectivePowers);
    return availableCatalog.reduce((sum, item) => sum + (effectivePowers[item.key]?.enabled ? 1 : 0), 0);
  }, [availableCatalog, bulletOnly, effectivePowers]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return availableCatalog.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return item.name.toLowerCase().includes(q) || item.description.toLowerCase().includes(q);
    });
  }, [availableCatalog, category, query]);

  const getMerged = <K extends PassiveEffectKey>(key: K): NonNullable<TankPowersConfig[K]> => {
    const def = DEFAULT_POWERS[key];
    const inh = inheritedPowers?.[key];
    const cur = powers[key];
    return { ...(def as object), ...(inh as object), ...(cur as object) } as NonNullable<TankPowersConfig[K]>;
  };

  const patchPower = <K extends PassiveEffectKey>(
    key: K,
    patch: Partial<NonNullable<TankPowersConfig[K]>>,
  ) => {
    const next: TankPowersConfig = {
      ...powers,
      [key]: { ...(getMerged(key) as object), ...(patch as object) },
    };
    onChange(next);
  };

  const clearOverride = (key: PassiveEffectKey) => {
    const next: TankPowersConfig = { ...powers };
    delete next[key];
    onChange(next);
  };

  const togglePower = (meta: PassiveEffectMeta, checked: boolean) => {
    if (checked && meta.incompatibleWith?.length) {
      const next: TankPowersConfig = {
        ...powers,
        [meta.key]: { ...(getMerged(meta.key) as object), enabled: true },
      };
      // Automatically turn off conflicting incompatible effect when enabling
      for (const otherKey of meta.incompatibleWith) {
        if (effectivePowers[otherKey]?.enabled) {
          next[otherKey] = { ...(getMerged(otherKey) as object), enabled: false } as never;
        }
      }
      onChange(next);
      return;
    }
    patchPower(meta.key, { enabled: checked } as never);
  };

  const renderControls = (key: PassiveEffectKey) => {
    switch (key) {
      case 'explodingBullets': {
        const v = getMerged('explodingBullets');
        return (
          <>
            <PowerSlider label="Blast Radius" value={v.radius} min={40} max={420} step={10} suffix="px" onChange={(n) => patchPower('explodingBullets', { radius: n })} />
            <PowerSlider label="Blast Damage" value={v.damage} min={5} max={250} step={5} onChange={(n) => patchPower('explodingBullets', { damage: n })} />
            <label className="block">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Trigger On</span>
              <select
                value={v.triggerOn}
                onChange={(e) => patchPower('explodingBullets', { triggerOn: e.target.value as 'hit' | 'expire' | 'both' })}
                className="mt-0.5 w-full min-h-[34px] px-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value="hit">On Hit</option>
                <option value="expire">When Bullet Expires</option>
                <option value="both">Hit &amp; Expire</option>
              </select>
            </label>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Blast Color</span>
              <input type="color" aria-label="Exploding Bullets Blast Color" value={v.color} onChange={(e) => patchPower('explodingBullets', { color: e.target.value })} className="w-10 h-7 rounded border border-slate-300 dark:border-slate-700 cursor-pointer" />
            </div>
            <label className="flex items-center gap-2 cursor-pointer text-[11px]">
              <input type="checkbox" checked={Boolean(v.friendlyFire)} onChange={(e) => patchPower('explodingBullets', { friendlyFire: e.target.checked })} className="accent-blue-600" />
              <span>Damage Teammates (Friendly Fire)</span>
            </label>
          </>
        );
      }
      case 'poisonBullets': {
        const v = getMerged('poisonBullets');
        return (
          <>
            <PowerSlider label="Poison DPS" value={v.dps} min={1} max={150} step={1} onChange={(n) => patchPower('poisonBullets', { dps: n })} />
            <PowerSlider label="Duration" value={v.duration} min={0.5} max={15} step={0.5} suffix="s" onChange={(n) => patchPower('poisonBullets', { duration: n })} />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Poison Color</span>
              <input type="color" aria-label="Poison Bullets Color" value={v.color} onChange={(e) => patchPower('poisonBullets', { color: e.target.value })} className="w-10 h-7 rounded border border-slate-300 dark:border-slate-700 cursor-pointer" />
            </div>
            <label className="flex items-center gap-2 cursor-pointer text-[11px]">
              <input type="checkbox" checked={Boolean(v.stacks)} onChange={(e) => patchPower('poisonBullets', { stacks: e.target.checked })} className="accent-lime-600" />
              <span>Stack Damage (up to 3×)</span>
            </label>
          </>
        );
      }
      case 'stealth': {
        const v = getMerged('stealth');
        const pct = Math.round(v.transparency * 1000) / 10;
        return (
          <>
            <PowerSlider label="Still Time Needed" value={v.delay} min={0.1} max={8} step={0.1} suffix="s" onChange={(n) => patchPower('stealth', { delay: n })} />
            <PowerSlider label="Transparency" value={pct} min={5} max={99.5} step={0.5} suffix="%" onChange={(n) => patchPower('stealth', { transparency: Math.round(n * 2) / 200 })} />
            <PowerSlider label="Fade Speed" value={v.fadeSpeed} min={0.2} max={4} step={0.1} suffix="/s" onChange={(n) => patchPower('stealth', { fadeSpeed: n })} />
            <label className="flex items-center gap-2 cursor-pointer text-[11px] font-semibold">
              <input type="checkbox" checked={v.allowMoveWhileStealthed} onChange={(e) => patchPower('stealth', { allowMoveWhileStealthed: e.target.checked })} className="accent-indigo-600" />
              <span>Keep Stealth While Moving</span>
            </label>
            {v.allowMoveWhileStealthed && (
              <PowerSlider label="Move Stealth Duration" value={v.moveGraceDuration} min={0.5} max={12} step={0.5} suffix="s" onChange={(n) => patchPower('stealth', { moveGraceDuration: n })} />
            )}
            <label className="flex items-center gap-2 cursor-pointer text-[11px]">
              <input type="checkbox" checked={!v.breakOnFire} onChange={(e) => patchPower('stealth', { breakOnFire: !e.target.checked })} className="accent-indigo-600" />
              <span>Keep Stealth When Firing</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-[11px]">
              <input type="checkbox" checked={Boolean(v.ignoreBulletHits)} onChange={(e) => patchPower('stealth', { ignoreBulletHits: e.target.checked })} className="accent-indigo-600" />
              <span>Bullets Don&apos;t Break Stealth (On Hit)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-[11px]">
              <input type="checkbox" checked={Boolean(v.shareBulletVisibility)} onChange={(e) => patchPower('stealth', { shareBulletVisibility: e.target.checked })} className="accent-indigo-600" />
              <span>Share Visibility with Bullets</span>
            </label>
          </>
        );
      }
      case 'healingBullets': {
        const v = getMerged('healingBullets');
        return (
          <>
            <PowerSlider label="Heal per Hit" value={v.healAmount} min={2} max={120} step={1} suffix=" HP" onChange={(n) => patchPower('healingBullets', { healAmount: n })} />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Bullet Color</span>
              <input type="color" aria-label="Healing Bullets Color" value={v.color} onChange={(e) => patchPower('healingBullets', { color: e.target.value })} className="w-10 h-7 rounded border border-slate-300 dark:border-slate-700 cursor-pointer" />
            </div>
            <label className="flex items-center gap-2 cursor-pointer text-[11px]">
              <input type="checkbox" checked={v.scaleWithHealingPower} onChange={(e) => patchPower('healingBullets', { scaleWithHealingPower: e.target.checked })} className="accent-emerald-600" />
              <span>Scale with Healing Power</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-[11px]">
              <input type="checkbox" checked={Boolean(v.pierceAllies)} onChange={(e) => patchPower('healingBullets', { pierceAllies: e.target.checked })} className="accent-emerald-600" />
              <span>Pierce Multiple Allies</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-[11px]">
              <input type="checkbox" checked={v.canStillDamageEnemies !== false} onChange={(e) => patchPower('healingBullets', { canStillDamageEnemies: e.target.checked })} className="accent-emerald-600" />
              <span>Still Damage Enemies</span>
            </label>
          </>
        );
      }
      case 'freezingBullets': {
        const v = getMerged('freezingBullets');
        return (
          <>
            <PowerSlider label="Slow Amount" value={Math.round(v.slowAmount * 100)} min={15} max={70} step={5} suffix="%" onChange={(n) => patchPower('freezingBullets', { slowAmount: n / 100 })} />
            <PowerSlider label="Slow Duration" value={v.duration} min={0.5} max={6} step={0.25} suffix="s" onChange={(n) => patchPower('freezingBullets', { duration: n })} />
          </>
        );
      }
      case 'chainLightning': {
        const v = getMerged('chainLightning');
        return (
          <>
            <PowerSlider label="Arc Range" value={v.range} min={80} max={340} step={10} suffix="px" onChange={(n) => patchPower('chainLightning', { range: n })} />
            <PowerSlider label="Max Jumps" value={v.maxHops} min={1} max={6} step={1} onChange={(n) => patchPower('chainLightning', { maxHops: n })} />
            <PowerSlider label="Arc Damage" value={Math.round(v.damageRatio * 100)} min={20} max={100} step={5} suffix="%" onChange={(n) => patchPower('chainLightning', { damageRatio: n / 100 })} />
          </>
        );
      }
      case 'splittingBullets': {
        const v = getMerged('splittingBullets');
        return (
          <>
            <PowerSlider label="Split Count" value={v.count} min={2} max={5} step={1} onChange={(n) => patchPower('splittingBullets', { count: n })} />
            <PowerSlider label="Child Damage" value={Math.round(v.damageRatio * 100)} min={20} max={75} step={5} suffix="%" onChange={(n) => patchPower('splittingBullets', { damageRatio: n / 100 })} />
          </>
        );
      }
      case 'ricochetBullets': {
        const v = getMerged('ricochetBullets');
        return (
          <PowerSlider label="Max Bounces" value={v.bounces} min={1} max={6} step={1} onChange={(n) => patchPower('ricochetBullets', { bounces: n })} />
        );
      }
      case 'vampireBullets': {
        const v = getMerged('vampireBullets');
        return (
          <PowerSlider label="Life Steal" value={Math.round(v.healRatio * 100)} min={5} max={60} step={5} suffix="%" onChange={(n) => patchPower('vampireBullets', { healRatio: n / 100 })} />
        );
      }
      case 'gravityBullets': {
        const v = getMerged('gravityBullets');
        return (
          <>
            <PowerSlider label="Vortex Radius" value={v.radius} min={60} max={280} step={10} suffix="px" onChange={(n) => patchPower('gravityBullets', { radius: n })} />
            <PowerSlider label="Pull Strength" value={v.strength} min={80} max={520} step={20} onChange={(n) => patchPower('gravityBullets', { strength: n })} />
            <PowerSlider label="Duration" value={v.duration} min={0.4} max={4} step={0.2} suffix="s" onChange={(n) => patchPower('gravityBullets', { duration: n })} />
          </>
        );
      }
      case 'glitchBullets': {
        const v = getMerged('glitchBullets');
        return (
          <PowerSlider label="Disrupt Duration" value={v.duration} min={0.4} max={4} step={0.2} suffix="s" onChange={(n) => patchPower('glitchBullets', { duration: n })} />
        );
      }
      case 'clusterBullets': {
        const v = getMerged('clusterBullets');
        return (
          <>
            <PowerSlider label="Sub-Munitions" value={v.count} min={3} max={8} step={1} onChange={(n) => patchPower('clusterBullets', { count: n })} />
            <PowerSlider label="Sub Damage" value={Math.round(v.damageRatio * 100)} min={15} max={65} step={5} suffix="%" onChange={(n) => patchPower('clusterBullets', { damageRatio: n / 100 })} />
          </>
        );
      }
      case 'delayedDetonation': {
        const v = getMerged('delayedDetonation');
        return (
          <>
            <PowerSlider label="Fuse Delay" value={v.delay} min={0.4} max={3.5} step={0.1} suffix="s" onChange={(n) => patchPower('delayedDetonation', { delay: n })} />
            <PowerSlider label="Blast Radius" value={v.radius} min={45} max={260} step={10} suffix="px" onChange={(n) => patchPower('delayedDetonation', { radius: n })} />
            <PowerSlider label="Blast Damage" value={v.damage} min={10} max={220} step={5} onChange={(n) => patchPower('delayedDetonation', { damage: n })} />
          </>
        );
      }
      case 'boomerangBullets': {
        const v = getMerged('boomerangBullets');
        return (
          <PowerSlider label="Return Timing" value={Math.round(v.returnAt * 100)} min={20} max={70} step={5} suffix="% life" onChange={(n) => patchPower('boomerangBullets', { returnAt: n / 100 })} />
        );
      }
      case 'damageAura': {
        const v = getMerged('damageAura');
        return (
          <>
            <PowerSlider label="Aura Radius" value={v.radius} min={60} max={320} step={10} suffix="px" onChange={(n) => patchPower('damageAura', { radius: n })} />
            <PowerSlider label="Damage / Sec" value={v.dps} min={5} max={140} step={5} onChange={(n) => patchPower('damageAura', { dps: n })} />
          </>
        );
      }
      case 'droneHealingAura': {
        const v = getMerged('droneHealingAura');
        return (
          <>
            <PowerSlider label="Field Radius" value={v.radius} min={70} max={340} step={10} suffix="px" onChange={(n) => patchPower('droneHealingAura', { radius: n })} />
            <PowerSlider label="Drone Heal / Sec" value={v.healPerSec} min={5} max={150} step={5} onChange={(n) => patchPower('droneHealingAura', { healPerSec: n })} />
            <p className="text-[10px] text-emerald-600 dark:text-emerald-400">
              Heals friendly drones, swarms, and minions only.
            </p>
          </>
        );
      }
      case 'shieldGenerator': {
        const v = getMerged('shieldGenerator');
        return (
          <>
            <PowerSlider label="Aura Radius" value={v.radius} min={80} max={360} step={10} suffix="px" onChange={(n) => patchPower('shieldGenerator', { radius: n })} />
            <PowerSlider label="Shield HP" value={v.shieldAmount} min={20} max={260} step={10} onChange={(n) => patchPower('shieldGenerator', { shieldAmount: n })} />
            <PowerSlider label="Regen / Sec" value={v.regenPerSec} min={4} max={60} step={2} onChange={(n) => patchPower('shieldGenerator', { regenPerSec: n })} />
          </>
        );
      }
      case 'deathExplosion': {
        const v = getMerged('deathExplosion');
        return (
          <>
            <PowerSlider label="Shockwave Radius" value={v.radius} min={80} max={420} step={10} suffix="px" onChange={(n) => patchPower('deathExplosion', { radius: n })} />
            <PowerSlider label="Shockwave Damage" value={v.damage} min={20} max={320} step={10} onChange={(n) => patchPower('deathExplosion', { damage: n })} />
          </>
        );
      }
      case 'teleportation': {
        const v = getMerged('teleportation');
        return (
          <>
            <PowerSlider label="Cooldown" value={v.cooldown} min={2} max={16} step={0.5} suffix="s" onChange={(n) => patchPower('teleportation', { cooldown: n })} />
            <PowerSlider label="Blink Distance" value={v.distance} min={90} max={380} step={10} suffix="px" onChange={(n) => patchPower('teleportation', { distance: n })} />
          </>
        );
      }
      case 'decoyGenerator': {
        const v = getMerged('decoyGenerator');
        return (
          <>
            <PowerSlider label="Spawn Cooldown" value={v.cooldown} min={3} max={20} step={0.5} suffix="s" onChange={(n) => patchPower('decoyGenerator', { cooldown: n })} />
            <PowerSlider label="Decoy Duration" value={v.duration} min={2} max={12} step={0.5} suffix="s" onChange={(n) => patchPower('decoyGenerator', { duration: n })} />
            <PowerSlider label="Max Decoys" value={v.maxDecoys} min={1} max={3} step={1} onChange={(n) => patchPower('decoyGenerator', { maxDecoys: n })} />
          </>
        );
      }
      case 'repairDrones': {
        const v = getMerged('repairDrones');
        return (
          <>
            <PowerSlider label="Max Drones" value={v.maxDrones} min={1} max={4} step={1} onChange={(n) => patchPower('repairDrones', { maxDrones: n })} />
            <PowerSlider label="Heal / Sec" value={v.healPerSec} min={8} max={100} step={2} onChange={(n) => patchPower('repairDrones', { healPerSec: n })} />
            <PowerSlider label="Assist Range" value={v.range} min={160} max={520} step={20} suffix="px" onChange={(n) => patchPower('repairDrones', { range: n })} />
          </>
        );
      }
      case 'mineLayer': {
        const v = getMerged('mineLayer');
        return (
          <>
            <PowerSlider label="Drop Interval" value={v.interval} min={1.2} max={10} step={0.2} suffix="s" onChange={(n) => patchPower('mineLayer', { interval: n })} />
            <PowerSlider label="Max Mines" value={v.maxMines} min={2} max={10} step={1} onChange={(n) => patchPower('mineLayer', { maxMines: n })} />
            <PowerSlider label="Trigger Radius" value={v.triggerRadius} min={32} max={110} step={4} suffix="px" onChange={(n) => patchPower('mineLayer', { triggerRadius: n })} />
            <PowerSlider label="Blast Radius" value={v.explosionRadius} min={50} max={220} step={10} suffix="px" onChange={(n) => patchPower('mineLayer', { explosionRadius: n })} />
            <PowerSlider label="Mine Damage" value={v.damage} min={15} max={220} step={5} onChange={(n) => patchPower('mineLayer', { damage: n })} />
          </>
        );
      }
      case 'orbitingShards': {
        const v = getMerged('orbitingShards');
        return (
          <>
            <PowerSlider label="Shard Count" value={v.count} min={2} max={8} step={1} onChange={(n) => patchPower('orbitingShards', { count: n })} />
            <PowerSlider label="Orbit Radius" value={v.radius} min={42} max={140} step={4} suffix="px" onChange={(n) => patchPower('orbitingShards', { radius: n })} />
            <PowerSlider label="Contact Damage" value={v.damage} min={8} max={120} step={4} onChange={(n) => patchPower('orbitingShards', { damage: n })} />
          </>
        );
      }
      case 'projectileInterceptors': {
        const v = getMerged('projectileInterceptors');
        return (
          <>
            <PowerSlider label="Orb Count" value={v.count} min={1} max={6} step={1} onChange={(n) => patchPower('projectileInterceptors', { count: n })} />
            <PowerSlider label="Orbit Radius" value={v.radius} min={38} max={120} step={4} suffix="px" onChange={(n) => patchPower('projectileInterceptors', { radius: n })} />
            <PowerSlider label="Recharge Time" value={v.rechargeTime} min={0.8} max={8} step={0.2} suffix="s" onChange={(n) => patchPower('projectileInterceptors', { rechargeTime: n })} />
          </>
        );
      }
      default:
        return null;
    }
  };

  return (
    <div className="space-y-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {helperText ??
            (bulletOnly
              ? 'Bullet powers apply to this weapon without increasing bullet size.'
              : 'Combine compatible passive effects — turrets keep Default Tank stats & powers unless customized.')}
        </p>
        <span className="shrink-0 font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300">
          {activeCount} active
        </span>
      </div>

      {/* Category Filter Tabs */}
      <div className={`grid ${bulletOnly ? 'grid-cols-3' : 'grid-cols-4'} gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-lg`}>
        {(bulletOnly
          ? ([
              ['all', 'All (13)'],
              ['projectile', 'Shots (10)'],
              ['core', 'Core (3)'],
            ] as Array<[CategoryFilter, string]>)
          : ([
              ['all', 'All (24)'],
              ['projectile', 'Shots (10)'],
              ['support', 'Tank (10)'],
              ['core', 'Core (4)'],
            ] as Array<[CategoryFilter, string]>)
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setCategory(id)}
            className={`py-1.5 rounded-md text-[10px] font-bold transition-colors ${
              category === id
                ? 'bg-white dark:bg-slate-800 text-sky-600 dark:text-sky-300 shadow-sm'
                : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={bulletOnly ? 'Search bullet powers...' : 'Search passive effects...'}
          className="w-full min-h-[34px] pl-8 pr-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px]"
        />
      </div>

      {/* Effects List */}
      <div className={`space-y-2 ${compact ? 'max-h-[36vh]' : 'max-h-[52vh]'} overflow-y-auto pr-0.5`}>
        {filtered.map((meta) => {
          const Icon = EFFECT_ICONS[meta.key];
          const hasOverride = powers[meta.key] !== undefined;
          const inheritedEnabled = Boolean(inheritedPowers?.[meta.key]?.enabled);
          const enabled = Boolean(effectivePowers[meta.key]?.enabled);
          const conflict = !enabled ? getIncompatibleEnabledEffect(effectivePowers, meta.key) : null;

          return (
            <div
              key={meta.key}
              className={`rounded-xl border p-2.5 space-y-1.5 transition-colors ${
                enabled
                  ? 'border-sky-400/70 dark:border-sky-500/60 bg-sky-50/40 dark:bg-sky-950/25'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60'
              }`}
            >
              <label className="flex items-start justify-between gap-2 cursor-pointer">
                <span className="flex items-start gap-2 min-w-0">
                  <span
                    className="mt-0.5 shrink-0 w-6 h-6 rounded-md flex items-center justify-center border border-black/10 dark:border-white/10"
                    style={{ backgroundColor: `${meta.hex}22`, color: meta.hex }}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center flex-wrap gap-1 font-bold text-slate-800 dark:text-slate-100 leading-tight">
                      <span className="truncate">{meta.name}</span>
                      {meta.isNewV11 && (
                        <span className="text-[9px] uppercase font-bold px-1 py-px rounded bg-sky-500/15 text-sky-600 dark:text-sky-300">
                          1.1
                        </span>
                      )}
                      {inheritedPowers && hasOverride && (
                        <span className="text-[9px] uppercase font-bold px-1 py-px rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">
                          Override
                        </span>
                      )}
                      {inheritedPowers && !hasOverride && inheritedEnabled && (
                        <span className="text-[9px] uppercase font-bold px-1 py-px rounded bg-slate-500/15 text-slate-600 dark:text-slate-300">
                          Inherited
                        </span>
                      )}
                    </span>
                    <span className="block text-[10px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                      {meta.description}
                    </span>
                  </span>
                </span>
                <input
                  type="checkbox"
                  aria-label={`Enable ${meta.name}`}
                  checked={enabled}
                  onChange={(e) => togglePower(meta, e.target.checked)}
                  className="mt-1 shrink-0 accent-sky-600 w-4 h-4"
                />
              </label>

              {inheritedPowers && hasOverride && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => clearOverride(meta.key)}
                    className="text-[10px] font-semibold px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-400"
                  >
                    Reset to Inherited
                  </button>
                </div>
              )}

              {conflict && (
                <div className="flex items-center gap-1.5 text-[10px] text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-md px-2 py-1">
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  <span>Conflicts with {conflict.name} (enabling switches it off).</span>
                </div>
              )}

              {enabled && (
                <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  {renderControls(meta.key)}
                </div>
              )}
            </div>
          );
        })}

        {filtered.length === 0 && (
          <p className="text-center text-[11px] text-slate-400 py-4">No matching passive effects.</p>
        )}
      </div>
    </div>
  );
};
