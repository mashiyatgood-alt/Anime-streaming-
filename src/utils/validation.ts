import type { MediaOrigin, MediaType } from '../types/media';

// Mirrors firebase-blueprint.json constants synchronously
export const BLUEPRINT_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX: 128,
  DISPLAY_NAME_MAX: 80,
  TITLE_MAX: 200,
  URL_MAX: 600,
  PHOTO_URL_MAX: 500,
  COMMENT_MAX: 1200,
  BOOKMARK_NOTE_MAX: 240,
  GENRES_MAX: 8,
  FAVORITE_GENRES_MAX: 12,
  RATING_MIN: 1,
  RATING_MAX: 10,
} as const;

export function normalizeMediaId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, BLUEPRINT_LIMITS.ID_MAX);
  return cleaned.length > 0 ? cleaned : 'item-unknown';
}

export function isValidEntityId(id: string): boolean {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= BLUEPRINT_LIMITS.ID_MAX &&
    BLUEPRINT_LIMITS.ID_PATTERN.test(id)
  );
}

export function clampText(value: string, maxLength: number): string {
  return String(value || '').trim().slice(0, maxLength);
}

export function clampGenres(genres: string[], maxItems: number = BLUEPRINT_LIMITS.GENRES_MAX): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const g of genres) {
    const clean = clampText(g, 48);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= maxItems) break;
    }
  }
  return out;
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function coerceMediaType(value: string): MediaType {
  if (value === 'Comic') return 'Manga';
  const valid: MediaType[] = ['Anime', 'Manga', 'Manhwa', 'Manhua', 'Donghua', 'Movie'];
  return valid.includes(value as MediaType) ? (value as MediaType) : 'Anime';
}

export function coerceOrigin(value: string): MediaOrigin {
  const valid: MediaOrigin[] = ['Japanese', 'Chinese', 'Korean', 'English', 'Global'];
  return valid.includes(value as MediaOrigin) ? (value as MediaOrigin) : 'Japanese';
}

export interface ReviewValidationResult {
  valid: boolean;
  error?: string;
  sanitized?: {
    rating: number;
    comment: string;
    spoiler: boolean;
  };
}

export function validateReviewInput(
  rating: number,
  comment: string,
  spoiler: boolean
): ReviewValidationResult {
  const cleanComment = String(comment || '').trim();
  if (!cleanComment) {
    return { valid: false, error: 'Please write a short review or comment before posting.' };
  }
  if (cleanComment.length > BLUEPRINT_LIMITS.COMMENT_MAX) {
    return {
      valid: false,
      error: `Comment must be ${BLUEPRINT_LIMITS.COMMENT_MAX} characters or fewer.`,
    };
  }
  if (!Number.isFinite(rating) || rating < BLUEPRINT_LIMITS.RATING_MIN || rating > BLUEPRINT_LIMITS.RATING_MAX) {
    return { valid: false, error: 'Rating must be between 1 and 10.' };
  }
  return {
    valid: true,
    sanitized: {
      rating: Math.round(rating),
      comment: cleanComment,
      spoiler: Boolean(spoiler),
    },
  };
}

export type ManagedUserProvider =
  | 'google'
  | 'email'
  | 'android_google'
  | 'local_email'
  | 'admin_added';

export type ManagedUserPlatform = 'web' | 'mobile_web' | 'android_apk';

export interface ManagedUserSyncRecord {
  uid?: string;
  email: string;
  displayName: string;
  photoUrl?: string;
  provider?: ManagedUserProvider;
  platform?: ManagedUserPlatform;
  tier: 'free' | 'vip' | 'ultimate';
  status: 'active' | 'whitelisted' | 'blocked' | 'banned';
  role: 'super_admin' | 'admin' | 'moderator' | 'staff' | 'member';
  lastSeenMs: number;
  isOnline?: boolean;
  note?: string;
  source?: 'cloud' | 'server' | 'both';
}

const VALID_PROVIDERS: ReadonlySet<string> = new Set([
  'google',
  'email',
  'android_google',
  'local_email',
  'admin_added',
]);

const VALID_PLATFORMS: ReadonlySet<string> = new Set(['web', 'mobile_web', 'android_apk']);

export function coerceManagedProvider(
  value?: string | null,
  fallback: ManagedUserProvider = 'email'
): ManagedUserProvider {
  const clean = String(value || '').trim().toLowerCase();
  return VALID_PROVIDERS.has(clean) ? (clean as ManagedUserProvider) : fallback;
}

export function coerceManagedPlatform(
  value?: string | null,
  fallback: ManagedUserPlatform = 'web'
): ManagedUserPlatform {
  const clean = String(value || '').trim().toLowerCase();
  return VALID_PLATFORMS.has(clean) ? (clean as ManagedUserPlatform) : fallback;
}

/**
 * Deterministic Firestore-safe document ID derived from an email address
 * for admin-added or server-mirrored users that do not yet have a Firebase UID.
 */
export function emailToManagedUserId(rawEmail: string): string {
  const normalized = String(rawEmail || '').trim().toLowerCase();
  const slug = normalized
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);

  // 32-bit FNV-1a hash prevents collisions between emails with similar prefixes
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  const hashHex = hash.toString(16).padStart(8, '0');
  return `u-${slug || 'member'}-${hashHex}`.slice(0, 80);
}

