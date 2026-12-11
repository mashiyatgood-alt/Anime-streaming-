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
  UserProfile,
} from '../types/media';
import {
  BLUEPRINT_LIMITS,
  clampGenres,
  clampNumber,
  clampText,
  coerceMediaType,
  coerceOrigin,
  normalizeMediaId,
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
