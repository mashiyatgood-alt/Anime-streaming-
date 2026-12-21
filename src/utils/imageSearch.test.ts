import assert from 'node:assert/strict';
import test from 'node:test';
import type { MediaItem } from '../types/media';
import {
  buildMediaItemFromMatch,
  detectImageMagicMime,
  findCatalogMatchForScene,
  formatSceneTimestamp,
  isAllowedImageMime,
  isSafeImageSearchUrl,
  normalizeTraceMoeResults,
  sanitizeTraceMoeAssetUrl,
} from './imageSearch';

test('formatSceneTimestamp formats mm:ss and hh:mm:ss cleanly', () => {
  assert.equal(formatSceneTimestamp(0), '00:00');
  assert.equal(formatSceneTimestamp(65.9), '01:05');
  assert.equal(formatSceneTimestamp(3725), '1:02:05');
  assert.equal(formatSceneTimestamp(-10), '00:00');
});

test('isSafeImageSearchUrl allows public http(s) URLs and blocks private/metadata/unsafe schemes', () => {
  assert.equal(isSafeImageSearchUrl('https://example.com/scene.jpg'), true);
  assert.equal(isSafeImageSearchUrl('http://cdn.example.org/frame.png'), true);
  assert.equal(isSafeImageSearchUrl('javascript:alert(1)'), false);
  assert.equal(isSafeImageSearchUrl('data:image/png;base64,abc'), false);
  assert.equal(isSafeImageSearchUrl('http://localhost:3000/img.png'), false);
  assert.equal(isSafeImageSearchUrl('http://127.0.0.1/secret.png'), false);
  assert.equal(isSafeImageSearchUrl('http://169.254.169.254/latest/meta-data'), false);
  assert.equal(isSafeImageSearchUrl('http://10.0.0.5/internal.jpg'), false);
  assert.equal(isSafeImageSearchUrl('http://192.168.1.10/frame.jpg'), false);
  assert.equal(isSafeImageSearchUrl('http://172.16.0.1/frame.jpg'), false);
  assert.equal(isSafeImageSearchUrl('https://[::1]/frame.jpg'), false);
  assert.equal(isSafeImageSearchUrl('https://user:pass@example.com/frame.jpg'), false);
});

test('isAllowedImageMime and detectImageMagicMime validate real image headers', () => {
  assert.equal(isAllowedImageMime('image/jpeg'), true);
  assert.equal(isAllowedImageMime('image/png'), true);
  assert.equal(isAllowedImageMime('image/webp'), true);
  assert.equal(isAllowedImageMime('image/svg+xml'), false);
  assert.equal(isAllowedImageMime('text/html'), false);

  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const txt = new Uint8Array([0x3c, 0x73, 0x63, 0x72, 0x69, 0x70, 0x74, 0x3e, 0, 0, 0, 0]);
  assert.equal(detectImageMagicMime(png), 'image/png');
  assert.equal(detectImageMagicMime(jpg), 'image/jpeg');
  assert.equal(detectImageMagicMime(txt), null);
});

test('sanitizeTraceMoeAssetUrl strictly allows only https trace.moe asset hosts', () => {
  assert.equal(
    sanitizeTraceMoeAssetUrl('https://media.trace.moe/image/12345/frame.jpg?t=10'),
    'https://media.trace.moe/image/12345/frame.jpg?t=10'
  );
  assert.equal(sanitizeTraceMoeAssetUrl('http://media.trace.moe/image/1.jpg'), '');
  assert.equal(sanitizeTraceMoeAssetUrl('https://evil.example.com/image/1.jpg'), '');
});

test('normalizeTraceMoeResults sorts, dedupes, and gates adult matches', () => {
  const raw = [
    {
      anilist: { id: 101, title: { english: 'Steins;Gate', native: 'シュタインズ・ゲート' }, isAdult: false, synonyms: ['SG'] },
      episode: 1,
      from: 120,
      to: 124,
      similarity: 0.9124,
      image: 'https://media.trace.moe/image/101/a.jpg',
      video: 'https://media.trace.moe/video/101/a.mp4',
    },
    {
      anilist: { id: 101, title: { english: 'Steins;Gate' }, isAdult: false },
      episode: 1,
      from: 122,
      to: 125,
      similarity: 0.89,
      image: 'https://media.trace.moe/image/101/b.jpg',
    },
    {
      anilist: { id: 202, title: { english: 'Explicit Entry' }, isAdult: true },
      episode: 1,
      from: 10,
      to: 12,
      similarity: 0.98,
      image: 'https://media.trace.moe/image/202/a.jpg',
    },
    {
      anilist: { id: 303, title: { romaji: 'Vinland Saga' }, isAdult: false },
      episode: 4,
      from: 500,
      to: 503,
      similarity: 0.9551,
      image: 'https://media.trace.moe/image/303/a.jpg',
    },
  ];

  const sfw = normalizeTraceMoeResults(raw, { includeAdult: false });
  assert.deepEqual(
    sfw.map((m) => m.title),
    ['Vinland Saga', 'Steins;Gate']
  );
  assert.equal(sfw[0].formattedTime, '08:20 – 08:23');
  assert.equal(sfw[0].similarity, 95.5);

  const verified = normalizeTraceMoeResults(raw, { includeAdult: true });
  assert.equal(verified.length, 3);
  assert.equal(verified[0].title, 'Explicit Entry');
});

test('findCatalogMatchForScene and buildMediaItemFromMatch map cleanly to MediaItem', () => {
  const sampleCatalog: MediaItem[] = [
    {
      id: 'al-9253',
      title: 'Steins;Gate',
      aliases: ['SG'],
      mediaType: 'Anime',
      origin: 'Japanese',
      year: 2011,
      status: 'Completed',
      studioOrAuthor: 'White Fox',
      rating: 9.1,
      ratingCount: 10000,
      popularity: 10000,
      genres: ['Sci-Fi', 'Thriller'],
      synopsis: 'Time travel thriller',
      coverUrl: 'https://example.com/sg.jpg',
      bannerUrl: 'https://example.com/sg-b.jpg',
      audioLanguages: ['Japanese'],
      subtitleLanguages: ['English'],
      resolutions: ['1080p'],
      episodeCount: 24,
      chapterCount: 0,
      sourceLabel: 'Catalog',
    },
  ];

  const [match] = normalizeTraceMoeResults([
    {
      anilist: { id: 9253, title: { english: 'Steins;Gate' }, isAdult: false },
      episode: 12,
      from: 615,
      to: 618,
      similarity: 0.94,
      image: 'https://media.trace.moe/image/9253/f.jpg',
    },
  ]);

  assert.equal(findCatalogMatchForScene(match, sampleCatalog)?.id, 'al-9253');

  const fallback = buildMediaItemFromMatch(match);
  assert.equal(fallback.id, 'al-9253');
  assert.equal(fallback.mediaType, 'Anime');
  assert.equal(fallback.isAdult, false);
});
