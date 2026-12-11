import type { MediaItem, MediaOrigin, MediaType } from '../types/media.ts';
import { normalizeMediaId } from './validation.ts';

export interface KomikuTrendingEntry {
  title: string;
  link?: string;
  image?: string;
  chapter?: string;
  views?: number | string | null;
  trending_score?: number;
  timeframe?: string;
}

export interface KomikuTerbaruEntry {
  title: string;
  link?: string;
  image?: string;
  chapter?: string;
  time_ago?: string;
}

export interface KomikuPustakaEntry {
  title: string;
  thumbnail?: string;
  type?: string;
  genre?: string;
  url?: string;
  detailUrl?: string;
  description?: string;
  stats?: string;
  firstChapter?: { title?: string; url?: string };
  latestChapter?: { title?: string; url?: string };
}

export function extractKomikuSlug(raw?: string): string {
  const input = String(raw || '').trim();
  if (!input) return '';
  let cleaned = input;
  try {
    if (/^https?:\/\//i.test(input)) {
      cleaned = new URL(input).pathname;
    }
  } catch {
    // Use raw string
  }
  cleaned = cleaned
    .replace(/^\/?(manga|komik|detail-komik)\//i, '')
    .replace(/^\/+|\/+$/g, '');
  const parts = cleaned.split('/').filter(Boolean);
  return (parts[parts.length - 1] || '').trim();
}

export function cleanKomikuThumbnail(
  rawUrl?: string,
  fallbackId = 'manga',
  title = 'Manga'
): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
    return `/api/artwork/${normalizeMediaId(fallbackId)}.svg?title=${encodeURIComponent(title)}`;
  }
  // Strip aggressive Komiku resize cropping query (?resize=450,235) for crisp full artwork
  const withoutResize = trimmed.replace(/\?resize=\d+,\d+$/i, '');
  if (/komiku\.(org|to)/i.test(withoutResize)) {
    return buildProxyImageUrl(withoutResize);
  }
  return withoutResize;
}

const MANHWA_HINT_PATTERNS = [
  'manhwa',
  'solo leveling',
  'omniscient',
  'overgeared',
  'nano machine',
  'pick me up',
  'world after the fall',
  'tower of god',
  'eleceed',
  'myst, might, mayhem',
  'survival class',
  'necromancer',
  'regressor',
  'murim',
  'mount hua',
  'heavenly demon',
  'i became a',
  'archmage',
  'academy',
  'ruined academy',
  'dungeon',
  'hunter',
  'player',
  'return of the',
  'becoming the',
  'magic academy',
  'constellation',
  'leveling',
  'sss-class',
  'ranker',
];

const MANHUA_HINT_PATTERNS = [
  'manhua',
  'apotheosis',
  'martial peak',
  'tales of demons',
  'magic emperor',
  'star martial',
  'yuan zun',
  'battle through the heavens',
  'soul land',
  'cultivation',
  'immortal',
  'sect',
  'dao',
  'beast tamer',
  'ascension',
];

export function inferComicTypeAndOrigin(
  rawType?: string,
  rawTitle?: string
): { mediaType: MediaType; origin: MediaOrigin } {
  const combined = `${rawType || ''} ${rawTitle || ''}`.toLowerCase();
  if (combined.includes('manhwa') || MANHWA_HINT_PATTERNS.some((k) => combined.includes(k))) {
    return { mediaType: 'Manhwa', origin: 'Korean' };
  }
  if (combined.includes('manhua') || MANHUA_HINT_PATTERNS.some((k) => combined.includes(k))) {
    return { mediaType: 'Manhua', origin: 'Chinese' };
  }
  return { mediaType: 'Manga', origin: 'Japanese' };
}

export function parseChapterNumber(raw?: string): number {
  const str = String(raw || '');
  const explicit = str.match(/(?:chapter|ch\.?)\s*(\d+(?:\.\d+)?)/i);
  if (explicit) {
    return Math.max(1, Math.floor(Number(explicit[1])));
  }
  const allNums = str.match(/(\d+(?:\.\d+)?)/g);
  const last = allNums?.[allNums.length - 1];
  return last ? Math.max(1, Math.floor(Number(last))) : 1;
}

export function mapKomikuTrendingItem(
  entry: KomikuTrendingEntry,
  index = 0
): MediaItem {
  const title = String(entry.title || 'Untitled Comic').trim();
  const slug = extractKomikuSlug(entry.link) || normalizeMediaId(title);
  const id = normalizeMediaId(`komiku-${slug}`);
  const { mediaType, origin } = inferComicTypeAndOrigin('', title);
  const chNum = parseChapterNumber(entry.chapter);
  const coverUrl = cleanKomikuThumbnail(entry.image, id, title);

  return {
    id,
    title,
    mediaType,
    origin,
    year: 2026,
    status: 'Ongoing',
    studioOrAuthor: 'Komiku Live Feed',
    rating: Number((9.2 - Math.min(index, 10) * 0.08).toFixed(1)),
    ratingCount: 1500 - index * 45,
    popularity: 990 - index * 12,
    genres: ['Action', 'Adventure', 'Fantasy'],
    synopsis: `${title} — ${entry.chapter || 'Latest chapter'} trending now on soraka.tv.`,
    coverUrl,
    bannerUrl: coverUrl,
    audioLanguages: [],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: [],
    episodeCount: 0,
    chapterCount: chNum,
    sourceLabel: entry.chapter ? `Trending · ${entry.chapter}` : 'Trending Comic',
    externalUrl: slug,
  };
}

