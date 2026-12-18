import React, { useEffect, useRef } from 'react';
import {
  Compass,
  Crosshair,
  Gamepad2,
  Globe,
  Info,
  Moon,
  Play,
  Settings,
  Shield,
  Sliders,
  Sun,
  Wrench,
} from 'lucide-react';
import { GAME_VERSION, TEAM_COLORS } from '../game/constants.ts';
import { GameEngine } from '../game/engine.ts';
import { drawTankPreview, renderGameWorld } from '../game/renderer.ts';
import { getTankClass } from '../game/tanks.ts';
import type { GameMode, PlayerSaveData } from '../types/game.ts';

interface MainMenuProps {
  save: PlayerSaveData;
  onUpdateSave: (updater: (prev: PlayerSaveData) => PlayerSaveData) => void;
  onPlayOffline: (mode: GameMode) => void;
  onOpenOnline: () => void;
  onOpenEditor: () => void;
  onOpenGarage: () => void;
  onOpenSettings: () => void;
  onOpenAbout: () => void;
}

const MODE_OPTIONS: Array<{ id: GameMode; label: string; desc: string }> = [
  { id: 'ffa', label: 'Free For All', desc: 'Every tank for itself' },
  { id: 'two_teams', label: '2 Teams', desc: 'Red vs Blue' },
  { id: 'four_teams', label: '4 Teams', desc: '4 team arena' },
  { id: 'sandbox', label: 'Sandbox', desc: 'Test shapes, bots & tanks' },
];

