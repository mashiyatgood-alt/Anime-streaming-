import type { Episode, MediaItem, SankaProvider } from '../types/media.ts';
import { normalizeMediaId } from './validation.ts';

export interface SankaHomeAnimeEntry {
  title: string;
  poster?: string;
  episodes?: number | null;
  releaseDay?: string;
  latestReleaseDate?: string;
  lastReleaseDate?: string;
  score?: string | number;
  status?: string;
  animeId: string;
  href?: string;
  otakudesuUrl?: string;
  genreList?: Array<{ title: string; genreId?: string }>;
}

export interface SankaEpisodeItem {
  title: string;
  eps?: number;
  date?: string;
  episodeId: string;
  href?: string;
  otakudesuUrl?: string;
}

export interface SankaAnimeDetailPayload {
  title?: string;
  poster?: string;
  japanese?: string;
  score?: string | number;
  producers?: string;
  type?: string;
  status?: string;
  episodes?: number | null;
  duration?: string;
  aired?: string;
  studios?: string;
  synopsis?: {
    paragraphs?: string[];
  };
  genreList?: Array<{ title: string; genreId?: string }>;
  episodeList?: SankaEpisodeItem[];
}

const DAY_MAP: Record<string, string> = {
  senin: 'Mon',
  selasa: 'Tue',
  rabu: 'Wed',
  kamis: 'Thu',
  jumat: 'Fri',
  sabtu: 'Sat',
  minggu: 'Sun',
};

export function translateReleaseDay(day?: string): string {
  if (!day) return '';
  const key = day.trim().toLowerCase();
  return DAY_MAP[key] || day.trim();
}

export function cleanSankaTitle(raw: string): string {
  return String(raw || 'Untitled Anime')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s*\(Episode\s*\d+[^)]*\)/gi, '')
    .replace(/\s*\(Batch\)/gi, '')
    .replace(/\s*\[?\s*(?:Subtitle Indonesia|Sub Indo)\s*\]?$/i, '')
    .trim();
}

export function parseScore(raw?: string | number | { value?: string | number }): number {
  const val = typeof raw === 'object' && raw !== null ? raw.value : raw;
  const cleaned = String(val ?? '').replace(/[^0-9.]/g, '');
  const num = Number(cleaned);
  if (Number.isFinite(num) && num > 0 && num <= 10) {
    return Number(num.toFixed(1));
  }
  return 8.3;
}

export function extractYearFromAired(aired?: string): number {
  if (!aired) return 2026;
  const match = String(aired).match(/(19\d{2}|20\d{2})/);
  return match ? Number(match[1]) : 2026;
}

export function mapSankaAnimeCard(
  entry: SankaHomeAnimeEntry,
  kind: 'ongoing' | 'completed' = 'ongoing',
  index = 0
): MediaItem {
  const title = cleanSankaTitle(entry.title);
  const animeId = String(entry.animeId || normalizeMediaId(title));
  const id = normalizeMediaId(`sanka-${animeId}`);
  const statusRaw = String(entry.status || '').toLowerCase();
  const isCompleted = kind === 'completed' || statusRaw === 'completed' || statusRaw === 'finished';
  const epCount = Math.max(1, Number(entry.episodes) || 12);
  const score = parseScore(entry.score);
  const dayLabel = translateReleaseDay(entry.releaseDay);
  const dateLabel = entry.latestReleaseDate || entry.lastReleaseDate || '';
  const genres =
    Array.isArray(entry.genreList) && entry.genreList.length > 0
      ? entry.genreList.map((g) => g.title).filter(Boolean).slice(0, 6)
      : ['Anime', isCompleted ? 'Completed' : 'Ongoing'];

  const sourceLabel = isCompleted
    ? `Completed · ${epCount} Eps`
    : `Ep ${epCount}${dayLabel ? ` · ${dayLabel}` : ''}`;

  const synopsis = isCompleted
    ? `Completed series (${epCount} episodes) rated ${score}/10. Latest update: ${dateLabel || 'Available now'}.`
    : `Currently airing (${epCount} episodes released). New episodes release${dayLabel ? ` every ${dayLabel}` : ' weekly'}${dateLabel ? ` · Latest: ${dateLabel}` : ''}.`;

  return {
    id,
    title,
    mediaType: 'Anime',
    origin: 'Japanese',
    year: 2026,
    status: isCompleted ? 'Completed' : 'Ongoing',
    studioOrAuthor: 'Otakudesu / Sanka Feed',
    rating: score,
    ratingCount: isCompleted ? 1200 + index * 40 : 850 + index * 30,
    popularity: Math.max(400, 960 - index * 12),
    genres,
    synopsis,
    coverUrl: entry.poster || `/api/artwork/${id}.svg?title=${encodeURIComponent(title)}`,
    bannerUrl: entry.poster || `/api/artwork/${id}.svg?title=${encodeURIComponent(title)}`,
    audioLanguages: ['Japanese', 'English', 'Bangla'],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: ['Auto', '720p', '480p', '360p'],
    episodeCount: epCount,
    chapterCount: 0,
    sourceLabel,
    sankaAnimeId: animeId,
    sankaProvider: 'otakudesu',
    releaseDay: dayLabel || undefined,
    latestReleaseDate: dateLabel || undefined,
    otakudesuUrl: entry.otakudesuUrl || undefined,
    externalUrl: entry.otakudesuUrl || undefined,
  };
}

