# Modding Guide — Httos.io

Httos.io supports both **no-code custom packs/tanks** (in the Garage & Tank Editor) and **source-code modding** via validated TypeScript modules.

## 1. JSON Tanks & Packs (No Code Required)
- Export single tanks as versioned JSON (`format: "httos-io-tank"`, `version: 1`) from the Tank Editor's **Add Objects** tab.
- Export entire packs (`format: "httos-io-pack"`, `version: 2`) from the Pack Manager / Garage.
- Importing a single tank lets you choose **Import as New Tank** (remaps IDs cleanly) or **Replace Current Tank** (never silently overwrites).
- All imported data is validated and sanitized by `validateAndSanitizeTankConfig` in `src/game/tanks.ts`.

## 2. Source-Code Mod Registry
Use `src/game/modRegistry.ts` to register validated mods without rewriting core simulation loops:

```ts
import { registerMod } from './modRegistry.ts';

registerMod({
  id: 'my-arena-mod',
  name: 'My Arena Mod',
  version: '1.0.0',
  author: 'Your Name',
  description: 'Adds a balanced custom support tank.',
  tanks: [
    // Valid TankClassConfig objects (automatically sanitized by validateAndSanitizeTankConfig)
  ],
  modeOverrides: {
    ffa: { xpMultiplier: 2, shapeDensity: 1.3 },
  },
});
```

- Duplicate mod IDs, duplicate tank IDs (within a mod or across mods), collisions with built-in vanilla tank IDs, and invalid `modeOverrides` (`xpMultiplier` clamped to `0.25–10`, `shapeDensity` clamped to `0.25–3`) are rejected automatically.
- Registered tanks and `modeOverrides` are synchronized into `GameEngine` via `syncRegisteredMods()` on construction, pack updates, and `initializeWorld()` without overwriting user Game Pack tanks or compounding across restarts.
- **Multiplayer note**: Source-code mods load at build/startup time, so both client and server forks should import the same mod module for multiplayer parity. Stock-only (`noCheats`) lobbies still block custom/mod tanks unless custom tanks are enabled.

## 3. Common Extension Points
- **New tanks / barrels / abilities**: `src/game/tanks.ts`, `src/types/game.ts`
- **Custom stat definitions & caps**: `src/game/constants.ts` (`ALL_STAT_DEFINITIONS`, `getStatCapForTank`, `getActiveStatDefinitions`), `src/game/progression.ts`
- **Bot names & AI behaviors**: `src/game/ai.ts` (`BOT_NAMES`)
- **Arena modes & rules**: `src/game/engine.ts` (`getTeamZones`, `assignTeam`, `spawnPlayer`)
- **Rendering extras**: `src/game/renderer.ts` (`drawMedicPlusIcon`, `drawTankTextDecorations`)
- **Server rules & env flags**: `server.ts`

## Security Rule for Mods
Never use `eval`, `new Function`, or untrusted dynamic code loading from imported JSON files. Keep mods data-driven or compiled directly into your fork.
