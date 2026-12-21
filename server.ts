import express from 'express';
import fs from 'fs';
import https from 'https';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  SEED_COMPLETED_ANIME,
  SEED_MANGA_ITEMS,
  SEED_ONGOING_ANIME,
  WORLDWIDE_CATALOG,
} from './src/data/catalog.ts';
import type { Episode, MediaItem, MediaOrigin, MediaType, SankaProvider } from './src/types/media.ts';
import { filterAndRankMedia } from './src/utils/search.ts';
import { createTimedSearchCache, withSearchTimeBudget } from './src/utils/searchExperience.ts';
import dns from 'node:dns/promises';
import { Readable } from 'node:stream';
import {
  filterAndSortMatureItems,
  isGenuineMatureHubItem,
  isSafeMatureCatalogItem,
  type MatureHubTab,
  type MatureNewsCategory,
  type MatureNewsItem,
  type MatureSortOrder,
} from './src/utils/matureHub.ts';
import {
  applyAdminOverridesToItems,
  applyLiveCatalogToFeed,
  buildMediaItemFromOverride,
  findOverrideByTitle,
  sanitizeAdminCatalogOverride,
  toPublicCatalogOverride,
  toPublicOverridesMap,
  type AdminCatalogOverride,
  type CatalogRealtimeEvent,
} from './src/utils/adminCatalog.ts';
import {
  MAX_IMAGE_UPLOAD_BYTES,
  detectImageMagicMime,
  isPrivateOrReservedHost,
  isSafeImageSearchUrl,
  normalizeTraceMoeResults,
} from './src/utils/imageSearch.ts';
import {
  buildYoutubeMusicSearchUrl,
  isSafeAudioPreviewUrl,
  parseJikanThemeText,
  scoreItunesTrackMatch,
  type ItunesSongCandidate,
  type MusicTrackItem,
} from './src/utils/musicTracks.ts';
import { buildZipArchive, collectDirectoryZipEntries } from './src/utils/zipArchive.ts';
import {
  fetchAndParseOnlineSubtitle,
  searchOnlineSubtitles,
  synthesizeTtsAudioClip,
  translateSubtitleCues,
} from './src/utils/onlineSubtitleServer.ts';
import { EMPTY_SKIP_TIMES, parseAniSkipResponse, type EpisodeSkipTimes } from './src/utils/aniSkip.ts';
import {
  parseMangaPillChapterImagesHtml,
  parseMangaPillChapterListHtml,
  parseMangaPillSearchHtml,
  parseWeebCentralChapterImagesHtml,
  parseWeebCentralChapterListHtml,
  parseWeebCentralSearchHtml,
} from './src/utils/weebCentralMapper.ts';
import {
  expandTitleVariants,
  filterSearchNoiseAndDoujinshi,
  isBloggerVideoEmbedUrl,
  isBrokenEmbedPlayerHtml,
  isDoujinshiOrFanworkItem,
  isUncensoredOrAdultReleaseTitle,
  parseMangaKatanaChapterImagesHtml,
  parseMangaKatanaChapterListHtml,
  parseMangaKatanaSearchHtml,
  scoreCandidateAgainstVariants,
} from './src/utils/titleResolver.ts';
import {
  detectDubMirrorsFromQualities,
  type AudioTrackOption,
} from './src/utils/audioTrackEngine.ts';
import {
  extractComickImageUrls,
  isExplicitComickEntry,
  mapComickChapterList,
  mapComickSearchEntry,
  parseAnimeHeavenDetailHtml,
  parseAnimeHeavenGateHtml,
  parseAnimeHeavenSearchHtml,
  parseSamehadakuDirectDetailHtml,
  parseSamehadakuDirectEpisodeHtml,
  parseSamehadakuDirectSearchHtml,
  pickArchiveOrgEpisodeFile,
  scoreArchiveOrgDoc,
  scoreDailymotionEpisode,
} from './src/utils/globalProviders.ts';
import {
  buildAnimePreviewStills,
  buildMangaPreviewPanels,
  extractMalIdFromItem,
  isPreviewAllowedForMedia,
  type MediaPreviewStill,
  type RawAnimeStillCandidate,
} from './src/utils/scenePreviews.ts';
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
import { scoreStreamHostReliability } from './src/utils/streamFailover.ts';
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
import { registerCastService } from './server/castService.ts';
import {
  buildFullEpisodeSequence,
  type JikanEpisodeMeta,
} from './src/utils/episodeHelpers.ts';
import {
  buildAutomatedAnimeIntelligence,
  CURATED_ANIME_INTELLIGENCE,
  normalizeSeriesMatchKey,
  parseAnnRssNewsXml,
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
import {
  extractBearerToken,
  verifyFirebaseIdToken,
  verifySuperAdminRequest,
} from './src/utils/firebaseTokenVerifier.ts';
import {
  canAssignRole,
  canChangeUserStatus,
  canChangeUserTier,
  canManageAds,
  canReviewPayments,
  hasConsoleAccess,
  normalizeUserRole,
} from './src/utils/rbac.ts';
import type { UserRole } from './src/types/media.ts';
import {
  filterHomepageSfwItems,
  isAdultMediaItem,
  isAdultSearchIntent,
} from './src/utils/ageVerification.ts';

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
    aliases: Array.from(
      new Set(
        [
          raw.title?.romaji,
          raw.title?.english,
          ...(Array.isArray(raw.synonyms) ? raw.synonyms.slice(0, 6) : []),
        ]
          .map((x) => String(x || '').trim())
          .filter(Boolean)
      )
    ),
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
    isAdult:
      Boolean(raw.isAdult) ||
      (Array.isArray(raw.genres) && raw.genres.some((g: any) => /hentai|erotica/i.test(String(g)))),
    contentRating:
      Boolean(raw.isAdult) ||
      (Array.isArray(raw.genres) && raw.genres.some((g: any) => /hentai|erotica/i.test(String(g))))
        ? 'adult'
        : Array.isArray(raw.genres) && raw.genres.some((g: any) => /ecchi/i.test(String(g)))
          ? 'suggestive'
          : 'safe',
    externalUrl: raw.siteUrl || undefined,
  };
}

const aniListQueryCache = new Map<string, { expiresAt: number; items: MediaItem[] }>();
let aniListCooldownUntil = 0;

function isAniListCoolingDown(): boolean {
  return Date.now() < aniListCooldownUntil;
}

function noteAniListStatus(status: number): void {
  if (status === 429) {
    aniListCooldownUntil = Date.now() + 45 * 1000;
  }
}

async function queryAniList(
  query: string,
  onlyAnime = false,
  includeAdult = false
): Promise<MediaItem[]> {
  const trimmed = query.trim();
  if (!trimmed || isAniListCoolingDown()) return [];
  const cacheKey = `${onlyAnime ? 'A' : 'X'}:${includeAdult ? '18' : 'SFW'}:${trimmed.toLowerCase()}`;
  const cached = aniListQueryCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) return cached.items;

  const typeClause = onlyAnime ? ', type: ANIME' : '';
  const adultClause = includeAdult ? '' : ', isAdult: false';
  const gql = `
    query ($search: String) {
      Page(page: 1, perPage: 20) {
        media(search: $search, sort: [SEARCH_MATCH, POPULARITY_DESC]${adultClause}${typeClause}) {
          id
          idMal
          type
          format
          status
          isAdult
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
          synonyms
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
    signal: AbortSignal.timeout(5500),
  });

  noteAniListStatus(response.status);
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

async function queryKitsu(
  query: string,
  kind: 'anime' | 'manga' = 'anime',
  includeAdult = false
): Promise<MediaItem[]> {
  if (!query.trim()) return [];
  const url = `https://kitsu.io/api/edge/${kind}?filter[text]=${encodeURIComponent(query)}&page[limit]=14`;
  const response = await fetch(url, {
    headers: { Accept: 'application/vnd.api+json' },
    signal: AbortSignal.timeout(4500),
  });
  if (!response.ok) return [];
  const json: any = await response.json();
  const list = json?.data;
  if (!Array.isArray(list)) return [];

  const isReadable = kind === 'manga';
  const mapped: MediaItem[] = [];
  for (const raw of list) {
    const attrs = raw.attributes || {};
    const ageRating = String(attrs.ageRating || '').toUpperCase();
    const isAdult = Boolean(attrs.nsfw) || ageRating === 'R18';
    if (isAdult && !includeAdult) continue;

    const title =
      attrs.titles?.en ||
      attrs.titles?.en_jp ||
      attrs.canonicalTitle ||
      (isReadable ? 'Untitled Manga' : 'Untitled Anime');
    const subtype = String(attrs.subtype || '').toLowerCase();
    let mediaType: MediaType = isReadable ? 'Manga' : 'Anime';
    let origin: MediaOrigin = 'Japanese';
    if (isReadable) {
      if (subtype === 'manhwa') {
        mediaType = 'Manhwa';
        origin = 'Korean';
      } else if (subtype === 'manhua') {
        mediaType = 'Manhua';
        origin = 'Chinese';
      } else if (subtype === 'oel') {
        mediaType = 'Comic';
        origin = 'English';
      }
    } else if (subtype === 'movie') {
      mediaType = 'Movie';
    }

    const id = normalizeMediaId(`kitsu-${kind}-${raw.id}-${String(title).slice(0, 20)}`);
    const ytId = attrs.youtubeVideoId
      ? String(attrs.youtubeVideoId).trim().replace(/[^a-zA-Z0-9_-]/g, '')
      : undefined;
    const baseGenres = isAdult
      ? [isReadable ? 'Adult 18+' : 'Hentai', 'Erotica']
      : [isReadable ? mediaType : 'Anime', 'Adventure'];

    mapped.push({
      id,
      title: String(title),
      nativeTitle: attrs.titles?.ja_jp || undefined,
      aliases: [attrs.titles?.en_jp, attrs.canonicalTitle].filter(Boolean),
      mediaType,
      origin,
      year: Number(String(attrs.startDate || '2024').slice(0, 4)) || 2024,
      status: attrs.status === 'finished' ? 'Completed' : 'Ongoing',
      studioOrAuthor: 'Kitsu Worldwide',
      rating: attrs.averageRating ? Number((Number(attrs.averageRating) / 10).toFixed(1)) : 8.3,
      ratingCount: Number(attrs.userCount || 500),
      popularity: Number(attrs.userCount || 500),
      genres: baseGenres,
      synopsis: String(
        attrs.synopsis || `Worldwide ${mediaType.toLowerCase()} indexed via Kitsu.`
      ),
      coverUrl:
        attrs.posterImage?.large ||
        attrs.posterImage?.original ||
        attrs.posterImage?.medium ||
        `/api/artwork/${id}.svg`,
      bannerUrl:
        attrs.coverImage?.large ||
        attrs.posterImage?.large ||
        `/api/artwork/${id}.svg`,
      audioLanguages: isReadable ? [] : ['Japanese', 'English', 'Bangla'],
      subtitleLanguages: ['English', 'Bangla'],
      resolutions: isReadable ? [] : ['Auto', '1080p', '720p', '480p'],
      episodeCount: isReadable ? 0 : Number(attrs.episodeCount || 12),
      chapterCount: isReadable ? Number(attrs.chapterCount || 45) : 0,
      sourceLabel: 'Kitsu Worldwide',
      trailerYoutubeId: ytId,
      isAdult,
      contentRating: isAdult ? 'adult' : ageRating === 'R' ? 'suggestive' : 'safe',
    });
  }
  return mapped;
}

const shikimoriCache = new Map<string, { expiresAt: number; items: MediaItem[] }>();

function mapShikimoriEntry(raw: any, kind: 'animes' | 'mangas'): MediaItem {
  const isReadable = kind === 'mangas';
  const rawKind = String(raw?.kind || '').toLowerCase();
  let mediaType: MediaType = isReadable ? 'Manga' : 'Anime';
  let origin: MediaOrigin = 'Japanese';
  if (isReadable) {
    if (rawKind === 'manhwa') {
      mediaType = 'Manhwa';
      origin = 'Korean';
    } else if (rawKind === 'manhua') {
      mediaType = 'Manhua';
      origin = 'Chinese';
    } else {
      mediaType = 'Manga';
    }
  } else {
    if (rawKind === 'movie') mediaType = 'Movie';
    else mediaType = 'Anime';
  }

  const title = String(raw?.name || 'Untitled').trim();
  const id = normalizeMediaId(`mal-${isReadable ? 'm' : 'a'}-${raw?.id}-${title.slice(0, 20)}`);
  const rawOrigImg = String(raw?.image?.original || raw?.image?.preview || '').trim();
  const origImg = /missing_original|missing_preview|assets\/globals\/missing/i.test(rawOrigImg)
    ? ''
    : rawOrigImg;
  const fullImg = origImg
    ? origImg.startsWith('http')
      ? origImg
      : `https://shikimori.one${origImg}`
    : `/api/artwork/${id}.svg?title=${encodeURIComponent(title)}&mediaType=${encodeURIComponent(mediaType)}`;
  const ratingStr = String(raw?.rating || '').toLowerCase();
  const isAdult = ratingStr === 'rx';
  const isSuggestive = ratingStr === 'r_plus';
  const scoreNum = Number(raw?.score || 0);
  const year = Number(String(raw?.aired_on || raw?.released_on || '2024').slice(0, 4)) || 2024;
  const genres: string[] = [];
  if (isAdult) genres.push('Hentai', 'Adult 18+');
  else if (isSuggestive) genres.push('Ecchi');
  if (rawKind === 'doujin') genres.push('Doujinshi');
  if (genres.length === 0) genres.push(isReadable ? mediaType : 'Action', 'Adventure');

  return {
    id,
    title,
    aliases: raw?.russian ? [String(raw.russian)] : [],
    mediaType,
    origin,
    year,
    status:
      raw?.status === 'released'
        ? 'Completed'
        : raw?.status === 'anons'
          ? 'Upcoming'
          : 'Ongoing',
    studioOrAuthor: 'MyAnimeList / Shikimori',
    rating: scoreNum > 0 ? Number(scoreNum.toFixed(1)) : 8.2,
    ratingCount: 1500,
    popularity: scoreNum > 0 ? Math.round(scoreNum * 1200) : 6500,
    genres,
    synopsis: `${title} — Worldwide ${mediaType} indexed from MyAnimeList / Shikimori catalog.`,
    coverUrl: fullImg,
    bannerUrl: fullImg,
    audioLanguages: isReadable ? [] : ['Japanese', 'English', 'Bangla'],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: isReadable ? [] : ['Auto', '1080p', '720p', '480p'],
    episodeCount: isReadable ? 0 : Number(raw?.episodes || raw?.episodes_aired || 12) || 12,
    chapterCount: isReadable ? Number(raw?.chapters || 48) || 48 : 0,
    sourceLabel: 'MAL Worldwide',
    malId: Number(raw?.id) || undefined,
    isAdult,
    contentRating: isAdult ? 'adult' : isSuggestive ? 'suggestive' : 'safe',
    externalUrl: raw?.url ? `https://shikimori.one${raw.url}` : undefined,
  };
}

async function queryShikimori(
  query: string,
  kind: 'animes' | 'mangas',
  includeAdult = false
): Promise<MediaItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const cacheKey = `q:${kind}:${includeAdult ? '18' : 'SFW'}:${trimmed.toLowerCase()}`;
  const cached = shikimoriCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) return cached.items;

  try {
    const censoredParam = includeAdult ? '&censored=false' : '&censored=true';
    const url = `https://shikimori.one/api/${kind}?search=${encodeURIComponent(trimmed)}&limit=18&order=popularity${censoredParam}`;
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'soraka-tv/1.5 (Worldwide Anime & Manga Index)',
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) return [];
    const list: any = await response.json();
    if (!Array.isArray(list)) return [];
    const mapped = list
      .map((raw) => mapShikimoriEntry(raw, kind))
      .filter((item) => (includeAdult ? true : !item.isAdult));
    if (mapped.length > 0) {
      if (shikimoriCache.size > 400) shikimoriCache.clear();
      shikimoriCache.set(cacheKey, { expiresAt: Date.now() + 30 * 60 * 1000, items: mapped });
    }
    return mapped;
  } catch {
    return [];
  }
}

async function fetchShikimoriPopular(
  kind: 'animes' | 'mangas',
  page = 1,
  limit = 20,
  status?: 'ongoing' | 'released'
): Promise<MediaItem[]> {
  const cacheKey = `pop:${kind}:${page}:${limit}:${status || 'all'}`;
  const cached = shikimoriCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) return cached.items;
  try {
    const statusParam = status ? `&status=${status}` : '';
    const url = `https://shikimori.one/api/${kind}?order=popularity&censored=true&limit=${limit}&page=${page}${statusParam}`;
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'soraka-tv/1.5 (Worldwide Anime & Manga Index)',
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) return [];
    const list: any = await response.json();
    if (!Array.isArray(list)) return [];
    const mapped = filterHomepageSfwItems(list.map((raw) => mapShikimoriEntry(raw, kind)));
    if (mapped.length > 0) {
      if (shikimoriCache.size > 400) shikimoriCache.clear();
      shikimoriCache.set(cacheKey, { expiresAt: Date.now() + 20 * 60 * 1000, items: mapped });
    }
    return mapped;
  } catch {
    return [];
  }
}

const jikanTopCache = new Map<string, { expiresAt: number; items: MediaItem[] }>();

async function fetchJikanTop(
  kind: 'anime' | 'manga',
  page = 1,
  filter?: 'airing' | 'bypopularity' | 'publishing'
): Promise<MediaItem[]> {
  const safePage = Math.max(1, Math.min(50, Math.floor(page || 1)));
  const cacheKey = `jikan:${kind}:p${safePage}:${filter || 'all'}`;
  const cached = jikanTopCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) return cached.items;
  try {
    const filterParam = filter ? `&filter=${encodeURIComponent(filter)}` : '';
    const res = await fetch(
      `https://api.jikan.moe/v4/top/${kind}?page=${safePage}&limit=20&sfw=true${filterParam}`,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'soraka-tv/2.3 (Worldwide Anime & Manga Index)',
        },
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!res.ok) return [];
    const json: any = await res.json();
    const list: any[] = Array.isArray(json?.data) ? json.data : [];
    const isReadable = kind === 'manga';
    const mapped: MediaItem[] = filterHomepageSfwItems(
      list.map((raw): MediaItem => {
        const title = String(raw?.title_english || raw?.title || 'Untitled').trim();
        const rawType = String(raw?.type || '').toLowerCase();
        const mediaType: MediaType = isReadable
          ? rawType.includes('manhwa')
            ? 'Manhwa'
            : rawType.includes('manhua')
              ? 'Manhua'
              : 'Manga'
          : rawType === 'movie'
            ? 'Movie'
            : 'Anime';
        const origin: MediaOrigin =
          mediaType === 'Manhwa' ? 'Korean' : mediaType === 'Manhua' ? 'Chinese' : 'Japanese';
        const cover =
          raw?.images?.webp?.large_image_url ||
          raw?.images?.jpg?.large_image_url ||
          raw?.images?.jpg?.image_url ||
          '';
        const id = normalizeMediaId(`jikan-${isReadable ? 'm' : 'a'}-${raw?.mal_id || title}`);
        return {
          id,
          malId: Number(raw?.mal_id) || undefined,
          title,
          nativeTitle: raw?.title_japanese ? String(raw.title_japanese) : undefined,
          aliases: Array.isArray(raw?.titles)
            ? raw.titles.map((t: any) => String(t?.title || '')).filter(Boolean).slice(0, 5)
            : [],
          mediaType,
          origin,
          year: Number(raw?.year || raw?.aired?.prop?.from?.year || 2024) || 2024,
          status: raw?.airing || raw?.publishing ? 'Ongoing' : 'Completed',
          studioOrAuthor:
            (Array.isArray(raw?.studios) && raw.studios[0]?.name) ||
            (Array.isArray(raw?.authors) && raw.authors[0]?.name) ||
            'MAL Worldwide',
          rating: Number(raw?.score || 8.4) || 8.4,
          ratingCount: Number(raw?.scored_by || 1200) || 1200,
          popularity: Number(raw?.members || 5000) || 5000,
          genres: Array.isArray(raw?.genres)
            ? raw.genres.map((g: any) => String(g?.name || '')).filter(Boolean).slice(0, 5)
            : [isReadable ? mediaType : 'Action', 'Adventure'],
          synopsis: String(raw?.synopsis || `${title} — worldwide catalog entry.`).slice(0, 500),
          coverUrl: cover,
          bannerUrl: cover,
          audioLanguages: isReadable ? [] : ['Japanese', 'English', 'Bangla'],
          subtitleLanguages: ['English', 'Bangla'],
          resolutions: isReadable ? [] : ['Auto', '1080p', '720p'],
          episodeCount: isReadable ? 0 : Number(raw?.episodes || 12) || 12,
          chapterCount: isReadable ? Number(raw?.chapters || 48) || 48 : 0,
          sourceLabel: 'Jikan / MAL Worldwide',
          isAdult: false,
          contentRating: 'safe',
        };
      })
    );
    if (mapped.length > 0) {
      if (jikanTopCache.size > 200) jikanTopCache.clear();
      jikanTopCache.set(cacheKey, { expiresAt: Date.now() + 20 * 60 * 1000, items: mapped });
    }
    return mapped;
  } catch {
    return [];
  }
}

const SHIKIMORI_ANIME_GENRE_IDS: Record<string, number> = {
  seinen: 42,
  josei: 43,
  ecchi: 9,
  harem: 35,
  psychological: 40,
  thriller: 41,
  horror: 14,
  romance: 22,
  drama: 8,
  supernatural: 37,
  action: 1,
  comedy: 4,
  'slice of life': 36,
};

const SHIKIMORI_MANGA_GENRE_IDS: Record<string, number> = {
  seinen: 52,
  josei: 87,
  ecchi: 51,
  harem: 71,
  psychological: 67,
  thriller: 81,
  horror: 80,
  romance: 62,
  drama: 50,
  supernatural: 48,
  action: 56,
  comedy: 49,
  'slice of life': 54,
};

async function fetchShikimoriByGenre(
  kind: 'animes' | 'mangas',
  genreName: string,
  limit = 20,
  order: 'popularity' | 'ranked' | 'aired_on' = 'popularity',
  page = 1,
  ratingFilter: 'r_plus' | 'r_plus,r' | 'r_plus,r,pg_13' = 'r_plus,r,pg_13',
  statusFilter?: 'ongoing' | 'anons'
): Promise<MediaItem[]> {
  const key = genreName.trim().toLowerCase();
  const genreId = kind === 'animes' ? SHIKIMORI_ANIME_GENRE_IDS[key] : SHIKIMORI_MANGA_GENRE_IDS[key];
  if (!genreId) return [];
  const safePage = Math.max(1, Math.min(250, Math.floor(page || 1)));
  const statusPart = statusFilter ? `:st=${statusFilter}` : '';
  const cacheKey = `genre:${kind}:${genreId}:${ratingFilter}:${order}:${limit}:p${safePage}${statusPart}`;
  const cached = shikimoriCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) return cached.items;

  try {
    const ratingParam = kind === 'animes' ? `&rating=${ratingFilter}` : '';
    const statusParam = statusFilter ? `&status=${statusFilter}` : '';
    const url = `https://shikimori.one/api/${kind}?genre=${genreId}&order=${order}&limit=${limit}&page=${safePage}&censored=true${ratingParam}${statusParam}`;
    const headers = {
      Accept: 'application/json',
      'User-Agent': 'soraka-tv/2.1 (Worldwide Anime & Manga Index)',
    };
    let response = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(4500),
    });
    if (response.status === 429) {
      await new Promise((r) => setTimeout(r, 420));
      response = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(4500),
      });
    }
    if (!response.ok) return [];
    const list: any = await response.json();
    if (!Array.isArray(list)) return [];
    const prettyGenre = genreName.charAt(0).toUpperCase() + genreName.slice(1).toLowerCase();
    const isStrictRPlusAnime = kind === 'animes' && ratingFilter === 'r_plus';
    const mapped = list
      .map((raw, idx) => {
        const item = mapShikimoriEntry(raw, kind);
        const genres = Array.isArray(item.genres) ? [...item.genres] : [];
        if (!genres.some((g) => g.toLowerCase() === key)) {
          genres.unshift(prettyGenre);
        }
        if (isStrictRPlusAnime && !genres.some((g) => g.toLowerCase() === 'ecchi' || g.toLowerCase() === 'harem')) {
          genres.push('Ecchi');
        }
        const rankPopularity =
          order === 'popularity' && isStrictRPlusAnime
            ? 13200 - (safePage - 1) * 400 - idx * 30
            : item.popularity;
        return {
          ...item,
          genres,
          popularity: rankPopularity,
          contentRating:
            item.isAdult === true
              ? 'adult'
              : isStrictRPlusAnime
                ? 'suggestive'
                : item.contentRating,
        } as MediaItem;
      })
      .filter((item) => isSafeMatureCatalogItem(item));
    if (mapped.length > 0) {
      if (shikimoriCache.size > 600) shikimoriCache.clear();
      shikimoriCache.set(cacheKey, { expiresAt: Date.now() + 20 * 60 * 1000, items: mapped });
    }
    return mapped;
  } catch {
    return [];
  }
}

async function fetchShikimoriByRating(
  kind: 'animes' | 'mangas',
  ratingFilter: 'r_plus' | 'r_plus,r' = 'r_plus',
  limit = 30,
  order: 'popularity' | 'ranked' | 'aired_on' = 'popularity',
  page = 1,
  statusFilter?: 'ongoing' | 'anons'
): Promise<MediaItem[]> {
  const safePage = Math.max(1, Math.min(250, Math.floor(page || 1)));
  const statusPart = statusFilter ? `:st=${statusFilter}` : '';
  const cacheKey = `rating:${kind}:${ratingFilter}:${order}:${limit}:p${safePage}${statusPart}`;
  const cached = shikimoriCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) return cached.items;

  try {
    const ratingParam = kind === 'animes' ? `&rating=${ratingFilter}` : '';
    const statusParam = statusFilter ? `&status=${statusFilter}` : '';
    const url = `https://shikimori.one/api/${kind}?order=${order}&limit=${limit}&page=${safePage}&censored=true${ratingParam}${statusParam}`;
    const headers = {
      Accept: 'application/json',
      'User-Agent': 'soraka-tv/2.1 (Worldwide Anime & Manga Index)',
    };
    let response = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(4500),
    });
    if (response.status === 429) {
      await new Promise((r) => setTimeout(r, 420));
      response = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(4500),
      });
    }
    if (!response.ok) return [];
    const list: any = await response.json();
    if (!Array.isArray(list)) return [];
    const isStrictRPlusAnime = kind === 'animes' && ratingFilter === 'r_plus';
    const mapped = list
      .map((raw, idx) => {
        const item = mapShikimoriEntry(raw, kind);
        const genres = Array.isArray(item.genres) ? [...item.genres] : [];
        if (isStrictRPlusAnime && !genres.some((g) => g.toLowerCase() === 'ecchi')) {
          genres.push('Ecchi');
        }
        const rankPopularity =
          order === 'popularity' && isStrictRPlusAnime
            ? 11400 - (safePage - 1) * 400 - idx * 30
            : item.popularity;
        return {
          ...item,
          genres,
          popularity: rankPopularity,
          contentRating:
            item.isAdult === true
              ? 'adult'
              : isStrictRPlusAnime
                ? 'suggestive'
                : item.contentRating,
        } as MediaItem;
      })
      .filter((item) => isSafeMatureCatalogItem(item));
    if (mapped.length > 0) {
      if (shikimoriCache.size > 600) shikimoriCache.clear();
      shikimoriCache.set(cacheKey, { expiresAt: Date.now() + 20 * 60 * 1000, items: mapped });
    }
    return mapped;
  } catch {
    return [];
  }
}

async function queryMangaDex(query: string, includeAdult = false): Promise<MediaItem[]> {
  if (!query.trim()) return [];
  const ratingParams = includeAdult
    ? 'contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica&contentRating[]=pornographic'
    : 'contentRating[]=safe&contentRating[]=suggestive';
  const url = `https://api.mangadex.org/manga?title=${encodeURIComponent(query)}&limit=16&includes[]=cover_art&includes[]=author&${ratingParams}`;
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/1.5' },
    signal: AbortSignal.timeout(4500),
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

    const mdRating = String(attrs.contentRating || 'safe').toLowerCase();
    const isAdult = mdRating === 'erotica' || mdRating === 'pornographic';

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
          .slice(0, 6)
      : ['Action'];
    if (isAdult && !genres.some((g: string) => /erotica|hentai|adult|18\+/i.test(g))) {
      genres.unshift(mdRating === 'pornographic' ? 'Adult 18+' : 'Erotica');
    }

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
      isAdult,
      contentRating: isAdult ? 'adult' : mdRating === 'suggestive' ? 'suggestive' : 'safe',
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
  const defaultJsonParser = express.json();
  app.use((req, res, next) => {
    if (req.path === '/api/image-search') return next();
    return defaultJsonParser(req, res, next);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, status: 'ok', app: 'soraka.tv' });
  });

  const aniImageFallbackCache = new Map<
    string,
    { expiresAt: number; value: { buffer: Buffer<ArrayBuffer>; contentType: string } | null }
  >();
  const proxiedImageByteCache = new Map<
    string,
    { expiresAt: number; buffer: Buffer<ArrayBuffer>; contentType: string }
  >();

  const tryFetchImage = async (
    fetchUrl: string,
    withReferer?: string,
    useApiUa = false,
    timeoutMs = 11000
  ): Promise<{ buffer: Buffer<ArrayBuffer>; contentType: string } | null> => {
    try {
      const mangaDexUrl = /mangadex\./i.test(fetchUrl);
      const headers: Record<string, string> = {
        'User-Agent':
          mangaDexUrl || useApiUa
            ? 'soraka-tv/2.1 (https://soraka.tv)'
            : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      };
      if (withReferer) {
        headers.Referer = withReferer;
      }
      const upstream = await fetch(fetchUrl, {
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!upstream.ok) return null;
      const contentType = String(upstream.headers.get('content-type') || 'image/jpeg').toLowerCase();
      if (!contentType.startsWith('image/') && !contentType.includes('octet-stream')) {
        return null;
      }
      const buffer = Buffer.from(await upstream.arrayBuffer());
      if (!isValidImageBuffer(buffer, contentType)) return null;
      return { buffer, contentType };
    } catch {
      return null;
    }
  };

  const resolveVerifiedArtworkBuffer = async (
    rawTitleHint: string,
    rawMediaType = ''
  ): Promise<{ buffer: Buffer<ArrayBuffer>; contentType: string } | null> => {
    const cleanTitle =
      cleanEpisodeTitleForArtworkLookup(rawTitleHint) || cleanSankaTitle(rawTitleHint);
    if (!cleanTitle || cleanTitle === 'Untitled Anime' || cleanTitle.length < 2 || /^\d+$/.test(cleanTitle)) {
      return null;
    }
    const lowerType = String(rawMediaType || '').trim().toLowerCase();
    const preferMangaLookup = ['manga', 'manhwa', 'manhua', 'comic'].includes(lowerType);
    const cacheKey = `${preferMangaLookup ? 'M' : 'A'}:${cleanTitle.toLowerCase()}`;
    const cached = aniImageFallbackCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.value;
    }

    const queries = buildProgressiveTitleQueries(cleanTitle);
    let resolved: { buffer: Buffer<ArrayBuffer>; contentType: string } | null = null;
    const aniTypeArg = preferMangaLookup ? ', type: MANGA' : lowerType ? ', type: ANIME' : '';

    // 1. Progressive strictly scored AniList lookup (supports 18+ titles without overwriting unrelated series)
    if (!isAniListCoolingDown()) {
      for (const q of queries) {
        try {
          const aniRes = await fetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({
              query: `query ($search: String) { Page(page: 1, perPage: 6) { media(search: $search, sort: SEARCH_MATCH${aniTypeArg}) { title { romaji english native } synonyms coverImage { extraLarge large } bannerImage } } }`,
              variables: { search: q },
            }),
            signal: AbortSignal.timeout(4000),
          });
          noteAniListStatus(aniRes.status);
          if (!aniRes.ok) {
            if (aniRes.status === 429) break;
            continue;
          }
          const aniJson: any = await aniRes.json();
          const list = (Array.isArray(aniJson?.data?.Page?.media) ? aniJson.data.Page.media : []).filter(
            (c: any) => !isDoujinshiOrFanworkItem({ title: c?.title?.romaji || c?.title?.english || '' })
          );
          const picked = pickBestArtworkCandidate(
            cleanTitle,
            list,
            (c: any) => [
              c?.title?.romaji,
              c?.title?.english,
              c?.title?.native,
              ...(Array.isArray(c?.synonyms) ? c.synonyms : []),
            ],
            62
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
    }

    // 2. Kitsu fallback lookup (prioritizes matching media type first)
    if (!resolved) {
      const kitsuKinds = preferMangaLookup ? (['manga', 'anime'] as const) : (['anime', 'manga'] as const);
      for (const kind of kitsuKinds) {
        if (resolved) break;
        for (const q of queries.slice(0, 3)) {
          try {
            const kRes = await fetch(
              `https://kitsu.io/api/edge/${kind}?filter[text]=${encodeURIComponent(q)}&page[limit]=6`,
              {
                headers: { Accept: 'application/vnd.api+json' },
                signal: AbortSignal.timeout(4000),
              }
            );
            if (!kRes.ok) continue;
            const kJson: any = await kRes.json();
            const list = (Array.isArray(kJson?.data) ? kJson.data : []).filter(
              (c: any) => !isDoujinshiOrFanworkItem({ title: c?.attributes?.canonicalTitle || '' })
            );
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
              62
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
    }

    // 3. Jikan v4 (MyAnimeList direct) fallback lookup
    if (!resolved) {
      const jikanKinds = preferMangaLookup ? (['manga', 'anime'] as const) : (['anime', 'manga'] as const);
      for (const kind of jikanKinds) {
        if (resolved) break;
        for (const q of queries.slice(0, 2)) {
          try {
            const jRes = await fetch(
              `https://api.jikan.moe/v4/${kind}?q=${encodeURIComponent(q)}&limit=6`,
              {
                headers: { Accept: 'application/json' },
                signal: AbortSignal.timeout(4000),
              }
            );
            if (!jRes.ok) continue;
            const jJson: any = await jRes.json();
            const list = (Array.isArray(jJson?.data) ? jJson.data : []).filter(
              (c: any) => !isDoujinshiOrFanworkItem({ title: c?.title || c?.title_english || '' })
            );
            const picked = pickBestArtworkCandidate(
              cleanTitle,
              list,
              (c: any) => [
                c?.title,
                c?.title_english,
                c?.title_japanese,
                ...(Array.isArray(c?.title_synonyms) ? c.title_synonyms : []),
              ],
              62
            );
            const jUrl =
              picked?.item?.images?.webp?.large_image_url ||
              picked?.item?.images?.jpg?.large_image_url ||
              picked?.item?.images?.jpg?.image_url ||
              '';
            if (jUrl && !/qm_50|questionmark/i.test(jUrl)) {
              const fetched = await tryFetchImage(jUrl, 'https://myanimelist.net/');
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
    }

    // 4. Shikimori / MyAnimeList artwork rescue (includes uncensored/18+ via censored=false)
    if (!resolved) {
      const shikiKinds = preferMangaLookup ? (['mangas', 'animes'] as const) : (['animes', 'mangas'] as const);
      for (const kind of shikiKinds) {
        if (resolved) break;
        for (const q of queries.slice(0, 3)) {
          try {
            const sRes = await fetch(
              `https://shikimori.one/api/${kind}?search=${encodeURIComponent(q)}&limit=6&censored=false`,
              {
                headers: {
                  Accept: 'application/json',
                  'User-Agent': 'soraka-tv/2.1',
                },
                signal: AbortSignal.timeout(4000),
              }
            );
            if (!sRes.ok) continue;
            const list: any = await sRes.json();
            if (!Array.isArray(list) || list.length === 0) continue;
            const filteredList = list.filter(
              (c: any) => !isDoujinshiOrFanworkItem({ title: c?.name || '' })
            );
            const picked = pickBestArtworkCandidate(
              cleanTitle,
              filteredList,
              (c: any) => [c?.name, c?.russian],
              60
            );
            const rawImg = picked?.item?.image?.original || picked?.item?.image?.preview || '';
            if (/missing_original|missing_preview|assets\/globals\/missing/i.test(rawImg)) continue;
            const fullUrl = rawImg
              ? rawImg.startsWith('http')
                ? rawImg
                : `https://shikimori.one${rawImg}`
              : '';
            if (fullUrl) {
              const fetched = await tryFetchImage(fullUrl, 'https://shikimori.one/');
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
    }

    if (aniImageFallbackCache.size > 300) aniImageFallbackCache.clear();
    aniImageFallbackCache.set(cacheKey, {
      expiresAt: Date.now() + (resolved ? 6 * 60 * 60 * 1000 : 2 * 60 * 1000),
      value: resolved,
    });
    return resolved;
  };

  app.get('/api/artwork/:id.svg', async (req, res) => {
    const id = normalizeMediaId(req.params.id);
    const titleHint = typeof req.query.title === 'string' ? req.query.title.trim() : '';
    const mediaTypeHint = typeof req.query.mediaType === 'string' ? req.query.mediaType.trim() : '';
    const lookupTitle = titleHint || WORLDWIDE_CATALOG.find((m) => m.id === id)?.title || '';

    if (lookupTitle && req.query.strictSvg !== '1') {
      const realArtwork = await resolveVerifiedArtworkBuffer(lookupTitle, mediaTypeHint);
      if (realArtwork) {
        res.setHeader('Content-Type', realArtwork.contentType);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.send(realArtwork.buffer);
        return;
      }
    }

    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(renderArtworkSvg(id, titleHint || undefined));
  });

  app.get('/api/panel/:mediaId/:chapter/:page.svg', (req, res) => {
    const mediaId = normalizeMediaId(req.params.mediaId);
    const chapter = Math.max(1, Number(req.params.chapter) || 1);
    const page = Math.max(1, Number(req.params.page) || 1);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(renderMangaPanelSvg(mediaId, chapter, page));
  });

  const handleImageProxy = async (req: express.Request, res: express.Response) => {
    const targetUrl = String(req.query.url || '').trim();
    if (!isAllowedProxyTarget(targetUrl)) {
      res.status(400).send('Invalid image URL');
      return;
    }

    const rawTitle = String(req.query.title || '').trim();
    const rawMediaType = String(req.query.mediaType || '').trim().toLowerCase();
    const byteCacheKey = rawTitle
      ? `${targetUrl}::${rawTitle.toLowerCase()}::${rawMediaType}`
      : targetUrl;

    const cachedBytes = proxiedImageByteCache.get(byteCacheKey);
    if (cachedBytes && Date.now() < cachedBytes.expiresAt) {
      res.setHeader('Content-Type', cachedBytes.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.send(cachedBytes.buffer);
      return;
    }

    const isMangaDexHost = /mangadex\./i.test(targetUrl);
    const referer = isMangaDexHost
      ? 'https://mangadex.org/'
      : /komiku\./i.test(targetUrl)
        ? 'https://komiku.org/'
        : /otakudesu\./i.test(targetUrl)
          ? 'https://otakudesu.blog/'
          : /samehadaku\./i.test(targetUrl)
            ? 'https://samehadaku.care/'
            : /weebcentral\.|planeptune\.us|compsci88\.com|lowee\.us|leanbox\.us|lastation\.us/i.test(targetUrl)
              ? 'https://weebcentral.com/'
              : /mangapill\.|readdetectiveconan\.com/i.test(targetUrl)
                ? 'https://mangapill.com/'
                : /mangakatana\.|mkcdn\./i.test(targetUrl)
                  ? 'https://mangakatana.com/'
                  : /anilist\./i.test(targetUrl)
                    ? 'https://anilist.co/'
                    : /kitsu\./i.test(targetUrl)
                      ? 'https://kitsu.app/'
                      : undefined;

    const looksLikeNoImage =
      /\/noimage\.(jpe?g|png|webp)|missing_original|missing_preview|missing_x|assets\/globals\/missing|placeholder/i.test(
        targetUrl
      );

    try {
      let result: { buffer: Buffer<ArrayBuffer>; contentType: string } | null = looksLikeNoImage
        ? null
        : await tryFetchImage(targetUrl, referer, isMangaDexHost, 11000);
      // MangaDex thumbnail (.512.jpg / .256.jpg) -> original full cover fallback
      if (!result && !looksLikeNoImage && isMangaDexHost && /\.(?:512|256)\.jpg$/i.test(targetUrl)) {
        const origCoverUrl = targetUrl.replace(/\.(?:512|256)\.jpg$/i, '');
        result = await tryFetchImage(origCoverUrl, 'https://mangadex.org/', true, 11000);
      }
      if (!result && !looksLikeNoImage && referer) {
        result = await tryFetchImage(targetUrl, undefined, false, 11000);
      }
      if (!result && !looksLikeNoImage && !isMangaDexHost) {
        result = await tryFetchImage(targetUrl, undefined, true, 11000);
      }
      if (!result && !looksLikeNoImage && /komiku\./i.test(targetUrl)) {
        result = await tryFetchImage(
          `https://www.sankavollerei.web.id/comic/proxy?url=${encodeURIComponent(targetUrl)}`,
          undefined,
          false,
          11000
        );
      }
      const isStrictMangaPage = req.query.strict === '1';
      if (!result && !isStrictMangaPage && rawTitle.length >= 2 && !/^\d+$/.test(rawTitle)) {
        result = await resolveVerifiedArtworkBuffer(rawTitle, rawMediaType);
      }
      if (result && result.buffer.byteLength <= 1536 * 1024) {
        if (proxiedImageByteCache.size >= 140) proxiedImageByteCache.clear();
        proxiedImageByteCache.set(byteCacheKey, {
          expiresAt: Date.now() + 10 * 60 * 1000,
          buffer: result.buffer,
          contentType: result.contentType,
        });
      }
      if (!result) {
        if (isStrictMangaPage) {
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
        const svg = renderArtworkSvg(normalizeMediaId(cleanTitle), cleanTitle);
        res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=1800');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.status(200).send(svg);
        return;
      }
      res.setHeader('Content-Type', result.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.send(result.buffer);
    } catch {
      if (req.query.strict === '1') {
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

  const videoPlaylistCache = createTimedSearchCache<string>(120, 20 * 1000);

  app.get('/api/video-proxy', async (req, res) => {
    const targetUrl = String(req.query.url || '').trim();
    const refHint = String(req.query.ref || '').trim();
    if (!isAllowedProxyTarget(targetUrl)) {
      res.status(400).send('Invalid video URL');
      return;
    }

    const isLikelyPlaylist = /\.m3u8(\?|$)/i.test(targetUrl);
    if (isLikelyPlaylist && !req.headers.range) {
      const cachedPlaylist = videoPlaylistCache.get(targetUrl);
      if (cachedPlaylist) {
        res.status(200);
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('X-Accel-Buffering', 'no');
        res.setHeader('Cache-Control', 'public, max-age=15');
        res.send(cachedPlaylist);
        return;
      }
    }

    const upstreamController = new AbortController();
    let connectTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      upstreamController.abort();
    }, 8500);
    let clientAborted = false;

    const handleClose = () => {
      if (!res.writableFinished) {
        clientAborted = true;
        upstreamController.abort();
      }
    };
    res.on('close', handleClose);

    try {
      const headers: Record<string, string> = {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: '*/*',
        Connection: 'keep-alive',
      };
      if (refHint && isAllowedProxyTarget(refHint) && !/googlevideo\.com/i.test(targetUrl)) {
        headers.Referer = refHint;
      } else if (/animeheaven\.me/i.test(targetUrl)) {
        headers.Referer = 'https://animeheaven.me/';
      }
      if (typeof req.headers.range === 'string') {
        headers.Range = req.headers.range;
      }

      const fetchWithRetry = async (): Promise<Response> => {
        try {
          const first = await fetch(targetUrl, {
            headers,
            signal: upstreamController.signal,
          });
          if ((first.status === 502 || first.status === 503 || first.status === 504) && !clientAborted) {
            first.body?.cancel().catch(() => {});
            await new Promise((r) => setTimeout(r, 180));
            return fetch(targetUrl, {
              headers,
              signal: upstreamController.signal,
            });
          }
          return first;
        } catch (err) {
          if (clientAborted) throw err;
          await new Promise((r) => setTimeout(r, 180));
          return fetch(targetUrl, {
            headers,
            signal: upstreamController.signal,
          });
        }
      };

      const upstream = await fetchWithRetry();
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
        /mpegurl|m3u8/i.test(contentType) || isLikelyPlaylist;

      if (!isM3u8 && /(?:text\/html|application\/json)/i.test(contentType)) {
        upstream.body?.cancel().catch(() => {});
        res.status(502).send('Upstream did not return a valid video stream');
        return;
      }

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
        videoPlaylistCache.set(targetUrl, rewritten);
        res.status(200);
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('X-Accel-Buffering', 'no');
        res.setHeader('Cache-Control', 'public, max-age=15');
        res.send(rewritten);
        return;
      }

      res.status(upstream.status);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');
      res.setHeader('X-Accel-Buffering', 'no');
      const etag = upstream.headers.get('etag');
      if (etag) res.setHeader('ETag', etag);
      const contentLength = upstream.headers.get('content-length');
      if (contentLength) res.setHeader('Content-Length', contentLength);
      const contentRange = upstream.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);
      res.setHeader('Cache-Control', 'public, max-age=600, stale-while-revalidate=60');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

      if (!upstream.body) {
        res.end();
        return;
      }
      res.flushHeaders?.();
      const nodeStream = Readable.fromWeb(upstream.body as any);
      let idleStallTimer: ReturnType<typeof setTimeout> | null = null;
      const resetIdleStallTimer = () => {
        if (idleStallTimer) clearTimeout(idleStallTimer);
        idleStallTimer = setTimeout(() => {
          clientAborted = true;
          upstreamController.abort();
          if (!nodeStream.destroyed) nodeStream.destroy(new Error('Upstream stream stalled'));
        }, 9500);
      };
      const clearIdleStallTimer = () => {
        if (idleStallTimer) {
          clearTimeout(idleStallTimer);
          idleStallTimer = null;
        }
      };
      const cleanupStream = () => {
        clearIdleStallTimer();
        if (!nodeStream.destroyed) nodeStream.destroy();
      };
      resetIdleStallTimer();
      nodeStream.on('data', resetIdleStallTimer);
      res.once('close', cleanupStream);
      await new Promise<void>((resolve) => {
        nodeStream.once('end', () => {
          clearIdleStallTimer();
          resolve();
        });
        nodeStream.once('error', () => {
          clearIdleStallTimer();
          if (!res.writableEnded) res.end();
          resolve();
        });
        nodeStream.pipe(res);
      });
      res.off('close', cleanupStream);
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

    res.json({ youtubeVideoId: '', videoTitle: '', alternateVideoIds: [] });
    return;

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
        const [, jsonStr] = html.match(/var ytInitialData = (\{.*?\});<\/script>/) || [];
        if (!jsonStr) continue;
        try {
          const ytData = JSON.parse(jsonStr);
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
    mediaKind: 'ANIME' | 'MANGA' = 'ANIME',
    includeAdult = false
  ): Promise<MediaItem[]> {
    if (items.length === 0) return items;

    const adultClause = includeAdult ? '' : ', isAdult: false';

    const enrichBatch = async (batch: MediaItem[]): Promise<MediaItem[]> => {
      if (batch.length === 0) return batch;
      try {
        const varDecls = batch.map((_, idx) => `$s${idx}: String`).join(', ');
        const fields = batch
          .map(
            (_, idx) => `
            q${idx}: Page(page: 1, perPage: 4) {
              media(search: $s${idx}, type: ${mediaKind}, sort: SEARCH_MATCH${adultClause}) {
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
              64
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
                  media(search: $r${j}, type: ${mediaKind}, sort: SEARCH_MATCH${adultClause}) {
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
                  64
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
                    64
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

        // Final Shikimori (MyAnimeList) artwork rescue with strict progressive title matching
        const stillBlockedFinal = enriched
          .map((it, idx) => (isBlockedSourceImageUrl(it.coverUrl) ? idx : -1))
          .filter((idx) => idx >= 0)
          .slice(0, 8);

        if (stillBlockedFinal.length > 0) {
          const shikiKind = mediaKind === 'MANGA' ? 'mangas' : 'animes';
          await Promise.all(
            stillBlockedFinal.map(async (origIdx) => {
              const target = enriched[origIdx];
              const queries = buildProgressiveTitleQueries(target.title);
              for (const q of queries.slice(0, 2)) {
                try {
                  const sRes = await fetch(
                    `https://shikimori.one/api/${shikiKind}?search=${encodeURIComponent(q)}&limit=5&censored=true`,
                    {
                      headers: {
                        Accept: 'application/json',
                        'User-Agent': 'soraka-tv/1.5',
                      },
                      signal: AbortSignal.timeout(3000),
                    }
                  );
                  if (!sRes.ok) continue;
                  const list: any = await sRes.json();
                  if (!Array.isArray(list) || list.length === 0) continue;
                  const picked = pickBestArtworkCandidate(
                    target.title,
                    list,
                    (h: any) => [h?.name, h?.russian],
                    44
                  );
                  const hit = picked?.item;
                  const rawImg = hit?.image?.original || hit?.image?.preview || '';
                  const malImg = rawImg
                    ? rawImg.startsWith('http')
                      ? rawImg
                      : `https://shikimori.one${rawImg}`
                    : '';
                  if (malImg) {
                    const scoreNum = Number(hit?.score || 0);
                    enriched[origIdx] = mergeAniListEnrichment(target, {
                      coverUrl: malImg,
                      bannerUrl: malImg,
                      rating: scoreNum > 0 ? Number(scoreNum.toFixed(1)) : undefined,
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
        headers: { Accept: 'application/json', 'User-Agent': BROWSER_UA },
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

  async function fetchSamehadakuDirectSearch(query: string): Promise<MediaItem[]> {
    const clean = query.trim();
    if (clean.length < 2) return [];
    try {
      const res = await fetch(`https://v1.samehadaku.si/?s=${encodeURIComponent(clean)}`, {
        headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' },
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) return [];
      const hits = parseSamehadakuDirectSearchHtml(await res.text());
      return hits.slice(0, 8).map((h, idx) => ({
        id: normalizeMediaId(`shd-${h.slug}`),
        title: h.title,
        mediaType: 'Anime' as const,
        origin: 'Japanese' as const,
        year: 2024,
        status: 'Completed' as const,
        studioOrAuthor: 'Samehadaku Direct HD',
        rating: 8.3,
        ratingCount: 520 - idx * 20,
        popularity: 820 - idx * 10,
        genres: ['Anime', 'HD'],
        synopsis: `${h.title} — indexed via Samehadaku Direct HD.`,
        coverUrl: h.posterUrl ? `/api/image-proxy?url=${encodeURIComponent(h.posterUrl)}&title=${encodeURIComponent(h.title)}` : '',
        bannerUrl: h.posterUrl ? `/api/image-proxy?url=${encodeURIComponent(h.posterUrl)}&title=${encodeURIComponent(h.title)}` : '',
        audioLanguages: ['Japanese', 'English'],
        subtitleLanguages: ['English', 'Bangla'],
        resolutions: ['Auto', '720p', '480p'],
        episodeCount: 12,
        chapterCount: 0,
        sourceLabel: 'Samehadaku Direct HD',
        sankaAnimeId: `direct:${h.slug}`,
        sankaProvider: 'samehadaku' as SankaProvider,
      }));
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
          signal: AbortSignal.timeout(4500),
        }
      );
      if (response.ok) {
        const ct = String(response.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('json')) {
          const json: any = await response.json();
          const rawList: SamehadakuCardEntry[] = Array.isArray(json?.data?.animeList)
            ? json.data.animeList
            : [];
          if (rawList.length > 0) {
            const { seriesEntries, derivedSeries, episodeGroups } = filterSamehadakuSearchEntries(rawList);
            const items: MediaItem[] = [...seriesEntries, ...derivedSeries]
              .slice(0, 10)
              .map((entry, idx) => mapSamehadakuAnimeCard(entry, idx));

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
            if (items.length > 0) {
              if (sankaSearchCache.size > 300) sankaSearchCache.clear();
              sankaSearchCache.set(key, { expiresAt: Date.now() + 10 * 60 * 1000, items });
              return items;
            }
          }
        }
      }
    } catch {
      // Fallback to direct Samehadaku scraper below
    }
    const directItems = await fetchSamehadakuDirectSearch(clean);
    if (directItems.length > 0) {
      if (sankaSearchCache.size > 300) sankaSearchCache.clear();
      sankaSearchCache.set(key, { expiresAt: Date.now() + 10 * 60 * 1000, items: directItems });
    }
    return directItems;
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

  const jikanThemesCache = new Map<
    string,
    { expiresAt: number; openings: string[]; endings: string[]; tracks: MusicTrackItem[] }
  >();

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
          `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(cleanSankaTitle(title))}&limit=1`,
          { signal: AbortSignal.timeout(2200) }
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
    const expanded = expandTitleVariants(title);
    const variants = new Set<string>();
    for (const candidate of expanded) {
      const clean = cleanSankaTitle(candidate)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      const base = clean
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      if (base.length >= 2) variants.add(base);
      if (base.includes('shippuuden')) variants.add(base.replace(/shippuuden/g, 'shippuden'));
      if (base.includes('shippuden')) variants.add(base.replace(/shippuden/g, 'shippuuden'));
    }
    return Array.from(variants).filter((s) => s.length >= 2);
  }

  const officialAliasCache = new Map<string, { expiresAt: number; variants: string[] }>();

  async function resolveOfficialTitleVariants(
    title: string,
    existingAliases: string[] = [],
    kind: 'anime' | 'manga' = 'anime',
    nativeTitle = ''
  ): Promise<string[]> {
    const cleanTitle = cleanSankaTitle(title);
    const seedVariants = expandTitleVariants(cleanTitle, existingAliases, nativeTitle);
    const cacheKey = `${kind}:${seedVariants.slice(0, 3).join('|').toLowerCase()}`;
    const cached = officialAliasCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.variants;
    }

    const collected: string[] = [...seedVariants];
    try {
      const [aniRes, kitsuRes] = await Promise.allSettled([
        queryAniList(cleanTitle, kind === 'anime'),
        queryKitsu(cleanTitle, kind),
      ]);
      let aniMatches = aniRes.status === 'fulfilled' ? aniRes.value : [];
      if (aniMatches.length === 0) {
        aniMatches = await queryAniList(cleanTitle, false).catch(() => []);
      }
      const kitsuMatches = kitsuRes.status === 'fulfilled' ? kitsuRes.value : [];
      const asksMini = /\b(mini|chibi|ona|special)\b/i.test(cleanTitle);
      const filteredAni = aniMatches
        .filter((am) => asksMini || !/\b(mini anime|chibi|specials?)\b/i.test(am.title))
        .filter((am) => {
          const isRead = am.mediaType === 'Manga' || am.mediaType === 'Manhwa' || am.mediaType === 'Manhua';
          return kind === 'manga' ? isRead : !isRead;
        })
        .sort((a, b) => {
          const bScore = scoreCandidateAgainstVariants(seedVariants, [b.title, ...(b.aliases || [])]);
          const aScore = scoreCandidateAgainstVariants(seedVariants, [a.title, ...(a.aliases || [])]);
          return bScore - aScore;
        });

      const topMatches = [...filteredAni.slice(0, 3), ...kitsuMatches.slice(0, 2)];
      for (const match of topMatches) {
        const matchScore = scoreCandidateAgainstVariants(seedVariants, [match.title, ...(match.aliases || [])]);
        // AniList SEARCH_MATCH already ranked #1 by synonym/alt-title even if synonym wasn't identical
        if (matchScore >= 45 || match === filteredAni[0] || match === kitsuMatches[0]) {
          if (match.title) collected.push(match.title);
          for (const al of match.aliases || []) {
            if (al) collected.push(String(al));
          }
        }
      }
    } catch {
      // Proceed with seed variants
    }

    const finalVariants = expandTitleVariants(cleanTitle, collected, nativeTitle);
    if (officialAliasCache.size > 400) officialAliasCache.clear();
    officialAliasCache.set(cacheKey, {
      expiresAt: Date.now() + 30 * 60 * 1000,
      variants: finalVariants,
    });
    return finalVariants;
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
    const slugs = Array.from(new Set(titles.flatMap((t) => buildTitleSlugCandidates(t)))).slice(0, 8);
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
      ).slice(0, 4);

      // 1) Direct resilient search on anime-indo.lol
      for (const kw of searchKeywords) {
        try {
          const searchHtml = await fetchAnimeIndoHtml(`/search/${encodeURIComponent(kw)}/`);
          const hits = parseAnimeIndoSearchHtml(searchHtml);
          const best = hits
            .map((h) => ({
              slug: h.slug,
              score: scoreCandidateAgainstVariants(titles, [h.title]),
            }))
            .filter((x) => x.slug && x.score >= 55)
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

  const WAJIK_API_BASE = 'https://wajik-anime-api.vercel.app';
  const BROWSER_UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
  const aniSkipCache = new Map<string, { expiresAt: number; payload: EpisodeSkipTimes }>();
  const malIdLookupCache = new Map<string, { expiresAt: number; malId: number | null }>();

  async function resolveMalIdForTitle(title: string, aliases: string[] = []): Promise<number | null> {
    const clean = cleanSankaTitle(title || '');
    if (!clean || clean === 'Untitled Anime') return null;
    const key = clean.toLowerCase();
    const cached = malIdLookupCache.get(key);
    if (cached && Date.now() < cached.expiresAt) return cached.malId;

    let foundId: number | null = null;
    const queries = Array.from(
      new Set([clean, ...aliases.map((a) => cleanSankaTitle(a)).filter((a) => a.length >= 2 && a !== 'Untitled Anime')])
    ).slice(0, 2);

    if (!isAniListCoolingDown()) {
      for (const q of queries) {
        try {
          const res = await fetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({
              query: `query ($search: String) { Page(page: 1, perPage: 5) { media(search: $search, type: ANIME, sort: SEARCH_MATCH) { idMal title { romaji english native } synonyms } } }`,
              variables: { search: q },
            }),
            signal: AbortSignal.timeout(4000),
          });
          noteAniListStatus(res.status);
          if (!res.ok) continue;
          const json: any = await res.json();
          const list: any[] = Array.isArray(json?.data?.Page?.media) ? json.data.Page.media : [];
          const picked = pickBestArtworkCandidate(
            clean,
            list,
            (raw: any) => [
              raw?.title?.romaji,
              raw?.title?.english,
              raw?.title?.native,
              ...(Array.isArray(raw?.synonyms) ? raw.synonyms : []),
            ],
            50
          );
          const idMal = Number(picked?.item?.idMal || 0);
          if (Number.isFinite(idMal) && idMal > 0) {
            foundId = idMal;
            break;
          }
        } catch {
          // try next query
        }
      }
    }

    if (malIdLookupCache.size > 400) malIdLookupCache.clear();
    malIdLookupCache.set(key, {
      expiresAt: Date.now() + (foundId ? 24 * 60 * 60 * 1000 : 10 * 60 * 1000),
      malId: foundId,
    });
    return foundId;
  }

  async function fetchAniSkipForEpisode(
    malId: number,
    episode: number,
    episodeDuration?: number
  ): Promise<EpisodeSkipTimes> {
    if (!Number.isFinite(malId) || malId <= 0 || !Number.isFinite(episode) || episode <= 0) {
      return { ...EMPTY_SKIP_TIMES };
    }
    const cacheKey = `${malId}:${episode}`;
    const cached = aniSkipCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) return cached.payload;

    try {
      const lenParam =
        episodeDuration && Number.isFinite(episodeDuration) && episodeDuration > 60
          ? Math.round(episodeDuration)
          : 0;
      const url = `https://api.aniskip.com/v2/skip-times/${malId}/${episode}?types[]=op&types[]=ed&types[]=mixed-op&types[]=mixed-ed&types[]=recap&episodeLength=${lenParam}`;
      const res = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/2.0' },
        signal: AbortSignal.timeout(4500),
      });
      const parsed = res.ok
        ? parseAniSkipResponse(await res.json(), malId, episodeDuration)
        : { ...EMPTY_SKIP_TIMES, malId };
      if (aniSkipCache.size > 600) aniSkipCache.clear();
      aniSkipCache.set(cacheKey, {
        expiresAt: Date.now() + (parsed.found ? 6 * 60 * 60 * 1000 : 15 * 60 * 1000),
        payload: parsed,
      });
      return parsed;
    } catch {
      return { ...EMPTY_SKIP_TIMES, malId };
    }
  }

  async function fetchOploverzSearch(query: string): Promise<MediaItem[]> {
    const cleanQ = cleanSankaTitle(query);
    if (!cleanQ || cleanQ.length < 2 || cleanQ === 'Untitled Anime') return [];
    try {
      const res = await fetch(
        `${WAJIK_API_BASE}/oploverz/search?q=${encodeURIComponent(cleanQ)}`,
        {
          headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/2.0' },
          signal: AbortSignal.timeout(5500),
        }
      );
      if (!res.ok) return [];
      const json: any = await res.json();
      const list: any[] = Array.isArray(json?.data?.animeList) ? json.data.animeList : [];
      return list
        .filter((entry) => entry?.slug && entry?.title)
        .slice(0, 12)
        .map((entry, idx) => {
          const slug = String(entry.slug).replace(/[^a-zA-Z0-9_-]/g, '');
          const title = cleanSankaTitle(String(entry.title));
          const poster = typeof entry.poster === 'string' && entry.poster.startsWith('http')
            ? `/api/image-proxy?url=${encodeURIComponent(entry.poster)}&title=${encodeURIComponent(title)}`
            : '';
          const typeLower = String(entry.type || '').toLowerCase();
          return {
            id: `op-${slug}`,
            title,
            mediaType: typeLower.includes('movie') ? ('Movie' as MediaType) : ('Anime' as MediaType),
            origin: 'Japanese' as MediaOrigin,
            year: new Date().getFullYear(),
            status: /ongoing/i.test(String(entry.status || '')) ? ('Ongoing' as const) : ('Completed' as const),
            studioOrAuthor: 'soraka.tv HD Mirror',
            rating: 8.6,
            ratingCount: 900 + idx * 15,
            popularity: 92 - idx,
            genres: ['Action', 'Adventure'],
            synopsis: `${title} streaming in Full HD on soraka.tv.`,
            coverUrl: poster,
            bannerUrl: poster,
            audioLanguages: ['Japanese'],
            subtitleLanguages: ['English', 'Bangla'],
            resolutions: ['Auto', '1080p', '720p', '480p'],
            episodeCount: 12,
            chapterCount: 0,
            sourceLabel: 'soraka.tv HD',
            sankaAnimeId: slug,
            sankaProvider: 'oploverz' as SankaProvider,
          };
        });
    } catch {
      return [];
    }
  }

  async function fetchOploverzDetail(slug: string): Promise<MediaItem | null> {
    const cleanSlug = String(slug || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '');
    if (!cleanSlug) return null;
    try {
      const res = await fetch(
        `${WAJIK_API_BASE}/oploverz/anime/${encodeURIComponent(cleanSlug)}`,
        {
          headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/2.0' },
          signal: AbortSignal.timeout(6500),
        }
      );
      if (!res.ok) return null;
      const json: any = await res.json();
      const d = json?.data?.details;
      if (!d || !d.title) return null;
      const title = cleanSankaTitle(String(d.title));
      const poster = typeof d.poster === 'string' && d.poster.startsWith('http')
        ? `/api/image-proxy?url=${encodeURIComponent(d.poster)}&title=${encodeURIComponent(title)}`
        : '';
      const synopsisText =
        typeof d.synopsis === 'string'
          ? d.synopsis
          : Array.isArray(d.synopsis?.paragraphList)
            ? d.synopsis.paragraphList.map(String).join('\n\n')
            : `${title} streaming in Full HD on soraka.tv.`;
      const rawEps: any[] = Array.isArray(d.episodeList) ? [...d.episodeList].reverse() : [];
      const episodes: Episode[] = rawEps
        .map((ep, idx) => {
          const href = String(ep?.href || '');
          const slugMatch = href.match(/\/([^/]+)\/?$/);
          const epSlug = (ep?.slug || slugMatch?.[1] || '').replace(/[^a-zA-Z0-9_-]/g, '');
          const epNum = Math.max(1, Number(String(ep?.episode || '').replace(/[^\d.]/g, '')) || idx + 1);
          return {
            number: epNum,
            title: cleanSankaTitle(String(ep?.title || `${title} — Episode ${epNum}`)),
            durationSeconds: 1440,
            synopsis: synopsisText || `${title} Episode ${epNum}`,
            stillUrl: poster,
            introStartSeconds: 0,
            introEndSeconds: 0,
            sceneTheme: 'kyoto-rain' as const,
            sankaEpisodeId: epSlug,
            sankaProvider: 'oploverz' as SankaProvider,
            releasedAt: String(ep?.date || ''),
          };
        })
        .filter((e) => Boolean(e.sankaEpisodeId))
        .sort((a, b) => a.number - b.number);

      if (episodes.length === 0) return null;

      return {
        id: `op-${cleanSlug}`,
        title,
        mediaType: /movie/i.test(String(d.type || '')) ? 'Movie' : 'Anime',
        origin: 'Japanese',
        year: Number(String(d.releasedOn || '').match(/\d{4}/)?.[0]) || new Date().getFullYear(),
        status: /ongoing/i.test(String(d.status || '')) ? 'Ongoing' : 'Completed',
        studioOrAuthor: String(d.studio || 'soraka.tv HD'),
        rating: Number(d.rating) || 8.7,
        ratingCount: 1200,
        popularity: 95,
        genres: Array.isArray(d.genres)
          ? d.genres.map((g: any) => (typeof g === 'string' ? g : String(g?.title || ''))).filter(Boolean)
          : ['Action'],
        synopsis: synopsisText,
        coverUrl: poster,
        bannerUrl: poster,
        audioLanguages: ['Japanese'],
        subtitleLanguages: ['English', 'Bangla'],
        resolutions: ['Auto', '1080p', '720p', '480p'],
        episodeCount: episodes.length,
        chapterCount: 0,
        episodes,
        sourceLabel: 'soraka.tv HD',
        sankaAnimeId: cleanSlug,
        sankaProvider: 'oploverz',
      };
    } catch {
      return null;
    }
  }

  async function queryWeebCentralSearch(query: string): Promise<MediaItem[]> {
    const cleanQ = query.trim();
    if (cleanQ.length < 2) return [];
    try {
      const url = `https://weebcentral.com/search/data?text=${encodeURIComponent(cleanQ)}&sort=Best+Match&order=Descending&official=Any&anime=Any&adult=Any&display_mode=Full+Display`;
      const res = await fetch(url, {
        headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' },
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) return [];
      const html = await res.text();
      const hits = parseWeebCentralSearchHtml(html).slice(0, 14);
      return hits.map((hit, idx) => {
        const proxiedCover = hit.coverUrl
          ? `/api/image-proxy?url=${encodeURIComponent(hit.coverUrl)}&title=${encodeURIComponent(hit.title)}`
          : '';
        const origin: MediaOrigin =
          hit.mediaType === 'Manhwa'
            ? 'Korean'
            : hit.mediaType === 'Manhua'
              ? 'Chinese'
              : hit.mediaType === 'Comic'
                ? 'English'
                : 'Japanese';
        return {
          id: `wc-${hit.seriesId}`,
          title: hit.title,
          mediaType: hit.mediaType || 'Manga',
          origin,
          year: 2024,
          status: 'Ongoing' as const,
          studioOrAuthor: 'WeebCentral English HD',
          rating: 8.8,
          ratingCount: 1400 - idx * 20,
          popularity: 94 - idx,
          genres: ['Action', 'Adventure', 'Fantasy'],
          synopsis: `${hit.title} — Complete English Full-HD chapters available on soraka.tv.`,
          coverUrl: proxiedCover,
          bannerUrl: proxiedCover,
          audioLanguages: ['English'],
          subtitleLanguages: ['English'],
          resolutions: ['Auto', '1080p'],
          episodeCount: 0,
          chapterCount: 100,
          sourceLabel: 'WeebCentral English HD',
        };
      });
    } catch {
      return [];
    }
  }

  async function queryMangaPillSearch(query: string): Promise<MediaItem[]> {
    const cleanQ = query.trim();
    if (cleanQ.length < 2) return [];
    try {
      const url = `https://mangapill.com/search?q=${encodeURIComponent(cleanQ)}`;
      const res = await fetch(url, {
        headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' },
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) return [];
      const html = await res.text();
      const hits = parseMangaPillSearchHtml(html).slice(0, 10);
      return hits.map((hit, idx) => {
        const proxiedCover = hit.coverUrl
          ? `/api/image-proxy?url=${encodeURIComponent(hit.coverUrl)}&title=${encodeURIComponent(hit.title)}`
          : '';
        return {
          id: `mp-${hit.slug}`,
          title: hit.title,
          mediaType: hit.mediaType || 'Manga',
          origin: 'Japanese' as MediaOrigin,
          year: 2024,
          status: 'Ongoing' as const,
          studioOrAuthor: 'MangaPill English HD',
          rating: 8.5,
          ratingCount: 900 - idx * 20,
          popularity: 85 - idx,
          genres: ['Action', 'Fantasy'],
          synopsis: `${hit.title} — English Full-HD chapters available on soraka.tv.`,
          coverUrl: proxiedCover,
          bannerUrl: proxiedCover,
          audioLanguages: ['English'],
          subtitleLanguages: ['English'],
          resolutions: ['Auto', '1080p'],
          episodeCount: 0,
          chapterCount: 80,
          sourceLabel: 'MangaPill English HD',
          externalUrl: hit.mangaPath,
        };
      });
    } catch {
      return [];
    }
  }

  async function fetchSamehadakuDirectDetail(slug: string): Promise<MediaItem | null> {
    const cleanSlug = slug.replace(/^direct:/i, '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!cleanSlug) return null;
    try {
      const res = await fetch(`https://v1.samehadaku.si/anime/${encodeURIComponent(cleanSlug)}/`, {
        headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' },
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) return null;
      return parseSamehadakuDirectDetailHtml(await res.text(), cleanSlug);
    } catch {
      return null;
    }
  }

  async function fetchAnimeHeavenDetail(animeKey: string): Promise<MediaItem | null> {
    const cleanKey = String(animeKey || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (!cleanKey) return null;
    try {
      const res = await fetch(`https://animeheaven.me/anime.php?${encodeURIComponent(cleanKey)}`, {
        headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html', Referer: 'https://animeheaven.me/' },
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) return null;
      return parseAnimeHeavenDetailHtml(await res.text(), cleanKey);
    } catch {
      return null;
    }
  }

  async function fetchAnimeHeavenSearch(query: string): Promise<MediaItem[]> {
    const clean = query.trim();
    if (clean.length < 2) return [];
    const cacheKey = `ah:${clean.toLowerCase()}`;
    const cached = sankaSearchCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) return cached.items;
    try {
      const res = await fetch(`https://animeheaven.me/search.php?s=${encodeURIComponent(clean)}`, {
        headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html', Referer: 'https://animeheaven.me/' },
        signal: AbortSignal.timeout(4800),
      });
      if (!res.ok) return [];
      const hits = parseAnimeHeavenSearchHtml(await res.text()).slice(0, 6);
      const items: MediaItem[] = hits.map((h, idx) => ({
        id: normalizeMediaId(`ah-${h.animeKey}`),
        title: h.title,
        mediaType: 'Anime' as const,
        origin: 'Japanese' as const,
        year: 2024,
        status: 'Completed' as const,
        studioOrAuthor: 'Global Anime HD',
        rating: 8.5,
        ratingCount: 700 - idx * 20,
        popularity: 860 - idx * 10,
        genres: ['Anime', 'HD'],
        synopsis: `${h.title} — worldwide Anime / Movie HD stream.`,
        coverUrl: h.posterUrl ? `/api/image-proxy?url=${encodeURIComponent(h.posterUrl)}&title=${encodeURIComponent(h.title)}` : '',
        bannerUrl: h.posterUrl ? `/api/image-proxy?url=${encodeURIComponent(h.posterUrl)}&title=${encodeURIComponent(h.title)}` : '',
        audioLanguages: ['Japanese', 'English'],
        subtitleLanguages: ['English', 'Bangla'],
        resolutions: ['Auto', '1080p', '720p', '480p'],
        episodeCount: 12,
        chapterCount: 0,
        sourceLabel: 'Global HD Mirrors',
        sankaAnimeId: h.animeKey,
        sankaProvider: 'animeheaven' as SankaProvider,
      }));
      if (items.length > 0) {
        if (sankaSearchCache.size > 300) sankaSearchCache.clear();
        sankaSearchCache.set(cacheKey, { expiresAt: Date.now() + 10 * 60 * 1000, items });
      }
      return items;
    } catch {
      return [];
    }
  }

  async function queryComickSearch(query: string, _includeAdult = false): Promise<MediaItem[]> {
    const cleanQ = query.trim();
    if (cleanQ.length < 2) return [];
    try {
      const res = await fetch(
        `https://comick.live/api/search?q=${encodeURIComponent(cleanQ)}&limit=18`,
        {
          headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
          signal: AbortSignal.timeout(4500),
        }
      );
      if (!res.ok) return [];
      const json: any = await res.json();
      const rows: any[] = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];
      return rows
        .filter((r) => !isExplicitComickEntry(r))
        .map((r, idx) => mapComickSearchEntry(r, idx))
        .filter((it): it is MediaItem => Boolean(it));
    } catch {
      return [];
    }
  }

  async function resolveGlobalArchiveAndDailymotion(
    variants: string[],
    epNum: number,
    isMovie = false
  ): Promise<{
    found: true;
    provider: SankaProvider;
    episodeId: string;
    title: string;
    animeId: string;
    defaultStreamingUrl: string;
    streamEmbeddable: boolean;
    streamKind: 'video' | 'iframe';
    activeServerLabel: string;
    qualities: SankaQualityGroup[];
  } | null> {
    const queryList = Array.from(
      new Set(
        variants
          .flatMap((v) => [String(v || '').replace(/\s+/g, ' ').trim(), cleanSankaTitle(v || '')])
          .filter((q) => q.length >= 2)
      )
    ).slice(0, 4);
    if (queryList.length === 0) return null;
    const primaryQuery = queryList[0];

    // 1. Internet Archive direct MP4 episode / movie resolver
    for (const qText of queryList) {
      try {
        const aq = encodeURIComponent(
          `title:("${qText.replace(/"/g, '')}") AND mediatype:(movies)`
        );
        const aRes = await fetch(
          `https://archive.org/advancedsearch.php?q=${aq}&fl[]=identifier,title,downloads,mediatype&sort[]=downloads+desc&rows=8&output=json`,
          {
            headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
            signal: AbortSignal.timeout(7000),
          }
        );
        if (aRes.ok) {
          const aJson: any = await aRes.json();
          const docs: any[] = Array.isArray(aJson?.response?.docs) ? aJson.response.docs : [];
          const scoredDocs = docs
            .map((d) => ({ doc: d, score: scoreArchiveOrgDoc(d, variants) }))
            .filter((x) => x.score > 0)
            .sort((a, b) => b.score - a.score);
          for (const { doc } of scoredDocs.slice(0, 3)) {
            const id = String(doc.identifier || '').trim();
            if (!id) continue;
            const mRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(id)}/files`, {
              headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
              signal: AbortSignal.timeout(10000),
            });
            if (!mRes.ok) continue;
            const mJson: any = await mRes.json();
            const files: any[] = Array.isArray(mJson?.result) ? mJson.result : [];
            const picked = pickArchiveOrgEpisodeFile(files, epNum, isMovie);
            if (picked) {
              const rawMp4 = `https://archive.org/download/${encodeURIComponent(id)}/${picked
                .split('/')
                .map(encodeURIComponent)
                .join('/')}`;
              // Prefer MP4/WebM verified from Archive.org metadata directly; probe via ranged GET cleanly
              const check = /\.(mp4|webm)$/i.test(picked)
                ? { ok: true as const, url: buildProxiedVideoUrl(rawMp4) }
                : await isUrlPlayable(rawMp4);
              if (check.ok) {
                return {
                  found: true,
                  provider: 'animestream',
                  episodeId: `archive:${id}:${epNum}`,
                  title: `${qText} — Episode ${epNum}`,
                  animeId: id,
                  defaultStreamingUrl: check.url,
                  streamEmbeddable: true,
                  streamKind: 'video',
                  activeServerLabel: 'Archive HD Direct',
                  qualities: [
                    {
                      title: 'HD Direct MP4',
                      serverList: [{ title: 'Archive HD Direct', serverId: `url:${rawMp4}` }],
                    },
                  ],
                };
              }
            }
          }
        }
      } catch {
        // Try next query variant or Dailymotion
      }
    }

    // 2. Dailymotion full-episode resolver (handles classic TV like Doraemon (2005) & Anime Movies)
    for (const qText of queryList) {
      try {
        const dmQ = isMovie ? `${qText} full movie` : `${qText} episode ${epNum}`;
        const dmRes = await fetch(
          `https://api.dailymotion.com/videos?search=${encodeURIComponent(dmQ)}&fields=id,title,duration&limit=10`,
          {
            headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
            signal: AbortSignal.timeout(6000),
          }
        );
        if (dmRes.ok) {
          const dmJson: any = await dmRes.json();
          const list: any[] = Array.isArray(dmJson?.list) ? dmJson.list : [];
          const bestDm = list
            .map((v) => ({ v, score: scoreDailymotionEpisode(v, variants, epNum, isMovie) }))
            .filter((x) => x.score > 0)
            .sort((a, b) => b.score - a.score)[0];
          if (bestDm?.v?.id) {
            const embedUrl = `https://geo.dailymotion.com/player.html?video=${encodeURIComponent(bestDm.v.id)}`;
            return {
              found: true,
              provider: 'animestream',
              episodeId: `dm:${bestDm.v.id}`,
              title: String(bestDm.v.title || `${primaryQuery} — Episode ${epNum}`),
              animeId: String(bestDm.v.id),
              defaultStreamingUrl: embedUrl,
              streamEmbeddable: true,
              streamKind: 'iframe',
              activeServerLabel: 'Dailymotion Global HD',
              qualities: [
                {
                  title: 'Global HD Embed',
                  serverList: [{ title: 'Dailymotion Global HD', serverId: `url:${embedUrl}` }],
                },
              ],
            };
          }
        }
      } catch {
        // Try next query variant
      }
    }
    return null;
  }

  async function fetchSankaDetailByProvider(
    provider: SankaProvider,
    animeId: string
  ): Promise<MediaItem | null> {
    const cleanId = String(animeId || '')
      .trim()
      .replace(/[^a-zA-Z0-9_:-]/g, '');
    if (!cleanId) return null;
    const detailCacheKey = `${provider}:${cleanId}`;
    const cachedDetail = sankaDetailCache.get(detailCacheKey);
    if (cachedDetail && Date.now() < cachedDetail.expiresAt) return cachedDetail.item;
    try {
      let mapped: MediaItem | null = null;
      if (provider === 'animeheaven') {
        mapped = await fetchAnimeHeavenDetail(cleanId);
      } else if (provider === 'samehadaku' && cleanId.startsWith('direct:')) {
        mapped = await fetchSamehadakuDirectDetail(cleanId);
      } else if (provider === 'oploverz') {
        mapped = await fetchOploverzDetail(cleanId);
      } else if (provider === 'animestream') {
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
          signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) {
          if (provider === 'samehadaku') {
            mapped = await fetchSamehadakuDirectDetail(cleanId);
          }
          if (!mapped) return null;
        } else {
          const json: any = await response.json();

          if (provider === 'donghua' && json?.title) {
            mapped = mapDonghuaDetail(cleanId, json);
          } else if (provider === 'samehadaku' && json?.data) {
            mapped = mapSamehadakuAnimeDetail(cleanId, json.data);
          } else if (json?.data) {
            mapped = mapSankaAnimeDetail(cleanId, json.data);
          }
        }
      }
      if (!mapped) return null;
      const [enriched] = await enrichItemsWithAniList([mapped], 'ANIME', Boolean(mapped.isAdult));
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
    if (isAniListCoolingDown()) {
      return { trending: [], manga: [], ongoingFallback: [], completedFallback: [] };
    }
    try {
      const response = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query: gql }),
        signal: AbortSignal.timeout(8000),
      });
      noteAniListStatus(response.status);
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

  const FEED_DISK_CACHE_FILE = path.resolve(__dirname, '.soraka-feed-cache.json');

  type HomeFeedPayload = {
    trending: MediaItem[];
    ongoing: MediaItem[];
    completed: MediaItem[];
    manga: MediaItem[];
    updatedAt: string;
    sources: string[];
  };
  type MangaFeedPayload = {
    trending: MediaItem[];
    latestReleases: MediaItem[];
    manhwa: MediaItem[];
    manga: MediaItem[];
    manhua: MediaItem[];
    comics: MediaItem[];
    updatedAt: string;
    sources: string[];
  };
  type ScheduleEntryItem = {
    id: string;
    mediaItem: MediaItem;
    episodeNumber: number;
    airingAtMs: number;
    dayKey: 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat';
  };

  let homeFeedCache: { expiresAt: number; payload: HomeFeedPayload } | null = null;
  let mangaFeedCache: { expiresAt: number; payload: MangaFeedPayload } | null = null;
  let scheduleCache: { expiresAt: number; entries: ScheduleEntryItem[] } | null = null;
  let homeFeedInFlight: Promise<HomeFeedPayload> | null = null;
  let mangaFeedInFlight: Promise<MangaFeedPayload> | null = null;

  function loadDiskFeedCache() {
    try {
      if (!fs.existsSync(FEED_DISK_CACHE_FILE)) return;
      const raw = JSON.parse(fs.readFileSync(FEED_DISK_CACHE_FILE, 'utf8'));
      const staleAllowance = Date.now() + 2 * 60 * 1000;
      if (raw?.home?.ongoing?.length > 0 && raw?.home?.trending?.length > 0) {
        homeFeedCache = { expiresAt: staleAllowance, payload: raw.home };
      }
      if (raw?.manga?.latestReleases?.length > 0 && raw?.manga?.trending?.length > 0) {
        mangaFeedCache = { expiresAt: staleAllowance, payload: raw.manga };
      }
      if (Array.isArray(raw?.schedule) && raw.schedule.length > 0) {
        scheduleCache = { expiresAt: staleAllowance, entries: raw.schedule };
      }
    } catch {
      // ignore corrupted disk cache
    }
  }

  function persistDiskFeedCache() {
    try {
      const data = {
        savedAt: Date.now(),
        home: homeFeedCache?.payload || null,
        manga: mangaFeedCache?.payload || null,
        schedule: scheduleCache?.entries || null,
      };
      fs.promises.writeFile(FEED_DISK_CACHE_FILE, JSON.stringify(data), 'utf8').catch(() => {});
    } catch {
      // ignore disk write error
    }
  }

  loadDiskFeedCache();

  app.get('/api/home-feed', async (req, res) => {
    const forceRefresh = req.query.refresh === '1';
    if (!forceRefresh && homeFeedCache && Date.now() < homeFeedCache.expiresAt) {
      res.json(homeFeedCache.payload);
      return;
    }

    if (!homeFeedInFlight) {
      homeFeedInFlight = (async (): Promise<HomeFeedPayload> => {
        // Fetch AniList trending/manga + Sanka + Shikimori/Jikan SFW fallback so popular hits ALWAYS load even during AniList 429
        const [aniResult, sankaResult] = await Promise.all([
          fetchAniListHomeSections(),
          fetchSankaHomeRaw(),
        ]);

        let shikiPopularAnime: MediaItem[] = [];
        let shikiPopularManga: MediaItem[] = [];
        if (
          aniResult.trending.length < 4 ||
          aniResult.manga.length < 4 ||
          aniResult.ongoingFallback.length < 4
        ) {
          const [sa, sm] = await Promise.all([
            aniResult.trending.length < 4 ? fetchShikimoriPopular('animes', 1, 16) : Promise.resolve([]),
            aniResult.manga.length < 4 ? fetchShikimoriPopular('mangas', 1, 16) : Promise.resolve([]),
          ]);
          shikiPopularAnime = sa;
          shikiPopularManga = sm;
        }

        let jikanAnime: MediaItem[] = [];
        let jikanManga: MediaItem[] = [];
        if (
          aniResult.trending.length === 0 &&
          shikiPopularAnime.length === 0 &&
          !(sankaResult && sankaResult.ongoing.length > 0)
        ) {
          jikanAnime = await fetchJikanTop('anime', 1);
        }
        if (aniResult.manga.length === 0 && shikiPopularManga.length === 0) {
          jikanManga = await fetchJikanTop('manga', 1);
        }

        const prevHome = homeFeedCache?.payload;

        const rawOngoing =
          sankaResult && sankaResult.ongoing.length > 0
            ? sankaResult.ongoing
            : aniResult.ongoingFallback.length > 0
              ? aniResult.ongoingFallback
              : shikiPopularAnime.length > 0
                ? shikiPopularAnime.slice(0, 12)
                : jikanAnime.length > 0
                  ? jikanAnime.slice(0, 12)
                  : prevHome?.ongoing?.length
                    ? prevHome.ongoing
                    : SEED_ONGOING_ANIME;

        const rawCompleted =
          sankaResult && sankaResult.completed.length > 0
            ? sankaResult.completed
            : aniResult.completedFallback.length > 0
              ? aniResult.completedFallback
              : shikiPopularAnime.length > 4
                ? shikiPopularAnime.slice(4, 16)
                : jikanAnime.length > 4
                  ? jikanAnime.slice(4, 16)
                  : prevHome?.completed?.length
                    ? prevHome.completed
                    : SEED_COMPLETED_ANIME;

        const ongoing = filterHomepageSfwItems(rawOngoing);
        const completed = filterHomepageSfwItems(rawCompleted);

        const rawTrending =
          aniResult.trending.length > 0
            ? aniResult.trending
            : shikiPopularAnime.length > 0
              ? shikiPopularAnime.slice(0, 8).map((item, idx) => ({
                  ...item,
                  sourceLabel: `Worldwide Hit #${idx + 1}`,
                }))
              : jikanAnime.length > 0
                ? jikanAnime.slice(0, 6).map((item, idx) => ({
                    ...item,
                    sourceLabel: `Worldwide Hit #${idx + 1}`,
                  }))
                : prevHome?.trending?.length
                  ? prevHome.trending
                  : ongoing.slice(0, 5).map((item, idx) => ({
                      ...item,
                      sourceLabel: `Now Trending #${idx + 1}`,
                    }));

        const trending = filterHomepageSfwItems(rawTrending);

        let rawManga =
          aniResult.manga.length > 0
            ? aniResult.manga
            : shikiPopularManga.length > 0
              ? shikiPopularManga
              : jikanManga.length > 0
                ? jikanManga
                : await queryMangaDex('solo', false).catch(() => []);
        if (rawManga.length === 0) {
          rawManga = prevHome?.manga?.length ? prevHome.manga : SEED_MANGA_ITEMS.slice(0, 12);
        }
        const manga = filterHomepageSfwItems(rawManga);

        const sources: string[] = [];
        if (sankaResult) sources.push('Sanka Vollerei / Otakudesu Live');
        if (aniResult.trending.length > 0 || aniResult.manga.length > 0) {
          sources.push('AniList Worldwide');
        }
        if (shikiPopularAnime.length > 0 || shikiPopularManga.length > 0) {
          sources.push('MAL / Shikimori Worldwide');
        }
        if (jikanAnime.length > 0 || jikanManga.length > 0) {
          sources.push('Jikan / MAL Worldwide');
        }
        if (sources.length === 0) {
          sources.push('Soraka Resilient Catalog');
        }

        const payload: HomeFeedPayload = {
          trending: applyLiveCatalogToFeed(trending, adminStore.catalogOverrides, 'sfw', { kindFilter: 'anime' }),
          ongoing: applyLiveCatalogToFeed(ongoing, adminStore.catalogOverrides, 'sfw', { kindFilter: 'anime' }),
          completed: applyLiveCatalogToFeed(completed, adminStore.catalogOverrides, 'sfw', { kindFilter: 'anime', injectNew: false }),
          manga: applyLiveCatalogToFeed(manga, adminStore.catalogOverrides, 'sfw', { kindFilter: 'manga' }),
          updatedAt: new Date().toISOString(),
          sources,
        };

        const hasLiveUpstream =
          aniResult.trending.length > 0 ||
          shikiPopularAnime.length > 0 ||
          Boolean(sankaResult?.ongoing?.length) ||
          jikanAnime.length > 0;
        homeFeedCache = {
          expiresAt: Date.now() + (hasLiveUpstream ? 15 * 60 * 1000 : 45 * 1000),
          payload,
        };
        if (hasLiveUpstream) persistDiskFeedCache();
        return payload;
      })().finally(() => {
        homeFeedInFlight = null;
      });
    }

    try {
      const payload = await homeFeedInFlight;
      res.json(payload);
    } catch {
      res.json(
        homeFeedCache?.payload || {
          trending: SEED_ONGOING_ANIME.slice(0, 5),
          ongoing: SEED_ONGOING_ANIME,
          completed: SEED_COMPLETED_ANIME,
          manga: SEED_MANGA_ITEMS.slice(0, 12),
          updatedAt: new Date().toISOString(),
          sources: ['Soraka Built-in Catalog'],
        }
      );
    }
  });

  async function fetchMangaDexGlobalComics(): Promise<MediaItem[]> {
    try {
      const url =
        'https://api.mangadex.org/manga?originalLanguage[]=en&order[followedCount]=desc&limit=12&includes[]=cover_art&includes[]=author&contentRating[]=safe&contentRating[]=suggestive';
      const response = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': BROWSER_UA,
          Origin: 'https://mangadex.org',
          Referer: 'https://mangadex.org/',
        },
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
    if (isAniListCoolingDown()) {
      return { trendingHero: [], manhwa: [], manga: [], manhua: [], comics: [] };
    }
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
      noteAniListStatus(response.status);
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

      if (latestReleases.length > 0 && !isAniListCoolingDown()) {
        latestReleases = await enrichItemsWithAniList(latestReleases.slice(0, 16), 'MANGA');
      }
      if (trending.length > 0 && !isAniListCoolingDown()) {
        trending = await enrichItemsWithAniList(trending.slice(0, 10), 'MANGA');
      }

      return { trending, latestReleases };
    } catch {
      return { trending: [], latestReleases: [] };
    }
  }

  app.get('/api/manga-feed', async (req, res) => {
    const forceRefresh = req.query.refresh === '1';
    if (!forceRefresh && mangaFeedCache && Date.now() < mangaFeedCache.expiresAt) {
      res.json(mangaFeedCache.payload);
      return;
    }

    if (!mangaFeedInFlight) {
      mangaFeedInFlight = (async (): Promise<MangaFeedPayload> => {
        const [aniSections, komikuSections, mdComics] = await Promise.all([
          fetchAniListMangaSections(),
          fetchKomikuHomeSections(),
          fetchMangaDexGlobalComics(),
        ]);

        let shikiMangaPool: MediaItem[] = [];
        let jikanMangaPool: MediaItem[] = [];
        if (aniSections.trendingHero.length === 0 || aniSections.manga.length === 0) {
          shikiMangaPool = await fetchShikimoriPopular('mangas', 1, 24);
          if (shikiMangaPool.length === 0) {
            jikanMangaPool = await fetchJikanTop('manga', 1);
          }
        }

        const prevManga = mangaFeedCache?.payload;
        const seedManhwa = SEED_MANGA_ITEMS.filter((m) => m.mediaType === 'Manhwa');
        const seedManga = SEED_MANGA_ITEMS.filter((m) => m.mediaType === 'Manga');
        const seedManhua = SEED_MANGA_ITEMS.filter((m) => m.mediaType === 'Manhua');
        const seedComics = SEED_MANGA_ITEMS.filter((m) => m.mediaType === 'Comic');
        const externalPool = [...shikiMangaPool, ...jikanMangaPool];

        const trending =
          aniSections.trendingHero.length > 0
            ? aniSections.trendingHero
            : komikuSections.trending.length > 0
              ? komikuSections.trending.slice(0, 6)
              : externalPool.length > 0
                ? externalPool.slice(0, 6)
                : prevManga?.trending?.length
                  ? prevManga.trending
                  : SEED_MANGA_ITEMS.slice(0, 6);

        const latestReleases =
          komikuSections.latestReleases.length > 0
            ? komikuSections.latestReleases
            : aniSections.trendingHero.length > 0
              ? aniSections.trendingHero
              : externalPool.length > 0
                ? externalPool.slice(0, 14)
                : prevManga?.latestReleases?.length
                  ? prevManga.latestReleases
                  : SEED_MANGA_ITEMS.slice(0, 12);

        const manhwa =
          aniSections.manhwa.length > 0
            ? aniSections.manhwa
            : latestReleases.filter((m) => m.mediaType === 'Manhwa').length > 0
              ? latestReleases.filter((m) => m.mediaType === 'Manhwa')
              : externalPool.filter((m) => m.mediaType === 'Manhwa').length > 0
                ? externalPool.filter((m) => m.mediaType === 'Manhwa')
                : prevManga?.manhwa?.length
                  ? prevManga.manhwa
                  : seedManhwa;

        const manga =
          aniSections.manga.length > 0
            ? aniSections.manga
            : komikuSections.trending.filter((m) => m.mediaType === 'Manga').length > 0
              ? komikuSections.trending.filter((m) => m.mediaType === 'Manga')
              : externalPool.filter((m) => m.mediaType === 'Manga').length > 0
                ? externalPool.filter((m) => m.mediaType === 'Manga')
                : prevManga?.manga?.length
                  ? prevManga.manga
                  : seedManga;

        const manhua =
          aniSections.manhua.length > 0
            ? aniSections.manhua
            : latestReleases.filter((m) => m.mediaType === 'Manhua').length > 0
              ? latestReleases.filter((m) => m.mediaType === 'Manhua')
              : externalPool.filter((m) => m.mediaType === 'Manhua').length > 0
                ? externalPool.filter((m) => m.mediaType === 'Manhua')
                : prevManga?.manhua?.length
                  ? prevManga.manhua
                  : seedManhua;

        const comicMap = new Map<string, MediaItem>();
        for (const c of [...mdComics, ...aniSections.comics]) {
          const k = c.title.toLowerCase();
          if (!comicMap.has(k)) comicMap.set(k, c);
        }
        const comics =
          comicMap.size > 0
            ? Array.from(comicMap.values()).slice(0, 16)
            : prevManga?.comics?.length
              ? prevManga.comics
              : seedComics;

        const sources: string[] = [];
        if (komikuSections.latestReleases.length > 0 || komikuSections.trending.length > 0) {
          sources.push('Komiku Live Chapters');
        }
        if (aniSections.trendingHero.length > 0) {
          sources.push('AniList Manga Index');
        }
        if (shikiMangaPool.length > 0) sources.push('MAL / Shikimori Worldwide');
        if (jikanMangaPool.length > 0) sources.push('Jikan / MAL Worldwide');
        if (comics.length > 0 && (mdComics.length > 0 || aniSections.comics.length > 0)) {
          sources.push('Global Comics Index');
        }
        if (sources.length === 0) sources.push('Soraka Resilient Catalog');

        const payload: MangaFeedPayload = {
          trending,
          latestReleases,
          manhwa,
          manga,
          manhua,
          comics,
          updatedAt: new Date().toISOString(),
          sources,
        };

        const hasLiveUpstream =
          aniSections.trendingHero.length > 0 ||
          komikuSections.latestReleases.length > 0 ||
          externalPool.length > 0;
        mangaFeedCache = {
          expiresAt: Date.now() + (hasLiveUpstream ? 15 * 60 * 1000 : 45 * 1000),
          payload,
        };
        if (hasLiveUpstream) persistDiskFeedCache();
        return payload;
      })().finally(() => {
        mangaFeedInFlight = null;
      });
    }

    try {
      const payload = await mangaFeedInFlight;
      res.json(payload);
    } catch {
      res.json(
        mangaFeedCache?.payload || {
          trending: SEED_MANGA_ITEMS.slice(0, 6),
          latestReleases: SEED_MANGA_ITEMS.slice(0, 12),
          manhwa: SEED_MANGA_ITEMS.filter((m) => m.mediaType === 'Manhwa'),
          manga: SEED_MANGA_ITEMS.filter((m) => m.mediaType === 'Manga'),
          manhua: SEED_MANGA_ITEMS.filter((m) => m.mediaType === 'Manhua'),
          comics: SEED_MANGA_ITEMS.filter((m) => m.mediaType === 'Comic'),
          updatedAt: new Date().toISOString(),
          sources: ['Soraka Built-in Catalog'],
        }
      );
    }
  });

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
      if (!isAniListCoolingDown()) {
        const response = await fetch('https://graphql.anilist.co', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ query: gql, variables: { start: startSec, end: endSec } }),
          signal: AbortSignal.timeout(6500),
        });
        noteAniListStatus(response.status);
        if (response.ok) {
          const json: any = await response.json();
          const rawList = Array.isArray(json?.data?.Page?.airingSchedules)
            ? json.data.Page.airingSchedules
            : [];

          const seenMedia = new Set<string>();
          const entries: ScheduleEntryItem[] = rawList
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
            .filter((entry: ScheduleEntryItem) => {
              const key = `${entry.mediaItem.id}-${entry.episodeNumber}`;
              if (seenMedia.has(key)) return false;
              seenMedia.add(key);
              return true;
            });

          if (entries.length > 0) {
            scheduleCache = {
              expiresAt: Date.now() + 15 * 60 * 1000,
              entries,
            };
            persistDiskFeedCache();
            res.json({ entries });
            return;
          }
        }
      }
    } catch {
      // Fall back to existing cache or seeded ongoing simulcasts
    }

    if (scheduleCache?.entries && scheduleCache.entries.length > 0) {
      res.json({ entries: scheduleCache.entries });
      return;
    }

    const fallbackEntries: ScheduleEntryItem[] = SEED_ONGOING_ANIME.map((item, idx) => {
      const airingAtMs = Date.now() + (idx + 1) * 12 * 3600 * 1000;
      return {
        id: `sched-seed-${item.id}`,
        mediaItem: item,
        episodeNumber: Math.max(1, item.episodeCount || 12),
        airingAtMs,
        dayKey: dayNames[new Date(airingAtMs).getDay()] || 'Mon',
      };
    });
    res.json({ entries: fallbackEntries });
  });

  let newsPulseCache: {
    expiresAt: number;
    payload: {
      updatedAtMs: number;
      articles: AnimeNewsArticle[];
      upcomingHighlights: MediaItem[];
      liveSources?: string[];
      isRealtime?: boolean;
    };
  } | null = null;

  const exactSeriesArtworkCache = new Map<string, { url: string; expiresAt: number }>();

  async function batchResolveExactSeriesArtwork(titles: string[]): Promise<Record<string, string>> {
    const out: Record<string, string> = {};
    const now = Date.now();
    const toLookup: string[] = [];
    const seenNorm = new Set<string>();

    for (const raw of titles) {
      const clean = String(raw || '').trim();
      if (clean.length < 2) continue;
      const lower = clean.toLowerCase();
      const norm = normalizeSeriesMatchKey(clean);
      const cached = exactSeriesArtworkCache.get(norm || lower);
      if (cached && cached.expiresAt > now) {
        if (cached.url) {
          out[lower] = cached.url;
          if (norm) out[norm] = cached.url;
        }
        continue;
      }
      if (norm && !seenNorm.has(norm) && toLookup.length < 18) {
        seenNorm.add(norm);
        toLookup.push(clean);
      }
    }

    if (toLookup.length > 0) {
      try {
        const aliasFields = toLookup
          .map(
            (t, idx) =>
              `q${idx}: Media(search: ${JSON.stringify(t.slice(0, 80))}, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) { title { romaji english } bannerImage coverImage { extraLarge large } }`
          )
          .join('\n');
        const gql = `query {\n${aliasFields}\n}`;
        const aniRes = await fetch('https://graphql.anilist.co', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ query: gql }),
          signal: AbortSignal.timeout(5500),
        });
        if (aniRes.ok) {
          const json: any = await aniRes.json();
          const data = json?.data || {};
          toLookup.forEach((rawTitle, idx) => {
            const media = data[`q${idx}`];
            const lower = rawTitle.toLowerCase();
            const norm = normalizeSeriesMatchKey(rawTitle);
            if (media) {
              const foundTitles = [media?.title?.english, media?.title?.romaji]
                .filter(Boolean)
                .map((s: string) => normalizeSeriesMatchKey(s));
              const queryTokens = norm.split(' ').filter((w) => w.length >= 3);
              const isAccurateMatch =
                queryTokens.length === 0 ||
                foundTitles.some((ft: string) => {
                  if (!ft) return false;
                  if (ft === norm || ft.includes(norm) || norm.includes(ft)) return true;
                  const hits = queryTokens.filter((tok) => ft.includes(tok)).length;
                  return hits >= Math.ceil(queryTokens.length * 0.6);
                });

              const url = isAccurateMatch
                ? media.bannerImage || media.coverImage?.extraLarge || media.coverImage?.large || ''
                : '';
              exactSeriesArtworkCache.set(norm || lower, {
                url,
                expiresAt: now + 24 * 60 * 60 * 1000,
              });
              if (url) {
                out[lower] = url;
                if (norm) out[norm] = url;
              }
            }
          });
        }
      } catch {
        // Resilient fallback to verified curated banners
      }
    }

    return out;
  }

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
          trending: Page(page: 1, perPage: 10) {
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
          trendingManga: Page(page: 1, perPage: 6) {
            media(sort: [TRENDING_DESC], type: MANGA, isAdult: false) {
              id idMal type format status countryOfOrigin episodes chapters averageScore popularity seasonYear siteUrl
              startDate { year }
              title { romaji english native }
              genres description(asHtml: false)
              coverImage { large extraLarge }
              bannerImage
            }
          }
        }
      `;

      const liveSources: string[] = [];
      let upcomingHighlights: MediaItem[] = [];
      let trendingPool: MediaItem[] = [];
      let liveWireArticles: AnimeNewsArticle[] = [];

      const [aniResult, annResult, jikanResult] = await Promise.allSettled([
        fetch('https://graphql.anilist.co', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ query: upcomingGql }),
          signal: AbortSignal.timeout(5500),
        }).then((r) => (r.ok ? r.json() : null)),
        fetch('https://www.animenewsnetwork.com/all/rss.xml?ann-edition=us', {
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; SorakaTV/2.2; +https://soraka.tv)',
            Accept: 'application/rss+xml, application/xml, text/xml',
          },
          signal: AbortSignal.timeout(5000),
        }).then((r) => (r.ok ? r.text() : '')),
        fetch('https://api.jikan.moe/v4/top/anime?filter=airing&limit=6', {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(4500),
        }).then((r) => (r.ok ? r.json() : null)),
      ]);

      if (aniResult.status === 'fulfilled' && aniResult.value?.data) {
        const d = aniResult.value.data;
        const upRaw = Array.isArray(d?.upcoming?.media) ? d.upcoming.media : [];
        const trRaw = Array.isArray(d?.trending?.media) ? d.trending.media : [];
        const mgRaw = Array.isArray(d?.trendingManga?.media) ? d.trendingManga.media : [];
        upcomingHighlights = upRaw.map(mapAniListMedia);
        trendingPool = [...trRaw.slice(0, 6).map(mapAniListMedia), ...mgRaw.slice(0, 2).map(mapAniListMedia)];
        if (trendingPool.length > 0 || upcomingHighlights.length > 0) {
          liveSources.push('AniList Live Charts');
        }
      }

      if (annResult.status === 'fulfilled' && typeof annResult.value === 'string' && annResult.value.includes('<item')) {
        const parsedAnn = parseAnnRssNewsXml(annResult.value);
        if (parsedAnn.length > 0) {
          liveWireArticles = parsedAnn;
          liveSources.push('Anime News Network RSS');
        }
      }

      if (jikanResult.status === 'fulfilled' && Array.isArray(jikanResult.value?.data)) {
        const jikanItems = jikanResult.value.data as any[];
        if (jikanItems.length > 0) {
          liveSources.push('MyAnimeList / Jikan Live');
          if (trendingPool.length === 0) {
            trendingPool = jikanItems.map((j: any) => ({
              id: `mal-${j.mal_id}`,
              title: String(j.title_english || j.title || 'Anime'),
              mediaType: 'Anime' as const,
              origin: 'Japanese' as const,
              status: 'Ongoing' as const,
              studioOrAuthor: j.studios?.[0]?.name || 'Anime Studio',
              rating: Number((Number(j.score || 8.0)).toFixed(1)),
              ratingCount: Number(j.scored_by || 1200),
              popularity: Number(j.members || 10000),
              year: Number(j.year || new Date().getFullYear()),
              episodeCount: Number(j.episodes || 12),
              chapterCount: 0,
              synopsis: String(j.synopsis || '').slice(0, 280),
              coverUrl: j.images?.jpg?.large_image_url || j.images?.jpg?.image_url || '',
              bannerUrl: j.trailer?.images?.maximum_image_url || j.images?.jpg?.large_image_url || '',
              genres: Array.isArray(j.genres) ? j.genres.map((g: any) => g.name).slice(0, 3) : ['Action'],
              audioLanguages: ['Japanese', 'English'],
              subtitleLanguages: ['English', 'Bangla'],
              resolutions: ['Auto', '1080p', '720p'],
              sourceLabel: 'MyAnimeList Live',
            }));
          }
        }
      }

      if (trendingPool.length === 0) {
        trendingPool = WORLDWIDE_CATALOG.slice(0, 8);
      }
      if (upcomingHighlights.length === 0) {
        upcomingHighlights = WORLDWIDE_CATALOG.filter((m) => m.status === 'Upcoming').slice(0, 6);
      }

      // Strictly resolve exact official artwork for every curated + live RSS title so images NEVER mismatch
      const titlesToResolve = [
        ...CURATED_ANIME_INTELLIGENCE.map((c) => c.linkedTitle || ''),
        ...liveWireArticles.map((a) => a.linkedTitle || ''),
      ].filter(Boolean);

      const resolvedArtworkMap = await batchResolveExactSeriesArtwork(titlesToResolve);

      const articles = buildAutomatedAnimeIntelligence(
        trendingPool,
        new Date(),
        resolvedArtworkMap,
        liveWireArticles
      );

      newsPulseCache = {
        expiresAt: Date.now() + 90 * 1000, // Real-time 90-second cache for fresh live updates
        payload: {
          updatedAtMs: Date.now(),
          articles,
          upcomingHighlights,
          liveSources: liveSources.length > 0 ? liveSources : ['Soraka Live Archive'],
          isRealtime: true,
        },
      };

      res.json(newsPulseCache.payload);
    } catch {
      res.json(
        newsPulseCache?.payload || {
          updatedAtMs: Date.now(),
          articles: buildAutomatedAnimeIntelligence([]),
          upcomingHighlights: [],
          liveSources: ['Soraka Live Archive'],
          isRealtime: false,
        }
      );
    }
  });

  // Infinite Anime Character Profile Pictures API (AniList Characters + Jikan/MAL fallback)
  const infiniteAvatarCache = new Map<
    string,
    { expiresAt: number; payload: { items: any[]; page: number; hasNextPage: boolean; source: string } }
  >();

  app.get('/api/media/anime-avatars', async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 80);
    const page = Math.max(1, Math.min(500, Number(req.query.page) || 1));
    const category = String(req.query.category || 'popular').trim().toLowerCase();

    const effectiveSearch =
      q ||
      (category === 'gojo'
        ? 'Gojo'
        : category === 'onepiece'
          ? 'Luffy'
          : category === 'naruto'
            ? 'Naruto'
            : category === 'sololeveling'
              ? 'Jinwoo'
              : category === 'aot'
                ? 'Levi'
                : category === 'demonslayer'
                  ? 'Tanjiro'
                  : category === 'cyber'
                    ? 'Zero Two'
                    : '');

    const cacheKey = `${effectiveSearch.toLowerCase()}|${page}|${category}`;
    const cached = infiniteAvatarCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      res.json(cached.payload);
      return;
    }

    const items: Array<{
      id: string;
      name: string;
      animeTitle: string;
      imageUrl: string;
      favorites: number;
    }> = [];
    let hasNextPage = false;
    let source = 'AniList Global Characters';

    try {
      const charGql = effectiveSearch
        ? `
          query ($page: Int, $search: String) {
            Page(page: $page, perPage: 24) {
              pageInfo { hasNextPage }
              characters(search: $search, sort: [FAVOURITES_DESC]) {
                id
                name { full }
                image { large medium }
                favourites
                media(perPage: 1, sort: [POPULARITY_DESC]) {
                  nodes { title { english romaji } }
                }
              }
            }
          }
        `
        : `
          query ($page: Int) {
            Page(page: $page, perPage: 24) {
              pageInfo { hasNextPage }
              characters(sort: [FAVOURITES_DESC]) {
                id
                name { full }
                image { large medium }
                favourites
                media(perPage: 1, sort: [POPULARITY_DESC]) {
                  nodes { title { english romaji } }
                }
              }
            }
          }
        `;

      const aniRes = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          query: charGql,
          variables: effectiveSearch ? { page, search: effectiveSearch } : { page },
        }),
        signal: AbortSignal.timeout(5500),
      });

      if (aniRes.ok) {
        const json: any = await aniRes.json();
        const pageData = json?.data?.Page;
        const chars = Array.isArray(pageData?.characters) ? pageData.characters : [];
        hasNextPage = Boolean(pageData?.pageInfo?.hasNextPage);
        for (const ch of chars) {
          const img = ch?.image?.large || ch?.image?.medium || '';
          if (!img || img.includes('default.jpg')) continue;
          const animeTitle =
            ch?.media?.nodes?.[0]?.title?.english ||
            ch?.media?.nodes?.[0]?.title?.romaji ||
            'Anime Character';
          items.push({
            id: `al-char-${ch.id}`,
            name: String(ch?.name?.full || 'Anime Character'),
            animeTitle: String(animeTitle),
            imageUrl: img,
            favorites: Number(ch?.favourites || 0),
          });
        }
      }
    } catch {
      // Fallback to Jikan/MAL below
    }

    if (items.length === 0) {
      try {
        const jikanUrl = effectiveSearch
          ? `https://api.jikan.moe/v4/characters?q=${encodeURIComponent(effectiveSearch)}&page=${page}&limit=24&order_by=favorites&sort=desc`
          : `https://api.jikan.moe/v4/top/characters?page=${page}&limit=24`;
        const jRes = await fetch(jikanUrl, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(5500),
        });
        if (jRes.ok) {
          const json: any = await jRes.json();
          const list = Array.isArray(json?.data) ? json.data : [];
          hasNextPage = Boolean(json?.pagination?.has_next_page);
          source = 'MyAnimeList / Jikan Characters';
          for (const ch of list) {
            const img = ch?.images?.webp?.image_url || ch?.images?.jpg?.image_url || '';
            if (!img) continue;
            items.push({
              id: `mal-char-${ch.mal_id}`,
              name: String(ch.name || 'Anime Character'),
              animeTitle: ch.nicknames?.[0] || 'MyAnimeList Character',
              imageUrl: img,
              favorites: Number(ch.favorites || 0),
            });
          }
        }
      } catch {
        // graceful empty
      }
    }

    const payload = { items, page, hasNextPage, source };
    if (items.length > 0) {
      if (infiniteAvatarCache.size > 200) infiniteAvatarCache.clear();
      infiniteAvatarCache.set(cacheKey, { expiresAt: Date.now() + 10 * 60 * 1000, payload });
    }
    res.json(payload);
  });

  // Infinite Anime & Manga HD Banners API (AniList Media + Kitsu fallback)
  const infiniteBannerCache = new Map<
    string,
    { expiresAt: number; payload: { items: any[]; page: number; hasNextPage: boolean; source: string } }
  >();

  app.get('/api/media/anime-banners', async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 80);
    const page = Math.max(1, Math.min(500, Number(req.query.page) || 1));
    const genre = String(req.query.genre || '').trim().slice(0, 40);

    const cacheKey = `${q.toLowerCase()}|${page}|${genre.toLowerCase()}`;
    const cached = infiniteBannerCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      res.json(cached.payload);
      return;
    }

    const items: Array<{
      id: string;
      name?: string;
      title: string;
      subtitle?: string;
      imageUrl?: string;
      bannerUrl: string;
      coverUrl: string;
      genres: string[];
      year: number;
      mediaType: string;
    }> = [];
    let hasNextPage = false;
    let source = 'AniList HD Banners';

    try {
      const vars: Record<string, any> = { page };
      const argDefs = ['$page: Int'];
      const mediaArgs = ['isAdult: false', 'sort: [POPULARITY_DESC, TRENDING_DESC]'];
      if (q) {
        argDefs.push('$search: String');
        mediaArgs.push('search: $search');
        vars.search = q;
      }
      if (genre && genre.toLowerCase() !== 'all') {
        argDefs.push('$genre: String');
        mediaArgs.push('genre: $genre');
        vars.genre = genre;
      }

      const bannerGql = `
        query (${argDefs.join(', ')}) {
          Page(page: $page, perPage: 24) {
            pageInfo { hasNextPage }
            media(${mediaArgs.join(', ')}) {
              id
              type
              seasonYear
              startDate { year }
              title { english romaji }
              bannerImage
              coverImage { extraLarge large }
              genres
            }
          }
        }
      `;

      const aniRes = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query: bannerGql, variables: vars }),
        signal: AbortSignal.timeout(5500),
      });

      if (aniRes.ok) {
        const json: any = await aniRes.json();
        const pageData = json?.data?.Page;
        const list = Array.isArray(pageData?.media) ? pageData.media : [];
        hasNextPage = Boolean(pageData?.pageInfo?.hasNextPage);
        for (const m of list) {
          const banner = m?.bannerImage || m?.coverImage?.extraLarge || m?.coverImage?.large || '';
          if (!banner) continue;
          const titleStr = String(m?.title?.english || m?.title?.romaji || 'Anime Artwork');
          const genresArr = Array.isArray(m?.genres) ? m.genres.slice(0, 3) : [];
          const yr = Number(m?.seasonYear || m?.startDate?.year || 2025);
          items.push({
            id: `al-banner-${m.id}`,
            name: titleStr,
            title: titleStr,
            subtitle: `${genresArr.slice(0, 2).join(' · ')}${yr ? ` · ${yr}` : ''}`,
            imageUrl: banner,
            bannerUrl: banner,
            coverUrl: m?.coverImage?.extraLarge || m?.coverImage?.large || banner,
            genres: genresArr,
            year: yr,
            mediaType: m?.type === 'MANGA' ? 'Manga' : 'Anime',
          });
        }
        // Sort genuine wide banners first within the page
        items.sort((a, b) => {
          const aWide = a.bannerUrl.includes('/banner/') ? 1 : 0;
          const bWide = b.bannerUrl.includes('/banner/') ? 1 : 0;
          return bWide - aWide;
        });
      }
    } catch {
      // Fallback to Kitsu below
    }

    if (items.length === 0) {
      try {
        const offset = (page - 1) * 20;
        const kitsuUrl = q
          ? `https://kitsu.io/api/edge/anime?filter[text]=${encodeURIComponent(q)}&page[limit]=20&page[offset]=${offset}`
          : `https://kitsu.io/api/edge/anime?sort=popularityRank&page[limit]=20&page[offset]=${offset}`;
        const kRes = await fetch(kitsuUrl, {
          headers: { Accept: 'application/vnd.api+json' },
          signal: AbortSignal.timeout(5500),
        });
        if (kRes.ok) {
          const json: any = await kRes.json();
          const list = Array.isArray(json?.data) ? json.data : [];
          hasNextPage = list.length >= 18;
          source = 'Kitsu Global Artwork';
          for (const k of list) {
            const attr = k?.attributes || {};
            const banner =
              attr?.coverImage?.original ||
              attr?.coverImage?.large ||
              attr?.posterImage?.large ||
              '';
            if (!banner) continue;
            items.push({
              id: `kitsu-banner-${k.id}`,
              title: String(attr.canonicalTitle || attr.titles?.en || 'Anime Artwork'),
              bannerUrl: banner,
              coverUrl: attr?.posterImage?.large || banner,
              genres: [],
              year: Number(String(attr.startDate || '2025').slice(0, 4)) || 2025,
              mediaType: 'Anime',
            });
          }
        }
      } catch {
        // graceful empty
      }
    }

    const payload = { items, page, hasNextPage, source };
    if (items.length > 0) {
      if (infiniteBannerCache.size > 200) infiniteBannerCache.clear();
      infiniteBannerCache.set(cacheKey, { expiresAt: Date.now() + 10 * 60 * 1000, payload });
    }
    res.json(payload);
  });

  // Background 2-minute scheduled auto-refresh for real-time anime news & intel
  setInterval(async () => {
    try {
      const res = await fetch('http://localhost:3000/api/news-pulse?refresh=1').catch(() => null);
      if (res && res.ok) {
        // successfully updated background news cache
      }
    } catch {
      // keep resilient
    }
  }, 2 * 60 * 1000);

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
      providerParam === 'oploverz' ||
      providerParam === 'animexin' ||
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
    const includeAdult =
      req.query.includeAdult === '1' ||
      req.query.includeAdult === 'true' ||
      isAdultSearchIntent(title);
    if (!title) {
      res.status(400).json({ error: 'Missing title' });
      return;
    }

    const cacheKey = `${mediaType}:${includeAdult ? '18' : 'sfw'}:${title.toLowerCase()}`;
    const cached = resolvedAnimeCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      res.json({ item: cached.item });
      return;
    }

    const providedAliases = aliasesParam
      .split('|')
      .map((a) => a.trim())
      .filter((a) => a.length >= 2);
    const searchQueries =
      mediaType === 'Donghua'
        ? expandTitleVariants(title, providedAliases, nativeTitle)
        : await resolveOfficialTitleVariants(title, providedAliases, 'anime', nativeTitle);

    const baseQueries = searchQueries.slice(0, 4);
    const activeQueries = includeAdult && baseQueries[0]
      ? Array.from(new Set([...baseQueries, `${baseQueries[0]} uncensored`, `${baseQueries[0]} bd`])).slice(0, 6)
      : searchQueries.slice(0, 5);
    const candidateTasks = activeQueries.flatMap((q) =>
      mediaType === 'Donghua'
        ? [fetchDonghuaSearch(q), fetchOploverzSearch(q), fetchSamehadakuSearch(q)]
        : [
            fetchAnimeHeavenSearch(q),
            fetchOploverzSearch(q),
            fetchSamehadakuSearch(q),
            fetchSankaSearch(q),
            fetchDonghuaSearch(q),
          ]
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

    // Score candidates strictly against all known title variants; prioritize Uncensored / BD releases when enabled
    const titleVariants = expandTitleVariants(title, [...searchQueries, nativeTitle], nativeTitle);
    const ranked = allCandidates
      .map((cand) => {
        const bestScore = scoreCandidateAgainstVariants(titleVariants, [cand.title, ...(cand.aliases || [])], {
          includeAdult,
        });
        const epCoverageBonus =
          cand.episodes && cand.episodes.some((e) => e.number === 1 && e.sankaEpisodeId) ? 8 : 0;
        const uncensoredBonus = isUncensoredOrAdultReleaseTitle(cand.title)
          ? includeAdult
            ? 38
            : 12
          : 0;
        const providerBonus =
          cand.sankaProvider === 'animeheaven'
            ? 25
            : cand.sankaProvider === 'oploverz'
              ? 22
              : cand.sankaProvider === 'samehadaku'
                ? 7
                : cand.sankaProvider === 'otakudesu'
                  ? 6
                  : cand.sankaProvider === 'animestream'
                    ? 5
                    : 2;
        return { cand, bestScore, score: bestScore + providerBonus + epCoverageBonus + uncensoredBonus };
      })
      .filter((entry) => entry.bestScore >= 55)
      .sort((a, b) => b.score - a.score);

    let resolved: MediaItem | null = null;
    for (const { cand } of ranked.slice(0, 8)) {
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

    // Merge AnimeStream full Ep 1..N IDs into resolved if Oploverz/Samehadaku/Otakudesu missed episodes
    const matchingArchive = archiveItems.find(
      (a) => scoreCandidateAgainstVariants(titleVariants, [a.title]) >= 55
    );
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

  app.get('/api/anime/skip-times', async (req, res) => {
    const rawMalId = Number(req.query.malId || 0);
    const episode = Math.max(1, Math.floor(Number(req.query.episode || req.query.ep || 1)));
    const duration = Number(req.query.duration || 0);
    const title = String(req.query.title || '').trim();
    const aliasesParam = String(req.query.aliases || '').trim();
    const aliases = aliasesParam
      .split('|')
      .map((a) => a.trim())
      .filter(Boolean);

    try {
      const malId =
        Number.isFinite(rawMalId) && rawMalId > 0
          ? rawMalId
          : await resolveMalIdForTitle(title, aliases);
      if (!malId) {
        res.json({ ...EMPTY_SKIP_TIMES });
        return;
      }
      const skipTimes = await fetchAniSkipForEpisode(
        malId,
        episode,
        Number.isFinite(duration) && duration > 60 ? duration : undefined
      );
      res.json(skipTimes);
    } catch {
      res.json({ ...EMPTY_SKIP_TIMES });
    }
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

  const itunesPreviewCache = createTimedSearchCache<{
    found: boolean;
    previewUrl: string;
    artworkUrl?: string;
    durationSec?: number;
    externalUrl?: string;
  }>(300, 60 * 60 * 1000);

  async function resolveItunesAudioPreview(
    trackTitle: string,
    artist: string,
    animeTitle: string
  ): Promise<{
    previewUrl: string;
    artworkUrl?: string;
    durationSec?: number;
    externalUrl?: string;
  } | null> {
    const cleanTitle = trackTitle.trim();
    if (!cleanTitle) return null;
    const cacheKey = `${cleanTitle.toLowerCase()}|${artist.trim().toLowerCase()}|${animeTitle.trim().toLowerCase()}`;
    const hit = itunesPreviewCache.get(cacheKey);
    if (hit) {
      return hit.found
        ? {
            previewUrl: hit.previewUrl,
            artworkUrl: hit.artworkUrl,
            durationSec: hit.durationSec,
            externalUrl: hit.externalUrl,
          }
        : null;
    }

    const searchQueries = Array.from(
      new Set(
        [
          `${cleanTitle} ${artist}`.trim(),
          `${cleanTitle} ${animeTitle}`.trim(),
          cleanTitle,
        ].filter((q) => q.length >= 2)
      )
    );

    let bestResult: {
      score: number;
      previewUrl: string;
      artworkUrl?: string;
      durationSec?: number;
      externalUrl?: string;
    } | null = null;

    for (const q of searchQueries.slice(0, 2)) {
      try {
        const itRes = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=6`,
          { signal: AbortSignal.timeout(2500) }
        );
        if (!itRes.ok) continue;
        const itj: any = await itRes.json();
        const rows: ItunesSongCandidate[] = Array.isArray(itj?.results) ? itj.results : [];
        for (const row of rows) {
          if (!isSafeAudioPreviewUrl(row?.previewUrl)) continue;
          const score = scoreItunesTrackMatch(cleanTitle, artist, row);
          if (score >= 42 && (!bestResult || score > bestResult.score)) {
            bestResult = {
              score,
              previewUrl: row.previewUrl,
              artworkUrl:
                typeof row.artworkUrl100 === 'string' && /^https:\/\//i.test(row.artworkUrl100)
                  ? row.artworkUrl100.replace('100x100bb', '200x200bb')
                  : undefined,
              durationSec:
                typeof row.trackTimeMillis === 'number' && row.trackTimeMillis > 0
                  ? Math.round(row.trackTimeMillis / 1000)
                  : 30,
              externalUrl: buildYoutubeMusicSearchUrl(animeTitle, cleanTitle, artist),
            };
          }
        }
        if (bestResult && bestResult.score >= 70) break;
      } catch {
        // Continue to fallback query
      }
    }

    const finalVal = bestResult
      ? {
          previewUrl: bestResult.previewUrl,
          artworkUrl: bestResult.artworkUrl,
          durationSec: bestResult.durationSec,
          externalUrl: bestResult.externalUrl,
        }
      : null;
    itunesPreviewCache.set(
      cacheKey,
      finalVal ? { found: true, ...finalVal } : { found: false, previewUrl: '' }
    );
    return finalVal;
  }

  app.get('/api/anime/music/preview', async (req, res) => {
    const title = String(req.query.title || '').trim();
    const artist = String(req.query.artist || '').trim();
    const anime = cleanSankaTitle(String(req.query.anime || '').trim());
    if (!title) {
      res.status(400).json({ previewUrl: '' });
      return;
    }
    const found = await resolveItunesAudioPreview(title, artist, anime);
    res.json(
      found || {
        previewUrl: '',
        externalUrl: buildYoutubeMusicSearchUrl(anime, title, artist),
      }
    );
  });

  app.get('/api/anime/music', async (req, res) => {
    const title = cleanSankaTitle(String(req.query.title || '').trim());
    let malId = Number(req.query.malId) || 0;
    const isMature = req.query.isMature === '1' || req.query.isMature === 'true';
    const cacheKey = `${malId}:${isMature ? '18' : 'std'}:${title.toLowerCase()}`;
    const cached = jikanThemesCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      res.json({
        openings: cached.openings,
        endings: cached.endings,
        tracks: cached.tracks,
      });
      return;
    }

    let openings: string[] = [];
    let endings: string[] = [];
    let directItunesTracks: MusicTrackItem[] = [];

    try {
      if (!malId && title) {
        const sRes = await fetch(
          `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(title)}&limit=5${isMature ? '' : '&sfw=true'}`,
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
        // Retry without sfw=true for ecchi/mature anime if nothing matched
        if (!malId && !isMature) {
          const retryRes = await fetch(
            `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(title)}&limit=5`,
            { signal: AbortSignal.timeout(2200) }
          );
          if (retryRes.ok) {
            const sj: any = await retryRes.json();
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
            `https://itunes.apple.com/search?term=${encodeURIComponent(`${title} anime`)}&entity=song&limit=6`,
            { signal: AbortSignal.timeout(2500) }
          );
          if (itRes.ok) {
            const itj: any = await itRes.json();
            const rows: ItunesSongCandidate[] = Array.isArray(itj?.results) ? itj.results : [];
            const validRows = rows.filter((t) => t?.trackName && t?.artistName);
            const formatted = validRows.map((t) => `"${t.trackName}" by ${t.artistName}`);
            openings = formatted.slice(0, 3);
            endings = formatted.slice(3, 6);
            directItunesTracks = validRows.slice(0, 6).map((row, idx) => {
              const kind = idx < 3 ? 'OP' : 'ED';
              const localIdx = idx < 3 ? idx + 1 : idx - 2;
              const safePreview = isSafeAudioPreviewUrl(row.previewUrl) ? row.previewUrl : undefined;
              return {
                id: `${kind.toLowerCase()}-${localIdx}-it-${idx}`,
                kind,
                index: localIdx,
                rawLabel: `"${row.trackName}" by ${row.artistName}`,
                title: String(row.trackName || ''),
                artist: String(row.artistName || 'Official OST'),
                previewUrl: safePreview,
                artworkUrl:
                  typeof row.artworkUrl100 === 'string' && /^https:\/\//i.test(row.artworkUrl100)
                    ? row.artworkUrl100.replace('100x100bb', '200x200bb')
                    : undefined,
                durationSec:
                  typeof row.trackTimeMillis === 'number' && row.trackTimeMillis > 0
                    ? Math.round(row.trackTimeMillis / 1000)
                    : 30,
                externalUrl: buildYoutubeMusicSearchUrl(
                  title,
                  String(row.trackName || ''),
                  String(row.artistName || '')
                ),
                source: 'itunes',
              };
            });
          }
        } catch {
          // Return whatever is available
        }
      }
    }

    let tracks: MusicTrackItem[] = directItunesTracks;
    if (tracks.length === 0 && (openings.length > 0 || endings.length > 0)) {
      const built: MusicTrackItem[] = [
        ...openings.map((raw, idx) => {
          const parsed = parseJikanThemeText(raw);
          return {
            id: `op-${idx + 1}-${parsed.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || idx}`,
            kind: 'OP' as const,
            index: idx + 1,
            rawLabel: raw,
            title: parsed.title || raw,
            artist: parsed.artist || 'Official OST',
            externalUrl: buildYoutubeMusicSearchUrl(title, parsed.title || raw, parsed.artist),
            source: 'jikan' as const,
          };
        }),
        ...endings.map((raw, idx) => {
          const parsed = parseJikanThemeText(raw);
          return {
            id: `ed-${idx + 1}-${parsed.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || idx}`,
            kind: 'ED' as const,
            index: idx + 1,
            rawLabel: raw,
            title: parsed.title || raw,
            artist: parsed.artist || 'Official OST',
            externalUrl: buildYoutubeMusicSearchUrl(title, parsed.title || raw, parsed.artist),
            source: 'jikan' as const,
          };
        }),
      ];

      // Pre-resolve playable audio previews for top 4 tracks (2 OPs + 2 EDs) in parallel
      const targets = [
        ...built.filter((t) => t.kind === 'OP').slice(0, 2),
        ...built.filter((t) => t.kind === 'ED').slice(0, 2),
      ];
      await Promise.allSettled(
        targets.map(async (track) => {
          const preview = await resolveItunesAudioPreview(
            track.title,
            track.artist === 'Official OST' ? '' : track.artist,
            title
          );
          if (preview) {
            track.previewUrl = preview.previewUrl;
            track.artworkUrl = preview.artworkUrl;
            track.durationSec = preview.durationSec;
          }
        })
      );
      tracks = built;
    }

    if (jikanThemesCache.size > 300) jikanThemesCache.clear();
    jikanThemesCache.set(cacheKey, {
      expiresAt: Date.now() + 60 * 60 * 1000,
      openings,
      endings,
      tracks,
    });
    res.json({ openings, endings, tracks });
  });

  const mediaPreviewsCache = createTimedSearchCache<MediaPreviewStill[]>(240, 30 * 60 * 1000);

  app.get('/api/media/previews', async (req, res) => {
    const id = String(req.query.id || '').trim();
    const rawTitle = String(req.query.title || '').trim();
    const nativeTitle = String(req.query.nativeTitle || '').trim();
    const aliasesParam = String(req.query.aliases || '').trim();
    const mediaType = String(req.query.mediaType || 'Anime').trim();
    const genresParam = String(req.query.genres || '').trim();
    const isMature = req.query.isMature === '1' || req.query.isMature === 'true';
    const explicitMalId = extractMalIdFromItem(id, req.query.malId as string | undefined);
    const chapterIdHint = String(req.query.chapterId || '').trim();
    const chapterNumHint = Math.max(1, Number(req.query.chapterNumber || 1) || 1);
    const bannerFallback = String(req.query.bannerUrl || '').trim();
    const coverFallback = String(req.query.coverUrl || '').trim();

    if (!rawTitle && !id) {
      res.json({ previews: [] });
      return;
    }

    const genreList = genresParam
      .split('|')
      .map((g) => g.trim())
      .filter(Boolean);

    if (!isPreviewAllowedForMedia(rawTitle, genreList)) {
      res.json({ previews: [] });
      return;
    }

    const cleanTitle = cleanSankaTitle(rawTitle) || rawTitle;
    const cacheKey = `${mediaType}:${id || cleanTitle.toLowerCase()}:${chapterIdHint}:${isMature ? '1' : '0'}`;
    const cached = mediaPreviewsCache.get(cacheKey);
    if (cached && cached.length > 0) {
      res.json({ previews: cached });
      return;
    }

    const isReadable = /^(Manga|Manhwa|Manhua|Comic)$/i.test(mediaType);

    try {
      if (isReadable) {
        let collectedPages: string[] = [];
        let chosenChNum = chapterNumHint;

        const fetchPagesForChapter = async (chId: string, chNum: number) => {
          const isExternal = /^(wc:|mp:|mk:|ck:|komiku:)/i.test(chId);
          const q = new URLSearchParams({
            chapter: String(chNum),
            title: rawTitle,
            ...(isExternal ? { externalChapterId: chId } : {}),
          });
          const pRes = await fetch(
            `http://127.0.0.1:${PORT}/api/manga/chapter/${encodeURIComponent(chId)}/pages?${q.toString()}`,
            { signal: AbortSignal.timeout(7000) }
          );
          if (!pRes.ok) return [];
          const pJson: any = await pRes.json();
          return Array.isArray(pJson?.pages) ? (pJson.pages as string[]) : [];
        };

        if (chapterIdHint) {
          collectedPages = await fetchPagesForChapter(chapterIdHint, chosenChNum).catch(() => []);
        }

        if (collectedPages.length < 4 && id) {
          const chRes = await fetch(
            `http://127.0.0.1:${PORT}/api/manga/${encodeURIComponent(id)}/chapters?title=${encodeURIComponent(rawTitle)}${isMature ? '&includeAdult=1' : ''}`,
            { signal: AbortSignal.timeout(7500) }
          ).catch(() => null);
          if (chRes && chRes.ok) {
            const chData: any = await chRes.json();
            const chapters: any[] = Array.isArray(chData?.chapters) ? chData.chapters : [];
            const targets = chapters.slice(0, 3);
            for (const ch of targets) {
              const targetId = String(ch?.externalChapterId || ch?.id || '').trim();
              if (!targetId) continue;
              const chPages = await fetchPagesForChapter(targetId, Number(ch?.number || 1) || 1).catch(() => []);
              if (chPages.length >= 4) {
                collectedPages = chPages;
                chosenChNum = Number(ch?.number || 1) || 1;
                break;
              }
              if (chPages.length > collectedPages.length) {
                collectedPages = chPages;
                chosenChNum = Number(ch?.number || 1) || 1;
              }
            }
          }
        }

        // Also enrich from Jikan Manga Pictures if chapter pages were scarce
        const mangaPanels = buildMangaPreviewPanels(collectedPages, rawTitle, chosenChNum, {
          maxCount: 6,
          isMature,
        });

        if (mangaPanels.length > 0) {
          mediaPreviewsCache.set(cacheKey, mangaPanels);
          res.json({ previews: mangaPanels });
          return;
        }

        // Ultimate fallback for newly added entries: banner + cover
        const fallbackStills = buildAnimePreviewStills(
          [
            ...(bannerFallback ? [{ url: bannerFallback, caption: `${rawTitle} · Art`, sourceLabel: 'Series Artwork', priority: 20, aspect: 'portrait' as const }] : []),
            ...(coverFallback ? [{ url: coverFallback, caption: `${rawTitle} · Cover`, sourceLabel: 'Series Cover', priority: 15, aspect: 'portrait' as const }] : []),
          ],
          rawTitle,
          { maxCount: 6, isMature, proxyBase: '/api/manga/image' }
        );
        res.json({ previews: fallbackStills });
        return;
      }

      // Watchable Media (Anime / Movie / Donghua): Kitsu Episode Stills + Jikan Episode Videos + Jikan Pictures
      const searchTitle =
        cleanTitle ||
        cleanSankaTitle(aliasesParam.split('|')[0] || '') ||
        cleanSankaTitle(nativeTitle) ||
        rawTitle;
      const candidates: RawAnimeStillCandidate[] = [];

      const fetchKitsuStills = async () => {
        try {
          const kSearch = await fetch(
            `https://kitsu.io/api/edge/anime?filter[text]=${encodeURIComponent(searchTitle)}&page[limit]=5`,
            { headers: { Accept: 'application/vnd.api+json' }, signal: AbortSignal.timeout(4500) }
          );
          if (!kSearch.ok) return;
          const ksJson: any = await kSearch.json();
          const list: any[] = Array.isArray(ksJson?.data) ? ksJson.data : [];
          const bestKitsu = list
            .map((entry) => {
              const attr = entry?.attributes || {};
              const candTitles = [
                attr.canonicalTitle,
                attr.titles?.en,
                attr.titles?.en_jp,
                attr.titles?.ja_jp,
              ].filter(Boolean);
              const score = Math.max(
                0,
                ...candTitles.map((t: string) => scoreTitleMatch(searchTitle, String(t)))
              );
              return { id: entry?.id, attr, score };
            })
            .filter((x) => x.id && x.score >= 48)
            .sort((a, b) => b.score - a.score)[0];

          if (!bestKitsu?.id) return;

          if (bestKitsu.attr?.coverImage?.large || bestKitsu.attr?.coverImage?.original) {
            candidates.push({
              url: bestKitsu.attr.coverImage.large || bestKitsu.attr.coverImage.original,
              caption: `${rawTitle} · Key Banner`,
              sourceLabel: 'Official Visual',
              priority: 62,
              aspect: 'landscape',
            });
          }

          const epRes = await fetch(
            `https://kitsu.io/api/edge/anime/${encodeURIComponent(bestKitsu.id)}/episodes?page[limit]=14`,
            { headers: { Accept: 'application/vnd.api+json' }, signal: AbortSignal.timeout(4500) }
          );
          if (!epRes.ok) return;
          const epJson: any = await epRes.json();
          const eps: any[] = Array.isArray(epJson?.data) ? epJson.data : [];
          const spread = eps.filter((e) => e?.attributes?.thumbnail?.original || e?.attributes?.thumbnail?.large);
          spread.slice(0, 8).forEach((ep, idx) => {
            const thumb = ep.attributes.thumbnail.original || ep.attributes.thumbnail.large;
            const epNum = ep.attributes.number || idx + 1;
            const epTitle = String(ep.attributes.canonicalTitle || '').trim();
            candidates.push({
              url: thumb,
              caption: epTitle ? `Ep. ${epNum} · ${epTitle.slice(0, 42)}` : `Episode ${epNum} Scene`,
              sourceLabel: 'Episode Still',
              priority: 96 - idx * 2,
              aspect: 'landscape',
            });
          });
        } catch {
          // Ignore Kitsu failure
        }
      };

      const fetchJikanStills = async () => {
        try {
          let malId = explicitMalId;
          if (!malId && searchTitle) {
            const sUrl = `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(searchTitle)}&limit=5${isMature ? '' : '&sfw=true'}`;
            const sRes = await fetch(sUrl, { signal: AbortSignal.timeout(4500) });
            if (sRes.ok) {
              const sj: any = await sRes.json();
              const hits: any[] = Array.isArray(sj?.data) ? sj.data : [];
              const best = hits
                .filter((h) => {
                  const rating = String(h?.rating || '');
                  return !/\bRx\b|Hentai/i.test(rating);
                })
                .map((h) => ({
                  id: Number(h?.mal_id || 0),
                  score: Math.max(
                    scoreTitleMatch(searchTitle, String(h?.title_english || '')),
                    scoreTitleMatch(searchTitle, String(h?.title || ''))
                  ),
                }))
                .filter((x) => x.id > 0 && x.score >= 48)
                .sort((a, b) => b.score - a.score)[0];
              malId = best?.id || null;
            }
          }
          if (!malId) return;

          const [vidRes, picRes] = await Promise.allSettled([
            fetch(`https://api.jikan.moe/v4/anime/${malId}/videos/episodes`, {
              signal: AbortSignal.timeout(4500),
            }),
            fetch(`https://api.jikan.moe/v4/anime/${malId}/pictures`, {
              signal: AbortSignal.timeout(4500),
            }),
          ]);

          if (vidRes.status === 'fulfilled' && vidRes.value.ok) {
            const vj: any = await vidRes.value.json();
            const epVids: any[] = Array.isArray(vj?.data) ? vj.data : [];
            epVids.slice(0, 8).forEach((ev, idx) => {
              const imgUrl = ev?.images?.jpg?.image_url;
              if (imgUrl) {
                const epLabel = String(ev?.episode || `Episode ${idx + 1}`).trim();
                const tLabel = String(ev?.title || '').trim();
                candidates.push({
                  url: imgUrl,
                  caption: tLabel && tLabel !== epLabel ? `${epLabel} · ${tLabel.slice(0, 40)}` : `${epLabel} Scene`,
                  sourceLabel: 'Episode Preview',
                  priority: 90 - idx * 2,
                  aspect: 'landscape',
                });
              }
            });
          }

          if (picRes.status === 'fulfilled' && picRes.value.ok) {
            const pj: any = await picRes.value.json();
            const pics: any[] = Array.isArray(pj?.data) ? pj.data : [];
            pics.slice(0, 8).forEach((p, idx) => {
              const imgUrl = p?.jpg?.large_image_url || p?.webp?.large_image_url || p?.jpg?.image_url;
              if (imgUrl) {
                candidates.push({
                  url: imgUrl,
                  caption: isMature ? `Mature Artwork · Scene ${idx + 1}` : `Key Visual · Frame ${idx + 1}`,
                  sourceLabel: 'Key Artwork',
                  priority: 72 - idx * 2,
                  aspect: 'landscape',
                });
              }
            });
          }
        } catch {
          // Ignore Jikan failure
        }
      };

      await Promise.allSettled([fetchKitsuStills(), fetchJikanStills()]);

      if (bannerFallback && !bannerFallback.includes('/api/artwork/')) {
        candidates.push({
          url: bannerFallback,
          caption: `${rawTitle} · Backdrop`,
          sourceLabel: 'Backdrop Still',
          priority: 25,
          aspect: 'landscape',
        });
      }
      if (coverFallback && !coverFallback.includes('/api/artwork/')) {
        candidates.push({
          url: coverFallback,
          caption: `${rawTitle} · Key Poster`,
          sourceLabel: 'Poster Art',
          priority: 15,
          aspect: 'portrait',
        });
      }

      const previews = buildAnimePreviewStills(candidates, rawTitle, {
        maxCount: 6,
        isMature,
      });

      if (previews.length > 0) {
        mediaPreviewsCache.set(cacheKey, previews);
      }
      res.json({ previews });
    } catch {
      res.json({ previews: [] });
    }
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

    // Upgrade pixeldrain view links to direct API file stream and ACTUALLY probe them (prevents dead 404 black screens!)
    const pixelMatch = url.match(/^https?:\/\/pixeldrain\.com\/(?:u|file)\/([a-zA-Z0-9_-]+)/i);
    if (pixelMatch?.[1]) {
      const apiFile = `https://pixeldrain.com/api/file/${pixelMatch[1]}`;
      try {
        const pdRes = await fetch(apiFile, {
          method: 'GET',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
            Range: 'bytes=0-64',
          },
          signal: AbortSignal.timeout(3500),
        });
        const pdCt = String(pdRes.headers.get('content-type') || '').toLowerCase();
        pdRes.body?.cancel().catch(() => {});
        if (pdRes.status >= 400 || pdCt.includes('text/html') || pdCt.includes('application/json')) {
          return { ok: false, kind: 'blocked', url };
        }
        return { ok: true, kind: 'video', url: buildProxiedVideoUrl(apiFile, url) };
      } catch {
        return { ok: false, kind: 'blocked', url };
      }
    }

    const initialKind = classifyStreamUrl(url);
    if (initialKind === 'video') {
      const commonHeaders: Record<string, string> = {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
      };
      if (/xtwap\.top|gdplayer\.to|wibufile|anime-indo|filedon|r2\.dev/i.test(url)) {
        commonHeaders.Referer = 'https://anime-indo.lol/';
      } else if (/animeheaven\.me/i.test(url)) {
        commonHeaders.Referer = 'https://animeheaven.me/';
      }
      const refToForward = commonHeaders.Referer;
      const isArchiveUrl = /archive\.org\/download\//i.test(url);
      if (!isArchiveUrl) {
        try {
          const res = await fetch(url, {
            method: 'HEAD',
            headers: commonHeaders,
            signal: AbortSignal.timeout(3000),
          });
          const headCt = String(res.headers.get('content-type') || '').toLowerCase();
          res.body?.cancel().catch(() => {});
          if (res.status < 400 && !headCt.includes('text/html') && !headCt.includes('application/json')) {
            return { ok: true, kind: 'video', url: buildProxiedVideoUrl(url, refToForward) };
          }
        } catch {
          // Fallback to ranged GET check below (many CDNs reject HEAD with 403/405)
        }
      }
      try {
        const getRes = await fetch(url, {
          method: 'GET',
          headers: { ...commonHeaders, Range: 'bytes=0-64' },
          signal: AbortSignal.timeout(isArchiveUrl ? 7000 : 3500),
        });
        const getCt = String(getRes.headers.get('content-type') || '').toLowerCase();
        getRes.body?.cancel().catch(() => {});
        if (getRes.status < 400 && !getCt.includes('text/html') && !getCt.includes('application/json')) {
          return { ok: true, kind: 'video', url: buildProxiedVideoUrl(url, refToForward) };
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
            !probeCt.includes('text/html') &&
            !probeCt.includes('application/json') &&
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

      // CRITICAL: Never serve blogger.com/video.g as a raw iframe! When direct googlevideo MP4 extraction fails
      // or expires, Blogger embeds display a broken gray "An error occurred. Please try again later." error box
      // AND hijack fullscreen away from Soraka subtitles. Reject it so the resolver switches to a verified HLS/MP4 mirror.
      if (isBloggerVideoEmbedUrl(url)) {
        return { ok: false, kind: 'blocked', url };
      }

      if (
        initialKind === 'blocked' ||
        !isSafeEmbedUrl(url) ||
        detectBlockedEmbedHtml(html) ||
        isBrokenEmbedPlayerHtml(html)
      ) {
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
      const videoHits = checked
        .filter((c): c is NonNullable<typeof c> => Boolean(c && c.kind === 'video'))
        .sort((a, b) => scoreStreamHostReliability(b.url, b.label) - scoreStreamHostReliability(a.url, a.label));
      const videoHit = videoHits[0];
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
    try {
      const cacheKey = `${provider}:${episodeId}`;
      const cachedStream = resolvedStreamCache.get(cacheKey);
      if (cachedStream && Date.now() < cachedStream.expiresAt && cachedStream.payload?.defaultStreamingUrl) {
        return cachedStream.payload;
      }

    if (provider === 'animeheaven') {
      const cleanHash = String(episodeId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
      if (!cleanHash) return null;
      try {
        const res = await fetch('https://animeheaven.me/gate.php', {
          method: 'POST',
          headers: {
            'User-Agent': BROWSER_UA,
            Accept: 'text/html',
            'Content-Type': 'application/x-www-form-urlencoded',
            Referer: 'https://animeheaven.me/',
            Cookie: `key=${cleanHash}`,
          },
          body: `a=${encodeURIComponent(cleanHash)}`,
          signal: AbortSignal.timeout(6500),
        });
        if (!res.ok) return null;
        const { mirrors } = parseAnimeHeavenGateHtml(await res.text(), cleanHash);
        if (mirrors.length === 0) return null;
        const { resolvedUrl, streamKind, activeServerLabel } = await probePlayableBatch(
          mirrors.slice(0, 6),
          async (m) => m
        );
        if (!resolvedUrl) return null;
        const payload = {
          title: cleanHash,
          animeId: '',
          defaultStreamingUrl: resolvedUrl,
          streamEmbeddable: true,
          streamKind: streamKind === 'video' ? 'video' : 'iframe',
          activeServerLabel: activeServerLabel || mirrors[0].label,
          qualities: [
            {
              title: '1080p / 720p HD',
              serverList: mirrors.map((m) => ({
                title: m.label,
                serverId: `url:${m.url}`,
              })),
            },
          ],
          prevEpisode: null,
          nextEpisode: null,
        };
        if (resolvedStreamCache.size > 300) resolvedStreamCache.clear();
        resolvedStreamCache.set(cacheKey, { expiresAt: Date.now() + 10 * 60 * 1000, payload });
        return payload;
      } catch {
        return null;
      }
    }

    if (provider === 'samehadaku' && episodeId.startsWith('direct:')) {
      const epSlug = episodeId.slice(7).replace(/[^a-zA-Z0-9_-]/g, '');
      if (!epSlug) return null;
      try {
        const res = await fetch(`https://v1.samehadaku.si/${encodeURIComponent(epSlug)}/`, {
          headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' },
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) return null;
        const { candidates } = parseSamehadakuDirectEpisodeHtml(await res.text());
        if (candidates.length === 0) return null;
        const { resolvedUrl, streamKind, activeServerLabel } = await probePlayableBatch(
          candidates.slice(0, 6),
          async (c) => ({ label: c.label, url: c.url })
        );
        if (!resolvedUrl) return null;
        const payload = {
          title: cleanSankaTitle(epSlug.replace(/-/g, ' ')),
          animeId: '',
          defaultStreamingUrl: resolvedUrl,
          streamEmbeddable: true,
          streamKind: streamKind === 'video' ? 'video' : 'iframe',
          activeServerLabel: activeServerLabel || candidates[0].label,
          qualities: [
            {
              title: 'HD Mirrors',
              serverList: candidates.map((c) => ({
                title: c.label,
                serverId: `url:${c.url}`,
              })),
            },
          ],
          prevEpisode: null,
          nextEpisode: null,
        };
        if (resolvedStreamCache.size > 300) resolvedStreamCache.clear();
        resolvedStreamCache.set(cacheKey, { expiresAt: Date.now() + 10 * 60 * 1000, payload });
        return payload;
      } catch {
        return null;
      }
    }

    if (provider === 'oploverz') {
      try {
        const res = await fetch(
          `${WAJIK_API_BASE}/oploverz/episode/${encodeURIComponent(episodeId)}`,
          {
            headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/2.0' },
            signal: AbortSignal.timeout(7000),
          }
        );
        if (!res.ok) return null;
        const json: any = await res.json();
        const d = json?.data?.details;
        if (!d) return null;

        const candidates: Array<{ label: string; url: string }> = [];
        if (typeof d.streamingUrl === 'string' && d.streamingUrl.startsWith('http')) {
          candidates.push({ label: 'HD Direct (Blogger)', url: d.streamingUrl });
        }
        if (Array.isArray(d.download)) {
          for (const fmt of d.download) {
            const qList = Array.isArray(fmt?.qualityList) ? fmt.qualityList : [];
            const sortedQ = [...qList].sort((a: any, b: any) => {
              const score = (t: string) =>
                /1080/i.test(t) ? 100 : /720/i.test(t) ? 80 : /480/i.test(t) ? 50 : 20;
              return score(String(b?.title || '')) - score(String(a?.title || ''));
            });
            for (const q of sortedQ) {
              for (const u of Array.isArray(q?.urlList) ? q.urlList : []) {
                const rawUrl = String(u?.url || '');
                if (/pixeldrain\.com|blogger\.com|mp4upload\.com|ok\.ru|wibufile/i.test(rawUrl)) {
                  candidates.push({
                    label: `${String(q?.title || 'HD')} · ${String(u?.title || 'Mirror')}`,
                    url: rawUrl,
                  });
                }
              }
            }
          }
        }

        const { resolvedUrl, streamKind, activeServerLabel } = await probePlayableBatch(
          candidates.slice(0, 6),
          async (c) => c
        );

        const qualities: SankaQualityGroup[] =
          candidates.length > 0
            ? [
                {
                  title: '1080p / 720p HD',
                  serverList: candidates.map((c) => ({
                    title: c.label,
                    serverId: `url:${normalizeStreamUrl(c.url)}`,
                  })),
                },
              ]
            : [];

        const result = {
          title: cleanSankaTitle(d.title || episodeId),
          animeId: String(d.seriesSlug || ''),
          defaultStreamingUrl: resolvedUrl,
          streamEmbeddable: Boolean(resolvedUrl),
          streamKind: streamKind === 'video' ? 'video' : 'iframe',
          activeServerLabel: activeServerLabel || 'HD Direct',
          qualities,
          prevEpisode: d.prevEpisode?.slug || null,
          nextEpisode: d.nextEpisode?.slug || null,
        };
        if (resolvedUrl) {
          if (resolvedStreamCache.size > 300) resolvedStreamCache.clear();
          resolvedStreamCache.set(cacheKey, {
            expiresAt: Date.now() + 10 * 60 * 1000,
            payload: result,
          });
        }
        return result;
      } catch {
        return null;
      }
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
      return result;
    }
    return null;
  } catch {
    return null;
  }
}

  app.get('/api/stream/episode', async (req, res) => {
    const episodeId = String(req.query.episodeId || '')
      .trim()
      .replace(/[^a-zA-Z0-9_:-]/g, '');
    const provRaw = String(req.query.provider || 'otakudesu').toLowerCase();
    const provider: SankaProvider =
      provRaw === 'samehadaku' ||
      provRaw === 'donghua' ||
      provRaw === 'animestream' ||
      provRaw === 'animeheaven' ||
      provRaw === 'oploverz' ||
      provRaw === 'animexin'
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
    const nativeTitle = String(req.query.nativeTitle || '').trim();
    const aliasesParam = String(req.query.aliases || '').trim();
    const excludeProviders = new Set(
      String(req.query.excludeProvider || '')
        .toLowerCase()
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    );
    const epNum = Math.max(1, Number(req.query.ep || req.query.episode) || 1);
    const mediaType = String(req.query.mediaType || 'Anime');
    const includeAdult =
      req.query.includeAdult === '1' ||
      req.query.includeAdult === 'true' ||
      isAdultSearchIntent(title);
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
      // Check Admin custom stream override first (if attached and approved)
      const adminOv = findOverrideByTitle(title, adminStore.catalogOverrides);
      if (
        adminOv?.customStreamUrl &&
        adminOv.policy !== 'blocked' &&
        !excludeProviders.has('admin_custom')
      ) {
        const rawCustom = adminOv.customStreamUrl;
        const isDirect = /\.(m3u8|mp4|webm)(\?|$)/i.test(rawCustom) || rawCustom.startsWith('/api/');
        const finalUrl =
          rawCustom.startsWith('/api/')
            ? rawCustom
            : isDirect
              ? `/api/video-proxy?url=${encodeURIComponent(rawCustom)}`
              : rawCustom;
        res.json({
          found: true,
          provider: 'admin_custom',
          episodeId: `admin-${epNum}`,
          title: `${adminOv.title} — Episode ${epNum}`,
          animeId: adminOv.mediaId,
          defaultStreamingUrl: finalUrl,
          streamEmbeddable: true,
          streamKind: isDirect ? 'video' : 'iframe',
          activeServerLabel: 'Admin Verified Mirror',
          qualities: [
            {
              title: 'HD',
              serverList: [{ title: 'Admin Verified Mirror', serverId: `url:${rawCustom}` }],
            },
          ],
          prevEpisode: null,
          nextEpisode: null,
        });
        return;
      }

      const providedAliases = aliasesParam
        .split('|')
        .map((a) => a.trim())
        .filter((a) => a.length >= 2);
      const queryVariants =
        mediaType === 'Donghua'
          ? expandTitleVariants(title, providedAliases, nativeTitle)
          : await resolveOfficialTitleVariants(title, providedAliases, 'anime', nativeTitle);

      const baseVariants = queryVariants.slice(0, 3);
      const activeVariants = includeAdult && baseVariants[0]
        ? Array.from(new Set([...baseVariants, `${baseVariants[0]} uncensored`])).slice(0, 4)
        : queryVariants.slice(0, 3);
      const tasks = activeVariants.flatMap((q) =>
        mediaType === 'Donghua'
          ? [
              withSearchTimeBudget(fetchDonghuaSearch(q), 5000, []),
              withSearchTimeBudget(fetchOploverzSearch(q), 5000, []),
              withSearchTimeBudget(fetchSamehadakuSearch(q), 5000, []),
            ]
          : [
              withSearchTimeBudget(fetchOploverzSearch(q), 5000, []),
              withSearchTimeBudget(fetchSamehadakuSearch(q), 5000, []),
              withSearchTimeBudget(fetchSankaSearch(q), 5000, []),
              withSearchTimeBudget(fetchAnimeHeavenSearch(q), 5000, []),
              withSearchTimeBudget(fetchDonghuaSearch(q), 5000, []),
            ]
      );
      const [settled, archiveCandidates] = await Promise.all([
        Promise.allSettled(tasks),
        mediaType === 'Donghua'
          ? Promise.resolve([] as MediaItem[])
          : withSearchTimeBudget(fetchAnimeStreamByTitles(activeVariants), 5000, []),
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
      const candidates: MediaItem[] = Array.from(dedup.values()).filter(
        (cand) => !excludeProviders.has(String(cand.sankaProvider || '').toLowerCase())
      );

      const ranked = candidates
        .map((cand) => {
          const bestScore = scoreCandidateAgainstVariants(queryVariants, [cand.title, ...(cand.aliases || [])], {
            includeAdult,
          });
          const hasEp = cand.episodes?.some((e) => e.number === epNum && e.sankaEpisodeId) ? 10 : 0;
          const uncensoredBonus = isUncensoredOrAdultReleaseTitle(cand.title)
            ? includeAdult
              ? 38
              : 14
            : 0;
          const provBonus =
            cand.sankaProvider === 'animestream'
              ? 32
              : cand.sankaProvider === 'oploverz'
                ? 22
                : cand.sankaProvider === 'animeheaven'
                  ? 16
                  : cand.sankaProvider === 'otakudesu'
                    ? 10
                    : cand.sankaProvider === 'samehadaku'
                      ? 8
                      : 2;
          return { cand, bestScore, totalScore: bestScore + hasEp + uncensoredBonus + provBonus };
        })
        .filter((x) => x.bestScore >= 52)
        .sort((a, b) => b.totalScore - a.totalScore);

      let bestIframeFallback: any = null;
      const tryResolveCand = async (cand: MediaItem) => {
        const directMatch = cand.episodes?.find((e) => e.number === epNum && e.sankaEpisodeId);
        if (directMatch?.sankaEpisodeId) {
          const prov = directMatch.sankaProvider || cand.sankaProvider || 'samehadaku';
          if (!excludeProviders.has(String(prov).toLowerCase())) {
            const stream = await resolveStreamForEpisode(prov, directMatch.sankaEpisodeId);
            if (stream && stream.defaultStreamingUrl) {
              return {
                found: true,
                provider: prov,
                episodeId: directMatch.sankaEpisodeId,
                ...stream,
              };
            }
          }
        }
        if (cand.sankaAnimeId && cand.sankaProvider && !excludeProviders.has(String(cand.sankaProvider).toLowerCase())) {
          const detail = await fetchSankaDetailByProvider(cand.sankaProvider, cand.sankaAnimeId);
          const epMatch =
            detail?.episodes?.find((e) => e.number === epNum && e.sankaEpisodeId) ||
            (mediaType === 'Movie' ? detail?.episodes?.[0] : undefined);
          if (epMatch?.sankaEpisodeId) {
            const prov = epMatch.sankaProvider || cand.sankaProvider;
            if (!excludeProviders.has(String(prov).toLowerCase())) {
              const stream = await resolveStreamForEpisode(prov, epMatch.sankaEpisodeId);
              if (stream && stream.defaultStreamingUrl) {
                return {
                  found: true,
                  provider: prov,
                  episodeId: epMatch.sankaEpisodeId,
                  ...stream,
                };
              }
            }
          }
        }
        return null;
      };

      const topCandidates = ranked.slice(0, 9).map((r) => r.cand);
      for (let i = 0; i < topCandidates.length; i += 3) {
        const batch = topCandidates.slice(i, i + 3);
        const batchResults = await Promise.all(
          batch.map((c) => withSearchTimeBudget(tryResolveCand(c), 7500, null))
        );
        const validPayloads = batchResults.filter(Boolean);
        const videoPayloads = validPayloads
          .filter((p) => p.streamKind === 'video')
          .sort(
            (a, b) =>
              scoreStreamHostReliability(String(b.defaultStreamingUrl || ''), String(b.activeServerLabel || '')) -
              scoreStreamHostReliability(String(a.defaultStreamingUrl || ''), String(a.activeServerLabel || ''))
          );
        if (videoPayloads[0]) {
          res.json(videoPayloads[0]);
          return;
        }
        if (!bestIframeFallback && validPayloads[0]) {
          bestIframeFallback = validPayloads[0];
        }
      }

      if (!excludeProviders.has('archive') && !excludeProviders.has('dailymotion')) {
        const globalFallback = await resolveGlobalArchiveAndDailymotion(
          queryVariants,
          epNum,
          mediaType === 'Movie'
        );
        if (globalFallback && !excludeProviders.has(String(globalFallback.provider || '').toLowerCase())) {
          if (globalFallback.streamKind === 'video' || !bestIframeFallback) {
            res.json(globalFallback);
            return;
          }
        }
      }

      if (bestIframeFallback) {
        res.json(bestIframeFallback);
        return;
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

  const audioTracksCache = createTimedSearchCache<{ dubTracks: AudioTrackOption[] }>(160, 8 * 60 * 1000);

  app.get('/api/stream/audio-tracks', async (req, res) => {
    const title = String(req.query.title || '').trim();
    const nativeTitle = String(req.query.nativeTitle || '').trim();
    const aliasesParam = String(req.query.aliases || '').trim();
    const epNum = Math.max(1, Number(req.query.ep || req.query.episode) || 1);
    const mediaType = String(req.query.mediaType || 'Anime');
    if (!title) {
      res.json({ dubTracks: [] });
      return;
    }

    const cacheKey = `${mediaType}:${title.toLowerCase()}:ep${epNum}`;
    const cached = audioTracksCache.get(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const providedAliases = aliasesParam
        .split('|')
        .map((a) => a.trim())
        .filter((a) => a.length >= 2);
      const baseVariants = expandTitleVariants(title, providedAliases, nativeTitle);
      const primaryBase = baseVariants[0] || title;
      const dubSearchQueries = Array.from(
        new Set([
          primaryBase,
          `${primaryBase} dub`,
          `${primaryBase} english dub`,
          `${primaryBase} hindi dub`,
          `${primaryBase} bangla dub`,
          `${primaryBase} indo dub`,
          `${primaryBase} fan dub`,
          `${primaryBase} multi audio`,
        ])
      ).slice(0, 6);

      const tasks = dubSearchQueries.flatMap((q) => [
        withSearchTimeBudget(fetchOploverzSearch(q), 2200, []),
        withSearchTimeBudget(fetchSamehadakuSearch(q), 2200, []),
        withSearchTimeBudget(fetchSankaSearch(q), 2200, []),
        ...(mediaType === 'Donghua' ? [withSearchTimeBudget(fetchDonghuaSearch(q), 2200, [])] : []),
      ]);
      const [settled, archiveCandidates] = await Promise.all([
        Promise.allSettled(tasks),
        mediaType === 'Donghua' ? Promise.resolve([] as MediaItem[]) : fetchAnimeStreamByTitles(dubSearchQueries),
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

      const candidates = Array.from(dedup.values())
        .map((cand) => {
          const score = scoreCandidateAgainstVariants(baseVariants, [cand.title, ...(cand.aliases || [])], {
            includeAdult: true,
          });
          const hasDubTag = /\b(dub|dubbed|fan[\s-]*dub|fandub|multi[\s-]*audio|dual[\s-]*audio|hindi|bangla|urdu|spanish|arabic|indo\s*dub)\b/i.test(
            cand.title
          );
          return { cand, score, hasDubTag };
        })
        .filter((x) => x.score >= 52)
        .sort((a, b) => (b.hasDubTag ? 1 : 0) - (a.hasDubTag ? 1 : 0) || b.score - a.score)
        .slice(0, 8);

      const discovered: AudioTrackOption[] = [];
      const seenKeys = new Set<string>();

      await Promise.allSettled(
        candidates.map(async ({ cand, hasDubTag }) => {
          let targetEp = cand.episodes?.find((e) => e.number === epNum && e.sankaEpisodeId);
          let prov: SankaProvider = (targetEp?.sankaProvider || cand.sankaProvider || 'samehadaku') as SankaProvider;
          if (!targetEp?.sankaEpisodeId && cand.sankaAnimeId && cand.sankaProvider) {
            const detail = await withSearchTimeBudget(
              fetchSankaDetailByProvider(cand.sankaProvider, cand.sankaAnimeId),
              2600,
              null
            );
            targetEp = detail?.episodes?.find((e) => e.number === epNum && e.sankaEpisodeId);
            if (targetEp?.sankaProvider) prov = targetEp.sankaProvider;
          }
          if (!targetEp?.sankaEpisodeId) return;

          const stream = await withSearchTimeBudget(resolveStreamForEpisode(prov, targetEp.sankaEpisodeId), 2600, null);
          if (!stream || !Array.isArray(stream.qualities)) return;

          const tracks = detectDubMirrorsFromQualities(stream.qualities, {
            provider: prov,
            seriesTitle: cand.title,
            includeTitleTaggedServers: hasDubTag,
          });
          for (const t of tracks) {
            const k = `${t.mirrorProvider || prov}:${t.mirrorServerId || t.id}`;
            if (!seenKeys.has(k)) {
              seenKeys.add(k);
              discovered.push(t);
            }
          }
        })
      );

      const payload = { dubTracks: discovered };
      audioTracksCache.set(cacheKey, payload);
      res.json(payload);
    } catch {
      res.json({ dubTracks: [] });
    }
  });

  app.get('/api/sanka/episode/:episodeId', async (req, res) => {
    const episodeId = String(req.params.episodeId || '')
      .trim()
      .replace(/[^a-zA-Z0-9_:-]/g, '');
    const provRaw = String(req.query.provider || 'otakudesu').toLowerCase();
    const provider: SankaProvider =
      provRaw === 'samehadaku' ||
      provRaw === 'donghua' ||
      provRaw === 'animestream' ||
      provRaw === 'animeheaven' ||
      provRaw === 'oploverz' ||
      provRaw === 'animexin'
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
      provRaw === 'samehadaku' ||
      provRaw === 'donghua' ||
      provRaw === 'animestream' ||
      provRaw === 'animeheaven' ||
      provRaw === 'oploverz' ||
      provRaw === 'animexin'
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
      provRaw === 'samehadaku' ||
      provRaw === 'donghua' ||
      provRaw === 'animestream' ||
      provRaw === 'animeheaven' ||
      provRaw === 'oploverz' ||
      provRaw === 'animexin'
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

  interface UniversalSearchPayload {
    mode: 'normal' | 'universal';
    items: MediaItem[];
    sourcesQueried: string[];
    adultGateSuggested: boolean;
    hiddenAdultCount: number;
  }

  const universalSearchCache = createTimedSearchCache<UniversalSearchPayload>(160, 6 * 60 * 1000);
  const universalBrowseCache = createTimedSearchCache<UniversalSearchPayload>(40, 10 * 60 * 1000);
  const matureHubCache = createTimedSearchCache<{
    tab: MatureHubTab;
    page: number;
    hasMore: boolean;
    items: MediaItem[];
    sourcesQueried: string[];
  }>(120, 10 * 60 * 1000);
  const matureNewsCache = createTimedSearchCache<{
    category: MatureNewsCategory;
    page: number;
    hasMore: boolean;
    updatedAt: string;
    items: MatureNewsItem[];
    sourcesQueried: string[];
  }>(60, 8 * 60 * 1000);

  const MANGADEX_SAFE_TAG_IDS: Record<string, string> = {
    thriller: '07251805-a27e-4d59-b488-f0bfbec15168',
    action: '391b0423-d847-456f-aff0-8b0cfc03066b',
    psychological: '3b60b75c-a2d7-4860-ab56-05f391bb889c',
    romance: '423e2eae-a7a2-4a8b-ac03-a8351462d71d',
    comedy: '4d32cc48-9f00-4cca-9b5a-a839f0764984',
    'reverse harem': '65761a2a-415e-47f3-bef2-a9dababba7a6',
    harem: 'aafb99c1-7f60-43fa-b75f-fc9502ce29c7',
    drama: 'b9af3a63-f058-46de-a9a0-e0c13906197a',
    'school life': 'caaa44eb-cd40-4177-b930-79d3ef2afe87',
    horror: 'cdad7e68-1419-41dd-bdce-27753074a640',
    fantasy: 'cdc58593-87dd-415e-bbc0-2ec27bf404cc',
    'monster girls': 'dd1f77c5-dea9-4e2b-97ae-224af09caf99',
    'slice of life': 'e5301a23-ebd9-49dd-a0cb-2add944c7fe9',
    supernatural: 'eabc5b4c-6aff-42f3-b657-3e90cbd00b75',
    gyaru: 'fad12b5e-68ba-460e-b933-9ae8318f5b65',
  };

  async function fetchMangaDexMatureSafe(options: {
    originalLanguage?: string[];
    contentRating?: Array<'safe' | 'suggestive'>;
    includedTagName?: string;
    order?: 'followedCount' | 'rating' | 'latestUploadedChapter';
    limit?: number;
    offset?: number;
  }): Promise<MediaItem[]> {
    try {
      const limit = Math.max(1, Math.min(48, options.limit || 24));
      const offset = Math.max(0, Math.min(9900, options.offset || 0));
      const params = new URLSearchParams();
      params.set('limit', String(limit));
      params.set('offset', String(offset));
      params.append('includes[]', 'cover_art');
      params.append('includes[]', 'author');
      const orderField = options.order || 'followedCount';
      params.set(`order[${orderField}]`, 'desc');
      const ratings = options.contentRating?.length ? options.contentRating : ['safe', 'suggestive'];
      for (const r of ratings) params.append('contentRating[]', r);
      for (const lang of options.originalLanguage || []) {
        params.append('originalLanguage[]', lang);
      }
      const tagKey = String(options.includedTagName || '').trim().toLowerCase();
      if (tagKey && MANGADEX_SAFE_TAG_IDS[tagKey]) {
        params.append('includedTags[]', MANGADEX_SAFE_TAG_IDS[tagKey]);
      }
      const response = await fetch(`https://api.mangadex.org/manga?${params.toString()}`, {
        headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/2.1' },
        signal: AbortSignal.timeout(4500),
      });
      if (!response.ok) return [];
      const j: any = await response.json();
      const list = Array.isArray(j?.data) ? j.data : [];
      return list
        .map((raw: any, idx: number): MediaItem => {
          const attrs = raw.attributes || {};
          const titleObj = attrs.title || {};
          const title =
            titleObj.en || titleObj['ja-ro'] || Object.values(titleObj)[0] || 'Untitled';
          const origLang = String(attrs.originalLanguage || 'ja').toLowerCase();
          const originVal: MediaOrigin =
            origLang === 'ko' ? 'Korean' : origLang === 'zh' || origLang === 'zh-hk' ? 'Chinese' : origLang === 'en' ? 'English' : 'Japanese';
          const mType: MediaType =
            origLang === 'ko' ? 'Manhwa' : origLang === 'zh' || origLang === 'zh-hk' ? 'Manhua' : origLang === 'en' ? 'Comic' : 'Manga';
          const coverRel = (raw.relationships || []).find((rel: any) => rel.type === 'cover_art');
          const coverFile = coverRel?.attributes?.fileName;
          const authorRel = (raw.relationships || []).find((rel: any) => rel.type === 'author');
          const id = normalizeMediaId(`md-${raw.id}`);
          const coverUrl = coverFile
            ? `https://uploads.mangadex.org/covers/${raw.id}/${coverFile}.512.jpg`
            : `/api/artwork/${id}.svg`;
          const genresList: string[] = Array.isArray(attrs.tags)
            ? attrs.tags.map((t: any) => t?.attributes?.name?.en).filter(Boolean).slice(0, 6)
            : [];
          const mdRating = String(attrs.contentRating || 'suggestive').toLowerCase();
          const isUnexpectedExplicit = mdRating === 'erotica' || mdRating === 'pornographic';
          const hasMatureMdTag = genresList.some((g) =>
            /ecchi|harem|gyaru|sexual|ero|adult|mature|suggestive/i.test(String(g))
          );
          if (
            mdRating === 'suggestive' &&
            (hasMatureMdTag || options.includedTagName) &&
            !genresList.some((g) => g.toLowerCase() === 'ecchi')
          ) {
            genresList.push('Ecchi');
          }
          if (options.includedTagName && !genresList.some((g) => g.toLowerCase() === options.includedTagName!.toLowerCase())) {
            genresList.unshift(options.includedTagName);
          }
          return {
            id,
            title: String(title),
            nativeTitle: titleObj.ja || titleObj.ko || titleObj.zh || undefined,
            aliases: [],
            mediaType: mType,
            origin: originVal,
            year: Number(attrs.year || 2024),
            status: attrs.status === 'completed' ? 'Completed' : 'Ongoing',
            studioOrAuthor: String(authorRel?.attributes?.name || `${originVal} Creator`),
            rating: 8.4,
            ratingCount: 520,
            popularity:
              mdRating === 'suggestive'
                ? Math.max(7500, 11850 - Math.floor(offset * 10) - idx * 35)
                : Math.max(5800, 7400 - Math.floor(offset * 6) - idx * 35),
            genres: genresList.length > 0 ? genresList : ['Drama'],
            synopsis: String(attrs.description?.en || 'Non-explicit mature comic indexed via MangaDex.'),
            coverUrl,
            bannerUrl: coverUrl,
            audioLanguages: [],
            subtitleLanguages: ['English', 'Bangla'],
            resolutions: [],
            episodeCount: 0,
            chapterCount: Number(attrs.lastChapter || 36) || 36,
            sourceLabel: 'MangaDex Mature',
            isAdult: isUnexpectedExplicit,
            contentRating: isUnexpectedExplicit ? 'adult' : mdRating === 'suggestive' ? 'suggestive' : 'safe',
          };
        })
        .filter((item: MediaItem) => isGenuineMatureHubItem(item));
    } catch {
      return [];
    }
  }

  async function fetchAniListMatureSafe(options: {
    type: 'ANIME' | 'MANGA';
    genres?: string[];
    tags?: string[];
    countryOfOrigin?: 'JP' | 'KR' | 'CN';
    page?: number;
    perPage?: number;
    suggestiveBoost?: boolean;
    sort?: 'POPULARITY_DESC' | 'START_DATE_DESC' | 'TRENDING_DESC';
    status?: 'RELEASING' | 'NOT_YET_RELEASED';
  }): Promise<MediaItem[]> {
    if (isAniListCoolingDown()) return [];
    try {
      const safePage = Math.max(1, Math.min(250, Math.floor(options.page || 1)));
      const perPage = Math.max(1, Math.min(35, Math.floor(options.perPage || 24)));
      const query = `
        query ($page: Int, $perPage: Int, $type: MediaType, $genres: [String], $tags: [String], $country: CountryCode, $sort: [MediaSort], $status: MediaStatus) {
          Page(page: $page, perPage: $perPage) {
            media(type: $type, isAdult: false, genre_in: $genres, tag_in: $tags, countryOfOrigin: $country, status: $status, sort: $sort) {
              id
              idMal
              type
              format
              status
              episodes
              chapters
              seasonYear
              startDate { year month day }
              nextAiringEpisode { episode airingAt }
              countryOfOrigin
              genres
              isAdult
              averageScore
              popularity
              siteUrl
              synonyms
              description(asHtml: false)
              title { english romaji native }
              coverImage { large extraLarge }
              bannerImage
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
        body: JSON.stringify({
          query,
          variables: {
            page: safePage,
            perPage,
            type: options.type,
            genres: options.genres?.length ? options.genres : null,
            tags: options.tags?.length ? options.tags : null,
            country: options.countryOfOrigin || null,
            sort: [options.sort || 'POPULARITY_DESC'],
            status: options.status || null,
          },
        }),
        signal: AbortSignal.timeout(4200),
      });
      if (response.status === 429) {
        aniListCooldownUntil = Date.now() + 20 * 1000;
        return [];
      }
      if (!response.ok) return [];
      const json: any = await response.json();
      const rawList = Array.isArray(json?.data?.Page?.media) ? json.data.Page.media : [];
      return rawList
        .map((raw: any, idx: number): MediaItem => {
          const item = mapAniListMedia(raw);
          const hasEcchi = item.genres.some((g) => g.toLowerCase() === 'ecchi');
          const shouldSuggest = Boolean(options.suggestiveBoost || hasEcchi);
          const boostedPopularity = shouldSuggest
            ? 11100 - (safePage - 1) * 350 - idx * 30
            : Math.min(10200, Math.max(6000, Math.round((item.popularity || 5000) / 30)));
          return {
            ...item,
            popularity: boostedPopularity,
            contentRating:
              item.isAdult === true ? 'adult' : shouldSuggest ? 'suggestive' : item.contentRating,
          };
        })
        .filter((item: MediaItem) => isSafeMatureCatalogItem(item));
    } catch {
      return [];
    }
  }

  app.get('/api/mature-hub', async (req, res) => {
    const rawTab = String(req.query.tab || 'anime').toLowerCase();
    const tab: MatureHubTab =
      rawTab === 'manga' || rawTab === 'manhwa' || rawTab === 'romance' ? rawTab : 'anime';
    const genre = String(req.query.genre || 'All').trim() || 'All';
    const rawSort = String(req.query.sort || 'popular').toLowerCase();
    const sort: MatureSortOrder =
      rawSort === 'rating' || rawSort === 'newest' ? rawSort : 'popular';
    const page = Math.max(1, Math.min(250, Math.floor(Number(req.query.page) || 1)));

    const cacheKey = `mhub-v3:${tab}:${genre.toLowerCase()}:${sort}:p${page}`;
    const cached = matureHubCache.get(cacheKey);
    if (cached) {
      const manualMature = Object.values(adminStore.catalogOverrides)
        .filter((ov) => (ov.policy === 'mature_only' || ov.policy === 'featured') && ov.isManual)
        .map(buildMediaItemFromOverride);
      const patched = applyAdminOverridesToItems(
        [...manualMature, ...(cached.items || [])],
        adminStore.catalogOverrides,
        'mature'
      );
      res.json({ ...cached, items: patched });
      return;
    }

    const orderParam: 'popularity' | 'ranked' | 'aired_on' =
      sort === 'rating' ? 'ranked' : sort === 'newest' ? 'aired_on' : 'popularity';
    const aniSort: 'POPULARITY_DESC' | 'START_DATE_DESC' =
      sort === 'newest' ? 'START_DATE_DESC' : 'POPULARITY_DESC';
    const safeLocalFallback =
      page === 1 ? WORLDWIDE_CATALOG.filter((m) => isGenuineMatureHubItem(m)) : [];

    try {
      const gKey = genre.toLowerCase();
      const mdOrder: 'followedCount' | 'rating' | 'latestUploadedChapter' =
        sort === 'rating' ? 'rating' : sort === 'newest' ? 'latestUploadedChapter' : 'followedCount';
      let upstreamPool: MediaItem[] = [];
      let sourcesQueried: string[] = [];

      if (tab === 'anime') {
        const aniGenres =
          gKey === 'all'
            ? ['Ecchi']
            : ['ecchi', 'comedy', 'psychological', 'thriller', 'horror', 'romance'].includes(gKey)
              ? [genre]
              : undefined;
        const aniTags = gKey === 'harem' ? ['Female Harem', 'Male Harem'] : gKey === 'seinen' || gKey === 'josei' ? [genre] : gKey === 'all' ? ['Nudity'] : undefined;

        const batches = await Promise.all(
          gKey === 'ecchi' || gKey === 'harem'
            ? [
                withSearchTimeBudget(
                  fetchShikimoriByGenre('animes', gKey, gKey === 'ecchi' ? 24 : 16, orderParam, page, 'r_plus'),
                  4500,
                  []
                ),
                withSearchTimeBudget(
                  fetchShikimoriByGenre('animes', gKey, 20, orderParam, page, 'r_plus,r'),
                  4500,
                  []
                ),
                withSearchTimeBudget(
                  fetchAniListMatureSafe({
                    type: 'ANIME',
                    genres: gKey === 'ecchi' ? ['Ecchi'] : undefined,
                    tags: gKey === 'harem' ? ['Female Harem', 'Male Harem'] : undefined,
                    page,
                    perPage: 25,
                    suggestiveBoost: true,
                    sort: aniSort,
                  }),
                  4200,
                  []
                ),
              ]
            : gKey !== 'all' && SHIKIMORI_ANIME_GENRE_IDS[gKey]
              ? [
                  withSearchTimeBudget(fetchShikimoriByGenre('animes', gKey, 20, orderParam, page, 'r_plus'), 4500, []),
                  withSearchTimeBudget(fetchShikimoriByGenre('animes', gKey, 24, orderParam, page, 'r_plus,r'), 4500, []),
                  withSearchTimeBudget(
                    fetchAniListMatureSafe({
                      type: 'ANIME',
                      genres: aniGenres,
                      tags: aniTags,
                      page,
                      perPage: 22,
                      sort: aniSort,
                    }),
                    4200,
                    []
                  ),
                ]
              : [
                  withSearchTimeBudget(fetchShikimoriByGenre('animes', 'ecchi', 24, orderParam, page, 'r_plus'), 4500, []),
                  withSearchTimeBudget(fetchShikimoriByGenre('animes', 'harem', 16, orderParam, page, 'r_plus'), 4500, []),
                  withSearchTimeBudget(fetchShikimoriByRating('animes', 'r_plus', 30, orderParam, page), 4500, []),
                  withSearchTimeBudget(
                    fetchAniListMatureSafe({
                      type: 'ANIME',
                      genres: ['Ecchi'],
                      page,
                      perPage: 24,
                      suggestiveBoost: true,
                      sort: aniSort,
                    }),
                    4200,
                    []
                  ),
                ]
        );
        upstreamPool = batches.flat();
        sourcesQueried = ['MAL / Shikimori (R+ / R · Non-Explicit)', 'AniList (Non-Explicit)', 'soraka.tv Infinite Feed'];
      } else if (tab === 'manga') {
        const mdOffset = (page - 1) * 20;
        const batches = await Promise.all(
          gKey === 'ecchi' || gKey === 'harem'
            ? [
                withSearchTimeBudget(fetchShikimoriByGenre('mangas', gKey, 28, orderParam, page), 4500, []),
                withSearchTimeBudget(
                  fetchMangaDexMatureSafe({
                    originalLanguage: ['ja'],
                    contentRating: ['suggestive'],
                    includedTagName: gKey === 'harem' ? 'Harem' : undefined,
                    order: mdOrder,
                    limit: 20,
                    offset: mdOffset,
                  }),
                  4500,
                  []
                ),
                withSearchTimeBudget(
                  fetchMangaDexMatureSafe({
                    originalLanguage: ['ja'],
                    contentRating: ['suggestive'],
                    includedTagName: 'gyaru',
                    order: mdOrder,
                    limit: 12,
                    offset: (page - 1) * 12,
                  }),
                  4500,
                  []
                ),
                withSearchTimeBudget(
                  fetchAniListMatureSafe({
                    type: 'MANGA',
                    countryOfOrigin: 'JP',
                    genres: gKey === 'ecchi' ? ['Ecchi'] : undefined,
                    tags: gKey === 'harem' ? ['Female Harem', 'Male Harem'] : undefined,
                    page,
                    perPage: 20,
                    suggestiveBoost: true,
                    sort: aniSort,
                  }),
                  4200,
                  []
                ),
              ]
            : gKey !== 'all' && SHIKIMORI_MANGA_GENRE_IDS[gKey]
              ? [
                  withSearchTimeBudget(fetchShikimoriByGenre('mangas', gKey, 28, orderParam, page), 4500, []),
                  withSearchTimeBudget(
                    fetchMangaDexMatureSafe({
                      originalLanguage: ['ja'],
                      contentRating: ['suggestive'],
                      includedTagName: gKey !== 'seinen' && gKey !== 'josei' ? genre : undefined,
                      order: mdOrder,
                      limit: 20,
                      offset: mdOffset,
                    }),
                    4500,
                    []
                  ),
                  withSearchTimeBudget(
                    fetchAniListMatureSafe({
                      type: 'MANGA',
                      countryOfOrigin: 'JP',
                      genres: gKey !== 'seinen' && gKey !== 'josei' ? [genre] : undefined,
                      tags: gKey === 'seinen' || gKey === 'josei' ? [genre] : undefined,
                      page,
                      perPage: 20,
                      sort: aniSort,
                    }),
                    4200,
                    []
                  ),
                ]
              : [
                  withSearchTimeBudget(fetchShikimoriByGenre('mangas', 'ecchi', 20, orderParam, page), 4500, []),
                  withSearchTimeBudget(fetchShikimoriByGenre('mangas', 'harem', 14, orderParam, page), 4500, []),
                  withSearchTimeBudget(fetchShikimoriByGenre('mangas', 'seinen', 14, orderParam, page), 4500, []),
                  withSearchTimeBudget(
                    fetchMangaDexMatureSafe({
                      originalLanguage: ['ja'],
                      contentRating: ['suggestive'],
                      order: mdOrder,
                      limit: 20,
                      offset: mdOffset,
                    }),
                    4500,
                    []
                  ),
                  withSearchTimeBudget(
                    fetchMangaDexMatureSafe({
                      originalLanguage: ['ja'],
                      contentRating: ['suggestive'],
                      includedTagName: 'Harem',
                      order: mdOrder,
                      limit: 12,
                      offset: (page - 1) * 12,
                    }),
                    4500,
                    []
                  ),
                  withSearchTimeBudget(
                    fetchMangaDexMatureSafe({
                      originalLanguage: ['ja'],
                      contentRating: ['suggestive'],
                      includedTagName: 'gyaru',
                      order: mdOrder,
                      limit: 12,
                      offset: (page - 1) * 12,
                    }),
                    4500,
                    []
                  ),
                  withSearchTimeBudget(
                    fetchAniListMatureSafe({
                      type: 'MANGA',
                      countryOfOrigin: 'JP',
                      genres: ['Ecchi'],
                      page,
                      perPage: 20,
                      suggestiveBoost: true,
                      sort: aniSort,
                    }),
                    4200,
                    []
                  ),
                ]
        );
        upstreamPool = batches.flat();
        sourcesQueried = ['MAL / Shikimori Manga', 'MangaDex Suggestive', 'AniList Manga (Non-Explicit)'];
      } else if (tab === 'manhwa') {
        const mdTag = gKey !== 'all' ? genre : undefined;
        const prefersSuggestive = gKey === 'all' || gKey === 'romance' || gKey === 'comedy' || gKey === 'harem';
        const ratings: Array<'safe' | 'suggestive'> = prefersSuggestive ? ['suggestive'] : ['safe', 'suggestive'];
        const [koHarem, koSuggestive, koRomance, zhItems, koSafe, aniKrItems] = await Promise.all([
          gKey === 'all'
            ? withSearchTimeBudget(
                fetchMangaDexMatureSafe({
                  originalLanguage: ['ko'],
                  contentRating: ['suggestive'],
                  includedTagName: 'Harem',
                  order: mdOrder,
                  limit: 18,
                  offset: (page - 1) * 18,
                }),
                4500,
                []
              )
            : Promise.resolve([]),
          withSearchTimeBudget(
            fetchMangaDexMatureSafe({
              originalLanguage: ['ko'],
              contentRating: ratings,
              includedTagName: mdTag,
              order: mdOrder,
              limit: 20,
              offset: (page - 1) * 20,
            }),
            4500,
            []
          ),
          gKey === 'all'
            ? withSearchTimeBudget(
                fetchMangaDexMatureSafe({
                  originalLanguage: ['ko'],
                  contentRating: ['suggestive'],
                  includedTagName: 'Romance',
                  order: mdOrder,
                  limit: 14,
                  offset: (page - 1) * 14,
                }),
                4500,
                []
              )
            : Promise.resolve([]),
          withSearchTimeBudget(
            fetchMangaDexMatureSafe({
              originalLanguage: ['zh', 'zh-hk'],
              contentRating: ratings,
              includedTagName: mdTag,
              order: mdOrder,
              limit: 18,
              offset: (page - 1) * 18,
            }),
            4500,
            []
          ),
          prefersSuggestive
            ? withSearchTimeBudget(
                fetchMangaDexMatureSafe({
                  originalLanguage: ['ko'],
                  contentRating: ['safe'],
                  includedTagName: mdTag,
                  order: mdOrder,
                  limit: 10,
                  offset: (page - 1) * 10,
                }),
                4500,
                []
              )
            : Promise.resolve([]),
          withSearchTimeBudget(
            fetchAniListMatureSafe({
              type: 'MANGA',
              countryOfOrigin: 'KR',
              genres: gKey !== 'all' ? [genre] : undefined,
              tags: gKey === 'all' ? ['Nudity'] : undefined,
              page,
              perPage: 20,
              suggestiveBoost: gKey === 'all' || gKey === 'romance',
              sort: aniSort,
            }),
            4200,
            []
          ),
        ]);
        upstreamPool = [...koHarem, ...koSuggestive, ...koRomance, ...zhItems, ...aniKrItems, ...koSafe];
        sourcesQueried = ['MangaDex Manhwa & Manhua (Suggestive / Safe)', 'AniList Manhwa (Non-Explicit)'];
      } else {
        const shikiKey = gKey !== 'all' && SHIKIMORI_ANIME_GENRE_IDS[gKey] ? gKey : 'ecchi';
        const shikiMangaKey = gKey !== 'all' && SHIKIMORI_MANGA_GENRE_IDS[gKey] ? gKey : 'ecchi';
        const [
          shikiAnimePrimary,
          shikiAnimeHarem,
          shikiRPlusAll,
          shikiMangaPrimary,
          shikiMangaHarem,
          mdSuggestive,
          mdJaHarem,
          mdKoSuggestive,
          aniEcchiAnime,
        ] = await Promise.all([
          withSearchTimeBudget(fetchShikimoriByGenre('animes', shikiKey, 20, orderParam, page, 'r_plus'), 4500, []),
          gKey === 'all'
            ? withSearchTimeBudget(fetchShikimoriByGenre('animes', 'harem', 14, orderParam, page, 'r_plus'), 4500, [])
            : Promise.resolve([]),
          gKey === 'all'
            ? withSearchTimeBudget(fetchShikimoriByRating('animes', 'r_plus', 20, orderParam, page), 4500, [])
            : Promise.resolve([]),
          withSearchTimeBudget(fetchShikimoriByGenre('mangas', shikiMangaKey, 14, orderParam, page), 4500, []),
          gKey === 'all'
            ? withSearchTimeBudget(fetchShikimoriByGenre('mangas', 'harem', 10, orderParam, page), 4500, [])
            : Promise.resolve([]),
          withSearchTimeBudget(
            fetchMangaDexMatureSafe({
              originalLanguage: ['ja'],
              contentRating: ['suggestive'],
              includedTagName: gKey !== 'all' && gKey !== 'ecchi' ? genre : 'gyaru',
              order: mdOrder,
              limit: 14,
              offset: (page - 1) * 14,
            }),
            4500,
            []
          ),
          gKey === 'all'
            ? withSearchTimeBudget(
                fetchMangaDexMatureSafe({
                  originalLanguage: ['ja'],
                  contentRating: ['suggestive'],
                  includedTagName: 'Harem',
                  order: mdOrder,
                  limit: 12,
                  offset: (page - 1) * 12,
                }),
                4500,
                []
              )
            : Promise.resolve([]),
          withSearchTimeBudget(
            fetchMangaDexMatureSafe({
              originalLanguage: ['ko', 'zh'],
              contentRating: ['suggestive'],
              includedTagName: gKey !== 'all' && gKey !== 'ecchi' ? genre : 'Harem',
              order: mdOrder,
              limit: 14,
              offset: (page - 1) * 14,
            }),
            4500,
            []
          ),
          withSearchTimeBudget(
            fetchAniListMatureSafe({
              type: 'ANIME',
              genres: gKey !== 'all' ? [genre] : ['Ecchi'],
              page,
              perPage: 18,
              suggestiveBoost: true,
              sort: aniSort,
            }),
            4200,
            []
          ),
        ]);
        upstreamPool = [
          ...shikiAnimePrimary,
          ...shikiAnimeHarem,
          ...shikiRPlusAll,
          ...shikiMangaPrimary,
          ...shikiMangaHarem,
          ...mdSuggestive,
          ...mdJaHarem,
          ...mdKoSuggestive,
          ...aniEcchiAnime,
        ];
        sourcesQueried = ['MAL / Shikimori (R+ / Ecchi · Non-Explicit)', 'MangaDex Suggestive', 'AniList Ecchi'];
      }

      const manualMature = Object.values(adminStore.catalogOverrides)
        .filter((ov) => (ov.policy === 'mature_only' || ov.policy === 'featured') && ov.isManual)
        .map(buildMediaItemFromOverride);
      const rawItems = filterAndSortMatureItems([...upstreamPool, ...safeLocalFallback], {
        tab,
        genre,
        sort,
      }).slice(0, 72);
      const hasMore = upstreamPool.length >= 4 && page < 250;
      const cachePayload = { tab, page, hasMore, items: rawItems, sourcesQueried };
      if (rawItems.length > 0) matureHubCache.set(cacheKey, cachePayload);
      const items = applyAdminOverridesToItems(
        page === 1 ? [...manualMature, ...rawItems] : rawItems,
        adminStore.catalogOverrides,
        'mature'
      );
      res.json({ tab, page, hasMore, items, sourcesQueried });
    } catch {
      const items = filterAndSortMatureItems(safeLocalFallback, { tab, genre, sort }).slice(0, 36);
      res.json({
        tab,
        page,
        hasMore: false,
        items,
        sourcesQueried: ['soraka.tv Catalog'],
      });
    }
  });

  app.get('/api/mature-hub/news', async (req, res) => {
    const rawCat = String(req.query.category || 'all').toLowerCase();
    const category: MatureNewsCategory =
      rawCat === 'airing' || rawCat === 'upcoming' || rawCat === 'fresh_manga' || rawCat === 'fresh_manhwa'
        ? rawCat
        : 'all';
    const page = Math.max(1, Math.min(100, Math.floor(Number(req.query.page) || 1)));
    const forceRefresh = req.query.refresh === '1';

    const cacheKey = `mhub-news-v4:${category}:p${page}`;
    if (!forceRefresh) {
      const cached = matureNewsCache.get(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
    }

    const KIDS_BLOCK_RE = /\b(crayon shin-chan|shin-chan|chiikawa|spongebob|suponjibobu|anpanman|pokemon|pokémon|doraemon|chibi maruko|sazae-san|precure|pretty cure|beyblade|yu-gi-oh|nintama|boboiboy|upin|ipin|peppa)\b/i;

    async function fetchKitsuMatureNews(options: {
      newsCategory: 'airing' | 'upcoming';
      status?: 'current' | 'upcoming';
      categorySlug?: string;
      ageRating?: 'R';
      seasonYear?: number;
      sort?: string;
      limit: number;
      badgeEn?: string;
      badgeBn?: string;
    }): Promise<MatureNewsItem[]> {
      try {
        const params = new URLSearchParams();
        if (options.status) params.set('filter[status]', options.status);
        if (options.categorySlug) params.set('filter[categories]', options.categorySlug);
        if (options.ageRating) params.set('filter[ageRating]', options.ageRating);
        if (options.seasonYear) params.set('filter[seasonYear]', String(options.seasonYear));
        params.set('page[limit]', String(Math.min(20, Math.max(1, options.limit))));
        if (page > 1) params.set('page[offset]', String((page - 1) * Math.min(20, options.limit)));
        params.set('sort', options.sort || (options.status === 'upcoming' ? 'startDate' : '-userCount'));

        const url = `https://kitsu.io/api/edge/anime?${params.toString()}`;
        const response = await fetch(url, {
          headers: {
            Accept: 'application/vnd.api+json',
            'User-Agent': 'soraka-tv/2.1 (Worldwide Anime & Manga Index)',
          },
          signal: AbortSignal.timeout(4800),
        });
        if (!response.ok) return [];
        const json: any = await response.json();
        const rows = Array.isArray(json?.data) ? json.data : [];
        const slugGenreMap: Record<string, string> = {
          ecchi: 'Ecchi',
          harem: 'Harem',
          seinen: 'Seinen',
          psychological: 'Psychological',
          thriller: 'Thriller',
          horror: 'Horror',
          romance: 'Romance',
        };
        const out: MatureNewsItem[] = [];
        for (const raw of rows) {
          const attr = raw?.attributes;
          if (!attr) continue;
          const ageRating = String(attr.ageRating || '').toUpperCase();
          if (ageRating === 'G' || ageRating === 'PG' || ageRating === 'R18') continue;
          if (attr.nsfw === true) continue;

          const title = String(
            attr.canonicalTitle || attr.titles?.en || attr.titles?.en_jp || ''
          ).trim();
          if (!title || KIDS_BLOCK_RE.test(title)) continue;

          const cover =
            attr.posterImage?.large ||
            attr.posterImage?.original ||
            attr.posterImage?.medium ||
            '';
          if (!cover) continue;

          const banner =
            attr.coverImage?.large ||
            attr.coverImage?.original ||
            cover;

          const startDate = typeof attr.startDate === 'string' && attr.startDate ? attr.startDate : undefined;
          const parsedYear = startDate ? Number(startDate.slice(0, 4)) : NaN;
          const year = Number.isFinite(parsedYear) && parsedYear > 1950 ? parsedYear : new Date().getFullYear();
          const mappedCategoryGenre = options.categorySlug ? slugGenreMap[options.categorySlug] : undefined;
          const genres: string[] = [];
          if (mappedCategoryGenre) genres.push(mappedCategoryGenre);
          if (ageRating === 'R' && !genres.includes('Seinen')) genres.push('Seinen');
          if (genres.length === 0) genres.push('Seinen');

          const isEcchiOrHarem = genres.some((g) => /ecchi|harem/i.test(g));
          const rawScore = Number(attr.averageRating);
          const rating = Number.isFinite(rawScore) && rawScore > 0 ? Math.round((rawScore / 10) * 10) / 10 : 7.0;
          const kitsuStatus = String(attr.status || '').toLowerCase();
          const mediaStatus: 'Ongoing' | 'Upcoming' | 'Completed' =
            kitsuStatus === 'current'
              ? 'Ongoing'
              : kitsuStatus === 'upcoming' || kitsuStatus === 'tba'
                ? 'Upcoming'
                : 'Completed';
          const badgeEn =
            options.badgeEn ||
            (options.newsCategory === 'upcoming'
              ? 'UPCOMING'
              : kitsuStatus === 'current'
                ? 'AIRING NOW'
                : 'NEW RELEASE');
          const badgeBn =
            options.badgeBn ||
            (options.newsCategory === 'upcoming'
              ? 'আসছে'
              : kitsuStatus === 'current'
                ? 'চলমান'
                : 'নতুন রিলিজ');

          const epCount = typeof attr.episodeCount === 'number' && attr.episodeCount > 0 ? attr.episodeCount : 0;
          const candidate: MediaItem = {
            id: `kitsu-mhub-${raw.id}`,
            title,
            nativeTitle: attr.titles?.ja_jp || undefined,
            synopsis: String(attr.synopsis || attr.description || '').trim(),
            mediaType: String(attr.subtype || '').toLowerCase() === 'movie' ? 'Movie' : 'Anime',
            origin: 'Japanese',
            studioOrAuthor: 'Kitsu Live Feed',
            coverUrl: cover,
            bannerUrl: banner,
            year,
            rating,
            ratingCount: Number(attr.userCount) || 0,
            audioLanguages: ['Japanese', 'English'],
            subtitleLanguages: ['English', 'Bangla'],
            resolutions: ['Auto', '1080p', '720p', '480p'],
            episodeCount: epCount,
            chapterCount: 0,
            status: mediaStatus,
            genres,
            isAdult: false,
            contentRating: isEcchiOrHarem || ageRating === 'R' ? 'suggestive' : 'safe',
            popularity: Number(attr.userCount) || (12000 - out.length * 100),
            sourceLabel: 'Kitsu Live',
            latestReleaseDate: startDate,
            externalUrl: attr.slug ? `https://kitsu.io/anime/${attr.slug}` : 'https://kitsu.io',
          };
          if (!isGenuineMatureHubItem(candidate)) continue;
          out.push({
            ...candidate,
            newsCategory: options.newsCategory,
            newsBadge: badgeEn,
            newsBadgeBn: badgeBn,
            releaseDate: startDate || (year ? `${year}` : options.newsCategory === 'upcoming' ? 'TBA' : undefined),
          });
        }
        return out;
      } catch {
        return [];
      }
    }

    async function fetchAniListNewsWithDates(options: {
      type: 'ANIME' | 'MANGA';
      status?: 'RELEASING' | 'NOT_YET_RELEASED';
      genres?: string[];
      countryOfOrigin?: 'JP' | 'KR' | 'CN';
      sort: 'START_DATE_DESC' | 'TRENDING_DESC';
      perPage: number;
      newsCategory: Exclude<MatureNewsCategory, 'all'>;
    }): Promise<MatureNewsItem[]> {
      if (isAniListCoolingDown()) return [];
      try {
        const query = `
          query ($page: Int, $perPage: Int, $type: MediaType, $genres: [String], $country: CountryCode, $sort: [MediaSort], $status: MediaStatus) {
            Page(page: $page, perPage: $perPage) {
              media(type: $type, isAdult: false, genre_in: $genres, countryOfOrigin: $country, status: $status, sort: $sort) {
                id
                idMal
                type
                format
                status
                episodes
                chapters
                seasonYear
                startDate { year month day }
                nextAiringEpisode { episode airingAt }
                countryOfOrigin
                genres
                isAdult
                averageScore
                popularity
                siteUrl
                synonyms
                description(asHtml: false)
                title { english romaji native }
                coverImage { large extraLarge }
                bannerImage
                studios(isMain: true) { nodes { name } }
              }
            }
          }
        `;
        const response = await fetch('https://graphql.anilist.co', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            query,
            variables: {
              page,
              perPage: options.perPage,
              type: options.type,
              genres: options.genres?.length ? options.genres : null,
              country: options.countryOfOrigin || null,
              sort: [options.sort],
              status: options.status || null,
            },
          }),
          signal: AbortSignal.timeout(4800),
        });
        if (response.status === 429) {
          aniListCooldownUntil = Date.now() + 20 * 1000;
          return [];
        }
        if (!response.ok) return [];
        const json: any = await response.json();
        const rawList = Array.isArray(json?.data?.Page?.media) ? json.data.Page.media : [];
        const badgeMap: Record<Exclude<MatureNewsCategory, 'all'>, { en: string; bn: string }> = {
          airing: { en: 'AIRING NOW', bn: 'চলমান' },
          upcoming: { en: 'UPCOMING', bn: 'আসছে' },
          fresh_manga: { en: 'FRESH MANGA', bn: 'নতুন মাঙ্গা' },
          fresh_manhwa: { en: 'FRESH MANHWA', bn: 'নতুন মানহোয়া' },
        };
        const out: MatureNewsItem[] = [];
        for (const raw of rawList) {
          const base = mapAniListMedia(raw);
          if (KIDS_BLOCK_RE.test(base.title || '')) continue;
          const candidate: MediaItem = {
            ...base,
            contentRating:
              base.isAdult === true
                ? 'adult'
                : base.genres.some((g) => /ecchi|harem/i.test(g))
                  ? 'suggestive'
                  : base.contentRating,
          };
          if (!isGenuineMatureHubItem(candidate)) continue;
          const sd = raw?.startDate;
          const dateStr =
            sd?.year
              ? `${sd.year}${sd.month ? `-${String(sd.month).padStart(2, '0')}` : ''}${sd.day ? `-${String(sd.day).padStart(2, '0')}` : ''}`
              : undefined;
          const nextEpNum =
            typeof raw?.nextAiringEpisode?.episode === 'number'
              ? raw.nextAiringEpisode.episode
              : undefined;
          const airingDateStr =
            typeof raw?.nextAiringEpisode?.airingAt === 'number'
              ? new Date(raw.nextAiringEpisode.airingAt * 1000).toISOString().slice(0, 10)
              : dateStr;
          const b = badgeMap[options.newsCategory];
          out.push({
            ...candidate,
            newsCategory: options.newsCategory,
            newsBadge: nextEpNum ? `EP ${nextEpNum} SOON` : b.en,
            newsBadgeBn: nextEpNum ? `পর্ব ${nextEpNum} আসছে` : b.bn,
            releaseDate: airingDateStr,
            nextEpisode: nextEpNum,
          });
        }
        return out;
      } catch {
        return [];
      }
    }

    function wrapNewsItems(
      list: MediaItem[],
      newsCategory: Exclude<MatureNewsCategory, 'all'>,
      en: string,
      bn: string
    ): MatureNewsItem[] {
      const currentYear = new Date().getFullYear();
      const todayIso = new Date().toISOString().slice(0, 10);
      return list
        .filter((it) => !KIDS_BLOCK_RE.test(it.title || '') && isGenuineMatureHubItem(it))
        .map((it) => ({
          ...it,
          newsCategory,
          newsBadge: newsCategory === 'airing' && it.status === 'Ongoing' ? 'AIRING NOW' : en,
          newsBadgeBn: newsCategory === 'airing' && it.status === 'Ongoing' ? 'চলমান' : bn,
          releaseDate:
            newsCategory === 'upcoming'
              ? it.year && it.year >= currentYear
                ? `${it.year}`
                : 'TBA'
              : newsCategory === 'fresh_manga' || newsCategory === 'fresh_manhwa'
                ? it.year
                  ? `${it.year}`
                  : 'NEW'
                : it.year
                  ? `${it.year}`
                  : todayIso,
        }));
    }

    function dedupeBucket(list: MatureNewsItem[]): MatureNewsItem[] {
      const seen = new Set<string>();
      const out: MatureNewsItem[] = [];
      for (const item of list) {
        if (KIDS_BLOCK_RE.test(item.title || '') || !isGenuineMatureHubItem(item)) continue;
        const normTitle = String(item.title || '')
          .toLowerCase()
          .replace(/[^a-z0-9\u0980-\u09ff]+/g, ' ')
          .trim();
        const key = `${item.mediaType}:${normTitle}`;
        if (!normTitle || seen.has(key)) continue;
        seen.add(key);
        out.push(item);
      }
      return out;
    }

    try {
      const needAiring = category === 'all' || category === 'airing';
      const needUpcoming = category === 'all' || category === 'upcoming';
      const needManga = category === 'all' || category === 'fresh_manga';
      const needManhwa = category === 'all' || category === 'fresh_manhwa';
      const currentYear = new Date().getFullYear();

      const [
        airingAni,
        airingKitsuEcchi,
        airingKitsuPsych,
        airingKitsuHorror,
        airingKitsuThriller,
        airingKitsuR,
        airingKitsuSeinen,
        airingKitsuEcchiYear,
        airingShikiRPlusOngoing,
        airingShikiRPlusRecent,
        upcomingAni,
        upcomingKitsuEcchi,
        upcomingKitsuHarem,
        upcomingKitsuSeinen,
        upcomingKitsuPsych,
        upcomingKitsuThriller,
        upcomingKitsuHorror,
        upcomingKitsuR,
        upcomingShikiRPlus,
        mangaMdFresh,
        mangaMdHarem,
        mangaShikiFresh,
        manhwaKoMdFresh,
        manhwaZhMdFresh,
        manhwaAniFresh,
      ] = await Promise.all([
        needAiring
          ? withSearchTimeBudget(
              fetchAniListNewsWithDates({
                type: 'ANIME',
                status: 'RELEASING',
                genres: ['Ecchi', 'Psychological', 'Thriller', 'Horror'],
                sort: 'TRENDING_DESC',
                perPage: category === 'airing' ? 28 : 20,
                newsCategory: 'airing',
              }),
              4800,
              []
            )
          : Promise.resolve([]),
        needAiring
          ? withSearchTimeBudget(
              fetchKitsuMatureNews({ newsCategory: 'airing', status: 'current', categorySlug: 'ecchi', limit: 12 }),
              4800,
              []
            )
          : Promise.resolve([]),
        needAiring
          ? withSearchTimeBudget(
              fetchKitsuMatureNews({ newsCategory: 'airing', status: 'current', categorySlug: 'psychological', limit: 10 }),
              4800,
              []
            )
          : Promise.resolve([]),
        needAiring
          ? withSearchTimeBudget(
              fetchKitsuMatureNews({ newsCategory: 'airing', status: 'current', categorySlug: 'horror', limit: 10 }),
              4800,
              []
            )
          : Promise.resolve([]),
        needAiring
          ? withSearchTimeBudget(
              fetchKitsuMatureNews({ newsCategory: 'airing', status: 'current', categorySlug: 'thriller', limit: 10 }),
              4800,
              []
            )
          : Promise.resolve([]),
        needAiring
          ? withSearchTimeBudget(
              fetchKitsuMatureNews({ newsCategory: 'airing', status: 'current', ageRating: 'R', limit: 12 }),
              4800,
              []
            )
          : Promise.resolve([]),
        needAiring
          ? withSearchTimeBudget(
              fetchKitsuMatureNews({ newsCategory: 'airing', status: 'current', categorySlug: 'seinen', limit: 10 }),
              4800,
              []
            )
          : Promise.resolve([]),
        needAiring
          ? withSearchTimeBudget(
              fetchKitsuMatureNews({ newsCategory: 'airing', categorySlug: 'ecchi', seasonYear: currentYear, sort: '-startDate', limit: 14 }),
              4800,
              []
            )
          : Promise.resolve([]),
        needAiring
          ? withSearchTimeBudget(
              fetchShikimoriByRating('animes', 'r_plus', category === 'airing' ? 20 : 12, 'aired_on', page, 'ongoing'),
              4500,
              []
            )
          : Promise.resolve([]),
        needAiring
          ? withSearchTimeBudget(
              fetchShikimoriByRating('animes', 'r_plus', category === 'airing' ? 18 : 12, 'aired_on', page),
              4500,
              []
            )
          : Promise.resolve([]),
        needUpcoming
          ? withSearchTimeBudget(
              fetchAniListNewsWithDates({
                type: 'ANIME',
                status: 'NOT_YET_RELEASED',
                genres: ['Ecchi', 'Psychological', 'Thriller', 'Horror'],
                sort: 'TRENDING_DESC',
                perPage: category === 'upcoming' ? 24 : 16,
                newsCategory: 'upcoming',
              }),
              4800,
              []
            )
          : Promise.resolve([]),
        needUpcoming
          ? withSearchTimeBudget(
              fetchKitsuMatureNews({ newsCategory: 'upcoming', status: 'upcoming', categorySlug: 'ecchi', limit: 12 }),
              4800,
              []
            )
          : Promise.resolve([]),
        needUpcoming
          ? withSearchTimeBudget(
              fetchKitsuMatureNews({ newsCategory: 'upcoming', status: 'upcoming', categorySlug: 'harem', limit: 10 }),
              4800,
              []
            )
          : Promise.resolve([]),
        needUpcoming
          ? withSearchTimeBudget(
              fetchKitsuMatureNews({ newsCategory: 'upcoming', status: 'upcoming', categorySlug: 'seinen', limit: 10 }),
              4800,
              []
            )
          : Promise.resolve([]),
        needUpcoming
          ? withSearchTimeBudget(
              fetchKitsuMatureNews({ newsCategory: 'upcoming', status: 'upcoming', categorySlug: 'psychological', limit: 8 }),
              4800,
              []
            )
          : Promise.resolve([]),
        needUpcoming
          ? withSearchTimeBudget(
              fetchKitsuMatureNews({ newsCategory: 'upcoming', status: 'upcoming', categorySlug: 'thriller', limit: 8 }),
              4800,
              []
            )
          : Promise.resolve([]),
        needUpcoming
          ? withSearchTimeBudget(
              fetchKitsuMatureNews({ newsCategory: 'upcoming', status: 'upcoming', categorySlug: 'horror', limit: 8 }),
              4800,
              []
            )
          : Promise.resolve([]),
        needUpcoming
          ? withSearchTimeBudget(
              fetchKitsuMatureNews({ newsCategory: 'upcoming', status: 'upcoming', ageRating: 'R', limit: 10 }),
              4800,
              []
            )
          : Promise.resolve([]),
        needUpcoming
          ? withSearchTimeBudget(
              fetchShikimoriByRating('animes', 'r_plus', category === 'upcoming' ? 18 : 10, 'popularity', page, 'anons'),
              4500,
              []
            )
          : Promise.resolve([]),
        needManga
          ? withSearchTimeBudget(
              fetchMangaDexMatureSafe({
                originalLanguage: ['ja'],
                contentRating: ['suggestive'],
                order: 'latestUploadedChapter',
                limit: category === 'fresh_manga' ? 24 : 16,
                offset: (page - 1) * (category === 'fresh_manga' ? 24 : 16),
              }),
              4500,
              []
            )
          : Promise.resolve([]),
        needManga
          ? withSearchTimeBudget(
              fetchMangaDexMatureSafe({
                originalLanguage: ['ja'],
                contentRating: ['suggestive'],
                includedTagName: 'Harem',
                order: 'latestUploadedChapter',
                limit: category === 'fresh_manga' ? 16 : 10,
                offset: (page - 1) * (category === 'fresh_manga' ? 16 : 10),
              }),
              4500,
              []
            )
          : Promise.resolve([]),
        needManga
          ? withSearchTimeBudget(
              fetchShikimoriByGenre('mangas', 'ecchi', category === 'fresh_manga' ? 16 : 10, 'aired_on', page),
              4500,
              []
            )
          : Promise.resolve([]),
        needManhwa
          ? withSearchTimeBudget(
              fetchMangaDexMatureSafe({
                originalLanguage: ['ko'],
                contentRating: ['suggestive'],
                order: 'latestUploadedChapter',
                limit: category === 'fresh_manhwa' ? 24 : 16,
                offset: (page - 1) * (category === 'fresh_manhwa' ? 24 : 16),
              }),
              4500,
              []
            )
          : Promise.resolve([]),
        needManhwa
          ? withSearchTimeBudget(
              fetchMangaDexMatureSafe({
                originalLanguage: ['zh', 'zh-hk'],
                contentRating: ['suggestive'],
                order: 'latestUploadedChapter',
                limit: category === 'fresh_manhwa' ? 16 : 12,
                offset: (page - 1) * (category === 'fresh_manhwa' ? 16 : 12),
              }),
              4500,
              []
            )
          : Promise.resolve([]),
        needManhwa
          ? withSearchTimeBudget(
              fetchAniListNewsWithDates({
                type: 'MANGA',
                countryOfOrigin: 'KR',
                sort: 'START_DATE_DESC',
                perPage: category === 'fresh_manhwa' ? 16 : 10,
                newsCategory: 'fresh_manhwa',
              }),
              4500,
              []
            )
          : Promise.resolve([]),
      ]);

      // Prioritize genuinely airing shows first, then recent same-year R+/Ecchi releases
      const airingList = dedupeBucket([
        ...airingAni,
        ...wrapNewsItems(airingShikiRPlusOngoing, 'airing', 'AIRING NOW', 'চলমান'),
        ...airingKitsuEcchi,
        ...airingKitsuR,
        ...airingKitsuPsych,
        ...airingKitsuHorror,
        ...airingKitsuThriller,
        ...airingKitsuSeinen,
        ...airingKitsuEcchiYear,
        ...wrapNewsItems(airingShikiRPlusRecent, 'airing', 'NEW RELEASE', 'নতুন রিলিজ'),
      ]);
      const upcomingList = dedupeBucket([
        ...upcomingAni,
        ...wrapNewsItems(upcomingShikiRPlus, 'upcoming', 'UPCOMING', 'আসছে'),
        ...upcomingKitsuEcchi,
        ...upcomingKitsuHarem,
        ...upcomingKitsuR,
        ...upcomingKitsuSeinen,
        ...upcomingKitsuPsych,
        ...upcomingKitsuThriller,
        ...upcomingKitsuHorror,
      ]);
      const mangaList = dedupeBucket([
        ...wrapNewsItems(mangaMdFresh, 'fresh_manga', 'FRESH CH.', 'নতুন চ্যা.'),
        ...wrapNewsItems(mangaMdHarem, 'fresh_manga', 'FRESH CH.', 'নতুন চ্যা.'),
        ...wrapNewsItems(mangaShikiFresh, 'fresh_manga', 'NEW MANGA', 'নতুন মাঙ্গা'),
      ]);
      const manhwaList = dedupeBucket([
        ...wrapNewsItems(manhwaKoMdFresh, 'fresh_manhwa', 'FRESH CH.', 'নতুন চ্যা.'),
        ...wrapNewsItems(manhwaZhMdFresh, 'fresh_manhwa', 'FRESH CH.', 'নতুন চ্যা.'),
        ...manhwaAniFresh,
      ]);

      // Interleave evenly on 'all' so the feed always blends Airing, Upcoming, Manga & Manhwa
      const interleaved: MatureNewsItem[] = [];
      if (category === 'all') {
        const buckets = [airingList, mangaList, manhwaList, upcomingList];
        const maxLen = Math.max(...buckets.map((b) => b.length), 0);
        for (let i = 0; i < maxLen; i += 1) {
          for (const bucket of buckets) {
            if (bucket[i]) interleaved.push(bucket[i]);
          }
        }
      } else if (category === 'airing') {
        interleaved.push(...airingList);
      } else if (category === 'upcoming') {
        interleaved.push(...upcomingList);
      } else if (category === 'fresh_manga') {
        interleaved.push(...mangaList);
      } else {
        interleaved.push(...manhwaList);
      }

      const items = dedupeBucket(interleaved);

      const payload = {
        category,
        page,
        hasMore: items.length >= 6 && page < 100,
        updatedAt: new Date().toISOString(),
        items: items.slice(0, 60),
        buckets: {
          airing: airingList.slice(0, 18),
          upcoming: upcomingList.slice(0, 18),
          freshManga: mangaList.slice(0, 18),
          freshManhwa: manhwaList.slice(0, 18),
        },
        sourcesQueried: [
          'Kitsu Live Airing & Upcoming',
          'AniList Live Airing & Upcoming',
          'MAL / Shikimori (R+ Ongoing & Recent)',
          'MangaDex Latest Suggestive Chapters',
        ],
      };
      if (payload.items.length > 0) matureNewsCache.set(cacheKey, payload);
      res.json(payload);
    } catch {
      res.json({
        category,
        page,
        hasMore: false,
        updatedAt: new Date().toISOString(),
        items: [],
        buckets: { airing: [], upcoming: [], freshManga: [], freshManhwa: [] },
        sourcesQueried: ['Live Feed Temporarily Unavailable'],
      });
    }
  });

  app.get('/api/mature-hub/search', async (req, res) => {
    const q = String(req.query.q || '').trim();
    const rawTab = String(req.query.tab || 'all').toLowerCase();
    const filterTab: 'all' | MatureHubTab =
      rawTab === 'anime' || rawTab === 'manga' || rawTab === 'manhwa' || rawTab === 'romance'
        ? rawTab
        : 'all';

    try {
      if (!q) {
        const recKey = 'mhub-v3:anime:all:popular:p1';
        const cachedRec = matureHubCache.get(recKey) || matureHubCache.get('mhub-v2:anime:all:popular:p1');
        const recPool = Array.isArray(cachedRec?.items) && cachedRec.items.length > 0
          ? (cachedRec.items as MediaItem[])
          : WORLDWIDE_CATALOG;
        const recommendations = recPool
          .filter((item) => isGenuineMatureHubItem(item))
          .slice(0, 36);
        res.json({ q: '', items: recommendations });
        return;
      }

      const [shikiAnimes, shikiMangas, aniItems, mdItems] = await Promise.all([
        withSearchTimeBudget(queryShikimori(q, 'animes', false), 4200, []),
        withSearchTimeBudget(queryShikimori(q, 'mangas', false), 4200, []),
        withSearchTimeBudget(queryAniList(q, false, false), 4200, []),
        withSearchTimeBudget(queryMangaDex(q, false), 4200, []),
      ]);

      const localMatches = WORLDWIDE_CATALOG.filter(
        (m) =>
          isGenuineMatureHubItem(m) &&
          (m.title.toLowerCase().includes(q.toLowerCase()) ||
            (m.aliases || []).some((a) => a.toLowerCase().includes(q.toLowerCase())))
      );

      const combined = [...shikiAnimes, ...shikiMangas, ...aniItems, ...mdItems, ...localMatches];
      const seen = new Set<string>();
      const items: MediaItem[] = [];
      for (const item of combined) {
        if (!isGenuineMatureHubItem(item)) continue;
        if (filterTab === 'anime' && !['Anime', 'Donghua', 'Movie'].includes(item.mediaType)) continue;
        if (filterTab === 'manga' && item.mediaType !== 'Manga') continue;
        if (filterTab === 'manhwa' && !['Manhwa', 'Manhua'].includes(item.mediaType)) continue;
        const key = `${item.mediaType}:${String(item.title || '').trim().toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push(item);
      }

      items.sort((a, b) => {
        const ql = q.toLowerCase();
        const aExact = a.title.toLowerCase().startsWith(ql) ? 1 : 0;
        const bExact = b.title.toLowerCase().startsWith(ql) ? 1 : 0;
        if (bExact !== aExact) return bExact - aExact;
        return (b.popularity || 0) - (a.popularity || 0);
      });

      const manualMatches = Object.values(adminStore.catalogOverrides)
        .filter(
          (ov) =>
            ov.isManual &&
            ov.policy !== 'blocked' &&
            ov.policy !== 'hidden' &&
            ov.title.toLowerCase().includes(q.toLowerCase())
        )
        .map(buildMediaItemFromOverride);
      const moderated = applyAdminOverridesToItems(
        [...manualMatches, ...items],
        adminStore.catalogOverrides,
        'mature'
      );
      res.json({ q, items: moderated.slice(0, 48) });
    } catch {
      res.json({ q, items: [] });
    }
  });

  const imageSearchRateMap = new Map<string, { count: number; resetAt: number }>();

  app.post('/api/image-search', express.json({ limit: '10mb' }), async (req, res) => {
    const clientIp = String(req.ip || req.socket.remoteAddress || 'unknown');
    const now = Date.now();
    const rateEntry = imageSearchRateMap.get(clientIp);
    if (!rateEntry || now >= rateEntry.resetAt) {
      if (imageSearchRateMap.size > 500) imageSearchRateMap.clear();
      imageSearchRateMap.set(clientIp, { count: 1, resetAt: now + 60_000 });
    } else if (rateEntry.count >= 20) {
      res.status(429).json({ error: 'Too many image searches. Please wait a minute and try again.' });
      return;
    } else {
      rateEntry.count += 1;
    }

    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const includeAdult = body.includeAdult === true;
    const rawImageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';
    const rawBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';

    try {
      let traceResponse: Response;

      if (rawBase64) {
        const cleaned = rawBase64.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
        if (!cleaned || cleaned.length > Math.ceil((MAX_IMAGE_UPLOAD_BYTES * 4) / 3) + 64) {
          res.status(413).json({ error: 'Image is too large. Please use an image under 6 MB.' });
          return;
        }
        const imageBuffer = Buffer.from(cleaned, 'base64');
        if (imageBuffer.length === 0 || imageBuffer.length > MAX_IMAGE_UPLOAD_BYTES) {
          res.status(400).json({ error: 'Invalid image upload or exceeds 6 MB limit.' });
          return;
        }
        const detectedMime = detectImageMagicMime(imageBuffer);
        if (!detectedMime) {
          res.status(400).json({ error: 'Unsupported file format. Please upload a JPG, PNG, WebP, or GIF screenshot.' });
          return;
        }
        traceResponse = await fetch('https://api.trace.moe/search?anilistInfo&cutBorders', {
          method: 'POST',
          headers: {
            'Content-Type': detectedMime,
            Accept: 'application/json',
            'User-Agent': 'soraka-tv/2.1',
          },
          body: new Uint8Array(imageBuffer),
          signal: AbortSignal.timeout(12_000),
        });
      } else if (rawImageUrl) {
        const validatePublicImageUrl = async (candidate: string): Promise<URL> => {
          if (!isSafeImageSearchUrl(candidate)) {
            throw new Error('INVALID_URL');
          }
          const parsedCandidate = new URL(candidate);
          let resolved: Array<{ address: string }>;
          try {
            resolved = await dns.lookup(parsedCandidate.hostname, { all: true });
          } catch {
            throw new Error('DNS_FAILED');
          }
          if (!resolved.length || resolved.some((entry) => isPrivateOrReservedHost(entry.address))) {
            throw new Error('PRIVATE_HOST');
          }
          return parsedCandidate;
        };

        let validatedUrl: URL;
        try {
          validatedUrl = await validatePublicImageUrl(rawImageUrl);
        } catch (err: any) {
          const msg =
            err?.message === 'PRIVATE_HOST'
              ? 'Private or local network image URLs are not allowed.'
              : err?.message === 'DNS_FAILED'
                ? 'Could not resolve the image URL hostname.'
                : 'Please provide a valid public http(s) image URL.';
          res.status(400).json({ error: msg });
          return;
        }

        // Safely download the image bytes server-side (SSRF-checked per redirect) and POST binary to trace.moe
        let downloadedBuffer: Buffer | null = null;
        let downloadedMime: string | null = null;
        try {
          let currentUrl = validatedUrl;
          for (let hop = 0; hop < 4; hop++) {
            const imgRes = await fetch(currentUrl.toString(), {
              method: 'GET',
              redirect: 'manual',
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
                Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
                Referer: `${currentUrl.origin}/`,
              },
              signal: AbortSignal.timeout(9_000),
            });

            if (imgRes.status >= 300 && imgRes.status < 400) {
              const loc = imgRes.headers.get('location');
              imgRes.body?.cancel().catch(() => {});
              if (!loc) break;
              const nextAbs = new URL(loc, currentUrl).toString();
              currentUrl = await validatePublicImageUrl(nextAbs);
              continue;
            }

            if (!imgRes.ok) {
              imgRes.body?.cancel().catch(() => {});
              break;
            }

            const reader = imgRes.body?.getReader();
            if (!reader) break;
            const chunks: Buffer[] = [];
            let totalBytes = 0;
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value) {
                totalBytes += value.byteLength;
                if (totalBytes > MAX_IMAGE_UPLOAD_BYTES) {
                  await reader.cancel().catch(() => {});
                  res.status(413).json({ error: 'Image is too large. Please use an image under 6 MB.' });
                  return;
                }
                chunks.push(Buffer.from(value));
              }
            }
            const buf = Buffer.concat(chunks);
            const mime = detectImageMagicMime(buf);
            if (mime) {
              downloadedBuffer = buf;
              downloadedMime = mime;
            }
            break;
          }
        } catch {
          // Fall back to direct URL lookup below
        }

        if (downloadedBuffer && downloadedMime) {
          traceResponse = await fetch('https://api.trace.moe/search?anilistInfo&cutBorders', {
            method: 'POST',
            headers: {
              'Content-Type': downloadedMime,
              Accept: 'application/json',
              'User-Agent': 'soraka-tv/2.1',
            },
            body: new Uint8Array(downloadedBuffer),
            signal: AbortSignal.timeout(12_000),
          });
        } else {
          traceResponse = await fetch(
            `https://api.trace.moe/search?anilistInfo&cutBorders&url=${encodeURIComponent(validatedUrl.toString())}`,
            {
              method: 'GET',
              headers: {
                Accept: 'application/json',
                'User-Agent': 'soraka-tv/2.1',
              },
              signal: AbortSignal.timeout(12_000),
            }
          );
        }
      } else {
        res.status(400).json({ error: 'Please upload a screenshot or paste an image URL.' });
        return;
      }

      if (!traceResponse.ok) {
        res.status(traceResponse.status === 429 ? 429 : 502).json({
          error:
            traceResponse.status === 429
              ? 'Scene search service is busy right now. Please try again in a few seconds.'
              : traceResponse.status === 403
                ? 'That image host blocked automated access. Please save/upload the screenshot or paste it (Ctrl+V).'
                : 'Unable to match this image right now. Try a clearer anime screenshot.',
        });
        return;
      }

      const payload: any = await traceResponse.json();
      if (payload?.error) {
        res.status(400).json({ error: 'Could not read this image. Please try another screenshot.' });
        return;
      }

      const matches = normalizeTraceMoeResults(payload?.result, {
        includeAdult,
        maxResults: 8,
      });

      res.json({
        matches,
        frameCount: Number(payload?.frameCount || 0),
        source: 'trace.moe + AniList',
      });
    } catch {
      res.status(502).json({
        error: 'Scene search timed out or failed. Please try again with a smaller screenshot.',
      });
    }
  });

  app.get('/api/universal-search', async (req, res) => {
    const query = String(req.query.q || '').trim();
    const mode = req.query.mode === 'normal' ? 'normal' : 'universal';
    const mediaType = String(req.query.type || 'All') as MediaType | 'All';
    const origin = String(req.query.origin || 'All') as MediaOrigin | 'All';
    const genre = String(req.query.genre || 'All');
    const language = String(req.query.language || 'All');
    const includeAdult = req.query.includeAdult === '1' || req.query.includeAdult === 'true';
    const isBrowseMode = req.query.browse === '1';

    const localResults = filterHomepageSfwItems(
      filterAndRankMedia(WORLDWIDE_CATALOG, {
        query,
        mode,
        mediaType,
        origin,
        genre,
        language,
      })
    );

    if (query.length < 2) {
      if (isBrowseMode) {
        const wantsAdultGenre =
          includeAdult && (isAdultSearchIntent('', genre) || genre.toLowerCase() === 'ecchi');
        const browseKey = `${mode}|${mediaType}|${origin}|${genre}|${language}|${wantsAdultGenre ? '18' : 'sfw'}`;
        const cachedBrowse = universalBrowseCache.get(browseKey);
        if (cachedBrowse) {
          res.json(cachedBrowse);
          return;
        }
        try {
          if (wantsAdultGenre) {
            const wantAnimeBrowse = mediaType === 'All' || ['Anime', 'Donghua', 'Movie'].includes(mediaType);
            const wantMangaBrowse =
              mode === 'universal' ||
              mediaType === 'All' ||
              ['Manga', 'Manhwa', 'Manhua', 'Comic'].includes(mediaType);
            const isEcchiOnly = genre.toLowerCase() === 'ecchi';
            const [aniAdultItems, mdAdultItems, shikiAdultAnime, shikiAdultManga] = await Promise.all([
              withSearchTimeBudget(
                (async () => {
                  if (isAniListCoolingDown()) return [] as MediaItem[];
                  const aniGql = `
                    query {
                      Page(page: 1, perPage: 24) {
                        media(
                          sort: [POPULARITY_DESC, SCORE_DESC],
                          ${isEcchiOnly ? 'isAdult: false, genre_in: ["Ecchi"]' : 'isAdult: true'}
                        ) {
                          id idMal type format status isAdult countryOfOrigin episodes chapters averageScore popularity seasonYear siteUrl
                          startDate { year }
                          title { romaji english native }
                          synonyms genres description(asHtml: false)
                          coverImage { large extraLarge }
                          bannerImage
                          trailer { id site thumbnail }
                          studios(isMain: true) { nodes { name } }
                        }
                      }
                    }
                  `;
                  const r = await fetch('https://graphql.anilist.co', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                    body: JSON.stringify({ query: aniGql }),
                    signal: AbortSignal.timeout(4500),
                  });
                  noteAniListStatus(r.status);
                  if (!r.ok) return [] as MediaItem[];
                  const j: any = await r.json();
                  const list = Array.isArray(j?.data?.Page?.media) ? j.data.Page.media : [];
                  return list.map(mapAniListMedia);
                })(),
                3000,
                []
              ),
              wantMangaBrowse
                ? withSearchTimeBudget(
                    (async () => {
                      const mdUrl = isEcchiOnly
                        ? 'https://api.mangadex.org/manga?limit=20&includes[]=cover_art&includes[]=author&contentRating[]=safe&contentRating[]=suggestive&order[followedCount]=desc'
                        : 'https://api.mangadex.org/manga?limit=20&includes[]=cover_art&includes[]=author&contentRating[]=erotica&contentRating[]=pornographic&order[followedCount]=desc';
                      const r = await fetch(mdUrl, {
                        headers: { Accept: 'application/json', 'User-Agent': 'soraka-tv/2.1' },
                        signal: AbortSignal.timeout(3500),
                      });
                      if (!r.ok) return [] as MediaItem[];
                      const j: any = await r.json();
                      const list = Array.isArray(j?.data) ? j.data : [];
                      return list.map((raw: any): MediaItem => {
                        const attrs = raw.attributes || {};
                        const titleObj = attrs.title || {};
                        const title =
                          titleObj.en || titleObj['ja-ro'] || Object.values(titleObj)[0] || 'Untitled';
                        const origLang = String(attrs.originalLanguage || 'ja').toLowerCase();
                        const originVal: MediaOrigin =
                          origLang === 'ko' ? 'Korean' : origLang === 'zh' || origLang === 'zh-hk' ? 'Chinese' : origLang === 'en' ? 'English' : 'Japanese';
                        const mType: MediaType =
                          origLang === 'ko' ? 'Manhwa' : origLang === 'zh' || origLang === 'zh-hk' ? 'Manhua' : origLang === 'en' ? 'Comic' : 'Manga';
                        const mdRating = String(attrs.contentRating || 'erotica').toLowerCase();
                        const coverRel = (raw.relationships || []).find((rel: any) => rel.type === 'cover_art');
                        const coverFile = coverRel?.attributes?.fileName;
                        const authorRel = (raw.relationships || []).find((rel: any) => rel.type === 'author');
                        const id = normalizeMediaId(`md-${raw.id}`);
                        const coverUrl = coverFile
                          ? `https://uploads.mangadex.org/covers/${raw.id}/${coverFile}.512.jpg`
                          : `/api/artwork/${id}.svg`;
                        const genresList: string[] = Array.isArray(attrs.tags)
                          ? attrs.tags.map((t: any) => t?.attributes?.name?.en).filter(Boolean).slice(0, 6)
                          : [];
                        if (!isEcchiOnly && !genresList.some((g) => /hentai|erotica|adult/i.test(g))) {
                          genresList.unshift(mdRating === 'pornographic' ? 'Hentai' : 'Erotica');
                        } else if (isEcchiOnly && !genresList.some((g) => /ecchi/i.test(g))) {
                          genresList.unshift('Ecchi');
                        }
                        return {
                          id,
                          title: String(title),
                          nativeTitle: titleObj.ja || titleObj.ko || titleObj.zh || undefined,
                          aliases: [],
                          mediaType: mType,
                          origin: originVal,
                          year: Number(attrs.year || 2024),
                          status: attrs.status === 'completed' ? 'Completed' : 'Ongoing',
                          studioOrAuthor: String(authorRel?.attributes?.name || `${originVal} Creator`),
                          rating: 8.6,
                          ratingCount: 480,
                          popularity: 820,
                          genres: genresList.length > 0 ? genresList : ['Adult 18+'],
                          synopsis: String(attrs.description?.en || 'Worldwide 18+ uncensored comic indexed via MangaDex.'),
                          coverUrl,
                          bannerUrl: coverUrl,
                          audioLanguages: [],
                          subtitleLanguages: ['English', 'Bangla'],
                          resolutions: [],
                          episodeCount: 0,
                          chapterCount: Number(attrs.lastChapter || 36) || 36,
                          sourceLabel: 'MangaDex 18+ Index',
                          isAdult: mdRating === 'erotica' || mdRating === 'pornographic',
                          contentRating: mdRating === 'erotica' || mdRating === 'pornographic' ? 'adult' : 'suggestive',
                        };
                      });
                    })(),
                    3000,
                    []
                  )
                : Promise.resolve([]),
              wantAnimeBrowse
                ? withSearchTimeBudget(
                    isEcchiOnly
                      ? fetchShikimoriByGenre('animes', 'ecchi', 24)
                      : queryShikimori('hentai', 'animes', true),
                    2500,
                    []
                  )
                : Promise.resolve([]),
              wantMangaBrowse
                ? withSearchTimeBudget(
                    isEcchiOnly
                      ? fetchShikimoriByGenre('mangas', 'ecchi', 24)
                      : queryShikimori('hentai', 'mangas', true),
                    2500,
                    []
                  )
                : Promise.resolve([]),
            ]);
            const rawCombinedAdult = [
              ...aniAdultItems,
              ...mdAdultItems,
              ...shikiAdultAnime,
              ...shikiAdultManga,
            ];
            const filteredBrowsePool = isEcchiOnly
              ? rawCombinedAdult.filter((it) => isSafeMatureCatalogItem(it))
              : filterSearchNoiseAndDoujinshi(rawCombinedAdult, genre, true, true);
            const combinedAdult = filterAndRankMedia(
              filteredBrowsePool,
              { query: '', mode, mediaType, origin, genre: 'All', language },
              { skipTextFilter: true }
            );
            const seenA = new Set<string>();
            const dedupedA: MediaItem[] = [];
            for (const it of combinedAdult) {
              const k = `${it.mediaType}:${cleanSankaTitle(it.title).toLowerCase()}`;
              if (!seenA.has(k)) {
                seenA.add(k);
                dedupedA.push(it);
              }
            }
            const payloadA: UniversalSearchPayload = {
              mode,
              items: dedupedA.slice(0, 48),
              sourcesQueried: isEcchiOnly
                ? ['MAL / Shikimori Ecchi', 'MangaDex (Safe/Suggestive)', 'AniList Ecchi']
                : ['AniList Uncensored 18+', 'MangaDex 18+ Index', 'MAL / Shikimori 18+'],
              adultGateSuggested: false,
              hiddenAdultCount: 0,
            };
            if (dedupedA.length > 0) universalBrowseCache.set(browseKey, payloadA);
            res.json(payloadA);
            return;
          }

          const [popAnime, popManga] = await Promise.all([
            withSearchTimeBudget(fetchShikimoriPopular('animes', 1, 20), 2500, []),
            mode === 'universal'
              ? withSearchTimeBudget(fetchShikimoriPopular('mangas', 1, 16), 2500, [])
              : Promise.resolve([]),
          ]);
          const combined = filterAndRankMedia(
            filterHomepageSfwItems([...popAnime, ...popManga, ...localResults]),
            { query: '', mode, mediaType, origin, genre, language }
          );
          const seen = new Set<string>();
          const deduped: MediaItem[] = [];
          for (const it of combined) {
            const k = `${it.mediaType}:${cleanSankaTitle(it.title).toLowerCase()}`;
            if (!seen.has(k)) {
              seen.add(k);
              deduped.push(it);
            }
          }
          const payload: UniversalSearchPayload = {
            mode,
            items: deduped.slice(0, 48),
            sourcesQueried: ['MAL / Shikimori Worldwide', 'soraka.tv Live Index'],
            adultGateSuggested: false,
            hiddenAdultCount: 0,
          };
          if (deduped.length > localResults.length) {
            universalBrowseCache.set(browseKey, payload);
          }
          res.json(payload);
          return;
        } catch {
          // fall back to localResults
        }
      }
      res.json({
        mode,
        items: localResults,
        sourcesQueried: ['soraka.tv Live Index'],
        adultGateSuggested: !includeAdult && isAdultSearchIntent('', genre),
        hiddenAdultCount: 0,
      });
      return;
    }

    const searchCacheKey = `${query.toLowerCase()}|${mode}|${mediaType}|${origin}|${genre}|${language}|${includeAdult ? '1' : '0'}`;
    const cachedSearch = universalSearchCache.get(searchCacheKey);
    if (cachedSearch) {
      res.json(cachedSearch);
      return;
    }

    const adultIntent = isAdultSearchIntent(query, genre);
    const shouldQueryAdult = includeAdult;
    const sourcesQueried: string[] = [];
    let sankaAnimeItems: MediaItem[] = [];
    let externalItems: MediaItem[] = [];
    let hiddenAdultCount = 0;

    try {
      // Always search both anime & English manga/manhwa sources when user types a title >= 2 chars
      // Strict per-provider time budgets prevent any slow/hanging mirror from stalling search for 6-15s
      const wantManga =
        mode === 'universal' ||
        mediaType === 'All' ||
        ['Manga', 'Manhwa', 'Manhua', 'Comic'].includes(mediaType);
      const wantAnime =
        mediaType === 'All' || ['Anime', 'Donghua', 'Movie'].includes(mediaType);

      const SCRAPER_BUDGET_MS = 2100;
      const GLOBAL_API_BUDGET_MS = 2500;

      const wantUncensoredBoostQuery =
        shouldQueryAdult && adultIntent && !/\b(uncensored|no[\s-]*sensor)\b/i.test(query);

      const tasks: Array<Promise<MediaItem[]>> = [
        wantAnime ? withSearchTimeBudget(fetchOploverzSearch(query), SCRAPER_BUDGET_MS, []) : Promise.resolve([]),
        wantAnime ? withSearchTimeBudget(fetchSamehadakuSearch(query), SCRAPER_BUDGET_MS, []) : Promise.resolve([]),
        wantAnime ? withSearchTimeBudget(fetchSankaSearch(query), SCRAPER_BUDGET_MS, []) : Promise.resolve([]),
        wantAnime ? withSearchTimeBudget(fetchDonghuaSearch(query), SCRAPER_BUDGET_MS, []) : Promise.resolve([]),
        withSearchTimeBudget(queryAniList(query, !wantManga, shouldQueryAdult), GLOBAL_API_BUDGET_MS, []),
        wantAnime ? withSearchTimeBudget(queryShikimori(query, 'animes', shouldQueryAdult), GLOBAL_API_BUDGET_MS, []) : Promise.resolve([]),
        wantManga ? withSearchTimeBudget(queryShikimori(query, 'mangas', shouldQueryAdult), GLOBAL_API_BUDGET_MS, []) : Promise.resolve([]),
        wantAnime ? withSearchTimeBudget(queryKitsu(query, 'anime', shouldQueryAdult), GLOBAL_API_BUDGET_MS, []) : Promise.resolve([]),
        wantManga ? withSearchTimeBudget(queryKitsu(query, 'manga', shouldQueryAdult), GLOBAL_API_BUDGET_MS, []) : Promise.resolve([]),
        wantManga ? withSearchTimeBudget(queryWeebCentralSearch(query), SCRAPER_BUDGET_MS, []) : Promise.resolve([]),
        wantManga ? withSearchTimeBudget(queryMangaDex(query, shouldQueryAdult), GLOBAL_API_BUDGET_MS, []) : Promise.resolve([]),
        wantManga ? withSearchTimeBudget(queryMangaPillSearch(query), SCRAPER_BUDGET_MS, []) : Promise.resolve([]),
        wantUncensoredBoostQuery && wantManga
          ? withSearchTimeBudget(queryMangaDex(`${query} uncensored`, true), GLOBAL_API_BUDGET_MS, [])
          : Promise.resolve([]),
        wantUncensoredBoostQuery && wantAnime
          ? withSearchTimeBudget(queryShikimori(`${query} uncensored`, 'animes', true), GLOBAL_API_BUDGET_MS, [])
          : Promise.resolve([]),
        wantAnime ? withSearchTimeBudget(fetchAnimeHeavenSearch(query), SCRAPER_BUDGET_MS, []) : Promise.resolve([]),
        wantManga ? withSearchTimeBudget(queryComickSearch(query, shouldQueryAdult), GLOBAL_API_BUDGET_MS, []) : Promise.resolve([]),
      ];

      const results = await Promise.all(tasks);
      const oploverzRes = results[0] || [];
      const samehadakuRes = results[1] || [];
      const otakudesuRes = results[2] || [];
      const donghuaRes = results[3] || [];
      const aniRes = results[4] || [];
      const shikiAnimeRes = results[5] || [];
      const shikiMangaRes = results[6] || [];
      const kitsuAnimeRes = results[7] || [];
      const kitsuMangaRes = results[8] || [];
      const wcRes = results[9] || [];
      const mdRes = [...(results[10] || []), ...(results[12] || [])];
      const mpRes = results[11] || [];
      if (results[13] && results[13].length > 0) {
        shikiAnimeRes.push(...results[13]);
      }
      const ahRes = results[14] || [];
      const comickRes = results[15] || [];

      if (!includeAdult && adultIntent) {
        const probe = await Promise.all([
          withSearchTimeBudget(queryShikimori(query, 'animes', true), 1500, []),
          withSearchTimeBudget(queryMangaDex(query, true), 1500, []),
        ]);
        const adultHits = probe.flat().filter((it) => isAdultMediaItem(it));
        hiddenAdultCount = Math.max(adultHits.length, 1);
      }

      sankaAnimeItems.push(...ahRes, ...oploverzRes, ...samehadakuRes, ...otakudesuRes, ...donghuaRes);

      const referencePool = [...aniRes, ...shikiAnimeRes, ...kitsuAnimeRes];
      if (wantAnime && referencePool.length > 0 && sankaAnimeItems.length === 0) {
        const romajiAliases = Array.from(
          new Set(
            referencePool
              .flatMap((m) => [m.title, ...(m.aliases || [])])
              .map((s) => cleanSankaTitle(s))
              .filter((s) => s.length >= 3 && s.toLowerCase() !== query.toLowerCase())
          )
        ).slice(0, 1);

        if (romajiAliases.length > 0) {
          const aliasResults = await Promise.all(
            romajiAliases.flatMap((al) => [
              withSearchTimeBudget(fetchOploverzSearch(al), 1400, []),
              withSearchTimeBudget(fetchSamehadakuSearch(al), 1400, []),
            ])
          );
          for (const ar of aliasResults) {
            sankaAnimeItems.push(...ar);
          }
        }
      }

      // Instant in-memory cross-enrichment using already-fetched AniList/Shikimori/Kitsu metadata
      // (avoids a slow 5-second sequential GraphQL waterfall during live user typing!)
      if (sankaAnimeItems.length > 0) {
        if (referencePool.length > 0) {
          sankaAnimeItems = sankaAnimeItems.map((sItem) => {
            let bestRef: MediaItem | undefined;
            let bestScore = 0;
            for (const ref of referencePool) {
              const sc = Math.max(
                scoreTitleMatch(sItem.title, ref.title),
                ...(ref.aliases || []).map((al) => scoreTitleMatch(sItem.title, String(al)))
              );
              if (sc > bestScore && sc >= 68) {
                bestScore = sc;
                bestRef = ref;
              }
            }
            if (!bestRef) return sItem;
            return {
              ...sItem,
              coverUrl: bestRef.coverUrl || sItem.coverUrl,
              bannerUrl: bestRef.bannerUrl || sItem.bannerUrl,
              synopsis: bestRef.synopsis || sItem.synopsis,
              rating: bestRef.rating || sItem.rating,
              genres: bestRef.genres.length > 0 ? bestRef.genres : sItem.genres,
              year: bestRef.year || sItem.year,
              malId: bestRef.malId || sItem.malId,
              trailerYoutubeId: bestRef.trailerYoutubeId || sItem.trailerYoutubeId,
            };
          });
        }
        sourcesQueried.push('soraka.tv Direct HD Mirrors');
      }
      if (aniRes.length > 0) sourcesQueried.push('AniList Worldwide');
      if (shikiAnimeRes.length > 0 || shikiMangaRes.length > 0) {
        sourcesQueried.push('MAL / Shikimori Worldwide');
      }
      if (kitsuAnimeRes.length > 0 || kitsuMangaRes.length > 0) {
        sourcesQueried.push('Kitsu Worldwide');
      }
      if (wcRes.length > 0 || mdRes.length > 0 || mpRes.length > 0 || comickRes.length > 0) {
        sourcesQueried.push('WeebCentral, ComicK, MangaDex & MangaPill English HD');
      }

      const attachStreamInfo = (list: MediaItem[]) =>
        list.map((item) => {
          if (item.mediaType === 'Manga' || item.mediaType === 'Manhwa' || item.mediaType === 'Manhua' || item.mediaType === 'Comic') {
            return item;
          }
          const candidates = [item.title, ...(item.aliases || [])];
          let bestMatch: MediaItem | undefined;
          let bestScore = 0;
          for (const sItem of sankaAnimeItems) {
            const sScore = Math.max(...candidates.map((c) => scoreTitleMatch(c, sItem.title)));
            if (sScore > bestScore && sScore >= 72) {
              bestScore = sScore;
              bestMatch = sItem;
            }
          }
          if (!bestMatch) return item;
          return {
            ...item,
            sankaAnimeId: bestMatch.sankaAnimeId,
            sankaProvider: bestMatch.sankaProvider,
            episodes:
              bestMatch.episodes && bestMatch.episodes.length > 0
                ? bestMatch.episodes
                : item.episodes,
          };
        });

      const attachedAni = attachStreamInfo(aniRes);
      const attachedShikiAnime = attachStreamInfo(shikiAnimeRes);
      const attachedKitsuAnime = attachStreamInfo(kitsuAnimeRes);

      externalItems = [
        ...sankaAnimeItems,
        ...attachedAni,
        ...attachedShikiAnime,
        ...attachedKitsuAnime,
        ...comickRes,
        ...wcRes,
        ...mdRes,
        ...shikiMangaRes,
        ...kitsuMangaRes,
        ...mpRes,
      ];
    } catch {
      // Fall back gracefully when external APIs are unreachable
    }

    // Enforce strict SFW gate when includeAdult is NOT verified
    if (!includeAdult) {
      const blockedCount = externalItems.filter((it) => isAdultMediaItem(it)).length;
      if (blockedCount > 0) hiddenAdultCount = Math.max(hiddenAdultCount, blockedCount);
      externalItems = externalItems.filter((it) => !isAdultMediaItem(it));
    }

    // Filter out fan-made (Doujinshi) & unsolicited explicit parody spam from mainstream searches
    externalItems = filterSearchNoiseAndDoujinshi(externalItems, query, includeAdult, adultIntent);

    // Smart format matching: Manhwa/Webtoons like "The Beginning After the End" are often tagged Comic or Manga across databases
    const READING_TYPES = new Set<MediaType>(['Manga', 'Manhwa', 'Manhua', 'Comic']);
    const VIDEO_TYPES = new Set<MediaType>(['Anime', 'Donghua', 'Movie']);

    let filteredExternal = filterAndRankMedia(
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

    // If user filtered specifically by Manhwa/Manga/Manhua/Comic, also keep strong title matches in sibling reading formats
    if (READING_TYPES.has(mediaType as MediaType)) {
      const siblingHits = externalItems.filter(
        (it) =>
          READING_TYPES.has(it.mediaType) &&
          it.mediaType !== mediaType &&
          scoreTitleMatch(query, it.title) >= 72
      );
      if (siblingHits.length > 0) {
        filteredExternal = [...filteredExternal, ...siblingHits];
      }
    }

    // If strict Normal mode returned fewer than 2 strong title matches (e.g., user searched a Manhwa/Manga from the home bar),
    // automatically include matching reading/video titles so search NEVER falsely says "Nothing found"
    const strongFilteredCount = filteredExternal.filter((it) => scoreTitleMatch(query, it.title) >= 65).length;
    if (strongFilteredCount < 2 && externalItems.length > 0) {
      const relaxed = externalItems.filter((it) => {
        if (mediaType !== 'All') {
          if (READING_TYPES.has(mediaType as MediaType) && !READING_TYPES.has(it.mediaType)) return false;
          if (VIDEO_TYPES.has(mediaType as MediaType) && !VIDEO_TYPES.has(it.mediaType)) return false;
        }
        return scoreTitleMatch(query, it.title) >= 50;
      });
      filteredExternal = [...filteredExternal, ...relaxed];
    }

    const seenKeys = new Set(
      localResults.map((i) => `${i.mediaType}:${cleanSankaTitle(i.title).toLowerCase()}`)
    );
    const merged: MediaItem[] = [...localResults];
    for (const item of filteredExternal) {
      const key = `${item.mediaType}:${cleanSankaTitle(item.title).toLowerCase()}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        merged.push(item);
      }
    }

    // Prioritize exact title matches, playable anime streams, and English HD manga/manhwa sources
    merged.sort((a, b) => {
      const aMatch = Math.max(
        scoreTitleMatch(query, a.title),
        ...(a.aliases || []).map((al) => scoreTitleMatch(query, String(al)))
      );
      const bMatch = Math.max(
        scoreTitleMatch(query, b.title),
        ...(b.aliases || []).map((al) => scoreTitleMatch(query, String(al)))
      );
      const aExactType = mediaType !== 'All' && a.mediaType === mediaType ? 6 : 0;
      const bExactType = mediaType !== 'All' && b.mediaType === mediaType ? 6 : 0;
      const aHasStream = a.sankaAnimeId || /weebcentral/i.test(a.sourceLabel) ? 4 : 0;
      const bHasStream = b.sankaAnimeId || /weebcentral/i.test(b.sourceLabel) ? 4 : 0;
      const aOfficial = !/mangadex/i.test(a.sourceLabel) ? 3 : 0;
      const bOfficial = !/mangadex/i.test(b.sourceLabel) ? 3 : 0;
      const aUncensored = includeAdult && isUncensoredOrAdultReleaseTitle(a.title) ? 18 : 0;
      const bUncensored = includeAdult && isUncensoredOrAdultReleaseTitle(b.title) ? 18 : 0;
      const aScore = aMatch + aExactType + aHasStream + aOfficial + aUncensored;
      const bScore = bMatch + bExactType + bHasStream + bOfficial + bUncensored;
      if (bScore !== aScore) return bScore - aScore;
      return (b.popularity || 0) - (a.popularity || 0);
    });

    const responsePayload: UniversalSearchPayload = {
      mode,
      items: merged.slice(0, 64),
      sourcesQueried: sourcesQueried.length > 0 ? sourcesQueried : ['MAL / Shikimori Worldwide'],
      adultGateSuggested: !includeAdult && (adultIntent || (hiddenAdultCount > 0 && merged.length < 4)),
      hiddenAdultCount: !includeAdult ? hiddenAdultCount : 0,
    };

    if (merged.length > 0) {
      universalSearchCache.set(searchCacheKey, responsePayload);
    }
    res.json(responsePayload);
  });

  app.get('/api/manga/:id/chapters', async (req, res) => {
    const id = normalizeMediaId(req.params.id);
    const titleHint = String(req.query.title || '').trim();
    const nativeTitle = String(req.query.nativeTitle || '').trim();
    const aliasesParam = String(req.query.aliases || '').trim();
    const requestedSource = String(req.query.source || 'auto').toLowerCase();
    const includeAdult = req.query.includeAdult === '1' || req.query.includeAdult === 'true';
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
    const providedAliases = aliasesParam
      .split('|')
      .map((a) => a.trim())
      .filter((a) => a.length >= 2);
    const titleVariants = titleHint
      ? await resolveOfficialTitleVariants(titleHint, providedAliases, 'manga', nativeTitle)
      : [];
    const searchQueries = titleVariants.slice(0, 4);

    const loadWeebCentralChapters = async () => {
      try {
        let seriesId = id.startsWith('wc-') ? id.slice(3).replace(/[^a-zA-Z0-9]/g, '') : '';
        if (!seriesId && searchQueries.length > 0) {
          for (const sq of searchQueries) {
            const url = `https://weebcentral.com/search/data?text=${encodeURIComponent(sq)}&sort=Best+Match&order=Descending&official=Any&anime=Any&adult=Any&display_mode=Full+Display`;
            const sRes = await fetch(url, {
              headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' },
              signal: AbortSignal.timeout(5500),
            });
            if (!sRes.ok) continue;
            const hits = parseWeebCentralSearchHtml(await sRes.text()).filter(
              (h) => includeAdult || !isDoujinshiOrFanworkItem({ title: h.title })
            );
            const best = hits
              .map((h) => ({
                h,
                score: scoreCandidateAgainstVariants(titleVariants, [h.title], { includeAdult }),
              }))
              .filter((x) => x.score >= 64)
              .sort((a, b) => b.score - a.score)[0];
            if (best?.h?.seriesId) {
              seriesId = best.h.seriesId;
              break;
            }
          }
        }
        if (!seriesId) return [];
        const chRes = await fetch(
          `https://weebcentral.com/series/${encodeURIComponent(seriesId)}/full-chapter-list`,
          {
            headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' },
            signal: AbortSignal.timeout(6500),
          }
        );
        if (!chRes.ok) return [];
        return parseWeebCentralChapterListHtml(await chRes.text(), seriesId);
      } catch {
        return [];
      }
    };

    const loadMangaPillChapters = async () => {
      if (searchQueries.length === 0) return [];
      try {
        for (const sq of searchQueries.slice(0, 3)) {
          const sRes = await fetch(
            `https://mangapill.com/search?q=${encodeURIComponent(sq)}`,
            {
              headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' },
              signal: AbortSignal.timeout(5500),
            }
          );
          if (!sRes.ok) continue;
          const hits = parseMangaPillSearchHtml(await sRes.text()).filter(
            (h) => includeAdult || !isDoujinshiOrFanworkItem({ title: h.title })
          );
          const best = hits
            .map((h) => ({
              h,
              score: scoreCandidateAgainstVariants(titleVariants, [h.title], { includeAdult }),
            }))
            .filter((x) => x.score >= 66)
            .sort((a, b) => b.score - a.score)[0];
          if (!best?.h?.mangaPath) continue;
          const mRes = await fetch(`https://mangapill.com${best.h.mangaPath}`, {
            headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' },
            signal: AbortSignal.timeout(6000),
          });
          if (!mRes.ok) continue;
          const chs = parseMangaPillChapterListHtml(await mRes.text(), best.h.slug);
          if (chs.length > 0) return chs;
        }
        return [];
      } catch {
        return [];
      }
    };

    const loadMangaKatanaChapters = async () => {
      if (searchQueries.length === 0) return [];
      try {
        for (const sq of searchQueries.slice(0, 3)) {
          const sRes = await fetch(
            `https://mangakatana.com/?search=${encodeURIComponent(sq)}&search_by=book_name`,
            {
              headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' },
              signal: AbortSignal.timeout(5500),
            }
          );
          if (!sRes.ok) continue;
          const html = await sRes.text();
          const hits = parseMangaKatanaSearchHtml(html).filter(
            (h) => includeAdult || !isDoujinshiOrFanworkItem({ title: h.title })
          );
          const best = hits
            .map((h) => ({
              h,
              score: scoreCandidateAgainstVariants(titleVariants, [h.title], { includeAdult }),
            }))
            .filter((x) => x.score >= 66)
            .sort((a, b) => b.score - a.score)[0];
          if (!best?.h?.url) continue;
          const mRes = await fetch(best.h.url, {
            headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' },
            signal: AbortSignal.timeout(6000),
          });
          if (!mRes.ok) continue;
          const chs = parseMangaKatanaChapterListHtml(await mRes.text(), best.h.slug);
          if (chs.length > 0) return chs;
        }
        return [];
      } catch {
        return [];
      }
    };

    const loadMangaDexChapters = async () => {
      try {
        let mangaDexUuid = id.startsWith('md-') ? id.slice(3) : '';
        if (!mangaDexUuid && searchQueries.length > 0) {
          const ratingQuery = includeAdult
            ? 'contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica&contentRating[]=pornographic'
            : 'contentRating[]=safe&contentRating[]=suggestive';
          for (const sq of searchQueries.slice(0, 3)) {
            const lookupRes = await fetch(
              `https://api.mangadex.org/manga?title=${encodeURIComponent(sq)}&limit=6&${ratingQuery}`,
              {
                headers: {
                  Accept: 'application/json',
                  'User-Agent': BROWSER_UA,
                  Origin: 'https://mangadex.org',
                  Referer: 'https://mangadex.org/',
                },
                signal: AbortSignal.timeout(4500),
              }
            );
            if (!lookupRes.ok) continue;
            const lookupJson: any = await lookupRes.json();
            const hits: any[] = Array.isArray(lookupJson?.data) ? lookupJson.data : [];
            if (hits.length > 0) {
              const scored = hits
                .map((h) => {
                  const tObj = h?.attributes?.title || {};
                  const altArr = Array.isArray(h?.attributes?.altTitles)
                    ? h.attributes.altTitles.flatMap((o: any) => Object.values(o || {}).map(String))
                    : [];
                  const candTitles = [
                    ...Object.values(tObj).map(String),
                    ...altArr,
                  ].filter(Boolean);
                  return {
                    h,
                    score: scoreCandidateAgainstVariants(titleVariants, candTitles, { includeAdult }),
                  };
                })
                .filter((x) => x.score >= 64)
                .sort((a, b) => b.score - a.score);
              if (scored[0]?.h?.id) {
                mangaDexUuid = String(scored[0].h.id);
                break;
              }
            }
          }
        }
        if (!mangaDexUuid) return [];

        const allPlayable: any[] = [];
        for (const offset of [0, 100, 200]) {
          const url = `https://api.mangadex.org/manga/${encodeURIComponent(mangaDexUuid)}/feed?translatedLanguage[]=en&order[chapter]=asc&limit=100&offset=${offset}`;
          const response = await fetch(url, {
            headers: {
              Accept: 'application/json',
              'User-Agent': BROWSER_UA,
              Origin: 'https://mangadex.org',
              Referer: 'https://mangadex.org/',
            },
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
            : `Chapter ${ch.attributes.chapter || idx + 1}`,
          pageCount: Number(ch.attributes?.pages || 10),
          language: 'English (MangaDex HD)',
          releasedAt: String(ch.attributes?.publishAt || '').slice(0, 10) || '2026-01-01',
          externalChapterId: ch.id,
        }));
      } catch {
        return [];
      }
    };

    const loadKomikuChapters = async () => {
      if (searchQueries.length === 0 && !isExplicitKomiku) return [];
      try {
        let komikuSlug = isExplicitKomiku ? id.slice(7) : '';
        let kd = komikuSlug
          ? await fetch(`${SANKA_API_BASE}/comic/comic/${encodeURIComponent(komikuSlug)}`, {
              signal: AbortSignal.timeout(5000),
            })
          : null;

        if ((!kd || !kd.ok) && searchQueries.length > 0) {
          let bestHit: any = null;
          for (const sq of searchQueries.slice(0, 3)) {
            const ks = await fetch(`${SANKA_API_BASE}/comic/search?q=${encodeURIComponent(sq)}`, {
              signal: AbortSignal.timeout(4500),
            });
            if (!ks.ok) continue;
            const kj: any = await ks.json();
            const hits: any[] = Array.isArray(kj?.data) ? kj.data : [];
            if (hits.length > 0) {
              bestHit =
                hits
                  .map((h) => ({ h, score: scoreCandidateAgainstVariants(titleVariants, [String(h.title || '')]) }))
                  .filter((x) => x.score >= 52)
                  .sort((a, b) => b.score - a.score)[0]?.h || null;
              if (bestHit) break;
            }
          }

          komikuSlug = String(bestHit?.slug || '');
          if (komikuSlug) {
            kd = await fetch(`${SANKA_API_BASE}/comic/comic/${encodeURIComponent(komikuSlug)}`, {
              signal: AbortSignal.timeout(5000),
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
                language: 'Mirror (Komiku)',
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

    const loadComickChapters = async () => {
      try {
        let slug = id.startsWith('ck-') ? id.slice(3).replace(/[^a-zA-Z0-9_-]/g, '') : '';
        if (!slug && searchQueries.length > 0) {
          for (const sq of searchQueries.slice(0, 3)) {
            const sRes = await fetch(
              `https://comick.live/api/search?q=${encodeURIComponent(sq)}&limit=10`,
              {
                headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
                signal: AbortSignal.timeout(4500),
              }
            );
            if (!sRes.ok) continue;
            const sj: any = await sRes.json();
            const rows: any[] = Array.isArray(sj?.data) ? sj.data : Array.isArray(sj) ? sj : [];
            const best = rows
              .filter((r) => !isExplicitComickEntry(r))
              .map((r) => ({
                r,
                score: scoreCandidateAgainstVariants(titleVariants, [String(r?.title || '')], { includeAdult }),
              }))
              .filter((x) => x.score >= 62)
              .sort((a, b) => b.score - a.score)[0];
            if (best?.r?.slug) {
              slug = String(best.r.slug);
              break;
            }
          }
        }
        if (!slug) return [];
        const chRes = await fetch(
          `https://comick.live/api/comics/${encodeURIComponent(slug)}/chapter-list?lang=en&limit=500`,
          {
            headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
            signal: AbortSignal.timeout(6000),
          }
        );
        if (!chRes.ok) return [];
        const chJson: any = await chRes.json();
        const rawList: any[] = Array.isArray(chJson?.data)
          ? chJson.data
          : Array.isArray(chJson?.chapters)
            ? chJson.chapters
            : Array.isArray(chJson)
              ? chJson
              : [];
        return mapComickChapterList(rawList, id, slug);
      } catch {
        return [];
      }
    };

    // Prioritize 100% English Full-HD sources (WeebCentral -> ComicK -> MangaDex Original -> MangaPill -> MangaKatana) first!
    const [wcChapters, ckChapters, mdChapters, mpChapters] = await Promise.all([
      loadWeebCentralChapters(),
      loadComickChapters(),
      loadMangaDexChapters(),
      loadMangaPillChapters(),
    ]);

    const mkChapters =
      requestedSource === 'mangakatana' ||
      (wcChapters.length === 0 && ckChapters.length === 0 && mdChapters.length === 0 && mpChapters.length === 0)
        ? await loadMangaKatanaChapters()
        : [];

    // Only touch non-English Komiku if explicitly requested OR all 5 English HD sources have 0 chapters
    const komikuChapters =
      requestedSource === 'komiku' ||
      (wcChapters.length === 0 &&
        ckChapters.length === 0 &&
        mdChapters.length === 0 &&
        mpChapters.length === 0 &&
        mkChapters.length === 0)
        ? await loadKomikuChapters()
        : [];

    const mergePlayableChapters = (...lists: any[][]) => {
      const byNum = new Map<number, any>();
      for (const list of lists) {
        for (const ch of list) {
          const key = Number(ch.number);
          if (Number.isFinite(key) && ch.externalChapterId && !byNum.has(key)) {
            byNum.set(key, ch);
          }
        }
      }
      return Array.from(byNum.values()).sort((a, b) => a.number - b.number);
    };

    const availableSources = [
      { id: 'weebcentral', label: 'English HD (WeebCentral)', available: wcChapters.length > 0 },
      { id: 'comick', label: 'English HD (ComicK)', available: ckChapters.length > 0 },
      { id: 'mangadex', label: 'English Original HD (MangaDex)', available: mdChapters.length > 0 },
      { id: 'mangapill', label: 'English HD (MangaPill)', available: mpChapters.length > 0 },
      ...(mkChapters.length > 0
        ? [{ id: 'mangakatana', label: 'English HD (MangaKatana)', available: true }]
        : []),
      ...(komikuChapters.length > 0
        ? [{ id: 'komiku', label: 'Backup Mirror (Komiku)', available: true }]
        : []),
    ];

    if (requestedSource === 'comick' && ckChapters.length > 0) {
      res.json({
        chapters: mergePlayableChapters(ckChapters, wcChapters, mdChapters, mpChapters, mkChapters),
        activeSource: 'comick',
        availableSources,
      });
      return;
    }
    if (requestedSource === 'mangadex' && mdChapters.length > 0) {
      res.json({
        chapters: mergePlayableChapters(mdChapters, wcChapters, ckChapters, mpChapters, mkChapters),
        activeSource: 'mangadex',
        availableSources,
      });
      return;
    }
    if (requestedSource === 'weebcentral' && wcChapters.length > 0) {
      res.json({
        chapters: mergePlayableChapters(wcChapters, ckChapters, mdChapters, mpChapters, mkChapters),
        activeSource: 'weebcentral',
        availableSources,
      });
      return;
    }
    if (requestedSource === 'mangapill' && mpChapters.length > 0) {
      res.json({
        chapters: mergePlayableChapters(mpChapters, wcChapters, ckChapters, mdChapters, mkChapters),
        activeSource: 'mangapill',
        availableSources,
      });
      return;
    }
    if (requestedSource === 'mangakatana' && mkChapters.length > 0) {
      res.json({
        chapters: mergePlayableChapters(mkChapters, wcChapters, ckChapters, mdChapters, mpChapters),
        activeSource: 'mangakatana',
        availableSources,
      });
      return;
    }
    if (requestedSource === 'komiku' && komikuChapters.length > 0) {
      res.json({
        chapters: mergePlayableChapters(komikuChapters, wcChapters, ckChapters, mdChapters, mpChapters, mkChapters),
        activeSource: 'komiku',
        availableSources,
      });
      return;
    }

    if (wcChapters.length > 0 || ckChapters.length > 0 || mdChapters.length > 0 || mpChapters.length > 0 || mkChapters.length > 0) {
      const primaryIsWc = wcChapters.length >= Math.max(ckChapters.length, mdChapters.length) && wcChapters.length > 0;
      const primaryIsCk = !primaryIsWc && ckChapters.length >= mdChapters.length && ckChapters.length > 0;
      const primaryIsMd = !primaryIsWc && !primaryIsCk && mdChapters.length > 0;
      const primaryIsMp = !primaryIsWc && !primaryIsCk && !primaryIsMd && mpChapters.length > 0;
      const merged = primaryIsWc
        ? mergePlayableChapters(wcChapters, ckChapters, mdChapters, mpChapters, mkChapters)
        : primaryIsCk
          ? mergePlayableChapters(ckChapters, wcChapters, mdChapters, mpChapters, mkChapters)
          : primaryIsMd
            ? mergePlayableChapters(mdChapters, wcChapters, ckChapters, mpChapters, mkChapters)
            : primaryIsMp
              ? mergePlayableChapters(mpChapters, wcChapters, ckChapters, mdChapters, mkChapters)
              : mergePlayableChapters(mkChapters, wcChapters, ckChapters, mdChapters, mpChapters);
      res.json({
        chapters: merged,
        activeSource: primaryIsWc
          ? 'weebcentral'
          : primaryIsCk
            ? 'comick'
            : primaryIsMd
              ? 'mangadex'
              : primaryIsMp
                ? 'mangapill'
                : 'mangakatana',
        availableSources,
      });
      return;
    }

    if (komikuChapters.length > 0) {
      res.json({
        chapters: komikuChapters,
        activeSource: 'komiku',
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
    const rawParamId = String(req.params.chapterId || '').trim();
    const externalChapterId =
      typeof req.query.externalChapterId === 'string' && req.query.externalChapterId.trim()
        ? req.query.externalChapterId.trim()
        : /^(wc:|mp:|mk:|ck:|komiku:)/i.test(rawParamId)
          ? rawParamId
          : '';

    const fetchWeebCentralPages = async (wcChapterId: string): Promise<string[]> => {
      const cleanId = wcChapterId.replace(/[^a-zA-Z0-9_-]/g, '');
      if (!cleanId) return [];
      try {
        const res = await fetch(
          `https://weebcentral.com/chapters/${encodeURIComponent(cleanId)}/images?is_prev=False&current_page=1&reading_style=long_strip`,
          {
            headers: {
              'User-Agent': BROWSER_UA,
              Accept: 'text/html',
              Referer: `https://weebcentral.com/chapters/${encodeURIComponent(cleanId)}`,
            },
            signal: AbortSignal.timeout(7000),
          }
        );
        if (!res.ok) return [];
        const imgs = parseWeebCentralChapterImagesHtml(await res.text());
        return imgs.slice(0, 140).map((u) => buildProxyImageUrl(u));
      } catch {
        return [];
      }
    };

    const fetchMangaPillPages = async (mpChapterPath: string): Promise<string[]> => {
      if (!mpChapterPath.startsWith('/chapters/')) return [];
      try {
        const res = await fetch(`https://mangapill.com${mpChapterPath}`, {
          headers: {
            'User-Agent': BROWSER_UA,
            Accept: 'text/html',
            Referer: 'https://mangapill.com/',
          },
          signal: AbortSignal.timeout(7000),
        });
        if (!res.ok) return [];
        const imgs = parseMangaPillChapterImagesHtml(await res.text());
        return imgs.slice(0, 140).map((u) => buildProxyImageUrl(u));
      } catch {
        return [];
      }
    };

    const fetchKomikuChapterPages = async (chSlug: string) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const chRes = await fetch(`${SANKA_API_BASE}/comic/chapter/${encodeURIComponent(chSlug)}`, {
            signal: AbortSignal.timeout(6500),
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
          {
            headers: {
              Accept: 'application/json',
              'User-Agent': BROWSER_UA,
              Origin: 'https://mangadex.org',
              Referer: 'https://mangadex.org/',
            },
            signal: AbortSignal.timeout(5500),
          }
        );
        if (!atHomeRes.ok) return [];
        const data: any = await atHomeRes.json();
        const baseUrl = data?.baseUrl;
        const hash = data?.chapter?.hash;
        // CRITICAL: Always load ORIGINAL Full-HD `/data/` pages first (never blurry `/data-saver/` unless `data` is missing!)
        const fullHdFiles = Array.isArray(data?.chapter?.data) && data.chapter.data.length > 0
          ? data.chapter.data
          : null;
        const fallbackFiles = Array.isArray(data?.chapter?.dataSaver) && data.chapter.dataSaver.length > 0
          ? data.chapter.dataSaver
          : null;
        if (baseUrl && hash && fullHdFiles) {
          return fullHdFiles
            .slice(0, 120)
            .map((file: string) => buildProxyImageUrl(`${baseUrl}/data/${hash}/${file}`));
        }
        if (baseUrl && hash && fallbackFiles) {
          return fallbackFiles
            .slice(0, 120)
            .map((file: string) => buildProxyImageUrl(`${baseUrl}/data-saver/${hash}/${file}`));
        }
      } catch {
        // continue
      }
      return [];
    };

    if (externalChapterId.startsWith('wc:')) {
      const wcPages = await fetchWeebCentralPages(externalChapterId.slice(3));
      if (wcPages.length > 0) {
        res.json({ pages: wcPages, source: 'weebcentral' });
        return;
      }
    }

    if (externalChapterId.startsWith('ck:') || /^ck-[a-z0-9_-]+-ck-\d+(?:\.\d+)?$/i.test(rawParamId)) {
      let ckSlug = '';
      let ckHid = '';
      let ckChap = String(chapterNum);

      if (externalChapterId.startsWith('ck:')) {
        const parts = externalChapterId.split(':');
        ckSlug = String(parts[1] || '').replace(/[^a-zA-Z0-9_-]/g, '');
        ckHid = String(parts[2] || '').replace(/[^a-zA-Z0-9_-]/g, '');
        ckChap = String(parts[3] || chapterNum).replace(/[^0-9.]/g, '') || String(chapterNum);
      } else {
        const paramM = rawParamId.match(/^ck-([a-z0-9_-]+)-ck-(\d+(?:\.\d+)?)$/i);
        if (paramM) {
          ckSlug = paramM[1];
          ckChap = paramM[2];
          try {
            const listRes = await fetch(
              `https://comick.live/api/comics/${encodeURIComponent(ckSlug)}/chapter-list?lang=en&limit=500`,
              {
                headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
                signal: AbortSignal.timeout(5500),
              }
            );
            if (listRes.ok) {
              const lJson: any = await listRes.json();
              const rows: any[] = Array.isArray(lJson?.data)
                ? lJson.data
                : Array.isArray(lJson?.chapters)
                  ? lJson.chapters
                  : Array.isArray(lJson)
                    ? lJson
                    : [];
              const mapped = mapComickChapterList(rows, `ck-${ckSlug}`, ckSlug);
              const found = mapped.find((c) => Number(c.number) === Number(ckChap));
              if (found?.externalChapterId) {
                ckHid = String(found.externalChapterId.split(':')[2] || '');
              }
            }
          } catch {
            // fall through
          }
        }
      }

      if (ckSlug && ckHid) {
        try {
          const readerUrl = `https://comick.live/comic/${encodeURIComponent(ckSlug)}/${encodeURIComponent(ckHid)}-chapter-${encodeURIComponent(ckChap)}-en`;
          const ckRes = await fetch(readerUrl, {
            headers: {
              'User-Agent': BROWSER_UA,
              Accept: 'text/html,application/json',
              Referer: `https://comick.live/comic/${encodeURIComponent(ckSlug)}`,
            },
            signal: AbortSignal.timeout(6500),
          });
          if (ckRes.ok) {
            const imgs = extractComickImageUrls(await ckRes.text());
            if (imgs.length > 0) {
              res.json({
                pages: imgs.slice(0, 140).map((u) => buildProxyImageUrl(u)),
                source: 'comick',
              });
              return;
            }
          }
        } catch {
          // fall through cleanly
        }
      }
    }

    if (externalChapterId.startsWith('mp:')) {
      const mpPages = await fetchMangaPillPages(externalChapterId.slice(3));
      if (mpPages.length > 0) {
        res.json({ pages: mpPages, source: 'mangapill' });
        return;
      }
    }

    if (externalChapterId.startsWith('komiku:')) {
      const slug = externalChapterId.slice(7).replace(/[^a-zA-Z0-9_.-]/g, '');
      if (slug) {
        let resolved = await fetchKomikuChapterPages(slug);
        if (resolved.pages.length === 0 && resolved.prevSlug) {
          resolved = await fetchKomikuChapterPages(resolved.prevSlug);
        }
        if (resolved.pages.length > 0) {
          res.json({
            pages: resolved.pages.slice(0, 100).map((u) => buildProxyImageUrl(u)),
            source: 'komiku',
          });
          return;
        }
      }
    }

    if (externalChapterId.startsWith('mk:')) {
      const mkRel = externalChapterId.slice(3).replace(/^\/+/, '');
      if (mkRel.startsWith('manga/')) {
        try {
          const mkRes = await fetch(`https://mangakatana.com/${mkRel}`, {
            headers: {
              'User-Agent': BROWSER_UA,
              Accept: 'text/html',
              Referer: 'https://mangakatana.com/',
            },
            signal: AbortSignal.timeout(7000),
          });
          if (mkRes.ok) {
            const mkPages = parseMangaKatanaChapterImagesHtml(await mkRes.text())
              .slice(0, 140)
              .map((u) => buildProxyImageUrl(u));
            if (mkPages.length > 0) {
              res.json({ pages: mkPages, source: 'mangakatana' });
              return;
            }
          }
        } catch {
          // fall through to recovery
        }
      }
    }

    if (
      externalChapterId &&
      !externalChapterId.startsWith('komiku:') &&
      !externalChapterId.startsWith('wc:') &&
      !externalChapterId.startsWith('mp:') &&
      !externalChapterId.startsWith('mk:')
    ) {
      const mdPages = await fetchMangaDexPagesById(externalChapterId);
      if (mdPages.length > 0) {
        res.json({ pages: mdPages, source: 'mangadex' });
        return;
      }
    }

    // Dynamic English HD recovery by title + official aliases + chapter number across WeebCentral, ComicK, MangaPill & MangaKatana
    if (titleHint) {
      try {
        const aliasList = String(req.query.aliases || '')
          .split('|')
          .map((a) => a.trim())
          .filter(Boolean);
        const variants = await resolveOfficialTitleVariants(titleHint, aliasList, 'manga');

        // 1. WeebCentral recovery
        for (const sq of variants.slice(0, 2)) {
          try {
            const wcSearch = await fetch(
              `https://weebcentral.com/search/data?text=${encodeURIComponent(sq)}&sort=Best+Match&order=Descending&official=Any&anime=Any&adult=Any&display_mode=Full+Display`,
              { headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' }, signal: AbortSignal.timeout(4500) }
            );
            if (!wcSearch.ok) continue;
            const hits = parseWeebCentralSearchHtml(await wcSearch.text()).filter(
              (h) => !isDoujinshiOrFanworkItem({ title: h.title })
            );
            const best = hits
              .map((h) => ({ h, score: scoreCandidateAgainstVariants(variants, [h.title]) }))
              .filter((x) => x.score >= 64)
              .sort((a, b) => b.score - a.score)[0];
            if (best?.h?.seriesId) {
              const chRes = await fetch(
                `https://weebcentral.com/series/${encodeURIComponent(best.h.seriesId)}/full-chapter-list`,
                { headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' }, signal: AbortSignal.timeout(5000) }
              );
              if (chRes.ok) {
                const chs = parseWeebCentralChapterListHtml(await chRes.text(), best.h.seriesId);
                const matched = chs.find((c) => Number(c.number) === chapterNum) || chs[Math.max(0, chapterNum - 1)] || chs[0];
                if (matched?.externalChapterId?.startsWith('wc:')) {
                  const pages = await fetchWeebCentralPages(matched.externalChapterId.slice(3));
                  if (pages.length > 0) {
                    res.json({ pages, source: 'weebcentral' });
                    return;
                  }
                }
              }
            }
          } catch {
            // try next variant
          }
        }

        // 2. ComicK English HD recovery
        for (const sq of variants.slice(0, 2)) {
          try {
            const sRes = await fetch(
              `https://comick.live/api/search?q=${encodeURIComponent(sq)}&limit=8`,
              { headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' }, signal: AbortSignal.timeout(4500) }
            );
            if (!sRes.ok) continue;
            const sj: any = await sRes.json();
            const rows: any[] = Array.isArray(sj?.data) ? sj.data : Array.isArray(sj) ? sj : [];
            const best = rows
              .filter((r) => !isExplicitComickEntry(r))
              .map((r) => ({ r, score: scoreCandidateAgainstVariants(variants, [String(r?.title || '')]) }))
              .filter((x) => x.score >= 62)
              .sort((a, b) => b.score - a.score)[0];
            const ckSlug = best?.r?.slug ? String(best.r.slug) : '';
            if (!ckSlug) continue;
            const listRes = await fetch(
              `https://comick.live/api/comics/${encodeURIComponent(ckSlug)}/chapter-list?lang=en&limit=500`,
              { headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' }, signal: AbortSignal.timeout(5000) }
            );
            if (!listRes.ok) continue;
            const lJson: any = await listRes.json();
            const chRows: any[] = Array.isArray(lJson?.data) ? lJson.data : Array.isArray(lJson?.chapters) ? lJson.chapters : Array.isArray(lJson) ? lJson : [];
            const mapped = mapComickChapterList(chRows, `ck-${ckSlug}`, ckSlug);
            const matched = mapped.find((c) => Number(c.number) === chapterNum) || mapped[Math.max(0, chapterNum - 1)] || mapped[0];
            const ckHid = matched?.externalChapterId ? String(matched.externalChapterId.split(':')[2] || '') : '';
            const ckChap = matched?.externalChapterId ? String(matched.externalChapterId.split(':')[3] || chapterNum) : String(chapterNum);
            if (ckHid) {
              const rRes = await fetch(
                `https://comick.live/comic/${encodeURIComponent(ckSlug)}/${encodeURIComponent(ckHid)}-chapter-${encodeURIComponent(ckChap)}-en`,
                {
                  headers: {
                    'User-Agent': BROWSER_UA,
                    Accept: 'text/html,application/json',
                    Referer: `https://comick.live/comic/${encodeURIComponent(ckSlug)}`,
                  },
                  signal: AbortSignal.timeout(6000),
                }
              );
              if (rRes.ok) {
                const imgs = extractComickImageUrls(await rRes.text());
                if (imgs.length > 0) {
                  res.json({ pages: imgs.slice(0, 140).map((u) => buildProxyImageUrl(u)), source: 'comick' });
                  return;
                }
              }
            }
          } catch {
            // try next mirror
          }
        }

        // 3. MangaPill English HD recovery
        for (const sq of variants.slice(0, 2)) {
          try {
            const mpSearch = await fetch(
              `https://mangapill.com/search?q=${encodeURIComponent(sq)}`,
              { headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' }, signal: AbortSignal.timeout(4500) }
            );
            if (!mpSearch.ok) continue;
            const hits = parseMangaPillSearchHtml(await mpSearch.text()).filter(
              (h) => !isDoujinshiOrFanworkItem({ title: h.title })
            );
            const best = hits
              .map((h) => ({ h, score: scoreCandidateAgainstVariants(variants, [h.title]) }))
              .filter((x) => x.score >= 64)
              .sort((a, b) => b.score - a.score)[0];
            if (best?.h?.mangaPath) {
              const mRes = await fetch(`https://mangapill.com${best.h.mangaPath}`, {
                headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' },
                signal: AbortSignal.timeout(5000),
              });
              if (mRes.ok) {
                const chs = parseMangaPillChapterListHtml(await mRes.text(), best.h.slug);
                const matched = chs.find((c) => Number(c.number) === chapterNum) || chs[Math.max(0, chapterNum - 1)] || chs[0];
                if (matched?.externalChapterId?.startsWith('mp:')) {
                  const mpPages = await fetchMangaPillPages(matched.externalChapterId.slice(3));
                  if (mpPages.length > 0) {
                    res.json({ pages: mpPages, source: 'mangapill' });
                    return;
                  }
                }
              }
            }
          } catch {
            // try next mirror
          }
        }

        // 4. MangaKatana English HD recovery
        for (const sq of variants.slice(0, 2)) {
          try {
            const mkSearch = await fetch(
              `https://mangakatana.com/?search=${encodeURIComponent(sq)}&search_by=book_name`,
              { headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' }, signal: AbortSignal.timeout(4500) }
            );
            if (!mkSearch.ok) continue;
            const hits = parseMangaKatanaSearchHtml(await mkSearch.text()).filter(
              (h) => !isDoujinshiOrFanworkItem({ title: h.title })
            );
            const best = hits
              .map((h) => ({ h, score: scoreCandidateAgainstVariants(variants, [h.title]) }))
              .filter((x) => x.score >= 64)
              .sort((a, b) => b.score - a.score)[0];
            if (best?.h?.url) {
              const mRes = await fetch(best.h.url, {
                headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' },
                signal: AbortSignal.timeout(5000),
              });
              if (mRes.ok) {
                const chs = parseMangaKatanaChapterListHtml(await mRes.text(), best.h.slug);
                const matched = chs.find((c) => Number(c.number) === chapterNum) || chs[Math.max(0, chapterNum - 1)] || chs[0];
                if (matched?.externalChapterId?.startsWith('mk:')) {
                  const mkRel = matched.externalChapterId.slice(3).replace(/^\/+/, '');
                  const chRes = await fetch(`https://mangakatana.com/${mkRel}`, {
                    headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html', Referer: 'https://mangakatana.com/' },
                    signal: AbortSignal.timeout(5500),
                  });
                  if (chRes.ok) {
                    const mkPages = parseMangaKatanaChapterImagesHtml(await chRes.text())
                      .slice(0, 140)
                      .map((u) => buildProxyImageUrl(u));
                    if (mkPages.length > 0) {
                      res.json({ pages: mkPages, source: 'mangakatana' });
                      return;
                    }
                  }
                }
              }
            }
          } catch {
            // continue to Komiku backup below
          }
        }
      } catch {
        // continue to Komiku backup below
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
              .filter((h) => !isDoujinshiOrFanworkItem({ title: String(h.title || '') }))
              .map((h) => ({ h, score: scoreTitleMatch(titleHint, String(h.title || '')) }))
              .filter((x) => x.score >= 64)
              .sort((a, b) => b.score - a.score)[0]?.h || null;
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

  // Real-Time 6-Digit Pairing Code & WebSocket TV Cast Ecosystem
  const castService = registerCastService(app);

  // Live Cross-Device & Smart TV Cast Room API (Legacy Anime & Manga room sync preserved)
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
      if (reqUrl.pathname === '/ws/cast') {
        if (castService.handleUpgrade(request, socket, head)) return;
      }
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

      if (aniRes.status === 'fulfilled') {
        noteAniListStatus(aniRes.value.status);
      }
      if (aniRes.status === 'fulfilled' && aniRes.value.ok) {
        const aniJson: any = await aniRes.value.json();
        const pageData = aniJson?.data?.Page;
        if (pageData?.pageInfo && typeof pageData.pageInfo.hasNextPage === 'boolean') {
          hasNextPage = pageData.pageInfo.hasNextPage;
        }
        const rawList: any[] = Array.isArray(pageData?.media) ? pageData.media : [];
        for (const m of rawList) {
          const mapped = mapAniListMedia(m);
          if (isAdultMediaItem(mapped)) continue;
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

      // If AniList rate-limited (429) or returned empty, seamlessly fall back to Shikimori -> Jikan -> Built-in Seed Catalog!
      if (merged.length < 6) {
        const shikiFallback = await fetchShikimoriPopular(
          feedType === 'MANGA' ? 'mangas' : 'animes',
          page,
          24
        );
        for (const mapped of shikiFallback) {
          if (isAdultMediaItem(mapped)) continue;
          const key = mapped.title.toLowerCase();
          if (!seenTitles.has(key)) {
            seenTitles.add(key);
            merged.push(mapped);
          }
        }
      }

      if (merged.length < 6) {
        const jikanFallback = await fetchJikanTop(feedType === 'MANGA' ? 'manga' : 'anime', page);
        for (const mapped of jikanFallback) {
          if (isAdultMediaItem(mapped)) continue;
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

      if (merged.length === 0 && page === 1) {
        const seedPool =
          feedType === 'MANGA'
            ? SEED_MANGA_ITEMS
            : [...SEED_ONGOING_ANIME, ...SEED_COMPLETED_ANIME];
        for (const mapped of seedPool) {
          const key = mapped.title.toLowerCase();
          if (!seenTitles.has(key)) {
            seenTitles.add(key);
            merged.push(mapped);
          }
        }
      }

      items = merged;
    } catch {
      if (page === 1) {
        items =
          feedType === 'MANGA'
            ? SEED_MANGA_ITEMS
            : [...SEED_ONGOING_ANIME, ...SEED_COMPLETED_ANIME];
      }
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
    uid?: string;
    email: string;
    displayName: string;
    photoUrl?: string;
    provider?: 'google' | 'email' | 'android_google' | 'local_email' | 'admin_added';
    platform?: 'web' | 'mobile_web' | 'android_apk';
    tier: 'free' | 'vip' | 'ultimate';
    status: 'active' | 'whitelisted' | 'blocked' | 'banned';
    role: 'super_admin' | 'admin' | 'moderator' | 'staff' | 'member';
    lastSeenMs: number;
    createdAtMs?: number;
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
    catalogOverrides: Record<string, AdminCatalogOverride>;
    broadcastNotifications: Array<{
      id: string;
      title: string;
      body: string;
      category: 'broadcast' | 'live_release' | 'continue_watching' | 'trending_pick';
      mediaId?: string;
      mediaTitle?: string;
      episodeNumber?: number;
      chapterNumber?: number;
      deepLink: string;
      imageUrl?: string;
      targetLang: 'all' | 'en' | 'bn';
      createdAtMs: number;
      createdBy: string;
    }>;
  } = {
    users: {
      [SUPER_ADMIN_EMAIL]: {
        email: SUPER_ADMIN_EMAIL,
        displayName: 'Mashiyat (Super Admin)',
        tier: 'ultimate',
        status: 'whitelisted',
        role: 'super_admin',
        lastSeenMs: Date.now(),
        note: 'Root Super Admin',
      },
      'mashiyatuse@gmail.com': {
        email: 'mashiyatuse@gmail.com',
        displayName: 'Mashiyat (Super Admin)',
        tier: 'ultimate',
        status: 'whitelisted',
        role: 'super_admin',
        lastSeenMs: Date.now(),
        note: 'Verified Super Admin',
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
    catalogOverrides: {},
    broadcastNotifications: [],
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
      if (raw?.catalogOverrides && typeof raw.catalogOverrides === 'object') {
        for (const [k, v] of Object.entries(raw.catalogOverrides)) {
          const clean = sanitizeAdminCatalogOverride(v as Partial<AdminCatalogOverride>);
          if (clean) adminStore.catalogOverrides[k] = clean;
        }
      }
      if (Array.isArray(raw?.broadcastNotifications)) {
        adminStore.broadcastNotifications = raw.broadcastNotifications
          .slice(0, 40)
          .filter(
            (n: unknown): n is (typeof adminStore.broadcastNotifications)[number] =>
              Boolean(
                n &&
                  typeof n === 'object' &&
                  typeof (n as { id?: unknown }).id === 'string' &&
                  typeof (n as { title?: unknown }).title === 'string' &&
                  typeof (n as { body?: unknown }).body === 'string'
              )
          );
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

  const normalizeServerProvider = (
    raw?: unknown
  ): ManagedUserRecord['provider'] | undefined => {
    const clean = String(raw || '').trim().toLowerCase();
    if (
      clean === 'google' ||
      clean === 'email' ||
      clean === 'android_google' ||
      clean === 'local_email' ||
      clean === 'admin_added'
    ) {
      return clean;
    }
    return undefined;
  };

  const normalizeServerPlatform = (
    raw?: unknown
  ): ManagedUserRecord['platform'] | undefined => {
    const clean = String(raw || '').trim().toLowerCase();
    if (clean === 'web' || clean === 'mobile_web' || clean === 'android_apk') {
      return clean;
    }
    return undefined;
  };

  const ensureManagedUser = (
    rawEmail: string,
    displayName?: string,
    meta?: {
      uid?: string;
      photoUrl?: string;
      provider?: ManagedUserRecord['provider'];
      platform?: ManagedUserRecord['platform'];
    }
  ): ManagedUserRecord | null => {
    const email = String(rawEmail || '').trim().toLowerCase();
    if (!email || !email.includes('@')) return null;
    const isSuper = isServerSuperAdmin(email);
    const now = Date.now();
    if (!adminStore.users[email]) {
      adminStore.users[email] = {
        ...(meta?.uid ? { uid: String(meta.uid).slice(0, 128) } : {}),
        email,
        displayName: String(displayName || email.split('@')[0]).slice(0, 80),
        ...(meta?.photoUrl ? { photoUrl: String(meta.photoUrl).slice(0, 500) } : {}),
        ...(meta?.provider ? { provider: meta.provider } : {}),
        ...(meta?.platform ? { platform: meta.platform } : {}),
        tier: isSuper ? 'ultimate' : 'free',
        status: isSuper ? 'whitelisted' : 'active',
        role: isSuper ? 'super_admin' : 'member',
        lastSeenMs: now,
        createdAtMs: now,
      };
      persistAdminStore();
    } else {
      adminStore.users[email].lastSeenMs = now;
      if (displayName) {
        adminStore.users[email].displayName = String(displayName).slice(0, 80);
      }
      if (meta?.uid && !adminStore.users[email].uid) {
        adminStore.users[email].uid = String(meta.uid).slice(0, 128);
      }
      if (meta?.photoUrl) {
        adminStore.users[email].photoUrl = String(meta.photoUrl).slice(0, 500);
      }
      if (meta?.provider) {
        adminStore.users[email].provider = meta.provider;
      }
      if (meta?.platform) {
        adminStore.users[email].platform = meta.platform;
      }
      if (isSuper) {
        adminStore.users[email].tier = 'ultimate';
        adminStore.users[email].status = 'whitelisted';
        adminStore.users[email].role = 'super_admin';
      } else if (!adminStore.users[email].role) {
        adminStore.users[email].role = 'member';
      }
    }
    return adminStore.users[email];
  };

  const SORAKA_PEER_URLS = [
    'https://ais-pre-gjqjnr2cthboeumec65nxa-247232385673.asia-northeast1.run.app',
    'https://ais-dev-gjqjnr2cthboeumec65nxa-247232385673.asia-northeast1.run.app',
  ];

  app.post('/api/users/heartbeat', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const displayName = req.body?.displayName ? String(req.body.displayName) : undefined;
    const record = ensureManagedUser(email, displayName, {
      uid: req.body?.uid ? String(req.body.uid) : undefined,
      photoUrl: req.body?.photoUrl ? String(req.body.photoUrl) : undefined,
      provider: normalizeServerProvider(req.body?.provider),
      platform: normalizeServerPlatform(req.body?.platform),
    });
    if (!record) {
      res.status(400).json({ error: 'Valid email required' });
      return;
    }
    persistAdminStore();

    // Best-effort peer mirror between shared (ais-pre) and dev preview (ais-dev) Cloud Run instances
    const isPeerSync = String(req.headers['x-soraka-peer-sync'] || '') === '1';
    const currentHost = String(req.headers.host || '').toLowerCase();
    if (!isPeerSync && currentHost && !currentHost.startsWith('127.0.0.1') && !currentHost.startsWith('localhost')) {
      const peerPayload = JSON.stringify({
        uid: record.uid,
        email: record.email,
        displayName: record.displayName,
        photoUrl: record.photoUrl,
        provider: record.provider,
        platform: record.platform,
      });
      for (const peerBase of SORAKA_PEER_URLS) {
        if (peerBase.toLowerCase().includes(currentHost)) continue;
        void fetch(`${peerBase}/api/users/heartbeat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Soraka-Peer-Sync': '1',
          },
          body: peerPayload,
          signal: AbortSignal.timeout(5000),
        }).catch(() => {});
      }
    }

    const latestPending = adminStore.payments.find(
      (p) => p.email === email && p.status === 'pending'
    ) || null;
    res.json({ user: record, pendingPayment: latestPending });
  });

  app.get('/api/user/status', (req, res) => {
    const email = String(req.query.email || '').trim().toLowerCase();
    const displayName = req.query.displayName ? String(req.query.displayName) : undefined;
    const record = ensureManagedUser(email, displayName, {
      uid: req.query.uid ? String(req.query.uid) : undefined,
      provider: normalizeServerProvider(req.query.provider),
      platform: normalizeServerPlatform(req.query.platform),
    });
    if (!record) {
      res.json({
        status: 'active',
        tier: 'free',
        role: 'member',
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
      role: isServerSuperAdmin(email) ? 'super_admin' : normalizeUserRole(record.role),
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

    const isMediaContentKey = itemKey.startsWith('ep:') || itemKey.startsWith('ch:');
    const existing = adminStore.customizations[userKey] || {
      ...DEFAULT_USER_CUSTOMIZATION_STATE,
    };
    const nextCustomization = isMediaContentKey
      ? existing
      : grantAdRewardUnlock(existing, itemKey);
    if (!isMediaContentKey) {
      adminStore.customizations[userKey] = nextCustomization;
    }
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
    const hasStoredCustomization = Boolean(adminStore.customizations[userKey]);
    const stored = adminStore.customizations[userKey] || {
      ...DEFAULT_USER_CUSTOMIZATION_STATE,
    };
    res.json({ customization: stored, hasStoredCustomization });
  });

  app.put('/api/customization', async (req, res) => {
    const body = req.body || {};
    const rawKey = String(body.userKey || body.email || 'guest').trim().toLowerCase().slice(0, 120);
    const userKey = rawKey || 'guest';
    const verifiedAdmin = await verifySuperAdminRequest(req.headers.authorization);
    const isAdmin = Boolean(verifiedAdmin && verifiedAdmin.email === userKey);
    const managedUser = adminStore.users[userKey];
    const isPaidAdFree = Boolean(
      managedUser && (managedUser.tier === 'vip' || managedUser.tier === 'ultimate')
    );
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

    // Guard locked template/decoration/effect selection for Free users who bypassed UI without watching ad
    const tplKey = `tpl:${safeMerged.siteTheme.templateId}`;
    if (
      safeMerged.siteTheme.templateId !== 'custom' &&
      !isCustomizationItemUnlocked(safeMerged, tplKey, isAdmin, isPaidAdFree)
    ) {
      safeMerged.siteTheme.templateId = prev.siteTheme.templateId;
    }
    const decKey = `dec:${safeMerged.discordProfile.avatarDecoration}`;
    if (!isCustomizationItemUnlocked(safeMerged, decKey, isAdmin, isPaidAdFree)) {
      safeMerged.discordProfile.avatarDecoration = prev.discordProfile.avatarDecoration;
    }
    const fxKey = `fx:${safeMerged.discordProfile.profileEffect}`;
    if (!isCustomizationItemUnlocked(safeMerged, fxKey, isAdmin, isPaidAdFree)) {
      safeMerged.discordProfile.profileEffect = prev.discordProfile.profileEffect;
    }
    safeMerged.discordProfile.badges = safeMerged.discordProfile.badges.filter((b) =>
      isCustomizationItemUnlocked(safeMerged, `badge:${b}`, isAdmin, isPaidAdFree)
    );
    if (safeMerged.discordProfile.badges.length === 0) {
      safeMerged.discordProfile.badges = ['early-supporter'];
    }

    adminStore.customizations[userKey] = safeMerged;
    persistAdminStore();
    res.json({ ok: true, customization: safeMerged });
  });

  const verifyConsoleAccessRequest = async (
    authorizationHeader?: string | string[] | null
  ): Promise<{ email: string; role: UserRole } | null> => {
    const superAdmin = await verifySuperAdminRequest(authorizationHeader);
    if (superAdmin) {
      return { email: superAdmin.email.toLowerCase(), role: 'super_admin' };
    }
    const token = extractBearerToken(authorizationHeader);
    if (!token) return null;

    // Promoted staff/moderator/admin users authenticated via Firebase Auth ID token
    const verifiedFirebase = await verifyFirebaseIdToken(token);
    if (verifiedFirebase?.email && verifiedFirebase.emailVerified) {
      const email = verifiedFirebase.email.toLowerCase();
      const record = adminStore.users[email];
      if (!record || record.status === 'banned' || record.status === 'blocked') return null;
      const role = normalizeUserRole(record.role);
      if (hasConsoleAccess(role)) {
        return { email, role };
      }
    }
    return null;
  };

  app.post('/api/admin/ad-config', async (req, res) => {
    const caller = await verifyConsoleAccessRequest(req.headers.authorization);
    if (!caller || !canManageAds(caller.role)) {
      res.status(403).json({ error: 'Forbidden: Super Admin access required' });
      return;
    }
    adminStore.adConfig = sanitizeAdNetworkConfig(req.body?.adConfig || req.body);
    persistAdminStore();
    res.json({ ok: true, adConfig: adminStore.adConfig, adStats: adminStore.adStats });
  });

  app.get('/api/admin/state', async (req, res) => {
    const caller = await verifyConsoleAccessRequest(req.headers.authorization);
    if (!caller) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const now = Date.now();
    const users = Object.values(adminStore.users).map((u) => {
      const isSuper = isServerSuperAdmin(u.email);
      const isOnline = now - u.lastSeenMs < 5 * 60 * 1000;
      return {
        ...u,
        role: isSuper ? ('super_admin' as UserRole) : normalizeUserRole(u.role),
        isOnline,
      };
    }).sort((a, b) => b.lastSeenMs - a.lastSeenMs);

    const onlineCount = users.filter((u) => u.isOnline).length;
    res.json({
      callerRole: caller.role,
      users,
      onlineCount,
      totalUsers: users.length,
      serverTimeMs: now,
      payments: adminStore.payments,
      activeParties: watchPartyRooms.size,
      activeCastSessions: castSessions.size + castService.getActiveSessionCount(),
      adConfig: adminStore.adConfig,
      adStats: adminStore.adStats,
    });
  });

  app.post('/api/admin/user-moderation', async (req, res) => {
    const caller = await verifyConsoleAccessRequest(req.headers.authorization);
    if (!caller || caller.role === 'staff') {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const targetEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!targetEmail || !targetEmail.includes('@')) {
      res.status(400).json({ error: 'Valid target email required' });
      return;
    }
    if (isServerSuperAdmin(targetEmail)) {
      res.status(403).json({ error: 'Protected Super Admin account cannot be modified' });
      return;
    }
    const userRecord = ensureManagedUser(targetEmail, req.body?.displayName);
    if (!userRecord) {
      res.status(400).json({ error: 'Unable to update user' });
      return;
    }
    const currentTargetRole = normalizeUserRole(userRecord.role);

    const nextStatus = req.body?.status;
    if (
      nextStatus === 'active' ||
      nextStatus === 'whitelisted' ||
      nextStatus === 'blocked' ||
      nextStatus === 'banned'
    ) {
      if (!canChangeUserStatus(caller.role, currentTargetRole)) {
        res.status(403).json({ error: 'Insufficient role permissions to change account status' });
        return;
      }
      if (caller.role === 'moderator' && nextStatus === 'whitelisted') {
        res.status(403).json({ error: 'Moderators cannot whitelist accounts' });
        return;
      }
      userRecord.status = nextStatus;
    }

    const nextTier = req.body?.tier;
    if (nextTier === 'free' || nextTier === 'vip' || nextTier === 'ultimate') {
      if (!canChangeUserTier(caller.role, currentTargetRole)) {
        res.status(403).json({ error: 'Insufficient role permissions to change subscription tier' });
        return;
      }
      userRecord.tier = nextTier;
    }

    const nextRole = req.body?.role;
    if (
      nextRole === 'admin' ||
      nextRole === 'moderator' ||
      nextRole === 'staff' ||
      nextRole === 'member'
    ) {
      if (!canAssignRole(caller.role, currentTargetRole, nextRole)) {
        res.status(403).json({ error: 'Insufficient role permissions to assign this role' });
        return;
      }
      userRecord.role = nextRole;
    }

    if (typeof req.body?.note === 'string') {
      if (canChangeUserStatus(caller.role, currentTargetRole)) {
        userRecord.note = req.body.note.slice(0, 140);
      }
    }
    persistAdminStore();
    res.json({ ok: true, user: { ...userRecord, isOnline: Date.now() - userRecord.lastSeenMs < 5 * 60 * 1000 } });
  });

  app.post('/api/admin/payment-review', async (req, res) => {
    const caller = await verifyConsoleAccessRequest(req.headers.authorization);
    if (!caller || !canReviewPayments(caller.role)) {
      res.status(403).json({ error: 'Forbidden: Admin or Super Admin access required' });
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

  // Unrestricted Admin Catalog Search (metadata only — no explicit piracy video scraping)
  app.get('/api/admin/catalog/search', async (req, res) => {
    const caller = await verifyConsoleAccessRequest(req.headers.authorization);
    if (!caller) {
      res.status(403).json({ error: 'Forbidden: Admin console access required' });
      return;
    }
    const q = String(req.query.q || '').trim();
    const kind = String(req.query.kind || 'all').toLowerCase();
    const includeAdult = req.query.includeAdult !== '0' && req.query.includeAdult !== 'false';
    if (!q) {
      res.json({ q: '', items: [], overrides: adminStore.catalogOverrides });
      return;
    }

    try {
      const wantAnime = kind === 'all' || kind === 'anime';
      const wantManga = kind === 'all' || kind === 'manga';
      const [aniAll, shikiAnimes, shikiMangas, kitsuAnime, kitsuManga, mdItems] = await Promise.all([
        withSearchTimeBudget(queryAniList(q, kind === 'anime', includeAdult), 5000, []),
        wantAnime ? withSearchTimeBudget(queryShikimori(q, 'animes', includeAdult), 5000, []) : Promise.resolve([]),
        wantManga ? withSearchTimeBudget(queryShikimori(q, 'mangas', includeAdult), 5000, []) : Promise.resolve([]),
        wantAnime ? withSearchTimeBudget(queryKitsu(q, 'anime', includeAdult), 5000, []) : Promise.resolve([]),
        wantManga ? withSearchTimeBudget(queryKitsu(q, 'manga', includeAdult), 5000, []) : Promise.resolve([]),
        wantManga ? withSearchTimeBudget(queryMangaDex(q, includeAdult), 5000, []) : Promise.resolve([]),
      ]);

      const manualMatches = Object.values(adminStore.catalogOverrides)
        .filter((ov) => ov.isManual && ov.title.toLowerCase().includes(q.toLowerCase()))
        .map(buildMediaItemFromOverride);

      const combined = [...manualMatches, ...aniAll, ...shikiAnimes, ...shikiMangas, ...kitsuAnime, ...kitsuManga, ...mdItems];
      const seen = new Set<string>();
      const out: MediaItem[] = [];
      for (const item of combined) {
        if (kind === 'anime' && !['Anime', 'Donghua', 'Movie'].includes(item.mediaType)) continue;
        if (kind === 'manga' && !['Manga', 'Manhwa', 'Manhua', 'Comic'].includes(item.mediaType)) continue;
        const key = `${item.mediaType}:${String(item.title || '').trim().toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(item);
      }

      const ql = q.toLowerCase();
      out.sort((a, b) => {
        const aExact = a.title.toLowerCase().startsWith(ql) ? 1 : 0;
        const bExact = b.title.toLowerCase().startsWith(ql) ? 1 : 0;
        if (bExact !== aExact) return bExact - aExact;
        return (b.popularity || 0) - (a.popularity || 0);
      });

      res.json({
        q,
        includeAdult,
        items: out.slice(0, 60),
        overrides: adminStore.catalogOverrides,
      });
    } catch {
      res.status(502).json({ error: 'Upstream catalog search temporarily unavailable' });
    }
  });

  // Real-time Server-Sent Events (SSE) broadcast channel for instant live catalog sync
  let catalogLiveVersion = 1;
  const catalogLiveClients = new Set<express.Response>();

  const broadcastCatalogEvent = (event: Omit<CatalogRealtimeEvent, 'version' | 'timestamp'>) => {
    catalogLiveVersion += 1;
    const payload: CatalogRealtimeEvent = {
      ...event,
      version: catalogLiveVersion,
      timestamp: Date.now(),
    };
    const encoded = `event: catalog\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of catalogLiveClients) {
      try {
        client.write(encoded);
      } catch {
        catalogLiveClients.delete(client);
      }
    }
  };

  app.get('/api/catalog/overrides/public', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      version: catalogLiveVersion,
      overrides: toPublicOverridesMap(adminStore.catalogOverrides),
    });
  });

  app.get('/api/catalog/live', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    catalogLiveClients.add(res);

    const initEvent: CatalogRealtimeEvent = {
      type: 'catalog:init',
      version: catalogLiveVersion,
      timestamp: Date.now(),
      overrides: toPublicOverridesMap(adminStore.catalogOverrides),
    };
    try {
      res.write(`event: catalog\ndata: ${JSON.stringify(initEvent)}\n\n`);
    } catch {
      catalogLiveClients.delete(res);
      return;
    }

    const heartbeat = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(heartbeat);
        catalogLiveClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      catalogLiveClients.delete(res);
    });
  });

  app.get('/api/admin/catalog/overrides', async (req, res) => {
    const caller = await verifyConsoleAccessRequest(req.headers.authorization);
    if (!caller) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const list = Object.values(adminStore.catalogOverrides).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    res.json({ overrides: adminStore.catalogOverrides, list, version: catalogLiveVersion, liveClients: catalogLiveClients.size });
  });

  app.put('/api/admin/catalog/override', async (req, res) => {
    const caller = await verifyConsoleAccessRequest(req.headers.authorization);
    if (!caller || caller.role === 'staff') {
      res.status(403).json({ error: 'Forbidden: Moderator or Admin access required' });
      return;
    }
    const clean = sanitizeAdminCatalogOverride(req.body?.override || req.body, caller.email);
    if (!clean) {
      res.status(400).json({ error: 'Invalid catalog override payload (title required)' });
      return;
    }
    adminStore.catalogOverrides[clean.mediaId] = clean;
    persistAdminStore();
    homeFeedCache = null;
    matureHubCache.clear();
    broadcastCatalogEvent({
      type: 'catalog:override_updated',
      override: toPublicCatalogOverride(clean),
    });
    res.json({
      ok: true,
      override: clean,
      overrides: adminStore.catalogOverrides,
      version: catalogLiveVersion,
      liveClients: catalogLiveClients.size,
    });
  });

  app.delete('/api/admin/catalog/override/:mediaId', async (req, res) => {
    const caller = await verifyConsoleAccessRequest(req.headers.authorization);
    if (!caller || caller.role === 'staff') {
      res.status(403).json({ error: 'Forbidden: Moderator or Admin access required' });
      return;
    }
    const mediaId = String(req.params.mediaId || '').trim();
    if (!mediaId || !adminStore.catalogOverrides[mediaId]) {
      res.status(404).json({ error: 'Override not found' });
      return;
    }
    delete adminStore.catalogOverrides[mediaId];
    persistAdminStore();
    homeFeedCache = null;
    matureHubCache.clear();
    broadcastCatalogEvent({
      type: 'catalog:override_removed',
      mediaId,
    });
    res.json({
      ok: true,
      removedId: mediaId,
      overrides: adminStore.catalogOverrides,
      version: catalogLiveVersion,
      liveClients: catalogLiveClients.size,
    });
  });

  // Live Smart Notification Feed (polled by Web App & Android APK WorkManager when closed)
  app.get('/api/notifications/feed', (req, res) => {
    const lang = String(req.query.lang || 'all').trim().toLowerCase();
    const list = adminStore.broadcastNotifications
      .filter((n) => lang === 'all' || n.targetLang === 'all' || n.targetLang === lang)
      .slice(0, 20);
    res.setHeader('Cache-Control', 'no-cache');
    res.json({
      ok: true,
      updatedAtMs: Date.now(),
      broadcasts: list,
      liveSuggestions: list.length === 0 ? [] : undefined,
    });
  });

  app.post('/api/admin/notifications/broadcast', async (req, res) => {
    const caller = await verifyConsoleAccessRequest(req.headers.authorization);
    if (!caller || caller.role === 'staff') {
      res.status(403).json({ error: 'Forbidden: Moderator or Admin access required' });
      return;
    }
    const raw = req.body || {};
    const title = String(raw.title || '').trim().slice(0, 90);
    const body = String(raw.body || '').trim().slice(0, 220);
    if (!title || !body) {
      res.status(400).json({ error: 'Notification title and message body are required' });
      return;
    }
    const allowedCats = new Set(['broadcast', 'live_release', 'continue_watching', 'trending_pick']);
    const category = allowedCats.has(String(raw.category))
      ? (String(raw.category) as 'broadcast' | 'live_release' | 'continue_watching' | 'trending_pick')
      : 'broadcast';
    const targetLang: 'all' | 'en' | 'bn' =
      raw.targetLang === 'en' || raw.targetLang === 'bn' ? raw.targetLang : 'all';
    const rawDeep = String(raw.deepLink || '').trim();
    const mediaId = String(raw.mediaId || '').trim().slice(0, 120) || undefined;
    const episodeNumber = Number.isFinite(Number(raw.episodeNumber)) && Number(raw.episodeNumber) > 0
      ? Math.floor(Number(raw.episodeNumber))
      : undefined;
    const chapterNumber = Number.isFinite(Number(raw.chapterNumber)) && Number(raw.chapterNumber) > 0
      ? Math.floor(Number(raw.chapterNumber))
      : undefined;
    const safeDeepLink =
      rawDeep.startsWith('/') && !rawDeep.startsWith('//')
        ? rawDeep.slice(0, 240)
        : mediaId
          ? `/?media=${encodeURIComponent(mediaId)}${episodeNumber ? `&ep=${episodeNumber}` : ''}${chapterNumber ? `&ch=${chapterNumber}` : ''}`
          : '/';
    const rawImg = String(raw.imageUrl || '').trim();
    const imageUrl = /^https:\/\//i.test(rawImg) ? rawImg.slice(0, 500) : undefined;

    const record = {
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title,
      body,
      category,
      mediaId,
      mediaTitle: String(raw.mediaTitle || '').trim().slice(0, 120) || undefined,
      episodeNumber,
      chapterNumber,
      deepLink: safeDeepLink,
      imageUrl,
      targetLang,
      createdAtMs: Date.now(),
      createdBy: caller.email,
    };
    adminStore.broadcastNotifications = [record, ...adminStore.broadcastNotifications].slice(0, 40);
    persistAdminStore();
    res.json({ ok: true, notification: record, broadcasts: adminStore.broadcastNotifications });
  });

  app.delete('/api/admin/notifications/:id', async (req, res) => {
    const caller = await verifyConsoleAccessRequest(req.headers.authorization);
    if (!caller || caller.role === 'staff') {
      res.status(403).json({ error: 'Forbidden: Moderator or Admin access required' });
      return;
    }
    const id = String(req.params.id || '').trim();
    const before = adminStore.broadcastNotifications.length;
    adminStore.broadcastNotifications = adminStore.broadcastNotifications.filter((n) => n.id !== id);
    if (adminStore.broadcastNotifications.length === before) {
      res.status(404).json({ error: 'Broadcast notification not found' });
      return;
    }
    persistAdminStore();
    res.json({ ok: true, removedId: id, broadcasts: adminStore.broadcastNotifications });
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
      const externalApkUrl = String(process.env.SORAKA_APK_DOWNLOAD_URL || '').trim();
      const hasExternalApk = /^https:\/\//i.test(externalApkUrl);
      const apkPath = path.join(apkDir, 'soraka.tv.apk');
      const apkReady = hasExternalApk || fs.existsSync(apkPath);
      const apkSizeBytes = !hasExternalApk && fs.existsSync(apkPath) ? fs.statSync(apkPath).size : 0;
      const webappIndexPath = path.join(apkDir, 'app', 'src', 'main', 'assets', 'webapp', 'index.html');
      const webappBundledAtMs = fs.existsSync(webappIndexPath) ? fs.statSync(webappIndexPath).mtimeMs : 0;
      const prebuiltApkAtMs = fs.existsSync(apkPath) ? fs.statSync(apkPath).mtimeMs : 0;
      res.json({
        available: true,
        apkReady,
        apkSizeBytes,
        apkDownloadUrl: hasExternalApk ? externalApkUrl : '/api/download-apk',
        externalApkConfigured: hasExternalApk,
        projectZipUrl: '/api/download-apk-project',
        webappBundledAtMs,
        prebuiltApkAtMs,
        config,
      });
    } catch {
      res.status(500).json({ error: 'Failed to inspect APK project metadata' });
    }
  });

  app.get('/api/download-apk', (_req, res) => {
    try {
      const externalApkUrl = String(process.env.SORAKA_APK_DOWNLOAD_URL || '').trim();
      if (/^https:\/\//i.test(externalApkUrl)) {
        res.redirect(302, externalApkUrl);
        return;
      }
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

  // Online Multi-Source Human-Made Subtitles (Search, Fetch & Timestamp-Preserving Translation)
  app.get('/api/subtitles/search', async (req, res) => {
    try {
      const title = String(req.query.title || '').trim();
      const query = String(req.query.q || '').trim();
      const aliasesRaw = String(req.query.aliases || '').trim();
      const aliases = aliasesRaw
        ? aliasesRaw
            .split('|')
            .map((a) => a.trim())
            .filter(Boolean)
            .slice(0, 5)
        : [];
      const seasonRaw = Number(req.query.season);
      const episodeRaw = Number(req.query.episode);
      const mediaType = String(req.query.mediaType || 'Anime').trim();
      const imdbId = String(req.query.imdbId || '').trim();

      if (!title && !query && !imdbId) {
        res.json({
          tracks: [],
          availableLanguages: [],
          imdbId: null,
          resolvedTitle: '',
          season: 1,
          episode: 1,
          sourcesQueried: [],
        });
        return;
      }

      const result = await searchOnlineSubtitles({
        title,
        query: query || undefined,
        aliases,
        season: Number.isFinite(seasonRaw) && seasonRaw >= 1 ? seasonRaw : undefined,
        episode: Number.isFinite(episodeRaw) && episodeRaw >= 1 ? episodeRaw : 1,
        mediaType,
        imdbId: imdbId || undefined,
      });
      res.json(result);
    } catch (err) {
      console.error('Online subtitle search failed:', err);
      res.status(500).json({ error: 'Failed to search online subtitles' });
    }
  });

  app.get('/api/subtitles/fetch', async (req, res) => {
    const soft = String(req.query.soft || '') === '1';
    try {
      const url = String(req.query.url || '').trim();
      if (!url) {
        if (soft) {
          res.json({ ok: false, cues: [], error: 'Missing subtitle url' });
          return;
        }
        res.status(400).json({ error: 'Missing subtitle url' });
        return;
      }
      const parsed = await fetchAndParseOnlineSubtitle(url);
      res.json({
        ok: true,
        cues: parsed.cues,
        cueCount: parsed.cues.length,
        format: parsed.format,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load subtitle track';
      if (soft) {
        res.json({ ok: false, cues: [], error: msg });
        return;
      }
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/subtitles/translate', async (req, res) => {
    try {
      const cues = Array.isArray(req.body?.cues) ? req.body.cues : [];
      const targetLang = String(req.body?.targetLang || 'bn').trim().toLowerCase();
      const sourceLang = String(req.body?.sourceLang || 'auto').trim().toLowerCase();
      if (cues.length === 0) {
        res.status(400).json({ error: 'No subtitle cues provided to translate' });
        return;
      }
      const translated = await translateSubtitleCues(cues, targetLang, sourceLang);
      res.json({
        cues: translated,
        targetLang,
        translatedCount: translated.length,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to translate subtitles';
      res.status(400).json({ error: msg });
    }
  });

  // Multi-Language Synced Audio Track TTS Proxy (Bangla, Hindi, English, Japanese & 100+ languages)
  app.get('/api/audio/tts', async (req, res) => {
    try {
      const text = String(req.query.text || '').trim();
      const lang = String(req.query.lang || 'en').trim().toLowerCase();
      if (!text) {
        res.status(400).json({ error: 'Missing speech text' });
        return;
      }
      const audioBuf = await synthesizeTtsAudioClip(text, lang);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'public, max-age=1800');
      res.setHeader('Content-Length', String(audioBuf.byteLength));
      res.send(audioBuf);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'TTS synthesis unavailable';
      res.status(502).json({ error: msg });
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
