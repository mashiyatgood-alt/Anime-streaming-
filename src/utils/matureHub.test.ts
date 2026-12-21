import assert from 'node:assert/strict';
import test from 'node:test';
import type { MediaItem } from '../types/media';
import {
  MATURE_HUB_HIDDEN_KEY,
  INCOGNITO_MODE_KEY,
  MATURE_HUB_TABS,
  canAccessMatureHub,
  filterAndSortMatureItems,
  isGenuineMatureHubItem,
  isSafeMatureCatalogItem,
  loadIncognitoMode,
  loadMatureHubHidden,
  mergeMatureCatalogPages,
  saveIncognitoMode,
  saveMatureHubHidden,
  shouldPersistActivity,
  shouldShowMatureNavLink,
  type StorageReaderWriter,
} from './matureHub';

function createMemoryStorage(): StorageReaderWriter {
  const map = new Map<string, string>();
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

function makeItem(overrides: Partial<MediaItem>): MediaItem {
  return {
    id: overrides.id || 'item-1',
    title: overrides.title || 'Sample Title',
    aliases: overrides.aliases || [],
    mediaType: overrides.mediaType || 'Anime',
    origin: overrides.origin || 'Japanese',
    year: overrides.year ?? 2022,
    status: overrides.status || 'Completed',
    studioOrAuthor: overrides.studioOrAuthor || 'Studio',
    rating: overrides.rating ?? 8.2,
    ratingCount: overrides.ratingCount ?? 1000,
    popularity: overrides.popularity ?? 500,
    genres: overrides.genres || ['Seinen', 'Psychological'],
    synopsis: overrides.synopsis || 'Synopsis',
    coverUrl: overrides.coverUrl || 'https://example.com/cover.jpg',
    bannerUrl: overrides.bannerUrl || 'https://example.com/banner.jpg',
    audioLanguages: overrides.audioLanguages || ['Japanese'],
    subtitleLanguages: overrides.subtitleLanguages || ['English'],
    resolutions: overrides.resolutions || ['1080p'],
    episodeCount: overrides.episodeCount ?? 12,
    chapterCount: overrides.chapterCount ?? 0,
    sourceLabel: overrides.sourceLabel || 'MAL Worldwide',
    isAdult: overrides.isAdult,
    contentRating: overrides.contentRating,
  };
}

test('MATURE_HUB_TABS defines all 5 sub-sections including Latest & News with expanded non-explicit genres', () => {
  assert.deepEqual(
    MATURE_HUB_TABS.map((t) => t.id),
    ['anime', 'manga', 'manhwa', 'romance', 'news']
  );
  assert.ok(MATURE_HUB_TABS[0].genres.includes('Ecchi'));
  assert.ok(MATURE_HUB_TABS[0].genres.includes('Harem'));
  assert.ok(MATURE_HUB_TABS[0].genres.includes('Comedy'));
  assert.ok(MATURE_HUB_TABS[1].genres.includes('Ecchi'));
  assert.ok(MATURE_HUB_TABS[1].genres.includes('Harem'));
  assert.ok(MATURE_HUB_TABS[2].genres.includes('Romance'));
  assert.ok(MATURE_HUB_TABS[2].genres.includes('Harem'));
  assert.ok(MATURE_HUB_TABS[3].genres.includes('Ecchi'));
  assert.ok(MATURE_HUB_TABS[3].genres.includes('Harem'));
  assert.ok(MATURE_HUB_TABS[4].genres.includes('Airing Now'));
  assert.ok(MATURE_HUB_TABS[4].genres.includes('Upcoming'));
  assert.ok(MATURE_HUB_TABS[4].genres.includes('Fresh Manga'));
  assert.ok(MATURE_HUB_TABS[4].genres.includes('Fresh Manhwa'));
});

test('isSafeMatureCatalogItem blocks explicit/pornographic/hentai/doujinshi entries', () => {
  assert.equal(isSafeMatureCatalogItem(makeItem({ title: 'Steins;Gate', isAdult: false })), true);
  assert.equal(isSafeMatureCatalogItem(makeItem({ title: 'Explicit Title', isAdult: true })), false);
  assert.equal(
    isSafeMatureCatalogItem(makeItem({ title: 'Adult Rated', contentRating: 'adult' })),
    false
  );
  assert.equal(
    isSafeMatureCatalogItem(makeItem({ title: 'Some Hentai OVA', genres: ['Hentai'] })),
    false
  );
  assert.equal(
    isSafeMatureCatalogItem(makeItem({ title: 'Haikyuu!! Unofficial Fanbook', genres: ['Comedy'] })),
    false
  );
  assert.equal(
    isSafeMatureCatalogItem(makeItem({ title: 'Secret Pornhwa Comic', genres: ['Romance'] })),
    false
  );
});

test('filterAndSortMatureItems filters by format, genre, dedupes, and sorts', () => {
  const items: MediaItem[] = [
    makeItem({ id: 'a1', title: 'Berserk', mediaType: 'Manga', rating: 9.5, popularity: 900, year: 1989, genres: ['Seinen', 'Dark Fantasy'] }),
    makeItem({ id: 'a2', title: 'berserk', mediaType: 'Manga', rating: 8.0, popularity: 200, year: 1990, genres: ['Seinen'] }),
    makeItem({ id: 'a3', title: 'Monster', mediaType: 'Manga', rating: 9.2, popularity: 700, year: 1994, genres: ['Seinen', 'Psychological'] }),
    makeItem({ id: 'a4', title: 'Solo Leveling', mediaType: 'Manhwa', origin: 'Korean', rating: 8.7, popularity: 999, year: 2018, genres: ['Action', 'Dark Fantasy'] }),
    makeItem({ id: 'a5', title: 'Steins;Gate', mediaType: 'Anime', rating: 9.1, popularity: 950, year: 2011, genres: ['Psychological', 'Thriller'] }),
    makeItem({ id: 'a6', title: 'Blocked Hentai', mediaType: 'Anime', isAdult: true, rating: 9.9, popularity: 9999 }),
  ];

  const manga = filterAndSortMatureItems(items, { tab: 'manga', genre: 'All', sort: 'popular' });
  assert.deepEqual(manga.map((m) => m.title), ['Berserk', 'Monster']);

  const psychManga = filterAndSortMatureItems(items, { tab: 'manga', genre: 'Psychological', sort: 'rating' });
  assert.deepEqual(psychManga.map((m) => m.title), ['Monster']);

  const manhwa = filterAndSortMatureItems(items, { tab: 'manhwa', sort: 'popular' });
  assert.deepEqual(manhwa.map((m) => m.title), ['Solo Leveling']);

  const anime = filterAndSortMatureItems(items, { tab: 'anime', sort: 'newest' });
  assert.deepEqual(anime.map((m) => m.title), ['Steins;Gate']);
});

test('nav link visibility, access gating, hide toggle, and incognito storage', () => {
  const store = createMemoryStorage();
  assert.equal(loadMatureHubHidden(store), false);
  saveMatureHubHidden(true, store);
  assert.equal(store.getItem(MATURE_HUB_HIDDEN_KEY), '1');
  assert.equal(loadMatureHubHidden(store), true);
  saveMatureHubHidden(false, store);
  assert.equal(loadMatureHubHidden(store), false);

  assert.equal(loadIncognitoMode(store), false);
  saveIncognitoMode(true, store);
  assert.equal(store.getItem(INCOGNITO_MODE_KEY), '1');
  assert.equal(loadIncognitoMode(store), true);
  saveIncognitoMode(false, store);
  assert.equal(loadIncognitoMode(store), false);

  assert.equal(shouldShowMatureNavLink({ isKidsMode: false, ageVerified18: false, matureHubHidden: false }), false);
  assert.equal(shouldShowMatureNavLink({ isKidsMode: false, ageVerified18: true, matureHubHidden: true }), false);
  assert.equal(shouldShowMatureNavLink({ isKidsMode: true, ageVerified18: true, matureHubHidden: false }), false);
  assert.equal(shouldShowMatureNavLink({ isKidsMode: false, ageVerified18: true, matureHubHidden: false }), true);

  assert.equal(canAccessMatureHub({ isKidsMode: true, ageVerified18: true }), 'kids_blocked');
  assert.equal(canAccessMatureHub({ isKidsMode: false, ageVerified18: false }), 'needs_verification');
  assert.equal(canAccessMatureHub({ isKidsMode: false, ageVerified18: true }), 'allowed');

  assert.equal(shouldPersistActivity({ incognitoMode: true }), false);
  assert.equal(shouldPersistActivity({ incognitoMode: false }), true);
});

test('mergeMatureCatalogPages appends new safe titles and deduplicates across pages', () => {
  const page1 = [
    makeItem({ id: 'a1', title: 'Monster', mediaType: 'Anime' }),
    makeItem({ id: 'a2', title: 'Steins;Gate', mediaType: 'Anime' }),
  ];
  const page2 = [
    makeItem({ id: 'a2', title: 'Steins;Gate', mediaType: 'Anime' }),
    makeItem({ id: 'a3', title: 'monster', mediaType: 'Anime' }),
    makeItem({ id: 'a4', title: 'Vinland Saga', mediaType: 'Anime' }),
    makeItem({ id: 'a5', title: 'Blocked Explicit', mediaType: 'Anime', isAdult: true }),
  ];

  const merged = mergeMatureCatalogPages(page1, page2);
  assert.equal(merged.addedCount, 1);
  assert.deepEqual(
    merged.items.map((m) => m.title),
    ['Monster', 'Steins;Gate', 'Vinland Saga']
  );
});

test('filterAndSortMatureItems prioritizes non-explicit suggestive R+ titles on popular sort', () => {
  const items: MediaItem[] = [
    makeItem({
      id: 'safe-high',
      title: 'Safe Seinen Series',
      mediaType: 'Anime',
      popularity: 10500,
      rating: 8.8,
      genres: ['Seinen'],
      contentRating: 'safe',
    }),
    makeItem({
      id: 'rplus-1',
      title: 'High School DxD',
      mediaType: 'Anime',
      popularity: 8800,
      rating: 7.4,
      genres: ['Ecchi', 'Harem'],
      contentRating: 'suggestive',
    }),
    makeItem({
      id: 'rplus-2',
      title: 'Prison School',
      mediaType: 'Anime',
      popularity: 9200,
      rating: 7.6,
      genres: ['Ecchi', 'Comedy'],
      contentRating: 'suggestive',
    }),
    makeItem({
      id: 'blocked-rx',
      title: 'Blocked Explicit OVA',
      mediaType: 'Anime',
      popularity: 99999,
      rating: 9.9,
      genres: ['Hentai'],
      contentRating: 'adult',
      isAdult: true,
    }),
  ];

  const popular = filterAndSortMatureItems(items, { tab: 'anime', genre: 'All', sort: 'popular' });
  assert.deepEqual(
    popular.map((m) => m.title),
    ['Prison School', 'High School DxD', 'Safe Seinen Series']
  );

  const byRating = filterAndSortMatureItems(items, { tab: 'anime', genre: 'All', sort: 'rating' });
  assert.deepEqual(
    byRating.map((m) => m.title),
    ['Safe Seinen Series', 'Prison School', 'High School DxD']
  );
});

test('isGenuineMatureHubItem blocks mainstream shonen leaks and generic Action/Adventure shows', () => {
  assert.equal(isGenuineMatureHubItem(makeItem({ title: 'One Piece', genres: ['Action', 'Adventure'], contentRating: 'suggestive' })), false);
  assert.equal(isGenuineMatureHubItem(makeItem({ title: 'Koisuru ONE PIECE', genres: ['Comedy', 'Romance'], contentRating: 'suggestive' })), false);
  assert.equal(isGenuineMatureHubItem(makeItem({ title: 'Naruto Shippuden', genres: ['Action', 'Ecchi'], contentRating: 'suggestive' })), false);
  assert.equal(isGenuineMatureHubItem(makeItem({ title: 'One Punch Man', genres: ['Seinen', 'Action'] })), false);
  assert.equal(isGenuineMatureHubItem(makeItem({ title: 'Jujutsu Kaisen', genres: ['Action', 'Horror'] })), false);
  assert.equal(isGenuineMatureHubItem(makeItem({ title: 'Generic Shonen Quest', genres: ['Action', 'Adventure'], contentRating: 'safe' })), false);
  assert.equal(isGenuineMatureHubItem(makeItem({ title: 'High School DxD', genres: ['Ecchi', 'Harem'], contentRating: 'suggestive' })), true);
});

test('filterAndSortMatureItems keeps news tab free of explicit and mainstream shonen leaks', () => {
  const mixed: MediaItem[] = [
    makeItem({ id: 'n1', title: 'New Ecchi Series', mediaType: 'Anime', year: 2026, genres: ['Ecchi', 'Comedy'], contentRating: 'suggestive' }),
    makeItem({ id: 'n2', title: 'One Piece New Arc', mediaType: 'Anime', year: 2026, genres: ['Action', 'Adventure'], contentRating: 'suggestive' }),
    makeItem({ id: 'n3', title: 'Explicit Leak', mediaType: 'Manga', year: 2026, genres: ['Hentai'], isAdult: true, contentRating: 'adult' }),
    makeItem({ id: 'n4', title: 'Fresh Mature Manhwa', mediaType: 'Manhwa', origin: 'Korean', year: 2026, genres: ['Romance', 'Drama'], contentRating: 'suggestive' }),
  ];
  const filtered = filterAndSortMatureItems(mixed, { tab: 'news', genre: 'All', sort: 'newest' });
  assert.deepEqual(
    filtered.map((m) => m.title),
    ['New Ecchi Series', 'Fresh Mature Manhwa']
  );
});