export function detectClientPlatform(): ManagedUserPlatform {
  try {
    if (typeof window !== 'undefined' && (window as any)?.SorakaAndroid) {
      return 'android_apk';
    }
    const ua = typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '';
    if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) {
      return 'mobile_web';
    }
  } catch {
    // Fallback to web
  }
  return 'web';
}

const TIER_RANK: Record<ManagedUserSyncRecord['tier'], number> = {
  free: 0,
  vip: 1,
  ultimate: 2,
};

const ROLE_RANK: Record<ManagedUserSyncRecord['role'], number> = {
  member: 0,
  staff: 1,
  moderator: 2,
  admin: 3,
  super_admin: 4,
};

const STATUS_PRIORITY: Record<ManagedUserSyncRecord['status'], number> = {
  active: 0,
  whitelisted: 1,
  blocked: 2,
  banned: 3,
};

const ONLINE_WINDOW_MS = 5 * 60 * 1000;

/**
 * Merges Firestore cloud managed users with Express server managed users.
 * Deduplicates case-insensitively by email, preserves real Firebase UIDs,
 * picks the most recent activity timestamp, and preserves elevated moderation states.
 */
export function mergeManagedUsers(
  cloudUsers: ManagedUserSyncRecord[],
  serverUsers: ManagedUserSyncRecord[],
  nowMs: number = Date.now()
): ManagedUserSyncRecord[] {
  const byEmail = new Map<string, ManagedUserSyncRecord>();

  const ingest = (entry: ManagedUserSyncRecord, origin: 'cloud' | 'server') => {
    const email = String(entry?.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) return;

    const existing = byEmail.get(email);
    const entryLastSeen = Number(entry.lastSeenMs) || 0;

    if (!existing) {
      byEmail.set(email, {
        ...entry,
        email,
        displayName: clampText(entry.displayName || email.split('@')[0], BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
        lastSeenMs: entryLastSeen,
        isOnline: Boolean(entry.isOnline) || (entryLastSeen > 0 && nowMs - entryLastSeen < ONLINE_WINDOW_MS),
        source: origin,
      });
      return;
    }

    const entryUid = typeof entry.uid === 'string' ? entry.uid : '';
    const preferIncomingUid =
      entryUid.length > 0 &&
      (!existing.uid || (existing.uid.startsWith('u-') && !entryUid.startsWith('u-')));

    const lastSeenMs = Math.max(existing.lastSeenMs || 0, entryLastSeen);
    const newerIsIncoming = entryLastSeen >= (existing.lastSeenMs || 0);

    // Cloud record is authoritative for moderation state when both exist,
    // except if one side has an explicitly higher moderation action (ban/block/vip/staff).
    const pickTier =
      origin === 'cloud' && existing.source === 'server'
        ? TIER_RANK[entry.tier] >= TIER_RANK[existing.tier]
          ? entry.tier
          : existing.tier
        : TIER_RANK[entry.tier] > TIER_RANK[existing.tier]
          ? entry.tier
          : existing.tier;

    const pickRole =
      ROLE_RANK[entry.role] > ROLE_RANK[existing.role] ? entry.role : existing.role;

    const pickStatus =
      STATUS_PRIORITY[entry.status] > STATUS_PRIORITY[existing.status]
        ? entry.status
        : existing.status;

    const pickProvider =
      entry.provider && entry.provider !== 'admin_added'
        ? newerIsIncoming || !existing.provider || existing.provider === 'admin_added'
          ? entry.provider
          : existing.provider
        : existing.provider || entry.provider;

    const pickPlatform =
      entry.platform && (newerIsIncoming || !existing.platform)
        ? entry.platform
        : existing.platform || entry.platform;

    byEmail.set(email, {
      uid: preferIncomingUid ? entry.uid : existing.uid,
      email,
      displayName:
        (newerIsIncoming ? entry.displayName : existing.displayName) ||
        existing.displayName ||
        entry.displayName ||
        email.split('@')[0],
      photoUrl: entry.photoUrl || existing.photoUrl || '',
      provider: pickProvider,
      platform: pickPlatform,
      tier: pickTier,
      status: pickStatus,
      role: pickRole,
      lastSeenMs,
      isOnline:
        Boolean(existing.isOnline) ||
        Boolean(entry.isOnline) ||
        (lastSeenMs > 0 && nowMs - lastSeenMs < ONLINE_WINDOW_MS),
      note: entry.note || existing.note || '',
      source: existing.source === origin ? origin : 'both',
    });
  };

  for (const u of cloudUsers) ingest(u, 'cloud');
  for (const u of serverUsers) ingest(u, 'server');

  return Array.from(byEmail.values()).sort((a, b) => (b.lastSeenMs || 0) - (a.lastSeenMs || 0));
}

export function parseEcpmValue(raw: string | number, fallback: number = 4.5): number {
  const parsed = typeof raw === 'number' ? raw : Number.parseFloat(String(raw).trim());
  if (!Number.isFinite(parsed)) return fallback;
  const clamped = Math.min(100, Math.max(0, parsed));
  return Math.round(clamped * 100) / 100;
}

