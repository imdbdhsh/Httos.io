import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Copy,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  FolderPlus,
  Grid3x3,
  Layers,
  Lock,
  Maximize2,
  Package,
  PanelLeft,
  PanelRight,
  Play,
  Plus,
  Redo2,
  Replace,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Unlock,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  ALL_STAT_DEFINITIONS,
  HARD_MAX_PLAYER_LEVEL,
  MAX_CUSTOM_STAT_CAP,
  MIN_CUSTOM_STAT_CAP,
  PROGRESSION_TIERS,
  TEAM_COLORS,
  getStatCapForTank,
} from '../game/constants.ts';
import {
  DEFAULT_PACK_ID,
  DEFAULT_PACK_NAME,
  PACK_STORAGE_LIMIT_BYTES,
  addTankToPack,
  addUpgradeLink,
  createPack,
  estimateTotalStorageBytes,
  formatBytes,
  removeUpgradeLink,
  toggleStarterTank,
} from '../game/packs.ts';
import { darkenHexColor } from '../game/physics.ts';
import {
  drawBarrel,
  drawBulletShape,
  drawDecorativePart,
  drawMedicPlusIcon,
  drawTankBodyShape,
  drawTankPreview,
  drawTankTextDecorations,
  drawTurretMiniTank,
} from '../game/renderer.ts';
import {
  ALL_TANK_LIST,
  createDefaultTankBarrelTemplate,
  createDefaultTankTurret,
  createDefaultTurretBarrels,
  getEffectiveTurretBarrels,
  validateAndSanitizeTankConfig,
} from '../game/tanks.ts';
import { TankPowersSection } from './TankPowersSection.tsx';
import type {
  AbilityActivation,
  AbilityType,
  BarrelConfig,
  BarrelShape,
  BodyShape,
  BulletShape,
  DecorativePart,
  DecorativeShape,
  LayerGroup,
  PlayerSaveData,
  ProjectileType,
  StatKey,
  TankAbilityConfig,
  TankClassConfig,
  TankTextDecoration,
  WeaponBehavior,
} from '../types/game.ts';
import { PackManagerModal } from './PackManagerModal.tsx';

interface TankEditorProps {
  save: PlayerSaveData;
  draft: TankClassConfig | null;
  onDraftChange: (next: TankClassConfig) => void;
  onUpdateSave: (updater: (prev: PlayerSaveData) => PlayerSaveData) => void;
  onTestTank: (config: TankClassConfig) => void;
  onBack: () => void;
}

type SelectionRef =
  | { kind: 'body' }
  | { kind: 'barrel'; id: string }
  | { kind: 'deco'; id: string }
  | { kind: 'text'; id: string }
  | null;

type DragMode =
  | { type: 'pan'; startX: number; startY: number; origPanX: number; origPanY: number }
  | { type: 'move'; sel: { kind: 'barrel' | 'deco' | 'text'; id: string }; startWX: number; startWY: number; origX: number; origY: number }
  | { type: 'resize'; sel: { kind: 'barrel' | 'deco'; id: string }; origLen: number; origW: number }
  | { type: 'rotate'; sel: { kind: 'barrel' | 'deco'; id: string } };

const MAX_UNDO = 40;

function genId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function isTurretLayer(b: BarrelConfig): boolean {
  return Boolean(b.isAutoTurret || b.shape === 'auto_turret');
}

function makeDefaultBarrel(id: string, patch: Partial<BarrelConfig> = {}): BarrelConfig {
  return {
    id,
    angleOffset: 0,
    offsetX: 0,
    offsetY: 0,
    length: 46,
    width: 20,
    shape: 'rect',
    delay: 0,
    projectileType: 'bullet',
    weaponBehavior: 'standard',
    damageMultiplier: 1.15,
    reloadTime: 0.38,
    bulletSpeed: 580,
    bulletSize: 10,
    bulletLifespan: 2.1,
    penetration: 16,
    recoil: 28,
    spread: 0.03,
    burstCount: 1,
    projectileCount: 1,
    autoFire: false,
    maxDrones: 4,
    visible: true,
    locked: false,
    ...patch,
  };
}

function makeDefaultDecoPart(shape: DecorativeShape = 'ring'): DecorativePart {
  return {
    id: genId('dec'),
    name: `${shape.charAt(0).toUpperCase() + shape.slice(1)} Part`,
    shape,
    offsetX: 0,
    offsetY: 0,
    width: shape === 'rect' ? 36 : 26,
    height: shape === 'rect' ? 12 : 26,
    rotation: 0,
    color: '#e2e8f0',
    strokeColor: '#334155',
    strokeWidth: 2,
    opacity: 0.9,
    zIndex: 1,
    visible: true,
    locked: false,
  };
}

