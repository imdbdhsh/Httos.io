import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pencil, Sparkles, X } from 'lucide-react';
import { ALL_SHAPE_KINDS, SHAPE_SPECS } from '../game/constants.ts';
import { drawShapePreview } from '../game/renderer.ts';
import {
  BUILT_IN_SHAPE_TYPES,
  SUPER_RARE_SHAPE_KINDS,
  formatRarityOneIn,
  vanillaShapeToEditable,
} from '../game/shapes.ts';
import type { CustomShapeConfig, ShapeKind, ShapeTypeConfig } from '../types/game.ts';

interface ShapeCollectionModalProps {
  customShapes?: CustomShapeConfig[];
  customTypes?: ShapeTypeConfig[];
  onEditShape?: (shape: CustomShapeConfig) => void;
  onClose: () => void;
}

const ShapePreviewCanvas: React.FC<{
  kind: ShapeKind;
  color: string;
  outlineColor?: string;
  sides: number;
  radius?: number;
  outlineWidth?: number;
  opacity?: number;
  customShape?: CustomShapeConfig;
  typeCfg?: ShapeTypeConfig | null;
  size?: number;
}> = ({
  kind,
  color,
  outlineColor,
  sides,
  radius = 24,
  outlineWidth,
  opacity = 1,
  customShape,
  typeCfg,
  size = 64,
}) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const isAnimated = typeCfg?.visualEffect === 'rainbow_cycle' || typeCfg?.visualEffect === 'shiny_pulse' || typeCfg?.visualEffect === 'legendary_aura' || Boolean(SHAPE_SPECS[kind]?.isSuperRare);
    let raf = 0;
    const start = performance.now();
    const render = (now: number) => {
      const t = (now - start) / 1000;
      const isLegEgg = typeCfg?.id === 'legendary' && kind === 'egg';
      drawShapePreview(
        ctx,
        size,
        size,
        {
          kind,
          sides,
          radius: Math.min(size * 0.34, Math.max(14, radius)),
          color: isLegEgg ? '#000000' : (typeCfg ? typeCfg.color : color),
          outlineColor: isLegEgg ? '#334155' : (typeCfg?.outlineColor ?? outlineColor),
          outlineWidth,
          opacity,
          nodes: customShape?.nodes,
          layers: customShape?.layers,
          shapeTypeId: typeCfg?.id,
          shapeTypeName: typeCfg?.name,
          shapeTypeEffect: typeCfg?.visualEffect,
          isSuperRare: customShape?.isSuperRare ?? SHAPE_SPECS[kind]?.isSuperRare,
          rarityOneIn: customShape?.rarityOneIn ?? SHAPE_SPECS[kind]?.rarityOneIn,
        },
        t,
      );
      if (isAnimated) raf = requestAnimationFrame(render);
    };
    render(performance.now());
    return () => {
      if (raf) cancelAnimationFrame(raf);
    };
  }, [kind, color, outlineColor, sides, radius, outlineWidth, opacity, customShape, typeCfg, size]);

  return (
    <canvas
      ref={ref}
      width={size}
      height={size}
      className="rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shrink-0"
    />
  );
};

