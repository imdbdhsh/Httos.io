import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Copy,
  Crosshair,
  Download,
  FlipHorizontal2,
  Grid3x3,
  Orbit,
  Play,
  Plus,
  RotateCw,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { TEAM_COLORS } from '../game/constants.ts';
import { darkenHexColor } from '../game/physics.ts';
import { drawBarrel, drawBulletShape, drawTankBodyShape } from '../game/renderer.ts';
import { validateAndSanitizeTankConfig } from '../game/tanks.ts';
import type {
  BarrelConfig,
  BarrelShape,
  BodyShape,
  BulletShape,
  PlayerSaveData,
  ProjectileType,
  TankClassConfig,
  WeaponBehavior,
} from '../types/game.ts';

interface TankEditorProps {
  save: PlayerSaveData;
  draft: TankClassConfig | null;
  onDraftChange: (next: TankClassConfig) => void;
  onUpdateSave: (updater: (prev: PlayerSaveData) => PlayerSaveData) => void;
  onTestTank: (config: TankClassConfig) => void;
  onBack: () => void;
}

interface PreviewShot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  radius: number;
  life: number;
  maxLife: number;
  shape?: BulletShape;
  type: ProjectileType;
  color?: string;
  trail?: boolean;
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
    ...patch,
  };
}

function makeDefaultCustomTank(): TankClassConfig {
  return {
    id: `custom_${Date.now()}`,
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
    fovMultiplier: 1.08,
    stealthFactor: 0,
    barrels: [makeDefaultBarrel('b_1')],
    isCustom: true,
    createdAt: Date.now(),
  };
}

type PresetId = 'basic' | 'twin' | 'quad' | 'octo' | 'sniper' | 'destroyer' | 'drone';

const STARTER_PRESETS: Array<{ id: PresetId; label: string }> = [
  { id: 'basic', label: 'Basic' },
  { id: 'twin', label: 'Twin' },
  { id: 'quad', label: 'Quad' },
  { id: 'octo', label: 'Octo' },
  { id: 'sniper', label: 'Sniper' },
  { id: 'destroyer', label: 'Destroyer' },
  { id: 'drone', label: 'Drone' },
];

function createPresetBarrels(preset: PresetId): BarrelConfig[] {
  const ts = Date.now().toString(36);
  if (preset === 'basic') {
    return [makeDefaultBarrel(`b_${ts}_1`, { length: 48, width: 20 })];
  }
  if (preset === 'twin') {
    return [
      makeDefaultBarrel(`b_${ts}_1`, { offsetY: -11, length: 46, width: 17, delay: 0 }),
      makeDefaultBarrel(`b_${ts}_2`, { offsetY: 11, length: 46, width: 17, delay: 0.5 }),
    ];
  }
  if (preset === 'quad') {
    return [0, 1, 2, 3].map((i) =>
      makeDefaultBarrel(`b_${ts}_${i}`, {
        angleOffset: (i * Math.PI) / 2,
        length: 44,
        width: 18,
      }),
    );
  }
  if (preset === 'octo') {
    return Array.from({ length: 8 }, (_, i) =>
      makeDefaultBarrel(`b_${ts}_${i}`, {
        angleOffset: (i * Math.PI) / 4,
        length: 42,
        width: 16,
        delay: i % 2 === 0 ? 0 : 0.5,
      }),
    );
  }
  if (preset === 'sniper') {
    return [
      makeDefaultBarrel(`b_${ts}_1`, {
        length: 68,
        width: 17,
        shape: 'twin_rail',
        reloadTime: 0.72,
        bulletSpeed: 920,
        damageMultiplier: 1.65,
        penetration: 24,
        bulletTrail: true,
        spread: 0.005,
      }),
    ];
  }
  if (preset === 'destroyer') {
    return [
      makeDefaultBarrel(`b_${ts}_1`, {
        length: 48,
        width: 34,
        shape: 'rounded',
        reloadTime: 1.05,
        bulletSpeed: 460,
        bulletSize: 19,
        damageMultiplier: 2.9,
        penetration: 40,
        recoil: 170,
        bulletKnockback: 1.8,
      }),
    ];
  }
  return [
    makeDefaultBarrel(`b_${ts}_1`, {
      angleOffset: Math.PI / 2,
      length: 34,
      width: 24,
      shape: 'drone_spawner',
      projectileType: 'drone',
      weaponBehavior: 'homing',
      bulletShape: 'triangle',
      reloadTime: 0.9,
      bulletSpeed: 390,
      bulletSize: 11,
      bulletLifespan: 20,
      maxDrones: 4,
    }),
    makeDefaultBarrel(`b_${ts}_2`, {
      angleOffset: -Math.PI / 2,
      length: 34,
      width: 24,
      shape: 'drone_spawner',
      projectileType: 'drone',
      weaponBehavior: 'homing',
      bulletShape: 'triangle',
      delay: 0.5,
      reloadTime: 0.9,
      bulletSpeed: 390,
      bulletSize: 11,
      bulletLifespan: 20,
      maxDrones: 4,
    }),
  ];
}