export function mapSankaAnimeDetail(
  animeId: string,
  detail: SankaAnimeDetailPayload,
  fallbackPoster?: string
): MediaItem {
  const title = cleanSankaTitle(detail.title || animeId);
  const id = normalizeMediaId(`sanka-${animeId}`);
  const isMovie = String(detail.type || '').toLowerCase() === 'movie';
  const isCompleted = String(detail.status || '').toLowerCase() !== 'ongoing';
  const score = parseScore(detail.score);
  const year = extractYearFromAired(detail.aired);
  const genres =
    Array.isArray(detail.genreList) && detail.genreList.length > 0
      ? detail.genreList.map((g) => g.title).filter(Boolean).slice(0, 6)
      : ['Action', 'Adventure'];
  const synopsisText =
    Array.isArray(detail.synopsis?.paragraphs) && detail.synopsis.paragraphs.length > 0
      ? detail.synopsis.paragraphs.join(' ').trim()
      : `${title} — stream all episodes with subtitles on soraka.tv.`;

  const coverUrl = detail.poster || fallbackPoster || `/api/artwork/${id}.svg?title=${encodeURIComponent(title)}`;

  const rawEps = Array.isArray(detail.episodeList) ? detail.episodeList : [];
  const episodes: Episode[] = rawEps
    .map((ep, idx): Episode => {
      const epNum = Number(ep.eps) || idx + 1;
      return {
        number: epNum,
        title: cleanSankaTitle(ep.title || `Episode ${epNum}`),
        durationSeconds: 1440,
        synopsis: synopsisText,
        stillUrl: coverUrl,
        introStartSeconds: 30,
        introEndSeconds: 105,
        sceneTheme: 'kyoto-rain',
        sankaEpisodeId: ep.episodeId,
        sankaProvider: 'otakudesu',
        releasedAt: ep.date || undefined,
        externalUrl: ep.otakudesuUrl || undefined,
      };
    })
    .sort((a, b) => a.number - b.number);

  const epCount = Number(detail.episodes) || episodes.length || 12;

  return {
    id,
    title,
    nativeTitle: detail.japanese || undefined,
    mediaType: isMovie ? 'Movie' : 'Anime',
    origin: 'Japanese',
    year,
    status: isCompleted ? 'Completed' : 'Ongoing',
    studioOrAuthor: detail.studios || 'Japanese Animation Studio',
    rating: score,
    ratingCount: 1400,
    popularity: 880,
    genres,
    synopsis: synopsisText,
    coverUrl,
    bannerUrl: coverUrl,
    audioLanguages: ['Japanese', 'English', 'Bangla'],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: ['Auto', '720p', '480p', '360p'],
    episodeCount: epCount,
    chapterCount: 0,
    episodes,
    sourceLabel: isCompleted ? `Completed · ${epCount} Eps` : `Ongoing · ${epCount} Eps`,
    sankaAnimeId: animeId,
    sankaProvider: 'otakudesu',
  };
}

export function mergeAniListEnrichment(
  item: MediaItem,
  ani?: {
    coverUrl?: string;
    bannerUrl?: string;
    genres?: string[];
    synopsis?: string;
    nativeTitle?: string;
    trailerYoutubeId?: string;
    year?: number;
    rating?: number;
    studioOrAuthor?: string;
    countryOfOrigin?: string;
  } | null
): MediaItem {
  if (!ani) return item;
  const fallbackRating = item.rating > 0 && item.rating !== 8.3 ? item.rating : ani.rating || item.rating;
  const isComic =
    item.mediaType === 'Manga' || item.mediaType === 'Manhwa' || item.mediaType === 'Manhua';
  let mediaType = item.mediaType;
  let origin = item.origin;
  if (isComic && ani.countryOfOrigin) {
    if (ani.countryOfOrigin === 'KR') {
      mediaType = 'Manhwa';
      origin = 'Korean';
    } else if (ani.countryOfOrigin === 'CN' || ani.countryOfOrigin === 'TW') {
      mediaType = 'Manhua';
      origin = 'Chinese';
    } else if (ani.countryOfOrigin === 'JP') {
      mediaType = 'Manga';
      origin = 'Japanese';
    }
  }
  const nextCoverUrl = ani.coverUrl || item.coverUrl;
  const nextBannerUrl = ani.bannerUrl || ani.coverUrl || item.bannerUrl;
  const upgradedEpisodes = item.episodes?.map((ep) => {
    const needsStillUpgrade =
      !ep.stillUrl ||
      ep.stillUrl === item.coverUrl ||
      isBlockedSourceImageUrl(ep.stillUrl);
    return needsStillUpgrade
      ? { ...ep, stillUrl: nextBannerUrl || nextCoverUrl }
      : ep;
  });

  return {
    ...item,
    mediaType,
    origin,
    nativeTitle: item.nativeTitle || ani.nativeTitle,
    coverUrl: nextCoverUrl,
    bannerUrl: nextBannerUrl,
    genres: ani.genres && ani.genres.length > 0 ? ani.genres : item.genres,
    synopsis: ani.synopsis && ani.synopsis.length > 40 ? ani.synopsis : item.synopsis,
    trailerYoutubeId: item.trailerYoutubeId || ani.trailerYoutubeId,
    year: ani.year || item.year,
    rating: fallbackRating,
    episodes: upgradedEpisodes,
    studioOrAuthor:
      (item.studioOrAuthor === 'Otakudesu / Sanka Feed' ||
        item.studioOrAuthor === 'Komiku Live Feed' ||
        item.studioOrAuthor === 'Komiku Latest') &&
      ani.studioOrAuthor
        ? ani.studioOrAuthor
        : item.studioOrAuthor,
  };
}

export interface SankaServerOption {
  title: string;
  serverId: string;
  href?: string;
}

export interface SankaQualityGroup {
  title: string;
  serverList?: SankaServerOption[];
}

const FRAME_BLOCKED_STREAM_HOSTS =
  /(^|\.)(arena\.ai|lmarena\.ai|desustream\.net|otakudesu\.blog|biji\.sankavollerei\.web\.id|odvidhide\.com|vidhide\.\w+|vidhidevip\.\w+|vidhidepro\.\w+|vidhideplus\.\w+|dhtpre\.com|peytonepre\.com|movearnpre\.com|smoothpre\.com|filedon\.co|filelions\.\w+|streamwish\.\w+|yourupload\.com|streamtape\.\w+|dood\.\w+|doodstream\.\w+|krakenfiles\.\w+|krakencdn\.\w+|filemoon\.\w+|mixdrop\.\w+|hxfile\.co|vidguard\.\w+|listeamed\.net|streamruby\.\w+|streamhub\.\w+|voe\.sx|supervideo\.\w+|fembed\.\w+|mp4upload\.com|vidsrc\.\w+|2embed\.\w+|1xbet\.\w+|melbet\.\w+|mostbet\.\w+)$/i;

const SAFE_EMBED_HOSTS =
  /(^|\.)(mega\.nz|ok\.ru|odnoklassniki\.ru|blogger\.com|youtube\.com|youtube-nocookie\.com|youtu\.be|archive\.org|dailymotion\.com|vimeo\.com|player\.vimeo\.com|streamable\.com|drive\.google\.com)$/i;

export function isSafeEmbedUrl(url?: string): boolean {
  const trimmed = String(url || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/api/video-proxy')) return true;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (FRAME_BLOCKED_STREAM_HOSTS.test(parsed.hostname)) return false;
    return SAFE_EMBED_HOSTS.test(parsed.hostname);
  } catch {
    return false;
  }
}

