import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLUEPRINT_LIMITS,
  coerceMediaType,
  isValidEntityId,
  normalizeMediaId,
  validateReviewInput,
} from './validation';
import {
  calculateReadingProgressPercent,
  calculateVideoProgressPercent,
  formatDuration,
  formatProgressLabel,
  isReadableMediaType,
} from './progress';
import { filterAndRankMedia } from './search';
import { computePersonalizedRecommendations } from './recommendations';
import {
  getLanguageBcp47,
  getSceneAudioProfile,
  selectPreferredVoice,
} from './audioEngine';
import {
  buildEpisodeSubtitleLines,
  buildFullEpisodeSequence,
  buildYoutubeEmbedUrl,
  findMirrorForAudioLanguage,
  findMirrorForResolution,
  getAnimeSagaGroups,
  resolveMediaEpisodes,
  shouldShowSkipIntro,
  shouldShowSkipOutro,
} from './episodeHelpers';
import {
  appendPartyMessage,
  buildWatchPartyFallbackMediaItem,
  buildWatchPartyShareUrl,
  computeSyncedPlaybackTime,
  formatPartyCodeDisplay,
  generatePartyCode,
  normalizePartyCode,
  shouldApplyRemoteSeek,
} from './watchParty';
import {
  buildDefaultFamilyProfiles,
  createFamilyProfileEntry,
  hashProfilePin,
  isItemAllowedForProfile,
  verifyProfilePin,
} from './familyProfiles';
import {
  buildWebVttFromLines,
  extractHlsMediaAssets,
  extractHlsVariantUrl,
  formatBytesLabel,
  formatVttTimestamp,
  isHlsPlaylistUrl,
  makeOfflineEpisodeKey,
  resolveRelativeMediaUrl,
} from './offlineVault';
import {
  canReadChapterOffline,
  hasOfflineChaptersAccess,
  isChapterSavedOffline,
  listOfflineChapters,
  removeOfflineChapter,
  saveChapterOffline,
} from './offlineChapters';
import {
  buildZipArchive,
  collectDirectoryZipEntries,
  computeCrc32,
} from './zipArchive';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildProgressiveTitleQueries,
  cleanEpisodeTitleForArtworkLookup,
  cleanSankaTitle,
  classifyStreamUrl,
  deriveSamehadakuSeriesSlug,
  detectBlockedEmbedHtml,
  extractDirectVideoUrlFromHtml,
  filterSamehadakuSearchEntries,
  getProviderFromId,
  isBlockedSourceImageUrl,
  isFrameBlockedStreamUrl,
  isSafeEmbedUrl,
  mapAnimeStreamDetail,
  mapDonghuaDetail,
  mapSamehadakuAnimeDetail,
  mapSankaAnimeCard,
  mapSankaAnimeDetail,
  mergeAniListEnrichment,
  parseAnimeIndoDetailHtml,
  parseAnimeIndoEpisodeServersHtml,
  parseAnimeIndoSearchHtml,
  parseScore,
  pickBestArtworkCandidate,
  pickPreferredSankaServers,
  scoreTitleMatch,
  translateReleaseDay,
} from './sankaMapper';
import {
  buildProxyImageUrl,
  cleanKomikuThumbnail,
  extractKomikuSlug,
  filterPlayableMangaDexChapters,
  inferComicTypeAndOrigin,
  isAllowedProxyTarget,
  mapKomikuPustakaItem,
  mapKomikuTerbaruItem,
  mapKomikuTrendingItem,
  sanitizeKomikuChapterImages,
} from './mangaMapper';
import { computeDropdownPlacement } from './dropdownPosition';
import { formatAiringCountdown, groupScheduleByDay } from './scheduleHelpers';
import { buildReleaseNotifications } from './notifications';
import {
  createCustomCollection,
  formatCollectionShareText,
  makeOfflineChapterKey,
  removeCollectionById,
  toggleItemInCollection,
} from './collections';
import { formatAuthGateReason, shouldShowAuthGate } from './authGuard';
import {
  CUSTOMIZATION_TEMPLATES,
  DEFAULT_USER_CUSTOMIZATION_STATE,
} from '../data/customizationTemplates';
import {
  applyTemplateToCustomizationState,
  computeAdRevenueEstimateUsd,
  grantAdRewardUnlock,
  isCustomizationItemUnlocked,
  resolveEffectiveThemeCssVars,
  sanitizeAdNetworkConfig,
  sanitizeCustomizationState,
} from './customization';
import {
  isChapterAllowed,
  isEpisodeAllowed,
  isOfflineAllowed,
  isResolutionAllowed,
  SUBSCRIPTION_PLANS,
} from '../data/subscriptions';
import {
  buildCastShareUrl,
  buildTvWaitUrl,
  formatCastCodeDisplay,
  generateCastCode,
  normalizeCastCode,
} from './castSession';
import type { LibraryEntry, MediaItem, ProgressEntry } from '../types/media';

const SAMPLE_CATALOG: MediaItem[] = [
  {
    id: 'eclipse-chronicle',
    title: 'Eclipse Chronicle',
    nativeTitle: '蝕のクロニクル',
    aliases: ['Shoku no Chronicle'],
    mediaType: 'Anime',
    origin: 'Japanese',
    year: 2026,
    status: 'Ongoing',
    studioOrAuthor: 'Studio Kagerou',
    rating: 9.2,
    ratingCount: 1420,
    popularity: 980,
    genres: ['Dark Fantasy', 'Action', 'Supernatural'],
    synopsis: 'A masked swordsman defends Kyoto from astral fractures.',
    coverUrl: '/cover1.jpg',
    bannerUrl: '/banner1.jpg',
    audioLanguages: ['Japanese', 'English', 'Bangla'],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: ['Auto', '2160p', '1080p', '720p', '480p'],
    episodeCount: 24,
    chapterCount: 0,
    sourceLabel: 'soraka.tv Original',
  },
  {
    id: 'jade-immortal',
    title: 'Jade Immortal Ascent',
    nativeTitle: '苍穹玉仙',
    aliases: ['Cangqiong Yuxian'],
    mediaType: 'Donghua',
    origin: 'Chinese',
    year: 2025,
    status: 'Ongoing',
    studioOrAuthor: 'Cloud Peak Pictures',
    rating: 8.9,
    ratingCount: 890,
    popularity: 850,
    genres: ['Martial Arts', 'Fantasy', 'Adventure'],
    synopsis: 'Cultivators ascend misty jade peaks.',
    coverUrl: '/cover2.jpg',
    bannerUrl: '/banner2.jpg',
    audioLanguages: ['Mandarin', 'English'],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: ['Auto', '1080p', '720p'],
    episodeCount: 36,
    chapterCount: 0,
    sourceLabel: 'Global Donghua',
  },
  {
    id: 'abyss-ascension',
    title: 'Abyss Ascension',
    nativeTitle: '심연의 각성',
    aliases: ['Solo Rift Hunter'],
    mediaType: 'Manhwa',
    origin: 'Korean',
    year: 2024,
    status: 'Ongoing',
    studioOrAuthor: 'Han Seo-jun',
    rating: 9.4,
    ratingCount: 2100,
    popularity: 995,
    genres: ['Dark Fantasy', 'Action', 'Dungeon'],
    synopsis: 'A low-rank hunter unlocks a forbidden monolith.',
    coverUrl: '/cover3.jpg',
    bannerUrl: '/banner3.jpg',
    audioLanguages: [],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: [],
    episodeCount: 0,
    chapterCount: 148,
    sourceLabel: 'Global Webtoon',
  },
  {
    id: 'ink-shibuya',
    title: 'Ink of Shibuya',
    nativeTitle: '渋谷の墨',
    mediaType: 'Manga',
    origin: 'Japanese',
    year: 2023,
    status: 'Completed',
    studioOrAuthor: 'Ren Takahashi',
    rating: 8.8,
    ratingCount: 640,
    popularity: 740,
    genres: ['Mystery', 'Seinen', 'Thriller'],
    synopsis: 'A nocturnal detective follows rain-soaked clues.',
    coverUrl: '/cover4.jpg',
    bannerUrl: '/banner4.jpg',
    audioLanguages: [],
    subtitleLanguages: ['English'],
    resolutions: [],
    episodeCount: 0,
    chapterCount: 72,
    sourceLabel: 'Global Manga',
  },
];

test('normalizeMediaId and isValidEntityId conform to Firestore rules regex', () => {
  const normalized = normalizeMediaId('anilist/One Piece: #21!!');
  assert.equal(isValidEntityId(normalized), true);
  assert.equal(normalized, 'anilist-One-Piece-21');
  assert.equal(isValidEntityId('invalid/id'), false);
  assert.equal(isValidEntityId('a'.repeat(BLUEPRINT_LIMITS.ID_MAX + 1)), false);
});

test('validateReviewInput enforces comment length and rating bounds', () => {
  assert.equal(validateReviewInput(9, '', false).valid, false);
  assert.equal(validateReviewInput(11, 'Great show', false).valid, false);
  assert.equal(
    validateReviewInput(8, 'x'.repeat(BLUEPRINT_LIMITS.COMMENT_MAX + 1), false).valid,
    false
  );
  const ok = validateReviewInput(9.4, '  Incredible animation and sound design!  ', true);
  assert.equal(ok.valid, true);
  assert.equal(ok.sanitized?.rating, 9);
  assert.equal(ok.sanitized?.comment, 'Incredible animation and sound design!');
  assert.equal(ok.sanitized?.spoiler, true);
});

