import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, GitBranch, Lock, Sparkles, Star, X } from 'lucide-react';
import { buildTankRegistry, getTierLabel } from '../game/packs.ts';
import { drawTankPreview } from '../game/renderer.ts';
import { getStartingTankOptions, isClassInStartingTree } from '../game/tanks.ts';
import type { TankClassConfig, TeamColorId } from '../types/game.ts';

interface TankUpgradeTreeProps {
  currentClassId: string;
  playerLevel: number;
  teamColor: TeamColorId;
  customTanks?: TankClassConfig[];
  canSelect?: boolean;
  sandboxBypass?: boolean;
  startingTreeRootId?: string;
  onSelectClass?: (classId: string) => void;
  onClose?: () => void;
  title?: string;
}

export const TankUpgradeTree: React.FC<TankUpgradeTreeProps> = ({
  currentClassId,
  playerLevel,
  teamColor,
  customTanks = [],
  canSelect = true,
  sandboxBypass = false,
  startingTreeRootId,
  onSelectClass,
  onClose,
  title = 'Tank Upgrades',
}) => {
  const [showFullTree, setShowFullTree] = useState(false);

  const registry = useMemo(() => buildTankRegistry(customTanks), [customTanks]);
  const starterRoots = useMemo(() => {
    const customStarters = customTanks.filter((t) => t.isStarter);
    const baseStarters = getStartingTankOptions(customTanks);
    const list: TankClassConfig[] = [registry.tank];
    for (const s of [...customStarters, ...baseStarters]) {
      const resolved = registry[s.id];
      if (resolved && !list.some((x) => x.id === resolved.id)) {
        list.push(resolved);
      }
    }
    return list;
  }, [customTanks, registry]);

  const [selectedRootId, setSelectedRootId] = useState<string>('tank');

  const currentClass =
    registry[currentClassId] ||
    customTanks.find((t) => t.id === currentClassId) ||
    registry.tank;

  const activeRoot = useMemo(() => {
    if (!showFullTree) return currentClass;
    return registry[selectedRootId] || registry.tank;
  }, [showFullTree, currentClass, registry, selectedRootId]);

  const directIds = useMemo(() => new Set(currentClass.upgradesTo), [currentClass.upgradesTo]);

  // Also show any custom tanks not attached to the active root when viewing Full Tree
  const unlinkedCustomTanks = useMemo(() => {
    if (!showFullTree || customTanks.length === 0) return [];
    const reachable = new Set<string>();
    const walk = (id: string, depth: number) => {
      if (reachable.has(id) || depth > 12) return;
      const node = registry[id];
      if (!node) return;
      reachable.add(id);
      for (const cid of node.upgradesTo) walk(cid, depth + 1);
    };
    for (const r of starterRoots) walk(r.id, 0);
    return customTanks.filter((t) => !reachable.has(t.id));
  }, [showFullTree, customTanks, registry, starterRoots]);

  const renderBranch = (node: TankClassConfig, depth = 0, visited = new Set<string>()): React.ReactNode => {
    if (visited.has(node.id) || depth > 10) return null;
    const nextVisited = new Set(visited);
    nextVisited.add(node.id);

    const children = node.upgradesTo
      .map((id) => registry[id])
      .filter((c): c is TankClassConfig => Boolean(c))
      .sort((a, b) => a.unlockLevel - b.unlockLevel || a.name.localeCompare(b.name));

    const isCurrent = node.id === currentClass.id;
    const isDirect = directIds.has(node.id);
    const unlockedByLevel = playerLevel >= node.unlockLevel;
    const inStartingTree =
      sandboxBypass || !startingTreeRootId || isClassInStartingTree(startingTreeRootId, node.id, customTanks);
    const isSelectable = Boolean(
      canSelect &&
        onSelectClass &&
        !isCurrent &&
        inStartingTree &&
        (sandboxBypass || (isDirect && unlockedByLevel)),
    );

    return (
      <div key={`${node.id}-${depth}`} className="flex items-start gap-2.5">
        <TreeNodeCard
          tank={node}
          color={teamColor}
          isCurrent={isCurrent}
          isReady={isDirect && unlockedByLevel && inStartingTree && !isCurrent}
          isSelectable={isSelectable}
          unlocked={unlockedByLevel}
          treeLocked={!inStartingTree}
          onClick={() => {
            if (isSelectable && onSelectClass) {
              onSelectClass(node.id);
            }
          }}
        />
        {children.length > 0 && (
          <div className="flex items-center gap-2">
            <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 mt-6" />
            <div className="flex flex-col gap-2 pl-2 border-l-2 border-slate-200 dark:border-slate-700/80">
              {children.map((child) => renderBranch(child, depth + 1, nextVisited))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl flex flex-col max-h-[84vh] w-full max-w-5xl overflow-hidden text-slate-900 dark:text-slate-100">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-950/60">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
            <GitBranch className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-display font-bold text-base leading-tight">{title}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Current: <span className="font-semibold text-slate-800 dark:text-slate-200">{currentClass.name}</span>
              {' · '}Lv {playerLevel}
              {' · '}{getTierLabel(currentClass.tier)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowFullTree((v) => !v)}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              showFullTree
                ? 'bg-sky-500 text-white border-sky-500'
                : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            {showFullTree ? 'Current Path' : 'Full Tree'}
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Upgrade Tree"
              className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Legend & Starter Switcher */}
      <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400 bg-slate-50/60 dark:bg-slate-900/50">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />
            <span>Current</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            <span>Ready</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
            <span>Custom</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
            <span>Locked</span>
          </span>
        </div>

        {showFullTree && starterRoots.length > 1 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-semibold">Root:</span>
            <select
              value={activeRoot.id}
              onChange={(e) => setSelectedRootId(e.target.value)}
              className="h-7 px-2 rounded-md bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
            >
              {starterRoots.map((root) => (
                <option key={root.id} value={root.id}>
                  {root.isCustom ? `[Custom] ${root.name}` : root.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Tree Canvas */}
      <div className="flex-1 overflow-auto p-4 sm:p-5 flex flex-col gap-5">
        {currentClass.upgradesTo.length === 0 && !showFullTree ? (
          <div className="flex flex-col items-center justify-center py-8 gap-3 text-center">
            <TreeNodeCard
              tank={currentClass}
              color={teamColor}
              isCurrent
              isReady={false}
              isSelectable={false}
              unlocked
              onClick={() => {}}
            />
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
              {currentClass.name} has no further evolutions. Click Full Tree above to view all upgrade paths.
            </p>
          </div>
        ) : (
          <div className="inline-block min-w-full">
            {renderBranch(activeRoot)}
          </div>
        )}

        {unlinkedCustomTanks.length > 0 && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
            <div className="text-xs font-bold text-amber-700 dark:text-amber-300 mb-2">
              Unlinked Custom Tanks ({unlinkedCustomTanks.length})
            </div>
            <div className="flex flex-wrap gap-2">
              {unlinkedCustomTanks.map((tank) => {
                const isCurrent = tank.id === currentClass.id;
                const unlockedByLevel = playerLevel >= tank.unlockLevel;
                const isSelectable = Boolean(canSelect && onSelectClass && !isCurrent && sandboxBypass);
                return (
                  <TreeNodeCard
                    key={tank.id}
                    tank={tank}
                    color={teamColor}
                    isCurrent={isCurrent}
                    isReady={false}
                    isSelectable={isSelectable}
                    unlocked={unlockedByLevel}
                    onClick={() => {
                      if (isSelectable && onSelectClass) onSelectClass(tank.id);
                    }}
                  />
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const TreeNodeCard: React.FC<{
  tank: TankClassConfig;
  color: TeamColorId;
  isCurrent: boolean;
  isReady: boolean;
  isSelectable: boolean;
  unlocked: boolean;
  treeLocked?: boolean;
  onClick: () => void;
}> = ({ tank, color, isCurrent, isReady, isSelectable, unlocked, treeLocked = false, onClick }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (ctx) drawTankPreview(ctx, c.width, c.height, tank, tank.isHealer ? 'green' : color, -Math.PI / 6);
  }, [tank, color]);

  return (
    <button
      type="button"
      disabled={!isSelectable}
      onClick={onClick}
      className={`w-36 sm:w-40 shrink-0 rounded-xl p-2.5 border text-left transition-all flex flex-col items-center gap-1 min-h-[118px] ${
        isCurrent
          ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-500 ring-2 ring-sky-500/25 cursor-default'
          : isReady && isSelectable
          ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 shadow-md cursor-pointer'
          : isSelectable
          ? 'bg-white dark:bg-slate-800/90 border-slate-300 dark:border-slate-600 hover:border-sky-400 cursor-pointer'
          : treeLocked
          ? 'bg-slate-100/70 dark:bg-slate-900/40 border-dashed border-slate-300 dark:border-slate-800 opacity-45 grayscale cursor-not-allowed'
          : 'bg-slate-50/90 dark:bg-slate-800/45 border-dashed border-slate-300 dark:border-slate-700 opacity-80 cursor-default'
      }`}
    >
      <div className="w-full flex items-center justify-between gap-1 text-[10px] font-bold">
        <span
          className={`px-1.5 py-0.5 rounded font-mono ${
            unlocked
              ? 'bg-slate-200/80 dark:bg-slate-700 text-slate-800 dark:text-slate-100'
              : 'bg-slate-200/60 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
          }`}
        >
          Lv {tank.unlockLevel}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {tank.isCustom && (
            <span className="px-1 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[9px] uppercase">
              Custom
            </span>
          )}
          {tank.isStarter && <Star className="w-3 h-3 text-amber-500 fill-amber-500" />}
          {isCurrent ? (
            <span className="text-sky-600 dark:text-sky-400">Active</span>
          ) : isReady ? (
            <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-0.5">
              <Sparkles className="w-2.5 h-2.5" />
            </span>
          ) : treeLocked || !unlocked ? (
            <Lock className="w-3 h-3 text-slate-400" />
          ) : null}
        </div>
      </div>

      <canvas ref={canvasRef} width={52} height={52} className="w-12 h-12" />

      <div className="w-full text-center">
        <div className="text-xs font-bold truncate text-slate-900 dark:text-white">{tank.name}</div>
        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
          {getTierLabel(tank.tier)} · {tank.barrels.length}B
          {tank.parentIds.length > 1 ? ` · ${tank.parentIds.length}P` : ''}
        </div>
      </div>
    </button>
  );
};

