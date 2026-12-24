# Note! the Following is AI Generated, i am Sorry. Httos.io

A geometric multiplayer 2D tank arena built with React, TypeScript, Vite, Express, WebSockets (`ws`), and HTML5 Canvas.

## Features
- **Delta Time fixed-timestep engine** (`src/game/engine.ts`) for FPS-independent movement, rotation, shooting, cooldowns, collisions, and AI.
- **Multiple game modes**: Free For All, 2 Teams, 4 Teams (with protected Team Zones and persistent Team Kills tracking), Sandbox, and Test Arena.
- **Custom Tanks & Multi-Pack Multiplayer**: Use custom tanks and packs in Sandbox AND any non-`No Cheats` Custom Lobby (FFA, 2 Teams, 4 Teams, Local Hosted) with server-authoritative validation, pack sync, missing-pack notices, automatic `CUSTOM` server badge, and auto-expanded level limits.
- **Advanced Tank Editor** (`src/components/TankEditor.tsx`): Layers manager, left-side **Add Objects** library (barrels, visual shapes, text/character decorations), Undo/Redo, Healer `+` center icon toggle, versioned single-tank JSON import/export (`New` vs `Replace` choice), and **Upgrades & Caps** (add/remove stats including Bullet Healing Power and adjust caps 1–15).
- **Multiplayer Chat & Feedback**: Lobby chat in all online lobbies and Sandbox mode with timestamps, safe text rendering, rate limiting, room isolation, and `All`/`Team` channels in team modes. Bot vs Real Player vs Boss death notifications and optional teammate names below tanks.
- **30 realistic unique bot names** (no duplicates per lobby, never impersonating connected players) and 1.4x slower bot XP gain.
- **Desktop & mobile support**: Dual touch joysticks, Light/Dark themes, FPS cap, Low Detail mode, and custom resolution scaling.

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. The dev command starts Express + WebSocket (`/ws`) with Vite middleware on port 3000.

## Useful Commands
- `npm run dev` — Run full-stack server + Vite dev client (`tsx server.ts`)
- `npm run build` — Build production client bundle to `dist/`
- `npm run start` — Start production server (`NODE_ENV=production node server.ts` or `npx tsx server.ts`)
- `npm run lint` — TypeScript type check (`tsc --noEmit`)
- `npx --yes tsx --test src/game/core.test.ts src/game/engine.test.ts src/game/packs.test.ts` — Run automated gameplay & pack tests

## Documentation
- [Local Hosting & Server Setup](./SERVER_SETUP.md)
- [Deploying to a Website](./DEPLOYMENT.md)
- [Source-Code Modding Guide](./MODDING.md)
- [Contributing](./CONTRIBUTING.md)
