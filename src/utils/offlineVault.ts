import type { MediaItem } from '../types/media';
import type { TimedLine } from './episodeHelpers';

export const OFFLINE_EPISODES_KEY = 'soraka_offline_episodes_v1';
export const OFFLINE_VIDEO_CACHE_NAME = 'soraka-offline-videos-v1';
const OFFLINE_CHAPTERS_INDEX_KEY = 'soraka_offline_chapters_v1';
const OFFLINE_CHAPTERS_CACHE_NAME = 'soraka-offline-chapters-v1';

export type OfflineSyncStatus = 'queued' | 'downloading' | 'cached' | 'error';

export interface OfflineEpisodeRecord {
  key: string;
  mediaId: string;
  title: string;
  mediaType: MediaItem['mediaType'];
  origin: MediaItem['origin'];
  coverUrl: string;
  episodeNumber: number;
  episodeTitle: string;
  durationSeconds: number;
  resolution: string;
  streamUrl?: string;
  resolvedMediaPlaylistUrl?: string;
  cachedAssetUrls?: string[];
  streamKind?: 'video' | 'iframe' | 'youtube' | 'cinema';
  youtubeVideoId?: string;
  subtitles?: TimedLine[];
  status: OfflineSyncStatus;
  progressPercent: number;
  bytesCached: number;
  estimatedSizeMb: number;
  savedAtMs: number;
}

export interface DeviceStorageSummary {
  quotaBytes: number | null;
  browserUsageBytes: number | null;
  offlineEpisodesBytes: number;
  offlineChaptersBytes: number;
  totalOfflineBytes: number;
  persisted: boolean;
}

const activeDownloadControllers = new Map<string, AbortController>();

export function makeOfflineEpisodeKey(mediaId: string, episodeNumber: number): string {
  return `${mediaId}::ep-${episodeNumber}`;
}

