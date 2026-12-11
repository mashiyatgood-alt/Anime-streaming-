import type { LibraryEntry, MediaItem, ProgressEntry } from '../types/media';
import type { ScheduleEntry } from './scheduleHelpers';

export interface ReleaseNotification {
  id: string;
  mediaId: string;
  title: string;
  coverUrl: string;
  mediaType: MediaItem['mediaType'];
  message: string;
  timestampMs: number;
  isRead: boolean;
  mediaItem: MediaItem;
  actionKind: 'watch' | 'read';
  targetNumber: number;
}

export function buildReleaseNotifications(params: {
  library: Record<string, LibraryEntry>;
  progress: Record<string, ProgressEntry>;
  liveItems: MediaItem[];
  scheduleEntries: ScheduleEntry[];
  readIds: Record<string, boolean>;
}): ReleaseNotification[] {
  const { library, progress, liveItems, scheduleEntries, readIds } = params;

  const trackedTitles = new Map<string, { label: string }>();
  for (const entry of Object.values(library)) {
    if (entry.isFavorite || entry.watchlistStatus === 'Watching' || entry.watchlistStatus === 'Plan to Watch') {
      trackedTitles.set(entry.title.toLowerCase(), { label: entry.title });
    }
  }
  for (const prog of Object.values(progress)) {
    trackedTitles.set(prog.title.toLowerCase(), { label: prog.title });
  }

  const notifications: ReleaseNotification[] = [];
  const seen = new Set<string>();

  for (const sched of scheduleEntries) {
    const key = sched.mediaItem.title.toLowerCase();
    const isTracked = trackedTitles.has(key);
    if (!isTracked && notifications.length >= 6) continue;
    if (isTracked || notifications.length < 4) {
      const notifId = `sched-${sched.mediaItem.id}-ep-${sched.episodeNumber}`;
      if (seen.has(notifId)) continue;
      seen.add(notifId);
      notifications.push({
        id: notifId,
        mediaId: sched.mediaItem.id,
        title: sched.mediaItem.title,
        coverUrl: sched.mediaItem.coverUrl,
        mediaType: sched.mediaItem.mediaType,
        message: isTracked
          ? `Your tracked series · Ep. ${sched.episodeNumber} (${sched.countdownLabel || 'Airing soon'})`
          : `New Simulcast · Ep. ${sched.episodeNumber} (${sched.countdownLabel || 'Weekly Drop'})`,
        timestampMs: sched.airingAtMs,
        isRead: Boolean(readIds[notifId]),
        mediaItem: sched.mediaItem,
        actionKind: 'watch',
        targetNumber: sched.episodeNumber,
      });
    }
  }

  for (const item of liveItems) {
    const isReadable = item.mediaType === 'Manga' || item.mediaType === 'Manhwa' || item.mediaType === 'Manhua';
    if (!isReadable) continue;
    const isTracked = trackedTitles.has(item.title.toLowerCase());
    if (!isTracked && notifications.length >= 8) continue;
    const chNum = Math.max(1, item.chapterCount || 1);
    const notifId = `comic-${item.id}-ch-${chNum}`;
    if (seen.has(notifId)) continue;
    seen.add(notifId);
    notifications.push({
      id: notifId,
      mediaId: item.id,
      title: item.title,
      coverUrl: item.coverUrl,
      mediaType: item.mediaType,
      message: isTracked
        ? `Tracked ${item.mediaType} updated · Chapter ${chNum}`
        : `New ${item.mediaType} Release · Chapter ${chNum}`,
      timestampMs: Date.now() - notifications.length * 60000,
      isRead: Boolean(readIds[notifId]),
      mediaItem: item,
      actionKind: 'read',
      targetNumber: chNum,
    });
  }

  return notifications.slice(0, 12);
}