test('Normal mode filters to video catalog while Universal mode unlocks Manga/Manhwa/Chinese/Korean/English', () => {
  const normalAll = filterAndRankMedia(SAMPLE_CATALOG, {
    query: '',
    mode: 'normal',
    mediaType: 'All',
    origin: 'All',
    genre: 'All',
    language: 'All',
  });
  assert.equal(normalAll.length, 2);
  assert.ok(normalAll.every((m) => m.mediaType === 'Anime' || m.mediaType === 'Donghua'));

  const universalAll = filterAndRankMedia(SAMPLE_CATALOG, {
    query: '',
    mode: 'universal',
    mediaType: 'All',
    origin: 'All',
    genre: 'All',
    language: 'All',
  });
  assert.equal(universalAll.length, 4);

  const universalBangla = filterAndRankMedia(SAMPLE_CATALOG, {
    query: 'Solo',
    mode: 'universal',
    mediaType: 'All',
    origin: 'All',
    genre: 'All',
    language: 'Bangla',
  });
  assert.equal(universalBangla.length, 1);
  assert.equal(universalBangla[0].id, 'abyss-ascension');
});

test('progress calculations and labels compute accurately for video and manga', () => {
  assert.equal(calculateVideoProgressPercent(1, 12, 720, 1440), 4);
  assert.equal(calculateVideoProgressPercent(12, 12, 1440, 1440), 100);
  assert.equal(calculateReadingProgressPercent(50, 100, 10, 20), 50);
  assert.equal(formatDuration(125), '02:05');
  assert.equal(formatDuration(3665), '1:01:05');

  const mangaProgress: ProgressEntry = {
    userId: 'u1',
    mediaId: 'abyss-ascension',
    title: 'Abyss Ascension',
    mediaType: 'Manhwa',
    origin: 'Korean',
    coverUrl: '',
    genres: ['Action'],
    episodeNumber: 0,
    totalEpisodes: 0,
    timestampSeconds: 0,
    durationSeconds: 0,
    chapterNumber: 12,
    pageNumber: 7,
    totalPages: 18,
    percentComplete: 15,
    bookmarkNote: 'Monolith battle',
    updatedAtMs: 1000,
  };
  assert.equal(formatProgressLabel(mangaProgress), 'Ch. 12 · Page 7/18');
});

test('computePersonalizedRecommendations prioritizes genre and origin affinity from user history', () => {
  const history: ProgressEntry[] = [
    {
      userId: 'u1',
      mediaId: 'eclipse-chronicle',
      title: 'Eclipse Chronicle',
      mediaType: 'Anime',
      origin: 'Japanese',
      coverUrl: '',
      genres: ['Dark Fantasy', 'Action'],
      episodeNumber: 5,
      totalEpisodes: 24,
      timestampSeconds: 600,
      durationSeconds: 1440,
      chapterNumber: 0,
      pageNumber: 0,
      totalPages: 0,
      percentComplete: 20,
      bookmarkNote: '',
      updatedAtMs: 1000,
    },
  ];
  const library: LibraryEntry[] = [];

  const recs = computePersonalizedRecommendations(SAMPLE_CATALOG, history, library, [], 3);
  assert.equal(recs.length, 3);
  // Abyss Ascension shares Dark Fantasy & Action with Eclipse Chronicle, so it must rank #1
  assert.equal(recs[0].item.id, 'abyss-ascension');
  assert.ok(recs[0].reason.includes('Eclipse Chronicle'));
});

test('audioEngine maps dub languages, scene profiles, and voice fallback accurately', () => {
  assert.equal(getLanguageBcp47('Bangla'), 'bn-BD');
  assert.equal(getLanguageBcp47('Japanese'), 'ja-JP');
  assert.equal(getLanguageBcp47('Mandarin'), 'zh-CN');

  const eclipse = getSceneAudioProfile('eclipse-moon');
  const jade = getSceneAudioProfile('jade-peaks');
  assert.notEqual(eclipse.rootHz, jade.rootHz);
  assert.ok(eclipse.chordMultipliers.length >= 3);

  const voices = [
    { lang: 'en-US', name: 'English US', default: true },
    { lang: 'bn-IN', name: 'Bangla IN' },
    { lang: 'ja-JP', name: 'Japanese JP' },
  ];
  assert.equal(selectPreferredVoice(voices, 'Bangla')?.name, 'Bangla IN');
  assert.equal(selectPreferredVoice(voices, 'Japanese')?.name, 'Japanese JP');
  assert.equal(selectPreferredVoice(voices, 'Spanish')?.name, 'English US');
});

test('episodeHelpers sanitizes YouTube URLs and generates title-specific subtitles', () => {
  assert.equal(
    buildYoutubeEmbedUrl(' -G9BqkgZXRA\t '),
    'https://www.youtube.com/embed/-G9BqkgZXRA?autoplay=1&rel=0&modestbranding=1&playsinline=1&enablejsapi=1'
  );

  const externalAnime: MediaItem = {
    ...SAMPLE_CATALOG[0],
    id: 'anilist-20-Naruto',
    title: 'Naruto',
    sourceLabel: 'AniList Worldwide',
    trailerYoutubeId: '-G9BqkgZXRA',
    synopsis: 'Naruto Uzumaki strives to become Hokage. He protects Konohagakure with friends.',
  };

  const eps = resolveMediaEpisodes(externalAnime);
  assert.equal(eps[0].youtubeVideoId, undefined);

  const lines = buildEpisodeSubtitleLines(externalAnime, eps[0], 'English');
  assert.ok(lines[0].text.includes('Naruto'));
  assert.ok(lines.some((l) => l.text.includes('Hokage')));

  // skipTextFilter preserves pre-matched external results when query uses native/alias terms
  const skipped = filterAndRankMedia(
    [externalAnime],
    {
      query: 'Uzumaki Konoha',
      mode: 'universal',
      mediaType: 'All',
      origin: 'All',
      genre: 'All',
      language: 'All',
    },
    { skipTextFilter: true }
  );
  assert.equal(skipped.length, 1);
});

test('sankaMapper converts ongoing/completed entries, episode details, and AniList enrichment cleanly', () => {
  assert.equal(translateReleaseDay('Sabtu'), 'Sat');
  assert.equal(translateReleaseDay('Selasa'), 'Tue');
  assert.equal(cleanSankaTitle('Youjo Senki Season 2 Subtitle Indonesia'), 'Youjo Senki Season 2');

  const ongoing = mapSankaAnimeCard(
    {
      title: 'Shiotaiou no Satou-san ga Ore ni dake Amai',
      poster: 'https://otakudesu.blog/wp-content/uploads/2026/10/160129.jpg',
      episodes: 9,
      releaseDay: 'Sabtu',
      latestReleaseDate: '02 Des',
      animeId: 'shiotaiou-satou-amai-sub-indo',
      otakudesuUrl: 'https://otakudesu.blog/anime/shiotaiou-satou-amai-sub-indo/',
    },
    'ongoing',
    0
  );
  assert.equal(ongoing.status, 'Ongoing');
  assert.equal(ongoing.episodeCount, 9);
  assert.equal(ongoing.releaseDay, 'Sat');
  assert.equal(ongoing.sankaAnimeId, 'shiotaiou-satou-amai-sub-indo');
  assert.equal(ongoing.sourceLabel, 'Ep 9 · Sat');

  const completed = mapSankaAnimeCard(
    {
      title: 'Youjo Senki Season 2',
      poster: 'https://otakudesu.blog/wp-content/uploads/2026/11/Youjo-Senki-Season-2-Sub-Indo.jpg',
      episodes: 12,
      score: '8.09',
      lastReleaseDate: '26 Nov',
      animeId: 'youjo-senki-s2-sub-indo',
    },
    'completed',
    1
  );
  assert.equal(completed.status, 'Completed');
  assert.equal(completed.rating, 8.1);
  assert.equal(completed.episodeCount, 12);

  const detail = mapSankaAnimeDetail('shiotaiou-satou-amai-sub-indo', {
    title: 'Shiotaiou no Satou-san ga Ore ni dake Amai',
    japanese: '塩対応の佐藤さんが俺にだけ甘い',
    score: '6.93',
    status: 'Ongoing',
    aired: 'Okt 06, 2026',
    studios: 'Tezuka Productions',
    synopsis: { paragraphs: ['Paragraph one.', 'Paragraph two.'] },
    genreList: [{ title: 'Comedy' }, { title: 'Romance' }],
    episodeList: [
      { title: 'Episode 9 Subtitle Indonesia', eps: 9, date: '2 Desember,2026', episodeId: 'ep-9' },
      { title: 'Episode 1 Subtitle Indonesia', eps: 1, date: '6 Oktober,2026', episodeId: 'ep-1' },
    ],
  });
  assert.equal(detail.episodes?.[0].number, 1);
  assert.equal(detail.episodes?.[0].sankaEpisodeId, 'ep-1');
  assert.equal(detail.episodes?.[1].number, 9);
  assert.deepEqual(detail.genres, ['Comedy', 'Romance']);

  const enriched = mergeAniListEnrichment(ongoing, {
    coverUrl: 'https://s4.anilist.co/cover.jpg',
    bannerUrl: 'https://s4.anilist.co/banner.jpg',
    genres: ['Comedy', 'Romance'],
  });
  assert.equal(enriched.coverUrl, 'https://s4.anilist.co/cover.jpg');
  assert.equal(enriched.sankaAnimeId, 'shiotaiou-satou-amai-sub-indo');
  assert.equal(enriched.releaseDay, 'Sat');

  assert.equal(
    isFrameBlockedStreamUrl('https://desustream.net/dstream/odcdn/?id=abc'),
    true
  );
  assert.equal(isFrameBlockedStreamUrl('https://odvidhide.com/embed/tft4ftgrubyc'), true);
  assert.equal(isFrameBlockedStreamUrl('/api/video-proxy?url=https%3A%2F%2Fcdn.example.com%2Fep1.mp4'), false);
  assert.equal(isFrameBlockedStreamUrl('https://mega.nz/embed/7npCiKBK#key'), false);

  const ranked = pickPreferredSankaServers([
    {
      title: '480p',
      serverList: [
        { title: 'odcdn', serverId: 's-odcdn' },
        { title: 'vidhide', serverId: 's-vidhide-480' },
      ],
    },
    {
      title: '720p',
      serverList: [
        { title: 'odstream', serverId: 's-odstream' },
        { title: 'mega ', serverId: 's-mega-720' },
        { title: 'vidhide ', serverId: 's-vidhide-720' },
      ],
    },
  ]);
  assert.equal(ranked[0].serverId, 's-mega-720');
  assert.equal(ranked[0].quality, '720p');
  assert.equal(ranked[1].serverId, 's-vidhide-720');
  assert.equal(ranked[ranked.length - 1].embedLikely, false);
});

