import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAvailableAudioTracks,
  computeAdaptiveCuePlaybackRate,
  computeDuckedVideoVolume,
  detectDubMirrorsFromQualities,
  getOrderedSubtitleCandidates,
  makeLiveDubAudioTrack,
  normalizeTtsText,
  pickBestAutoSubtitleTrack,
  sanitizeAudioMixerPrefs,
  splitTtsChunks,
} from './audioTrackEngine';
import type { OnlineSubtitleTrack } from './subtitleEngine';

const SAMPLE_TRACKS: OnlineSubtitleTrack[] = [
  {
    id: 'tr-id',
    title: 'Indonesian Fansub',
    fileName: 'ep1-id.srt',
    languageCode: 'id',
    languageLabel: 'Indonesian',
    languageNative: 'Bahasa Indonesia',
    url: 'https://example.com/id.srt',
    source: 'OpenSubtitles Community',
    format: 'srt',
    isBestMatch: true,
  },
  {
    id: 'tr-en',
    title: 'Solo Leveling S01E01 EN',
    fileName: 'ep1-en.srt',
    languageCode: 'en',
    languageLabel: 'English',
    languageNative: 'English',
    url: 'https://example.com/en.srt',
    source: 'OpenSubtitles Community',
    format: 'srt',
    isBestMatch: true,
  },
  {
    id: 'tr-bn',
    title: 'Solo Leveling S01E01 Bangla',
    fileName: 'ep1-bn.srt',
    languageCode: 'bn',
    languageLabel: 'Bangla',
    languageNative: 'বাংলা',
    url: 'https://example.com/bn.srt',
    source: 'OpenSubtitles Community',
    format: 'srt',
    isBestMatch: true,
  },
  {
    id: 'tr-hi',
    title: 'Solo Leveling S01E01 Hindi',
    fileName: 'ep1-hi.srt',
    languageCode: 'hi',
    languageLabel: 'Hindi',
    languageNative: 'हिन्दी',
    url: 'https://example.com/hi.srt',
    source: 'OpenSubtitles Community',
    format: 'srt',
    isBestMatch: true,
  },
];

test('subtitle auto-picker loads English/Bangla immediately even when preferredLang is empty', () => {
  const pickEn = pickBestAutoSubtitleTrack(SAMPLE_TRACKS, '', 'en');
  assert.equal(pickEn?.languageCode, 'en');

  const pickBn = pickBestAutoSubtitleTrack(SAMPLE_TRACKS, '', 'bn');
  assert.equal(pickBn?.languageCode, 'bn');

  const pickOff = pickBestAutoSubtitleTrack(SAMPLE_TRACKS, 'off', 'bn');
  assert.equal(pickOff, null);
});

test('subtitle auto-picker falls back gracefully when preferred language is missing', () => {
  const onlyEnglishAndId = SAMPLE_TRACKS.filter((t) => t.languageCode !== 'bn' && t.languageCode !== 'hi');
  const ordered = getOrderedSubtitleCandidates(onlyEnglishAndId, 'bn', 'bn');
  assert.equal(ordered[0]?.languageCode, 'en');
  assert.equal(ordered.length, 2);
});

test('buildAvailableAudioTracks combines Original, HLS multi-audio, dub mirrors, and popular live dubs', () => {
  const tracks = buildAvailableAudioTracks({
    originLabel: 'Japanese',
    hlsAudioTracks: [
      { id: 0, name: 'Japanese 2.0', lang: 'ja', default: true },
      { id: 1, name: 'English 5.1', lang: 'en' },
    ],
    qualities: [
      {
        title: '1080p HD',
        serverList: [
          { title: 'Gofile Sub', serverId: 's1' },
          { title: 'Vidhide Eng Dub', serverId: 's2' },
          { title: 'Mega Hindi Dub', serverId: 's3' },
        ],
      },
    ],
  });

  assert.equal(tracks[0].source, 'original');
  assert.ok(tracks[0].nativeLabel.includes('Japanese'));
  assert.equal(tracks.filter((t) => t.source === 'hls-native').length, 2);
  assert.equal(tracks.filter((t) => t.source === 'dub-mirror').length, 2);
  assert.ok(tracks.some((t) => t.source === 'live-dub' && t.languageCode === 'bn'));
  assert.ok(tracks.some((t) => t.source === 'live-dub' && t.languageCode === 'hi'));
  assert.ok(tracks.some((t) => t.source === 'live-dub' && t.languageCode === 'en'));
});

