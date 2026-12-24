import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import {
  USER_ID_COOKIE_NAME,
  buildUserIdSetCookieHeader,
  generateSecureUserId,
  hashUserIdForOwnership,
  issueUserIdCookie,
  readUserIdCookie,
  verifyOriginForCsrf,
  verifyOwnershipHash,
} from './userId.ts';

function cookiePathMatches(cookieHeader: string, requestPath: string): boolean {
  const pathMatch = cookieHeader.match(/(?:^|;\s*)Path=([^;]+)/i);
  const cookiePath = pathMatch ? pathMatch[1].trim() : '/';
  if (cookiePath === '/') return true;
  return requestPath === cookiePath || requestPath.startsWith(`${cookiePath}/`);
}

test('User ID cookie Path=/ matches both HTTP /api/* and WebSocket /ws endpoints', () => {
  const uid = generateSecureUserId();
  const httpsCookie = buildUserIdSetCookieHeader(uid, true);
  const httpCookie = buildUserIdSetCookieHeader(uid, false);

  assert.equal(cookiePathMatches(httpsCookie, '/api/user-id/init'), true);
  assert.equal(cookiePathMatches(httpsCookie, '/api/ownership/verify'), true);
  assert.equal(cookiePathMatches(httpsCookie, '/ws'), true);

  assert.equal(cookiePathMatches(httpCookie, '/api/user-id/init'), true);
  assert.equal(cookiePathMatches(httpCookie, '/api/ownership/verify'), true);
  assert.equal(cookiePathMatches(httpCookie, '/ws'), true);
});

test('HTTP init + WebSocket room creation + HTTP ownership verification end-to-end', async () => {
  const app = express();
  app.use(express.json());

  const roomOwners = new Map<string, string>();

  app.post('/api/user-id/init', (req, res) => {
    if (!verifyOriginForCsrf(req)) {
      res.status(403).json({ ok: false });
      return;
    }
    let userId = readUserIdCookie(req);
    if (!userId) {
      userId = generateSecureUserId();
      issueUserIdCookie(res, req, userId);
    }
    res.json({ ok: true, hasSession: true });
  });

  app.post('/api/ownership/verify', (req, res) => {
    if (!verifyOriginForCsrf(req)) {
      res.status(403).json({ ok: false, isOwner: false });
      return;
    }
    const roomId = typeof req.body?.roomId === 'string' ? req.body.roomId : '';
    const ownerHash = roomOwners.get(roomId);
    if (!ownerHash) {
      res.status(404).json({ ok: false, isOwner: false });
      return;
    }
    const cookieUid = readUserIdCookie(req);
    res.json({
      ok: true,
      isOwner: Boolean(cookieUid && verifyOwnershipHash(cookieUid, ownerHash)),
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    ws.on('message', (data) => {
      const msg = JSON.parse(data.toString()) as { type: string; roomId?: string };
      if (msg.type === 'create_lobby' && msg.roomId) {
        const uid = readUserIdCookie(req);
        if (!uid) {
          ws.send(JSON.stringify({ type: 'error', message: 'missing_cookie' }));
          return;
        }
        roomOwners.set(msg.roomId, hashUserIdForOwnership(uid));
        ws.send(JSON.stringify({ type: 'created', roomId: msg.roomId }));
      }
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const wsUrl = `ws://127.0.0.1:${addr.port}/ws`;

  try {
    // 1. Creator initializes session cookie via HTTP /api/user-id/init (simulated public HTTPS proxy headers)
    const initRes = await fetch(`${baseUrl}/api/user-id/init`, {
      method: 'POST',
      headers: {
        'X-Forwarded-Proto': 'https',
        'X-Forwarded-For': '203.0.113.10',
        Origin: baseUrl,
      },
    });
    assert.equal(initRes.status, 200);
    const setCookie = initRes.headers.get('set-cookie');
    assert.ok(setCookie, 'Expected Set-Cookie header from /api/user-id/init');
    assert.ok(setCookie.includes(`${USER_ID_COOKIE_NAME}=`));
    assert.ok(setCookie.includes('HttpOnly'));
    assert.ok(setCookie.includes('Path=/'));
    assert.ok(!setCookie.includes('Path=/api'));
    assert.equal(cookiePathMatches(setCookie, '/ws'), true);

    const creatorCookiePair = setCookie.split(';')[0];

    // 2. Creator connects to WebSocket /ws carrying the same cookie and creates a room
    const wsAck = await new Promise<{ type: string; roomId?: string }>((resolve, reject) => {
      const ws = new WebSocket(wsUrl, {
        headers: {
          Cookie: creatorCookiePair,
          'X-Forwarded-Proto': 'https',
          'X-Forwarded-For': '203.0.113.10',
        },
      });
      ws.on('open', () => {
        ws.send(JSON.stringify({ type: 'create_lobby', roomId: 'room_1' }));
      });
      ws.on('message', (raw) => {
        const parsed = JSON.parse(raw.toString()) as { type: string; roomId?: string };
        ws.close();
        resolve(parsed);
      });
      ws.on('error', reject);
    });
    assert.equal(wsAck.type, 'created');
    assert.equal(wsAck.roomId, 'room_1');

    // 3. Creator verifies ownership via HTTP /api/ownership/verify -> true
    const ownerRes = await fetch(`${baseUrl}/api/ownership/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: creatorCookiePair,
        Origin: baseUrl,
      },
      body: JSON.stringify({ roomId: 'room_1' }),
    });
    assert.equal(ownerRes.status, 200);
    const ownerBody = (await ownerRes.json()) as { ok: boolean; isOwner: boolean };
    assert.equal(ownerBody.isOwner, true);

    // 4. Different user (even supplying forged raw userId in body) -> false
    const otherCookiePair = `${USER_ID_COOKIE_NAME}=${generateSecureUserId()}`;
    const otherRes = await fetch(`${baseUrl}/api/ownership/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: otherCookiePair,
        Origin: baseUrl,
      },
      body: JSON.stringify({ roomId: 'room_1', userId: creatorCookiePair.split('=')[1] }),
    });
    assert.equal(otherRes.status, 200);
    const otherBody = (await otherRes.json()) as { ok: boolean; isOwner: boolean };
    assert.equal(otherBody.isOwner, false);

    // 5. Cross-origin CSRF attempt -> 403
    const csrfRes = await fetch(`${baseUrl}/api/ownership/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: creatorCookiePair,
        Origin: 'https://evil.example.com',
      },
      body: JSON.stringify({ roomId: 'room_1' }),
    });
    assert.equal(csrfRes.status, 403);
  } finally {
    wss.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
