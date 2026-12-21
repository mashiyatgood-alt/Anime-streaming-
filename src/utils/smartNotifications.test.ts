import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildNotificationDeepLink,
  buildSmartEngagementCandidates,
  DEFAULT_NOTIFICATION_PREFS,
  getDayKey,
  isWithinQuietHours,
  recordDelivery,
  sanitizeBroadcastNotification,
  sanitizeNotificationPrefs,
  selectNextDeliverableNotification,
} from './smartNotifications.ts';
import type { MediaItem } from '../types/media';

const SAMPLE_ANIME: MediaItem = {
  id: 'solo-leveling',
  title: 'Solo Leveling',
  mediaType: 'Anime',
  origin: 'Korean',
  year: 2025,
  rating: 8.9,
  ratingCount: 1000,
  genres: ['Action', 'Fantasy'],
  synopsis: 'Shadow monarch rises.',
  coverUrl: 'https://example.com/solo.jpg',
  status: 'Ongoing',
  episodeCount: 12,
  audioLanguages: ['Japanese'],
  subtitleLanguages: ['English'],
  resolutions: ['1080p'],
  studioOrAuthor: 'A-1 Pictures',
  popularity: 95000,
  bannerUrl: 'https://example.com/solo-banner.jpg',
  chapterCount: 0,
  sourceLabel: 'AniList',
};

test('isWithinQuietHours handles overnight wrap and same-hour disable', () => {
  assert.equal(isWithinQuietHours(23, 23, 8), true);
  assert.equal(isWithinQuietHours(2, 23, 8), true);
  assert.equal(isWithinQuietHours(7, 23, 8), true);
  assert.equal(isWithinQuietHours(8, 23, 8), false);
  assert.equal(isWithinQuietHours(19, 23, 8), false);
  assert.equal(isWithinQuietHours(12, 10, 14), true);
  assert.equal(isWithinQuietHours(15, 10, 14), false);
  assert.equal(isWithinQuietHours(2, 0, 0), false);
});

test('buildNotificationDeepLink builds safe web and Android soraka:// links', () => {
  assert.deepEqual(
    buildNotificationDeepLink({ mediaId: 'one-piece', episodeNumber: 1122 }),
    {
      web: '/?media=one-piece&ep=1122',
      android: 'soraka://open?media=one-piece&ep=1122',
    }
  );
  assert.deepEqual(
    buildNotificationDeepLink({ customPath: '/mature' }),
    { web: '/mature', android: 'soraka://open/mature' }
  );
});

test('sanitizeNotificationPrefs enforces daily caps and valid hours', () => {
  const clean = sanitizeNotificationPrefs({
    enabled: true,
    maxPerDay: 99,
    quietStartHour: -5,
    quietEndHour: 40,
    lang: 'bn',
    categories: { trending_pick: false },
  });
  assert.equal(clean.maxPerDay, 5);
  assert.equal(clean.quietStartHour, 0);
  assert.equal(clean.quietEndHour, 23);
  assert.equal(clean.lang, 'bn');
  assert.equal(clean.categories.trending_pick, false);
  assert.equal(clean.categories.live_release, true);
});

test('buildSmartEngagementCandidates generates Bengali and English hooks for all types', () => {
  const now = new Date('2026-12-21T19:00:00').getTime();
  const candidates = buildSmartEngagementCandidates({
    locale: 'bn',
    library: {
      'solo-leveling': {
        userId: 'u1',
        mediaId: 'solo-leveling',
        title: 'Solo Leveling',
        mediaType: 'Anime',
        origin: 'Korean',
        genres: ['Action', 'Fantasy'],
        coverUrl: SAMPLE_ANIME.coverUrl,
        isFavorite: true,
        isLiked: true,
        watchlistStatus: 'Watching',
        updatedAtMs: now - 1000,
      },
    },
    progress: {
      'solo-leveling': {
        userId: 'u1',
        mediaId: 'solo-leveling',
        title: 'Solo Leveling',
        mediaType: 'Anime',
        origin: 'Korean',
        genres: ['Action', 'Fantasy'],
        coverUrl: SAMPLE_ANIME.coverUrl,
        episodeNumber: 5,
        totalEpisodes: 12,
        timestampSeconds: 600,
        durationSeconds: 1440,
        chapterNumber: 0,
        pageNumber: 0,
        totalPages: 0,
        percentComplete: 55,
        bookmarkNote: '',
        updatedAtMs: now - 5000,
      },
    },
    scheduleEntries: [
      {
        id: 'sch-1',
        mediaItem: SAMPLE_ANIME,
        episodeNumber: 6,
        airingAtMs: now + 60_000,
        dayKey: 'Mon',
        countdownLabel: 'In 1m',
      },
    ],
    trendingItems: [SAMPLE_ANIME],
    broadcasts: [
      {
        id: 'bc-1',
        title: 'নতুন আপডেট লাইভ!',
        body: 'এখনই অ্যাপে দেখুন।',
        category: 'broadcast',
        deepLink: '/',
        targetLang: 'all',
        createdAtMs: now,
        createdBy: 'admin',
      },
    ],
    nowMs: now,
  });

  const cats = new Set(candidates.map((c) => c.category));
  assert.equal(cats.has('broadcast'), true);
  assert.equal(cats.has('live_release'), true);
  assert.equal(cats.has('continue_watching'), true);
  assert.equal(cats.has('trending_pick'), true);
});

