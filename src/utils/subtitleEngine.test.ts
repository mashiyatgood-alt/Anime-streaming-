import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_SUBTITLE_PREFS,
  diagnoseSubtitleSync,
  findActiveSubtitleCues,
  getCachedSubtitleCues,
  getSubtitleLanguagePriority,
  loadSubtitlePrefs,
  loadSubtitleSyncSetting,
  normalizeSubtitleLanguage,
  parseAssSubtitles,
  parseSeasonAndEpisode,
  parseSrtOrVttSubtitles,
  sanitizeSubtitleCues,
  saveCachedSubtitleCues,
  saveSubtitlePrefs,
  saveSubtitleSyncSetting,
  scoreSubtitleTrackForStreaming,
  serializeCuesToSrt,
  serializeCuesToVtt,
} from './subtitleEngine.ts';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe('subtitleEngine', () => {
  it('parses SRT with BOM, HTML tags, entities, and multiline cues', () => {
    const srt = `\uFEFF1\r\n00:00:01,250 --> 00:00:04,500\r\n<i>Hello &amp; welcome!</i>\r\nSecond line\r\n\r\n2\r\n00:01:02,000 --> 00:01:05,750\r\n<b>আমি হবো পাইরেট কিং!</b>\r\n`;
    const cues = parseSrtOrVttSubtitles(srt);
    assert.equal(cues.length, 2);
    assert.equal(cues[0].start, 1.25);
    assert.equal(cues[0].end, 4.5);
    assert.equal(cues[0].text, 'Hello & welcome!\nSecond line');
    assert.equal(cues[1].start, 62);
    assert.equal(cues[1].end, 65.75);
    assert.equal(cues[1].text, 'আমি হবো পাইরেট কিং!');
  });

  it('parses WebVTT cues with cue settings and NOTE blocks', () => {
    const vtt = `WEBVTT\n\nNOTE translator comment\n\n00:05.500 --> 00:09.000 align:center line:85%\nDomain Expansion!\n\n00:10.000 --> 00:12.250\nInfinite Void`;
    const cues = parseSrtOrVttSubtitles(vtt);
    assert.equal(cues.length, 2);
    assert.equal(cues[0].start, 5.5);
    assert.equal(cues[0].end, 9);
    assert.equal(cues[0].text, 'Domain Expansion!');
    assert.equal(cues[1].text, 'Infinite Void');
  });

  it('parses ASS/SSA dialogue lines stripping override tags and keeping commas', () => {
    const ass = `[Script Info]\nTitle: Test\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:12.50,0:00:16.00,Default,,0,0,0,,{\\an8\\i1}Wait, Luffy!\\NDon't go!`;
    const cues = parseAssSubtitles(ass);
    assert.equal(cues.length, 1);
    assert.equal(cues[0].start, 12.5);
    assert.equal(cues[0].end, 16);
    assert.equal(cues[0].text, "Wait, Luffy!\nDon't go!");
  });

  it('matches active cues accurately with positive and negative timing offsets', () => {
    const cues = [
      { start: 10, end: 14, text: 'Line A' },
      { start: 13, end: 16, text: 'Line B' },
      { start: 20, end: 22, text: 'Line C' },
    ];
    assert.deepEqual(
      findActiveSubtitleCues(cues, 13.5, 0).map((c) => c.text),
      ['Line A', 'Line B']
    );
    // +1.0s offset delays subtitles by 1s -> at video t=10.5s, effective time is 9.5s (not visible yet)
    assert.deepEqual(findActiveSubtitleCues(cues, 10.5, 1.0), []);
    // at video t=11.5s with +1.0s offset, effective time is 10.5s -> Line A active
    assert.deepEqual(
      findActiveSubtitleCues(cues, 11.5, 1.0).map((c) => c.text),
      ['Line A']
    );
    // -1.0s offset advances subtitles by 1s -> at video t=9.5s, effective time is 10.5s -> Line A active
    assert.deepEqual(
      findActiveSubtitleCues(cues, 9.5, -1.0).map((c) => c.text),
      ['Line A']
    );
  });

  it('parses season numbers and clean base titles from common anime naming formats', () => {
    assert.deepEqual(parseSeasonAndEpisode('Jujutsu Kaisen Season 2', 5), {
      baseTitle: 'Jujutsu Kaisen',
      season: 2,
      episode: 5,
    });
    assert.deepEqual(parseSeasonAndEpisode('Attack on Titan 3rd Season', 12), {
      baseTitle: 'Attack on Titan',
      season: 3,
      episode: 12,
    });
    assert.deepEqual(parseSeasonAndEpisode('Overlord II', 1), {
      baseTitle: 'Overlord',
      season: 2,
      episode: 1,
    });
    assert.deepEqual(parseSeasonAndEpisode('One Piece [Sub Indo]', 1071), {
      baseTitle: 'One Piece',
      season: 1,
      episode: 1071,
    });
  });

  it('normalizes languages and prioritizes Bangla, English, and Hindi first', () => {
    const bn = normalizeSubtitleLanguage('ben');
    const en = normalizeSubtitleLanguage('eng');
    const hi = normalizeSubtitleLanguage('hin');
    const es = normalizeSubtitleLanguage('spa');

    assert.equal(bn.code, 'bn');
    assert.equal(bn.native, 'বাংলা');
    assert.equal(en.code, 'en');
    assert.equal(hi.code, 'hi');
    assert.ok(getSubtitleLanguagePriority(bn.code) > getSubtitleLanguagePriority(en.code));
    assert.ok(getSubtitleLanguagePriority(en.code) > getSubtitleLanguagePriority(hi.code));
    assert.ok(getSubtitleLanguagePriority(hi.code) > getSubtitleLanguagePriority(es.code));
  });

  it('serializes cues back to SRT with timing offset and persists prefs + cache in storage', () => {
    const srtOut = serializeCuesToSrt([{ start: 1.5, end: 3.25, text: 'Hello' }], 0.5);
    assert.ok(srtOut.includes('00:00:02,000 --> 00:00:03,750'));

    const storage = createMemoryStorage();
    assert.deepEqual(loadSubtitlePrefs(storage), DEFAULT_SUBTITLE_PREFS);
    saveSubtitlePrefs(
      {
        preferredLang: 'bn',
        fontSize: 'lg',
        textColor: 'yellow',
        bgOpacity: 'solid',
        verticalPosition: 'raised',
      },
      storage
    );
    const loaded = loadSubtitlePrefs(storage);
    assert.equal(loaded.preferredLang, 'bn');
    assert.equal(loaded.fontSize, 'lg');
    assert.equal(loaded.textColor, 'yellow');

    saveCachedSubtitleCues('https://subs.example/ep1.srt', [{ start: 1, end: 2, text: 'Cached' }], storage);
    const cached = getCachedSubtitleCues('https://subs.example/ep1.srt', storage);
    assert.equal(cached?.length, 1);
    assert.equal(cached?.[0].text, 'Cached');
  });

  it('serializes cues to native WebVTT for fullscreen <track> fallback with timing offset', () => {
    const vttOut = serializeCuesToVtt(
      [
        { start: 1.5, end: 4.25, text: 'Hello\nWorld' },
        { start: 65, end: 70.5, text: 'বাংলা সাবটাইটেল' },
      ],
      0.5
    );
    assert.ok(vttOut.startsWith('WEBVTT'));
    assert.ok(vttOut.includes('00:00:02.000 --> 00:00:04.750'));
    assert.ok(vttOut.includes('00:01:05.500 --> 00:01:11.000'));
    assert.ok(vttOut.includes('বাংলা সাবটাইটেল'));
  });

  it('filters ASS karaoke, signs, vector drawings, and merges rapid duplicate cues', () => {
    const ass = [
      '[Script Info]',
      'Title: Test',
      '[Events]',
      'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
      'Dialogue: 0,0:00:01.00,0:00:03.00,Signs,,0,0,0,,{\\pos(100,200)}Chapter Title Sign',
      'Dialogue: 0,0:00:02.00,0:00:04.00,Karaoke,,0,0,0,karaoke,{\\k20}La {\\k30}La {\\k40}La',
      'Dialogue: 0,0:00:05.00,0:00:07.00,Default,,0,0,0,,{\\p1}m 0 0 l 100 0 100 50 0 50{\\p0}',
      'Dialogue: 0,0:00:10.00,0:00:10.08,Default,,0,0,0,,Flicker',
      'Dialogue: 0,0:00:12.00,0:00:13.00,Default,,0,0,0,,Hello!',
      'Dialogue: 0,0:00:13.05,0:00:14.20,Default,,0,0,0,,Hello!',
      'Dialogue: 0,0:00:15.00,0:00:17.00,Default,,0,0,0,,Second line',
      'Dialogue: 0,0:00:18.00,0:00:20.00,Default,,0,0,0,,Third line',
    ].join('\n');
    const cues = parseAssSubtitles(ass);
    assert.equal(cues.length, 3);
    assert.equal(cues[0].text, 'Hello!');
    assert.equal(cues[0].start, 12);
    assert.equal(cues[0].end, 14.2);
    assert.equal(cues[1].text, 'Second line');
    assert.equal(cues[2].text, 'Third line');

    const deduped = sanitizeSubtitleCues([
      { start: 1, end: 3, text: 'Same' },
      { start: 1, end: 3, text: 'Same' },
    ]);
    assert.equal(deduped.length, 1);
  });

  it('aligns cues with FPS speedFactor and caps overlapping lines to prevent screen spam', () => {
    const cues = [
      { start: 100, end: 104, text: 'Line 1' },
      { start: 100, end: 104, text: 'Line 2' },
      { start: 100, end: 104, text: 'Line 3' },
    ];
    // At speedFactor = 25/23.976 (~1.0427), cue at 100s plays at ~104.27s
    const active = findActiveSubtitleCues(cues, 105, 0, 25 / 23.976, 2);
    assert.equal(active.length, 2);
    assert.deepEqual(
      active.map((c) => c.text),
      ['Line 2', 'Line 3']
    );
  });

  it('diagnoses FPS drift, cut mismatch, sparse signs-only, scores streaming releases, and persists sync', () => {
    const sparse = Array.from({ length: 10 }, (_, i) => ({
      start: i * 100,
      end: i * 100 + 3,
      text: `Sign ${i}`,
    }));
    assert.equal(diagnoseSubtitleSync(sparse, 1440).status, 'sparse_signs_only');

    const palDrift = Array.from({ length: 60 }, (_, i) => ({
      start: i * 24,
      end: i * 24 + 2,
      text: `Line ${i}`,
    }));
    // cueSpan ~ 1418s, video 1360s -> ratio ~ 0.959 (25 -> 23.976 fps)
    assert.equal(diagnoseSubtitleSync(palDrift, 1360).status, 'fps_mismatch');
    assert.equal(diagnoseSubtitleSync(palDrift, 1420).status, 'ok');
    assert.equal(diagnoseSubtitleSync(palDrift, 1800).status, 'cut_mismatch');

    const webScore = scoreSubtitleTrackForStreaming({
      fileName: 'Anime.S01E01.1080p.CR.WEB-DL.SubsPlease.srt',
      isBestMatch: true,
    });
    const forcedScore = scoreSubtitleTrackForStreaming({
      fileName: 'Anime.S01E01.Forced.SignsOnly.srt',
      isBestMatch: true,
    });
    assert.ok(webScore > forcedScore);

    const store = createMemoryStorage();
    saveSubtitleSyncSetting('series-1', -2.5, 23.976 / 25, store);
    const loaded = loadSubtitleSyncSetting('series-1', store);
    assert.equal(loaded.offsetSec, -2.5);
    assert.ok(Math.abs(loaded.speedFactor - 23.976 / 25) < 0.001);
  });
});
