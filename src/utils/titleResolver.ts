import { cleanSankaTitle, scoreTitleMatch } from './sankaMapper.ts';

const NON_LATIN_ONLY_REGEX = /^[^\p{Script=Latin}0-9]+$/u;

function stripSubtitleQualifiers(raw: string): string[] {
  const results: string[] = [];
  const push = (val: string) => {
    const cleaned = cleanSankaTitle(val)
      .replace(/\s+/g, ' ')
      .trim();
    if (
      cleaned.length >= 2 &&
      cleaned !== 'Untitled Anime' &&
      !NON_LATIN_ONLY_REGEX.test(cleaned) &&
      !results.some((r) => r.toLowerCase() === cleaned.toLowerCase())
    ) {
      results.push(cleaned);
    }
  };

  const base = cleanSankaTitle(raw)
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s*\[[^\]]*\]\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  push(raw);
  push(base);

  // Strip colon subtitles: "Hajime no Ippo: THE FIGHTING!" -> "Hajime no Ippo"
  if (base.includes(':')) {
    const beforeColon = base.split(/\s*:\s*/)[0]?.trim() || '';
    if (beforeColon.length >= 3) push(beforeColon);
    const afterColon = base.split(/\s*:\s*/).slice(1).join(': ').trim();
    if (afterColon.length >= 5 && !/^(the\s+)?(fighting|final|season|part|movie|ova|ona|special|rising|challenger|new\s+challenger)!?$/i.test(afterColon)) {
      push(afterColon);
    }
  }

  // Strip spaced dash subtitles: "Kimetsu no Yaiba - Yuukaku-hen" -> "Kimetsu no Yaiba"
  if (/\s+[-–—]\s+/.test(base)) {
    const beforeDash = base.split(/\s+[-–—]\s+/)[0]?.trim() || '';
    if (beforeDash.length >= 3) push(beforeDash);
  }

  // Strip trailing punctuation (!, ?, .)
  const noPunct = base.replace(/[!?.]+$/g, '').trim();
  if (noPunct.length >= 3) push(noPunct);

  // Strip "Season 1" / "1st Season" suffix when present
  const withoutS1 = base.replace(/\s+(?:season\s*1|1st\s+season|s1)$/i, '').trim();
  if (withoutS1.length >= 3) push(withoutS1);

  return results;
}

/**
 * Expands primary title + known aliases (from AniList, Kitsu, MAL, or card metadata)
 * into clean, deduplicated Latin/Romaji search variants so colon subtitles
 * (e.g. "Hajime no Ippo: THE FIGHTING!") always generate the canonical base title
 * ("Hajime no Ippo") needed by streaming and manga providers.
 */
export function expandTitleVariants(
  primaryTitle: string,
  aliases: string[] = [],
  nativeTitle = ''
): string[] {
  const ordered: string[] = [];
  const seen = new Set<string>();

  const add = (candidate: string) => {
    const clean = cleanSankaTitle(candidate).replace(/\s+/g, ' ').trim();
    if (!clean || clean.length < 2 || clean === 'Untitled Anime') return;
    if (NON_LATIN_ONLY_REGEX.test(clean)) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    ordered.push(clean);
  };

  // 1) Primary title and its stripped base forms
  for (const v of stripSubtitleQualifiers(primaryTitle)) {
    add(v);
  }

  // 2) Prioritize short colon-stripped base forms of aliases (e.g. "Hajime no Ippo" from "Hajime no Ippo: THE FIGHTING!")
  const rawAliases = [...aliases, nativeTitle].filter((a) => typeof a === 'string' && a.trim().length >= 2);
  for (const al of rawAliases) {
    const expanded = stripSubtitleQualifiers(al);
    // Add shorter stripped base title BEFORE long full title with subtitle
    const sortedShortFirst = [...expanded].sort((a, b) => a.length - b.length);
    for (const v of sortedShortFirst) {
      add(v);
    }
  }

  return ordered.slice(0, 10);
}

export function isUncensoredOrAdultReleaseTitle(title: string): boolean {
  return /\b(uncensored|no[\s-]*sensor|unrated|at-?x|bd[\s-]*rip|bd|blu-?ray)\b/i.test(
    String(title || '')
  );
}