export function formatBytesLabel(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (safe === 0) return '0 B';
  if (safe < 1024) return `${Math.round(safe)} B`;
  const kb = safe / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export function isHlsPlaylistUrl(url?: string): boolean {
  return Boolean(url && /\.m3u8(\?|$|#)|video-proxy.*\.m3u8/i.test(url));
}

export function resolveRelativeMediaUrl(baseUrl: string, refUrl: string): string {
  const cleanRef = refUrl.trim();
  if (!cleanRef) return '';
  if (cleanRef.startsWith('/') || /^https?:\/\//i.test(cleanRef)) {
    return cleanRef;
  }

  // Handle /api/video-proxy?url=<encodedTarget>
  try {
    const originFallback =
      typeof window !== 'undefined' ? window.location.origin : 'https://soraka.tv';
    const parsedBase = new URL(baseUrl, originFallback);
    if (parsedBase.pathname.startsWith('/api/video-proxy')) {
      const inner = parsedBase.searchParams.get('url');
      if (inner) {
        const resolvedInner = new URL(cleanRef, inner).toString();
        return `/api/video-proxy?url=${encodeURIComponent(resolvedInner)}`;
      }
    }
    const resolved = new URL(cleanRef, parsedBase);
    return parsedBase.origin === originFallback && baseUrl.startsWith('/')
      ? `${resolved.pathname}${resolved.search}`
      : resolved.toString();
  } catch {
    return cleanRef;
  }
}

export function extractHlsVariantUrl(
  masterPlaylistText: string,
  baseUrl: string
): string | null {
  const lines = masterPlaylistText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const candidates: Array<{ bandwidth: number; url: string }> = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.startsWith('#EXT-X-STREAM-INF')) continue;
    const bwMatch = line.match(/BANDWIDTH=(\d+)/i);
    const bandwidth = bwMatch ? Number(bwMatch[1]) : 0;
    for (let j = i + 1; j < lines.length; j++) {
      if (!lines[j].startsWith('#')) {
        const resolved = resolveRelativeMediaUrl(baseUrl, lines[j]);
        if (resolved) candidates.push({ bandwidth, url: resolved });
        break;
      }
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.bandwidth - a.bandwidth);
  return candidates[0].url;
}

export function extractHlsMediaAssets(
  mediaPlaylistText: string,
  baseUrl: string
): { segmentUrls: string[]; keyUrls: string[] } {
  const lines = mediaPlaylistText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const segmentSet = new Set<string>();
  const keySet = new Set<string>();

  for (const line of lines) {
    if (line.startsWith('#EXT-X-KEY') || line.startsWith('#EXT-X-MAP')) {
      const uriMatch = line.match(/URI="([^"]+)"/i);
      if (uriMatch?.[1]) {
        const resolved = resolveRelativeMediaUrl(baseUrl, uriMatch[1]);
        if (resolved) keySet.add(resolved);
      }
      continue;
    }
    if (line.startsWith('#')) continue;
    const resolvedSeg = resolveRelativeMediaUrl(baseUrl, line);
    if (resolvedSeg) segmentSet.add(resolvedSeg);
  }

  return {
    segmentUrls: Array.from(segmentSet),
    keyUrls: Array.from(keySet),
  };
}

export function formatVttTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.floor((safe - Math.floor(safe)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export function buildWebVttFromLines(lines: TimedLine[]): string {
  const header = 'WEBVTT\n\n';
  if (!lines || lines.length === 0) return header;
  return (
    header +
    lines
      .map(
        (line, idx) =>
          `${idx + 1}\n${formatVttTimestamp(line.start)} --> ${formatVttTimestamp(
            Math.max(line.start + 1, line.end)
          )}\n${line.text}\n`
      )
      .join('\n')
  );
}

export function listOfflineEpisodes(): OfflineEpisodeRecord[] {
  try {
    const raw = localStorage.getItem(OFFLINE_EPISODES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.sort((a, b) => (b.savedAtMs || 0) - (a.savedAtMs || 0))
      : [];
  } catch {
    return [];
  }
}

export function isEpisodeSavedOffline(mediaId: string, episodeNumber: number): boolean {
  const key = makeOfflineEpisodeKey(mediaId, episodeNumber);
  return listOfflineEpisodes().some((r) => r.key === key && r.status === 'cached');
}

export function getOfflineEpisode(
  mediaId: string,
  episodeNumber: number
): OfflineEpisodeRecord | null {
  const key = makeOfflineEpisodeKey(mediaId, episodeNumber);
  return listOfflineEpisodes().find((r) => r.key === key) || null;
}

export async function requestPersistentDeviceStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // ignore browser restrictions
  }
  return false;
}

export function cancelOfflineEpisodeDownload(
  mediaId: string,
  episodeNumber: number
): void {
  const key = makeOfflineEpisodeKey(mediaId, episodeNumber);
  const ctrl = activeDownloadControllers.get(key);
  if (ctrl) {
    ctrl.abort();
    activeDownloadControllers.delete(key);
  }
}

async function fetchAndStoreCacheAsset(
  cache: Cache,
  url: string,
  signal: AbortSignal
): Promise<number> {
  if (!url) return 0;
  const existing = await cache.match(url);
  if (existing) {
    const buf = await existing.clone().arrayBuffer().catch(() => null);
    return buf ? buf.byteLength : 0;
  }

  const res = await fetch(url, { signal });
  if (!res.ok) return 0;
  const buf = await res.arrayBuffer();
  if (buf.byteLength === 0) return 0;
  const contentType = res.headers.get('content-type') || 'application/octet-stream';
  await cache.put(
    url,
    new Response(buf, {
      status: 200,
      headers: { 'Content-Type': contentType },
    })
  );
  return buf.byteLength;
}

export async function saveEpisodeOffline(
  params: {
    item: MediaItem;
    episodeNumber: number;
    episodeTitle: string;
    durationSeconds: number;
    resolution: string;
    streamUrl?: string;
    streamKind?: 'video' | 'iframe' | 'youtube' | 'cinema';
    youtubeVideoId?: string;
    subtitles?: TimedLine[];
  },
  onProgress?: (pct: number, bytesCached?: number) => void
): Promise<OfflineEpisodeRecord> {
  const {
    item,
    episodeNumber,
    episodeTitle,
    durationSeconds,
    resolution,
    streamUrl,
    streamKind,
    youtubeVideoId,
    subtitles,
  } = params;
  const key = makeOfflineEpisodeKey(item.id, episodeNumber);

  // Abort any previous in-flight attempt for the same episode
  activeDownloadControllers.get(key)?.abort();
  const controller = new AbortController();
  activeDownloadControllers.set(key, controller);

  void requestPersistentDeviceStorage();

  const subtitlesBytes = subtitles ? new Blob([buildWebVttFromLines(subtitles)]).size : 0;
  let totalBytesCached = subtitlesBytes;
  const cachedAssetUrls: string[] = [];
  let resolvedMediaPlaylistUrl: string | undefined;

  const queuedRecord: OfflineEpisodeRecord = {
    key,
    mediaId: item.id,
    title: item.title,
    mediaType: item.mediaType,
    origin: item.origin,
    coverUrl: item.coverUrl,
    episodeNumber,
    episodeTitle,
    durationSeconds,
    resolution,
    streamUrl,
    streamKind,
    youtubeVideoId,
    subtitles,
    status: 'downloading',
    progressPercent: 5,
    bytesCached: totalBytesCached,
    estimatedSizeMb: 0.1,
    savedAtMs: Date.now(),
  };

  const existingWithout = listOfflineEpisodes().filter((r) => r.key !== key);
  localStorage.setItem(
    OFFLINE_EPISODES_KEY,
    JSON.stringify([queuedRecord, ...existingWithout].slice(0, 40))
  );
  onProgress?.(5, totalBytesCached);

  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      const cache = await window.caches.open(OFFLINE_VIDEO_CACHE_NAME);

      // Cache cover & banner art strictly on device
      const artUrls = [item.coverUrl, item.bannerUrl].filter((u): u is string => Boolean(u));
      for (const artUrl of artUrls) {
        if (controller.signal.aborted) break;
        try {
          const bytes = await fetchAndStoreCacheAsset(cache, artUrl, controller.signal);
          totalBytesCached += bytes;
          cachedAssetUrls.push(artUrl);
        } catch {
          // Non-fatal cover art failure
        }
      }

      onProgress?.(12, totalBytesCached);

      if (streamUrl && streamKind === 'video' && isHlsPlaylistUrl(streamUrl)) {
        // Real HLS (.m3u8) playlist + segment downloader onto device CacheStorage
        const masterRes = await fetch(streamUrl, { signal: controller.signal });
        if (masterRes.ok) {
          const masterText = await masterRes.text();
          await cache.put(
            streamUrl,
            new Response(masterText, {
              status: 200,
              headers: { 'Content-Type': 'application/vnd.apple.mpegurl' },
            })
          );
          cachedAssetUrls.push(streamUrl);
          totalBytesCached += masterText.length;

          const variantUrl = extractHlsVariantUrl(masterText, streamUrl);
          let mediaUrl = streamUrl;
          let mediaText = masterText;

          if (variantUrl) {
            const mediaRes = await fetch(variantUrl, { signal: controller.signal });
            if (mediaRes.ok) {
              mediaUrl = variantUrl;
              mediaText = await mediaRes.text();
              await cache.put(
                variantUrl,
                new Response(mediaText, {
                  status: 200,
                  headers: { 'Content-Type': 'application/vnd.apple.mpegurl' },
                })
              );
              cachedAssetUrls.push(variantUrl);
              totalBytesCached += mediaText.length;
            }
          }
          resolvedMediaPlaylistUrl = mediaUrl;

          const { keyUrls, segmentUrls } = extractHlsMediaAssets(mediaText, mediaUrl);
          const allAssets = [...keyUrls, ...segmentUrls.slice(0, 450)];
          const totalCount = Math.max(1, allAssets.length);
          let completedCount = 0;

          const BATCH_SIZE = 4;
          for (let i = 0; i < allAssets.length; i += BATCH_SIZE) {
            if (controller.signal.aborted) {
              throw new DOMException('Download cancelled', 'AbortError');
            }
            const batch = allAssets.slice(i, i + BATCH_SIZE);
            const results = await Promise.allSettled(
              batch.map((assetUrl) => fetchAndStoreCacheAsset(cache, assetUrl, controller.signal))
            );
            for (let bIdx = 0; bIdx < results.length; bIdx++) {
              const r = results[bIdx];
              if (r.status === 'fulfilled' && r.value > 0) {
                totalBytesCached += r.value;
                cachedAssetUrls.push(batch[bIdx]);
              }
              completedCount++;
            }
            const pct = Math.min(96, 15 + Math.round((completedCount / totalCount) * 80));
            onProgress?.(pct, totalBytesCached);
          }
        }
      } else if (streamUrl && streamKind === 'video') {
        // Real direct MP4/WebM streaming download with chunk byte progress
        const vidRes = await fetch(streamUrl, { signal: controller.signal });
        if (vidRes.ok) {
          const contentType = vidRes.headers.get('content-type') || 'video/mp4';
          const contentLen = Number(vidRes.headers.get('content-length') || '0');
          if (vidRes.body) {
            const reader = vidRes.body.getReader();
            const chunks: Uint8Array[] = [];
            let received = 0;
            while (true) {
              if (controller.signal.aborted) {
                await reader.cancel();
                throw new DOMException('Download cancelled', 'AbortError');
              }
              const { done, value } = await reader.read();
              if (done) break;
              if (value) {
                chunks.push(value);
                received += value.byteLength;
                const pct =
                  contentLen > 0
                    ? Math.min(96, 15 + Math.round((received / contentLen) * 80))
                    : Math.min(92, 20 + Math.floor(received / (1024 * 1024)));
                onProgress?.(pct, totalBytesCached + received);
              }
            }
            const blob = new Blob(chunks as BlobPart[], { type: contentType });
            totalBytesCached += blob.size;
            await cache.put(
              streamUrl,
              new Response(blob, {
                status: 200,
                headers: { 'Content-Type': contentType },
              })
            );
            cachedAssetUrls.push(streamUrl);
          } else {
            const buf = await vidRes.arrayBuffer();
            totalBytesCached += buf.byteLength;
            await cache.put(
              streamUrl,
              new Response(buf, {
                status: 200,
                headers: { 'Content-Type': contentType },
              })
            );
            cachedAssetUrls.push(streamUrl);
          }
        }
      }
    }

    onProgress?.(100, totalBytesCached);
    const sizeMb = Math.max(0.1, Math.round((totalBytesCached / (1024 * 1024)) * 10) / 10);
    const completedRecord: OfflineEpisodeRecord = {
      ...queuedRecord,
      resolvedMediaPlaylistUrl,
      cachedAssetUrls,
      status: 'cached',
      progressPercent: 100,
      bytesCached: totalBytesCached,
      estimatedSizeMb: sizeMb,
      savedAtMs: Date.now(),
    };
    const updatedList = listOfflineEpisodes().filter((r) => r.key !== key);
    localStorage.setItem(
      OFFLINE_EPISODES_KEY,
      JSON.stringify([completedRecord, ...updatedList].slice(0, 40))
    );
    return completedRecord;
  } catch (err) {
    // Clean up partial record if aborted
    const remaining = listOfflineEpisodes().filter((r) => r.key !== key);
    localStorage.setItem(OFFLINE_EPISODES_KEY, JSON.stringify(remaining));
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw err;
  } finally {
    activeDownloadControllers.delete(key);
  }
}