export const MainMenu: React.FC<MainMenuProps> = ({
  save,
  onUpdateSave,
  onPlayOffline,
  onOpenOnline,
  onOpenEditor,
  onOpenGarage,
  onOpenSettings,
  onOpenAbout,
}) => {
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const selectedTank = getTankClass(save.selectedTankId, save.customTanks);
  const colorMeta = TEAM_COLORS[save.selectedColor];
  const isDark = save.ui.uiTheme === 'dark';
  const effectiveMapTheme =
    !isDark && (save.ui.mapTheme === 'dark' || save.ui.mapTheme === 'minimal')
      ? 'classic'
      : save.ui.mapTheme;

  // Live animated background arena tour
  useEffect(() => {
    const canvas = bgCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const engine = new GameEngine(
      {
        mode: 'ffa',
        width: 1800,
        height: 1200,
        xpMultiplier: 1,
        shapeDensity: 0.9,
        shapePreset: save.ui.shapePreset,
        rareShapeMultiplier: save.ui.rareShapeMultiplier,
        botCount: 7,
        botDifficulty: 'normal',
        bossEnabled: false,
        friendlyFire: false,
        allowCustomTanks: false,
        teamColors: ['blue', 'red', 'green', 'purple', 'cyan', 'orange'],
        obstaclesEnabled: false,
        mapTheme: effectiveMapTheme,
        levelCap: 45,
      },
      {},
      false,
    );
    engine.initializeWorld(true);

    let rafId = 0;
    let last = performance.now();
    let lastDraw = 0;

    const handleResize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
    };
    handleResize();
    window.addEventListener('resize', handleResize);

    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      if (now - lastDraw < 33) return;
      lastDraw = now;

      const dt = Math.min((now - last) / 1000, 0.08);
      last = now;
      engine.update(dt);

      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      ctx.save();
      ctx.scale(dpr, dpr);
      const camX = 900 + Math.sin(engine.simTime * 0.12) * 260;
      const camY = 600 + Math.cos(engine.simTime * 0.09) * 180;
      renderGameWorld(ctx, window.innerWidth, window.innerHeight, {
        width: engine.config.width,
        height: engine.config.height,
        tanks: engine.tanks,
        shapes: engine.shapes,
        bosses: engine.bosses,
        obstacles: engine.obstacles,
        projectiles: engine.projectiles,
        particles: engine.particles,
        customTanks: [],
        mapTheme: effectiveMapTheme,
        graphics: { ...save.graphics, screenShake: false, shadows: false, glow: false },
        colorblindPattern: save.ui.colorblindPattern,
        shakeTrauma: 0,
        camera: { x: camX, y: camY, zoom: 0.9 },
        simTime: engine.simTime,
        interpAlpha: engine.interpAlpha,
      });
      ctx.restore();
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
    };
  }, [save.graphics, save.ui.colorblindPattern, effectiveMapTheme, save.ui.shapePreset, save.ui.rareShapeMultiplier]);

  // Live selected tank preview
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawTankPreview(ctx, canvas.width, canvas.height, selectedTank, save.selectedColor, -Math.PI / 7);
  }, [selectedTank, save.selectedColor]);

  // Enter / Space starts game unless typing in input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onPlayOffline(save.selectedMode);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onPlayOffline, save.selectedMode]);

  return (
    <div className="relative min-h-screen w-full overflow-y-auto overflow-x-hidden bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-4 sm:p-8">
      <canvas
        ref={bgCanvasRef}
        className="fixed inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      />
      <div
        className="fixed inset-0 pointer-events-none bg-gradient-to-b from-slate-100/55 via-slate-100/45 to-slate-200/72 dark:from-slate-950/72 dark:via-slate-950/65 dark:to-slate-950/90"
        aria-hidden="true"
      />

      {/* Quick Theme Switch */}
      <button
        type="button"
        onClick={() =>
          onUpdateSave((prev) => {
            const nextTheme = isDark ? 'light' : 'dark';
            return {
              ...prev,
              ui: {
                ...prev.ui,
                uiTheme: nextTheme,
                mapTheme: nextTheme === 'light' ? 'classic' : 'dark',
              },
            };
          })
        }
        aria-label="Toggle Light/Dark Mode"
        className="fixed top-4 right-4 z-20 h-9 px-3 rounded-xl bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 shadow-sm hover:bg-white dark:hover:bg-slate-800"
      >
        {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-slate-700" />}
        <span>{isDark ? 'Light Mode' : 'Dark Mode'}</span>
      </button>

      <main className="relative z-10 w-full max-w-4xl flex flex-col items-center gap-6">
        {/* Title Lockup */}
        <header className="flex flex-col items-center text-center gap-2">
          <div className="flex items-center gap-3">
            <svg width="52" height="52" viewBox="0 0 64 64" fill="none" aria-hidden="true">
              <rect x="30" y="22" width="28" height="20" rx="3" fill="#94a3b8" stroke="#334155" strokeWidth="3" />
              <circle cx="28" cy="32" r="18" fill={colorMeta.fill} stroke={colorMeta.stroke} strokeWidth="3.5" />
              <circle cx="28" cy="32" r="6" fill="rgba(255,255,255,0.28)" />
            </svg>
            <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Httos<span className="text-sky-500">.io</span>
            </h1>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-center gap-2">
            <span>Tank: {selectedTank.name}</span>
            <span aria-hidden="true">·</span>
            <span>Color: {colorMeta.name}</span>
            <span aria-hidden="true">·</span>
            <span>{MODE_OPTIONS.find((m) => m.id === save.selectedMode)?.label ?? 'Free For All'}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-slate-500 dark:text-slate-400">v{GAME_VERSION}</span>
          </p>
        </header>

        {/* Central Launch Panel */}
        <section className="w-full grid grid-cols-1 lg:grid-cols-12 gap-5 bg-white/95 dark:bg-slate-900/92 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-7 shadow-xl backdrop-blur-sm">
          {/* Left Column: Name + Mode + Play */}
          <div className="lg:col-span-7 flex flex-col gap-5">
            <div>
              <label htmlFor="player-name-input" className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                Name:
              </label>
              <input
                id="player-name-input"
                type="text"
                maxLength={20}
                value={save.playerName}
                onChange={(e) =>
                  onUpdateSave((prev) => ({
                    ...prev,
                    playerName: e.target.value,
                  }))
                }
                placeholder="Enter your name"
                className="w-full h-11 px-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white placeholder-slate-400 font-medium focus:outline-none focus:border-sky-500 transition-colors"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
                Game Mode:
              </span>
              <div className="grid grid-cols-2 gap-2">
                {MODE_OPTIONS.map((mode) => {
                  const active = save.selectedMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() =>
                        onUpdateSave((prev) => ({ ...prev, selectedMode: mode.id }))
                      }
                      className={`text-left px-3.5 py-2.5 rounded-xl border transition-colors ${
                        active
                          ? 'bg-sky-500/12 border-sky-500 text-slate-900 dark:text-white'
                          : 'bg-slate-50 dark:bg-slate-950/70 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="text-sm font-semibold whitespace-nowrap">{mode.label}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{mode.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                data-start="true"
                onClick={() => onPlayOffline(save.selectedMode)}
                className="h-12 px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-display font-bold text-base flex items-center justify-center gap-2 shadow-md transition-colors whitespace-nowrap"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>Play</span>
              </button>

              <button
                type="button"
                onClick={onOpenOnline}
                className="h-12 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white font-display font-bold text-base flex items-center justify-center gap-2 shadow-md transition-colors whitespace-nowrap"
              >
                <Globe className="w-5 h-5" />
                <span>Online</span>
              </button>
            </div>
          </div>

          {/* Right Column: Selected Tank + Navigation */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-4 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 pt-5 lg:pt-0 lg:pl-6">
            <div className="flex items-center gap-4 bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
              <canvas
                ref={previewCanvasRef}
                width={84}
                height={84}
                className="w-20 h-20 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Select Tank</div>
                <div className="text-lg font-display font-bold text-slate-900 dark:text-white truncate">{selectedTank.name}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {selectedTank.isCustom ? 'Custom Tank' : `Tier ${selectedTank.tier} · Level ${selectedTank.unlockLevel}`}
                </div>
                <div className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                  Best Score: <span className="font-mono font-bold text-sky-600 dark:text-sky-400">{save.stats.highScore.toLocaleString()}</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onPlayOffline(save.selectedMode)}
                className="h-10 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap border border-slate-200 dark:border-slate-700"
              >
                <Gamepad2 className="w-4 h-4 text-sky-500" />
                <span>Offline</span>
              </button>

              <button
                type="button"
                onClick={onOpenOnline}
                className="h-10 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap border border-slate-200 dark:border-slate-700"
              >
                <Compass className="w-4 h-4 text-emerald-500" />
                <span>Servers</span>
              </button>

              <button
                type="button"
                onClick={onOpenEditor}
                className="h-10 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap border border-slate-200 dark:border-slate-700"
              >
                <Wrench className="w-4 h-4 text-amber-500" />
                <span>Tank Editor</span>
              </button>

              <button
                type="button"
                onClick={onOpenGarage}
                className="h-10 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap border border-slate-200 dark:border-slate-700"
              >
                <Shield className="w-4 h-4 text-purple-500" />
                <span>Garage</span>
              </button>

              <button
                type="button"
                onClick={onOpenSettings}
                className="h-10 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap border border-slate-200 dark:border-slate-700"
              >
                <Settings className="w-4 h-4 text-slate-500 dark:text-slate-300" />
                <span>Settings</span>
              </button>

              <button
                type="button"
                onClick={onOpenAbout}
                className="h-10 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap border border-slate-200 dark:border-slate-700"
              >
                <Info className="w-4 h-4 text-slate-500 dark:text-slate-300" />
                <span>About</span>
              </button>
            </div>
          </div>
        </section>

        {/* Bottom Control Hint */}
        <footer className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Crosshair className="w-3.5 h-3.5" />
            WASD / Arrows: Move · Mouse: Aim · Click: Fire · E: Auto-Fire · 1–8: Upgrades · U: Tree
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5" />
            Mobile Touch Supported
          </span>
        </footer>
      </main>
    </div>
  );
};
