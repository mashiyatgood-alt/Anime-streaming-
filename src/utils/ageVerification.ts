import type { MediaItem } from '../types/media';

const AGE_VERIFIED_STORAGE_KEY = 'soraka_age_verified_18_v1';

export interface AgeVerificationRecord {
  verified: boolean;
  birthYear: number;
  verifiedAtMs: number;
}

export interface AgeValidationResult {
  valid: boolean;
  age?: number;
  error?: string;
}

const ADULT_GENRE_RE =
  /\b(hentai|erotica|pornographic|adult|adult 18\+|18\+|nsfw|smut|r18|r-18|pornhwa|doujinshi|eroge)\b/i;

const ADULT_QUERY_KEYWORD_RE =
  /\b(hentai|erotica|pornographic|pornhwa|nsfw|r18|r-18|18\+|adult anime|adult manga|adult manhwa|smut|ecchi|doujinshi|eroge|uncensored|no[\s-]*sensor|unrated|overflow|bible black|boku no pico|redo of healer|kaifuku jutsushi|interspecies reviewers|ishuzoku reviewers|high school dxd|highschool dxd|kiss x sis|harem in the labyrinth|isekai meikyuu|queen'?s blade|to love-ru|prison school|shinmai maou|testament of sister|world'?s end harem|shuumatsu no harem|peter grill|valkyrie drive|seikon no qwaser|yuragi-sou|domestic girlfriend|parallel paradise|sweet guy|secret class|circles manhwa|silent war|a wonderful new world|stepmother'?s friends|queen bee|touch to unlock|brawling go|sexercise|lilith'?s cord|what happens inside the dungeon|masterpiece the animation|mankitsu happening|shoujo ramune|euphoria|discipline|night shift nurses|kuroinu|taimanin|oni chichi|swing out sisters|resort boin|gakuen de jikan|stringendo|imouto paradise|futabu|itadaki seieki|rance)\b/i;

function getStorage(customStorage?: Storage): Storage | null {
  if (customStorage) return customStorage;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function loadAgeVerification18(storage?: Storage): AgeVerificationRecord | null {
  const store = getStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(AGE_VERIFIED_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      parsed.verified === true &&
      typeof parsed.birthYear === 'number' &&
      parsed.birthYear >= 1900 &&
      parsed.birthYear <= new Date().getFullYear() - 18
    ) {
      return {
        verified: true,
        birthYear: parsed.birthYear,
        verifiedAtMs: Number(parsed.verifiedAtMs) || Date.now(),
      };
    }
  } catch {
    // ignore parse error
  }
  return null;
}

export function isAgeVerified18(storage?: Storage): boolean {
  return Boolean(loadAgeVerification18(storage)?.verified);
}

export function verifyBirthDate18(
  birthYear: number,
  birthMonth = 1,
  birthDay = 1,
  now = new Date()
): AgeValidationResult {
  const currentYear = now.getFullYear();
  if (!Number.isInteger(birthYear) || birthYear < 1900 || birthYear > currentYear) {
    return {
      valid: false,
      error: 'Please enter a valid 4-digit birth year (e.g. 1998).',
    };
  }
  const safeMonth = Math.max(1, Math.min(12, Math.floor(birthMonth || 1)));
  const safeDay = Math.max(1, Math.min(31, Math.floor(birthDay || 1)));

  let age = currentYear - birthYear;
  const currentMonth = now.getMonth() + 1;
  const currentDay = now.getDate();
  if (currentMonth < safeMonth || (currentMonth === safeMonth && currentDay < safeDay)) {
    age -= 1;
  }

  if (age < 18) {
    return {
      valid: false,
      age,
      error: 'You must be at least 18 years old to unlock adult search results.',
    };
  }

  return { valid: true, age };
}

export function saveAgeVerification18(
  birthYear: number,
  storage?: Storage
): AgeVerificationRecord {
  const record: AgeVerificationRecord = {
    verified: true,
    birthYear,
    verifiedAtMs: Date.now(),
  };
  const store = getStorage(storage);
  if (store) {
    try {
      store.setItem(AGE_VERIFIED_STORAGE_KEY, JSON.stringify(record));
    } catch {
      // ignore quota errors
    }
  }
  return record;
}

export function clearAgeVerification18(storage?: Storage): void {
  const store = getStorage(storage);
  if (!store) return;
  try {
    store.removeItem(AGE_VERIFIED_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function isAdultMediaItem(
  item: Pick<MediaItem, 'isAdult' | 'contentRating' | 'genres'> | null | undefined
): boolean {
  if (!item) return false;
  if (item.isAdult === true || item.contentRating === 'adult') return true;
  if (Array.isArray(item.genres) && item.genres.some((g) => ADULT_GENRE_RE.test(String(g || '')))) {
    return true;
  }
  return false;
}

export function isAdultSearchIntent(query: string, genre = 'All'): boolean {
  if (ADULT_GENRE_RE.test(String(genre || ''))) return true;
  const clean = String(query || '').trim();
  if (!clean) return false;
  return ADULT_QUERY_KEYWORD_RE.test(clean);
}

export function filterHomepageSfwItems<T extends Pick<MediaItem, 'isAdult' | 'contentRating' | 'genres'>>(
  items: T[]
): T[] {
  return items.filter((item) => !isAdultMediaItem(item));
}
