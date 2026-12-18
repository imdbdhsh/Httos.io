import React, { useRef, useState } from 'react';
import type { ControlSettings } from '../types/game.ts';

interface MobileControlsProps {
  controls: ControlSettings;
  autoFire: boolean;
  onMoveVector: (vx: number, vy: number) => void;
  onAimVector: (ax: number, ay: number, firing: boolean) => void;
  onToggleAutoFire: () => void;
  onAltFireChange: (active: boolean) => void;
}

export const MobileControls: React.FC<MobileControlsProps> = ({
  controls,
  autoFire,
  onMoveVector,
  onAimVector,
  onToggleAutoFire,
  onAltFireChange,
}) => {
  const moveRef = useRef<HTMLDivElement | null>(null);
  const aimRef = useRef<HTMLDivElement | null>(null);
  const moveTouchId = useRef<number | null>(null);
  const aimTouchId = useRef<number | null>(null);

  const [moveKnob, setMoveKnob] = useState({ x: 0, y: 0, active: false });
  const [aimKnob, setAimKnob] = useState({ x: 0, y: 0, active: false });

  const joySize = controls.mobileJoystickSize;
  const maxOffset = joySize * 0.38;
  const sens = controls.mobileTouchSensitivity;

  const updateStick = (
    el: HTMLDivElement | null,
    clientX: number,
    clientY: number,
    isMove: boolean,
  ) => {
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = (clientX - cx) * sens;
    const dy = (clientY - cy) * sens;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(maxOffset, dist);
    const nx = dist > 1 ? (dx / dist) * (clampedDist / maxOffset) : 0;
    const ny = dist > 1 ? (dy / dist) * (clampedDist / maxOffset) : 0;

    const knobX = dist > 1 ? (dx / dist) * clampedDist : 0;
    const knobY = dist > 1 ? (dy / dist) * clampedDist : 0;

    if (isMove) {
      setMoveKnob({ x: knobX, y: knobY, active: true });
      onMoveVector(nx, ny);
    } else {
      setAimKnob({ x: knobX, y: knobY, active: true });
      onAimVector(nx, ny, dist > maxOffset * 0.25);
    }
  };

  return (
    <div
      className="fixed inset-0 pointer-events-none z-30 select-none"
      style={{ opacity: controls.mobileHudOpacity }}
    >
      {/* Left Movement Joystick */}
      <div
        ref={moveRef}
        aria-label="Movement Joystick"
        className="pointer-events-auto absolute bottom-20 left-4 sm:bottom-8 sm:left-6 rounded-full border-2 border-slate-500/60 bg-white/55 dark:bg-slate-900/55 flex items-center justify-center touch-none backdrop-blur-xs"
        style={{ width: joySize, height: joySize }}
        onTouchStart={(e) => {
          e.preventDefault();
          const t = e.changedTouches[0];
          if (!t) return;
          moveTouchId.current = t.identifier;
          updateStick(moveRef.current, t.clientX, t.clientY, true);
        }}
        onTouchMove={(e) => {
          e.preventDefault();
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            if (t.identifier === moveTouchId.current) {
              updateStick(moveRef.current, t.clientX, t.clientY, true);
            }
          }
        }}
        onTouchEnd={(e) => {
          for (let i = 0; i < e.changedTouches.length; i++) {
            if (e.changedTouches[i].identifier === moveTouchId.current) {
              moveTouchId.current = null;
              setMoveKnob({ x: 0, y: 0, active: false });
              onMoveVector(0, 0);
            }
          }
        }}
        onTouchCancel={() => {
          moveTouchId.current = null;
          setMoveKnob({ x: 0, y: 0, active: false });
          onMoveVector(0, 0);
        }}
      >
        <div
          className={`rounded-full transition-colors ${moveKnob.active ? 'bg-sky-400/80' : 'bg-slate-200/55'}`}
          style={{
            width: joySize * 0.42,
            height: joySize * 0.42,
            transform: `translate3d(${moveKnob.x}px, ${moveKnob.y}px, 0)`,
          }}
        />
      </div>

      {/* Right Aim & Fire Cluster */}
      <div className="pointer-events-auto absolute bottom-20 right-4 sm:bottom-8 sm:right-6 flex flex-col items-end gap-2.5 touch-none">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleAutoFire}
            className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors ${
              autoFire
                ? 'bg-emerald-500 border-emerald-400 text-white'
                : 'bg-white/85 dark:bg-slate-900/75 border-slate-300 dark:border-slate-500/60 text-slate-900 dark:text-slate-100'
            }`}
            style={{ transform: `scale(${controls.mobileButtonScale})` }}
          >
            AUTO: {autoFire ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onTouchStart={(e) => {
              e.preventDefault();
              onAltFireChange(true);
            }}
            onTouchEnd={(e) => {
              e.preventDefault();
              onAltFireChange(false);
            }}
            onMouseDown={() => onAltFireChange(true)}
            onMouseUp={() => onAltFireChange(false)}
            className="px-3 py-2 rounded-xl text-xs font-bold bg-white/85 dark:bg-slate-900/75 border border-slate-300 dark:border-slate-500/60 text-slate-900 dark:text-slate-100 active:bg-amber-500 active:text-slate-950"
            style={{ transform: `scale(${controls.mobileButtonScale})` }}
          >
            ALT
          </button>
        </div>

        <div
          ref={aimRef}
          aria-label="Aim and Fire Joystick"
          className="rounded-full border-2 border-rose-500/60 bg-white/55 dark:bg-slate-900/55 flex items-center justify-center touch-none backdrop-blur-xs"
          style={{ width: joySize, height: joySize }}
          onTouchStart={(e) => {
            e.preventDefault();
            const t = e.changedTouches[0];
            if (!t) return;
            aimTouchId.current = t.identifier;
            updateStick(aimRef.current, t.clientX, t.clientY, false);
          }}
          onTouchMove={(e) => {
            e.preventDefault();
            for (let i = 0; i < e.changedTouches.length; i++) {
              const t = e.changedTouches[i];
              if (t.identifier === aimTouchId.current) {
                updateStick(aimRef.current, t.clientX, t.clientY, false);
              }
            }
          }}
          onTouchEnd={(e) => {
            for (let i = 0; i < e.changedTouches.length; i++) {
              if (e.changedTouches[i].identifier === aimTouchId.current) {
                aimTouchId.current = null;
                setAimKnob({ x: 0, y: 0, active: false });
                onAimVector(0, 0, false);
              }
            }
          }}
          onTouchCancel={() => {
            aimTouchId.current = null;
            setAimKnob({ x: 0, y: 0, active: false });
            onAimVector(0, 0, false);
          }}
        >
          <div
            className={`rounded-full transition-colors ${aimKnob.active ? 'bg-rose-400/85' : 'bg-rose-200/60'}`}
            style={{
              width: joySize * 0.42,
              height: joySize * 0.42,
              transform: `translate3d(${aimKnob.x}px, ${aimKnob.y}px, 0)`,
            }}
          />
        </div>
      </div>
    </div>
  );
};
