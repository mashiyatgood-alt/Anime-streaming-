import {
  SEED_COMPLETED_ANIME,
  SEED_MANGA_ITEMS,
  SEED_ONGOING_ANIME,
} from '../data/catalog';
import type { MediaItem } from '../types/media';

export interface HomeFeedSnapshot {
  trending: MediaItem[];
  ongoing: MediaItem[];
  completed: MediaItem[];
  manga: MediaItem[];
  updatedAt?: string;
  sources?: string[];
  cachedAtMs?: number;
}

export interface MangaFeedSnapshot {
  trending: MediaItem[];
  latestReleases: MediaItem[];
  manhwa: MediaItem[];
  manga: MediaItem[];
  manhua: MediaItem[];
  comics: MediaItem[];
  updatedAt?: string;
  sources?: string[];
  cachedAtMs?: number;
}

export const HOME_FEED_CACHE_KEY = 'soraka_home_feed_cache_v1';
export const MANGA_FEED_CACHE_KEY = 'soraka_manga_feed_cache_v1';
export const INFINITE_ANIME_CACHE_KEY = 'soraka_infinite_anime_p1_v1';
export const INFINITE_MANGA_CACHE_KEY = 'soraka_infinite_manga_p1_v1';

function isValidItemList(val: unknown): val is MediaItem[] {
  return (
    Array.isArray(val) &&
    val.length > 0 &&
    val.every((x) => Boolean(x && typeof x === 'object' && typeof (x as MediaItem).id === 'string' && typeof (x as MediaItem).title === 'string'))
  );
}

export function buildSeedHomeFeed(): HomeFeedSnapshot {
  return {
    trending: SEED_ONGOING_ANIME.slice(0, 5),
    ongoing: SEED_ONGOING_ANIME,
    completed: SEED_COMPLETED_ANIME,
    manga: SEED_MANGA_ITEMS.slice(0, 12),
    sources: ['Soraka Built-in Catalog'],
  };
}

export function buildSeedMangaFeed(): MangaFeedSnapshot {
  const manhwa = SEED_MANGA_ITEMS.filter((m) => m.mediaType === 'Manhwa');
  const manga = SEED_MANGA_ITEMS.filter((m) => m.mediaType === 'Manga');
  const manhua = SEED_MANGA_ITEMS.filter((m) => m.mediaType === 'Manhua');
  const comics = SEED_MANGA_ITEMS.filter((m) => m.mediaType === 'Comic');
  return {
    trending: SEED_MANGA_ITEMS.slice(0, 6),
    latestReleases: SEED_MANGA_ITEMS.slice(0, 12),
    manhwa: manhwa.length > 0 ? manhwa : SEED_MANGA_ITEMS.slice(0, 4),
    manga: manga.length > 0 ? manga : SEED_MANGA_ITEMS.slice(0, 4),
    manhua: manhua.length > 0 ? manhua : SEED_MANGA_ITEMS.slice(0, 3),
    comics: comics.length > 0 ? comics : SEED_MANGA_ITEMS.slice(0, 2),
    sources: ['Soraka Built-in Catalog'],
  };
}

export function getSeedInfiniteItems(kind: 'anime' | 'manga'): MediaItem[] {
  return kind === 'manga'
    ? SEED_MANGA_ITEMS
    : [...SEED_ONGOING_ANIME, ...SEED_COMPLETED_ANIME];
}

export function mergeHomeFeedWithFallback(
  incoming: Partial<HomeFeedSnapshot> | null | undefined,
  previous?: Partial<HomeFeedSnapshot> | null
): HomeFeedSnapshot {
  const seed = buildSeedHomeFeed();
  const pick = (a: unknown, b: unknown, fallback: MediaItem[]): MediaItem[] =>
    isValidItemList(a) ? a : isValidItemList(b) ? b : fallback;

  return {
    trending: pick(incoming?.trending, previous?.trending, seed.trending),
    ongoing: pick(incoming?.ongoing, previous?.ongoing, seed.ongoing),
    completed: pick(incoming?.completed, previous?.completed, seed.completed),
    manga: pick(incoming?.manga, previous?.manga, seed.manga),
    updatedAt: incoming?.updatedAt || previous?.updatedAt,
    sources:
      Array.isArray(incoming?.sources) && incoming.sources.length > 0
        ? incoming.sources
        : Array.isArray(previous?.sources) && previous.sources.length > 0
          ? previous.sources
          : seed.sources,
    cachedAtMs: incoming?.cachedAtMs || previous?.cachedAtMs,
  };
}

