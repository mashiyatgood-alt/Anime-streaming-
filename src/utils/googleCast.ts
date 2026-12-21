import type { CastMediaPayload } from './castProtocol';

/**
 * Official Google Cast Web Sender SDK integration wrapper.
 * Honestly checks whether VITE_GOOGLE_CAST_APP_ID is configured and whether
 * the Google Cast Sender SDK is available in the current browser.
 * Never simulates discovery, devices, or playback sync.
 */

export type GoogleCastAvailability =
  | 'unconfigured'
  | 'unavailable'
  | 'initializing'
  | 'no_devices'
  | 'available'
  | 'connecting'
  | 'connected';

export interface GoogleCastSnapshot {
  availability: GoogleCastAvailability;
  appIdConfigured: boolean;
  deviceName: string | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  error: string | null;
}

const CAST_SDK_URL = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';

function getConfiguredAppId(): string {
  try {
    const raw = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_GOOGLE_CAST_APP_ID;
    return String(raw || '').trim();
  } catch {
    return '';
  }
}

declare global {
  interface Window {
    __onGCastApiAvailable?: (isAvailable: boolean) => void;
    cast?: {
      framework?: {
        CastContext: {
          getInstance: () => any;
        };
        CastContextEventType?: Record<string, string>;
        CastState?: Record<string, string>;
        RemotePlayer?: new () => any;
        RemotePlayerController?: new (player: any) => any;
        AutoJoinPolicy?: Record<string, string>;
      };
    };
    chrome?: {
      cast?: {
        AutoJoinPolicy?: Record<string, string>;
        media?: {
          MediaInfo: new (contentId: string, contentType: string) => any;
          GenericMediaMetadata: new () => any;
          LoadRequest: new (mediaInfo: any) => any;
          Track?: new (trackId: number, trackType: string) => any;
          TrackType?: { TEXT: string };
          TextTrackType?: { SUBTITLES: string };
          EditTracksInfoRequest?: new (activeTrackIds: number[]) => any;
        };
      };
    };
  }
}

let sdkLoadPromise: Promise<boolean> | null = null;
let sdkInitialized = false;
let currentSnapshot: GoogleCastSnapshot = {
  availability: getConfiguredAppId() ? 'initializing' : 'unconfigured',
  appIdConfigured: Boolean(getConfiguredAppId()),
  deviceName: null,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  volume: 1,
  isMuted: false,
  error: null,
};

const listeners = new Set<(snap: GoogleCastSnapshot) => void>();

function notifyListeners(patch: Partial<GoogleCastSnapshot>) {
  currentSnapshot = { ...currentSnapshot, ...patch };
  for (const cb of listeners) {
    try {
      cb(currentSnapshot);
    } catch {
      // Ignore subscriber error
    }
  }
}

export function getGoogleCastSnapshot(): GoogleCastSnapshot {
  return currentSnapshot;
}

export function subscribeGoogleCast(cb: (snap: GoogleCastSnapshot) => void): () => void {
  listeners.add(cb);
  cb(currentSnapshot);
  return () => {
    listeners.delete(cb);
  };
}

function loadCastSdkScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.cast?.framework?.CastContext) return Promise.resolve(true);
  if (sdkLoadPromise) return sdkLoadPromise;

  sdkLoadPromise = new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };

    const prevHandler = window.__onGCastApiAvailable;
    window.__onGCastApiAvailable = (isAvailable: boolean) => {
      if (typeof prevHandler === 'function') prevHandler(isAvailable);
      finish(Boolean(isAvailable && window.cast?.framework));
    };

    const existing = document.querySelector(`script[src="${CAST_SDK_URL}"]`);
    if (!existing) {
      const script = document.createElement('script');
      script.src = CAST_SDK_URL;
      script.async = true;
      script.onerror = () => finish(false);
      document.head.appendChild(script);
    }

    window.setTimeout(() => {
      finish(Boolean(window.cast?.framework?.CastContext));
    }, 6000);
  });

  return sdkLoadPromise;
}

