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