test('Samehadaku, Donghua, stream classifier, and title matcher handle multi-provider episodes', () => {
  assert.equal(parseScore({ value: '8.76' }), 8.8);
  assert.equal(parseScore('★ 9.12'), 9.1);

  assert.equal(
    classifyStreamUrl('https://s0.wibufile.com/video01/Solo-Leveling-S2-720p.mp4'),
    'video'
  );
  assert.equal(classifyStreamUrl('https://mega.nz/embed/7npCiKBK#key'), 'iframe');
  assert.equal(classifyStreamUrl('https://ok.ru/videoembed/912839182'), 'iframe');
  assert.equal(
    classifyStreamUrl('https://biji.sankavollerei.web.id/samehadaku/wibufile?v=123'),
    'blocked'
  );
  assert.equal(classifyStreamUrl('https://desustream.net/dstream/odcdn/?id=abc'), 'blocked');

  const filtered = filterSamehadakuSearchEntries([
    { title: 'Solo Leveling Batch [BATCH]', animeId: 'solo-leveling-batch' },
    { title: 'Solo Leveling Season 2', animeId: 'solo-leveling-season-2' },
    { title: 'One Piece Episode 1122', animeId: 'one-piece-episode-1122' },
    { title: 'One Piece Episode 1121', animeId: 'one-piece-episode-1121' },
  ]);
  assert.equal(deriveSamehadakuSeriesSlug('solo-leveling-episode-1-12-batch'), 'solo-leveling');
  assert.equal(filtered.seriesEntries.length, 1);
  assert.equal(filtered.seriesEntries[0].animeId, 'solo-leveling-season-2');
  assert.equal(filtered.derivedSeries.some((d) => d.animeId === 'one-piece'), true);
  assert.equal(filtered.episodeGroups.length, 1);
  assert.equal(filtered.episodeGroups[0].episodes[0].number, 1121);
  assert.equal(filtered.episodeGroups[0].episodes[1].number, 1122);

  const samehadakuDetail = mapSamehadakuAnimeDetail('solo-leveling-season-2', {
    title: 'Ore dake Level Up na Ken Season 2',
    english: 'Solo Leveling Season 2: Arise from the Shadow',
    score: { value: '8.95' },
    status: 'Completed',
    episodeList: [
      { title: 13, episodeId: 'sl-s2-ep-13' },
      { title: 1, episodeId: 'sl-s2-ep-1' },
    ],
  });
  assert.equal(samehadakuDetail.sankaProvider, 'samehadaku');
  assert.equal(samehadakuDetail.rating, 8.9);
  assert.equal(samehadakuDetail.episodes?.[0].number, 1);
  assert.equal(samehadakuDetail.episodes?.[1].number, 13);
  assert.equal(samehadakuDetail.episodes?.[0].sankaProvider, 'samehadaku');

  const donghuaDetail = mapDonghuaDetail('battle-through-the-heavens', {
    title: 'Battle Through the Heavens Season 5',
    rating: '8.7',
    episodes_count: 100,
    episodes_list: [
      { episode: 'Ep 2', episode_number: 2, slug: 'btth-ep-2' },
      { episode: 'Ep 1', episode_number: 1, slug: 'btth-ep-1' },
    ],
  });
  assert.equal(donghuaDetail.mediaType, 'Donghua');
  assert.equal(donghuaDetail.sankaProvider, 'donghua');
  assert.equal(donghuaDetail.episodes?.[0].sankaEpisodeId, 'btth-ep-1');

  assert.equal(scoreTitleMatch('Attack on Titan', 'Attack on Titan Final Season'), 85);
  assert.equal(getProviderFromId('samehadaku-naruto-kecil'), 'samehadaku');
  assert.equal(getProviderFromId('donghua-btth'), 'donghua');
  assert.equal(getProviderFromId('sanka-one-piece-sub-indo'), 'otakudesu');
});

test('mangaMapper filters unplayable external MangaDex chapters, sanitizes Komiku pages, and guards proxy URLs', () => {
  assert.equal(extractKomikuSlug('https://komiku.org/manga/black-clover-indonesia/'), 'black-clover-indonesia');
  assert.equal(extractKomikuSlug('/detail-komik/solo-leveling-id'), 'solo-leveling-id');

  const cleanedThumb = cleanKomikuThumbnail(
    'https://thumbnail.komiku.org/img/upload/solo/cover.jpg?resize=450,235',
    'komiku-solo',
    'Solo Leveling'
  );
  assert.equal(
    cleanedThumb,
    '/api/manga/image?url=https%3A%2F%2Fthumbnail.komiku.org%2Fimg%2Fupload%2Fsolo%2Fcover.jpg'
  );

  const playable = filterPlayableMangaDexChapters([
    { id: 'ext-1', attributes: { chapter: '1110', pages: 0, externalUrl: 'https://mangaplus.shueisha.co.jp/1' } },
    { id: 'empty-1', attributes: { chapter: '1111', pages: 0, externalUrl: null } },
    { id: 'real-1', attributes: { chapter: '1', pages: 24, externalUrl: null } },
  ]);
  assert.equal(playable.length, 1);
  assert.equal(playable[0].id, 'real-1');

  const pages = sanitizeKomikuChapterImages([
    'https://komiku.org/asset/img/opening.webp',
    'https://img.komiku.org/upload5/one-piece/1198/1.webp',
    'https://img.komiku.org/upload5/one-piece/1198/2.webp',
    'https://komiku.org/asset/img/ending.jpg',
  ]);
  assert.deepEqual(pages, [
    'https://img.komiku.org/upload5/one-piece/1198/1.webp',
    'https://img.komiku.org/upload5/one-piece/1198/2.webp',
  ]);

  assert.equal(isAllowedProxyTarget('https://img.komiku.org/upload5/1.webp'), true);
  assert.equal(isAllowedProxyTarget('http://localhost:3000/secret'), false);
  assert.equal(isAllowedProxyTarget('http://127.0.0.1/admin'), false);
  assert.equal(isAllowedProxyTarget('http://169.254.169.254/latest/meta-data'), false);
  assert.equal(isAllowedProxyTarget('http://10.0.0.5/internal'), false);
  assert.equal(isAllowedProxyTarget('http://192.168.1.1/router'), false);
  assert.equal(buildProxyImageUrl('https://img.komiku.org/1.jpg'), '/api/manga/image?url=https%3A%2F%2Fimg.komiku.org%2F1.jpg');

  const trending = mapKomikuTrendingItem({
    title: 'Black Clover',
    link: '/manga/black-clover-indonesia/',
    image: 'https://thumbnail.komiku.to/uploads/manga/bc.jpg?resize=240,280',
    chapter: 'Chapter 393',
  });
  assert.equal(trending.id, 'komiku-black-clover-indonesia');
  assert.equal(trending.chapterCount, 393);

  const terbaru = mapKomikuTerbaruItem({
    title: 'Solo Leveling: Ragnarok',
    link: '/manga/alone-leveling-ragnarok/',
    chapter: 'Chapter 74',
    time_ago: '10m ago',
  });
  assert.equal(terbaru.latestReleaseDate, '10m ago');

  const pustaka = mapKomikuPustakaItem({
    title: '44th Period Survival Class',
    type: 'Manhwa',
    genre: 'Horror, Thriller',
    detailUrl: '/detail-komik/44th-period-survival-class',
    latestChapter: { title: '44th Period Survival Class Chapter 38' },
  });
  assert.equal(pustaka.mediaType, 'Manhwa');
  assert.equal(pustaka.origin, 'Korean');
  assert.equal(pustaka.chapterCount, 38);
});