test('selectNextDeliverableNotification obeys quiet hours, daily caps, cooldowns, and dedup', () => {
  const daytimeMs = new Date('2026-12-21T19:00:00').getTime();
  const nightMs = new Date('2026-12-21T02:00:00').getTime();
  const candidates = buildSmartEngagementCandidates({
    locale: 'en',
    library: {},
    progress: {},
    scheduleEntries: [],
    trendingItems: [SAMPLE_ANIME],
    broadcasts: [
      {
        id: 'bc-top',
        title: 'Live Drop',
        body: 'New episode streaming now.',
        category: 'broadcast',
        deepLink: '/?media=solo-leveling&ep=1',
        targetLang: 'all',
        createdAtMs: daytimeMs,
        createdBy: 'admin',
      },
    ],
    nowMs: daytimeMs,
  });

  // Quiet hours block
  const blockedNight = selectNextDeliverableNotification({
    candidates,
    prefs: DEFAULT_NOTIFICATION_PREFS,
    deliveryState: { dayKey: getDayKey(nightMs), sentToday: 0, deliveredIds: [], lastSentAtMs: 0 },
    nowMs: nightMs,
  });
  assert.equal(blockedNight, null);

  // Daytime picks high-priority broadcast first
  const picked = selectNextDeliverableNotification({
    candidates,
    prefs: DEFAULT_NOTIFICATION_PREFS,
    deliveryState: { dayKey: getDayKey(daytimeMs), sentToday: 0, deliveredIds: [], lastSentAtMs: 0 },
    nowMs: daytimeMs,
  });
  assert.equal(picked?.id, 'bc-bc-top');

  // Cooldown blocks immediate second push
  const after1 = recordDelivery(
    { dayKey: getDayKey(daytimeMs), sentToday: 0, deliveredIds: [], lastSentAtMs: 0 },
    picked!.id,
    daytimeMs
  );
  assert.equal(
    selectNextDeliverableNotification({
      candidates,
      prefs: DEFAULT_NOTIFICATION_PREFS,
      deliveryState: after1,
      nowMs: daytimeMs + 5 * 60_000,
    }),
    null
  );

  // After cooldown, dedup skips bc-bc-top and picks trending_pick
  const picked2 = selectNextDeliverableNotification({
    candidates,
    prefs: DEFAULT_NOTIFICATION_PREFS,
    deliveryState: after1,
    nowMs: daytimeMs + 30 * 60_000,
  });
  assert.equal(picked2?.category, 'trending_pick');

  // Daily cap blocks further alerts
  const capped = selectNextDeliverableNotification({
    candidates,
    prefs: { ...DEFAULT_NOTIFICATION_PREFS, maxPerDay: 1 },
    deliveryState: after1,
    nowMs: daytimeMs + 60 * 60_000,
  });
  assert.equal(capped, null);
});

test('sanitizeBroadcastNotification validates fields and blocks unsafe deep links', () => {
  assert.equal(sanitizeBroadcastNotification({ title: '', body: 'x' }), null);
  const clean = sanitizeBroadcastNotification({
    title: '  New Drop  ',
    body: '  Watch Ep 1 now!  ',
    deepLink: 'javascript:alert(1)',
    mediaId: 'one-piece',
    episodeNumber: 1,
    imageUrl: 'http://insecure.example.com/x.png',
    targetLang: 'bn',
  });
  assert.ok(clean);
  assert.equal(clean!.title, 'New Drop');
  assert.equal(clean!.deepLink, '/?media=one-piece&ep=1');
  assert.equal(clean!.imageUrl, undefined);
  assert.equal(clean!.targetLang, 'bn');
});