export async function initializeGoogleCast(): Promise<GoogleCastSnapshot> {
  const appId = getConfiguredAppId();
  if (!appId) {
    notifyListeners({
      availability: 'unconfigured',
      appIdConfigured: false,
      error: null,
    });
    return currentSnapshot;
  }

  if (sdkInitialized) return currentSnapshot;
  notifyListeners({ availability: 'initializing', appIdConfigured: true, error: null });

  const loaded = await loadCastSdkScript();
  if (!loaded || !window.cast?.framework?.CastContext) {
    notifyListeners({
      availability: 'unavailable',
      error: 'Google Cast SDK is not available in this browser (use Chromium/Chrome on HTTPS).',
    });
    return currentSnapshot;
  }

  try {
    const context = window.cast.framework.CastContext.getInstance();
    context.setOptions({
      receiverApplicationId: appId,
      autoJoinPolicy: window.chrome?.cast?.AutoJoinPolicy?.ORIGIN_SCOPED,
    });

    const castStateEvent = window.cast.framework.CastContextEventType?.CAST_STATE_CHANGED;
    if (castStateEvent) {
      context.addEventListener(castStateEvent, (evt: { castState?: string }) => {
        const states = window.cast?.framework?.CastState;
        const st = evt?.castState;
        if (st === states?.CONNECTED) {
          const session = context.getCurrentSession();
          const device = session?.getCastDevice?.();
          notifyListeners({
            availability: 'connected',
            deviceName: device?.friendlyName || 'Chromecast Device',
            error: null,
          });
        } else if (st === states?.CONNECTING) {
          notifyListeners({ availability: 'connecting', error: null });
        } else if (st === states?.NOT_CONNECTED) {
          notifyListeners({ availability: 'available', deviceName: null, error: null });
        } else if (st === states?.NO_DEVICES_AVAILABLE) {
          notifyListeners({ availability: 'no_devices', deviceName: null, error: null });
        }
      });
    }

    sdkInitialized = true;
    const initialState = context.getCastState?.();
    const states = window.cast.framework.CastState;
    if (initialState === states?.CONNECTED) {
      const session = context.getCurrentSession();
      notifyListeners({
        availability: 'connected',
        deviceName: session?.getCastDevice?.()?.friendlyName || 'Chromecast Device',
      });
    } else if (initialState === states?.NOT_CONNECTED) {
      notifyListeners({ availability: 'available' });
    } else {
      notifyListeners({ availability: 'no_devices' });
    }
  } catch (err) {
    notifyListeners({
      availability: 'unavailable',
      error: err instanceof Error ? err.message : 'Failed to initialize Google Cast SDK',
    });
  }

  return currentSnapshot;
}

export async function requestGoogleCastSession(): Promise<{ ok: boolean; error?: string }> {
  const snap = await initializeGoogleCast();
  if (!snap.appIdConfigured) {
    return {
      ok: false,
      error: 'Google Cast requires VITE_GOOGLE_CAST_APP_ID. Use the 6-digit TV pairing code instead.',
    };
  }
  const context = window.cast?.framework?.CastContext?.getInstance();
  if (!context) {
    return {
      ok: false,
      error: 'Google Cast SDK is unavailable in this browser.',
    };
  }
  try {
    await context.requestSession();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Cast session request cancelled or failed.',
    };
  }
}

export async function loadMediaOnGoogleCast(media: CastMediaPayload): Promise<{ ok: boolean; error?: string }> {
  const context = window.cast?.framework?.CastContext?.getInstance();
  const session = context?.getCurrentSession?.();
  if (!session || !window.chrome?.cast?.media) {
    return { ok: false, error: 'No active Google Cast session.' };
  }
  if (!media.streamUrl) {
    return { ok: false, error: 'No direct stream URL available to cast.' };
  }

  const absoluteUrl = media.streamUrl.startsWith('/')
    ? `${window.location.origin}${media.streamUrl}`
    : media.streamUrl;

  const contentType = absoluteUrl.toLowerCase().includes('.m3u8')
    ? 'application/x-mpegURL'
    : absoluteUrl.toLowerCase().includes('.mpd')
      ? 'application/dash+xml'
      : 'video/mp4';

  const mediaInfo = new window.chrome.cast.media.MediaInfo(absoluteUrl, contentType);
  const metadata = new window.chrome.cast.media.GenericMediaMetadata();
  metadata.title = media.episodeNumber
    ? `${media.title} — Episode ${media.episodeNumber}`
    : media.title;
  metadata.subtitle = media.episodeTitle || 'soraka.tv';
  if (media.coverUrl) {
    metadata.images = [{ url: media.coverUrl }];
  }
  mediaInfo.metadata = metadata;

  const tracks: any[] = [];
  if (
    Array.isArray(media.availableSubtitles) &&
    window.chrome.cast.media.Track &&
    window.chrome.cast.media.TrackType?.TEXT &&
    window.chrome.cast.media.TextTrackType?.SUBTITLES
  ) {
    media.availableSubtitles.forEach((sub, idx) => {
      if (!sub.url) return;
      const track = new window.chrome!.cast!.media!.Track!(idx + 1, window.chrome!.cast!.media!.TrackType!.TEXT);
      track.trackContentId = sub.url.startsWith('/') ? `${window.location.origin}${sub.url}` : sub.url;
      track.trackContentType = 'text/vtt';
      track.subtype = window.chrome!.cast!.media!.TextTrackType!.SUBTITLES;
      track.name = sub.label;
      track.language = sub.lang;
      tracks.push(track);
    });
    if (tracks.length > 0) {
      mediaInfo.tracks = tracks;
    }
  }

  const request = new window.chrome.cast.media.LoadRequest(mediaInfo);
  request.currentTime = Math.max(0, media.position || 0);
  request.autoplay = media.isPlaying !== false;

  try {
    await session.loadMedia(request);
    notifyListeners({ isPlaying: request.autoplay, currentTime: request.currentTime, error: null });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to load media on Chromecast.',
    };
  }
}

export function disconnectGoogleCast(): void {
  try {
    const context = window.cast?.framework?.CastContext?.getInstance();
    context?.endCurrentSession?.(true);
  } catch {
    // Ignore disconnect errors
  }
  notifyListeners({
    availability: getConfiguredAppId() ? 'available' : 'unconfigured',
    deviceName: null,
    isPlaying: false,
  });
}
