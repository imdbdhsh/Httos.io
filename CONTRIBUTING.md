# Contributing to Httos.io

## Development Workflow
1. Install dependencies: `npm install`
2. Run locally: `npm run dev` (serves UI, REST API, and WebSockets on port `3000`)
3. Run checks before opening a PR:
   ```bash
   npm run lint
   npm run build
   npx --yes tsx --test src/game/core.test.ts src/game/engine.test.ts src/game/packs.test.ts
   ```

## Code Organization
- `server.ts` — Express server, REST endpoints (`/api/health`, `/api/host-info`, `/api/servers`), authoritative WebSocket rooms (`/ws`), chat filtering, pack sync, and env config.
- `src/game/engine.ts` — Pure fixed-timestep simulation (`GameEngine`), team zones, combat, AI spawning, persistent team kills, and snapshot serialization.
- `src/game/tanks.ts` — Built-in tank tree and `validateAndSanitizeTankConfig`.
- `src/game/packs.ts` — Custom pack management, JSON import/export, ID remapping, and level-cap auto-expansion.
- `src/game/progression.ts` — XP curves, carryover XP, stat upgrades respecting `enabledUpgrades` & custom caps.
- `src/game/constants.ts` — Shared defaults, stat definitions, and `getActiveStatDefinitions` / `getStatCapForTank`.
- `src/game/renderer.ts` — Canvas 2D rendering, Medic `+` icon, text decorations, and teammate nameplates.
- `src/game/modRegistry.ts` — Safe extension point for source-code mods.
- `src/components/` — React UI (`GameView`, `TankEditor`, `ServerBrowser`, `SettingsModal`, `Garage`, etc.).

## Guidelines
- Keep all physics and timers delta-time driven (`dt`).
- Never trust client-supplied stats, levels, or raw unvalidated tank JSON on the server.
- Never render user-supplied text (chat, names, tank names) as HTML.
- Keep both Light Mode and Dark Mode readable and touch controls usable on mobile.
