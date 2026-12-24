# Local Hosting & Server Setup — Httos.io

Httos.io runs an Express HTTP server plus a WebSocket server (`/ws`) on the same port.

## 1. Install & Run Locally
```bash
npm install
cp .env.example .env
npm run dev
```
The server listens on `http://0.0.0.0:3000` by default (configurable via `PORT` and `HOST`).

## 2. Environment Variables (`.env`)
| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP & WebSocket port |
| `HOST` | `0.0.0.0` | Network interface to bind |
| `PUBLIC_URL` | *(empty)* | Optional public URL reported by `/api/host-info` |
| `WS_URL` | *(empty)* | Optional WebSocket URL reported by `/api/host-info` |
| `NODE_ENV` | `development` | `production` serves prebuilt `dist/` |
| `MAX_PLAYERS` | `24` | Max allowed players per custom lobby (2–64) |
| `DEFAULT_GAME_MODE` | `ffa` | Fallback game mode (`ffa`, `two_teams`, `four_teams`, `sandbox`) |
| `DEFAULT_LEVEL_LIMIT` | `45` | Default player level cap (15–1000) |
| `ENABLE_CUSTOM_TANKS` | `true` | Allow custom tanks/packs in non-NoCheats lobbies |
| `ENABLE_BOTS` | `true` | Enable AI bots in arenas |
| `NO_CHEATS` | `false` | Force all lobbies into stock-only No Cheats mode |
| `USER_ID_SIGNING_SECRET` | *(auto-generated)* | Secret key (16+ chars) for server-side HMAC-SHA256 ownership hashes |
| `DISABLE_LOCAL_USER_ID_CHECK` | `false` | Explicitly disable User ID ownership checks when running locally |

## 3. LAN Play on Your Local Network
1. Start the server on your host machine (`npm run dev` or `NODE_ENV=production npm start`).
2. Check your LAN IP in the terminal or visit `http://localhost:3000/api/host-info`.
3. Friends on the same Wi-Fi/LAN can open `http://<YOUR_LAN_IP>:3000` (or enter `<YOUR_LAN_IP>:3000` in the Server Browser custom server box).
4. Allow TCP port `3000` (or your chosen `PORT`) in your OS firewall if connections time out.

## 4. User ID & Local Mode
- In **Website Mode** (public/HTTPS deployments), the backend assigns a cryptographically random 40-character alphanumeric User ID inside an `HttpOnly` cookie with `Path=/` (`SameSite=None; Secure; Partitioned` over HTTPS, `SameSite=Lax` over HTTP) so the same identity is sent to both `/api/*` HTTP requests and `/ws` WebSocket connections. The raw ID is never exposed to client JavaScript, `localStorage`, URLs, logs, or exported Game Packs.
- Ownership checks run server-side using HMAC-SHA256 digests (`USER_ID_SIGNING_SECRET`).
- In **Local Mode** (plain HTTP `localhost` / loopback), User ID ownership checks are automatically disabled and standalone local identity storage uses `.httos_local/user_id` (gitignored). You can also force this explicitly with `DISABLE_LOCAL_USER_ID_CHECK=true`.

## 5. Health & Diagnostics
- `GET /api/health` — Returns `{ ok: true, rooms, clients }`
- `GET /api/host-info` — Returns safe host configuration and detected LAN IPv4 addresses (no secrets)
- `GET /api/servers` — Returns public rooms including authoritative `CUSTOM` / `NO CHEATS` flags and Game Pack metadata
- `GET /api/user-id/status` — Returns safe session flags (`enabled`, `localMode`, `overrideActive`, `hasSession`) without exposing any ID

## 6. Graceful Shutdown
Send `SIGINT` (`Ctrl+C`) or `SIGTERM` to close active WebSocket clients cleanly and exit.

## 7. Optional: Docker
```bash
docker compose up --build
```
Docker is optional; running directly with Node.js works identically.
