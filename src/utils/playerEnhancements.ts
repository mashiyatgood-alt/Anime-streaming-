export interface MomentClip {
  id: string;
  mediaId: string;
  mediaTitle: string;
  episodeNumber: number;
  episodeTitle?: string;
  timestampSeconds: number;
  note: string;
  createdAt: number;
}

export type ReaderDirection = 'ltr' | 'rtl';

export const MOMENT_CLIPS_STORAGE_KEY = 'soraka_moment_clips_v1';
export const HARDSUB_MASK_STORAGE_KEY = 'soraka_hardsub_mask_v1';
export const READER_DIRECTION_STORAGE_KEY = 'soraka_reader_direction_v1';
export const READER_COVER_SOLO_STORAGE_KEY = 'soraka_reader_cover_solo_v1';

const MAX_CLIPS_TOTAL = 200;
const DEDUPE_WINDOW_SECONDS = 2;

export function isLikelyHardsubSource(providerOrLabel: string): boolean {
  if (!providerOrLabel) return false;
  return /otakudesu|samehadaku|oploverz|animeindo|sub\s*indo|\bindo\b/i.test(providerOrLabel);
}

export function loadHardsubMaskPref(): boolean | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(HARDSUB_MASK_STORAGE_KEY);
    if (raw === '1') return true;
    if (raw === '0') return false;
    return null;
  } catch {
    return null;
  }
}

