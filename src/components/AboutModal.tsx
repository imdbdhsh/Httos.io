import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { GAME_VERSION } from '../game/constants.ts';

interface AboutModalProps {
  onBack: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({ onBack }) => {
  return (
    <div className="min-h-screen w-full bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="flex items-center justify-between px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="h-9 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-semibold flex items-center gap-1.5 border border-slate-200 dark:border-slate-700"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Menu</span>
          </button>
          <h1 className="font-display text-xl font-bold">About</h1>
        </div>
        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">V{GAME_VERSION}</span>
      </header>

      <div className="flex-1 max-w-4xl w-full mx-auto p-4 sm:p-6 flex flex-col gap-5 text-sm text-slate-700 dark:text-slate-300">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col gap-2">
          <h2 className="font-display font-bold text-lg text-slate-900 dark:text-white">Httos.io</h2>
          <p className="leading-relaxed">
            Httos.io is a 2D arena tank shooter with 30 evolving tank classes, a custom Tank Editor, 15 arena shapes, 6 bosses, smart AI bots, Sandbox mode, mobile touch controls, and online multiplayer.
          </p>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col gap-3">
          <h2 className="font-display font-bold text-base text-slate-900 dark:text-white">Controls</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="font-bold text-sky-600 dark:text-sky-300 mb-1.5">PC</div>
              <ul className="space-y-1">
                <li>WASD / Arrow Keys: Move</li>
                <li>Mouse: Aim</li>
                <li>Left Click: Shoot / Guide drones</li>
                <li>Space / Right Click: Repel drones</li>
                <li>E: Auto-Fire · U: Upgrade Tree · M: Minimap</li>
                <li>1–8: Stat Upgrades · Tab: Leaderboard · Esc: Pause</li>
              </ul>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="font-bold text-emerald-600 dark:text-emerald-300 mb-1.5">Mobile</div>
              <ul className="space-y-1">
                <li>Left Stick: Move</li>
                <li>Right Stick: Aim and shoot</li>
                <li>AUTO: Keep firing</li>
                <li>ALT: Repel drones</li>
                <li>Tap top stat buttons or upgrade tree cards</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col gap-2">
          <h2 className="font-display font-bold text-base text-slate-900 dark:text-white">Tank Editor</h2>
          <p className="text-xs leading-relaxed">
            Build your own tank with up to 24 barrels, custom sizes, projectile types, and stats. Test your tank immediately or export and share it as JSON.
          </p>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col gap-2">
          <h2 className="font-display font-bold text-base text-slate-900 dark:text-white">Online Multiplayer</h2>
          <p className="text-xs leading-relaxed">
            Join an active server or create your own lobby in the Server Browser with custom map size, bot count, and team rules.
          </p>
        </section>
      </div>
    </div>
  );
};