test('computeDropdownPlacement clamps horizontally, flips vertically near bottom, and caps height at min(70vh, 500px)', () => {
  // Right-edge overflow case on mobile 375px viewport
  const rightClamped = computeDropdownPlacement({
    triggerRect: { left: 260, right: 365, top: 200, bottom: 240, width: 105, height: 40 },
    viewportWidth: 375,
    viewportHeight: 667,
    menuWidth: 220,
    itemCount: 16,
  });
  assert.ok(rightClamped.left >= 10);
  assert.ok(rightClamped.left + rightClamped.width <= 365);
  assert.equal(rightClamped.direction, 'down');
  assert.ok(rightClamped.maxHeight <= Math.floor(667 * 0.7));

  // Bottom-edge case flips upward
  const flippedUp = computeDropdownPlacement({
    triggerRect: { left: 20, right: 200, top: 760, bottom: 800, width: 180, height: 40 },
    viewportWidth: 1280,
    viewportHeight: 840,
    menuWidth: 220,
    itemCount: 20,
  });
  assert.equal(flippedUp.direction, 'up');
  assert.ok(typeof flippedUp.bottom === 'number' && flippedUp.bottom > 0);
  assert.ok(flippedUp.maxHeight <= 500);
});

test('inferComicTypeAndOrigin and mergeAniListEnrichment classify Korean Manhwa & Chinese Manhua accurately', () => {
  assert.deepEqual(inferComicTypeAndOrigin('', 'Nano Machine'), {
    mediaType: 'Manhwa',
    origin: 'Korean',
  });
  assert.deepEqual(inferComicTypeAndOrigin('', 'Tales of Demons and Gods'), {
    mediaType: 'Manhua',
    origin: 'Chinese',
  });

  const komikuMisclassified: MediaItem = {
    ...SAMPLE_CATALOG[1],
    mediaType: 'Manga',
    origin: 'Japanese',
  };
  const corrected = mergeAniListEnrichment(komikuMisclassified, {
    countryOfOrigin: 'KR',
    rating: 9.1,
  });
  assert.equal(corrected.mediaType, 'Manhwa');
  assert.equal(corrected.origin, 'Korean');
});

test('scheduleHelpers, notifications, and collections compute countdowns, alerts, and list mutations', () => {
  const now = 1_700_000_000_000;
  assert.equal(formatAiringCountdown(now + 90 * 60 * 1000, now), 'In 1h 30m');
  assert.equal(formatAiringCountdown(now - 20 * 60 * 1000, now), 'Aired 20m ago');

  const grouped = groupScheduleByDay(
    [
      {
        id: 's1',
        mediaItem: SAMPLE_CATALOG[0],
        episodeNumber: 5,
        airingAtMs: now + 3600 * 1000,
        dayKey: 'Tue',
      },
      {
        id: 's2',
        mediaItem: SAMPLE_CATALOG[1],
        episodeNumber: 12,
        airingAtMs: now + 7200 * 1000,
        dayKey: 'Tue',
      },
    ],
    now
  );
  assert.equal(grouped.Tue.length, 2);
  assert.equal(grouped.Tue[0].countdownLabel, 'In 1h 0m');

  const notifs = buildReleaseNotifications({
    library: {
      'eclipse-chronicle': {
        userId: 'u1',
        mediaId: 'eclipse-chronicle',
        title: 'Eclipse Chronicle',
        mediaType: 'Anime',
        origin: 'Japanese',
        coverUrl: '',
        genres: ['Dark Fantasy'],
        watchlistStatus: 'Watching',
        isFavorite: true,
        isLiked: false,
        updatedAtMs: now,
      },
    },
    progress: {},
    liveItems: [SAMPLE_CATALOG[2]],
    scheduleEntries: grouped.Tue,
    readIds: {},
  });
  assert.ok(notifs.some((n) => n.mediaId === 'eclipse-chronicle' && /tracked series/i.test(n.message)));
  assert.ok(notifs.some((n) => n.mediaId === 'abyss-ascension' && n.actionKind === 'read'));

  let cols = createCustomCollection([], 'Top Dark Fantasy', 'My must-watch list');
  assert.equal(cols.length, 1);
  cols = toggleItemInCollection(cols, cols[0].id, SAMPLE_CATALOG[0]);
  assert.equal(cols[0].items.length, 1);
  assert.ok(formatCollectionShareText(cols[0]).includes('Eclipse Chronicle'));
  cols = toggleItemInCollection(cols, cols[0].id, SAMPLE_CATALOG[0]);
  assert.equal(cols[0].items.length, 0);
  cols = removeCollectionById(cols, cols[0].id);
  assert.equal(cols.length, 0);
  assert.equal(makeOfflineChapterKey('solo', 5), 'solo::ch-5');
});

test('authGuard traps unauthenticated visitors upon interaction or teaser timer and formats bilingual reasons', () => {
  // Logged-in user is never gated
  assert.equal(shouldShowAuthGate({ uid: 'usr-1' }, true, 10), false);
  assert.equal(shouldShowAuthGate({ uid: 'usr-1' }, false, 0), false);

  // Unauthenticated user is gated immediately upon interaction
  assert.equal(shouldShowAuthGate(null, true, 0), true);

  // Unauthenticated user is gated after teaser countdown (>= 4s)
  assert.equal(shouldShowAuthGate(null, false, 2), false);
  assert.equal(shouldShowAuthGate(null, false, 4), true);
  assert.equal(shouldShowAuthGate(null, false, 8), true);

  // Bilingual reason text formatting
  const bnWatch = formatAuthGateReason('watch', 'Solo Leveling', 'bn', 12);
  assert.ok(bnWatch.includes('Solo Leveling'));
  assert.ok(bnWatch.includes('পর্ব 12'));
  assert.ok(bnWatch.includes('বাধ্যতামূলক'));

  const enWatch = formatAuthGateReason('watch', 'Solo Leveling', 'en', 12);
  assert.ok(enWatch.includes('Solo Leveling'));
  assert.ok(enWatch.includes('Episode 12'));
  assert.ok(enWatch.includes('Sign in or sign up is required'));

  const bnRead = formatAuthGateReason('read', 'Solo Leveling: Ragnarok', 'bn', 74);
  assert.ok(bnRead.includes('চ্যাপ্টার 74'));

  const enSearch = formatAuthGateReason('search', undefined, 'en');
  assert.ok(enSearch.includes('Sign in or sign up to search'));
});

test('subscriptions strictly gate full episodes and manga chapters behind paid tiers while keeping 3 clear plans', () => {
  assert.equal(SUBSCRIPTION_PLANS.length, 3);
  assert.deepEqual(
    SUBSCRIPTION_PLANS.map((p) => p.id),
    ['free', 'vip', 'ultimate']
  );

  // Free Explorer cannot watch full episodes or read full chapters
  assert.equal(isEpisodeAllowed('free', 1), false);
  assert.equal(isChapterAllowed('free', 1), false);
  assert.equal(isOfflineAllowed('free'), false);
  assert.equal(isResolutionAllowed('free', '1080p'), false);

  // Soraka VIP unlocks episodes & chapters up to 1080p, no offline downloads
  assert.equal(isEpisodeAllowed('vip', 1), true);
  assert.equal(isChapterAllowed('vip', 250), true);
  assert.equal(isOfflineAllowed('vip'), false);
  assert.equal(isResolutionAllowed('vip', '1080p'), true);
  assert.equal(isResolutionAllowed('vip', '2160p'), false);

  // Otaku Legend unlocks everything including 4K 2160p and offline chapters
  assert.equal(isEpisodeAllowed('ultimate', 1), true);
  assert.equal(isChapterAllowed('ultimate', 1000), true);
  assert.equal(isOfflineAllowed('ultimate'), true);
  assert.equal(isResolutionAllowed('ultimate', '2160p'), true);
});

test('sankaMapper detects sandbox/1XBET HTML traps, extracts direct MP4 streams, and upgrades stale stillUrl artwork', () => {
  assert.equal(
    detectBlockedEmbedHtml('<div>Sorry, video cannot be loaded in sandbox mode. Please disable sandbox + 1XBET</div>'),
    true
  );
  assert.equal(detectBlockedEmbedHtml('<video src="https://cdn.example.com/ep1.mp4"></video>'), false);

  assert.equal(
    extractDirectVideoUrlFromHtml('<script>player.setup({ file: "https://s0.wibufile.com/video01/ep1.mp4?token=abc" });</script>'),
    'https://s0.wibufile.com/video01/ep1.mp4?token=abc'
  );
  assert.equal(
    extractDirectVideoUrlFromHtml('<video><source src="https://ads.1xbet.com/banner.mp4" /></video>'),
    ''
  );

  const baseWithOtakudesuStill: MediaItem = {
    ...SAMPLE_CATALOG[0],
    coverUrl: 'https://otakudesu.blog/wp-content/uploads/2026/10/cover.jpg',
    episodes: [
      {
        number: 1,
        title: 'Episode 1',
        durationSeconds: 1440,
        synopsis: 'Test',
        stillUrl: 'https://otakudesu.blog/wp-content/uploads/2026/10/cover.jpg',
        introStartSeconds: 30,
        introEndSeconds: 105,
        sceneTheme: 'kyoto-rain',
      },
    ],
  };
  const enriched = mergeAniListEnrichment(baseWithOtakudesuStill, {
    coverUrl: 'https://s4.anilist.co/cover-clean.jpg',
    bannerUrl: 'https://s4.anilist.co/banner-clean.jpg',
  });
  assert.equal(enriched.episodes?.[0].stillUrl, 'https://s4.anilist.co/banner-clean.jpg');
});

test('castSession generates valid pairing codes and share URLs for Smart TV & Mobile casting', () => {
  const code = generateCastCode(6);
  assert.equal(code.length, 6);
  assert.match(code, /^[A-Z0-9]{6}$/);

  assert.equal(normalizeCastCode(' srk-742!! '), 'SRK742');
  assert.equal(formatCastCodeDisplay('SRK742'), 'SRK-742');
  assert.equal(
    buildCastShareUrl('https://soraka.tv/', '/', 'srk-742'),
    'https://soraka.tv/?cast=SRK742'
  );
  assert.equal(buildTvWaitUrl('https://soraka.tv/', '/'), 'https://soraka.tv/?tv=1');
});