export function saveHardsubMaskPref(enabled: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(HARDSUB_MASK_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function clampSwipeBrightness(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(0.35, Math.min(1, value));
}

export function brightnessToOverlayOpacity(brightness: number): number {
  const clamped = clampSwipeBrightness(brightness);
  return Math.round((1 - clamped) * 1000) / 1000;
}

export function formatClipTimestamp(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function sanitizeMomentClips(raw: unknown): MomentClip[] {
  if (!Array.isArray(raw)) return [];
  const valid: MomentClip[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<MomentClip>;
    if (
      typeof rec.id !== 'string' ||
      !rec.id.trim() ||
      typeof rec.mediaId !== 'string' ||
      !rec.mediaId.trim() ||
      typeof rec.mediaTitle !== 'string' ||
      !Number.isFinite(rec.episodeNumber) ||
      !Number.isFinite(rec.timestampSeconds)
    ) {
      continue;
    }
    valid.push({
      id: rec.id.trim(),
      mediaId: rec.mediaId.trim(),
      mediaTitle: rec.mediaTitle.trim().slice(0, 120),
      episodeNumber: Math.max(1, Math.floor(rec.episodeNumber!)),
      episodeTitle:
        typeof rec.episodeTitle === 'string' ? rec.episodeTitle.trim().slice(0, 120) : undefined,
      timestampSeconds: Math.max(0, Math.round(rec.timestampSeconds! * 10) / 10),
      note: typeof rec.note === 'string' ? rec.note.trim().slice(0, 120) : '',
      createdAt: Number.isFinite(rec.createdAt) ? Number(rec.createdAt) : 0,
    });
  }
  return valid;
}

export function sortMomentClips(clips: MomentClip[]): MomentClip[] {
  return [...clips].sort((a, b) => {
    if (a.episodeNumber !== b.episodeNumber) return a.episodeNumber - b.episodeNumber;
    if (a.timestampSeconds !== b.timestampSeconds) return a.timestampSeconds - b.timestampSeconds;
    return b.createdAt - a.createdAt;
  });
}

export function upsertMomentClip(
  existing: MomentClip[],
  input: Omit<MomentClip, 'id' | 'createdAt'>,
  nowMs = Date.now()
): MomentClip[] {
  const safeTs = Math.max(0, Math.round(input.timestampSeconds * 10) / 10);
  const safeEp = Math.max(1, Math.floor(input.episodeNumber));
  const safeNote = input.note.trim().slice(0, 120);

  const filtered = existing.filter((clip) => {
    const sameMediaEp =
      clip.mediaId === input.mediaId && clip.episodeNumber === safeEp;
    if (!sameMediaEp) return true;
    return Math.abs(clip.timestampSeconds - safeTs) > DEDUPE_WINDOW_SECONDS;
  });

  const nextClip: MomentClip = {
    id: `clip_${input.mediaId}_e${safeEp}_${Math.floor(safeTs)}_${nowMs}`,
    mediaId: input.mediaId,
    mediaTitle: input.mediaTitle.trim().slice(0, 120),
    episodeNumber: safeEp,
    episodeTitle: input.episodeTitle?.trim().slice(0, 120),
    timestampSeconds: safeTs,
    note: safeNote || `Moment at ${formatClipTimestamp(safeTs)}`,
    createdAt: nowMs,
  };

  return [nextClip, ...filtered]
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, MAX_CLIPS_TOTAL);
}

export function removeMomentClip(existing: MomentClip[], clipId: string): MomentClip[] {
  return existing.filter((c) => c.id !== clipId);
}

export function loadAllMomentClips(): MomentClip[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(MOMENT_CLIPS_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeMomentClips(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function loadMediaMomentClips(mediaId: string): MomentClip[] {
  return sortMomentClips(loadAllMomentClips().filter((c) => c.mediaId === mediaId));
}

export function persistMomentClips(clips: MomentClip[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(MOMENT_CLIPS_STORAGE_KEY, JSON.stringify(clips));
  } catch {
    // ignore storage errors
  }
}

export function formatMomentShareText(clip: MomentClip): string {
  const ts = formatClipTimestamp(clip.timestampSeconds);
  const notePart = clip.note ? ` — "${clip.note}"` : '';
  return `${clip.mediaTitle} · Ep ${clip.episodeNumber} @ ${ts}${notePart}`;
}

export function getSpreadPageNumbers(
  currentPage: number,
  totalPages: number,
  options: {
    coverSolo?: boolean;
    direction?: ReaderDirection;
  } = {}
): number[] {
  const total = Math.max(0, Math.floor(totalPages));
  if (total === 0) return [];

  const coverSolo = options.coverSolo ?? true;
  const direction: ReaderDirection = options.direction ?? 'ltr';
  const clamped = Math.max(1, Math.min(total, Math.floor(currentPage)));

  let logicalPages: number[];
  if (coverSolo && clamped === 1) {
    logicalPages = [1];
  } else if (coverSolo) {
    // Align even page as the start of each spread: [2, 3], [4, 5], ...
    const pairStart = clamped % 2 === 0 ? clamped : clamped - 1;
    const second = pairStart + 1 <= total ? pairStart + 1 : null;
    logicalPages = second ? [pairStart, second] : [pairStart];
  } else {
    // Align odd page as the start of each spread: [1, 2], [3, 4], ...
    const pairStart = clamped % 2 === 1 ? clamped : clamped - 1;
    const second = pairStart + 1 <= total ? pairStart + 1 : null;
    logicalPages = second ? [pairStart, second] : [pairStart];
  }

  return direction === 'rtl' && logicalPages.length === 2
    ? [logicalPages[1], logicalPages[0]]
    : logicalPages;
}

export function stepSpreadPage(
  currentPage: number,
  totalPages: number,
  delta: -1 | 1,
  options: {
    mode: 'paged' | 'double';
    coverSolo?: boolean;
  }
): number {
  const total = Math.max(1, Math.floor(totalPages));
  const clamped = Math.max(1, Math.min(total, Math.floor(currentPage)));
  if (options.mode === 'paged') {
    return Math.max(1, Math.min(total, clamped + delta));
  }

  const coverSolo = options.coverSolo ?? true;
  if (delta > 0) {
    if (coverSolo && clamped === 1) return Math.min(total, 2);
    const currentSpread = getSpreadPageNumbers(clamped, total, { coverSolo, direction: 'ltr' });
    const nextStart = currentSpread[currentSpread.length - 1] + 1;
    return Math.min(total, nextStart);
  }

  // delta < 0
  if (coverSolo && clamped <= 2) return 1;
  const currentSpread = getSpreadPageNumbers(clamped, total, { coverSolo, direction: 'ltr' });
  const prevEnd = currentSpread[0] - 1;
  if (prevEnd <= 1) return 1;
  const prevSpread = getSpreadPageNumbers(prevEnd, total, { coverSolo, direction: 'ltr' });
  return prevSpread[0];
}

export function getPagedArrowAction(
  key: 'ArrowLeft' | 'ArrowRight',
  direction: ReaderDirection
): 'prev' | 'next' {
  if (direction === 'rtl') {
    return key === 'ArrowLeft' ? 'next' : 'prev';
  }
  return key === 'ArrowRight' ? 'next' : 'prev';
}

export function cleanVoiceTranscript(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?।,]+$/g, '')
    .trim()
    .slice(0, 80);
}

export function getVoiceSearchLang(isBn: boolean): string {
  return isBn ? 'bn-BD' : 'en-US';
}

export function loadReaderDirectionPref(mediaType?: string): ReaderDirection {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(READER_DIRECTION_STORAGE_KEY);
      if (saved === 'rtl' || saved === 'ltr') return saved;
    }
  } catch {
    // ignore
  }
  return mediaType === 'Manga' ? 'rtl' : 'ltr';
}

export function saveReaderDirectionPref(dir: ReaderDirection): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(READER_DIRECTION_STORAGE_KEY, dir);
  } catch {
    // ignore
  }
}

export function loadReaderCoverSoloPref(): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(READER_COVER_SOLO_STORAGE_KEY);
      if (saved === '0') return false;
      if (saved === '1') return true;
    }
  } catch {
    // ignore
  }
  return true;
}

export function saveReaderCoverSoloPref(coverSolo: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(READER_COVER_SOLO_STORAGE_KEY, coverSolo ? '1' : '0');
  } catch {
    // ignore
  }
}
