import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_UI_SOUND_SETTINGS,
  UI_SOUND_PACKS,
  computeStereoPanFromX,
  getToneRecipe,
  sanitizeUiSoundSettings,
} from './soundFx.ts';

test('sanitizeUiSoundSettings normalizes bounds, flags and unknown packs cleanly', () => {
  assert.deepEqual(sanitizeUiSoundSettings(null), DEFAULT_UI_SOUND_SETTINGS);

  const clamped = sanitizeUiSoundSettings({
    enabled: false,
    volume: 4.5,
    pack: 'unknown-pack',
    hoverEnabled: false,
    ripplesEnabled: false,
  });
  assert.equal(clamped.enabled, false);
  assert.equal(clamped.volume, 1);
  assert.equal(clamped.pack, 'crystal');
  assert.equal(clamped.hoverEnabled, false);
  assert.equal(clamped.ripplesEnabled, false);

  const valid = sanitizeUiSoundSettings({
    enabled: true,
    volume: 0.68,
    pack: 'celestial',
  });
  assert.deepEqual(valid, {
    enabled: true,
    volume: 0.68,
    pack: 'celestial',
    hoverEnabled: true,
    ripplesEnabled: true,
  });
});

test('getToneRecipe generates crisp musical recipes for every pack and event', () => {
  const events = [
    'click',
    'hover',
    'navigate',
    'open',
    'close',
    'success',
    'sparkle',
    'tab',
    'toggleOn',
    'toggleOff',
    'whoosh',
    'pop',
    'error',
  ] as const;
  for (const pack of UI_SOUND_PACKS) {
    for (const ev of events) {
      const steps = getToneRecipe(pack.id, ev);
      assert.equal(steps.length >= 1, true);
      for (const s of steps) {
        assert.equal(s.freqHz > 0, true);
        assert.equal(s.durationSec > 0, true);
        assert.equal(s.gainPeak > 0 && s.gainPeak <= 0.3, true);
      }
    }
  }
});

test('computeStereoPanFromX stays gently clamped within stereo field', () => {
  assert.equal(computeStereoPanFromX(undefined, 1440), 0);
  assert.equal(computeStereoPanFromX(720, 1440), 0);
  assert.equal(computeStereoPanFromX(0, 1440), -0.4);
  assert.equal(computeStereoPanFromX(1440, 1440), 0.4);
  assert.equal(computeStereoPanFromX(5000, 1440), 0.4);
});
