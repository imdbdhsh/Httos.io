import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Copy,
  Download,
  Eye,
  EyeOff,
  Layers,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Trash2,
  Undo2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { drawShapePreview } from '../game/renderer.ts';
import {
  BUILT_IN_SHAPE_TYPES,
  createDefaultCustomShape,
  exportSingleShapeJson,
  formatRarityOneIn,
  generatePolygonNodes,
  importSingleShapeJson,
  vanillaShapeToEditable,
} from '../game/shapes.ts';
import type {
  CustomShapeBehavior,
  CustomShapeConfig,
  ShapeLayer,
  ShapeLayerPrimitive,
  ShapeNode,
  ShapeTypeConfig,
} from '../types/game.ts';

interface ShapeEditorProps {
  initialShape?: CustomShapeConfig | null;
  activePackName?: string | null;
  availableTypes?: ShapeTypeConfig[];
  onSave: (shape: CustomShapeConfig) => void;
  onRestoreVanilla?: (shape: CustomShapeConfig) => void;
  onClose: () => void;
}

const BEHAVIOR_OPTIONS: Array<{ id: CustomShapeBehavior; label: string; desc: string }> = [
  { id: 'static', label: 'Static', desc: 'Stays stationary' },
  { id: 'drift', label: 'Drift', desc: 'Gentle arena drift' },
  { id: 'chase', label: 'Chase', desc: 'Hunts nearby tanks' },
  { id: 'regen', label: 'Regen', desc: 'Regenerates HP over time' },
  { id: 'burst_death', label: 'Burst Death', desc: 'Splits/pulses on destroy' },
  { id: 'phase', label: 'Phase', desc: 'Periodically shimmers & phases' },
];

const PRIMITIVE_OPTIONS: Array<{ id: ShapeLayerPrimitive; label: string }> = [
  { id: 'polygon', label: 'Polygon' },
  { id: 'circle', label: 'Circle' },
  { id: 'rect', label: 'Rectangle' },
  { id: 'star', label: 'Star' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'ring', label: 'Ring' },
  { id: 'custom_nodes', label: 'Custom Nodes' },
];

function cloneShape(s: CustomShapeConfig): CustomShapeConfig {
  return structuredClone(s);
}

const LiveShapeThumb: React.FC<{
  shape: CustomShapeConfig;
  previewType?: ShapeTypeConfig | null;
  size?: number;
}> = ({ shape, previewType, size = 128 }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    const start = performance.now();
    const render = (now: number) => {
      const t = (now - start) / 1000;
      const isLegEgg = previewType?.id === 'legendary' && shape.replacesStockKind === 'egg';
      const fill = previewType
        ? isLegEgg
          ? '#000000'
          : previewType.color
        : shape.color;
      drawShapePreview(
        ctx,
        size,
        size,
        {
          kind: shape.replacesStockKind ?? 'square',
          radius: Math.min(size * 0.34, Math.max(16, shape.radius)),
          sides: shape.sides,
          color: fill,
          outlineColor: isLegEgg ? '#334155' : (previewType?.outlineColor ?? shape.outlineColor),
          outlineWidth: shape.outlineWidth,
          opacity: shape.opacity,
          nodes: shape.nodes,
          layers: shape.layers,
          shapeTypeId: previewType?.id,
          shapeTypeName: previewType?.name,
          shapeTypeEffect: previewType?.visualEffect,
          isSuperRare: shape.isSuperRare,
          rarityOneIn: shape.rarityOneIn,
        },
        t,
      );
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [shape, previewType, size]);

  return (
    <canvas
      ref={ref}
      width={size}
      height={size}
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-950/80"
    />
  );
};

