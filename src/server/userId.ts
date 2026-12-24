import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { IncomingMessage } from 'http';
import type { Request, Response } from 'express';

export const USER_ID_COOKIE_NAME = 'httos_uid';
export const USER_ID_LENGTH = 40;
export const USER_ID_MAX_AGE_SEC = 60 * 60 * 24 * 365; // 1 year

const ALPHANUMERIC_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const ALPHANUMERIC_LEN = ALPHANUMERIC_CHARS.length; // 62
const REJECTION_LIMIT = Math.floor(256 / ALPHANUMERIC_LEN) * ALPHANUMERIC_LEN; // 248

const USER_ID_REGEX = /^[A-Za-z0-9]{40}$/;

// Ephemeral fallback secret generated once per server process when USER_ID_SIGNING_SECRET is unset.
const PROCESS_SIGNING_SECRET = crypto.randomBytes(32);

function getSigningSecret(): Buffer {
  const configured = (process.env.USER_ID_SIGNING_SECRET || '').trim();
  if (configured.length >= 16) {
    return Buffer.from(configured, 'utf8');
  }
  return PROCESS_SIGNING_SECRET;
}

/**
 * Generates a cryptographically secure 40-character alphanumeric ID
 * with rejection sampling (no modulo bias, no timestamps, no user/device info).
 */
export function generateSecureUserId(): string {
  const out: string[] = [];
  while (out.length < USER_ID_LENGTH) {
    const bytes = crypto.randomBytes(64);
    for (let i = 0; i < bytes.length && out.length < USER_ID_LENGTH; i++) {
      const b = bytes[i];
      if (b < REJECTION_LIMIT) {
        out.push(ALPHANUMERIC_CHARS[b % ALPHANUMERIC_LEN]);
      }
    }
  }
  return out.join('');
}

export function isValidUserId(candidate: unknown): candidate is string {
  return typeof candidate === 'string' && USER_ID_REGEX.test(candidate);
}

/**
 * Server-side HMAC-SHA256 digest used for room ownership verification.
 * Raw User IDs are never stored in public room listings or emitted to clients.
 */
export function hashUserIdForOwnership(userId: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(userId, 'utf8')
    .digest('hex');
}

export function verifyOwnershipHash(
  userId: string | null | undefined,
  expectedHash: string | null | undefined,
): boolean {
  if (!isValidUserId(userId) || typeof expectedHash !== 'string' || !expectedHash) {
    return false;
  }
  const actualHash = hashUserIdForOwnership(userId);
  const a = Buffer.from(actualHash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

export function isLocalUserIdCheckDisabled(): boolean {
  const raw = (process.env.DISABLE_LOCAL_USER_ID_CHECK || '').trim().toLowerCase();
  return raw === 'true' || raw === '1' || raw === 'yes';
}

function normalizeHostName(rawHost: string | undefined): string {
  if (!rawHost) return '';
  const trimmed = rawHost.trim().toLowerCase();
  if (!trimmed) return '';
  // Strip IPv6 brackets or port suffix
  if (trimmed.startsWith('[')) {
    const end = trimmed.indexOf(']');
    return end === -1 ? trimmed : trimmed.slice(1, end);
  }
  return trimmed.split(':')[0] || '';
}

export function isLoopbackAddress(addr: string | undefined): boolean {
  if (!addr) return false;
  const clean = addr.trim().toLowerCase();
  return (
    clean === '127.0.0.1' ||
    clean === '::1' ||
    clean === '::ffff:127.0.0.1' ||
    clean === 'localhost'
  );
}

export function isPrivateLanAddress(addr: string | undefined): boolean {
  if (!addr) return false;
  const clean = addr.trim().toLowerCase().replace(/^::ffff:/, '');
  if (clean.startsWith('10.')) return true;
  if (clean.startsWith('192.168.')) return true;
  if (/^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(clean)) return true;
  return false;
}

/**
 * Automatically detects local/non-website execution (localhost/LAN HTTP or explicit env override).
 */
export function isLocalModeRequest(req: IncomingMessage | Request): boolean {
  if (isLocalUserIdCheckDisabled()) return true;
  const fwdFor = req.headers['x-forwarded-for'];
  if (fwdFor) {
    // Proxied request from a public/HTTPS gateway is treated as website mode
    const firstIp = (Array.isArray(fwdFor) ? fwdFor[0] : fwdFor).split(',')[0]?.trim();
    if (!isLoopbackAddress(firstIp) && !isPrivateLanAddress(firstIp)) {
      return false;
    }
  }
  const protoHeader = req.headers['x-forwarded-proto'];
  const proto = Array.isArray(protoHeader) ? protoHeader[0] : protoHeader;
  if (proto === 'https') return false;

  const hostHeader = req.headers['x-forwarded-host'] || req.headers.host;
  const hostName = normalizeHostName(Array.isArray(hostHeader) ? hostHeader[0] : hostHeader);
  const remoteAddr = req.socket?.remoteAddress;

  const isLocalHost = hostName === 'localhost' || hostName === '127.0.0.1' || hostName === '::1' || hostName === '0.0.0.0';
  if (isLocalHost && (isLoopbackAddress(remoteAddr) || isPrivateLanAddress(remoteAddr) || !remoteAddr)) {
    return true;
  }
  return false;
}

export function isSecureRequest(req: Request | IncomingMessage): boolean {
  if ('secure' in req && typeof req.secure === 'boolean' && req.secure) return true;
  const fwdProto = req.headers['x-forwarded-proto'];
  const firstProto = (Array.isArray(fwdProto) ? fwdProto[0] : fwdProto)?.split(',')[0]?.trim().toLowerCase();
  return firstProto === 'https';
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(value);
    } catch {
      result[key] = value;
    }
  }
  return result;
}

