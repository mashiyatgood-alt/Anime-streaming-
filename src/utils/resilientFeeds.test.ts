import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSeedHomeFeed,
  buildSeedMangaFeed,
  getSeedInfiniteItems,
  mergeHomeFeedWithFallback,
  mergeMangaFeedWithFallback,
} from './resilientFeeds';

test('seed home and manga feeds always provide populated shelves', () => {
  const home = buildSeedHomeFeed();
  assert.ok(home.trending.length > 0, 'home trending should be populated');
  assert.ok(home.ongoing.length > 0, 'home ongoing should be populated');
  assert.ok(home.completed.length > 0, 'home completed should be populated');
  assert.ok(home.manga.length > 0, 'home manga shelf should be populated');

  const manga = buildSeedMangaFeed();
  assert.ok(manga.trending.length > 0, 'manga trending should be populated');
  assert.ok(manga.latestReleases.length > 0, 'manga latestReleases should be populated');
  assert.ok(manga.manhwa.length > 0, 'manhwa shelf should be populated');
  assert.ok(manga.manga.length > 0, 'manga shelf should be populated');
  assert.ok(manga.manhua.length > 0, 'manhua shelf should be populated');
  assert.ok(manga.comics.length > 0, 'comics shelf should be populated');

  assert.ok(getSeedInfiniteItems('anime').length >= 10);
  assert.ok(getSeedInfiniteItems('manga').length >= 10);
});

test('mergeHomeFeedWithFallback never overwrites populated data with empty arrays', () => {
  const previous = buildSeedHomeFeed();
  const customTrending = [{ ...previous.trending[0], id: 'custom-tr-1', title: 'Live Hero Title' }];

  const merged = mergeHomeFeedWithFallback(
    {
      trending: customTrending,
      ongoing: [],
      completed: [],
      manga: [],
      sources: ['Live'],
    },
    previous
  );

  assert.equal(merged.trending[0].id, 'custom-tr-1');
  assert.equal(merged.ongoing.length, previous.ongoing.length);
  assert.equal(merged.completed.length, previous.completed.length);
  assert.equal(merged.manga.length, previous.manga.length);
});

test('mergeMangaFeedWithFallback preserves valid previous sections when partial or empty payload arrives', () => {
  const previous = buildSeedMangaFeed();
  const freshManhwa = [{ ...previous.manhwa[0], id: 'live-mw-1', title: 'Solo Leveling Arise' }];

  const merged = mergeMangaFeedWithFallback(
    {
      trending: [],
      latestReleases: [],
      manhwa: freshManhwa,
      manga: [],
      manhua: [],
      comics: [],
    },
    previous
  );

  assert.equal(merged.manhwa[0].id, 'live-mw-1');
  assert.equal(merged.trending.length, previous.trending.length);
  assert.equal(merged.latestReleases.length, previous.latestReleases.length);
  assert.equal(merged.manga.length, previous.manga.length);
  assert.equal(merged.manhua.length, previous.manhua.length);
  assert.equal(merged.comics.length, previous.comics.length);
});
