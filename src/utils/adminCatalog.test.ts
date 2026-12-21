import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAdminOverridesToItems,
  buildMediaItemFromOverride,
  findOverrideByTitle,
  isSafeAdminExternalUrl,
  sanitizeAdminCatalogOverride,
  type AdminCatalogOverride,
} from './adminCatalog.ts';
import type { MediaItem } from '../types/media.ts';

function makeMedia(overrides: Partial<MediaItem> = {}): MediaItem {
  return {
    id: overrides.id || 'm-1',
    title: overrides.title || 'Sample Anime',
    mediaType: overrides.mediaType || 'Anime',
    origin: overrides.origin || 'Japanese',
    year: overrides.year || 2024,
    status: 'Ongoing',
    studioOrAuthor: 'Studio',
    rating: 8,
    ratingCount: 100,
    popularity: 100,
    genres: ['Ecchi'],
    synopsis: 'Test synopsis',
    coverUrl: 'https://example.com/c.jpg',
    bannerUrl: 'https://example.com/b.jpg',
    audioLanguages: ['Japanese'],
    subtitleLanguages: ['English'],
    resolutions: ['1080p'],
    episodeCount: 12,
    chapterCount: 0,
    sourceLabel: 'Test Source',
    ...overrides,
  };
}

test('isSafeAdminExternalUrl accepts https and blocks javascript/data/local hosts', () => {
  assert.equal(isSafeAdminExternalUrl('https://cdn.example.com/video.m3u8'), true);
  assert.equal(isSafeAdminExternalUrl('/api/video-proxy?url=abc'), true);
  assert.equal(isSafeAdminExternalUrl(''), true);
  assert.equal(isSafeAdminExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeAdminExternalUrl('data:text/html,<script>'), false);
  assert.equal(isSafeAdminExternalUrl('http://127.0.0.1:8080/internal'), false);
  assert.equal(isSafeAdminExternalUrl('http://192.168.1.5/stream.mp4'), false);
});

test('sanitizeAdminCatalogOverride validates fields and drops unsafe URLs', () => {
  const ov = sanitizeAdminCatalogOverride(
    {
      title: '  Seitokai ni mo Ana wa Aru!  ',
      mediaType: 'Anime',
      origin: 'Japanese',
      policy: 'mature_only',
      coverUrl: 'javascript:bad()',
      customStreamUrl: 'https://cdn.example.com/ep1.m3u8',
      genres: ['Ecchi', 'Comedy'],
    },
    'mashiyatuse@gmail.com'
  );
  assert.ok(ov);
  assert.equal(ov.title, 'Seitokai ni mo Ana wa Aru!');
  assert.equal(ov.policy, 'mature_only');
  assert.equal(ov.coverUrl, undefined);
  assert.equal(ov.customStreamUrl, 'https://cdn.example.com/ep1.m3u8');
  assert.equal(ov.updatedBy, 'mashiyatuse@gmail.com');
});

test('applyAdminOverridesToItems enforces blocked, hidden, mature_only, and featured', () => {
  const items = [
    makeMedia({ id: 'a1', title: 'Blocked Show' }),
    makeMedia({ id: 'a2', title: 'Hidden Show' }),
    makeMedia({ id: 'a3', title: 'Mature Only Show' }),
    makeMedia({ id: 'a4', title: 'Regular Show' }),
    makeMedia({ id: 'a5', title: 'Featured Show' }),
  ];
  const overrides: Record<string, AdminCatalogOverride> = {
    a1: {
      mediaId: 'a1',
      title: 'Blocked Show',
      mediaType: 'Anime',
      origin: 'Japanese',
      policy: 'blocked',
      updatedAtMs: 1,
      updatedBy: 'admin',
    },
    a2: {
      mediaId: 'a2',
      title: 'Hidden Show',
      mediaType: 'Anime',
      origin: 'Japanese',
      policy: 'hidden',
      updatedAtMs: 1,
      updatedBy: 'admin',
    },
    a3: {
      mediaId: 'a3',
      title: 'Mature Only Show',
      mediaType: 'Anime',
      origin: 'Japanese',
      policy: 'mature_only',
      updatedAtMs: 1,
      updatedBy: 'admin',
    },
    a5: {
      mediaId: 'a5',
      title: 'Featured Show',
      mediaType: 'Anime',
      origin: 'Japanese',
      policy: 'featured',
      updatedAtMs: 1,
      updatedBy: 'admin',
    },
  };

  const sfw = applyAdminOverridesToItems(items, overrides, 'sfw');
  assert.deepEqual(
    sfw.map((x) => x.id),
    ['a5', 'a4']
  );

  const mature = applyAdminOverridesToItems(items, overrides, 'mature');
  assert.deepEqual(
    mature.map((x) => x.id),
    ['a5', 'a3', 'a4']
  );

  const adminView = applyAdminOverridesToItems(items, overrides, 'admin');
  assert.equal(adminView.length, 5);
});

