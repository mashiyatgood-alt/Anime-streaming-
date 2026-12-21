import type { MediaItem, MediaOrigin, MediaType } from '../types/media';

export type AdminContentPolicy =
  | 'default'
  | 'public'
  | 'featured'
  | 'mature_only'
  | 'hidden'
  | 'blocked';

export const ADMIN_CONTENT_POLICIES: readonly AdminContentPolicy[] = [
  'default',
  'public',
  'featured',
  'mature_only',
  'hidden',
  'blocked',
] as const;

export interface AdminCatalogOverride {
  mediaId: string;
  title: string;
  mediaType: MediaType;
  origin: MediaOrigin;
  policy: AdminContentPolicy;
  year?: number;
  genres?: string[];
  synopsis?: string;
  coverUrl?: string;
  bannerUrl?: string;
  isAdult?: boolean;
  contentRating?: 'safe' | 'suggestive' | 'adult';
  customStreamUrl?: string;
  customChapterUrl?: string;
  note?: string;
  isManual?: boolean;
  updatedAtMs: number;
  updatedBy: string;
}

const ALLOWED_MEDIA_TYPES = new Set<MediaType>([
  'Anime',
  'Donghua',
  'Movie',
  'Manga',
  'Manhwa',
  'Manhua',
  'Comic',
]);

const ALLOWED_ORIGINS = new Set<MediaOrigin>([
  'Japanese',
  'Chinese',
  'Korean',
  'English',
  'Global',
]);

const ALLOWED_POLICIES = new Set<AdminContentPolicy>(ADMIN_CONTENT_POLICIES);

export function normalizePolicy(raw: unknown): AdminContentPolicy {
  const val = String(raw || '').trim().toLowerCase() as AdminContentPolicy;
  return ALLOWED_POLICIES.has(val) ? val : 'default';
}

export function normalizeCatalogKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

