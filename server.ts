import express from 'express';
import fs from 'fs';
import http from 'http';
import https from 'https';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, type WebSocket } from 'ws';
import { WORLDWIDE_CATALOG } from './src/data/catalog.ts';
import type { Episode, MediaItem, MediaOrigin, MediaType, SankaProvider } from './src/types/media.ts';
import { filterAndRankMedia } from './src/utils/search.ts';
import { buildZipArchive, collectDirectoryZipEntries } from './src/utils/zipArchive.ts';
import {
  buildProgressiveTitleQueries,
  classifyStreamUrl,
  cleanEpisodeTitleForArtworkLookup,
  cleanSankaTitle,
  deriveSamehadakuSeriesSlug,
  detectBlockedEmbedHtml,
  extractDirectVideoUrlFromHtml,
  filterSamehadakuSearchEntries,
  getProviderFromId,
  isBlockedSourceImageUrl,
  isFrameBlockedStreamUrl,
  isSafeEmbedUrl,
  mapAnimeStreamDetail,
  mapDonghuaCard,
  mapDonghuaDetail,
  mapSamehadakuAnimeCard,
  mapSamehadakuAnimeDetail,
  mapSankaAnimeCard,
  mapSankaAnimeDetail,
  mergeAniListEnrichment,
  parseAnimeIndoDetailHtml,
  parseAnimeIndoEpisodeServersHtml,
  parseAnimeIndoSearchHtml,
  parseYoutubeDurationSeconds,
  pickBestArtworkCandidate,
  pickPreferredSankaServers,
  scoreTitleMatch,
  type DonghuaCardEntry,
  type SamehadakuCardEntry,
  type SankaHomeAnimeEntry,
  type SankaQualityGroup,
} from './src/utils/sankaMapper.ts';
import {
  buildProxyImageUrl,
  cleanKomikuThumbnail,
  extractKomikuSlug,
  filterPlayableMangaDexChapters,
  isAllowedProxyTarget,
  mapKomikuPustakaItem,
  mapKomikuTerbaruItem,
  mapKomikuTrendingItem,
  sanitizeKomikuChapterImages,
  type KomikuPustakaEntry,
  type KomikuTerbaruEntry,
  type KomikuTrendingEntry,
} from './src/utils/mangaMapper.ts';
import {
  generateCastCode,
  normalizeCastCode,
  type CastSessionState,
  type TvReceiverDevice,
} from './src/utils/castSession.ts';
import {
  buildFullEpisodeSequence,
  type JikanEpisodeMeta,
} from './src/utils/episodeHelpers.ts';
import {
  buildAutomatedAnimeIntelligence,
  type AnimeNewsArticle,
} from './src/utils/animeIntelligence.ts';
import { normalizeMediaId } from './src/utils/validation.ts';
import {
  appendPartyMessage,
  computeSyncedPlaybackTime,
  generatePartyCode,
  normalizePartyCode,
  WATCH_PARTY_REACTIONS,
  type WatchPartyMember,
  type WatchPartyMessage,
  type WatchPartyRoomState,
} from './src/utils/watchParty.ts';
import {
  DEFAULT_AD_CONFIG,
  DEFAULT_USER_CUSTOMIZATION_STATE,
  type AdNetworkConfig,
  type AdStatsSummary,
  type UserCustomizationState,
} from './src/data/customizationTemplates.ts';
import {
  grantAdRewardUnlock,
  isCustomizationItemUnlocked,
  sanitizeAdNetworkConfig,
  sanitizeCustomizationState,
} from './src/utils/customization.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolvePort(): number {
  const portFlagIdx = process.argv.indexOf('--port');
  if (portFlagIdx !== -1 && process.argv[portFlagIdx + 1]) {
    const parsed = Number(process.argv[portFlagIdx + 1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const envPort = Number(process.env.PORT);
  return Number.isFinite(envPort) && envPort > 0 ? envPort : 3000;
}

const PORT = resolvePort();

function mapCountryToOrigin(country?: string | null): MediaOrigin {
  switch (String(country || '').toUpperCase()) {
    case 'JP':
      return 'Japanese';
    case 'CN':
    case 'TW':
      return 'Chinese';
    case 'KR':
      return 'Korean';
    case 'US':
    case 'GB':
    case 'CA':
      return 'English';
    default:
      return 'Global';
  }
}

function mapAniListMedia(raw: any): MediaItem {
  const origin = mapCountryToOrigin(raw.countryOfOrigin);
  let mediaType: MediaType = 'Anime';
  if (raw.type === 'MANGA') {
    if (origin === 'Korean') mediaType = 'Manhwa';
    else if (origin === 'Chinese') mediaType = 'Manhua';
    else mediaType = 'Manga';
  } else {
    if (raw.format === 'MOVIE') mediaType = 'Movie';
    else if (origin === 'Chinese') mediaType = 'Donghua';
    else mediaType = 'Anime';
  }

  const title =
    raw.title?.english || raw.title?.romaji || raw.title?.native || 'Untitled';
  const id = normalizeMediaId(`anilist-${raw.id}-${title.slice(0, 24)}`);
  const isReadable =
    mediaType === 'Manga' || mediaType === 'Manhwa' || mediaType === 'Manhua';
  const cleanSynopsis = String(raw.description || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const coverUrl =
    raw.coverImage?.extraLarge || raw.coverImage?.large || `/api/artwork/${id}.svg`;
  const bannerUrl =
    raw.bannerImage || raw.coverImage?.extraLarge || `/api/artwork/${id}.svg`;
  const trailerYoutubeId =
    raw.trailer?.site === 'youtube' && raw.trailer?.id
      ? String(raw.trailer.id).trim().replace(/[^a-zA-Z0-9_-]/g, '')
      : undefined;

  const knownEpisodeTotal = Number(
    raw.episodes ||
      (raw.nextAiringEpisode?.episode ? Number(raw.nextAiringEpisode.episode) - 1 : 0) ||
      0
  );

  let scrapedEpisodes: Episode[] = [];
  if (!isReadable && Array.isArray(raw.streamingEpisodes) && raw.streamingEpisodes.length > 0) {
    scrapedEpisodes = raw.streamingEpisodes
      .map((ep: any, idx: number): Episode => {
        const rawTitle = String(ep.title || `Episode ${idx + 1}`).trim();
        const numMatch = rawTitle.match(/(?:Episode|Ep\.?)\s*(\d+)/i);
        const epNum = numMatch ? Number(numMatch[1]) : idx + 1;
        return {
          number: epNum,
          title: rawTitle,
          durationSeconds: 1440,
          synopsis: cleanSynopsis || `${title} — ${rawTitle}`,
          stillUrl: ep.thumbnail || bannerUrl || coverUrl,
          introStartSeconds: 30,
          introEndSeconds: 105,
          sceneTheme: origin === 'Chinese' ? 'jade-peaks' : 'kyoto-rain',
          youtubeVideoId: epNum === 1 ? trailerYoutubeId : undefined,
          externalUrl: ep.url || undefined,
        };
      })
      .sort((a: Episode, b: Episode) => a.number - b.number);
  }

  const finalEpisodeCount = isReadable
    ? 0
    : Math.max(
        knownEpisodeTotal,
        scrapedEpisodes.length > 0 ? scrapedEpisodes[scrapedEpisodes.length - 1].number : 0
      ) || 12;

  const episodes: Episode[] | undefined =
    !isReadable && (scrapedEpisodes.length > 0 || finalEpisodeCount > 12)
      ? buildFullEpisodeSequence(
          {
            title,
            synopsis: cleanSynopsis || 'Worldwide catalog entry indexed via AniList.',
            bannerUrl,
            coverUrl,
            trailerYoutubeId,
            episodeCount: finalEpisodeCount,
          },
          scrapedEpisodes,
          new Map(),
          finalEpisodeCount
        )
      : scrapedEpisodes.length > 0
        ? scrapedEpisodes
        : undefined;

  return {
    id,
    title,
    nativeTitle: raw.title?.native || undefined,
    aliases: [raw.title?.romaji, raw.title?.english].filter(Boolean),
    mediaType,
    origin,
    year: Number(raw.seasonYear || raw.startDate?.year || 2025),
    status:
      raw.status === 'FINISHED'
        ? 'Completed'
        : raw.status === 'NOT_YET_RELEASED'
          ? 'Upcoming'
          : 'Ongoing',
    studioOrAuthor:
      raw.studios?.nodes?.[0]?.name || `${origin} Studio`,
    rating: raw.averageScore ? Number((raw.averageScore / 10).toFixed(1)) : 8.2,
    ratingCount: Number(raw.popularity || 120),
    popularity: Number(raw.popularity || 500),
    genres: Array.isArray(raw.genres) && raw.genres.length > 0 ? raw.genres.slice(0, 6) : ['Adventure'],
    synopsis: cleanSynopsis || 'Worldwide catalog entry indexed via AniList.',
    coverUrl,
    bannerUrl,
    audioLanguages: isReadable
      ? []
      : origin === 'Chinese'
        ? ['Mandarin', 'English', 'Bangla']
        : ['Japanese', 'English', 'Bangla'],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: isReadable ? [] : ['Auto', '1080p', '720p', '480p'],
    episodeCount: finalEpisodeCount,
    chapterCount: isReadable ? Number(raw.chapters || 48) : 0,
    episodes,
    sourceLabel: 'AniList Worldwide',
    trailerYoutubeId,
    malId: Number(raw.idMal) || undefined,
    externalUrl: raw.siteUrl || undefined,
  };
}

const aniListQueryCache = new Map<string, { expiresAt: number; items: MediaItem[] }>();

async function queryAniList(query: string, onlyAnime = false): Promise<MediaItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const cacheKey = `${onlyAnime ? 'A' : 'X'}:${trimmed.toLowerCase()}`;
  const cached = aniListQueryCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) return cached.items;

  const typeClause = onlyAnime ? ', type: ANIME' : '';
  const gql = `
    query ($search: String) {
      Page(page: 1, perPage: 12) {
        media(search: $search, sort: [SEARCH_MATCH, POPULARITY_DESC], isAdult: false${typeClause}) {
          id
          idMal
          type
          format
          status
          countryOfOrigin
          episodes
          nextAiringEpisode { episode }
          chapters
          averageScore
          popularity
          seasonYear
          siteUrl
          startDate { year }
          title { romaji english native }
          genres
          description(asHtml: false)
          coverImage { large extraLarge }
          bannerImage
          trailer { id site thumbnail }
          streamingEpisodes { title thumbnail url site }
          studios(isMain: true) { nodes { name } }
        }
      }
    }
  `;

  const response = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ query: gql, variables: { search: trimmed } }),
    signal: AbortSignal.timeout(7500),
  });

  if (!response.ok) return [];
  const json: any = await response.json();
  const list = json?.data?.Page?.media;
  if (!Array.isArray(list)) return [];
  const mapped = list.map(mapAniListMedia);
  if (mapped.length > 0) {
    if (aniListQueryCache.size > 400) aniListQueryCache.clear();
    aniListQueryCache.set(cacheKey, { expiresAt: Date.now() + 30 * 60 * 1000, items: mapped });
  }
  return mapped;
}

async function queryKitsu(query: string): Promise<MediaItem[]> {
  if (!query.trim()) return [];
  const url = `https://kitsu.io/api/edge/anime?filter[text]=${encodeURIComponent(query)}&page[limit]=6`;
  const response = await fetch(url, {
    headers: { Accept: 'application/vnd.api+json' },
    signal: AbortSignal.timeout(3500),
  });
  if (!response.ok) return [];
  const json: any = await response.json();
  const list = json?.data;
  if (!Array.isArray(list)) return [];

  return list.map((raw: any): MediaItem => {
    const attrs = raw.attributes || {};
    const title =
      attrs.titles?.en ||
      attrs.titles?.en_jp ||
      attrs.canonicalTitle ||
      'Untitled Anime';
    const id = normalizeMediaId(`kitsu-${raw.id}-${String(title).slice(0, 20)}`);
    const ytId = attrs.youtubeVideoId
      ? String(attrs.youtubeVideoId).trim().replace(/[^a-zA-Z0-9_-]/g, '')
      : undefined;
    const isMovie = String(attrs.subtype || '').toLowerCase() === 'movie';
    return {
      id,
      title: String(title),
      nativeTitle: attrs.titles?.ja_jp || undefined,
      aliases: [attrs.titles?.en_jp, attrs.canonicalTitle].filter(Boolean),
      mediaType: isMovie ? 'Movie' : 'Anime',
      origin: 'Japanese',
      year: Number(String(attrs.startDate || '2025').slice(0, 4)) || 2025,
      status: attrs.status === 'finished' ? 'Completed' : 'Ongoing',
      studioOrAuthor: 'Kitsu Catalog',
      rating: attrs.averageRating ? Number((Number(attrs.averageRating) / 10).toFixed(1)) : 8.3,
      ratingCount: Number(attrs.userCount || 500),
      popularity: Number(attrs.userCount || 500),
      genres: ['Anime', 'Adventure'],
      synopsis: String(attrs.synopsis || 'Worldwide anime indexed via Kitsu.'),
      coverUrl: attrs.posterImage?.large || attrs.posterImage?.medium || `/api/artwork/${id}.svg`,
      bannerUrl: attrs.coverImage?.large || attrs.posterImage?.large || `/api/artwork/${id}.svg`,
      audioLanguages: ['Japanese', 'English', 'Bangla'],
      subtitleLanguages: ['English', 'Bangla'],
      resolutions: ['Auto', '1080p', '720p', '480p'],
      episodeCount: Number(attrs.episodeCount || 12),
      chapterCount: 0,
      sourceLabel: 'Kitsu Worldwide',
      trailerYoutubeId: ytId,
    };
  });
}

async function queryMangaDex(query: string): Promise<MediaItem[]> {
  if (!query.trim()) return [];
  const url = `https://api.mangadex.org/manga?title=${encodeURIComponent(query)}&limit=8&includes[]=cover_art&includes[]=author&contentRating[]=safe&contentRating[]=suggestive`;
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/1.0' },
    signal: AbortSignal.timeout(3500),
  });
  if (!response.ok) return [];
  const json: any = await response.json();
  const list = json?.data;
  if (!Array.isArray(list)) return [];

  return list.map((raw: any): MediaItem => {
    const attrs = raw.attributes || {};
    const titleObj = attrs.title || {};
    const title =
      titleObj.en ||
      titleObj['ja-ro'] ||
      Object.values(titleObj)[0] ||
      'Untitled Manga';
    const origLang = String(attrs.originalLanguage || 'ja').toLowerCase();
    let origin: MediaOrigin = 'Japanese';
    let mediaType: MediaType = 'Manga';
    if (origLang === 'ko') {
      origin = 'Korean';
      mediaType = 'Manhwa';
    } else if (origLang === 'zh' || origLang === 'zh-hk') {
      origin = 'Chinese';
      mediaType = 'Manhua';
    } else if (origLang === 'en') {
      origin = 'English';
      mediaType = 'Comic';
    }

    const coverRel = (raw.relationships || []).find((r: any) => r.type === 'cover_art');
    const coverFile = coverRel?.attributes?.fileName;
    const authorRel = (raw.relationships || []).find((r: any) => r.type === 'author');
    const authorName = authorRel?.attributes?.name || `${origin} Creator`;
    const id = normalizeMediaId(`md-${raw.id}`);
    const coverUrl = coverFile
      ? `https://uploads.mangadex.org/covers/${raw.id}/${coverFile}.512.jpg`
      : `/api/artwork/${id}.svg`;
    const genres = Array.isArray(attrs.tags)
      ? attrs.tags
          .map((t: any) => t?.attributes?.name?.en)
          .filter(Boolean)
          .slice(0, 5)
      : ['Action'];

    return {
      id,
      title: String(title),
      nativeTitle: titleObj.ja || titleObj.ko || titleObj.zh || undefined,
      aliases: [],
      mediaType,
      origin,
      year: Number(attrs.year || 2024),
      status: attrs.status === 'completed' ? 'Completed' : 'Ongoing',
      studioOrAuthor: String(authorName),
      rating: 8.5,
      ratingCount: 340,
      popularity: 760,
      genres: genres.length > 0 ? genres : ['Adventure'],
      synopsis: String(attrs.description?.en || 'Worldwide comic indexed via MangaDex.'),
      coverUrl,
      bannerUrl: coverUrl,
      audioLanguages: [],
      subtitleLanguages: ['English', 'Bangla'],
      resolutions: [],
      episodeCount: 0,
      chapterCount: Number(attrs.lastChapter || 42) || 42,
      sourceLabel: 'MangaDex Worldwide',
    };
  });
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function escapeXml(str: string): string {
  return String(str)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isValidImageBuffer(buffer: Buffer, contentType: string): boolean {
  if (buffer.length < 32) return false;
  // JPEG
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true;
  // PNG
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return true;
  // GIF
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) return true;
  // WEBP (RIFF....WEBP)
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return true;
  }
  // AVIF/HEIF/MP4 box (ftyp)
  if (buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp') return true;
  // Valid SVG
  if (contentType.includes('svg')) {
    const head = buffer.subarray(0, 400).toString('utf8').toLowerCase();
    return head.includes('<svg') && !head.includes('<!doctype html') && !head.includes('<html');
  }
  return false;
}