test('findOverrideByTitle and buildMediaItemFromOverride work for manual titles', () => {
  const ov = sanitizeAdminCatalogOverride(
    {
      title: 'My Custom Ecchi Series',
      mediaType: 'Manga',
      origin: 'Japanese',
      policy: 'mature_only',
      isManual: true,
      genres: ['Ecchi', 'Romance'],
      customChapterUrl: 'https://example.com/ch1',
    },
    'admin'
  )!;
  const found = findOverrideByTitle('my custom ecchi series', { [ov.mediaId]: ov });
  assert.equal(found?.mediaId, ov.mediaId);

  const media = buildMediaItemFromOverride(ov);
  assert.equal(media.mediaType, 'Manga');
  assert.equal(media.chapterCount, 1);
  assert.equal(media.externalUrl, 'https://example.com/ch1');
});

test('toPublicCatalogOverride strips admin email and internal note', async () => {
  const { toPublicCatalogOverride } = await import('./adminCatalog.ts');
  const clean = toPublicCatalogOverride({
    mediaId: 'm-99',
    title: 'Public Show',
    mediaType: 'Anime',
    origin: 'Japanese',
    policy: 'public',
    note: 'internal secret note',
    updatedAtMs: 123,
    updatedBy: 'mashiyatuse@gmail.com',
  });
  assert.equal(clean.updatedBy, 'staff');
  assert.equal('note' in clean, false);
  assert.equal(clean.title, 'Public Show');
});

test('applyCatalogRealtimeEvent is idempotent across init, update, and remove', async () => {
  const { applyCatalogRealtimeEvent } = await import('./adminCatalog.ts');
  const ov: AdminCatalogOverride = {
    mediaId: 'ani-7',
    title: 'Live Added Title',
    mediaType: 'Anime',
    origin: 'Japanese',
    policy: 'featured',
    updatedAtMs: 500,
    updatedBy: 'staff',
  };

  let state = applyCatalogRealtimeEvent({}, {
    type: 'catalog:init',
    version: 1,
    timestamp: 100,
    overrides: {},
  });
  assert.deepEqual(state, {});

  state = applyCatalogRealtimeEvent(state, {
    type: 'catalog:override_updated',
    version: 2,
    timestamp: 500,
    override: ov,
  });
  assert.equal(state['ani-7']?.title, 'Live Added Title');

  // Duplicate event returns the exact same reference (idempotent no-op)
  const dup = applyCatalogRealtimeEvent(state, {
    type: 'catalog:override_updated',
    version: 2,
    timestamp: 500,
    override: ov,
  });
  assert.equal(dup, state);

  // Removing nonexistent ID returns the exact same reference
  const noopRemove = applyCatalogRealtimeEvent(state, {
    type: 'catalog:override_removed',
    version: 3,
    timestamp: 600,
    mediaId: 'missing-id',
  });
  assert.equal(noopRemove, state);

  const removed = applyCatalogRealtimeEvent(state, {
    type: 'catalog:override_removed',
    version: 4,
    timestamp: 700,
    mediaId: 'ani-7',
  });
  assert.equal(removed['ani-7'], undefined);
});

test('applyLiveCatalogToFeed injects new public/featured/mature items live and hides removed ones', async () => {
  const { applyLiveCatalogToFeed } = await import('./adminCatalog.ts');
  const baseItems = [
    makeMedia({ id: 'base-1', title: 'Base Anime', mediaType: 'Anime' }),
    makeMedia({ id: 'base-2', title: 'To Hide', mediaType: 'Anime' }),
  ];

  const overrides: Record<string, AdminCatalogOverride> = {
    'base-2': {
      mediaId: 'base-2',
      title: 'To Hide',
      mediaType: 'Anime',
      origin: 'Japanese',
      policy: 'hidden',
      updatedAtMs: 10,
      updatedBy: 'staff',
    },
    'new-pub': {
      mediaId: 'new-pub',
      title: 'Brand New Anime',
      mediaType: 'Anime',
      origin: 'Japanese',
      policy: 'featured',
      updatedAtMs: 20,
      updatedBy: 'staff',
    },
    'new-18': {
      mediaId: 'new-18',
      title: 'Late Night Exclusive',
      mediaType: 'Anime',
      origin: 'Japanese',
      policy: 'mature_only',
      isAdult: true,
      updatedAtMs: 30,
      updatedBy: 'staff',
    },
    'new-manga': {
      mediaId: 'new-manga',
      title: 'Brand New Manga',
      mediaType: 'Manga',
      origin: 'Japanese',
      policy: 'public',
      updatedAtMs: 40,
      updatedBy: 'staff',
    },
  };

  const sfwAnime = applyLiveCatalogToFeed(baseItems, overrides, 'sfw', { kindFilter: 'anime' });
  assert.deepEqual(
    sfwAnime.map((i) => i.id),
    ['new-pub', 'base-1']
  );

  const matureAnime = applyLiveCatalogToFeed(baseItems, overrides, 'mature', { kindFilter: 'anime' });
  assert.deepEqual(
    matureAnime.map((i) => i.id),
    ['new-pub', 'new-18', 'base-1']
  );

  const sfwManga = applyLiveCatalogToFeed([], overrides, 'sfw', { kindFilter: 'manga' });
  assert.deepEqual(
    sfwManga.map((i) => i.id),
    ['new-manga']
  );
});