export function isSafeAdminExternalUrl(raw: unknown): boolean {
  const text = String(raw || '').trim();
  if (!text) return true; // empty is allowed (cleared)
  if (text.length > 1000) return false;
  if (text.startsWith('/api/')) return true;
  try {
    const parsed = new URL(text);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function sanitizeAdminCatalogOverride(
  input: Partial<AdminCatalogOverride> | null | undefined,
  updatedBy = 'admin'
): AdminCatalogOverride | null {
  if (!input || typeof input !== 'object') return null;
  const title = String(input.title || '').trim().slice(0, 180);
  if (!title) return null;

  const rawId = String(input.mediaId || '').trim();
  const mediaId = (rawId || `manual-${normalizeCatalogKey(title)}`).slice(0, 140);
  if (!mediaId) return null;

  const mediaTypeRaw = String(input.mediaType || 'Anime').trim() as MediaType;
  const mediaType: MediaType = ALLOWED_MEDIA_TYPES.has(mediaTypeRaw) ? mediaTypeRaw : 'Anime';

  const originRaw = String(input.origin || 'Japanese').trim() as MediaOrigin;
  const origin: MediaOrigin = ALLOWED_ORIGINS.has(originRaw) ? originRaw : 'Japanese';

  const policy = normalizePolicy(input.policy);
  const genres = Array.isArray(input.genres)
    ? input.genres
        .map((g) => String(g || '').trim().slice(0, 32))
        .filter(Boolean)
        .slice(0, 8)
    : undefined;

  const yearNum = Number(input.year);
  const year =
    Number.isFinite(yearNum) && yearNum >= 1950 && yearNum <= 2100 ? Math.floor(yearNum) : undefined;

  const coverUrl = isSafeAdminExternalUrl(input.coverUrl)
    ? String(input.coverUrl || '').trim() || undefined
    : undefined;
  const bannerUrl = isSafeAdminExternalUrl(input.bannerUrl)
    ? String(input.bannerUrl || '').trim() || undefined
    : undefined;
  const customStreamUrl = isSafeAdminExternalUrl(input.customStreamUrl)
    ? String(input.customStreamUrl || '').trim() || undefined
    : undefined;
  const customChapterUrl = isSafeAdminExternalUrl(input.customChapterUrl)
    ? String(input.customChapterUrl || '').trim() || undefined
    : undefined;

  const contentRating =
    input.contentRating === 'adult' || input.contentRating === 'suggestive' || input.contentRating === 'safe'
      ? input.contentRating
      : input.isAdult
        ? 'adult'
        : undefined;

  return {
    mediaId,
    title,
    mediaType,
    origin,
    policy,
    ...(year ? { year } : {}),
    ...(genres && genres.length > 0 ? { genres } : {}),
    ...(input.synopsis ? { synopsis: String(input.synopsis).trim().slice(0, 1200) } : {}),
    ...(coverUrl ? { coverUrl } : {}),
    ...(bannerUrl ? { bannerUrl } : {}),
    ...(typeof input.isAdult === 'boolean' ? { isAdult: input.isAdult } : {}),
    ...(contentRating ? { contentRating } : {}),
    ...(customStreamUrl ? { customStreamUrl } : {}),
    ...(customChapterUrl ? { customChapterUrl } : {}),
    ...(input.note ? { note: String(input.note).trim().slice(0, 240) } : {}),
    ...(input.isManual ? { isManual: true } : {}),
    updatedAtMs: Date.now(),
    updatedBy: String(updatedBy || 'admin').slice(0, 120),
  };
}

export function findOverrideForItem(
  item: Pick<MediaItem, 'id' | 'title'>,
  overrides: Record<string, AdminCatalogOverride>
): AdminCatalogOverride | undefined {
  if (!overrides) return undefined;
  if (overrides[item.id]) return overrides[item.id];
  const titleKey = normalizeCatalogKey(item.title);
  if (!titleKey) return undefined;
  for (const ov of Object.values(overrides)) {
    if (normalizeCatalogKey(ov.title) === titleKey) return ov;
  }
  return undefined;
}

export function findOverrideByTitle(
  title: string,
  overrides: Record<string, AdminCatalogOverride>
): AdminCatalogOverride | undefined {
  const key = normalizeCatalogKey(title);
  if (!key || !overrides) return undefined;
  for (const ov of Object.values(overrides)) {
    if (normalizeCatalogKey(ov.title) === key) return ov;
  }
  return undefined;
}

export function buildMediaItemFromOverride(ov: AdminCatalogOverride): MediaItem {
  const isReadable =
    ov.mediaType === 'Manga' || ov.mediaType === 'Manhwa' || ov.mediaType === 'Manhua' || ov.mediaType === 'Comic';
  const cover = ov.coverUrl || `/api/artwork/${normalizeCatalogKey(ov.mediaId || ov.title)}.svg`;
  return {
    id: ov.mediaId,
    title: ov.title,
    mediaType: ov.mediaType,
    origin: ov.origin,
    year: ov.year || new Date().getFullYear(),
    status: 'Ongoing',
    studioOrAuthor: 'Curated Entry',
    rating: 8.5,
    ratingCount: 1,
    popularity: ov.policy === 'featured' ? 99999 : 5000,
    genres: ov.genres && ov.genres.length > 0 ? ov.genres : ['Drama'],
    synopsis: ov.synopsis || 'Added by site administrator.',
    coverUrl: cover,
    bannerUrl: ov.bannerUrl || cover,
    audioLanguages: isReadable ? [] : ['Japanese', 'English'],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: isReadable ? [] : ['Auto', '1080p', '720p'],
    episodeCount: isReadable ? 0 : 12,
    chapterCount: isReadable ? 1 : 0,
    sourceLabel: 'Admin Curated',
    isAdult: Boolean(ov.isAdult || ov.contentRating === 'adult'),
    contentRating: ov.contentRating || (ov.isAdult ? 'adult' : ov.policy === 'mature_only' ? 'suggestive' : 'safe'),
    externalUrl: ov.customChapterUrl || ov.customStreamUrl,
  };
}

export type CatalogSurface = 'sfw' | 'mature' | 'search' | 'admin';

export function applyAdminOverridesToItems(
  items: MediaItem[],
  overrides: Record<string, AdminCatalogOverride>,
  surface: CatalogSurface
): MediaItem[] {
  if (!overrides || Object.keys(overrides).length === 0) return items;
  if (surface === 'admin') return items;

  const featured: MediaItem[] = [];
  const normal: MediaItem[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    const ov = findOverrideForItem(item, overrides);
    if (ov) {
      if (ov.policy === 'blocked' || ov.policy === 'hidden') continue;
      if (surface === 'sfw' && ov.policy === 'mature_only') continue;

      const patched: MediaItem = {
        ...item,
        ...(ov.coverUrl ? { coverUrl: ov.coverUrl } : {}),
        ...(ov.bannerUrl ? { bannerUrl: ov.bannerUrl } : {}),
        ...(ov.synopsis ? { synopsis: ov.synopsis } : {}),
        ...(ov.genres && ov.genres.length > 0 ? { genres: ov.genres } : {}),
        ...(ov.customChapterUrl || ov.customStreamUrl
          ? { externalUrl: ov.customChapterUrl || ov.customStreamUrl }
          : {}),
      };
      const key = `${patched.mediaType}:${normalizeCatalogKey(patched.title)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (ov.policy === 'featured') featured.push(patched);
      else normal.push(patched);
    } else {
      const key = `${item.mediaType}:${normalizeCatalogKey(item.title)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      normal.push(item);
    }
  }

  return [...featured, ...normal];
}

export interface CatalogRealtimeEvent {
  type: 'catalog:init' | 'catalog:override_updated' | 'catalog:override_removed';
  version: number;
  timestamp: number;
  override?: AdminCatalogOverride;
  mediaId?: string;
  overrides?: Record<string, AdminCatalogOverride>;
}

export function isReadableMediaType(mediaType: MediaType): boolean {
  return (
    mediaType === 'Manga' ||
    mediaType === 'Manhwa' ||
    mediaType === 'Manhua' ||
    mediaType === 'Comic'
  );
}

/**
 * Strips private admin metadata (email, internal note) before sending catalog
 * rules over public endpoints or the live SSE broadcast stream.
 */
export function toPublicCatalogOverride(ov: AdminCatalogOverride): AdminCatalogOverride {
  const { updatedBy: _omitBy, note: _omitNote, ...rest } = ov;
  return {
    ...rest,
    updatedBy: 'staff',
  };
}

export function toPublicOverridesMap(
  overrides: Record<string, AdminCatalogOverride>
): Record<string, AdminCatalogOverride> {
  const out: Record<string, AdminCatalogOverride> = {};
  for (const [id, ov] of Object.entries(overrides || {})) {
    if (ov) out[id] = toPublicCatalogOverride(ov);
  }
  return out;
}

/**
 * Idempotent reducer for real-time catalog sync events. Safe against duplicate
 * broadcasts, reconnect races, and deletes for missing IDs.
 */
export function applyCatalogRealtimeEvent(
  current: Record<string, AdminCatalogOverride>,
  event: CatalogRealtimeEvent
): Record<string, AdminCatalogOverride> {
  if (!event || typeof event !== 'object') return current;

  if (event.type === 'catalog:init') {
    return event.overrides && typeof event.overrides === 'object' ? { ...event.overrides } : {};
  }

  if (event.type === 'catalog:override_updated' && event.override?.mediaId) {
    const existing = current[event.override.mediaId];
    if (
      existing &&
      existing.updatedAtMs === event.override.updatedAtMs &&
      existing.policy === event.override.policy &&
      existing.title === event.override.title
    ) {
      return current;
    }
    return {
      ...current,
      [event.override.mediaId]: event.override,
    };
  }

  if (event.type === 'catalog:override_removed' && event.mediaId) {
    if (!(event.mediaId in current)) return current;
    const next = { ...current };
    delete next[event.mediaId];
    return next;
  }

  return current;
}

/**
 * Applies live admin overrides directly to any client feed, injecting newly
 * added public/featured/mature_only titles matching the surface media family
 * while removing hidden/blocked titles immediately with zero page reload.
 */
export function applyLiveCatalogToFeed(
  items: MediaItem[],
  overrides: Record<string, AdminCatalogOverride>,
  surface: CatalogSurface,
  options?: {
    kindFilter?: 'all' | 'anime' | 'manga';
    injectNew?: boolean;
  }
): MediaItem[] {
  if (!overrides || Object.keys(overrides).length === 0) return items;
  if (surface === 'admin') return items;

  const kindFilter = options?.kindFilter || 'all';
  const injectNew = options?.injectNew !== false;

  const filtered = applyAdminOverridesToItems(items, overrides, surface);
  if (!injectNew) return filtered;

  const existingKeys = new Set<string>();
  const existingIds = new Set<string>();
  for (const item of filtered) {
    existingIds.add(item.id);
    existingKeys.add(`${item.mediaType}:${normalizeCatalogKey(item.title)}`);
  }

  const injectedFeatured: MediaItem[] = [];
  const injectedNormal: MediaItem[] = [];

  const sortedOverrides = Object.values(overrides).sort(
    (a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0)
  );

  for (const ov of sortedOverrides) {
    if (ov.policy === 'blocked' || ov.policy === 'hidden' || ov.policy === 'default') continue;
    if (surface === 'sfw' && ov.policy === 'mature_only') continue;
    if (surface === 'sfw' && (ov.isAdult || ov.contentRating === 'adult') && ov.policy !== 'public' && ov.policy !== 'featured') {
      continue;
    }

    const readable = isReadableMediaType(ov.mediaType);
    if (kindFilter === 'anime' && readable) continue;
    if (kindFilter === 'manga' && !readable) continue;

    const key = `${ov.mediaType}:${normalizeCatalogKey(ov.title)}`;
    if (existingIds.has(ov.mediaId) || existingKeys.has(key)) continue;

    existingIds.add(ov.mediaId);
    existingKeys.add(key);

    const media = buildMediaItemFromOverride(ov);
    if (ov.policy === 'featured') injectedFeatured.push(media);
    else injectedNormal.push(media);
  }

  if (injectedFeatured.length === 0 && injectedNormal.length === 0) return filtered;
  return [...injectedFeatured, ...injectedNormal, ...filtered];
}