export function isFrameBlockedStreamUrl(url?: string): boolean {
  const trimmed = String(url || '').trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/api/video-proxy')) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return true;
    return FRAME_BLOCKED_STREAM_HOSTS.test(parsed.hostname);
  } catch {
    return true;
  }
}

export type StreamKind = 'video' | 'iframe' | 'blocked';

export function classifyStreamUrl(url?: string): StreamKind {
  const trimmed = String(url || '').trim();
  if (!trimmed) return 'blocked';
  if (trimmed.startsWith('/api/video-proxy')) return 'video';
  if (isFrameBlockedStreamUrl(trimmed)) return 'blocked';
  const lower = trimmed.toLowerCase().split('?')[0];
  if (lower.endsWith('.mp4') || lower.endsWith('.webm') || lower.endsWith('.m3u8')) {
    return 'video';
  }
  if (!isSafeEmbedUrl(trimmed)) {
    return 'blocked';
  }
  return 'iframe';
}

export function detectBlockedEmbedHtml(html: string): boolean {
  if (!html) return false;
  if (/"streams"\s*:\s*\[\s*\]/i.test(html)) return true;
  return /loaded in sandbox mode|remove sandbox attribute|disable sandbox|please contact the site administrator|1xbet|melbet|mostbet|parimatch|betwinner|sandbox mode is not allowed|sandboxed iframe|krakenfiles\.com|cannot be embedded|sandboxed|an error occurred\.?\s*please try again later|this video is unavailable|playback on other websites has been disabled|file was deleted|video has been removed/i.test(
    html
  );
}

export function extractDirectVideoUrlFromHtml(html: string): string {
  if (!html) return '';
  const normalized = html
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\\u003d/gi, '=')
    .replace(/\\u0026/gi, '&')
    .replace(/\\u002f/gi, '/')
    .replace(/\\\//g, '/');

  const gvMatches = Array.from(
    normalized.matchAll(/"(https?:\/\/[^"'\s\\]*googlevideo\.com\/videoplayback[^"'\s\\]+)"/gi)
  ).map((m) => m[1]);
  const preferredGv =
    gvMatches.find((u) => /[?&]itag=37\b/i.test(u)) ||
    gvMatches.find((u) => /[?&]itag=22\b/i.test(u)) ||
    gvMatches.find((u) => /[?&]itag=59\b/i.test(u)) ||
    gvMatches.find((u) => /[?&]itag=18\b/i.test(u)) ||
    gvMatches.find((u) => !/[?&]mime=audio/i.test(u));
  if (preferredGv && !/doubleclick|1xbet|ads|tracker|banner/i.test(preferredGv)) {
    return preferredGv.trim();
  }

  const patterns = [
    /(?:["']?(?:file|src|url)["']?)\s*[:=]\s*["'](https?:\/\/[^"'\s]+\.(?:mp4|webm|m3u8)(?:\?[^"'\s]*)?)["']/i,
    /<source[^>]+src=["'](https?:\/\/[^"'\s]+\.(?:mp4|webm|m3u8)(?:\?[^"'\s]*)?)["']/i,
    /"(https?:\/\/[^"'\s]+\.wibufile\.com\/[^"'\s]+\.(?:mp4|m3u8)[^"'\s]*)"/i,
    /"(https?:\/\/pixeldrain\.com\/api\/file\/[^"'\s]+)"/i,
    /"(https?:\/\/[^"'\s]+\.(?:m3u8|mp4)(?:\?[^"'\s]*)?)"/i,
  ];
  for (const regex of patterns) {
    const match = normalized.match(regex);
    if (match?.[1]) {
      const candidate = match[1].trim();
      if (!/doubleclick|1xbet|ads|tracker|banner/i.test(candidate)) {
        return candidate;
      }
    }
  }
  return '';
}

const EMBED_SERVER_PRIORITY: Array<[RegExp, number]> = [
  [/blogger/i, 140],
  [/wibufile/i, 130],
  [/mp4upload/i, 125],
  [/ok\.ru/i, 120],
  [/pixel/i, 115],
  [/kraken/i, -50],
  [/mega/i, 105],
  [/premium/i, 100],
  [/blogspot/i, 96],
  [/vidhide/i, 30],
  [/filedon/i, 25],
  [/blogs/i, 20],
  [/odcdn|odstream|ondesu/i, -200],
];

function scoreServerHost(name: string): number {
  const clean = name.trim();
  for (const [pattern, score] of EMBED_SERVER_PRIORITY) {
    if (pattern.test(clean)) return score;
  }
  return 10;
}

function scoreQuality(label: string): number {
  const lower = label.toLowerCase();
  if (lower.includes('4k') || lower.includes('2160')) return 110;
  if (lower.includes('1080')) return 100;
  if (lower.includes('720')) return 75;
  if (lower.includes('480')) return 50;
  if (lower.includes('360')) return 25;
  return 0;
}

export function pickPreferredSankaServers(
  qualities: SankaQualityGroup[]
): Array<{ quality: string; title: string; serverId: string; embedLikely: boolean }> {
  const candidates: Array<{
    quality: string;
    title: string;
    serverId: string;
    score: number;
    embedLikely: boolean;
  }> = [];

  for (const group of qualities) {
    const quality = String(group.title || '').trim();
    for (const srv of group.serverList || []) {
      const title = String(srv.title || '').trim();
      const serverId = String(srv.serverId || '').trim();
      if (!serverId) continue;
      const hostScore = scoreServerHost(title);
      candidates.push({
        quality,
        title,
        serverId,
        score: hostScore + scoreQuality(quality),
        embedLikely: hostScore > 0,
      });
    }
  }

  return candidates
    .sort((a, b) => b.score - a.score)
    .map(({ quality, title, serverId, embedLikely }) => ({
      quality,
      title,
      serverId,
      embedLikely,
    }));
}

export interface SamehadakuCardEntry {
  title: string;
  poster?: string;
  type?: string;
  score?: string | number | { value?: string | number };
  status?: string;
  episodes?: string | number | null;
  releasedOn?: string;
  animeId: string;
  episodeId?: string;
  href?: string;
  samehadakuUrl?: string;
  genreList?: Array<{ title: string; genreId?: string }>;
}

export interface SamehadakuDetailPayload {
  title?: string;
  poster?: string;
  japanese?: string;
  english?: string;
  score?: string | number | { value?: string | number };
  type?: string;
  status?: string;
  episodes?: number | string | null;
  studios?: string;
  season?: string;
  aired?: string;
  synopsis?: { paragraphs?: string[] };
  genreList?: Array<{ title: string }>;
  episodeList?: Array<{
    title: string | number;
    episodeId: string;
    href?: string;
    samehadakuUrl?: string;
  }>;
}

