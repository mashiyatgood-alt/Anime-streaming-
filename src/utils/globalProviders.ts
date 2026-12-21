import type { Episode, MangaChapter, MediaItem, MediaOrigin, MediaType } from '../types/media.ts';
import { cleanSankaTitle } from './sankaMapper.ts';
import { normalizeMediaId } from './validation.ts';

const EXPLICIT_GLOBAL_RE =
  /\b(hentai|porn|pornographic|erotica|eroge|smut|nsfw|xxx|nukige|doujinshi|doujin|raw\s+hentai|18\+\s*hentai|jav|adult\s+video|uncensored\s+hentai)\b/i;

export function isExplicitGlobalTitleOrGenre(title: string, genres: string[] = []): boolean {
  const haystack = `${title || ''} ${(genres || []).join(' ')}`;
  return EXPLICIT_GLOBAL_RE.test(haystack);
}

export function stripHtmlComments(html: string): string {
  return String(html || '').replace(/<!--[\s\S]*?-->/g, '');
}

function decodeHtmlEntitiesSimple(raw: string): string {
  return String(raw || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCharCode(parseInt(h, 16)));
}

function stripTagsSimple(raw: string): string {
  return decodeHtmlEntitiesSimple(String(raw || '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function toAbsAnimeHeavenUrl(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith('//')) return `https:${s}`;
  return `https://animeheaven.me/${s.replace(/^\/+/, '')}`;
}

export interface AnimeHeavenSearchHit {
  animeKey: string;
  title: string;
  posterUrl: string;
}

export function parseAnimeHeavenSearchHtml(html: string): AnimeHeavenSearchHit[] {
  const clean = stripHtmlComments(html);
  const out: AnimeHeavenSearchHit[] = [];
  const seen = new Set<string>();
  const cardRe = /<div\b[^>]*class=['"]?[^'"]*similarimg[^'"]*['"]?[^>]*>([\s\S]*?)<\/div>/gi;
  let m: RegExpExecArray | null;
  while ((m = cardRe.exec(clean)) !== null) {
    const block = m[1];
    const keyM = block.match(/href=['"]?[^'"]*anime\.php\?([a-zA-Z0-9_-]+)/i);
    if (!keyM) continue;
    const animeKey = keyM[1].trim();
    if (!animeKey || seen.has(animeKey)) continue;
    const imgM = block.match(/<img\b[^>]*src=['"]([^'"]+)['"]/i);
    const titleM = block.match(/<a\b[^>]*href=['"]?[^'"]*anime\.php\?[^'"]*['"][^>]*>([^<]+)<\/a>/i);
    const title = cleanSankaTitle(stripTagsSimple(titleM?.[1] || animeKey));
    if (!title || isExplicitGlobalTitleOrGenre(title)) continue;
    seen.add(animeKey);
    out.push({
      animeKey,
      title,
      posterUrl: imgM?.[1] ? toAbsAnimeHeavenUrl(imgM[1]) : '',
    });
  }
  return out;
}

export function parseAnimeHeavenDetailHtml(html: string, animeKey: string): MediaItem | null {
  const clean = stripHtmlComments(html);
  const titleM = clean.match(/class=['"]?[^'"]*infotitle[^'"]*['"]?[^>]*>([\s\S]*?)<\/div>/i);
  const jpTitleM = clean.match(/class=['"]?[^'"]*infotitlejp[^'"]*['"]?[^>]*>([\s\S]*?)<\/div>/i);
  const descM = clean.match(/class=['"]?[^'"]*infodes[^'"]*['"]?[^>]*>([\s\S]*?)<\/div>/i);
  const posterM = clean.match(/<img\b[^>]*class=['"]?[^'"]*posterimg[^'"]*['"]?[^>]*src=['"]([^'"]+)['"]/i);

  const genres: string[] = [];
  const tagRe = /tags\.php\?tag=[^'"\s>]+[^>]*>([\s\S]*?)<\/a>/gi;
  let tm: RegExpExecArray | null;
  while ((tm = tagRe.exec(clean)) !== null) {
    const g = stripTagsSimple(tm[1]);
    if (g && !genres.includes(g)) genres.push(g);
  }

  const title = cleanSankaTitle(stripTagsSimple(titleM?.[1] || animeKey));
  const nativeOrAlt = stripTagsSimple(jpTitleM?.[1] || '');
  if (!title || isExplicitGlobalTitleOrGenre(`${title} ${nativeOrAlt}`, genres)) return null;

  const episodesMap = new Map<number, Episode>();
  const epRe = /<a\b[^>]*onclick=\s*['"]?\s*gatea\(\s*["']([a-zA-Z0-9_-]+)["']\s*\)\s*['"]?[^>]*>([\s\S]*?)<\/a>/gi;
  let em: RegExpExecArray | null;
  while ((em = epRe.exec(clean)) !== null) {
    const hash = em[1].trim();
    const inner = em[2];
    const numM =
      inner.match(/class\s*=\s*['"][^'"]*watch2[^'"]*['"][^>]*>\s*(\d+)/i) ||
      inner.match(/\b(\d+)\b/);
    const epNum = Math.max(1, Number(numM?.[1] || 1));
    if (!hash) continue;
    episodesMap.set(epNum, {
      number: epNum,
      title: `${title} — Episode ${epNum}`,
      durationSeconds: 1440,
      synopsis: stripTagsSimple(descM?.[1] || '') || `${title} Episode ${epNum} HD stream.`,
      stillUrl: posterM?.[1] ? toAbsAnimeHeavenUrl(posterM[1]) : '',
      introStartSeconds: 30,
      introEndSeconds: 105,
      sceneTheme: 'kyoto-rain',
      sankaEpisodeId: hash,
      sankaProvider: 'animeheaven',
    });
  }

  const episodes = Array.from(episodesMap.values()).sort((a, b) => a.number - b.number);
  if (episodes.length === 0) return null;

  const isMovie = episodes.length === 1 && /movie|film/i.test(clean);
  const poster = posterM?.[1] ? toAbsAnimeHeavenUrl(posterM[1]) : '';
  return {
    id: normalizeMediaId(`ah-${animeKey}`),
    title,
    aliases: nativeOrAlt ? [nativeOrAlt] : [],
    mediaType: isMovie ? 'Movie' : 'Anime',
    origin: 'Japanese',
    year: 2024,
    status: 'Completed',
    studioOrAuthor: 'Global Anime HD',
    rating: 8.4,
    ratingCount: 640,
    popularity: 860,
    genres: genres.length > 0 ? genres.slice(0, 6) : ['Anime', 'HD'],
    synopsis: stripTagsSimple(descM?.[1] || '') || `${title} streamed via Global Anime HD.`,
    coverUrl: poster,
    bannerUrl: poster,
    audioLanguages: ['Japanese', 'English'],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: ['Auto', '1080p', '720p', '480p'],
    episodeCount: episodes.length,
    chapterCount: 0,
    episodes,
    sourceLabel: 'Global HD Mirrors',
    sankaAnimeId: animeKey,
    sankaProvider: 'animeheaven',
  };
}

export interface AnimeHeavenGateMirror {
  label: string;
  url: string;
}

export function parseAnimeHeavenGateHtml(
  html: string,
  expectedHash?: string
): { primaryUrl: string; mirrors: AnimeHeavenGateMirror[] } {
  const clean = stripHtmlComments(html);
  const rawUrls: string[] = [];
  const srcRe = /<source\b[^>]*src=['"](https?:\/\/[^'"]+\.mp4[^'"]*)['"]/gi;
  let m: RegExpExecArray | null;
  while ((m = srcRe.exec(clean)) !== null) {
    const u = decodeHtmlEntitiesSimple(m[1]).trim();
    if (!u || /[?&](bot|error\d*|decoy)(?:[=&]|$)/i.test(u)) continue;
    if (!rawUrls.includes(u)) rawUrls.push(u);
  }
  const cleanExpected = String(expectedHash || '').trim().toLowerCase();
  const hashMatched =
    cleanExpected.length >= 6
      ? rawUrls.filter((u) => u.toLowerCase().includes(cleanExpected))
      : [];
  const chosenUrls = hashMatched.length > 0 ? hashMatched : rawUrls;
  const mirrors: AnimeHeavenGateMirror[] = chosenUrls.map((url, idx) => {
    const hostM = url.match(/^https?:\/\/([a-z0-9-]+)\./i);
    const node = hostM ? hostM[1].toUpperCase() : `HD${idx + 1}`;
    return {
      label: `Global HD · ${node}`,
      url,
    };
  });
  return {
    primaryUrl: mirrors[0]?.url || '',
    mirrors,
  };
}

export interface SamehadakuDirectHit {
  slug: string;
  title: string;
  posterUrl: string;
  href: string;
}

export function parseSamehadakuDirectSearchHtml(html: string): SamehadakuDirectHit[] {
  const mainMatch = String(html || '').match(/<main\b[\s\S]*?<\/main>/i);
  const scope = stripHtmlComments(mainMatch ? mainMatch[0] : html);
  const hits: SamehadakuDirectHit[] = [];
  const seen = new Set<string>();
  const postRe = /<article\b[^>]*class=['"][^'"]*animpost[^'"]*['"][^>]*>([\s\S]*?)<\/article>/gi;
  let m: RegExpExecArray | null;
  while ((m = postRe.exec(scope)) !== null) {
    const block = m[1];
    const hrefM = block.match(/<a\b[^>]*href=['"](https?:\/\/[^'"]*\/anime\/([^/'"]+)\/?)['"]/i);
    if (!hrefM) continue;
    const href = hrefM[1];
    const slug = hrefM[2].trim();
    if (!slug || seen.has(slug)) continue;
    const titleM =
      block.match(/<div\b[^>]*class=['"][^'"]*title[^'"]*['"][^>]*>([\s\S]*?)<\/div>/i) ||
      block.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
    const title = cleanSankaTitle(stripTagsSimple(titleM?.[1] || slug.replace(/-/g, ' ')));
    if (!title || isExplicitGlobalTitleOrGenre(title)) continue;
    const imgM = block.match(/<img\b[^>]*src=['"](https?:\/\/[^'"]+)['"]/i);
    seen.add(slug);
    hits.push({
      slug,
      title,
      posterUrl: imgM?.[1] || '',
      href,
    });
  }
  return hits;
}

export function parseSamehadakuDirectDetailHtml(html: string, slug: string): MediaItem | null {
  const clean = stripHtmlComments(html);
  const titleM =
    clean.match(/<h1\b[^>]*class=['"][^'"]*entry-title[^'"]*['"][^>]*>([\s\S]*?)<\/h1>/i) ||
    clean.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const title = cleanSankaTitle(stripTagsSimple(titleM?.[1] || slug.replace(/-/g, ' ')));
  if (!title || isExplicitGlobalTitleOrGenre(title)) return null;

  const posterM = clean.match(/<div\b[^>]*class=['"][^'"]*thumb[^'"]*['"][^>]*>[\s\S]*?<img\b[^>]*src=['"](https?:\/\/[^'"]+)['"]/i);
  const episodesMap = new Map<number, Episode>();
  const epRe = /<a\b[^>]*href=['"](https?:\/\/[^'"]+\/([^/'"]+)\/?)['"][^>]*>([\s\S]*?)<\/a>/gi;
  const listScopeM = clean.match(/<div\b[^>]*class=['"][^'"]*lstepsiode[^'"]*['"][^>]*>([\s\S]*?)<\/div>/i);
  const epScope = listScopeM ? listScopeM[1] : clean;
  let m: RegExpExecArray | null;
  while ((m = epRe.exec(epScope)) !== null) {
    const epSlug = m[2].trim();
    const label = stripTagsSimple(m[3]);
    const numM = epSlug.match(/episode-(\d+)/i) || label.match(/\b(\d+)\b/);
    if (!numM) continue;
    const epNum = Math.max(1, Number(numM[1]));
    episodesMap.set(epNum, {
      number: epNum,
      title: `${title} — Episode ${epNum}`,
      durationSeconds: 1440,
      synopsis: `${title} Episode ${epNum} HD stream.`,
      stillUrl: posterM?.[1] || '',
      introStartSeconds: 30,
      introEndSeconds: 105,
      sceneTheme: 'kyoto-rain',
      sankaEpisodeId: `direct:${epSlug}`,
      sankaProvider: 'samehadaku',
    });
  }
  const episodes = Array.from(episodesMap.values()).sort((a, b) => a.number - b.number);
  if (episodes.length === 0) return null;

  return {
    id: normalizeMediaId(`shd-${slug}`),
    title,
    mediaType: 'Anime',
    origin: 'Japanese',
    year: 2024,
    status: 'Completed',
    studioOrAuthor: 'Samehadaku Direct HD',
    rating: 8.3,
    ratingCount: 520,
    popularity: 820,
    genres: ['Anime', 'HD'],
    synopsis: `${title} episodes indexed via Samehadaku Direct HD.`,
    coverUrl: posterM?.[1] || '',
    bannerUrl: posterM?.[1] || '',
    audioLanguages: ['Japanese', 'English'],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: ['Auto', '720p', '480p'],
    episodeCount: episodes.length,
    chapterCount: 0,
    episodes,
    sourceLabel: 'Samehadaku Direct HD',
    sankaAnimeId: `direct:${slug}`,
    sankaProvider: 'samehadaku',
  };
}

export interface SamehadakuEpisodeMirrorCandidate {
  label: string;
  url: string;
  kind: 'pixeldrain' | 'blogger' | 'iframe';
}

export function parseSamehadakuDirectEpisodeHtml(html: string): {
  candidates: SamehadakuEpisodeMirrorCandidate[];
} {
  const clean = stripHtmlComments(html);
  const candidates: SamehadakuEpisodeMirrorCandidate[] = [];
  const seen = new Set<string>();

  const pdRe = /https?:\/\/(?:www\.)?pixeldrain\.com\/u\/([a-zA-Z0-9_-]+)/gi;
  let pm: RegExpExecArray | null;
  while ((pm = pdRe.exec(clean)) !== null) {
    const fileUrl = `https://pixeldrain.com/api/file/${pm[1]}?download`;
    if (!seen.has(fileUrl)) {
      seen.add(fileUrl);
      candidates.push({ label: 'Pixeldrain HD', url: fileUrl, kind: 'pixeldrain' });
    }
  }

  const blRe = /https?:\/\/(?:www\.)?blogger\.com\/video\.g\?token=[a-zA-Z0-9_%-]+/gi;
  let bm: RegExpExecArray | null;
  while ((bm = blRe.exec(clean)) !== null) {
    const u = decodeHtmlEntitiesSimple(bm[0]);
    if (!seen.has(u)) {
      seen.add(u);
      candidates.push({ label: 'Blogger Direct HD', url: u, kind: 'blogger' });
    }
  }

  const iframeRe = /<iframe\b[^>]*src=['"](https?:\/\/[^'"]+)['"]/gi;
  let im: RegExpExecArray | null;
  while ((im = iframeRe.exec(clean)) !== null) {
    const u = decodeHtmlEntitiesSimple(im[1]);
    if (!seen.has(u) && !/facebook\.com|disqus|googleads/i.test(u)) {
      seen.add(u);
      candidates.push({ label: 'Verified Embed HD', url: u, kind: 'iframe' });
    }
  }

  return { candidates };
}

export function isExplicitComickEntry(raw: any): boolean {
  const rating = String(raw?.content_rating || '').toLowerCase();
  if (rating === 'erotica' || rating === 'pornographic' || rating === 'hentai') return true;
  const genreNames: string[] = Array.isArray(raw?.md_comic_md_genres)
    ? raw.md_comic_md_genres.map((g: any) => String(g?.md_genres?.name || g?.name || ''))
    : Array.isArray(raw?.genres)
      ? raw.genres.map((g: any) => String(g || ''))
      : [];
  if (genreNames.some((g) => /\b(hentai|erotica|smut|adult|pornographic|doujinshi)\b/i.test(g))) {
    return true;
  }
  return isExplicitGlobalTitleOrGenre(String(raw?.title || ''), genreNames);
}

export function mapComickSearchEntry(raw: any, index = 0): MediaItem | null {
  if (!raw || isExplicitComickEntry(raw)) return null;
  const slug = String(raw.slug || '').trim();
  const title = cleanSankaTitle(String(raw.title || '').trim());
  if (!slug || !title) return null;

  const country = String(raw.country || '').toLowerCase();
  const mediaType: MediaType =
    country === 'kr' ? 'Manhwa' : country === 'cn' || country === 'tw' || country === 'hk' ? 'Manhua' : country === 'us' || country === 'gb' ? 'Comic' : 'Manga';
  const origin: MediaOrigin =
    mediaType === 'Manhwa' ? 'Korean' : mediaType === 'Manhua' ? 'Chinese' : mediaType === 'Comic' ? 'English' : 'Japanese';

  const coverKey = raw.md_covers?.[0]?.b2key;
  const coverUrl = coverKey
    ? `/api/manga/image?url=${encodeURIComponent(`https://meo.comick.pictures/${coverKey}`)}`
    : '';
  const ratingRaw = Number(raw.bayesian_rating || raw.rating || 8.4);
  const rating = Number.isFinite(ratingRaw) && ratingRaw > 0 ? Math.min(10, Number(ratingRaw.toFixed(1))) : 8.4;
  const chapCount = Math.max(1, Number(raw.last_chapter) || 24);
  const ratingTag = String(raw.content_rating || 'safe').toLowerCase();
  const genres: string[] = Array.isArray(raw.md_comic_md_genres)
    ? raw.md_comic_md_genres.map((g: any) => String(g?.md_genres?.name || g?.name || '')).filter(Boolean).slice(0, 6)
    : [];

  return {
    id: normalizeMediaId(`ck-${slug}`),
    title,
    aliases: Array.isArray(raw.md_titles)
      ? raw.md_titles.map((t: any) => String(t?.title || '').trim()).filter(Boolean).slice(0, 4)
      : [],
    mediaType,
    origin,
    year: Number(raw.year || 2023) || 2023,
    status: Number(raw.status) === 2 ? 'Completed' : 'Ongoing',
    studioOrAuthor: 'ComicK Global Index',
    rating,
    ratingCount: Math.max(100, Number(raw.follow_count || 500) || 500),
    popularity: Math.max(300, 920 - index * 10),
    genres: genres.length > 0 ? genres : [mediaType, 'Adventure'],
    synopsis: String(raw.desc || `${title} — worldwide ${mediaType} indexed in English HD via ComicK.`).slice(0, 420),
    coverUrl,
    bannerUrl: coverUrl,
    audioLanguages: [],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: [],
    episodeCount: 0,
    chapterCount: chapCount,
    sourceLabel: 'ComicK Global HD',
    contentRating: ratingTag === 'suggestive' ? 'suggestive' : 'safe',
  };
}

export function mapComickChapterList(
  chaptersRaw: any[],
  mediaId: string,
  slug: string
): MangaChapter[] {
  const byChap = new Map<number, { chapNum: number; hid: string; title: string; date: string; up: number; pages: number }>();
  for (const ch of chaptersRaw || []) {
    if (!ch || !ch.hid) continue;
    const lang = String(ch.lang || 'en').toLowerCase();
    if (lang !== 'en') continue;
    const chapNum = Number(ch.chap ?? 0);
    if (!Number.isFinite(chapNum) || chapNum < 0) continue;
    const up = Number(ch.up_count || 0);
    const existing = byChap.get(chapNum);
    if (!existing || up > existing.up) {
      byChap.set(chapNum, {
        chapNum,
        hid: String(ch.hid),
        title: String(ch.title || `Chapter ${chapNum}`),
        date: String(ch.created_at || ch.updated_at || '').slice(0, 10),
        up,
        pages: Math.max(12, Number(ch.page_count || 20)),
      });
    }
  }
  return Array.from(byChap.values())
    .sort((a, b) => a.chapNum - b.chapNum)
    .map((c) => ({
      id: `${mediaId}-ck-${c.chapNum}`,
      number: c.chapNum,
      title: c.title || `Chapter ${c.chapNum}`,
      pageCount: c.pages,
      language: 'English',
      releasedAt: c.date || 'Available now',
      externalChapterId: `ck:${slug}:${c.hid}:${c.chapNum}`,
    }));
}

export function extractComickImageUrls(payload: any): string[] {
  let imgs: any[] = [];
  if (typeof payload === 'string') {
    const scriptM = payload.match(/<script\b[^>]*id=['"]?chapter-data['"]?[^>]*>([\s\S]*?)<\/script>/i);
    if (scriptM?.[1]) {
      try {
        const parsed = JSON.parse(scriptM[1]);
        if (Array.isArray(parsed?.images)) imgs = parsed.images;
        else if (Array.isArray(parsed?.chapter?.images)) imgs = parsed.chapter.images;
      } catch {
        // fallback below
      }
    }
    if (imgs.length === 0) {
      const arrM = payload.match(/"images"\s*:\s*(\[\s*\{[\s\S]*?\}\s*\])/i);
      if (arrM?.[1]) {
        try {
          imgs = JSON.parse(arrM[1]);
        } catch {
          try {
            imgs = JSON.parse(arrM[1].replace(/\\\//g, '/'));
          } catch {
            // ignore
          }
        }
      }
    }
  } else {
    imgs = Array.isArray(payload?.chapter?.images)
      ? payload.chapter.images
      : Array.isArray(payload?.images)
        ? payload.images
        : [];
  }

  const out: string[] = [];
  for (const im of imgs) {
    const raw = (
      typeof im === 'string'
        ? im
        : typeof im?.url === 'string'
          ? im.url
          : typeof im?.b2key === 'string'
            ? `https://meo.comick.pictures/${im.b2key}`
            : ''
    )
      .replace(/\\\//g, '/')
      .trim();
    if (raw && /^https?:\/\//i.test(raw) && !out.includes(raw)) {
      out.push(raw);
    }
  }
  return out;
}

const ARCHIVE_NOISE_RE = /\b(review|reaction|amv|trailer|promo|teaser|opening|ending|ost|soundtrack|podcast|extras|menu|cutscenes|abandon|bliptv|twitch|farts|concert|symphony)\b/i;

export function scoreArchiveOrgDoc(doc: any, variants: string[]): number {
  const title = String(doc?.title || doc?.identifier || '').trim();
  if (!title || isExplicitGlobalTitleOrGenre(title)) return 0;
  if (ARCHIVE_NOISE_RE.test(title)) return 0;
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const titleN = norm(title);
  let best = 0;
  for (const v of variants) {
    const vN = norm(v);
    if (!vN || vN.length < 3) continue;
    if (titleN === vN) best = Math.max(best, 100);
    else if (titleN.startsWith(vN) || vN.startsWith(titleN)) best = Math.max(best, 92);
    else if (titleN.includes(vN)) best = Math.max(best, 84);
    else {
      const vTokens = vN.split(/\s+/).filter((t) => t.length >= 2);
      const tTokens = new Set(titleN.split(/\s+/));
      const matched = vTokens.filter((t) => tTokens.has(t)).length;
      if (vTokens.length > 0 && matched === vTokens.length) best = Math.max(best, 80);
    }
  }
  if (best < 72) return 0;
  const dl = Number(doc?.downloads || 0);
  return best + (dl > 1000 ? 6 : 0);
}

export function pickArchiveOrgEpisodeFile(
  files: Array<{ name?: string; size?: number | string }>,
  epNum: number,
  isMovie = false
): string | null {
  const mp4s = (files || [])
    .filter((f) => typeof f?.name === 'string' && /\.(mp4|mkv|webm)$/i.test(f.name) && Number(f.size || 0) > 1024 * 1024)
    .map((f) => ({
      name: String(f.name),
      size: Number(f.size || 0),
      isIa: /\.ia\.mp4$/i.test(String(f.name)),
    }));
  if (mp4s.length === 0) return null;
  if (isMovie && mp4s.length === 1) return mp4s[0].name;

  const epStr = String(epNum);
  const padded = epStr.padStart(2, '0');
  const epRegexes = [
    new RegExp(`(?:^|[^0-9])(?:ep(?:isode)?\\s*[-_.]*0*${epStr})(?:[^0-9]|$)`, 'i'),
    new RegExp(`(?:^|[\\s._-])0*${epStr}(?:\\.[a-z0-9]+|[^0-9]|$)`, 'i'),
    new RegExp(`(?:^|[^0-9])${padded}(?:[^0-9]|$)`, 'i'),
  ];

  const scored = mp4s
    .map((f) => {
      let score = f.isIa ? -10 : 10;
      if (epRegexes[0].test(f.name)) score += 100;
      else if (epRegexes[1].test(f.name)) score += 70;
      else if (epRegexes[2].test(f.name)) score += 50;
      else if (isMovie) score += 20;
      return { name: f.name, score, size: f.size };
    })
    .filter((x) => x.score >= 30 || (isMovie && mp4s.length <= 2))
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : b.size - a.size));

  return scored[0]?.name || null;
}

const DM_SPAM_RE = /\b(reaction|review|trailer|teaser|amv|promo|opening|ending|tiktok|shorts|gacha|roblox|cutscenes|soundtrack|ost|menu)\b/i;

export function scoreDailymotionEpisode(
  video: any,
  variants: string[],
  epNum: number,
  isMovie = false
): number {
  const title = String(video?.title || '').trim();
  const duration = Number(video?.duration || 0);
  if (!title || isExplicitGlobalTitleOrGenre(title)) return 0;
  if (DM_SPAM_RE.test(title)) return 0;
  const minDur = isMovie ? 1800 : 300;
  if (!Number.isFinite(duration) || duration < minDur) return 0;

  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const tNorm = norm(title);
  let titleScore = 0;
  for (const v of variants) {
    const vNorm = norm(v);
    if (!vNorm || vNorm.length < 3) continue;
    if (tNorm.includes(vNorm)) {
      titleScore = Math.max(titleScore, 60);
    } else {
      const vt = vNorm.split(/\s+/).filter((x) => x.length >= 2);
      const tt = new Set(tNorm.split(/\s+/));
      if (vt.length > 0 && vt.every((x) => tt.has(x))) {
        titleScore = Math.max(titleScore, 52);
      }
    }
  }
  if (titleScore === 0) return 0;

  if (!isMovie) {
    const epRe = new RegExp(`(?:ep(?:isode)?\\s*0*${epNum}|\\b0?${epNum}\\b)`, 'i');
    if (!epRe.test(title)) return 0;
  }
  return titleScore + (duration >= 1100 ? 30 : 20);
}
