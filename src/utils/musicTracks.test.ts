import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildTracksFromLegacyLists,
  buildYoutubeMusicSearchUrl,
  formatTrackTime,
  isSafeAudioPreviewUrl,
  parseJikanThemeText,
  scoreItunesTrackMatch,
} from './musicTracks';

test('parseJikanThemeText strips numbering and episode ranges cleanly', () => {
  const parsed = parseJikanThemeText('1: "Kaikai Kitan" by Eve (eps 1-13)');
  assert.equal(parsed.title, 'Kaikai Kitan');
  assert.equal(parsed.artist, 'Eve');
  assert.equal(parsed.searchQuery, 'Kaikai Kitan Eve');

  const unquoted = parseJikanThemeText('SPECIALZ by King Gnu (eps 1-24)');
  assert.equal(unquoted.title, 'SPECIALZ');
  assert.equal(unquoted.artist, 'King Gnu');
});

test('isSafeAudioPreviewUrl allows HTTPS iTunes and direct audio previews only', () => {
  assert.equal(
    isSafeAudioPreviewUrl('https://audio-ssl.itunes.apple.com/itunes-assets/test.m4a'),
    true
  );
  assert.equal(
    isSafeAudioPreviewUrl('http://audio-ssl.itunes.apple.com/itunes-assets/test.m4a'),
    false
  );
  assert.equal(isSafeAudioPreviewUrl('javascript:alert(1)'), false);
});

test('scoreItunesTrackMatch prefers exact original song over karaoke covers', () => {
  const exact = scoreItunesTrackMatch('Kaikai Kitan', 'Eve', {
    trackName: 'Kaikai Kitan',
    artistName: 'Eve',
    previewUrl: 'https://audio-ssl.itunes.apple.com/sample.m4a',
  });
  const karaoke = scoreItunesTrackMatch('Kaikai Kitan', 'Eve', {
    trackName: 'Kaikai Kitan (Karaoke Version)',
    artistName: 'Cover Band',
    previewUrl: 'https://audio-ssl.itunes.apple.com/karaoke.m4a',
  });
  assert.ok(exact >= 90);
  assert.ok(exact > karaoke + 40);
});

test('buildTracksFromLegacyLists, YouTube URL, and formatTrackTime work accurately', () => {
  const tracks = buildTracksFromLegacyLists(
    'Jujutsu Kaisen',
    ['1: "Kaikai Kitan" by Eve (eps 1-13)'],
    ['"Lost in Paradise" by ALI feat. AKLO']
  );
  assert.equal(tracks.length, 2);
  assert.equal(tracks[0].kind, 'OP');
  assert.equal(tracks[1].kind, 'ED');
  assert.ok(buildYoutubeMusicSearchUrl('Jujutsu Kaisen', 'Kaikai Kitan', 'Eve').includes('youtube.com'));
  assert.equal(formatTrackTime(29.8), '0:29');
  assert.equal(formatTrackTime(125), '2:05');
});