/**
 * Computes the best title match score comparing a candidate title (and optional candidate aliases)
 * against ALL expanded title variants of the requested series.
 */
export function scoreCandidateAgainstVariants(
  queryVariants: string[],
  candidateTitles: string[],
  opts?: { includeAdult?: boolean }
): number {
  const queryWantsDoujin = queryVariants.some((qv) =>
    /\b(doujinshi|doujin|dojinshi|fanbook|fanwork|parody|uncensored|no[\s-]*sensor)\b/i.test(qv)
  );
  if (!opts?.includeAdult && !queryWantsDoujin && candidateTitles.some((ct) => isDoujinshiOrFanworkItem({ title: ct }))) {
    return 10;
  }
  let best = 0;
  for (const qv of queryVariants) {
    if (!qv || qv.length < 2) continue;
    for (const ct of candidateTitles) {
      if (!ct || ct.length < 2) continue;
      const s = scoreTitleMatch(qv, ct);
      if (s > best) best = s;
      // Also compare against colon-stripped candidate title (e.g. "Hajime no Ippo: The Fighting!" vs "Hajime no Ippo")
      if (ct.includes(':')) {
        const baseCand = ct.split(/\s*:\s*/)[0]?.trim() || '';
        if (baseCand.length >= 3) {
          const s2 = scoreTitleMatch(qv, baseCand);
          if (s2 > best) best = s2;
        }
      }
      if (opts?.includeAdult) {
        const ctAdultCleaned = ct
          .replace(/\(?\b(doujinshi|doujin|dojinshi|uncensored|no[\s-]*sensor|unrated)\b\)?/gi, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (ctAdultCleaned.length >= 3 && ctAdultCleaned !== ct) {
          const s3 = Math.min(82, scoreTitleMatch(qv, ctAdultCleaned));
          if (s3 > best) best = s3;
        }
      }
    }
  }
  return best;
}

/**
 * Detects Blogger video embeds (`blogger.com/video.g`) which frequently serve an
 * "An error occurred. Please try again later." error page inside iframes when
 * Google's signed `googlevideo.com` URL expires or rejects cross-IP playback.
 * Blogger URLs must ONLY be served when direct MP4 extraction + probe succeeds.
 */
export function isBloggerVideoEmbedUrl(url?: string): boolean {
  const clean = String(url || '').trim();
  if (!clean) return false;
  try {
    const parsed = new URL(clean);
    return /(^|\.)blogger\.com$/i.test(parsed.hostname) && /\/video\.g/i.test(parsed.pathname);
  } catch {
    return /blogger\.com\/video\.g/i.test(clean);
  }
}

/**
 * Checks whether a YouTube or third-party embed HTML response indicates a broken/unavailable video.
 */
export function isBrokenEmbedPlayerHtml(html: string): boolean {
  if (!html) return true;
  if (/"streams"\s*:\s*\[\s*\]/i.test(html)) return true;
  return /an error occurred\.?\s*please try again later|this video is unavailable|video unavailable|playback on other websites has been disabled|private video|video has been removed|file was deleted|not found or removed/i.test(
    html
  );
}

/**
 * Parses MangaKatana search result HTML into series cards (100% English HD backup).
 */
export function parseMangaKatanaSearchHtml(
  html: string
): Array<{ slug: string; title: string; url: string; coverUrl: string }> {
  if (!html) return [];
  const results: Array<{ slug: string; title: string; url: string; coverUrl: string }> = [];
  const seen = new Set<string>();

  // If MangaKatana redirected directly to a manga page (single exact match)
  const canonicalMatch = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["'](https?:\/\/mangakatana\.com\/manga\/([^"'/?#]+))["']/i);
  const h1Match = html.match(/<h1[^>]*class=["'][^"']*heading[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i);
  if (canonicalMatch?.[1] && canonicalMatch?.[2] && h1Match?.[1]) {
    const slug = canonicalMatch[2].trim();
    const title = h1Match[1].replace(/<[^>]+>/g, '').trim();
    const coverMatch = html.match(/<div[^>]*class=["'][^"']*cover[^"']*["'][^>]*>[\s\S]*?<img[^>]+src=["']([^"']+)["']/i);
    if (slug && title) {
      results.push({
        slug,
        title,
        url: canonicalMatch[1],
        coverUrl: coverMatch?.[1] || '',
      });
      return results;
    }
  }

  const blockRegex = /<div[^>]+class=["'][^"']*\bitem\b[^"']*["'][^>]*>([\s\S]*?)(?=<div[^>]+class=["'][^"']*\bitem\b|<\/section>|$)/gi;
  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(html)) !== null) {
    const block = match[1];
    const linkMatch = block.match(/<h3[^>]*class=["'][^"']*title[^"']*["'][^>]*>[\s\S]*?<a[^>]+href=["'](https?:\/\/mangakatana\.com\/manga\/([^"'/?#]+))["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!linkMatch) continue;
    const url = linkMatch[1].trim();
    const slug = linkMatch[2].trim();
    const title = linkMatch[3].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (!slug || !title || seen.has(slug)) continue;
    seen.add(slug);
    const imgMatch = block.match(/<img[^>]+(?:data-src|src)=["'](https?:\/\/[^"']+)["']/i);
    results.push({ slug, title, url, coverUrl: imgMatch?.[1] || '' });
  }
  return results;
}

/**
 * Parses MangaKatana series page HTML into sorted English HD chapter entries.
 */
export function parseMangaKatanaChapterListHtml(
  html: string,
  seriesSlug: string
): Array<{
  id: string;
  number: number;
  title: string;
  pageCount: number;
  language: string;
  releasedAt: string;
  externalChapterId: string;
}> {
  if (!html) return [];
  const regex = /<a[^>]+href=["'](https?:\/\/mangakatana\.com\/manga\/[^"'/?#]+\/(c\d+(?:\.\d+)?))["'][^>]*>([\s\S]*?)<\/a>/gi;
  const seen = new Set<string>();
  const chapters: Array<{
    id: string;
    number: number;
    title: string;
    pageCount: number;
    language: string;
    releasedAt: string;
    externalChapterId: string;
  }> = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const fullUrl = match[1].trim();
    const chSlug = match[2].trim();
    const rawTitle = match[3].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!fullUrl || seen.has(chSlug)) continue;
    seen.add(chSlug);
    const numMatch = chSlug.match(/c(\d+(?:\.\d+)?)/i) || rawTitle.match(/(\d+(?:\.\d+)?)/);
    const chNum = numMatch ? Number(numMatch[1]) : chapters.length + 1;
    chapters.push({
      id: `mk-${seriesSlug}-${chSlug}`,
      number: Number.isFinite(chNum) ? chNum : chapters.length + 1,
      title: rawTitle || `Chapter ${chNum}`,
      pageCount: 24,
      language: 'English (MangaKatana HD)',
      releasedAt: '2026-01-01',
      externalChapterId: `mk:${fullUrl.replace(/^https?:\/\/mangakatana\.com\//i, '')}`,
    });
  }
  return chapters.sort((a, b) => a.number - b.number);
}

