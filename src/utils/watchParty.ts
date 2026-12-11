import type { MediaItem, MediaType } from '../types/media.ts';

export interface WatchPartyMember {
  clientId: string;
  name: string;
  avatarUrl?: string;
  role: 'host' | 'guest';
  joinedAtMs: number;
}

export interface WatchPartyMessage {
  id: string;
  clientId: string;
  senderName: string;
  senderAvatar?: string;
  text: string;
  kind: 'chat' | 'reaction' | 'system';
  createdAtMs: number;
}

export interface WatchPartyRoomState {
  code: string;
  hostClientId: string;
  hostName: string;
  mediaId: string;
  title: string;
  mediaType: MediaType;
  coverUrl: string;
  bannerUrl?: string;
  episodeNumber: number;
  episodeTitle?: string;
  streamUrl?: string;
  streamKind?: 'video' | 'iframe' | 'youtube' | 'cinema';
  youtubeVideoId?: string;
  isPlaying: boolean;
  currentTime: number;
  playbackRate: number;
  members: WatchPartyMember[];
  messages: WatchPartyMessage[];
  updatedAtMs: number;
}

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizePartyCode(raw: string | null | undefined): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export function formatPartyCodeDisplay(code: string): string {
  const clean = normalizePartyCode(code);
  if (clean.length === 6) {
    return `${clean.slice(0, 3)}-${clean.slice(3)}`;
  }
  return clean;
}

export function generatePartyCode(length = 6): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CHARS[Math.floor(Math.random() * CHARS.length)];
  }
  return out;
}

export function buildWatchPartyShareUrl(
  origin: string,
  pathname: string,
  code: string
): string {
  const base = `${origin.replace(/\/$/, '')}${pathname || '/'}`;
  const clean = normalizePartyCode(code);
  return `${base}?party=${encodeURIComponent(clean)}`;
}

export function appendPartyMessage(
  existing: WatchPartyMessage[],
  incoming: WatchPartyMessage,
  maxMessages = 80
): WatchPartyMessage[] {
  if (!incoming || !incoming.id) return existing;
  if (existing.some((m) => m.id === incoming.id)) {
    return existing;
  }
  const next = [...existing, incoming];
  if (next.length > maxMessages) {
    return next.slice(next.length - maxMessages);
  }
  return next;
}

export function buildWatchPartyFallbackMediaItem(room: WatchPartyRoomState): MediaItem {
  const mediaType = room.mediaType || 'Anime';
  const ep = Math.max(1, Number(room.episodeNumber) || 1);
  return {
    id: room.mediaId,
    title: room.title || 'Watch Party Anime',
    mediaType,
    origin: mediaType === 'Donghua' ? 'Chinese' : 'Japanese',
    year: 2026,
    status: 'Ongoing',
    studioOrAuthor: 'Watch Party Room',
    rating: 9.0,
    ratingCount: 100,
    popularity: 900,
    genres: ['Action'],
    synopsis: '',
    coverUrl: room.coverUrl || '',
    bannerUrl: room.bannerUrl || room.coverUrl || '',
    audioLanguages:
      mediaType === 'Donghua' ? ['Mandarin', 'English'] : ['Japanese', 'English', 'Bangla'],
    subtitleLanguages: ['English', 'Bangla'],
    resolutions: ['Auto', '1080p', '720p'],
    episodeCount: Math.max(12, ep),
    chapterCount: 0,
    sourceLabel: 'Watch Party',
    trailerYoutubeId: undefined,
  };
}

export function computeSyncedPlaybackTime(
  room: Pick<WatchPartyRoomState, 'currentTime' | 'isPlaying' | 'playbackRate' | 'updatedAtMs'>,
  nowMs = Date.now()
): number {
  const baseTime = Math.max(0, Number(room.currentTime) || 0);
  if (!room.isPlaying || !room.updatedAtMs) {
    return baseTime;
  }
  const elapsedSec = Math.max(0, Math.min(3600, (nowMs - room.updatedAtMs) / 1000));
  const rate = Math.max(0.5, Math.min(2, Number(room.playbackRate) || 1));
  return Math.round((baseTime + elapsedSec * rate) * 100) / 100;
}

export function shouldApplyRemoteSeek(
  localTime: number,
  remoteTime: number,
  isPlaying: boolean
): boolean {
  if (!Number.isFinite(localTime) || !Number.isFinite(remoteTime)) return false;
  const threshold = isPlaying ? 1.8 : 0.45;
  return Math.abs(remoteTime - localTime) > threshold;
}

export const WATCH_PARTY_REACTIONS = ['🔥', '💜', '⚡', '😭', '😂', '👑'] as const;
