import type { MediaItem } from '../types/media';
import { makeOfflineChapterKey } from './collections';
import { buildProxyImageUrl } from './mangaMapper';
import { requestPersistentDeviceStorage } from './offlineVault';

const OFFLINE_INDEX_KEY = 'soraka_offline_chapters_v1';
const OFFLINE_CACHE_NAME = 'soraka-offline-chapters-v1';
const WORKBOX_MANGA_CACHE_NAME = 'soraka-manga-pages-cache';

export interface OfflineChapterRecord {
  key: string;
  mediaId: string;
  title: string;
  mediaType: MediaItem['mediaType'];
  origin: MediaItem['origin'];
  coverUrl: string;
  chapterNumber: number;
  chapterTitle: string;
  pages: string[];
  bytesCached?: number;
  savedAtMs: number;
}

export function listOfflineChapters(): OfflineChapterRecord[] {
  try {
    const raw = localStorage.getItem(OFFLINE_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.sort((a, b) => (b.savedAtMs || 0) - (a.savedAtMs || 0))
      : [];
  } catch {
    return [];
  }
}

export function isChapterSavedOffline(mediaId: string, chapterNumber: number): boolean {
  const key = makeOfflineChapterKey(mediaId, chapterNumber);
  return listOfflineChapters().some((r) => r.key === key);
}

export function canReadChapterOffline(
  mediaId: string,
  chapterNumber: number,
  isOnline: boolean
): boolean {
  if (isOnline) return false;
  return isChapterSavedOffline(mediaId, chapterNumber);
}

export function hasOfflineChaptersAccess(isOnline: boolean): boolean {
  if (isOnline) return false;
  return listOfflineChapters().length > 0;
}

export function getOfflineChapterPages(mediaId: string, chapterNumber: number): string[] | null {
  const key = makeOfflineChapterKey(mediaId, chapterNumber);
  const found = listOfflineChapters().find((r) => r.key === key);
  return found && found.pages.length > 0 ? found.pages : null;
}

export async function resolveOfflineChapterPages(urls: string[]): Promise<string[]> {
  if (typeof window === 'undefined' || !('caches' in window) || urls.length === 0) {
    return urls;
  }
  try {
    const cache = await window.caches.open(OFFLINE_CACHE_NAME);
    const workboxCache = await window.caches.open(WORKBOX_MANGA_CACHE_NAME).catch(() => null);
    return await Promise.all(
      urls.map(async (url) => {
        if (url.startsWith('blob:') || url.startsWith('data:')) return url;
        const match =
          (await cache.match(url)) ||
          (workboxCache ? await workboxCache.match(url) : undefined);
        if (!match) return url;
        const blob = await match.blob();
        if (blob.size === 0) return url;
        return URL.createObjectURL(blob);
      })
    );
  } catch {
    return urls;
  }
}

export async function saveChapterOffline(params: {
  item: MediaItem;
  chapterNumber: number;
  chapterTitle: string;
  pages: string[];
}): Promise<OfflineChapterRecord> {
  const { item, chapterNumber, chapterTitle, pages } = params;
  const key = makeOfflineChapterKey(item.id, chapterNumber);
  const previous = listOfflineChapters().find((r) => r.key === key);
  const cleanIncomingPages = pages
    .filter((u) => typeof u === 'string' && u.trim().length > 0 && !u.startsWith('blob:'))
    .map((u) => (u.startsWith('http://') || u.startsWith('https://') ? buildProxyImageUrl(u) : u));
  const canonicalPages =
    cleanIncomingPages.length > 0
      ? cleanIncomingPages
      : previous?.pages && previous.pages.length > 0
        ? previous.pages
        : pages;
  const canonicalCoverUrl =
    item.coverUrl && (item.coverUrl.startsWith('http://') || item.coverUrl.startsWith('https://'))
      ? buildProxyImageUrl(item.coverUrl)
      : item.coverUrl;

  let bytesCached = 0;

  void requestPersistentDeviceStorage();

  // Fetch & store binary blobs locally in device CacheStorage so pages load offline & meter reports real bytes
  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cache = await window.caches.open(OFFLINE_CACHE_NAME);
      const urlsToCache = canonicalCoverUrl
        ? [canonicalCoverUrl, ...canonicalPages.slice(0, 80)]
        : canonicalPages.slice(0, 80);
      const BATCH_SIZE = 5;
      for (let i = 0; i < urlsToCache.length; i += BATCH_SIZE) {
        const chunk = urlsToCache.slice(i, i + BATCH_SIZE);
        await Promise.allSettled(
          chunk.map(async (url) => {
            if (!url || url.startsWith('blob:')) return;
            const matched = await cache.match(url);
            if (matched) {
              const b = await matched.clone().blob().catch(() => null);
              if (b) bytesCached += b.size;
              return;
            }
            const fetchUrl =
              url.startsWith('http://') || url.startsWith('https://')
                ? buildProxyImageUrl(url)
                : url;
            const res = await fetch(fetchUrl);
            if (!res.ok) return;
            const blob = await res.blob();
            if (blob.size > 0) {
              bytesCached += blob.size;
              await cache.put(
                url,
                new Response(blob, {
                  status: 200,
                  headers: { 'Content-Type': blob.type || 'image/jpeg' },
                })
              );
            }
          })
        );
      }
    } catch {
      // CacheStorage may be restricted in non-HTTPS contexts; keep localStorage index
    }
  }

  const record: OfflineChapterRecord = {
    key,
    mediaId: item.id,
    title: item.title,
    mediaType: item.mediaType,
    origin: item.origin,
    coverUrl: canonicalCoverUrl || item.coverUrl,
    chapterNumber,
    chapterTitle,
    pages: canonicalPages,
    bytesCached: bytesCached || previous?.bytesCached,
    savedAtMs: Date.now(),
  };

  const existing = listOfflineChapters().filter((r) => r.key !== key);
  localStorage.setItem(OFFLINE_INDEX_KEY, JSON.stringify([record, ...existing].slice(0, 60)));
  return record;
}

export async function removeOfflineChapter(mediaId: string, chapterNumber: number): Promise<void> {
  const key = makeOfflineChapterKey(mediaId, chapterNumber);
  const current = listOfflineChapters();
  const target = current.find((r) => r.key === key);
  const remaining = current.filter((r) => r.key !== key);
  localStorage.setItem(OFFLINE_INDEX_KEY, JSON.stringify(remaining));

  if (target && typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cache = await window.caches.open(OFFLINE_CACHE_NAME);
      await Promise.allSettled(target.pages.map((u) => cache.delete(u)));
    } catch {
      // Ignore cache delete failure
    }
  }
}
