import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluatePlaybackStallRecovery,
  normalizeProgressAdvance,
  scoreStreamHostReliability,
} from './streamFailover';

test('evaluatePlaybackStallRecovery ignores paused, ended, or healthy playing streams', () => {
  assert.equal(
    evaluatePlaybackStallRecovery({
      isStreamVideo: true,
      hasStreamUrl: true,
      isLoadingStream: false,
      isPaused: true,
      isEnded: false,
      isBuffering: true,
      readyState: 1,
      stallElapsedMs: 12000,
      recoveryAttempt: 0,
      isHls: false,
    }),
    'none'
  );

  assert.equal(
    evaluatePlaybackStallRecovery({
      isStreamVideo: true,
      hasStreamUrl: true,
      isLoadingStream: false,
      isPaused: false,
      isEnded: false,
      isBuffering: false,
      readyState: 4,
      stallElapsedMs: 10000,
      recoveryAttempt: 0,
      isHls: true,
    }),
    'none'
  );
});

test('evaluatePlaybackStallRecovery escalates HLS soft reload then fast mirror switch', () => {
  assert.equal(
    evaluatePlaybackStallRecovery({
      isStreamVideo: true,
      hasStreamUrl: true,
      isLoadingStream: false,
      isPaused: false,
      isEnded: false,
      isBuffering: true,
      readyState: 1,
      stallElapsedMs: 5000,
      recoveryAttempt: 0,
      isHls: true,
    }),
    'hls-restart-load'
  );

  assert.equal(
    evaluatePlaybackStallRecovery({
      isStreamVideo: true,
      hasStreamUrl: true,
      isLoadingStream: false,
      isPaused: false,
      isEnded: false,
      isBuffering: true,
      readyState: 1,
      stallElapsedMs: 9000,
      recoveryAttempt: 1,
      isHls: true,
    }),
    'switch-mirror'
  );
});

test('evaluatePlaybackStallRecovery switches direct MP4 mirror when stalled past threshold', () => {
  assert.equal(
    evaluatePlaybackStallRecovery({
      isStreamVideo: true,
      hasStreamUrl: true,
      isLoadingStream: false,
      isPaused: false,
      isEnded: false,
      isBuffering: true,
      readyState: 1,
      stallElapsedMs: 7800,
      recoveryAttempt: 0,
      isHls: false,
    }),
    'switch-mirror'
  );
});

test('scoreStreamHostReliability ranks HLS and fast CDNs ahead of throttled hosts', () => {
  const hlsScore = scoreStreamHostReliability('https://hls.xtwap.top/video/index.m3u8', 'GDRIVE');
  const ahScore = scoreStreamHostReliability('https://rk.animeheaven.me/video.mp4?abc', 'Global HD');
  const pdScore = scoreStreamHostReliability('https://pixeldrain.com/api/file/vSeZ4dwc', '1080p');

  assert.ok(hlsScore > ahScore);
  assert.ok(ahScore > pdScore);
});

test('normalizeProgressAdvance detects real forward frame progress', () => {
  assert.equal(normalizeProgressAdvance(-1, 0), false);
  assert.equal(normalizeProgressAdvance(-1, 0.2), true);
  assert.equal(normalizeProgressAdvance(12.0, 12.01), false);
  assert.equal(normalizeProgressAdvance(12.0, 12.25), true);
});