test('buildFullEpisodeSequence and getAnimeSagaGroups reconstruct Ep 1..Latest with One Piece Sagas', () => {
  const onePieceStub: MediaItem = {
    ...SAMPLE_CATALOG[0],
    id: 'one-piece',
    title: 'One Piece',
    episodeCount: 1125,
  };
  const partialScraped = [
    {
      number: 1124,
      title: 'Episode 1124',
      durationSeconds: 1440,
      synopsis: '',
      stillUrl: '',
      introStartSeconds: 30,
      introEndSeconds: 105,
      sceneTheme: 'kyoto-rain' as const,
      sankaEpisodeId: 'op-1124',
    },
  ];
  const fullSeq = buildFullEpisodeSequence(onePieceStub, partialScraped, new Map(), 1125);
  assert.equal(fullSeq.length, 1125);
  assert.equal(fullSeq[0].number, 1);
  assert.equal(fullSeq[1123].sankaEpisodeId, 'op-1124');

  const sagas = getAnimeSagaGroups('One Piece', fullSeq);
  assert.ok(sagas.length >= 9);
  assert.ok(sagas[0].label.includes('East Blue'));
  assert.equal(sagas[0].startEpisode, 1);
});

test('krakenfiles is blocked from iframe embedding, Comic format is readable & Firestore-coerced, and mascots are attached to all 3 tiers', () => {
  assert.equal(isFrameBlockedStreamUrl('https://krakenfiles.com/embed-video/abc123'), true);
  assert.equal(
    detectBlockedEmbedHtml('<div>Please visit krakenfiles.com direct player</div>'),
    true
  );

  assert.equal(isReadableMediaType('Comic'), true);
  assert.equal(coerceMediaType('Comic'), 'Manga');

  const comicCatalog: MediaItem[] = [
    ...SAMPLE_CATALOG,
    {
      ...SAMPLE_CATALOG[2],
      id: 'global-comic-1',
      title: 'Starfall Vigilante',
      mediaType: 'Comic',
      origin: 'English',
    },
  ];
  const normalOnly = filterAndRankMedia(comicCatalog, {
    query: '',
    mode: 'normal',
    mediaType: 'All',
    origin: 'All',
    genre: 'All',
    language: 'All',
  });
  assert.equal(normalOnly.some((m) => m.mediaType === 'Comic'), false);

  const universalComics = filterAndRankMedia(comicCatalog, {
    query: '',
    mode: 'universal',
    mediaType: 'Comic',
    origin: 'All',
    genre: 'All',
    language: 'All',
  });
  assert.equal(universalComics.length, 1);
  assert.equal(universalComics[0].id, 'global-comic-1');

  assert.ok(SUBSCRIPTION_PLANS[0].mascotImageUrl?.includes('ab5159db.png'));
  assert.ok(SUBSCRIPTION_PLANS[1].mascotImageUrl?.includes('b7bb98b5.png'));
  assert.ok(SUBSCRIPTION_PLANS[2].mascotImageUrl?.includes('6879c6e9.png'));
});

test('watchParty normalizes room codes, formats invites, and deduplicates chat feed', () => {
  const code = generatePartyCode(6);
  assert.equal(code.length, 6);
  assert.match(code, /^[A-Z0-9]{6}$/);

  assert.equal(normalizePartyCode(' x7k-9pq! '), 'X7K9PQ');
  assert.equal(formatPartyCodeDisplay('X7K9PQ'), 'X7K-9PQ');
  assert.equal(
    buildWatchPartyShareUrl('https://soraka.tv/', '/', 'x7k-9pq'),
    'https://soraka.tv/?party=X7K9PQ'
  );

  const msg1 = {
    id: 'm1',
    clientId: 'c1',
    senderName: 'Rafi',
    text: 'Gojo domain expansion!',
    kind: 'chat' as const,
    createdAtMs: 1000,
  };
  const msg2 = {
    id: 'm2',
    clientId: 'c2',
    senderName: 'Mina',
    text: 'Epic scene!',
    kind: 'chat' as const,
    createdAtMs: 2000,
  };
  let feed = appendPartyMessage([], msg1, 2);
  feed = appendPartyMessage(feed, msg1, 2);
  assert.equal(feed.length, 1);
  feed = appendPartyMessage(feed, msg2, 2);
  feed = appendPartyMessage(feed, { ...msg2, id: 'm3', text: 'Next' }, 2);
  assert.equal(feed.length, 2);
  assert.equal(feed[0].id, 'm2');
  assert.equal(feed[1].id, 'm3');

  const reconstructedAnime = buildWatchPartyFallbackMediaItem({
    code: 'X7K9PQ',
    hostClientId: 'h1',
    hostName: 'Rafi',
    mediaId: 'anilist-21-One-Piece',
    title: 'One Piece',
    mediaType: 'Anime',
    coverUrl: 'https://s4.anilist.co/one-piece.jpg',
    episodeNumber: 1124,
    isPlaying: true,
    currentTime: 120,
    playbackRate: 1,
    members: [],
    messages: [],
    updatedAtMs: 1000,
  });
  assert.equal(reconstructedAnime.id, 'anilist-21-One-Piece');
  assert.equal(reconstructedAnime.origin, 'Japanese');
  assert.equal(reconstructedAnime.episodeCount, 1124);
  assert.equal(reconstructedAnime.trailerYoutubeId, undefined);

  const reconstructedDonghua = buildWatchPartyFallbackMediaItem({
    code: 'D9M2KA',
    hostClientId: 'h2',
    hostName: 'Mina',
    mediaId: 'donghua-btth',
    title: 'Battle Through the Heavens',
    mediaType: 'Donghua',
    coverUrl: 'https://example.com/btth.jpg',
    episodeNumber: 5,
    isPlaying: true,
    currentTime: 0,
    playbackRate: 1,
    members: [],
    messages: [],
    updatedAtMs: 1000,
  });
  assert.equal(reconstructedDonghua.origin, 'Chinese');
  assert.equal(reconstructedDonghua.episodeCount, 12);
});

test('familyProfiles hashes PINs without storing plaintext and enforces Kids Safe filtering', () => {
  const defaults = buildDefaultFamilyProfiles('Mashiyat', '');
  assert.equal(defaults.length, 2);
  assert.equal(defaults[1].kidsSafe, true);

  const hashed = hashProfilePin('4829');
  assert.ok(hashed.length >= 16);
  assert.notEqual(hashed, '4829');
  assert.equal(hashed.includes('4829'), false);

  const locked = createFamilyProfileEntry({
    name: 'Private Adult',
    avatarUrl: '',
    kidsSafe: false,
    pin: '4829',
  });
  assert.equal(verifyProfilePin(locked, '4829'), true);
  assert.equal(verifyProfilePin(locked, '0000'), false);
  assert.equal(verifyProfilePin(defaults[1], ''), true);

  const goreTitle = { title: 'Tokyo Ghoul', genres: ['Action', 'Horror', 'Gore'] };
  const shonenTitle = { title: 'One Piece', genres: ['Action', 'Adventure'] };
  assert.equal(isItemAllowedForProfile(goreTitle, defaults[1]), false);
  assert.equal(isItemAllowedForProfile(shonenTitle, defaults[1]), true);
  assert.equal(isItemAllowedForProfile(goreTitle, defaults[0]), true);
});

test('offlineVault formats WebVTT cues and keys consistently for Otaku Legend caching', () => {
  assert.equal(makeOfflineEpisodeKey('solo-leveling', 12), 'solo-leveling::ep-12');
  assert.equal(formatVttTimestamp(65.25), '00:01:05.250');

  const vtt = buildWebVttFromLines([
    { start: 2, end: 6.5, text: 'Arise, shadow soldiers!' },
    { start: 10, end: 14, text: 'Level Up complete.' },
  ]);
  assert.ok(vtt.startsWith('WEBVTT'));
  assert.ok(vtt.includes('00:00:02.000 --> 00:00:06.500'));
  assert.ok(vtt.includes('Arise, shadow soldiers!'));
});

test('episodeHelpers handles Skip Intro/Outro timing, mirror resolution/audio picks, and YouTube subtitles/quality', () => {
  assert.equal(shouldShowSkipIntro(45, 30, 105), true);
  assert.equal(shouldShowSkipIntro(120, 30, 105), false);
  assert.equal(shouldShowSkipOutro(1380, 1440), true);
  assert.equal(shouldShowSkipOutro(500, 1440), false);

  const qualities = [
    {
      title: '480p',
      serverList: [{ title: 'mega', serverId: 's-480' }],
    },
    {
      title: '1080p',
      serverList: [
        { title: 'mega', serverId: 's-1080' },
        { title: 'vidhide eng dub', serverId: 's-1080-dub' },
      ],
    },
  ];
  assert.equal(findMirrorForResolution(qualities, '1080p')?.serverId, 's-1080');
  assert.equal(findMirrorForAudioLanguage(qualities, 'English')?.serverId, 's-1080-dub');

  const ytUrl = buildYoutubeEmbedUrl('HkIKAnwLZCw', {
    subtitleLang: 'Bangla',
    playbackQuality: '1080p',
  });
  assert.ok(ytUrl.includes('cc_load_policy=1'));
  assert.ok(ytUrl.includes('cc_lang_pref=bn'));
  assert.ok(ytUrl.includes('vq=hd1080'));
});

