import type { MediaType, ProgressEntry } from '../types/media';

export function isReadableMediaType(mediaType: MediaType): boolean {
  return mediaType === 'Manga' || mediaType === 'Manhwa' || mediaType === 'Manhua' || mediaType === 'Comic';
}

export function calculateVideoProgressPercent(
  episodeNumber: number,
  totalEpisodes: number,
  timestampSeconds: number,
  durationSeconds: number
): number {
  const safeDuration = Math.max(1, durationSeconds);
  const epFraction = Math.min(1, Math.max(0, timestampSeconds / safeDuration));
  if (totalEpisodes <= 1) {
    return Math.round(epFraction * 100);
  }
  const completedEpisodes = Math.max(0, episodeNumber - 1);
  const raw = ((completedEpisodes + epFraction) / totalEpisodes) * 100;
  return Math.min(100, Math.max(0, Math.round(raw)));
}

export function calculateReadingProgressPercent(
  chapterNumber: number,
  totalChapters: number,
  pageNumber: number,
  totalPages: number
): number {
  const safeTotalPages = Math.max(1, totalPages);
  const pageFraction = Math.min(1, Math.max(0, pageNumber / safeTotalPages));
  if (totalChapters <= 1) {
    return Math.round(pageFraction * 100);
  }
  const completedChapters = Math.max(0, chapterNumber - 1);
  const raw = ((completedChapters + pageFraction) / totalChapters) * 100;
  return Math.min(100, Math.max(0, Math.round(raw)));
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatProgressLabel(entry: ProgressEntry): string {
  if (isReadableMediaType(entry.mediaType)) {
    const ch = Math.max(1, entry.chapterNumber);
    const pg = Math.max(1, entry.pageNumber);
    const totalP = Math.max(pg, entry.totalPages || 1);
    return `Ch. ${ch} · Page ${pg}/${totalP}`;
  }
  const ep = Math.max(1, entry.episodeNumber);
  return `Ep. ${ep} · ${formatDuration(entry.timestampSeconds)}`;
}
