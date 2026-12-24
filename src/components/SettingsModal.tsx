import React, { useState } from 'react';
import { ArrowLeft, Download, Moon, RotateCcw, Sun, Upload } from 'lucide-react';
import {
  DEFAULT_CONTROLS,
  DEFAULT_SAVE_DATA,
  MAP_THEMES,
  SHAPE_PRESET_LABELS,
  createGraphicsPreset,
} from '../game/constants.ts';
import { exportFullBackupJson, importFullBackupJson } from '../storage/saveSystem.ts';
import type { GraphicsSettings, MapTheme, PlayerSaveData, ShapeSpawnPreset, UiTheme } from '../types/game.ts';
import { MobileLayoutEditor } from './MobileLayoutEditor.tsx';

interface SettingsModalProps {
  save: PlayerSaveData;
  onUpdateSave: (updater: (prev: PlayerSaveData) => PlayerSaveData) => void;
  onBack: () => void;
  backLabel?: string;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ save, onUpdateSave, onBack, backLabel = 'Menu' }) => {
  const [tab, setTab] = useState<'graphics' | 'controls' | 'audio' | 'save'>('graphics');
  const [backupText, setBackupText] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const gfx = save.graphics;
  const ctrl = save.controls;

  const toggleGfx = (key: keyof GraphicsSettings) => {
    onUpdateSave((prev) => ({
      ...prev,
      graphics: {
        ...prev.graphics,
        [key]: !prev.graphics[key],
      },
    }));
  };

  const setUiTheme = (uiTheme: UiTheme) => {
    onUpdateSave((prev) => ({
      ...prev,
      ui: {
        ...prev.ui,
        uiTheme,
        mapTheme: uiTheme === 'light' ? 'classic' : 'dark',
      },
    }));
  };

  return (
    <div className="min-h-screen w-full bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="h-9 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-semibold flex items-center gap-1.5 border border-slate-200 dark:border-slate-700"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{backLabel}</span>
          </button>
          <h1 className="font-display text-xl font-bold">Settings</h1>
        </div>
        {msg && <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-300">{msg}</span>}
      </header>

      <div className="flex-1 max-w-4xl w-full mx-auto p-4 sm:p-6 flex flex-col gap-5">
        {/* Theme Selector (Light Mode Default / Dark Mode) */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
          <div>
            <h2 className="font-display font-bold text-sm">Theme</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Changes menu and HUD style. Arena colors stay separate.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setUiTheme('light')}
              className={`h-9 px-3.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-colors ${
                save.ui.uiTheme === 'light'
                  ? 'bg-sky-500 border-sky-500 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>Light Mode</span>
            </button>
            <button
              type="button"
              onClick={() => setUiTheme('dark')}
              className={`h-9 px-3.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-colors ${
                save.ui.uiTheme === 'dark'
                  ? 'bg-sky-500 border-sky-500 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>Dark Mode</span>
            </button>
          </div>
        </section>

        <div className="flex flex-wrap gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-xl border border-slate-200 dark:border-slate-800">
          {(
            [
              ['graphics', 'Graphics Settings'],
              ['controls', 'Controls'],
              ['audio', 'Audio & Gameplay'],
              ['save', 'Save Data'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex-1 min-w-[120px] py-2 px-3 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                tab === id
                  ? 'bg-sky-500 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'graphics' && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col gap-5">
            <div>
              <h2 className="font-display font-bold text-sm mb-2">Quality Preset</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(['low', 'medium', 'high', 'ultra'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() =>
                      onUpdateSave((prev) => ({
                        ...prev,
                        graphics: createGraphicsPreset(preset),
                      }))
                    }
                    className={`h-10 rounded-xl font-bold text-xs uppercase border transition-colors ${
                      gfx.preset === preset
                        ? 'bg-sky-500 border-sky-500 text-white'
                        : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-400'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <div className="flex justify-between font-semibold mb-1">
                  <span>Resolution Scale</span>
                  <span className="font-mono text-sky-600 dark:text-sky-300">
                    {gfx.customResolutionEnabled ? 'Custom Res Active' : `${Math.round(gfx.renderQuality * 100)}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={1.5}
                  step={0.05}
                  disabled={Boolean(gfx.customResolutionEnabled)}
                  value={gfx.renderQuality}
                  onChange={(e) =>
                    onUpdateSave((p) => ({
                      ...p,
                      graphics: { ...p.graphics, renderQuality: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-sky-500 disabled:opacity-40"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">FPS Cap</label>
                <select
                  aria-label="FPS Cap"
                  value={gfx.fpsLimit}
                  onChange={(e) =>
                    onUpdateSave((p) => ({
                      ...p,
                      graphics: { ...p.graphics, fpsLimit: Number(e.target.value) as GraphicsSettings['fpsLimit'] },
                    }))
                  }
                  className="w-full h-9 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
                >
                  <option value={0}>Unlimited</option>
                  <option value={30}>30 FPS</option>
                  <option value={45}>45 FPS</option>
                  <option value={60}>60 FPS</option>
                  <option value={90}>90 FPS</option>
                  <option value={120}>120 FPS</option>
                  <option value={144}>144 FPS</option>
                </select>
              </div>
            </div>

            {/* Custom Resolution Controls */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-3.5 flex flex-col gap-3 text-xs">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">Custom Resolution</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Set exact internal canvas width &amp; height for maximum performance or crispness.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(gfx.customResolutionEnabled)}
                  onChange={() => toggleGfx('customResolutionEnabled')}
                  className="accent-sky-500 w-4 h-4 shrink-0"
                />
              </label>

              {gfx.customResolutionEnabled && (
                <div className="flex flex-col gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex flex-wrap gap-1.5">
                    {([
                      [640, 360],
                      [854, 480],
                      [960, 540],
                      [1280, 720],
                      [1600, 900],
                      [1920, 1080],
                    ] as const).map(([w, h]) => {
                      const active =
                        (gfx.customResolutionWidth ?? 1280) === w &&
                        (gfx.customResolutionHeight ?? 720) === h;
                      return (
                        <button
                          key={`${w}x${h}`}
                          type="button"
                          onClick={() =>
                            onUpdateSave((p) => ({
                              ...p,
                              graphics: {
                                ...p.graphics,
                                customResolutionWidth: w,
                                customResolutionHeight: h,
                              },
                            }))
                          }
                          className={`px-2.5 py-1 rounded-lg font-mono font-bold border ${
                            active
                              ? 'bg-sky-500 text-white border-sky-500'
                              : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 hover:border-sky-400'
                          }`}
                        >
                          {w}×{h}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold mb-1 text-slate-600 dark:text-slate-300">
                        Width (px)
                      </label>
                      <input
                        type="number"
                        min={320}
                        max={3840}
                        step={10}
                        value={gfx.customResolutionWidth ?? 1280}
                        onChange={(e) => {
                          const v = Math.max(320, Math.min(3840, Math.round(Number(e.target.value) || 1280)));
                          onUpdateSave((p) => ({
                            ...p,
                            graphics: { ...p.graphics, customResolutionWidth: v },
                          }));
                        }}
                        className="w-full h-9 px-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1 text-slate-600 dark:text-slate-300">
                        Height (px)
                      </label>
                      <input
                        type="number"
                        min={200}
                        max={2160}
                        step={10}
                        value={gfx.customResolutionHeight ?? 720}
                        onChange={(e) => {
                          const v = Math.max(200, Math.min(2160, Math.round(Number(e.target.value) || 720)));
                          onUpdateSave((p) => ({
                            ...p,
                            graphics: { ...p.graphics, customResolutionHeight: v },
                          }));
                        }}
                        className="w-full h-9 px-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
              {(
                [
                  ['lowDetailMode', 'Low Detail Mode'],
                  ['antiAliasing', 'Anti-Aliasing'],
                  ['shadows', 'Shadows'],
                  ['bulletTrails', 'Bullet Trails'],
                  ['damageEffects', 'Hit Flash'],
                  ['deathAnimations', 'Death Effects'],
                  ['backgroundGrid', 'Background Grid'],
                  ['shapeAnimations', 'Shape Spin'],
                  ['screenShake', 'Screen Shake'],
                  ['glow', 'Glow Effects'],
                  ['transparency', 'Transparency'],
                  ['showFps', 'Show FPS'],
                  ['showPing', 'Show Ping'],
                  ['reduceBackground', 'Simple Background'],
                  ['simplifiedProjectiles', 'Simple Bullets'],
                  ['lowMemoryMode', 'Low Memory Mode'],
                ] as Array<[keyof GraphicsSettings, string]>
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer"
                >
                  <span className="font-medium">{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(gfx[key])}
                    onChange={() => toggleGfx(key)}
                    className="accent-sky-500 w-4 h-4"
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {tab === 'controls' && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col gap-5 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-sm">Controls</h2>
              <button
                type="button"
                onClick={() =>
                  onUpdateSave((p) => ({ ...p, controls: DEFAULT_CONTROLS }))
                }
                className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold flex items-center gap-1 border border-slate-200 dark:border-slate-700"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {(
                [
                  ['moveUp', 'Move Up'],
                  ['moveDown', 'Move Down'],
                  ['moveLeft', 'Move Left'],
                  ['moveRight', 'Move Right'],
                  ['altFire', 'Alt-Fire'],
                  ['autoFireToggle', 'Auto-Fire'],
                  ['minimapToggle', 'Minimap'],
                  ['pauseKey', 'Pause'],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="font-medium">{label}</span>
                  <input
                    type="text"
                    readOnly
                    value={ctrl[key]}
                    onKeyDown={(e) => {
                      e.preventDefault();
                      onUpdateSave((p) => ({
                        ...p,
                        controls: { ...p.controls, [key]: e.code },
                      }));
                    }}
                    className="w-28 h-8 px-2 text-center rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono text-sky-600 dark:text-sky-300 cursor-pointer focus:border-sky-500 focus:outline-none"
                    title="Click and press a key"
                  />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200 dark:border-slate-800">
              <div>
                <div className="flex justify-between font-semibold mb-1">
                  <span>Joystick Size</span>
                  <span className="font-mono text-sky-600 dark:text-sky-300">{ctrl.mobileJoystickSize}px</span>
                </div>
                <input
                  type="range"
                  min={84}
                  max={160}
                  value={ctrl.mobileJoystickSize}
                  onChange={(e) =>
                    onUpdateSave((p) => ({
                      ...p,
                      controls: { ...p.controls, mobileJoystickSize: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-sky-500"
                />
              </div>

              <div>
                <div className="flex justify-between font-semibold mb-1">
                  <span>Touch Sensitivity</span>
                  <span className="font-mono text-sky-600 dark:text-sky-300">{ctrl.mobileTouchSensitivity.toFixed(1)}x</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={2}
                  step={0.1}
                  value={ctrl.mobileTouchSensitivity}
                  onChange={(e) =>
                    onUpdateSave((p) => ({
                      ...p,
                      controls: { ...p.controls, mobileTouchSensitivity: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-sky-500"
                />
              </div>

              <label className="sm:col-span-2 flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ctrl.forceMobileControls}
                  onChange={(e) =>
                    onUpdateSave((p) => ({
                      ...p,
                      controls: { ...p.controls, forceMobileControls: e.target.checked },
                    }))
                  }
                  className="accent-sky-500 w-4 h-4"
                />
                <span className="font-semibold">Show Touch Controls on Desktop</span>
              </label>
            </div>

            <MobileLayoutEditor
              controls={ctrl}
              onChange={(patch) =>
                onUpdateSave((p) => ({
                  ...p,
                  controls: { ...p.controls, ...patch },
                }))
              }
            />
          </div>
        )}

        {tab === 'audio' && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col gap-5 text-xs">
            <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
              <span className="font-bold text-sm">Audio Enabled</span>
              <input
                type="checkbox"
                checked={save.audio.masterEnabled}
                onChange={(e) =>
                  onUpdateSave((p) => ({
                    ...p,
                    audio: { ...p.audio, masterEnabled: e.target.checked },
                  }))
                }
                className="accent-sky-500 w-5 h-5"
              />
            </label>

            <div>
              <div className="flex justify-between font-semibold mb-1">
                <span>Music</span>
                <span className="font-mono text-sky-600 dark:text-sky-300">{Math.round(save.audio.musicVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={save.audio.musicVolume}
                onChange={(e) =>
                  onUpdateSave((p) => ({
                    ...p,
                    audio: { ...p.audio, musicVolume: Number(e.target.value) },
                  }))
                }
                className="w-full accent-sky-500"
              />
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
              <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                <div>
                  <div className="font-bold text-sm">Show Teammate Names</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Display teammate names centered below their tanks in team modes.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={save.ui.showTeammateNames !== false}
                  onChange={(e) =>
                    onUpdateSave((p) => ({
                      ...p,
                      ui: { ...p.ui, showTeammateNames: e.target.checked },
                    }))
                  }
                  className="w-5 h-5 accent-sky-500 shrink-0"
                />
              </label>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
              <label className="block font-bold text-sm mb-2">Arena Map Style</label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {(Object.keys(MAP_THEMES) as MapTheme[]).map((tid) => (
                  <button
                    key={tid}
                    type="button"
                    onClick={() =>
                      onUpdateSave((p) => ({ ...p, ui: { ...p.ui, mapTheme: tid } }))
                    }
                    className={`py-2 px-3 rounded-xl border font-semibold ${
                      save.ui.mapTheme === tid
                        ? 'bg-sky-500 border-sky-500 text-white'
                        : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {MAP_THEMES[tid].name}
                  </button>
                ))}
              </div>
            </div>

            {/* Shape Spawning Settings */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-3">
              <div>
                <label className="block font-bold text-sm mb-2">Shape Spawn Preset</label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {(Object.keys(SHAPE_PRESET_LABELS) as ShapeSpawnPreset[]).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        onUpdateSave((p) => ({ ...p, ui: { ...p.ui, shapePreset: preset } }))
                      }
                      className={`py-2 px-2.5 rounded-xl border font-semibold ${
                        save.ui.shapePreset === preset
                          ? 'bg-sky-500 border-sky-500 text-white'
                          : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      {SHAPE_PRESET_LABELS[preset]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex justify-between font-semibold mb-1">
                  <span>Rare Shape Rate</span>
                  <span className="font-mono text-sky-600 dark:text-sky-300">{save.ui.rareShapeMultiplier.toFixed(1)}x</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={4}
                  step={0.5}
                  value={save.ui.rareShapeMultiplier}
                  onChange={(e) =>
                    onUpdateSave((p) => ({
                      ...p,
                      ui: { ...p.ui, rareShapeMultiplier: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-sky-500"
                />
              </div>
            </div>
          </div>
        )}

        {tab === 'save' && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col gap-4 text-xs">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const json = exportFullBackupJson(save);
                  setBackupText(json);
                  setMsg('Backup exported.');
                }}
                className="h-9 px-4 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold flex items-center gap-1.5 border border-slate-200 dark:border-slate-700"
              >
                <Download className="w-4 h-4 text-sky-500" />
                <span>Export</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const res = importFullBackupJson(backupText);
                  if (res.ok && res.data) {
                    onUpdateSave(() => res.data!);
                    setMsg('Save restored.');
                  } else {
                    setMsg(res.error || 'Import failed.');
                  }
                }}
                className="h-9 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 text-white font-bold flex items-center gap-1.5"
              >
                <Upload className="w-4 h-4" />
                <span>Import</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onUpdateSave(() => structuredClone(DEFAULT_SAVE_DATA));
                  setMsg('Reset to defaults.');
                }}
                className="h-9 px-4 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-600 dark:text-rose-200 font-semibold ml-auto"
              >
                Reset Data
              </button>
            </div>

            <textarea
              rows={11}
              value={backupText}
              onChange={(e) => setBackupText(e.target.value)}
              placeholder="Backup JSON..."
              className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-[11px]"
            />
          </div>
        )}
      </div>
    </div>
  );
};