export const TankEditor: React.FC<TankEditorProps> = ({
  save,
  draft: externalDraft,
  onDraftChange,
  onUpdateSave,
  onTestTank,
  onBack,
}) => {
  const [draft, setDraftState] = useState<TankClassConfig>(() => {
    if (externalDraft) return structuredClone(externalDraft);
    const existing = save.customTanks.find((t) => t.id === save.selectedTankId);
    return existing ? structuredClone(existing) : makeDefaultCustomTank();
  });

  const setDraft = (updater: TankClassConfig | ((prev: TankClassConfig) => TankClassConfig)) => {
    setDraftState((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      onDraftChange(next);
      return next;
    });
  };

  useEffect(() => {
    if (!externalDraft) {
      onDraftChange(draft);
    }
    // Sync initial draft on mount if parent has no draft yet
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [selectedBarrelId, setSelectedBarrelId] = useState<string>(draft.barrels[0]?.id ?? '');
  const [activeTab, setActiveTab] = useState<'barrel' | 'weapon' | 'body' | 'json'>('barrel');
  const [spinPreview, setSpinPreview] = useState(false);
  const [liveFirePreview, setLiveFirePreview] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [showSymmetry, setShowSymmetry] = useState(true);
  const [previewZoom, setPreviewZoom] = useState(1);
  const [previewAngle, setPreviewAngle] = useState(-Math.PI / 6);
  const [jsonInput, setJsonInput] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewShotsRef = useRef<PreviewShot[]>([]);
  const barrelFireTimersRef = useRef<Record<string, number>>({});
  const stateRef = useRef({
    draft,
    teamColor: save.selectedColor,
    previewAngle,
    spinPreview,
    liveFirePreview,
    showGrid,
    showSymmetry,
    previewZoom,
    selectedBarrelId,
  });

  const selectedBarrel = draft.barrels.find((b) => b.id === selectedBarrelId) ?? draft.barrels[0];
  stateRef.current = {
    draft,
    teamColor: save.selectedColor,
    previewAngle,
    spinPreview,
    liveFirePreview,
    showGrid,
    showSymmetry,
    previewZoom,
    selectedBarrelId: selectedBarrel?.id ?? '',
  };

  useEffect(() => {
    if (draft.barrels.length > 0 && !draft.barrels.some((b) => b.id === selectedBarrelId)) {
      setSelectedBarrelId(draft.barrels[0].id);
    }
  }, [draft.barrels, selectedBarrelId]);

  // Animated preview loop (supports spin + live firing + grid + symmetry guides + zoom)
  useEffect(() => {
    let raf = 0;
    let last = performance.now();

    const drawFrame = (now: number) => {
      raf = requestAnimationFrame(drawFrame);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;

      const s = stateRef.current;
      let angle = s.previewAngle;
      if (s.spinPreview) {
        angle += 1.25 * dt;
        setPreviewAngle(angle);
      }

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const width = canvas.width;
      const height = canvas.height;
      const cx = width / 2;
      const cy = height / 2;
      const minDim = Math.min(width, height);
      const baseScale = (minDim / (Math.max(14, s.draft.bodySize) * 5.2)) * s.previewZoom;

      ctx.clearRect(0, 0, width, height);

      // Background grid
      if (s.showGrid) {
        ctx.save();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
        ctx.lineWidth = 1;
        const step = 20 * s.previewZoom;
        for (let x = cx % step; x < width; x += step) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, height);
          ctx.stroke();
        }
        for (let y = cy % step; y < height; y += step) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Symmetry guides
      if (s.showSymmetry) {
        ctx.save();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 4;
          ctx.beginPath();
          ctx.moveTo(cx - Math.cos(a) * width, cy - Math.sin(a) * width);
          ctx.lineTo(cx + Math.cos(a) * width, cy + Math.sin(a) * width);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(cx, cy, s.draft.bodySize * baseScale * 1.9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Live fire simulation
      if (s.liveFirePreview) {
        const activeIds = new Set(s.draft.barrels.map((b) => b.id));
        for (const key of Object.keys(barrelFireTimersRef.current)) {
          if (!activeIds.has(key)) delete barrelFireTimersRef.current[key];
        }

        for (const barrel of s.draft.barrels) {
          if (barrelFireTimersRef.current[barrel.id] === undefined) {
            barrelFireTimersRef.current[barrel.id] = barrel.delay * Math.max(0.15, barrel.reloadTime);
          }
          barrelFireTimersRef.current[barrel.id] -= dt;
          if (barrelFireTimersRef.current[barrel.id] <= 0) {
            barrelFireTimersRef.current[barrel.id] = Math.max(0.14, barrel.reloadTime);
            const fireAngle = angle + barrel.angleOffset;
            const cos = Math.cos(fireAngle);
            const sin = Math.sin(fireAngle);
            const muzzleLocalX = barrel.offsetX + barrel.length;
            const muzzleLocalY = barrel.offsetY;
            const spawnX = (muzzleLocalX * cos - muzzleLocalY * sin) * baseScale;
            const spawnY = (muzzleLocalX * sin + muzzleLocalY * cos) * baseScale;
            const count = Math.max(1, barrel.projectileCount || 1);
            const speedPx = Math.min(340, barrel.bulletSpeed * 0.34) * baseScale;

            for (let p = 0; p < count; p++) {
              const frac = count > 1 ? p / (count - 1) - 0.5 : 0;
              const shotAngle = fireAngle + frac * barrel.spread + (Math.random() - 0.5) * barrel.spread * 0.35;
              previewShotsRef.current.push({
                x: spawnX,
                y: spawnY,
                vx: Math.cos(shotAngle) * speedPx,
                vy: Math.sin(shotAngle) * speedPx,
                angle: shotAngle,
                spin: barrel.bulletSpin ?? 0,
                radius: Math.max(3, barrel.bulletSize * baseScale),
                life: 0,
                maxLife: 1.15,
                shape: barrel.bulletShape,
                type: barrel.projectileType,
                color: barrel.bulletColor,
                trail: barrel.bulletTrail,
              });
            }
          }
        }

        const nextShots: PreviewShot[] = [];
        for (const shot of previewShotsRef.current) {
          shot.life += dt;
          shot.x += shot.vx * dt;
          shot.y += shot.vy * dt;
          shot.angle += shot.spin * dt;
          if (shot.life < shot.maxLife && Math.hypot(shot.x, shot.y) < width) {
            nextShots.push(shot);
          }
        }
        previewShotsRef.current = nextShots.slice(-60);
      } else if (previewShotsRef.current.length > 0) {
        previewShotsRef.current = [];
      }

      const col = TEAM_COLORS[s.teamColor];

      ctx.save();
      ctx.translate(cx, cy);

      // Render preview bullets
      for (const shot of previewShotsRef.current) {
        const fillHex = shot.color || col.fill;
        const strokeHex = shot.color ? darkenHexColor(shot.color, 0.25) : col.stroke;
        if (shot.trail) {
          ctx.save();
          ctx.strokeStyle = fillHex;
          ctx.globalAlpha = 0.32;
          ctx.lineWidth = shot.radius * 1.05;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(shot.x, shot.y);
          ctx.lineTo(
            shot.x - Math.cos(shot.angle) * shot.radius * 2.4,
            shot.y - Math.sin(shot.angle) * shot.radius * 2.4,
          );
          ctx.stroke();
          ctx.restore();
        }
        ctx.save();
        ctx.fillStyle = fillHex;
        ctx.strokeStyle = strokeHex;
        ctx.lineWidth = 2;
        ctx.lineJoin = 'round';
        const effectiveShape =
          shot.shape ??
          (shot.type === 'drone' || shot.type === 'swarm'
            ? 'triangle'
            : shot.type === 'trap'
            ? 'star'
            : 'circle');
        drawBulletShape(ctx, effectiveShape, shot.x, shot.y, shot.radius, shot.angle);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Draw barrels
      for (const barrel of s.draft.barrels) {
        drawBarrel(ctx, barrel, baseScale, angle);
        if (s.selectedBarrelId && barrel.id === s.selectedBarrelId) {
          ctx.save();
          ctx.rotate(angle + barrel.angleOffset);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 3]);
          ctx.strokeRect(
            barrel.offsetX * baseScale - 3,
            (barrel.offsetY - barrel.width / 2) * baseScale - 3,
            barrel.length * baseScale + 6,
            barrel.width * baseScale + 6,
          );
          ctx.restore();
        }
      }

      // Draw body
      ctx.fillStyle = s.draft.color || col.fill;
      ctx.strokeStyle = s.draft.color ? darkenHexColor(s.draft.color, 0.25) : col.stroke;
      ctx.lineWidth = Math.max(2, 3 * baseScale);
      ctx.lineJoin = 'round';
      drawTankBodyShape(ctx, s.draft.bodyShape, 0, 0, s.draft.bodySize * baseScale, angle);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    };

    raf = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(raf);
  }, []);

  const showMsg = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 3200);
  };

  const updateBarrel = (patch: Partial<BarrelConfig>) => {
    if (!selectedBarrel) return;
    setDraft((prev) => ({
      ...prev,
      barrels: prev.barrels.map((b) => (b.id === selectedBarrel.id ? { ...b, ...patch } : b)),
    }));
  };

  const addBarrel = () => {
    if (draft.barrels.length >= 24) {
      showMsg('err', 'Max 24 barrels.');
      return;
    }
    const id = `b_${Date.now().toString(36)}_${draft.barrels.length}`;
    const newBarrel = makeDefaultBarrel(id, {
      angleOffset: (draft.barrels.length * Math.PI) / 4,
      length: 42,
      width: 16,
    });
    setDraft((prev) => ({ ...prev, barrels: [...prev.barrels, newBarrel] }));
    setSelectedBarrelId(id);
  };

  const duplicateBarrel = () => {
    if (!selectedBarrel || draft.barrels.length >= 24) return;
    const id = `b_${Date.now().toString(36)}`;
    const copy: BarrelConfig = {
      ...selectedBarrel,
      id,
      angleOffset: selectedBarrel.angleOffset + Math.PI / 6,
    };
    setDraft((prev) => ({ ...prev, barrels: [...prev.barrels, copy] }));
    setSelectedBarrelId(id);
  };

  const mirrorSelectedBarrel = () => {
    if (!selectedBarrel || draft.barrels.length >= 24) {
      showMsg('err', 'Max 24 barrels.');
      return;
    }
    const id = `b_${Date.now().toString(36)}_m`;
    const mirrored: BarrelConfig = {
      ...selectedBarrel,
      id,
      angleOffset: -selectedBarrel.angleOffset,
      offsetY: -selectedBarrel.offsetY,
    };
    setDraft((prev) => ({ ...prev, barrels: [...prev.barrels, mirrored] }));
    setSelectedBarrelId(id);
    showMsg('ok', 'Added mirrored barrel.');
  };

  const applyRadialRing = (count: number) => {
    if (!selectedBarrel) return;
    if (count > 24) return;
    const ts = Date.now().toString(36);
    const ring: BarrelConfig[] = Array.from({ length: count }, (_, i) => ({
      ...selectedBarrel,
      id: `b_${ts}_r${i}`,
      angleOffset: selectedBarrel.angleOffset + (i * Math.PI * 2) / count,
      delay: i % 2 === 0 ? selectedBarrel.delay : (selectedBarrel.delay + 0.5) % 1,
    }));
    setDraft((prev) => ({ ...prev, barrels: ring }));
    setSelectedBarrelId(ring[0].id);
    showMsg('ok', `Created ${count}-barrel ring.`);
  };

  const moveBarrelLayer = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= draft.barrels.length) return;
    setDraft((prev) => {
      const next = [...prev.barrels];
      const [moved] = next.splice(idx, 1);
      next.splice(nextIdx, 0, moved);
      return { ...prev, barrels: next };
    });
  };

  const removeBarrel = (id: string) => {
    if (draft.barrels.length <= 1) {
      showMsg('err', 'At least 1 barrel is required.');
      return;
    }
    const remaining = draft.barrels.filter((b) => b.id !== id);
    setDraft((prev) => ({ ...prev, barrels: remaining }));
    if (selectedBarrelId === id) {
      setSelectedBarrelId(remaining[0].id);
    }
  };

  const applyStarterPreset = (preset: PresetId) => {
    const barrels = createPresetBarrels(preset);
    setDraft((prev) => ({ ...prev, barrels }));
    setSelectedBarrelId(barrels[0].id);
    previewShotsRef.current = [];
    showMsg('ok', `Loaded ${preset} barrel layout.`);
  };

  const handleSaveTank = () => {
    const check = validateAndSanitizeTankConfig(draft);
    if (!check.valid || !check.config) {
      showMsg('err', check.error || 'Invalid tank settings.');
      return;
    }
    const clean = check.config;
    onUpdateSave((prev) => {
      const exists = prev.customTanks.some((t) => t.id === clean.id);
      const nextList = exists
        ? prev.customTanks.map((t) => (t.id === clean.id ? clean : t))
        : [clean, ...prev.customTanks];
      return {
        ...prev,
        customTanks: nextList,
        selectedTankId: clean.id,
      };
    });
    setDraft(clean);
    showMsg('ok', `Saved "${clean.name}".`);
  };

  const handleDuplicateTank = () => {
    const copy: TankClassConfig = {
      ...structuredClone(draft),
      id: `custom_${Date.now()}`,
      name: `${draft.name} Copy`.slice(0, 32),
      createdAt: Date.now(),
    };
    setDraft(copy);
    showMsg('ok', 'Duplicated tank.');
  };

  const handleDeleteSaved = (id: string) => {
    onUpdateSave((prev) => ({
      ...prev,
      customTanks: prev.customTanks.filter((t) => t.id !== id),
      selectedTankId: prev.selectedTankId === id ? 'tank' : prev.selectedTankId,
    }));
    showMsg('ok', 'Tank deleted.');
  };

  const handleExportJson = () => {
    const json = JSON.stringify(draft, null, 2);
    setJsonInput(json);
    setActiveTab('json');
    navigator.clipboard?.writeText(json).catch(() => {});
    showMsg('ok', 'Exported JSON.');
  };

  const handleImportJson = () => {
    try {
      const parsed = JSON.parse(jsonInput);
      const res = validateAndSanitizeTankConfig(parsed);
      if (!res.valid || !res.config) {
        showMsg('err', res.error || 'Invalid JSON.');
        return;
      }
      setDraft(res.config);
      setSelectedBarrelId(res.config.barrels[0]?.id ?? '');
      showMsg('ok', `Imported "${res.config.name}".`);
    } catch {
      showMsg('err', 'Invalid JSON format.');
    }
  };

  const isSummonerProjectile =
    selectedBarrel?.projectileType === 'drone' ||
    selectedBarrel?.projectileType === 'minion' ||
    selectedBarrel?.projectileType === 'swarm';

  return (
    <div className="min-h-screen w-full bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="h-9 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-semibold flex items-center gap-1.5 border border-slate-200 dark:border-slate-700"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Menu</span>
          </button>
          <h1 className="font-display text-xl font-bold">Tank Editor</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {feedback && (
            <span
              className={`text-xs font-semibold px-3 py-1.5 rounded-lg ${
                feedback.type === 'ok'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
              }`}
            >
              {feedback.text}
            </span>
          )}
          <button
            type="button"
            onClick={handleSaveTank}
            className="h-9 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-white text-sm font-bold flex items-center gap-1.5"
          >
            <Save className="w-4 h-4" />
            <span>Save & Select</span>
          </button>
          <button
            type="button"
            data-testid="test-tank-btn"
            onClick={() => {
              const check = validateAndSanitizeTankConfig(draft);
              if (check.valid && check.config) {
                setDraft(check.config);
                onTestTank(check.config);
              } else {
                showMsg('err', check.error || 'Fix tank errors before testing.');
              }
            }}
            className="h-9 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-sm font-bold flex items-center gap-1.5"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Test Tank</span>
          </button>
        </div>
      </header>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 sm:p-6 max-w-7xl w-full mx-auto">
        {/* Left: Preview + Presets + Barrels + Saved Tanks */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col items-center gap-3">
            <div className="w-full flex flex-wrap items-center justify-between gap-1.5 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Live Preview</span>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setLiveFirePreview((v) => !v)}
                  className={`px-2 py-1 rounded-md font-semibold flex items-center gap-1 ${
                    liveFirePreview
                      ? 'bg-emerald-500 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Live Fire</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSpinPreview((s) => !s)}
                  className={`px-2 py-1 rounded-md font-semibold flex items-center gap-1 ${
                    spinPreview
                      ? 'bg-sky-500 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <RotateCw className="w-3 h-3" />
                  <span>Spin</span>
                </button>
                <button
                  type="button"
                  aria-label="Toggle Grid"
                  onClick={() => setShowGrid((g) => !g)}
                  className={`px-2 py-1 rounded-md font-semibold flex items-center gap-1 ${
                    showGrid
                      ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/40'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                  }`}
                >
                  <Grid3x3 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  aria-label="Toggle Symmetry Guides"
                  onClick={() => setShowSymmetry((g) => !g)}
                  className={`px-2 py-1 rounded-md font-semibold flex items-center gap-1 ${
                    showSymmetry
                      ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/40'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                  }`}
                >
                  <Crosshair className="w-3 h-3" />
                </button>
              </div>
            </div>

            <canvas
              ref={canvasRef}
              width={360}
              height={240}
              className="w-full h-[220px] rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
            />

            <div className="w-full grid grid-cols-2 gap-3 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-2">
                <span>Angle</span>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  value={Math.round(((previewAngle * 180) / Math.PI) % 360)}
                  onChange={(e) => {
                    setSpinPreview(false);
                    setPreviewAngle((Number(e.target.value) * Math.PI) / 180);
                  }}
                  className="flex-1 accent-sky-500"
                />
              </div>
              <div className="flex items-center gap-2">
                <span>Zoom {previewZoom.toFixed(1)}x</span>
                <input
                  type="range"
                  min={0.7}
                  max={1.6}
                  step={0.1}
                  value={previewZoom}
                  onChange={(e) => setPreviewZoom(Number(e.target.value))}
                  className="flex-1 accent-sky-500"
                />
              </div>
            </div>

            {/* Quick Starter Presets */}
            <div className="w-full pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                Starter Presets
              </div>
              <div className="flex flex-wrap gap-1.5">
                {STARTER_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyStarterPreset(p.id)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-sky-500 hover:text-white text-[11px] font-semibold transition-colors"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Barrel List & Symmetry Tools */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display font-bold text-sm">
                Barrels ({draft.barrels.length}/24)
              </h2>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={addBarrel}
                  className="px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
                <button
                  type="button"
                  onClick={duplicateBarrel}
                  className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-1"
                >
                  <Copy className="w-3 h-3" />
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  onClick={mirrorSelectedBarrel}
                  title="Add mirrored copy across center axis"
                  className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-1"
                >
                  <FlipHorizontal2 className="w-3 h-3" />
                  <span>Mirror</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-1.5 text-[11px] bg-slate-50 dark:bg-slate-950/75 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <span className="font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1">
                <Orbit className="w-3 h-3 text-sky-500" />
                Radial Ring:
              </span>
              <div className="flex items-center gap-1">
                {[4, 6, 8].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => applyRadialRing(n)}
                    className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-sky-500 font-mono font-bold"
                  >
                    x{n}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-44 overflow-y-auto flex flex-col gap-1.5">
              {draft.barrels.map((b, idx) => {
                const active = b.id === selectedBarrel?.id;
                const deg = Math.round((b.angleOffset * 180) / Math.PI);
                return (
                  <div
                    key={b.id}
                    className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border ${
                      active
                        ? 'bg-sky-500/12 border-sky-500'
                        : 'bg-slate-50 dark:bg-slate-950/70 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedBarrelId(b.id)}
                      className="flex-1 text-left text-xs font-semibold truncate"
                    >
                      #{idx + 1} · {b.shape} · {b.projectileType} · {deg}°
                    </button>
                    <button
                      type="button"
                      aria-label={`Move barrel ${idx + 1} up`}
                      disabled={idx === 0}
                      onClick={() => moveBarrelLayer(idx, -1)}
                      className="text-slate-400 hover:text-sky-500 disabled:opacity-30 p-0.5"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Move barrel ${idx + 1} down`}
                      disabled={idx === draft.barrels.length - 1}
                      onClick={() => moveBarrelLayer(idx, 1)}
                      className="text-slate-400 hover:text-sky-500 disabled:opacity-30 p-0.5"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove barrel ${idx + 1}`}
                      onClick={() => removeBarrel(b.id)}
                      className="text-slate-400 hover:text-rose-500 p-0.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Saved Custom Tanks */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-sm">
                Saved Tanks ({save.customTanks.length})
              </h2>
              <button
                type="button"
                onClick={() => {
                  const fresh = makeDefaultCustomTank();
                  setDraft(fresh);
                  setSelectedBarrelId(fresh.barrels[0].id);
                }}
                className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
              >
                + New Tank
              </button>
            </div>
            {save.customTanks.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No saved tanks yet. Click Save & Select above to keep this tank.
              </p>
            ) : (
              <div className="max-h-44 overflow-y-auto flex flex-col gap-1.5">
                {save.customTanks.map((ct) => {
                  const equipped = save.selectedTankId === ct.id;
                  return (
                    <div
                      key={ct.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950/75 border border-slate-200 dark:border-slate-800"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setDraft(structuredClone(ct));
                          setSelectedBarrelId(ct.barrels[0]?.id ?? '');
                        }}
                        className="flex-1 text-left text-xs font-semibold truncate"
                      >
                        {ct.name} <span className="text-slate-500 dark:text-slate-400">({ct.barrels.length})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSave((prev) => ({ ...prev, selectedTankId: ct.id }))
                        }
                        className={`px-2 py-1 rounded text-[11px] font-bold ${
                          equipped
                            ? 'bg-emerald-500 text-white'
                            : 'bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700'
                        }`}
                      >
                        {equipped ? <Check className="w-3 h-3 inline" /> : 'Select'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${ct.name}`}
                        onClick={() => handleDeleteSaved(ct.id)}
                        className="text-slate-400 hover:text-rose-500 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Tabs */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
            {(
              [
                ['barrel', 'Barrels'],
                ['weapon', 'Bullets & Weapons'],
                ['body', 'Tank Body'],
                ['json', 'Import / Export'],
              ] as const
            ).map(([tabId, label]) => (
              <button
                key={tabId}
                type="button"
                onClick={() => setActiveTab(tabId)}
                className={`flex-1 min-w-[100px] py-2 px-3 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  activeTab === tabId
                    ? 'bg-sky-500 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {activeTab === 'barrel' && selectedBarrel && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <SliderField
                label="Angle (deg)"
                value={Math.round((selectedBarrel.angleOffset * 180) / Math.PI)}
                min={-180}
                max={180}
                step={5}
                onChange={(v) => updateBarrel({ angleOffset: (v * Math.PI) / 180 })}
              />
              <SliderField
                label="Length"
                value={selectedBarrel.length}
                min={12}
                max={92}
                step={1}
                onChange={(v) => updateBarrel({ length: v })}
              />
              <SliderField
                label="Width"
                value={selectedBarrel.width}
                min={5}
                max={54}
                step={1}
                onChange={(v) => updateBarrel({ width: v })}
              />
              <SliderField
                label="Offset X"
                value={selectedBarrel.offsetX}
                min={-30}
                max={50}
                step={1}
                onChange={(v) => updateBarrel({ offsetX: v })}
              />
              <SliderField
                label="Offset Y"
                value={selectedBarrel.offsetY}
                min={-40}
                max={40}
                step={1}
                onChange={(v) => updateBarrel({ offsetY: v })}
              />
              <SliderField
                label="Delay"
                value={selectedBarrel.delay}
                min={0}
                max={0.95}
                step={0.05}
                onChange={(v) => updateBarrel({ delay: v })}
              />

              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1.5">Barrel Shape</label>
                <select
                  value={selectedBarrel.shape}
                  onChange={(e) =>
                    updateBarrel({
                      shape: e.target.value as BarrelShape,
                      isAutoTurret: e.target.value === 'auto_turret' ? true : selectedBarrel.isAutoTurret,
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                >
                  <option value="rect">Rectangle</option>
                  <option value="trapezoid">Trapezoid</option>
                  <option value="flared">Flared</option>
                  <option value="twin_rail">Twin Rail</option>
                  <option value="rounded">Rounded Cannon</option>
                  <option value="gatling">Gatling</option>
                  <option value="drone_spawner">Drone Spawner</option>
                  <option value="auto_turret">Auto-Turret</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1.5">Barrel Color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={selectedBarrel.color || '#94a3b8'}
                    onChange={(e) => updateBarrel({ color: e.target.value })}
                    className="h-9 w-14 rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => updateBarrel({ color: undefined })}
                    className="h-9 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
                  >
                    Default
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2.5 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(selectedBarrel.isAutoTurret || selectedBarrel.shape === 'auto_turret')}
                  onChange={(e) => updateBarrel({ isAutoTurret: e.target.checked })}
                  className="accent-sky-500 w-4 h-4"
                />
                <span className="font-semibold">Auto-Aim Turret</span>
              </label>

              {isSummonerProjectile && (
                <SliderField
                  label="Max Active Drones"
                  value={selectedBarrel.maxDrones ?? 4}
                  min={1}
                  max={12}
                  step={1}
                  onChange={(v) => updateBarrel({ maxDrones: v })}
                />
              )}
            </div>
          )}

          {activeTab === 'weapon' && selectedBarrel && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1.5">Projectile Type</label>
                <select
                  value={selectedBarrel.projectileType}
                  onChange={(e) => updateBarrel({ projectileType: e.target.value as ProjectileType })}
                  className="w-full h-9 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                >
                  <option value="bullet">Bullet</option>
                  <option value="rocket">Rocket</option>
                  <option value="missile">Missile</option>
                  <option value="drone">Drone</option>
                  <option value="trap">Trap</option>
                  <option value="minion">Minion</option>
                  <option value="swarm">Swarm</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1.5">Behavior</label>
                <select
                  value={selectedBarrel.weaponBehavior}
                  onChange={(e) => updateBarrel({ weaponBehavior: e.target.value as WeaponBehavior })}
                  className="w-full h-9 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                >
                  <option value="standard">Standard</option>
                  <option value="homing">Homing</option>
                  <option value="split">Split</option>
                  <option value="boomer">Boomerang</option>
                  <option value="thruster">Thruster</option>
                  <option value="stealth_shot">Invisible Shot</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1.5">Bullet Shape</label>
                <select
                  value={selectedBarrel.bulletShape ?? ''}
                  onChange={(e) =>
                    updateBarrel({
                      bulletShape: e.target.value ? (e.target.value as BulletShape) : undefined,
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                >
                  <option value="">Default (By Type)</option>
                  <option value="circle">Circle</option>
                  <option value="square">Square</option>
                  <option value="triangle">Triangle</option>
                  <option value="pentagon">Pentagon</option>
                  <option value="star">Star</option>
                  <option value="diamond">Diamond</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1.5">Bullet Color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={selectedBarrel.bulletColor || TEAM_COLORS[save.selectedColor].fill}
                    onChange={(e) => updateBarrel({ bulletColor: e.target.value })}
                    className="h-9 w-14 rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => updateBarrel({ bulletColor: undefined })}
                    className="h-9 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
                  >
                    Team Color
                  </button>
                </div>
              </div>

              <SliderField
                label="Damage"
                value={selectedBarrel.damageMultiplier}
                min={0.2}
                max={4.5}
                step={0.1}
                onChange={(v) => updateBarrel({ damageMultiplier: v })}
              />
              <SliderField
                label="Reload (s)"
                value={selectedBarrel.reloadTime}
                min={0.1}
                max={2.5}
                step={0.05}
                onChange={(v) => updateBarrel({ reloadTime: v })}
              />
              <SliderField
                label="Bullet Speed"
                value={selectedBarrel.bulletSpeed}
                min={140}
                max={1100}
                step={20}
                onChange={(v) => updateBarrel({ bulletSpeed: v })}
              />
              <SliderField
                label="Bullet Size"
                value={selectedBarrel.bulletSize}
                min={4}
                max={34}
                step={1}
                onChange={(v) => updateBarrel({ bulletSize: v })}
              />
              <SliderField
                label="Lifespan (s)"
                value={selectedBarrel.bulletLifespan}
                min={0.5}
                max={25}
                step={0.5}
                onChange={(v) => updateBarrel({ bulletLifespan: v })}
              />
              <SliderField
                label="Penetration"
                value={selectedBarrel.penetration}
                min={2}
                max={70}
                step={1}
                onChange={(v) => updateBarrel({ penetration: v })}
              />
              <SliderField
                label="Bullet Knockback"
                value={selectedBarrel.bulletKnockback ?? 1}
                min={0}
                max={3}
                step={0.1}
                onChange={(v) => updateBarrel({ bulletKnockback: v })}
              />
              <SliderField
                label="Bullet Spin (rad/s)"
                value={selectedBarrel.bulletSpin ?? 0}
                min={-12}
                max={12}
                step={0.5}
                onChange={(v) => updateBarrel({ bulletSpin: v })}
              />
              <SliderField
                label="Recoil"
                value={selectedBarrel.recoil}
                min={0}
                max={260}
                step={5}
                onChange={(v) => updateBarrel({ recoil: v })}
              />
              <SliderField
                label="Spread"
                value={selectedBarrel.spread}
                min={0}
                max={0.8}
                step={0.02}
                onChange={(v) => updateBarrel({ spread: v })}
              />
              <SliderField
                label="Shots"
                value={selectedBarrel.projectileCount}
                min={1}
                max={6}
                step={1}
                onChange={(v) => updateBarrel({ projectileCount: v })}
              />
              <SliderField
                label="Burst"
                value={selectedBarrel.burstCount}
                min={1}
                max={5}
                step={1}
                onChange={(v) => updateBarrel({ burstCount: v })}
              />

              <label className="flex items-center gap-2.5 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedBarrel.autoFire}
                  onChange={(e) => updateBarrel({ autoFire: e.target.checked })}
                  className="accent-sky-500 w-4 h-4"
                />
                <span className="font-semibold">Auto-Fire Barrel</span>
              </label>

              <label className="flex items-center gap-2.5 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(selectedBarrel.bulletTrail)}
                  onChange={(e) => updateBarrel({ bulletTrail: e.target.checked })}
                  className="accent-sky-500 w-4 h-4"
                />
                <span className="font-semibold">Bullet Trail</span>
              </label>
            </div>
          )}

          {activeTab === 'body' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1.5">Name:</label>
                <input
                  type="text"
                  maxLength={32}
                  value={draft.name}
                  onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                  className="w-full h-9 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                />
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1.5">Body Shape</label>
                <select
                  value={draft.bodyShape}
                  onChange={(e) => setDraft((p) => ({ ...p, bodyShape: e.target.value as BodyShape }))}
                  className="w-full h-9 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                >
                  <option value="circle">Circle</option>
                  <option value="square">Square</option>
                  <option value="triangle">Triangle</option>
                  <option value="pentagon">Pentagon</option>
                  <option value="hexagon">Hexagon</option>
                  <option value="star">Star</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1.5">Notes</label>
                <input
                  type="text"
                  maxLength={140}
                  value={draft.description}
                  onChange={(e) => setDraft((p) => ({ ...p, description: e.target.value }))}
                  className="w-full h-9 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                />
              </div>

              <SliderField
                label="Size"
                value={draft.bodySize}
                min={16}
                max={38}
                step={1}
                onChange={(v) => setDraft((p) => ({ ...p, bodySize: v }))}
              />
              <SliderField
                label="Speed"
                value={draft.speedMultiplier}
                min={0.6}
                max={1.6}
                step={0.05}
                onChange={(v) => setDraft((p) => ({ ...p, speedMultiplier: v }))}
              />
              <SliderField
                label="Health"
                value={draft.healthMultiplier}
                min={0.6}
                max={2.2}
                step={0.05}
                onChange={(v) => setDraft((p) => ({ ...p, healthMultiplier: v }))}
              />
              <SliderField
                label="Regen"
                value={draft.regenMultiplier}
                min={0.5}
                max={2.5}
                step={0.1}
                onChange={(v) => setDraft((p) => ({ ...p, regenMultiplier: v }))}
              />
              <SliderField
                label="Body Damage"
                value={draft.bodyDamageMultiplier}
                min={0.6}
                max={2.2}
                step={0.05}
                onChange={(v) => setDraft((p) => ({ ...p, bodyDamageMultiplier: v }))}
              />
              <SliderField
                label="View Zoom"
                value={draft.fovMultiplier}
                min={0.85}
                max={1.55}
                step={0.05}
                onChange={(v) => setDraft((p) => ({ ...p, fovMultiplier: v }))}
              />

              <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="text-slate-600 dark:text-slate-400 font-semibold">Color:</span>
                  <input
                    type="color"
                    value={draft.color || TEAM_COLORS[save.selectedColor].fill}
                    onChange={(e) => setDraft((p) => ({ ...p, color: e.target.value }))}
                    className="h-8 w-12 rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, color: undefined }))}
                    className="px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800"
                  >
                    Team Color
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleDuplicateTank}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold"
                >
                  Duplicate
                </button>
              </div>
            </div>
          )}

          {activeTab === 'json' && (
            <div className="flex flex-col gap-3 text-xs">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4 text-sky-500" />
                  <span>Export JSON</span>
                </button>
                <button
                  type="button"
                  onClick={handleImportJson}
                  className="px-3 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-white font-bold flex items-center gap-1.5"
                >
                  <Upload className="w-4 h-4" />
                  <span>Import JSON</span>
                </button>
              </div>
              <textarea
                rows={13}
                value={jsonInput}
                onChange={(e) => setJsonInput(e.target.value)}
                placeholder="Paste tank JSON here..."
                className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-[11px] focus:outline-none focus:border-sky-500"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const SliderField: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (val: number) => void;
}> = ({ label, value, min, max, step, onChange }) => (
  <div>
    <div className="flex justify-between text-slate-700 dark:text-slate-300 font-semibold mb-1">
      <span>{label}</span>
      <span className="font-mono text-sky-600 dark:text-sky-300 tabular-nums">{Number(value.toFixed(2))}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-sky-500"
    />
  </div>
);
