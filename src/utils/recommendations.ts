import type {
  LibraryEntry,
  MediaItem,
  ProgressEntry,
  RecommendationResult,
} from '../types/media';

export function computePersonalizedRecommendations(
  catalog: MediaItem[],
  progressHistory: ProgressEntry[],
  library: LibraryEntry[],
  favoriteGenres: string[] = [],
  limit: number = 8
): RecommendationResult[] {
  const genreWeights = new Map<string, number>();
  const originWeights = new Map<string, number>();
  const typeWeights = new Map<string, number>();
  const interactedIds = new Set<string>();
  const genreSourceTitle = new Map<string, string>();

  const addWeight = (map: Map<string, number>, key: string, weight: number) => {
    map.set(key, (map.get(key) || 0) + weight);
  };

  for (const genre of favoriteGenres) {
    addWeight(genreWeights, genre, 2.2);
  }

  for (const item of progressHistory) {
    interactedIds.add(item.mediaId);
    const completionBoost = 1.5 + (item.percentComplete / 100) * 2.0;
    addWeight(originWeights, item.origin, completionBoost * 0.6);
    addWeight(typeWeights, item.mediaType, completionBoost * 0.5);
    for (const genre of item.genres) {
      addWeight(genreWeights, genre, completionBoost);
      if (!genreSourceTitle.has(genre)) {
        genreSourceTitle.set(genre, item.title);
      }
    }
  }

  for (const entry of library) {
    interactedIds.add(entry.mediaId);
    let weight = 0;
    if (entry.isFavorite) weight += 3.2;
    if (entry.isLiked) weight += 2.0;
    if (entry.watchlistStatus === 'Watching' || entry.watchlistStatus === 'Completed') {
      weight += 2.4;
    } else if (entry.watchlistStatus === 'Plan to Watch') {
      weight += 1.2;
    }
    if (weight <= 0) continue;

    addWeight(originWeights, entry.origin, weight * 0.5);
    addWeight(typeWeights, entry.mediaType, weight * 0.4);
    for (const genre of entry.genres) {
      addWeight(genreWeights, genre, weight);
      if (!genreSourceTitle.has(genre)) {
        genreSourceTitle.set(genre, entry.title);
      }
    }
  }

  const hasHistory = genreWeights.size > 0;

  const scored: RecommendationResult[] = catalog
    .filter((item) => !interactedIds.has(item.id))
    .map((item) => {
      if (!hasHistory) {
        return {
          item,
          score: item.rating * 10 + item.popularity * 0.01,
          reason: `Top rated ${item.origin} ${item.mediaType}`,
        };
      }

      let genreScore = 0;
      let topMatchedGenre = '';
      let topMatchedWeight = 0;

      for (const g of item.genres) {
        const w = genreWeights.get(g) || 0;
        genreScore += w;
        if (w > topMatchedWeight) {
          topMatchedWeight = w;
          topMatchedGenre = g;
        }
      }

      const originScore = (originWeights.get(item.origin) || 0) * 0.8;
      const typeScore = (typeWeights.get(item.mediaType) || 0) * 0.6;
      const qualityBonus = item.rating * 0.45;
      const totalScore = genreScore * 3.0 + originScore + typeScore + qualityBonus;

      let reason = `Recommended in ${item.genres[0] || item.mediaType}`;
      if (topMatchedGenre && genreSourceTitle.has(topMatchedGenre)) {
        reason = `Because you enjoyed ${genreSourceTitle.get(topMatchedGenre)} (${topMatchedGenre})`;
      } else if (topMatchedGenre) {
        reason = `Matches your interest in ${topMatchedGenre}`;
      }

      return {
        item,
        score: totalScore,
        reason,
      };
    });

  const sorted = scored.sort((a, b) => b.score - a.score);
  const seenTitles = new Set<string>();
  const deduped: RecommendationResult[] = [];
  for (const entry of sorted) {
    const normTitle = entry.item.title
      .toLowerCase()
      .replace(/[^a-z0-9\u0980-\u09ff\u3040-\u30ff\u4e00-\u9faf]+/g, '');
    const key = `${normTitle}|${entry.item.mediaType}`;
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);
    deduped.push(entry);
    if (deduped.length >= limit) break;
  }
  return deduped;
}