export function readUserIdCookie(req: Request | IncomingMessage): string | null {
  const cookies = parseCookieHeader(req.headers.cookie);
  const candidate = cookies[USER_ID_COOKIE_NAME];
  return isValidUserId(candidate) ? candidate : null;
}

export function buildUserIdSetCookieHeader(userId: string, secure: boolean): string {
  const parts = [
    `${USER_ID_COOKIE_NAME}=${encodeURIComponent(userId)}`,
    'Path=/api',
    `Max-Age=${USER_ID_MAX_AGE_SEC}`,
    'HttpOnly',
  ];
  if (secure) {
    // SameSite=None; Secure; Partitioned supports embedded HTTPS iframes and modern browsers
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function issueUserIdCookie(res: Response, req: Request, userId: string): void {
  if (!isValidUserId(userId)) {
    throw new Error('Refusing to issue invalid User ID cookie.');
  }
  const cookieHeader = buildUserIdSetCookieHeader(userId, isSecureRequest(req));
  res.setHeader('Set-Cookie', cookieHeader);
}

/**
 * Checks Origin vs Host/X-Forwarded-Host (or explicit X-Requested-With header)
 * to guard mutating /api/* routes against cross-site request forgery.
 */
export function verifyOriginForCsrf(req: Request): boolean {
  const origin = req.headers.origin;
  const hostHeader = req.headers['x-forwarded-host'] || req.headers.host;
  const rawHost = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader;
  const targetHost = rawHost?.trim().toLowerCase();

  if (typeof origin === 'string' && origin.trim()) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (targetHost && originHost === targetHost) {
        return true;
      }
      // Also allow exact hostname match for local dev proxies where port may differ
      const originName = normalizeHostName(originHost);
      const targetName = normalizeHostName(targetHost);
      if (originName && targetName && originName === targetName && (originName === 'localhost' || originName === '127.0.0.1')) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  // Fallback for same-origin fetch requests that omit Origin (e.g. non-browser local scripts or strict referer)
  const xRequestedWith = req.headers['x-requested-with'];
  if (typeof xRequestedWith === 'string' && xRequestedWith.trim().length > 0) {
    return true;
  }
  // Allow same-origin JSON API calls on plain local mode without Origin header
  if (isLocalModeRequest(req)) {
    return true;
  }
  return false;
}

/**
 * Separate standalone/local-mode User ID storage outside website cookies.
 * Stored in .httos_local/user_id (gitignored) with restrictive file permissions.
 */
export function getOrCreateLocalStandaloneUserId(baseDir = process.cwd()): string {
  const dir = path.join(baseDir, '.httos_local');
  const filePath = path.join(dir, 'user_id');
  try {
    if (fs.existsSync(filePath)) {
      const existing = fs.readFileSync(filePath, 'utf8').trim();
      if (isValidUserId(existing)) return existing;
    }
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const fresh = generateSecureUserId();
    fs.writeFileSync(filePath, fresh, { encoding: 'utf8', mode: 0o600 });
    return fresh;
  } catch {
    return generateSecureUserId();
  }
}

export interface UserIdStatusSummary {
  enabled: boolean;
  localMode: boolean;
  overrideActive: boolean;
  hasSession: boolean;
  cookieScope: 'website-httponly' | 'local-standalone';
}

export function getUserIdStatus(req: Request): UserIdStatusSummary {
  const overrideActive = isLocalUserIdCheckDisabled();
  const localMode = isLocalModeRequest(req);
  const hasCookie = Boolean(readUserIdCookie(req));
  return {
    enabled: !localMode && !overrideActive,
    localMode,
    overrideActive,
    hasSession: hasCookie,
    cookieScope: localMode ? 'local-standalone' : 'website-httponly',
  };
}
