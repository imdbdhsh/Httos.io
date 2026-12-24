import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WS_RATE_LIMIT,
  consumeControlMessageToken,
  consumeGeneralMessageToken,
  createRateLimiterState,
} from './rateLimiter';

test('normal 30Hz input traffic is allowed and updates lastMsgTime', () => {
  let now = 10_000;
  const state = createRateLimiterState(now);
  for (let i = 0; i < 120; i++) {
    now += 33;
    const res = consumeGeneralMessageToken(state, now);
    assert.equal(res.allowed, true);
    assert.equal(res.disconnect, false);
    assert.equal(state.lastMsgTime, now);
  }
  assert.equal(state.violations, 0);
});

test('general message burst flood is throttled and recovers after refill interval', () => {
  const start = 20_000;
  const state = createRateLimiterState(start, {
    ...DEFAULT_WS_RATE_LIMIT,
    generalBurst: 5,
    generalRefillPerSec: 10,
    maxViolationsBeforeDisconnect: 50,
  });

  for (let i = 0; i < 5; i++) {
    assert.equal(consumeGeneralMessageToken(state, start).allowed, true);
  }
  const blocked = consumeGeneralMessageToken(state, start);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.disconnect, false);
  assert.equal(blocked.reason, 'general_rate_limit');

  // Advance 150ms -> refills 1.5 tokens
  const recovered = consumeGeneralMessageToken(state, start + 150);
  assert.equal(recovered.allowed, true);
  assert.equal(state.lastMsgTime, start + 150);
});

test('control messages are throttled independently from general traffic', () => {
  const now = 30_000;
  const state = createRateLimiterState(now, {
    ...DEFAULT_WS_RATE_LIMIT,
    generalBurst: 100,
    controlBurst: 3,
    controlRefillPerSec: 1,
  });

  for (let i = 0; i < 3; i++) {
    assert.equal(consumeGeneralMessageToken(state, now).allowed, true);
    assert.equal(consumeControlMessageToken(state, now).allowed, true);
  }

  // 4th control message blocked even though general bucket still has plenty of tokens
  assert.equal(consumeGeneralMessageToken(state, now).allowed, true);
  const ctrlBlocked = consumeControlMessageToken(state, now);
  assert.equal(ctrlBlocked.allowed, false);
  assert.equal(ctrlBlocked.reason, 'control_rate_limit');

  // Non-control input still allowed
  assert.equal(consumeGeneralMessageToken(state, now).allowed, true);
});

test('sustained flood triggers disconnect and quiet period resets violations', () => {
  const cfg = {
    ...DEFAULT_WS_RATE_LIMIT,
    generalBurst: 1,
    generalRefillPerSec: 0,
    maxViolationsBeforeDisconnect: 4,
    violationResetMs: 1000,
  };
  const state = createRateLimiterState(1000, cfg);
  assert.equal(consumeGeneralMessageToken(state, 1000, cfg).allowed, true);

  // Accumulate 3 violations
  for (let i = 0; i < 3; i++) {
    const r = consumeGeneralMessageToken(state, 1000, cfg);
    assert.equal(r.allowed, false);
    assert.equal(r.disconnect, false);
  }

  // Quiet period resets violation counter cleanly
  const afterQuiet = consumeGeneralMessageToken(state, 2500, cfg);
  assert.equal(afterQuiet.allowed, false);
  assert.equal(afterQuiet.disconnect, false);
  assert.equal(state.violations, 1);

  // Three more violations hit disconnect threshold of 4
  assert.equal(consumeGeneralMessageToken(state, 2500, cfg).disconnect, false);
  assert.equal(consumeGeneralMessageToken(state, 2500, cfg).disconnect, false);
  const kick = consumeGeneralMessageToken(state, 2500, cfg);
  assert.equal(kick.allowed, false);
  assert.equal(kick.disconnect, true);
  assert.equal(kick.reason, 'flood_disconnect');
});