export async function removeOfflineEpisode(
  mediaId: string,
  episodeNumber: number
): Promise<void> {
  cancelOfflineEpisodeDownload(mediaId, episodeNumber);
  const key = makeOfflineEpisodeKey(mediaId, episodeNumber);
  const current = listOfflineEpisodes();
  const target = current.find((r) => r.key === key);
  const remaining = current.filter((r) => r.key !== key);
  localStorage.setItem(OFFLINE_EPISODES_KEY, JSON.stringify(remaining));

  if (target && typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cache = await window.caches.open(OFFLINE_VIDEO_CACHE_NAME);
      const urlsToDelete = new Set<string>(target.cachedAssetUrls || []);
      if (target.streamUrl) urlsToDelete.add(target.streamUrl);
      if (target.resolvedMediaPlaylistUrl) urlsToDelete.add(target.resolvedMediaPlaylistUrl);
      await Promise.allSettled(Array.from(urlsToDelete).map((u) => cache.delete(u)));
    } catch {
      // ignore
    }
  }
}

export async function readCachedOfflineVideoAsset(
  url: string,
  responseType: 'text' | 'arraybuffer' | 'json' | string
): Promise<{ data: string | ArrayBuffer; byteLength: number } | null> {
  if (typeof window === 'undefined' || !('caches' in window) || !url) return null;
  try {
    const cache = await window.caches.open(OFFLINE_VIDEO_CACHE_NAME);
    // Try both raw URL and origin-stripped path so relative HLS requests match cleanly
    let match = await cache.match(url);
    if (!match && url.startsWith(window.location.origin)) {
      match = await cache.match(url.slice(window.location.origin.length));
    }
    if (!match) return null;
    if (responseType === 'arraybuffer') {
      const buf = await match.arrayBuffer();
      return { data: buf, byteLength: buf.byteLength };
    }
    const text = await match.text();
    return { data: text, byteLength: text.length };
  } catch {
    return null;
  }
}

