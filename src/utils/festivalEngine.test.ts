import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectActiveFestivalForDate,
  FESTIVAL_SPECS,
  getFestivalSpec,
  type FestivalId,
} from './festivalEngine';

test('festivalEngine automatically detects major seasonal dates accurately', () => {
  // Christmas window: Dec 15 - Dec 29
  assert.equal(detectActiveFestivalForDate(new Date('2026-12-18T12:00:00Z')), 'christmas');
  assert.equal(detectActiveFestivalForDate(new Date('2026-12-25T12:00:00Z')), 'christmas');

  // New Year window: Dec 30 - Jan 4
  assert.equal(detectActiveFestivalForDate(new Date('2026-12-31T12:00:00Z')), 'newyear');
  assert.equal(detectActiveFestivalForDate(new Date('2027-01-01T12:00:00Z')), 'newyear');

  // Halloween window: Oct 20 - Nov 1
  assert.equal(detectActiveFestivalForDate(new Date('2026-10-31T12:00:00Z')), 'halloween');
  assert.equal(detectActiveFestivalForDate(new Date('2026-11-01T12:00:00Z')), 'halloween');

  // Valentine's window: Feb 12 - Feb 16
  assert.equal(detectActiveFestivalForDate(new Date('2026-02-14T12:00:00Z')), 'valentine');

  // Sakura Spring window: Mar 24 - Apr 10
  assert.equal(detectActiveFestivalForDate(new Date('2026-04-02T12:00:00Z')), 'sakura');

  // Standard off-season date returns none (no festival overlay forced)
  assert.equal(detectActiveFestivalForDate(new Date('2026-08-12T12:00:00Z')), 'none');
});

test('festivalEngine supplies distinct non-empty design specs for every festival', () => {
  const activeIds: FestivalId[] = ['christmas', 'newyear', 'valentine', 'sakura', 'eid', 'halloween'];
  const navCaps = new Set<string>();
  const particles = new Set<string>();
  const footerScenes = new Set<string>();
  for (const id of activeIds) {
    const spec = getFestivalSpec(id);
    assert.equal(spec.id, id);
    assert.ok(spec.bulbColors.length >= 4, `${id} should define at least 4 light colors`);
    assert.ok(spec.greeting.length > 0, `${id} should have an English greeting`);
    assert.ok(spec.greetingBn.length > 0, `${id} should have a Bengali greeting`);
    assert.ok(spec.nameBn.length > 0, `${id} should have a Bengali name`);
    assert.notEqual(spec.navCapKind, 'none', `${id} should have a nav crest`);
    assert.notEqual(spec.particleKind, 'none', `${id} should have ambient particles`);
    assert.notEqual(spec.footerScene, 'none', `${id} should have footer landscape`);
    assert.equal(FESTIVAL_SPECS[id].id, id);
    navCaps.add(spec.navCapKind);
    particles.add(spec.particleKind);
    footerScenes.add(spec.footerScene);
  }
  assert.equal(navCaps.size, activeIds.length, 'every festival should have a unique nav cap');
  assert.equal(particles.size, activeIds.length, 'every festival should have unique particles');
  assert.equal(footerScenes.size, activeIds.length, 'every festival should have a unique footer scene');
});