function renderArtworkSvg(id: string, titleHint?: string): string {
  const catalogMatch = WORLDWIDE_CATALOG.find((m) => m.id === id);
  const title = catalogMatch?.title || titleHint || id.replace(/-/g, ' ');
  const origin = catalogMatch?.origin || 'Global';
  const mediaType = catalogMatch?.mediaType || 'Anime';
  const seed = hashString(id);

  const palettes = [
    { bg1: '#090711', bg2: '#1A112C', accent: '#a855f7', glow: '#7c3aed' },
    { bg1: '#07060D', bg2: '#1C102B', accent: '#d946ef', glow: '#9333ea' },
    { bg1: '#0B0814', bg2: '#201336', accent: '#c084fc', glow: '#6d28d9' },
    { bg1: '#080710', bg2: '#161128', accent: '#a855f7', glow: '#4c1d95' },
  ];
  const p = palettes[seed % palettes.length];
  const moonX = 110 + (seed % 180);
  const moonY = 120 + (seed % 90);
  const words = title.split(' ');
  const line1 = escapeXml(words.slice(0, 2).join(' '));
  const line2 = escapeXml(words.slice(2, 5).join(' '));

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 533" width="400" height="533">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${p.bg1}"/>
      <stop offset="60%" stop-color="${p.bg2}"/>
      <stop offset="100%" stop-color="#07080B"/>
    </linearGradient>
    <radialGradient id="halo" cx="50%" cy="35%" r="55%">
      <stop offset="0%" stop-color="${p.glow}" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="${p.bg1}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="400" height="533" fill="url(#sky)"/>
  <rect width="400" height="533" fill="url(#halo)"/>
  <circle cx="${moonX}" cy="${moonY}" r="54" fill="${p.accent}" fill-opacity="0.18"/>
  <circle cx="${moonX}" cy="${moonY}" r="36" fill="${p.accent}" fill-opacity="0.32" stroke="${p.accent}" stroke-opacity="0.7" stroke-width="1.5"/>
  <path d="M0 360 Q90 310 190 350 T400 330 L400 533 L0 533 Z" fill="#0B0D12" opacity="0.85"/>
  <path d="M0 405 Q140 365 260 395 T400 385 L400 533 L0 533 Z" fill="#07080B"/>
  <line x1="200" y1="90" x2="200" y2="410" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>
  <rect x="24" y="24" width="352" height="485" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>
  <text x="32" y="446" fill="#9BA1AE" font-family="system-ui, sans-serif" font-size="13" letter-spacing="1.5">${escapeXml(origin.toUpperCase())} · ${escapeXml(mediaType.toUpperCase())}</text>
  <text x="32" y="476" fill="#F4F5F7" font-family="system-ui, sans-serif" font-weight="700" font-size="24">${line1}</text>
  ${line2 ? `<text x="32" y="504" fill="#CBD0DA" font-family="system-ui, sans-serif" font-weight="600" font-size="20">${line2}</text>` : ''}
</svg>`;
}

function wrapLine(text: string, maxChars: number): [string, string] {
  if (text.length <= maxChars) return [text, ''];
  const idx = text.lastIndexOf(' ', maxChars);
  const splitAt = idx > 8 ? idx : maxChars;
  return [text.slice(0, splitAt).trim(), text.slice(splitAt).trim()];
}

function renderMangaPanelSvg(mediaId: string, chapter: number, page: number): string {
  const catalogMatch = WORLDWIDE_CATALOG.find((m) => m.id === mediaId);
  const title = escapeXml(catalogMatch?.title || mediaId.replace(/-/g, ' '));
  const seed = hashString(`${mediaId}-${chapter}-${page}`);
  const lines = [
    'The seal below the lower district just fractured.',
    'Do not step past the boundary line until dawn.',
    'Even in silence, the blade remembers every strike.',
    'Wait—did you hear the bell from the seventh floor?',
    'This page holds the missing coordinates.',
    'Stand your ground. The gate is opening now.',
  ];
  const [c1a, c1b] = wrapLine(lines[seed % lines.length], 34);
  const [c2a, c2b] = wrapLine(lines[(seed + 2) % lines.length], 28);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1120" width="800" height="1120">
  <rect width="800" height="1120" fill="#111318"/>
  <rect x="28" y="28" width="744" height="1064" fill="#181B22" stroke="#2D323F" stroke-width="2"/>
  <text x="48" y="64" fill="#9BA1AE" font-family="monospace" font-size="14">${title} — CH.${chapter} / P.${page}</text>

  <!-- Panel 1: Wide Establishing -->
  <rect x="48" y="84" width="704" height="310" fill="#0B0914" stroke="#E2E5EC" stroke-width="3"/>
  <circle cx="${180 + (seed % 420)}" cy="210" r="68" fill="#a855f7" fill-opacity="0.24" stroke="#a855f7" stroke-width="2"/>
  <path d="M48 340 L260 250 L490 320 L752 240 L752 394 L48 394 Z" fill="#161124"/>
  <rect x="72" y="108" width="380" height="68" rx="6" fill="#F4F5F7"/>
  <text x="90" y="138" fill="#0A0B0E" font-family="system-ui, sans-serif" font-weight="600" font-size="16">${escapeXml(c1a)}</text>
  ${c1b ? `<text x="90" y="160" fill="#0A0B0E" font-family="system-ui, sans-serif" font-weight="600" font-size="16">${escapeXml(c1b)}</text>` : ''}

  <!-- Panel 2 & 3: Split Action Panels -->
  <rect x="48" y="414" width="340" height="330" fill="#0F0C19" stroke="#E2E5EC" stroke-width="3"/>
  <line x1="60" y1="430" x2="376" y2="730" stroke="rgba(192,132,252,0.18)" stroke-width="2"/>
  <line x1="376" y1="430" x2="60" y2="730" stroke="rgba(168,85,247,0.12)" stroke-width="1"/>
  <polygon points="218,480 262,690 174,690" fill="#E2E5EC" fill-opacity="0.85"/>

  <rect x="412" y="414" width="340" height="330" fill="#120E20" stroke="#E2E5EC" stroke-width="3"/>
  <circle cx="582" cy="560" r="90" fill="none" stroke="rgba(168,85,247,0.5)" stroke-width="2" stroke-dasharray="8 6"/>
  <rect x="432" y="640" width="300" height="78" rx="6" fill="#F4F5F7"/>
  <text x="448" y="672" fill="#0A0B0E" font-family="system-ui, sans-serif" font-weight="600" font-size="15">${escapeXml(c2a)}</text>
  ${c2b ? `<text x="448" y="696" fill="#0A0B0E" font-family="system-ui, sans-serif" font-weight="600" font-size="15">${escapeXml(c2b)}</text>` : ''}

  <!-- Panel 4: Dramatic Finale Frame -->
  <rect x="48" y="764" width="704" height="304" fill="#090710" stroke="#E2E5EC" stroke-width="3"/>
  <path d="M48 990 Q240 910 420 970 T752 930 L752 1068 L48 1068 Z" fill="#171226"/>
  <line x1="120" y1="840" x2="680" y2="840" stroke="#d946ef" stroke-width="2" stroke-opacity="0.6"/>
  <text x="400" y="920" text-anchor="middle" fill="#c4b5fd" font-family="monospace" font-size="15" letter-spacing="3">END OF PAGE ${page}</text>
</svg>`;
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', app: 'soraka.tv' });
  });

  app.get('/api/artwork/:id.svg', (req, res) => {
    const id = normalizeMediaId(req.params.id);
    const titleHint = typeof req.query.title === 'string' ? req.query.title : undefined;
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(renderArtworkSvg(id, titleHint));
  });

  app.get('/api/panel/:mediaId/:chapter/:page.svg', (req, res) => {
    const mediaId = normalizeMediaId(req.params.mediaId);
    const chapter = Math.max(1, Number(req.params.chapter) || 1);
    const page = Math.max(1, Number(req.params.page) || 1);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(renderMangaPanelSvg(mediaId, chapter, page));
  });

  const aniImageFallbackCache = new Map<
    string,
    { expiresAt: number; value: { buffer: Buffer<ArrayBuffer>; contentType: string } | null }
  >();

  const handleImageProxy = async (req: express.Request, res: express.Response) => {
    const targetUrl = String(req.query.url || '').trim();
    if (!isAllowedProxyTarget(targetUrl)) {
      res.status(400).send('Invalid image URL');
      return;
    }

    const referer = /komiku\./i.test(targetUrl)
      ? 'https://komiku.org/'
      : /mangadex\./i.test(targetUrl)
        ? 'https://mangadex.org/'
        : /otakudesu\./i.test(targetUrl)
          ? 'https://otakudesu.blog/'
          : /samehadaku\./i.test(targetUrl)
            ? 'https://samehadaku.care/'
            : /anilist\./i.test(targetUrl)
              ? 'https://anilist.co/'
              : /kitsu\./i.test(targetUrl)
                ? 'https://kitsu.app/'
                : undefined;

    const tryFetchImage = async (fetchUrl: string, withReferer?: string) => {
      const headers: Record<string, string> = {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      };
      if (withReferer) {
        headers.Referer = withReferer;
      }
      const upstream = await fetch(fetchUrl, {
        headers,
        signal: AbortSignal.timeout(7000),
      });
      if (!upstream.ok) return null;
      const contentType = String(upstream.headers.get('content-type') || 'image/jpeg').toLowerCase();
      if (!contentType.startsWith('image/') && !contentType.includes('octet-stream')) {
        return null;
      }
      const buffer = Buffer.from(await upstream.arrayBuffer());
      if (!isValidImageBuffer(buffer, contentType)) return null;
      return { buffer, contentType };
    };

    const resolveVerifiedArtworkBuffer = async (
      rawTitleHint: string
    ): Promise<{ buffer: Buffer<ArrayBuffer>; contentType: string } | null> => {
      const cleanTitle =
        cleanEpisodeTitleForArtworkLookup(rawTitleHint) || cleanSankaTitle(rawTitleHint);
      if (!cleanTitle || cleanTitle === 'Untitled Anime' || cleanTitle.length < 2 || /^\d+$/.test(cleanTitle)) {
        return null;
      }
      const cacheKey = cleanTitle.toLowerCase();
      const cached = aniImageFallbackCache.get(cacheKey);
      if (cached && Date.now() < cached.expiresAt) {
        return cached.value;
      }

      const queries = buildProgressiveTitleQueries(cleanTitle);
      let resolved: { buffer: Buffer<ArrayBuffer>; contentType: string } | null = null;

      // 1. Progressive scored AniList lookup (prevents unrelated wrong-poster matches)
      for (const q of queries) {
        try {
          const aniRes = await fetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({
              query: `query ($search: String) { Page(page: 1, perPage: 5) { media(search: $search, sort: SEARCH_MATCH, isAdult: false) { title { romaji english native } synonyms coverImage { extraLarge large } bannerImage } } }`,
              variables: { search: q },
            }),
            signal: AbortSignal.timeout(3500),
          });
          if (!aniRes.ok) continue;
          const aniJson: any = await aniRes.json();
          const list = Array.isArray(aniJson?.data?.Page?.media) ? aniJson.data.Page.media : [];
          const picked = pickBestArtworkCandidate(
            cleanTitle,
            list,
            (c: any) => [
              c?.title?.romaji,
              c?.title?.english,
              c?.title?.native,
              ...(Array.isArray(c?.synonyms) ? c.synonyms : []),
            ],
            50
          );
          const aniUrl =
            picked?.item?.coverImage?.extraLarge ||
            picked?.item?.coverImage?.large ||
            picked?.item?.bannerImage ||
            '';
          if (aniUrl) {
            const fetched = await tryFetchImage(aniUrl, 'https://anilist.co/');
            if (fetched) {
              resolved = fetched;
              break;
            }
          }
        } catch {
          // try next query
        }
      }

      // 2. Kitsu fallback lookup (handles Romaji differences like Oujisama vs Ouji-sama)
      if (!resolved) {
        for (const q of queries.slice(0, 2)) {
          try {
            const kRes = await fetch(
              `https://kitsu.io/api/edge/anime?filter[text]=${encodeURIComponent(q)}&page[limit]=5`,
              {
                headers: { Accept: 'application/vnd.api+json' },
                signal: AbortSignal.timeout(3500),
              }
            );
            if (!kRes.ok) continue;
            const kJson: any = await kRes.json();
            const list = Array.isArray(kJson?.data) ? kJson.data : [];
            const picked = pickBestArtworkCandidate(
              cleanTitle,
              list,
              (c: any) => [
                c?.attributes?.canonicalTitle,
                c?.attributes?.titles?.en,
                c?.attributes?.titles?.en_jp,
                c?.attributes?.titles?.ja_jp,
                ...(Array.isArray(c?.attributes?.abbreviatedTitles) ? c.attributes.abbreviatedTitles : []),
              ],
              50
            );
            const kUrl =
              picked?.item?.attributes?.posterImage?.large ||
              picked?.item?.attributes?.posterImage?.original ||
              picked?.item?.attributes?.coverImage?.large ||
              '';
            if (kUrl) {
              const fetched = await tryFetchImage(kUrl, 'https://kitsu.app/');
              if (fetched) {
                resolved = fetched;
                break;
              }
            }
          } catch {
            // try next query
          }
        }
      }

      if (aniImageFallbackCache.size > 300) aniImageFallbackCache.clear();
      aniImageFallbackCache.set(cacheKey, {
        expiresAt: Date.now() + (resolved ? 6 * 60 * 60 * 1000 : 2 * 60 * 1000),
        value: resolved,
      });
      return resolved;
    };

    const rawTitle = String(req.query.title || '').trim();
    const looksLikeNoImage = /\/noimage\.(jpe?g|png|webp)|placeholder/i.test(targetUrl);

    try {
      let result: { buffer: Buffer<ArrayBuffer>; contentType: string } | null = looksLikeNoImage
        ? null
        : await tryFetchImage(targetUrl, referer);
      if (!result && !looksLikeNoImage && referer) {
        result = await tryFetchImage(targetUrl, undefined);
      }
      if (!result && !looksLikeNoImage && /komiku\./i.test(targetUrl)) {
        result = await tryFetchImage(
          `https://www.sankavollerei.web.id/comic/proxy?url=${encodeURIComponent(targetUrl)}`
        );
      }
      if (!result && req.path === '/api/image-proxy' && rawTitle.length >= 2 && !/^\d+$/.test(rawTitle)) {
        result = await resolveVerifiedArtworkBuffer(rawTitle);
      }
      if (!result) {
        if (req.path === '/api/manga/image') {
          res.status(502).send('Manga page image unavailable');
          return;
        }
        let fallbackTitle = cleanEpisodeTitleForArtworkLookup(rawTitle) || rawTitle;
        if (!fallbackTitle) {
          try {
            const pathPart = new URL(targetUrl).pathname.split('/').pop() || 'Soraka.Tv';
            fallbackTitle = decodeURIComponent(pathPart)
              .replace(/\.(jpe?g|png|webp|gif|avif)$/i, '')
              .replace(/-Sub-Indo/gi, '')
              .replace(/[-_]+/g, ' ')
              .trim();
          } catch {
            fallbackTitle = 'Soraka.Tv';
          }
        }
        const cleanTitle =
          /^\d+$/.test(fallbackTitle) || fallbackTitle.length < 2
            ? 'Soraka.Tv Series'
            : fallbackTitle;
        const [line1, line2] = wrapLine(cleanTitle, 24);
        const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="480" height="680" viewBox="0 0 480 680">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1e1135"/>
      <stop offset="55%" stop-color="#100a1d"/>
      <stop offset="100%" stop-color="#050508"/>
    </linearGradient>
    <radialGradient id="glow" cx="72%" cy="24%" r="55%">
      <stop offset="0%" stop-color="#d946ef" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="#050508" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="480" height="680" fill="url(#bg)"/>
  <rect width="480" height="680" fill="url(#glow)"/>
  <rect x="28" y="28" width="424" height="624" rx="22" fill="none" stroke="#a855f7" stroke-opacity="0.32" stroke-width="2"/>
  <circle cx="240" cy="250" r="76" fill="#a855f7" fill-opacity="0.14" stroke="#c084fc" stroke-opacity="0.45" stroke-width="2"/>
  <polygon points="222,220 222,280 274,250" fill="#e9d5ff" fill-opacity="0.85"/>
  <text x="48" y="535" fill="#c084fc" font-family="system-ui,sans-serif" font-size="16" font-weight="700" letter-spacing="2">SORAKA.TV</text>
  <text x="48" y="574" fill="#f4f5f7" font-family="system-ui,sans-serif" font-size="24" font-weight="800">${escapeXml(line1)}</text>
  ${line2 ? `<text x="48" y="606" fill="#cbd5e1" font-family="system-ui,sans-serif" font-size="20" font-weight="600">${escapeXml(line2.slice(0, 28))}</text>` : ''}
</svg>`;
        res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.status(200).send(svg);
        return;
      }
      res.setHeader('Content-Type', result.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.send(result.buffer);
    } catch {
      if (req.path === '/api/manga/image') {
        res.status(502).send('Manga page image fetch error');
        return;
      }
      res.status(200).setHeader('Content-Type', 'image/svg+xml').send(
        '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="680"><rect width="480" height="680" fill="#100a1d"/></svg>'
      );
    }
  };

  app.get('/api/manga/image', handleImageProxy);
  app.get('/api/image-proxy', handleImageProxy);

  app.get('/api/video-proxy', async (req, res) => {
    const targetUrl = String(req.query.url || '').trim();
    const refHint = String(req.query.ref || '').trim();
    if (!isAllowedProxyTarget(targetUrl)) {
      res.status(400).send('Invalid video URL');
      return;
    }

    const upstreamController = new AbortController();
    let connectTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      upstreamController.abort();
    }, 15000);
    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    let clientAborted = false;

    const handleClose = () => {
      if (!res.writableFinished) {
        clientAborted = true;
        upstreamController.abort();
        reader?.cancel().catch(() => {});
      }
    };
    res.on('close', handleClose);

    try {
      const headers: Record<string, string> = {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: '*/*',
      };
      if (refHint && isAllowedProxyTarget(refHint) && !/googlevideo\.com/i.test(targetUrl)) {
        headers.Referer = refHint;
      }
      if (typeof req.headers.range === 'string') {
        headers.Range = req.headers.range;
      }

      const upstream = await fetch(targetUrl, {
        headers,
        signal: upstreamController.signal,
      });
      if (connectTimer) {
        clearTimeout(connectTimer);
        connectTimer = null;
      }

      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status || 502).send('Video stream unavailable');
        return;
      }

      const contentType = String(upstream.headers.get('content-type') || 'video/mp4');
      const isM3u8 =
        /mpegurl|m3u8/i.test(contentType) || /\.m3u8(\?|$)/i.test(targetUrl);

      if (isM3u8) {
        const playlistText = await upstream.text();
        const rewritten = playlistText
          .split(/\r?\n/)
          .map((line) => {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) {
              return line.replace(/URI="([^"]+)"/gi, (_m, uri) => {
                try {
                  const abs = new URL(uri, targetUrl).toString();
                  return `URI="/api/video-proxy?url=${encodeURIComponent(abs)}&ref=${encodeURIComponent(targetUrl)}"`;
                } catch {
                  return `URI="${uri}"`;
                }
              });
            }
            try {
              const abs = new URL(trimmed, targetUrl).toString();
              return `/api/video-proxy?url=${encodeURIComponent(abs)}&ref=${encodeURIComponent(targetUrl)}`;
            } catch {
              return line;
            }
          })
          .join('\n');
        res.status(200);
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(rewritten);
        return;
      }

      res.status(upstream.status);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');
      const contentLength = upstream.headers.get('content-length');
      if (contentLength) res.setHeader('Content-Length', contentLength);
      const contentRange = upstream.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

      if (!upstream.body) {
        res.end();
        return;
      }
      reader = upstream.body.getReader();
      while (!clientAborted) {
        const { done, value } = await reader.read();
        if (done || clientAborted) break;
        if (!res.writableEnded && value) {
          const canContinue = res.write(Buffer.from(value));
          if (!canContinue && !clientAborted && !res.writableEnded) {
            await new Promise<void>((resolve) => {
              const onDone = () => {
                res.off('drain', onDone);
                res.off('close', onDone);
                resolve();
              };
              res.once('drain', onDone);
              res.once('close', onDone);
            });
          }
        }
      }
      if (!res.writableEnded && !clientAborted) res.end();
    } catch {
      if (!res.headersSent) {
        res.status(502).send('Failed to stream video');
      } else if (!res.writableEnded) {
        res.end();
      }
    } finally {
      if (connectTimer) clearTimeout(connectTimer);
      res.off('close', handleClose);
    }
  });

  function httpsGetText(url: string, timeoutMs = 3500): Promise<string> {
    return new Promise((resolve, reject) => {
      const req = https.get(
        url,
        {
          maxHeaderSize: 65536,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
          },
        },
        (response) => {
          if (response.statusCode && response.statusCode >= 400) {
            response.resume();
            reject(new Error(`HTTP ${response.statusCode}`));
            return;
          }
          let raw = '';
          response.setEncoding('utf8');
          response.on('data', (chunk) => {
            raw += chunk;
          });
          response.on('end', () => resolve(raw));
        }
      );
      req.on('error', reject);
      req.setTimeout(timeoutMs, () => {
        req.destroy(new Error('Request timed out'));
      });
    });
  }

  const videoLookupCache = new Map<
    string,
    { youtubeVideoId: string; videoTitle: string; alternateVideoIds?: string[] }
  >();

  async function verifyYoutubeEmbeddable(
    videoId: string
  ): Promise<{ ok: boolean; title?: string; author?: string }> {
    const clean = videoId.trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (!clean) return { ok: false };
    try {
      const res = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${clean}`)}&format=json`,
        { signal: AbortSignal.timeout(2500) }
      );
      if (!res.ok) return { ok: false };
      const data: any = await res.json();
      return {
        ok: true,
        title: String(data?.title || ''),
        author: String(data?.author_name || ''),
      };
    } catch {
      return { ok: false };
    }
  }

  app.get('/api/anime-video', async (req, res) => {
    const title = String(req.query.title || '').trim();
    const aliasesParam = String(req.query.aliases || '').trim();
    const ep = Math.max(1, Number(req.query.ep) || 1);
    const mediaType = String(req.query.mediaType || 'Anime');

    if (!title) {
      res.json({ youtubeVideoId: '', videoTitle: '', alternateVideoIds: [] });
      return;
    }

    const titleVariants = Array.from(
      new Set(
        [
          cleanSankaTitle(title),
          ...aliasesParam
            .split('|')
            .map((a) => cleanSankaTitle(a))
            .filter((a) => a.length >= 2 && a !== 'Untitled Anime'),
        ].filter((s) => s.length >= 2 && s !== 'Untitled Anime')
      )
    ).slice(0, 3);

    const cacheKey = `${mediaType}:${titleVariants.join('|').toLowerCase()}::${ep}`;
    const cached = videoLookupCache.get(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const verifiedCandidates: Array<{ id: string; title: string; author: string; score: number }> = [];

    // Search full-episode YouTube uploads strictly using ytInitialData duration & sequel-safe title matching
    try {
      const searchQueries = Array.from(
        new Set(
          titleVariants.flatMap((t) => [
            `${t} episode ${ep} full`,
            `${t} ep ${ep} sub`,
          ])
        )
      ).slice(0, 4);
      const extractedRenderers: Array<{
        id: string;
        title: string;
        channel: string;
        durationSeconds: number;
      }> = [];
      const seenIds = new Set<string>();

      for (const searchTerm of searchQueries) {
        const html = await httpsGetText(
          `https://www.youtube.com/results?search_query=${encodeURIComponent(searchTerm)}`,
          3500
        );
        const initialMatch = html.match(/var ytInitialData = (\{.*?\});<\/script>/);
        if (!initialMatch?.[1]) continue;
        try {
          const ytData = JSON.parse(initialMatch[1]);
          const walk = (node: any) => {
            if (!node || typeof node !== 'object') return;
            if (node.videoRenderer?.videoId) {
              const vr = node.videoRenderer;
              const id = String(vr.videoId || '');
              if (id && !seenIds.has(id)) {
                seenIds.add(id);
                const ytTitle = Array.isArray(vr.title?.runs)
                  ? vr.title.runs.map((r: any) => String(r.text || '')).join('')
                  : String(vr.title?.simpleText || '');
                const channel = String(vr.ownerText?.runs?.[0]?.text || '');
                const durationSeconds = parseYoutubeDurationSeconds(vr.lengthText?.simpleText);
                extractedRenderers.push({ id, title: ytTitle, channel, durationSeconds });
              }
              return;
            }
            if (Array.isArray(node)) {
              for (const child of node) walk(child);
            } else {
              for (const val of Object.values(node)) walk(val);
            }
          };
          walk(ytData);
        } catch {
          // Ignore malformed JSON chunk
        }
        if (extractedRenderers.length >= 16) break;
      }

      const bannedRegex =
        mediaType === 'Movie'
          ? /\b(shorts?|teaser|trailer|pv|preview|promo|opening|ending|ost|op\s*\d|ed\s*\d|review|reaction|amv|gmv|explained|clip|clips|tiktok|reel|walkthrough|gameplay|playthrough)\b/i
          : /\b(shorts?|teaser|trailer|pv|preview|promo|opening|ending|ost|op\s*\d|ed\s*\d|review|reaction|amv|gmv|explained|clip|clips|tiktok|reel|recap|movie|film|complete\s+series|full\s+series|all\s+episodes|entire\s+story|marathon|walkthrough|gameplay|playthrough|part\s*\d+)\b/i;
      const rangeRegex = /\b(?:eps?|episodes?)\s*0*\d+\s*[-–to]+\s*0*\d+\b/i;
      const epRegex = new RegExp(`(?:episode|episodes|eps?\\.?|s\\d+e|#)\\s*0*${ep}(?!\\d)`, 'i');
      const channelBonusRegex = /muse|ani-one|crunchyroll|bilibili|tropics|anime\s*official/i;

      const preFiltered = extractedRenderers.filter((v) => {
        if (!v.title) return false;
        const minDur = mediaType === 'Movie' ? 2400 : 900;
        const maxDur = mediaType === 'Movie' ? 14400 : 2400;
        if (v.durationSeconds < minDur || v.durationSeconds > maxDur) return false;
        if (bannedRegex.test(v.title) || rangeRegex.test(v.title) || /#shorts/i.test(v.title)) return false;
        if (Math.max(...titleVariants.map((tv) => scoreTitleMatch(tv, v.title))) < 65) return false;
        if (mediaType !== 'Movie' && !epRegex.test(v.title)) return false;
        return true;
      });

      const checks = await Promise.all(
        preFiltered.slice(0, 6).map(async (v) => ({
          ...v,
          embed: await verifyYoutubeEmbeddable(v.id),
        }))
      );

      for (const c of checks) {
        if (!c.embed.ok) continue;
        const verifiedTitle = c.embed.title || c.title;
        const matchScore = Math.max(...titleVariants.map((tv) => scoreTitleMatch(tv, verifiedTitle)));
        if (matchScore < 65) continue;
        if (bannedRegex.test(verifiedTitle) || rangeRegex.test(verifiedTitle) || /#shorts/i.test(verifiedTitle)) continue;
        const score =
          (channelBonusRegex.test(c.embed.author || c.channel) ? 50 : 10) + matchScore;
        verifiedCandidates.push({
          id: c.id,
          title: verifiedTitle,
          author: c.embed.author || c.channel,
          score,
        });
      }
      verifiedCandidates.sort((a, b) => b.score - a.score);
    } catch {
      // Return empty cleanly instead of playing wrong series or clip
    }

    const primary = verifiedCandidates[0];
    const payload = {
      youtubeVideoId: primary?.id || '',
      videoTitle: primary?.title || '',
      alternateVideoIds: verifiedCandidates.slice(1, 4).map((c) => c.id),
    };
    if (videoLookupCache.size > 400) {
      videoLookupCache.clear();
    }
    videoLookupCache.set(cacheKey, payload);
    res.json(payload);
  });

  const SANKA_API_BASE = 'https://www.sankavollerei.web.id';

  async function enrichItemsWithAniList(
    items: MediaItem[],
    mediaKind: 'ANIME' | 'MANGA' = 'ANIME'
  ): Promise<MediaItem[]> {
    if (items.length === 0) return items;

    const enrichBatch = async (batch: MediaItem[]): Promise<MediaItem[]> => {
      if (batch.length === 0) return batch;
      try {
        const varDecls = batch.map((_, idx) => `$s${idx}: String`).join(', ');
        const fields = batch
          .map(
            (_, idx) => `
            q${idx}: Page(page: 1, perPage: 4) {
              media(search: $s${idx}, type: ${mediaKind}, sort: SEARCH_MATCH, isAdult: false) {
                idMal
                episodes
                nextAiringEpisode { episode }
                averageScore
                countryOfOrigin
                seasonYear
                startDate { year }
                title { romaji english native }
                synonyms
                genres
                description(asHtml: false)
                coverImage { large extraLarge }
                bannerImage
                ${mediaKind === 'ANIME' ? 'trailer { id site } studios(isMain: true) { nodes { name } }' : ''}
              }
            }`
          )
          .join('\n');

        const variables: Record<string, string> = {};
        batch.forEach((item, idx) => {
          variables[`s${idx}`] = item.title;
        });

        const gql = `query (${varDecls}) { ${fields} }`;
        const response = await fetch('https://graphql.anilist.co', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ query: gql, variables }),
          signal: AbortSignal.timeout(5000),
        });
        let enriched = [...batch];
        if (response.ok) {
          const json: any = await response.json();
          const data = json?.data || {};

          enriched = batch.map((item, idx) => {
            const list = Array.isArray(data[`q${idx}`]?.media) ? data[`q${idx}`].media : [];
            const picked = pickBestArtworkCandidate(
              item.title,
              list,
              (raw: any) => [
                raw?.title?.romaji,
                raw?.title?.english,
                raw?.title?.native,
                ...(Array.isArray(raw?.synonyms) ? raw.synonyms : []),
              ],
              48
            );
            const raw = picked?.item;
            if (!raw) {
              return item;
            }
            const trailerYoutubeId =
              raw.trailer?.site === 'youtube' && raw.trailer?.id
                ? String(raw.trailer.id).trim().replace(/[^a-zA-Z0-9_-]/g, '')
                : undefined;
            const cleanSyn = String(raw.description || '')
              .replace(/<[^>]+>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim();

            const knownTotal =
              Number(raw.episodes) ||
              (raw.nextAiringEpisode?.episode ? Number(raw.nextAiringEpisode.episode) - 1 : 0) ||
              undefined;

            const baseMerged = mergeAniListEnrichment(item, {
              coverUrl: raw.coverImage?.extraLarge || raw.coverImage?.large || undefined,
              bannerUrl: raw.bannerImage || raw.coverImage?.extraLarge || undefined,
              genres: Array.isArray(raw.genres) ? raw.genres.slice(0, 6) : undefined,
              synopsis: cleanSyn || undefined,
              nativeTitle: raw.title?.native || undefined,
              trailerYoutubeId,
              year: Number(raw.seasonYear || raw.startDate?.year) || undefined,
              rating: raw.averageScore ? Number((raw.averageScore / 10).toFixed(1)) : undefined,
              studioOrAuthor: raw.studios?.nodes?.[0]?.name || undefined,
              countryOfOrigin: raw.countryOfOrigin || undefined,
            });
            return {
              ...baseMerged,
              malId: Number(raw.idMal) || baseMerged.malId,
              episodeCount:
                knownTotal && knownTotal > baseMerged.episodeCount ? knownTotal : baseMerged.episodeCount,
            };
          });
        }

        // Retry shortened title (before ':' or ' - ' or 'Season') with strict title matching
        const missedIndices = enriched
          .map((it, idx) => (isBlockedSourceImageUrl(it.coverUrl) ? idx : -1))
          .filter((idx) => idx >= 0);

        if (missedIndices.length > 0) {
          try {
            const retryVars: Record<string, string> = {};
            const retryDecls = missedIndices.map((_, j) => `$r${j}: String`).join(', ');
            const retryFields = missedIndices
              .map(
                (_origIdx, j) => `
                m${j}: Page(page: 1, perPage: 4) {
                  media(search: $r${j}, type: ${mediaKind}, sort: SEARCH_MATCH, isAdult: false) {
                    idMal averageScore countryOfOrigin seasonYear startDate { year }
                    title { romaji english native } synonyms genres description(asHtml: false)
                    coverImage { large extraLarge } bannerImage
                    ${mediaKind === 'ANIME' ? 'trailer { id site } studios(isMain: true) { nodes { name } }' : ''}
                  }
                }`
              )
              .join('\n');

            missedIndices.forEach((origIdx, j) => {
              const queries = buildProgressiveTitleQueries(enriched[origIdx].title);
              retryVars[`r${j}`] = queries[1] || queries[0] || enriched[origIdx].title;
            });

            const rRes = await fetch('https://graphql.anilist.co', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify({ query: `query (${retryDecls}) { ${retryFields} }`, variables: retryVars }),
              signal: AbortSignal.timeout(4000),
            });
            if (rRes.ok) {
              const rJson: any = await rRes.json();
              const rData = rJson?.data || {};
              missedIndices.forEach((origIdx, j) => {
                const list = Array.isArray(rData[`m${j}`]?.media) ? rData[`m${j}`].media : [];
                const picked = pickBestArtworkCandidate(
                  enriched[origIdx].title,
                  list,
                  (raw: any) => [
                    raw?.title?.romaji,
                    raw?.title?.english,
                    raw?.title?.native,
                    ...(Array.isArray(raw?.synonyms) ? raw.synonyms : []),
                  ],
                  50
                );
                const raw = picked?.item;
                if (!raw) return;
                const trailerYoutubeId =
                  raw.trailer?.site === 'youtube' && raw.trailer?.id
                    ? String(raw.trailer.id).trim().replace(/[^a-zA-Z0-9_-]/g, '')
                    : undefined;
                const cleanSyn = String(raw.description || '')
                  .replace(/<[^>]+>/g, ' ')
                  .replace(/\s+/g, ' ')
                  .trim();
                enriched[origIdx] = mergeAniListEnrichment(enriched[origIdx], {
                  coverUrl: raw.coverImage?.extraLarge || raw.coverImage?.large || undefined,
                  bannerUrl: raw.bannerImage || raw.coverImage?.extraLarge || undefined,
                  genres: Array.isArray(raw.genres) ? raw.genres.slice(0, 6) : undefined,
                  synopsis: cleanSyn || undefined,
                  nativeTitle: raw.title?.native || undefined,
                  trailerYoutubeId,
                  year: Number(raw.seasonYear || raw.startDate?.year) || undefined,
                  rating: raw.averageScore ? Number((raw.averageScore / 10).toFixed(1)) : undefined,
                  studioOrAuthor: raw.studios?.nodes?.[0]?.name || undefined,
                  countryOfOrigin: raw.countryOfOrigin || undefined,
                });
              });
            }
          } catch {
            // Non-fatal
          }
        }

        // Fast Kitsu rescue for any item still holding Cloudflare-blocked / missing artwork (e.g. Romaji spelling gaps)
        const stillBlockedAfterAni = enriched
          .map((it, idx) => (isBlockedSourceImageUrl(it.coverUrl) ? idx : -1))
          .filter((idx) => idx >= 0)
          .slice(0, 10);

        if (stillBlockedAfterAni.length > 0) {
          const kitsuKind = mediaKind === 'MANGA' ? 'manga' : 'anime';
          await Promise.all(
            stillBlockedAfterAni.map(async (origIdx) => {
              const target = enriched[origIdx];
              const queries = buildProgressiveTitleQueries(target.title);
              for (const q of queries.slice(0, 2)) {
                try {
                  const kRes = await fetch(
                    `https://kitsu.io/api/edge/${kitsuKind}?filter[text]=${encodeURIComponent(q)}&page[limit]=5`,
                    {
                      headers: { Accept: 'application/vnd.api+json' },
                      signal: AbortSignal.timeout(3500),
                    }
                  );
                  if (!kRes.ok) continue;
                  const kJson: any = await kRes.json();
                  const list = Array.isArray(kJson?.data) ? kJson.data : [];
                  const picked = pickBestArtworkCandidate(
                    target.title,
                    list,
                    (c: any) => [
                      c?.attributes?.canonicalTitle,
                      c?.attributes?.titles?.en,
                      c?.attributes?.titles?.en_jp,
                      c?.attributes?.titles?.ja_jp,
                      ...(Array.isArray(c?.attributes?.abbreviatedTitles)
                        ? c.attributes.abbreviatedTitles
                        : []),
                    ],
                    48
                  );
                  const kPoster =
                    picked?.item?.attributes?.posterImage?.large ||
                    picked?.item?.attributes?.posterImage?.original ||
                    '';
                  const kBanner =
                    picked?.item?.attributes?.coverImage?.large ||
                    picked?.item?.attributes?.posterImage?.large ||
                    '';
                  if (kPoster) {
                    const ytId = picked?.item?.attributes?.youtubeVideoId
                      ? String(picked.item.attributes.youtubeVideoId)
                          .trim()
                          .replace(/[^a-zA-Z0-9_-]/g, '')
                      : undefined;
                    enriched[origIdx] = mergeAniListEnrichment(target, {
                      coverUrl: kPoster,
                      bannerUrl: kBanner || kPoster,
                      synopsis: picked?.item?.attributes?.synopsis || undefined,
                      nativeTitle: picked?.item?.attributes?.titles?.ja_jp || undefined,
                      trailerYoutubeId: ytId,
                      rating: picked?.item?.attributes?.averageRating
                        ? Number((Number(picked.item.attributes.averageRating) / 10).toFixed(1))
                        : undefined,
                    });
                    return;
                  }
                } catch {
                  // try next query
                }
              }
            })
          );
        }

        // Final short-timeout Jikan (MyAnimeList) artwork rescue with strict title validation
        const stillBlockedFinal = enriched
          .map((it, idx) =>
            mediaKind === 'ANIME' && isBlockedSourceImageUrl(it.coverUrl) ? idx : -1
          )
          .filter((idx) => idx >= 0)
          .slice(0, 4);

        if (stillBlockedFinal.length > 0) {
          await Promise.all(
            stillBlockedFinal.map(async (origIdx) => {
              try {
                const target = enriched[origIdx];
                const q = buildProgressiveTitleQueries(target.title)[0] || target.title;
                const jRes = await fetch(
                  `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(q)}&limit=3&sfw=true`,
                  { signal: AbortSignal.timeout(2200) }
                );
                if (!jRes.ok) return;
                const jJson: any = await jRes.json();
                const list = Array.isArray(jJson?.data) ? jJson.data : [];
                const picked = pickBestArtworkCandidate(
                  target.title,
                  list,
                  (h: any) => [h?.title, h?.title_english, h?.title_japanese, ...(h?.title_synonyms || [])],
                  50
                );
                const hit = picked?.item;
                const malImg =
                  hit?.images?.jpg?.large_image_url ||
                  hit?.images?.webp?.large_image_url ||
                  hit?.images?.jpg?.image_url ||
                  '';
                if (malImg) {
                  enriched[origIdx] = mergeAniListEnrichment(target, {
                    coverUrl: malImg,
                    bannerUrl: malImg,
                    synopsis: hit?.synopsis || undefined,
                    nativeTitle: hit?.title_japanese || undefined,
                    trailerYoutubeId: hit?.trailer?.youtube_id || undefined,
                    rating: typeof hit?.score === 'number' ? Number(hit.score.toFixed(1)) : undefined,
                  });
                }
              } catch {
                // Ignore Jikan timeout/rate limit
              }
            })
          );
        }

        return enriched;
      } catch {
        return batch;
      }
    };

    const chunks: MediaItem[][] = [];
    for (let i = 0; i < items.length; i += 25) {
      chunks.push(items.slice(i, i + 25));
    }
    const results: MediaItem[] = [];
    for (const c of chunks) {
      results.push(...(await enrichBatch(c)));
    }
    return results;
  }

  async function fetchSankaHomeRaw(): Promise<{
    ongoing: MediaItem[];
    completed: MediaItem[];
  } | null> {
    try {
      const response = await fetch(`${SANKA_API_BASE}/anime/home`, {
        headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/1.0' },
        signal: AbortSignal.timeout(5500),
      });
      if (!response.ok) return null;
      const json: any = await response.json();
      const ongoingRaw: SankaHomeAnimeEntry[] = Array.isArray(json?.data?.ongoing?.animeList)
        ? json.data.ongoing.animeList
        : [];
      const completedRaw: SankaHomeAnimeEntry[] = Array.isArray(json?.data?.completed?.animeList)
        ? json.data.completed.animeList
        : [];

      if (ongoingRaw.length === 0 && completedRaw.length === 0) return null;

      const ongoingMapped = ongoingRaw.map((entry, idx) =>
        mapSankaAnimeCard(entry, 'ongoing', idx)
      );
      const completedMapped = completedRaw.map((entry, idx) =>
        mapSankaAnimeCard(entry, 'completed', idx)
      );

      const combined = [...ongoingMapped, ...completedMapped];
      const enriched = await enrichItemsWithAniList(combined);
      return {
        ongoing: enriched.slice(0, ongoingMapped.length),
        completed: enriched.slice(ongoingMapped.length),
      };
    } catch {
      return null;
    }
  }

  const sankaSearchCache = new Map<string, { expiresAt: number; items: MediaItem[] }>();
  const sankaDetailCache = new Map<string, { expiresAt: number; item: MediaItem }>();

  async function fetchSankaSearch(query: string): Promise<MediaItem[]> {
    const clean = query.trim();
    if (!clean) return [];
    const key = `otakudesu:${clean.toLowerCase()}`;
    const cached = sankaSearchCache.get(key);
    if (cached && Date.now() < cached.expiresAt) return cached.items;
    try {
      const response = await fetch(
        `${SANKA_API_BASE}/anime/search/${encodeURIComponent(clean)}`,
        {
          headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/1.0' },
          signal: AbortSignal.timeout(6000),
        }
      );
      if (!response.ok) return [];
      const json: any = await response.json();
      const list: SankaHomeAnimeEntry[] = Array.isArray(json?.data?.animeList)
        ? json.data.animeList
        : [];
      const mapped = list.slice(0, 12).map((entry, idx) =>
        mapSankaAnimeCard(
          entry,
          String(entry.status || '').toLowerCase() === 'completed' ? 'completed' : 'ongoing',
          idx
        )
      );
      if (sankaSearchCache.size > 300) sankaSearchCache.clear();
      sankaSearchCache.set(key, { expiresAt: Date.now() + 10 * 60 * 1000, items: mapped });
      return mapped;
    } catch {
      return [];
    }
  }

  async function fetchSamehadakuSearch(query: string): Promise<MediaItem[]> {
    const clean = query.trim();
    if (!clean) return [];
    const key = `samehadaku:${clean.toLowerCase()}`;
    const cached = sankaSearchCache.get(key);
    if (cached && Date.now() < cached.expiresAt) return cached.items;
    try {
      const response = await fetch(
        `${SANKA_API_BASE}/anime/samehadaku/search?q=${encodeURIComponent(clean)}`,
        {
          headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/1.0' },
          signal: AbortSignal.timeout(6500),
        }
      );
      if (!response.ok) return [];
      const json: any = await response.json();
      const rawList: SamehadakuCardEntry[] = Array.isArray(json?.data?.animeList)
        ? json.data.animeList
        : [];
      if (rawList.length === 0) return [];

      const { seriesEntries, derivedSeries, episodeGroups } = filterSamehadakuSearchEntries(rawList);
      const items: MediaItem[] = [...seriesEntries, ...derivedSeries]
        .slice(0, 10)
        .map((entry, idx) => mapSamehadakuAnimeCard(entry, idx));

      // Include grouped single-episode series if no direct or derived series card matched their base title
      for (const grp of episodeGroups.slice(0, 4)) {
        const already = items.some((i) => scoreTitleMatch(grp.title, i.title) >= 65);
        if (already || grp.episodes.length === 0) continue;
        const id = normalizeMediaId(`samehadaku-grp-${grp.title}`);
        const cover = grp.poster || `/api/artwork/${id}.svg?title=${encodeURIComponent(grp.title)}`;
        const derivedSeriesId = deriveSamehadakuSeriesSlug(grp.episodes[0].episodeId);
        items.push({
          id,
          title: grp.title,
          mediaType: 'Anime',
          origin: 'Japanese',
          year: 2025,
          status: 'Completed',
          studioOrAuthor: 'Samehadaku Live',
          rating: 8.6,
          ratingCount: 950,
          popularity: 880,
          genres: ['Action', 'Anime'],
          synopsis: `${grp.title} — ${grp.episodes.length} episodes ready for direct streaming.`,
          coverUrl: cover,
          bannerUrl: cover,
          audioLanguages: ['Japanese', 'English', 'Bangla'],
          subtitleLanguages: ['English', 'Bangla'],
          resolutions: ['Auto', '1080p', '720p', '480p', '360p'],
          episodeCount: grp.episodes.length,
          chapterCount: 0,
          episodes: grp.episodes.map((ep) => ({
            number: ep.number,
            title: ep.title,
            durationSeconds: 1440,
            synopsis: `${grp.title} Episode ${ep.number}`,
            stillUrl: cover,
            introStartSeconds: 30,
            introEndSeconds: 105,
            sceneTheme: 'eclipse-moon',
            sankaEpisodeId: ep.episodeId,
            sankaProvider: 'samehadaku',
          })),
          sourceLabel: `Full Series · ${grp.episodes.length} Eps`,
          sankaAnimeId: derivedSeriesId || grp.episodes[0].episodeId,
          sankaProvider: 'samehadaku',
        });
      }
      if (sankaSearchCache.size > 300) sankaSearchCache.clear();
      sankaSearchCache.set(key, { expiresAt: Date.now() + 10 * 60 * 1000, items });
      return items;
    } catch {
      return [];
    }
  }

  async function fetchDonghuaSearch(query: string): Promise<MediaItem[]> {
    const clean = query.trim();
    if (!clean) return [];
    const key = `donghua:${clean.toLowerCase()}`;
    const cached = sankaSearchCache.get(key);
    if (cached && Date.now() < cached.expiresAt) return cached.items;
    try {
      const response = await fetch(
        `${SANKA_API_BASE}/anime/donghua/search/${encodeURIComponent(clean)}`,
        {
          headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/1.0' },
          signal: AbortSignal.timeout(4500),
        }
      );
      if (!response.ok) return [];
      const json: any = await response.json();
      const list: DonghuaCardEntry[] = Array.isArray(json?.data) ? json.data : [];
      const mapped = list.slice(0, 8).map((entry, idx) => mapDonghuaCard(entry, idx));
      if (sankaSearchCache.size > 300) sankaSearchCache.clear();
      sankaSearchCache.set(key, { expiresAt: Date.now() + 10 * 60 * 1000, items: mapped });
      return mapped;
    } catch {
      return [];
    }
  }

  async function fetchKomikuSearch(query: string): Promise<MediaItem[]> {
    if (!query.trim()) return [];
    try {
      const response = await fetch(
        `${SANKA_API_BASE}/comic/search?q=${encodeURIComponent(query.trim())}`,
        {
          headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/1.0' },
          signal: AbortSignal.timeout(4500),
        }
      );
      if (!response.ok) return [];
      const json: any = await response.json();
      const list = Array.isArray(json?.data) ? json.data : [];
      return list.slice(0, 8).map((raw: any, idx: number): MediaItem => {
        const title = String(raw.title || 'Untitled Comic').trim();
        const slug = String(raw.slug || normalizeMediaId(title));
        const id = normalizeMediaId(`komiku-${slug}`);
        const typeStr = String(raw.type || '').toLowerCase();
        let mediaType: MediaType = 'Manga';
        let origin: MediaOrigin = 'Japanese';
        if (typeStr.includes('manhwa')) {
          mediaType = 'Manhwa';
          origin = 'Korean';
        } else if (typeStr.includes('manhua')) {
          mediaType = 'Manhua';
          origin = 'Chinese';
        }
        const cover = cleanKomikuThumbnail(raw.thumbnail, id, title);
        return {
          id,
          title,
          mediaType,
          origin,
          year: 2025,
          status: 'Ongoing',
          studioOrAuthor: 'Komiku / Sanka Feed',
          rating: 8.5,
          ratingCount: 520 + idx * 15,
          popularity: 800 - idx * 10,
          genres: [raw.genre || 'Action'].filter(Boolean),
          synopsis: String(raw.description || `${title} — read chapters free on soraka.tv.`),
          coverUrl: cover,
          bannerUrl: cover,
          audioLanguages: [],
          subtitleLanguages: ['English', 'Bangla'],
          resolutions: [],
          episodeCount: 0,
          chapterCount: 24,
          sourceLabel: 'Komiku Comic',
          externalUrl: slug,
        };
      });
    } catch {
      return [];
    }
  }

  const jikanThemesCache = new Map<string, { expiresAt: number; openings: string[]; endings: string[] }>();

  async function fetchJikanMetaForAnime(
    title: string,
    existingMalId?: number
  ): Promise<{ malId?: number; totalEpisodes?: number; episodesMap: Map<number, JikanEpisodeMeta> }> {
    const episodesMap = new Map<number, JikanEpisodeMeta>();
    let malId = existingMalId;
    let totalEpisodes: number | undefined;
    try {
      if (!malId && title.trim()) {
        const searchRes = await fetch(
          `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(cleanSankaTitle(title))}&limit=1&sfw=true`,
          { signal: AbortSignal.timeout(1800) }
        );
        if (searchRes.ok) {
          const sj: any = await searchRes.json();
          const hit = sj?.data?.[0];
          if (hit?.mal_id) malId = Number(hit.mal_id);
          if (hit?.episodes) totalEpisodes = Number(hit.episodes);
        }
      }
      if (malId) {
        const epRes = await fetch(
          `https://api.jikan.moe/v4/anime/${malId}/episodes?page=1`,
          { signal: AbortSignal.timeout(1800) }
        );
        if (epRes.ok) {
          const ej: any = await epRes.json();
          const list = Array.isArray(ej?.data) ? ej.data : [];
          for (const row of list) {
            const num = Number(row?.mal_id || 0);
            if (num > 0) {
              episodesMap.set(num, {
                number: num,
                title: row?.title ? String(row.title) : undefined,
                aired: row?.aired ? String(row.aired).slice(0, 10) : undefined,
              });
            }
          }
        }
      }
    } catch {
      // Jikan enrichment is best-effort
    }
    return { malId, totalEpisodes, episodesMap };
  }

  function buildTitleSlugCandidates(title: string): string[] {
    const clean = cleanSankaTitle(title)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    const base = clean
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const variants = new Set<string>();
    if (base) variants.add(base);
    if (base.includes('shippuuden')) variants.add(base.replace(/shippuuden/g, 'shippuden'));
    if (base.includes('shippuden')) variants.add(base.replace(/shippuden/g, 'shippuuden'));
    return Array.from(variants).filter((s) => s.length >= 2);
  }

  const animeIndoHtmlCache = new Map<string, { expiresAt: number; html: string }>();
  let animeIndoLastFetchMs = 0;

  async function fetchAnimeIndoHtml(pathname: string): Promise<string> {
    const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
    const cached = animeIndoHtmlCache.get(cleanPath);
    if (cached && Date.now() < cached.expiresAt) return cached.html;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const waitMs = Math.max(0, 220 - (Date.now() - animeIndoLastFetchMs));
        if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs));
        animeIndoLastFetchMs = Date.now();
        const res = await fetch(`https://anime-indo.lol${cleanPath}`, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml',
          },
          signal: AbortSignal.timeout(6500),
        });
        if (!res.ok) {
          if (res.status >= 500 && attempt === 0) {
            await new Promise((r) => setTimeout(r, 320));
            continue;
          }
          return '';
        }
        const html = await res.text();
        if (animeIndoHtmlCache.size > 300) animeIndoHtmlCache.clear();
        animeIndoHtmlCache.set(cleanPath, { expiresAt: Date.now() + 20 * 60 * 1000, html });
        return html;
      } catch {
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 320));
          continue;
        }
        return '';
      }
    }
    return '';
  }

  async function fetchAnimeStreamBySlug(slug: string): Promise<MediaItem | null> {
    const cleanSlug = String(slug || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '');
    if (!cleanSlug) return null;

    // 1) Direct resilient anime-indo.lol fetch (independent of Sanka IP bans)
    try {
      const directHtml = await fetchAnimeIndoHtml(`/anime/${encodeURIComponent(cleanSlug)}/`);
      const parsed = parseAnimeIndoDetailHtml(cleanSlug, directHtml);
      if (parsed && parsed.episodes && parsed.episodes.length > 0) {
        return mapAnimeStreamDetail(cleanSlug, parsed);
      }
    } catch {
      // Fall back to Sanka mirror if direct fails
    }

    // 2) Secondary Sanka mirror
    try {
      const response = await fetch(
        `${SANKA_API_BASE}/anime/stream/anime/${encodeURIComponent(cleanSlug)}`,
        {
          headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/1.0' },
          signal: AbortSignal.timeout(5500),
        }
      );
      if (!response.ok) return null;
      const json: any = await response.json();
      if (!json?.data?.title || !Array.isArray(json?.data?.episodes) || json.data.episodes.length === 0) {
        return null;
      }
      return mapAnimeStreamDetail(cleanSlug, json.data);
    } catch {
      return null;
    }
  }

  async function fetchAnimeStreamByTitles(titles: string[]): Promise<MediaItem[]> {
    const slugs = Array.from(new Set(titles.flatMap((t) => buildTitleSlugCandidates(t)))).slice(0, 4);
    const items: MediaItem[] = [];
    for (const slug of slugs) {
      const hit = await fetchAnimeStreamBySlug(slug);
      if (hit) {
        items.push(hit);
        break;
      }
    }
    if (items.length === 0 && titles[0]) {
      const searchKeywords = Array.from(
        new Set(
          titles
            .map((t) => cleanSankaTitle(t).trim())
            .filter((t) => t.length >= 2)
        )
      ).slice(0, 2);

      // 1) Direct resilient search on anime-indo.lol
      for (const kw of searchKeywords) {
        try {
          const searchHtml = await fetchAnimeIndoHtml(`/search/${encodeURIComponent(kw)}/`);
          const hits = parseAnimeIndoSearchHtml(searchHtml);
          const best = hits
            .map((h) => ({
              slug: h.slug,
              score: Math.max(...titles.map((t) => scoreTitleMatch(t, h.title))),
            }))
            .filter((x) => x.slug && x.score >= 60)
            .sort((a, b) => b.score - a.score)[0];
          if (best) {
            const detail = await fetchAnimeStreamBySlug(best.slug);
            if (detail) {
              items.push(detail);
              break;
            }
          }
        } catch {
          // Try next keyword
        }
      }

      // 2) Fallback to Sanka search if still empty
      if (items.length === 0) {
        try {
          const keyword = cleanSankaTitle(titles[0]).split(/\s+/).slice(0, 2).join(' ');
          if (keyword.length >= 2) {
            const sRes = await fetch(
              `${SANKA_API_BASE}/anime/stream/search/${encodeURIComponent(keyword)}`,
              {
                headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/1.0' },
                signal: AbortSignal.timeout(4500),
              }
            );
            if (sRes.ok) {
              const sj: any = await sRes.json();
              const hits: any[] = Array.isArray(sj?.data) ? sj.data : [];
              const best = hits
                .map((h) => ({
                  slug: String(h?.slug || ''),
                  score: Math.max(...titles.map((t) => scoreTitleMatch(t, String(h?.title || '')))),
                }))
                .filter((x) => x.slug && x.score >= 60)
                .sort((a, b) => b.score - a.score)[0];
              if (best) {
                const detail = await fetchAnimeStreamBySlug(best.slug);
                if (detail) items.push(detail);
              }
            }
          }
        } catch {
          // Non-fatal
        }
      }
    }
    return items;
  }

  function mergeMissingEpisodesFromBackup(primary: Episode[], backup: Episode[]): Episode[] {
    if (!backup || backup.length === 0) return primary;
    const backupMap = new Map<number, Episode>();
    for (const ep of backup) {
      if (ep.sankaEpisodeId) backupMap.set(ep.number, ep);
    }
    return primary.map((ep) => {
      if (ep.sankaEpisodeId) return ep;
      const alt = backupMap.get(ep.number);
      if (!alt) return ep;
      return {
        ...ep,
        sankaEpisodeId: alt.sankaEpisodeId,
        sankaProvider: alt.sankaProvider,
      };
    });
  }

  async function fetchSankaDetailByProvider(
    provider: SankaProvider,
    animeId: string
  ): Promise<MediaItem | null> {
    const cleanId = String(animeId || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '');
    if (!cleanId) return null;
    const detailCacheKey = `${provider}:${cleanId}`;
    const cachedDetail = sankaDetailCache.get(detailCacheKey);
    if (cachedDetail && Date.now() < cachedDetail.expiresAt) return cachedDetail.item;
    try {
      let mapped: MediaItem | null = null;
      if (provider === 'animestream') {
        mapped = await fetchAnimeStreamBySlug(cleanId);
      } else {
        let endpoint = `${SANKA_API_BASE}/anime/anime/${encodeURIComponent(cleanId)}`;
        if (provider === 'samehadaku') {
          endpoint = `${SANKA_API_BASE}/anime/samehadaku/anime/${encodeURIComponent(cleanId)}`;
        } else if (provider === 'donghua') {
          endpoint = `${SANKA_API_BASE}/anime/donghua/detail/${encodeURIComponent(cleanId)}`;
        }
        const response = await fetch(endpoint, {
          headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/1.0' },
          signal: AbortSignal.timeout(6500),
        });
        if (!response.ok) return null;
        const json: any = await response.json();

        if (provider === 'donghua' && json?.title) {
          mapped = mapDonghuaDetail(cleanId, json);
        } else if (provider === 'samehadaku' && json?.data) {
          mapped = mapSamehadakuAnimeDetail(cleanId, json.data);
        } else if (json?.data) {
          mapped = mapSankaAnimeDetail(cleanId, json.data);
        }
      }
      if (!mapped) return null;
      const [enriched] = await enrichItemsWithAniList([mapped]);
      const baseItem = enriched || mapped;

      // If provider (e.g. Samehadaku) only returned recent tail episodes (missing Episode 1), fill Ep 1..N from AnimeStream!
      let rawEpisodes = baseItem.episodes || [];
      const minEp = rawEpisodes.reduce((m, e) => Math.min(m, e.number), rawEpisodes[0]?.number || 1);
      if (provider !== 'animestream' && provider !== 'donghua' && minEp > 1) {
        const archiveItems = await fetchAnimeStreamByTitles([baseItem.title, cleanId.replace(/-/g, ' ')]);
        const archiveMatch = archiveItems.find((a) => scoreTitleMatch(baseItem.title, a.title) >= 60);
        if (archiveMatch?.episodes?.length) {
          const byNum = new Map<number, Episode>();
          for (const ae of archiveMatch.episodes) byNum.set(ae.number, ae);
          for (const pe of rawEpisodes) {
            if (pe.sankaEpisodeId) byNum.set(pe.number, pe);
          }
          rawEpisodes = Array.from(byNum.values()).sort((a, b) => a.number - b.number);
        }
      }

      const jikanMeta = await fetchJikanMetaForAnime(baseItem.title, baseItem.malId);
      const totalCount = Math.max(
        baseItem.episodeCount || 0,
        jikanMeta.totalEpisodes || 0,
        rawEpisodes.length > 0 ? rawEpisodes[rawEpisodes.length - 1].number : 0
      );
      const fullEpisodes = buildFullEpisodeSequence(
        baseItem,
        rawEpisodes,
        jikanMeta.episodesMap,
        totalCount
      );
      const finalDetail: MediaItem = {
        ...baseItem,
        malId: jikanMeta.malId || baseItem.malId,
        episodeCount: fullEpisodes.length || baseItem.episodeCount,
        episodes: fullEpisodes,
      };
      if (sankaDetailCache.size > 300) sankaDetailCache.clear();
      sankaDetailCache.set(detailCacheKey, { expiresAt: Date.now() + 20 * 60 * 1000, item: finalDetail });
      return finalDetail;
    } catch {
      return null;
    }
  }

  async function fetchAniListHomeSections(): Promise<{
    trending: MediaItem[];
    manga: MediaItem[];
    ongoingFallback: MediaItem[];
    completedFallback: MediaItem[];
  }> {
    const gql = `
      query {
        trendingAnime: Page(page: 1, perPage: 5) {
          media(sort: [TRENDING_DESC, POPULARITY_DESC], type: ANIME, isAdult: false) {
            id idMal type format status countryOfOrigin episodes nextAiringEpisode { episode } chapters averageScore popularity seasonYear siteUrl
            startDate { year }
            title { romaji english native }
            genres description(asHtml: false)
            coverImage { large extraLarge }
            bannerImage
            trailer { id site thumbnail }
            studios(isMain: true) { nodes { name } }
          }
        }
        trendingManga: Page(page: 1, perPage: 12) {
          media(sort: [TRENDING_DESC, POPULARITY_DESC], type: MANGA, isAdult: false) {
            id idMal type format status countryOfOrigin episodes chapters averageScore popularity seasonYear siteUrl
            startDate { year }
            title { romaji english native }
            genres description(asHtml: false)
            coverImage { large extraLarge }
            bannerImage
          }
        }
        releasingAnime: Page(page: 1, perPage: 12) {
          media(sort: [TRENDING_DESC, POPULARITY_DESC], type: ANIME, status: RELEASING, isAdult: false) {
            id idMal type format status countryOfOrigin episodes nextAiringEpisode { episode } chapters averageScore popularity seasonYear siteUrl
            startDate { year }
            title { romaji english native }
            genres description(asHtml: false)
            coverImage { large extraLarge }
            bannerImage
            trailer { id site thumbnail }
            studios(isMain: true) { nodes { name } }
          }
        }
        completedAnime: Page(page: 1, perPage: 12) {
          media(sort: [SCORE_DESC, POPULARITY_DESC], type: ANIME, status: FINISHED, isAdult: false) {
            id idMal type format status countryOfOrigin episodes nextAiringEpisode { episode } chapters averageScore popularity seasonYear siteUrl
            startDate { year }
            title { romaji english native }
            genres description(asHtml: false)
            coverImage { large extraLarge }
            bannerImage
            trailer { id site thumbnail }
            studios(isMain: true) { nodes { name } }
          }
        }
      }
    `;
    try {
      const response = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query: gql }),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) {
        return { trending: [], manga: [], ongoingFallback: [], completedFallback: [] };
      }
      const json: any = await response.json();
      const d = json?.data || {};
      return {
        trending: Array.isArray(d.trendingAnime?.media)
          ? d.trendingAnime.media.map((m: any, idx: number) => ({
              ...mapAniListMedia(m),
              sourceLabel: `Now Trending #${idx + 1}`,
            }))
          : [],
        manga: Array.isArray(d.trendingManga?.media)
          ? d.trendingManga.media.map(mapAniListMedia)
          : [],
        ongoingFallback: Array.isArray(d.releasingAnime?.media)
          ? d.releasingAnime.media.map(mapAniListMedia)
          : [],
        completedFallback: Array.isArray(d.completedAnime?.media)
          ? d.completedAnime.media.map(mapAniListMedia)
          : [],
      };
    } catch {
      return { trending: [], manga: [], ongoingFallback: [], completedFallback: [] };
    }
  }

  let homeFeedCache: {
    expiresAt: number;
    payload: {
      trending: MediaItem[];
      ongoing: MediaItem[];
      completed: MediaItem[];
      manga: MediaItem[];
      updatedAt: string;
      sources: string[];
    };
  } | null = null;

  app.get('/api/home-feed', async (req, res) => {
    const forceRefresh = req.query.refresh === '1';
    if (!forceRefresh && homeFeedCache && Date.now() < homeFeedCache.expiresAt) {
      res.json(homeFeedCache.payload);
      return;
    }

    // Fetch AniList trending/manga and raw Sanka feed cleanly without simultaneous AniList rate-limit spikes
    const aniResult = await fetchAniListHomeSections();
    const sankaResult = await fetchSankaHomeRaw();

    const ongoing =
      sankaResult && sankaResult.ongoing.length > 0
        ? sankaResult.ongoing
        : aniResult.ongoingFallback;
    const completed =
      sankaResult && sankaResult.completed.length > 0
        ? sankaResult.completed
        : aniResult.completedFallback;

    const trending =
      aniResult.trending.length > 0
        ? aniResult.trending
        : ongoing.slice(0, 5).map((item, idx) => ({
            ...item,
            sourceLabel: `Now Trending #${idx + 1}`,
          }));

    const manga =
      aniResult.manga.length > 0
        ? aniResult.manga
        : await queryMangaDex('solo').catch(() => []);

    const sources: string[] = [];
    if (sankaResult) sources.push('Sanka Vollerei / Otakudesu Live');
    if (aniResult.trending.length > 0 || aniResult.manga.length > 0) {
      sources.push('AniList Worldwide');
    } else if (manga.length > 0) {
      sources.push('MangaDex Worldwide');
    }

    const payload = {
      trending,
      ongoing,
      completed,
      manga,
      updatedAt: new Date().toISOString(),
      sources,
    };

    const isComplete = aniResult.trending.length > 0 && aniResult.manga.length > 0;
    homeFeedCache = {
      expiresAt: Date.now() + (isComplete ? 20 * 60 * 1000 : 15 * 1000),
      payload,
    };
    res.json(payload);
  });

  async function fetchMangaDexGlobalComics(): Promise<MediaItem[]> {
    try {
      const url =
        'https://api.mangadex.org/manga?originalLanguage[]=en&order[followedCount]=desc&limit=12&includes[]=cover_art&includes[]=author&contentRating[]=safe&contentRating[]=suggestive';
      const response = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/1.0' },
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) return [];
      const json: any = await response.json();
      const list = Array.isArray(json?.data) ? json.data : [];
      return list.map((raw: any, idx: number): MediaItem => {
        const attrs = raw.attributes || {};
        const titleObj = attrs.title || {};
        const title =
          titleObj.en ||
          titleObj['ja-ro'] ||
          Object.values(titleObj)[0] ||
          `Global Comic #${idx + 1}`;
        const coverRel = (raw.relationships || []).find((r: any) => r.type === 'cover_art');
        const coverFile = coverRel?.attributes?.fileName;
        const authorRel = (raw.relationships || []).find((r: any) => r.type === 'author');
        const authorName = authorRel?.attributes?.name || 'Global Comic Creator';
        const id = normalizeMediaId(`md-comic-${raw.id}`);
        const coverUrl = coverFile
          ? `https://uploads.mangadex.org/covers/${raw.id}/${coverFile}.512.jpg`
          : `/api/artwork/${id}.svg?title=${encodeURIComponent(String(title))}`;
        const genres = Array.isArray(attrs.tags)
          ? attrs.tags
              .map((t: any) => t?.attributes?.name?.en)
              .filter(Boolean)
              .slice(0, 5)
          : ['Action', 'Fantasy'];
        return {
          id,
          title: String(title),
          aliases: [],
          mediaType: 'Comic',
          origin: 'English',
          year: Number(attrs.year || 2024),
          status: attrs.status === 'completed' ? 'Completed' : 'Ongoing',
          studioOrAuthor: String(authorName),
          rating: 8.5,
          ratingCount: 410 + idx * 15,
          popularity: 820 - idx * 10,
          genres: genres.length > 0 ? genres : ['Adventure', 'Fantasy'],
          synopsis: String(attrs.description?.en || 'Global English comic series readable on soraka.tv.'),
          coverUrl,
          bannerUrl: coverUrl,
          audioLanguages: [],
          subtitleLanguages: ['English', 'Bangla'],
          resolutions: [],
          episodeCount: 0,
          chapterCount: Number(attrs.lastChapter || 36) || 36,
          sourceLabel: 'Global Comics',
        };
      });
    } catch {
      return [];
    }
  }

  async function fetchAniListMangaSections(): Promise<{
    trendingHero: MediaItem[];
    manhwa: MediaItem[];
    manga: MediaItem[];
    manhua: MediaItem[];
    comics: MediaItem[];
  }> {
    const gql = `
      query {
        trendingHero: Page(page: 1, perPage: 6) {
          media(sort: [TRENDING_DESC, POPULARITY_DESC], type: MANGA, isAdult: false) {
            id type format status countryOfOrigin episodes chapters averageScore popularity seasonYear siteUrl
            startDate { year }
            title { romaji english native }
            genres description(asHtml: false)
            coverImage { large extraLarge }
            bannerImage
          }
        }
        manhwa: Page(page: 1, perPage: 12) {
          media(sort: [TRENDING_DESC, POPULARITY_DESC], type: MANGA, countryOfOrigin: KR, isAdult: false) {
            id type format status countryOfOrigin episodes chapters averageScore popularity seasonYear siteUrl
            startDate { year }
            title { romaji english native }
            genres description(asHtml: false)
            coverImage { large extraLarge }
            bannerImage
          }
        }
        manga: Page(page: 1, perPage: 12) {
          media(sort: [TRENDING_DESC, POPULARITY_DESC], type: MANGA, countryOfOrigin: JP, isAdult: false) {
            id type format status countryOfOrigin episodes chapters averageScore popularity seasonYear siteUrl
            startDate { year }
            title { romaji english native }
            genres description(asHtml: false)
            coverImage { large extraLarge }
            bannerImage
          }
        }
        manhua: Page(page: 1, perPage: 12) {
          media(sort: [TRENDING_DESC, POPULARITY_DESC], type: MANGA, countryOfOrigin: CN, isAdult: false) {
            id type format status countryOfOrigin episodes chapters averageScore popularity seasonYear siteUrl
            startDate { year }
            title { romaji english native }
            genres description(asHtml: false)
            coverImage { large extraLarge }
            bannerImage
          }
        }
        comics: Page(page: 1, perPage: 12) {
          media(sort: [TRENDING_DESC, POPULARITY_DESC], type: MANGA, countryOfOrigin: US, isAdult: false) {
            id type format status countryOfOrigin episodes chapters averageScore popularity seasonYear siteUrl
            startDate { year }
            title { romaji english native }
            genres description(asHtml: false)
            coverImage { large extraLarge }
            bannerImage
          }
        }
      }
    `;
    try {
      const response = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query: gql }),
        signal: AbortSignal.timeout(7000),
      });
      if (!response.ok) return { trendingHero: [], manhwa: [], manga: [], manhua: [], comics: [] };
      const json: any = await response.json();
      const d = json?.data || {};
      return {
        trendingHero: Array.isArray(d.trendingHero?.media)
          ? d.trendingHero.media.map((m: any, idx: number) => ({
              ...mapAniListMedia(m),
              sourceLabel: `Trending Comic #${idx + 1}`,
            }))
          : [],
        manhwa: Array.isArray(d.manhwa?.media) ? d.manhwa.media.map(mapAniListMedia) : [],
        manga: Array.isArray(d.manga?.media) ? d.manga.media.map(mapAniListMedia) : [],
        manhua: Array.isArray(d.manhua?.media) ? d.manhua.media.map(mapAniListMedia) : [],
        comics: Array.isArray(d.comics?.media)
          ? d.comics.media.map((m: any) => ({
              ...mapAniListMedia(m),
              mediaType: 'Comic' as MediaType,
              origin: 'English' as MediaOrigin,
              sourceLabel: 'Global Comics',
            }))
          : [],
      };
    } catch {
      return { trendingHero: [], manhwa: [], manga: [], manhua: [], comics: [] };
    }
  }

  async function fetchKomikuHomeSections(): Promise<{
    trending: MediaItem[];
    latestReleases: MediaItem[];
  }> {
    try {
      const [trRes, tbRes, pkRes] = await Promise.allSettled([
        fetch(`${SANKA_API_BASE}/comic/trending`, { signal: AbortSignal.timeout(5000) }),
        fetch(`${SANKA_API_BASE}/comic/terbaru`, { signal: AbortSignal.timeout(5000) }),
        fetch(`${SANKA_API_BASE}/comic/pustaka?page=1`, { signal: AbortSignal.timeout(5000) }),
      ]);

      let trending: MediaItem[] = [];
      let latestReleases: MediaItem[] = [];

      if (trRes.status === 'fulfilled' && trRes.value.ok) {
        const tj: any = await trRes.value.json();
        const rawTr: KomikuTrendingEntry[] = Array.isArray(tj?.trending) ? tj.trending : [];
        trending = rawTr.slice(0, 12).map((e, idx) => mapKomikuTrendingItem(e, idx));
      }

      if (tbRes.status === 'fulfilled' && tbRes.value.ok) {
        const tbj: any = await tbRes.value.json();
        const rawTb: KomikuTerbaruEntry[] = Array.isArray(tbj?.comics) ? tbj.comics : [];
        latestReleases = rawTb.slice(0, 14).map((e, idx) => mapKomikuTerbaruItem(e, idx));
      }

      if (pkRes.status === 'fulfilled' && pkRes.value.ok) {
        const pkj: any = await pkRes.value.json();
        const rawPk: KomikuPustakaEntry[] = Array.isArray(pkj?.results) ? pkj.results : [];
        const pustakaItems = rawPk.slice(0, 12).map((e, idx) => mapKomikuPustakaItem(e, idx));
        const seenIds = new Set(latestReleases.map((i) => i.id));
        for (const p of pustakaItems) {
          if (!seenIds.has(p.id)) {
            latestReleases.push(p);
            seenIds.add(p.id);
          }
        }
      }

      if (latestReleases.length > 0) {
        latestReleases = await enrichItemsWithAniList(latestReleases.slice(0, 16), 'MANGA');
      }
      if (trending.length > 0) {
        trending = await enrichItemsWithAniList(trending.slice(0, 10), 'MANGA');
      }

      return { trending, latestReleases };
    } catch {
      return { trending: [], latestReleases: [] };
    }
  }

  let mangaFeedCache: {
    expiresAt: number;
    payload: {
      trending: MediaItem[];
      latestReleases: MediaItem[];
      manhwa: MediaItem[];
      manga: MediaItem[];
      manhua: MediaItem[];
      comics: MediaItem[];
      updatedAt: string;
      sources: string[];
    };
  } | null = null;

  app.get('/api/manga-feed', async (req, res) => {
    const forceRefresh = req.query.refresh === '1';
    if (!forceRefresh && mangaFeedCache && Date.now() < mangaFeedCache.expiresAt) {
      res.json(mangaFeedCache.payload);
      return;
    }

    const [aniSections, komikuSections, mdComics] = await Promise.all([
      fetchAniListMangaSections(),
      fetchKomikuHomeSections(),
      fetchMangaDexGlobalComics(),
    ]);

    const trending =
      aniSections.trendingHero.length > 0
        ? aniSections.trendingHero
        : komikuSections.trending.slice(0, 6);

    const latestReleases =
      komikuSections.latestReleases.length > 0
        ? komikuSections.latestReleases
        : aniSections.trendingHero;

    const manhwa =
      aniSections.manhwa.length > 0
        ? aniSections.manhwa
        : latestReleases.filter((m) => m.mediaType === 'Manhwa');

    const manga =
      aniSections.manga.length > 0
        ? aniSections.manga
        : komikuSections.trending.filter((m) => m.mediaType === 'Manga');

    const manhua =
      aniSections.manhua.length > 0
        ? aniSections.manhua
        : latestReleases.filter((m) => m.mediaType === 'Manhua');

    const comicMap = new Map<string, MediaItem>();
    for (const c of [...mdComics, ...aniSections.comics]) {
      const k = c.title.toLowerCase();
      if (!comicMap.has(k)) comicMap.set(k, c);
    }
    const comics = Array.from(comicMap.values()).slice(0, 16);

    const sources: string[] = [];
    if (komikuSections.latestReleases.length > 0 || komikuSections.trending.length > 0) {
      sources.push('Komiku Live Chapters');
    }
    if (aniSections.trendingHero.length > 0) {
      sources.push('AniList Manga Index');
    }
    if (comics.length > 0) {
      sources.push('Global Comics Index');
    }

    const payload = {
      trending,
      latestReleases,
      manhwa,
      manga,
      manhua,
      comics,
      updatedAt: new Date().toISOString(),
      sources,
    };

    const isComplete = trending.length > 0 && latestReleases.length > 0;
    mangaFeedCache = {
      expiresAt: Date.now() + (isComplete ? 15 * 60 * 1000 : 15 * 1000),
      payload,
    };
    res.json(payload);
  });

  let scheduleCache: {
    expiresAt: number;
    entries: Array<{
      id: string;
      mediaItem: MediaItem;
      episodeNumber: number;
      airingAtMs: number;
      dayKey: 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat';
    }>;
  } | null = null;

  app.get('/api/schedule', async (req, res) => {
    const forceRefresh = req.query.refresh === '1';
    if (!forceRefresh && scheduleCache && Date.now() < scheduleCache.expiresAt) {
      res.json({ entries: scheduleCache.entries });
      return;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const startSec = nowSec - 12 * 3600;
    const endSec = nowSec + 7 * 86400;
    const dayNames: Array<'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat'> = [
      'Sun',
      'Mon',
      'Tue',
      'Wed',
      'Thu',
      'Fri',
      'Sat',
    ];

    const gql = `
      query ($start: Int, $end: Int) {
        Page(page: 1, perPage: 42) {
          airingSchedules(airingAt_greater: $start, airingAt_lesser: $end, sort: TIME) {
            id
            airingAt
            episode
            media {
              id type format status countryOfOrigin episodes chapters averageScore popularity seasonYear siteUrl isAdult
              startDate { year }
              title { romaji english native }
              genres
              description(asHtml: false)
              coverImage { large extraLarge }
              bannerImage
              trailer { id site }
              studios(isMain: true) { nodes { name } }
            }
          }
        }
      }
    `;

    try {
      const response = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query: gql, variables: { start: startSec, end: endSec } }),
        signal: AbortSignal.timeout(6500),
      });
      if (!response.ok) {
        res.json({ entries: scheduleCache?.entries || [] });
        return;
      }
      const json: any = await response.json();
      const rawList = Array.isArray(json?.data?.Page?.airingSchedules)
        ? json.data.Page.airingSchedules
        : [];

      const seenMedia = new Set<string>();
      const entries = rawList
        .filter((s: any) => s?.media && !s.media.isAdult)
        .map((s: any) => {
          const mediaItem = mapAniListMedia(s.media);
          const airingAtMs = Number(s.airingAt || 0) * 1000;
          return {
            id: `sched-${s.id}`,
            mediaItem,
            episodeNumber: Number(s.episode || 1),
            airingAtMs,
            dayKey: dayNames[new Date(airingAtMs).getDay()] || 'Mon',
          };
        })
        .filter((entry: any) => {
          const key = `${entry.mediaItem.id}-${entry.episodeNumber}`;
          if (seenMedia.has(key)) return false;
          seenMedia.add(key);
          return true;
        });

      scheduleCache = {
        expiresAt: Date.now() + 15 * 60 * 1000,
        entries,
      };
      res.json({ entries });
    } catch {
      res.json({ entries: scheduleCache?.entries || [] });
    }
  });

  let newsPulseCache: {
    expiresAt: number;
    payload: {
      updatedAtMs: number;
      articles: AnimeNewsArticle[];
      upcomingHighlights: MediaItem[];
    };
  } | null = null;

  app.get('/api/news-pulse', async (req, res) => {
    const forceRefresh = req.query.refresh === '1';
    if (!forceRefresh && newsPulseCache && Date.now() < newsPulseCache.expiresAt) {
      res.json(newsPulseCache.payload);
      return;
    }

    try {
      const upcomingGql = `
        query {
          upcoming: Page(page: 1, perPage: 10) {
            media(sort: [POPULARITY_DESC], status: NOT_YET_RELEASED, type: ANIME, isAdult: false) {
              id idMal type format status countryOfOrigin episodes chapters averageScore popularity seasonYear siteUrl
              startDate { year }
              title { romaji english native }
              genres description(asHtml: false)
              coverImage { large extraLarge }
              bannerImage
              studios(isMain: true) { nodes { name } }
            }
          }
          trending: Page(page: 1, perPage: 8) {
            media(sort: [TRENDING_DESC], type: ANIME, isAdult: false) {
              id idMal type format status countryOfOrigin episodes chapters averageScore popularity seasonYear siteUrl
              startDate { year }
              title { romaji english native }
              genres description(asHtml: false)
              coverImage { large extraLarge }
              bannerImage
              studios(isMain: true) { nodes { name } }
            }
          }
        }
      `;

      let upcomingHighlights: MediaItem[] = [];
      let trendingPool: MediaItem[] = [];

      try {
        const aniRes = await fetch('https://graphql.anilist.co', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ query: upcomingGql }),
          signal: AbortSignal.timeout(6500),
        });
        if (aniRes.ok) {
          const json: any = await aniRes.json();
          const upRaw = Array.isArray(json?.data?.upcoming?.media) ? json.data.upcoming.media : [];
          const trRaw = Array.isArray(json?.data?.trending?.media) ? json.data.trending.media : [];
          upcomingHighlights = upRaw.map(mapAniListMedia);
          trendingPool = trRaw.map(mapAniListMedia);
        }
      } catch {
        // graceful fallback
      }

      if (trendingPool.length === 0) {
        trendingPool = WORLDWIDE_CATALOG.slice(0, 8);
      }
      if (upcomingHighlights.length === 0) {
        upcomingHighlights = WORLDWIDE_CATALOG.filter((m) => m.status === 'Upcoming').slice(0, 6);
      }

      const articles = buildAutomatedAnimeIntelligence(trendingPool);

      newsPulseCache = {
        expiresAt: Date.now() + 5 * 60 * 1000, // 5-minute automated update interval
        payload: {
          updatedAtMs: Date.now(),
          articles,
          upcomingHighlights,
        },
      };

      res.json(newsPulseCache.payload);
    } catch {
      res.json(
        newsPulseCache?.payload || {
          updatedAtMs: Date.now(),
          articles: buildAutomatedAnimeIntelligence([]),
          upcomingHighlights: [],
        }
      );
    }
  });

  // Background 5-minute scheduled auto-refresh for anime news & intel
  setInterval(async () => {
    try {
      const res = await fetch('http://localhost:3000/api/news-pulse?refresh=1').catch(() => null);
      if (res && res.ok) {
        // successfully updated background news cache
      }
    } catch {
      // keep resilient
    }
  }, 5 * 60 * 1000);

  app.get('/api/sanka/home', async (_req, res) => {
    const sanka = await fetchSankaHomeRaw();
    if (!sanka) {
      res.status(502).json({ ok: false, error: 'Upstream Sanka home feed unavailable' });
      return;
    }
    res.json({ ok: true, data: sanka });
  });

  const resolvedAnimeCache = new Map<string, { expiresAt: number; item: MediaItem }>();

  app.get('/api/sanka/anime/:animeId', async (req, res) => {
    const animeId = String(req.params.animeId || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '');
    const providerParam = String(req.query.provider || '').toLowerCase();
    const provider: SankaProvider =
      providerParam === 'samehadaku' ||
      providerParam === 'donghua' ||
      providerParam === 'animestream' ||
      providerParam === 'otakudesu'
        ? (providerParam as SankaProvider)
        : getProviderFromId(String(req.query.id || animeId));

    if (!animeId) {
      res.status(400).json({ error: 'Invalid animeId' });
      return;
    }
    const item = await fetchSankaDetailByProvider(provider, animeId);
    if (!item) {
      res.status(404).json({ error: 'Anime not found on streaming provider' });
      return;
    }
    res.json({ item });
  });

  app.get('/api/resolve-anime', async (req, res) => {
    const title = String(req.query.title || '').trim();
    const nativeTitle = String(req.query.nativeTitle || '').trim();
    const aliasesParam = String(req.query.aliases || '').trim();
    const mediaType = String(req.query.mediaType || 'Anime');
    if (!title) {
      res.status(400).json({ error: 'Missing title' });
      return;
    }

    const cacheKey = `${mediaType}:${title.toLowerCase()}`;
    const cached = resolvedAnimeCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      res.json({ item: cached.item });
      return;
    }

    const searchQueries = Array.from(
      new Set(
        [
          cleanSankaTitle(title),
          ...aliasesParam
            .split('|')
            .map((a) => a.trim())
            .filter((a) => a.length >= 2)
            .map((a) => cleanSankaTitle(a))
            .filter((a) => a.length >= 2 && a !== 'Untitled Anime'),
        ].filter((q) => q.length >= 2 && q !== 'Untitled Anime')
      )
    ).slice(0, 3);

    // If only 1 query and it might be an English title, look up AniList + Kitsu Romaji aliases in parallel
    if (searchQueries.length === 1) {
      try {
        const aniLookupQuery = cleanSankaTitle(title);
        const [aniRes, kitsuRes] = await Promise.allSettled([
          queryAniList(aniLookupQuery, true),
          queryKitsu(aniLookupQuery),
        ]);
        let aniMatches = aniRes.status === 'fulfilled' ? aniRes.value : [];
        if (aniMatches.length === 0) {
          aniMatches = await queryAniList(aniLookupQuery, false).catch(() => []);
        }
        const kitsuMatches = kitsuRes.status === 'fulfilled' ? kitsuRes.value : [];
        const asksMini = /\b(mini|chibi|ona|special)\b/i.test(aniLookupQuery);
        const filteredAni = aniMatches
          .filter((am) => asksMini || !/\b(mini anime|chibi|specials?)\b/i.test(am.title))
          .sort(
            (a, b) =>
              Math.max(
                scoreTitleMatch(aniLookupQuery, b.title),
                ...(b.aliases || []).map((al) => scoreTitleMatch(aniLookupQuery, String(al)))
              ) -
              Math.max(
                scoreTitleMatch(aniLookupQuery, a.title),
                ...(a.aliases || []).map((al) => scoreTitleMatch(aniLookupQuery, String(al)))
              )
          );
        for (const match of [...filteredAni.slice(0, 3), ...kitsuMatches.slice(0, 1)]) {
          const cleanMatchTitle = match.title ? cleanSankaTitle(match.title) : '';
          if (cleanMatchTitle && cleanMatchTitle !== 'Untitled Anime' && !searchQueries.includes(cleanMatchTitle)) {
            searchQueries.push(cleanMatchTitle);
          }
          for (const al of match.aliases || []) {
            const cleanAl = al ? cleanSankaTitle(String(al)) : '';
            if (cleanAl.length >= 2 && cleanAl !== 'Untitled Anime' && !searchQueries.includes(cleanAl)) {
              searchQueries.push(cleanAl);
            }
          }
        }
      } catch {
        // Proceed with original title
      }
    }

    const activeQueries = searchQueries.slice(0, 3);
    const candidateTasks = activeQueries.flatMap((q) =>
      mediaType === 'Donghua'
        ? [fetchDonghuaSearch(q), fetchSamehadakuSearch(q)]
        : [fetchSamehadakuSearch(q), fetchSankaSearch(q), fetchDonghuaSearch(q)]
    );
    const [results, archiveItems] = await Promise.all([
      Promise.allSettled(candidateTasks),
      mediaType === 'Donghua' ? Promise.resolve([] as MediaItem[]) : fetchAnimeStreamByTitles(activeQueries),
    ]);
    const dedupMap = new Map<string, MediaItem>();
    for (const r of results) {
      if (r.status === 'fulfilled') {
        for (const item of r.value) {
          dedupMap.set(`${item.sankaProvider || 'x'}:${item.sankaAnimeId || item.id}`, item);
        }
      }
    }
    for (const item of archiveItems) {
      dedupMap.set(`${item.sankaProvider || 'animestream'}:${item.sankaAnimeId || item.id}`, item);
    }
    const allCandidates: MediaItem[] = Array.from(dedupMap.values());

    if (allCandidates.length === 0) {
      res.status(404).json({ error: 'No streaming episodes found for this title' });
      return;
    }

    // Score candidates strictly against all known title variants so sequels never regress to prequels
    const titleVariants = [cleanSankaTitle(title), nativeTitle, ...searchQueries].filter(Boolean);
    const ranked = allCandidates
      .map((cand) => {
        const bestScore = Math.max(
          ...titleVariants.map((v) => scoreTitleMatch(v, cand.title))
        );
        const epCoverageBonus =
          cand.episodes && cand.episodes.some((e) => e.number === 1 && e.sankaEpisodeId) ? 8 : 0;
        const providerBonus =
          cand.sankaProvider === 'samehadaku'
            ? 6
            : cand.sankaProvider === 'otakudesu'
              ? 5
              : cand.sankaProvider === 'animestream'
                ? 4
                : 2;
        return { cand, bestScore, score: bestScore + providerBonus + epCoverageBonus };
      })
      .filter((entry) => entry.bestScore >= 55)
      .sort((a, b) => b.score - a.score);

    let resolved: MediaItem | null = null;
    for (const { cand } of ranked.slice(0, 6)) {
      if (cand.episodes && cand.episodes.length > 0 && cand.episodes[0].sankaEpisodeId) {
        resolved = cand;
        break;
      }
      if (cand.sankaAnimeId && cand.sankaProvider) {
        const detail = await fetchSankaDetailByProvider(cand.sankaProvider, cand.sankaAnimeId);
        if (detail && detail.episodes && detail.episodes.length > 0) {
          resolved = detail;
          break;
        }
      }
    }

    if (!resolved) {
      res.status(404).json({ error: 'Unable to load serial episodes for this title' });
      return;
    }

    // Merge AnimeStream full Ep 1..N IDs into resolved if Samehadaku/Otakudesu missed early episodes
    const matchingArchive = archiveItems.find((a) => scoreTitleMatch(title, a.title) >= 60);
    const jikanMeta = await fetchJikanMetaForAnime(resolved.title, resolved.malId);
    const mergedRaw = matchingArchive?.episodes?.length
      ? mergeMissingEpisodesFromBackup(
          buildFullEpisodeSequence(
            resolved,
            resolved.episodes || [],
            jikanMeta.episodesMap,
            Math.max(
              resolved.episodeCount || 0,
              jikanMeta.totalEpisodes || 0,
              matchingArchive.episodeCount || 0,
              resolved.episodes && resolved.episodes.length > 0
                ? resolved.episodes[resolved.episodes.length - 1].number
                : 0
            )
          ),
          matchingArchive.episodes
        )
      : buildFullEpisodeSequence(
          resolved,
          resolved.episodes || [],
          jikanMeta.episodesMap,
          Math.max(
            resolved.episodeCount || 0,
            jikanMeta.totalEpisodes || 0,
            resolved.episodes && resolved.episodes.length > 0
              ? resolved.episodes[resolved.episodes.length - 1].number
              : 0
          )
        );
    const enrichedResolved: MediaItem = {
      ...resolved,
      malId: jikanMeta.malId || resolved.malId,
      episodeCount: mergedRaw.length || resolved.episodeCount,
      episodes: mergedRaw,
    };

    if (resolvedAnimeCache.size > 300) resolvedAnimeCache.clear();
    resolvedAnimeCache.set(cacheKey, {
      expiresAt: Date.now() + 30 * 60 * 1000,
      item: enrichedResolved,
    });
    res.json({ item: enrichedResolved });
  });

  const CURATED_ANIME_THEMES: Record<string, { openings: string[]; endings: string[] }> = {
    'solo leveling': {
      openings: ['"LEveL" by SawanoHiroyuki[nZk]:TOMORROW X TOGETHER', '"ReawakeR" by LiSA feat. Felix of Stray Kids'],
      endings: ['"request" by krage', '"UN-APEX" by TK from Ling tosite sigure'],
    },
    'attack on titan': {
      openings: [
        '"Guren no Yumiya" by Linked Horizon',
        '"Shinzou wo Sasageyo!" by Linked Horizon',
        '"My War (Boku no Sensou)" by Shinsei Kamattechan',
        '"The Rumbling" by SiM',
      ],
      endings: [
        '"Utsukushiki Zankoku na Sekai" by Yoko Hikasa',
        '"Akuma no Ko" by Ai Higuchi',
        '"Under the Tree" by SiM',
      ],
    },
    'jujutsu kaisen': {
      openings: [
        '"Kaikai Kitan" by Eve',
        '"VIVID VICE" by Who-ya Extended',
        '"Ao no Sumika (Where Our Blue Is)" by Tatsuya Kitani',
        '"SPECIALZ" by King Gnu',
      ],
      endings: ['"LOST IN PARADISE" by ALI feat. AKLO', '"Akari" by Soushi Sakiyama', '"more than words" by Hitsujibungaku'],
    },
    'demon slayer': {
      openings: [
        '"Gurenge" by LiSA',
        '"Akeboshi" by LiSA',
        '"Zankyosanka" by Aimer',
        '"Kizuna no Kiseki" by MAN WITH A MISSION × milet',
      ],
      endings: ['"from the edge" by FictionJunction feat. LiSA', '"Kamado Tanjiro no Uta" by Go Shiina', '"Asa ga Kuru" by Aimer'],
    },
    'one piece': {
      openings: ['"We Are!" by Hiroshi Kitadani', '"Bon Voyage!" by Bon-Bon Blanco', '"Hope" by Namie Amuro', '"UUUUUS!" by Hiroshi Kitadani'],
      endings: ['"memories" by Maki Otsuki', '"RUN! RUN! RUN!" by Maki Otsuki', '"Raise" by Chili Beans.'],
    },
    'naruto shippuden': {
      openings: ['"Hero\'s Come Back!!" by nobodyknows+', '"Blue Bird" by Ikimonogakari', '"Sign" by FLOW', '"Silhouette" by KANA-BOON'],
      endings: ['"Nagareboshi ~Shooting Star~" by HOME MADE Kazoku', '"For You" by AZU', '"Black Night Town" by Akihisa Kondou'],
    },
    'naruto': {
      openings: ['"R★O★C★K★S" by Hound Dog', '"Haruka Kanata" by ASIAN KUNG-FU GENERATION', '"GO!!!" by FLOW', '"Seishun Kyousoukyoku" by Sambomaster'],
      endings: ['"Wind" by Akeboshi', '"Harmonia" by RYTHEM', '"Bacchikoi!!!" by DEV PARADE'],
    },
    'bleach': {
      openings: ['"Asterisk" by ORANGE RANGE', '"D-tecnoLife" by UVERworld', '"Ranbu no Melody" by SID', '"Scar" by Tatsuya Kitani'],
      endings: ['"Life is Like a Boat" by Rie fu', '"Houkiboshi" by Younha', '"Saihate" by SennaRin'],
    },
    'chainsaw man': {
      openings: ['"KICK BACK" by Kenshi Yonezu'],
      endings: ['"CHAINSAW BLOOD" by Vaundy', '"Hawatari Nioku Centi" by Maximum the Hormone', '"Fight Song" by Eve'],
    },
    'frieren': {
      openings: ['"Yuusha" by YOASOBI', '"Haru" by Yorushika'],
      endings: ['"Anytime Anywhere" by milet'],
    },
    'kaiju no. 8': {
      openings: ['"Abyss" by YUNGBLUD'],
      endings: ['"Nobody" by OneRepublic'],
    },
    'dragon ball': {
      openings: ['"Makafushigi Adventure!" by Hiroki Takahashi', '"Cha-La Head-Cha-La" by Hironobu Kageyama', '"Dragon Soul" by Takayoshi Tanimoto', '"Limit Break x Survivor" by Kiyoshi Hikawa'],
      endings: ['"Romantikku Ageru Yo" by Ushio Hashimoto', '"Detekoi Tobikiri Zenkai Pawā!" by MANNA', '"Chao Han Music" by Hatake & Rochelle'],
    },
    'hunter x hunter': {
      openings: ['"departure!" by Masatoshi Ono'],
      endings: ['"Kaze no Uta" by Minako Honda', '"Hunting for your Dream" by GALNERYUS', '"Hyde" by Reol'],
    },
    'death note': {
      openings: ['"the WORLD" by Nightmare', '"What\'s up, people?!" by Maximum the Hormone'],
      endings: ['"Alumina" by Nightmare', '"Zetsubou Billy" by Maximum the Hormone'],
    },
    'tokyo ghoul': {
      openings: ['"Unravel" by TK from Ling tosite sigure', '"Munou" by Österreich'],
      endings: ['"Seijatachi" by People In The Box', '"Kisetsu wa Tsugitsugi Shindeiku" by amazarashi'],
    },
    'my hero academia': {
      openings: ['"The Day" by Porno Graffitti', '"Peace Sign" by Kenshi Yonezu', '"Odd Future" by UVERworld', '"Starmarker" by KANA-BOON', '"Hitamuki" by SUPER BEAVER'],
      endings: ['"Heroes" by Brian the Sun', '"Datte Atashi no Hero." by LiSA', '"Long Hope Philophilia" by Masaki Suda', '"Shout Baby" by Ryokuoushoku Shakai'],
    },
    'fullmetal alchemist': {
      openings: ['"Melissa" by Porno Graffitti', '"Ready Steady Go" by L\'Arc-en-Ciel', '"Again" by YUI', '"Hologram" by NICO Touches the Walls', '"Period" by CHEMISTRY'],
      endings: ['"Kesenai Tsumi" by Nana Kitade', '"Doors with no name" by Stance Punks', '"Uso" by SID', '"Let it out" by Miho Fukuhara'],
    },
    'spy x family': {
      openings: ['"Mixed Nuts" by Official HIGE DANdism', '"SOUVENIR" by BUMP OF CHICKEN', '"Kura Kura" by Ado'],
      endings: ['"Kigeki" by Gen Hoshino', '"Shiki-sai" by yoshida yonezu', '"Todome no Ichige" by Vaundy feat. Cory Wong'],
    },
    'blue lock': {
      openings: ['"Judgement" by ASH DA HERO', '"Chaos ga Kiwamaru" by Unison Square Garden'],
      endings: ['"WINNER" by Shugo Nakamura', '"Nasu" by Anytime'],
    },
    'vinland saga': {
      openings: ['"Mukan no Kachusha" by Survive Said the Prophet', '"Dark Crow" by Man with a Mission', '"River" by Anonymouz', '"Paradox" by Survive Said the Prophet'],
      endings: ['"Torches" by Aimer', '"Drown" by milet', '"Without Love" by LMYK'],
    },
    'mashle': {
      openings: ['"Bling-Bang-Bang-Born" by Creepy Nuts', '"Bling-Bang-Bang-Born (Season 2)" by Creepy Nuts'],
      endings: ['"Shukumei" by Philosophy no Dance', '"Tokyo\'s Way!" by Shiritsu Ebisu Chuugaku'],
    },
    'oshi no ko': {
      openings: ['"Idol" by YOASOBI', '"FATAL" by GEMN'],
      endings: ['"Mephisto" by QUEEN BEE', '"Burning" by Hitsujibungaku'],
    },
    'black clover': {
      openings: ['"Haruka Mirai" by Kankaku Piero', '"PAiNT it BLACK" by BiSH', '"Black Rover" by Vickeblanka', '"Guess Who Is Back" by Koda Kumi', '"Rightfully" by Mili'],
      endings: ['"Aoi Honoo" by Itakare', '"POSES" by SWANKY DANK', '"Black to the Dreamlight" by EMPiRE'],
    },
    'dr. stone': {
      openings: ['"Good Morning World!" by Burnout Syndromes', '"Sangenshoku" by Pelican Fanclub', '"Houkiboshi" by Huwie Ishizaki'],
      endings: ['"Life" by Rude-α', '"Yume No Youna" by Saeki YouthK', '"Where Do We Go?" by Ali'],
    },
    'tokyo revengers': {
      openings: ['"Cry Baby" by Official HIGE DANdism', '"White Noise" by Official HIGE DANdism', '"New World" by Hey! Say! JUMP'],
      endings: ['"Koko de Iki wo Shite" by eill', '"Tokyo Wonder." by Nakimushi', '"Say My Name" by EZ_DO_DANCE'],
    },
    'steins;gate': {
      openings: ['"Hacking to the Gate" by Kanako Itou'],
      endings: ['"Toki no Fukurou" by Yui Sakakibara', '"Anata no Eranda Kono Toki o" by Kanako Itou'],
    },
    'haikyuu': {
      openings: ['"Imagination" by SPYAIR', '"Ah Yeah!!" by Sukima Switch', '"Fly High!!" by Burnout Syndromes', '"Hikari Are" by Burnout Syndromes', '"Phoenix" by Burnout Syndromes'],
      endings: ['"Tenchi Gaeshi" by NICO Touches the Walls', '"LEO" by Tacica', '"Climber" by Galileo Galilei', '"Rally" by BURNOUT SYNDROMES'],
    },
    'one-punch man': {
      openings: ['"THE HERO !! ~Ikareru Kobushi ni Honoo o Tsukero~" by JAM Project', '"Seijaku no Apostle" by JAM Project'],
      endings: ['"Hoshi Yori Saki ni Mitsukete Ageru" by Hiroko Moriguchi', '"Uncrowned Greatest Hero" by JAM Project'],
    },
    'sword art online': {
      openings: ['"crossing field" by LiSA', '"INNOCENCE" by Eir Aru', '"IGNITE" by Eir Aru', '"Adamas" by LiSA', '"Anima" by ReoNa'],
      endings: ['"Yume Sekai" by Haruka Tomatsu', '"Overfly" by Luna Haruna', '"Shirushi" by LiSA', '"unlasting" by LiSA'],
    },
  };

  function lookupCuratedThemes(title: string): { openings: string[]; endings: string[] } | null {
    const entries = Object.entries(CURATED_ANIME_THEMES)
      .map(([key, val]) => ({ key, val, score: scoreTitleMatch(title, key) }))
      .filter((e) => e.score >= 55)
      .sort((a, b) => b.score - a.score || b.key.length - a.key.length);
    return entries[0]?.val || null;
  }

  app.get('/api/anime/music', async (req, res) => {
    const title = cleanSankaTitle(String(req.query.title || '').trim());
    let malId = Number(req.query.malId) || 0;
    const cacheKey = `${malId}:${title.toLowerCase()}`;
    const cached = jikanThemesCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      res.json({ openings: cached.openings, endings: cached.endings });
      return;
    }

    let openings: string[] = [];
    let endings: string[] = [];

    try {
      if (!malId && title) {
        const sRes = await fetch(
          `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(title)}&limit=5&sfw=true`,
          { signal: AbortSignal.timeout(2500) }
        );
        if (sRes.ok) {
          const sj: any = await sRes.json();
          const list: any[] = Array.isArray(sj?.data) ? sj.data : [];
          const best = list
            .map((h) => ({
              id: Number(h?.mal_id || 0),
              score: Math.max(
                scoreTitleMatch(title, String(h?.title_english || '')),
                scoreTitleMatch(title, String(h?.title || ''))
              ),
            }))
            .filter((x) => x.id > 0 && x.score >= 55)
            .sort((a, b) => b.score - a.score)[0];
          malId = best?.id || 0;
        }
      }
      if (malId) {
        const tRes = await fetch(`https://api.jikan.moe/v4/anime/${malId}/themes`, {
          signal: AbortSignal.timeout(2500),
        });
        if (tRes.ok) {
          const tj: any = await tRes.json();
          openings = Array.isArray(tj?.data?.openings) ? tj.data.openings : [];
          endings = Array.isArray(tj?.data?.endings) ? tj.data.endings : [];
        }
      }
    } catch {
      // Fallback below
    }

    if (openings.length === 0 && endings.length === 0 && title) {
      const curated = lookupCuratedThemes(title);
      if (curated) {
        openings = curated.openings;
        endings = curated.endings;
      } else {
        try {
          const itRes = await fetch(
            `https://itunes.apple.com/search?term=${encodeURIComponent(`${title} anime theme`)}&entity=song&limit=6`,
            { signal: AbortSignal.timeout(2500) }
          );
          if (itRes.ok) {
            const itj: any = await itRes.json();
            const tracks = Array.isArray(itj?.results) ? itj.results : [];
            const formatted = tracks
              .map((t: any) => (t?.trackName && t?.artistName ? `"${t.trackName}" by ${t.artistName}` : ''))
              .filter(Boolean);
            openings = formatted.slice(0, 3);
            endings = formatted.slice(3, 6);
          }
        } catch {
          // Return whatever is available
        }
      }
    }

    if (jikanThemesCache.size > 300) jikanThemesCache.clear();
    jikanThemesCache.set(cacheKey, {
      expiresAt: Date.now() + 60 * 60 * 1000,
      openings,
      endings,
    });
    res.json({ openings, endings });
  });

  function normalizeStreamUrl(rawUrl: string): string {
    return String(rawUrl || '')
      .trim()
      .replace(/&#0*38;|&amp;/gi, '&');
  }

  async function resolveSankaServerUrl(
    serverId: string,
    provider: SankaProvider = 'otakudesu'
  ): Promise<string> {
    try {
      const basePath =
        provider === 'samehadaku' ? `${SANKA_API_BASE}/anime/samehadaku/server` : `${SANKA_API_BASE}/anime/server`;
      const response = await fetch(`${basePath}/${encodeURIComponent(serverId)}`, {
        headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/1.0' },
        signal: AbortSignal.timeout(4500),
      });
      if (!response.ok) return '';
      const json: any = await response.json();
      return normalizeStreamUrl(String(json?.data?.url || ''));
    } catch {
      return '';
    }
  }

  async function isMegaFileAvailable(url: string): Promise<boolean> {
    const match = url.match(/mega\.nz\/(?:embed|file)\/([a-zA-Z0-9_-]+)/i);
    if (!match) return true;
    const handle = match[1];
    try {
      const res = await fetch('https://g.api.mega.co.nz/cs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify([{ a: 'g', p: handle }]),
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) return false;
      const arr: any = await res.json();
      const first = Array.isArray(arr) ? arr[0] : null;
      return Boolean(first && typeof first === 'object' && typeof first.s === 'number' && first.s > 0);
    } catch {
      return false;
    }
  }

  function buildProxiedVideoUrl(directUrl: string, refererUrl?: string): string {
    const params = new URLSearchParams({ url: directUrl });
    if (refererUrl) params.set('ref', refererUrl);
    return `/api/video-proxy?${params.toString()}`;
  }

  async function isUrlPlayable(rawUrl: string): Promise<{ ok: boolean; kind: 'video' | 'iframe' | 'blocked'; url: string }> {
    const url = normalizeStreamUrl(rawUrl);
    if (!url) return { ok: false, kind: 'blocked', url };

    // Upgrade pixeldrain view links directly to downloadable MP4 stream endpoint
    const pixelMatch = url.match(/^https?:\/\/pixeldrain\.com\/(?:u|file)\/([a-zA-Z0-9_-]+)/i);
    if (pixelMatch?.[1]) {
      const apiFile = `https://pixeldrain.com/api/file/${pixelMatch[1]}`;
      return { ok: true, kind: 'video', url: buildProxiedVideoUrl(apiFile, url) };
    }

    const initialKind = classifyStreamUrl(url);
    if (initialKind === 'video') {
      const commonHeaders: Record<string, string> = {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
      };
      if (/xtwap\.top|gdplayer\.to|wibufile|anime-indo|filedon|r2\.dev/i.test(url)) {
        commonHeaders.Referer = 'https://anime-indo.lol/';
      }
      try {
        const res = await fetch(url, {
          method: 'HEAD',
          headers: commonHeaders,
          signal: AbortSignal.timeout(3000),
        });
        res.body?.cancel().catch(() => {});
        if (res.status < 400) {
          return { ok: true, kind: 'video', url: buildProxiedVideoUrl(url) };
        }
      } catch {
        // Fallback to ranged GET check below (many CDNs reject HEAD with 403/405)
      }
      try {
        const getRes = await fetch(url, {
          method: 'GET',
          headers: { ...commonHeaders, Range: 'bytes=0-64' },
          signal: AbortSignal.timeout(3500),
        });
        getRes.body?.cancel().catch(() => {});
        if (getRes.status < 400) {
          return { ok: true, kind: 'video', url: buildProxiedVideoUrl(url) };
        }
      } catch {
        // Blocked
      }
      return { ok: false, kind: 'blocked', url };
    }

    if (/mega\.nz\//i.test(url)) {
      const alive = await isMegaFileAvailable(url);
      if (!alive) return { ok: false, kind: 'blocked', url };
      return { ok: true, kind: 'iframe', url };
    }

    // Even if host is typically iframe-blocked (e.g. blogger, wibufile, etc.), inspect HTML to see if a direct MP4/HLS stream can be extracted!
    try {
      const fetchHeaders: Record<string, string> = {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
      };
      if (/xtwap\.top|gdplayer\.to|wibufile|anime-indo/i.test(url)) {
        fetchHeaders.Referer = 'https://anime-indo.lol/';
      }
      const res = await fetch(url, {
        method: 'GET',
        headers: fetchHeaders,
        signal: AbortSignal.timeout(4500),
      });
      if (res.status >= 400) {
        res.body?.cancel().catch(() => {});
        return { ok: false, kind: 'blocked', url };
      }

      const contentType = String(res.headers.get('content-type') || '').toLowerCase();
      if (contentType.startsWith('video/')) {
        res.body?.cancel().catch(() => {});
        return { ok: true, kind: 'video', url: buildProxiedVideoUrl(url) };
      }

      const html = (await res.text()).slice(0, 220000);
      const extractedDirect = extractDirectVideoUrlFromHtml(html);
      if (extractedDirect && isAllowedProxyTarget(extractedDirect)) {
        // Verify the extracted stream URL actually returns video/HLS bytes before serving it to <video> (prevents 403 broken video boxes)
        try {
          const isHlsCandidate = /\.m3u8(\?|$)/i.test(extractedDirect);
          const probeHeaders: Record<string, string> = {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          };
          if (!isHlsCandidate) {
            probeHeaders.Range = 'bytes=0-64';
          }
          if (!/googlevideo\.com/i.test(extractedDirect)) {
            probeHeaders.Referer = url;
          }
          const probe = await fetch(extractedDirect, {
            method: 'GET',
            headers: probeHeaders,
            signal: AbortSignal.timeout(3500),
          });
          const probeCt = String(probe.headers.get('content-type') || '').toLowerCase();
          let isValidMedia =
            probe.status < 400 &&
            (probeCt.startsWith('video/') ||
              /mpegurl|m3u8|octet-stream/i.test(probeCt) ||
              isHlsCandidate);
          if (isHlsCandidate && probe.status < 400) {
            const manifestHead = (await probe.text()).slice(0, 256);
            isValidMedia = manifestHead.includes('#EXTM3U');
          } else {
            probe.body?.cancel().catch(() => {});
          }
          if (isValidMedia) {
            return { ok: true, kind: 'video', url: buildProxiedVideoUrl(extractedDirect, url) };
          }
        } catch {
          // Extracted URL failed verification; fall through to clean iframe check (e.g. blogger.com/video.g)
        }
      }

      if (initialKind === 'blocked' || !isSafeEmbedUrl(url) || detectBlockedEmbedHtml(html)) {
        return { ok: false, kind: 'blocked', url };
      }

      const xfo = String(res.headers.get('x-frame-options') || '').toLowerCase();
      if (xfo.includes('deny') || xfo.includes('sameorigin')) {
        return { ok: false, kind: 'blocked', url };
      }
      const csp = String(res.headers.get('content-security-policy') || '').toLowerCase();
      const faMatch = csp.match(/frame-ancestors\s+([^;]+)/);
      if (faMatch) {
        const val = faMatch[1].trim();
        if (val === "'none'" || val === "'self'") return { ok: false, kind: 'blocked', url };
      }

      return { ok: true, kind: 'iframe', url };
    } catch {
      return { ok: false, kind: 'blocked', url };
    }
  }

  const resolvedStreamCache = new Map<string, { expiresAt: number; payload: any }>();

  async function probePlayableBatch<T>(
    items: T[],
    resolveUrl: (item: T) => Promise<{ label: string; url: string } | null>
  ): Promise<{ resolvedUrl: string; streamKind: 'video' | 'iframe' | 'blocked'; activeServerLabel: string }> {
    let resolvedUrl = '';
    let streamKind: 'video' | 'iframe' | 'blocked' = 'blocked';
    let activeServerLabel = '';

    for (let i = 0; i < items.length; i += 3) {
      const chunk = items.slice(i, i + 3);
      const checked = await Promise.all(
        chunk.map(async (item) => {
          const info = await resolveUrl(item);
          if (!info || !info.url) return null;
          const check = await isUrlPlayable(info.url);
          return check.ok ? { ...check, label: info.label } : null;
        })
      );
      const videoHit = checked.find((c) => c && c.kind === 'video');
      if (videoHit) {
        return {
          resolvedUrl: videoHit.url,
          streamKind: 'video',
          activeServerLabel: videoHit.label,
        };
      }
      if (!resolvedUrl) {
        const iframeHit = checked.find((c) => c && c.ok);
        if (iframeHit) {
          resolvedUrl = iframeHit.url;
          streamKind = iframeHit.kind;
          activeServerLabel = iframeHit.label;
        }
      }
    }
    return { resolvedUrl, streamKind, activeServerLabel };
  }

  async function resolveStreamForEpisode(provider: SankaProvider, episodeId: string) {
    const cacheKey = `${provider}:${episodeId}`;
    const cachedStream = resolvedStreamCache.get(cacheKey);
    if (cachedStream && Date.now() < cachedStream.expiresAt && cachedStream.payload?.defaultStreamingUrl) {
      return cachedStream.payload;
    }

    if (provider === 'animestream') {
      let servers: Array<{ server: string; url: string }> = [];
      let epTitle = cleanSankaTitle(episodeId);
      let prevEpisode: string | null = null;
      let nextEpisode: string | null = null;

      // 1) Direct resilient episode scrape from anime-indo.lol
      const directHtml = await fetchAnimeIndoHtml(`/${encodeURIComponent(episodeId)}/`);
      if (directHtml) {
        servers = parseAnimeIndoEpisodeServersHtml(directHtml);
        const h1Match = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(directHtml);
        if (h1Match?.[1]) {
          epTitle = cleanSankaTitle(h1Match[1].replace(/<[^>]+>/g, '').trim()) || epTitle;
        }
      }

      // 2) Secondary Sanka mirror if direct scrape returned no servers
      if (servers.length === 0) {
        try {
          const response = await fetch(
            `${SANKA_API_BASE}/anime/stream/episode/${encodeURIComponent(episodeId)}`,
            {
              headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/1.0' },
              signal: AbortSignal.timeout(5500),
            }
          );
          if (response.ok) {
            const json: any = await response.json();
            const d = json?.data;
            if (d && Array.isArray(d.stream_links)) {
              servers = d.stream_links;
              epTitle = cleanSankaTitle(d.title || episodeId);
              prevEpisode = d.prev_slug || null;
              nextEpisode = d.next_slug || null;
            }
          }
        } catch {
          // Handled below
        }
      }

      if (servers.length === 0) return null;

      const prioritized = [...servers].sort((a, b) => {
        const score = (s: { server: string; url: string }) => {
          const text = `${s.url} ${s.server}`;
          if (/cepat/i.test(text)) return 165;
          if (/xtwap/i.test(s.url) && !/btube/i.test(s.url)) return 155;
          if (/blogger\.com/i.test(s.url)) return 145;
          if (/mp4upload/i.test(s.url)) return 135;
          if (/btube|b-tube/i.test(text)) return 125;
          if (/ok\.ru|pixel|wibu/i.test(s.url)) return 115;
          if (/gdplayer\.to/i.test(s.url)) return 15;
          return 40;
        };
        return score(b) - score(a);
      });

      const { resolvedUrl, streamKind, activeServerLabel } = await probePlayableBatch(
        prioritized.slice(0, 6),
        async (srv) => ({ label: String(srv.server || 'Direct').trim(), url: srv.url })
      );

      const qualities: SankaQualityGroup[] =
        prioritized.length > 0
          ? [
              {
                title: 'HD',
                serverList: prioritized.map((s) => ({
                  title: String(s.server || 'Server').trim(),
                  serverId: `url:${normalizeStreamUrl(s.url)}`,
                })),
              },
            ]
          : [];

      const result = {
        title: epTitle,
        animeId: '',
        defaultStreamingUrl: resolvedUrl,
        streamEmbeddable: Boolean(resolvedUrl),
        streamKind: streamKind === 'video' ? 'video' : 'iframe',
        activeServerLabel,
        qualities,
        prevEpisode,
        nextEpisode,
      };
      if (resolvedUrl) {
        if (resolvedStreamCache.size > 300) resolvedStreamCache.clear();
        resolvedStreamCache.set(cacheKey, { expiresAt: Date.now() + 10 * 60 * 1000, payload: result });
      }
      return result;
    }

    if (provider === 'donghua') {
      const response = await fetch(
        `${SANKA_API_BASE}/anime/donghua/episode/${encodeURIComponent(episodeId)}`,
        {
          headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/1.0' },
          signal: AbortSignal.timeout(5500),
        }
      );
      if (!response.ok) return null;
      const json: any = await response.json();
      const servers: Array<{ name: string; url: string }> = Array.isArray(json?.streaming?.servers)
        ? json.streaming.servers
        : [];
      const prioritized = [...servers].sort((a, b) => {
        const aScore = /ok\.ru|pixel|wibu|mp4/i.test(a.url) ? 100 : /\[ads\]/i.test(a.name) ? 10 : 60;
        const bScore = /ok\.ru|pixel|wibu|mp4/i.test(b.url) ? 100 : /\[ads\]/i.test(b.name) ? 10 : 60;
        return bScore - aScore;
      });
      const { resolvedUrl, streamKind, activeServerLabel } = await probePlayableBatch(
        prioritized.slice(0, 7),
        async (srv) => ({ label: srv.name.replace(/\s*\[ADS\]/i, '').trim(), url: srv.url })
      );
      const qualities: SankaQualityGroup[] =
        prioritized.length > 0
          ? [
              {
                title: 'HD',
                serverList: prioritized.map((s) => ({
                  title: s.name.replace(/\s*\[ADS\]/i, '').trim(),
                  serverId: `url:${normalizeStreamUrl(s.url)}`,
                })),
              },
            ]
          : [];

      const result = {
        title: cleanSankaTitle(json?.episode || episodeId),
        animeId: '',
        defaultStreamingUrl: resolvedUrl,
        streamEmbeddable: Boolean(resolvedUrl),
        streamKind: streamKind === 'video' ? 'video' : 'iframe',
        activeServerLabel,
        qualities,
        prevEpisode: json?.navigation?.previous_episode || null,
        nextEpisode: json?.navigation?.next_episode || null,
      };
      if (resolvedUrl) {
        if (resolvedStreamCache.size > 300) resolvedStreamCache.clear();
        resolvedStreamCache.set(cacheKey, { expiresAt: Date.now() + 10 * 60 * 1000, payload: result });
      }
      return result;
    }

    const endpoint =
      provider === 'samehadaku'
        ? `${SANKA_API_BASE}/anime/samehadaku/episode/${encodeURIComponent(episodeId)}`
        : `${SANKA_API_BASE}/anime/episode/${encodeURIComponent(episodeId)}`;

    const response = await fetch(endpoint, {
      headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/1.0' },
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return null;
    const json: any = await response.json();
    const d = json?.data;
    if (!d) return null;

    const rawQualities: SankaQualityGroup[] = Array.isArray(d.server?.qualities)
      ? d.server.qualities
      : [];
    const candidates = pickPreferredSankaServers(rawQualities);
    const embedLikelyCandidates = candidates.filter((c) => c.embedLikely);

    const filteredQualities = rawQualities
      .map((q) => ({
        title: String(q.title || '').trim(),
        serverList: (q.serverList || []).filter(
          (s) => !/odcdn|odstream|ondesu/i.test(String(s.title || ''))
        ),
      }))
      .filter((q) => q.serverList.length > 0);

    let { resolvedUrl, streamKind, activeServerLabel } = await probePlayableBatch(
      embedLikelyCandidates.slice(0, 9),
      async (cand) => {
        const url = await resolveSankaServerUrl(cand.serverId, provider);
        return url ? { label: `${cand.quality} · ${cand.title}`, url } : null;
      }
    );

    if (!resolvedUrl && typeof d.defaultStreamingUrl === 'string' && d.defaultStreamingUrl.trim()) {
      const check = await isUrlPlayable(d.defaultStreamingUrl);
      if (check.ok) {
        resolvedUrl = check.url;
        streamKind = check.kind;
        activeServerLabel = provider === 'samehadaku' ? 'Direct Stream' : 'Default';
      }
    }

    const result = {
      title: cleanSankaTitle(d.title || episodeId),
      animeId: d.animeId || '',
      defaultStreamingUrl: resolvedUrl,
      streamEmbeddable: Boolean(resolvedUrl),
      streamKind: streamKind === 'video' ? 'video' : 'iframe',
      activeServerLabel,
      qualities: filteredQualities.length > 0 ? filteredQualities : rawQualities,
      prevEpisode: d.prevEpisode || null,
      nextEpisode: d.nextEpisode || null,
    };
    if (resolvedUrl) {
      if (resolvedStreamCache.size > 300) resolvedStreamCache.clear();
      resolvedStreamCache.set(cacheKey, { expiresAt: Date.now() + 10 * 60 * 1000, payload: result });
    }
    return result;
  }

  app.get('/api/stream/episode', async (req, res) => {
    const episodeId = String(req.query.episodeId || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '');
    const provRaw = String(req.query.provider || 'otakudesu').toLowerCase();
    const provider: SankaProvider =
      provRaw === 'samehadaku' || provRaw === 'donghua' || provRaw === 'animestream'
        ? (provRaw as SankaProvider)
        : 'otakudesu';
    if (!episodeId) {
      res.status(400).json({ error: 'Invalid episodeId' });
      return;
    }
    try {
      const data = await resolveStreamForEpisode(provider, episodeId);
      if (!data) {
        res.status(404).json({ error: 'Episode stream not found' });
        return;
      }
      res.json(data);
    } catch {
      res.status(502).json({ error: 'Failed to load episode stream' });
    }
  });

  app.get('/api/stream/resolve-by-title', async (req, res) => {
    const title = String(req.query.title || '').trim();
    const aliasesParam = String(req.query.aliases || '').trim();
    const epNum = Math.max(1, Number(req.query.ep) || 1);
    const mediaType = String(req.query.mediaType || 'Anime');
    if (!title) {
      res.json({
        found: false,
        defaultStreamingUrl: '',
        streamEmbeddable: false,
        qualities: [],
      });
      return;
    }

    try {
      const cleanQ = cleanSankaTitle(title);
      const queryVariants = Array.from(
        new Set([
          cleanQ,
          ...aliasesParam
            .split('|')
            .map((a) => a.trim())
            .filter((a) => a.length >= 2)
            .map((a) => cleanSankaTitle(a))
            .filter((a) => a.length >= 2 && a !== 'Untitled Anime'),
        ])
      ).slice(0, 5);

      if (queryVariants.length <= 2 && mediaType !== 'Donghua') {
        try {
          const [aniRes, kitsuRes] = await Promise.allSettled([
            queryAniList(cleanQ, true),
            queryKitsu(cleanQ),
          ]);
          let aniMatches = aniRes.status === 'fulfilled' ? aniRes.value : [];
          if (aniMatches.length === 0) {
            aniMatches = await queryAniList(cleanQ, false).catch(() => []);
          }
          const kitsuMatches = kitsuRes.status === 'fulfilled' ? kitsuRes.value : [];
          const asksMini = /\b(mini|chibi|ona|special)\b/i.test(cleanQ);
          const filteredAni = aniMatches
            .filter((am) => asksMini || !/\b(mini anime|chibi|specials?)\b/i.test(am.title))
            .sort(
              (a, b) =>
                Math.max(
                  scoreTitleMatch(cleanQ, b.title),
                  ...(b.aliases || []).map((al) => scoreTitleMatch(cleanQ, String(al)))
                ) -
                Math.max(
                  scoreTitleMatch(cleanQ, a.title),
                  ...(a.aliases || []).map((al) => scoreTitleMatch(cleanQ, String(al)))
                )
            );
          for (const am of [...filteredAni.slice(0, 3), ...kitsuMatches.slice(0, 1)]) {
            const cleanedTitle = am.title ? cleanSankaTitle(am.title) : '';
            if (cleanedTitle && cleanedTitle !== 'Untitled Anime' && !queryVariants.includes(cleanedTitle)) {
              queryVariants.push(cleanedTitle);
            }
            for (const al of am.aliases || []) {
              const cleanedAl = al ? cleanSankaTitle(String(al)) : '';
              if (cleanedAl.length >= 2 && cleanedAl !== 'Untitled Anime' && !queryVariants.includes(cleanedAl)) {
                queryVariants.push(cleanedAl);
              }
            }
          }
        } catch {
          // Proceed with provided variants
        }
      }

      const activeVariants = queryVariants.slice(0, 3);
      const tasks = activeVariants.flatMap((q) =>
        mediaType === 'Donghua'
          ? [fetchDonghuaSearch(q), fetchSamehadakuSearch(q)]
          : [fetchSamehadakuSearch(q), fetchSankaSearch(q), fetchDonghuaSearch(q)]
      );
      const [settled, archiveCandidates] = await Promise.all([
        Promise.allSettled(tasks),
        mediaType === 'Donghua' ? Promise.resolve([] as MediaItem[]) : fetchAnimeStreamByTitles(activeVariants),
      ]);
      const dedup = new Map<string, MediaItem>();
      for (const s of settled) {
        if (s.status === 'fulfilled') {
          for (const item of s.value) {
            dedup.set(`${item.sankaProvider || 'x'}:${item.sankaAnimeId || item.id}`, item);
          }
        }
      }
      for (const item of archiveCandidates) {
        dedup.set(`${item.sankaProvider || 'animestream'}:${item.sankaAnimeId || item.id}`, item);
      }
      const candidates: MediaItem[] = Array.from(dedup.values());

      const ranked = candidates
        .map((cand) => {
          const bestScore = Math.max(...queryVariants.map((qv) => scoreTitleMatch(qv, cand.title)));
          const hasEp = cand.episodes?.some((e) => e.number === epNum && e.sankaEpisodeId) ? 10 : 0;
          const provBonus =
            cand.sankaProvider === 'samehadaku'
              ? 6
              : cand.sankaProvider === 'otakudesu'
                ? 5
                : cand.sankaProvider === 'animestream'
                  ? 4
                  : 2;
          return { cand, bestScore, totalScore: bestScore + hasEp + provBonus };
        })
        .filter((x) => x.bestScore >= 56)
        .sort((a, b) => b.totalScore - a.totalScore);

      for (const { cand } of ranked.slice(0, 8)) {
        const directMatch = cand.episodes?.find((e) => e.number === epNum && e.sankaEpisodeId);
        if (directMatch?.sankaEpisodeId) {
          const prov = directMatch.sankaProvider || cand.sankaProvider || 'samehadaku';
          const stream = await resolveStreamForEpisode(prov, directMatch.sankaEpisodeId);
          if (stream && stream.defaultStreamingUrl) {
            res.json({
              found: true,
              provider: prov,
              episodeId: directMatch.sankaEpisodeId,
              ...stream,
            });
            return;
          }
        }
        if (cand.sankaAnimeId && cand.sankaProvider) {
          const detail = await fetchSankaDetailByProvider(cand.sankaProvider, cand.sankaAnimeId);
          const epMatch = detail?.episodes?.find((e) => e.number === epNum && e.sankaEpisodeId);
          if (epMatch?.sankaEpisodeId) {
            const prov = epMatch.sankaProvider || cand.sankaProvider;
            const stream = await resolveStreamForEpisode(prov, epMatch.sankaEpisodeId);
            if (stream && stream.defaultStreamingUrl) {
              res.json({
                found: true,
                provider: prov,
                episodeId: epMatch.sankaEpisodeId,
                ...stream,
              });
              return;
            }
          }
        }
      }
    } catch {
      // Fall back cleanly below
    }

    res.json({
      found: false,
      defaultStreamingUrl: '',
      streamEmbeddable: false,
      qualities: [],
    });
  });

  app.get('/api/sanka/episode/:episodeId', async (req, res) => {
    const episodeId = String(req.params.episodeId || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '');
    const provRaw = String(req.query.provider || 'otakudesu').toLowerCase();
    const provider: SankaProvider =
      provRaw === 'samehadaku' || provRaw === 'donghua' || provRaw === 'animestream'
        ? (provRaw as SankaProvider)
        : 'otakudesu';
    if (!episodeId) {
      res.status(400).json({ error: 'Invalid episodeId' });
      return;
    }
    try {
      const data = await resolveStreamForEpisode(provider, episodeId);
      if (!data) {
        res.status(404).json({ error: 'Episode not found' });
        return;
      }
      res.json(data);
    } catch {
      res.status(502).json({ error: 'Failed to load Sanka episode' });
    }
  });

  app.get('/api/stream/server', async (req, res) => {
    const serverId = String(req.query.serverId || '').trim();
    const provRaw = String(req.query.provider || 'otakudesu').toLowerCase();
    const provider: SankaProvider =
      provRaw === 'samehadaku' || provRaw === 'donghua' || provRaw === 'animestream'
        ? (provRaw as SankaProvider)
        : 'otakudesu';
    if (!serverId) {
      res.status(400).json({ error: 'Invalid serverId' });
      return;
    }
    try {
      const url = serverId.startsWith('url:')
        ? normalizeStreamUrl(serverId.slice(4))
        : await resolveSankaServerUrl(serverId.replace(/[^a-zA-Z0-9_-]/g, ''), provider);
      const check = url
        ? await isUrlPlayable(url)
        : { ok: false, kind: 'blocked' as const, url: '' };
      res.json({
        url: check.ok ? check.url : '',
        embeddable: check.ok,
        streamKind: check.kind === 'video' ? 'video' : 'iframe',
      });
    } catch {
      res.status(502).json({ error: 'Failed to resolve stream server' });
    }
  });

  app.get('/api/sanka/server/:serverId', async (req, res) => {
    const serverId = String(req.params.serverId || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '');
    const provRaw = String(req.query.provider || 'otakudesu').toLowerCase();
    const provider: SankaProvider =
      provRaw === 'samehadaku' || provRaw === 'donghua' || provRaw === 'animestream'
        ? (provRaw as SankaProvider)
        : 'otakudesu';
    if (!serverId) {
      res.status(400).json({ error: 'Invalid serverId' });
      return;
    }
    try {
      const url = await resolveSankaServerUrl(serverId, provider);
      const check = url
        ? await isUrlPlayable(url)
        : { ok: false, kind: 'blocked' as const, url: '' };
      res.json({
        url: check.ok ? check.url : '',
        embeddable: check.ok,
        streamKind: check.kind === 'video' ? 'video' : 'iframe',
      });
    } catch {
      res.status(502).json({ error: 'Failed to resolve stream server' });
    }
  });

  app.get('/api/universal-search', async (req, res) => {
    const query = String(req.query.q || '').trim();
    const mode = req.query.mode === 'universal' ? 'universal' : 'normal';
    const mediaType = String(req.query.type || 'All') as MediaType | 'All';
    const origin = String(req.query.origin || 'All') as MediaOrigin | 'All';
    const genre = String(req.query.genre || 'All');
    const language = String(req.query.language || 'All');

    const localResults = filterAndRankMedia(WORLDWIDE_CATALOG, {
      query,
      mode,
      mediaType,
      origin,
      genre,
      language,
    });

    if (query.length < 2) {
      res.json({
        mode,
        items: localResults,
        sourcesQueried: ['soraka.tv Live Index'],
      });
      return;
    }

    const sourcesQueried: string[] = [];
    let sankaAnimeItems: MediaItem[] = [];
    let externalItems: MediaItem[] = [];

    try {
      const baseTasks = [
        fetchSamehadakuSearch(query),
        fetchSankaSearch(query),
        fetchDonghuaSearch(query),
        queryAniList(query, mode !== 'universal'),
        queryKitsu(query),
      ];
      if (mode === 'universal') {
        baseTasks.push(queryMangaDex(query), fetchKomikuSearch(query));
      }

      const results = await Promise.allSettled(baseTasks);
      const samehadakuRes = results[0]?.status === 'fulfilled' ? results[0].value : [];
      const otakudesuRes = results[1]?.status === 'fulfilled' ? results[1].value : [];
      const donghuaRes = results[2]?.status === 'fulfilled' ? results[2].value : [];
      const aniRes = results[3]?.status === 'fulfilled' ? results[3].value : [];
      const kitsuRes = results[4]?.status === 'fulfilled' ? results[4].value : [];
      const mdRes = mode === 'universal' && results[5]?.status === 'fulfilled' ? results[5].value : [];
      const komikuRes = mode === 'universal' && results[6]?.status === 'fulfilled' ? results[6].value : [];

      sankaAnimeItems.push(...samehadakuRes, ...otakudesuRes, ...donghuaRes);

      // Expand Romaji aliases from AniList if Sanka didn't already find direct English matches
      if (aniRes.length > 0 && sankaAnimeItems.length < 3) {
        const romajiAliases = Array.from(
          new Set(
            aniRes
              .flatMap((m) => [m.title, ...(m.aliases || [])])
              .map((s) => cleanSankaTitle(s))
              .filter((s) => s.length >= 3 && s.toLowerCase() !== query.toLowerCase())
          )
        ).slice(0, 2);

        if (romajiAliases.length > 0) {
          const aliasResults = await Promise.allSettled(
            romajiAliases.flatMap((al) => [fetchSamehadakuSearch(al), fetchSankaSearch(al)])
          );
          for (const ar of aliasResults) {
            if (ar.status === 'fulfilled') sankaAnimeItems.push(...ar.value);
          }
        }
      }

      if (sankaAnimeItems.length > 0) {
        sankaAnimeItems = await enrichItemsWithAniList(sankaAnimeItems);
        sourcesQueried.push('Samehadaku / Otakudesu / Donghua Live');
      }
      if (aniRes.length > 0) {
        sourcesQueried.push('AniList Worldwide');
      }
      if (kitsuRes.length > 0) {
        sourcesQueried.push('Kitsu Worldwide');
      }
      if (mdRes.length > 0 || komikuRes.length > 0) {
        sourcesQueried.push('MangaDex & Komiku');
      }

      // Merge Sanka streaming info onto matching AniList/Kitsu items & prioritize directly playable series
      const attachedAni = aniRes.map((aniItem) => {
        const candidates = [aniItem.title, ...(aniItem.aliases || [])];
        let bestMatch: MediaItem | undefined;
        let bestScore = 0;
        for (const sItem of sankaAnimeItems) {
          const sScore = Math.max(...candidates.map((c) => scoreTitleMatch(c, sItem.title)));
          if (sScore > bestScore && sScore >= 75) {
            bestScore = sScore;
            bestMatch = sItem;
          }
        }
        if (!bestMatch) return aniItem;
        return {
          ...aniItem,
          sankaAnimeId: bestMatch.sankaAnimeId,
          sankaProvider: bestMatch.sankaProvider,
          episodes: bestMatch.episodes && bestMatch.episodes.length > 0 ? bestMatch.episodes : aniItem.episodes,
        };
      });

      externalItems = [...sankaAnimeItems, ...komikuRes, ...attachedAni, ...mdRes, ...kitsuRes];
    } catch {
      // Fall back gracefully when external APIs are unreachable
    }

    const filteredExternal = filterAndRankMedia(
      externalItems,
      {
        query,
        mode,
        mediaType,
        origin,
        genre,
        language,
      },
      { skipTextFilter: true }
    );

    const seenKeys = new Set(
      localResults.map((i) => `${i.mediaType}:${i.title.toLowerCase()}`)
    );
    const merged: MediaItem[] = [...localResults];
    for (const item of filteredExternal) {
      const key = `${item.mediaType}:${cleanSankaTitle(item.title).toLowerCase()}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        merged.push(item);
      }
    }

    // Ensure directly streamable series with Sanka provider IDs appear at the top when matching query
    merged.sort((a, b) => {
      const aHasStream = a.sankaAnimeId ? 1 : 0;
      const bHasStream = b.sankaAnimeId ? 1 : 0;
      const aMatch = scoreTitleMatch(query, a.title);
      const bMatch = scoreTitleMatch(query, b.title);
      if (aMatch >= 70 && bMatch >= 70 && aHasStream !== bHasStream) {
        return bHasStream - aHasStream;
      }
      return bMatch - aMatch;
    });

    res.json({
      mode,
      items: merged.slice(0, 48),
      sourcesQueried: sourcesQueried.length > 0 ? sourcesQueried : ['AniList Worldwide'],
    });
  });

  app.get('/api/manga/:id/chapters', async (req, res) => {
    const id = normalizeMediaId(req.params.id);
    const titleHint = String(req.query.title || '').trim();
    const requestedSource = String(req.query.source || 'auto').toLowerCase();
    const localItem = WORLDWIDE_CATALOG.find((m) => m.id === id);
    if (localItem?.chapters && localItem.chapters.length > 0 && requestedSource === 'auto') {
      res.json({
        chapters: localItem.chapters,
        activeSource: 'catalog',
        availableSources: [{ id: 'catalog', label: 'soraka.tv Edition', available: true }],
      });
      return;
    }

    const isExplicitKomiku = id.startsWith('komiku-');

    const loadMangaDexChapters = async () => {
      try {
        let mangaDexUuid = id.startsWith('md-') ? id.slice(3) : '';
        if (!mangaDexUuid && titleHint) {
          const lookupRes = await fetch(
            `https://api.mangadex.org/manga?title=${encodeURIComponent(titleHint)}&limit=5&contentRating[]=safe&contentRating[]=suggestive`,
            {
              headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/1.0' },
              signal: AbortSignal.timeout(4000),
            }
          );
          if (lookupRes.ok) {
            const lookupJson: any = await lookupRes.json();
            const hits: any[] = Array.isArray(lookupJson?.data) ? lookupJson.data : [];
            if (hits.length > 0) {
              const bestHit =
                hits
                  .map((h) => {
                    const tObj = h?.attributes?.title || {};
                    const candTitle = String(tObj.en || Object.values(tObj)[0] || '');
                    return { h, score: scoreTitleMatch(titleHint, candTitle) };
                  })
                  .sort((a, b) => b.score - a.score)[0]?.h || hits[0];
              mangaDexUuid = String(bestHit?.id || '');
            }
          }
        }
        if (!mangaDexUuid) return [];

        const allPlayable: any[] = [];
        for (const offset of [0, 100, 200]) {
          const url = `https://api.mangadex.org/manga/${encodeURIComponent(mangaDexUuid)}/feed?translatedLanguage[]=en&order[chapter]=asc&limit=100&offset=${offset}`;
          const response = await fetch(url, {
            headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/1.0' },
            signal: AbortSignal.timeout(4500),
          });
          if (!response.ok) break;
          const json: any = await response.json();
          const batch = filterPlayableMangaDexChapters(json?.data || []);
          allPlayable.push(...batch);
          const total = Number(json?.total || 0);
          if (offset + 100 >= total || !Array.isArray(json?.data) || json.data.length === 0) {
            break;
          }
        }

        return allPlayable.map((ch, idx) => ({
          id: `${id}-md-${idx + 1}`,
          number: Number(ch.attributes?.chapter) || idx + 1,
          title: ch.attributes?.title
            ? `Chapter ${ch.attributes.chapter || idx + 1}: ${ch.attributes.title}`
            : `Chapter ${ch.attributes?.chapter || idx + 1}`,
          pageCount: Number(ch.attributes?.pages || 10),
          language: 'English (MangaDex)',
          releasedAt: String(ch.attributes?.publishAt || '').slice(0, 10) || '2026-01-01',
          externalChapterId: ch.id,
        }));
      } catch {
        return [];
      }
    };

    const loadKomikuChapters = async () => {
      if (!titleHint && !isExplicitKomiku) return [];
      try {
        let komikuSlug = isExplicitKomiku ? id.slice(7) : '';
        let kd = komikuSlug
          ? await fetch(`${SANKA_API_BASE}/comic/comic/${encodeURIComponent(komikuSlug)}`, {
              signal: AbortSignal.timeout(6500),
            })
          : null;

        if ((!kd || !kd.ok) && titleHint) {
          const cleanQuery = titleHint.replace(/[:\-–—].*$/, '').trim() || titleHint;
          const searchQueries = Array.from(new Set([titleHint, cleanQuery])).slice(0, 2);
          let bestHit: any = null;

          for (const sq of searchQueries) {
            const ks = await fetch(`${SANKA_API_BASE}/comic/search?q=${encodeURIComponent(sq)}`, {
              signal: AbortSignal.timeout(5500),
            });
            if (!ks.ok) continue;
            const kj: any = await ks.json();
            const hits: any[] = Array.isArray(kj?.data) ? kj.data : [];
            if (hits.length > 0) {
              bestHit =
                hits
                  .map((h) => ({ h, score: scoreTitleMatch(titleHint, String(h.title || '')) }))
                  .sort((a, b) => b.score - a.score)[0]?.h || hits[0];
              break;
            }
          }

          komikuSlug = String(bestHit?.slug || '');
          if (komikuSlug) {
            kd = await fetch(`${SANKA_API_BASE}/comic/comic/${encodeURIComponent(komikuSlug)}`, {
              signal: AbortSignal.timeout(6500),
            });
          }
        }

        if (kd && kd.ok) {
          const kdj: any = await kd.json();
          const rawChs = Array.isArray(kdj?.chapters) ? kdj.chapters : [];
          if (rawChs.length > 0) {
            return [...rawChs].reverse().map((ch: any, idx: number) => {
              const rawTitle = String(ch.chapter || '')
                .replace(/\b(Chapter|Ch\.?)\s*\.+\s*(\d+)/gi, '$1 $2')
                .replace(/^\.+/, '')
                .trim();
              const numMatch = rawTitle.match(/(\d+(?:\.\d+)?)/);
              const chNum = numMatch ? Number(numMatch[1]) : idx + 1;
              return {
                id: `${id}-km-${idx + 1}-${chNum}`,
                number: chNum,
                title: rawTitle || `Chapter ${chNum}`,
                pageCount: 20,
                language: 'Visual Mirror (Komiku)',
                releasedAt: String(ch.date || '2026-01-01'),
                externalChapterId: `komiku:${ch.slug}`,
              };
            });
          }
        }
        return [];
      } catch {
        return [];
      }
    };

    const [mdChapters, komikuChapters] = await Promise.all([
      isExplicitKomiku && requestedSource !== 'mangadex'
        ? Promise.resolve([])
        : loadMangaDexChapters(),
      loadKomikuChapters(),
    ]);

    // Merge real chapters across MangaDex and Komiku so partial DMCA/missing chapters NEVER render fake SVG placeholders
    const mergePlayableChapters = (primary: any[], secondary: any[]) => {
      const byNum = new Map<number, any>();
      for (const ch of primary) {
        const key = Number(ch.number);
        if (Number.isFinite(key) && ch.externalChapterId && !byNum.has(key)) {
          byNum.set(key, ch);
        }
      }
      for (const ch of secondary) {
        const key = Number(ch.number);
        if (Number.isFinite(key) && ch.externalChapterId && !byNum.has(key)) {
          byNum.set(key, ch);
        }
      }
      return Array.from(byNum.values()).sort((a, b) => a.number - b.number);
    };

    const availableSources = [
      { id: 'mangadex', label: 'English (MangaDex)', available: mdChapters.length > 0 },
      { id: 'komiku', label: 'Visual Mirror (Komiku)', available: komikuChapters.length > 0 },
    ];

    if (requestedSource === 'komiku' && komikuChapters.length > 0) {
      res.json({
        chapters: mergePlayableChapters(komikuChapters, mdChapters),
        activeSource: 'komiku',
        availableSources,
      });
      return;
    }
    if (requestedSource === 'mangadex' && mdChapters.length > 0) {
      res.json({
        chapters: mergePlayableChapters(mdChapters, komikuChapters),
        activeSource: 'mangadex',
        availableSources,
      });
      return;
    }

    if (mdChapters.length > 0 || komikuChapters.length > 0) {
      // If Komiku has dramatically more real chapters than MangaDex (e.g. One Piece / ORV), lead with full sequence & prefer EN where available
      const preferKomikuPrimary =
        komikuChapters.length > mdChapters.length * 2 && komikuChapters.length >= 10;
      const merged = preferKomikuPrimary
        ? mergePlayableChapters(mdChapters, komikuChapters)
        : mergePlayableChapters(mdChapters, komikuChapters);
      res.json({
        chapters: merged,
        activeSource: mdChapters.length >= komikuChapters.length ? 'mangadex' : 'komiku',
        availableSources,
      });
      return;
    }

    res.json({
      chapters: [],
      activeSource: 'unavailable',
      availableSources,
    });
  });

  app.get('/api/manga/chapter/:chapterId/pages', async (req, res) => {
    const mediaId = normalizeMediaId(String(req.query.mediaId || 'manga'));
    const chapterNum = Math.max(1, Number(req.query.chapter) || 1);
    const titleHint = String(req.query.title || '').trim();
    const externalChapterId =
      typeof req.query.externalChapterId === 'string'
        ? req.query.externalChapterId
        : '';

    const fetchKomikuChapterPages = async (chSlug: string) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const chRes = await fetch(`${SANKA_API_BASE}/comic/chapter/${encodeURIComponent(chSlug)}`, {
            signal: AbortSignal.timeout(7500),
          });
          if (!chRes.ok) continue;
          const chJson: any = await chRes.json();
          const rawImgs =
            Array.isArray(chJson?.images) && chJson.images.length > 0
              ? chJson.images
              : Array.isArray(chJson?.imagesproxy)
                ? chJson.imagesproxy.map((u: string) =>
                    String(u || '').replace(/^https?:\/\/www\.sankavollerei\.web\.id\/comic\/proxy\?url=/i, '')
                  )
                : [];
          const cleanImgs = sanitizeKomikuChapterImages(rawImgs);
          const prevSlug = extractKomikuSlug(chJson?.navigation?.prev || '');
          return { pages: cleanImgs, prevSlug };
        } catch {
          // retry once
        }
      }
      return { pages: [] as string[], prevSlug: '' };
    };

    const fetchMangaDexPagesById = async (mdChapterId: string): Promise<string[]> => {
      if (!mdChapterId || !/^[a-zA-Z0-9-]+$/.test(mdChapterId)) return [];
      try {
        const atHomeRes = await fetch(
          `https://api.mangadex.org/at-home/server/${mdChapterId}`,
          { signal: AbortSignal.timeout(5500) }
        );
        if (!atHomeRes.ok) return [];
        const data: any = await atHomeRes.json();
        const baseUrl = data?.baseUrl;
        const hash = data?.chapter?.hash;
        const files = data?.chapter?.dataSaver || data?.chapter?.data;
        if (baseUrl && hash && Array.isArray(files) && files.length > 0) {
          return files
            .slice(0, 80)
            .map((file: string) => buildProxyImageUrl(`${baseUrl}/data-saver/${hash}/${file}`));
        }
      } catch {
        // continue
      }
      return [];
    };

    if (externalChapterId.startsWith('komiku:')) {
      const slug = externalChapterId.slice(7).replace(/[^a-zA-Z0-9_.-]/g, '');
      if (slug) {
        let resolved = await fetchKomikuChapterPages(slug);
        if (resolved.pages.length === 0 && resolved.prevSlug) {
          resolved = await fetchKomikuChapterPages(resolved.prevSlug);
        }
        if (resolved.pages.length > 0) {
          res.json({
            pages: resolved.pages.slice(0, 80).map((u) => buildProxyImageUrl(u)),
            source: 'komiku',
          });
          return;
        }
      }
    }

    if (externalChapterId && !externalChapterId.startsWith('komiku:')) {
      const mdPages = await fetchMangaDexPagesById(externalChapterId);
      if (mdPages.length > 0) {
        res.json({ pages: mdPages, source: 'mangadex' });
        return;
      }
    }

    // Dynamic mirror recovery by title + chapter number whenever externalChapterId was omitted or failed
    if (titleHint) {
      try {
        const cleanQuery = titleHint.replace(/[:\-–—].*$/, '').trim() || titleHint;
        const ks = await fetch(`${SANKA_API_BASE}/comic/search?q=${encodeURIComponent(cleanQuery)}`, {
          signal: AbortSignal.timeout(5500),
        });
        if (ks.ok) {
          const kj: any = await ks.json();
          const hits: any[] = Array.isArray(kj?.data) ? kj.data : [];
          const bestHit =
            hits
              .map((h) => ({ h, score: scoreTitleMatch(titleHint, String(h.title || '')) }))
              .sort((a, b) => b.score - a.score)[0]?.h || hits[0];
          if (bestHit?.slug) {
            const kd = await fetch(`${SANKA_API_BASE}/comic/comic/${encodeURIComponent(bestHit.slug)}`, {
              signal: AbortSignal.timeout(6500),
            });
            if (kd.ok) {
              const kdj: any = await kd.json();
              const rawChs: any[] = Array.isArray(kdj?.chapters) ? kdj.chapters : [];
              const matchedCh =
                rawChs.find((c) => {
                  const m = String(c.chapter || '').match(/(\d+(?:\.\d+)?)/);
                  return m && Math.floor(Number(m[1])) === Math.floor(chapterNum);
                }) || rawChs[0];
              if (matchedCh?.slug) {
                const resolved = await fetchKomikuChapterPages(String(matchedCh.slug));
                if (resolved.pages.length > 0) {
                  res.json({
                    pages: resolved.pages.slice(0, 80).map((u) => buildProxyImageUrl(u)),
                    source: 'komiku',
                  });
                  return;
                }
              }
            }
          }
        }
      } catch {
        // continue cleanly
      }
    }

    // Never return fake purple SVG placeholder drawings as manga pages
    res.json({ pages: [], source: 'unavailable', mediaId, chapter: chapterNum });
  });

  // Linked Manga/Manhwa/Manhua discovery for any Anime/Donghua (Crunchyroll-style adaptation link)
  const linkedMangaCache = new Map<string, { expiresAt: number; manga: MediaItem | null }>();

  app.get('/api/anime/linked-manga', async (req, res) => {
    const title = cleanSankaTitle(String(req.query.title || '').trim());
    const nativeTitle = String(req.query.nativeTitle || '').trim();
    if (!title) {
      res.json({ manga: null });
      return;
    }

    const cacheKey = `${title.toLowerCase()}::${nativeTitle.toLowerCase()}`;
    const cached = linkedMangaCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      res.json({ manga: cached.manga });
      return;
    }

    let linked: MediaItem | null = null;
    try {
      const gql = `
        query ($search: String) {
          Media(search: $search, type: ANIME, sort: SEARCH_MATCH, isAdult: false) {
            id
            relations {
              edges {
                relationType
                node {
                  id type format status countryOfOrigin chapters averageScore popularity siteUrl isAdult
                  startDate { year }
                  title { romaji english native }
                  genres description(asHtml: false)
                  coverImage { large extraLarge }
                  bannerImage
                }
              }
            }
          }
        }
      `;
      const searchTerms = Array.from(
        new Set([title, title.replace(/\s+(season\s+\d+|s\d+|part\s+\d+|final\s+season)$/i, '').trim()])
      ).filter(Boolean);

      for (const term of searchTerms) {
        const aniRes = await fetch('https://graphql.anilist.co', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ query: gql, variables: { search: term } }),
          signal: AbortSignal.timeout(4500),
        });
        if (!aniRes.ok) continue;
        const aniJson: any = await aniRes.json();
        const edges: any[] = Array.isArray(aniJson?.data?.Media?.relations?.edges)
          ? aniJson.data.Media.relations.edges
          : [];
        const comicEdges = edges.filter(
          (e) =>
            e?.node?.type === 'MANGA' &&
            !e?.node?.isAdult &&
            e?.node?.format !== 'NOVEL'
        );
        const preferredEdge =
          comicEdges.find((e) => e.relationType === 'SOURCE') ||
          comicEdges.find((e) => e.relationType === 'ADAPTATION') ||
          comicEdges[0];
        if (preferredEdge?.node) {
          linked = mapAniListMedia(preferredEdge.node);
          break;
        }
      }
    } catch {
      // Fallback to direct comic search below
    }

    if (!linked) {
      try {
        const baseTitle = title.replace(/\s+(season\s+\d+|s\d+|part\s+\d+|final\s+season)$/i, '').trim() || title;
        const [komikuHits, mdHits] = await Promise.all([
          fetchKomikuSearch(baseTitle),
          queryMangaDex(baseTitle),
        ]);
        const allComics = [...mdHits, ...komikuHits]
          .map((c) => ({ c, score: scoreTitleMatch(baseTitle, c.title) }))
          .filter((entry) => entry.score >= 58)
          .sort((a, b) => b.score - a.score);
        if (allComics[0]) {
          linked = allComics[0].c;
        }
      } catch {
        // Leave null if no comic adaptation exists
      }
    }

    if (linkedMangaCache.size > 300) linkedMangaCache.clear();
    linkedMangaCache.set(cacheKey, {
      expiresAt: Date.now() + 30 * 60 * 1000,
      manga: linked,
    });
    res.json({ manga: linked });
  });

  // Live Cross-Device & Smart TV Cast Room API (Anime & Manga sync)
  const castSessions = new Map<string, { expiresAt: number; state: CastSessionState }>();

  const pruneExpiredCasts = () => {
    const now = Date.now();
    for (const [k, v] of castSessions.entries()) {
      if (now > v.expiresAt) castSessions.delete(k);
    }
  };

  app.post('/api/cast/session', (req, res) => {
    pruneExpiredCasts();
    const body = req.body || {};
    const requestedCode = normalizeCastCode(body.code);
    let code = requestedCode && requestedCode.length >= 4 ? requestedCode : generateCastCode(6);
    if (!requestedCode) {
      while (castSessions.has(code)) {
        code = generateCastCode(6);
      }
    }

    const state: CastSessionState = {
      code,
      mediaId: String(body.mediaId || 'cast-item'),
      title: String(body.title || 'Soraka Cast Stream').slice(0, 140),
      mediaType: (body.mediaType || 'Anime') as MediaType,
      coverUrl: String(body.coverUrl || ''),
      bannerUrl: body.bannerUrl ? String(body.bannerUrl) : undefined,
      episodeNumber: typeof body.episodeNumber === 'number' ? body.episodeNumber : undefined,
      episodeTitle: body.episodeTitle ? String(body.episodeTitle).slice(0, 140) : undefined,
      chapterNumber: typeof body.chapterNumber === 'number' ? body.chapterNumber : undefined,
      chapterTitle: body.chapterTitle ? String(body.chapterTitle).slice(0, 140) : undefined,
      pageNumber: typeof body.pageNumber === 'number' ? body.pageNumber : undefined,
      pageUrls: Array.isArray(body.pageUrls)
        ? body.pageUrls.filter((u: unknown) => typeof u === 'string').slice(0, 80)
        : undefined,
      streamUrl: body.streamUrl ? String(body.streamUrl) : undefined,
      streamKind:
        body.streamKind === 'video' ||
        body.streamKind === 'iframe' ||
        body.streamKind === 'youtube' ||
        body.streamKind === 'cinema'
          ? body.streamKind
          : undefined,
      youtubeVideoId: body.youtubeVideoId ? String(body.youtubeVideoId) : undefined,
      isPlaying: body.isPlaying !== false,
      controllerName: String(body.controllerName || 'Soraka Viewer').slice(0, 60),
      updatedAtMs: Date.now(),
    };

    castSessions.set(code, {
      expiresAt: Date.now() + 4 * 60 * 60 * 1000,
      state,
    });
    res.json({ session: state });
  });

  app.get('/api/cast/session/:code', (req, res) => {
    pruneExpiredCasts();
    const code = normalizeCastCode(req.params.code);
    const found = code ? castSessions.get(code) : undefined;
    if (!found) {
      if (req.query.wait === '1') {
        res.json({ pending: true, session: null });
        return;
      }
      res.status(404).json({ error: 'Cast session not found or expired' });
      return;
    }
    res.json({ session: found.state });
  });

  app.put('/api/cast/session/:code', (req, res) => {
    pruneExpiredCasts();
    const code = normalizeCastCode(req.params.code);
    const existing = code ? castSessions.get(code) : undefined;
    if (!existing) {
      res.status(404).json({ error: 'Cast session not found or expired' });
      return;
    }
    const patch = req.body || {};
    const nextState: CastSessionState = {
      ...existing.state,
      episodeNumber:
        typeof patch.episodeNumber === 'number' ? patch.episodeNumber : existing.state.episodeNumber,
      episodeTitle:
        typeof patch.episodeTitle === 'string'
          ? patch.episodeTitle.slice(0, 140)
          : existing.state.episodeTitle,
      chapterNumber:
        typeof patch.chapterNumber === 'number' ? patch.chapterNumber : existing.state.chapterNumber,
      chapterTitle:
        typeof patch.chapterTitle === 'string'
          ? patch.chapterTitle.slice(0, 140)
          : existing.state.chapterTitle,
      pageNumber: typeof patch.pageNumber === 'number' ? patch.pageNumber : existing.state.pageNumber,
      pageUrls: Array.isArray(patch.pageUrls)
        ? patch.pageUrls.filter((u: unknown) => typeof u === 'string').slice(0, 80)
        : existing.state.pageUrls,
      streamUrl: typeof patch.streamUrl === 'string' ? patch.streamUrl : existing.state.streamUrl,
      streamKind:
        patch.streamKind === 'video' ||
        patch.streamKind === 'iframe' ||
        patch.streamKind === 'youtube' ||
        patch.streamKind === 'cinema'
          ? patch.streamKind
          : existing.state.streamKind,
      youtubeVideoId:
        typeof patch.youtubeVideoId === 'string' ? patch.youtubeVideoId : existing.state.youtubeVideoId,
      isPlaying: typeof patch.isPlaying === 'boolean' ? patch.isPlaying : existing.state.isPlaying,
      updatedAtMs: Date.now(),
    };
    castSessions.set(code, {
      expiresAt: Date.now() + 4 * 60 * 60 * 1000,
      state: nextState,
    });
    res.json({ session: nextState });
  });

  // Bidirectional TV Pairing Registry (Discover online TVs waiting on ?tv=1 and push media by code)
  const tvDevices = new Map<string, { expiresAt: number; device: TvReceiverDevice }>();

  const pruneExpiredTvDevices = () => {
    const now = Date.now();
    for (const [k, v] of tvDevices.entries()) {
      if (now > v.expiresAt) tvDevices.delete(k);
    }
  };

  app.post('/api/cast/tv-devices/register', (req, res) => {
    pruneExpiredTvDevices();
    const body = req.body || {};
    const requestedCode = normalizeCastCode(body.code);
    let code = requestedCode && requestedCode.length >= 4 ? requestedCode : generateCastCode(6);
    if (!requestedCode) {
      while (tvDevices.has(code) || castSessions.has(code)) {
        code = generateCastCode(6);
      }
    }
    const device: TvReceiverDevice = {
      code,
      deviceName: String(body.deviceName || 'Smart TV Display').slice(0, 60),
      updatedAtMs: Date.now(),
    };
    tvDevices.set(code, {
      expiresAt: Date.now() + 90 * 1000,
      device,
    });
    res.json({ device });
  });

  app.get('/api/cast/tv-devices', (_req, res) => {
    pruneExpiredTvDevices();
    const devices = Array.from(tvDevices.values())
      .map((entry) => entry.device)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    res.json({ devices });
  });

  app.post('/api/cast/tv-devices/push', (req, res) => {
    pruneExpiredCasts();
    pruneExpiredTvDevices();
    const body = req.body || {};
    const code = normalizeCastCode(body.code);
    if (!code || code.length < 4) {
      res.status(400).json({ error: 'Valid TV pairing code required' });
      return;
    }

    const state: CastSessionState = {
      code,
      mediaId: String(body.mediaId || 'cast-item'),
      title: String(body.title || 'Soraka Cast Stream').slice(0, 140),
      mediaType: (body.mediaType || 'Anime') as MediaType,
      coverUrl: String(body.coverUrl || ''),
      bannerUrl: body.bannerUrl ? String(body.bannerUrl) : undefined,
      episodeNumber: typeof body.episodeNumber === 'number' ? body.episodeNumber : undefined,
      episodeTitle: body.episodeTitle ? String(body.episodeTitle).slice(0, 140) : undefined,
      chapterNumber: typeof body.chapterNumber === 'number' ? body.chapterNumber : undefined,
      chapterTitle: body.chapterTitle ? String(body.chapterTitle).slice(0, 140) : undefined,
      pageNumber: typeof body.pageNumber === 'number' ? body.pageNumber : undefined,
      pageUrls: Array.isArray(body.pageUrls)
        ? body.pageUrls.filter((u: unknown) => typeof u === 'string').slice(0, 80)
        : undefined,
      streamUrl: body.streamUrl ? String(body.streamUrl) : undefined,
      streamKind:
        body.streamKind === 'video' ||
        body.streamKind === 'iframe' ||
        body.streamKind === 'youtube' ||
        body.streamKind === 'cinema'
          ? body.streamKind
          : undefined,
      youtubeVideoId: body.youtubeVideoId ? String(body.youtubeVideoId) : undefined,
      isPlaying: body.isPlaying !== false,
      controllerName: String(body.controllerName || 'Soraka Viewer').slice(0, 60),
      updatedAtMs: Date.now(),
    };

    castSessions.set(code, {
      expiresAt: Date.now() + 4 * 60 * 60 * 1000,
      state,
    });
    res.json({ session: state });
  });

  // Real-Time WebSocket Watch Party / Co-Watching Rooms
  const watchPartyRooms = new Map<string, { expiresAt: number; state: WatchPartyRoomState }>();
  const watchPartySockets = new Map<string, Set<{ ws: WebSocket; clientId: string }>>();

  const pruneExpiredParties = () => {
    const now = Date.now();
    for (const [k, v] of watchPartyRooms.entries()) {
      if (now > v.expiresAt) {
        watchPartyRooms.delete(k);
        watchPartySockets.delete(k);
      }
    }
  };

  const broadcastWatchParty = (code: string, payload: unknown, excludeClientId?: string) => {
    const peers = watchPartySockets.get(code);
    if (!peers) return;
    const raw = JSON.stringify(payload);
    for (const peer of peers) {
      if (excludeClientId && peer.clientId === excludeClientId) continue;
      if (peer.ws.readyState === 1) {
        try {
          peer.ws.send(raw);
        } catch {
          // ignore closed socket
        }
      }
    }
  };

  app.post('/api/watch-party/create', (req, res) => {
    pruneExpiredParties();
    const body = req.body || {};
    let code = normalizePartyCode(body.code);
    if (code.length < 4) {
      code = generatePartyCode(6);
      while (watchPartyRooms.has(code)) {
        code = generatePartyCode(6);
      }
    }
    const hostClientId = String(body.hostClientId || `host-${Date.now()}`).slice(0, 64);
    const hostName = String(body.hostName || 'Soraka Host').slice(0, 60);
    const roomState: WatchPartyRoomState = {
      code,
      hostClientId,
      hostName,
      mediaId: String(body.mediaId || 'party-media'),
      title: String(body.title || 'Watch Party').slice(0, 140),
      mediaType: (body.mediaType || 'Anime') as MediaType,
      coverUrl: String(body.coverUrl || ''),
      bannerUrl: body.bannerUrl ? String(body.bannerUrl) : undefined,
      episodeNumber: Math.max(1, Number(body.episodeNumber) || 1),
      episodeTitle: body.episodeTitle ? String(body.episodeTitle).slice(0, 140) : undefined,
      streamUrl: body.streamUrl ? String(body.streamUrl) : undefined,
      streamKind:
        body.streamKind === 'video' ||
        body.streamKind === 'iframe' ||
        body.streamKind === 'youtube' ||
        body.streamKind === 'cinema'
          ? body.streamKind
          : 'stream' === body.streamKind
            ? 'iframe'
            : undefined,
      youtubeVideoId: body.youtubeVideoId ? String(body.youtubeVideoId) : undefined,
      isPlaying: body.isPlaying !== false,
      currentTime: Math.max(0, Number(body.currentTime) || 0),
      playbackRate: Number(body.playbackRate) || 1,
      members: [
        {
          clientId: hostClientId,
          name: hostName,
          avatarUrl: body.hostAvatar ? String(body.hostAvatar).slice(0, 500) : undefined,
          role: 'host',
          joinedAtMs: Date.now(),
        },
      ],
      messages: [
        {
          id: `sys-${code}-${Date.now()}`,
          clientId: 'system',
          senderName: 'Soraka Party',
          text: `${hostName} opened Watch Party ${code}`,
          kind: 'system',
          createdAtMs: Date.now(),
        },
      ],
      updatedAtMs: Date.now(),
    };

    watchPartyRooms.set(code, {
      expiresAt: Date.now() + 6 * 60 * 60 * 1000,
      state: roomState,
    });
    res.json({ room: roomState });
  });

  const getSyncedRoomSnapshot = (state: WatchPartyRoomState): WatchPartyRoomState => ({
    ...state,
    currentTime: computeSyncedPlaybackTime(state),
  });

  const applyRoomSyncPatch = (
    roomState: WatchPartyRoomState,
    patch: Record<string, any>
  ) => {
    if (typeof patch.isPlaying === 'boolean') roomState.isPlaying = patch.isPlaying;
    if (typeof patch.currentTime === 'number' && Number.isFinite(patch.currentTime)) {
      roomState.currentTime = Math.max(0, patch.currentTime);
    }
    if (typeof patch.playbackRate === 'number' && Number.isFinite(patch.playbackRate)) {
      roomState.playbackRate = Math.max(0.5, Math.min(2, patch.playbackRate));
    }
    if (typeof patch.episodeNumber === 'number' && patch.episodeNumber >= 1) {
      roomState.episodeNumber = Math.floor(patch.episodeNumber);
    }
    if (typeof patch.episodeTitle === 'string') {
      roomState.episodeTitle = patch.episodeTitle.slice(0, 140);
    }
    if (typeof patch.streamUrl === 'string' && patch.streamUrl) {
      roomState.streamUrl = patch.streamUrl;
    }
    if (
      patch.streamKind === 'video' ||
      patch.streamKind === 'iframe' ||
      patch.streamKind === 'youtube' ||
      patch.streamKind === 'cinema'
    ) {
      roomState.streamKind = patch.streamKind;
    }
    if (typeof patch.youtubeVideoId === 'string') {
      roomState.youtubeVideoId = patch.youtubeVideoId;
    }
    roomState.updatedAtMs = Date.now();
  };

  app.get('/api/watch-party/:code', (req, res) => {
    pruneExpiredParties();
    const code = normalizePartyCode(req.params.code);
    const entry = code ? watchPartyRooms.get(code) : undefined;
    if (!entry) {
      res.status(404).json({ error: 'Watch Party room not found or expired' });
      return;
    }
    res.json({ room: getSyncedRoomSnapshot(entry.state) });
  });

  app.post('/api/watch-party/:code/sync', (req, res) => {
    pruneExpiredParties();
    const code = normalizePartyCode(req.params.code);
    const entry = code ? watchPartyRooms.get(code) : undefined;
    if (!entry) {
      res.status(404).json({ error: 'Watch Party room not found or expired' });
      return;
    }
    const body = req.body || {};
    const senderClientId = body.clientId ? String(body.clientId).slice(0, 64) : undefined;
    const senderName = String(body.name || 'Friend').slice(0, 60);
    applyRoomSyncPatch(entry.state, body.sync || body);
    entry.expiresAt = Date.now() + 6 * 60 * 60 * 1000;
    const snapshot = getSyncedRoomSnapshot(entry.state);
    broadcastWatchParty(
      code,
      {
        type: 'party:sync',
        sync: {
          isPlaying: snapshot.isPlaying,
          currentTime: snapshot.currentTime,
          playbackRate: snapshot.playbackRate,
          episodeNumber: snapshot.episodeNumber,
          episodeTitle: snapshot.episodeTitle,
          streamUrl: snapshot.streamUrl,
          streamKind: snapshot.streamKind,
          youtubeVideoId: snapshot.youtubeVideoId,
          updatedBy: senderName,
        },
      },
      senderClientId
    );
    res.json({ room: snapshot });
  });

  app.post('/api/watch-party/:code/chat', (req, res) => {
    pruneExpiredParties();
    const code = normalizePartyCode(req.params.code);
    const entry = code ? watchPartyRooms.get(code) : undefined;
    if (!entry) {
      res.status(404).json({ error: 'Watch Party room not found or expired' });
      return;
    }
    const body = req.body || {};
    const text = String(body.text || '').trim().slice(0, 300);
    if (!text) {
      res.status(400).json({ error: 'Empty message' });
      return;
    }
    const senderClientId = String(body.clientId || `peer-${Date.now()}`).slice(0, 64);
    const senderName = String(body.name || 'Anime Fan').slice(0, 60);
    const senderAvatar = body.avatar ? String(body.avatar).slice(0, 500) : undefined;
    const chatMsg: WatchPartyMessage = {
      id: String(body.id || `msg-${senderClientId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
      clientId: senderClientId,
      senderName,
      senderAvatar,
      text,
      kind: 'chat',
      createdAtMs: Date.now(),
    };
    entry.state.messages = appendPartyMessage(entry.state.messages, chatMsg);
    entry.expiresAt = Date.now() + 6 * 60 * 60 * 1000;
    broadcastWatchParty(code, { type: 'party:message', message: chatMsg });
    res.json({ message: chatMsg });
  });

  app.post('/api/watch-party/:code/react', (req, res) => {
    pruneExpiredParties();
    const code = normalizePartyCode(req.params.code);
    const entry = code ? watchPartyRooms.get(code) : undefined;
    if (!entry) {
      res.status(404).json({ error: 'Watch Party room not found or expired' });
      return;
    }
    const body = req.body || {};
    const emoji = String(body.emoji || '').trim();
    if (!(WATCH_PARTY_REACTIONS as readonly string[]).includes(emoji)) {
      res.status(400).json({ error: 'Unsupported reaction' });
      return;
    }
    const senderClientId = String(body.clientId || 'peer').slice(0, 64);
    const senderName = String(body.name || 'Friend').slice(0, 60);
    const reaction = {
      id: String(body.id || `react-${senderClientId}-${Date.now()}`),
      emoji,
      senderName,
      createdAtMs: Date.now(),
    };
    entry.expiresAt = Date.now() + 6 * 60 * 60 * 1000;
    broadcastWatchParty(code, { type: 'party:reaction', reaction });
    res.json({ reaction });
  });

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`soraka.tv server listening on http://0.0.0.0:${PORT}`);
  });

  const watchPartyWss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const reqUrl = new URL(request.url || '/', `http://localhost:${PORT}`);
      if (reqUrl.pathname === '/ws/watch-party') {
        watchPartyWss.handleUpgrade(request, socket, head, (ws) => {
          watchPartyWss.emit('connection', ws, reqUrl);
        });
        return;
      }
    } catch {
      // Ignore malformed upgrade URL
    }
    socket.destroy();
  });

  watchPartyWss.on('connection', (ws: WebSocket, reqUrl: URL) => {
    pruneExpiredParties();
    const code = normalizePartyCode(reqUrl.searchParams.get('code'));
    const entry = code ? watchPartyRooms.get(code) : undefined;
    if (!entry) {
      ws.send(JSON.stringify({ type: 'party:error', error: 'Room not found or expired' }));
      ws.close();
      return;
    }

    const clientId = String(reqUrl.searchParams.get('clientId') || `peer-${Date.now()}`).slice(0, 64);
    const name = String(reqUrl.searchParams.get('name') || 'Anime Fan').slice(0, 60);
    const avatarUrl = String(reqUrl.searchParams.get('avatar') || '').slice(0, 500);

    const peerRecord = { ws, clientId };
    let peers = watchPartySockets.get(code);
    if (!peers) {
      peers = new Set();
      watchPartySockets.set(code, peers);
    }
    peers.add(peerRecord);

    const isHost = clientId === entry.state.hostClientId;
    if (!entry.state.members.some((m) => m.clientId === clientId)) {
      const newMember: WatchPartyMember = {
        clientId,
        name,
        avatarUrl: avatarUrl || undefined,
        role: isHost ? 'host' : 'guest',
        joinedAtMs: Date.now(),
      };
      entry.state.members.push(newMember);
      const joinMsg: WatchPartyMessage = {
        id: `join-${clientId}-${Date.now()}`,
        clientId: 'system',
        senderName: 'Soraka Party',
        text: `${name} joined the room`,
        kind: 'system',
        createdAtMs: Date.now(),
      };
      entry.state.messages = appendPartyMessage(entry.state.messages, joinMsg);
      broadcastWatchParty(code, { type: 'party:message', message: joinMsg }, clientId);
    }

    entry.expiresAt = Date.now() + 6 * 60 * 60 * 1000;
    ws.send(JSON.stringify({ type: 'party:state', room: getSyncedRoomSnapshot(entry.state) }));
    broadcastWatchParty(code, { type: 'party:presence', members: entry.state.members }, clientId);

    ws.on('message', (rawBuf) => {
      let data: any;
      try {
        data = JSON.parse(String(rawBuf));
      } catch {
        return;
      }
      const roomEntry = watchPartyRooms.get(code);
      if (!roomEntry || !data || typeof data.type !== 'string') return;
      roomEntry.expiresAt = Date.now() + 6 * 60 * 60 * 1000;

      if (data.type === 'party:ping') {
        if (ws.readyState === 1) {
          ws.send(JSON.stringify({ type: 'party:pong', serverTimeMs: Date.now() }));
        }
        return;
      }

      if (data.type === 'party:chat') {
        const text = String(data.text || '').trim().slice(0, 300);
        if (!text) return;
        const msgId = String(data.id || `msg-${clientId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
        const chatMsg: WatchPartyMessage = {
          id: msgId,
          clientId,
          senderName: name,
          senderAvatar: avatarUrl || undefined,
          text,
          kind: 'chat',
          createdAtMs: Date.now(),
        };
        roomEntry.state.messages = appendPartyMessage(roomEntry.state.messages, chatMsg);
        broadcastWatchParty(code, { type: 'party:message', message: chatMsg });
        return;
      }

      if (data.type === 'party:react') {
        const emoji = String(data.emoji || '').trim();
        if (!(WATCH_PARTY_REACTIONS as readonly string[]).includes(emoji)) return;
        const reaction = {
          id: String(data.id || `react-${clientId}-${Date.now()}`),
          emoji,
          senderName: name,
          createdAtMs: Date.now(),
        };
        broadcastWatchParty(code, { type: 'party:reaction', reaction });
        return;
      }

      if (data.type === 'party:sync') {
        const patch = data.sync || {};
        applyRoomSyncPatch(roomEntry.state, patch);
        broadcastWatchParty(
          code,
          {
            type: 'party:sync',
            sync: {
              isPlaying: roomEntry.state.isPlaying,
              currentTime: roomEntry.state.currentTime,
              playbackRate: roomEntry.state.playbackRate,
              episodeNumber: roomEntry.state.episodeNumber,
              episodeTitle: roomEntry.state.episodeTitle,
              streamUrl: roomEntry.state.streamUrl,
              streamKind: roomEntry.state.streamKind,
              youtubeVideoId: roomEntry.state.youtubeVideoId,
              updatedBy: name,
            },
          },
          clientId
        );
      }
    });

    ws.on('close', () => {
      const currentPeers = watchPartySockets.get(code);
      if (currentPeers) {
        currentPeers.delete(peerRecord);
        const stillConnected = Array.from(currentPeers).some((p) => p.clientId === clientId);
        const roomEntry = watchPartyRooms.get(code);
        if (!stillConnected && roomEntry) {
          roomEntry.state.members = roomEntry.state.members.filter((m) => m.clientId !== clientId);
          broadcastWatchParty(code, { type: 'party:presence', members: roomEntry.state.members });
        }
      }
    });
  });

  // Infinite Anime, Donghua, Manga, Manhwa & Manhua Scroll Feed
  app.get('/api/infinite-feed', async (req, res) => {
    const feedType = String(req.query.type || 'anime').toLowerCase() === 'manga' ? 'MANGA' : 'ANIME';
    const page = Math.max(1, Math.min(400, Number(req.query.page) || 1));
    const genre = String(req.query.genre || '').trim();
    const formatFilter = String(req.query.format || '').trim();

    let items: MediaItem[] = [];
    let hasNextPage = page < 350;

    try {
      const aniQuery = `
        query ($page: Int, $type: MediaType, $genre: [String], $tag: [String], $country: CountryCode) {
          Page(page: $page, perPage: 24) {
            pageInfo { hasNextPage }
            media(
              type: $type
              isAdult: false
              sort: POPULARITY_DESC
              genre_in: $genre
              tag_in: $tag
              countryOfOrigin: $country
            ) {
              id type format status countryOfOrigin episodes chapters averageScore popularity seasonYear siteUrl isAdult
              startDate { year }
              title { romaji english native }
              genres
              description(asHtml: false)
              coverImage { large extraLarge }
              bannerImage
              trailer { id site }
              studios(isMain: true) { nodes { name } }
            }
          }
        }
      `;
      const countryMap: Record<string, string | undefined> = {
        Manhwa: 'KR',
        Manhua: 'CN',
        Manga: 'JP',
        Donghua: 'CN',
      };
      const ANILIST_TAG_ONLY_GENRES = new Set([
        'isekai',
        'reincarnation',
        'cultivation',
        'martial arts',
        'historical',
        'seinen',
      ]);
      const variables: Record<string, any> = {
        page,
        type: feedType,
      };
      const isDarkFantasyQuery = genre.toLowerCase() === 'dark fantasy';
      if (genre && genre !== 'All') {
        if (isDarkFantasyQuery) {
          variables.genre = ['Fantasy', 'Horror'];
        } else if (ANILIST_TAG_ONLY_GENRES.has(genre.toLowerCase())) {
          variables.tag = [genre];
        } else {
          variables.genre = [genre];
        }
      }
      if (formatFilter && countryMap[formatFilter]) variables.country = countryMap[formatFilter];

      const isGenreFilteredAnime = feedType === 'ANIME' && Boolean(genre && genre !== 'All');
      const [aniRes, komikuRes] = await Promise.allSettled([
        fetch('https://graphql.anilist.co', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ query: aniQuery, variables }),
          signal: AbortSignal.timeout(5500),
        }),
        feedType === 'MANGA'
          ? fetch(`${SANKA_API_BASE}/comic/pustaka?page=${page}`, {
              signal: AbortSignal.timeout(4500),
            })
          : isGenreFilteredAnime
            ? Promise.resolve(new Response(null, { status: 204 }))
            : fetch(`${SANKA_API_BASE}/anime/complete-anime/page/${page}`, {
                signal: AbortSignal.timeout(4500),
              }),
      ]);

      const merged: MediaItem[] = [];
      const seenTitles = new Set<string>();

      if (aniRes.status === 'fulfilled' && aniRes.value.ok) {
        const aniJson: any = await aniRes.value.json();
        const pageData = aniJson?.data?.Page;
        if (pageData?.pageInfo && typeof pageData.pageInfo.hasNextPage === 'boolean') {
          hasNextPage = pageData.pageInfo.hasNextPage;
        }
        const rawList: any[] = Array.isArray(pageData?.media) ? pageData.media : [];
        for (const m of rawList) {
          const mapped = mapAniListMedia(m);
          if (
            genre &&
            genre !== 'All' &&
            (isDarkFantasyQuery || ANILIST_TAG_ONLY_GENRES.has(genre.toLowerCase())) &&
            !mapped.genres.some((g) => g.toLowerCase() === genre.toLowerCase())
          ) {
            mapped.genres = [genre, ...mapped.genres];
          }
          const key = mapped.title.toLowerCase();
          if (!seenTitles.has(key)) {
            seenTitles.add(key);
            merged.push(mapped);
          }
        }
      }

      if (komikuRes.status === 'fulfilled' && komikuRes.value.ok && komikuRes.value.status !== 204) {
        const kj: any = await komikuRes.value.json();
        if (feedType === 'MANGA') {
          const results: KomikuPustakaEntry[] = Array.isArray(kj?.results) ? kj.results : [];
          for (let i = 0; i < results.length; i++) {
            const mapped = mapKomikuPustakaItem(results[i], i);
            const key = mapped.title.toLowerCase();
            if (!seenTitles.has(key)) {
              seenTitles.add(key);
              merged.push(mapped);
            }
          }
        } else {
          const animeList: SankaHomeAnimeEntry[] = Array.isArray(kj?.data?.animeList)
            ? kj.data.animeList
            : [];
          for (let i = 0; i < animeList.length; i++) {
            const mapped = mapSankaAnimeCard(animeList[i], 'completed', i);
            const key = mapped.title.toLowerCase();
            if (!seenTitles.has(key)) {
              seenTitles.add(key);
              merged.push(mapped);
            }
          }
        }
      }

      items = merged;
    } catch {
      // keep resilient empty array with retryable page
    }

    res.json({
      type: feedType.toLowerCase(),
      page,
      hasMore: hasNextPage,
      items,
    });
  });

  // Super Admin Moderation, User Tiers & Payment Verification Store
  const SUPER_ADMIN_EMAIL = 'mashiyatcat@gmail.com';
  const SUPER_ADMIN_EMAILS = ['mashiyatcat@gmail.com', 'mashiyatuse@gmail.com'];
  const isServerSuperAdmin = (email?: string | null) =>
    Boolean(email && SUPER_ADMIN_EMAILS.includes(String(email).trim().toLowerCase()));
  const ADMIN_STATE_FILE = path.resolve(__dirname, '.soraka-admin-state.json');

  interface ManagedUserRecord {
    email: string;
    displayName: string;
    tier: 'free' | 'vip' | 'ultimate';
    status: 'active' | 'whitelisted' | 'blocked' | 'banned';
    lastSeenMs: number;
    note?: string;
  }

  interface PaymentRequestRecord {
    id: string;
    email: string;
    displayName: string;
    requestedTier: 'vip' | 'ultimate';
    billingCycle: 'monthly' | 'yearly';
    paymentMethod: 'bKash' | 'Nagad' | 'Card' | 'GooglePay';
    amountBdt: number;
    senderNumber: string;
    transactionId: string;
    status: 'pending' | 'approved' | 'rejected';
    createdAtMs: number;
    reviewedAtMs?: number;
    reviewNote?: string;
  }

  const adminStore: {
    users: Record<string, ManagedUserRecord>;
    payments: PaymentRequestRecord[];
    adConfig: AdNetworkConfig;
    adStats: AdStatsSummary;
    customizations: Record<string, UserCustomizationState>;
  } = {
    users: {
      [SUPER_ADMIN_EMAIL]: {
        email: SUPER_ADMIN_EMAIL,
        displayName: 'Mashiyat (Super Admin)',
        tier: 'ultimate',
        status: 'whitelisted',
        lastSeenMs: Date.now(),
        note: 'Root Super Admin',
      },
    },
    payments: [],
    adConfig: { ...DEFAULT_AD_CONFIG },
    adStats: {
      totalImpressions: 0,
      totalCompletedViews: 0,
      totalUnlocks: 0,
      lastUpdatedMs: Date.now(),
    },
    customizations: {},
  };

  try {
    if (fs.existsSync(ADMIN_STATE_FILE)) {
      const raw = JSON.parse(fs.readFileSync(ADMIN_STATE_FILE, 'utf-8'));
      if (raw?.users && typeof raw.users === 'object') {
        Object.assign(adminStore.users, raw.users);
      }
      if (Array.isArray(raw?.payments)) {
        adminStore.payments = raw.payments;
      }
      if (raw?.adConfig && typeof raw.adConfig === 'object') {
        adminStore.adConfig = sanitizeAdNetworkConfig(raw.adConfig);
      }
      if (raw?.adStats && typeof raw.adStats === 'object') {
        adminStore.adStats = {
          totalImpressions: Math.max(0, Number(raw.adStats.totalImpressions) || 0),
          totalCompletedViews: Math.max(0, Number(raw.adStats.totalCompletedViews) || 0),
          totalUnlocks: Math.max(0, Number(raw.adStats.totalUnlocks) || 0),
          lastUpdatedMs: Number(raw.adStats.lastUpdatedMs) || Date.now(),
        };
      }
      if (raw?.customizations && typeof raw.customizations === 'object') {
        for (const [k, v] of Object.entries(raw.customizations)) {
          adminStore.customizations[k] = sanitizeCustomizationState(v);
        }
      }
    }
  } catch {
    // Use initial store if unreadable
  }

  const persistAdminStore = () => {
    try {
      fs.writeFileSync(ADMIN_STATE_FILE, JSON.stringify(adminStore, null, 2), 'utf-8');
    } catch {
      // Cloud Run read-only FS fallback: in-memory continues smoothly
    }
  };

  const ensureManagedUser = (rawEmail: string, displayName?: string): ManagedUserRecord | null => {
    const email = String(rawEmail || '').trim().toLowerCase();
    if (!email || !email.includes('@')) return null;
    if (!adminStore.users[email]) {
      adminStore.users[email] = {
        email,
        displayName: String(displayName || email.split('@')[0]).slice(0, 60),
        tier: isServerSuperAdmin(email) ? 'ultimate' : 'free',
        status: isServerSuperAdmin(email) ? 'whitelisted' : 'active',
        lastSeenMs: Date.now(),
      };
      persistAdminStore();
    } else {
      adminStore.users[email].lastSeenMs = Date.now();
      if (displayName) {
        adminStore.users[email].displayName = String(displayName).slice(0, 60);
      }
      if (isServerSuperAdmin(email)) {
        adminStore.users[email].tier = 'ultimate';
        adminStore.users[email].status = 'whitelisted';
      }
    }
    return adminStore.users[email];
  };

  app.post('/api/users/heartbeat', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const displayName = req.body?.displayName ? String(req.body.displayName) : undefined;
    const record = ensureManagedUser(email, displayName);
    if (!record) {
      res.status(400).json({ error: 'Valid email required' });
      return;
    }
    const latestPending = adminStore.payments.find(
      (p) => p.email === email && p.status === 'pending'
    ) || null;
    res.json({ user: record, pendingPayment: latestPending });
  });

  app.get('/api/user/status', (req, res) => {
    const email = String(req.query.email || '').trim().toLowerCase();
    const displayName = req.query.displayName ? String(req.query.displayName) : undefined;
    const record = ensureManagedUser(email, displayName);
    if (!record) {
      res.json({
        status: 'active',
        tier: 'free',
        pendingPayment: null,
      });
      return;
    }
    const latestPending = adminStore.payments.find(
      (p) => p.email === email && p.status === 'pending'
    ) || null;
    res.json({
      status: record.status,
      tier: record.tier,
      pendingPayment: latestPending,
    });
  });

  app.post('/api/payments/submit', (req, res) => {
    const body = req.body || {};
    const email = String(body.email || '').trim().toLowerCase();
    const displayName = String(body.displayName || '').trim() || 'Soraka Viewer';
    const requestedTier = body.tier === 'ultimate' ? 'ultimate' : 'vip';
    const billingCycle = body.billingCycle === 'yearly' ? 'yearly' : 'monthly';
    const paymentMethod =
      body.paymentMethod === 'Nagad' ||
      body.paymentMethod === 'Card' ||
      body.paymentMethod === 'GooglePay'
        ? body.paymentMethod
        : 'bKash';
    const senderNumber = String(body.senderNumber || '').trim().slice(0, 40);
    const transactionId = String(body.transactionId || '').trim().slice(0, 64);

    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Please sign in with a valid email before submitting payment.' });
      return;
    }
    if (senderNumber.length < 4 || transactionId.length < 4) {
      res.status(400).json({
        error: 'Valid Sender Number / Account and Transaction ID (TrxID) are required for verification.',
      });
      return;
    }

    const userRecord = ensureManagedUser(email, displayName);
    if (userRecord && (userRecord.status === 'banned' || userRecord.status === 'blocked')) {
      res.status(403).json({ error: 'Account is suspended.' });
      return;
    }

    const expectedBdt =
      requestedTier === 'ultimate'
        ? billingCycle === 'yearly'
          ? 3990
          : 399
        : billingCycle === 'yearly'
          ? 1990
          : 199;

    const payment: PaymentRequestRecord = {
      id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      email,
      displayName,
      requestedTier,
      billingCycle,
      paymentMethod,
      amountBdt: expectedBdt,
      senderNumber,
      transactionId,
      status: 'pending',
      createdAtMs: Date.now(),
    };
    adminStore.payments.unshift(payment);
    if (adminStore.payments.length > 300) {
      adminStore.payments = adminStore.payments.slice(0, 300);
    }
    persistAdminStore();

    // Never auto-upgrade tier on submit — Super Admin verification is required!
    res.json({
      ok: true,
      payment,
      currentTier: userRecord?.tier || 'free',
    });
  });

  app.get('/api/ads/config', (_req, res) => {
    res.json({
      adConfig: adminStore.adConfig,
    });
  });

  app.post('/api/ads/track-view', (req, res) => {
    const body = req.body || {};
    const eventType = body.event === 'impression' ? 'impression' : 'complete';
    const rawKey = String(body.userKey || body.email || 'guest').trim().toLowerCase().slice(0, 120);
    const userKey = rawKey || 'guest';
    const itemKey = String(body.itemKey || '').trim().slice(0, 64);

    if (eventType === 'impression') {
      adminStore.adStats.totalImpressions += 1;
      adminStore.adStats.lastUpdatedMs = Date.now();
      persistAdminStore();
      res.json({ ok: true, stats: adminStore.adStats });
      return;
    }

    adminStore.adStats.totalCompletedViews += 1;
    adminStore.adStats.totalUnlocks += 1;
    adminStore.adStats.lastUpdatedMs = Date.now();

    const existing = adminStore.customizations[userKey] || {
      ...DEFAULT_USER_CUSTOMIZATION_STATE,
    };
    const nextCustomization = grantAdRewardUnlock(existing, itemKey);
    adminStore.customizations[userKey] = nextCustomization;
    persistAdminStore();

    res.json({
      ok: true,
      customization: nextCustomization,
      stats: adminStore.adStats,
    });
  });

  app.get('/api/customization', (req, res) => {
    const rawKey = String(req.query.userKey || req.query.email || 'guest').trim().toLowerCase().slice(0, 120);
    const userKey = rawKey || 'guest';
    const stored = adminStore.customizations[userKey] || {
      ...DEFAULT_USER_CUSTOMIZATION_STATE,
    };
    res.json({ customization: stored });
  });

  app.put('/api/customization', (req, res) => {
    const body = req.body || {};
    const rawKey = String(body.userKey || body.email || 'guest').trim().toLowerCase().slice(0, 120);
    const userKey = rawKey || 'guest';
    const isAdmin = isServerSuperAdmin(userKey);
    const prev = adminStore.customizations[userKey] || {
      ...DEFAULT_USER_CUSTOMIZATION_STATE,
    };
    const candidate = sanitizeCustomizationState(body.customization);
    const mergedUnlocked = Array.from(new Set([...(prev.unlockedItems || []), ...(candidate.unlockedItems || [])]));
    const safeMerged: UserCustomizationState = {
      ...candidate,
      unlockedItems: mergedUnlocked,
      adsWatchedCount: Math.max(prev.adsWatchedCount || 0, candidate.adsWatchedCount || 0),
      adCredits: Math.max(0, Number(candidate.adCredits) ?? prev.adCredits),
      updatedAtMs: Date.now(),
    };

    // Guard locked template/decoration/effect selection if user bypassed UI without watching ad
    const tplKey = `tpl:${safeMerged.siteTheme.templateId}`;
    if (
      safeMerged.siteTheme.templateId !== 'custom' &&
      !isCustomizationItemUnlocked(safeMerged, tplKey, isAdmin, adminStore.adConfig.vipSkipsAds)
    ) {
      safeMerged.siteTheme.templateId = prev.siteTheme.templateId;
    }
    const decKey = `dec:${safeMerged.discordProfile.avatarDecoration}`;
    if (!isCustomizationItemUnlocked(safeMerged, decKey, isAdmin, adminStore.adConfig.vipSkipsAds)) {
      safeMerged.discordProfile.avatarDecoration = prev.discordProfile.avatarDecoration;
    }
    const fxKey = `fx:${safeMerged.discordProfile.profileEffect}`;
    if (!isCustomizationItemUnlocked(safeMerged, fxKey, isAdmin, adminStore.adConfig.vipSkipsAds)) {
      safeMerged.discordProfile.profileEffect = prev.discordProfile.profileEffect;
    }
    safeMerged.discordProfile.badges = safeMerged.discordProfile.badges.filter((b) =>
      isCustomizationItemUnlocked(safeMerged, `badge:${b}`, isAdmin, adminStore.adConfig.vipSkipsAds)
    );
    if (safeMerged.discordProfile.badges.length === 0) {
      safeMerged.discordProfile.badges = ['early-supporter'];
    }

    adminStore.customizations[userKey] = safeMerged;
    persistAdminStore();
    res.json({ ok: true, customization: safeMerged });
  });

  app.post('/api/admin/ad-config', (req, res) => {
    const adminEmail = String(req.headers['x-admin-email'] || '').trim().toLowerCase();
    if (!isServerSuperAdmin(adminEmail)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    adminStore.adConfig = sanitizeAdNetworkConfig(req.body?.adConfig || req.body);
    persistAdminStore();
    res.json({ ok: true, adConfig: adminStore.adConfig, adStats: adminStore.adStats });
  });

  app.get('/api/admin/state', (req, res) => {
    const adminEmail = String(req.headers['x-admin-email'] || '').trim().toLowerCase();
    if (!isServerSuperAdmin(adminEmail)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const users = Object.values(adminStore.users).sort((a, b) => b.lastSeenMs - a.lastSeenMs);
    res.json({
      users,
      payments: adminStore.payments,
      activeParties: watchPartyRooms.size,
      activeCastSessions: castSessions.size,
      adConfig: adminStore.adConfig,
      adStats: adminStore.adStats,
    });
  });

  app.post('/api/admin/user-moderation', (req, res) => {
    const adminEmail = String(req.headers['x-admin-email'] || '').trim().toLowerCase();
    if (!isServerSuperAdmin(adminEmail)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const targetEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!targetEmail || !targetEmail.includes('@')) {
      res.status(400).json({ error: 'Valid target email required' });
      return;
    }
    const userRecord = ensureManagedUser(targetEmail, req.body?.displayName);
    if (!userRecord) {
      res.status(400).json({ error: 'Unable to update user' });
      return;
    }
    if (!isServerSuperAdmin(targetEmail)) {
      const nextStatus = req.body?.status;
      if (
        nextStatus === 'active' ||
        nextStatus === 'whitelisted' ||
        nextStatus === 'blocked' ||
        nextStatus === 'banned'
      ) {
        userRecord.status = nextStatus;
      }
      const nextTier = req.body?.tier;
      if (nextTier === 'free' || nextTier === 'vip' || nextTier === 'ultimate') {
        userRecord.tier = nextTier;
      }
      if (typeof req.body?.note === 'string') {
        userRecord.note = req.body.note.slice(0, 140);
      }
      persistAdminStore();
    }
    res.json({ ok: true, user: userRecord });
  });

  app.post('/api/admin/payment-review', (req, res) => {
    const adminEmail = String(req.headers['x-admin-email'] || '').trim().toLowerCase();
    if (!isServerSuperAdmin(adminEmail)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const paymentId = String(req.body?.paymentId || '').trim();
    const decision = req.body?.decision === 'approved' ? 'approved' : 'rejected';
    const reviewNote = typeof req.body?.reviewNote === 'string' ? req.body.reviewNote.slice(0, 140) : undefined;

    const payment = adminStore.payments.find((p) => p.id === paymentId);
    if (!payment) {
      res.status(404).json({ error: 'Payment request not found' });
      return;
    }
    payment.status = decision;
    payment.reviewedAtMs = Date.now();
    payment.reviewNote = reviewNote;

    const userRecord = ensureManagedUser(payment.email, payment.displayName);
    if (userRecord && decision === 'approved') {
      userRecord.tier = payment.requestedTier;
      if (userRecord.status === 'blocked' || userRecord.status === 'banned') {
        userRecord.status = 'active';
      }
    }
    persistAdminStore();
    res.json({ ok: true, payment, user: userRecord });
  });

  app.get('/api/apk-meta', (_req, res) => {
    try {
      const apkDir = path.resolve(__dirname, 'soraka.tv APK');
      const cfgPath = path.join(apkDir, 'soraka.config.json');
      if (!fs.existsSync(cfgPath)) {
        res.status(404).json({ error: 'APK project configuration not found' });
        return;
      }
      const config = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      const entries = collectDirectoryZipEntries(apkDir, 'soraka.tv APK');
      const apkPath = path.join(apkDir, 'soraka.tv.apk');
      const apkReady = fs.existsSync(apkPath);
      const apkSizeBytes = apkReady ? fs.statSync(apkPath).size : 0;
      res.json({
        available: true,
        apkReady,
        apkSizeBytes,
        apkDownloadUrl: '/api/download-apk',
        fileCount: entries.length,
        config,
        downloadUrl: '/api/download-apk-project',
      });
    } catch {
      res.status(500).json({ error: 'Failed to inspect APK project metadata' });
    }
  });

  app.get('/api/download-apk', (_req, res) => {
    try {
      const apkPath = path.resolve(__dirname, 'soraka.tv APK', 'soraka.tv.apk');
      if (!fs.existsSync(apkPath)) {
        res.status(404).json({ error: 'soraka.tv.apk binary is not built yet' });
        return;
      }
      const stat = fs.statSync(apkPath);
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', 'attachment; filename="soraka.tv.apk"');
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('Cache-Control', 'no-cache');
      fs.createReadStream(apkPath).pipe(res);
    } catch (err) {
      console.error('APK binary download failed:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to serve soraka.tv.apk' });
      }
    }
  });

  app.get('/api/download-apk-project', (_req, res) => {
    try {
      const apkDir = path.resolve(__dirname, 'soraka.tv APK');
      const entries = collectDirectoryZipEntries(apkDir, 'soraka.tv APK');
      if (entries.length === 0) {
        res.status(404).json({ error: 'soraka.tv APK project folder is empty' });
        return;
      }
      const zipBuffer = buildZipArchive(entries);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="soraka.tv-APK-project.zip"');
      res.setHeader('Content-Length', String(zipBuffer.length));
      res.send(zipBuffer);
    } catch (err) {
      console.error('APK project zip export failed:', err);
      res.status(500).json({ error: 'Failed to package soraka.tv APK project' });
    }
  });

  const isProduction = process.env.NODE_ENV === 'production';
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vitePromise = createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    vitePromise.catch((err) => {
      console.error('Failed to initialize Vite middleware:', err);
      process.exit(1);
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const vite = await vitePromise;
        const result = await vite.transformRequest('/@vite/client');
        if (result?.code) {
          const safeCode = result.code.replace(
            /const transport = normalizeModuleRunnerTransport\(\(\(\) => \{[\s\S]*?\}\)\(\)\);/,
            `const transport = normalizeModuleRunnerTransport({ async connect({ onMessage }) { onMessage({ type: 'connected' }); }, async disconnect() {}, send() {} });`
          );
          res.type('application/javascript').send(safeCode);
          return;
        }
      } catch {
        // Fall back to Vite middleware
      }
      next();
    });
    app.use((req, res, next) => {
      vitePromise
        .then((vite) => vite.middlewares(req, res, next))
        .catch(next);
    });
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }
}

startServer().catch((err) => {
  console.error('Failed to start soraka.tv server:', err);
  process.exit(1);
});
