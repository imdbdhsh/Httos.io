# Deployment Guide — Httos.io

Httos.io is a stateful full-stack app (Express + WebSockets). Deploy it to any host that supports long-running Node.js processes and WebSocket upgrades (e.g., Railway, Render, Fly.io, DigitalOcean, a VPS, or Docker).

> Note: Pure static hosts (GitHub Pages, basic Netlify/Vercel static output) cannot host the live WebSocket multiplayer server alone. You can still serve the frontend statically only if you point clients at a separate running `server.ts` backend.

## 1. Build for Production
```bash
npm install
npm run build
```

## 2. Run in Production
Use the package start script (which runs `tsx server.ts`):
```bash
NODE_ENV=production PORT=3000 HOST=0.0.0.0 npm start
```
Set `NODE_ENV=production` so `server.ts` serves the built `dist/` SPA instead of starting Vite dev middleware.

## 3. Reverse Proxy & HTTPS / WSS
The browser client (`src/network/multiplayerClient.ts`) automatically selects `wss://` on `https://` pages and `ws://` on `http://` pages.

Example Nginx snippet for HTTPS + WebSocket upgrades:
```nginx
location / {
  proxy_pass http://127.0.0.1:3000;
  proxy_http_version 1.1;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
}

location /ws {
  proxy_pass http://127.0.0.1:3000/ws;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
}
```

## 4. Environment Variables Checklist
Set these in your host dashboard (see `.env.example`):
- `NODE_ENV=production`
- `PORT=3000` (or the port assigned by your host)
- `HOST=0.0.0.0`
- `PUBLIC_URL=https://your-domain.example`
- `WS_URL=wss://your-domain.example/ws`
- `NO_CHEATS=false` (set `true` if you want a strict stock-only server)
- `ENABLE_CUSTOM_TANKS=true`
- `ENABLE_BOTS=true`

## 5. Health Check
Configure your hosting platform's health check to poll:
```
GET /api/health
```
Expect HTTP `200` with `{"ok":true,...}`.

## 6. Optional Container Deployment
A `Dockerfile` and `docker-compose.yml` are included in the repository root.