export function deriveSamehadakuSeriesSlug(animeId: string): string {
  return String(animeId || '')
    .trim()
    .replace(/-episode-\d+(?:-\d+)?(?:-end|-batch)?$/i, '')
    .replace(/-batch(?:-part-\d+)?$/i, '')
    .replace(/-episode-special$/i, '')
    .trim();
}

export function cleanSamehadakuBaseTitle(rawTitle: string): string {
  return cleanSankaTitle(rawTitle)
    .replace(/\s+Episode\s+\d+(?:\s*-\s*\d+)?(?:\s*\[(?:END|BATCH)\])?$/i, '')
    .replace(/\s*\[BATCH\](?:\s+Part\s+\d+)?$/i, '')
    .trim();
}

export function filterSamehadakuSearchEntries(entries: SamehadakuCardEntry[]): {
  seriesEntries: SamehadakuCardEntry[];
  derivedSeries: SamehadakuCardEntry[];
  episodeGroups: Array<{ title: string; poster?: string; episodes: Array<{ number: number; episodeId: string; title: string }> }>;
} {
  const seriesEntries: SamehadakuCardEntry[] = [];
  const seenSeriesSlugs = new Set<string>();
  const derivedMap = new Map<string, SamehadakuCardEntry>();
  const episodeMap = new Map<
    string,
    { title: string; poster?: string; episodes: Array<{ number: number; episodeId: string; title: string }> }
  >();

  for (const entry of entries) {
    const animeId = String(entry.animeId || '').trim();
    if (!animeId) continue;
    const isBatch = /-batch(?:-part-\d+)?$/i.test(animeId) || /\[batch\]/i.test(entry.title || '');
    const epMatch = String(entry.title || '').match(/^(.+?)\s+Episode\s+(\d+)(?:\s+\[END\])?$/i);
    const isEpisodeCard = Boolean(epMatch) || /-episode-\d+(?:-\d+)?(?:-end|-batch)?$/i.test(animeId);

    if (!isBatch && !isEpisodeCard) {
      seriesEntries.push(entry);
      seenSeriesSlugs.add(animeId.toLowerCase());
      continue;
    }

    const baseSlug = deriveSamehadakuSeriesSlug(animeId);
    const baseTitle = cleanSamehadakuBaseTitle(entry.title || baseSlug);
    if (baseSlug && !seenSeriesSlugs.has(baseSlug.toLowerCase()) && !derivedMap.has(baseSlug.toLowerCase())) {
      derivedMap.set(baseSlug.toLowerCase(), {
        ...entry,
        title: baseTitle || entry.title,
        animeId: baseSlug,
      });
    }

    if (!isBatch && epMatch) {
      const epBaseTitle = epMatch[1].trim();
      const epNum = Number(epMatch[2]) || 1;
      const key = epBaseTitle.toLowerCase();
      const existing = episodeMap.get(key) || {
        title: epBaseTitle,
        poster: entry.poster,
        episodes: [],
      };
      if (!existing.episodes.some((e) => e.number === epNum)) {
        existing.episodes.push({
          number: epNum,
          episodeId: animeId,
          title: `Episode ${epNum}`,
        });
      }
      episodeMap.set(key, existing);
    }
  }

  const derivedSeries = Array.from(derivedMap.values()).filter(
    (d) => !seenSeriesSlugs.has(d.animeId.toLowerCase())
  );

  return {
    seriesEntries,
    derivedSeries,
    episodeGroups: Array.from(episodeMap.values()).map((g) => ({
      ...g,
      episodes: g.episodes.sort((a, b) => a.number - b.number),
    })),
  };
}

export function mapSamehadakuAnimeCard(
  entry: SamehadakuCardEntry,
  index = 0
): MediaItem {
  const title = cleanSankaTitle(entry.title);
  const animeId = String(entry.animeId || normalizeMediaId(title));
  const id = normalizeMediaId(`samehadaku-${animeId}`);
  const score = parseScore(entry.score);
  const epCount = Math.max(1, Number(entry.episodes) || 12);
  const isCompleted = /completed/i.test(String(entry.status || ''));
  const genres =
    Array.isArray(entry.genreList) && entry.genreList.length > 0
      ? entry.genreList.map((g) => g.title).filter(Boolean).slice(0, 6)
      : ['Action', 'Anime'];

  return {
    id,
    title,
    mediaType: /movie/i.test(String(entry.type || '')) ? 'Movie' : 'Anime',
    origin: 'Japanese',
    year: 2025,
    status: isCompleted ? 'Completed' : 'Ongoing',
    studioOrAuthor: 'Samehadaku Live',
    rating: score,
    ratingCount: 1100 + index * 25,
    popularity: Math.max(500, 950 - index * 10),
    genres,
    synopsis: `${title} — full serial episodes available for streaming on soraka.tv.`,
    coverUrl: entry.poster || `/api/artwork/${id}.svg?title=${encodeURIComponent(title)}`,
    bannerUrl: entry.poster || `/api/artwork/${id}.svg?title=${encodeURIComponent(title)}`,
    audioLanguages: ['Japanese', 'English', 'Bangla'],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: ['Auto', '1080p', '720p', '480p', '360p'],
    episodeCount: epCount,
    chapterCount: 0,
    sourceLabel: isCompleted ? 'Completed Series' : 'Live Episodes',
    sankaAnimeId: animeId,
    sankaProvider: 'samehadaku',
    externalUrl: entry.samehadakuUrl || undefined,
  };
}