/**
 * Extracts Full-HD chapter image URLs from MangaKatana chapter page HTML (`var thzq=[...]` or `var ytaw=[...]`).
 */
export function parseMangaKatanaChapterImagesHtml(html: string): string[] {
  if (!html) return [];
  const arrMatch = html.match(/var\s+(?:thzq|ytaw)\s*=\s*\[([^\]]+)\]/i);
  if (arrMatch?.[1]) {
    const urls = Array.from(arrMatch[1].matchAll(/['"](https?:\/\/[^'"]+\.(?:jpg|jpeg|png|webp)[^'"]*)['"]/gi))
      .map((m) => m[1].trim())
      .filter((u) => !/logo|avatar|icon|banner|ads/i.test(u));
    if (urls.length > 0) return Array.from(new Set(urls));
  }
  const imgUrls = Array.from(html.matchAll(/<img[^>]+(?:data-src|src)=["'](https?:\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/gi))
    .map((m) => m[1].trim())
    .filter((u) => /mangakatana|mkcdn|i\d*\.|cdn|chapter/i.test(u) && !/logo|avatar|icon|cover/i.test(u));
  return Array.from(new Set(imgUrls));
}

const DOUJIN_TITLE_RE =
  /\(\s*doujinshi\s*\)|\bdoujinshi\b|\bdojinshi\b|\bunofficial\s+fanbook\b|\bfanbook\b|\bfan[\s-]*colored\b|\bfan[\s-]*comic\b|\bfan[\s-]*made\b|\botp\s+cut\s+scene\b|\bsex\s+hypnosis\b|\bspy\s*x\s*sex\b/i;

const EXPLICIT_PARODY_RE =
  /\b(sex\s+hypnosis|spy\s*x\s*sex|unofficial\s+fanbook|hentai\s+parody|r-?18\s+doujin)\b/i;

/**
 * Detects fan-made Doujinshi / parody spam entries (primarily from MangaDex)
 * that clutter mainstream searches like "SPY x FAMILY" or "Overflow".
 */
export function isDoujinshiOrFanworkItem(item: {
  title?: string;
  genres?: string[];
  sourceLabel?: string;
}): boolean {
  const title = String(item.title || '');
  const genres = Array.isArray(item.genres) ? item.genres : [];
  if (DOUJIN_TITLE_RE.test(title) || EXPLICIT_PARODY_RE.test(title)) return true;
  if (genres.some((g) => /^doujinshi$/i.test(String(g || '').trim()))) return true;
  return false;
}

/**
 * Filters out unsolicited fan-made Doujinshi and parody 18+ spam from search results
 * unless the user explicitly searched for doujinshi/fanwork, while preserving exact
 * official 18+ series (e.g. "Overflow") when 18+ mode is verified.
 */
export function filterSearchNoiseAndDoujinshi<
  T extends {
    title: string;
    aliases?: string[];
    genres?: string[];
    sourceLabel?: string;
    isAdult?: boolean;
  }
>(
  items: T[],
  query: string,
  includeAdult: boolean,
  adultIntent: boolean
): T[] {
  const qLower = String(query || '').trim().toLowerCase();
  const explicitlyWantsUncensoredOrDoujin =
    /\b(doujinshi|doujin|fanwork|parody|uncensored|no[\s-]*sensor|unrated|18\+|hentai|erotica|pornhwa|smut|r18|r-18)\b/i.test(
      qLower
    );

  // When 18+ mode is unlocked and user has adult/uncensored intent, allow ALL matching official & unofficial uncensored works
  if (includeAdult && (adultIntent || explicitlyWantsUncensoredOrDoujin)) {
    return items.filter((it) => {
      if (explicitlyWantsUncensoredOrDoujin || it.isAdult) return true;
      if (isUncensoredOrAdultReleaseTitle(it.title)) return true;
      return scoreTitleMatch(query, it.title) >= 65;
    });
  }

  // Check if there are official SFW strong matches for this query (e.g. "SPY x FAMILY")
  const hasStrongOfficialSfwMatch = items.some((it) => {
    if (it.isAdult || isDoujinshiOrFanworkItem(it)) return false;
    if (/mangadex/i.test(String(it.sourceLabel || ''))) return false;
    return scoreTitleMatch(query, it.title) >= 82;
  });

  return items.filter((it) => {
    const isDoujin = isDoujinshiOrFanworkItem(it);
    if (isDoujin && !explicitlyWantsUncensoredOrDoujin) {
      return false;
    }
    // If the user is searching a mainstream SFW franchise like "SPY x FAMILY" (not an adult intent query),
    // hide unsolicited 18+ MangaDex parody/erotica entries even when 18+ mode is unlocked.
    if (
      includeAdult &&
      it.isAdult &&
      !adultIntent &&
      hasStrongOfficialSfwMatch &&
      /mangadex/i.test(String(it.sourceLabel || ''))
    ) {
      const exactOfficial = scoreTitleMatch(query, it.title) >= 96;
      if (!exactOfficial) return false;
    }
    return true;
  });
}
