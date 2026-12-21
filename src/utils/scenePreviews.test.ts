import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAnimePreviewStills,
  buildMangaPreviewPanels,
  extractMalIdFromItem,
  isPreviewAllowedForMedia,
  isSafePreviewImageUrl,
  pickSpreadIndices,
  resolveNextPreviewIndex,
} from './scenePreviews.ts';

test('isSafePreviewImageUrl blocks explicit/junk URLs and accepts clean stills/proxies', () => {
  assert.equal(isSafePreviewImageUrl('https://media.kitsu.app/episodes/thumbnails/123/original.jpg'), true);
  assert.equal(isSafePreviewImageUrl('/api/manga/image?url=https%3A%2F%2Fcdn.example.com%2F1.webp'), true);
  assert.equal(isSafePreviewImageUrl('https://example.com/favicon.svg'), false);
  assert.equal(isSafePreviewImageUrl('https://nhentai.net/galleries/1/1.jpg'), false);
  assert.equal(isSafePreviewImageUrl(''), false);
});

test('extractMalIdFromItem extracts numeric MAL IDs cleanly', () => {
  assert.equal(extractMalIdFromItem('mal-11617'), 11617);
  assert.equal(extractMalIdFromItem('custom-1', '269'), 269);
  assert.equal(extractMalIdFromItem('ck-solo-leveling'), null);
});

test('buildAnimePreviewStills prioritizes episode stills, deduplicates, and caps at 6', () => {
  const stills = buildAnimePreviewStills(
    [
      { url: 'https://cdn.myanimelist.net/images/anime/1/poster.jpg', priority: 10, caption: 'Cover' },
      { url: 'https://media.kitsu.app/episodes/1/original.jpg', priority: 90, caption: 'Ep. 1 Still' },
      { url: 'https://media.kitsu.app/episodes/1/small_original.jpg', priority: 40, caption: 'Duplicate Ep 1' },
      { url: 'https://media.kitsu.app/episodes/2/original.jpg', priority: 88, caption: 'Ep. 2 Still' },
      { url: 'https://media.kitsu.app/episodes/3/original.jpg', priority: 86, caption: 'Ep. 3 Still' },
      { url: 'https://cdn.myanimelist.net/images/anime/4/pic4.jpg', priority: 70, caption: 'Key Visual' },
      { url: 'https://cdn.myanimelist.net/images/anime/5/pic5.jpg', priority: 68, caption: 'Action Frame' },
      { url: 'https://cdn.myanimelist.net/images/anime/6/pic6.jpg', priority: 66, caption: 'Finale Frame' },
    ],
    'High School DxD',
    { maxCount: 6, isMature: true }
  );

  assert.equal(stills.length, 6);
  assert.equal(stills[0].caption, 'Ep. 1 Still');
  assert.ok(stills[0].imageUrl.startsWith('/api/image-proxy?'));
  assert.equal(stills.some((s) => s.caption === 'Duplicate Ep 1'), false);
});

test('pickSpreadIndices and buildMangaPreviewPanels skip cover/credit pages and pick 6 evenly spaced panels', () => {
  const indices = pickSpreadIndices(24, 6);
  assert.equal(indices.length, 6);
  assert.equal(indices[0] >= 1, true);
  assert.equal(indices[indices.length - 1] <= 22, true);

  const pages = Array.from({ length: 18 }, (_, i) =>
    i === 17
      ? 'https://cdn.example.com/solo/credits_recruit.jpg'
      : `https://cdn.example.com/solo/page_${i + 1}.webp`
  );
  const panels = buildMangaPreviewPanels(pages, 'Solo Leveling', 1, { maxCount: 6 });
  assert.equal(panels.length, 6);
  assert.equal(panels[0].aspect, 'portrait');
  assert.equal(panels.some((p) => p.imageUrl.includes('credits_recruit')), false);
});

test('resolveNextPreviewIndex wraps forward and backward safely', () => {
  assert.equal(resolveNextPreviewIndex(0, 6, -1), 5);
  assert.equal(resolveNextPreviewIndex(5, 6, 1), 0);
  assert.equal(resolveNextPreviewIndex(2, 6, 1), 3);
});

test('isPreviewAllowedForMedia allows mature ecchi/seinen while blocking explicit hentai/erotica', () => {
  assert.equal(isPreviewAllowedForMedia('High School DxD', ['Action', 'Ecchi'], 'suggestive'), true);
  assert.equal(isPreviewAllowedForMedia('Overflow (Uncensored)', ['Hentai', 'Erotica'], 'erotica'), false);
  assert.equal(isPreviewAllowedForMedia('Explicit Porn Manga', ['Manga'], 'pornographic'), false);
});
