import React, { useEffect, useRef, useState } from 'react';
import { GitBranch, Heart, Play, Shield, Sparkles, X } from 'lucide-react';
import { drawTankPreview } from '../game/renderer.ts';
import { getEvolutionPreviewList, getStartingTankOptions } from '../game/tanks.ts';
import type { GameMode, TankClassConfig, TeamColorId } from '../types/game.ts';

interface StartingTankModalProps {
  mode: GameMode;
  teamColor: TeamColorId;
  initialTankId?: string;
  customTanks?: TankClassConfig[];
  onStart: (startingTankId: string) => void;
  onCancel: () => void;
}

const MODE_LABELS: Record<GameMode, string> = {
  ffa: 'Free For All',
  two_teams: '2 Teams',
  four_teams: '4 Teams',
  sandbox: 'Sandbox',
  test_arena: 'Test Arena',
};

export const StartingTankModal: React.FC<StartingTankModalProps> = ({
  mode,
  teamColor,
  initialTankId,
  customTanks = [],
  onStart,
  onCancel,
}) => {
  const allowCustom = mode === 'sandbox' || mode === 'test_arena';
  const effectiveCustom = allowCustom ? customTanks : [];
  const baseOptions = getStartingTankOptions(effectiveCustom);
  const options = allowCustom
    ? [
        ...baseOptions,
        ...effectiveCustom.filter((ct) => !baseOptions.some((b) => b.id === ct.id)),
      ]
    : baseOptions;
  const [selectedId, setSelectedId] = useState<string>(() => {
    if (initialTankId && options.some((o) => o.id === initialTankId)) {
      return initialTankId;
    }
    return options[0]?.id ?? 'twin';
  });

  const selectedTank = options.find((o) => o.id === selectedId) ?? options[0];
  const evolutionPreview = selectedTank ? getEvolutionPreviewList(selectedTank.id, effectiveCustom) : [];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Choose Starting Tank"
    >
      <div className="w-full max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <header className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950/70">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-sky-500" />
              <span>Choose Starting Tank</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5">
              {MODE_LABELS[mode]} · Your evolutions stay inside this tank&apos;s upgrade tree for this match.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel"
            className="w-10 h-10 rounded-xl bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {options.map((tank) => (
              <StartingTankCard
                key={tank.id}
                tank={tank}
                color={teamColor}
                customTanks={effectiveCustom}
                selected={tank.id === selectedId}
                onSelect={() => setSelectedId(tank.id)}
              />
            ))}
          </div>

          {selectedTank && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 p-4 flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-display font-bold text-sm sm:text-base">
                  <GitBranch className="w-4 h-4 text-sky-500" />
                  <span>{selectedTank.name} Upgrade Path</span>
                </div>
                {selectedTank.isHealer && (
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-1">
                    <Heart className="w-3.5 h-3.5" />
                    Team Healer · 6 Support Stats
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {selectedTank.description}
              </p>
              {evolutionPreview.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {evolutionPreview.map((evo) => (
                    <span
                      key={evo.id}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                        evo.isHealer
                          ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {evo.name}{' '}
                      <span className="font-mono text-[10px] opacity-75">Lv {evo.unlockLevel}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
            <Shield className="w-4 h-4 shrink-0" />
            <span>Custom tanks are restricted to Sandbox Mode and the Tank Editor Test Arena for fair matches.</span>
          </div>
        </div>

        <footer className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="h-12 px-5 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-sm font-bold"
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="confirm-starting-tank-btn"
            onClick={() => onStart(selectedId)}
            className="h-12 px-7 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-display font-bold text-base flex items-center justify-center gap-2 shadow-md"
          >
            <Play className="w-5 h-5 fill-current" />
            <span>Start Match as {selectedTank?.name}</span>
          </button>
        </footer>
      </div>
    </div>
  );
};

const StartingTankCard: React.FC<{
  tank: TankClassConfig;
  color: TeamColorId;
  customTanks: TankClassConfig[];
  selected: boolean;
  onSelect: () => void;
}> = ({ tank, color, customTanks, selected, onSelect }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const pathCount = getEvolutionPreviewList(tank.id, customTanks).length;

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (ctx) {
      drawTankPreview(
        ctx,
        c.width,
        c.height,
        tank,
        tank.isHealer ? 'green' : color,
        -Math.PI / 6,
      );
    }
  }, [tank, color]);

  return (
    <button
      type="button"
      data-testid={`starting-tank-${tank.id}`}
      onClick={onSelect}
      className={`text-left rounded-2xl p-3.5 border-2 transition-all flex items-center gap-3.5 min-h-[104px] ${
        selected
          ? tank.isHealer
            ? 'bg-emerald-500/12 border-emerald-500 ring-2 ring-emerald-500/25 shadow-md'
            : 'bg-sky-500/12 border-sky-500 ring-2 ring-sky-500/25 shadow-md'
          : 'bg-slate-50 dark:bg-slate-950/70 border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
      }`}
    >
      <canvas
        ref={ref}
        width={72}
        height={72}
        className="w-[72px] h-[72px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shrink-0"
      />
      <div className="min-w-0 flex-1 flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <span className="font-display font-bold text-base truncate">{tank.name}</span>
          <span
            className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
              tank.isCustom
                ? 'bg-amber-500 text-slate-950'
                : tank.isHealer
                ? 'bg-emerald-500 text-white'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            {tank.isCustom ? 'CUSTOM' : tank.isHealer ? 'Healer' : `T${tank.tier}`}
          </span>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{tank.description}</p>
        <div className="text-[11px] font-semibold text-sky-600 dark:text-sky-400">
          {pathCount} evolution{pathCount === 1 ? '' : 's'} in tree
        </div>
      </div>
    </button>
  );
};
