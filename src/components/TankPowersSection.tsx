import React from 'react';
import { Bomb, EyeOff, Heart, Skull } from 'lucide-react';
import { DEFAULT_POWERS } from '../game/constants.ts';
import type { TankClassConfig, TankPowersConfig } from '../types/game.ts';

interface TankPowersSectionProps {
  tank: TankClassConfig;
  onChange: (powers: TankPowersConfig) => void;
}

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
        {Number.isInteger(step) ? value : value.toFixed(1)}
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

export const TankPowersSection: React.FC<TankPowersSectionProps> = ({ tank, onChange }) => {
  const powers = tank.powers ?? {};
  const explode = { ...DEFAULT_POWERS.explodingBullets, ...(powers.explodingBullets ?? {}) };
  const poison = { ...DEFAULT_POWERS.poisonBullets, ...(powers.poisonBullets ?? {}) };
  const stealth = { ...DEFAULT_POWERS.stealth, ...(powers.stealth ?? {}) };
  const healing = { ...DEFAULT_POWERS.healingBullets, ...(powers.healingBullets ?? {}) };

  const patchPower = <K extends keyof TankPowersConfig>(
    key: K,
    patch: Partial<NonNullable<TankPowersConfig[K]>>,
    base: NonNullable<TankPowersConfig[K]>,
  ) => {
    onChange({
      ...powers,
      [key]: { ...base, ...patch },
    });
  };

  return (
    <div className="space-y-2.5 text-xs">
      <p className="text-[11px] text-slate-500 dark:text-slate-400">
        Passive Powers are always part of this tank — no button needed to activate them.
      </p>

      {/* EXPLODING BULLETS */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-2.5 space-y-2 bg-slate-50/70 dark:bg-slate-950/60">
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span className="flex items-center gap-1.5 font-bold text-blue-700 dark:text-blue-300">
            <Bomb className="w-3.5 h-3.5" />
            <span>Exploding Bullets</span>
          </span>
          <input
            type="checkbox"
            aria-label="Enable Exploding Bullets Power"
            checked={explode.enabled}
            onChange={(e) => patchPower('explodingBullets', { enabled: e.target.checked }, explode)}
            className="accent-blue-600 w-4 h-4"
          />
        </label>
        {explode.enabled && (
          <div className="space-y-2 pt-1.5 border-t border-slate-200 dark:border-slate-800">
            <PowerSlider
              label="Blast Radius"
              value={explode.radius}
              min={40}
              max={420}
              step={10}
              suffix="px"
              onChange={(v) => patchPower('explodingBullets', { radius: v }, explode)}
            />
            <PowerSlider
              label="Blast Damage"
              value={explode.damage}
              min={5}
              max={250}
              step={5}
              onChange={(v) => patchPower('explodingBullets', { damage: v }, explode)}
            />
            <label className="block">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Trigger On</span>
              <select
                value={explode.triggerOn}
                onChange={(e) =>
                  patchPower(
                    'explodingBullets',
                    { triggerOn: e.target.value as 'hit' | 'expire' | 'both' },
                    explode,
                  )
                }
                className="mt-0.5 w-full min-h-[34px] px-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value="hit">On Hit</option>
                <option value="expire">When Bullet Expires</option>
                <option value="both">Hit &amp; Expire</option>
              </select>
            </label>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Blast Color (60% transp.)</span>
              <input
                type="color"
                aria-label="Exploding Bullets Blast Color"
                value={explode.color}
                onChange={(e) => patchPower('explodingBullets', { color: e.target.value }, explode)}
                className="w-10 h-7 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
              />
            </div>
            <label className="flex items-center gap-2 cursor-pointer text-[11px]">
              <input
                type="checkbox"
                checked={Boolean(explode.friendlyFire)}
                onChange={(e) => patchPower('explodingBullets', { friendlyFire: e.target.checked }, explode)}
                className="accent-blue-600"
              />
              <span>Damage Teammates (Friendly Fire)</span>
            </label>
          </div>
        )}
      </div>

      {/* POISON BULLETS */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-2.5 space-y-2 bg-slate-50/70 dark:bg-slate-950/60">
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span className="flex items-center gap-1.5 font-bold text-lime-700 dark:text-lime-400">
            <Skull className="w-3.5 h-3.5" />
            <span>Poison Bullets</span>
          </span>
          <input
            type="checkbox"
            aria-label="Enable Poison Bullets Power"
            checked={poison.enabled}
            onChange={(e) => patchPower('poisonBullets', { enabled: e.target.checked }, poison)}
            className="accent-lime-600 w-4 h-4"
          />
        </label>
        {poison.enabled && (
          <div className="space-y-2 pt-1.5 border-t border-slate-200 dark:border-slate-800">
            <PowerSlider
              label="Poison Damage / Sec"
              value={poison.dps}
              min={1}
              max={150}
              step={1}
              onChange={(v) => patchPower('poisonBullets', { dps: v }, poison)}
            />
            <PowerSlider
              label="Duration"
              value={poison.duration}
              min={0.5}
              max={15}
              step={0.5}
              suffix="s"
              onChange={(v) => patchPower('poisonBullets', { duration: v }, poison)}
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Poison Color</span>
              <input
                type="color"
                aria-label="Poison Bullets Color"
                value={poison.color}
                onChange={(e) => patchPower('poisonBullets', { color: e.target.value }, poison)}
                className="w-10 h-7 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
              />
            </div>
            <label className="flex items-center gap-2 cursor-pointer text-[11px]">
              <input
                type="checkbox"
                checked={Boolean(poison.stacks)}
                onChange={(e) => patchPower('poisonBullets', { stacks: e.target.checked }, poison)}
                className="accent-lime-600"
              />
              <span>Stack Damage on Repeat Hits (up to 3×)</span>
            </label>
          </div>
        )}
      </div>

      {/* STEALTH */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-2.5 space-y-2 bg-slate-50/70 dark:bg-slate-950/60">
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span className="flex items-center gap-1.5 font-bold text-indigo-700 dark:text-indigo-300">
            <EyeOff className="w-3.5 h-3.5" />
            <span>Stealth</span>
          </span>
          <input
            type="checkbox"
            aria-label="Enable Stealth Power"
            checked={stealth.enabled}
            onChange={(e) => patchPower('stealth', { enabled: e.target.checked }, stealth)}
            className="accent-indigo-600 w-4 h-4"
          />
        </label>
        {stealth.enabled && (
          <div className="space-y-2 pt-1.5 border-t border-slate-200 dark:border-slate-800">
            <PowerSlider
              label="Still Time Needed"
              value={stealth.delay}
              min={0.1}
              max={8}
              step={0.1}
              suffix="s"
              onChange={(v) => patchPower('stealth', { delay: v }, stealth)}
            />
            <PowerSlider
              label="Transparency"
              value={Math.round(stealth.transparency * 100)}
              min={5}
              max={98}
              step={1}
              suffix="%"
              onChange={(v) => patchPower('stealth', { transparency: Math.round(v) / 100 }, stealth)}
            />
            <PowerSlider
              label="Fade Speed"
              value={stealth.fadeSpeed}
              min={0.2}
              max={4}
              step={0.1}
              suffix="/s"
              onChange={(v) => patchPower('stealth', { fadeSpeed: v }, stealth)}
            />
            <label className="flex items-center gap-2 cursor-pointer text-[11px] font-semibold">
              <input
                type="checkbox"
                aria-label="Keep Stealth While Moving"
                checked={stealth.allowMoveWhileStealthed}
                onChange={(e) =>
                  patchPower('stealth', { allowMoveWhileStealthed: e.target.checked }, stealth)
                }
                className="accent-indigo-600"
              />
              <span>Keep Stealth While Moving</span>
            </label>
            {stealth.allowMoveWhileStealthed && (
              <PowerSlider
                label="Move Stealth Duration"
                value={stealth.moveGraceDuration}
                min={0.5}
                max={12}
                step={0.5}
                suffix="s"
                onChange={(v) => patchPower('stealth', { moveGraceDuration: v }, stealth)}
              />
            )}
            <label className="flex items-center gap-2 cursor-pointer text-[11px]">
              <input
                type="checkbox"
                checked={stealth.breakOnFire}
                onChange={(e) => patchPower('stealth', { breakOnFire: e.target.checked }, stealth)}
                className="accent-indigo-600"
              />
              <span>Reveal When Firing</span>
            </label>
          </div>
        )}
      </div>

      {/* HEALING BULLETS */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-2.5 space-y-2 bg-slate-50/70 dark:bg-slate-950/60">
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span className="flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-400">
            <Heart className="w-3.5 h-3.5" />
            <span>Healing Bullets</span>
          </span>
          <input
            type="checkbox"
            aria-label="Enable Healing Bullets Power"
            checked={healing.enabled}
            onChange={(e) => patchPower('healingBullets', { enabled: e.target.checked }, healing)}
            className="accent-emerald-600 w-4 h-4"
          />
        </label>
        {healing.enabled && (
          <div className="space-y-2 pt-1.5 border-t border-slate-200 dark:border-slate-800">
            <PowerSlider
              label="Heal per Hit"
              value={healing.healAmount}
              min={2}
              max={120}
              step={1}
              suffix=" HP"
              onChange={(v) => patchPower('healingBullets', { healAmount: v }, healing)}
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Bullet Color</span>
              <input
                type="color"
                aria-label="Healing Bullets Color"
                value={healing.color}
                onChange={(e) => patchPower('healingBullets', { color: e.target.value }, healing)}
                className="w-10 h-7 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
              />
            </div>
            <label className="flex items-center gap-2 cursor-pointer text-[11px]">
              <input
                type="checkbox"
                checked={healing.scaleWithHealingPower}
                onChange={(e) =>
                  patchPower('healingBullets', { scaleWithHealingPower: e.target.checked }, healing)
                }
                className="accent-emerald-600"
              />
              <span>Scale with Healing Power Stat</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-[11px]">
              <input
                type="checkbox"
                checked={Boolean(healing.pierceAllies)}
                onChange={(e) => patchPower('healingBullets', { pierceAllies: e.target.checked }, healing)}
                className="accent-emerald-600"
              />
              <span>Pierce Through Multiple Allies</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-[11px]">
              <input
                type="checkbox"
                checked={healing.canStillDamageEnemies !== false}
                onChange={(e) =>
                  patchPower('healingBullets', { canStillDamageEnemies: e.target.checked }, healing)
                }
                className="accent-emerald-600"
              />
              <span>Still Damage Enemies</span>
            </label>
          </div>
        )}
      </div>
    </div>
  );
};
