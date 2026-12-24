/**
 * Lightweight per-client WebSocket incoming message rate limiter.
 * Uses dual token buckets (general messages + heavier control messages)
 * driven by `lastMsgTime` elapsed intervals, with automatic disconnect
 * threshold for sustained floods.
 */

export interface RateLimiterConfig {
  /** Maximum burst of all incoming messages (including inputs/pings/invalid JSON). */
  generalBurst: number;
  /** Sustained refill rate (messages/sec) for all incoming messages. */
  generalRefillPerSec: number;
  /** Maximum burst of heavier lobby/admin/pack/respawn control messages. */
  controlBurst: number;
  /** Sustained refill rate (messages/sec) for control messages. */
  controlRefillPerSec: number;
  /** Number of throttled violations within a short period before closing the socket. */
  maxViolationsBeforeDisconnect: number;
  /** Quiet window (ms) after which prior violations reset cleanly. */
  violationResetMs: number;
}

export const DEFAULT_WS_RATE_LIMIT: RateLimiterConfig = {
  generalBurst: 120,
  generalRefillPerSec: 80,
  controlBurst: 20,
  controlRefillPerSec: 10,
  maxViolationsBeforeDisconnect: 200,
  violationResetMs: 5000,
};

export const CONTROL_MESSAGE_TYPES = new Set<string>([
  'create_lobby',
  'join_lobby',
  'leave_lobby',
  'start_game',
  'end_game',
  'lock_lobby',
  'set_admin',
  'kick_player',
  'ban_player',
  'unban_player',
  'transfer_owner',
  'update_settings',
  'update_lobby_pack',
  'set_level_limit',
  'set_sandbox_bots',
  'admin_action',
  'respawn',
]);

export interface MessageRateLimiterState {
  tokens: number;
  controlTokens: number;
  lastMsgTime: number;
  lastControlRefillTime: number;
  violations: number;
  lastViolationTime: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  disconnect: boolean;
  reason?: 'general_rate_limit' | 'control_rate_limit' | 'flood_disconnect';
}

export function createRateLimiterState(
  now = Date.now(),
  config: RateLimiterConfig = DEFAULT_WS_RATE_LIMIT,
): MessageRateLimiterState {
  return {
    tokens: config.generalBurst,
    controlTokens: config.controlBurst,
    lastMsgTime: now,
    lastControlRefillTime: now,
    violations: 0,
    lastViolationTime: 0,
  };
}

function recordViolation(
  state: MessageRateLimiterState,
  now: number,
  reason: 'general_rate_limit' | 'control_rate_limit',
  config: RateLimiterConfig,
): RateLimitDecision {
  if (now - state.lastViolationTime > config.violationResetMs) {
    state.violations = 0;
  }
  state.violations += 1;
  state.lastViolationTime = now;
  if (state.violations >= config.maxViolationsBeforeDisconnect) {
    return { allowed: false, disconnect: true, reason: 'flood_disconnect' };
  }
  return { allowed: false, disconnect: false, reason };
}

/**
 * Checks and consumes a general incoming message token using `state.lastMsgTime`.
 * Should run BEFORE JSON parsing so malformed spam is also rate-limited.
 */
export function consumeGeneralMessageToken(
  state: MessageRateLimiterState,
  now = Date.now(),
  config: RateLimiterConfig = DEFAULT_WS_RATE_LIMIT,
): RateLimitDecision {
  const elapsedSec = Math.max(0, (now - state.lastMsgTime) / 1000);
  state.tokens = Math.min(config.generalBurst, state.tokens + elapsedSec * config.generalRefillPerSec);
  if (now > state.lastMsgTime) {
    state.lastMsgTime = now;
  }

  if (state.tokens < 1) {
    return recordViolation(state, now, 'general_rate_limit', config);
  }

  state.tokens -= 1;
  if (state.violations > 0 && now - state.lastViolationTime > config.violationResetMs) {
    state.violations = 0;
  }
  return { allowed: true, disconnect: false };
}

/**
 * Checks and consumes a control-message token for heavier lobby/admin/pack operations.
 */
export function consumeControlMessageToken(
  state: MessageRateLimiterState,
  now = Date.now(),
  config: RateLimiterConfig = DEFAULT_WS_RATE_LIMIT,
): RateLimitDecision {
  const elapsedSec = Math.max(0, (now - state.lastControlRefillTime) / 1000);
  state.controlTokens = Math.min(
    config.controlBurst,
    state.controlTokens + elapsedSec * config.controlRefillPerSec,
  );
  if (now > state.lastControlRefillTime) {
    state.lastControlRefillTime = now;
  }

  if (state.controlTokens < 1) {
    return recordViolation(state, now, 'control_rate_limit', config);
  }

  state.controlTokens -= 1;
  return { allowed: true, disconnect: false };
}
