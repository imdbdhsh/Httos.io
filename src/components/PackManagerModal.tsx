import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  Copy,
  Download,
  FolderPlus,
  Layers,
  Merge,
  Pencil,
  Plus,
  Replace,
  RotateCcw,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_CONTENT_TOGGLES,
  PACK_STORAGE_LIMIT_BYTES,
  addOrUpdateTypeInPack,
  combineGamePacks,
  computeGamePackSummary,
  copyTankBlueprint,
  createGamePack,
  deletePackFromList,
  deleteShapeFromPack,
  deleteTankFromPack,
  deleteTypeFromPack,
  duplicatePack,
  duplicateTankInPack,
  duplicateTankToPack,
  estimatePackBytes,
  estimateTotalStorageBytes,
  exportPackJson,
  formatBytes,
  getTierLabel,
  importPackJson,
  moveTankToPack,
  pasteTankIntoPack,
  renamePack,
  renameTankInPack,
  replaceTankInPack,
  restoreAllVanillaInPack,
  restoreVanillaShapeInPack,
  restoreVanillaTypeInPack,
  toggleStarterTank,
} from '../game/packs.ts';
import {
  BUILT_IN_SHAPE_TYPES,
  createDefaultCustomShape,
  formatRarityOneIn,
} from '../game/shapes.ts';
import { ALL_TANK_LIST } from '../game/tanks.ts';
import type {
  CustomShapeConfig,
  GamePackContentToggles,
  PlayerSaveData,
  ShapeTypeConfig,
  ShapeTypeVisualEffect,
  TankClassConfig,
  TankPack,
} from '../types/game.ts';

type PackTab = 'packs' | 'tanks' | 'shapes' | 'types' | 'content' | 'replace';

interface PackManagerModalProps {
  save: PlayerSaveData;
  onUpdateSave: (updater: (prev: PlayerSaveData) => PlayerSaveData) => void;
  onSelectTankForEdit?: (tank: TankClassConfig) => void;
  onOpenShapeEditor?: (shape: CustomShapeConfig) => void;
  onOpenShapeCollection?: () => void;
  initialTab?: PackTab;
  initialReplaceTargetId?: string | null;
  onClose: () => void;
}

