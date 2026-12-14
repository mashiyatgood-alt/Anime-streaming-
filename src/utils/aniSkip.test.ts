import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_SKIP_TIMES,
  findActiveSkipSegment,
  parseAniSkipResponse,
} from './aniSkip.ts';

test('parseAniSkipResponse extracts exact OP, ED, and Recap timestamps and ignores invalid ranges', () => {
  const sample = {
    found: true,
    results: [
      { skipType: 'op', interval: { startTime: 130.531, endTime: 220.531 } },
      { skipType: 'ed', interval: { startTime: 1325, endTime: 1414 } },
      { skipType: 'recap', interval: { startTime: 20, endTime: 85 } },
    ],
  };
  const parsed = parseAniSkipResponse(sample, 52299, 1440);
  assert.equal(parsed.found, true);
  assert.equal(parsed.source, 'aniskip');
  assert.deepEqual(parsed.intro, { start: 130.5, end: 220.5 });
  assert.deepEqual(parsed.outro, { start: 1325, end: 1414 });
  assert.deepEqual(parsed.recap, { start: 20, end: 85 });

  // Outside intro (e.g. at 45s when real OP starts at 130.5s), Skip Intro must NOT appear!
  assert.equal(findActiveSkipSegment(100, parsed), null);

  // Inside recap (20-85s)
  const recapHit = findActiveSkipSegment(45, parsed);
  assert.equal(recapHit?.type, 'recap');
  assert.equal(recapHit?.label, 'Skip Recap');

  // Inside exact OP (130.5-220.5s)
  const opHit = findActiveSkipSegment(140, parsed);
  assert.equal(opHit?.type, 'op');
  assert.equal(opHit?.end, 220.5);

  // Inside exact ED (1325-1414s)
  const edHit = findActiveSkipSegment(1350, parsed);
  assert.equal(edHit?.type, 'ed');
  assert.equal(edHit?.end, 1414);
});

test('findActiveSkipSegment returns null when episode has no verified intro (prevents false 30-105s popup)', () => {
  const empty = parseAniSkipResponse({ found: false, results: [] }, 99999);
  assert.equal(empty.found, false);
  assert.equal(findActiveSkipSegment(45, empty), null);
  assert.equal(findActiveSkipSegment(60, EMPTY_SKIP_TIMES), null);
});