function makeDefaultCustomTank(packId?: string): TankClassConfig {
  return {
    id: genId('custom'),
    name: 'Custom Tank',
    description: 'Custom tank design.',
    tier: 3,
    unlockLevel: 1,
    parentIds: [],
    upgradesTo: [],
    bodyShape: 'hexagon',
    bodySize: 25,
    speedMultiplier: 1.05,
    healthMultiplier: 1.1,
    regenMultiplier: 1,
    bodyDamageMultiplier: 1,
    reloadMultiplier: 1,
    bulletDamageMultiplier: 1,
    bulletSpeedMultiplier: 1,
    bulletPenetrationMultiplier: 1,
    bulletSizeMultiplier: 1,
    droneCountBonus: 0,
    droneSpeedMultiplier: 1,
    healingPowerMultiplier: 1,
    fovMultiplier: 1.08,
    stealthFactor: 0,
    barrels: [makeDefaultBarrel(genId('b'), { label: 'Main Cannon' })],
    decorativeParts: [],
    layerGroups: [],
    abilities: [],
    isCustom: true,
    packId,
    bodyLabel: 'Hull Body',
    bodyLocked: false,
    bodyVisible: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

function barrelBoxCorners(b: BarrelConfig): { tipX: number; tipY: number; rotX: number; rotY: number; cx: number; cy: number } {
  const cos = Math.cos(b.angleOffset);
  const sin = Math.sin(b.angleOffset);
  const localTipX = b.offsetX + b.length;
  const localTipY = b.offsetY;
  const localCx = b.offsetX + b.length * 0.5;
  const localCy = b.offsetY;
  const localRotX = b.offsetX + b.length + 22;
  const localRotY = b.offsetY;
  return {
    tipX: localTipX * cos - localTipY * sin,
    tipY: localTipX * sin + localTipY * cos,
    rotX: localRotX * cos - localRotY * sin,
    rotY: localRotX * sin + localRotY * cos,
    cx: localCx * cos - localCy * sin,
    cy: localCx * sin + localCy * cos,
  };
}

function decoHandles(d: DecorativePart): { resizeX: number; resizeY: number; rotX: number; rotY: number } {
  const cos = Math.cos(d.rotation);
  const sin = Math.sin(d.rotation);
  const hw = d.width * 0.5;
  const hh = d.height * 0.5;
  return {
    resizeX: d.offsetX + hw * cos - hh * sin,
    resizeY: d.offsetY + hw * sin + hh * cos,
    rotX: d.offsetX + (hw + 20) * cos,
    rotY: d.offsetY + (hw + 20) * sin,
  };
}

function hitTestBarrel(b: BarrelConfig, wx: number, wy: number): boolean {
  if (b.isAutoTurret || b.shape === 'auto_turret') {
    const cos = Math.cos(b.angleOffset);
    const sin = Math.sin(b.angleOffset);
    const tx = cos * b.offsetX - sin * b.offsetY;
    const ty = sin * b.offsetX + cos * b.offsetY;
    const hitR = Math.max(12, (b.turretSize ?? 12) * 1.24 + 5);
    return Math.hypot(wx - tx, wy - ty) <= hitR;
  }
  const cos = Math.cos(-b.angleOffset);
  const sin = Math.sin(-b.angleOffset);
  const lx = wx * cos - wy * sin;
  const ly = wx * sin + wy * cos;
  return lx >= b.offsetX - 6 && lx <= b.offsetX + b.length + 6 && Math.abs(ly - b.offsetY) <= Math.max(12, b.width * 0.6 + 6);
}

function hitTestDeco(d: DecorativePart, wx: number, wy: number): boolean {
  const dx = wx - d.offsetX;
  const dy = wy - d.offsetY;
  const cos = Math.cos(-d.rotation);
  const sin = Math.sin(-d.rotation);
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;
  return Math.abs(lx) <= Math.max(12, d.width * 0.5 + 6) && Math.abs(ly) <= Math.max(12, d.height * 0.5 + 6);
}

export const TankEditor: React.FC<TankEditorProps> = ({
  save,
  draft,
  onDraftChange,
  onUpdateSave,
  onTestTank,
  onBack,
}) => {
  const activePack = useMemo(
    () => save.packs.find((p) => p.id === save.activePackId) ?? save.packs[0] ?? null,
    [save.packs, save.activePackId],
  );

  const [tank, setTank] = useState<TankClassConfig>(() => {
    if (draft) return structuredClone(draft);
    const first = activePack?.tanks[0];
    if (first) return structuredClone(first);
    return makeDefaultCustomTank(activePack?.id);
  });

  const [undoStack, setUndoStack] = useState<TankClassConfig[]>([]);
  const [redoStack, setRedoStack] = useState<TankClassConfig[]>([]);
  const [saveState, setSaveState] = useState<'saved' | 'dirty'>('saved');

  // Selection & sidebars
  const [selection, setSelection] = useState<SelectionRef>(() =>
    tank.barrels[0] ? { kind: 'barrel', id: tank.barrels[0].id } : { kind: 'body' },
  );
  const [selectedTurretBarrelId, setSelectedTurretBarrelId] = useState<string | null>(null);
  const [leftTab, setLeftTab] = useState<'layers' | 'library'>('layers');
  const [leftOpen, setLeftOpen] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 900 : true));
  const [rightOpen, setRightOpen] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 1024 : true));
  const [packModalOpen, setPackModalOpen] = useState(false);
  const [packModalTab, setPackModalTab] = useState<'packs' | 'tanks' | 'replace'>('packs');
  const [statusNote, setStatusNote] = useState<string | null>(null);

  // Canvas view state
  const [zoom, setZoom] = useState(2.2);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [showGrid, setShowGrid] = useState(true);
  const [showSymmetry, setShowSymmetry] = useState(true);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; sel: { kind: 'barrel' | 'deco'; id: string } } | null>(null);

  // Property section accordions
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    transform: true,
    appearance: true,
    combat: true,
    barrelPowers: false,
    turretPowers: false,
    subBarrelPowers: false,
    stats: false,
    upgrades: false,
    powers: true,
    abilities: false,
    progression: true,
  });
  const [pendingImportTank, setPendingImportTank] = useState<TankClassConfig | null>(null);

  // Inline layer rename
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const miniPreviewRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);

  // Pointer & multitouch gesture refs
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragRef = useRef<DragMode | null>(null);
  const pinchRef = useRef<{ dist: number; zoom: number; midX: number; midY: number; panX: number; panY: number } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; selKey: string }>({ time: 0, selKey: '' });
  const undoSnapshotRef = useRef<TankClassConfig | null>(null);

  const storageBytes = useMemo(() => estimateTotalStorageBytes(save.packs), [save.packs]);
  const storagePct = Math.min(100, Math.round((storageBytes / PACK_STORAGE_LIMIT_BYTES) * 100));

  // Keep draft synced upstream
  useEffect(() => {
    onDraftChange(tank);
  }, [tank, onDraftChange]);

  const flashNote = useCallback((msg: string) => {
    setStatusNote(msg);
    window.setTimeout(() => setStatusNote((prev) => (prev === msg ? null : prev)), 2500);
  }, []);

  const commitTank = useCallback((updater: (prev: TankClassConfig) => TankClassConfig, pushHistory = true) => {
    setTank((prev) => {
      if (pushHistory) {
        setUndoStack((s) => [...s.slice(-(MAX_UNDO - 1)), structuredClone(prev)]);
        setRedoStack([]);
      }
      const next = updater(structuredClone(prev));
      next.updatedAt = Date.now();
      return next;
    });
    setSaveState('dirty');
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [...r, structuredClone(tank)]);
      setTank(last);
      setSaveState('dirty');
      return prev.slice(0, -1);
    });
  }, [tank]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setUndoStack((u) => [...u, structuredClone(tank)]);
      setTank(last);
      setSaveState('dirty');
      return prev.slice(0, -1);
    });
  }, [tank]);

  // Keyboard shortcuts: Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y, Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (e.key === 'Escape') {
        setContextMenu(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo, handleRedo]);

  const handleSaveToPack = useCallback(
    (tankToSave: TankClassConfig = tank) => {
      const sanitized = validateAndSanitizeTankConfig(tankToSave);
      if (!sanitized.valid || !sanitized.config) {
        flashNote(sanitized.error || 'Invalid tank configuration');
        return false;
      }
      const cfg = sanitized.config;
      onUpdateSave((prev) => {
        let packs = [...prev.packs];
        let targetPackId = prev.activePackId && packs.some((p) => p.id === prev.activePackId) ? prev.activePackId : packs[0]?.id ?? null;
        if (!targetPackId) {
          const created = createPack(DEFAULT_PACK_NAME, 'Your custom tank pack.', [], DEFAULT_PACK_ID);
          packs = [created];
          targetPackId = created.id;
        }
        packs = packs.map((p) => (p.id === targetPackId ? addTankToPack(p, { ...cfg, packId: targetPackId }) : p));
        const active = packs.find((p) => p.id === targetPackId);
        return {
          ...prev,
          packs,
          activePackId: targetPackId,
          loadedPackIds: Array.from(new Set([...prev.loadedPackIds, targetPackId])),
          customTanks: active ? active.tanks : [],
        };
      });
      setSaveState('saved');
      flashNote(`Saved "${cfg.name}" to pack`);
      return true;
    },
    [tank, onUpdateSave, flashNote],
  );

  const handleFitToScreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const minDim = Math.min(el.clientWidth, el.clientHeight);
    let maxReach = tank.bodySize * 1.6;
    for (const b of tank.barrels) {
      maxReach = Math.max(maxReach, Math.hypot(b.offsetX + b.length, b.offsetY) + b.width * 0.5);
    }
    for (const d of tank.decorativeParts ?? []) {
      maxReach = Math.max(maxReach, Math.hypot(d.offsetX, d.offsetY) + Math.max(d.width, d.height) * 0.5);
    }
    const nextZoom = Math.max(0.6, Math.min(4.5, (minDim * 0.34) / Math.max(24, maxReach)));
    setZoom(Number(nextZoom.toFixed(2)));
    setPan({ x: 0, y: 0 });
  }, [tank]);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return { wx: 0, wy: 0, sx: 0, sy: 0 };
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const wx = (sx - rect.width / 2 - pan.x) / zoom;
      const wy = (sy - rect.height / 2 - pan.y) / zoom;
      return { wx, wy, sx, sy };
    },
    [pan, zoom],
  );

  // Canvas rendering
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const isDark = document.documentElement.dataset.theme === 'dark';
      ctx.save();
      ctx.scale(dpr, dpr);

      // Neutral canvas backdrop
      ctx.fillStyle = isDark ? '#0b1120' : '#f1f5f9';
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.translate(w / 2 + pan.x, h / 2 + pan.y);
      ctx.scale(zoom, zoom);

      // Optional grid
      if (showGrid) {
        const step = 10;
        const halfW = w / (2 * zoom) + Math.abs(pan.x / zoom) + step * 2;
        const halfH = h / (2 * zoom) + Math.abs(pan.y / zoom) + step * 2;
        ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)';
        ctx.lineWidth = 1 / zoom;
        ctx.beginPath();
        for (let gx = Math.floor(-halfW / step) * step; gx <= halfW; gx += step) {
          ctx.moveTo(gx, -halfH);
          ctx.lineTo(gx, halfH);
        }
        for (let gy = Math.floor(-halfH / step) * step; gy <= halfH; gy += step) {
          ctx.moveTo(-halfW, gy);
          ctx.lineTo(halfW, gy);
        }
        ctx.stroke();

        // Axes
        ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.32)' : 'rgba(15,23,42,0.22)';
        ctx.lineWidth = 1.25 / zoom;
        ctx.beginPath();
        ctx.moveTo(-halfW, 0);
        ctx.lineTo(halfW, 0);
        ctx.moveTo(0, -halfH);
        ctx.lineTo(0, halfH);
        ctx.stroke();
      }

      // Symmetry guide (vertical & horizontal facing cue)
      if (showSymmetry) {
        ctx.save();
        ctx.strokeStyle = isDark ? 'rgba(56,189,248,0.45)' : 'rgba(2,132,199,0.42)';
        ctx.lineWidth = 1.5 / zoom;
        ctx.setLineDash([6 / zoom, 5 / zoom]);
        ctx.beginPath();
        ctx.moveTo(-160, 0);
        ctx.lineTo(160, 0);
        ctx.stroke();
        ctx.restore();
      }

      const hiddenGroups = new Set((tank.layerGroups ?? []).filter((g) => g.visible === false).map((g) => g.id));
      const sortedParts = [...(tank.decorativeParts ?? [])]
        .filter((p) => p.visible !== false && (!p.groupId || !hiddenGroups.has(p.groupId)))
        .sort((a, b) => a.zIndex - b.zIndex);

      // Decorative behind
      for (const p of sortedParts) {
        if (p.zIndex < 0) drawDecorativePart(ctx, p, 1, 0);
      }

      const col = TEAM_COLORS[save.selectedColor];
      const editorBodyFill = tank.color || col.fill;
      const editorBodyStroke = tank.outlineColor || col.stroke;

      // Non-turret barrels (behind hull)
      for (const b of tank.barrels) {
        if (b.visible === false || (b.groupId && hiddenGroups.has(b.groupId))) continue;
        if (b.isAutoTurret || b.shape === 'auto_turret') continue;
        drawBarrel(ctx, b, 1, 0, undefined, editorBodyStroke, editorBodyFill);
      }

      // Body
      if (tank.bodyVisible !== false) {
        ctx.fillStyle = editorBodyFill;
        ctx.strokeStyle = editorBodyStroke;
        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        drawTankBodyShape(ctx, tank.bodyShape, 0, 0, tank.bodySize, 0);
        ctx.fill();
        ctx.stroke();
      }

      // Healer '+' center indicator
      if (tank.isHealer && tank.bodyVisible !== false) {
        drawMedicPlusIcon(ctx, tank.bodySize, col.fill, editorBodyStroke);
      }

      // Mini-tank turrets sit ON TOP of the hull with a grey circle base below them
      for (const b of tank.barrels) {
        if (b.visible === false || (b.groupId && hiddenGroups.has(b.groupId))) continue;
        if (!b.isAutoTurret && b.shape !== 'auto_turret') continue;
        drawTurretMiniTank(ctx, b, 1, 0, undefined, editorBodyFill, editorBodyStroke);
      }

      // Decorative above
      for (const p of sortedParts) {
        if (p.zIndex >= 0) drawDecorativePart(ctx, p, 1, 0);
      }

      // Text / character decorations
      drawTankTextDecorations(ctx, tank.textDecorations, 1, 0);

      // Selection outline & interactive transform handles
      if (selection?.kind === 'body') {
        ctx.save();
        ctx.strokeStyle = '#0ea5e9';
        ctx.lineWidth = 2 / zoom;
        ctx.setLineDash([5 / zoom, 4 / zoom]);
        ctx.beginPath();
        ctx.arc(0, 0, tank.bodySize + 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (selection?.kind === 'barrel') {
        const b = tank.barrels.find((x) => x.id === selection.id);
        if (b && (b.isAutoTurret || b.shape === 'auto_turret')) {
          const cos = Math.cos(b.angleOffset);
          const sin = Math.sin(b.angleOffset);
          const tx = cos * b.offsetX - sin * b.offsetY;
          const ty = sin * b.offsetX + cos * b.offsetY;
          const r = Math.max(5, b.turretSize ?? 12) * 1.24 + 4;
          ctx.save();
          ctx.strokeStyle = '#0ea5e9';
          ctx.lineWidth = 2 / zoom;
          ctx.setLineDash([5 / zoom, 3 / zoom]);
          ctx.beginPath();
          ctx.arc(tx, ty, r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        } else if (b) {
          ctx.save();
          ctx.rotate(b.angleOffset);
          ctx.strokeStyle = '#0ea5e9';
          ctx.lineWidth = 2 / zoom;
          ctx.setLineDash([5 / zoom, 3 / zoom]);
          ctx.strokeRect(b.offsetX - 2, b.offsetY - b.width / 2 - 2, b.length + 4, b.width + 4);
          ctx.setLineDash([]);
          // Rotate stem
          ctx.beginPath();
          ctx.moveTo(b.offsetX + b.length, b.offsetY);
          ctx.lineTo(b.offsetX + b.length + 22, b.offsetY);
          ctx.stroke();
          ctx.restore();

          const hnd = barrelBoxCorners(b);
          // Resize handle (square)
          const hs = 8 / zoom;
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#0284c7';
          ctx.lineWidth = 2 / zoom;
          ctx.fillRect(hnd.tipX - hs, hnd.tipY - hs, hs * 2, hs * 2);
          ctx.strokeRect(hnd.tipX - hs, hnd.tipY - hs, hs * 2, hs * 2);

          // Rotate handle (circle)
          ctx.beginPath();
          ctx.arc(hnd.rotX, hnd.rotY, 8 / zoom, 0, Math.PI * 2);
          ctx.fillStyle = '#0ea5e9';
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2 / zoom;
          ctx.stroke();
        }
      } else if (selection?.kind === 'deco') {
        const d = tank.decorativeParts?.find((x) => x.id === selection.id);
        if (d) {
          ctx.save();
          ctx.translate(d.offsetX, d.offsetY);
          ctx.rotate(d.rotation);
          ctx.strokeStyle = '#8b5cf6';
          ctx.lineWidth = 2 / zoom;
          ctx.setLineDash([5 / zoom, 3 / zoom]);
          ctx.strokeRect(-d.width / 2 - 2, -d.height / 2 - 2, d.width + 4, d.height + 4);
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(d.width / 2, 0);
          ctx.lineTo(d.width / 2 + 20, 0);
          ctx.stroke();
          ctx.restore();

          const hnd = decoHandles(d);
          const hs = 8 / zoom;
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#7c3aed';
          ctx.lineWidth = 2 / zoom;
          ctx.fillRect(hnd.resizeX - hs, hnd.resizeY - hs, hs * 2, hs * 2);
          ctx.strokeRect(hnd.resizeX - hs, hnd.resizeY - hs, hs * 2, hs * 2);

          ctx.beginPath();
          ctx.arc(hnd.rotX, hnd.rotY, 8 / zoom, 0, Math.PI * 2);
          ctx.fillStyle = '#8b5cf6';
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2 / zoom;
          ctx.stroke();
        }
      } else if (selection?.kind === 'text') {
        const td = tank.textDecorations?.find((x) => x.id === selection.id);
        if (td) {
          const half = Math.max(12, (td.size || 18) * 0.7);
          ctx.save();
          ctx.translate(td.x, td.y);
          if (td.rotation) ctx.rotate(td.rotation);
          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 2 / zoom;
          ctx.setLineDash([4 / zoom, 3 / zoom]);
          ctx.strokeRect(-half, -half * 0.75, half * 2, half * 1.5);
          ctx.restore();
        }
      }

      // Center / Pivot indicator
      ctx.strokeStyle = isDark ? '#f8fafc' : '#0f172a';
      ctx.lineWidth = 1.5 / zoom;
      const pv = 5 / zoom;
      ctx.beginPath();
      ctx.moveTo(-pv, 0);
      ctx.lineTo(pv, 0);
      ctx.moveTo(0, -pv);
      ctx.lineTo(0, pv);
      ctx.stroke();

      ctx.restore();
      ctx.restore();
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(container);
    return () => ro.disconnect();
  }, [tank, selection, zoom, pan, showGrid, showSymmetry, save.selectedColor]);

  // Mini live preview
  useEffect(() => {
    const c = miniPreviewRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    drawTankPreview(ctx, c.width, c.height, tank, save.selectedColor, -Math.PI / 8);
  }, [tank, save.selectedColor]);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  // Pointer event handlers (Mouse + Touch + Stylus unified)
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setContextMenu(null);
    const { wx, wy, sx, sy } = screenToWorld(e.clientX, e.clientY);
    activePointersRef.current.set(e.pointerId, { x: sx, y: sy });

    // Two-finger pinch zoom & pan
    if (activePointersRef.current.size === 2) {
      clearLongPress();
      dragRef.current = null;
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      pinchRef.current = {
        dist,
        zoom,
        midX: (pts[0].x + pts[1].x) * 0.5,
        midY: (pts[0].y + pts[1].y) * 0.5,
        panX: pan.x,
        panY: pan.y,
      };
      return;
    }

    const hitRadius = Math.max(14, 24 / zoom); // Generous touch hitbox (~44px screen target)

    // 1. Check active selection's transform handles first
    if (selection?.kind === 'barrel') {
      const b = tank.barrels.find((x) => x.id === selection.id);
      if (b && !b.locked) {
        const hnd = barrelBoxCorners(b);
        if (Math.hypot(wx - hnd.rotX, wy - hnd.rotY) <= hitRadius) {
          undoSnapshotRef.current = structuredClone(tank);
          dragRef.current = { type: 'rotate', sel: selection };
          return;
        }
        if (Math.hypot(wx - hnd.tipX, wy - hnd.tipY) <= hitRadius) {
          undoSnapshotRef.current = structuredClone(tank);
          dragRef.current = { type: 'resize', sel: selection, origLen: b.length, origW: b.width };
          return;
        }
      }
    } else if (selection?.kind === 'deco') {
      const d = tank.decorativeParts?.find((x) => x.id === selection.id);
      if (d && !d.locked) {
        const hnd = decoHandles(d);
        if (Math.hypot(wx - hnd.rotX, wy - hnd.rotY) <= hitRadius) {
          undoSnapshotRef.current = structuredClone(tank);
          dragRef.current = { type: 'rotate', sel: selection };
          return;
        }
        if (Math.hypot(wx - hnd.resizeX, wy - hnd.resizeY) <= hitRadius) {
          undoSnapshotRef.current = structuredClone(tank);
          dragRef.current = { type: 'resize', sel: selection, origLen: d.width, origW: d.height };
          return;
        }
      }
    }

    // 1.5 Hit test text decorations (reverse order)
    const textParts = [...(tank.textDecorations ?? [])].filter((t) => t.visible !== false).reverse();
    for (const td of textParts) {
      const hitR = Math.max(14, (td.size || 18) * 0.8);
      if (Math.hypot(wx - td.x, wy - td.y) <= hitR) {
        setSelection({ kind: 'text', id: td.id });
        undoSnapshotRef.current = structuredClone(tank);
        dragRef.current = { type: 'move', sel: { kind: 'text', id: td.id }, startWX: wx, startWY: wy, origX: td.x, origY: td.y };
        return;
      }
    }

    // 2. Hit test decorative parts above body (reverse order)
    const decoParts = [...(tank.decorativeParts ?? [])].filter((p) => p.visible !== false).reverse();
    for (const d of decoParts) {
      if (d.zIndex >= 0 && hitTestDeco(d, wx, wy)) {
        const sel: SelectionRef = { kind: 'deco', id: d.id };
        setSelection(sel);
        const now = Date.now();
        const key = `deco:${d.id}`;
        if (now - lastTapRef.current.time < 320 && lastTapRef.current.selKey === key) {
          setRightOpen(true);
        }
        lastTapRef.current = { time: now, selKey: key };
        if (!d.locked) {
          undoSnapshotRef.current = structuredClone(tank);
          dragRef.current = { type: 'move', sel: { kind: 'deco', id: d.id }, startWX: wx, startWY: wy, origX: d.offsetX, origY: d.offsetY };
        }
        longPressTimerRef.current = window.setTimeout(() => {
          setContextMenu({ x: e.clientX, y: e.clientY, sel: { kind: 'deco', id: d.id } });
          dragRef.current = null;
        }, 520);
        return;
      }
    }

    // 3. Hit test barrels (reverse order)
    for (let i = tank.barrels.length - 1; i >= 0; i--) {
      const b = tank.barrels[i];
      if (b.visible === false) continue;
      if (hitTestBarrel(b, wx, wy)) {
        setSelection({ kind: 'barrel', id: b.id });
        const now = Date.now();
        const key = `barrel:${b.id}`;
        if (now - lastTapRef.current.time < 320 && lastTapRef.current.selKey === key) {
          setRightOpen(true);
        }
        lastTapRef.current = { time: now, selKey: key };
        if (!b.locked) {
          undoSnapshotRef.current = structuredClone(tank);
          dragRef.current = { type: 'move', sel: { kind: 'barrel', id: b.id }, startWX: wx, startWY: wy, origX: b.offsetX, origY: b.offsetY };
        }
        longPressTimerRef.current = window.setTimeout(() => {
          setContextMenu({ x: e.clientX, y: e.clientY, sel: { kind: 'barrel', id: b.id } });
          dragRef.current = null;
        }, 520);
        return;
      }
    }

    // 4. Hit test decorative behind
    for (const d of decoParts) {
      if (d.zIndex < 0 && hitTestDeco(d, wx, wy)) {
        setSelection({ kind: 'deco', id: d.id });
        if (!d.locked) {
          undoSnapshotRef.current = structuredClone(tank);
          dragRef.current = { type: 'move', sel: { kind: 'deco', id: d.id }, startWX: wx, startWY: wy, origX: d.offsetX, origY: d.offsetY };
        }
        return;
      }
    }

    // 5. Hit test body
    if (tank.bodyVisible !== false && Math.hypot(wx, wy) <= tank.bodySize + 4) {
      setSelection({ kind: 'body' });
      const now = Date.now();
      if (now - lastTapRef.current.time < 320 && lastTapRef.current.selKey === 'body') {
        setRightOpen(true);
      }
      lastTapRef.current = { time: now, selKey: 'body' };
      return;
    }

    // 6. Tap outside: deselect + start canvas pan
    setSelection(null);
    dragRef.current = { type: 'pan', startX: sx, startY: sy, origPanX: pan.x, origPanY: pan.y };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { wx, wy, sx, sy } = screenToWorld(e.clientX, e.clientY);
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: sx, y: sy });
    }

    // Two-finger pinch zoom & pan
    if (activePointersRef.current.size === 2 && pinchRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;
      const nextZoom = Math.max(0.5, Math.min(5, pinchRef.current.zoom * (dist / pinchRef.current.dist)));
      setZoom(Number(nextZoom.toFixed(2)));
      setPan({
        x: pinchRef.current.panX + (midX - pinchRef.current.midX),
        y: pinchRef.current.panY + (midY - pinchRef.current.midY),
      });
      return;
    }

    const drag = dragRef.current;
    if (!drag) return;
    if (Math.hypot(sx, sy) > 0) clearLongPress();

    if (drag.type === 'pan') {
      setPan({ x: drag.origPanX + (sx - drag.startX), y: drag.origPanY + (sy - drag.startY) });
      return;
    }

    if (drag.type === 'move') {
      if (drag.sel.kind === 'barrel') {
        setTank((prev) => ({
          ...prev,
          barrels: prev.barrels.map((b) => {
            if (b.id !== drag.sel.id) return b;
            const cos = Math.cos(-b.angleOffset);
            const sin = Math.sin(-b.angleOffset);
            const dwx = wx - drag.startWX;
            const dwy = wy - drag.startWY;
            const dlx = dwx * cos - dwy * sin;
            const dly = dwx * sin + dwy * cos;
            return {
              ...b,
              offsetX: Math.round(Math.max(-40, Math.min(60, drag.origX + dlx))),
              offsetY: Math.round(Math.max(-50, Math.min(50, drag.origY + dly))),
            };
          }),
        }));
      } else if (drag.sel.kind === 'text') {
        setTank((prev) => ({
          ...prev,
          textDecorations: (prev.textDecorations ?? []).map((td) =>
            td.id === drag.sel.id
              ? {
                  ...td,
                  x: Math.round(Math.max(-120, Math.min(120, drag.origX + (wx - drag.startWX)))),
                  y: Math.round(Math.max(-120, Math.min(120, drag.origY + (wy - drag.startWY)))),
                }
              : td,
          ),
        }));
      } else {
        setTank((prev) => ({
          ...prev,
          decorativeParts: (prev.decorativeParts ?? []).map((d) =>
            d.id === drag.sel.id
              ? {
                  ...d,
                  offsetX: Math.round(Math.max(-120, Math.min(120, drag.origX + (wx - drag.startWX)))),
                  offsetY: Math.round(Math.max(-120, Math.min(120, drag.origY + (wy - drag.startWY)))),
                }
              : d,
          ),
        }));
      }
      setSaveState('dirty');
      return;
    }

    if (drag.type === 'resize') {
      if (drag.sel.kind === 'barrel') {
        setTank((prev) => ({
          ...prev,
          barrels: prev.barrels.map((b) => {
            if (b.id !== drag.sel.id) return b;
            const cos = Math.cos(-b.angleOffset);
            const sin = Math.sin(-b.angleOffset);
            const lx = wx * cos - wy * sin;
            const nextLen = Math.round(Math.max(10, Math.min(95, lx - b.offsetX)));
            return { ...b, length: nextLen };
          }),
        }));
      } else {
        setTank((prev) => ({
          ...prev,
          decorativeParts: (prev.decorativeParts ?? []).map((d) => {
            if (d.id !== drag.sel.id) return d;
            const dx = wx - d.offsetX;
            const dy = wy - d.offsetY;
            const cos = Math.cos(-d.rotation);
            const sin = Math.sin(-d.rotation);
            const lx = Math.abs(dx * cos - dy * sin) * 2;
            const ly = Math.abs(dx * sin + dy * cos) * 2;
            return {
              ...d,
              width: Math.round(Math.max(6, Math.min(140, lx))),
              height: Math.round(Math.max(6, Math.min(140, ly))),
            };
          }),
        }));
      }
      setSaveState('dirty');
      return;
    }

    if (drag.type === 'rotate') {
      if (drag.sel.kind === 'barrel') {
        const angle = Math.atan2(wy, wx);
        const snapped = e.shiftKey ? Math.round(angle / (Math.PI / 12)) * (Math.PI / 12) : angle;
        setTank((prev) => ({
          ...prev,
          barrels: prev.barrels.map((b) => (b.id === drag.sel.id ? { ...b, angleOffset: Number(snapped.toFixed(3)) } : b)),
        }));
      } else {
        setTank((prev) => ({
          ...prev,
          decorativeParts: (prev.decorativeParts ?? []).map((d) => {
            if (d.id !== drag.sel.id) return d;
            const angle = Math.atan2(wy - d.offsetY, wx - d.offsetX);
            const snapped = e.shiftKey ? Math.round(angle / (Math.PI / 12)) * (Math.PI / 12) : angle;
            return { ...d, rotation: Number(snapped.toFixed(3)) };
          }),
        }));
      }
      setSaveState('dirty');
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    clearLongPress();
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) pinchRef.current = null;
    if (dragRef.current && dragRef.current.type !== 'pan' && undoSnapshotRef.current) {
      const snap = undoSnapshotRef.current;
      setUndoStack((s) => [...s.slice(-(MAX_UNDO - 1)), snap]);
      setRedoStack([]);
    }
    undoSnapshotRef.current = null;
    dragRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setZoom((z) => Number(Math.max(0.5, Math.min(5, z * factor)).toFixed(2)));
  };

  // Layer actions
  const addTankTurret = () => {
    if (tank.barrels.length >= 24) {
      flashNote('Maximum 24 barrels/turrets reached');
      return;
    }
    const existingTurrets = tank.barrels.filter(isTurretLayer).length;
    const id = genId('turret');
    const nextTurret = createDefaultTankTurret(id, {
      label: `Turret ${existingTurrets + 1}`,
      autoFire: false,
    });
    commitTank((prev) => ({ ...prev, barrels: [...prev.barrels, nextTurret] }));
    setSelection({ kind: 'barrel', id });
    setSelectedTurretBarrelId(nextTurret.turretBarrels?.[0]?.id ?? null);
  };

  const addBarrelPreset = (preset: 'standard' | 'sniper' | 'flared' | 'drone' | 'twin_rail' | 'auto' | 'heal' | 'gatling') => {
    if (preset === 'auto') {
      addTankTurret();
      return;
    }
    if (tank.barrels.length >= 24) {
      flashNote('Maximum 24 barrels/turrets reached');
      return;
    }
    const id = genId('b');
    const cfgMap: Record<Exclude<typeof preset, 'auto'>, Partial<BarrelConfig>> = {
      standard: { label: 'Cannon', shape: 'rect', length: 44, width: 18 },
      sniper: { label: 'Sniper Barrel', shape: 'rect', length: 62, width: 16, bulletSpeed: 820, reloadTime: 0.65, damageMultiplier: 1.5 },
      flared: { label: 'Scatter Tube', shape: 'flared', length: 42, width: 24, spread: 0.25 },
      drone: { label: 'Drone Bay', shape: 'drone_spawner', length: 34, width: 24, projectileType: 'drone', weaponBehavior: 'homing', maxDrones: 3, autoFire: false },
      twin_rail: { label: 'Rail Cannon', shape: 'twin_rail', length: 50, width: 18, burstCount: 2 },
      heal: { label: 'Heal Nozzle', shape: 'rounded', length: 44, width: 18, isHealing: true, color: '#86efac', bulletColor: '#22c55e' },
      gatling: { label: 'Gatling', shape: 'gatling', length: 48, width: 22, reloadTime: 0.16, damageMultiplier: 0.5 },
    };
    const nextB = makeDefaultBarrel(id, cfgMap[preset]);
    commitTank((prev) => ({ ...prev, barrels: [...prev.barrels, nextB] }));
    setSelection({ kind: 'barrel', id });
  };

  const addDecoShape = (shape: DecorativeShape) => {
    if ((tank.decorativeParts?.length ?? 0) >= 48) {
      flashNote('Maximum 48 decorative parts reached');
      return;
    }
    const part = makeDefaultDecoPart(shape);
    commitTank((prev) => ({ ...prev, decorativeParts: [...(prev.decorativeParts ?? []), part] }));
    setSelection({ kind: 'deco', id: part.id });
  };

  const addLayerGroup = () => {
    const grp: LayerGroup = {
      id: genId('grp'),
      name: `Group ${(tank.layerGroups?.length ?? 0) + 1}`,
      collapsed: false,
      visible: true,
      order: tank.layerGroups?.length ?? 0,
    };
    commitTank((prev) => ({ ...prev, layerGroups: [...(prev.layerGroups ?? []), grp] }));
  };

  const moveBarrelOrder = (id: string, dir: -1 | 1) => {
    commitTank((prev) => {
      const idx = prev.barrels.findIndex((b) => b.id === id);
      const nextIdx = idx + dir;
      if (idx === -1 || nextIdx < 0 || nextIdx >= prev.barrels.length) return prev;
      const arr = [...prev.barrels];
      const [item] = arr.splice(idx, 1);
      arr.splice(nextIdx, 0, item);
      return { ...prev, barrels: arr };
    });
  };

  const addTextDecoration = (initialChar = 'A') => {
    if ((tank.textDecorations?.length ?? 0) >= 32) {
      flashNote('Maximum 32 text objects reached');
      return;
    }
    const nextText: TankTextDecoration = {
      id: genId('txt'),
      char: initialChar,
      color: '#ffffff',
      x: 0,
      y: 0,
      size: 18,
      rotation: 0,
      visible: true,
    };
    commitTank((prev) => ({
      ...prev,
      textDecorations: [...(prev.textDecorations ?? []), nextText],
    }));
    setSelection({ kind: 'text', id: nextText.id });
  };

  const duplicateSelection = (sel: { kind: 'barrel' | 'deco' | 'text'; id: string }) => {
    if (sel.kind === 'barrel') {
      const src = tank.barrels.find((b) => b.id === sel.id);
      if (!src || tank.barrels.length >= 24) return;
      const copy: BarrelConfig = { ...structuredClone(src), id: genId('b'), angleOffset: src.angleOffset + Math.PI / 6 };
      commitTank((prev) => ({ ...prev, barrels: [...prev.barrels, copy] }));
      setSelection({ kind: 'barrel', id: copy.id });
    } else if (sel.kind === 'text') {
      const src = tank.textDecorations?.find((t) => t.id === sel.id);
      if (!src) return;
      const copy: TankTextDecoration = { ...structuredClone(src), id: genId('txt'), x: src.x + 8, y: src.y + 8 };
      commitTank((prev) => ({ ...prev, textDecorations: [...(prev.textDecorations ?? []), copy] }));
      setSelection({ kind: 'text', id: copy.id });
    } else {
      const src = tank.decorativeParts?.find((d) => d.id === sel.id);
      if (!src) return;
      const copy: DecorativePart = { ...structuredClone(src), id: genId('dec'), offsetX: src.offsetX + 8, offsetY: src.offsetY + 8 };
      commitTank((prev) => ({ ...prev, decorativeParts: [...(prev.decorativeParts ?? []), copy] }));
      setSelection({ kind: 'deco', id: copy.id });
    }
  };

  const deleteSelection = (sel: { kind: 'barrel' | 'deco' | 'text'; id: string }) => {
    if (sel.kind === 'barrel') {
      if (tank.barrels.length <= 1) {
        flashNote('Tank must keep at least 1 barrel');
        return;
      }
      commitTank((prev) => ({ ...prev, barrels: prev.barrels.filter((b) => b.id !== sel.id) }));
      setSelection({ kind: 'body' });
    } else if (sel.kind === 'text') {
      commitTank((prev) => ({ ...prev, textDecorations: (prev.textDecorations ?? []).filter((t) => t.id !== sel.id) }));
      setSelection({ kind: 'body' });
    } else {
      commitTank((prev) => ({ ...prev, decorativeParts: (prev.decorativeParts ?? []).filter((d) => d.id !== sel.id) }));
      setSelection({ kind: 'body' });
    }
  };

  const regularBarrels = tank.barrels.filter((b) => !isTurretLayer(b));
  const turretLayers = tank.barrels.filter(isTurretLayer);
  const selectedBarrel = selection?.kind === 'barrel' ? tank.barrels.find((b) => b.id === selection.id) ?? null : null;
  const selectedIsTurret = Boolean(selectedBarrel && isTurretLayer(selectedBarrel));
  const selectedDeco = selection?.kind === 'deco' ? tank.decorativeParts?.find((d) => d.id === selection.id) ?? null : null;
  const selectedText = selection?.kind === 'text' ? tank.textDecorations?.find((t) => t.id === selection.id) ?? null : null;

  const updateBarrel = (patch: Partial<BarrelConfig>) => {
    if (!selectedBarrel) return;
    commitTank((prev) => ({
      ...prev,
      barrels: prev.barrels.map((b) => (b.id === selectedBarrel.id ? { ...b, ...patch } : b)),
    }), false);
  };

  const updateDeco = (patch: Partial<DecorativePart>) => {
    if (!selectedDeco) return;
    commitTank((prev) => ({
      ...prev,
      decorativeParts: (prev.decorativeParts ?? []).map((d) => (d.id === selectedDeco.id ? { ...d, ...patch } : d)),
    }), false);
  };

  const updateTextDeco = (patch: Partial<TankTextDecoration>) => {
    if (!selectedText) return;
    commitTank((prev) => ({
      ...prev,
      textDecorations: (prev.textDecorations ?? []).map((td) => (td.id === selectedText.id ? { ...td, ...patch } : td)),
    }), false);
  };

  const toggleSection = (key: string) => setOpenSections((p) => ({ ...p, [key]: !p[key] }));

  const handleExportSingleTank = () => {
    const payload = {
      format: 'httos-io-tank',
      version: 1,
      exportedAt: Date.now(),
      tank,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tank.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'tank'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    flashNote(`Exported "${tank.name}"`);
  };

  const handleImportSingleTank = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result ?? '')) as Record<string, unknown>;
        const rawTank =
          parsed && typeof parsed === 'object' && parsed.format === 'httos-io-tank' && parsed.tank
            ? parsed.tank
            : parsed;
        const check = validateAndSanitizeTankConfig(rawTank);
        if (!check.valid || !check.config) {
          flashNote(check.error || 'Invalid tank JSON');
          return;
        }
        setPendingImportTank(check.config);
      } catch {
        flashNote('Could not parse JSON file');
      }
    };
    reader.readAsText(file);
  };

  const confirmImportAsNew = () => {
    if (!pendingImportTank) return;
    const remappedId = genId('custom');
    const nextTank: TankClassConfig = {
      ...structuredClone(pendingImportTank),
      id: remappedId,
      packId: activePack?.id ?? pendingImportTank.packId,
      isCustom: true,
      barrels: pendingImportTank.barrels.map((b) => ({ ...b, id: genId('b') })),
      decorativeParts: pendingImportTank.decorativeParts?.map((d) => ({ ...d, id: genId('dec') })),
      textDecorations: pendingImportTank.textDecorations?.map((td) => ({ ...td, id: genId('txt') })),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    onUpdateSave((prev) => {
      const targetPack = prev.packs.find((p) => p.id === prev.activePackId) ?? prev.packs[0] ?? createPack(DEFAULT_PACK_NAME, '', [], DEFAULT_PACK_ID);
      const updatedPack = addTankToPack(targetPack, nextTank);
      const exists = prev.packs.some((p) => p.id === updatedPack.id);
      const nextPacks = exists
        ? prev.packs.map((p) => (p.id === updatedPack.id ? updatedPack : p))
        : [...prev.packs, updatedPack];
      return {
        ...prev,
        packs: nextPacks,
        activePackId: updatedPack.id,
        customTanks: updatedPack.tanks,
      };
    });
    setTank(nextTank);
    setSelection(nextTank.barrels[0] ? { kind: 'barrel', id: nextTank.barrels[0].id } : { kind: 'body' });
    setSaveState('saved');
    setPendingImportTank(null);
    flashNote(`Imported "${nextTank.name}" as new tank`);
  };

  const confirmImportReplaceCurrent = () => {
    if (!pendingImportTank) return;
    const replaced: TankClassConfig = {
      ...structuredClone(pendingImportTank),
      id: tank.id,
      packId: tank.packId ?? activePack?.id,
      isCustom: true,
      updatedAt: Date.now(),
    };
    commitTank(() => replaced);
    setSelection(replaced.barrels[0] ? { kind: 'barrel', id: replaced.barrels[0].id } : { kind: 'body' });
    setPendingImportTank(null);
    flashNote(`Replaced current tank with "${replaced.name}"`);
  };

  const allLinkCandidates = useMemo(() => {
    const custom = (activePack?.tanks ?? []).filter((t) => t.id !== tank.id).map((t) => ({ id: t.id, label: `[Custom] ${t.name} (Lv ${t.unlockLevel})` }));
    const stock = ALL_TANK_LIST.map((t) => ({ id: t.id, label: `[Stock] ${t.name} (Lv ${t.unlockLevel})` }));
    return [...custom, ...stock];
  }, [activePack, tank.id]);

  return (
    <div className="fixed inset-0 flex flex-col bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden select-none">
      {/* TOP TOOLBAR */}
      <header className="shrink-0 h-14 px-2 sm:px-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onBack}
            className="min-w-[40px] min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
            title="Back to Menu"
            aria-label="Back to Menu"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setLeftOpen((v) => !v)}
            className={`min-w-[40px] min-h-[40px] rounded-lg border flex items-center justify-center ${
              leftOpen ? 'border-sky-500 bg-sky-500/10 text-sky-600 dark:text-sky-400' : 'border-slate-200 dark:border-slate-700'
            }`}
            title="Toggle Layers Sidebar"
            aria-label="Toggle Layers Sidebar"
          >
            <PanelLeft className="w-4 h-4" />
          </button>
          <div className="hidden sm:flex flex-col leading-tight px-1">
            <span className="text-xs font-bold">Tank Editor</span>
            <button
              type="button"
              onClick={() => {
                setPackModalTab('packs');
                setPackModalOpen(true);
              }}
              className="text-[11px] text-sky-600 dark:text-sky-400 hover:underline flex items-center gap-1 text-left"
            >
              <Package className="w-3 h-3" />
              {activePack?.name ?? 'Default Pack'}
            </button>
          </div>
          <input
            type="text"
            value={tank.name}
            onChange={(e) => commitTank((p) => ({ ...p, name: e.target.value }), false)}
            className="w-28 sm:w-40 min-h-[38px] px-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-bold"
            maxLength={32}
            aria-label="Selected Tank Name"
          />
        </div>

        {/* Center Undo/Redo & Zoom */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            className="min-w-[38px] min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-35 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            className="min-w-[38px] min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-35 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <div className="w-px h-6 bg-slate-200 dark:bg-slate-700 mx-1 hidden sm:block" />

          <button
            type="button"
            onClick={() => setZoom((z) => Number(Math.max(0.5, z / 1.2).toFixed(2)))}
            className="min-w-[38px] min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Zoom Out"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="text-[11px] font-mono tabular-nums font-semibold w-11 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Number(Math.min(5, z * 1.2).toFixed(2)))}
            className="min-w-[38px] min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Zoom In"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleFitToScreen}
            className="min-w-[38px] min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Fit to Screen"
            aria-label="Fit to Screen"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>

        {/* Right Save/Storage/Test/Close */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="hidden xl:flex flex-col items-end leading-tight mr-1">
            <span className={`text-[10px] font-bold uppercase ${saveState === 'saved' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
              {saveState === 'saved' ? 'Saved' : 'Unsaved'}
            </span>
            <span className="text-[10px] font-mono tabular-nums text-slate-500">
              {formatBytes(storageBytes)} ({storagePct}%)
            </span>
          </div>

          <button
            type="button"
            onClick={() => handleSaveToPack()}
            className="min-h-[38px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <Save className="w-4 h-4" /> <span className="hidden sm:inline">Save</span>
          </button>
          <button
            type="button"
            onClick={() => {
              handleSaveToPack();
              onTestTank(tank);
            }}
            className="min-h-[38px] px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <Play className="w-4 h-4" /> <span className="hidden sm:inline">Test</span>
          </button>
          <button
            type="button"
            onClick={() => setRightOpen((v) => !v)}
            className={`min-w-[40px] min-h-[40px] rounded-lg border flex items-center justify-center ${
              rightOpen ? 'border-sky-500 bg-sky-500/10 text-sky-600 dark:text-sky-400' : 'border-slate-200 dark:border-slate-700'
            }`}
            title="Toggle Properties Sidebar"
            aria-label="Toggle Properties Sidebar"
          >
            <PanelRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onBack}
            className="min-w-[38px] min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center hidden md:flex"
            title="Close Editor"
            aria-label="Close Editor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main 3-pane Workspace */}
      <div className="relative flex-1 flex min-h-0 overflow-hidden">
        {/* LEFT SIDEBAR — LAYERS & ASSET LIBRARY */}
        {leftOpen && (
          <aside className="absolute inset-y-0 left-0 z-30 w-72 md:static md:w-64 lg:w-72 shrink-0 flex flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shadow-xl md:shadow-none">
            <div className="flex items-center justify-between px-2 py-2 border-b border-slate-200 dark:border-slate-800 gap-1">
              <div className="flex items-center gap-1 flex-1">
                <button
                  type="button"
                  onClick={() => setLeftTab('layers')}
                  className={`flex-1 min-h-[38px] rounded-lg text-xs font-bold flex items-center justify-center gap-1 ${
                    leftTab === 'layers' ? 'bg-sky-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" /> Layers
                </button>
                <button
                  type="button"
                  onClick={() => setLeftTab('library')}
                  className={`flex-1 min-h-[38px] rounded-lg text-xs font-bold flex items-center justify-center gap-1 ${
                    leftTab === 'library' ? 'bg-sky-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" /> Add Objects
                </button>
              </div>
              <button
                type="button"
                onClick={() => setLeftOpen(false)}
                className="min-w-[38px] min-h-[38px] rounded-lg md:hidden flex items-center justify-center border border-slate-200 dark:border-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
              {leftTab === 'layers' ? (
                <>
                  {/* Quick Pack & Tank Switcher */}
                  <div className="flex items-center gap-1.5">
                    <select
                      value={activePack?.tanks.some((t) => t.id === tank.id) ? tank.id : ''}
                      onChange={(e) => {
                        const found = activePack?.tanks.find((t) => t.id === e.target.value);
                        if (found) {
                          setTank(structuredClone(found));
                          setSelection(found.barrels[0] ? { kind: 'barrel', id: found.barrels[0].id } : { kind: 'body' });
                          setUndoStack([]);
                          setRedoStack([]);
                          setSaveState('saved');
                        }
                      }}
                      className="flex-1 min-h-[38px] px-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-semibold truncate"
                    >
                      <option value="">(Draft) {tank.name}</option>
                      {(activePack?.tanks ?? []).map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} (Lv {t.unlockLevel})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const fresh = makeDefaultCustomTank(activePack?.id);
                        setTank(fresh);
                        setSelection({ kind: 'barrel', id: fresh.barrels[0].id });
                        setSaveState('dirty');
                      }}
                      className="min-w-[38px] min-h-[38px] rounded-lg bg-sky-600 text-white flex items-center justify-center"
                      title="New Tank"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPackModalTab('packs');
                        setPackModalOpen(true);
                      }}
                      className="min-w-[38px] min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center"
                      title="Manage Packs"
                    >
                      <Package className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Body Layer */}
                  <div
                    onClick={() => setSelection({ kind: 'body' })}
                    className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border cursor-pointer text-xs font-semibold ${
                      selection?.kind === 'body'
                        ? 'border-sky-500 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span className="truncate">{tank.bodyLabel || 'Hull Body'}</span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          commitTank((p) => ({ ...p, bodyVisible: p.bodyVisible === false }));
                        }}
                        className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200/70 dark:hover:bg-slate-700"
                      >
                        {tank.bodyVisible === false ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          commitTank((p) => ({ ...p, bodyLocked: !p.bodyLocked }));
                        }}
                        className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200/70 dark:hover:bg-slate-700"
                      >
                        {tank.bodyLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5 opacity-50" />}
                      </button>
                    </div>
                  </div>

                  {/* Barrels (non-turret) */}
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Barrels ({regularBarrels.length})</span>
                    <button
                      type="button"
                      aria-label="Add Barrel"
                      onClick={() => addBarrelPreset('standard')}
                      className="text-[11px] font-bold text-sky-600 dark:text-sky-400 flex items-center gap-0.5"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add
                    </button>
                  </div>

                  <div className="space-y-1">
                    {regularBarrels.map((b, idx) => {
                      const isSel = selection?.kind === 'barrel' && selection.id === b.id;
                      const label = b.label || `Barrel ${idx + 1}`;
                      return (
                        <div
                          key={b.id}
                          onClick={() => setSelection({ kind: 'barrel', id: b.id })}
                          onDoubleClick={() => {
                            setRenamingKey(`barrel:${b.id}`);
                            setRenameVal(label);
                          }}
                          className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg border cursor-pointer text-xs ${
                            isSel
                              ? 'border-sky-500 bg-sky-500/12 text-sky-700 dark:text-sky-300 font-semibold'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          {renamingKey === `barrel:${b.id}` ? (
                            <input
                              type="text"
                              value={renameVal}
                              autoFocus
                              onChange={(e) => setRenameVal(e.target.value)}
                              onBlur={() => {
                                commitTank((p) => ({
                                  ...p,
                                  barrels: p.barrels.map((x) => (x.id === b.id ? { ...x, label: renameVal.trim() || x.label } : x)),
                                }));
                                setRenamingKey(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                              }}
                              className="flex-1 min-w-0 px-1 py-0.5 rounded bg-white dark:bg-slate-950 border border-sky-500 text-xs"
                            />
                          ) : (
                            <span className="truncate flex-1">{label}</span>
                          )}
                          <div className="flex items-center shrink-0">
                            <button type="button" onClick={(e) => { e.stopPropagation(); moveBarrelOrder(b.id, -1); }} className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-200/70 dark:hover:bg-slate-700" title="Move Up"><ArrowUp className="w-3 h-3" /></button>
                            <button type="button" onClick={(e) => { e.stopPropagation(); moveBarrelOrder(b.id, 1); }} className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-200/70 dark:hover:bg-slate-700" title="Move Down"><ArrowDown className="w-3 h-3" /></button>
                            <button type="button" onClick={(e) => { e.stopPropagation(); commitTank((p) => ({ ...p, barrels: p.barrels.map((x) => (x.id === b.id ? { ...x, visible: x.visible === false } : x)) })); }} className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-200/70 dark:hover:bg-slate-700">{b.visible === false ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}</button>
                            <button type="button" onClick={(e) => { e.stopPropagation(); commitTank((p) => ({ ...p, barrels: p.barrels.map((x) => (x.id === b.id ? { ...x, locked: !x.locked } : x)) })); }} className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-200/70 dark:hover:bg-slate-700">{b.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3 opacity-45" />}</button>
                            <button type="button" onClick={(e) => { e.stopPropagation(); duplicateSelection({ kind: 'barrel', id: b.id }); }} className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-200/70 dark:hover:bg-slate-700" title="Duplicate"><Copy className="w-3 h-3" /></button>
                            <button type="button" onClick={(e) => { e.stopPropagation(); deleteSelection({ kind: 'barrel', id: b.id }); }} className="w-6 h-6 flex items-center justify-center rounded hover:bg-red-100 dark:hover:bg-red-950 text-red-500" title="Delete"><Trash2 className="w-3 h-3" /></button>
                          </div>
                        </div>
                      );
                    })}
                    {regularBarrels.length === 0 && (
                      <p className="text-[10px] text-slate-400 px-1 py-0.5">No regular barrels.</p>
                    )}
                  </div>

                  {/* Separate Mini-Tank Turrets section */}
                  <div className="flex items-center justify-between pt-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Turrets ({turretLayers.length})</span>
                    <button
                      type="button"
                      aria-label="Add Turret"
                      onClick={addTankTurret}
                      className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-0.5"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add
                    </button>
                  </div>

                  <div className="space-y-1">
                    {turretLayers.map((t, idx) => {
                      const isSel = selection?.kind === 'barrel' && selection.id === t.id;
                      const label = t.label || `Turret ${idx + 1}`;
                      return (
                        <div
                          key={t.id}
                          onClick={() => {
                            setSelection({ kind: 'barrel', id: t.id });
                            setSelectedTurretBarrelId(getEffectiveTurretBarrels(t)[0]?.id ?? null);
                          }}
                          onDoubleClick={() => {
                            setRenamingKey(`barrel:${t.id}`);
                            setRenameVal(label);
                          }}
                          className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg border cursor-pointer text-xs ${
                            isSel
                              ? 'border-indigo-500 bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 font-semibold'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          {renamingKey === `barrel:${t.id}` ? (
                            <input
                              type="text"
                              value={renameVal}
                              autoFocus
                              onChange={(e) => setRenameVal(e.target.value)}
                              onBlur={() => {
                                commitTank((p) => ({
                                  ...p,
                                  barrels: p.barrels.map((x) => (x.id === t.id ? { ...x, label: renameVal.trim() || x.label } : x)),
                                }));
                                setRenamingKey(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                              }}
                              className="flex-1 min-w-0 px-1 py-0.5 rounded bg-white dark:bg-slate-950 border border-indigo-500 text-xs"
                            />
                          ) : (
                            <span className="truncate flex-1">{label}</span>
                          )}
                          <div className="flex items-center shrink-0">
                            <button type="button" onClick={(e) => { e.stopPropagation(); moveBarrelOrder(t.id, -1); }} className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-200/70 dark:hover:bg-slate-700" title="Move Up"><ArrowUp className="w-3 h-3" /></button>
                            <button type="button" onClick={(e) => { e.stopPropagation(); moveBarrelOrder(t.id, 1); }} className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-200/70 dark:hover:bg-slate-700" title="Move Down"><ArrowDown className="w-3 h-3" /></button>
                            <button type="button" onClick={(e) => { e.stopPropagation(); commitTank((p) => ({ ...p, barrels: p.barrels.map((x) => (x.id === t.id ? { ...x, visible: x.visible === false } : x)) })); }} className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-200/70 dark:hover:bg-slate-700">{t.visible === false ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}</button>
                            <button type="button" onClick={(e) => { e.stopPropagation(); commitTank((p) => ({ ...p, barrels: p.barrels.map((x) => (x.id === t.id ? { ...x, locked: !x.locked } : x)) })); }} className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-200/70 dark:hover:bg-slate-700">{t.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3 opacity-45" />}</button>
                            <button type="button" onClick={(e) => { e.stopPropagation(); duplicateSelection({ kind: 'barrel', id: t.id }); }} className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-200/70 dark:hover:bg-slate-700" title="Duplicate"><Copy className="w-3 h-3" /></button>
                            <button type="button" onClick={(e) => { e.stopPropagation(); deleteSelection({ kind: 'barrel', id: t.id }); }} className="w-6 h-6 flex items-center justify-center rounded hover:bg-red-100 dark:hover:bg-red-950 text-red-500" title="Delete"><Trash2 className="w-3 h-3" /></button>
                          </div>
                        </div>
                      );
                    })}
                    {turretLayers.length === 0 && (
                      <p className="text-[10px] text-slate-400 px-1 py-0.5">No turrets yet.</p>
                    )}
                  </div>

                  {/* Decorative Parts */}
                  <div className="flex items-center justify-between pt-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Decorative ({tank.decorativeParts?.length ?? 0})
                    </span>
                    <button
                      type="button"
                      onClick={() => addDecoShape('ring')}
                      className="text-[11px] font-bold text-purple-600 dark:text-purple-400 flex items-center gap-0.5"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add
                    </button>
                  </div>

                  <div className="space-y-1">
                    {(tank.decorativeParts ?? []).map((d) => {
                      const isSel = selection?.kind === 'deco' && selection.id === d.id;
                      return (
                        <div
                          key={d.id}
                          onClick={() => setSelection({ kind: 'deco', id: d.id })}
                          className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg border cursor-pointer text-xs ${
                            isSel
                              ? 'border-purple-500 bg-purple-500/12 text-purple-700 dark:text-purple-300 font-semibold'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <span className="truncate flex-1">{d.name}</span>
                          <div className="flex items-center shrink-0">
                            <button type="button" onClick={(e) => { e.stopPropagation(); commitTank((p) => ({ ...p, decorativeParts: (p.decorativeParts ?? []).map((x) => (x.id === d.id ? { ...x, zIndex: x.zIndex + 1 } : x)) })); }} className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-200/70 dark:hover:bg-slate-700" title="Bring Forward"><ArrowUp className="w-3 h-3" /></button>
                            <button type="button" onClick={(e) => { e.stopPropagation(); commitTank((p) => ({ ...p, decorativeParts: (p.decorativeParts ?? []).map((x) => (x.id === d.id ? { ...x, zIndex: x.zIndex - 1 } : x)) })); }} className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-200/70 dark:hover:bg-slate-700" title="Send Back"><ArrowDown className="w-3 h-3" /></button>
                            <button type="button" onClick={(e) => { e.stopPropagation(); commitTank((p) => ({ ...p, decorativeParts: (p.decorativeParts ?? []).map((x) => (x.id === d.id ? { ...x, visible: x.visible === false } : x)) })); }} className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-200/70 dark:hover:bg-slate-700">{d.visible === false ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}</button>
                            <button type="button" onClick={(e) => { e.stopPropagation(); duplicateSelection({ kind: 'deco', id: d.id }); }} className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-200/70 dark:hover:bg-slate-700"><Copy className="w-3 h-3" /></button>
                            <button type="button" onClick={(e) => { e.stopPropagation(); deleteSelection({ kind: 'deco', id: d.id }); }} className="w-6 h-6 flex items-center justify-center rounded hover:bg-red-100 dark:hover:bg-red-950 text-red-500"><Trash2 className="w-3 h-3" /></button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Text / Character Objects */}
                  <div className="flex items-center justify-between pt-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Text / Chars ({tank.textDecorations?.length ?? 0})
                    </span>
                    <button
                      type="button"
                      onClick={() => addTextDecoration('A')}
                      className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-0.5"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add
                    </button>
                  </div>
                  <div className="space-y-1">
                    {(tank.textDecorations ?? []).map((td) => {
                      const isSel = selection?.kind === 'text' && selection.id === td.id;
                      return (
                        <div
                          key={td.id}
                          onClick={() => setSelection({ kind: 'text', id: td.id })}
                          className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg border cursor-pointer text-xs ${
                            isSel
                              ? 'border-emerald-500 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 font-semibold'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 truncate flex-1">
                            <span
                              className="w-4 h-4 rounded text-[10px] font-extrabold flex items-center justify-center border border-slate-300 dark:border-slate-600 bg-slate-800 shrink-0"
                              style={{ color: td.color }}
                            >
                              {Array.from(td.char || 'A')[0]}
                            </span>
                            <span className="truncate">{td.char || 'Text'}</span>
                          </span>
                          <div className="flex items-center shrink-0">
                            <button type="button" onClick={(e) => { e.stopPropagation(); commitTank((p) => ({ ...p, textDecorations: (p.textDecorations ?? []).map((x) => (x.id === td.id ? { ...x, visible: x.visible === false } : x)) })); }} className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-200/70 dark:hover:bg-slate-700">{td.visible === false ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}</button>
                            <button type="button" onClick={(e) => { e.stopPropagation(); duplicateSelection({ kind: 'text', id: td.id }); }} className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-200/70 dark:hover:bg-slate-700"><Copy className="w-3 h-3" /></button>
                            <button type="button" onClick={(e) => { e.stopPropagation(); deleteSelection({ kind: 'text', id: td.id }); }} className="w-6 h-6 flex items-center justify-center rounded hover:bg-red-100 dark:hover:bg-red-950 text-red-500"><Trash2 className="w-3 h-3" /></button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Layer Groups */}
                  <div className="flex items-center justify-between pt-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Groups ({tank.layerGroups?.length ?? 0})
                    </span>
                    <button
                      type="button"
                      onClick={addLayerGroup}
                      className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-0.5"
                    >
                      <FolderPlus className="w-3.5 h-3.5" /> New
                    </button>
                  </div>
                  {(tank.layerGroups ?? []).map((g) => (
                    <div key={g.id} className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() => commitTank((p) => ({ ...p, layerGroups: (p.layerGroups ?? []).map((x) => (x.id === g.id ? { ...x, collapsed: !x.collapsed } : x)) }))}
                        className="flex items-center gap-1 truncate flex-1 text-left font-semibold"
                      >
                        {g.collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        <span className="truncate">{g.name}</span>
                      </button>
                      <div className="flex items-center gap-0.5">
                        <button type="button" onClick={() => commitTank((p) => ({ ...p, layerGroups: (p.layerGroups ?? []).map((x) => (x.id === g.id ? { ...x, visible: x.visible === false } : x)) }))} className="w-6 h-6 flex items-center justify-center rounded">{g.visible === false ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}</button>
                        <button type="button" onClick={() => commitTank((p) => ({ ...p, layerGroups: (p.layerGroups ?? []).filter((x) => x.id !== g.id) }))} className="w-6 h-6 flex items-center justify-center rounded text-red-500"><Trash2 className="w-3 h-3" /></button>
                      </div>
                    </div>
                  ))}
                </>
              ) : (
                /* ASSET / LIBRARY */
                <div className="space-y-3">
                  <div>
                    <h4 className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">Barrel Presets</h4>
                    <div className="grid grid-cols-2 gap-1.5">
                      {([
                        ['standard', 'Cannon'],
                        ['sniper', 'Sniper'],
                        ['flared', 'Scatter'],
                        ['drone', 'Drone Bay'],
                        ['twin_rail', 'Twin Rail'],
                        ['auto', 'Auto Turret'],
                        ['heal', 'Healer'],
                        ['gatling', 'Gatling'],
                      ] as const).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => addBarrelPreset(key)}
                          className="min-h-[42px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:border-sky-500 text-xs font-semibold"
                        >
                          + {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h4 className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">Decorative Shapes</h4>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['circle', 'rect', 'square', 'triangle', 'pentagon', 'hexagon', 'star', 'diamond', 'ring', 'cross'] as DecorativeShape[]).map((sh) => (
                        <button
                          key={sh}
                          type="button"
                          onClick={() => addDecoShape(sh)}
                          className="min-h-[42px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:border-purple-500 text-xs font-semibold capitalize"
                        >
                          + {sh}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h4 className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5 flex items-center gap-1">
                      <Type className="w-3 h-3" /> Text & Characters
                    </h4>
                    <div className="grid grid-cols-3 gap-1.5">
                      {['A', '+', '★', '!', 'X', 'HP'].map((ch) => (
                        <button
                          key={ch}
                          type="button"
                          onClick={() => addTextDecoration(ch)}
                          className="min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:border-emerald-500 text-xs font-extrabold"
                        >
                          + {ch}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                    <h4 className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Single Tank JSON</h4>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={handleExportSingleTank}
                        className="min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 hover:border-sky-500 text-xs font-semibold flex items-center justify-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" /> Export
                      </button>
                      <button
                        type="button"
                        onClick={() => importRef.current?.click()}
                        className="min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 hover:border-sky-500 text-xs font-semibold flex items-center justify-center gap-1"
                      >
                        <Upload className="w-3.5 h-3.5" /> Import
                      </button>
                    </div>
                    <input
                      ref={importRef}
                      type="file"
                      accept=".json"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleImportSingleTank(f);
                        e.target.value = '';
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}

        {/* CENTER — INTERACTIVE EDITING CANVAS */}
        <main ref={containerRef} className="relative flex-1 min-w-0 min-h-0 overflow-hidden bg-slate-100 dark:bg-slate-950">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            className="w-full h-full block touch-none cursor-crosshair"
          />

          {/* Canvas Overlay Controls */}
          <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowGrid((v) => !v)}
              className={`min-h-[38px] px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1 backdrop-blur-sm ${
                showGrid
                  ? 'bg-sky-600/90 text-white border-sky-500'
                  : 'bg-white/85 dark:bg-slate-900/85 border-slate-300 dark:border-slate-700'
              }`}
              title="Toggle Grid"
            >
              <Grid3x3 className="w-3.5 h-3.5" /> Grid
            </button>
            <button
              type="button"
              onClick={() => setShowSymmetry((v) => !v)}
              className={`min-h-[38px] px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1 backdrop-blur-sm ${
                showSymmetry
                  ? 'bg-sky-600/90 text-white border-sky-500'
                  : 'bg-white/85 dark:bg-slate-900/85 border-slate-300 dark:border-slate-700'
              }`}
              title="Toggle Symmetry Guide"
            >
              <Crosshair className="w-3.5 h-3.5" /> Guide
            </button>
          </div>

          {/* Live Miniature Preview */}
          <div className="absolute bottom-2.5 right-2.5 p-1.5 rounded-lg bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 shadow-md pointer-events-none">
            <canvas ref={miniPreviewRef} width={88} height={88} className="w-[72px] h-[72px] sm:w-[88px] sm:h-[88px] block" />
          </div>

          {statusNote && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-lg bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-900 text-xs font-semibold shadow-lg pointer-events-none">
              {statusNote}
            </div>
          )}

          {/* Long-press / Context Menu */}
          {contextMenu && (
            <div
              className="fixed z-50 w-44 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-1 text-xs font-semibold"
              style={{ left: Math.min(contextMenu.x, window.innerWidth - 190), top: Math.min(contextMenu.y, window.innerHeight - 200) }}
            >
              <button
                type="button"
                onClick={() => {
                  duplicateSelection(contextMenu.sel);
                  setContextMenu(null);
                }}
                className="w-full min-h-[40px] px-2.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-left flex items-center gap-2"
              >
                <Copy className="w-3.5 h-3.5" /> Duplicate
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelection(contextMenu.sel);
                  setRightOpen(true);
                  setContextMenu(null);
                }}
                className="w-full min-h-[40px] px-2.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-left flex items-center gap-2"
              >
                <Sliders className="w-3.5 h-3.5" /> Properties
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteSelection(contextMenu.sel);
                  setContextMenu(null);
                }}
                className="w-full min-h-[40px] px-2.5 rounded hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400 text-left flex items-center gap-2"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            </div>
          )}
        </main>

        {/* RIGHT SIDEBAR — PROPERTIES */}
        {rightOpen && (
          <aside className="absolute inset-y-0 right-0 z-30 w-80 md:static md:w-72 lg:w-80 shrink-0 flex flex-col bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-xl md:shadow-none">
            <div className="flex items-center justify-between px-3 py-2.5 border-b border-slate-200 dark:border-slate-800">
              <span className="text-xs font-bold flex items-center gap-1.5">
                <Sliders className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                Properties · {selectedIsTurret ? 'Turret' : selectedBarrel ? 'Barrel' : selectedText ? 'Text / Character' : selectedDeco ? 'Decorative' : 'Tank Body'}
              </span>
              <button
                type="button"
                onClick={() => setRightOpen(false)}
                className="min-w-[38px] min-h-[38px] rounded-lg md:hidden flex items-center justify-center border border-slate-200 dark:border-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
              {/* TRANSFORM SECTION */}
              {(selectedBarrel || selectedDeco || selectedText) && (
                <PropSection title="Transform" open={openSections.transform} onToggle={() => toggleSection('transform')}>
                  {selectedBarrel && selectedIsTurret && (
                    <div className="space-y-2">
                      <NumSlider label="Offset X" value={selectedBarrel.offsetX} min={-40} max={60} step={1} def={0} onChange={(v) => updateBarrel({ offsetX: v })} />
                      <NumSlider label="Offset Y" value={selectedBarrel.offsetY} min={-50} max={50} step={1} def={0} onChange={(v) => updateBarrel({ offsetY: v })} />
                      <NumSlider label="Mount Angle (deg)" value={Math.round((selectedBarrel.angleOffset * 180) / Math.PI)} min={-180} max={180} step={1} def={0} onChange={(v) => updateBarrel({ angleOffset: (v * Math.PI) / 180 })} />
                      <NumSlider label="Turret Size" value={selectedBarrel.turretSize ?? 12} min={6} max={32} step={1} def={12} onChange={(v) => updateBarrel({ turretSize: v })} />
                    </div>
                  )}
                  {selectedBarrel && !selectedIsTurret && (
                    <div className="space-y-2">
                      <NumSlider label="Offset X" value={selectedBarrel.offsetX} min={-40} max={60} step={1} def={0} onChange={(v) => updateBarrel({ offsetX: v })} />
                      <NumSlider label="Offset Y" value={selectedBarrel.offsetY} min={-50} max={50} step={1} def={0} onChange={(v) => updateBarrel({ offsetY: v })} />
                      <NumSlider label="Length" value={selectedBarrel.length} min={10} max={95} step={1} def={42} onChange={(v) => updateBarrel({ length: v })} />
                      <NumSlider label="Width" value={selectedBarrel.width} min={4} max={56} step={1} def={19} onChange={(v) => updateBarrel({ width: v })} />
                      <NumSlider label="Angle (deg)" value={Math.round((selectedBarrel.angleOffset * 180) / Math.PI)} min={-180} max={180} step={1} def={0} onChange={(v) => updateBarrel({ angleOffset: (v * Math.PI) / 180 })} />
                    </div>
                  )}
                  {selectedDeco && (
                    <div className="space-y-2">
                      <NumSlider label="Offset X" value={selectedDeco.offsetX} min={-120} max={120} step={1} def={0} onChange={(v) => updateDeco({ offsetX: v })} />
                      <NumSlider label="Offset Y" value={selectedDeco.offsetY} min={-120} max={120} step={1} def={0} onChange={(v) => updateDeco({ offsetY: v })} />
                      <NumSlider label="Width" value={selectedDeco.width} min={4} max={140} step={1} def={26} onChange={(v) => updateDeco({ width: v })} />
                      <NumSlider label="Height" value={selectedDeco.height} min={4} max={140} step={1} def={26} onChange={(v) => updateDeco({ height: v })} />
                      <NumSlider label="Rotation (deg)" value={Math.round((selectedDeco.rotation * 180) / Math.PI)} min={-180} max={180} step={1} def={0} onChange={(v) => updateDeco({ rotation: (v * Math.PI) / 180 })} />
                      <NumSlider label="Layer Order (Z)" value={selectedDeco.zIndex} min={-20} max={20} step={1} def={1} onChange={(v) => updateDeco({ zIndex: v })} />
                    </div>
                  )}
                  {selectedText && (
                    <div className="space-y-2">
                      <label className="block">
                        <span className="text-[11px] font-semibold text-slate-500">Character / Text (up to 16 chars)</span>
                        <input
                          type="text"
                          maxLength={16}
                          value={selectedText.char}
                          onChange={(e) => updateTextDeco({ char: e.target.value })}
                          className="mt-1 w-full h-9 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-bold"
                        />
                      </label>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-500">Color</span>
                        <input
                          type="color"
                          value={selectedText.color}
                          onChange={(e) => updateTextDeco({ color: e.target.value })}
                          className="w-10 h-8 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                        />
                      </div>
                      <NumSlider label="Size" value={selectedText.size} min={8} max={72} step={1} def={18} onChange={(v) => updateTextDeco({ size: v })} />
                      <NumSlider label="Offset X" value={selectedText.x} min={-120} max={120} step={1} def={0} onChange={(v) => updateTextDeco({ x: v })} />
                      <NumSlider label="Offset Y" value={selectedText.y} min={-120} max={120} step={1} def={0} onChange={(v) => updateTextDeco({ y: v })} />
                      <NumSlider label="Rotation (deg)" value={Math.round(((selectedText.rotation ?? 0) * 180) / Math.PI)} min={-180} max={180} step={1} def={0} onChange={(v) => updateTextDeco({ rotation: (v * Math.PI) / 180 })} />
                      <button
                        type="button"
                        onClick={() => deleteSelection({ kind: 'text', id: selectedText.id })}
                        className="w-full min-h-[36px] rounded-lg border border-red-400/50 bg-red-500/10 text-red-600 dark:text-red-300 font-bold flex items-center justify-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete Text
                      </button>
                    </div>
                  )}
                </PropSection>
              )}

              {/* APPEARANCE SECTION */}
              <PropSection title="Appearance" open={openSections.appearance} onToggle={() => toggleSection('appearance')}>
                {selectedBarrel && selectedIsTurret ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-500">Turret Body</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          aria-label="Turret Body Color"
                          value={selectedBarrel.turretBodyColor || tank.color || TEAM_COLORS[save.selectedColor].fill}
                          onChange={(e) => updateBarrel({ turretBodyColor: e.target.value })}
                          className="w-10 h-8 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                        />
                        {selectedBarrel.turretBodyColor && (
                          <button type="button" onClick={() => updateBarrel({ turretBodyColor: undefined })} className="text-[10px] px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white">
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-500">Turret Outline</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          aria-label="Turret Outline Color"
                          value={selectedBarrel.turretBodyOutlineColor || tank.outlineColor || TEAM_COLORS[save.selectedColor].stroke}
                          onChange={(e) => updateBarrel({ turretBodyOutlineColor: e.target.value })}
                          className="w-10 h-8 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                        />
                        {selectedBarrel.turretBodyOutlineColor && (
                          <button type="button" onClick={() => updateBarrel({ turretBodyOutlineColor: undefined })} className="text-[10px] px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white">
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      Customize individual turret barrel colors &amp; shapes inside Turret Configuration below.
                    </p>
                  </div>
                ) : selectedBarrel ? (
                  <div className="space-y-2.5">
                    <label className="block">
                      <span className="text-[11px] font-semibold text-slate-500">Barrel Shape</span>
                      <select
                        value={selectedBarrel.shape === 'auto_turret' ? 'rect' : selectedBarrel.shape}
                        onChange={(e) => updateBarrel({ shape: e.target.value as BarrelShape })}
                        className="mt-1 w-full min-h-[38px] px-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                      >
                        {(['rect', 'trapezoid', 'flared', 'drone_spawner', 'twin_rail', 'rounded', 'gatling'] as BarrelShape[]).map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </label>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-500">Barrel Color</span>
                      <div className="flex items-center gap-1.5">
                        <input type="color" aria-label="Barrel Fill Color" value={selectedBarrel.color || '#94a3b8'} onChange={(e) => updateBarrel({ color: e.target.value })} className="w-10 h-8 rounded border border-slate-300 dark:border-slate-700 cursor-pointer" />
                        {selectedBarrel.color && (
                          <button type="button" onClick={() => updateBarrel({ color: undefined })} className="text-[10px] px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white">
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-500">Barrel Outline</span>
                      <div className="flex items-center gap-1.5">
                        <input type="color" aria-label="Barrel Outline Color" value={selectedBarrel.outlineColor || tank.outlineColor || '#334155'} onChange={(e) => updateBarrel({ outlineColor: e.target.value })} className="w-10 h-8 rounded border border-slate-300 dark:border-slate-700 cursor-pointer" />
                        {selectedBarrel.outlineColor && (
                          <button type="button" onClick={() => updateBarrel({ outlineColor: undefined })} className="text-[10px] px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white">
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                      <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block">Bullet Shape</span>
                      <div className="grid grid-cols-3 gap-1">
                        {(['circle', 'square', 'triangle', 'pentagon', 'star', 'diamond'] as BulletShape[]).map((s) => {
                          const active = (selectedBarrel.bulletShape ?? tank.bulletShape ?? 'circle') === s;
                          return (
                            <button
                              key={s}
                              type="button"
                              onClick={() => updateBarrel({ bulletShape: s })}
                              className={`min-h-[30px] px-1.5 rounded-lg text-[10px] font-bold capitalize border transition-colors ${
                                active
                                  ? 'bg-sky-500 border-sky-500 text-white'
                                  : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700 hover:border-sky-400'
                              }`}
                            >
                              {s}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-500">Bullet Color</span>
                        <div className="flex items-center gap-1.5">
                          <input type="color" aria-label="Barrel Bullet Color" value={selectedBarrel.bulletColor || tank.bulletColor || TEAM_COLORS[save.selectedColor].fill} onChange={(e) => updateBarrel({ bulletColor: e.target.value })} className="w-10 h-8 rounded border border-slate-300 dark:border-slate-700 cursor-pointer" />
                          {selectedBarrel.bulletColor && (
                            <button type="button" onClick={() => updateBarrel({ bulletColor: undefined })} className="text-[10px] px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white">
                              Reset
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-500">Bullet Outline</span>
                        <div className="flex items-center gap-1.5">
                          <input type="color" aria-label="Barrel Bullet Outline Color" value={selectedBarrel.bulletOutlineColor || tank.bulletOutlineColor || darkenHexColor(selectedBarrel.bulletColor || tank.bulletColor || TEAM_COLORS[save.selectedColor].fill, 0.25)} onChange={(e) => updateBarrel({ bulletOutlineColor: e.target.value })} className="w-10 h-8 rounded border border-slate-300 dark:border-slate-700 cursor-pointer" />
                          {selectedBarrel.bulletOutlineColor && (
                            <button type="button" onClick={() => updateBarrel({ bulletOutlineColor: undefined })} className="text-[10px] px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white">
                              Reset
                            </button>
                          )}
                        </div>
                      </div>
                      <BulletPreviewCanvas
                        shape={selectedBarrel.bulletShape ?? tank.bulletShape ?? 'circle'}
                        fillColor={selectedBarrel.bulletColor || tank.bulletColor || (selectedBarrel.isHealing || tank.powers?.healingBullets?.enabled ? (tank.powers?.healingBullets?.color || '#22c55e') : TEAM_COLORS[save.selectedColor].fill)}
                        outlineColor={selectedBarrel.bulletOutlineColor || tank.bulletOutlineColor}
                        radius={selectedBarrel.bulletSizeOverride ? selectedBarrel.bulletSize : Math.max(3, selectedBarrel.width * 0.5)}
                        isHealing={Boolean(selectedBarrel.isHealing || tank.powers?.healingBullets?.enabled)}
                      />
                    </div>
                  </div>
                ) : selectedDeco ? (
                  <div className="space-y-2">
                    <label className="block">
                      <span className="text-[11px] font-semibold text-slate-500">Shape</span>
                      <select
                        value={selectedDeco.shape}
                        onChange={(e) => updateDeco({ shape: e.target.value as DecorativeShape })}
                        className="mt-1 w-full min-h-[38px] px-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                      >
                        {(['circle', 'rect', 'square', 'triangle', 'pentagon', 'hexagon', 'star', 'diamond', 'ring', 'cross'] as DecorativeShape[]).map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </label>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-500">Fill Color</span>
                      <input type="color" value={selectedDeco.color || '#cbd5e1'} onChange={(e) => updateDeco({ color: e.target.value })} className="w-10 h-8 rounded border border-slate-300 dark:border-slate-700 cursor-pointer" />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-500">Stroke Color</span>
                      <input type="color" value={selectedDeco.strokeColor || '#334155'} onChange={(e) => updateDeco({ strokeColor: e.target.value })} className="w-10 h-8 rounded border border-slate-300 dark:border-slate-700 cursor-pointer" />
                    </div>
                    <NumSlider label="Stroke Width" value={selectedDeco.strokeWidth ?? 2} min={0} max={10} step={0.5} def={2} onChange={(v) => updateDeco({ strokeWidth: v })} />
                    <NumSlider label="Opacity" value={selectedDeco.opacity ?? 1} min={0.1} max={1} step={0.05} def={1} onChange={(v) => updateDeco({ opacity: v })} />
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <label className="block">
                      <span className="text-[11px] font-semibold text-slate-500">Hull Shape</span>
                      <select
                        value={tank.bodyShape}
                        onChange={(e) => commitTank((p) => ({ ...p, bodyShape: e.target.value as BodyShape }))}
                        className="mt-1 w-full min-h-[38px] px-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                      >
                        {(['circle', 'square', 'triangle', 'pentagon', 'hexagon', 'star'] as BodyShape[]).map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </label>
                    <NumSlider label="Body Size" value={tank.bodySize} min={14} max={42} step={1} def={24} onChange={(v) => commitTank((p) => ({ ...p, bodySize: v }), false)} />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-500">Tank Color</span>
                      <div className="flex items-center gap-1.5">
                        <input type="color" aria-label="Custom Tank Color" value={tank.color || TEAM_COLORS[save.selectedColor].fill} onChange={(e) => commitTank((p) => ({ ...p, color: e.target.value }), false)} className="w-10 h-8 rounded border border-slate-300 dark:border-slate-700 cursor-pointer" />
                        {tank.color && (
                          <button type="button" onClick={() => commitTank((p) => ({ ...p, color: undefined }))} className="text-[10px] px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white">
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-500">Outline Color</span>
                      <div className="flex items-center gap-1.5">
                        <input type="color" aria-label="Custom Tank Outline Color" value={tank.outlineColor || TEAM_COLORS[save.selectedColor].stroke} onChange={(e) => commitTank((p) => ({ ...p, outlineColor: e.target.value }), false)} className="w-10 h-8 rounded border border-slate-300 dark:border-slate-700 cursor-pointer" />
                        {tank.outlineColor && (
                          <button type="button" onClick={() => commitTank((p) => ({ ...p, outlineColor: undefined }))} className="text-[10px] px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white">
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                      <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block">Default Bullet Style</span>
                      <div className="grid grid-cols-3 gap-1">
                        {(['circle', 'square', 'triangle', 'pentagon', 'star', 'diamond'] as BulletShape[]).map((s) => {
                          const active = (tank.bulletShape ?? 'circle') === s;
                          return (
                            <button
                              key={s}
                              type="button"
                              onClick={() => commitTank((p) => ({ ...p, bulletShape: s }))}
                              className={`min-h-[30px] px-1.5 rounded-lg text-[10px] font-bold capitalize border transition-colors ${
                                active
                                  ? 'bg-sky-500 border-sky-500 text-white'
                                  : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700 hover:border-sky-400'
                              }`}
                            >
                              {s}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-500">Bullet Color</span>
                        <div className="flex items-center gap-1.5">
                          <input type="color" aria-label="Custom Default Bullet Color" value={tank.bulletColor || TEAM_COLORS[save.selectedColor].fill} onChange={(e) => commitTank((p) => ({ ...p, bulletColor: e.target.value }), false)} className="w-10 h-8 rounded border border-slate-300 dark:border-slate-700 cursor-pointer" />
                          {tank.bulletColor && (
                            <button type="button" onClick={() => commitTank((p) => ({ ...p, bulletColor: undefined }))} className="text-[10px] px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white">
                              Reset
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-500">Bullet Outline</span>
                        <div className="flex items-center gap-1.5">
                          <input type="color" aria-label="Custom Default Bullet Outline Color" value={tank.bulletOutlineColor || darkenHexColor(tank.bulletColor || TEAM_COLORS[save.selectedColor].fill, 0.25)} onChange={(e) => commitTank((p) => ({ ...p, bulletOutlineColor: e.target.value }), false)} className="w-10 h-8 rounded border border-slate-300 dark:border-slate-700 cursor-pointer" />
                          {tank.bulletOutlineColor && (
                            <button type="button" onClick={() => commitTank((p) => ({ ...p, bulletOutlineColor: undefined }))} className="text-[10px] px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white">
                              Reset
                            </button>
                          )}
                        </div>
                      </div>
                      <BulletPreviewCanvas
                        shape={tank.bulletShape ?? 'circle'}
                        fillColor={tank.bulletColor || (tank.powers?.healingBullets?.enabled ? (tank.powers?.healingBullets?.color || '#22c55e') : TEAM_COLORS[save.selectedColor].fill)}
                        outlineColor={tank.bulletOutlineColor}
                        radius={tank.barrels[0] ? (tank.barrels[0].bulletSizeOverride ? tank.barrels[0].bulletSize : Math.max(3, tank.barrels[0].width * 0.5)) : 10}
                        isHealing={Boolean(tank.powers?.healingBullets?.enabled)}
                      />
                    </div>
                    <label className="flex items-center gap-2 pt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(tank.isHealer)}
                        onChange={(e) => commitTank((p) => ({ ...p, isHealer: e.target.checked }))}
                        className="accent-emerald-600"
                      />
                      <span className="font-semibold">Healer / Medic "+" Icon</span>
                    </label>
                  </div>
                )}
              </PropSection>

              {/* COMBAT & PROJECTILE (REGULAR BARRELS ONLY) */}
              {selectedBarrel && !selectedIsTurret && (
                <PropSection title="Combat & Projectile" open={openSections.combat} onToggle={() => toggleSection('combat')}>
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="block">
                        <span className="text-[10px] font-semibold text-slate-500">Projectile</span>
                        <select
                          value={selectedBarrel.projectileType}
                          onChange={(e) => updateBarrel({ projectileType: e.target.value as ProjectileType })}
                          className="mt-0.5 w-full min-h-[34px] px-1.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                        >
                          {(['bullet', 'rocket', 'drone', 'trap', 'minion', 'swarm', 'missile'] as ProjectileType[]).map((pt) => (
                            <option key={pt} value={pt}>{pt}</option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-[10px] font-semibold text-slate-500">Behavior</span>
                        <select
                          value={selectedBarrel.weaponBehavior}
                          onChange={(e) => updateBarrel({ weaponBehavior: e.target.value as WeaponBehavior })}
                          className="mt-0.5 w-full min-h-[34px] px-1.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                        >
                          {(['standard', 'homing', 'split', 'boomer', 'thruster', 'stealth_shot'] as WeaponBehavior[]).map((wb) => (
                            <option key={wb} value={wb}>{wb}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <NumSlider label="Damage Mult" value={selectedBarrel.damageMultiplier} min={0} max={6} step={0.05} def={1} onChange={(v) => updateBarrel({ damageMultiplier: v })} />
                    <NumSlider label="Reload (s)" value={selectedBarrel.reloadTime} min={0.08} max={5} step={0.02} def={0.42} onChange={(v) => updateBarrel({ reloadTime: v })} />
                    <NumSlider label="Bullet Speed" value={selectedBarrel.bulletSpeed} min={80} max={1400} step={10} def={540} onChange={(v) => updateBarrel({ bulletSpeed: v })} />
                    <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          {selectedBarrel.bulletSizeOverride ? 'Bullet Size (Custom)' : `Bullet Size (Auto: ${(selectedBarrel.width * 0.5).toFixed(1)}px)`}
                        </span>
                        {selectedBarrel.bulletSizeOverride && (
                          <button
                            type="button"
                            onClick={() =>
                              updateBarrel({
                                bulletSizeOverride: false,
                                bulletSize: Math.max(3, Math.round(selectedBarrel.width * 5) / 10),
                              })
                            }
                            className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 hover:bg-sky-500/25"
                          >
                            Link to Width
                          </button>
                        )}
                      </div>
                      <NumSlider
                        label="Bullet Size"
                        value={selectedBarrel.bulletSizeOverride ? selectedBarrel.bulletSize : Math.max(3, Math.round(selectedBarrel.width * 5) / 10)}
                        min={3}
                        max={40}
                        step={0.5}
                        def={Math.max(3, Math.round(selectedBarrel.width * 5) / 10)}
                        onChange={(v) => updateBarrel({ bulletSize: v, bulletSizeOverride: true })}
                      />
                    </div>
                    <NumSlider label="Penetration" value={selectedBarrel.penetration} min={1} max={100} step={1} def={12} onChange={(v) => updateBarrel({ penetration: v })} />
                    <NumSlider label="Recoil" value={selectedBarrel.recoil} min={0} max={350} step={5} def={30} onChange={(v) => updateBarrel({ recoil: v })} />
                    <NumSlider label="Spread" value={selectedBarrel.spread} min={0} max={1.5} step={0.01} def={0.04} onChange={(v) => updateBarrel({ spread: v })} />
                    <NumSlider label="Burst Count" value={selectedBarrel.burstCount} min={1} max={6} step={1} def={1} onChange={(v) => updateBarrel({ burstCount: v })} />
                    <NumSlider label="Pellets" value={selectedBarrel.projectileCount} min={1} max={8} step={1} def={1} onChange={(v) => updateBarrel({ projectileCount: v })} />
                    <NumSlider label="Max Drones" value={selectedBarrel.maxDrones ?? 4} min={1} max={20} step={1} def={4} onChange={(v) => updateBarrel({ maxDrones: v })} />
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-1">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          aria-label="Auto-fire barrel"
                          checked={selectedBarrel.autoFire}
                          onChange={(e) => updateBarrel({ autoFire: e.target.checked })}
                          className="accent-sky-600"
                        />
                        Auto-fire
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          aria-label="Disable manual fire for barrel"
                          checked={Boolean(selectedBarrel.disableManualFire)}
                          onChange={(e) => updateBarrel({ disableManualFire: e.target.checked })}
                          className="accent-amber-600"
                        />
                        Disable Manual Fire
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          aria-label="Healing barrel"
                          checked={Boolean(selectedBarrel.isHealing)}
                          onChange={(e) => updateBarrel({ isHealing: e.target.checked })}
                          className="accent-emerald-600"
                        />
                        Healing
                      </label>
                    </div>
                  </div>
                </PropSection>
              )}

              {/* TURRET CONFIGURATION (separate from regular barrels; defaults to Default Tank) */}
              {selectedBarrel && selectedIsTurret && (() => {
                const tBarrels = getEffectiveTurretBarrels(selectedBarrel);
                const activeTb = tBarrels.find((tb) => tb.id === selectedTurretBarrelId) ?? tBarrels[0] ?? null;
                const commitTurretBarrels = (next: BarrelConfig[], selectId?: string | null) => {
                  updateBarrel({
                    turretBarrels: next,
                    turretBarrelCount: (next.length >= 1 && next.length <= 4 ? next.length : 1) as 1 | 2 | 3 | 4,
                  });
                  if (selectId !== undefined) setSelectedTurretBarrelId(selectId);
                };
                const updateSubBarrel = (patch: Partial<BarrelConfig>) => {
                  if (!activeTb) return;
                  commitTurretBarrels(
                    tBarrels.map((tb) => (tb.id === activeTb.id ? { ...tb, ...patch } : tb)),
                  );
                };
                return (
                  <PropSection title="Turret Configuration" open={openSections.combat} onToggle={() => toggleSection('combat')}>
                    <div className="space-y-2.5">
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        Defaults match the Default Tank (Length 42, Width 19, Reload 0.40s, no inherited tank stats or powers).
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            aria-label="Auto-fire turret"
                            checked={selectedBarrel.autoFire}
                            onChange={(e) => updateBarrel({ autoFire: e.target.checked })}
                            className="accent-indigo-600"
                          />
                          Auto-fire
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            aria-label="Disable manual fire for turret"
                            checked={Boolean(selectedBarrel.disableManualFire)}
                            onChange={(e) => updateBarrel({ disableManualFire: e.target.checked })}
                            className="accent-amber-600"
                          />
                          Disable Manual Fire
                        </label>
                      </div>

                      <div className="space-y-1">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Quick Barrel Presets
                        </span>
                        <div className="grid grid-cols-4 gap-1">
                          {([1, 2, 3, 4] as const).map((cnt) => {
                            const active = tBarrels.length === cnt;
                            return (
                              <button
                                key={cnt}
                                type="button"
                                aria-label={`${cnt} Barrel`}
                                onClick={() => {
                                  const built = createDefaultTurretBarrels(cnt);
                                  commitTurretBarrels(built, built[0]?.id ?? null);
                                }}
                                className={`py-1.5 rounded-md text-[10px] font-bold border transition-colors ${
                                  active
                                    ? 'bg-indigo-600 border-indigo-500 text-white'
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
                                }`}
                              >
                                {cnt} Barrel
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Customizable Mini-Tank Barrel List */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                            Turret Barrels ({tBarrels.length})
                          </span>
                          <button
                            type="button"
                            aria-label="Add Turret Barrel"
                            onClick={() => {
                              if (tBarrels.length >= 12) return;
                              const newTb = createDefaultTankBarrelTemplate(genId('tb'), {
                                label: `Barrel ${tBarrels.length + 1}`,
                                angleOffset: ((tBarrels.length * Math.PI) / 4) % (Math.PI * 2),
                                recoil: 0,
                                autoFire: false,
                              });
                              commitTurretBarrels([...tBarrels, newTb], newTb.id);
                            }}
                            className="px-1.5 py-0.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[10px] font-bold"
                          >
                            + Add
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {tBarrels.map((tb, tbIdx) => {
                            const isSel = activeTb?.id === tb.id;
                            return (
                              <button
                                key={tb.id}
                                type="button"
                                onClick={() => setSelectedTurretBarrelId(tb.id)}
                                className={`px-2 py-1 rounded text-[10px] font-semibold border transition-colors ${
                                  isSel
                                    ? 'bg-indigo-600 border-indigo-500 text-white'
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                                }`}
                              >
                                {tb.label || `Barrel ${tbIdx + 1}`}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Full Controls for Selected Turret Barrel */}
                      {activeTb && (
                        <div className="rounded-md border border-slate-200 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/70 p-2 space-y-2">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] font-bold text-slate-700 dark:text-slate-200 truncate">
                              Edit: {activeTb.label || 'Turret Barrel'}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                aria-label="Duplicate Turret Barrel"
                                onClick={() => {
                                  if (tBarrels.length >= 12) return;
                                  const dup: BarrelConfig = {
                                    ...activeTb,
                                    id: genId('tb'),
                                    label: `${activeTb.label || 'Barrel'} Copy`,
                                  };
                                  commitTurretBarrels([...tBarrels, dup], dup.id);
                                }}
                                className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[9px] font-bold hover:border-indigo-400"
                              >
                                Dup
                              </button>
                              {tBarrels.length > 1 && (
                                <button
                                  type="button"
                                  aria-label="Delete Turret Barrel"
                                  onClick={() => {
                                    const next = tBarrels.filter((tb) => tb.id !== activeTb.id);
                                    commitTurretBarrels(next, next[0]?.id ?? null);
                                  }}
                                  className="px-1.5 py-0.5 rounded border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-[9px] font-bold hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                >
                                  Del
                                </button>
                              )}
                            </div>
                          </div>
                          <NumSlider label="Length" value={activeTb.length} min={6} max={95} step={1} def={42} onChange={(v) => updateSubBarrel({ length: v })} />
                          <NumSlider label="Width" value={activeTb.width} min={4} max={56} step={1} def={19} onChange={(v) => updateSubBarrel({ width: v })} />
                          <NumSlider label="Offset X" value={activeTb.offsetX} min={-40} max={60} step={1} def={0} onChange={(v) => updateSubBarrel({ offsetX: v })} />
                          <NumSlider label="Offset Y" value={activeTb.offsetY} min={-50} max={50} step={1} def={0} onChange={(v) => updateSubBarrel({ offsetY: v })} />
                          <NumSlider
                            label="Angle (deg)"
                            value={Math.round((activeTb.angleOffset * 180) / Math.PI)}
                            min={-180}
                            max={180}
                            step={1}
                            def={0}
                            onChange={(deg) => updateSubBarrel({ angleOffset: (deg * Math.PI) / 180 })}
                          />
                          <div className="grid grid-cols-2 gap-1.5">
                            <label className="space-y-0.5">
                              <span className="text-[10px] font-semibold text-slate-500">Shape</span>
                              <select
                                aria-label="Turret Barrel Shape"
                                value={activeTb.shape === 'auto_turret' ? 'rect' : activeTb.shape}
                                onChange={(e) => updateSubBarrel({ shape: e.target.value as BarrelShape })}
                                className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 py-1 text-[10px]"
                              >
                                {(['rect', 'trapezoid', 'flared', 'drone_spawner', 'twin_rail', 'rounded', 'gatling'] as BarrelShape[]).map((s) => (
                                  <option key={s} value={s}>{s}</option>
                                ))}
                              </select>
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[10px] font-semibold text-slate-500">Projectile</span>
                              <select
                                aria-label="Turret Projectile Type"
                                value={activeTb.projectileType}
                                onChange={(e) => updateSubBarrel({ projectileType: e.target.value as ProjectileType })}
                                className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 py-1 text-[10px]"
                              >
                                {(['bullet', 'rocket', 'drone', 'trap', 'minion', 'swarm', 'missile'] as ProjectileType[]).map((pt) => (
                                  <option key={pt} value={pt}>{pt}</option>
                                ))}
                              </select>
                            </label>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <label className="flex items-center justify-between gap-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                              <span>Barrel Color</span>
                              <input
                                type="color"
                                aria-label="Turret Barrel Color"
                                value={activeTb.color || '#94a3b8'}
                                onChange={(e) => updateSubBarrel({ color: e.target.value })}
                                className="w-8 h-6 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                              />
                            </label>
                            <label className="flex items-center justify-between gap-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                              <span>Bullet Color</span>
                              <input
                                type="color"
                                aria-label="Turret Bullet Color"
                                value={activeTb.bulletColor || TEAM_COLORS[save.selectedColor].fill}
                                onChange={(e) => updateSubBarrel({ bulletColor: e.target.value, bulletOutlineColor: darkenHexColor(e.target.value, 0.25) })}
                                className="w-8 h-6 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                              />
                            </label>
                          </div>
                          <NumSlider label="Damage Mult" value={activeTb.damageMultiplier} min={0} max={6} step={0.05} def={1} onChange={(v) => updateSubBarrel({ damageMultiplier: v })} />
                          <NumSlider label="Reload (s)" value={activeTb.reloadTime} min={0.08} max={5} step={0.02} def={0.4} onChange={(v) => updateSubBarrel({ reloadTime: v })} />
                          <NumSlider label="Bullet Speed" value={activeTb.bulletSpeed} min={80} max={1400} step={10} def={540} onChange={(v) => updateSubBarrel({ bulletSpeed: v })} />
                          <NumSlider label="Penetration" value={activeTb.penetration} min={1} max={100} step={1} def={12} onChange={(v) => updateSubBarrel({ penetration: v })} />
                          <NumSlider label="Spread" value={activeTb.spread} min={0} max={1.5} step={0.01} def={0.04} onChange={(v) => updateSubBarrel({ spread: v })} />
                          <NumSlider label="Pellets" value={activeTb.projectileCount} min={1} max={8} step={1} def={1} onChange={(v) => updateSubBarrel({ projectileCount: v })} />
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-0.5 text-[10px]">
                            <label className="flex items-center gap-1 cursor-pointer">
                              <input
                                type="checkbox"
                                aria-label="Auto-fire turret barrel"
                                checked={activeTb.autoFire}
                                onChange={(e) => updateSubBarrel({ autoFire: e.target.checked })}
                                className="accent-indigo-600"
                              />
                              Auto-fire
                            </label>
                            <label className="flex items-center gap-1 cursor-pointer">
                              <input
                                type="checkbox"
                                aria-label="Disable manual fire for turret barrel"
                                checked={Boolean(activeTb.disableManualFire)}
                                onChange={(e) => updateSubBarrel({ disableManualFire: e.target.checked })}
                                className="accent-amber-600"
                              />
                              No Manual
                            </label>
                            <label className="flex items-center gap-1 cursor-pointer">
                              <input
                                type="checkbox"
                                aria-label="Healing turret barrel"
                                checked={Boolean(activeTb.isHealing)}
                                onChange={(e) => updateSubBarrel({ isHealing: e.target.checked })}
                                className="accent-emerald-600"
                              />
                              Healing
                            </label>
                          </div>

                          <PropSection
                            title="Bullet Powers (Sub-Barrel)"
                            open={Boolean(openSections.subBarrelPowers)}
                            onToggle={() => toggleSection('subBarrelPowers')}
                          >
                            <TankPowersSection
                              bulletOnly
                              compact
                              powersOverride={activeTb.powers}
                              inheritedPowers={selectedBarrel.powers}
                              helperText="Overrides this turret's bullet powers for this sub-barrel only."
                              onChange={(next) => updateSubBarrel({ powers: next })}
                            />
                          </PropSection>
                        </div>
                      )}

                      <PropSection
                        title="Bullet Powers (Turret)"
                        open={Boolean(openSections.turretPowers)}
                        onToggle={() => toggleSection('turretPowers')}
                      >
                        <TankPowersSection
                          bulletOnly
                          compact
                          powersOverride={selectedBarrel.powers}
                          helperText="Applies only to this turret (does not inherit parent tank powers)."
                          onChange={(next) => updateBarrel({ powers: next })}
                        />
                      </PropSection>
                    </div>
                  </PropSection>
                );
              })()}

              {/* NON-DESTRUCTIVE ACTION + INDIVIDUAL BULLET POWERS FOR REGULAR BARRELS */}
              {selectedBarrel && !selectedIsTurret && (
                <>
                  <button
                    type="button"
                    aria-label="Add Mini-Tank Turret"
                    onClick={addTankTurret}
                    className="w-full min-h-[38px] rounded-lg border border-indigo-400/60 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Mini-Tank Turret (keeps this barrel)
                  </button>
                  <PropSection
                    title="Bullet Powers (Barrel)"
                    open={Boolean(openSections.barrelPowers)}
                    onToggle={() => toggleSection('barrelPowers')}
                  >
                    <TankPowersSection
                      bulletOnly
                      compact
                      powersOverride={selectedBarrel.powers}
                      inheritedPowers={tank.powers}
                      helperText="Overrides tank bullet powers for this barrel without increasing bullet size."
                      onChange={(next) => updateBarrel({ powers: next })}
                    />
                  </PropSection>
                </>
              )}

              {/* TANK STATS (12 MULTIPLIERS) */}
              <PropSection title="Tank Stats (12)" open={openSections.stats} onToggle={() => toggleSection('stats')}>
                <div className="space-y-2">
                  <NumSlider label="Health Mult" value={tank.healthMultiplier} min={0.5} max={3} step={0.05} def={1} onChange={(v) => commitTank((p) => ({ ...p, healthMultiplier: v }), false)} />
                  <NumSlider label="Regen Mult" value={tank.regenMultiplier} min={0.2} max={3.5} step={0.05} def={1} onChange={(v) => commitTank((p) => ({ ...p, regenMultiplier: v }), false)} />
                  <NumSlider label="Body Damage" value={tank.bodyDamageMultiplier} min={0.5} max={3} step={0.05} def={1} onChange={(v) => commitTank((p) => ({ ...p, bodyDamageMultiplier: v }), false)} />
                  <NumSlider label="Move Speed" value={tank.speedMultiplier} min={0.5} max={2} step={0.05} def={1} onChange={(v) => commitTank((p) => ({ ...p, speedMultiplier: v }), false)} />
                  <NumSlider label="Reload Mult" value={tank.reloadMultiplier ?? 1} min={0.4} max={2.5} step={0.05} def={1} onChange={(v) => commitTank((p) => ({ ...p, reloadMultiplier: v }), false)} />
                  <NumSlider label="Bullet Damage" value={tank.bulletDamageMultiplier ?? 1} min={0.3} max={3} step={0.05} def={1} onChange={(v) => commitTank((p) => ({ ...p, bulletDamageMultiplier: v }), false)} />
                  <NumSlider label="Bullet Speed" value={tank.bulletSpeedMultiplier ?? 1} min={0.4} max={2.5} step={0.05} def={1} onChange={(v) => commitTank((p) => ({ ...p, bulletSpeedMultiplier: v }), false)} />
                  <NumSlider label="Bullet Pen" value={tank.bulletPenetrationMultiplier ?? 1} min={0.4} max={3} step={0.05} def={1} onChange={(v) => commitTank((p) => ({ ...p, bulletPenetrationMultiplier: v }), false)} />
                  <NumSlider label="Bullet Size" value={tank.bulletSizeMultiplier ?? 1} min={0.5} max={2.5} step={0.05} def={1} onChange={(v) => commitTank((p) => ({ ...p, bulletSizeMultiplier: v }), false)} />
                  <NumSlider label="Drone Bonus" value={tank.droneCountBonus ?? 0} min={0} max={12} step={1} def={0} onChange={(v) => commitTank((p) => ({ ...p, droneCountBonus: v }), false)} />
                  <NumSlider label="Heal Power" value={tank.healingPowerMultiplier ?? 1} min={0.2} max={3.5} step={0.05} def={1} onChange={(v) => commitTank((p) => ({ ...p, healingPowerMultiplier: v }), false)} />
                  <NumSlider label="FOV Mult" value={tank.fovMultiplier} min={0.8} max={1.6} step={0.02} def={1} onChange={(v) => commitTank((p) => ({ ...p, fovMultiplier: v }), false)} />
                </div>
              </PropSection>

              {/* POWERS (PASSIVE) */}
              <PropSection title="Powers (Passive)" open={Boolean(openSections.powers)} onToggle={() => toggleSection('powers')}>
                <TankPowersSection
                  tank={tank}
                  onChange={(powers) => commitTank((p) => ({ ...p, powers }), false)}
                />
              </PropSection>

              {/* ABILITIES */}
              <PropSection title="Abilities" open={openSections.abilities} onToggle={() => toggleSection('abilities')}>
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['healing_aura', 'explosion', 'poison', 'homing'] as AbilityType[]).map((ab) => (
                      <button
                        key={ab}
                        type="button"
                        onClick={() => {
                          const newAb: TankAbilityConfig = {
                            id: genId('ab'),
                            type: ab,
                            enabled: true,
                            activation: ab === 'healing_aura' ? 'passive' : ab === 'explosion' ? 'active' : 'on_hit',
                            cooldown: ab === 'explosion' ? 5 : 4,
                            duration: ab === 'poison' ? 3 : 1,
                            radius: ab === 'healing_aura' ? 190 : ab === 'explosion' ? 160 : 300,
                            strength: ab === 'explosion' ? 60 : ab === 'healing_aura' ? 18 : ab === 'poison' ? 14 : 6,
                          };
                          commitTank((p) => ({ ...p, abilities: [...(p.abilities ?? []), newAb] }));
                        }}
                        className="min-h-[34px] px-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold capitalize"
                      >
                        + {ab.replace('_', ' ')}
                      </button>
                    ))}
                  </div>
                  {(tank.abilities ?? []).map((ab) => (
                    <div key={ab.id} className="p-2 rounded border border-slate-200 dark:border-slate-700 space-y-1.5">
                      <div className="flex items-center justify-between font-bold capitalize">
                        <span>{ab.type.replace('_', ' ')}</span>
                        <button type="button" onClick={() => commitTank((p) => ({ ...p, abilities: (p.abilities ?? []).filter((x) => x.id !== ab.id) }))} className="text-red-500">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <select
                        value={ab.activation}
                        onChange={(e) => commitTank((p) => ({ ...p, abilities: (p.abilities ?? []).map((x) => (x.id === ab.id ? { ...x, activation: e.target.value as AbilityActivation } : x)) }))}
                        className="w-full min-h-[32px] px-1.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                      >
                        {(['active', 'passive', 'on_hit', 'on_death', 'interval'] as AbilityActivation[]).map((act) => (
                          <option key={act} value={act}>{act}</option>
                        ))}
                      </select>
                      <NumSlider label="Radius" value={ab.radius} min={40} max={480} step={10} def={160} onChange={(v) => commitTank((p) => ({ ...p, abilities: (p.abilities ?? []).map((x) => (x.id === ab.id ? { ...x, radius: v } : x)) }), false)} />
                      <NumSlider label="Strength" value={ab.strength} min={1} max={200} step={1} def={18} onChange={(v) => commitTank((p) => ({ ...p, abilities: (p.abilities ?? []).map((x) => (x.id === ab.id ? { ...x, strength: v } : x)) }), false)} />
                    </div>
                  ))}
                </div>
              </PropSection>

              {/* PROGRESSION & UPGRADE TREE LINKS */}
              <PropSection title="Progression & Tree" open={openSections.progression} onToggle={() => toggleSection('progression')}>
                <div className="space-y-2.5">
                  <NumSlider label="Unlock Level" value={tank.unlockLevel} min={1} max={HARD_MAX_PLAYER_LEVEL} step={1} def={1} onChange={(v) => commitTank((p) => ({ ...p, unlockLevel: v }), false)} />
                  <label className="block">
                    <span className="text-[11px] font-semibold text-slate-500">Tier</span>
                    <select
                      value={tank.tier}
                      onChange={(e) => {
                        const nextTier = Number(e.target.value);
                        const match = PROGRESSION_TIERS.find((t) => t.tier === nextTier);
                        commitTank((p) => ({ ...p, tier: nextTier, unlockLevel: match ? match.unlockLevel : p.unlockLevel }));
                      }}
                      className="mt-1 w-full min-h-[36px] px-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    >
                      {PROGRESSION_TIERS.map((t) => (
                        <option key={t.tier} value={t.tier}>{t.label} (Lv {t.unlockLevel})</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer font-semibold">
                    <input
                      type="checkbox"
                      checked={Boolean(tank.isStarter)}
                      onChange={(e) => {
                        const nextVal = e.target.checked;
                        commitTank((p) => ({ ...p, isStarter: nextVal, tier: nextVal ? 0 : p.tier, unlockLevel: nextVal ? 1 : p.unlockLevel }));
                        if (activePack) {
                          onUpdateSave((prev) => ({
                            ...prev,
                            packs: prev.packs.map((pk) => (pk.id === activePack.id ? toggleStarterTank(pk, tank.id, nextVal) : pk)),
                          }));
                        }
                      }}
                      className="accent-amber-500"
                    />
                    Starter Tank in Pack
                  </label>

                  {/* Parent links */}
                  <div>
                    <span className="text-[11px] font-semibold text-slate-500">Parent Tanks (Upgrades From)</span>
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        const pid = e.target.value;
                        if (!pid) return;
                        commitTank((p) => ({ ...p, parentIds: Array.from(new Set([...p.parentIds, pid])) }));
                        if (activePack) {
                          onUpdateSave((prev) => ({
                            ...prev,
                            packs: prev.packs.map((pk) => (pk.id === activePack.id ? addUpgradeLink(pk, pid, tank.id) : pk)),
                          }));
                        }
                        e.target.value = '';
                      }}
                      className="mt-1 w-full min-h-[36px] px-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    >
                      <option value="">+ Add parent tank...</option>
                      {allLinkCandidates.map((c) => (
                        <option key={`p_${c.id}`} value={c.id}>{c.label}</option>
                      ))}
                    </select>
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {tank.parentIds.map((pid) => (
                        <button
                          key={pid}
                          type="button"
                          onClick={() => {
                            commitTank((p) => ({ ...p, parentIds: p.parentIds.filter((x) => x !== pid) }));
                            if (activePack) {
                              onUpdateSave((prev) => ({
                                ...prev,
                                packs: prev.packs.map((pk) => (pk.id === activePack.id ? removeUpgradeLink(pk, pid, tank.id) : pk)),
                              }));
                            }
                          }}
                          className="px-2 py-1 rounded bg-slate-200 dark:bg-slate-800 text-[10px] font-semibold flex items-center gap-1"
                        >
                          {pid} <X className="w-3 h-3" />
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Replace Tank shortcut */}
                  <button
                    type="button"
                    onClick={() => {
                      handleSaveToPack();
                      setPackModalTab('replace');
                      setPackModalOpen(true);
                    }}
                    className="w-full min-h-[40px] rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-bold flex items-center justify-center gap-1.5"
                  >
                    <Replace className="w-4 h-4" /> Replace Tank / Override Stock
                  </button>
                </div>
              </PropSection>

              {/* UPGRADES & LEVEL CAPS */}
              <PropSection title="Upgrades & Caps" open={Boolean(openSections.upgrades)} onToggle={() => toggleSection('upgrades')}>
                <div className="space-y-2.5">
                  <NumSlider
                    label="Default Stat Cap"
                    value={tank.statCapOverride ?? 7}
                    min={MIN_CUSTOM_STAT_CAP}
                    max={MAX_CUSTOM_STAT_CAP}
                    step={1}
                    def={7}
                    onChange={(v) => commitTank((p) => ({ ...p, statCapOverride: v }), false)}
                  />
                  <div className="space-y-1.5 pt-1 border-t border-slate-200 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Enabled Upgrades</span>
                      <button
                        type="button"
                        onClick={() => commitTank((p) => ({ ...p, enabledUpgrades: undefined, statCaps: undefined, statCapOverride: undefined }))}
                        className="text-[10px] font-bold text-sky-600 dark:text-sky-400 hover:underline"
                      >
                        Reset Defaults
                      </button>
                    </div>
                    {ALL_STAT_DEFINITIONS.map((st) => {
                      const defaultList = tank.isHealer
                        ? (['healthRegen', 'maxHealth', 'bodyDamage', 'bulletSpeed', 'healingPower', 'reload', 'movementSpeed'] as StatKey[])
                        : (['healthRegen', 'maxHealth', 'bodyDamage', 'bulletSpeed', 'bulletPenetration', 'bulletDamage', 'reload', 'movementSpeed'] as StatKey[]);
                      const enabledList = tank.enabledUpgrades && tank.enabledUpgrades.length > 0 ? tank.enabledUpgrades : defaultList;
                      const isEnabled = enabledList.includes(st.key);
                      const curCap = getStatCapForTank(tank, st.key);
                      return (
                        <div key={st.key} className="flex items-center justify-between gap-2 py-1 px-1.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                          <label className="flex items-center gap-1.5 cursor-pointer min-w-0 flex-1">
                            <input
                              type="checkbox"
                              checked={isEnabled}
                              onChange={(e) => {
                                const next = e.target.checked
                                  ? Array.from(new Set([...enabledList, st.key]))
                                  : enabledList.filter((k) => k !== st.key);
                                if (next.length === 0) {
                                  flashNote('Keep at least 1 upgrade enabled');
                                  return;
                                }
                                commitTank((p) => ({ ...p, enabledUpgrades: next }));
                              }}
                              className="accent-sky-600 shrink-0"
                            />
                            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: st.color }} />
                            <span className="text-[11px] font-semibold truncate">{st.label}</span>
                          </label>
                          {isEnabled && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  const nextCap = Math.max(MIN_CUSTOM_STAT_CAP, curCap - 1);
                                  commitTank((p) => ({ ...p, statCaps: { ...(p.statCaps ?? {}), [st.key]: nextCap } }));
                                }}
                                className="w-5 h-5 rounded bg-slate-200 dark:bg-slate-800 font-bold text-xs leading-none"
                              >
                                -
                              </button>
                              <span className="w-5 text-center font-mono text-[11px] font-bold tabular-nums">{curCap}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextCap = Math.min(MAX_CUSTOM_STAT_CAP, curCap + 1);
                                  commitTank((p) => ({ ...p, statCaps: { ...(p.statCaps ?? {}), [st.key]: nextCap } }));
                                }}
                                className="w-5 h-5 rounded bg-slate-200 dark:bg-slate-800 font-bold text-xs leading-none"
                              >
                                +
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </PropSection>
            </div>
          </aside>
        )}
      </div>

      {/* Single-Tank JSON Import Choice Modal (prevents silent overwrites) */}
      {pendingImportTank && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 shadow-2xl space-y-3 text-xs">
            <h3 className="font-display text-base font-bold">Import Tank JSON</h3>
            <p className="text-slate-600 dark:text-slate-300">
              Validated <strong>{pendingImportTank.name}</strong> ({pendingImportTank.barrels.length} barrel{pendingImportTank.barrels.length === 1 ? '' : 's'}). How would you like to import it?
            </p>
            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={confirmImportAsNew}
                className="w-full h-10 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold"
              >
                Import as New Tank (Recommended)
              </button>
              <button
                type="button"
                onClick={confirmImportReplaceCurrent}
                className="w-full h-10 rounded-xl border border-amber-500/50 bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 dark:text-amber-200 font-bold"
              >
                Replace Current Tank ({tank.name})
              </button>
              <button
                type="button"
                onClick={() => setPendingImportTank(null)}
                className="w-full h-9 rounded-xl bg-slate-100 dark:bg-slate-800 font-semibold"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {packModalOpen && (
        <PackManagerModal
          save={save}
          onUpdateSave={onUpdateSave}
          initialTab={packModalTab}
          initialReplaceTargetId={tank.id}
          onSelectTankForEdit={(t) => {
            setTank(structuredClone(t));
            setSelection(t.barrels[0] ? { kind: 'barrel', id: t.barrels[0].id } : { kind: 'body' });
            setUndoStack([]);
            setRedoStack([]);
            setSaveState('saved');
          }}
          onClose={() => setPackModalOpen(false)}
        />
      )}
    </div>
  );
};

const PropSection: React.FC<{
  title: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}> = ({ title, open, onToggle, children }) => (
  <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
    <button
      type="button"
      onClick={onToggle}
      className="w-full min-h-[38px] px-2.5 flex items-center justify-between bg-slate-50 dark:bg-slate-950/60 font-bold text-xs"
    >
      <span>{title}</span>
      {open ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
    </button>
    {open && <div className="p-2.5 bg-white dark:bg-slate-900">{children}</div>}
  </div>
);

const NumSlider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  def: number;
  onChange: (val: number) => void;
}> = ({ label, value, min, max, step, def, onChange }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between gap-1.5">
      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">{label}</span>
      <div className="flex items-center gap-1 shrink-0">
        <input
          type="number"
          value={Number.isFinite(value) ? Number(value.toFixed(2)) : def}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) onChange(Math.max(min, Math.min(max, v)));
          }}
          className="w-16 px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono tabular-nums text-[11px] text-right"
        />
        <button
          type="button"
          onClick={() => onChange(def)}
          className="w-6 h-6 rounded hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          title={`Reset to ${def}`}
        >
          <RotateCcw className="w-3 h-3" />
        </button>
      </div>
    </div>
    <input
      type="range"
      value={Number.isFinite(value) ? value : def}
      min={min}
      max={max}
      step={step}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-sky-600 h-2 cursor-pointer"
    />
  </div>
);

const BulletPreviewCanvas: React.FC<{
  shape: BulletShape;
  fillColor: string;
  outlineColor?: string;
  radius: number;
  isHealing?: boolean;
}> = ({ shape, fillColor, outlineColor, radius, isHealing }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    const drawR = Math.max(5, Math.min(20, radius * 1.15));
    const cx = c.width / 2;
    const cy = c.height / 2;
    ctx.save();
    ctx.fillStyle = fillColor;
    ctx.strokeStyle = outlineColor || darkenHexColor(fillColor, 0.25);
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    drawBulletShape(ctx, shape, cx, cy, drawR, 0);
    ctx.fill();
    ctx.stroke();
    if (isHealing) {
      const arm = Math.max(3, drawR * 0.52);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.8, drawR * 0.24);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - arm, cy);
      ctx.lineTo(cx + arm, cy);
      ctx.moveTo(cx, cy - arm);
      ctx.lineTo(cx, cy + arm);
      ctx.stroke();
    }
    ctx.restore();
  }, [shape, fillColor, outlineColor, radius, isHealing]);

  return (
    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
      <div className="text-[10px] font-semibold text-slate-500">
        <div>Bullet Preview</div>
        <div className="font-mono text-slate-700 dark:text-slate-300">
          {shape} · r={radius.toFixed(1)}px
        </div>
      </div>
      <canvas ref={ref} width={56} height={56} className="w-12 h-12 shrink-0" />
    </div>
  );
};