export const ShapeCollectionModal: React.FC<ShapeCollectionModalProps> = ({
  customShapes = [],
  customTypes = [],
  onEditShape,
  onClose,
}) => {
  const [tab, setTab] = useState<'super_rare' | 'vanilla' | 'types' | 'custom'>('super_rare');

  const vanillaKinds = useMemo(() => {
    const superSet = new Set<string>(SUPER_RARE_SHAPE_KINDS);
    return ALL_SHAPE_KINDS.filter((k) => !superSet.has(k));
  }, []);

  const allTypes = useMemo(() => {
    const byId = new Map<string, ShapeTypeConfig>();
    for (const t of BUILT_IN_SHAPE_TYPES) byId.set(t.id, t);
    for (const t of customTypes) byId.set(t.id, t);
    return Array.from(byId.values());
  }, [customTypes]);

  const standaloneCustoms = useMemo(
    () => customShapes.filter((s) => !s.replacesStockKind),
    [customShapes],
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-2 sm:p-4">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-500" />
            <div>
              <h2 className="text-base font-bold">Shape Collection &amp; Types</h2>
              <p className="text-xs text-slate-500">
                {vanillaKinds.length} vanilla · {SUPER_RARE_SHAPE_KINDS.length} super-rare · {allTypes.length} types · {standaloneCustoms.length} custom
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close Shape Collection"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 px-4 py-2 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
          {([
            ['super_rare', `Super-Rare (${SUPER_RARE_SHAPE_KINDS.length})`],
            ['types', `Types (${allTypes.length})`],
            ['vanilla', `Vanilla (${vanillaKinds.length})`],
            ['custom', `Custom (${standaloneCustoms.length})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap ${
                tab === key
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {tab === 'super_rare' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {SUPER_RARE_SHAPE_KINDS.map((kind) => {
                const spec = SHAPE_SPECS[kind];
                return (
                  <div
                    key={kind}
                    className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/5 flex items-center gap-3"
                  >
                    <ShapePreviewCanvas
                      kind={kind}
                      color={spec.color}
                      outlineColor={spec.outlineColor}
                      sides={spec.sides}
                      radius={24}
                      size={72}
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm truncate">{spec.name}</span>
                        <span className="text-[10px] font-bold font-mono px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 whitespace-nowrap">
                          {formatRarityOneIn(spec.rarityOneIn ?? 9500)}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2">
                        {spec.description}
                      </p>
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                        <span>
                          HP {spec.hp.toLocaleString()} · Size {spec.radius}
                        </span>
                        {onEditShape && (
                          <button
                            type="button"
                            onClick={() => onEditShape(vanillaShapeToEditable(kind))}
                            className="text-sky-600 dark:text-sky-400 font-sans font-semibold flex items-center gap-1 hover:underline"
                          >
                            <Pencil className="w-3 h-3" /> Edit
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'types' && (
            <div className="space-y-3">
              {allTypes.map((typeCfg) => (
                <div
                  key={typeCfg.id}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col sm:flex-row sm:items-center gap-3"
                >
                  <div className="flex items-center gap-2">
                    <ShapePreviewCanvas
                      kind="square"
                      color={typeCfg.color}
                      outlineColor={typeCfg.outlineColor}
                      sides={4}
                      typeCfg={typeCfg}
                      size={64}
                    />
                    {typeCfg.id === 'legendary' && (
                      <div className="flex flex-col items-center">
                        <ShapePreviewCanvas
                          kind="egg"
                          color="#000000"
                          outlineColor="#334155"
                          sides={12}
                          radius={18}
                          typeCfg={typeCfg}
                          size={64}
                        />
                        <span className="text-[10px] font-semibold text-slate-500 mt-0.5">Egg (#000000)</span>
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm">{typeCfg.name} Type</span>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold">
                        {formatRarityOneIn(typeCfg.rarityOneIn)}
                      </span>
                      <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {typeCfg.healthMultiplier}× HP · {typeCfg.visualEffect}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {typeCfg.description || `Universal shape Type (${typeCfg.visualEffect}).`}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'vanilla' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {vanillaKinds.map((kind) => {
                const spec = SHAPE_SPECS[kind];
                return (
                  <div
                    key={kind}
                    className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center gap-2.5"
                  >
                    <ShapePreviewCanvas
                      kind={kind}
                      color={spec.color}
                      outlineColor={spec.outlineColor}
                      sides={spec.sides}
                      radius={20}
                      size={56}
                    />
                    <div className="min-w-0 flex-1 text-xs">
                      <div className="font-bold truncate">{spec.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        HP {spec.hp} · Size {spec.radius}
                      </div>
                      {onEditShape && (
                        <button
                          type="button"
                          onClick={() => onEditShape(vanillaShapeToEditable(kind))}
                          className="text-sky-600 dark:text-sky-400 font-semibold flex items-center gap-1 mt-0.5 hover:underline"
                        >
                          <Pencil className="w-3 h-3" /> Edit Copy
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'custom' && (
            standaloneCustoms.length === 0 ? (
              <div className="p-8 text-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-sm text-slate-500">
                No custom shapes in this Game Pack yet. Open the Shape Editor to design one!
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {standaloneCustoms.map((cs) => (
                  <div
                    key={cs.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center gap-3"
                  >
                    <ShapePreviewCanvas
                      kind="square"
                      color={cs.color}
                      outlineColor={cs.outlineColor}
                      sides={cs.sides}
                      radius={cs.radius}
                      outlineWidth={cs.outlineWidth}
                      opacity={cs.opacity}
                      customShape={cs}
                      size={64}
                    />
                    <div className="min-w-0 flex-1 text-xs">
                      <div className="font-bold truncate">{cs.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        HP {cs.hp} · Size {cs.radius} · {cs.behavior}
                      </div>
                      {cs.rarityOneIn ? (
                        <div className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold">
                          {formatRarityOneIn(cs.rarityOneIn)}
                        </div>
                      ) : null}
                      {onEditShape && (
                        <button
                          type="button"
                          onClick={() => onEditShape(cs)}
                          className="text-sky-600 dark:text-sky-400 font-semibold flex items-center gap-1 mt-0.5 hover:underline"
                        >
                          <Pencil className="w-3 h-3" /> Edit
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
};
