import React, { useRef, useState } from 'react';
import { Move, RotateCcw } from 'lucide-react';
import { DEFAULT_MOBILE_LAYOUT, MOBILE_CONTROL_LABELS } from '../game/constants.ts';
import type { ControlSettings, MobileControlElementId, MobileControlLayout } from '../types/game.ts';

interface MobileLayoutEditorProps {
  controls: ControlSettings;
  onChange: (patch: Partial<ControlSettings>) => void;
}

const ELEMENT_ORDER: MobileControlElementId[] = [
  'moveJoystick',
  'aimJoystick',
  'autoAltButtons',
  'abilityButtons',
  'statusHud',
  'utilityBar',
];

function getLayout(controls: ControlSettings): MobileControlLayout {
  return {
    moveJoystick: controls.mobileLayout?.moveJoystick ?? DEFAULT_MOBILE_LAYOUT.moveJoystick,
    aimJoystick: controls.mobileLayout?.aimJoystick ?? DEFAULT_MOBILE_LAYOUT.aimJoystick,
    autoAltButtons: controls.mobileLayout?.autoAltButtons ?? DEFAULT_MOBILE_LAYOUT.autoAltButtons,
    abilityButtons: controls.mobileLayout?.abilityButtons ?? DEFAULT_MOBILE_LAYOUT.abilityButtons,
    statusHud: controls.mobileLayout?.statusHud ?? DEFAULT_MOBILE_LAYOUT.statusHud,
    utilityBar: controls.mobileLayout?.utilityBar ?? DEFAULT_MOBILE_LAYOUT.utilityBar,
  };
}