export const ShapeEditor: React.FC<ShapeEditorProps> = ({
  initialShape,
  activePackName,
  availableTypes = BUILT_IN_SHAPE_TYPES,
  onSave,
  onRestoreVanilla,
  onClose,
}) => {
  const [shape, setShape] = useState<CustomShapeConfig>(() =>
    initialShape ? cloneShape(initialShape) : createDefaultCustomShape('New Custom Shape'),
  );
  const [undoStack, setUndoStack] = useState<CustomShapeConfig[]>([]);
  const [redoStack, setRedoStack] = useState<CustomShapeConfig[]>([]);
  const [selectedNodeIdx, setSelectedNodeIdx] = useState<number | null>(null);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [draggingNodeIdx, setDraggingNodeIdx] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [showCollisionOverlay, setShowCollisionOverlay] = useState(true);
  const [previewTypeId, setPreviewTypeId] = useState<string>('');
  const [inspectorTab, setInspectorTab] = useState<'geometry' | 'style' | 'stats' | 'types'>('geometry');
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [dirty, setDirty] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);
  const dragSnapshotRef = useRef<CustomShapeConfig | null>(null);
  const shapeRef = useRef<CustomShapeConfig>(shape);

  useEffect(() => {
    shapeRef.current = shape;
  }, [shape]);

  const previewType = useMemo(
    () => availableTypes.find((t) => t.id === previewTypeId) ?? null,
    [availableTypes, previewTypeId],
  );

  const selectedLayer = useMemo(
    () => (shape?.layers ?? []).find((l) => l.id === selectedLayerId) ?? null,
    [shape, selectedLayerId],
  );

  const showStatus = (kind: 'ok' | 'err', text: string) => {
    setStatusMsg({ kind, text });
    window.setTimeout(() => setStatusMsg((prev) => (prev?.text === text ? null : prev)), 3500);
  };

  const commitChange = (updater: (prev: CustomShapeConfig) => CustomShapeConfig, recordUndo = true) => {
    const current = shapeRef.current;
    if (recordUndo && current) {
      const snapshot = cloneShape(current);
      setUndoStack((st) => [...st.slice(-29), snapshot]);
      setRedoStack([]);
    }
    const next = updater(cloneShape(current));
    next.updatedAt = Date.now();
    shapeRef.current = next;
    setShape(next);
    setDirty(true);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((st) => st.slice(0, -1));
    if (!prev) return;
    const current = shapeRef.current;
    if (current) {
      const snapshot = cloneShape(current);
      setRedoStack((r) => [...r.slice(-29), snapshot]);
    }
    shapeRef.current = prev;
    setShape(prev);
    setDirty(true);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((st) => st.slice(0, -1));
    if (!next) return;
    const current = shapeRef.current;
    if (current) {
      const snapshot = cloneShape(current);
      setUndoStack((u) => [...u.slice(-29), snapshot]);
    }
    shapeRef.current = next;
    setShape(next);
    setDirty(true);
  };

  const nodes: ShapeNode[] = useMemo(
    () => (shape.nodes && shape.nodes.length >= 3 ? shape.nodes : generatePolygonNodes(shape.sides)),
    [shape.nodes, shape.sides],
  );

  // Render interactive node geometry canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const basePx = Math.min(w, h) * 0.28 * zoom;

    ctx.clearRect(0, 0, w, h);

    // Subtle drafting grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 1;
    const step = 28 * zoom;
    for (let x = cx % step; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = cy % step; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Axes
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.beginPath();
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, h);
    ctx.moveTo(0, cy);
    ctx.lineTo(w, cy);
    ctx.stroke();

    // Draw actual shape with layers at center
    drawShapePreview(
      ctx,
      w,
      h,
      {
        kind: shape.replacesStockKind ?? 'square',
        radius: basePx,
        sides: shape.sides,
        color: previewType
          ? previewType.id === 'legendary' && shape.replacesStockKind === 'egg'
            ? '#000000'
            : previewType.color
          : shape.color,
        outlineColor: previewType?.outlineColor ?? shape.outlineColor,
        outlineWidth: shape.outlineWidth,
        opacity: shape.opacity,
        nodes,
        layers: shape.layers,
        angle: 0,
        shapeTypeId: previewType?.id,
        shapeTypeName: previewType?.name,
        shapeTypeEffect: previewType?.visualEffect,
      },
      0,
    );

    // Collision radius overlay (distinct from visual layers)
    if (showCollisionOverlay) {
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.85)';
      ctx.lineWidth = 2;
      const colR = basePx * (shape.collisionRadiusScale ?? 1);
      if (shape.collisionMode === 'polygon' && nodes.length >= 3) {
        ctx.beginPath();
        nodes.forEach((n, i) => {
          const px = cx + n.x * colR;
          const py = cy + n.y * colR;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(cx, cy, colR, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Node wireframe + draggable handles
    ctx.save();
    ctx.strokeStyle = 'rgba(14, 165, 233, 0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    nodes.forEach((n, i) => {
      const px = cx + n.x * basePx;
      const py = cy + n.y * basePx;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();

    nodes.forEach((n, i) => {
      const px = cx + n.x * basePx;
      const py = cy + n.y * basePx;
      const isSelected = i === selectedNodeIdx || i === draggingNodeIdx;
      ctx.beginPath();
      ctx.arc(px, py, isSelected ? 8 : 6, 0, Math.PI * 2);
      ctx.fillStyle = isSelected ? '#f59e0b' : '#0ea5e9';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    });
    ctx.restore();
  }, [shape, nodes, zoom, selectedNodeIdx, draggingNodeIdx, showCollisionOverlay, previewType]);

  const clientToNormalized = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const xPx = (clientX - rect.left) * scaleX;
    const yPx = (clientY - rect.top) * scaleY;
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const basePx = Math.min(canvas.width, canvas.height) * 0.28 * zoom;
    return {
      xPx,
      yPx,
      nx: Math.max(-2.2, Math.min(2.2, Math.round(((xPx - cx) / basePx) * 100) / 100)),
      ny: Math.max(-2.2, Math.min(2.2, Math.round(((yPx - cy) / basePx) * 100) / 100)),
      cx,
      cy,
      basePx,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = clientToNormalized(e.clientX, e.clientY);
    if (!pt) return;
    let closest = -1;
    let bestDist = 20;
    nodes.forEach((n, i) => {
      const d = Math.hypot(pt.cx + n.x * pt.basePx - pt.xPx, pt.cy + n.y * pt.basePx - pt.yPx);
      if (d < bestDist) {
        bestDist = d;
        closest = i;
      }
    });
    if (closest !== -1) {
      dragSnapshotRef.current = cloneShape(shape);
      setSelectedNodeIdx(closest);
      setDraggingNodeIdx(closest);
      e.currentTarget.setPointerCapture(e.pointerId);
    } else {
      setSelectedNodeIdx(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (draggingNodeIdx === null) return;
    const pt = clientToNormalized(e.clientX, e.clientY);
    if (!pt) return;
    setShape((prev) => {
      const nextNodes = (prev.nodes ?? generatePolygonNodes(prev.sides)).map((n, i) =>
        i === draggingNodeIdx ? { ...n, x: pt.nx, y: pt.ny } : n,
      );
      return { ...prev, nodes: nextNodes, updatedAt: Date.now() };
    });
    setDirty(true);
  };

  const handlePointerUp = () => {
    const snapshot = dragSnapshotRef.current;
    dragSnapshotRef.current = null;
    if (draggingNodeIdx !== null && snapshot) {
      setUndoStack((st) => [...st.slice(-29), snapshot]);
      setRedoStack([]);
    }
    setDraggingNodeIdx(null);
  };

  const handleAddNode = () => {
    commitChange((s) => {
      const cur = s.nodes && s.nodes.length >= 3 ? [...s.nodes] : generatePolygonNodes(s.sides);
      if (cur.length >= 24) return s;
      const insertAt = selectedNodeIdx !== null ? selectedNodeIdx + 1 : cur.length;
      const a = cur[(insertAt - 1 + cur.length) % cur.length];
      const b = cur[insertAt % cur.length];
      cur.splice(insertAt, 0, {
        id: `n_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        x: Math.round(((a.x + b.x) / 2) * 100) / 100,
        y: Math.round(((a.y + b.y) / 2) * 100) / 100,
      });
      s.nodes = cur;
      s.sides = Math.min(20, cur.length);
      return s;
    });
  };

  const handleRemoveNode = (idx: number) => {
    commitChange((s) => {
      const cur = s.nodes && s.nodes.length >= 3 ? [...s.nodes] : generatePolygonNodes(s.sides);
      if (cur.length <= 3) return s;
      cur.splice(idx, 1);
      s.nodes = cur;
      s.sides = Math.max(3, Math.min(20, cur.length));
      return s;
    });
    setSelectedNodeIdx(null);
  };

  const handleResetPolygon = (sides: number) => {
    commitChange((s) => {
      s.sides = sides;
      s.nodes = generatePolygonNodes(sides);
      return s;
    });
    setSelectedNodeIdx(null);
  };

  const handleAddLayer = () => {
    const newLayer: ShapeLayer = {
      id: `lyr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      name: `Layer ${(shape.layers?.length ?? 0) + 1}`,
      primitive: 'polygon',
      sides: shape.sides,
      color: '#ffffff',
      outlineColor: '#0f172a',
      outlineWidth: 2,
      offsetX: 0,
      offsetY: 0,
      scale: 0.52,
      rotation: 0,
      opacity: 0.78,
      zIndex: 1,
      visible: true,
    };
    commitChange((s) => {
      s.layers = [...(s.layers ?? []), newLayer];
      return s;
    });
    setSelectedLayerId(newLayer.id);
  };

  const handleDuplicateLayer = (layer: ShapeLayer) => {
    const copy: ShapeLayer = {
      ...structuredClone(layer),
      id: `lyr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      name: `${layer.name} Copy`,
      offsetX: Math.min(2, Math.round((layer.offsetX + 0.08) * 100) / 100),
    };
    commitChange((s) => {
      s.layers = [...(s.layers ?? []), copy];
      return s;
    });
    setSelectedLayerId(copy.id);
  };

  const handleDeleteLayer = (layerId: string) => {
    commitChange((s) => {
      s.layers = (s.layers ?? []).filter((l) => l.id !== layerId);
      return s;
    });
    if (selectedLayerId === layerId) setSelectedLayerId(null);
  };

  const updateLayer = (layerId: string, patch: Partial<ShapeLayer>) => {
    commitChange((s) => {
      s.layers = (s.layers ?? []).map((l) => (l.id === layerId ? { ...l, ...patch } : l));
      return s;
    });
  };

  const handleSave = () => {
    const finalShape: CustomShapeConfig = {
      ...shape,
      name: shape.name.trim() || 'Custom Shape',
      nodes,
      updatedAt: Date.now(),
    };
    onSave(finalShape);
    setDirty(false);
    showStatus('ok', `Saved "${finalShape.name}" to Game Pack.`);
  };

  const handleDuplicateShape = () => {
    const dup: CustomShapeConfig = {
      ...cloneShape(shape),
      id: `shape_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${shape.name} Copy`.slice(0, 36),
      isVanillaDerived: false,
      replacesStockKind: undefined,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setShape(dup);
    setDirty(true);
    showStatus('ok', `Duplicated as "${dup.name}". Save to add it to your pack.`);
  };

  const handleExport = () => {
    const json = exportSingleShapeJson({ ...shape, nodes });
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${shape.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'custom_shape'}.httosshape.json`;
    a.click();
    URL.revokeObjectURL(url);
    showStatus('ok', `Exported "${shape.name}" as JSON.`);
  };

  const handleImportFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = importSingleShapeJson(String(reader.result ?? ''));
      if (!res.ok || !res.shape) {
        showStatus('err', res.error || 'Could not import shape.');
        return;
      }
      setUndoStack((st) => [...st.slice(-29), cloneShape(shape)]);
      setShape(res.shape);
      setDirty(true);
      showStatus('ok', `Imported "${res.shape.name}". Click Save to keep it.`);
    };
    reader.onerror = () => showStatus('err', 'Failed to read shape file.');
    reader.readAsText(file);
  };

  const handleRestoreVanilla = () => {
    if (!shape.replacesStockKind) return;
    const restored = vanillaShapeToEditable(shape.replacesStockKind, shape.packId);
    setUndoStack((st) => [...st.slice(-29), cloneShape(shape)]);
    setShape(restored);
    setDirty(false);
    onRestoreVanilla?.(restored);
    showStatus('ok', `Restored baseline "${restored.name}".`);
  };

  const layers = shape.layers ?? [];

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Toolbar */}
      <header className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-bold truncate">Shape Editor</h1>
              {activePackName && (
                <span className="hidden sm:inline text-[11px] px-2 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold truncate max-w-[160px]">
                  {activePackName}
                </span>
              )}
              {dirty && (
                <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300">
                  Unsaved
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 truncate">{shape.name}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            className="min-w-[38px] min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-35 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Undo"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            className="min-w-[38px] min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-35 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Redo"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.15) * 100) / 100))}
            className="min-w-[38px] min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Zoom Out"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="text-xs font-mono tabular-nums w-11 text-center">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2, Math.round((z + 0.15) * 100) / 100))}
            className="min-w-[38px] min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Zoom In"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleDuplicateShape}
            className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Duplicate Shape"
          >
            <Copy className="w-3.5 h-3.5" /> <span className="hidden md:inline">Duplicate</span>
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Export JSON"
          >
            <Download className="w-3.5 h-3.5" /> <span className="hidden md:inline">Export</span>
          </button>
          <button
            type="button"
            onClick={() => importRef.current?.click()}
            className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Import JSON"
          >
            <Upload className="w-3.5 h-3.5" /> <span className="hidden md:inline">Import</span>
          </button>
          <input
            ref={importRef}
            type="file"
            accept=".json,.httosshape.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleImportFile(file);
              e.target.value = '';
            }}
          />
          {shape.isVanillaDerived && shape.replacesStockKind && (
            <button
              type="button"
              onClick={handleRestoreVanilla}
              className="min-h-[38px] px-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-semibold flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" /> <span className="hidden md:inline">Restore</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            className="min-h-[38px] px-3.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <Save className="w-4 h-4" /> Save
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[38px] min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close Shape Editor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {statusMsg && (
        <div
          className={`px-4 py-1.5 text-xs font-semibold border-b ${
            statusMsg.kind === 'ok'
              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
              : 'bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/20'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Main 3-column responsive workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden">
        {/* Left Sidebar — Visual Layers (separate from collision) */}
        <aside className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col lg:overflow-y-auto p-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider">Visual Layers</h2>
            </div>
            <button
              type="button"
              onClick={handleAddLayer}
              className="min-h-[32px] px-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Layer
            </button>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Visual layers only change appearance and stay separate from hitbox/collision geometry.
          </p>

          {layers.length === 0 ? (
            <div className="p-4 text-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500">
              No decorative layers yet. Click <strong>+ Layer</strong> to add rings, stars, or overlays.
            </div>
          ) : (
            <div className="space-y-1.5">
              {layers
                .slice()
                .sort((a, b) => b.zIndex - a.zIndex)
                .map((layer) => {
                  const active = selectedLayerId === layer.id;
                  return (
                    <div
                      key={layer.id}
                      className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/30'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                      onClick={() => setSelectedLayerId(layer.id)}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-4 h-4 rounded border border-slate-400 shrink-0"
                            style={{ backgroundColor: layer.color, opacity: layer.opacity }}
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{layer.name}</p>
                            <p className="text-[10px] text-slate-500">
                              {layer.primitive} · z{layer.zIndex >= 0 ? `+${layer.zIndex}` : layer.zIndex}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              updateLayer(layer.id, { visible: !layer.visible });
                            }}
                            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700"
                            title={layer.visible ? 'Hide layer' : 'Show layer'}
                          >
                            {layer.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 opacity-50" />}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDuplicateLayer(layer);
                            }}
                            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700"
                            title="Duplicate layer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteLayer(layer.id);
                            }}
                            className="p-1 rounded text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40"
                            title="Delete layer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}

          {selectedLayer && (
            <div className="p-2.5 rounded-lg border border-sky-500/30 bg-slate-50 dark:bg-slate-950/60 space-y-2 text-xs">
              <div className="font-bold text-sky-700 dark:text-sky-300">Selected Layer</div>
              <input
                type="text"
                value={selectedLayer.name}
                onChange={(e) => updateLayer(selectedLayer.id, { name: e.target.value })}
                className="w-full min-h-[34px] px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[10px] text-slate-500">Shape</span>
                  <select
                    value={selectedLayer.primitive}
                    onChange={(e) =>
                      updateLayer(selectedLayer.id, {
                        primitive: e.target.value as ShapeLayerPrimitive,
                        nodes: e.target.value === 'custom_nodes' ? generatePolygonNodes(selectedLayer.sides ?? 4) : undefined,
                      })
                    }
                    className="w-full min-h-[32px] px-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  >
                    {PRIMITIVE_OPTIONS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-slate-500">Z-Order</span>
                  <input
                    type="number"
                    min={-10}
                    max={10}
                    value={selectedLayer.zIndex}
                    onChange={(e) => updateLayer(selectedLayer.id, { zIndex: Number(e.target.value) || 0 })}
                    className="w-full min-h-[32px] px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[10px] text-slate-500">Fill</span>
                  <input
                    type="color"
                    value={selectedLayer.color}
                    onChange={(e) => updateLayer(selectedLayer.id, { color: e.target.value })}
                    className="w-full h-8 rounded cursor-pointer border border-slate-300 dark:border-slate-700"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-slate-500">Outline</span>
                  <input
                    type="color"
                    value={selectedLayer.outlineColor ?? '#0f172a'}
                    onChange={(e) => updateLayer(selectedLayer.id, { outlineColor: e.target.value })}
                    className="w-full h-8 rounded cursor-pointer border border-slate-300 dark:border-slate-700"
                  />
                </label>
              </div>
              <label className="block space-y-0.5">
                <div className="flex justify-between text-[10px]">
                  <span>Scale</span>
                  <span className="font-mono">{selectedLayer.scale.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.15}
                  max={2.2}
                  step={0.05}
                  value={selectedLayer.scale}
                  onChange={(e) => updateLayer(selectedLayer.id, { scale: Number(e.target.value) })}
                  className="w-full accent-sky-600"
                />
              </label>
              <label className="block space-y-0.5">
                <div className="flex justify-between text-[10px]">
                  <span>Opacity</span>
                  <span className="font-mono">{Math.round(selectedLayer.opacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={selectedLayer.opacity}
                  onChange={(e) => updateLayer(selectedLayer.id, { opacity: Number(e.target.value) })}
                  className="w-full accent-sky-600"
                />
              </label>
              <label className="block space-y-0.5">
                <div className="flex justify-between text-[10px]">
                  <span>Rotation</span>
                  <span className="font-mono">{Math.round((selectedLayer.rotation * 180) / Math.PI)}°</span>
                </div>
                <input
                  type="range"
                  min={-Math.PI}
                  max={Math.PI}
                  step={0.05}
                  value={selectedLayer.rotation}
                  onChange={(e) => updateLayer(selectedLayer.id, { rotation: Number(e.target.value) })}
                  className="w-full accent-sky-600"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-500">Offset X</span>
                  <input
                    type="number"
                    step={0.05}
                    min={-1.5}
                    max={1.5}
                    value={selectedLayer.offsetX}
                    onChange={(e) => updateLayer(selectedLayer.id, { offsetX: Number(e.target.value) || 0 })}
                    className="w-full min-h-[30px] px-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-500">Offset Y</span>
                  <input
                    type="number"
                    step={0.05}
                    min={-1.5}
                    max={1.5}
                    value={selectedLayer.offsetY}
                    onChange={(e) => updateLayer(selectedLayer.id, { offsetY: Number(e.target.value) || 0 })}
                    className="w-full min-h-[30px] px-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                  />
                </label>
              </div>
              <label className="block space-y-0.5">
                <div className="flex justify-between text-[10px]">
                  <span>Outline Width</span>
                  <span className="font-mono">{selectedLayer.outlineWidth.toFixed(1)}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={8}
                  step={0.5}
                  value={selectedLayer.outlineWidth}
                  onChange={(e) => updateLayer(selectedLayer.id, { outlineWidth: Number(e.target.value) })}
                  className="w-full accent-sky-600"
                />
              </label>
            </div>
          )}
        </aside>

        {/* Center Interactive Node Geometry Canvas */}
        <main className="lg:col-span-5 flex flex-col items-center justify-center p-4 gap-3 bg-slate-100 dark:bg-slate-950">
          <div className="w-full max-w-[440px] flex flex-wrap items-center justify-between gap-2 text-xs">
            <label className="flex items-center gap-1.5 cursor-pointer font-medium">
              <input
                type="checkbox"
                checked={showCollisionOverlay}
                onChange={(e) => setShowCollisionOverlay(e.target.checked)}
                className="accent-emerald-500"
              />
              Show Hitbox
            </label>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500">Preview Type:</span>
              <select
                value={previewTypeId}
                onChange={(e) => setPreviewTypeId(e.target.value)}
                className="min-h-[32px] px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              >
                <option value="">Normal</option>
                {availableTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <canvas
            ref={canvasRef}
            width={420}
            height={420}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="w-full max-w-[420px] aspect-square touch-none rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-inner cursor-crosshair"
          />

          <div className="w-full max-w-[440px] flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <LiveShapeThumb shape={{ ...shape, nodes }} previewType={previewType} size={76} />
            <div className="flex-1 min-w-0 text-xs space-y-1">
              <div className="font-bold truncate">{shape.name}</div>
              <div className="text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5 font-mono tabular-nums">
                <span>HP {Math.round(shape.hp * (previewType?.healthMultiplier ?? 1))}</span>
                <span>Size {shape.radius}</span>
                <span>{nodes.length} nodes</span>
              </div>
              {shape.rarityOneIn ? (
                <div className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold">
                  Rarity: {formatRarityOneIn(shape.rarityOneIn)}
                </div>
              ) : null}
            </div>
          </div>
        </main>

        {/* Right Inspector Sidebar */}
        <aside className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col lg:overflow-y-auto">
          <div className="grid grid-cols-4 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">
            {([
              ['geometry', 'Nodes'],
              ['style', 'Style'],
              ['stats', 'Stats'],
              ['types', 'Types'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setInspectorTab(key)}
                className={`min-h-[42px] border-b-2 transition-colors ${
                  inspectorTab === key
                    ? 'border-sky-600 text-sky-600 dark:text-sky-400 bg-sky-500/5'
                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="p-3 space-y-3 text-xs">
            {/* Common Name & Description */}
            <div className="space-y-2">
              <label className="block space-y-1">
                <span className="font-bold">Shape Name</span>
                <input
                  type="text"
                  maxLength={36}
                  value={shape.name}
                  onChange={(e) => commitChange((s) => ({ ...s, name: e.target.value }), false)}
                  className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-semibold"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-slate-500">Description</span>
                <input
                  type="text"
                  maxLength={180}
                  value={shape.description ?? ''}
                  onChange={(e) => commitChange((s) => ({ ...s, description: e.target.value }), false)}
                  className="w-full min-h-[34px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </label>
            </div>

            {inspectorTab === 'geometry' && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={handleAddNode}
                    className="min-h-[36px] px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Node
                  </button>
                  {[3, 4, 5, 6, 8, 12].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => handleResetPolygon(n)}
                      className="min-h-[36px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-mono"
                    >
                      {n}-gon
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="font-semibold text-slate-500">Collision Mode</span>
                    <select
                      value={shape.collisionMode}
                      onChange={(e) =>
                        commitChange((s) => ({ ...s, collisionMode: e.target.value === 'polygon' ? 'polygon' : 'circle' }))
                      }
                      className="w-full min-h-[36px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="circle">Circle Hitbox</option>
                      <option value="polygon">Polygon Hitbox</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-slate-500">Hitbox Scale</span>
                    <input
                      type="number"
                      step={0.05}
                      min={0.4}
                      max={1.8}
                      value={shape.collisionRadiusScale ?? 1}
                      onChange={(e) =>
                        commitChange((s) => ({ ...s, collisionRadiusScale: Math.max(0.4, Math.min(1.8, Number(e.target.value) || 1)) }))
                      }
                      className="w-full min-h-[36px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                  </label>
                </div>

                <div className="space-y-1 max-h-[220px] overflow-y-auto pr-1">
                  <div className="font-semibold text-slate-500">Nodes (drag on canvas or edit coordinates)</div>
                  {nodes.map((n, i) => (
                    <div
                      key={n.id}
                      onClick={() => setSelectedNodeIdx(i)}
                      className={`flex items-center gap-1.5 p-1.5 rounded border ${
                        selectedNodeIdx === i
                          ? 'border-amber-500 bg-amber-500/10'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <span className="w-6 text-[10px] font-mono text-slate-500">#{i + 1}</span>
                      <input
                        type="number"
                        step={0.05}
                        min={-2}
                        max={2}
                        value={n.x}
                        onChange={(e) => {
                          const val = Number(e.target.value) || 0;
                          commitChange((s) => {
                            const list = (s.nodes ?? generatePolygonNodes(s.sides)).map((pt, j) =>
                              j === i ? { ...pt, x: val } : pt,
                            );
                            return { ...s, nodes: list };
                          }, false);
                        }}
                        className="w-full min-h-[30px] px-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                      <input
                        type="number"
                        step={0.05}
                        min={-2}
                        max={2}
                        value={n.y}
                        onChange={(e) => {
                          const val = Number(e.target.value) || 0;
                          commitChange((s) => {
                            const list = (s.nodes ?? generatePolygonNodes(s.sides)).map((pt, j) =>
                              j === i ? { ...pt, y: val } : pt,
                            );
                            return { ...s, nodes: list };
                          }, false);
                        }}
                        className="w-full min-h-[30px] px-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                      <button
                        type="button"
                        disabled={nodes.length <= 3}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveNode(i);
                        }}
                        className="p-1.5 rounded text-red-500 disabled:opacity-30 hover:bg-red-50 dark:hover:bg-red-950/40"
                        title="Remove node"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {inspectorTab === 'style' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="font-semibold">Fill Color</span>
                    <input
                      type="color"
                      value={shape.color}
                      onChange={(e) => commitChange((s) => ({ ...s, color: e.target.value }))}
                      className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold">Outline Color</span>
                    <input
                      type="color"
                      value={shape.outlineColor ?? '#1e293b'}
                      onChange={(e) => commitChange((s) => ({ ...s, outlineColor: e.target.value }))}
                      className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <div className="flex justify-between font-semibold">
                    <span>Outline Width</span>
                    <span className="font-mono">{(shape.outlineWidth ?? 3).toFixed(1)}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={12}
                    step={0.5}
                    value={shape.outlineWidth ?? 3}
                    onChange={(e) => commitChange((s) => ({ ...s, outlineWidth: Number(e.target.value) }), false)}
                    className="w-full accent-sky-600"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between font-semibold">
                    <span>Opacity / Transparency</span>
                    <span className="font-mono">{Math.round((shape.opacity ?? 1) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={shape.opacity ?? 1}
                    onChange={(e) => commitChange((s) => ({ ...s, opacity: Number(e.target.value) }), false)}
                    className="w-full accent-sky-600"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between font-semibold">
                    <span>Spin Speed</span>
                    <span className="font-mono">{(shape.angularVel ?? 0.55).toFixed(2)} rad/s</span>
                  </div>
                  <input
                    type="range"
                    min={-3}
                    max={3}
                    step={0.05}
                    value={shape.angularVel ?? 0.55}
                    onChange={(e) => commitChange((s) => ({ ...s, angularVel: Number(e.target.value) }), false)}
                    className="w-full accent-sky-600"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => commitChange((s) => ({ ...s, outlineColor: undefined }))}
                    className="min-h-[36px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold"
                  >
                    Auto Outline
                  </button>
                  <button
                    type="button"
                    onClick={() => commitChange((s) => ({ ...s, opacity: 1 }))}
                    className="min-h-[36px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold"
                  >
                    Solid 100%
                  </button>
                </div>
              </div>
            )}

            {inspectorTab === 'stats' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  {([
                    ['hp', 'Health (HP)', 1, 100000],
                    ['xp', 'XP Reward', 0, 5000000],
                    ['score', 'Score Reward', 0, 5000000],
                    ['damage', 'Body Damage', 0, 500],
                    ['radius', 'Radius (px)', 6, 400],
                    ['mass', 'Mass', 0.2, 30],
                    ['spawnWeight', 'Spawn Weight', 0, 100],
                    ['rarityOneIn', 'Rarity (1 in N)', 0, 10000000],
                  ] as const).map(([key, label, min, max]) => (
                    <label key={key} className="space-y-1">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">{label}</span>
                      <input
                        type="number"
                        min={min}
                        max={max}
                        step={key === 'mass' || key === 'spawnWeight' ? 0.1 : 1}
                        value={key === 'rarityOneIn' ? (shape.rarityOneIn ?? '') : (shape[key] as number)}
                        placeholder={key === 'rarityOneIn' ? 'Optional' : undefined}
                        onChange={(e) => {
                          const raw = e.target.value;
                          commitChange((s) => {
                            if (key === 'rarityOneIn') {
                              s.rarityOneIn = raw === '' ? undefined : Math.max(1, Math.round(Number(raw) || 1));
                              s.isSuperRare = Boolean(s.rarityOneIn && s.rarityOneIn >= 9000);
                            } else {
                              (s as unknown as Record<string, number>)[key] = Math.max(min, Math.min(max, Number(raw) || 0));
                            }
                            return s;
                          }, false);
                        }}
                        className="w-full min-h-[36px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                    </label>
                  ))}
                </div>

                <label className="block space-y-1">
                  <span className="font-bold">Behavior</span>
                  <select
                    value={shape.behavior}
                    onChange={(e) => commitChange((s) => ({ ...s, behavior: e.target.value as CustomShapeBehavior }))}
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {BEHAVIOR_OPTIONS.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.label} — {b.desc}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-2 min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(shape.centerBias)}
                    onChange={(e) => commitChange((s) => ({ ...s, centerBias: e.target.checked }))}
                    className="accent-sky-600"
                  />
                  <span>Prefer spawning near Pentagon Nest (center)</span>
                </label>
              </div>
            )}

            {inspectorTab === 'types' && (
              <div className="space-y-2.5">
                <p className="text-[11px] text-slate-500">
                  Leave all unchecked to allow <strong>every active Shape Type</strong> (Shiny, Legendary, Rainbow, and custom Types).
                </p>
                <div className="space-y-1.5">
                  {availableTypes.map((t) => {
                    const checked = !shape.allowedTypeIds || shape.allowedTypeIds.length === 0
                      ? true
                      : shape.allowedTypeIds.includes(t.id);
                    return (
                      <label
                        key={t.id}
                        className="flex items-center justify-between gap-2 p-2 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              commitChange((s) => {
                                const allIds = availableTypes.map((x) => x.id);
                                const current = s.allowedTypeIds && s.allowedTypeIds.length > 0 ? new Set(s.allowedTypeIds) : new Set(allIds);
                                if (e.target.checked) current.add(t.id);
                                else current.delete(t.id);
                                s.allowedTypeIds = current.size === allIds.length ? undefined : Array.from(current);
                                return s;
                              });
                            }}
                            className="accent-sky-600"
                          />
                          <span
                            className="w-4 h-4 rounded-full border border-slate-400 shrink-0"
                            style={{
                              background:
                                t.visualEffect === 'rainbow_cycle'
                                  ? 'linear-gradient(135deg,#f43f5e,#facc15,#22c55e,#38bdf8,#a855f7)'
                                  : t.color,
                            }}
                          />
                          <div className="min-w-0">
                            <div className="font-bold truncate">{t.name}</div>
                            <div className="text-[10px] text-slate-500">
                              {formatRarityOneIn(t.rarityOneIn)} · {t.healthMultiplier}× HP · +{Math.round((t.xpMultiplier - 1) * 100)}% XP
                            </div>
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