test('isSafeEmbedUrl and classifyStreamUrl strictly block ad/untrusted iframes and sandbox traps', () => {
  assert.equal(isSafeEmbedUrl('https://mega.nz/embed/7npCiKBK#key'), true);
  assert.equal(isSafeEmbedUrl('https://www.youtube.com/embed/abc123'), true);
  assert.equal(isSafeEmbedUrl('https://ok.ru/videoembed/123456'), true);
  assert.equal(isSafeEmbedUrl('/api/video-proxy?url=https%3A%2F%2Fcdn.example.com%2Fep1.mp4'), true);

  assert.equal(isSafeEmbedUrl('https://1xbet-promo.com/embed/1'), false);
  assert.equal(isSafeEmbedUrl('https://desustream.net/dstream/odcdn/?id=abc'), false);
  assert.equal(isSafeEmbedUrl('https://random-ad-host.example/embed/ep1'), false);
  assert.equal(isSafeEmbedUrl('javascript:alert(1)'), false);

  assert.equal(classifyStreamUrl('https://random-ad-host.example/embed/ep1'), 'blocked');
  assert.equal(classifyStreamUrl('https://1xbet.com/stream.html'), 'blocked');
  assert.equal(classifyStreamUrl('https://cdn.example.com/anime/ep1.m3u8'), 'video');
  assert.equal(detectBlockedEmbedHtml('<p>Warning: video loaded in sandbox mode with melbet banner</p>'), true);
});

test('subscriptions grant Super Admin mashiyatcat@gmail.com and mashiyatuse@gmail.com full access while locking free users', () => {
  assert.equal(isEpisodeAllowed('free', 1, 'mashiyatcat@gmail.com'), true);
  assert.equal(isEpisodeAllowed('free', 1, 'MASHIYATCAT@GMAIL.COM'), true);
  assert.equal(isChapterAllowed('free', 350, 'mashiyatcat@gmail.com'), true);
  assert.equal(isOfflineAllowed('free', 'mashiyatcat@gmail.com'), true);
  assert.equal(isResolutionAllowed('free', '2160p', 'mashiyatcat@gmail.com'), true);

  assert.equal(isEpisodeAllowed('free', 1, 'mashiyatuse@gmail.com'), true);
  assert.equal(isChapterAllowed('free', 120, 'MASHIYATUSE@GMAIL.COM'), true);
  assert.equal(isOfflineAllowed('free', 'mashiyatuse@gmail.com'), true);
  assert.equal(isResolutionAllowed('free', '2160p', 'mashiyatuse@gmail.com'), true);

  assert.equal(isEpisodeAllowed('free', 1, 'viewer@example.com'), false);
  assert.equal(isChapterAllowed('free', 1, 'viewer@example.com'), false);
  assert.equal(isOfflineAllowed('free', 'viewer@example.com'), false);
  assert.equal(isResolutionAllowed('free', '2160p', 'viewer@example.com'), false);
});

test('blogger.com safe embed, Naruto Shippuden strict matching, walkthrough blocking, and anime-indo HTML parsers', () => {
  assert.equal(isSafeEmbedUrl('https://blogger.com/video.g?token=abc123'), true);
  assert.equal(scoreTitleMatch('Naruto: Shippuden', 'Naruto Episode 1') < 55, true);
  assert.equal(scoreTitleMatch('Naruto: Shippuden', 'Naruto Shippuuden') >= 80, true);
  assert.equal(
    scoreTitleMatch('One Piece', 'One Piece Pirate Warriors 3 Full Episode 1 Walkthrough') < 55,
    true
  );

  const searchHits = parseAnimeIndoSearchHtml(
    `<div class="menu"><a href="/anime/naruto-shippuden/">Naruto Shippuden</a><a href="/anime/one-piece/">One Piece</a></div>`
  );
  assert.equal(searchHits.length, 2);
  assert.equal(searchHits[0].slug, 'naruto-shippuden');
  assert.equal(searchHits[0].title, 'Naruto Shippuden');

  const detail = parseAnimeIndoDetailHtml(
    'hotaru-no-yomeiri',
    `<h1>Hotaru no Yomeiri</h1>
     <img src="/img/hotaru.jpg" />
     <p>Set in the Meiji era, Satoko finds herself forced into an unexpected contract marriage.</p>
     <a href="/genres/romance/">Romance</a><a href="/genres/historical/">Historical</a>
     <a href="/hotaru-no-yomeiri-episode-1/">1</a>
     <a href="/hotaru-no-yomeiri-episode-9/">9</a>`
  );
  assert.ok(detail);
  assert.equal(detail.title, 'Hotaru no Yomeiri');
  assert.equal(detail.poster, 'https://anime-indo.lol/img/hotaru.jpg');
  assert.deepEqual(detail.genres, ['Romance', 'Historical']);
  assert.equal(detail.episodes?.length, 2);
  assert.equal(detail.episodes?.[0].eps_slug, 'hotaru-no-yomeiri-episode-1');

  const servers = parseAnimeIndoEpisodeServersHtml(
    `<div class="servers">
       <a data-video="https://play.xtwap.top/hls.php?id=abc&amp;token=xyz">GDRIVE</a>
       <a data-video="https://www.blogger.com/video.g?token=AD6v5dx">B-TUBE</a>
     </div>`
  );
  assert.equal(servers.length, 2);
  assert.equal(servers[0].server, 'GDRIVE');
  assert.equal(servers[0].url, 'https://play.xtwap.top/hls.php?id=abc&token=xyz');
  assert.equal(servers[1].server, 'B-TUBE');

  // JSON-quoted HLS manifest from xtwap cepat2.php
  const hlsUrl = extractDirectVideoUrlFromHtml(
    `setup({"file":"https://hls.xtwap.top/video/data2/abc/index.m3u8","type":"application/vnd.apple.mpegurl"});`
  );
  assert.equal(hlsUrl, 'https://hls.xtwap.top/video/data2/abc/index.m3u8');

  // Older anime-indo.lol numeric episode slugs (e.g. Nanatsu no Taizai listed 24..01)
  const nanatsuDetail = parseAnimeIndoDetailHtml(
    'nanatsu-no-taizai',
    `<h1>Nanatsu no Taizai</h1>
     <a href="/nanatsu-no-taizai-24/"> 24</a>
     <a href="/nanatsu-no-taizai-02/"> 02</a>
     <a href="/nanatsu-no-taizai-01/"> 01</a>`
  );
  assert.ok(nanatsuDetail);
  assert.equal(nanatsuDetail.episodes?.length, 3);
  const mappedNanatsu = mapAnimeStreamDetail('nanatsu-no-taizai', nanatsuDetail);
  assert.equal(mappedNanatsu.episodes?.[0].number, 1);
  assert.equal(mappedNanatsu.episodes?.[0].sankaEpisodeId, 'nanatsu-no-taizai-01');
  assert.equal(mappedNanatsu.episodes?.[2].number, 24);
  assert.equal(mappedNanatsu.episodes?.[2].sankaEpisodeId, 'nanatsu-no-taizai-24');
});

test('offlineVault parses HLS master/media playlists, proxy segment URLs, and formats device storage bytes', () => {
  assert.equal(formatBytesLabel(0), '0 B');
  assert.equal(formatBytesLabel(512), '512 B');
  assert.equal(formatBytesLabel(1536), '1.5 KB');
  assert.equal(formatBytesLabel(24 * 1024 * 1024), '24.0 MB');
  assert.equal(formatBytesLabel(1.5 * 1024 * 1024 * 1024), '1.50 GB');

  assert.equal(isHlsPlaylistUrl('/api/video-proxy?url=https%3A%2F%2Fhls.xtwap.top%2Findex.m3u8'), true);
  assert.equal(isHlsPlaylistUrl('https://cdn.example.com/ep1.mp4'), false);

  assert.equal(
    resolveRelativeMediaUrl(
      '/api/video-proxy?url=https%3A%2F%2Fhls.xtwap.top%2Fvideo%2Findex.m3u8',
      '720p/media.m3u8'
    ),
    '/api/video-proxy?url=https%3A%2F%2Fhls.xtwap.top%2Fvideo%2F720p%2Fmedia.m3u8'
  );

  const masterM3u8 = [
    '#EXTM3U',
    '#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=854x480',
    '480p/index.m3u8',
    '#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1920x1080',
    '1080p/index.m3u8',
  ].join('\n');
  assert.equal(
    extractHlsVariantUrl(
      masterM3u8,
      '/api/video-proxy?url=https%3A%2F%2Fcdn.example.com%2Fep1%2Fmaster.m3u8'
    ),
    '/api/video-proxy?url=https%3A%2F%2Fcdn.example.com%2Fep1%2F1080p%2Findex.m3u8'
  );

  const mediaM3u8 = [
    '#EXTM3U',
    '#EXT-X-KEY:METHOD=AES-128,URI="keys/enc.key"',
    '#EXTINF:6.0,',
    'seg001.ts',
    '#EXTINF:6.0,',
    '/api/video-proxy?url=https%3A%2F%2Fcdn.example.com%2Fep1%2Fseg002.ts',
  ].join('\n');
  const assets = extractHlsMediaAssets(
    mediaM3u8,
    '/api/video-proxy?url=https%3A%2F%2Fcdn.example.com%2Fep1%2F1080p%2Findex.m3u8'
  );
  assert.deepEqual(assets.keyUrls, [
    '/api/video-proxy?url=https%3A%2F%2Fcdn.example.com%2Fep1%2F1080p%2Fkeys%2Fenc.key',
  ]);
  assert.deepEqual(assets.segmentUrls, [
    '/api/video-proxy?url=https%3A%2F%2Fcdn.example.com%2Fep1%2F1080p%2Fseg001.ts',
    '/api/video-proxy?url=https%3A%2F%2Fcdn.example.com%2Fep1%2Fseg002.ts',
  ]);
});

