import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  Copy,
  Download,
  FolderPlus,
  Layers,
  Pencil,
  Plus,
  Replace,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  PACK_STORAGE_LIMIT_BYTES,
  copyTankBlueprint,
  createPack,
  deletePackFromList,
  deleteTankFromPack,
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
  toggleStarterTank,
} from '../game/packs.ts';
import { ALL_TANK_LIST } from '../game/tanks.ts';
import type { PlayerSaveData, TankClassConfig, TankPack } from '../types/game.ts';

interface PackManagerModalProps {
  save: PlayerSaveData;
  onUpdateSave: (updater: (prev: PlayerSaveData) => PlayerSaveData) => void;
  onSelectTankForEdit?: (tank: TankClassConfig) => void;
  initialTab?: 'packs' | 'tanks' | 'replace';
  initialReplaceTargetId?: string | null;
  onClose: () => void;
}

export const PackManagerModal: React.FC<PackManagerModalProps> = ({
  save,
  onUpdateSave,
  onSelectTankForEdit,
  initialTab = 'packs',
  initialReplaceTargetId = null,
  onClose,
}) => {
  const [tab, setTab] = useState<'packs' | 'tanks' | 'replace'>(initialTab);
  const [newPackName, setNewPackName] = useState('');
  const [newPackDesc, setNewPackDesc] = useState('');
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

  const importInputRef = useRef<HTMLInputElement | null>(null);

  const activePack = useMemo(
    () => save.packs.find((p) => p.id === save.activePackId) ?? save.packs[0] ?? null,
    [save.packs, save.activePackId],
  );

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
      };
    });
  };

  const handleCreatePack = () => {
    const name = newPackName.trim() || `Pack ${save.packs.length + 1}`;
    const created = createPack(name, newPackDesc);
    syncPackUpdate([...save.packs, created], created.id);
    setNewPackName('');
    setNewPackDesc('');
    showStatus('ok', `Created pack "${created.name}".`);
  };

  const handleDuplicatePack = (pack: TankPack) => {
    const dup = duplicatePack(pack);
    syncPackUpdate([...save.packs, dup], dup.id);
    showStatus('ok', `Duplicated "${pack.name}" as "${dup.name}".`);
  };

  const handleDeletePack = (pack: TankPack) => {
    const res = deletePackFromList(save.packs, pack.id);
    syncPackUpdate(res.packs, res.nextActiveId);
    showStatus('ok', `Deleted pack "${pack.name}".`);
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
    a.download = `${pack.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'tank_pack'}.httospack.json`;
    a.click();
    URL.revokeObjectURL(url);
    showStatus('ok', `Exported "${pack.name}".`);
  };

  const handleImportPackFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = importPackJson(String(reader.result ?? ''), save.packs);
      if (!res.ok || !res.pack) {
        showStatus('err', res.error || 'Failed to import pack.');
        return;
      }
      syncPackUpdate([...save.packs, res.pack], res.pack.id);
      const remapNote = res.remappedIds ? ` (${res.remappedIds} duplicate IDs safely remapped)` : '';
      showStatus('ok', `Imported "${res.pack.name}" with ${res.pack.tanks.length} tanks${remapNote}.`);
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
    showStatus('ok', 'Pack renamed.');
  };

  const handleTankRenameSave = (tankId: string) => {
    if (!activePack) return;
    if (!editingTankName.trim()) {
      setEditingTankId(null);
      return;
    }
    const updated = renameTankInPack(activePack, tankId, editingTankName);
    syncPackUpdate(save.packs.map((p) => (p.id === activePack.id ? updated : p)));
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-2 sm:p-4">
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="flex items-center gap-2.5 min-w-0">
            <Layers className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-bold truncate">Custom Tank Packs</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Storage: <span className="font-mono tabular-nums font-semibold">{formatBytes(totalBytes)}</span> /{' '}
                {formatBytes(PACK_STORAGE_LIMIT_BYTES)} ({storagePct}%)
              </p>
            </div>
          </div>
          <div className="w-24 sm:w-32 h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden shrink-0 hidden sm:block">
            <div
              className={`h-full transition-all ${storagePct > 85 ? 'bg-red-500' : storagePct > 65 ? 'bg-amber-500' : 'bg-sky-500'}`}
              style={{ width: `${storagePct}%` }}
            />
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close Pack Manager"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 px-4 py-2 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
          {([
            ['packs', `Packs (${save.packs.length})`],
            ['tanks', `Active Pack Tanks (${activePack?.tanks.length ?? 0})`],
            ['replace', 'Replace Tank'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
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
              {/* Create + Import Bar */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                <input
                  type="text"
                  value={newPackName}
                  onChange={(e) => setNewPackName(e.target.value)}
                  placeholder="New pack name"
                  maxLength={48}
                  className="md:col-span-4 min-h-[44px] px-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm"
                />
                <input
                  type="text"
                  value={newPackDesc}
                  onChange={(e) => setNewPackDesc(e.target.value)}
                  placeholder="Optional description"
                  maxLength={200}
                  className="md:col-span-4 min-h-[44px] px-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm"
                />
                <button
                  type="button"
                  onClick={handleCreatePack}
                  className="md:col-span-2 min-h-[44px] px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <FolderPlus className="w-4 h-4" /> Create
                </button>
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="md:col-span-2 min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Upload className="w-4 h-4" /> Import
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept=".json,.httospack.json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleImportPackFile(file);
                    e.target.value = '';
                  }}
                />
              </div>

              {/* Pack List */}
              {save.packs.length === 0 ? (
                <div className="p-8 text-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-sm text-slate-500">
                  No custom tank packs yet. Create one above or import a `.httospack.json` file.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {save.packs.map((pack) => {
                    const isActive = activePack?.id === pack.id;
                    const isLoaded = save.loadedPackIds.includes(pack.id);
                    const bytes = estimatePackBytes(pack);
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
                          <div className="min-w-0 flex-1">
                            {editingPackId === pack.id ? (
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  value={editingPackName}
                                  onChange={(e) => setEditingPackName(e.target.value)}
                                  className="min-h-[40px] px-2.5 rounded border border-sky-500 bg-white dark:bg-slate-950 text-sm font-semibold"
                                  autoFocus
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') handleRenamePackSave(pack.id);
                                    if (e.key === 'Escape') setEditingPackId(null);
                                  }}
                                />
                                <button
                                  type="button"
                                  onClick={() => handleRenamePackSave(pack.id)}
                                  className="min-w-[40px] min-h-[40px] rounded bg-sky-600 text-white flex items-center justify-center"
                                >
                                  <Check className="w-4 h-4" />
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-sm truncate">{pack.name}</span>
                                <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                  {pack.tanks.length} tank{pack.tanks.length === 1 ? '' : 's'}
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

                          <div className="flex items-center gap-1.5 flex-wrap">
                            {!isActive && (
                              <button
                                type="button"
                                onClick={() => syncPackUpdate(save.packs, pack.id)}
                                className="min-h-[40px] px-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold"
                              >
                                Switch
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleToggleLoaded(pack.id)}
                              className={`min-h-[40px] px-2.5 rounded-lg border text-xs font-semibold ${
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
                              className="min-w-[40px] min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="Rename Pack"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicatePack(pack)}
                              className="min-w-[40px] min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="Duplicate Pack"
                            >
                              <Copy className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExportPack(pack)}
                              className="min-w-[40px] min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="Export JSON"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePack(pack)}
                              className="min-w-[40px] min-h-[40px] rounded-lg border border-red-300 dark:border-red-900/60 text-red-600 dark:text-red-400 flex items-center justify-center hover:bg-red-50 dark:hover:bg-red-950/30"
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
                <span className="font-semibold text-sky-900 dark:text-sky-200">
                  Copy a Tank from Defaults
                </span>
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
                        const created = createPack('My Custom Tanks', 'Custom tanks copied from defaults.');
                        const res = pasteTankIntoPack(created, copyTankBlueprint(stock));
                        syncPackUpdate([...save.packs, res.pack], res.pack.id);
                        showStatus('ok', `Created "${created.name}" and copied "${res.created.name}".`);
                      } else {
                        const res = pasteTankIntoPack(activePack, copyTankBlueprint(stock));
                        syncPackUpdate(save.packs.map((p) => (p.id === activePack.id ? res.pack : p)));
                        showStatus('ok', `Copied "${res.created.name}" from Defaults into "${activePack.name}".`);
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
                <div className="p-8 text-center text-sm text-slate-500">Create or select a pack first.</div>
              ) : activePack.tanks.length === 0 ? (
                <div className="p-8 text-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-sm text-slate-500">
                  Pack &ldquo;{activePack.name}&rdquo; has no tanks yet. Copy a tank from Defaults above or save a tank in the editor to add it here.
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
                                  className="min-h-[40px] px-2.5 rounded border border-sky-500 bg-white dark:bg-slate-950 text-sm font-semibold"
                                  autoFocus
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') handleTankRenameSave(tank.id);
                                    if (e.key === 'Escape') setEditingTankId(null);
                                  }}
                                />
                                <button
                                  type="button"
                                  onClick={() => handleTankRenameSave(tank.id)}
                                  className="min-w-[40px] min-h-[40px] rounded bg-sky-600 text-white flex items-center justify-center"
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
                                {tank.replacesStockId && (
                                  <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-700 dark:text-purple-300">
                                    Replaces {tank.replacesStockId}
                                  </span>
                                )}
                              </div>
                            )}
                            <p className="text-xs text-slate-500 mt-0.5">
                              {tank.barrels.length} barrel{tank.barrels.length === 1 ? '' : 's'} ·{' '}
                              {tank.decorativeParts?.length ?? 0} deco · Parents: {tank.parentIds.length} · Upgrades: {tank.upgradesTo.length}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            {onSelectTankForEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectTankForEdit(tank);
                                  onClose();
                                }}
                                className="min-h-[40px] px-2.5 rounded-lg bg-sky-600 text-white text-xs font-semibold"
                              >
                                Edit
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                const updated = toggleStarterTank(activePack, tank.id);
                                syncPackUpdate(save.packs.map((p) => (p.id === activePack.id ? updated : p)));
                              }}
                              className={`min-h-[40px] px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1 ${
                                isStarter
                                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                  : 'border-slate-300 dark:border-slate-700'
                              }`}
                              title="Toggle Starter Tank"
                            >
                              <Star className="w-3.5 h-3.5" /> Starter
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTankId(tank.id);
                                setEditingTankName(tank.name);
                              }}
                              className="min-w-[40px] min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 flex items-center justify-center"
                              title="Rename"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const res = duplicateTankInPack(activePack, tank.id);
                                syncPackUpdate(save.packs.map((p) => (p.id === activePack.id ? res.pack : p)));
                                showStatus('ok', `Duplicated "${tank.name}".`);
                              }}
                              className="min-w-[40px] min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 flex items-center justify-center"
                              title="Duplicate"
                            >
                              <Copy className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReplaceTargetId(tank.id);
                                setTab('replace');
                              }}
                              className="min-w-[40px] min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 flex items-center justify-center"
                              title="Replace Tank"
                            >
                              <Replace className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const updated = deleteTankFromPack(activePack, tank.id);
                                syncPackUpdate(save.packs.map((p) => (p.id === activePack.id ? updated : p)));
                                showStatus('ok', `Deleted "${tank.name}".`);
                              }}
                              className="min-w-[40px] min-h-[40px] rounded-lg border border-red-300 dark:border-red-900/60 text-red-600 dark:text-red-400 flex items-center justify-center"
                              title="Delete Tank"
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
                                const destId = e.target.value;
                                if (!destId) return;
                                const moved = moveTankToPack(save.packs, activePack.id, destId, tank.id);
                                syncPackUpdate(moved);
                                e.target.value = '';
                                showStatus('ok', `Moved "${tank.name}" to selected pack.`);
                              }}
                              className="min-h-[36px] px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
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
                                const destId = e.target.value;
                                if (!destId) return;
                                const copied = duplicateTankToPack(save.packs, destId, tank);
                                syncPackUpdate(copied.packs);
                                e.target.value = '';
                                showStatus('ok', `Copied "${tank.name}" into selected pack.`);
                              }}
                              className="min-h-[36px] px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            >
                              <option value="">Duplicate into pack...</option>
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

          {tab === 'replace' && (
            <div className="space-y-4">
              {!activePack ? (
                <div className="p-8 text-center text-sm text-slate-500">Create or select an active pack first.</div>
              ) : (
                <>
                  <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      Replacing a tank updates all upgrade tree links (`parentIds`, `upgradesTo`, and `starterTankIds`) inside the active pack
                      &ldquo;{activePack.name}&rdquo; so zero orphaned references remain. Replacing a stock tank creates a pack-scoped override without altering the built-in class globally.
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold mb-1.5">Target Tank to Replace</label>
                      <select
                        value={replaceTargetId}
                        onChange={(e) => setReplaceTargetId(e.target.value)}
                        className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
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
                        className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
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

                  <label className="flex items-center gap-2.5 min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 cursor-pointer text-sm">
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
                    className="min-h-[44px] px-5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-sm font-bold flex items-center gap-2"
                  >
                    <Replace className="w-4 h-4" /> Review &amp; Replace Tank
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Confirmation Dialog */}
      {confirmReplaceOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/75 p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4">
            <h3 className="text-base font-bold">Confirm Tank Replacement</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Replace <strong className="text-slate-900 dark:text-white">{targetName}</strong> with{' '}
              <strong className="text-sky-600 dark:text-sky-400">{repName}</strong> in pack &ldquo;{activePack?.name}&rdquo;?
              All parent, upgrade, and starter references will be updated cleanly.
              {preserveOriginal ? ' The original custom tank will be preserved as a backup duplicate.' : ''}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmReplaceOpen(false)}
                className="min-h-[44px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReplace}
                className="min-h-[44px] px-4 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-bold"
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
