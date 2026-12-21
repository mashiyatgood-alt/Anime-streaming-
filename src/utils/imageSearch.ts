import type { MediaItem } from '../types/media';

export interface ImageSearchMatch {
  id: string;
  anilistId: number;
  title: string;
  nativeTitle?: string;
  episode: number | null;
  fromSec: number;
  toSec: number;
  formattedTime: string;
  similarity: number;
  imageUrl: string;
  videoUrl: string;
  isAdult: boolean;
  synonyms: string[];
}

export const ALLOWED_IMAGE_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
] as const;

export const MAX_IMAGE_UPLOAD_BYTES = 6 * 1024 * 1024; // 6 MB

export function isAllowedImageMime(mime: string | null | undefined): boolean {
  const normalized = String(mime || '').trim().toLowerCase();
  return (ALLOWED_IMAGE_MIMES as readonly string[]).includes(normalized);
}

export function formatSceneTimestamp(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) return `${hrs}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

export function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export function isPrivateOrReservedHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
    return true;
  }
  if (host === '::1' || host === '::' || host === '0:0:0:0:0:0:0:1') return true;
  if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) return true;
  if (host.startsWith('::ffff:')) {
    const mapped = host.slice('::ffff:'.length);
    if (isPrivateOrReservedIpv4(mapped)) return true;
  }
  if (isPrivateOrReservedIpv4(host)) return true;
  return false;
}

export function isSafeImageSearchUrl(raw: string): boolean {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.length > 2048) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  if (parsed.username || parsed.password) return false;
  if (isPrivateOrReservedHost(parsed.hostname)) return false;
  return true;
}

export function sanitizeTraceMoeAssetUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return '';
    const host = parsed.hostname.toLowerCase();
    if (host !== 'media.trace.moe' && host !== 'api.trace.moe') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function detectImageMagicMime(buffer: Uint8Array): string | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // GIF: GIF87a or GIF89a
  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38
  ) {
    return 'image/gif';
  }
  // WebP: RIFF....WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export function normalizeTraceMoeResults(
  rawResults: unknown,
  options?: { includeAdult?: boolean; maxResults?: number }
): ImageSearchMatch[] {
  if (!Array.isArray(rawResults)) return [];
  const includeAdult = Boolean(options?.includeAdult);
  const maxResults = Math.max(1, Math.min(12, options?.maxResults || 8));

  const seen = new Set<string>();
  const normalized: ImageSearchMatch[] = [];

  for (const entry of rawResults) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, any>;
    const info = row.anilist && typeof row.anilist === 'object' ? row.anilist : null;
    const anilistId = Number(info?.id ?? row.anilist ?? 0);
    if (!Number.isFinite(anilistId) || anilistId <= 0) continue;

    const isAdult = Boolean(info?.isAdult);
    if (isAdult && !includeAdult) continue;

    const rawTitle = info?.title || {};
    const title = String(
      rawTitle.english || rawTitle.romaji || rawTitle.native || `Anime #${anilistId}`
    ).trim();
    const nativeTitle = rawTitle.native ? String(rawTitle.native).trim() : undefined;
    const synonyms = Array.isArray(info?.synonyms)
      ? info.synonyms.map((s: unknown) => String(s || '').trim()).filter(Boolean).slice(0, 6)
      : [];

    const fromSec = Math.max(0, Number(row.from || 0));
    const toSec = Math.max(fromSec, Number(row.to || fromSec));
    const episodeNum = Number(row.episode);
    const episode = Number.isFinite(episodeNum) && episodeNum > 0 ? Math.floor(episodeNum) : null;
    const rawSim = Number(row.similarity || 0);
    const similarity = Math.max(0, Math.min(100, Math.round(rawSim * 1000) / 10));

    const dedupeKey = `${anilistId}:${episode ?? 'x'}:${Math.round(fromSec / 10)}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const imageUrl = sanitizeTraceMoeAssetUrl(row.image);
    const videoUrl = sanitizeTraceMoeAssetUrl(row.video);
    const formattedStart = formatSceneTimestamp(fromSec);
    const formattedEnd = formatSceneTimestamp(toSec);
    const formattedTime =
      formattedStart === formattedEnd ? formattedStart : `${formattedStart} – ${formattedEnd}`;

    normalized.push({
      id: `tm-${anilistId}-${episode ?? 0}-${Math.round(fromSec)}`,
      anilistId,
      title,
      nativeTitle,
      episode,
      fromSec,
      toSec,
      formattedTime,
      similarity,
      imageUrl,
      videoUrl,
      isAdult,
      synonyms,
    });
  }

  normalized.sort((a, b) => b.similarity - a.similarity);
  return normalized.slice(0, maxResults);
}

export function findCatalogMatchForScene(
  match: ImageSearchMatch,
  catalog: MediaItem[]
): MediaItem | null {
  const candidates = [match.title, match.nativeTitle || '', ...match.synonyms]
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length >= 2);

  for (const item of catalog) {
    if (item.id === `al-${match.anilistId}`) return item;
  }

  for (const item of catalog) {
    if (item.mediaType !== 'Anime' && item.mediaType !== 'Donghua' && item.mediaType !== 'Movie') {
      continue;
    }
    const itemTitles = [item.title, item.nativeTitle || '', ...(item.aliases || [])]
      .map((s) => String(s || '').trim().toLowerCase())
      .filter(Boolean);
    if (itemTitles.some((t) => candidates.includes(t))) {
      return item;
    }
  }
  return null;
}

export function buildMediaItemFromMatch(match: ImageSearchMatch): MediaItem {
  const coverUrl = match.imageUrl || `/api/artwork/al-${match.anilistId}.svg`;
  return {
    id: `al-${match.anilistId}`,
    title: match.title,
    nativeTitle: match.nativeTitle,
    aliases: match.synonyms,
    mediaType: 'Anime',
    origin: 'Japanese',
    year: new Date().getFullYear(),
    status: 'Ongoing',
    studioOrAuthor: 'AniList Worldwide',
    rating: Math.max(6.5, Math.min(9.5, Math.round((match.similarity / 10) * 10) / 10)),
    ratingCount: 1200,
    popularity: Math.round(match.similarity * 10),
    genres: match.isAdult ? ['Adult 18+'] : ['Anime'],
    synopsis: match.episode
      ? `Matched from screenshot at Episode ${match.episode} (${match.formattedTime}, ${match.similarity.toFixed(1)}% visual similarity).`
      : `Matched from screenshot (${match.formattedTime}, ${match.similarity.toFixed(1)}% visual similarity).`,
    coverUrl,
    bannerUrl: coverUrl,
    audioLanguages: ['Japanese', 'English'],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: ['1080p', '720p'],
    episodeCount: Math.max(12, match.episode || 12),
    chapterCount: 0,
    sourceLabel: 'Image Match (trace.moe)',
    isAdult: match.isAdult,
    contentRating: match.isAdult ? 'adult' : 'safe',
  };
}
