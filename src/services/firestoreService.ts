import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  LibraryEntry,
  ProgressEntry,
  ReviewEntry,
  SubscriptionTier,
  UserProfile,
  UserRole,
} from '../types/media';
import type { AdNetworkConfig, UserCustomizationState } from '../data/customizationTemplates';
import { sanitizeAdNetworkConfig, sanitizeCustomizationState } from '../utils/customization';
import {
  BLUEPRINT_LIMITS,
  clampGenres,
  clampNumber,
  clampText,
  coerceManagedPlatform,
  coerceManagedProvider,
  coerceMediaType,
  coerceOrigin,
  emailToManagedUserId,
  normalizeMediaId,
  parseEcpmValue,
  type ManagedUserPlatform,
  type ManagedUserProvider,
  type ManagedUserSyncRecord,
} from '../utils/validation';

export async function ensureUserDocuments(
  uid: string,
  displayName: string,
  email: string | null,
  photoUrl: string | null
): Promise<void> {
  const safeUid = normalizeMediaId(uid);
  const publicPath = `users/${safeUid}`;
  const privatePath = `users/${safeUid}/private/info`;

  try {
    const publicRef = doc(db, 'users', safeUid);
    const snap = await getDoc(publicRef);
    const cleanName = clampText(displayName || 'Soraka Viewer', BLUEPRINT_LIMITS.DISPLAY_NAME_MAX);
    const cleanPhoto = clampText(photoUrl || '', BLUEPRINT_LIMITS.PHOTO_URL_MAX);

    if (!snap.exists()) {
      await setDoc(publicRef, {
        uid: safeUid,
        displayName: cleanName,
        photoUrl: cleanPhoto,
        preferredAudio: 'Japanese',
        preferredSubtitle: 'English',
        preferredResolution: 'Auto',
        favoriteGenres: ['Action', 'Dark Fantasy'],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(publicRef, {
        displayName: cleanName,
        photoUrl: cleanPhoto,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, publicPath);
  }

  if (email) {
    try {
      const privateRef = doc(db, 'users', safeUid, 'private', 'info');
      const privateSnap = await getDoc(privateRef);
      const cleanEmail = clampText(email, 254);
      if (!privateSnap.exists()) {
        await setDoc(privateRef, {
          uid: safeUid,
          email: cleanEmail,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(privateRef, {
          email: cleanEmail,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, privatePath);
    }
  }
}

export async function updateUserPreferences(
  uid: string,
  profile: UserProfile
): Promise<void> {
  const safeUid = normalizeMediaId(uid);
  const path = `users/${safeUid}`;
  try {
    await updateDoc(doc(db, 'users', safeUid), {
      displayName: clampText(profile.displayName || 'Soraka Viewer', BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      photoUrl: clampText(profile.photoUrl || '', BLUEPRINT_LIMITS.PHOTO_URL_MAX),
      preferredAudio: profile.preferredAudio,
      preferredSubtitle: profile.preferredSubtitle,
      preferredResolution: profile.preferredResolution,
      favoriteGenres: clampGenres(profile.favoriteGenres, BLUEPRINT_LIMITS.FAVORITE_GENRES_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function upsertLibraryEntry(
  uid: string,
  entry: LibraryEntry,
  existsInCloud: boolean
): Promise<void> {
  const safeUid = normalizeMediaId(uid);
  const safeMediaId = normalizeMediaId(entry.mediaId);
  const path = `users/${safeUid}/library/${safeMediaId}`;
  const docRef = doc(db, 'users', safeUid, 'library', safeMediaId);

  const mutableFields = {
    title: clampText(entry.title, BLUEPRINT_LIMITS.TITLE_MAX),
    mediaType: coerceMediaType(entry.mediaType),
    origin: coerceOrigin(entry.origin),
    coverUrl: clampText(entry.coverUrl, BLUEPRINT_LIMITS.URL_MAX),
    genres: clampGenres(entry.genres, BLUEPRINT_LIMITS.GENRES_MAX),
    watchlistStatus: entry.watchlistStatus,
    isFavorite: Boolean(entry.isFavorite),
    isLiked: Boolean(entry.isLiked),
    updatedAt: serverTimestamp(),
  };

  try {
    if (existsInCloud) {
      await updateDoc(docRef, mutableFields);
    } else {
      await setDoc(docRef, {
        userId: safeUid,
        mediaId: safeMediaId,
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, existsInCloud ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function upsertProgressBookmark(
  uid: string,
  entry: ProgressEntry,
  existsInCloud: boolean
): Promise<void> {
  const safeUid = normalizeMediaId(uid);
  const safeMediaId = normalizeMediaId(entry.mediaId);
  const path = `users/${safeUid}/progress/${safeMediaId}`;
  const docRef = doc(db, 'users', safeUid, 'progress', safeMediaId);

  const mutableFields = {
    title: clampText(entry.title, BLUEPRINT_LIMITS.TITLE_MAX),
    mediaType: coerceMediaType(entry.mediaType),
    origin: coerceOrigin(entry.origin),
    coverUrl: clampText(entry.coverUrl, BLUEPRINT_LIMITS.URL_MAX),
    genres: clampGenres(entry.genres, BLUEPRINT_LIMITS.GENRES_MAX),
    episodeNumber: clampNumber(entry.episodeNumber, 0, 5000),
    totalEpisodes: clampNumber(entry.totalEpisodes, 0, 5000),
    timestampSeconds: clampNumber(entry.timestampSeconds, 0, 86400),
    durationSeconds: clampNumber(entry.durationSeconds, 0, 86400),
    chapterNumber: clampNumber(entry.chapterNumber, 0, 10000),
    pageNumber: clampNumber(entry.pageNumber, 0, 500),
    totalPages: clampNumber(entry.totalPages, 0, 500),
    percentComplete: clampNumber(entry.percentComplete, 0, 100),
    bookmarkNote: clampText(entry.bookmarkNote || '', BLUEPRINT_LIMITS.BOOKMARK_NOTE_MAX),
    updatedAt: serverTimestamp(),
  };

  try {
    if (existsInCloud) {
      await updateDoc(docRef, mutableFields);
    } else {
      await setDoc(docRef, {
        userId: safeUid,
        mediaId: safeMediaId,
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, existsInCloud ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteProgressBookmark(uid: string, mediaId: string): Promise<void> {
  const safeUid = normalizeMediaId(uid);
  const safeMediaId = normalizeMediaId(mediaId);
  const path = `users/${safeUid}/progress/${safeMediaId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'progress', safeMediaId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createMediaReview(review: ReviewEntry): Promise<void> {
  const safeReviewId = normalizeMediaId(review.reviewId);
  const safeMediaId = normalizeMediaId(review.mediaId);
  const safeUserId = normalizeMediaId(review.userId);
  const path = `reviews/${safeReviewId}`;

  try {
    await setDoc(doc(db, 'reviews', safeReviewId), {
      reviewId: safeReviewId,
      mediaId: safeMediaId,
      userId: safeUserId,
      authorName: clampText(review.authorName || 'Viewer', BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      authorPhoto: clampText(review.authorPhoto || '', BLUEPRINT_LIMITS.PHOTO_URL_MAX),
      rating: clampNumber(review.rating, 1, 10),
      comment: clampText(review.comment, BLUEPRINT_LIMITS.COMMENT_MAX),
      spoiler: Boolean(review.spoiler),
      isPublic: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void
): Unsubscribe {
  const safeUid = normalizeMediaId(uid);
  const path = `users/${safeUid}`;
  return onSnapshot(
    doc(db, 'users', safeUid),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      const d = snapshot.data();
      onData({
        uid: d.uid,
        displayName: d.displayName,
        photoUrl: d.photoUrl || '',
        preferredAudio: d.preferredAudio,
        preferredSubtitle: d.preferredSubtitle,
        preferredResolution: d.preferredResolution,
        favoriteGenres: Array.isArray(d.favoriteGenres) ? d.favoriteGenres : [],
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeUserLibrary(
  uid: string,
  onData: (entries: Record<string, LibraryEntry>) => void
): Unsubscribe {
  const safeUid = normalizeMediaId(uid);
  const path = `users/${safeUid}/library`;
  const q = query(collection(db, 'users', safeUid, 'library'), where('userId', '==', safeUid));
  return onSnapshot(
    q,
    (snapshot) => {
      const map: Record<string, LibraryEntry> = {};
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        map[d.mediaId] = {
          userId: d.userId,
          mediaId: d.mediaId,
          title: d.title,
          mediaType: d.mediaType,
          origin: d.origin,
          coverUrl: d.coverUrl || '',
          genres: Array.isArray(d.genres) ? d.genres : [],
          watchlistStatus: d.watchlistStatus,
          isFavorite: Boolean(d.isFavorite),
          isLiked: Boolean(d.isLiked),
          updatedAtMs: d.updatedAt?.toMillis?.() || Date.now(),
        };
      });
      onData(map);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeUserProgress(
  uid: string,
  onData: (entries: Record<string, ProgressEntry>) => void
): Unsubscribe {
  const safeUid = normalizeMediaId(uid);
  const path = `users/${safeUid}/progress`;
  const q = query(collection(db, 'users', safeUid, 'progress'), where('userId', '==', safeUid));
  return onSnapshot(
    q,
    (snapshot) => {
      const map: Record<string, ProgressEntry> = {};
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        map[d.mediaId] = {
          userId: d.userId,
          mediaId: d.mediaId,
          title: d.title,
          mediaType: d.mediaType,
          origin: d.origin,
          coverUrl: d.coverUrl || '',
          genres: Array.isArray(d.genres) ? d.genres : [],
          episodeNumber: Number(d.episodeNumber || 0),
          totalEpisodes: Number(d.totalEpisodes || 0),
          timestampSeconds: Number(d.timestampSeconds || 0),
          durationSeconds: Number(d.durationSeconds || 0),
          chapterNumber: Number(d.chapterNumber || 0),
          pageNumber: Number(d.pageNumber || 0),
          totalPages: Number(d.totalPages || 0),
          percentComplete: Number(d.percentComplete || 0),
          bookmarkNote: d.bookmarkNote || '',
          updatedAtMs: d.updatedAt?.toMillis?.() || Date.now(),
        };
      });
      onData(map);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribePublicReviews(
  onData: (reviews: ReviewEntry[]) => void
): Unsubscribe {
  const path = 'reviews';
  const q = query(collection(db, 'reviews'), where('isPublic', '==', true), limit(60));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: ReviewEntry[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        list.push({
          reviewId: d.reviewId,
          mediaId: d.mediaId,
          userId: d.userId,
          authorName: d.authorName,
          authorPhoto: d.authorPhoto || '',
          rating: Number(d.rating || 8),
          comment: d.comment || '',
          spoiler: Boolean(d.spoiler),
          isPublic: Boolean(d.isPublic),
          createdAtMs: d.createdAt?.toMillis?.() || Date.now(),
        });
      });
      list.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

function coerceTier(val: unknown): SubscriptionTier {
  return val === 'vip' || val === 'ultimate' ? val : 'free';
}

function coerceStatus(val: unknown): ManagedUserSyncRecord['status'] {
  return val === 'whitelisted' || val === 'blocked' || val === 'banned' ? val : 'active';
}

function coerceRole(val: unknown): UserRole {
  return val === 'super_admin' || val === 'admin' || val === 'moderator' || val === 'staff'
    ? val
    : 'member';
}

function mapDocToManagedUser(docId: string, d: Record<string, any>): ManagedUserSyncRecord {
  const email = String(d.email || '').trim().toLowerCase();
  const lastSeenMs =
    typeof d.lastSeenMs === 'number' && Number.isFinite(d.lastSeenMs)
      ? d.lastSeenMs
      : d.updatedAt?.toMillis?.() || Date.now();
  return {
    uid: String(d.uid || docId),
    email,
    displayName: clampText(d.displayName || email.split('@')[0] || 'Soraka Viewer', BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
    photoUrl: clampText(d.photoUrl || '', BLUEPRINT_LIMITS.PHOTO_URL_MAX),
    provider: coerceManagedProvider(d.provider, 'email'),
    platform: coerceManagedPlatform(d.platform, 'web'),
    tier: coerceTier(d.tier),
    status: coerceStatus(d.status),
    role: coerceRole(d.role),
    note: clampText(d.note || '', 140),
    lastSeenMs,
    isOnline: Date.now() - lastSeenMs < 5 * 60 * 1000,
    source: 'cloud',
  };
}

/**
 * Registers or refreshes an authenticated Firebase user's presence in `/managed_users/{uid}`.
 * Strictly respects Firestore security rules: regular users can only create with default
 * free/active/member state and can only update presence fields (never tier/status/role).
 */
export async function upsertManagedUserPresence(params: {
  uid: string;
  email: string;
  displayName?: string | null;
  photoUrl?: string | null;
  provider: ManagedUserProvider;
  platform: ManagedUserPlatform;
  isVerifiedSuperAdmin?: boolean;
}): Promise<void> {
  const cleanEmail = String(params.email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) return;

  const safeUid = normalizeMediaId(params.uid);
  const path = `managed_users/${safeUid}`;
  const docRef = doc(db, 'managed_users', safeUid);

  const cleanName = clampText(
    params.displayName || cleanEmail.split('@')[0] || 'Soraka Viewer',
    BLUEPRINT_LIMITS.DISPLAY_NAME_MAX
  );
  const cleanPhoto = clampText(params.photoUrl || '', BLUEPRINT_LIMITS.PHOTO_URL_MAX);
  const provider = coerceManagedProvider(params.provider, 'email');
  const platform = coerceManagedPlatform(params.platform, 'web');
  const nowMs = Date.now();

  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) {
      const elevateRoot = Boolean(params.isVerifiedSuperAdmin);
      await setDoc(docRef, {
        uid: safeUid,
        email: cleanEmail.slice(0, 254),
        displayName: cleanName,
        photoUrl: cleanPhoto,
        provider,
        platform,
        tier: elevateRoot ? 'ultimate' : 'free',
        status: elevateRoot ? 'whitelisted' : 'active',
        role: elevateRoot ? 'super_admin' : 'member',
        note: elevateRoot ? 'Root Super Admin' : '',
        lastSeenMs: nowMs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        displayName: cleanName,
        photoUrl: cleanPhoto,
        provider,
        platform,
        lastSeenMs: nowMs,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Live listener for the signed-in user's own `/managed_users/{uid}` document
 * so Admin tier/role/status changes sync immediately to their device.
 */
export function subscribeOwnManagedUser(
  uid: string,
  onData: (record: ManagedUserSyncRecord | null) => void
): Unsubscribe {
  const safeUid = normalizeMediaId(uid);
  const path = `managed_users/${safeUid}`;
  return onSnapshot(
    doc(db, 'managed_users', safeUid),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      onData(mapDocToManagedUser(snapshot.id, snapshot.data()));
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

/**
 * Live listener for Admin / Super Admin console to view all registered accounts
 * across Web, Mobile Chrome, and Android APK in real time.
 */
export function subscribeAllManagedUsers(
  onData: (users: ManagedUserSyncRecord[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const path = 'managed_users';
  const q = query(collection(db, 'managed_users'), limit(250));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: ManagedUserSyncRecord[] = [];
      snapshot.forEach((docSnap) => {
        const mapped = mapDocToManagedUser(docSnap.id, docSnap.data());
        if (mapped.email) list.push(mapped);
      });
      list.sort((a, b) => (b.lastSeenMs || 0) - (a.lastSeenMs || 0));
      onData(list);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

/**
 * Super Admin create/update of a managed user document in Firestore.
 * Used when moderating tier/status/role, pre-configuring an email, or mirroring server-only users.
 */
export async function adminUpsertManagedUser(entry: {
  uid?: string;
  email: string;
  displayName?: string;
  photoUrl?: string;
  provider?: ManagedUserProvider;
  platform?: ManagedUserPlatform;
  tier?: SubscriptionTier;
  status?: ManagedUserSyncRecord['status'];
  role?: UserRole;
  note?: string;
  lastSeenMs?: number;
}): Promise<void> {
  const cleanEmail = String(entry.email || '').trim().toLowerCase().slice(0, 254);
  if (!cleanEmail || !cleanEmail.includes('@')) return;

  const targetId = entry.uid
    ? normalizeMediaId(entry.uid)
    : emailToManagedUserId(cleanEmail);
  const path = `managed_users/${targetId}`;
  const docRef = doc(db, 'managed_users', targetId);

  try {
    const snap = await getDoc(docRef);
    const nowMs = Number(entry.lastSeenMs) || Date.now();
    if (!snap.exists()) {
      await setDoc(docRef, {
        uid: targetId,
        email: cleanEmail,
        displayName: clampText(
          entry.displayName || cleanEmail.split('@')[0] || 'Soraka Viewer',
          BLUEPRINT_LIMITS.DISPLAY_NAME_MAX
        ),
        photoUrl: clampText(entry.photoUrl || '', BLUEPRINT_LIMITS.PHOTO_URL_MAX),
        provider: coerceManagedProvider(entry.provider, 'admin_added'),
        platform: coerceManagedPlatform(entry.platform, 'web'),
        tier: coerceTier(entry.tier),
        status: coerceStatus(entry.status),
        role: coerceRole(entry.role),
        note: clampText(entry.note || '', 140),
        lastSeenMs: nowMs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data();
      await updateDoc(docRef, {
        displayName: clampText(
          entry.displayName || existing.displayName || cleanEmail.split('@')[0],
          BLUEPRINT_LIMITS.DISPLAY_NAME_MAX
        ),
        photoUrl: clampText(
          entry.photoUrl !== undefined ? entry.photoUrl : existing.photoUrl || '',
          BLUEPRINT_LIMITS.PHOTO_URL_MAX
        ),
        provider: coerceManagedProvider(entry.provider || existing.provider, 'email'),
        platform: coerceManagedPlatform(entry.platform || existing.platform, 'web'),
        tier: entry.tier ? coerceTier(entry.tier) : coerceTier(existing.tier),
        status: entry.status ? coerceStatus(entry.status) : coerceStatus(existing.status),
        role: entry.role ? coerceRole(entry.role) : coerceRole(existing.role),
        note: clampText(entry.note !== undefined ? entry.note : existing.note || '', 140),
        lastSeenMs: Math.max(Number(existing.lastSeenMs) || 0, nowMs),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCloudAdConfig(): Promise<AdNetworkConfig | null> {
  try {
    const snap = await getDoc(doc(db, 'app_settings', 'ad_config'));
    if (!snap.exists()) return null;
    return sanitizeAdNetworkConfig(snap.data());
  } catch {
    // Non-fatal fallback to Express /api/ads/config
    return null;
  }
}

export async function saveCloudAdConfig(config: AdNetworkConfig): Promise<AdNetworkConfig> {
  const sanitized = sanitizeAdNetworkConfig(config);
  const path = 'app_settings/ad_config';
  const payload = {
    enabled: Boolean(sanitized.enabled),
    adsensePublisherId: clampText(sanitized.adsensePublisherId, 48),
    adsenseSlotId: clampText(sanitized.adsenseSlotId, 48),
    directAdUrl: clampText(sanitized.directAdUrl, 500),
    sponsorTitle: clampText(sanitized.sponsorTitle, 120),
    sponsorCtaUrl: clampText(sanitized.sponsorCtaUrl, 500),
    countdownSeconds: clampNumber(sanitized.countdownSeconds, 5, 45),
    ecpmUsd: parseEcpmValue(sanitized.ecpmUsd, 4.5),
    vipSkipsAds: Boolean(sanitized.vipSkipsAds),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'app_settings', 'ad_config'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
  return {
    ...sanitized,
    ecpmUsd: payload.ecpmUsd,
    countdownSeconds: payload.countdownSeconds,
  };
}

export async function fetchCloudCustomization(
  uid: string
): Promise<UserCustomizationState | null> {
  const safeUid = normalizeMediaId(uid);
  const path = `users/${safeUid}/private/customization`;
  try {
    const snap = await getDoc(doc(db, 'users', safeUid, 'private', 'customization'));
    if (!snap.exists()) return null;
    const data = snap.data();
    const rawJson = typeof data?.payloadJson === 'string' ? data.payloadJson : '';
    if (!rawJson) return null;
    const parsed = JSON.parse(rawJson);
    const sanitized = sanitizeCustomizationState(parsed);
    const docTs = Number(data?.updatedAtMs || sanitized.updatedAtMs || 0);
    return {
      ...sanitized,
      updatedAtMs: Math.max(sanitized.updatedAtMs || 0, docTs),
    };
  } catch (error: any) {
    if (String(error?.message || '').toLowerCase().includes('permission')) {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch {
        // Ignore non-fatal cloud read error and fall back to local/server state
      }
    }
    return null;
  }
}

export async function saveCloudCustomization(
  uid: string,
  state: UserCustomizationState
): Promise<void> {
  const safeUid = normalizeMediaId(uid);
  const path = `users/${safeUid}/private/customization`;
  const clean = sanitizeCustomizationState(state);
  const payloadJson = JSON.stringify(clean);
  if (payloadJson.length > 31500) return;

  try {
    const docRef = doc(db, 'users', safeUid, 'private', 'customization');
    const snap = await getDoc(docRef);
    const updatedAtMs = clean.updatedAtMs > 0 ? clean.updatedAtMs : Date.now();
    if (!snap.exists()) {
      await setDoc(docRef, {
        uid: safeUid,
        payloadJson,
        updatedAtMs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        payloadJson,
        updatedAtMs,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.WRITE, path);
    } catch {
      // Non-fatal fallback; localStorage & server persist remain active
    }
  }
}