export const PackManagerModal: React.FC<PackManagerModalProps> = ({
  save,
  onUpdateSave,
  onSelectTankForEdit,
  onOpenShapeEditor,
  onOpenShapeCollection,
  initialTab = 'packs',
  initialReplaceTargetId = null,
  onClose,
}) => {
  const [tab, setTab] = useState<PackTab>(initialTab);
  const [newPackName, setNewPackName] = useState('');
  const [newPackDesc, setNewPackDesc] = useState('');
  const [includeVanilla, setIncludeVanilla] = useState(true);
  const [combineSelection, setCombineSelection] = useState<string[]>([]);
  const [combineName, setCombineName] = useState('');

  const [editingPackId, setEditingPackId] = useState<string | null>(null);
  const [editingPackName, setEditingPackName] = useState('');
  const [editingTankId, setEditingTankId] = useState<string | null>(null);
  const [editingTankName, setEditingTankName] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Replace tank dialog state
  const [replaceTargetId, setReplaceTargetId] = useState<string>(initialReplaceTargetId ?? '');
  const [replacementId, setReplacementId] = useState<string>('');
  const [preserveOriginal, setPreserveOriginal] = useState(true);
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false);
  const [copyDefaultId, setCopyDefaultId] = useState<string>(ALL_TANK_LIST[0]?.id ?? 'tank');

  // New Shape Type form state
  const [newTypeName, setNewTypeName] = useState('');
  const [newTypeColor, setNewTypeColor] = useState('#38bdf8');
  const [newTypeHpMult, setNewTypeHpMult] = useState(1.25);
  const [newTypeXpMult, setNewTypeXpMult] = useState(5);
  const [newTypeRarity, setNewTypeRarity] = useState(12000);
  const [newTypeEffect, setNewTypeEffect] = useState<ShapeTypeVisualEffect>('sparkle');

  const importInputRef = useRef<HTMLInputElement | null>(null);

  const activePack = useMemo(
    () => save.packs.find((p) => p.id === save.activePackId) ?? save.packs[0] ?? null,
    [save.packs, save.activePackId],
  );

  const activeShapes = activePack?.shapes ?? [];
  const activeTypes = useMemo(() => {
    const byId = new Map<string, ShapeTypeConfig>();
    for (const bt of BUILT_IN_SHAPE_TYPES) byId.set(bt.id, bt);
    for (const ct of activePack?.types ?? []) byId.set(ct.id, ct);
    return Array.from(byId.values()).filter((t) => !(activePack?.deletedTypeIds ?? []).includes(t.id));
  }, [activePack]);

  const totalBytes = useMemo(() => estimateTotalStorageBytes(save.packs), [save.packs]);
  const storagePct = Math.min(100, Math.round((totalBytes / PACK_STORAGE_LIMIT_BYTES) * 100));

  const showStatus = (kind: 'ok' | 'err', text: string) => {
    setStatusMsg({ kind, text });
    window.setTimeout(() => setStatusMsg((prev) => (prev?.text === text ? null : prev)), 4000);
  };

  const syncPackUpdate = (nextPacks: TankPack[], nextActiveId?: string | null) => {
    onUpdateSave((prev) => {
      const resolvedActive =
        nextActiveId !== undefined
          ? nextActiveId
          : prev.activePackId && nextPacks.some((p) => p.id === prev.activePackId)
          ? prev.activePackId
          : nextPacks[0]?.id ?? null;
      const loaded = Array.from(
        new Set(
          [...prev.loadedPackIds.filter((id) => nextPacks.some((p) => p.id === id)), ...(resolvedActive ? [resolvedActive] : [])],
        ),
      );
      const act = nextPacks.find((p) => p.id === resolvedActive);
      return {
        ...prev,
        packs: nextPacks,
        activePackId: resolvedActive,
        loadedPackIds: loaded,
        customTanks: act ? act.tanks : [],
        customShapes: act ? (act.shapes ?? []) : [],
        customShapeTypes: act ? (act.types ?? []) : [],
      };
    });
  };

  const mutateActivePack = (updater: (pack: TankPack) => TankPack) => {
    if (!activePack) return;
    const updated = updater(activePack);
    syncPackUpdate(save.packs.map((p) => (p.id === activePack.id ? updated : p)));
  };

  const handleCreatePack = () => {
    const name = newPackName.trim() || `Game Pack ${save.packs.length + 1}`;
    const created = createGamePack(name, newPackDesc, { includeVanilla });
    syncPackUpdate([...save.packs, created], created.id);
    setNewPackName('');
    setNewPackDesc('');
    showStatus('ok', `Created Game Pack "${created.name}"${includeVanilla ? ' with editable vanilla content' : ''}.`);
  };

  const handleCombinePacks = () => {
    const sources = save.packs.filter((p) => combineSelection.includes(p.id));
    if (sources.length < 2) {
      showStatus('err', 'Select at least 2 Game Packs to combine.');
      return;
    }
    const name = combineName.trim() || `Combined Pack (${sources.length})`;
    const combined = combineGamePacks(sources, name, `Merged from: ${sources.map((s) => s.name).join(', ')}`);
    syncPackUpdate([...save.packs, combined], combined.id);
    setCombineSelection([]);
    setCombineName('');
    showStatus('ok', `Combined into "${combined.name}" (${combined.tanks.length} tanks, ${combined.shapes?.length ?? 0} shapes).`);
  };

  const handleDuplicatePack = (pack: TankPack) => {
    const dup = duplicatePack(pack);
    syncPackUpdate([...save.packs, dup], dup.id);
    showStatus('ok', `Duplicated "${pack.name}" as "${dup.name}".`);
  };

  const handleDeletePack = (pack: TankPack) => {
    const res = deletePackFromList(save.packs, pack.id);
    syncPackUpdate(res.packs, res.nextActiveId);
    setCombineSelection((prev) => prev.filter((id) => id !== pack.id));
    showStatus('ok', `Deleted "${pack.name}".`);
  };

  const handleToggleLoaded = (packId: string) => {
    onUpdateSave((prev) => {
      const exists = prev.loadedPackIds.includes(packId);
      const nextLoaded = exists
        ? prev.loadedPackIds.filter((id) => id !== packId)
        : [...prev.loadedPackIds, packId];
      return { ...prev, loadedPackIds: nextLoaded };
    });
  };

  const handleExportPack = (pack: TankPack) => {
    const json = exportPackJson(pack);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${pack.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'game_pack'}.httosgamepack.json`;
    a.click();
    URL.revokeObjectURL(url);
    showStatus('ok', `Exported "${pack.name}" as Game Pack JSON (v3).`);
  };

  const handleImportPackFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = importPackJson(String(reader.result ?? ''), save.packs);
      if (!res.ok || !res.pack) {
        showStatus('err', res.error || 'Failed to import Game Pack.');
        return;
      }
      syncPackUpdate([...save.packs, res.pack], res.pack.id);
      const remapNote = res.remappedIds ? ` (${res.remappedIds} duplicate IDs remapped)` : '';
      showStatus(
        'ok',
        `Imported "${res.pack.name}" (${res.pack.tanks.length} tanks, ${res.pack.shapes?.length ?? 0} shapes)${remapNote}.`,
      );
    };
    reader.onerror = () => showStatus('err', 'Could not read pack file.');
    reader.readAsText(file);
  };

  const handleRenamePackSave = (packId: string) => {
    if (!editingPackName.trim()) {
      setEditingPackId(null);
      return;
    }
    const next = save.packs.map((p) => (p.id === packId ? renamePack(p, editingPackName) : p));
    syncPackUpdate(next);
    setEditingPackId(null);
    showStatus('ok', 'Game Pack renamed.');
  };

  const handleTankRenameSave = (tankId: string) => {
    if (!activePack) return;
    if (!editingTankName.trim()) {
      setEditingTankId(null);
      return;
    }
    mutateActivePack((p) => renameTankInPack(p, tankId, editingTankName));
    setEditingTankId(null);
  };

  const handleConfirmReplace = () => {
    if (!activePack || !replaceTargetId || !replacementId || replaceTargetId === replacementId) return;
    const result = replaceTankInPack(activePack, replaceTargetId, replacementId, { preserveOriginal });
    syncPackUpdate(save.packs.map((p) => (p.id === activePack.id ? result.pack : p)));
    setConfirmReplaceOpen(false);
    setReplaceTargetId('');
    setReplacementId('');
    showStatus(
      'ok',
      result.preservedTank
        ? `Replaced tank and preserved original as "${result.preservedTank.name}".`
        : 'Replaced tank and updated all upgrade references.',
    );
  };

  const handleAddType = () => {
    if (!activePack) return;
    const cleanName = newTypeName.trim();
    if (!cleanName) {
      showStatus('err', 'Enter a name for the new Shape Type.');
      return;
    }
    const id = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 28) || `type_${Date.now().toString(36)}`;
    const nextType: ShapeTypeConfig = {
      id,
      name: cleanName.slice(0, 32),
      description: `Custom Shape Type (${newTypeEffect}).`,
      color: newTypeColor,
      outlineColor: '#0f172a',
      healthMultiplier: Math.max(0.1, Math.min(100, Number(newTypeHpMult) || 1)),
      healthBonus: 0,
      xpMultiplier: Math.max(0.1, Math.min(1000, Number(newTypeXpMult) || 1)),
      xpBonus: 0,
      rarityOneIn: Math.max(1, Math.round(Number(newTypeRarity) || 1000)),
      visualEffect: newTypeEffect,
      enabled: true,
      isBuiltIn: false,
    };
    mutateActivePack((p) => addOrUpdateTypeInPack(p, nextType));
    setNewTypeName('');
    showStatus('ok', `Added Shape Type "${nextType.name}".`);
  };

  const toggleContent = (key: keyof GamePackContentToggles) => {
    if (!activePack) return;
    mutateActivePack((p) => {
      const current = p.contentEnabled ?? DEFAULT_CONTENT_TOGGLES;
      return {
        ...p,
        contentEnabled: { ...current, [key]: !current[key] },
        updatedAt: Date.now(),
      };
    });
  };

  const allTargetOptions = useMemo(() => {
    const customList = (activePack?.tanks ?? []).map((t) => ({
      id: t.id,
      label: `[Custom] ${t.name} (Lv ${t.unlockLevel})`,
      isCustom: true,
    }));
    const stockList = ALL_TANK_LIST.map((t) => ({
      id: t.id,
      label: `[Stock] ${t.name} (Lv ${t.unlockLevel})`,
      isCustom: false,
    }));
    return [...customList, ...stockList];
  }, [activePack]);

  const targetName = allTargetOptions.find((o) => o.id === replaceTargetId)?.label ?? replaceTargetId;
  const repName = allTargetOptions.find((o) => o.id === replacementId)?.label ?? replacementId;
  const contentToggles = activePack?.contentEnabled ?? DEFAULT_CONTENT_TOGGLES;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-2 sm:p-4">
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="flex items-center gap-2.5 min-w-0">
            <Layers className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-bold truncate">Game Packs</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Storage: <span className="font-mono tabular-nums font-semibold">{formatBytes(totalBytes)}</span> /{' '}
                {formatBytes(PACK_STORAGE_LIMIT_BYTES)} ({storagePct}%)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {onOpenShapeCollection && (
              <button
                type="button"
                onClick={onOpenShapeCollection}
                className="min-h-[38px] px-3 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300 text-xs font-bold flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Shape Codex</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Close Game Packs"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 px-4 py-2 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
          {([
            ['packs', `Packs (${save.packs.length})`],
            ['tanks', `Tanks (${activePack?.tanks.length ?? 0})`],
            ['shapes', `Shapes (${activeShapes.length})`],
            ['types', `Types (${activeTypes.length})`],
            ['content', 'Content'],
            ['replace', 'Replace'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                tab === key
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {statusMsg && (
          <div
            className={`px-4 py-2 text-xs font-semibold border-b ${
              statusMsg.kind === 'ok'
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
                : 'bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/20'
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {tab === 'packs' && (
            <>
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 space-y-2.5">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                  <input
                    type="text"
                    value={newPackName}
                    onChange={(e) => setNewPackName(e.target.value)}
                    placeholder="New Game Pack name"
                    maxLength={48}
                    className="md:col-span-4 min-h-[42px] px-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm"
                  />
                  <input
                    type="text"
                    value={newPackDesc}
                    onChange={(e) => setNewPackDesc(e.target.value)}
                    placeholder="Optional description"
                    maxLength={200}
                    className="md:col-span-4 min-h-[42px] px-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm"
                  />
                  <button
                    type="button"
                    onClick={handleCreatePack}
                    className="md:col-span-2 min-h-[42px] px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <FolderPlus className="w-4 h-4" /> Create
                  </button>
                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="md:col-span-2 min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Upload className="w-4 h-4" /> Import
                  </button>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept=".json,.httospack.json,.httosgamepack.json,.httosshape.json"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleImportPackFile(file);
                      e.target.value = '';
                    }}
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeVanilla}
                    onChange={(e) => setIncludeVanilla(e.target.checked)}
                    className="accent-sky-600"
                  />
                  Include Vanilla Shapes &amp; Types as editable entries (protected baselines remain restorable)
                </label>
              </div>

              {save.packs.length >= 2 && (
                <div className="p-3 rounded-lg border border-sky-500/30 bg-sky-500/5 flex flex-wrap items-center gap-2 text-xs">
                  <Merge className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  <span className="font-bold">Combine Packs ({combineSelection.length} selected):</span>
                  <input
                    type="text"
                    value={combineName}
                    onChange={(e) => setCombineName(e.target.value)}
                    placeholder="Combined pack name"
                    maxLength={48}
                    className="min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs flex-1 min-w-[140px]"
                  />
                  <button
                    type="button"
                    disabled={combineSelection.length < 2}
                    onClick={handleCombinePacks}
                    className="min-h-[36px] px-3 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-bold"
                  >
                    Merge Selected
                  </button>
                </div>
              )}

              {save.packs.length === 0 ? (
                <div className="p-8 text-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-sm text-slate-500">
                  No Game Packs yet. Create one above or import a `.httosgamepack.json` / `.httospack.json` file.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {save.packs.map((pack) => {
                    const isActive = activePack?.id === pack.id;
                    const isLoaded = save.loadedPackIds.includes(pack.id);
                    const isCombineChecked = combineSelection.includes(pack.id);
                    const bytes = estimatePackBytes(pack);
                    const summary = computeGamePackSummary(pack);
                    return (
                      <div
                        key={pack.id}
                        className={`p-3 rounded-lg border transition-colors ${
                          isActive
                            ? 'border-sky-500 bg-sky-50/60 dark:bg-sky-950/25'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="min-w-0 flex-1 flex items-start gap-2.5">
                            {save.packs.length >= 2 && (
                              <input
                                type="checkbox"
                                checked={isCombineChecked}
                                onChange={(e) =>
                                  setCombineSelection((prev) =>
                                    e.target.checked ? [...prev, pack.id] : prev.filter((id) => id !== pack.id),
                                  )
                                }
                                className="mt-1 accent-sky-600"
                                title="Select to combine"
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              {editingPackId === pack.id ? (
                                <div className="flex items-center gap-2">
                                  <input
                                    type="text"
                                    value={editingPackName}
                                    onChange={(e) => setEditingPackName(e.target.value)}
                                    className="min-h-[38px] px-2.5 rounded border border-sky-500 bg-white dark:bg-slate-950 text-sm font-semibold"
                                    autoFocus
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') handleRenamePackSave(pack.id);
                                      if (e.key === 'Escape') setEditingPackId(null);
                                    }}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleRenamePackSave(pack.id)}
                                    className="min-w-[38px] min-h-[38px] rounded bg-sky-600 text-white flex items-center justify-center"
                                  >
                                    <Check className="w-4 h-4" />
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-bold text-sm truncate">{pack.name}</span>
                                  <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                    {summary.tankCount}T · {summary.shapeCount}S · {summary.typeCount}Ty
                                  </span>
                                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                                    {formatBytes(bytes)} · v{pack.version}
                                  </span>
                                  {isActive && (
                                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-sky-600 text-white">
                                      Active
                                    </span>
                                  )}
                                </div>
                              )}
                              {pack.description && (
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">{pack.description}</p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            {!isActive && (
                              <button
                                type="button"
                                onClick={() => syncPackUpdate(save.packs, pack.id)}
                                className="min-h-[38px] px-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold"
                              >
                                Switch
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleToggleLoaded(pack.id)}
                              className={`min-h-[38px] px-2.5 rounded-lg border text-xs font-semibold ${
                                isLoaded
                                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                  : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {isLoaded ? 'Loaded' : 'Load'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPackId(pack.id);
                                setEditingPackName(pack.name);
                              }}
                              className="min-w-[38px] min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="Rename Pack"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicatePack(pack)}
                              className="min-w-[38px] min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="Duplicate Pack"
                            >
                              <Copy className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExportPack(pack)}
                              className="min-w-[38px] min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="Export Game Pack JSON"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePack(pack)}
                              className="min-w-[38px] min-h-[38px] rounded-lg border border-red-300 dark:border-red-900/60 text-red-600 dark:text-red-400 flex items-center justify-center hover:bg-red-50 dark:hover:bg-red-950/30"
                              title="Delete Pack"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {tab === 'tanks' && (
            <>
              <div className="p-3 rounded-lg border border-sky-500/30 bg-sky-500/8 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-sky-900 dark:text-sky-200">Copy a Tank from Defaults</span>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Default tank to copy"
                    value={copyDefaultId}
                    onChange={(e) => setCopyDefaultId(e.target.value)}
                    className="min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs"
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
                      const stock = ALL_TANK_LIST.find((t) => t.id === copyDefaultId);
                      if (!stock) return;
                      if (!activePack) {
                        const created = createGamePack('My Game Pack', 'Custom tanks and shapes.', { includeVanilla: true });
                        const res = pasteTankIntoPack(created, copyTankBlueprint(stock));
                        syncPackUpdate([...save.packs, res.pack], res.pack.id);
                        showStatus('ok', `Created "${created.name}" and copied "${res.created.name}".`);
                      } else {
                        const res = pasteTankIntoPack(activePack, copyTankBlueprint(stock));
                        syncPackUpdate(save.packs.map((p) => (p.id === activePack.id ? res.pack : p)));
                        showStatus('ok', `Copied "${res.created.name}" into "${activePack.name}".`);
                      }
                    }}
                    className="min-h-[38px] px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Copy from Defaults</span>
                  </button>
                </div>
              </div>

              {!activePack ? (
                <div className="p-8 text-center text-sm text-slate-500">Create or select a Game Pack first.</div>
              ) : activePack.tanks.length === 0 ? (
                <div className="p-8 text-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-sm text-slate-500">
                  Pack &ldquo;{activePack.name}&rdquo; has no custom tanks yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {activePack.tanks.map((tank) => {
                    const isStarter = activePack.starterTankIds.includes(tank.id);
                    const otherPacks = save.packs.filter((p) => p.id !== activePack.id);
                    return (
                      <div
                        key={tank.id}
                        className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col gap-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            {editingTankId === tank.id ? (
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  value={editingTankName}
                                  onChange={(e) => setEditingTankName(e.target.value)}
                                  className="min-h-[38px] px-2.5 rounded border border-sky-500 bg-white dark:bg-slate-950 text-sm font-semibold"
                                  autoFocus
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') handleTankRenameSave(tank.id);
                                    if (e.key === 'Escape') setEditingTankId(null);
                                  }}
                                />
                                <button
                                  type="button"
                                  onClick={() => handleTankRenameSave(tank.id)}
                                  className="min-w-[38px] min-h-[38px] rounded bg-sky-600 text-white flex items-center justify-center"
                                >
                                  <Check className="w-4 h-4" />
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-sm">{tank.name}</span>
                                <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                                  Lv {tank.unlockLevel} · {getTierLabel(tank.tier)}
                                </span>
                                {isStarter && (
                                  <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300">
                                    Starter
                                  </span>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            {onSelectTankForEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectTankForEdit(tank);
                                  onClose();
                                }}
                                className="min-h-[36px] px-2.5 rounded-lg bg-sky-600 text-white text-xs font-semibold"
                              >
                                Edit
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => mutateActivePack((p) => toggleStarterTank(p, tank.id))}
                              className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1 ${
                                isStarter
                                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                  : 'border-slate-300 dark:border-slate-700'
                              }`}
                            >
                              <Star className="w-3.5 h-3.5" /> Starter
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTankId(tank.id);
                                setEditingTankName(tank.name);
                              }}
                              className="min-w-[36px] min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 flex items-center justify-center"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const res = duplicateTankInPack(activePack, tank.id);
                                syncPackUpdate(save.packs.map((p) => (p.id === activePack.id ? res.pack : p)));
                              }}
                              className="min-w-[36px] min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 flex items-center justify-center"
                            >
                              <Copy className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReplaceTargetId(tank.id);
                                setTab('replace');
                              }}
                              className="min-w-[36px] min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 flex items-center justify-center"
                            >
                              <Replace className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => mutateActivePack((p) => deleteTankFromPack(p, tank.id))}
                              className="min-w-[36px] min-h-[36px] rounded-lg border border-red-300 dark:border-red-900/60 text-red-600 dark:text-red-400 flex items-center justify-center"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                        {otherPacks.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                            <ArrowRightLeft className="w-3.5 h-3.5 text-slate-400" />
                            <select
                              defaultValue=""
                              onChange={(e) => {
                                if (!e.target.value) return;
                                syncPackUpdate(moveTankToPack(save.packs, activePack.id, e.target.value, tank.id));
                                e.target.value = '';
                              }}
                              className="min-h-[34px] px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            >
                              <option value="">Move to pack...</option>
                              {otherPacks.map((op) => (
                                <option key={op.id} value={op.id}>
                                  {op.name}
                                </option>
                              ))}
                            </select>
                            <select
                              defaultValue=""
                              onChange={(e) => {
                                if (!e.target.value) return;
                                syncPackUpdate(duplicateTankToPack(save.packs, e.target.value, tank).packs);
                                e.target.value = '';
                              }}
                              className="min-h-[34px] px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            >
                              <option value="">Copy to pack...</option>
                              {otherPacks.map((op) => (
                                <option key={op.id} value={op.id}>
                                  {op.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {tab === 'shapes' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-sky-500/30 bg-sky-500/5 text-xs">
                <span className="font-semibold">
                  Shapes in <strong>{activePack?.name ?? 'Game Pack'}</strong>
                </span>
                <div className="flex items-center gap-2">
                  {onOpenShapeEditor && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenShapeEditor(createDefaultCustomShape('New Custom Shape', { packId: activePack?.id }));
                        onClose();
                      }}
                      className="min-h-[36px] px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" /> New Shape
                    </button>
                  )}
                  {activePack && (
                    <button
                      type="button"
                      onClick={() => {
                        mutateActivePack((p) => restoreAllVanillaInPack(p));
                        showStatus('ok', 'Restored all vanilla tanks, shapes, and types.');
                      }}
                      className="min-h-[36px] px-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-bold flex items-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Restore Vanilla
                    </button>
                  )}
                </div>
              </div>

              {activeShapes.length === 0 ? (
                <div className="p-8 text-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-sm text-slate-500">
                  No custom or editable shapes in this pack yet. Click <strong>+ New Shape</strong> to create one.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {activeShapes.map((shape) => (
                    <div
                      key={shape.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-8 h-8 rounded-lg border border-slate-400 shrink-0"
                          style={{ backgroundColor: shape.color, opacity: shape.opacity ?? 1 }}
                        />
                        <div className="min-w-0 text-xs">
                          <div className="font-bold truncate">{shape.name}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            HP {shape.hp} · Size {shape.radius}
                            {shape.rarityOneIn ? ` · ${formatRarityOneIn(shape.rarityOneIn)}` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        {onOpenShapeEditor && (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenShapeEditor(shape);
                              onClose();
                            }}
                            className="min-h-[34px] px-2.5 rounded bg-sky-600 text-white text-xs font-semibold"
                          >
                            Edit
                          </button>
                        )}
                        {shape.replacesStockKind && (
                          <button
                            type="button"
                            onClick={() => {
                              mutateActivePack((p) => restoreVanillaShapeInPack(p, shape.replacesStockKind!));
                              showStatus('ok', `Restored baseline "${shape.name}".`);
                            }}
                            className="min-w-[34px] min-h-[34px] rounded border border-amber-500/40 text-amber-600 flex items-center justify-center"
                            title="Restore Vanilla Shape"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => mutateActivePack((p) => deleteShapeFromPack(p, shape.id))}
                          className="min-w-[34px] min-h-[34px] rounded border border-red-300 dark:border-red-900/60 text-red-500 flex items-center justify-center"
                          title="Delete Shape"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'types' && (
            <div className="space-y-4">
              {activePack && (
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
                  <input
                    type="text"
                    value={newTypeName}
                    onChange={(e) => setNewTypeName(e.target.value)}
                    placeholder="Type Name"
                    maxLength={32}
                    className="col-span-2 min-h-[36px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <input
                    type="color"
                    value={newTypeColor}
                    onChange={(e) => setNewTypeColor(e.target.value)}
                    className="h-[36px] w-full rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                  />
                  <input
                    type="number"
                    step={0.1}
                    min={0.1}
                    value={newTypeHpMult}
                    onChange={(e) => setNewTypeHpMult(Number(e.target.value))}
                    placeholder="HP ×"
                    title="Health Multiplier"
                    className="min-h-[36px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                  <input
                    type="number"
                    step={0.5}
                    min={0.1}
                    value={newTypeXpMult}
                    onChange={(e) => setNewTypeXpMult(Number(e.target.value))}
                    placeholder="XP ×"
                    title="XP Multiplier"
                    className="min-h-[36px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleAddType}
                    className="min-h-[36px] px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold"
                  >
                    + Add
                  </button>
                  <label className="col-span-1 sm:col-span-3 flex items-center gap-2 text-[11px]">
                    <span className="text-slate-500">Rarity 1 in:</span>
                    <input
                      type="number"
                      min={1}
                      value={newTypeRarity}
                      onChange={(e) => setNewTypeRarity(Number(e.target.value))}
                      className="flex-1 min-h-[32px] px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                    />
                  </label>
                  <label className="col-span-1 sm:col-span-3 flex items-center gap-2 text-[11px]">
                    <span className="text-slate-500">Effect:</span>
                    <select
                      value={newTypeEffect}
                      onChange={(e) => setNewTypeEffect(e.target.value as ShapeTypeVisualEffect)}
                      className="flex-1 min-h-[32px] px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      <option value="sparkle">Sparkle</option>
                      <option value="shiny_pulse">Shiny Pulse</option>
                      <option value="legendary_aura">Legendary Aura</option>
                      <option value="rainbow_cycle">Rainbow Cycle</option>
                      <option value="ring">Ring</option>
                      <option value="none">None</option>
                    </select>
                  </label>
                </div>
              )}

              <div className="space-y-2">
                {activeTypes.map((t) => (
                  <div
                    key={t.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-7 h-7 rounded-full border border-slate-400 shrink-0"
                        style={{
                          background:
                            t.visualEffect === 'rainbow_cycle'
                              ? 'linear-gradient(135deg,#f43f5e,#facc15,#22c55e,#38bdf8,#a855f7)'
                              : t.color,
                        }}
                      />
                      <div className="min-w-0">
                        <div className="font-bold flex items-center gap-2">
                          <span>{t.name}</span>
                          <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300">
                            {formatRarityOneIn(t.rarityOneIn)}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {t.healthMultiplier}× HP · +{Math.round((t.xpMultiplier - 1) * 100).toLocaleString()}% XP · {t.visualEffect}
                        </div>
                      </div>
                    </div>
                    {activePack && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            mutateActivePack((p) => addOrUpdateTypeInPack(p, { ...t, enabled: !t.enabled }))
                          }
                          className={`min-h-[34px] px-2.5 rounded border font-semibold ${
                            t.enabled
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-300 dark:border-slate-700 text-slate-500'
                          }`}
                        >
                          {t.enabled ? 'Active' : 'Disabled'}
                        </button>
                        {t.isBuiltIn ? (
                          <button
                            type="button"
                            onClick={() => mutateActivePack((p) => restoreVanillaTypeInPack(p, t.id))}
                            className="min-w-[34px] min-h-[34px] rounded border border-amber-500/40 text-amber-600 flex items-center justify-center"
                            title="Reset built-in Type"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => mutateActivePack((p) => deleteTypeFromPack(p, t.id))}
                            className="min-w-[34px] min-h-[34px] rounded border border-red-300 dark:border-red-900/60 text-red-500 flex items-center justify-center"
                            title="Delete Type"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'content' && (
            <div className="space-y-4">
              {!activePack ? (
                <div className="p-8 text-center text-sm text-slate-500">Select or create a Game Pack first.</div>
              ) : (
                <>
                  <p className="text-xs text-slate-500">
                    Choose which content categories from <strong>{activePack.name}</strong> are enabled when playing locally or hosting a server.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {([
                      ['tanks', 'Custom Tanks', 'Include custom tank classes and trees'],
                      ['shapes', 'Custom Shapes', 'Include edited vanilla & custom shapes'],
                      ['types', 'Shape Types', 'Include Shiny, Legendary, Rainbow & custom Types'],
                      ['upgrades', 'Upgrade Trees', 'Enable custom upgrade path links'],
                    ] as const).map(([key, title, desc]) => (
                      <label
                        key={key}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-start gap-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
                      >
                        <input
                          type="checkbox"
                          checked={contentToggles[key]}
                          onChange={() => toggleContent(key)}
                          className="mt-1 accent-sky-600"
                        />
                        <div>
                          <div className="text-sm font-bold">{title}</div>
                          <div className="text-xs text-slate-500">{desc}</div>
                        </div>
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      mutateActivePack((p) => restoreAllVanillaInPack(p));
                      showStatus('ok', 'Restored all protected vanilla tanks, shapes, and Types.');
                    }}
                    className="min-h-[40px] px-4 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-bold flex items-center gap-2"
                  >
                    <RotateCcw className="w-4 h-4" /> Restore All Vanilla Defaults in This Pack
                  </button>
                </>
              )}
            </div>
          )}

          {tab === 'replace' && (
            <div className="space-y-4">
              {!activePack ? (
                <div className="p-8 text-center text-sm text-slate-500">Create or select an active Game Pack first.</div>
              ) : (
                <>
                  <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      Replacing a tank updates all upgrade tree links inside &ldquo;{activePack.name}&rdquo; so zero orphaned references remain.
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold mb-1.5">Target Tank to Replace</label>
                      <select
                        value={replaceTargetId}
                        onChange={(e) => setReplaceTargetId(e.target.value)}
                        className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      >
                        <option value="">Select target tank...</option>
                        {allTargetOptions.map((o) => (
                          <option key={`t_${o.id}`} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1.5">Replacement Tank</label>
                      <select
                        value={replacementId}
                        onChange={(e) => setReplacementId(e.target.value)}
                        className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      >
                        <option value="">Select replacement tank...</option>
                        {allTargetOptions
                          .filter((o) => o.id !== replaceTargetId)
                          .map((o) => (
                            <option key={`r_${o.id}`} value={o.id}>
                              {o.label}
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>
                  <label className="flex items-center gap-2.5 min-h-[42px] px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 cursor-pointer text-sm">
                    <input
                      type="checkbox"
                      checked={preserveOriginal}
                      onChange={(e) => setPreserveOriginal(e.target.checked)}
                      className="w-4 h-4 accent-sky-600"
                    />
                    Keep original custom tank as a standalone backup duplicate
                  </label>
                  <button
                    type="button"
                    disabled={!replaceTargetId || !replacementId || replaceTargetId === replacementId}
                    onClick={() => setConfirmReplaceOpen(true)}
                    className="min-h-[42px] px-5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-sm font-bold flex items-center gap-2"
                  >
                    <Replace className="w-4 h-4" /> Review &amp; Replace Tank
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {confirmReplaceOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/75 p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4">
            <h3 className="text-base font-bold">Confirm Tank Replacement</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Replace <strong className="text-slate-900 dark:text-white">{targetName}</strong> with{' '}
              <strong className="text-sky-600 dark:text-sky-400">{repName}</strong> in &ldquo;{activePack?.name}&rdquo;?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmReplaceOpen(false)}
                className="min-h-[40px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReplace}
                className="min-h-[40px] px-4 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-bold"
              >
                Confirm Replace
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