test('soraka.tv APK folder contains live-synced Android project and builds valid ZIP bundle', () => {
  const apkRoot = path.resolve(process.cwd(), 'soraka.tv APK');
  assert.equal(fs.existsSync(path.join(apkRoot, 'soraka.config.json')), true);
  assert.equal(fs.existsSync(path.join(apkRoot, 'app/src/main/java/tv/soraka/app/MainActivity.kt')), true);
  assert.equal(fs.existsSync(path.join(apkRoot, 'app/src/main/AndroidManifest.xml')), true);
  assert.equal(fs.existsSync(path.join(apkRoot, '.github/workflows/build-apk.yml')), true);

  const cfg = JSON.parse(fs.readFileSync(path.join(apkRoot, 'soraka.config.json'), 'utf8'));
  assert.equal(cfg.applicationId, 'tv.soraka.app');
  assert.equal(cfg.offlineStoragePolicy, 'client-device-only');
  assert.ok(String(cfg.liveSyncUrl).startsWith('https://'));

  assert.equal(computeCrc32(Buffer.from('123456789', 'utf8')), 0xcbf43926);
  const entries = collectDirectoryZipEntries(apkRoot, 'soraka.tv APK');
  assert.ok(entries.length >= 15);
  assert.ok(!entries.some((e) => e.name.endsWith('.apk')));
  const zipBuf = buildZipArchive(entries);
  assert.equal(zipBuf.readUInt32LE(0), 0x04034b50);
  assert.ok(zipBuf.length > 5000);

  const builtApkPath = path.join(apkRoot, 'soraka.tv.apk');
  assert.equal(fs.existsSync(builtApkPath), true);
  const apkHeader = Buffer.alloc(4);
  const fd = fs.openSync(builtApkPath, 'r');
  fs.readSync(fd, apkHeader, 0, 4, 0);
  fs.closeSync(fd);
  assert.equal(apkHeader.readUInt32LE(0), 0x04034b50);
  assert.ok(fs.statSync(builtApkPath).size > 1_000_000);
});

test('watchParty computes elapsed synced timestamps accurately and avoids tiny seek jitter', () => {
  const paused = computeSyncedPlaybackTime(
    { currentTime: 120, isPlaying: false, playbackRate: 1.5, updatedAtMs: 1000 },
    11000
  );
  assert.equal(paused, 120);

  const playingAt1x = computeSyncedPlaybackTime(
    { currentTime: 120, isPlaying: true, playbackRate: 1, updatedAtMs: 10000 },
    15500
  );
  assert.equal(playingAt1x, 125.5);

  const playingAt1_5x = computeSyncedPlaybackTime(
    { currentTime: 60, isPlaying: true, playbackRate: 1.5, updatedAtMs: 10000 },
    20000
  );
  assert.equal(playingAt1_5x, 75);

  assert.equal(shouldApplyRemoteSeek(100, 101.2, true), false);
  assert.equal(shouldApplyRemoteSeek(100, 102.5, true), true);
  assert.equal(shouldApplyRemoteSeek(100, 100.8, false), true);
  assert.equal(shouldApplyRemoteSeek(100, 100.2, false), false);
});

test('sankaMapper rejects season-2/mini-anime false positives and normalizes curly quotes', () => {
  assert.equal(
    cleanSankaTitle('Frieren: Beyond Journey’s End (Episode 1 – 28) [Subtitle Indonesia]'),
    "Frieren: Beyond Journey's End"
  );
  assert.equal(cleanSankaTitle('Dandadan (Batch)'), 'Dandadan');

  assert.equal(scoreTitleMatch('Dandadan', 'Dandadan 2nd Season') < 55, true);
  assert.equal(scoreTitleMatch('Dandadan', 'Dandadan') >= 90, true);
  assert.equal(
    scoreTitleMatch(
      'Frieren: Beyond Journey’s End',
      'Sousou no Frieren Mini Anime'
    ) < 55,
    true
  );
  assert.equal(
    scoreTitleMatch('Sousou no Frieren', 'Sousou no Frieren') >= 95,
    true
  );
});

test('customization engine maps theme CSS vars, gates unlocks behind ads, and sanitizes inputs', () => {
  const nitroTpl = CUSTOMIZATION_TEMPLATES.find((t) => t.id === 'discord-nitro-prism');
  assert.ok(nitroTpl);

  const vars = resolveEffectiveThemeCssVars(nitroTpl.siteTheme);
  assert.equal(vars['--soraka-accent'], '#5865f2');
  assert.equal(vars['--soraka-accent-2'], '#eb459e');
  assert.equal(vars['--soraka-glow-alpha'], '0.58');
  assert.equal(vars['--soraka-radius'], '1rem');

  // Default free items vs ad-gated items + Super Admin bypass
  assert.equal(
    isCustomizationItemUnlocked(DEFAULT_USER_CUSTOMIZATION_STATE, 'tpl:soraka-obsidian'),
    true
  );
  assert.equal(
    isCustomizationItemUnlocked(DEFAULT_USER_CUSTOMIZATION_STATE, 'tpl:discord-nitro-prism'),
    false
  );
  assert.equal(
    isCustomizationItemUnlocked(DEFAULT_USER_CUSTOMIZATION_STATE, 'tpl:discord-nitro-prism', true),
    true
  );

  // Grant 3 ad unlocks and confirm ad-patron auto-badge is awarded on the 3rd completed view
  let state = grantAdRewardUnlock(DEFAULT_USER_CUSTOMIZATION_STATE, 'tpl:discord-nitro-prism');
  assert.equal(state.adsWatchedCount, 1);
  assert.equal(state.adCredits, 1);
  assert.equal(isCustomizationItemUnlocked(state, 'tpl:discord-nitro-prism'), true);
  assert.equal(state.discordProfile.badges.includes('ad-patron'), false);

  state = grantAdRewardUnlock(state, 'dec:nitro-prism');
  state = grantAdRewardUnlock(state, 'fx:starlight-drift');
  assert.equal(state.adsWatchedCount, 3);
  assert.equal(state.unlockedItems.includes('badge:ad-patron'), true);
  assert.equal(state.discordProfile.badges.includes('ad-patron'), true);

  // Applying a template updates siteTheme and discordProfile atomically
  state = applyTemplateToCustomizationState(state, nitroTpl);
  assert.equal(state.siteTheme.templateId, 'discord-nitro-prism');
  assert.equal(state.discordProfile.avatarDecoration, 'nitro-prism');

  // Sanitization drops invalid hex colors and invalid decoration IDs
  const sanitized = sanitizeCustomizationState({
    siteTheme: {
      templateId: 'unknown-tpl',
      bgColor: 'not-a-color',
      accentColor: '#123456',
      glowIntensity: 'hyper',
    },
    discordProfile: {
      avatarDecoration: 'hacked-ring',
      badges: ['nitro-stylist', 'non-existent-badge'],
    },
  });
  assert.equal(sanitized.siteTheme.templateId, 'soraka-obsidian');
  assert.equal(sanitized.siteTheme.bgColor, '#050508');
  assert.equal(sanitized.siteTheme.accentColor, '#123456');
  assert.equal(sanitized.discordProfile.avatarDecoration, 'none');
  assert.deepEqual(sanitized.discordProfile.badges, ['nitro-stylist']);

  // Ad revenue estimation and network config sanitization
  assert.equal(computeAdRevenueEstimateUsd(2000, 4.5), 9);
  const sanitizedAdCfg = sanitizeAdNetworkConfig({
    countdownSeconds: 999,
    ecpmUsd: 12.5,
    adsensePublisherId: 'ca-pub-123456<script>',
    directAdUrl: 'javascript:alert(1)',
  });
  assert.equal(sanitizedAdCfg.countdownSeconds, 45);
  assert.equal(sanitizedAdCfg.ecpmUsd, 12.5);
  assert.equal(sanitizedAdCfg.adsensePublisherId, 'ca-pub-123456script');
  assert.equal(sanitizedAdCfg.directAdUrl, '');
});