export function mapSamehadakuAnimeDetail(
  animeId: string,
  detail: SamehadakuDetailPayload,
  fallbackPoster?: string
): MediaItem {
  const title = cleanSankaTitle(detail.english || detail.title || animeId);
  const id = normalizeMediaId(`samehadaku-${animeId}`);
  const score = parseScore(detail.score);
  const isCompleted = /completed|finished/i.test(String(detail.status || ''));
  const year = extractYearFromAired(detail.aired || detail.season);
  const coverUrl =
    detail.poster || fallbackPoster || `/api/artwork/${id}.svg?title=${encodeURIComponent(title)}`;
  const synopsisText =
    Array.isArray(detail.synopsis?.paragraphs) && detail.synopsis.paragraphs.length > 0
      ? detail.synopsis.paragraphs.join(' ').trim()
      : `${title} — stream all episodes with subtitles on soraka.tv.`;
  const genres =
    Array.isArray(detail.genreList) && detail.genreList.length > 0
      ? detail.genreList.map((g) => g.title).filter(Boolean).slice(0, 6)
      : ['Action', 'Adventure'];

  const rawEps = Array.isArray(detail.episodeList) ? detail.episodeList : [];
  const episodes: Episode[] = rawEps
    .map((ep, idx): Episode => {
      const epNumMatch = String(ep.title).match(/(\d+(?:\.\d+)?)/);
      const epNum = epNumMatch ? Math.floor(Number(epNumMatch[1])) : idx + 1;
      return {
        number: epNum > 0 ? epNum : idx + 1,
        title: `Episode ${epNum > 0 ? epNum : idx + 1}`,
        durationSeconds: 1440,
        synopsis: synopsisText,
        stillUrl: coverUrl,
        introStartSeconds: 30,
        introEndSeconds: 105,
        sceneTheme: 'eclipse-moon',
        sankaEpisodeId: ep.episodeId,
        sankaProvider: 'samehadaku',
        externalUrl: ep.samehadakuUrl || undefined,
      };
    })
    .sort((a, b) => a.number - b.number);

  const epCount = Math.max(episodes.length, Number(detail.episodes) || 0) || 12;

  return {
    id,
    title,
    nativeTitle: detail.japanese || undefined,
    mediaType: /movie/i.test(String(detail.type || '')) ? 'Movie' : 'Anime',
    origin: 'Japanese',
    year,
    status: isCompleted ? 'Completed' : 'Ongoing',
    studioOrAuthor: detail.studios || 'Japanese Animation Studio',
    rating: score,
    ratingCount: 1650,
    popularity: 920,
    genres,
    synopsis: synopsisText,
    coverUrl,
    bannerUrl: coverUrl,
    audioLanguages: ['Japanese', 'English', 'Bangla'],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: ['Auto', '1080p', '720p', '480p', '360p'],
    episodeCount: epCount,
    chapterCount: 0,
    episodes,
    sourceLabel: `Full Series · ${episodes.length || epCount} Eps`,
    sankaAnimeId: animeId,
    sankaProvider: 'samehadaku',
  };
}

export interface DonghuaCardEntry {
  title: string;
  slug: string;
  poster?: string;
  status?: string;
  type?: string;
  current_episode?: string;
}

export interface DonghuaDetailPayload {
  title?: string;
  alter_title?: string;
  poster?: string;
  status?: string;
  rating?: string | number;
  studio?: string;
  released?: string;
  episodes_count?: string | number;
  type?: string;
  genres?: Array<{ name?: string } | string>;
  synopsis?: string;
  episodes_list?: Array<{
    episode?: string;
    episode_number?: string | number;
    slug: string;
    release_date?: string;
  }>;
}

export function mapDonghuaCard(entry: DonghuaCardEntry, index = 0): MediaItem {
  const title = cleanSankaTitle(entry.title).replace(/\s+Episode\s+\d+.*$/i, '').trim();
  const slug = String(entry.slug || normalizeMediaId(title)).replace(/-episode-\d+.*$/i, '');
  const id = normalizeMediaId(`donghua-${slug}`);
  const isCompleted = /completed/i.test(String(entry.status || ''));

  return {
    id,
    title,
    mediaType: 'Donghua',
    origin: 'Chinese',
    year: 2026,
    status: isCompleted ? 'Completed' : 'Ongoing',
    studioOrAuthor: 'Chinese Animation Studio',
    rating: 8.5,
    ratingCount: 720 + index * 20,
    popularity: Math.max(450, 900 - index * 10),
    genres: ['Martial Arts', 'Fantasy', 'Action'],
    synopsis: `${title} — Chinese Donghua series streaming full episodes on soraka.tv.`,
    coverUrl: entry.poster || `/api/artwork/${id}.svg?title=${encodeURIComponent(title)}`,
    bannerUrl: entry.poster || `/api/artwork/${id}.svg?title=${encodeURIComponent(title)}`,
    audioLanguages: ['Mandarin', 'English'],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: ['Auto', '1080p', '720p', '480p'],
    episodeCount: 24,
    chapterCount: 0,
    sourceLabel: entry.current_episode ? `Donghua · ${entry.current_episode}` : 'Donghua Live',
    sankaAnimeId: slug,
    sankaProvider: 'donghua',
  };
}

export function mapDonghuaDetail(
  slug: string,
  detail: DonghuaDetailPayload,
  fallbackPoster?: string
): MediaItem {
  const title = cleanSankaTitle(detail.title || slug);
  const id = normalizeMediaId(`donghua-${slug}`);
  const isCompleted = /completed/i.test(String(detail.status || ''));
  const score = parseScore(detail.rating);
  const year = extractYearFromAired(detail.released);
  const coverUrl =
    detail.poster || fallbackPoster || `/api/artwork/${id}.svg?title=${encodeURIComponent(title)}`;
  const synopsisText =
    String(detail.synopsis || '').trim() ||
    `${title} — Chinese Donghua full episode streaming on soraka.tv.`;
  const genres = Array.isArray(detail.genres)
    ? detail.genres
        .map((g) => (typeof g === 'string' ? g : g.name || ''))
        .filter(Boolean)
        .slice(0, 6)
    : ['Martial Arts', 'Fantasy'];

  const rawEps = Array.isArray(detail.episodes_list) ? detail.episodes_list : [];
  const episodes: Episode[] = rawEps
    .map((ep, idx): Episode => {
      const epNum = Number(ep.episode_number) || idx + 1;
      return {
        number: epNum,
        title: cleanSankaTitle(ep.episode || `Episode ${epNum}`),
        durationSeconds: 1200,
        synopsis: synopsisText,
        stillUrl: coverUrl,
        introStartSeconds: 20,
        introEndSeconds: 85,
        sceneTheme: 'jade-peaks',
        sankaEpisodeId: ep.slug,
        sankaProvider: 'donghua',
        releasedAt: ep.release_date || undefined,
      };
    })
    .sort((a, b) => a.number - b.number);

  const epCount = Math.max(episodes.length, Number(detail.episodes_count) || 0) || 12;

  return {
    id,
    title,
    nativeTitle: detail.alter_title || undefined,
    mediaType: 'Donghua',
    origin: 'Chinese',
    year,
    status: isCompleted ? 'Completed' : 'Ongoing',
    studioOrAuthor: detail.studio || 'Chinese Animation Studio',
    rating: score,
    ratingCount: 980,
    popularity: 890,
    genres: genres.length > 0 ? genres : ['Fantasy', 'Action'],
    synopsis: synopsisText,
    coverUrl,
    bannerUrl: coverUrl,
    audioLanguages: ['Mandarin', 'English'],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: ['Auto', '1080p', '720p', '480p'],
    episodeCount: epCount,
    chapterCount: 0,
    episodes,
    sourceLabel: `Donghua · ${episodes.length || epCount} Eps`,
    sankaAnimeId: slug,
    sankaProvider: 'donghua',
  };
}