export const MobileLayoutEditor: React.FC<MobileLayoutEditorProps> = ({ controls, onChange }) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<MobileControlElementId | null>(null);
  const [selected, setSelected] = useState<MobileControlElementId>('moveJoystick');

  const layout = getLayout(controls);
  const current = layout[selected];

  const updateElement = (id: MobileControlElementId, patch: Partial<{ x: number; y: number; scale: number }>) => {
    const next: MobileControlLayout = {
      ...layout,
      [id]: {
        x: Math.max(4, Math.min(96, Math.round((patch.x ?? layout[id].x) * 2) / 2)),
        y: Math.max(4, Math.min(96, Math.round((patch.y ?? layout[id].y) * 2) / 2)),
        scale: Math.max(0.5, Math.min(1.8, Math.round((patch.scale ?? layout[id].scale) * 20) / 20)),
      },
    };
    onChange({ mobileLayout: next });
  };

  const handlePointerAt = (clientX: number, clientY: number) => {
    const id = draggingRef.current;
    const stage = stageRef.current;
    if (!id || !stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const xPct = ((clientX - rect.left) / rect.width) * 100;
    const yPct = ((clientY - rect.top) / rect.height) * 100;
    updateElement(id, { x: xPct, y: yPct });
  };

  return (
    <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
            <Move className="w-4 h-4 text-sky-500" />
            <span>Custom Mobile Controls Layout</span>
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Drag any control inside the preview screen to reposition it, or select it to resize.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onChange({ mobileLayout: { ...DEFAULT_MOBILE_LAYOUT } })}
          className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold flex items-center gap-1 border border-slate-200 dark:border-slate-700"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Layout</span>
        </button>
      </div>

      {/* Interactive Drag Preview Stage */}
      <div
        ref={stageRef}
        data-testid="mobile-layout-stage"
        className="relative w-full aspect-[16/9] max-h-[320px] rounded-2xl border-2 border-slate-300 dark:border-slate-700 bg-slate-200/80 dark:bg-slate-950 overflow-hidden select-none touch-none shadow-inner"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(148,163,184,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.18) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          e.preventDefault();
          handlePointerAt(e.clientX, e.clientY);
        }}
        onPointerUp={() => {
          draggingRef.current = null;
        }}
        onPointerCancel={() => {
          draggingRef.current = null;
        }}
        onPointerLeave={() => {
          draggingRef.current = null;
        }}
      >
        <div className="pointer-events-none absolute top-2 left-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-500/80">
          Screen Preview (Drag Elements)
        </div>

        {ELEMENT_ORDER.map((id) => {
          const p = layout[id];
          const isSel = selected === id;
          const baseClasses =
            'absolute -translate-x-1/2 -translate-y-1/2 cursor-grab active:cursor-grabbing transition-shadow flex items-center justify-center font-bold text-[10px]';
          const ringClasses = isSel
            ? 'ring-2 ring-sky-500 ring-offset-2 ring-offset-slate-200 dark:ring-offset-slate-950 z-20'
            : 'z-10 hover:ring-2 hover:ring-sky-400/60';

          let body: React.ReactNode;
          if (id === 'moveJoystick') {
            const sz = Math.round(Math.max(38, Math.min(76, controls.mobileJoystickSize * 0.48)) * p.scale);
            body = (
              <div
                className="rounded-full border-2 border-sky-500 bg-sky-500/20 text-sky-900 dark:text-sky-100 flex items-center justify-center shadow-md"
                style={{ width: sz, height: sz }}
              >
                <div className="w-[42%] h-[42%] rounded-full bg-sky-500/65 flex items-center justify-center text-[9px] text-white font-extrabold">
                  MOVE
                </div>
              </div>
            );
          } else if (id === 'aimJoystick') {
            const sz = Math.round(Math.max(38, Math.min(76, controls.mobileJoystickSize * 0.48)) * p.scale);
            body = (
              <div
                className="rounded-full border-2 border-rose-500 bg-rose-500/20 text-rose-900 dark:text-rose-100 flex items-center justify-center shadow-md"
                style={{ width: sz, height: sz }}
              >
                <div className="w-[42%] h-[42%] rounded-full bg-rose-500/65 flex items-center justify-center text-[9px] text-white font-extrabold">
                  AIM
                </div>
              </div>
            );
          } else if (id === 'autoAltButtons') {
            body = (
              <div
                className="flex gap-1 px-2 py-1.5 rounded-xl border border-emerald-500/70 bg-white/90 dark:bg-slate-900/90 text-slate-900 dark:text-white shadow-md whitespace-nowrap"
                style={{ transform: `scale(${p.scale * controls.mobileButtonScale})` }}
              >
                <span className="px-1.5 py-0.5 rounded bg-emerald-500 text-white">AUTO</span>
                <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950">ALT</span>
              </div>
            );
          } else if (id === 'abilityButtons') {
            body = (
              <div
                className="flex flex-col gap-1 px-2 py-1.5 rounded-xl border border-violet-500/70 bg-white/90 dark:bg-slate-900/90 text-slate-900 dark:text-white shadow-md whitespace-nowrap"
                style={{ transform: `scale(${p.scale})` }}
              >
                <span className="px-1.5 py-0.5 rounded bg-violet-500 text-white">Q · Ability</span>
              </div>
            );
          } else if (id === 'statusHud') {
            body = (
              <div
                className="w-36 px-2.5 py-1.5 rounded-xl border border-emerald-600/60 bg-white/90 dark:bg-slate-900/90 text-slate-900 dark:text-white shadow-md flex flex-col gap-1"
                style={{ transform: `scale(${p.scale})` }}
              >
                <div className="text-[9px] font-bold flex justify-between">
                  <span>Lv 1</span>
                  <span>HP / Score</span>
                </div>
                <div className="h-1.5 rounded-full bg-emerald-500" />
              </div>
            );
          } else {
            body = (
              <div
                className="flex gap-1 px-2 py-1 rounded-xl border border-slate-400 bg-white/90 dark:bg-slate-900/90 text-slate-900 dark:text-white shadow-md whitespace-nowrap"
                style={{ transform: `scale(${p.scale})` }}
              >
                <span>Chat</span>
                <span>·</span>
                <span>Audio</span>
                <span>·</span>
                <span>Pause</span>
              </div>
            );
          }

          return (
            <button
              key={id}
              type="button"
              aria-label={`Position ${MOBILE_CONTROL_LABELS[id]}`}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setSelected(id);
                draggingRef.current = id;
                (e.currentTarget as HTMLButtonElement).setPointerCapture?.(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (draggingRef.current !== id) return;
                e.preventDefault();
                handlePointerAt(e.clientX, e.clientY);
              }}
              onPointerUp={() => {
                if (draggingRef.current === id) draggingRef.current = null;
              }}
              className={`${baseClasses} ${ringClasses} ${
                id === 'moveJoystick' || id === 'aimJoystick' ? 'rounded-full' : 'rounded-xl'
              }`}
              style={{
                left: `${p.x}%`,
                top: `${p.y}%`,
                opacity: controls.mobileHudOpacity,
              }}
            >
              {body}
            </button>
          );
        })}
      </div>

      {/* Element Selector Chips */}
      <div className="flex flex-wrap gap-1.5">
        {ELEMENT_ORDER.map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setSelected(id)}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
              selected === id
                ? 'bg-sky-500 border-sky-500 text-white'
                : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-sky-400'
            }`}
          >
            {MOBILE_CONTROL_LABELS[id]}
          </button>
        ))}
      </div>

      {/* Fine-tune Selected Control */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex justify-between font-semibold mb-1">
            <span>{MOBILE_CONTROL_LABELS[selected]} X</span>
            <span className="font-mono text-sky-600 dark:text-sky-300">{current.x.toFixed(0)}%</span>
          </div>
          <input
            type="range"
            aria-label={`${MOBILE_CONTROL_LABELS[selected]} horizontal position`}
            min={4}
            max={96}
            step={1}
            value={current.x}
            onChange={(e) => updateElement(selected, { x: Number(e.target.value) })}
            className="w-full accent-sky-500"
          />
        </div>
        <div>
          <div className="flex justify-between font-semibold mb-1">
            <span>{MOBILE_CONTROL_LABELS[selected]} Y</span>
            <span className="font-mono text-sky-600 dark:text-sky-300">{current.y.toFixed(0)}%</span>
          </div>
          <input
            type="range"
            aria-label={`${MOBILE_CONTROL_LABELS[selected]} vertical position`}
            min={4}
            max={96}
            step={1}
            value={current.y}
            onChange={(e) => updateElement(selected, { y: Number(e.target.value) })}
            className="w-full accent-sky-500"
          />
        </div>
        <div>
          <div className="flex justify-between font-semibold mb-1">
            <span>Element Size</span>
            <span className="font-mono text-sky-600 dark:text-sky-300">{Math.round(current.scale * 100)}%</span>
          </div>
          <input
            type="range"
            aria-label={`${MOBILE_CONTROL_LABELS[selected]} size`}
            min={0.5}
            max={1.8}
            step={0.05}
            value={current.scale}
            onChange={(e) => updateElement(selected, { scale: Number(e.target.value) })}
            className="w-full accent-sky-500"
          />
        </div>
      </div>

      {/* Global Mobile HUD Sliders */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <div className="flex justify-between font-semibold mb-1">
            <span>Button Scale</span>
            <span className="font-mono text-sky-600 dark:text-sky-300">{Math.round(controls.mobileButtonScale * 100)}%</span>
          </div>
          <input
            type="range"
            aria-label="Mobile button scale"
            min={0.7}
            max={1.4}
            step={0.05}
            value={controls.mobileButtonScale}
            onChange={(e) => onChange({ mobileButtonScale: Number(e.target.value) })}
            className="w-full accent-sky-500"
          />
        </div>
        <div>
          <div className="flex justify-between font-semibold mb-1">
            <span>Controls Opacity</span>
            <span className="font-mono text-sky-600 dark:text-sky-300">{Math.round(controls.mobileHudOpacity * 100)}%</span>
          </div>
          <input
            type="range"
            aria-label="Mobile controls opacity"
            min={0.3}
            max={1}
            step={0.02}
            value={controls.mobileHudOpacity}
            onChange={(e) => onChange({ mobileHudOpacity: Number(e.target.value) })}
            className="w-full accent-sky-500"
          />
        </div>
      </div>
    </div>
  );
};
