import type { MediaItem } from '../types/media';

export type DayKey = 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat';

export const ORDERED_DAY_KEYS: DayKey[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface ScheduleEntry {
  id: string;
  mediaItem: MediaItem;
  episodeNumber: number;
  airingAtMs: number;
  dayKey: DayKey;
  countdownLabel?: string;
}

export function getDayKeyFromMs(timestampMs: number): DayKey {
  const idx = new Date(timestampMs).getDay();
  return ORDERED_DAY_KEYS[idx] || 'Mon';
}

export function formatAiringCountdown(airingAtMs: number, nowMs = Date.now()): string {
  const diffSec = Math.round((airingAtMs - nowMs) / 1000);
  if (diffSec <= 0) {
    const agoMin = Math.floor(Math.abs(diffSec) / 60);
    if (agoMin < 60) return `Aired ${Math.max(1, agoMin)}m ago`;
    const agoHr = Math.floor(agoMin / 60);
    if (agoHr < 24) return `Aired ${agoHr}h ago`;
    return 'Released';
  }
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  if (days > 0) return `In ${days}d ${hours}h`;
  if (hours > 0) return `In ${hours}h ${mins}m`;
  return `In ${Math.max(1, mins)}m`;
}

export function groupScheduleByDay(
  entries: ScheduleEntry[],
  nowMs = Date.now()
): Record<DayKey, ScheduleEntry[]> {
  const grouped: Record<DayKey, ScheduleEntry[]> = {
    Sun: [],
    Mon: [],
    Tue: [],
    Wed: [],
    Thu: [],
    Fri: [],
    Sat: [],
  };

  const sorted = [...entries].sort((a, b) => a.airingAtMs - b.airingAtMs);
  for (const entry of sorted) {
    const dayKey = entry.dayKey || getDayKeyFromMs(entry.airingAtMs);
    grouped[dayKey].push({
      ...entry,
      dayKey,
      countdownLabel: formatAiringCountdown(entry.airingAtMs, nowMs),
    });
  }
  return grouped;
}
