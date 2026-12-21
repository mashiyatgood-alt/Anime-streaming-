export type StallRecoveryAction =
  | 'none'
  | 'hls-restart-load'
  | 'hls-recover-media'
  | 'switch-mirror';

export interface StallEvaluationInput {
  isStreamVideo: boolean;
  hasStreamUrl: boolean;
  isLoadingStream: boolean;
  isPaused: boolean;
  isEnded: boolean;
  isBuffering: boolean;
  readyState: number;
  stallElapsedMs: number;
  recoveryAttempt: number;
  isHls: boolean;
}

/**
 * Pure state-machine helper that decides when a hung HTML5/HLS video stream
 * (e.g. "Buffering stream..." while network is fast but upstream CDN stalls)
 * should attempt soft HLS buffer recovery vs. immediately fail over to the next mirror.
 */
export function evaluatePlaybackStallRecovery(input: StallEvaluationInput): StallRecoveryAction {
  if (
    !input.isStreamVideo ||
    !input.hasStreamUrl ||
    input.isLoadingStream ||
    input.isPaused ||
    input.isEnded
  ) {
    return 'none';
  }

  // Video has playable buffered frames and is not waiting
  if (!input.isBuffering && input.readyState >= 3) {
    return 'none';
  }

  // Give initial load / normal seek a fair 4.5s window before intervening
  if (input.stallElapsedMs < 4500) {
    return 'none';
  }

  // For HLS streams, attempt one fast fragment reload before jumping mirrors
  if (input.isHls && input.recoveryAttempt === 0 && input.stallElapsedMs >= 4500 && input.stallElapsedMs < 8500) {
    return 'hls-restart-load';
  }

  // Direct MP4 streams or stalled HLS streams past threshold switch mirror immediately
  const switchThresholdMs = input.isHls ? 8500 : 7500;
  if (input.stallElapsedMs >= switchThresholdMs) {
    return 'switch-mirror';
  }

  return 'none';
}

/**
 * Scores direct stream hosts so fast HLS/CDN edges (xtwap, cloudflare r2, archive,
 * animeheaven) are preferred over throttled file lockers like pixeldrain when both are valid.
 */
export function scoreStreamHostReliability(url: string, label = ''): number {
  const combined = `${url} ${label}`.toLowerCase();
  if (/\.m3u8(\?|$)/i.test(url) || /hls\.xtwap\.top/i.test(combined)) return 100;
  if (/r2\.dev|cloudflare|bunnycdn|fastly|cloudfront|akamaized/i.test(combined)) return 95;
  if (/wibufile|animeheaven\.me/i.test(combined)) return 85;
  if (/mp4upload|ok\.ru/i.test(combined)) return 75;
  if (/archive\.org/i.test(combined)) return 70;
  if (/pixeldrain\.com/i.test(combined)) return 48; // Often rate-limits mid-episode
  if (/blogger\.com|googlevideo\.com/i.test(combined)) return 35;
  return 60;
}

export function normalizeProgressAdvance(
  prevTime: number,
  nextTime: number,
  minDelta = 0.04
): boolean {
  if (!Number.isFinite(nextTime) || nextTime < 0) return false;
  if (!Number.isFinite(prevTime) || prevTime < 0) return nextTime > 0;
  return nextTime > prevTime + minDelta;
}
