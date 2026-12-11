import type { MediaItem, SearchFilters } from '../types/media';

export function filterAndRankMedia(
  items: MediaItem[],
  filters: SearchFilters,
  options?: { skipTextFilter?: boolean }
): MediaItem[] {
  const rawQuery = filters.query.trim().toLowerCase();
  const terms = rawQuery.split(/\s+/).filter(Boolean);

  const filtered = items.filter((item) => {
    // In Normal mode, focus on primary anime & donghua video catalog unless a specific reading type is requested
    if (filters.mode === 'normal' && filters.mediaType === 'All') {
      if (
        item.mediaType === 'Manga' ||
        item.mediaType === 'Manhwa' ||
        item.mediaType === 'Manhua' ||
        item.mediaType === 'Comic'
      ) {
        return false;
      }
    }

    if (filters.mediaType !== 'All' && item.mediaType !== filters.mediaType) {
      return false;
    }

    if (filters.origin !== 'All' && item.origin !== filters.origin) {
      return false;
    }

    if (
      filters.genre !== 'All' &&
      !item.genres.some((g) => g.toLowerCase() === filters.genre.toLowerCase())
    ) {
      return false;
    }

    if (filters.language !== 'All') {
      const langLower = filters.language.toLowerCase();
      const hasAudio = item.audioLanguages.some((a) => a.toLowerCase() === langLower);
      const hasSub = item.subtitleLanguages.some((s) => s.toLowerCase() === langLower);
      const matchesOrigin = item.origin.toLowerCase() === langLower;
      if (!hasAudio && !hasSub && !matchesOrigin) {
        return false;
      }
    }

    if (terms.length === 0 || options?.skipTextFilter) return true;

    const searchableBlob = [
      item.title,
      item.nativeTitle || '',
      ...(item.aliases || []),
      item.mediaType,
      item.origin,
      item.studioOrAuthor,
      ...item.genres,
      ...(filters.mode === 'universal'
        ? [...item.audioLanguages, ...item.subtitleLanguages, item.synopsis]
        : []),
    ]
      .join(' ')
      .toLowerCase();

    return terms.every((term) => searchableBlob.includes(term));
  });

  if (terms.length === 0) {
    return [...filtered].sort((a, b) => b.popularity - a.popularity);
  }

  return [...filtered].sort((a, b) => {
    const scoreA = computeMatchScore(a, rawQuery, terms);
    const scoreB = computeMatchScore(b, rawQuery, terms);
    if (scoreB !== scoreA) return scoreB - scoreA;
    return b.popularity - a.popularity;
  });
}

function computeMatchScore(item: MediaItem, fullQuery: string, terms: string[]): number {
  const titleLower = item.title.toLowerCase();
  const nativeLower = (item.nativeTitle || '').toLowerCase();
  const aliasesLower = (item.aliases || []).map((al) => al.toLowerCase());

  let score = 0;
  if (titleLower === fullQuery || nativeLower === fullQuery || aliasesLower.includes(fullQuery)) {
    score += 120;
  } else if (titleLower.startsWith(fullQuery) || aliasesLower.some((al) => al.startsWith(fullQuery))) {
    score += 80;
  } else if (titleLower.includes(fullQuery)) {
    score += 55;
  }

  for (const term of terms) {
    if (titleLower.includes(term)) score += 20;
    if (nativeLower.includes(term)) score += 18;
    if (aliasesLower.some((al) => al.includes(term))) score += 16;
    if (item.genres.some((g) => g.toLowerCase().includes(term))) score += 10;
    if (item.origin.toLowerCase().includes(term)) score += 8;
    if (item.mediaType.toLowerCase().includes(term)) score += 8;
  }

  return score;
}
