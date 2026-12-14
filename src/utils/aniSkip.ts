export type SkipSegmentType = 'op' | 'ed' | 'recap';

export interface SkipInterval {
  type: SkipSegmentType;
  start: number;
  end: number;
  label: string;
}

export interface EpisodeSkipTimes {
  found: boolean;
  source: 'aniskip' | 'none';
  malId?: number;
  intro: { start: number; end: number } | null;
  outro: { start: number; end: number } | null;
  recap: { start: number; end: number } | null;
}

export const EMPTY_SKIP_TIMES: EpisodeSkipTimes = {
  found: false,
  source: 'none',
  intro: null,
  outro: null,
  recap: null,
};

function sanitizeInterval(
  rawStart: unknown,
  rawEnd: unknown,
  episodeDuration?: number
): { start: number; end: number } | null {
  const start = Number(rawStart);
  const end = Number(rawEnd);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  if (start < 0 || end <= start + 8) return null;
  // Sanity cap: an anime OP/ED/recap cannot exceed 6 minutes (360s)
  if (end - start > 360) return null;
  if (episodeDuration && Number.isFinite(episodeDuration) && episodeDuration > 60) {
    if (start >= episodeDuration - 2) return null;
    const clampedEnd = Math.min(end, episodeDuration - 0.5);
    if (clampedEnd <= start + 6) return null;
    return {
      start: Math.round(start * 10) / 10,
      end: Math.round(clampedEnd * 10) / 10,
    };
  }
  return {
    start: Math.round(start * 10) / 10,
    end: Math.round(end * 10) / 10,
  };
}

/**
 * Parses official AniSkip v2 API response into verified intro/outro/recap windows.
 * Never fabricates fallback timestamps when an episode genuinely has no opening/ending.
 */
export function parseAniSkipResponse(
  payload: unknown,
  malId?: number,
  episodeDuration?: number
): EpisodeSkipTimes {
  if (!payload || typeof payload !== 'object') {
    return { ...EMPTY_SKIP_TIMES, malId };
  }
  const results = Array.isArray((payload as { results?: unknown }).results)
    ? ((payload as { results: unknown[] }).results as Array<{
        skipType?: string;
        interval?: { startTime?: number; endTime?: number };
      }>)
    : [];

  let intro: { start: number; end: number } | null = null;
  let outro: { start: number; end: number } | null = null;
  let recap: { start: number; end: number } | null = null;

  for (const entry of results) {
    const type = String(entry?.skipType || '').toLowerCase();
    const interval = sanitizeInterval(
      entry?.interval?.startTime,
      entry?.interval?.endTime,
      episodeDuration
    );
    if (!interval) continue;

    if ((type === 'op' || type === 'mixed-op') && !intro) {
      intro = interval;
    } else if ((type === 'ed' || type === 'mixed-ed') && !outro) {
      outro = interval;
    } else if (type === 'recap' && !recap) {
      recap = interval;
    }
  }

  const found = Boolean(intro || outro || recap);
  return {
    found,
    source: found ? 'aniskip' : 'none',
    malId,
    intro,
    outro,
    recap,
  };
}

/**
 * Returns the active verified skip button for the exact current playback timestamp.
 * Guarantees Skip Intro NEVER appears outside verified opening timestamps.
 */
export function findActiveSkipSegment(
  currentTime: number,
  skipTimes: EpisodeSkipTimes | null | undefined
): SkipInterval | null {
  if (!skipTimes || !skipTimes.found || !Number.isFinite(currentTime) || currentTime < 0) {
    return null;
  }

  // Stop showing the button 2 seconds before the segment ends so clicking never feels useless
  const isInside = (seg: { start: number; end: number } | null): boolean => {
    if (!seg) return false;
    return currentTime >= Math.max(0, seg.start - 0.5) && currentTime < seg.end - 1.5;
  };

  if (isInside(skipTimes.intro) && skipTimes.intro) {
    return {
      type: 'op',
      start: skipTimes.intro.start,
      end: skipTimes.intro.end,
      label: 'Skip Intro',
    };
  }
  if (isInside(skipTimes.recap) && skipTimes.recap) {
    return {
      type: 'recap',
      start: skipTimes.recap.start,
      end: skipTimes.recap.end,
      label: 'Skip Recap',
    };
  }
  if (isInside(skipTimes.outro) && skipTimes.outro) {
    return {
      type: 'ed',
      start: skipTimes.outro.start,
      end: skipTimes.outro.end,
      label: 'Skip Outro',
    };
  }

  return null;
}
