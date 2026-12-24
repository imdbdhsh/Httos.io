import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ClipboardPaste,
  Copy,
  FolderOpen,
  GitBranch,
  Layers,
  MoreVertical,
  Pencil,
  Plus,
  Replace,
  Search,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import {
  ALL_TEAM_COLOR_IDS,
  DEFAULT_CONFIGURED_LEVEL_LIMIT,
  DEFAULT_STOCK_PACK_ID,
  DEFAULT_STOCK_PACK_NAME,
  PROGRESSION_TIERS,
  TEAM_COLORS,
} from '../game/constants.ts';
import {
  buildTankRegistry,
  computeEffectiveLevelLimit,
  copyTankBlueprint,
  createPack,
  deleteTankFromPack,
  duplicateTankInPack,
  getTierLabel,
  pasteTankIntoPack,
  toggleStarterTank,
} from '../game/packs.ts';
import { drawTankPreview } from '../game/renderer.ts';
import { createDefaultCustomShape } from '../game/shapes.ts';
import { ALL_TANK_LIST } from '../game/tanks.ts';
import type { ColorblindPattern, CustomShapeConfig, PlayerSaveData, TankClassConfig } from '../types/game.ts';
import { PackManagerModal } from './PackManagerModal.tsx';
import { ShapeCollectionModal } from './ShapeCollectionModal.tsx';
import { TankUpgradeTree } from './TankUpgradeTree.tsx';

interface GarageViewProps {
  save: PlayerSaveData;
  onUpdateSave: (updater: (prev: PlayerSaveData) => PlayerSaveData) => void;
  onEditTank?: (tank: TankClassConfig) => void;
  onEditShape?: (shape: CustomShapeConfig) => void;
  onBack: () => void;
}

type SortKey = 'name' | 'level' | 'tier' | 'pack';
type FilterMode = 'all' | 'custom' | 'starter' | 'unlinked' | string;

