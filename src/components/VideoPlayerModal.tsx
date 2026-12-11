import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Bookmark,
  Cast,
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  DownloadCloud,
  FastForward,
  Lock,
  RefreshCw,
  SkipForward,
  Users,
  X,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { isEpisodeAllowed, isOfflineAllowed, isResolutionAllowed } from '../data/subscriptions';
import type {
  Episode,
  MediaItem,
  SankaProvider,
  VideoResolution,
} from '../types/media';
import {
  buildFullEpisodeSequence,
  buildYoutubeEmbedUrl,
  findMirrorForResolution,
  getAnimeSagaGroups,
  resolveMediaEpisodes,
  shouldShowSkipIntro,
  shouldShowSkipOutro,
} from '../utils/episodeHelpers';
import {
  cancelOfflineEpisodeDownload,
  getOfflineEpisode,
  makeOfflineEpisodeKey,
  readCachedOfflineVideoAsset,
  resolveOfflineDirectVideoUrl,
} from '../utils/offlineVault';
import { calculateVideoProgressPercent, formatDuration } from '../utils/progress';
import { isFrameBlockedStreamUrl, isSafeEmbedUrl } from '../utils/sankaMapper';
import { shouldApplyRemoteSeek } from '../utils/watchParty';
import { AuthGateModal } from './AuthGateModal';
import { MediaPoster } from './MediaPoster';
import { SmartDropdown } from './SmartDropdown';
import { WatchPartyPanel, type FloatingPartyReaction } from './WatchPartyPanel';

interface VideoPlayerModalProps {
  item: MediaItem;
  initialEpisodeNumber?: number;
  initialWatchPartyCode?: string | null;
  autoOpenWatchParty?: boolean;
  autoCreateWatchParty?: boolean;
  onClose: () => void;
}

function isEmbedStreamAllowed(url: string, kind: string): boolean {
  if (!url) return false;
  if (isFrameBlockedStreamUrl(url)) return false;
  if (kind === 'video' || url.startsWith('/api/')) return true;
  return isSafeEmbedUrl(url);
}

function isHlsStreamUrl(url: string): boolean {
  if (!url) return false;
  if (/\.m3u8(\?|$)/i.test(url)) return true;
  if (url.startsWith('/api/video-proxy')) {
    try {
      const parsed = new URL(url, 'http://localhost');
      const target = parsed.searchParams.get('url') || '';
      return /\.m3u8(\?|$)/i.test(target) || /hls\.php/i.test(target);
    } catch {
      return /m3u8|hls\.php/i.test(url);
    }
  }
  return false;
}