export interface AnimeStreamDetailPayload {
  title?: string;
  poster?: string;
  synopsis?: string;
  genres?: string[];
  episodes?: Array<{
    eps_title?: string;
    eps_slug?: string;
  }>;
}

export function mapAnimeStreamDetail(slug: string, detail: AnimeStreamDetailPayload): MediaItem {
  const title = cleanSankaTitle(detail.title || slug);
  const id = normalizeMediaId(`animestream-${slug}`);
  const coverUrl =
    detail.poster && detail.poster.startsWith('http')
      ? `/api/image-proxy?url=${encodeURIComponent(detail.poster)}`
      : `/api/artwork/${id}.svg?title=${encodeURIComponent(title)}`;
  const rawEps = Array.isArray(detail.episodes) ? detail.episodes : [];
  const episodeMap = new Map<number, Episode>();
  for (let idx = 0; idx < rawEps.length; idx++) {
    const row = rawEps[idx];
    const epSlug = String(row.eps_slug || '').trim();
    if (!epSlug) continue;
    const epTitleRaw = String(row.eps_title || '').trim();
    const numMatch =
      epTitleRaw.match(/(?:episode|eps?)\s*0*(\d+)/i) ||
      epTitleRaw.match(/^0*(\d+)$/) ||
      epSlug.match(/(?:episode-|-)0*(\d+)$/i);
    const num = numMatch ? Number(numMatch[1]) : idx + 1;
    if (!Number.isFinite(num) || num <= 0) continue;
    episodeMap.set(num, {
      number: num,
      title: `${title} — Episode ${num}`,
      durationSeconds: 1440,
      synopsis: `${title} Episode ${num}`,
      stillUrl: coverUrl,
      introStartSeconds: 30,
      introEndSeconds: 105,
      sceneTheme: 'eclipse-moon',
      sankaEpisodeId: epSlug,
      sankaProvider: 'animestream',
    });
  }
  const episodes = Array.from(episodeMap.values()).sort((a, b) => a.number - b.number);
  const maxEpNum = episodes.length > 0 ? episodes[episodes.length - 1].number : 12;

  return {
    id,
    title,
    mediaType: 'Anime',
    origin: 'Japanese',
    year: 2025,
    status: 'Completed',
    studioOrAuthor: 'AnimeStream Live',
    rating: 8.6,
    ratingCount: 1200,
    popularity: 920,
    genres:
      Array.isArray(detail.genres) && detail.genres.length > 0
        ? detail.genres.map((g) => String(g).trim()).filter(Boolean)
        : ['Action', 'Anime'],
    synopsis:
      String(detail.synopsis || '').trim() ||
      `${title} — full serial episodes 1 to ${maxEpNum} ready for streaming.`,
    coverUrl,
    bannerUrl: coverUrl,
    audioLanguages: ['Japanese', 'English', 'Bangla'],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: ['Auto', '1080p', '720p', '480p', '360p'],
    episodeCount: Math.max(maxEpNum, episodes.length),
    chapterCount: 0,
    episodes,
    sourceLabel: `Full Series · ${episodes.length || maxEpNum} Eps`,
    sankaAnimeId: slug,
    sankaProvider: 'animestream',
  };
}

