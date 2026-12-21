import assert from 'node:assert/strict';
import test from 'node:test';
import {
  brightnessToOverlayOpacity,
  clampSwipeBrightness,
  cleanVoiceTranscript,
  formatClipTimestamp,
  formatMomentShareText,
  getPagedArrowAction,
  getSpreadPageNumbers,
  getVoiceSearchLang,
  isLikelyHardsubSource,
  removeMomentClip,
  sanitizeMomentClips,
  sortMomentClips,
  stepSpreadPage,
  upsertMomentClip,
  type MomentClip,
} from './playerEnhancements.ts';

test('isLikelyHardsubSource detects Indonesian hardsub mirrors only', () => {
  assert.equal(isLikelyHardsubSource('otakudesu Server 1'), true);
  assert.equal(isLikelyHardsubSource('samehadaku HD'), true);
  assert.equal(isLikelyHardsubSource('Oploverz 720p'), true);
  assert.equal(isLikelyHardsubSource('Sub Indo Fast'), true);
  assert.equal(isLikelyHardsubSource('hianime English Sub'), false);
  assert.equal(isLikelyHardsubSource(''), false);
});

test('clampSwipeBrightness and brightnessToOverlayOpacity keep safe bounds', () => {
  assert.equal(clampSwipeBrightness(1.4), 1);
  assert.equal(clampSwipeBrightness(0.1), 0.35);
  assert.equal(clampSwipeBrightness(Number.NaN), 1);
  assert.equal(brightnessToOverlayOpacity(1), 0);
  assert.equal(brightnessToOverlayOpacity(0.5), 0.5);
  assert.equal(brightnessToOverlayOpacity(0.35), 0.65);
});

test('formatClipTimestamp handles mm:ss and hh:mm:ss cleanly', () => {
  assert.equal(formatClipTimestamp(0), '0:00');
  assert.equal(formatClipTimestamp(83), '1:23');
  assert.equal(formatClipTimestamp(3665), '1:01:05');
  assert.equal(formatClipTimestamp(-12), '0:00');
});

test('upsertMomentClip deduplicates close timestamps and sorts properly', () => {
  const base: MomentClip[] = [];
  const step1 = upsertMomentClip(
    base,
    {
      mediaId: 'one-piece',
      mediaTitle: 'One Piece',
      episodeNumber: 1,
      timestampSeconds: 120.4,
      note: 'Roger intro',
    },
    1000
  );
  assert.equal(step1.length, 1);

  const step2 = upsertMomentClip(
    step1,
    {
      mediaId: 'one-piece',
      mediaTitle: 'One Piece',
      episodeNumber: 1,
      timestampSeconds: 121.8, // within 2s -> replaces old clip
      note: 'Gold Roger legendary speech',
    },
    2000
  );
  assert.equal(step2.length, 1);
  assert.equal(step2[0].note, 'Gold Roger legendary speech');

  const step3 = upsertMomentClip(
    step2,
    {
      mediaId: 'one-piece',
      mediaTitle: 'One Piece',
      episodeNumber: 1,
      timestampSeconds: 45,
      note: 'Opening hype',
    },
    3000
  );
  const sorted = sortMomentClips(step3);
  assert.equal(sorted.length, 2);
  assert.equal(sorted[0].timestampSeconds, 45);
  assert.equal(sorted[1].timestampSeconds, 121.8);

  assert.equal(
    formatMomentShareText(sorted[0]),
    'One Piece · Ep 1 @ 0:45 — "Opening hype"'
  );

  const afterRemove = removeMomentClip(sorted, sorted[0].id);
  assert.equal(afterRemove.length, 1);
  assert.equal(afterRemove[0].timestampSeconds, 121.8);
});

test('sanitizeMomentClips rejects malformed entries gracefully', () => {
  const cleaned = sanitizeMomentClips([
    null,
    { id: '', mediaId: 'x', mediaTitle: 'Bad', episodeNumber: 1, timestampSeconds: 10 },
    {
      id: 'ok1',
      mediaId: 'naruto',
      mediaTitle: 'Naruto',
      episodeNumber: 0,
      timestampSeconds: 92.34,
      note: '  Classic  ',
      createdAt: 50,
    },
  ]);
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].episodeNumber, 1);
  assert.equal(cleaned[0].timestampSeconds, 92.3);
  assert.equal(cleaned[0].note, 'Classic');
});

test('getSpreadPageNumbers supports cover-solo and RTL ordering', () => {
  assert.deepEqual(getSpreadPageNumbers(1, 10, { coverSolo: true, direction: 'ltr' }), [1]);
  assert.deepEqual(getSpreadPageNumbers(1, 10, { coverSolo: true, direction: 'rtl' }), [1]);
  assert.deepEqual(getSpreadPageNumbers(2, 10, { coverSolo: true, direction: 'ltr' }), [2, 3]);
  assert.deepEqual(getSpreadPageNumbers(3, 10, { coverSolo: true, direction: 'ltr' }), [2, 3]);
  assert.deepEqual(getSpreadPageNumbers(2, 10, { coverSolo: true, direction: 'rtl' }), [3, 2]);
  assert.deepEqual(getSpreadPageNumbers(10, 10, { coverSolo: true, direction: 'rtl' }), [10]);
  assert.deepEqual(getSpreadPageNumbers(1, 10, { coverSolo: false, direction: 'ltr' }), [1, 2]);
  assert.deepEqual(getSpreadPageNumbers(2, 10, { coverSolo: false, direction: 'rtl' }), [2, 1]);
  assert.deepEqual(getSpreadPageNumbers(1, 0), []);
});

test('stepSpreadPage moves accurately across single/cover/paired pages', () => {
  assert.equal(stepSpreadPage(1, 8, 1, { mode: 'double', coverSolo: true }), 2);
  assert.equal(stepSpreadPage(2, 8, 1, { mode: 'double', coverSolo: true }), 4);
  assert.equal(stepSpreadPage(4, 8, -1, { mode: 'double', coverSolo: true }), 2);
  assert.equal(stepSpreadPage(2, 8, -1, { mode: 'double', coverSolo: true }), 1);
  assert.equal(stepSpreadPage(8, 8, 1, { mode: 'double', coverSolo: true }), 8);
  assert.equal(stepSpreadPage(3, 8, 1, { mode: 'paged' }), 4);
  assert.equal(stepSpreadPage(3, 8, -1, { mode: 'paged' }), 2);
});

test('getPagedArrowAction reverses arrows in RTL manga mode', () => {
  assert.equal(getPagedArrowAction('ArrowRight', 'ltr'), 'next');
  assert.equal(getPagedArrowAction('ArrowLeft', 'ltr'), 'prev');
  assert.equal(getPagedArrowAction('ArrowLeft', 'rtl'), 'next');
  assert.equal(getPagedArrowAction('ArrowRight', 'rtl'), 'prev');
});

test('cleanVoiceTranscript and getVoiceSearchLang sanitize Bengali & English phrases', () => {
  assert.equal(cleanVoiceTranscript('  Solo   Leveling! '), 'Solo Leveling');
  assert.equal(cleanVoiceTranscript('ওয়ান পিস।'), 'ওয়ান পিস');
  assert.equal(getVoiceSearchLang(true), 'bn-BD');
  assert.equal(getVoiceSearchLang(false), 'en-US');
});