export function VideoPlayerModal({
  item,
  initialEpisodeNumber = 1,
  initialWatchPartyCode = null,
  autoOpenWatchParty = false,
  autoCreateWatchParty = false,
  onClose,
}: VideoPlayerModalProps) {
  const {
    user,
    profile,
    progress,
    subscription,
    openPricingModal,
    openCastModal,
    activeCastCode,
    saveProgressBookmark,
    offlineEpisodes,
    offlineEpisodeProgress,
    saveOfflineEpisode,
    cancelOfflineEpisodeDownload,
    activeWatchPartyCode,
    setActiveWatchPartyCode,
  } = usePlatform();

  const [resolvedEpisodes, setResolvedEpisodes] = useState<Episode[]>(() => {
    const raw = resolveMediaEpisodes(item);
    const minNum = raw.reduce((m, e) => Math.min(m, e.number), raw[0]?.number || 1);
    return minNum > 1 || (item.episodeCount || 0) > raw.length
      ? buildFullEpisodeSequence(item, raw, new Map(), item.episodeCount)
      : raw;
  });
  const [resolvedProvider, setResolvedProvider] = useState<SankaProvider | undefined>(
    item.sankaProvider
  );
  const [resolvingSeries, setResolvingSeries] = useState<boolean>(false);

  useEffect(() => {
    const initial = resolveMediaEpisodes(item);
    const minInit = initial.reduce((m, e) => Math.min(m, e.number), initial[0]?.number || 1);
    const fullInitial =
      minInit > 1 || (item.episodeCount || 0) > initial.length
        ? buildFullEpisodeSequence(item, initial, new Map(), item.episodeCount)
        : initial;
    setResolvedEpisodes(fullInitial);
    setResolvedProvider(item.sankaProvider);

    const hasSankaEpisodeIds = fullInitial.some((e) => Boolean(e.sankaEpisodeId));
    if (hasSankaEpisodeIds) {
      setResolvingSeries(false);
      return;
    }

    let active = true;
    setResolvingSeries(true);

    const url = item.sankaAnimeId
      ? `/api/sanka/anime/${encodeURIComponent(item.sankaAnimeId)}?provider=${encodeURIComponent(
          item.sankaProvider || ''
        )}&id=${encodeURIComponent(item.id)}`
      : `/api/resolve-anime?${new URLSearchParams({
          title: item.title,
          nativeTitle: item.nativeTitle || '',
          aliases: (item.aliases || []).join('|'),
          mediaType: item.mediaType,
        }).toString()}`;

    fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.item) return;
        if (Array.isArray(data.item.episodes) && data.item.episodes.length > 0) {
          const serverEps = data.item.episodes as Episode[];
          const minSrv = serverEps.reduce((m, e) => Math.min(m, e.number), serverEps[0]?.number || 1);
          const mergedSeq =
            minSrv > 1 || (item.episodeCount || 0) > serverEps.length
              ? buildFullEpisodeSequence(
                  item,
                  serverEps,
                  new Map(),
                  Math.max(item.episodeCount || 0, serverEps.length)
                )
              : serverEps;
          setResolvedEpisodes(mergedSeq);
        }
        if (data.item.sankaProvider) {
          setResolvedProvider(data.item.sankaProvider);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setResolvingSeries(false);
      });

    return () => {
      active = false;
    };
  }, [item]);

  const episodes: Episode[] = resolvedEpisodes;
  const savedProg = progress[item.id];
  const [epNum, setEpNum] = useState<number>(
    savedProg?.episodeNumber && initialEpisodeNumber === 1
      ? savedProg.episodeNumber
      : initialEpisodeNumber
  );
  const currentEpisode =
    episodes.find((e) => e.number === epNum) || episodes[0];

  const latestReleasedEpisode = useMemo(() => {
    let maxEp = 0;
    for (const ep of episodes) {
      if (ep.sankaEpisodeId && ep.number > maxEp) {
        maxEp = ep.number;
      }
    }
    return maxEp;
  }, [episodes]);

  const [sankaStreamUrl, setSankaStreamUrl] = useState<string>(currentEpisode?.streamUrl || '');
  const [streamKind, setStreamKind] = useState<'video' | 'iframe'>('iframe');
  const [sankaQualities, setSankaQualities] = useState<
    Array<{ title: string; serverList: Array<{ title: string; serverId: string }> }>
  >([]);
  const [activeServerLabel, setActiveServerLabel] = useState<string>('HD Auto');
  const [loadingStream, setLoadingStream] = useState<boolean>(true);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [streamReloadTick, setStreamReloadTick] = useState<number>(0);
  const [fallbackYoutubeId, setFallbackYoutubeId] = useState<string>(
    currentEpisode?.youtubeVideoId || ''
  );
  const [offlineDirectBlobUrl, setOfflineDirectBlobUrl] = useState<string>('');

  const [selectedSagaId, setSelectedSagaId] = useState<string>('');
  const [epChunkPage, setEpChunkPage] = useState<number>(1);
  const sagaGroups = useMemo(
    () => getAnimeSagaGroups(item.title, episodes),
    [item.title, episodes]
  );
  const activeSaga = useMemo(() => {
    if (sagaGroups.length === 0) return null;
    return sagaGroups.find((g) => g.id === selectedSagaId) || sagaGroups[0];
  }, [sagaGroups, selectedSagaId]);

  useEffect(() => {
    if (!currentEpisode) return;
    const owningSaga = sagaGroups.find((g) =>
      g.episodes.some((ep) => ep.number === currentEpisode.number)
    );
    if (owningSaga) {
      setSelectedSagaId(owningSaga.id);
      const idxInSaga = owningSaga.episodes.findIndex(
        (e) => e.number === currentEpisode.number
      );
      if (idxInSaga >= 0) {
        setEpChunkPage(Math.floor(idxInSaga / 24) + 1);
      }
    }
  }, [sagaGroups, currentEpisode]);

  const [isPlaying, setIsPlaying] = useState(true);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState<number>(
    savedProg?.episodeNumber === epNum ? savedProg.timestampSeconds : 0
  );
  const [playbackRate, setPlaybackRate] = useState(1);
  const [playbackSignal, setPlaybackSignal] = useState<{
    seq: number;
    kind: 'play' | 'pause' | 'seek';
  }>({ seq: 0, kind: 'play' });
  const [resolution, setResolution] = useState<VideoResolution>(
    item.resolutions.includes(profile.preferredResolution) &&
      isResolutionAllowed(subscription.tier, profile.preferredResolution, user?.email)
      ? profile.preferredResolution
      : isResolutionAllowed(subscription.tier, '1080p', user?.email)
        ? '1080p'
        : 'Auto'
  );
  const [bookmarkFeedback, setBookmarkFeedback] = useState<string | null>(null);
  const [controlFeedback, setControlFeedback] = useState<string | null>(null);
  const [autoNextEnabled, setAutoNextEnabled] = useState<boolean>(true);
  const [upNextCountdown, setUpNextCountdown] = useState<number | null>(null);
  const [partyOpen, setPartyOpen] = useState<boolean>(
    Boolean(initialWatchPartyCode || activeWatchPartyCode || autoOpenWatchParty || autoCreateWatchParty)
  );
  const [partyCode, setPartyCode] = useState<string | null>(
    initialWatchPartyCode || activeWatchPartyCode
  );
  const [floatingReactions, setFloatingReactions] = useState<FloatingPartyReaction[]>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const failedUrlsRef = useRef<Set<string>>(new Set());
  const failedServerIdsRef = useRef<Set<string>>(new Set());
  const failoverInFlightRef = useRef<boolean>(false);
  const remoteSyncGuardUntilRef = useRef<number>(0);
  const youtubeIframeRef = useRef<HTMLIFrameElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const timeRef = useRef(currentTime);
  timeRef.current = currentTime;

  const flashControlFeedback = useCallback((msg: string) => {
    setControlFeedback(msg);
    window.setTimeout(() => {
      setControlFeedback((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  useEffect(() => {
    setActiveWatchPartyCode(partyCode);
  }, [partyCode, setActiveWatchPartyCode]);

  const activeProvider: SankaProvider =
    currentEpisode?.sankaProvider || resolvedProvider || 'otakudesu';

  // Reset per-episode failed stream tracking
  useEffect(() => {
    failedUrlsRef.current.clear();
    failedServerIdsRef.current.clear();
    failoverInFlightRef.current = false;
  }, [item.id, currentEpisode?.number, streamReloadTick]);

  // Resolve real full-episode stream (direct MP4/HLS, sankaEpisodeId mirror, or verified safe embed)
  useEffect(() => {
    setSankaStreamUrl(currentEpisode?.streamUrl || '');
    setFallbackYoutubeId(currentEpisode?.youtubeVideoId || '');
    setStreamKind(
      currentEpisode?.streamUrl && (/\.(mp4|webm|m3u8)(\?|$)/i.test(currentEpisode.streamUrl) || isHlsStreamUrl(currentEpisode.streamUrl))
        ? 'video'
        : 'iframe'
    );
    setSankaQualities([]);
    setActiveServerLabel('HD Auto');
    setStreamError(null);

    if (resolvingSeries) {
      setLoadingStream(true);
      return;
    }

    const offlineRecord = getOfflineEpisode(item.id, currentEpisode?.number || 1);
    const offlinePlaybackUrl =
      offlineRecord?.status === 'cached'
        ? offlineRecord.resolvedMediaPlaylistUrl || offlineRecord.streamUrl || ''
        : '';

    if (offlinePlaybackUrl && typeof navigator !== 'undefined' && !navigator.onLine) {
      setSankaStreamUrl(offlinePlaybackUrl);
      setStreamKind(
        offlineRecord?.streamKind === 'video' || isHlsStreamUrl(offlinePlaybackUrl)
          ? 'video'
          : 'iframe'
      );
      setActiveServerLabel(`Offline Vault · ${offlineRecord?.resolution || 'HD'}`);
      setStreamError(null);
      setLoadingStream(false);
      return;
    }

    if (currentEpisode?.streamUrl) {
      setLoadingStream(false);
      return;
    }

    let active = true;
    setLoadingStream(true);

    const titleResolveUrl = `/api/stream/resolve-by-title?${new URLSearchParams({
      title: item.title,
      nativeTitle: item.nativeTitle || '',
      aliases: (item.aliases || []).join('|'),
      ep: String(currentEpisode?.number || 1),
      mediaType: item.mediaType,
    }).toString()}`;

    const endpoint = currentEpisode?.sankaEpisodeId
      ? `/api/stream/episode?${new URLSearchParams({
          provider: activeProvider,
          episodeId: currentEpisode.sankaEpisodeId,
        }).toString()}`
      : titleResolveUrl;

    const applyStreamData = (sankaData: any): boolean => {
      const directUrl =
        typeof sankaData?.defaultStreamingUrl === 'string'
          ? sankaData.defaultStreamingUrl.trim()
          : '';
      const resolvedKind = sankaData?.streamKind === 'video' ? 'video' : 'iframe';
      const safeDirectUrl =
        directUrl && isEmbedStreamAllowed(directUrl, resolvedKind) && sankaData?.streamEmbeddable !== false
          ? directUrl
          : '';

      if (Array.isArray(sankaData?.qualities)) {
        setSankaQualities(sankaData.qualities);
      }

      if (safeDirectUrl) {
        setSankaStreamUrl(safeDirectUrl);
        setStreamKind(resolvedKind);
        if (typeof sankaData?.activeServerLabel === 'string' && sankaData.activeServerLabel) {
          setActiveServerLabel(sankaData.activeServerLabel);
        }
        setStreamError(null);
        return true;
      }
      return false;
    };

    fetch(endpoint)
      .then((r) => (r.ok ? r.json() : null))
      .then(async (sankaData) => {
        if (!active) return;
        if (applyStreamData(sankaData)) return;

        // If episodeId mirror failed, cross-resolve across all providers by title + aliases
        if (currentEpisode?.sankaEpisodeId) {
          const altRes = await fetch(titleResolveUrl).catch(() => null);
          const altData = altRes && altRes.ok ? await altRes.json() : null;
          if (!active) return;
          if (applyStreamData(altData)) return;
        }

        if (offlinePlaybackUrl) {
          setSankaStreamUrl(offlinePlaybackUrl);
          setStreamKind(offlineRecord?.streamKind === 'video' ? 'video' : 'iframe');
          setActiveServerLabel(`Offline Vault · ${offlineRecord?.resolution || 'HD'}`);
          setStreamError(null);
          return;
        }

        setSankaStreamUrl('');
        setStreamError(null);
      })
      .catch(() => {
        if (!active) return;
        if (offlinePlaybackUrl) {
          setSankaStreamUrl(offlinePlaybackUrl);
          setStreamKind(offlineRecord?.streamKind === 'video' ? 'video' : 'iframe');
          setActiveServerLabel(`Offline Vault · ${offlineRecord?.resolution || 'HD'}`);
          setStreamError(null);
        } else {
          setSankaStreamUrl('');
          setStreamError(null);
        }
      })
      .finally(() => {
        if (active) setLoadingStream(false);
      });

    return () => {
      active = false;
    };
  }, [
    activeProvider,
    currentEpisode?.number,
    currentEpisode?.sankaEpisodeId,
    currentEpisode?.streamUrl,
    currentEpisode?.youtubeVideoId,
    item.aliases,
    item.mediaType,
    item.nativeTitle,
    item.title,
    resolvingSeries,
    streamReloadTick,
  ]);

  // Discover verified full-episode YouTube stream only
  useEffect(() => {
    if (resolvingSeries || loadingStream || sankaStreamUrl) return;
    let active = true;
    const params = new URLSearchParams({
      title: item.title,
      aliases: (item.aliases || []).join('|'),
      ep: String(currentEpisode?.number || 1),
      mediaType: item.mediaType,
    });
    fetch(`/api/anime-video?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active) return;
        if (typeof data?.youtubeVideoId === 'string' && data.youtubeVideoId) {
          setFallbackYoutubeId(data.youtubeVideoId);
        } else {
          setFallbackYoutubeId('');
        }
      })
      .catch(() => {
        if (active) {
          setFallbackYoutubeId('');
        }
      });
    return () => {
      active = false;
    };
  }, [
    currentEpisode?.number,
    item.aliases,
    item.mediaType,
    item.title,
    loadingStream,
    resolvingSeries,
    sankaStreamUrl,
  ]);

  // Sync live Cast room if user is currently casting to Smart TV / device
  useEffect(() => {
    if (!activeCastCode) return;
    void fetch(`/api/cast/session/${encodeURIComponent(activeCastCode)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        episodeNumber: currentEpisode?.number || 1,
        episodeTitle: currentEpisode?.title,
        streamUrl: sankaStreamUrl || undefined,
        streamKind: sankaStreamUrl
          ? streamKind
          : fallbackYoutubeId
            ? 'youtube'
            : 'iframe',
        youtubeVideoId: !sankaStreamUrl ? fallbackYoutubeId || undefined : undefined,
        isPlaying,
      }),
    }).catch(() => {});
  }, [
    activeCastCode,
    currentEpisode?.number,
    currentEpisode?.title,
    fallbackYoutubeId,
    isPlaying,
    sankaStreamUrl,
    streamKind,
  ]);

  const handleSelectSankaServer = async (
    quality: string,
    serverTitle: string,
    serverId: string
  ) => {
    setStreamError(null);
    setLoadingStream(true);
    try {
      const params = new URLSearchParams({
        provider: activeProvider,
        serverId,
      });
      const res = await fetch(`/api/stream/server?${params.toString()}`);
      if (!res.ok) {
        failedServerIdsRef.current.add(serverId);
        setStreamError('Mirror unavailable. Please choose another server.');
        return;
      }
      const data = await res.json();
      const nextUrl = typeof data?.url === 'string' ? data.url.trim() : '';
      const nextKind = data?.streamKind === 'video' ? 'video' : 'iframe';
      if (nextUrl && isEmbedStreamAllowed(nextUrl, nextKind) && data?.embeddable !== false) {
        setActiveServerLabel(`${quality} · ${serverTitle}`);
        setStreamKind(nextKind);
        setSankaStreamUrl(nextUrl);
      } else {
        failedServerIdsRef.current.add(serverId);
        setStreamError(`Mirror "${quality} · ${serverTitle}" blocked unsafe ads/sandbox. Try another mirror.`);
      }
    } catch {
      setStreamError('Network error while switching mirror.');
    } finally {
      setLoadingStream(false);
    }
  };

  // Automatic failover across mirrors if HTML5 <video> or HLS playback fails
  const handleVideoPlaybackFailure = useCallback(async () => {
    if (failoverInFlightRef.current) return;
    failoverInFlightRef.current = true;
    const brokenUrl = sankaStreamUrl;
    if (brokenUrl) {
      failedUrlsRef.current.add(brokenUrl);
    }

    try {
      const flatMirrors = sankaQualities.flatMap((q) =>
        (q.serverList || []).map((srv) => ({
          quality: q.title,
          serverTitle: srv.title.trim(),
          serverId: srv.serverId,
        }))
      );

      for (const mirror of flatMirrors) {
        const label = `${mirror.quality} · ${mirror.serverTitle}`;
        if (label === activeServerLabel || failedServerIdsRef.current.has(mirror.serverId)) {
          continue;
        }
        failedServerIdsRef.current.add(mirror.serverId);
        try {
          const params = new URLSearchParams({
            provider: activeProvider,
            serverId: mirror.serverId,
          });
          const res = await fetch(`/api/stream/server?${params.toString()}`);
          if (!res.ok) continue;
          const data = await res.json();
          const nextUrl = typeof data?.url === 'string' ? data.url.trim() : '';
          const nextKind = data?.streamKind === 'video' ? 'video' : 'iframe';
          if (
            nextUrl &&
            !failedUrlsRef.current.has(nextUrl) &&
            isEmbedStreamAllowed(nextUrl, nextKind) &&
            data?.embeddable !== false
          ) {
            setActiveServerLabel(label);
            setStreamKind(nextKind);
            setSankaStreamUrl(nextUrl);
            setStreamError(null);
            flashControlFeedback(`Switched to mirror: ${mirror.serverTitle}`);
            return;
          }
        } catch {
          // Try next mirror
        }
      }

      // If no working mirror remains, clear broken video URL so fallback or clean message renders
      setSankaStreamUrl('');
      setStreamError('Direct stream failed to decode. Searching alternate verified mirrors...');
    } finally {
      failoverInFlightRef.current = false;
    }
  }, [activeProvider, activeServerLabel, flashControlFeedback, sankaQualities, sankaStreamUrl]);

  // Attach hls.js with device-CacheStorage offline support for .m3u8 streams, and resolve direct offline MP4 blobs
  const isCurrentHls = streamKind === 'video' && isHlsStreamUrl(sankaStreamUrl);

  useEffect(() => {
    let active = true;
    let createdBlobUrl = '';
    setOfflineDirectBlobUrl('');

    if (!sankaStreamUrl || streamKind !== 'video' || isCurrentHls) {
      return;
    }

    void resolveOfflineDirectVideoUrl(sankaStreamUrl).then((blobUrl) => {
      if (!active) {
        if (blobUrl) URL.revokeObjectURL(blobUrl);
        return;
      }
      if (blobUrl) {
        createdBlobUrl = blobUrl;
        setOfflineDirectBlobUrl(blobUrl);
      }
    });

    return () => {
      active = false;
      if (createdBlobUrl) {
        URL.revokeObjectURL(createdBlobUrl);
      }
    };
  }, [isCurrentHls, sankaStreamUrl, streamKind]);

  useEffect(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    const video = videoRef.current;
    if (!video || !sankaStreamUrl || streamKind !== 'video' || !isCurrentHls) {
      return;
    }

    if (Hls.isSupported()) {
      const BaseLoader = Hls.DefaultConfig.loader as any;
      class OfflineAwareHlsLoader extends BaseLoader {
        private aborted = false;

        abort(...args: any[]) {
          this.aborted = true;
          if (typeof super.abort === 'function') {
            super.abort(...args);
          }
        }

        load(context: any, config: any, callbacks: any) {
          this.aborted = false;
          void readCachedOfflineVideoAsset(context?.url || '', context?.responseType || 'text')
            .then((cached) => {
              if (this.aborted) return;
              if (cached) {
                const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
                const stats = {
                  aborted: false,
                  loaded: cached.byteLength,
                  total: cached.byteLength,
                  chunkCount: 1,
                  bwEstimate: 0,
                  retry: 0,
                  loading: { start: now, first: now, end: now },
                  parsing: { start: now, end: now },
                  buffering: { start: now, first: now, end: now },
                };
                callbacks.onSuccess(
                  { url: context.url, data: cached.data },
                  stats,
                  context,
                  null
                );
                return;
              }
              super.load(context, config, callbacks);
            })
            .catch(() => {
              if (!this.aborted) {
                super.load(context, config, callbacks);
              }
            });
        }
      }

      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        maxBufferLength: 35,
        maxMaxBufferLength: 90,
        backBufferLength: 30,
        fragLoadingMaxRetry: 5,
        fragLoadingRetryDelay: 800,
        startFragPrefetch: true,
        loader: OfflineAwareHlsLoader as any,
      });
      hlsRef.current = hls;
      hls.loadSource(sankaStreamUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.playbackRate = playbackRate;
        void video.play().catch(() => {});
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            hls.destroy();
            void handleVideoPlaybackFailure();
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
          } else {
            hls.destroy();
            void handleVideoPlaybackFailure();
          }
        }
      });
      return () => {
        hls.destroy();
        if (hlsRef.current === hls) hlsRef.current = null;
      };
    }

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = sankaStreamUrl;
      return;
    }

    void handleVideoPlaybackFailure();
  }, [handleVideoPlaybackFailure, isCurrentHls, playbackRate, sankaStreamUrl, streamKind]);

  // Apply real playbackRate directly to HTML5 <video> element
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = playbackRate;
  }, [playbackRate, sankaStreamUrl, streamKind]);

  // Send playbackRate & quality commands to YouTube iframe when active
  useEffect(() => {
    const frame = youtubeIframeRef.current;
    if (!frame || !frame.contentWindow || sankaStreamUrl) return;
    try {
      frame.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: 'setPlaybackRate', args: [playbackRate] }),
        '*'
      );
      const qMap: Record<string, string> = {
        '2160p': 'hd2160',
        '1080p': 'hd1080',
        '720p': 'hd720',
        '480p': 'large',
        '360p': 'medium',
      };
      const vq = qMap[resolution];
      if (vq) {
        frame.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func: 'setPlaybackQuality', args: [vq] }),
          '*'
        );
      }
    } catch {
      // Ignore cross-origin frame postMessage limits
    }
  }, [playbackRate, resolution, sankaStreamUrl, fallbackYoutubeId]);

  // Sync timeline timer for embedded/YouTube streams
  useEffect(() => {
    const isEmbedStream =
      !loadingStream &&
      !resolvingSeries &&
      ((Boolean(sankaStreamUrl) && streamKind === 'iframe') ||
        (!sankaStreamUrl && Boolean(fallbackYoutubeId)));
    if (!isEmbedStream || !isPlaying) return;
    const timer = window.setInterval(() => {
      setCurrentTime((prev) => {
        const next = prev + playbackRate;
        return next >= currentEpisode.durationSeconds ? currentEpisode.durationSeconds : next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [
    loadingStream,
    resolvingSeries,
    sankaStreamUrl,
    streamKind,
    fallbackYoutubeId,
    isPlaying,
    playbackRate,
    currentEpisode.durationSeconds,
  ]);

  useEffect(() => {
    if (upNextCountdown === null) return;
    if (upNextCountdown <= 0) {
      const nextEp = currentEpisode.number + 1;
      setUpNextCountdown(null);
      setEpNum(nextEp);
      setCurrentTime(0);
      setIsPlaying(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setUpNextCountdown((c) => (c !== null ? c - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [upNextCountdown, currentEpisode.number]);

  const saveProgressRef = useRef(saveProgressBookmark);
  saveProgressRef.current = saveProgressBookmark;
  const itemRef = useRef(item);
  itemRef.current = item;

  useEffect(() => {
    const saveNow = () => {
      const targetItem = itemRef.current;
      const totalEps = Math.max(targetItem.episodeCount || 0, episodes.length);
      const pct = calculateVideoProgressPercent(
        currentEpisode.number,
        totalEps,
        timeRef.current,
        currentEpisode.durationSeconds
      );
      void saveProgressRef.current(targetItem, {
        episodeNumber: currentEpisode.number,
        totalEpisodes: totalEps,
        timestampSeconds: Math.floor(timeRef.current),
        durationSeconds: currentEpisode.durationSeconds,
        percentComplete: pct,
      });
    };

    const timer = window.setInterval(saveNow, 8000);
    return () => {
      window.clearInterval(timer);
      saveNow();
    };
  }, [currentEpisode.number, currentEpisode.durationSeconds, episodes.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleBookmarkTimestamp = async () => {
    const totalEps = Math.max(item.episodeCount || 0, episodes.length);
    const pct = calculateVideoProgressPercent(
      currentEpisode.number,
      totalEps,
      currentTime,
      currentEpisode.durationSeconds
    );
    await saveProgressBookmark(item, {
      episodeNumber: currentEpisode.number,
      totalEpisodes: totalEps,
      timestampSeconds: Math.floor(currentTime),
      durationSeconds: currentEpisode.durationSeconds,
      percentComplete: pct,
      bookmarkNote: `Bookmarked Ep. ${currentEpisode.number} at ${formatDuration(currentTime)}`,
    });
    setBookmarkFeedback(`Saved Ep. ${currentEpisode.number} · ${formatDuration(currentTime)}`);
    window.setTimeout(() => setBookmarkFeedback(null), 2500);
  };

  const handleSelectEpisode = (nextNum: number) => {
    setUpNextCountdown(null);
    setEpNum(nextNum);
    setCurrentTime(0);
    setIsPlaying(true);
    setIsBuffering(false);
  };

  const handleSkipIntro = () => {
    const targetTime = Math.min(currentEpisode.durationSeconds - 2, currentEpisode.introEndSeconds + 1);
    if (videoRef.current) {
      videoRef.current.currentTime = targetTime;
    }
    setCurrentTime(targetTime);
    setPlaybackSignal((prev) => ({ seq: prev.seq + 1, kind: 'seek' }));
    flashControlFeedback(`Skipped Intro → ${formatDuration(targetTime)}`);
  };

  const showSkipIntro = shouldShowSkipIntro(
    currentTime,
    currentEpisode.introStartSeconds,
    currentEpisode.introEndSeconds
  );
  const showSkipOutro = shouldShowSkipOutro(currentTime, currentEpisode.durationSeconds);

  const handleResolutionChange = (val: VideoResolution) => {
    if (!isResolutionAllowed(subscription.tier, val, user?.email)) {
      openPricingModal(`Upgrade to Otaku Legend for ${val} Ultra HD playback.`, 'ultimate');
      return;
    }
    setResolution(val);
    const mirror = findMirrorForResolution(sankaQualities, val);
    if (mirror && `${mirror.quality} · ${mirror.serverTitle}` !== activeServerLabel) {
      void handleSelectSankaServer(mirror.quality, mirror.serverTitle, mirror.serverId);
      flashControlFeedback(`Switched Stream to ${mirror.quality}`);
    } else {
      flashControlFeedback(`Resolution: ${val} Active`);
    }
  };

  const handleSpeedChange = (val: number) => {
    setPlaybackRate(val);
    if (videoRef.current) {
      videoRef.current.playbackRate = val;
    }
    flashControlFeedback(`Playback Speed: ${val}x`);
  };

  const offlineKey = makeOfflineEpisodeKey(item.id, currentEpisode.number);
  const offlineProgress = offlineEpisodeProgress[offlineKey];
  const isEpCachedOffline = offlineEpisodes.some(
    (r) => r.key === offlineKey && r.status === 'cached'
  );

  const handleSaveEpisodeOffline = async () => {
    if (typeof offlineProgress === 'number') {
      cancelOfflineEpisodeDownload(item.id, currentEpisode.number);
      flashControlFeedback(`Cancelled Ep. ${currentEpisode.number} download`);
      return;
    }
    if (!isOfflineAllowed(subscription.tier, user?.email)) {
      openPricingModal(
        'Offline Anime Episode & Manga Sync Queue requires Otaku Legend (৳399/mo).',
        'ultimate'
      );
      return;
    }
    try {
      const saved = await saveOfflineEpisode({
        item,
        episodeNumber: currentEpisode.number,
        episodeTitle: currentEpisode.title,
        durationSeconds: currentEpisode.durationSeconds,
        resolution,
        streamUrl: sankaStreamUrl || undefined,
        streamKind: sankaStreamUrl
          ? streamKind
          : fallbackYoutubeId
            ? 'youtube'
            : 'iframe',
        youtubeVideoId: !sankaStreamUrl ? fallbackYoutubeId || undefined : undefined,
      });
      flashControlFeedback(
        `Ep. ${currentEpisode.number} Saved to Device (${saved.estimatedSizeMb} MB)`
      );
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        flashControlFeedback('Offline save interrupted — retry on stronger signal');
      }
    }
  };

  const handleFloatingReaction = (reaction: FloatingPartyReaction) => {
    setFloatingReactions((prev) => [...prev.slice(-10), reaction]);
    window.setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((r) => r.id !== reaction.id));
    }, 2800);
  };

  const episodeIdx = episodes.findIndex((e) => e.number === currentEpisode.number);
  const prevEpisodeObj = episodeIdx > 0 ? episodes[episodeIdx - 1] : null;
  const nextEpisodeObj =
    episodeIdx >= 0 && episodeIdx < episodes.length - 1 ? episodes[episodeIdx + 1] : null;
  const hasPrevEpisode = Boolean(prevEpisodeObj);
  const hasNextEpisode = Boolean(nextEpisodeObj);
  const sagaEpisodes = activeSaga ? activeSaga.episodes : episodes;
  const totalEpChunks = Math.max(1, Math.ceil(sagaEpisodes.length / 24));
  const visibleEpisodes = sagaEpisodes.slice((epChunkPage - 1) * 24, epChunkPage * 24);
  const episodeAllowed = isEpisodeAllowed(subscription.tier, currentEpisode.number, user?.email);

  if (!user) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Streaming player for ${item.title}`}
        className="fixed inset-0 z-50 bg-[#050508]/98 backdrop-blur-2xl flex flex-col items-center justify-center p-4 animate-modal-in"
      >
        <AuthGateModal
          isOpen={true}
          targetTitle={`${item.title} — Episode ${currentEpisode.number}`}
          reason={`Sign in or create an account to unlock HD streaming for "${item.title}".`}
        />
      </div>
    );
  }

  if (!episodeAllowed) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Subscription required for ${item.title}`}
        className="fixed inset-0 z-50 bg-[#050508]/95 backdrop-blur-2xl flex items-center justify-center p-4 animate-modal-in"
      >
        <div className="relative w-full max-w-md rounded-3xl bg-[#0e0b16] border border-[#a855f7]/45 p-7 text-center space-y-5 shadow-[0_25px_80px_rgba(0,0,0,0.95)]">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close player"
            className="absolute top-4 right-4 p-2 rounded-xl bg-white/5 hover:bg-white/15 text-[#9BA1AE] hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
          <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-[#d946ef] to-[#7c3aed] flex items-center justify-center text-white shadow-[0_0_24px_rgba(217,70,239,0.5)]">
            <Lock className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#a855f7]/20 text-[#f0abfc] text-[11px] font-bold">
              <Crown className="w-3.5 h-3.5" />
              <span>VIP MEMBERSHIP REQUIRED</span>
            </span>
            <h2 className="text-xl font-display font-extrabold text-white">
              {item.title} — Ep. {currentEpisode.number}
            </h2>
            <p className="text-xs sm:text-sm text-[#CBD0DA] leading-relaxed">
              Free Explorer includes catalog browsing only. Upgrade to Soraka VIP (৳199/mo) or Otaku Legend (৳399/mo) to stream full episodes in HD/4K and cast to TV.
            </p>
          </div>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => {
                onClose();
                openPricingModal(
                  `Upgrade to stream "${item.title}" Episode ${currentEpisode.number}.`,
                  'vip'
                );
              }}
              className="soraka-btn-primary w-full py-3.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 min-h-[46px]"
            >
              <Crown className="w-4 h-4" />
              <span>View Subscription Plans</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-[#9BA1AE]"
            >
              Back to Series
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Streaming player for ${item.title}`}
      className="fixed inset-0 z-50 bg-[#050508]/95 backdrop-blur-md flex flex-col overflow-y-auto animate-modal-in"
    >
      {/* Top Player Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-6 py-3 border-b border-[#a855f7]/20 bg-[#08060e]">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-[#9BA1AE] truncate">
            {item.origin} · {item.mediaType} · {activeServerLabel} · {resolution} · {playbackRate}x
          </p>
          <h2 className="text-sm sm:text-base font-semibold text-[#F4F5F7] truncate">
            {item.title} — Ep. {currentEpisode.number}: {currentEpisode.title}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          {hasNextEpisode && (
            <button
              type="button"
              onClick={() => setAutoNextEnabled((v) => !v)}
              aria-pressed={autoNextEnabled}
              title="5s Auto-Next countdown when episode finishes"
              className={`px-2.5 py-2 text-xs font-medium rounded-lg border flex items-center gap-1.5 whitespace-nowrap min-h-[38px] transition-colors ${
                autoNextEnabled
                  ? 'bg-[#a855f7]/20 text-[#f0abfc] border-[#a855f7]/45'
                  : 'bg-[#141022] hover:bg-[#1e1833] text-[#9BA1AE] border-white/[0.1]'
              }`}
            >
              <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden lg:inline">Auto-Next</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setPartyOpen((v) => !v)}
            aria-pressed={partyOpen}
            className={`px-2.5 py-2 text-xs font-semibold rounded-lg border flex items-center gap-1.5 whitespace-nowrap min-h-[38px] transition-colors ${
              partyCode || partyOpen
                ? 'bg-[#a855f7]/25 border-[#d946ef] text-[#f0abfc]'
                : 'bg-[#141022] hover:bg-[#1e1833] text-[#e9d5ff] border-white/[0.1]'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-[#d946ef]" aria-hidden="true" />
            <span className="hidden sm:inline">{partyCode ? `Party (${partyCode})` : 'Watch Party'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSaveEpisodeOffline()}
            title={
              typeof offlineProgress === 'number'
                ? 'Tap to cancel offline download'
                : 'Save episode on this device only (zero server storage)'
            }
            className={`px-2.5 py-2 text-xs font-semibold rounded-lg border flex items-center gap-1.5 whitespace-nowrap min-h-[38px] transition-colors ${
              isEpCachedOffline
                ? 'bg-[#7c3aed]/30 border-[#a855f7] text-[#f0abfc]'
                : 'bg-[#141022] hover:bg-[#1e1833] text-[#e9d5ff] border-white/[0.1]'
            }`}
          >
            {isEpCachedOffline ? (
              <Check className="w-3.5 h-3.5 text-[#d946ef]" aria-hidden="true" />
            ) : (
              <DownloadCloud className="w-3.5 h-3.5 text-[#c084fc]" aria-hidden="true" />
            )}
            <span className="hidden lg:inline">
              {typeof offlineProgress === 'number'
                ? `${offlineProgress}% · Cancel`
                : isEpCachedOffline
                  ? 'Saved on Device'
                  : 'Save Offline'}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              openCastModal({
                mediaId: item.id,
                title: item.title,
                mediaType: item.mediaType,
                coverUrl: item.coverUrl,
                bannerUrl: item.bannerUrl,
                episodeNumber: currentEpisode.number,
                episodeTitle: currentEpisode.title,
                streamUrl: sankaStreamUrl || undefined,
                streamKind: sankaStreamUrl
                  ? streamKind
                  : fallbackYoutubeId
                    ? 'youtube'
                    : 'iframe',
                youtubeVideoId: !sankaStreamUrl ? fallbackYoutubeId || undefined : undefined,
                isPlaying,
              })
            }
            aria-label="Cast episode to Smart TV or mobile"
            className={`px-2.5 py-2 text-xs font-semibold rounded-lg border flex items-center gap-1.5 whitespace-nowrap min-h-[38px] transition-colors ${
              activeCastCode
                ? 'bg-[#a855f7]/25 border-[#d946ef] text-[#f0abfc]'
                : 'bg-[#141022] hover:bg-[#1e1833] text-[#e9d5ff] border-white/[0.1]'
            }`}
          >
            <Cast className="w-3.5 h-3.5 text-[#d946ef]" aria-hidden="true" />
            <span className="hidden lg:inline">{activeCastCode ? `Cast (${activeCastCode})` : 'Cast'}</span>
          </button>

          <button
            type="button"
            onClick={handleBookmarkTimestamp}
            className="px-2.5 py-2 text-xs font-medium rounded-lg bg-[#141022] hover:bg-[#1e1833] text-[#F4F5F7] border border-white/[0.1] flex items-center gap-1.5 whitespace-nowrap min-h-[38px]"
          >
            <Bookmark className="w-3.5 h-3.5 text-[#c084fc]" aria-hidden="true" />
            <span className="hidden sm:inline">{bookmarkFeedback || 'Bookmark'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close player"
            className="p-2 rounded-lg bg-[#141022] hover:bg-[#1e1833] text-[#F4F5F7] min-w-[38px] min-h-[38px] flex items-center justify-center border border-white/[0.08]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Main Theater Viewport + Optional Live Watch Party Drawer */}
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 sm:py-5 space-y-5 flex-1">
        <div className={`flex flex-col ${partyOpen ? 'lg:flex-row' : ''} gap-4 items-start`}>
          <div className="w-full flex-1 min-w-0 space-y-4">
            <div
              ref={stageRef}
              data-stream-kind={sankaStreamUrl ? streamKind : fallbackYoutubeId ? 'youtube' : 'none'}
              className="relative aspect-video w-full rounded-xl overflow-hidden bg-black border border-[#a855f7]/25"
            >
              {controlFeedback && (
                <div className="pointer-events-none absolute top-3 right-3 z-30 px-3 py-1.5 rounded-lg bg-[#0e0b16]/90 border border-[#d946ef]/50 text-xs font-bold text-[#f0abfc] shadow-lg animate-fade-in">
                  {controlFeedback}
                </div>
              )}

              {/* Floating Watch Party Reactions Overlay */}
              {floatingReactions.length > 0 && (
                <div className="pointer-events-none absolute inset-0 overflow-hidden z-30">
                  {floatingReactions.map((r) => (
                    <div
                      key={r.id}
                      style={{ left: `${r.leftPct}%` }}
                      className="absolute bottom-14 flex flex-col items-center animate-bounce"
                    >
                      <span className="text-2xl sm:text-3xl drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
                        {r.emoji}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-bold text-[#e9d5ff]">
                        {r.senderName}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {sankaStreamUrl ? (
                <div className="relative w-full h-full bg-black">
                  {streamKind === 'video' ? (
                    <video
                      ref={videoRef}
                      key={offlineDirectBlobUrl || sankaStreamUrl}
                      src={isCurrentHls ? undefined : offlineDirectBlobUrl || sankaStreamUrl}
                      controls
                      autoPlay
                      playsInline
                      preload="auto"
                      onLoadedMetadata={(e) => {
                        e.currentTarget.playbackRate = playbackRate;
                      }}
                      onLoadedData={() => setIsBuffering(false)}
                      onCanPlay={() => setIsBuffering(false)}
                      onPlaying={() => setIsBuffering(false)}
                      onWaiting={() => setIsBuffering(true)}
                      onStalled={() => setIsBuffering(true)}
                      onPlay={(e) => {
                        e.currentTarget.playbackRate = playbackRate;
                        setIsBuffering(false);
                        setIsPlaying(true);
                        if (Date.now() > remoteSyncGuardUntilRef.current) {
                          timeRef.current = e.currentTarget.currentTime;
                          setCurrentTime(e.currentTarget.currentTime);
                          setPlaybackSignal((prev) => ({ seq: prev.seq + 1, kind: 'play' }));
                        }
                      }}
                      onPause={(e) => {
                        setIsBuffering(false);
                        setIsPlaying(false);
                        if (Date.now() > remoteSyncGuardUntilRef.current) {
                          timeRef.current = e.currentTarget.currentTime;
                          setCurrentTime(e.currentTarget.currentTime);
                          setPlaybackSignal((prev) => ({ seq: prev.seq + 1, kind: 'pause' }));
                        }
                      }}
                      onSeeked={(e) => {
                        const seekTime = e.currentTarget.currentTime;
                        timeRef.current = seekTime;
                        setCurrentTime(seekTime);
                        if (Date.now() > remoteSyncGuardUntilRef.current) {
                          setPlaybackSignal((prev) => ({ seq: prev.seq + 1, kind: 'seek' }));
                        }
                      }}
                      onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                      onError={() => {
                        setIsBuffering(false);
                        void handleVideoPlaybackFailure();
                      }}
                      onEnded={() => {
                        setIsBuffering(false);
                        setIsPlaying(false);
                        if (hasNextEpisode) {
                          if (autoNextEnabled) {
                            setUpNextCountdown(5);
                          } else {
                            handleSelectEpisode(currentEpisode.number + 1);
                          }
                        }
                      }}
                      className="w-full h-full bg-black"
                    />
                  ) : (
                    <iframe
                      key={sankaStreamUrl}
                      title={`${item.title} Episode ${currentEpisode.number} (${activeServerLabel})`}
                      src={sankaStreamUrl}
                      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                      referrerPolicy="strict-origin-when-cross-origin"
                      className="w-full h-full border-0"
                    />
                  )}
                  {isBuffering && streamKind === 'video' && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35 z-20">
                      <div className="flex flex-col items-center gap-2 px-4 py-3 rounded-2xl bg-[#0e0b16]/85 border border-[#a855f7]/35">
                        <div className="w-7 h-7 rounded-full border-2 border-[#d946ef] border-t-transparent animate-spin" />
                        <span className="text-[11px] font-semibold text-[#e9d5ff]">
                          Buffering stream...
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              ) : fallbackYoutubeId && !loadingStream && !resolvingSeries ? (
                <div className="relative w-full h-full bg-black">
                  <iframe
                    ref={youtubeIframeRef}
                    key={`${fallbackYoutubeId}-${resolution}`}
                    title={`${item.title} Episode ${currentEpisode.number} Stream`}
                    src={buildYoutubeEmbedUrl(fallbackYoutubeId, {
                      playbackQuality: resolution,
                    })}
                    allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                    referrerPolicy="strict-origin-when-cross-origin"
                    className="w-full h-full border-0"
                  />
                </div>
              ) : (
                <div className="relative w-full h-full flex items-center justify-center bg-[#090710] overflow-hidden">
                  <MediaPoster
                    src={currentEpisode.stillUrl || item.bannerUrl || item.coverUrl}
                    fallbackSrc={item.bannerUrl || item.coverUrl}
                    alt={`${item.title} Episode ${currentEpisode.number}`}
                    title={item.title}
                    origin={item.origin}
                    mediaType={item.mediaType}
                    className="absolute inset-0 w-full h-full object-cover opacity-25 blur-sm"
                  />
                  <div className="relative z-10 max-w-md mx-auto px-6 py-5 rounded-2xl bg-black/80 border border-white/10 text-center space-y-3">
                    {resolvingSeries || loadingStream ? (
                      <>
                        <div className="w-9 h-9 mx-auto rounded-full border-2 border-[#a855f7] border-t-transparent animate-spin" />
                        <p className="text-sm font-semibold text-white">
                          {resolvingSeries
                            ? `Finding full serial episodes for ${item.title}...`
                            : `Loading Episode ${currentEpisode.number} stream...`}
                        </p>
                        <p className="text-xs text-[#9BA1AE]">
                          Extracting direct MP4 & verified clean streams
                        </p>
                      </>
                    ) : latestReleasedEpisode > 0 && currentEpisode.number > latestReleasedEpisode ? (
                      <>
                        <p className="text-sm font-bold text-white">
                          Episode {currentEpisode.number} has not aired yet.
                        </p>
                        <p className="text-xs text-[#9BA1AE]">
                          Episodes 1–{latestReleasedEpisode} are available to stream now. Jump to the latest aired episode or retry below.
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                          <button
                            type="button"
                            onClick={() => handleSelectEpisode(latestReleasedEpisode)}
                            className="soraka-btn-primary px-4 py-2 text-xs font-bold rounded-lg text-white flex items-center gap-1.5 min-h-[40px]"
                          >
                            <span>Watch Latest Ep. {latestReleasedEpisode}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setStreamReloadTick((t) => t + 1)}
                            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#141022] hover:bg-[#1e1833] text-[#e9d5ff] border border-white/[0.1] flex items-center gap-1.5 min-h-[40px]"
                          >
                            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Retry</span>
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <p className="text-sm font-bold text-white">
                          {streamError || 'No verified clean episode mirror is available for this episode yet.'}
                        </p>
                        <p className="text-xs text-[#9BA1AE]">
                          Try selecting another server mirror below or retry resolving the episode stream.
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                          <button
                            type="button"
                            onClick={() => setStreamReloadTick((t) => t + 1)}
                            className="soraka-btn-primary px-4 py-2 text-xs font-bold rounded-lg text-white flex items-center gap-1.5 min-h-[40px]"
                          >
                            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Retry Episode Stream</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Smart Skip Intro & Skip Outro Buttons */}
              {showSkipIntro && !loadingStream && upNextCountdown === null && (
                <button
                  type="button"
                  onClick={handleSkipIntro}
                  className="absolute bottom-16 right-4 z-30 px-4 py-2 rounded-xl bg-[#0e0b16]/90 hover:bg-[#7c3aed] text-white text-xs font-bold border border-[#a855f7]/60 shadow-[0_6px_24px_rgba(124,58,237,0.45)] flex items-center gap-1.5 transition-colors"
                >
                  <FastForward className="w-3.5 h-3.5 text-[#f0abfc]" aria-hidden="true" />
                  <span>Skip Intro</span>
                </button>
              )}

              {showSkipOutro && hasNextEpisode && nextEpisodeObj && upNextCountdown === null && (
                <button
                  type="button"
                  onClick={() => handleSelectEpisode(nextEpisodeObj.number)}
                  className="soraka-btn-primary absolute bottom-16 right-4 z-30 px-4 py-2 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 shadow-[0_6px_24px_rgba(217,70,239,0.5)]"
                >
                  <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Skip Outro · Next Ep {nextEpisodeObj.number}</span>
                </button>
              )}

              {/* Auto-Next Countdown Overlay */}
              {upNextCountdown !== null && hasNextEpisode && nextEpisodeObj && (
                <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
                  <div className="w-full max-w-sm rounded-2xl bg-[#0e0b16] border border-[#a855f7]/45 p-5 text-center space-y-3 shadow-2xl">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#d946ef]">
                      Auto-Next Episode
                    </p>
                    <p className="text-base font-bold text-white">
                      Up Next: Episode {nextEpisodeObj.number} in {upNextCountdown}s
                    </p>
                    <div className="flex items-center justify-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => handleSelectEpisode(nextEpisodeObj.number)}
                        className="soraka-btn-primary px-4 py-2 text-xs font-semibold rounded-xl text-white"
                      >
                        Play Now
                      </button>
                      <button
                        type="button"
                        onClick={() => setUpNextCountdown(null)}
                        className="px-4 py-2 text-xs font-medium rounded-xl bg-[#141022] hover:bg-[#1e1833] text-[#CBD0DA] border border-white/[0.1]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {partyOpen && (
            <WatchPartyPanel
              item={item}
              episodeNumber={currentEpisode.number}
              episodeTitle={currentEpisode.title}
              streamUrl={sankaStreamUrl || undefined}
              streamKind={
                sankaStreamUrl ? streamKind : fallbackYoutubeId ? 'youtube' : 'iframe'
              }
              youtubeVideoId={!sankaStreamUrl ? fallbackYoutubeId || undefined : undefined}
              isPlaying={isPlaying}
              currentTime={currentTime}
              playbackRate={playbackRate}
              playbackSignal={playbackSignal}
              partyCode={partyCode}
              autoCreateOnMount={Boolean(autoCreateWatchParty && !partyCode)}
              onPartyCodeChange={(nextCode) => {
                setPartyCode(nextCode);
                setActiveWatchPartyCode(nextCode);
              }}
              onRemoteSync={(sync) => {
                remoteSyncGuardUntilRef.current = Date.now() + 900;
                if (typeof sync.episodeNumber === 'number' && sync.episodeNumber !== epNum) {
                  setEpNum(sync.episodeNumber);
                }
                if (
                  sync.streamUrl &&
                  !sankaStreamUrl &&
                  (sync.streamKind === 'video' || sync.streamKind === 'iframe')
                ) {
                  setSankaStreamUrl(sync.streamUrl);
                  setStreamKind(sync.streamKind);
                } else if (sync.youtubeVideoId && !sankaStreamUrl && !fallbackYoutubeId) {
                  setFallbackYoutubeId(sync.youtubeVideoId);
                }
                const targetPlaying =
                  typeof sync.isPlaying === 'boolean' ? sync.isPlaying : isPlaying;
                if (typeof sync.isPlaying === 'boolean') {
                  setIsPlaying(sync.isPlaying);
                  if (videoRef.current) {
                    if (sync.isPlaying) void videoRef.current.play().catch(() => {});
                    else videoRef.current.pause();
                  }
                }
                if (typeof sync.playbackRate === 'number') {
                  setPlaybackRate(sync.playbackRate);
                  if (videoRef.current) videoRef.current.playbackRate = sync.playbackRate;
                }
                if (
                  typeof sync.currentTime === 'number' &&
                  shouldApplyRemoteSeek(timeRef.current, sync.currentTime, targetPlaying)
                ) {
                  timeRef.current = sync.currentTime;
                  setCurrentTime(sync.currentTime);
                  if (videoRef.current) {
                    videoRef.current.currentTime = sync.currentTime;
                  }
                }
              }}
              onFloatingReaction={handleFloatingReaction}
              onClosePanel={() => setPartyOpen(false)}
            />
          )}
        </div>

        {/* Episode Prev/Next & Quick Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0e0b16] border border-[#a855f7]/20 rounded-2xl px-4 py-2.5">
          <button
            type="button"
            disabled={!hasPrevEpisode}
            onClick={() => prevEpisodeObj && handleSelectEpisode(prevEpisodeObj.number)}
            className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-[#141022] hover:bg-[#1e1833] text-white border border-white/[0.08] disabled:opacity-40 flex items-center gap-1.5 min-h-[42px]"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            <span>Previous Episode</span>
          </button>
          <span className="text-xs font-mono-nums text-[#c084fc] font-semibold">
            Ep. {currentEpisode.number} / {episodes.length}
          </span>
          <button
            type="button"
            disabled={!hasNextEpisode}
            onClick={() => nextEpisodeObj && handleSelectEpisode(nextEpisodeObj.number)}
            className="soraka-btn-primary px-3.5 py-2 text-xs font-bold rounded-xl disabled:opacity-40 flex items-center gap-1.5 min-h-[42px]"
          >
            <span>Next Episode</span>
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Sanka Quality & Stream Mirrors Bar */}
        {sankaQualities.length > 0 && (
          <div className="bg-[#0e0b16] border border-[#a855f7]/20 rounded-2xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9BA1AE]">
              <span className="font-semibold text-[#F4F5F7]">Episode Stream Mirrors & Quality</span>
              <span>
                Active: {activeServerLabel || 'Stream'}{' '}
                {sankaStreamUrl
                  ? `(${streamKind === 'video' ? (isCurrentHls ? 'HLS HD Stream' : 'Direct MP4 HD') : 'Verified Clean Embed'})`
                  : ''}
              </span>
            </div>
            {streamError && (
              <p role="alert" className="text-xs text-[#c084fc] font-medium">
                {streamError}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {sankaQualities.flatMap((q) =>
                (q.serverList || []).map((srv) => {
                  const label = `${q.title} · ${srv.title.trim()}`;
                  const isActive = activeServerLabel === label && Boolean(sankaStreamUrl);
                  return (
                    <button
                      key={`${q.title}-${srv.serverId}`}
                      type="button"
                      onClick={() =>
                        void handleSelectSankaServer(q.title, srv.title.trim(), srv.serverId)
                      }
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                        isActive
                          ? 'bg-[#a855f7] text-white border-[#a855f7] font-bold'
                          : 'bg-[#141022] text-[#CBD0DA] border-white/[0.08] hover:border-[#a855f7]/60'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Stream Settings Bar (Resolution & Speed) */}
        <div className="grid grid-cols-2 gap-3 bg-[#0e0b16] border border-[#a855f7]/20 rounded-2xl p-4">
          <div className="flex flex-col gap-1.5 text-xs text-[#9BA1AE] min-w-0">
            <span className="flex items-center justify-between gap-1">
              <span>Resolution</span>
              <span className="text-[10px] text-[#c084fc] font-semibold">{resolution}</span>
            </span>
            <SmartDropdown<VideoResolution>
              ariaLabel="Resolution"
              value={resolution}
              onChange={handleResolutionChange}
              className="w-full"
              minMenuWidth={170}
              options={(item.resolutions.length > 0
                ? item.resolutions
                : (['Auto', '2160p', '1080p', '720p', '480p'] as VideoResolution[])
              ).map((res) => ({
                value: res,
                label: isResolutionAllowed(subscription.tier, res, user?.email)
                  ? res
                  : `${res} (Legend)`,
              }))}
            />
          </div>

          <div className="flex flex-col gap-1.5 text-xs text-[#9BA1AE] min-w-0">
            <span className="flex items-center justify-between gap-1">
              <span>Speed</span>
              <span className="text-[10px] text-[#c084fc] font-semibold">{playbackRate}x</span>
            </span>
            <SmartDropdown<number>
              ariaLabel="Speed"
              value={playbackRate}
              onChange={handleSpeedChange}
              className="w-full"
              minMenuWidth={140}
              options={[0.75, 1, 1.25, 1.5, 2].map((rate) => ({
                value: rate,
                label: `${rate}x`,
              }))}
            />
          </div>
        </div>

        {/* Episode Switcher with Story Sagas */}
        <div className="space-y-3 pb-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-[#F4F5F7]">
              Episodes ({episodes.length})
            </h3>
            {sagaGroups.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full">
                {sagaGroups.map((saga) => {
                  const isActive = activeSaga?.id === saga.id;
                  return (
                    <button
                      key={saga.id}
                      type="button"
                      onClick={() => {
                        setSelectedSagaId(saga.id);
                        setEpChunkPage(1);
                      }}
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg whitespace-nowrap shrink-0 border transition-colors ${
                        isActive
                          ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white border-[#a855f7]'
                          : 'bg-[#0e0b16] text-[#CBD0DA] hover:text-white border-white/[0.08]'
                      }`}
                    >
                      {saga.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {totalEpChunks > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {Array.from({ length: totalEpChunks }, (_, i) => i + 1).map((pageNum) => {
                const firstEp =
                  sagaEpisodes[(pageNum - 1) * 24]?.number ?? (pageNum - 1) * 24 + 1;
                const lastEp =
                  sagaEpisodes[Math.min(sagaEpisodes.length - 1, pageNum * 24 - 1)]?.number ??
                  pageNum * 24;
                return (
                  <button
                    key={pageNum}
                    type="button"
                    onClick={() => setEpChunkPage(pageNum)}
                    className={`px-2.5 py-1 text-xs font-mono-nums font-semibold rounded-md transition-colors ${
                      epChunkPage === pageNum
                        ? 'bg-[#a855f7] text-white'
                        : 'bg-[#0e0b16] text-[#9BA1AE] hover:text-white border border-white/[0.08]'
                    }`}
                  >
                    Ep {firstEp}–{lastEp}
                  </button>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
            {visibleEpisodes.map((ep) => {
              const active = ep.number === currentEpisode.number;
              return (
                <button
                  key={ep.number}
                  type="button"
                  onClick={() => handleSelectEpisode(ep.number)}
                  className={`text-left px-3 py-2.5 rounded-lg border transition-colors min-h-[44px] ${
                    active
                      ? 'bg-[#7c3aed] text-white border-[#7c3aed]'
                      : 'bg-[#0e0b16] text-[#F4F5F7] border-white/[0.08] hover:bg-[#141022]'
                  }`}
                >
                  <span className="block text-xs font-mono-nums">Ep. {ep.number}</span>
                  <span className="block text-xs opacity-85 truncate">{ep.title}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