export function parseYoutubeDurationSeconds(lengthText?: string): number {
  const clean = String(lengthText || '').trim();
  if (!/^\d+(?::\d{1,2}){1,2}$/.test(clean)) return 0;
  const parts = clean.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function normalizeTitleForMatching(raw: string): string {
  return cleanSankaTitle(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/shippu+d+e+n|shuppienden|shipuden/g, 'shippuden')
    .replace(/\bouji[\s-]+sama\b/g, 'oujisama')
    .replace(/\b(?:2nd\s+season|season\s*2|s2|ii)\b/g, 'season2')
    .replace(/\b(?:3rd\s+season|season\s*3|s3|iii)\b/g, 'season3')
    .replace(/\b(?:4th\s+season|season\s*4|s4|iv)\b/g, 'season4')
    .replace(/\bpart\s*2\b|\bcour\s*2\b/g, 'part2')
    .replace(/\bpart\s*3\b|\bcour\s*3\b/g, 'part3')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const REQUIRED_SERIES_QUALIFIERS = new Set([
  'shippuden',
  'boruto',
  'kecil',
  'brotherhood',
  'kai',
  'super',
  'gt',
  'daima',
  'final',
  'movie',
  'ova',
  'ona',
  'special',
  'zero',
  'next',
  'generations',
  'season2',
  'season3',
  'season4',
  'part2',
  'part3',
  'z',
  '2',
  '3',
  '4',
  '5',
  'ii',
  'iii',
  'iv',
]);

const CANDIDATE_EXTRA_DISQUALIFIERS = new Set([
  'shippuden',
  'boruto',
  'brotherhood',
  'gt',
  'daima',
  'super',
  'season2',
  'season3',
  'season4',
  'part2',
  'part3',
  'mini',
  'chibi',
  'movie',
  'ova',
  'ona',
  'special',
  'recap',
  'parody',
  'reaction',
  'reacts',
  'reacting',
  'explained',
  'review',
  'compilation',
  'walkthrough',
  'gameplay',
  'playthrough',
  'warriors',
  'kakarot',
  'storm',
  'xenoverse',
  'striker',
  'roblox',
  'minecraft',
  'breakdown',
  'summary',
  'theory',
  'edit',
  'amv',
  'gmv',
  'clip',
  'clips',
  'shorts',
  'unofficial',
  'fanbook',
  'doujin',
  'doujinshi',
  'dojinshi',
  'fanwork',
  'anthology',
  'coloring',
  'fandub',
]);

export function scoreTitleMatch(query: string, candidateTitle: string): number {
  const q = normalizeTitleForMatching(query);
  const c = normalizeTitleForMatching(candidateTitle);
  if (!q || !c) return 0;

  const qAllTokens = q.split(' ').filter(Boolean);
  const cTokenArr = c.split(' ').filter(Boolean);
  const cAllTokens = new Set(cTokenArr);

  // If the query specifies a sequel/subseries qualifier (e.g. "shippuden", "brotherhood", "z", "season2"),
  // never match a prequel or different series that lacks that qualifier.
  for (const qt of qAllTokens) {
    if (REQUIRED_SERIES_QUALIFIERS.has(qt) && !cAllTokens.has(qt)) {
      return 12;
    }
  }

  // If the candidate introduces a distinct spin-off/sequel/movie/reaction/fanbook tag the query didn't ask for, penalize.
  const qSet = new Set(qAllTokens);
  for (const ct of cAllTokens) {
    if (CANDIDATE_EXTRA_DISQUALIFIERS.has(ct) && !qSet.has(ct)) {
      return 16;
    }
  }

  if (q === c) return 100;

  const escapedQ = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const wordBoundaryPrefix = new RegExp(`^${escapedQ}(?:\\s|$)`);
  const wordBoundaryMid = new RegExp(`(?:^|\\s)${escapedQ}(?:\\s|$)`);
  const tokenCoverage = qAllTokens.length / Math.max(1, cTokenArr.length);

  if (wordBoundaryPrefix.test(c)) {
    if (tokenCoverage >= 0.45) return 85;
    if (tokenCoverage >= 0.25) return 68;
    if (qAllTokens.length >= 3 || (qAllTokens.length >= 2 && q.length >= 10 && tokenCoverage >= 0.08)) {
      return 66;
    }
    return qAllTokens.length >= 2 && tokenCoverage >= 0.12 ? 64 : 44;
  }
  const nextCharAfterPrefix = c.charAt(q.length);
  const isCleanWordPrefix = !nextCharAfterPrefix || !/[a-z0-9]/i.test(nextCharAfterPrefix);
  if (c.startsWith(q) && isCleanWordPrefix && q.length >= 4) {
    return tokenCoverage >= 0.45 ? 82 : qAllTokens.length >= 2 && tokenCoverage >= 0.08 ? 66 : 52;
  }
  // Handle Romaji hyphenation splits (e.g. "Tai-Ari deshita" -> "taiarideshita" matching "taiari deshita ...")
  // while strictly requiring a word boundary at the end of the compact prefix (so "overflow" != "overflowing").
  const qCompact = q.replace(/\s+/g, '');
  const cCompact = c.replace(/\s+/g, '');
  if (qAllTokens.length >= 2 && qCompact.length >= 8 && cCompact.startsWith(qCompact)) {
    let matchedNonSpace = 0;
    let endIdx = 0;
    while (endIdx < c.length && matchedNonSpace < qCompact.length) {
      if (c[endIdx] !== ' ') matchedNonSpace++;
      endIdx++;
    }
    const charAfterCompact = c.charAt(endIdx);
    const endsAtWordBoundary = !charAfterCompact || !/[a-z0-9]/i.test(charAfterCompact);
    if (endsAtWordBoundary) {
      return 70;
    }
  }
  if (wordBoundaryMid.test(c)) {
    // Reject buried substring matches like "Haikyuu Overflow Unofficial Fanbook" for "Overflow"
    return tokenCoverage >= 0.55 ? 72 : 34;
  }
  if (c.includes(q) && q.length >= 5) {
    return tokenCoverage >= 0.65 && qAllTokens.length >= 2 ? 58 : 26;
  }

  const qTokens = qAllTokens.filter((t) => t.length > 1 || REQUIRED_SERIES_QUALIFIERS.has(t));
  if (qTokens.length === 0) return 0;
  let hits = 0;
  for (const tok of qTokens) {
    if (cAllTokens.has(tok)) hits += 1;
  }
  const baseRatio = hits / qTokens.length;
  // Penalize long unrelated candidates where only 1 short word matched
  const extraTokenPenalty =
    cTokenArr.length > qTokens.length * 2 + 2 && baseRatio < 1 ? 0.65 : 1;
  return Math.round(baseRatio * 65 * extraTokenPenalty);
}

export function getProviderFromId(id?: string): SankaProvider {
  const lower = String(id || '').toLowerCase();
  if (lower.startsWith('ah-') || lower.startsWith('animeheaven-')) return 'animeheaven';
  if (lower.startsWith('op-') || lower.startsWith('oploverz-')) return 'oploverz';
  if (lower.startsWith('shd-') || lower.startsWith('samehadaku-')) return 'samehadaku';
  if (lower.startsWith('donghua-')) return 'donghua';
  if (lower.startsWith('animestream-')) return 'animestream';
  return 'otakudesu';
}

export function parseAnimeIndoSearchHtml(html: string): Array<{ slug: string; title: string }> {
  if (!html) return [];
  const seen = new Set<string>();
  const results: Array<{ slug: string; title: string }> = [];
  const regex = /<a[^>]+href=["']\/anime\/([^"'\/?#]+)\/?["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const slug = String(match[1] || '').trim();
    const rawText = String(match[2] || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!slug || !rawText || seen.has(slug)) continue;
    seen.add(slug);
    results.push({ slug, title: rawText });
  }
  return results;
}

export function parseAnimeIndoDetailHtml(
  slug: string,
  html: string,
  baseUrl = 'https://anime-indo.lol'
): AnimeStreamDetailPayload | null {
  if (!html) return null;
  const h1Match = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  const title = h1Match?.[1]?.replace(/<[^>]+>/g, '').trim() || slug;
  const posterMatch =
    /<img[^>]+src=["']([^"']*\/img\/[^"']+)["']/i.exec(html) ||
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i.exec(html);
  const rawPoster = posterMatch?.[1]?.trim() || '';
  const poster = rawPoster.startsWith('/') ? `${baseUrl}${rawPoster}` : rawPoster;

  const synMatch = /<p[^>]*>([\s\S]{30,}?)<\/p>/i.exec(html);
  const synopsis = synMatch?.[1]?.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() || '';

  const genreMatches = Array.from(
    html.matchAll(/<a[^>]+href=["']\/genres\/[^"']+["'][^>]*>([\s\S]*?)<\/a>/gi)
  ).map((m) => m[1].replace(/<[^>]+>/g, '').trim());
  const genres = Array.from(new Set(genreMatches.filter(Boolean)));

  const escapedSlug = slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const epRegex = new RegExp(
    `href=["']\\/((?:[a-zA-Z0-9_-]*episode[^"'\\/?#]+)|(?:${escapedSlug}-\\d+(?:-\\d+)?)|(?:[a-zA-Z0-9_-]+-0*\\d{1,4}))\\/?["'][^>]*>([\\s\\S]*?)<\\/a>`,
    'gi'
  );
  const epSeen = new Set<string>();
  const episodes: Array<{ eps_title: string; eps_slug: string }> = [];
  let epMatch: RegExpExecArray | null;
  while ((epMatch = epRegex.exec(html)) !== null) {
    const eps_slug = String(epMatch[1] || '').trim();
    if (!eps_slug || epSeen.has(eps_slug)) continue;
    const rawText = String(epMatch[2] || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const isEpisodeNamed = /episode/i.test(eps_slug);
    const matchesSeriesSlug = eps_slug.toLowerCase().startsWith(`${slug.toLowerCase()}-`);
    const isNumericLabel = /^\d{1,4}$/.test(rawText);
    if (!isEpisodeNamed && !matchesSeriesSlug && !isNumericLabel) continue;
    epSeen.add(eps_slug);
    episodes.push({ eps_slug, eps_title: rawText || eps_slug });
  }

  if (episodes.length === 0) return null;
  return {
    title,
    poster: poster || undefined,
    synopsis: synopsis || undefined,
    genres: genres.length > 0 ? genres : undefined,
    episodes,
  };
}

export function parseAnimeIndoEpisodeServersHtml(
  html: string
): Array<{ server: string; url: string }> {
  if (!html) return [];
  const servers: Array<{ server: string; url: string }> = [];
  const regex = /data-video=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const url = String(match[1] || '')
      .replace(/&amp;/gi, '&')
      .trim();
    const server = String(match[2] || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (url && url.startsWith('http')) {
      servers.push({ server: server || 'Mirror', url });
    }
  }
  return servers;
}

export function isBlockedSourceImageUrl(url?: string): boolean {
  const clean = String(url || '').trim();
  if (!clean) return true;
  return /otakudesu\.blog|otakudesu\.cloud|samehadaku\.|komiku\.|\/api\/artwork\/|\/noimage\.|missing_original|missing_preview|assets\/globals\/missing|placeholder\.(?:png|jpe?g|webp)/i.test(
    clean
  );
}

export function cleanEpisodeTitleForArtworkLookup(rawTitle: string): string {
  let clean = cleanSankaTitle(rawTitle);
  clean = clean
    .replace(/^\s*(?:ep(?:isode)?\.?\s*#?\d+(?:\s*[:\-–]\s*)?)/i, '')
    .replace(/\s*(?:[:\-–—]\s*)?(?:episode|eps?\.?)\s*0*\d+.*$/i, '')
    .replace(/\s+(?:season\s+\d+|s\d+|part\s+\d+)$/i, '')
    .trim();
  if (/^\d{1,2}\s+[a-z]+\s*,?\s*\d{4}$/i.test(clean)) {
    return '';
  }
  return clean;
}

const EDITION_SUFFIX_RE =
  /\s*(?:\((?:digital\s*)?(?:official\s*)?(?:full\s*)?colou?red(?:\s*comics?)?(?:\s*edition)?\)|(?:digital\s+)?(?:official\s+)?(?:full\s+)?colou?red(?:\s+comics?)?(?:\s+edition)?|(?:fan\s+)?colou?red(?:\s+edition)?|remastered|uncensored|complete\s+edition|omnibus)\s*$/i;

export function buildProgressiveTitleQueries(rawTitle: string): string[] {
  const base = cleanEpisodeTitleForArtworkLookup(rawTitle) || cleanSankaTitle(rawTitle);
  if (!base || base === 'Untitled Anime' || /^\d+$/.test(base)) return [];

  const variants: string[] = [];
  const push = (val: string) => {
    const trimmed = val.replace(/\s+/g, ' ').trim();
    if (trimmed.length >= 2 && !variants.some((v) => v.toLowerCase() === trimmed.toLowerCase())) {
      variants.push(trimmed);
    }
  };

  push(base);
  const withoutEdition = base.replace(EDITION_SUFFIX_RE, '').trim();
  if (withoutEdition && withoutEdition.length >= 2 && withoutEdition !== base) {
    push(withoutEdition);
  }
  if (/oujisama/i.test(base)) {
    push(base.replace(/oujisama/gi, 'Ouji-sama'));
  }
  const beforePeriod = base.split(/\s*[.!?]\s+/)[0]?.trim();
  if (beforePeriod && beforePeriod.length >= 4 && beforePeriod !== base) {
    push(beforePeriod);
  }
  const withoutTrailingDash = base.split(/\s+[-–—]\s+/)[0]?.trim();
  if (withoutTrailingDash && withoutTrailingDash.length >= 4) {
    push(withoutTrailingDash);
  }
  const beforeColon = base.split(/\s*:\s*/)[0]?.trim();
  if (beforeColon && beforeColon.length >= 4) {
    push(beforeColon);
  }
  // Hyphen-joined Romaji variant (e.g. "Tai-Ari deshita" -> "Taiari deshita")
  if (/tai-ari/i.test(base)) {
    push(base.replace(/tai-ari/gi, 'Taiari').split(/\s*[.:!?]\s+/)[0] || 'Taiari deshita');
  }
  return variants.slice(0, 5);
}

export function pickBestArtworkCandidate<T>(
  queryTitle: string,
  candidates: T[],
  getTitles: (candidate: T) => Array<string | undefined | null>,
  minScore = 62
): { item: T; score: number } | null {
  const cleanQuery = cleanEpisodeTitleForArtworkLookup(queryTitle) || cleanSankaTitle(queryTitle);
  if (!cleanQuery || candidates.length === 0) return null;
  const queryForms = [cleanQuery];
  const stripped = cleanQuery.replace(EDITION_SUFFIX_RE, '').trim();
  if (stripped.length >= 2 && stripped.toLowerCase() !== cleanQuery.toLowerCase()) {
    queryForms.push(stripped);
  }

  let best: { item: T; score: number } | null = null;
  for (const cand of candidates) {
    const candTitles = getTitles(cand)
      .map((t) => String(t || '').trim())
      .filter((t) => t.length >= 2);
    if (candTitles.length === 0) continue;
    let score = 0;
    for (const qf of queryForms) {
      for (const t of candTitles) {
        const s = scoreTitleMatch(qf, t);
        if (s > score) score = s;
      }
    }
    if (score >= minScore && (!best || score > best.score)) {
      best = { item: cand, score };
    }
  }
  return best;
}