export function mergeMangaFeedWithFallback(
  incoming: Partial<MangaFeedSnapshot> | null | undefined,
  previous?: Partial<MangaFeedSnapshot> | null
): MangaFeedSnapshot {
  const seed = buildSeedMangaFeed();
  const pick = (a: unknown, b: unknown, fallback: MediaItem[]): MediaItem[] =>
    isValidItemList(a) ? a : isValidItemList(b) ? b : fallback;

  return {
    trending: pick(incoming?.trending, previous?.trending, seed.trending),
    latestReleases: pick(incoming?.latestReleases, previous?.latestReleases, seed.latestReleases),
    manhwa: pick(incoming?.manhwa, previous?.manhwa, seed.manhwa),
    manga: pick(incoming?.manga, previous?.manga, seed.manga),
    manhua: pick(incoming?.manhua, previous?.manhua, seed.manhua),
    comics: pick(incoming?.comics, previous?.comics, seed.comics),
    updatedAt: incoming?.updatedAt || previous?.updatedAt,
    sources:
      Array.isArray(incoming?.sources) && incoming.sources.length > 0
        ? incoming.sources
        : Array.isArray(previous?.sources) && previous.sources.length > 0
          ? previous.sources
          : seed.sources,
    cachedAtMs: incoming?.cachedAtMs || previous?.cachedAtMs,
  };
}

function readJsonStorage<T>(key: string): T | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJsonStorage(key: string, value: unknown): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function getInitialHomeFeedSnapshot(): HomeFeedSnapshot {
  const cached = readJsonStorage<HomeFeedSnapshot>(HOME_FEED_CACHE_KEY);
  return mergeHomeFeedWithFallback(cached);
}

export function saveHomeFeedCache(incoming: Partial<HomeFeedSnapshot>): HomeFeedSnapshot | null {
  const prev = readJsonStorage<HomeFeedSnapshot>(HOME_FEED_CACHE_KEY);
  const hasRealContent =
    isValidItemList(incoming.ongoing) ||
    isValidItemList(incoming.completed) ||
    isValidItemList(incoming.manga) ||
    isValidItemList(incoming.trending);
  if (!hasRealContent) return null;

  const merged = mergeHomeFeedWithFallback(
    { ...incoming, cachedAtMs: Date.now() },
    prev
  );
  writeJsonStorage(HOME_FEED_CACHE_KEY, merged);
  return merged;
}

export function getInitialMangaFeedSnapshot(): MangaFeedSnapshot {
  const cached = readJsonStorage<MangaFeedSnapshot>(MANGA_FEED_CACHE_KEY);
  return mergeMangaFeedWithFallback(cached);
}

export function saveMangaFeedCache(incoming: Partial<MangaFeedSnapshot>): MangaFeedSnapshot | null {
  const prev = readJsonStorage<MangaFeedSnapshot>(MANGA_FEED_CACHE_KEY);
  const hasRealContent =
    isValidItemList(incoming.latestReleases) ||
    isValidItemList(incoming.manhwa) ||
    isValidItemList(incoming.manga) ||
    isValidItemList(incoming.manhua) ||
    isValidItemList(incoming.trending);
  if (!hasRealContent) return null;

  const merged = mergeMangaFeedWithFallback(
    { ...incoming, cachedAtMs: Date.now() },
    prev
  );
  writeJsonStorage(MANGA_FEED_CACHE_KEY, merged);
  return merged;
}

export function getInitialInfiniteSnapshot(kind: 'anime' | 'manga'): MediaItem[] {
  const key = kind === 'manga' ? INFINITE_MANGA_CACHE_KEY : INFINITE_ANIME_CACHE_KEY;
  const cached = readJsonStorage<{ items?: MediaItem[] }>(key);
  if (isValidItemList(cached?.items)) {
    return cached.items.slice(0, 48);
  }
  return getSeedInfiniteItems(kind);
}

export function saveInfiniteSnapshot(kind: 'anime' | 'manga', items: MediaItem[]): void {
  if (!isValidItemList(items)) return;
  const key = kind === 'manga' ? INFINITE_MANGA_CACHE_KEY : INFINITE_ANIME_CACHE_KEY;
  writeJsonStorage(key, { items: items.slice(0, 36), cachedAtMs: Date.now() });
}
