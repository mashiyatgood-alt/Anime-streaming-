import { isExplicitGlobalTitleOrGenre } from './globalProviders.ts';

export interface MediaPreviewStill {
  id: string;
  imageUrl: string;
  caption: string;
  sourceLabel: string;
  aspect: 'landscape' | 'portrait';
}

export interface RawAnimeStillCandidate {
  url: string;
  caption?: string;
  sourceLabel?: string;
  priority?: number;
  aspect?: 'landscape' | 'portrait';
}

const UNSAFE_OR_JUNK_PREVIEW_RE =
  /(?:favicon|avatar|emoji|icon|badge|spinner|loading|1x1|blank|unavailable|static\/icons|banner-ad|hentai|nhentai|hanime|rule34|gelbooru|danbooru|e-hentai|hitomi|fakku|tsumino|pornhub|xvideos|\.svg(?:\?|$))/i;

const MANGA_CREDIT_PAGE_RE =
  /(?:credit|recruit|discord|patreon|ko-fi|donate|translators?|proofread|notice|watermark)/i;

export function isSafePreviewImageUrl(rawUrl: string): boolean {
  const s = String(rawUrl || '').trim();
  if (!s) return false;
  if (s.startsWith('/api/image-proxy') || s.startsWith('/api/manga/image')) {
    return !UNSAFE_OR_JUNK_PREVIEW_RE.test(s);
  }
  if (!/^https?:\/\//i.test(s)) return false;
  if (UNSAFE_OR_JUNK_PREVIEW_RE.test(s)) return false;
  return true;
}

export function extractMalIdFromItem(
  itemId?: string,
  explicitMalId?: string | number | null
): number | null {
  const direct = Number(explicitMalId);
  if (Number.isInteger(direct) && direct > 0) return direct;
  const idStr = String(itemId || '').trim();
  const m = idStr.match(/(?:^|-)mal-(\d+)(?:$|-)/i) || idStr.match(/^(\d+)$/);
  if (m?.[1]) {
    const parsed = Number(m[1]);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  return null;
}

function normalizeUrlDedupeKey(rawUrl: string): string {
  try {
    let target = rawUrl.trim();
    if (target.startsWith('/')) {
      const parsedLocal = new URL(target, 'http://localhost');
      const inner = parsedLocal.searchParams.get('url');
      if (inner) target = inner;
    }
    const u = new URL(target);
    const cleanedPath = u.pathname
      .replace(/\/(small|medium|tiny|thumb|poster)_/gi, '/')
      .replace(/(\.[a-z0-9]+)$/i, '')
      .toLowerCase();
    return `${u.hostname.toLowerCase()}${cleanedPath}`;
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

export function buildAnimePreviewStills(
  candidates: RawAnimeStillCandidate[],
  title: string,
  options?: { maxCount?: number; isMature?: boolean; proxyBase?: string }
): MediaPreviewStill[] {
  const maxCount = Math.max(1, Math.min(8, options?.maxCount ?? 6));
  const isMature = Boolean(options?.isMature);
  const proxyBase = options?.proxyBase ?? '/api/image-proxy';

  const sorted = [...(candidates || [])]
    .filter((c) => c && isSafePreviewImageUrl(c.url))
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));

  const seen = new Set<string>();
  const out: MediaPreviewStill[] = [];

  for (const cand of sorted) {
    const key = normalizeUrlDedupeKey(cand.url);
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const idx = out.length + 1;
    const imageUrl = cand.url.startsWith('/')
      ? cand.url
      : `${proxyBase}?url=${encodeURIComponent(cand.url)}&title=${encodeURIComponent(title)}&strict=1`;

    const defaultCaption = isMature
      ? `Mature Highlight · Scene ${idx}`
      : `Highlight Frame · Scene ${idx}`;

    out.push({
      id: `anime-still-${idx}`,
      imageUrl,
      caption: cand.caption?.trim() || defaultCaption,
      sourceLabel: cand.sourceLabel?.trim() || 'Official Still',
      aspect: cand.aspect || 'landscape',
    });
    if (out.length >= maxCount) break;
  }

  return out;
}

export function pickSpreadIndices(totalPages: number, maxCount = 6): number[] {
  if (!Number.isFinite(totalPages) || totalPages <= 0) return [];
  const cap = Math.max(1, Math.min(totalPages, maxCount));
  if (totalPages <= cap) {
    return Array.from({ length: totalPages }, (_, i) => i);
  }
  const startIdx = totalPages > cap + 2 ? 1 : 0;
  const endIdx = totalPages > cap + 3 ? totalPages - 2 : totalPages - 1;
  const span = Math.max(1, endIdx - startIdx);
  const picked: number[] = [];
  const seen = new Set<number>();

  for (let slot = 0; slot < cap; slot++) {
    const ratio = cap === 1 ? 0.5 : slot / (cap - 1);
    let idx = Math.round(startIdx + ratio * span);
    idx = Math.max(startIdx, Math.min(endIdx, idx));
    while (seen.has(idx) && idx < endIdx) idx++;
    while (seen.has(idx) && idx > startIdx) idx--;
    if (!seen.has(idx)) {
      seen.add(idx);
      picked.push(idx);
    }
  }
  return picked.sort((a, b) => a - b);
}

export function buildMangaPreviewPanels(
  pageUrls: string[],
  title: string,
  chapterNumber = 1,
  options?: { maxCount?: number; isMature?: boolean }
): MediaPreviewStill[] {
  const maxCount = Math.max(1, Math.min(8, options?.maxCount ?? 6));
  const isMature = Boolean(options?.isMature);

  const safePages = (pageUrls || []).filter((u) => isSafePreviewImageUrl(u));
  const nonCreditPages = safePages.filter((u) => !MANGA_CREDIT_PAGE_RE.test(u));
  const pool = nonCreditPages.length >= Math.min(4, safePages.length) ? nonCreditPages : safePages;

  const indices = pickSpreadIndices(pool.length, maxCount);
  const seen = new Set<string>();
  const out: MediaPreviewStill[] = [];

  for (const pageIdx of indices) {
    const rawUrl = pool[pageIdx];
    const dedupe = normalizeUrlDedupeKey(rawUrl);
    if (!dedupe || seen.has(dedupe)) continue;
    seen.add(dedupe);

    const imageUrl = rawUrl.startsWith('/')
      ? rawUrl
      : `/api/manga/image?url=${encodeURIComponent(rawUrl)}&title=${encodeURIComponent(title)}&strict=1`;

    const slotNum = out.length + 1;
    out.push({
      id: `manga-panel-${slotNum}`,
      imageUrl,
      caption: isMature
        ? `Ch. ${chapterNumber} · Mature Panel ${pageIdx + 1}`
        : `Ch. ${chapterNumber} · Key Panel ${pageIdx + 1}`,
      sourceLabel: 'Chapter HD Panel',
      aspect: 'portrait',
    });
  }

  return out;
}

export function resolveNextPreviewIndex(
  currentIndex: number,
  total: number,
  delta: number
): number {
  if (!Number.isFinite(total) || total <= 0) return 0;
  const safeCurrent = Number.isFinite(currentIndex) ? currentIndex : 0;
  return (((safeCurrent + delta) % total) + total) % total;
}

export function isPreviewAllowedForMedia(
  title: string,
  genres: string[] = [],
  explicitContentRating?: string
): boolean {
  const rating = String(explicitContentRating || '').toLowerCase();
  if (rating === 'erotica' || rating === 'pornographic' || rating === 'hentai') {
    return false;
  }
  return !isExplicitGlobalTitleOrGenre(title, genres);
}