export const GarageView: React.FC<GarageViewProps> = ({ save, onUpdateSave, onEditTank, onEditShape, onBack }) => {
  const [selectedPackView, setSelectedPackView] = useState<string>(() =>
    save.activePackId && save.packs.some((p) => p.id === save.activePackId)
      ? save.activePackId
      : DEFAULT_STOCK_PACK_ID,
  );
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<FilterMode>('all');
  const [sortBy, setSortBy] = useState<SortKey>('level');
  const [copyDefaultId, setCopyDefaultId] = useState<string>(ALL_TANK_LIST[0]?.id ?? 'tank');

  const [compareA, setCompareA] = useState<string>('tank');
  const [compareB, setCompareB] = useState<string>('overlord');
  const [showCompare, setShowCompare] = useState(false);
  const [showTree, setShowTree] = useState(false);
  const [showShapeCollection, setShowShapeCollection] = useState(false);

  const [showPackManager, setShowPackManager] = useState(false);
  const [packModalTab, setPackModalTab] = useState<'packs' | 'tanks' | 'shapes' | 'types' | 'content' | 'replace'>('packs');
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);
  const [clipboardTank, setClipboardTank] = useState<TankClassConfig | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isViewingDefaults = selectedPackView === DEFAULT_STOCK_PACK_ID;

  // Keep selectedPackView valid if active pack is deleted
  useEffect(() => {
    if (
      selectedPackView !== DEFAULT_STOCK_PACK_ID &&
      !save.packs.some((p) => p.id === selectedPackView)
    ) {
      setSelectedPackView(save.activePackId ?? DEFAULT_STOCK_PACK_ID);
    }
  }, [selectedPackView, save.packs, save.activePackId]);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((prev) => (prev === msg ? null : prev)), 2600);
  };

  const activePack = useMemo(
    () =>
      !isViewingDefaults
        ? save.packs.find((p) => p.id === selectedPackView) ?? save.packs[0] ?? null
        : save.packs.find((p) => p.id === save.activePackId) ?? save.packs[0] ?? null,
    [isViewingDefaults, save.packs, selectedPackView, save.activePackId],
  );

  const viewedCustomTanks = useMemo(
    () => (isViewingDefaults ? [] : activePack?.tanks ?? []),
    [isViewingDefaults, activePack],
  );
  const registry = useMemo(() => buildTankRegistry(viewedCustomTanks), [viewedCustomTanks]);

  const effectiveLimit = useMemo(
    () =>
      computeEffectiveLevelLimit(
        save.sandboxConfiguredLevelLimit ?? DEFAULT_CONFIGURED_LEVEL_LIMIT,
        viewedCustomTanks,
      ),
    [save.sandboxConfiguredLevelLimit, viewedCustomTanks],
  );

  // Reachable set for "Not in Tree" filter
  const inTreeIds = useMemo(() => {
    const reachable = new Set<string>();
    const roots = new Set<string>(['tank', ...viewedCustomTanks.filter((t) => t.isStarter).map((t) => t.id)]);
    const walk = (id: string, depth: number) => {
      if (reachable.has(id) || depth > 14) return;
      const node = registry[id];
      if (!node) return;
      reachable.add(id);
      for (const cid of node.upgradesTo) walk(cid, depth + 1);
    };
    for (const r of roots) walk(r, 0);
    return reachable;
  }, [registry, viewedCustomTanks]);

  // Default Tanks pack shows stock tanks; Custom Pack shows its custom tanks
  const packTankList = useMemo(
    () => (isViewingDefaults ? ALL_TANK_LIST : viewedCustomTanks),
    [isViewingDefaults, viewedCustomTanks],
  );

  const allCombined = useMemo(
    () => [...ALL_TANK_LIST, ...(activePack?.tanks ?? [])],
    [activePack],
  );

  const tanksToShow = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = packTankList.filter((t) => {
      if (tierFilter === 'custom' && !t.isCustom) return false;
      if (tierFilter === 'starter' && !t.isStarter && t.id !== 'tank') return false;
      if (tierFilter === 'unlinked' && inTreeIds.has(t.id)) return false;
      if (
        tierFilter !== 'all' &&
        tierFilter !== 'custom' &&
        tierFilter !== 'starter' &&
        tierFilter !== 'unlinked' &&
        String(t.tier) !== tierFilter
      ) {
        return false;
      }
      if (q) {
        const hay = `${t.name} ${t.description} ${t.id} ${getTierLabel(t.tier)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const packIndex = new Map<string, number>();
    viewedCustomTanks.forEach((ct, idx) => packIndex.set(ct.id, idx));

    list.sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'tier') return a.tier - b.tier || a.unlockLevel - b.unlockLevel || a.name.localeCompare(b.name);
      if (sortBy === 'pack') {
        if (a.isCustom && b.isCustom) {
          return (packIndex.get(a.id) ?? 0) - (packIndex.get(b.id) ?? 0);
        }
        return a.unlockLevel - b.unlockLevel || a.name.localeCompare(b.name);
      }
      return a.unlockLevel - b.unlockLevel || a.name.localeCompare(b.name);
    });
    return list;
  }, [packTankList, viewedCustomTanks, tierFilter, search, sortBy, inTreeIds]);

  const mutateTargetPack = (updater: (pack: NonNullable<typeof activePack>) => NonNullable<typeof activePack>) => {
    if (!activePack) return;
    onUpdateSave((prev) => {
      const target = prev.packs.find((p) => p.id === activePack.id);
      if (!target) return prev;
      const updated = updater(target);
      const packs = prev.packs.map((p) => (p.id === updated.id ? updated : p));
      return {
        ...prev,
        packs,
        customTanks: prev.activePackId === updated.id ? updated.tanks : prev.customTanks,
      };
    });
  };

  const ensureAndCopyDefaultToCustomPack = (stockTank: TankClassConfig) => {
    let destPackName = activePack?.name ?? 'My Custom Tanks';
    let createdPackId: string | null = null;
    let createdTankName = '';

    onUpdateSave((prev) => {
      let packs = [...prev.packs];
      let target =
        (!isViewingDefaults ? packs.find((p) => p.id === selectedPackView) : undefined) ??
        packs.find((p) => p.id === prev.activePackId) ??
        packs[0];

      if (!target) {
        target = createPack('My Custom Tanks', 'Custom tanks copied from defaults.');
        packs.push(target);
        createdPackId = target.id;
      }

      destPackName = target.name;
      const res = pasteTankIntoPack(target, copyTankBlueprint(stockTank));
      createdTankName = res.created.name;
      packs = packs.map((p) => (p.id === target!.id ? res.pack : p));
      return {
        ...prev,
        packs,
        activePackId: target.id,
        loadedPackIds: Array.from(new Set([...prev.loadedPackIds, target.id])),
        customTanks: res.pack.tanks,
      };
    });

    if (createdPackId) {
      setSelectedPackView(createdPackId);
    }
    setOpenMenuId(null);
    flashNotice(`Copied "${createdTankName || stockTank.name}" into "${destPackName}"`);
  };

  const tankA = registry[compareA] ?? ALL_TANK_LIST[0];
  const tankB = registry[compareB] ?? ALL_TANK_LIST[1] ?? ALL_TANK_LIST[0];

  const handleDuplicate = (tank: TankClassConfig) => {
    if (!tank.isCustom) {
      ensureAndCopyDefaultToCustomPack(tank);
      return;
    }
    if (!activePack) return;
    let createdName = '';
    mutateTargetPack((p) => {
      const res = duplicateTankInPack(p, tank.id);
      createdName = res.created?.name ?? `${tank.name} Copy`;
      return res.pack;
    });
    setOpenMenuId(null);
    flashNotice(`Duplicated as "${createdName}"`);
  };

  const handleCopy = (tank: TankClassConfig) => {
    setClipboardTank(copyTankBlueprint(tank));
    setOpenMenuId(null);
    flashNotice(`Copied "${tank.name}"`);
  };

  const handlePaste = () => {
    if (!clipboardTank) return;
    ensureAndCopyDefaultToCustomPack(clipboardTank);
  };

  const handleToggleStarter = (tank: TankClassConfig) => {
    if (!activePack || !tank.isCustom) return;
    mutateTargetPack((p) => toggleStarterTank(p, tank.id));
    setOpenMenuId(null);
    flashNotice(tank.isStarter ? `Removed "${tank.name}" from starters` : `Marked "${tank.name}" as starter`);
  };

  const handleDelete = (tank: TankClassConfig) => {
    if (!activePack || !tank.isCustom) return;
    mutateTargetPack((p) => deleteTankFromPack(p, tank.id));
    setOpenMenuId(null);
    flashNotice(`Deleted "${tank.name}"`);
  };

  const handleOpenReplace = (tankId: string) => {
    setOpenMenuId(null);
    setReplaceTargetId(tankId);
    setPackModalTab('replace');
    setShowPackManager(true);
  };

  return (
    <div
      className="min-h-screen w-full bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col"
      onClick={() => {
        if (openMenuId) setOpenMenuId(null);
      }}
    >
      <header className="flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 z-20">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[40px] px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-semibold flex items-center gap-1.5 border border-slate-200 dark:border-slate-700"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Menu</span>
          </button>
          <div>
            <h1 className="font-display text-lg sm:text-xl font-bold leading-tight">Garage</h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isViewingDefaults ? DEFAULT_STOCK_PACK_NAME : activePack?.name ?? 'Custom Pack'} · {packTankList.length} tank{packTankList.length === 1 ? '' : 's'} · Max Lv {effectiveLimit.effectiveLevelLimit}
              {effectiveLimit.autoExpanded && ' (auto-expanded)'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Tank Pack"
            value={selectedPackView}
            onChange={(e) => {
              const id = e.target.value;
              setSelectedPackView(id);
              if (id !== DEFAULT_STOCK_PACK_ID) {
                onUpdateSave((prev) => {
                  const chosen = prev.packs.find((p) => p.id === id);
                  return {
                    ...prev,
                    activePackId: id,
                    customTanks: chosen ? chosen.tanks : prev.customTanks,
                  };
                });
              }
            }}
            className="min-h-[40px] max-w-[220px] px-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs font-semibold"
          >
            <option value={DEFAULT_STOCK_PACK_ID}>
              {DEFAULT_STOCK_PACK_NAME} ({ALL_TANK_LIST.length})
            </option>
            {save.packs.map((p) => (
              <option key={p.id} value={p.id}>
                Pack: {p.name} ({p.tanks.length})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowShapeCollection(true)}
            className="min-h-[40px] px-3 rounded-lg bg-purple-500/15 border border-purple-500/40 text-purple-800 dark:text-purple-200 hover:bg-purple-500/25 text-xs font-bold flex items-center gap-1.5"
          >
            <Sparkles className="w-4 h-4" />
            <span>Shapes</span>
          </button>
          {onEditShape && (
            <button
              type="button"
              onClick={() => onEditShape(createDefaultCustomShape('New Custom Shape', { packId: activePack?.id }))}
              className="min-h-[40px] px-3 rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-800 dark:text-sky-200 hover:bg-sky-500/25 text-xs font-bold flex items-center gap-1.5"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Shape Editor</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setPackModalTab('packs');
              setReplaceTargetId(null);
              setShowPackManager(true);
            }}
            className="min-h-[40px] px-3 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-800 dark:text-amber-200 hover:bg-amber-500/25 text-xs font-bold flex items-center gap-1.5"
          >
            <FolderOpen className="w-4 h-4" />
            <span>Game Packs</span>
          </button>
          <button
            type="button"
            onClick={() => setShowTree((v) => !v)}
            className={`min-h-[40px] px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 border ${
              showTree
                ? 'bg-emerald-500 border-emerald-500 text-white'
                : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <GitBranch className="w-4 h-4" />
            <span>{showTree ? 'Hide Tree' : 'Tree'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCompare((v) => !v)}
            className={`min-h-[40px] px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 border ${
              showCompare
                ? 'bg-sky-500 border-sky-500 text-white'
                : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Compare</span>
          </button>
        </div>
      </header>

      <div className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-5 flex flex-col gap-4">
        {notice && (
          <div className="px-4 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
            {notice}
          </div>
        )}

        {/* Colors & Pattern */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          <div>
            <h2 className="font-display text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Tank Color
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {ALL_TEAM_COLOR_IDS.map((cid) => {
                const c = TEAM_COLORS[cid];
                const active = save.selectedColor === cid;
                return (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => onUpdateSave((prev) => ({ ...prev, selectedColor: cid }))}
                    className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                      active
                        ? 'border-sky-500 bg-sky-500/12 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-full border border-black/20" style={{ backgroundColor: c.fill }} />
                    <span>{c.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="min-w-[180px]">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Pattern
            </label>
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

        {/* Copy a Tank from Defaults bar inside Custom Packs */}
        {!isViewingDefaults && activePack && (
          <section className="bg-sky-500/8 border border-sky-500/30 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="font-semibold text-sky-900 dark:text-sky-200">
              Copy a Tank from Defaults into <strong>{activePack.name}</strong>:
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Choose default tank to copy"
                value={copyDefaultId}
                onChange={(e) => setCopyDefaultId(e.target.value)}
                className="h-9 px-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-medium"
              >
                {ALL_TANK_LIST.map((dt) => (
                  <option key={dt.id} value={dt.id}>
                    {dt.name} (Lv {dt.unlockLevel})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  const found = ALL_TANK_LIST.find((t) => t.id === copyDefaultId);
                  if (found) ensureAndCopyDefaultToCustomPack(found);
                }}
                className="h-9 px-3.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Copy from Defaults</span>
              </button>
            </div>
          </section>
        )}

        {showTree && (
          <div className="flex justify-center">
            <TankUpgradeTree
              currentClassId="tank"
              playerLevel={effectiveLimit.effectiveLevelLimit}
              teamColor={save.selectedColor}
              customTanks={viewedCustomTanks}
              canSelect={false}
              sandboxBypass
              title="Upgrade Tree Preview"
              onSelectClass={() => {}}
              onClose={() => setShowTree(false)}
            />
          </div>
        )}

        {/* Compare Panel */}
        {showCompare && (
          <section className="bg-white dark:bg-slate-900 border border-sky-500/40 rounded-2xl p-4 grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {[
              { label: 'Tank A', val: compareA, setVal: setCompareA, tank: tankA },
              { label: 'Tank B', val: compareB, setVal: setCompareB, tank: tankB },
            ].map((slot) => (
              <div key={slot.label} className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-sky-600 dark:text-sky-400">{slot.label}</span>
                  <select
                    value={slot.val}
                    onChange={(e) => slot.setVal(e.target.value)}
                    className="h-8 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs max-w-[200px]"
                  >
                    {allCombined.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.isCustom ? `[Custom] ${t.name}` : t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-xs font-mono">
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">Barrels: {slot.tank.barrels.length}</div>
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">Speed: {slot.tank.speedMultiplier.toFixed(2)}x</div>
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">HP: {slot.tank.healthMultiplier.toFixed(2)}x</div>
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">Zoom: {slot.tank.fovMultiplier.toFixed(2)}x</div>
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">Stealth: {Math.round(slot.tank.stealthFactor * 100)}%</div>
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">Lv: {slot.tank.unlockLevel}</div>
                </div>
              </div>
            ))}
          </section>
        )}

        {/* Search, Filters, Sort */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 flex flex-col gap-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
            <div className="md:col-span-5 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tanks by name, description, tier..."
                className="w-full h-10 pl-9 pr-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs"
              />
            </div>

            <select
              aria-label="Filter by tier"
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value)}
              className="md:col-span-3 h-10 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs font-medium"
            >
              <option value="all">All Tiers &amp; Types</option>
              <option value="starter">Starters Only</option>
              <option value="unlinked">Not in Tree</option>
              {PROGRESSION_TIERS.map((pt) => (
                <option key={pt.tier} value={String(pt.tier)}>
                  {pt.label} (Lv {pt.unlockLevel})
                </option>
              ))}
            </select>

            <select
              aria-label="Sort tanks"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="md:col-span-2 h-10 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs font-medium"
            >
              <option value="level">Sort: Level</option>
              <option value="name">Sort: Name</option>
              <option value="tier">Sort: Tier</option>
              <option value="pack">Sort: Pack Order</option>
            </select>

            {clipboardTank && (
              <button
                type="button"
                onClick={handlePaste}
                className="md:col-span-2 h-10 px-3 rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-700 dark:text-sky-300 hover:bg-sky-500/25 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span className="truncate">Paste Copy</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              {isViewingDefaults
                ? 'Viewing read-only Default Tanks pack. Click Edit to customize a copy or Copy to add one to a custom pack.'
                : 'Custom tanks are usable in Sandbox Mode and Test Arena. Choose your starting tank when pressing Play.'}
            </span>
            <span className="text-slate-500 dark:text-slate-400 font-mono">
              Showing {tanksToShow.length} / {packTankList.length}
            </span>
          </div>
        </section>

        {/* Compact Tank Grid */}
        {tanksToShow.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {isViewingDefaults
              ? 'No default tanks match your current search or filters.'
              : 'This custom pack has no tanks yet. Use "Copy a Tank from Defaults" above or edit a tank from Default Tanks.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {tanksToShow.map((tank) => (
              <TankGalleryCard
                key={tank.id}
                tank={tank}
                registry={registry}
                color={save.selectedColor}
                menuOpen={openMenuId === tank.id}
                onToggleMenu={(e) => {
                  e.stopPropagation();
                  setOpenMenuId((prev) => (prev === tank.id ? null : tank.id));
                }}
                onEdit={onEditTank ? () => onEditTank(tank) : undefined}
                onDuplicate={() => handleDuplicate(tank)}
                onCopy={() => handleCopy(tank)}
                onCopyToCustom={!tank.isCustom ? () => ensureAndCopyDefaultToCustomPack(tank) : undefined}
                onReplace={tank.isCustom ? () => handleOpenReplace(tank.id) : undefined}
                onToggleStarter={tank.isCustom ? () => handleToggleStarter(tank) : undefined}
                onDelete={tank.isCustom ? () => handleDelete(tank) : undefined}
              />
            ))}
          </div>
        )}

        {/* Match History */}
        {save.matchHistory.length > 0 && (
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <h2 className="font-display text-sm font-bold mb-2.5">Recent Games</h2>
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

      {showPackManager && (
        <PackManagerModal
          save={save}
          initialTab={packModalTab}
          initialReplaceTargetId={replaceTargetId}
          onUpdateSave={onUpdateSave}
          onSelectTankForEdit={onEditTank}
          onOpenShapeEditor={onEditShape}
          onOpenShapeCollection={() => setShowShapeCollection(true)}
          onClose={() => {
            setShowPackManager(false);
            setReplaceTargetId(null);
          }}
        />
      )}

      {showShapeCollection && (
        <ShapeCollectionModal
          customShapes={activePack?.shapes ?? save.customShapes ?? []}
          customTypes={activePack?.types ?? save.customShapeTypes ?? []}
          onEditShape={
            onEditShape
              ? (shape) => {
                  setShowShapeCollection(false);
                  onEditShape(shape);
                }
              : undefined
          }
          onClose={() => setShowShapeCollection(false)}
        />
      )}
    </div>
  );
};

const TankGalleryCard: React.FC<{
  tank: TankClassConfig;
  registry: Record<string, TankClassConfig>;
  color: PlayerSaveData['selectedColor'];
  menuOpen: boolean;
  onToggleMenu: (e: React.MouseEvent) => void;
  onEdit?: () => void;
  onDuplicate: () => void;
  onCopy: () => void;
  onCopyToCustom?: () => void;
  onReplace?: () => void;
  onToggleStarter?: () => void;
  onDelete?: () => void;
}> = ({
  tank,
  registry,
  color,
  menuOpen,
  onToggleMenu,
  onEdit,
  onDuplicate,
  onCopy,
  onCopyToCustom,
  onReplace,
  onToggleStarter,
  onDelete,
}) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (ctx) drawTankPreview(ctx, c.width, c.height, tank, color, -Math.PI / 6);
  }, [tank, color]);

  return (
    <div className="relative rounded-xl border p-3 flex flex-col justify-between gap-2.5 transition-colors bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
      <div className="flex items-start gap-3">
        <canvas
          ref={ref}
          width={60}
          height={60}
          className="w-[60px] h-[60px] rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shrink-0"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-1.5">
            <h3 className="font-display font-bold text-sm leading-tight truncate">{tank.name}</h3>
            <button
              type="button"
              aria-label={`Actions for ${tank.name}`}
              onClick={onToggleMenu}
              className="w-8 h-8 -mt-1 -mr-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0 text-slate-500 dark:text-slate-400"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1 mt-1 text-[10px] font-bold">
            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono">
              Lv {tank.unlockLevel}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              {getTierLabel(tank.tier)}
            </span>
            {tank.isCustom ? (
              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">
                CUSTOM
              </span>
            ) : (
              <span className="px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-700 dark:text-sky-300">
                Default
              </span>
            )}
            {tank.isStarter && (
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center gap-0.5">
                <Star className="w-2.5 h-2.5 fill-current" /> Starter
              </span>
            )}
          </div>
          {tank.upgradesTo.length > 0 && (
            <div className="mt-1 text-[10px] text-sky-600 dark:text-sky-400 flex items-center gap-1 truncate">
              <GitBranch className="w-3 h-3 shrink-0" />
              <span className="truncate">
                {tank.upgradesTo.map((id) => registry[id]?.name ?? id).join(', ')}
              </span>
            </div>
          )}
        </div>
      </div>

      {menuOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-2 top-10 z-30 w-48 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-1 flex flex-col text-xs"
        >
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              className="px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-left font-medium"
            >
              <Pencil className="w-3.5 h-3.5 text-sky-500" />
              <span>{tank.isCustom ? 'Edit in Editor' : 'Edit Copy'}</span>
            </button>
          )}
          {onCopyToCustom && (
            <button
              type="button"
              onClick={onCopyToCustom}
              className="px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-left font-medium"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-500" />
              <span>Copy to Custom Pack</span>
            </button>
          )}
          <button
            type="button"
            onClick={onDuplicate}
            className="px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-left font-medium"
          >
            <Copy className="w-3.5 h-3.5 text-slate-500" />
            <span>Duplicate</span>
          </button>
          <button
            type="button"
            onClick={onCopy}
            className="px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-left font-medium"
          >
            <ClipboardPaste className="w-3.5 h-3.5 text-slate-500" />
            <span>Copy Blueprint</span>
          </button>
          {onReplace && (
            <button
              type="button"
              onClick={onReplace}
              className="px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-left font-medium"
            >
              <Replace className="w-3.5 h-3.5 text-amber-500" />
              <span>Replace Tank</span>
            </button>
          )}
          {onToggleStarter && (
            <button
              type="button"
              onClick={onToggleStarter}
              className="px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-left font-medium"
            >
              <Star className="w-3.5 h-3.5 text-emerald-500" />
              <span>{tank.isStarter ? 'Remove Starter' : 'Set as Starter'}</span>
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              className="px-2.5 py-2 rounded-lg hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center gap-2 text-left font-semibold"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          )}
        </div>
      )}

      <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
        <span className="text-slate-500 dark:text-slate-400 font-mono text-[11px]">
          {tank.barrels.length}B · {(tank.decorativeParts?.length ?? 0)}D
        </span>
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            className="min-h-[36px] px-3.5 rounded-lg font-bold flex items-center gap-1.5 bg-sky-600 hover:bg-sky-500 text-white"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Edit</span>
          </button>
        )}
      </div>
    </div>
  );
};
