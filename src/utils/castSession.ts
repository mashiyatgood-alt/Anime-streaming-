import type { MediaType } from '../types/media';

export interface CastSessionState {
  code: string;
  mediaId: string;
  title: string;
  mediaType: MediaType;
  coverUrl: string;
  bannerUrl?: string;
  episodeNumber?: number;
  episodeTitle?: string;
  chapterNumber?: number;
  chapterTitle?: string;
  pageNumber?: number;
  pageUrls?: string[];
  streamUrl?: string;
  streamKind?: 'video' | 'iframe' | 'youtube' | 'cinema';
  youtubeVideoId?: string;
  isPlaying: boolean;
  controllerName: string;
  updatedAtMs: number;
}

const CAST_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateCastCode(length = 6): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CAST_ALPHABET[Math.floor(Math.random() * CAST_ALPHABET.length)];
  }
  return out;
}

export function normalizeCastCode(raw?: string | null): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export function buildCastShareUrl(origin: string, pathname: string, code: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${cleanOrigin}${cleanPath}?cast=${encodeURIComponent(normalizeCastCode(code))}`;
}

export interface TvReceiverDevice {
  code: string;
  deviceName: string;
  updatedAtMs: number;
}

export function buildTvWaitUrl(origin: string, pathname: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${cleanOrigin}${cleanPath}?tv=1`;
}

export function formatCastCodeDisplay(code: string): string {
  const clean = normalizeCastCode(code);
  if (clean.length <= 3) return clean;
  return `${clean.slice(0, 3)}-${clean.slice(3)}`;
}
