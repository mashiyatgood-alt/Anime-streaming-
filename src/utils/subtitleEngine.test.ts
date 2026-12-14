import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_SUBTITLE_PREFS,
  findActiveSubtitleCues,
  getCachedSubtitleCues,
  getSubtitleLanguagePriority,
  loadSubtitlePrefs,
  normalizeSubtitleLanguage,
  parseAssSubtitles,
  parseSeasonAndEpisode,
  parseSrtOrVttSubtitles,
  saveCachedSubtitleCues,
  saveSubtitlePrefs,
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
});