export function mapKomikuTerbaruItem(
  entry: KomikuTerbaruEntry,
  index = 0
): MediaItem {
  const title = String(entry.title || 'Untitled Comic').trim();
  const slug = extractKomikuSlug(entry.link) || normalizeMediaId(title);
  const id = normalizeMediaId(`komiku-${slug}`);
  const { mediaType, origin } = inferComicTypeAndOrigin('', title);
  const chNum = parseChapterNumber(entry.chapter);
  const coverUrl = cleanKomikuThumbnail(entry.image, id, title);

  return {
    id,
    title,
    mediaType,
    origin,
    year: 2026,
    status: 'Ongoing',
    studioOrAuthor: 'Komiku Latest',
    rating: 8.6,
    ratingCount: 820 + (20 - Math.min(index, 20)) * 20,
    popularity: 920 - index * 8,
    genres: ['Action', 'Fantasy'],
    synopsis: `${title} — ${entry.chapter || 'New Chapter'} updated ${entry.time_ago || 'recently'}.`,
    coverUrl,
    bannerUrl: coverUrl,
    audioLanguages: [],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: [],
    episodeCount: 0,
    chapterCount: chNum,
    latestReleaseDate: entry.time_ago || 'Just updated',
    sourceLabel: entry.chapter ? `${entry.chapter}` : 'New Release',
    externalUrl: slug,
  };
}

export function mapKomikuPustakaItem(
  entry: KomikuPustakaEntry,
  index = 0
): MediaItem {
  const title = String(entry.title || 'Untitled Comic').trim();
  const slug = extractKomikuSlug(entry.detailUrl || entry.url) || normalizeMediaId(title);
  const id = normalizeMediaId(`komiku-${slug}`);
  const { mediaType, origin } = inferComicTypeAndOrigin(entry.type, title);
  const chNum = parseChapterNumber(entry.latestChapter?.title);
  const coverUrl = cleanKomikuThumbnail(entry.thumbnail, id, title);
  const genres = entry.genre
    ? entry.genre
        .split(/[,|/]/)
        .map((g) => g.trim())
        .filter(Boolean)
    : ['Action'];

  return {
    id,
    title,
    mediaType,
    origin,
    year: 2026,
    status: 'Ongoing',
    studioOrAuthor: `${origin} Creator`,
    rating: 8.7,
    ratingCount: 950 - index * 15,
    popularity: 900 - index * 10,
    genres: genres.length > 0 ? genres : ['Action'],
    synopsis: String(entry.description || `${title} — read chapters free on soraka.tv.`).trim(),
    coverUrl,
    bannerUrl: coverUrl,
    audioLanguages: [],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: [],
    episodeCount: 0,
    chapterCount: chNum,
    sourceLabel: entry.latestChapter?.title ? `Ch. ${chNum} · ${mediaType}` : mediaType,
    externalUrl: slug,
  };
}

export interface MangaDexChapterRaw {
  id: string;
  attributes?: {
    chapter?: string | null;
    title?: string | null;
    pages?: number | null;
    externalUrl?: string | null;
    publishAt?: string | null;
  };
}

export function filterPlayableMangaDexChapters(
  chapters: MangaDexChapterRaw[]
): MangaDexChapterRaw[] {
  if (!Array.isArray(chapters)) return [];
  return chapters.filter((ch) => {
    const pages = Number(ch?.attributes?.pages || 0);
    const hasExternal = Boolean(ch?.attributes?.externalUrl);
    return pages > 0 && !hasExternal;
  });
}

export function sanitizeKomikuChapterImages(images: unknown): string[] {
  if (!Array.isArray(images)) return [];
  const valid = images
    .filter((u): u is string => typeof u === 'string' && /^https?:\/\//i.test(u.trim()))
    .map((u) => u.trim());
  return valid.filter(
    (u) => !/\/asset\/img\/(opening|ending)\.(webp|png|jpg)/i.test(u)
  );
}

export function isAllowedProxyTarget(targetUrl: string): boolean {
  const trimmed = String(targetUrl || '').trim();
  if (!trimmed) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return false;
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return false;
  }
  // Block IPv4 loopback, link-local, RFC1918 private networks, and IPv6 ULA/link-local
  if (/^127\./.test(host)) return false;
  if (/^10\./.test(host)) return false;
  if (/^192\.168\./.test(host)) return false;
  if (/^169\.254\./.test(host)) return false;
  if (/^0\./.test(host)) return false;
  const match172 = host.match(/^172\.(\d+)\./);
  if (match172 && Number(match172[1]) >= 16 && Number(match172[1]) <= 31) {
    return false;
  }
  if (/^(fc|fd|fe80):/i.test(host)) return false;
  return true;
}

export function buildProxyImageUrl(targetUrl: string): string {
  const trimmed = String(targetUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/')) return trimmed;
  if (!/^https?:\/\//i.test(trimmed)) return trimmed;
  return `/api/manga/image?url=${encodeURIComponent(trimmed)}`;
}
