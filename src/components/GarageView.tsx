import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, GitBranch, Layers } from 'lucide-react';
import { ALL_TEAM_COLOR_IDS, TEAM_COLORS } from '../game/constants.ts';
import { drawTankPreview } from '../game/renderer.ts';
import { ALL_TANK_LIST, TANK_CLASSES } from '../game/tanks.ts';
import type { ColorblindPattern, PlayerSaveData, TankClassConfig } from '../types/game.ts';
import { TankUpgradeTree } from './TankUpgradeTree.tsx';

interface GarageViewProps {
  save: PlayerSaveData;
  onUpdateSave: (updater: (prev: PlayerSaveData) => PlayerSaveData) => void;
  onBack: () => void;
}

export const GarageView: React.FC<GarageViewProps> = ({ save, onUpdateSave, onBack }) => {
  const [tierFilter, setTierFilter] = useState<'all' | '0' | '1' | '2' | '3' | 'custom'>('all');
  const [compareA, setCompareA] = useState<string>('tank');
  const [compareB, setCompareB] = useState<string>('overlord');
  const [showCompare, setShowCompare] = useState(false);
  const [showTree, setShowTree] = useState(false);

  const tanksToShow: TankClassConfig[] =
    tierFilter === 'custom'
      ? save.customTanks
      : tierFilter === 'all'
      ? [...ALL_TANK_LIST, ...save.customTanks]
      : ALL_TANK_LIST.filter((t) => String(t.tier) === tierFilter);

  const tankA = TANK_CLASSES[compareA] ?? save.customTanks.find((t) => t.id === compareA) ?? TANK_CLASSES.tank;
  const tankB = TANK_CLASSES[compareB] ?? save.customTanks.find((t) => t.id === compareB) ?? TANK_CLASSES.overlord;

  return (
    <div className="min-h-screen w-full bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="h-9 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-semibold flex items-center gap-1.5 border border-slate-200 dark:border-slate-700"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Menu</span>
          </button>
          <h1 className="font-display text-xl font-bold">Select Tank</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowTree((v) => !v)}
            className={`h-9 px-3.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border ${
              showTree
                ? 'bg-emerald-500 border-emerald-500 text-white'
                : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <GitBranch className="w-4 h-4" />
            <span>{showTree ? 'Hide Tree' : 'Upgrade Tree'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCompare((v) => !v)}
            className={`h-9 px-3.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border ${
              showCompare
                ? 'bg-sky-500 border-sky-500 text-white'
                : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>{showCompare ? 'Hide Compare' : 'Compare'}</span>
          </button>
        </div>
      </header>

      <div className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 flex flex-col gap-6">
        {/* Colors & Pattern */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-sm font-bold mb-2">Tank Color</h2>
            <div className="flex flex-wrap gap-2">
              {ALL_TEAM_COLOR_IDS.map((cid) => {
                const c = TEAM_COLORS[cid];
                const active = save.selectedColor === cid;
                return (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => onUpdateSave((prev) => ({ ...prev, selectedColor: cid }))}
                    className={`h-9 px-3 rounded-lg border text-xs font-semibold flex items-center gap-2 transition-colors ${
                      active
                        ? 'border-sky-500 bg-sky-500/12 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                    }`}
                  >
                    <span className="w-3.5 h-3.5 rounded-full border border-black/20" style={{ backgroundColor: c.fill }} />
                    <span>{c.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="min-w-[210px]">
            <label className="block text-xs font-bold mb-1.5">Pattern</label>
            <select
              value={save.ui.colorblindPattern}
              onChange={(e) =>
                onUpdateSave((prev) => ({
                  ...prev,
                  ui: { ...prev.ui, colorblindPattern: e.target.value as ColorblindPattern },
                }))
              }
              className="w-full h-9 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs"
            >
              <option value="none">Solid</option>
              <option value="stripes">Stripes</option>
              <option value="dots">Dots</option>
              <option value="crosshatch">Crosshatch</option>
              <option value="chevron">Chevron</option>
            </select>
          </div>
        </section>

        {showTree && (
          <div className="flex justify-center">
            <TankUpgradeTree
              currentClassId={save.selectedTankId}
              playerLevel={45}
              teamColor={save.selectedColor}
              customTanks={save.customTanks}
              canSelect
              sandboxBypass
              title="All Tank Upgrades"
              onSelectClass={(id) => onUpdateSave((prev) => ({ ...prev, selectedTankId: id }))}
              onClose={() => setShowTree(false)}
            />
          </div>
        )}

        {/* Compare Panel */}
        {showCompare && (
          <section className="bg-white dark:bg-slate-900 border border-sky-500/40 rounded-2xl p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { label: 'Tank A', val: compareA, setVal: setCompareA, tank: tankA },
              { label: 'Tank B', val: compareB, setVal: setCompareB, tank: tankB },
            ].map((slot) => (
              <div key={slot.label} className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-sky-600 dark:text-sky-400">{slot.label}</span>
                  <select
                    value={slot.val}
                    onChange={(e) => slot.setVal(e.target.value)}
                    className="h-8 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs"
                  >
                    {[...ALL_TANK_LIST, ...save.customTanks].map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs font-mono">
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">Barrels: {slot.tank.barrels.length}</div>
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">Speed: {slot.tank.speedMultiplier.toFixed(2)}x</div>
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">Health: {slot.tank.healthMultiplier.toFixed(2)}x</div>
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">Zoom: {slot.tank.fovMultiplier.toFixed(2)}x</div>
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">Stealth: {Math.round(slot.tank.stealthFactor * 100)}%</div>
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">Level: {slot.tank.unlockLevel}</div>
                </div>
              </div>
            ))}
          </section>
        )}

        {/* Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 self-start">
          {(
            [
              ['all', 'All Tanks'],
              ['0', 'Base (Lv 1)'],
              ['1', 'Tier 1 (Lv 15)'],
              ['2', 'Tier 2 (Lv 30)'],
              ['3', 'Tier 3 (Lv 45)'],
              ['custom', `Custom (${save.customTanks.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTierFilter(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                tierFilter === id
                  ? 'bg-sky-500 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Tank Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {tanksToShow.map((tank) => (
            <TankGalleryCard
              key={tank.id}
              tank={tank}
              color={save.selectedColor}
              selected={save.selectedTankId === tank.id}
              onSelect={() => onUpdateSave((prev) => ({ ...prev, selectedTankId: tank.id }))}
            />
          ))}
        </div>

        {/* Match History */}
        {save.matchHistory.length > 0 && (
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5">
            <h2 className="font-display text-sm font-bold mb-3">Recent Games</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2 pr-4">Tank</th>
                    <th className="py-2 pr-4">Mode</th>
                    <th className="py-2 pr-4">Level</th>
                    <th className="py-2 pr-4">Score</th>
                    <th className="py-2 pr-4">Kills</th>
                    <th className="py-2">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/60 font-mono tabular-nums">
                  {save.matchHistory.slice(0, 8).map((m) => (
                    <tr key={m.id}>
                      <td className="py-2 pr-4 font-sans font-semibold">{m.tankName}</td>
                      <td className="py-2 pr-4 font-sans text-slate-600 dark:text-slate-300">{m.mode}</td>
                      <td className="py-2 pr-4">{m.level}</td>
                      <td className="py-2 pr-4 text-sky-600 dark:text-sky-400">{m.score.toLocaleString()}</td>
                      <td className="py-2 pr-4 text-emerald-600 dark:text-emerald-400">{m.kills}</td>
                      <td className="py-2 text-slate-500 dark:text-slate-400">{m.durationSec}s</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

const TankGalleryCard: React.FC<{
  tank: TankClassConfig;
  color: PlayerSaveData['selectedColor'];
  selected: boolean;
  onSelect: () => void;
}> = ({ tank, color, selected, onSelect }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (ctx) drawTankPreview(ctx, c.width, c.height, tank, color, -Math.PI / 6);
  }, [tank, color]);

  return (
    <div
      className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
        selected
          ? 'bg-sky-500/10 border-sky-500'
          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
      }`}
    >
      <div className="flex items-start gap-3.5">
        <canvas
          ref={ref}
          width={76}
          height={76}
          className="w-[76px] h-[76px] rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shrink-0"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display font-bold text-base truncate">{tank.name}</h3>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">Lv {tank.unlockLevel}</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">{tank.description}</p>
          {tank.upgradesTo.length > 0 && (
            <div className="mt-1.5 text-[11px] text-sky-600 dark:text-sky-300 flex items-center gap-1 truncate">
              <GitBranch className="w-3 h-3 shrink-0" />
              <span className="truncate">
                Next: {tank.upgradesTo.map((id) => TANK_CLASSES[id]?.name ?? id).join(', ')}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
        <span className="text-slate-500 dark:text-slate-400 font-mono">
          {tank.barrels.length} barrel{tank.barrels.length === 1 ? '' : 's'}
        </span>
        <button
          type="button"
          onClick={onSelect}
          className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1 ${
            selected
              ? 'bg-sky-500 text-white'
              : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700'
          }`}
        >
          {selected && <Check className="w-3.5 h-3.5" />}
          <span>{selected ? 'Selected' : 'Select'}</span>
        </button>
      </div>
    </div>
  );
};