export async function resolveOfflineDirectVideoUrl(streamUrl: string): Promise<string | null> {
  if (typeof window === 'undefined' || !('caches' in window) || !streamUrl) return null;
  try {
    const cache = await window.caches.open(OFFLINE_VIDEO_CACHE_NAME);
    let match = await cache.match(streamUrl);
    if (!match && streamUrl.startsWith(window.location.origin)) {
      match = await cache.match(streamUrl.slice(window.location.origin.length));
    }
    if (!match) return null;
    const blob = await match.blob();
    if (blob.size === 0) return null;
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export async function getDeviceStorageSummary(): Promise<DeviceStorageSummary> {
  const episodes = listOfflineEpisodes();
  const offlineEpisodesBytes = episodes.reduce(
    (sum, r) => sum + (typeof r.bytesCached === 'number' ? r.bytesCached : (r.estimatedSizeMb || 0) * 1024 * 1024),
    0
  );

  let offlineChaptersBytes = 0;
  try {
    const raw = localStorage.getItem(OFFLINE_CHAPTERS_INDEX_KEY);
    const chapters = raw ? JSON.parse(raw) : [];
    if (Array.isArray(chapters)) {
      offlineChaptersBytes = chapters.reduce(
        (sum, c) => sum + (typeof c?.bytesCached === 'number' ? c.bytesCached : 0),
        0
      );
    }
  } catch {
    offlineChaptersBytes = 0;
  }

  let quotaBytes: number | null = null;
  let browserUsageBytes: number | null = null;
  let persisted = false;

  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      const est = await navigator.storage.estimate?.();
      if (est) {
        quotaBytes = typeof est.quota === 'number' ? est.quota : null;
        browserUsageBytes = typeof est.usage === 'number' ? est.usage : null;
      }
      if (navigator.storage.persisted) {
        persisted = await navigator.storage.persisted();
      }
    } catch {
      // ignore estimator errors
    }
  }

  return {
    quotaBytes,
    browserUsageBytes,
    offlineEpisodesBytes,
    offlineChaptersBytes,
    totalOfflineBytes: offlineEpisodesBytes + offlineChaptersBytes,
    persisted,
  };
}

export async function clearAllOfflineMedia(): Promise<void> {
  for (const [, ctrl] of activeDownloadControllers) {
    ctrl.abort();
  }
  activeDownloadControllers.clear();

  localStorage.removeItem(OFFLINE_EPISODES_KEY);
  localStorage.removeItem(OFFLINE_CHAPTERS_INDEX_KEY);

  if (typeof window !== 'undefined' && 'caches' in window) {
    await Promise.allSettled([
      window.caches.delete(OFFLINE_VIDEO_CACHE_NAME),
      window.caches.delete(OFFLINE_CHAPTERS_CACHE_NAME),
    ]);
  }
}
