import type { MediaItem, MediaType } from '../types/media';
import { isAdultMediaItem } from './ageVerification';

export const RECENT_SEARCHES_STORAGE_KEY = 'soraka_recent_searches_v1';
export const MAX_RECENT_SEARCHES = 8;

export const TRENDING_SEARCH_TERMS: readonly string[] = [
  'One Piece',
  'Solo Leveling',
  'Jujutsu Kaisen',
  'Attack on Titan',
  'Demon Slayer',
  'Chainsaw Man',
  'Naruto',
  'Bleach',
];

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function getRecentSearches(storage?: StorageLike | null): string[] {
  const store = resolveStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(RECENT_SEARCHES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry) => String(entry || '').trim())
      .filter((entry) => entry.length >= 2)
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

export function recordRecentSearch(
  query: string,
  storage?: StorageLike | null
): string[] {
  const clean = query.trim().replace(/\s+/g, ' ');
  const existing = getRecentSearches(storage);
  if (clean.length < 2) return existing;

  const store = resolveStorage(storage);
  if (store) {
    try {
      if (store.getItem('soraka_incognito_mode_v1') === '1') {
        return existing;
      }
    } catch {
      // ignore storage errors
    }
  }

  const lower = clean.toLowerCase();
  const next = [
    clean,
    ...existing.filter((item) => item.toLowerCase() !== lower),
  ].slice(0, MAX_RECENT_SEARCHES);

  if (store) {
    try {
      store.setItem(RECENT_SEARCHES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function removeRecentSearch(
  query: string,
  storage?: StorageLike | null
): string[] {
  const lower = query.trim().toLowerCase();
  const next = getRecentSearches(storage).filter(
    (item) => item.toLowerCase() !== lower
  );
  const store = resolveStorage(storage);
  if (store) {
    try {
      store.setItem(RECENT_SEARCHES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function clearRecentSearches(storage?: StorageLike | null): string[] {
  const store = resolveStorage(storage);
  if (store) {
    try {
      store.removeItem(RECENT_SEARCHES_STORAGE_KEY);
    } catch {
      // Ignore storage quota errors
    }
  }
  return [];
}

/**
 * Fast, synchronous local suggestion ranker for 1+ character queries so typing
 * even a single letter ("a", "o", "s") immediately surfaces top matches at 60fps
 * without blocking the main thread or hitting external APIs.
 */
export function buildInstantSuggestions(
  catalog: MediaItem[],
  rawQuery: string,
  options?: {
    limit?: number;
    includeAdult?: boolean;
    mediaTypes?: MediaType[];
  }
): MediaItem[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];

  const limit = options?.limit ?? 6;
  const includeAdult = Boolean(options?.includeAdult);
  const typeSet =
    options?.mediaTypes && options.mediaTypes.length > 0
      ? new Set(options.mediaTypes)
      : null;

  const terms = q.split(/\s+/).filter(Boolean);
  const scored: Array<{ item: MediaItem; score: number }> = [];
  const seenKeys = new Set<string>();

  for (const item of catalog) {
    if (!includeAdult && isAdultMediaItem(item)) continue;
    if (typeSet && !typeSet.has(item.mediaType)) continue;

    const dedupeKey = `${item.mediaType}:${item.title.trim().toLowerCase()}`;
    if (seenKeys.has(dedupeKey)) continue;

    const titleLower = item.title.toLowerCase();
    const nativeLower = (item.nativeTitle || '').toLowerCase();
    const aliasesLower = (item.aliases || []).map((a) => a.toLowerCase());

    let score = 0;
    if (titleLower === q || nativeLower === q || aliasesLower.includes(q)) {
      score = 200;
    } else if (
      titleLower.startsWith(q) ||
      aliasesLower.some((a) => a.startsWith(q))
    ) {
      score = 140;
    } else if (
      titleLower.includes(q) ||
      nativeLower.includes(q) ||
      aliasesLower.some((a) => a.includes(q))
    ) {
      score = 90;
    } else if (
      terms.length > 1 &&
      terms.every(
        (t) =>
          titleLower.includes(t) ||
          nativeLower.includes(t) ||
          aliasesLower.some((a) => a.includes(t))
      )
    ) {
      score = 75;
    } else {
      continue;
    }

    seenKeys.add(dedupeKey);
    scored.push({
      item,
      score: score + Math.min(25, (item.popularity || 0) / 40),
    });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (b.item.popularity || 0) - (a.item.popularity || 0);
  });

  return scored.slice(0, limit).map((s) => s.item);
}

/**
 * Picks a top-rated SFW title for the "Surprise Me" discovery feature.
 */
export function pickSurpriseMedia(
  catalog: MediaItem[],
  options?: {
    genre?: string;
    mediaTypes?: MediaType[];
    excludeId?: string | null;
    randomFn?: () => number;
  }
): MediaItem | null {
  const genreLower =
    options?.genre && options.genre !== 'All'
      ? options.genre.trim().toLowerCase()
      : null;
  const typeSet =
    options?.mediaTypes && options.mediaTypes.length > 0
      ? new Set(options.mediaTypes)
      : null;

  const baseSafe = catalog.filter((item) => {
    if (isAdultMediaItem(item)) return false;
    if (typeSet && !typeSet.has(item.mediaType)) return false;
    return true;
  });

  if (baseSafe.length === 0) return null;

  let pool = genreLower
    ? baseSafe.filter((item) =>
        item.genres.some((g) => g.toLowerCase() === genreLower)
      )
    : baseSafe;
  if (pool.length === 0) pool = baseSafe;

  if (options?.excludeId && pool.length > 1) {
    const withoutCurrent = pool.filter((item) => item.id !== options.excludeId);
    if (withoutCurrent.length > 0) pool = withoutCurrent;
  }

  // Favor top-rated / popular entries (top 60% of pool, min 8 items)
  const ranked = [...pool].sort(
    (a, b) => b.rating * 10 + (b.popularity || 0) / 50 - (a.rating * 10 + (a.popularity || 0) / 50)
  );
  const topSlice = ranked.slice(0, Math.max(8, Math.ceil(ranked.length * 0.6)));
  const rand = options?.randomFn ? options.randomFn() : Math.random();
  const clamped = Math.min(0.999999, Math.max(0, Number.isFinite(rand) ? rand : 0));
  return topSlice[Math.floor(clamped * topSlice.length)] || topSlice[0] || null;
}

export interface TimedCache<T> {
  get(key: string): T | null;
  set(key: string, value: T): void;
  clear(): void;
  size(): number;
}

/**
 * Lightweight bounded TTL LRU cache used both on the Express search backend
 * and on the client search view so repeated queries resolve in <20ms.
 */
export function createTimedSearchCache<T>(
  maxEntries = 140,
  ttlMs = 6 * 60 * 1000,
  nowFn: () => number = () => Date.now()
): TimedCache<T> {
  const store = new Map<string, { value: T; expiresAt: number }>();

  return {
    get(key: string): T | null {
      const entry = store.get(key);
      if (!entry) return null;
      if (nowFn() > entry.expiresAt) {
        store.delete(key);
        return null;
      }
      // Refresh recency (LRU)
      store.delete(key);
      store.set(key, entry);
      return entry.value;
    },
    set(key: string, value: T): void {
      if (store.has(key)) store.delete(key);
      store.set(key, { value, expiresAt: nowFn() + ttlMs });
      while (store.size > maxEntries) {
        const oldestKey = store.keys().next().value;
        if (oldestKey === undefined) break;
        store.delete(oldestKey);
      }
    },
    clear(): void {
      store.clear();
    },
    size(): number {
      return store.size;
    },
  };
}

/**
 * Races an async provider promise against a strict millisecond budget so a single
 * hanging external scraper can NEVER stall universal search for 6-15 seconds.
 */
export function withSearchTimeBudget<T>(
  promise: Promise<T>,
  budgetMs: number,
  fallbackValue: T
): Promise<T> {
  return new Promise<T>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallbackValue);
      }
    }, Math.max(100, budgetMs));

    promise
      .then((val) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(val);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(fallbackValue);
        }
      });
  });
}

export type ReaderWarmTint = 'off' | 'warm' | 'sepia';
export type ReaderAutoScrollSpeed = 0 | 1 | 2 | 3;

export function buildReaderEyeCareFilter(
  brightnessPercent: number,
  warmTint: ReaderWarmTint
): string {
  const safeBrightness = Math.min(120, Math.max(45, Math.round(brightnessPercent)));
  if (warmTint === 'warm') {
    return `brightness(${safeBrightness}%) sepia(22%) saturate(92%)`;
  }
  if (warmTint === 'sepia') {
    return `brightness(${safeBrightness}%) sepia(46%) contrast(94%)`;
  }
  return `brightness(${safeBrightness}%)`;
}

export function getAutoScrollPixelsPerFrame(speed: ReaderAutoScrollSpeed): number {
  if (speed === 1) return 0.9;
  if (speed === 2) return 1.85;
  if (speed === 3) return 3.2;
  return 0;
}
