import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAST_DEFAULT_PAIRING_TTL_MS,
  CAST_MAX_PAIRING_TTL_MS,
  CAST_MIN_PAIRING_TTL_MS,
  buildPairDeepLinkUrl,
  checkPairRateLimit,
  clampPairingTtlMs,
  constantTimeEqual,
  formatCountdownMmSs,
  formatNumericPairingCode,
  generateNumericPairingCode,
  generateSessionToken,
  isAllowedStatusTransition,
  isPairingCodeExpired,
  isSafeCastMediaUrl,
  isValidNumericPairingCode,
  normalizeNumericPairingCode,
  recordPairFailure,
  sanitizeDeviceName,
  validateCastCommand,
  validateMediaPayload,
} from './castProtocol';

test('generateNumericPairingCode always produces 6 digits', () => {
  for (let i = 0; i < 40; i += 1) {
    const code = generateNumericPairingCode();
    assert.match(code, /^\d{6}$/);
  }
  const deterministic = generateNumericPairingCode(6, () => 0.42);
  assert.equal(deterministic, '444444');
});

test('generateSessionToken produces unique 64-char hex tokens', () => {
  const t1 = generateSessionToken(32);
  const t2 = generateSessionToken(32);
  assert.match(t1, /^[0-9a-f]{64}$/);
  assert.notEqual(t1, t2);
});

test('pairing code normalization, formatting, validation, and deep link', () => {
  assert.equal(normalizeNumericPairingCode('123-456'), '123456');
  assert.equal(normalizeNumericPairingCode('ab12 34cd56'), '123456');
  assert.equal(isValidNumericPairingCode('123 456'), true);
  assert.equal(isValidNumericPairingCode('12345'), false);
  assert.equal(formatNumericPairingCode('048291'), '048 291');
  assert.equal(
    buildPairDeepLinkUrl('https://soraka.tv/', '048 291'),
    'https://soraka.tv/?pair=048291'
  );
});

test('pairing TTL clamping and expiry checks', () => {
  assert.equal(clampPairingTtlMs(undefined), CAST_DEFAULT_PAIRING_TTL_MS);
  assert.equal(clampPairingTtlMs(10_000), CAST_MIN_PAIRING_TTL_MS);
  assert.equal(clampPairingTtlMs(999_999), CAST_MAX_PAIRING_TTL_MS);
  assert.equal(isPairingCodeExpired(1000, 999), false);
  assert.equal(isPairingCodeExpired(1000, 1000), true);
  assert.equal(formatCountdownMmSs(179), '02:59');
  assert.equal(formatCountdownMmSs(-5), '00:00');
});

test('constantTimeEqual compares strings safely', () => {
  assert.equal(constantTimeEqual('abc123', 'abc123'), true);
  assert.equal(constantTimeEqual('abc123', 'abc124'), false);
  assert.equal(constantTimeEqual('abc123', 'abc12'), false);
});

test('rate limiter locks out after repeated failures and resets after window', () => {
  const t0 = 1_000_000;
  let state = undefined;
  for (let i = 0; i < 5; i += 1) {
    state = recordPairFailure(state, t0 + i * 1000, 6, 60_000, 120_000);
    assert.equal(checkPairRateLimit(state, t0 + i * 1000, 6, 60_000).allowed, true);
  }
  state = recordPairFailure(state, t0 + 6000, 6, 60_000, 120_000);
  const blocked = checkPairRateLimit(state, t0 + 7000, 6, 60_000);
  assert.equal(blocked.allowed, false);
  if (!blocked.allowed) {
    assert.ok(blocked.retryAfterMs > 0);
  }
  // After lockout expires and window elapses, allowed again
  assert.equal(checkPairRateLimit(state, t0 + 130_000, 6, 60_000).allowed, true);
});

test('isSafeCastMediaUrl allows https, http, and relative proxy paths, rejects dangerous schemes', () => {
  assert.equal(isSafeCastMediaUrl('https://cdn.example.com/ep1.m3u8'), true);
  assert.equal(isSafeCastMediaUrl('http://localhost:3000/api/video-proxy?url=test'), true);
  assert.equal(isSafeCastMediaUrl('/api/video-proxy?url=https%3A%2F%2Fexample.com'), true);
  assert.equal(isSafeCastMediaUrl('//evil.example.com/video.mp4'), false);
  assert.equal(isSafeCastMediaUrl('javascript:alert(1)'), false);
  assert.equal(isSafeCastMediaUrl('data:text/html,<script>'), false);
});

test('validateMediaPayload and validateCastCommand enforce bounds and schemas', () => {
  const goodMedia = validateMediaPayload({
    mediaId: 'jjk-1',
    title: 'Jujutsu Kaisen',
    mediaType: 'Anime',
    coverUrl: 'https://img.example.com/cover.jpg',
    streamUrl: '/api/video-proxy?url=https%3A%2F%2Fcdn.example.com%2Fep1.m3u8',
    episodeNumber: 3,
    position: 42.5,
  });
  assert.equal(goodMedia.ok, true);
  if (goodMedia.ok) {
    assert.equal(goodMedia.media.episodeNumber, 3);
    assert.equal(goodMedia.media.position, 42.5);
  }

  const badMedia = validateMediaPayload({
    mediaId: 'x',
    title: 'Bad URL',
    streamUrl: 'javascript:alert(1)',
  });
  assert.equal(badMedia.ok, false);

  const vol = validateCastCommand({ type: 'volume', volume: 1.8 });
  assert.equal(vol.ok, true);
  if (vol.ok) assert.equal(vol.command.volume, 1);

  const negSeek = validateCastCommand({ type: 'seek', position: -10 });
  assert.equal(negSeek.ok, false);

  const badCmd = validateCastCommand({ type: 'hack' });
  assert.equal(badCmd.ok, false);

  assert.equal(sanitizeDeviceName('<TV>\nLiving Room'), 'TVLiving Room');
});

test('status transition state machine prevents resurrection of expired/disconnected sessions', () => {
  assert.equal(isAllowedStatusTransition('waiting', 'paired'), true);
  assert.equal(isAllowedStatusTransition('paired', 'playing'), true);
  assert.equal(isAllowedStatusTransition('playing', 'paused'), true);
  assert.equal(isAllowedStatusTransition('playing', 'disconnected'), true);
  assert.equal(isAllowedStatusTransition('expired', 'playing'), false);
  assert.equal(isAllowedStatusTransition('disconnected', 'paired'), false);
});