test('detectDubMirrorsFromQualities finds English, Hindi, Bangla, Urdu, Arabic, and Dual Audio dub mirrors accurately', () => {
  const mirrors = detectDubMirrorsFromQualities([
    {
      title: '1080p',
      serverList: [
        { title: 'StreamSB Dual Audio', serverId: 'm-dual' },
        { title: 'Pixeldrain Bangla Dub', serverId: 'm-bn' },
        { title: 'Vidhide Urdu Dub', serverId: 'm-ur' },
        { title: 'Mega Arabic Dub', serverId: 'm-ar' },
        { title: 'Gofile Raw', serverId: 'm-raw' },
      ],
    },
  ]);
  assert.equal(mirrors.length, 4);
  assert.deepEqual(
    mirrors.map((m) => m.languageCode),
    ['en', 'bn', 'ur', 'ar']
  );
});

test('computeDuckedVideoVolume smoothly ducks original anime BGM only while dub is speaking', () => {
  assert.equal(computeDuckedVideoVolume(0.8, false, true, 0.25), 0.8);
  assert.equal(computeDuckedVideoVolume(0.8, true, false, 0.25), 0.8);
  assert.equal(computeDuckedVideoVolume(0.8, true, true, 0.25), 0.2);
  assert.equal(computeDuckedVideoVolume(1.0, true, true, 0), 0);
});

test('normalizeTtsText and splitTtsChunks clean formatting tags and split long Bengali sentences cleanly', () => {
  const cleaned = normalizeTtsText(
    '[Note: sync -1.0s]\n{\\an8}<i>ক্যাপ্টেন, আমাদের এখনই হামলা করতে হবে!</i>\n♪ music ♪'
  );
  assert.equal(cleaned, 'ক্যাপ্টেন, আমাদের এখনই হামলা করতে হবে!');

  const longBengali =
    'হান্টার অ্যাসোসিয়েশন থেকে জরুরি ঘোষণা এসেছে। আজকের ডানজিয়ন গেটটি সাধারণ কোনো গেট নয়, এর ভেতরে অবিশ্বাস্য শক্তিশালী দানব লুকিয়ে আছে। তাই প্রত্যেক এস-র‍্যাঙ্ক হান্টারকে অবিলম্বে প্রস্তুত থাকতে বলা হয়েছে।';
  const chunks = splitTtsChunks(longBengali, 90);
  assert.ok(chunks.length >= 2);
  for (const ch of chunks) {
    assert.ok(ch.length <= 95);
  }
});

test('makeLiveDubAudioTrack & sanitizeAudioMixerPrefs handle arbitrary world languages and bounds', () => {
  const french = makeLiveDubAudioTrack('fr');
  assert.equal(french.source, 'live-dub');
  assert.equal(french.languageCode, 'fr');
  assert.equal(french.nativeLabel, 'Français');

  const prefs = sanitizeAudioMixerPrefs({
    preferredAudioLang: 'BN',
    autoDuck: true,
    originalDuckLevel: 9.5,
    dubVolume: 0.01,
    voiceSpeedBoost: 4,
  });
  assert.equal(prefs.preferredAudioLang, 'bn');
  assert.equal(prefs.originalDuckLevel, 0.85);
  assert.equal(prefs.dubVolume, 0.15);
  assert.equal(prefs.voiceSpeedBoost, 1.35);
});

test('computeAdaptiveCuePlaybackRate keeps short windows from cutting off longer dialogue while preserving base rate for roomy cues', () => {
  const roomy = computeAdaptiveCuePlaybackRate('Hello friend!', 4.0, 1.05);
  assert.equal(roomy, 1.05);

  const tight = computeAdaptiveCuePlaybackRate(
    'We must evacuate the dungeon immediately before the boss awakens!',
    1.8,
    1.05
  );
  assert.ok(tight > 1.05 && tight <= 1.52);
});