test('offlineChapters caches chapters locally, manages key indexing, and supports removal', async () => {
  const memoryStore: Record<string, string> = {};
  if (typeof globalThis.localStorage === 'undefined') {
    (globalThis as any).localStorage = {
      getItem: (k: string) => memoryStore[k] || null,
      setItem: (k: string, v: string) => {
        memoryStore[k] = String(v);
      },
      removeItem: (k: string) => {
        delete memoryStore[k];
      },
      clear: () => {
        for (const k of Object.keys(memoryStore)) delete memoryStore[k];
      },
    };
  }

  const dummyItem: any = {
    id: 'anilist-30013-One-Piece',
    title: 'One Piece',
    mediaType: 'Manga',
    origin: 'Japanese',
    coverUrl: 'https://example.com/one-piece.jpg',
  };

  const rec = await saveChapterOffline({
    item: dummyItem,
    chapterNumber: 1,
    chapterTitle: 'Romance Dawn',
    pages: ['https://example.com/p1.jpg', 'https://example.com/p2.jpg', 'blob:http://localhost/ephemeral'],
  });

  assert.equal(rec.chapterNumber, 1);
  assert.equal(rec.mediaId, 'anilist-30013-One-Piece');
  assert.equal(rec.pages.length, 2);
  assert.equal(rec.pages[0].startsWith('/api/manga/image?url='), true);
  assert.equal(isChapterSavedOffline('anilist-30013-One-Piece', 1), true);
  assert.equal(isChapterSavedOffline('anilist-30013-One-Piece', 2), false);
  assert.equal(canReadChapterOffline('anilist-30013-One-Piece', 1, false), true);
  assert.equal(canReadChapterOffline('anilist-30013-One-Piece', 1, true), false);
  assert.equal(canReadChapterOffline('anilist-30013-One-Piece', 2, false), false);
  assert.equal(hasOfflineChaptersAccess(false), true);
  assert.equal(hasOfflineChaptersAccess(true), false);
  assert.equal(listOfflineChapters().length, 1);

  await removeOfflineChapter('anilist-30013-One-Piece', 1);
  assert.equal(isChapterSavedOffline('anilist-30013-One-Piece', 1), false);
  assert.equal(hasOfflineChaptersAccess(false), false);
  assert.equal(listOfflineChapters().length, 0);
});

test('progressive artwork resolver handles Oujisama Romaji spelling, strips episode prefixes, and rejects unrelated posters', () => {
  assert.equal(isBlockedSourceImageUrl('https://otakudesu.blog/wp-content/uploads/2026/10/159518.jpg'), true);
  assert.equal(isBlockedSourceImageUrl('https://media.kitsu.app/anime/51007/poster_image/large.jpeg'), false);

  assert.equal(cleanEpisodeTitleForArtworkLookup('Ep 1: 1 Oktober, 2026'), '');
  assert.equal(
    cleanEpisodeTitleForArtworkLookup('Shin Tennis no Oujisama: U-17 World Cup - Kesshou Member Ketteisen Episode 1'),
    'Shin Tennis no Oujisama: U-17 World Cup - Kesshou Member Ketteisen'
  );

  const queries = buildProgressiveTitleQueries(
    'Shin Tennis no Oujisama: U-17 World Cup - Kesshou Member Ketteisen'
  );
  assert.equal(queries.includes('Shin Tennis no Ouji-sama: U-17 World Cup - Kesshou Member Ketteisen'), true);
  assert.equal(queries.includes('Shin Tennis no Oujisama: U-17 World Cup'), true);

  const candidates = [
    { id: 'wrong', titles: ['Naruto Shippuden', 'NARUTO'] },
    {
      id: 'kitsu-51007',
      titles: [
        'Shin Tennis no Ouji-sama: U-17 WORLD CUP Kesshou Member Ketteisen',
        'The Prince of Tennis II U-17 WORLD CUP Final Member Selection Match',
      ],
    },
  ];
  const matched = pickBestArtworkCandidate(
    'Shin Tennis no Oujisama: U-17 World Cup - Kesshou Member Ketteisen',
    candidates,
    (c) => c.titles,
    48
  );
  assert.equal(matched?.item.id, 'kitsu-51007');
  assert.equal(matched && matched.score >= 95, true);

  const rejectedWrongOnly = pickBestArtworkCandidate(
    'Saijo no Osewa',
    [{ id: 'unrelated', titles: ['Dragon Ball Super', 'One Piece'] }],
    (c) => c.titles,
    48
  );
  assert.equal(rejectedWrongOnly, null);
});

test('soraka.tv APK v2.1.1 supports bundled brand logo, native fullscreen VTT subtitles, MangaDex cover Referer proxy, doujinshi spam filtering, AniSkip exact intro/outro, universal alias expansion, broken Blogger iframe rejection, Oploverz Full-HD anime, WeebCentral/MangaDex English Full-HD manga, real brand splash logo, and 100+ language translation', () => {
  const apkDir = path.resolve(process.cwd(), 'soraka.tv APK');
  const apkBinary = path.join(apkDir, 'soraka.tv.apk');
  const fallbackAsset = path.join(apkDir, 'app/src/main/assets/fallback.html');
  const bundledIndex = path.join(apkDir, 'app/src/main/assets/webapp/index.html');
  const splashLogoAsset = path.join(apkDir, 'app/src/main/res/drawable-nodpi/soraka_brand_logo.png');
  const fallbackLogoAsset = path.join(apkDir, 'app/src/main/assets/soraka_brand_logo.png');
  const fallbackHtml = fs.readFileSync(fallbackAsset, 'utf8');
  const topNavSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/TopNav.tsx'),
    'utf8'
  );
  const activityMainXml = fs.readFileSync(
    path.join(apkDir, 'app/src/main/res/layout/activity_main.xml'),
    'utf8'
  );
  const localServerSrc = fs.readFileSync(
    path.join(apkDir, 'app/src/main/java/tv/soraka/app/SorakaLocalServer.kt'),
    'utf8'
  );
  const netSecCfg = fs.readFileSync(
    path.join(apkDir, 'app/src/main/res/xml/network_security_config.xml'),
    'utf8'
  );
  const mainActivity = fs.readFileSync(
    path.join(apkDir, 'app/src/main/java/tv/soraka/app/MainActivity.kt'),
    'utf8'
  );
  const authModalSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/AuthGateModal.tsx'),
    'utf8'
  );
  const buildGradle = fs.readFileSync(path.join(apkDir, 'app/build.gradle.kts'), 'utf8');
  const config = JSON.parse(fs.readFileSync(path.join(apkDir, 'soraka.config.json'), 'utf8'));

  assert.equal(fs.existsSync(apkBinary), true);
  assert.equal(fs.statSync(apkBinary).size > 5_000_000, true);
  assert.equal(fs.existsSync(fallbackAsset), true);
  assert.equal(fs.existsSync(fallbackLogoAsset), true);
  assert.equal(fallbackHtml.includes('soraka_brand_logo.png'), true);
  assert.equal(fallbackHtml.includes('<div class="logo">S</div>'), false);
  assert.equal(topNavSrc.includes('soraka-brand-logo.png'), true);
  assert.equal(fs.existsSync(bundledIndex), true);
  assert.equal(fs.existsSync(splashLogoAsset), true);
  assert.equal(activityMainXml.includes('@drawable/soraka_brand_logo'), true);
  assert.equal(activityMainXml.includes('android:text="S"'), false);
  assert.equal(config.versionName, '2.1.1');
  assert.equal(config.versionCode, 13);
  assert.equal(buildGradle.includes('versionName = "2.1.1"'), true);
  assert.equal(buildGradle.includes('versionCode = 13'), true);
  assert.equal(netSecCfg.includes('127.0.0.1'), true);
  assert.equal(localServerSrc.includes('class SorakaLocalServer'), true);
  assert.equal(localServerSrc.includes('expandTitleVariants'), true);
  assert.equal(localServerSrc.includes('isBloggerVideoEmbedUrl'), true);
  assert.equal(localServerSrc.includes('isMangaDex -> "https://mangadex.org/"'), true);
  assert.equal(localServerSrc.includes('Access-Control-Allow-Private-Network: true'), true);
  assert.equal(localServerSrc.includes('/api/home-feed'), true);
  assert.equal(localServerSrc.includes('/api/anime/skip-times'), true);
  assert.equal(localServerSrc.includes('searchOploverz'), true);
  assert.equal(localServerSrc.includes('queryWeebCentralSearch'), true);
  assert.equal(localServerSrc.includes('/api/image-proxy'), true);
  assert.equal(localServerSrc.includes('/api/subtitles/search'), true);
  assert.equal(localServerSrc.includes('/api/subtitles/fetch'), true);
  assert.equal(localServerSrc.includes('/api/subtitles/translate'), true);
  assert.equal(localServerSrc.includes('queryShikimori'), true);
  assert.equal(localServerSrc.includes('path.startsWith("/api/admin/")'), true);
  assert.equal(mainActivity.includes('launchStandaloneApp'), true);
  assert.equal(mainActivity.includes('interceptStandaloneRequest'), true);
  assert.equal(mainActivity.includes('ServiceWorkerController'), true);
  assert.equal(mainActivity.includes('isStandaloneMode'), true);
  assert.equal(mainActivity.includes('setRequestedWithHeaderOriginAllowList'), true);
  assert.equal(mainActivity.includes('newChooseAccountIntent'), true);
  assert.equal(mainActivity.includes('getDeviceGoogleEmail'), true);
  assert.equal(mainActivity.includes('pickPhoneGoogleAccount'), true);
  assert.equal(mainActivity.includes('SorakaLocalServer'), true);
  assert.equal(mainActivity.includes('onReceivedHttpError'), true);
  assert.equal(mainActivity.includes('onRenderProcessGone'), true);
  assert.equal(mainActivity.includes('SorakaBridge'), true);
  assert.equal(mainActivity.includes('buildCleanUserAgent'), true);
  assert.equal(mainActivity.includes('file:///android_asset/fallback.html'), true);
  // AuthGateModal supports Continue with Google, Auto Phone Google Login, Sign In, and Create Account
  assert.equal(authModalSrc.includes('signInWithGoogle'), true);
  assert.equal(authModalSrc.includes('signInWithPhoneGoogleAccount'), true);
  assert.equal(authModalSrc.includes('signInWithEmail'), true);
  assert.equal(authModalSrc.includes('signUpWithEmail'), true);
});

