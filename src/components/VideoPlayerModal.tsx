import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Bookmark,
  Captions,
  Cast,
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  DownloadCloud,
  FastForward,
  Headphones,
  Lock,
  Maximize,
  Minimize,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SkipForward,
  Users,
  X,
} from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { usePlatform } from '../context/PlatformContext';
import { isEpisodeAllowed, isOfflineAllowed, isResolutionAllowed } from '../data/subscriptions';
import { makeEpisodeAdKey } from '../utils/adGate';
import type {
  Episode,
  MediaItem,
  SankaProvider,
  VideoResolution,
} from '../types/media';
import {
  buildExcludeProviderParam,
  buildFullEpisodeSequence,
  buildYoutubeEmbedUrl,
  collectUntriedMirrors,
  findMirrorForResolution,
  getAnimeSagaGroups,
  resolveMediaEpisodes,
} from '../utils/episodeHelpers';
import {
  EMPTY_SKIP_TIMES,
  findActiveSkipSegment,
  type EpisodeSkipTimes,
} from '../utils/aniSkip';
import {
  getOfflineEpisode,
  makeOfflineEpisodeKey,
  readCachedOfflineVideoAsset,
  resolveOfflineDirectVideoUrl,
} from '../utils/offlineVault';
import { calculateVideoProgressPercent, formatDuration } from '../utils/progress';
import { isFrameBlockedStreamUrl, isSafeEmbedUrl } from '../utils/sankaMapper';
import {
  evaluatePlaybackStallRecovery,
  normalizeProgressAdvance,
} from '../utils/streamFailover';
import { shouldApplyRemoteSeek } from '../utils/watchParty';
import {
  diagnoseSubtitleSync,
  findActiveSubtitleCues,
  getCachedSubtitleCues,
  loadSubtitlePrefs,
  loadSubtitleSyncSetting,
  normalizeSubtitleLanguage,
  parseSeasonAndEpisode,
  sanitizeSubtitleCues,
  saveCachedSubtitleCues,
  saveSubtitlePrefs,
  saveSubtitleSyncSetting,
  serializeCuesToVtt,
  type OnlineSubtitleTrack,
  type SubtitleCue,
  type SubtitleStylePrefs,
} from '../utils/subtitleEngine';
import {
  LiveDubAudioPlayer,
  ORIGINAL_AUDIO_TRACK,
  buildAvailableAudioTracks,
  computeDuckedVideoVolume,
  getOrderedSubtitleCandidates,
  loadAudioMixerPrefs,
  makeLiveDubAudioTrack,
  saveAudioMixerPrefs,
  type AudioMixerPrefs,
  type AudioTrackOption,
  type HlsNativeAudioTrackInfo,
} from '../utils/audioTrackEngine';
import { isAdultMediaItem } from '../utils/ageVerification';
import {
  formatClipTimestamp,
  isLikelyHardsubSource,
  loadAllMomentClips,
  loadHardsubMaskPref,
  loadMediaMomentClips,
  persistMomentClips,
  removeMomentClip,
  saveHardsubMaskPref,
  sortMomentClips,
  upsertMomentClip,
  type MomentClip,
} from '../utils/playerEnhancements';
import { findTranslateLanguage } from '../utils/translateLanguages';
import { AudioTrackDrawer } from './AudioTrackDrawer';
import { AuthGateModal } from './AuthGateModal';
import { MediaPoster } from './MediaPoster';
import { MomentClipsDrawer } from './MomentClipsDrawer';
import { SmartDropdown } from './SmartDropdown';
import { SorakaVideoOverlayControls } from './SorakaVideoOverlayControls';
import { SubtitleDrawer, type AvailableSubtitleLang } from './SubtitleDrawer';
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
  const { locale: uiLanguage } = useI18n();
  const {
    user,
    isSuperAdmin,
    ageVerified18,
    profile,
    progress,
    subscription,
    adConfig,
    isAdFreeUser,
    isContentAdUnlocked,
    rewardedAdState,
    requestAdUnlock,
    openPricingModal,
    openCastModal,
    activeCastCode,
    activePairedCast,
    saveProgressBookmark,
    offlineEpisodes,
    offlineEpisodeProgress,
    saveOfflineEpisode,
    cancelOfflineEpisodeDownload,
    activeWatchPartyCode,
    setActiveWatchPartyCode,
  } = usePlatform();
  const autoTriggeredAdKeyRef = useRef<string>('');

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

    const wantsUncensored =
      Boolean(ageVerified18) ||
      Boolean(isAdultMediaItem(item)) ||
      (item.genres || []).some((g) => /ecchi|hentai|erotica|adult|18\+|uncensored/i.test(String(g || '')));

    const resolveParams = new URLSearchParams({
      title: item.title,
      nativeTitle: item.nativeTitle || '',
      aliases: (item.aliases || []).join('|'),
      mediaType: item.mediaType,
    });
    if (wantsUncensored) resolveParams.set('includeAdult', '1');

    const url = item.sankaAnimeId
      ? `/api/sanka/anime/${encodeURIComponent(item.sankaAnimeId)}?provider=${encodeURIComponent(
          item.sankaProvider || ''
        )}&id=${encodeURIComponent(item.id)}`
      : `/api/resolve-anime?${resolveParams.toString()}`;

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
  const [nearEndDismissedForEp, setNearEndDismissedForEp] = useState<number | null>(null);
  const [partyOpen, setPartyOpen] = useState<boolean>(
    Boolean(initialWatchPartyCode || activeWatchPartyCode || autoOpenWatchParty || autoCreateWatchParty)
  );
  const [partyCode, setPartyCode] = useState<string | null>(
    initialWatchPartyCode || activeWatchPartyCode
  );
  const [floatingReactions, setFloatingReactions] = useState<FloatingPartyReaction[]>([]);

  // Online Human-Made Subtitles (CC) state
  const [subDrawerOpen, setSubDrawerOpen] = useState<boolean>(false);
  const [subPrefs, setSubPrefs] = useState<SubtitleStylePrefs>(() => loadSubtitlePrefs());
  const [subtitlesEnabled, setSubtitlesEnabled] = useState<boolean>(
    () => loadSubtitlePrefs().preferredLang !== 'off'
  );
  const [subTracks, setSubTracks] = useState<OnlineSubtitleTrack[]>([]);
  const [subLanguages, setSubLanguages] = useState<AvailableSubtitleLang[]>([]);
  const [subResolvedTitle, setSubResolvedTitle] = useState<string>(item.title);
  const [subSearching, setSubSearching] = useState<boolean>(false);
  const [subSearchError, setSubSearchError] = useState<string | null>(null);
  const [activeSubTrack, setActiveSubTrack] = useState<OnlineSubtitleTrack | null>(null);
  const [activeSubCues, setActiveSubCues] = useState<SubtitleCue[]>([]);
  const [loadingSubTrackId, setLoadingSubTrackId] = useState<string | null>(null);
  const [translatingSubLang, setTranslatingSubLang] = useState<string | null>(null);
  const [subOffsetSec, setSubOffsetSec] = useState<number>(
    () => loadSubtitleSyncSetting(item.id).offsetSec
  );
  const [subSpeedFactor, setSubSpeedFactor] = useState<number>(
    () => loadSubtitleSyncSetting(item.id).speedFactor
  );
  const [subClockSec, setSubClockSec] = useState<number>(0);
  const [iframeSubRunning, setIframeSubRunning] = useState<boolean>(false);
  const iframeLastTickMsRef = useRef<number>(0);
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const [bufferedEnd, setBufferedEnd] = useState<number>(0);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState<boolean>(false);
  const [pseudoFullscreen, setPseudoFullscreen] = useState<boolean>(false);
  const [customHudVisible, setCustomHudVisible] = useState<boolean>(true);
  const [episodeSkipTimes, setEpisodeSkipTimes] = useState<EpisodeSkipTimes>(EMPTY_SKIP_TIMES);

  // Independent Multi-Language Audio Track & Live Synced Dubbing state
  const [audioDrawerOpen, setAudioDrawerOpen] = useState<boolean>(false);
  const [momentsDrawerOpen, setMomentsDrawerOpen] = useState<boolean>(false);
  const [momentClips, setMomentClips] = useState<MomentClip[]>(() =>
    loadMediaMomentClips(item.id)
  );
  const [hardsubMaskEnabled, setHardsubMaskEnabled] = useState<boolean>(() => {
    const saved = loadHardsubMaskPref();
    return saved !== null ? saved : false;
  });
  const [audioMixerPrefs, setAudioMixerPrefs] = useState<AudioMixerPrefs>(() => loadAudioMixerPrefs());
  const [hlsAudioTracks, setHlsAudioTracks] = useState<HlsNativeAudioTrackInfo[]>([]);
  const [externalDubTracks, setExternalDubTracks] = useState<AudioTrackOption[]>([]);
  const [activeAudioTrack, setActiveAudioTrack] = useState<AudioTrackOption>(ORIGINAL_AUDIO_TRACK);
  const [preparingAudioTrackId, setPreparingAudioTrackId] = useState<string | null>(null);
  const [audioTrackError, setAudioTrackError] = useState<string | null>(null);
  const [audioDubCues, setAudioDubCues] = useState<SubtitleCue[]>([]);
  const [isDubSpeaking, setIsDubSpeaking] = useState<boolean>(false);

  const originalSubTrackRef = useRef<OnlineSubtitleTrack | null>(null);
  const originalSubCuesRef = useRef<SubtitleCue[]>([]);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const failedUrlsRef = useRef<Set<string>>(new Set());
  const failedServerIdsRef = useRef<Set<string>>(new Set());
  const failedProvidersRef = useRef<Set<string>>(new Set());
  const mirrorProviderRef = useRef<SankaProvider>(item.sankaProvider || 'otakudesu');
  const failoverInFlightRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);
  const remoteSyncGuardUntilRef = useRef<number>(0);
  const youtubeIframeRef = useRef<HTMLIFrameElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const bufferingTimerRef = useRef<number>(0);
  const stallSinceMsRef = useRef<number>(0);
  const stallRecoveryCountRef = useRef<number>(0);
  const lastUiTimeUpdateMsRef = useRef<number>(0);
  const lastSubClockUpdateMsRef = useRef<number>(0);
  const lastPlayingTimeRef = useRef<number>(-1);
  const timeRef = useRef(currentTime);
  timeRef.current = currentTime;
  const subPrefsRef = useRef(subPrefs);
  subPrefsRef.current = subPrefs;
  const subtitlesEnabledRef = useRef(subtitlesEnabled);
  subtitlesEnabledRef.current = subtitlesEnabled;
  const uiLanguageRef = useRef(uiLanguage);
  uiLanguageRef.current = uiLanguage;
  const subSearchSeqRef = useRef(0);
  const audioPrepSeqRef = useRef(0);
  const dubPlayerRef = useRef<LiveDubAudioPlayer | null>(null);
  const lastSpokenCueKeyRef = useRef<string>('');
  const userBaseVolumeRef = useRef<number>(1);
  const isApplyingDuckRef = useRef<boolean>(false);
  const subTracksRef = useRef<OnlineSubtitleTrack[]>(subTracks);
  subTracksRef.current = subTracks;
  const activeSubTrackRef = useRef<OnlineSubtitleTrack | null>(activeSubTrack);
  activeSubTrackRef.current = activeSubTrack;
  const activeSubCuesRef = useRef<SubtitleCue[]>(activeSubCues);
  activeSubCuesRef.current = activeSubCues;
  const audioMixerPrefsRef = useRef<AudioMixerPrefs>(audioMixerPrefs);
  audioMixerPrefsRef.current = audioMixerPrefs;
  const activeAudioTrackRef = useRef<AudioTrackOption>(activeAudioTrack);
  activeAudioTrackRef.current = activeAudioTrack;
  const subClockSecRef = useRef<number>(subClockSec);
  subClockSecRef.current = subClockSec;
  const sankaQualitiesRef = useRef(sankaQualities);
  sankaQualitiesRef.current = sankaQualities;

  // Lock background page scroll while video player modal is open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Cleanup live dub player on unmount
  useEffect(() => {
    return () => {
      dubPlayerRef.current?.dispose();
      dubPlayerRef.current = null;
    };
  }, []);

  const flashControlFeedback = useCallback((msg: string) => {
    setControlFeedback(msg);
    window.setTimeout(() => {
      setControlFeedback((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const parsedSubQuery = useMemo(
    () => parseSeasonAndEpisode(item.title, currentEpisode?.number || 1),
    [item.title, currentEpisode?.number]
  );

  const isDirectVideoStream = Boolean(sankaStreamUrl) && streamKind === 'video';
  const isDirectVideoStreamRef = useRef(isDirectVideoStream);
  isDirectVideoStreamRef.current = isDirectVideoStream;

  const availableAudioTracks = useMemo(
    () =>
      buildAvailableAudioTracks({
        hlsAudioTracks,
        qualities: sankaQualities,
        externalDubTracks,
        originLabel:
          item.origin === 'Japanese'
            ? 'Japanese'
            : item.origin === 'Korean'
              ? 'Korean'
              : item.origin === 'Chinese'
                ? 'Mandarin'
                : 'Default',
      }),
    [hlsAudioTracks, sankaQualities, externalDubTracks, item.origin]
  );

  const handleUpdateSubPrefs = useCallback((patch: Partial<SubtitleStylePrefs>) => {
    setSubPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveSubtitlePrefs(next);
      return next;
    });
  }, []);

  const handleUpdateAudioMixerPrefs = useCallback((patch: Partial<AudioMixerPrefs>) => {
    setAudioMixerPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveAudioMixerPrefs(next);
      return next;
    });
  }, []);

  const handleSubOffsetChange = useCallback(
    (nextOffset: number) => {
      const clamped = Math.max(-180, Math.min(180, Math.round(nextOffset * 10) / 10));
      setSubOffsetSec(clamped);
      saveSubtitleSyncSetting(item.id, clamped, subSpeedFactor);
    },
    [item.id, subSpeedFactor]
  );

  const handleSubSpeedFactorChange = useCallback(
    (nextSpeed: number) => {
      const safe = Number.isFinite(nextSpeed) && nextSpeed > 0.5 && nextSpeed < 2.0 ? nextSpeed : 1.0;
      setSubSpeedFactor(safe);
      saveSubtitleSyncSetting(item.id, subOffsetSec, safe);
    },
    [item.id, subOffsetSec]
  );

  const fetchCuesForTrack = useCallback(async (track: OnlineSubtitleTrack): Promise<SubtitleCue[]> => {
    const cached = getCachedSubtitleCues(track.url);
    if (cached && cached.length > 0) return sanitizeSubtitleCues(cached);
    const res = await fetch(`/api/subtitles/fetch?soft=1&url=${encodeURIComponent(track.url)}`);
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.ok === false || !Array.isArray(data?.cues) || data.cues.length === 0) {
      throw new Error(data?.error || 'Could not load subtitle file from source');
    }
    const cues = sanitizeSubtitleCues(data.cues as SubtitleCue[]);
    if (cues.length === 0) {
      throw new Error('Subtitle file contained no readable dialogue cues');
    }
    saveCachedSubtitleCues(track.url, cues);
    return cues;
  }, []);

  const handleSelectSubtitleTrack = useCallback(
    async (
      track: OnlineSubtitleTrack,
      options?: { silent?: boolean; persistPreference?: boolean }
    ): Promise<SubtitleCue[] | null> => {
      setLoadingSubTrackId(track.id);
      setSubSearchError(null);
      try {
        const cues = await fetchCuesForTrack(track);

        originalSubTrackRef.current = track;
        originalSubCuesRef.current = cues;
        setActiveSubTrack(track);
        setActiveSubCues(cues);
        setSubtitlesEnabled(true);
        // Preserve user's saved per-series offset/speed when switching automatically; only reset on explicit manual track switch
        if (options?.persistPreference !== false) {
          setSubOffsetSec(0);
          setSubSpeedFactor(1.0);
          saveSubtitleSyncSetting(item.id, 0, 1.0);
        }
        if (videoRef.current) {
          setSubClockSec(videoRef.current.currentTime);
        }
        if (options?.persistPreference !== false) {
          handleUpdateSubPrefs({ preferredLang: track.languageCode });
        }
        if (!options?.silent) {
          flashControlFeedback(`Subtitles Loaded: ${track.languageNative}`);
        }
        return cues;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to download selected subtitle track.';
        if (!options?.silent) {
          setSubSearchError(msg);
        }
        return null;
      } finally {
        setLoadingSubTrackId(null);
      }
    },
    [fetchCuesForTrack, flashControlFeedback, handleUpdateSubPrefs, item.id]
  );

  const runOnlineSubtitleSearch = useCallback(
    async (
      query: string,
      season: number,
      episode: number,
      options?: { autoPickPreferred?: boolean }
    ): Promise<OnlineSubtitleTrack[]> => {
      const reqSeq = ++subSearchSeqRef.current;
      setSubSearching(true);
      setSubSearchError(null);
      try {
        const aliasList = [item.nativeTitle || '', ...(item.aliases || [])]
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 5);
        const params = new URLSearchParams({
          title: item.title,
          q: query,
          season: String(season),
          episode: String(episode),
          mediaType: item.mediaType,
        });
        if (aliasList.length > 0) {
          params.set('aliases', aliasList.join('|'));
        }
        const res = await fetch(`/api/subtitles/search?${params.toString()}`);
        const data = await res.json().catch(() => null);
        if (reqSeq !== subSearchSeqRef.current) return [];
        if (!res.ok || !data) {
          throw new Error(data?.error || 'Online subtitle search temporarily unavailable.');
        }
        const nextTracks: OnlineSubtitleTrack[] = Array.isArray(data.tracks) ? data.tracks : [];
        const nextLangs: AvailableSubtitleLang[] = Array.isArray(data.availableLanguages)
          ? data.availableLanguages
          : [];
        setSubTracks(nextTracks);
        setSubLanguages(nextLangs);
        setSubResolvedTitle(
          typeof data.resolvedTitle === 'string' && data.resolvedTitle
            ? data.resolvedTitle
            : query
        );

        if (
          options?.autoPickPreferred &&
          subtitlesEnabledRef.current &&
          nextTracks.length > 0
        ) {
          const prefLang = subPrefsRef.current.preferredLang;
          const orderedCandidates = getOrderedSubtitleCandidates(
            nextTracks,
            prefLang,
            uiLanguageRef.current === 'bn' ? 'bn' : 'en'
          );
          let loadedTrack: OnlineSubtitleTrack | null = null;
          let loadedCues: SubtitleCue[] | null = null;
          let sparseFallback: { track: OnlineSubtitleTrack; cues: SubtitleCue[] } | null = null;
          for (const candidate of orderedCandidates.slice(0, 6)) {
            if (reqSeq !== subSearchSeqRef.current) return nextTracks;
            const cues = await fetchCuesForTrack(candidate).catch(() => null);
            if (!cues || cues.length === 0) continue;
            // Skip tiny signs-only/forced subtitle tracks (< 25 lines) if another full dialogue track exists!
            if (cues.length < 25) {
              if (!sparseFallback) sparseFallback = { track: candidate, cues };
              continue;
            }
            loadedTrack = candidate;
            loadedCues = cues;
            break;
          }
          if (!loadedTrack && sparseFallback) {
            loadedTrack = sparseFallback.track;
            loadedCues = sparseFallback.cues;
          }
          if (reqSeq === subSearchSeqRef.current && loadedTrack && loadedCues) {
            originalSubTrackRef.current = loadedTrack;
            originalSubCuesRef.current = loadedCues;
            setActiveSubTrack(loadedTrack);
            setActiveSubCues(loadedCues);
            setSubtitlesEnabled(true);
            if (videoRef.current) {
              setSubClockSec(videoRef.current.currentTime);
            }
          }

          // If user explicitly saved a preferred language (e.g. 'bn' or 'hi') that wasn't available natively,
          // seamlessly auto-translate the loaded track in the background so subtitles appear in their language!
          if (
            reqSeq === subSearchSeqRef.current &&
            loadedTrack &&
            loadedCues &&
            prefLang &&
            prefLang !== 'off' &&
            loadedTrack.languageCode.toLowerCase() !== prefLang.toLowerCase()
          ) {
            try {
              const langOpt = findTranslateLanguage(prefLang);
              setTranslatingSubLang(langOpt.code);
              const trRes = await fetch('/api/subtitles/translate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  cues: loadedCues,
                  targetLang: langOpt.code,
                  sourceLang: 'auto',
                }),
              });
              const trData = await trRes.json().catch(() => null);
              if (
                reqSeq === subSearchSeqRef.current &&
                trRes.ok &&
                Array.isArray(trData?.cues) &&
                trData.cues.length > 0
              ) {
                const meta = normalizeSubtitleLanguage(langOpt.code);
                setActiveSubCues(trData.cues as SubtitleCue[]);
                setActiveSubTrack({
                  ...loadedTrack,
                  id: `${loadedTrack.id}-tr-${langOpt.code}`,
                  languageCode: langOpt.code,
                  languageLabel: langOpt.name || meta.label,
                  languageNative: langOpt.nativeName || meta.native,
                  isTranslated: true,
                });
              }
            } catch {
              // Keep loaded English/fallback cues cleanly
            } finally {
              if (reqSeq === subSearchSeqRef.current) {
                setTranslatingSubLang(null);
              }
            }
          }
        }
        return nextTracks;
      } catch (err) {
        if (reqSeq !== subSearchSeqRef.current) return [];
        setSubTracks([]);
        setSubLanguages([]);
        setSubSearchError(
          err instanceof Error ? err.message : 'Could not search online subtitles.'
        );
        return [];
      } finally {
        if (reqSeq === subSearchSeqRef.current) {
          setSubSearching(false);
        }
      }
    },
    [fetchCuesForTrack, item.aliases, item.mediaType, item.nativeTitle, item.title]
  );

  const runOnlineSubtitleSearchRef = useRef(runOnlineSubtitleSearch);
  runOnlineSubtitleSearchRef.current = runOnlineSubtitleSearch;

  // Auto-search online community subtitles ONLY when series or episode changes
  // (never wipes loaded subtitles when direct video stream resolves or server mirror switches!)
  useEffect(() => {
    setActiveSubTrack(null);
    setActiveSubCues([]);
    originalSubTrackRef.current = null;
    originalSubCuesRef.current = [];
    const savedSync = loadSubtitleSyncSetting(item.id);
    setSubOffsetSec(savedSync.offsetSec);
    setSubSpeedFactor(savedSync.speedFactor);
    setSubClockSec(0);
    setIframeSubRunning(false);
    setSubResolvedTitle(parsedSubQuery.baseTitle);
    // Reset audio dub cues on episode change; restore Original unless user auto-restores preferred audio below
    dubPlayerRef.current?.stop();
    lastSpokenCueKeyRef.current = '';
    setAudioDubCues([]);
    setAudioTrackError(null);
    setActiveAudioTrack(ORIGINAL_AUDIO_TRACK);

    void runOnlineSubtitleSearchRef.current(
      parsedSubQuery.baseTitle,
      parsedSubQuery.season,
      parsedSubQuery.episode,
      { autoPickPreferred: true }
    );
  }, [
    item.id,
    parsedSubQuery.baseTitle,
    parsedSubQuery.episode,
    parsedSubQuery.season,
  ]);

  // High-precision playback clock for BOTH Subtitles (CC) and Live Synced Audio Dubbing
  const epAdKeyForAudio = makeEpisodeAdKey(item.id, currentEpisode?.number || 1);
  const canPlayEpisodeMedia =
    Boolean(user) &&
    !rewardedAdState.isOpen &&
    (isEpisodeAllowed(subscription.tier, currentEpisode?.number || 1, isSuperAdmin ? user?.email : null) ||
      isAdFreeUser ||
      !adConfig.enabled ||
      isContentAdUnlocked(epAdKeyForAudio)) &&
    Boolean(sankaStreamUrl || fallbackYoutubeId);

  const needsLiveTimelineClock =
    canPlayEpisodeMedia &&
    ((subtitlesEnabled && activeSubCues.length > 0) ||
      (activeAudioTrack.source === 'live-dub' && audioDubCues.length > 0));

  useEffect(() => {
    if (!needsLiveTimelineClock) return;
    if (isDirectVideoStream) {
      const syncFromVideo = () => {
        const v = videoRef.current;
        if (!v) return;
        setSubClockSec(v.currentTime);
      };
      syncFromVideo();
      const timer = window.setInterval(() => {
        const v = videoRef.current;
        if (v && !v.paused && !v.seeking && v.readyState >= 2) {
          setSubClockSec(v.currentTime);
        }
      }, 80);
      return () => window.clearInterval(timer);
    }

    if (!iframeSubRunning) return;
    iframeLastTickMsRef.current = Date.now();
    const timer = window.setInterval(() => {
      const now = Date.now();
      const deltaSec = Math.min(1.0, Math.max(0, (now - iframeLastTickMsRef.current) / 1000));
      iframeLastTickMsRef.current = now;
      setSubClockSec((prev) => {
        const next = prev + deltaSec * playbackRate;
        const maxDur = currentEpisode?.durationSeconds || 1500;
        return next >= maxDur ? maxDur : next;
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [
    needsLiveTimelineClock,
    currentEpisode?.durationSeconds,
    iframeSubRunning,
    isDirectVideoStream,
    playbackRate,
  ]);

  // Track user's base <video> volume & apply smooth Smart BGM Auto-Ducking when Live Dub is speaking
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const onVolChange = () => {
      if (isApplyingDuckRef.current) return;
      if (!v.muted && v.volume > 0) {
        userBaseVolumeRef.current = v.volume;
      }
    };
    if (!v.muted && v.volume > 0) {
      userBaseVolumeRef.current = v.volume;
    }
    v.addEventListener('volumechange', onVolChange);
    return () => v.removeEventListener('volumechange', onVolChange);
  }, [sankaStreamUrl, streamKind]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || v.muted) return;
    const shouldDuck = activeAudioTrack.source === 'live-dub' && isDubSpeaking;
    const targetVol = computeDuckedVideoVolume(
      userBaseVolumeRef.current,
      shouldDuck,
      audioMixerPrefs.autoDuck,
      audioMixerPrefs.originalDuckLevel
    );
    if (Math.abs(v.volume - targetVol) > 0.01) {
      isApplyingDuckRef.current = true;
      v.volume = targetVol;
      window.setTimeout(() => {
        isApplyingDuckRef.current = false;
      }, 60);
    }
  }, [
    activeAudioTrack.source,
    isDubSpeaking,
    audioMixerPrefs.autoDuck,
    audioMixerPrefs.originalDuckLevel,
  ]);

  // Keep LiveDubAudioPlayer volume & rate synced with mixer preferences
  useEffect(() => {
    if (!dubPlayerRef.current) return;
    dubPlayerRef.current.setVolume(audioMixerPrefs.dubVolume);
    dubPlayerRef.current.setPlaybackRate(playbackRate * audioMixerPrefs.voiceSpeedBoost);
  }, [audioMixerPrefs.dubVolume, audioMixerPrefs.voiceSpeedBoost, playbackRate]);

  // Stop live dub audio immediately when video pauses, ad opens, or switches away from live-dub
  useEffect(() => {
    if (!canPlayEpisodeMedia || !isPlaying || activeAudioTrack.source !== 'live-dub') {
      dubPlayerRef.current?.stop();
    }
  }, [canPlayEpisodeMedia, isPlaying, activeAudioTrack.source]);

  // Synchronize Live Dub speech cues with current video timestamp (runs 100% independently of CC subtitles!)
  useEffect(() => {
    if (
      !canPlayEpisodeMedia ||
      activeAudioTrack.source !== 'live-dub' ||
      audioDubCues.length === 0 ||
      !isPlaying ||
      (isDirectVideoStream && videoRef.current?.paused)
    ) {
      return;
    }
    const lookupTime = isDirectVideoStream
      ? videoRef.current?.currentTime ?? subClockSec
      : subClockSec;
    const activeDubLines = findActiveSubtitleCues(audioDubCues, lookupTime, subOffsetSec, subSpeedFactor);
    if (activeDubLines.length === 0) return;

    const first = activeDubLines[0];
    const combinedText = activeDubLines.map((c) => c.text).join(' ');
    const cueKey = `${activeAudioTrack.languageCode}::${first.start.toFixed(2)}::${combinedText}`;
    if (lastSpokenCueKeyRef.current === cueKey) return;

    lastSpokenCueKeyRef.current = cueKey;
    if (!dubPlayerRef.current) {
      dubPlayerRef.current = new LiveDubAudioPlayer({
        onSpeakingChange: (speaking) => setIsDubSpeaking(speaking),
      });
    }
    const cueWindowSec = Math.max(0.6, first.end - first.start);
    void dubPlayerRef.current.speakCue(combinedText, activeAudioTrack.languageCode, {
      volume: audioMixerPrefs.dubVolume,
      playbackRate: playbackRate * audioMixerPrefs.voiceSpeedBoost,
      cueDurationSec: cueWindowSec,
    });
    dubPlayerRef.current.prefetchUpcoming(audioDubCues, lookupTime, activeAudioTrack.languageCode, 5);
  }, [
    canPlayEpisodeMedia,
    activeAudioTrack.languageCode,
    activeAudioTrack.source,
    audioDubCues,
    audioMixerPrefs.dubVolume,
    audioMixerPrefs.voiceSpeedBoost,
    isDirectVideoStream,
    isPlaying,
    playbackRate,
    subClockSec,
    subOffsetSec,
    subSpeedFactor,
  ]);

  const isStageFullscreen = isNativeFullscreen || pseudoFullscreen;

  useEffect(() => {
    const syncFs = () => {
      const fsEl =
        document.fullscreenElement ||
        (document as Document & { webkitFullscreenElement?: Element | null }).webkitFullscreenElement ||
        null;
      // If a nested <video> or <iframe> entered fullscreen instead of our stage wrapper,
      // exit native child fullscreen and activate stage fullscreen so subtitles NEVER disappear!
      if (fsEl && stageRef.current && fsEl !== stageRef.current && stageRef.current.contains(fsEl)) {
        const doc = document as Document & { webkitExitFullscreen?: () => Promise<void> | void };
        if (doc.exitFullscreen) {
          void doc.exitFullscreen().catch(() => {});
        } else if (doc.webkitExitFullscreen) {
          void doc.webkitExitFullscreen();
        }
        setPseudoFullscreen(true);
        setIsNativeFullscreen(false);
        return;
      }
      setIsNativeFullscreen(Boolean(fsEl && stageRef.current && fsEl === stageRef.current));
    };
    const onFsError = () => {
      setPseudoFullscreen(true);
    };
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs as EventListener);
    document.addEventListener('fullscreenerror', onFsError);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs as EventListener);
      document.removeEventListener('fullscreenerror', onFsError);
    };
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    const el = stageRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    if (isNativeFullscreen || doc.fullscreenElement || doc.webkitFullscreenElement) {
      if (doc.exitFullscreen) {
        void doc.exitFullscreen().catch(() => {});
      } else if (doc.webkitExitFullscreen) {
        void doc.webkitExitFullscreen();
      }
      setPseudoFullscreen(false);
      return;
    }
    if (pseudoFullscreen) {
      setPseudoFullscreen(false);
      return;
    }
    if (el?.requestFullscreen) {
      el.requestFullscreen()
        .then(() => {
          try {
            const scr = window.screen as Screen & {
              orientation?: { lock?: (mode: string) => Promise<void> };
            };
            void scr.orientation?.lock?.('landscape').catch(() => {});
          } catch {
            // orientation lock optional
          }
        })
        .catch(() => {
          setPseudoFullscreen(true);
        });
    } else if (el?.webkitRequestFullscreen) {
      try {
        el.webkitRequestFullscreen();
      } catch {
        setPseudoFullscreen(true);
      }
    } else {
      setPseudoFullscreen(true);
    }
  }, [isNativeFullscreen, pseudoFullscreen]);

  const handleSeekTo = useCallback((nextTime: number) => {
    const v = videoRef.current;
    const clamped = Math.max(0, nextTime);
    if (v) {
      v.currentTime = clamped;
    }
    timeRef.current = clamped;
    setCurrentTime(clamped);
    setSubClockSec(clamped);
    dubPlayerRef.current?.stop();
    lastSpokenCueKeyRef.current = '';
    if (Date.now() > remoteSyncGuardUntilRef.current) {
      setPlaybackSignal((prev) => ({ seq: prev.seq + 1, kind: 'seek' }));
    }
  }, []);

  const handleTranslateActiveSubtitle = useCallback(
    async (targetLang: string) => {
      const sourceCues =
        originalSubCuesRef.current.length > 0 ? originalSubCuesRef.current : activeSubCues;
      const baseTrack = originalSubTrackRef.current || activeSubTrack;
      if (!baseTrack || sourceCues.length === 0) return;

      const langOpt = findTranslateLanguage(targetLang);
      setTranslatingSubLang(langOpt.code);
      setSubSearchError(null);
      try {
        const res = await fetch('/api/subtitles/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cues: sourceCues,
            targetLang: langOpt.code,
            sourceLang: 'auto',
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !Array.isArray(data?.cues) || data.cues.length === 0) {
          throw new Error(data?.error || 'Subtitle translation failed');
        }
        const meta = normalizeSubtitleLanguage(langOpt.code);
        const finalNative = langOpt.nativeName || meta.native;
        const finalLabel = langOpt.name || meta.label;
        setActiveSubCues(data.cues as SubtitleCue[]);
        setActiveSubTrack({
          ...baseTrack,
          id: `${baseTrack.id}-tr-${langOpt.code}`,
          languageCode: langOpt.code,
          languageLabel: finalLabel,
          languageNative: finalNative,
          isTranslated: true,
        });
        setSubtitlesEnabled(true);
        handleUpdateSubPrefs({ preferredLang: langOpt.code });
        flashControlFeedback(`Subtitles Translated → ${finalNative}`);
      } catch (err) {
        setSubSearchError(
          err instanceof Error ? err.message : 'Could not translate active subtitle track.'
        );
      } finally {
        setTranslatingSubLang(null);
      }
    },
    [activeSubCues, activeSubTrack, flashControlFeedback, handleUpdateSubPrefs]
  );

  const handleRestoreOriginalSubtitle = useCallback(() => {
    if (!originalSubTrackRef.current || originalSubCuesRef.current.length === 0) return;
    setActiveSubTrack(originalSubTrackRef.current);
    setActiveSubCues(originalSubCuesRef.current);
    setSubtitlesEnabled(true);
    flashControlFeedback(`Restored Original: ${originalSubTrackRef.current.languageNative}`);
  }, [flashControlFeedback]);

  const handleUploadLocalSubtitle = useCallback(
    (fileName: string, cues: SubtitleCue[]) => {
      const localTrack: OnlineSubtitleTrack = {
        id: `local-${Date.now()}`,
        title: fileName.replace(/\.(srt|vtt|ass|ssa)$/i, ''),
        fileName,
        languageCode: 'local',
        languageLabel: 'Local Sub',
        languageNative: 'Local',
        url: '',
        source: 'Device File',
        format: /\.vtt$/i.test(fileName)
          ? 'vtt'
          : /\.ass$|\.ssa$/i.test(fileName)
            ? 'ass'
            : 'srt',
      };
      setActiveSubTrack(localTrack);
      setActiveSubCues(cues);
      setSubtitlesEnabled(true);
      setSubOffsetSec(0);
      if (!isDirectVideoStream) {
        setIframeSubRunning(true);
      }
      flashControlFeedback(`Loaded Local Sub: ${cues.length} lines`);
    },
    [flashControlFeedback, isDirectVideoStream]
  );

  const activeVisibleSubCues = useMemo(() => {
    if (!subtitlesEnabled || activeSubCues.length === 0) return [];
    const lookupTime = isDirectVideoStream
      ? videoRef.current?.currentTime ?? subClockSec
      : subClockSec;
    return findActiveSubtitleCues(activeSubCues, lookupTime, subOffsetSec, subSpeedFactor, 2);
  }, [activeSubCues, isDirectVideoStream, subClockSec, subOffsetSec, subSpeedFactor, subtitlesEnabled]);

  const subtitleSyncDiagnostic = useMemo(() => {
    if (!activeSubCues.length || !isDirectVideoStream) return null;
    const dur = videoDuration > 60 ? videoDuration : currentEpisode?.durationSeconds || 0;
    return diagnoseSubtitleSync(activeSubCues, dur);
  }, [activeSubCues, currentEpisode?.durationSeconds, isDirectVideoStream, videoDuration]);

  const handleTryNextSubtitleTrack = useCallback(() => {
    if (subTracks.length <= 1) return;
    const currentIdx = activeSubTrack
      ? subTracks.findIndex((t) => t.id === activeSubTrack.id)
      : -1;
    const nextTrack = subTracks[(currentIdx + 1) % subTracks.length];
    if (nextTrack) {
      void handleSelectSubtitleTrack(nextTrack, { persistPreference: false });
    }
  }, [activeSubTrack, handleSelectSubtitleTrack, subTracks]);

  // Native WebVTT <track> fallback: stays 'hidden' during normal & stageRef fullscreen (zero double subs)
  // and switches to 'showing' automatically if iOS/Android WebView ever forces native <video> fullscreen.
  const nativeTrackRef = useRef<HTMLTrackElement | null>(null);
  const [nativeVttBlobUrl, setNativeVttBlobUrl] = useState<string>('');

  useEffect(() => {
    if (!subtitlesEnabled || activeSubCues.length === 0 || !isDirectVideoStream) {
      setNativeVttBlobUrl('');
      return;
    }
    const vttText = serializeCuesToVtt(activeSubCues, subOffsetSec, subSpeedFactor);
    if (!vttText) {
      setNativeVttBlobUrl('');
      return;
    }
    const blob = new Blob([vttText], { type: 'text/vtt;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    setNativeVttBlobUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [activeSubCues, isDirectVideoStream, subOffsetSec, subSpeedFactor, subtitlesEnabled]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const syncNativeTrackMode = (forceShowing?: boolean) => {
      const textTracks = video.textTracks;
      if (!textTracks || textTracks.length === 0) return;
      const fsEl =
        document.fullscreenElement ||
        (document as Document & { webkitFullscreenElement?: Element | null }).webkitFullscreenElement ||
        null;
      const isVideoElementFullscreen =
        typeof forceShowing === 'boolean' ? forceShowing : fsEl === video;
      const desiredMode: TextTrackMode =
        subtitlesEnabled && isVideoElementFullscreen ? 'showing' : 'hidden';
      for (let i = 0; i < textTracks.length; i += 1) {
        if (textTracks[i].mode !== desiredMode) {
          textTracks[i].mode = desiredMode;
        }
      }
    };

    syncNativeTrackMode();
    const onWebkitBegin = () => syncNativeTrackMode(true);
    const onWebkitEnd = () => syncNativeTrackMode(false);
    const onFsChange = () => syncNativeTrackMode();

    video.addEventListener('webkitbeginfullscreen', onWebkitBegin);
    video.addEventListener('webkitendfullscreen', onWebkitEnd);
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);

    return () => {
      video.removeEventListener('webkitbeginfullscreen', onWebkitBegin);
      video.removeEventListener('webkitendfullscreen', onWebkitEnd);
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, [nativeVttBlobUrl, subtitlesEnabled, sankaStreamUrl, streamKind]);

  useEffect(() => {
    setActiveWatchPartyCode(partyCode);
  }, [partyCode, setActiveWatchPartyCode]);

  const activeProvider: SankaProvider =
    currentEpisode?.sankaProvider || resolvedProvider || 'otakudesu';

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (bufferingTimerRef.current) {
        window.clearTimeout(bufferingTimerRef.current);
        bufferingTimerRef.current = 0;
      }
    };
  }, []);

  // Reset per-episode failed stream tracking
  useEffect(() => {
    if (bufferingTimerRef.current) {
      window.clearTimeout(bufferingTimerRef.current);
      bufferingTimerRef.current = 0;
    }
    stallSinceMsRef.current = 0;
    stallRecoveryCountRef.current = 0;
    lastPlayingTimeRef.current = -1;
    setIsBuffering(false);
    setVideoDuration(0);
    setBufferedEnd(0);
    failedUrlsRef.current.clear();
    failedServerIdsRef.current.clear();
    failedProvidersRef.current.clear();
    mirrorProviderRef.current = activeProvider;
    failoverInFlightRef.current = false;
  }, [activeProvider, item.id, currentEpisode?.number, streamReloadTick]);

  // Resolve real full-episode stream (direct MP4/HLS, sankaEpisodeId mirror, or verified safe embed)
  useEffect(() => {
    stallSinceMsRef.current = 0;
    stallRecoveryCountRef.current = 0;
    setIsBuffering(false);
    setVideoDuration(0);
    setBufferedEnd(0);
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

    const wantsUncensored =
      Boolean(ageVerified18) ||
      Boolean(isAdultMediaItem(item)) ||
      (item.genres || []).some((g) => /ecchi|hentai|erotica|adult|18\+|uncensored/i.test(String(g || '')));

    const titleResolveParams = new URLSearchParams({
      title: item.title,
      nativeTitle: item.nativeTitle || '',
      aliases: (item.aliases || []).join('|'),
      ep: String(currentEpisode?.number || 1),
      mediaType: item.mediaType,
    });
    if (wantsUncensored) titleResolveParams.set('includeAdult', '1');
    const titleResolveUrl = `/api/stream/resolve-by-title?${titleResolveParams.toString()}`;

    const endpoint = currentEpisode?.sankaEpisodeId
      ? `/api/stream/episode?${new URLSearchParams({
          provider: activeProvider,
          episodeId: currentEpisode.sankaEpisodeId,
        }).toString()}`
      : titleResolveUrl;

    const applyStreamData = (sankaData: any, providerOverride?: SankaProvider): boolean => {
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
        mirrorProviderRef.current =
          (sankaData?.provider as SankaProvider) || providerOverride || activeProvider;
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

    const resolveController = new AbortController();
    const resolveTimeoutId = window.setTimeout(() => resolveController.abort(), 16000);

    fetch(endpoint, { signal: resolveController.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then(async (sankaData) => {
        if (!active) return;
        const primaryApplied = applyStreamData(sankaData);
        // If primary episode mirror failed OR returned only a third-party iframe, cross-resolve across all
        // providers by title + official aliases so we upgrade to a direct <video> HLS/MP4 stream whenever available!
        if (currentEpisode?.sankaEpisodeId && (!primaryApplied || sankaData?.streamKind !== 'video')) {
          const altRes = await fetch(titleResolveUrl, { signal: resolveController.signal }).catch(() => null);
          const altData = altRes && altRes.ok ? await altRes.json() : null;
          if (!active) return;
          if (altData && (!primaryApplied || altData.streamKind === 'video')) {
            if (applyStreamData(altData, altData.provider as SankaProvider | undefined)) return;
          }
        }
        if (primaryApplied) return;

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
        window.clearTimeout(resolveTimeoutId);
        if (active) setLoadingStream(false);
      });

    return () => {
      active = false;
      window.clearTimeout(resolveTimeoutId);
      resolveController.abort();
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

  // Sync live Cast room (legacy) and paired 6-digit TV session when episode/stream changes
  useEffect(() => {
    if (activeCastCode) {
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
    }
    if (activePairedCast && currentEpisode && (sankaStreamUrl || fallbackYoutubeId)) {
      void fetch('/api/cast/command', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activePairedCast.senderToken}`,
        },
        body: JSON.stringify({
          sessionId: activePairedCast.sessionId,
          command: {
            type: 'load-media',
            media: {
              mediaId: item.id,
              title: item.title,
              mediaType: item.mediaType,
              coverUrl: item.coverUrl,
              bannerUrl: item.bannerUrl,
              episodeId: currentEpisode.sankaEpisodeId || `ep-${currentEpisode.number}`,
              episodeNumber: currentEpisode.number,
              episodeTitle: currentEpisode.title,
              totalEpisodes: resolvedEpisodes.length,
              streamUrl: sankaStreamUrl || undefined,
              streamKind: sankaStreamUrl
                ? streamKind
                : fallbackYoutubeId
                  ? 'youtube'
                  : 'iframe',
              youtubeVideoId: !sankaStreamUrl ? fallbackYoutubeId || undefined : undefined,
              isPlaying,
              subtitleLang: activeSubTrack?.languageCode || null,
            },
          },
        }),
      }).catch(() => {});
    }
  }, [
    activeCastCode,
    activePairedCast?.sessionId,
    activePairedCast?.senderToken,
    activeSubTrack?.languageCode,
    currentEpisode?.sankaEpisodeId,
    currentEpisode?.number,
    currentEpisode?.title,
    fallbackYoutubeId,
    isPlaying,
    item.bannerUrl,
    item.coverUrl,
    item.id,
    item.mediaType,
    item.title,
    resolvedEpisodes.length,
    sankaStreamUrl,
    streamKind,
  ]);

  // Aggregate Global Studio Dubs & Unofficial/Fan-Dubs across worldwide providers
  useEffect(() => {
    let active = true;
    setExternalDubTracks([]);
    if (!item.title) return;
    const params = new URLSearchParams({
      title: item.title,
      nativeTitle: item.nativeTitle || '',
      aliases: (item.aliases || []).join('|'),
      ep: String(currentEpisode?.number || 1),
      mediaType: item.mediaType,
      provider: activeProvider,
    });
    fetch(`/api/stream/audio-tracks?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !Array.isArray(data?.dubTracks)) return;
        setExternalDubTracks(data.dubTracks as AudioTrackOption[]);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeProvider, currentEpisode?.number, item.aliases, item.mediaType, item.nativeTitle, item.title]);

  const handleSelectSankaServer = async (
    quality: string,
    serverTitle: string,
    serverId: string,
    providerOverride?: SankaProvider
  ) => {
    setStreamError(null);
    setLoadingStream(true);
    try {
      const params = new URLSearchParams({
        provider: providerOverride || mirrorProviderRef.current || activeProvider,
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

  // Select any Audio Track (Original, Native HLS Multi-Audio, Dub Mirror, or Live Synced Multi-Language Dub)
  // Runs 100% independently of CC Subtitles so Audio + Subtitle can be paired simultaneously!
  const handleSelectAudioTrack = useCallback(
    async (track: AudioTrackOption, options?: { silent?: boolean }) => {
      const reqSeq = ++audioPrepSeqRef.current;
      setAudioTrackError(null);

      // 1. Original Stream Audio
      if (track.source === 'original') {
        dubPlayerRef.current?.stop();
        lastSpokenCueKeyRef.current = '';
        setAudioDubCues([]);
        setActiveAudioTrack(track);
        handleUpdateAudioMixerPrefs({ preferredAudioLang: 'original' });
        if (hlsRef.current && hlsRef.current.audioTracks && hlsRef.current.audioTracks.length > 0) {
          hlsRef.current.audioTrack = 0;
        }
        if (!options?.silent) {
          flashControlFeedback('Audio Track: Original');
        }
        return;
      }

      // 2. Embedded HLS Native Audio Track
      if (track.source === 'hls-native' && typeof track.hlsTrackId === 'number') {
        dubPlayerRef.current?.stop();
        lastSpokenCueKeyRef.current = '';
        setAudioDubCues([]);
        if (hlsRef.current) {
          hlsRef.current.audioTrack = track.hlsTrackId;
        }
        setActiveAudioTrack(track);
        handleUpdateAudioMixerPrefs({ preferredAudioLang: track.languageCode });
        if (!options?.silent) {
          flashControlFeedback(`Audio Track: ${track.nativeLabel}`);
        }
        return;
      }

      // 3. Real Studio Dub or Unofficial Fan-Dub Server Mirror (across providers)
      if (
        (track.source === 'dub-mirror' || track.source === 'fan-dub') &&
        track.mirrorQuality &&
        track.mirrorServerTitle &&
        track.mirrorServerId
      ) {
        dubPlayerRef.current?.stop();
        lastSpokenCueKeyRef.current = '';
        setAudioDubCues([]);
        setPreparingAudioTrackId(track.id);
        try {
          await handleSelectSankaServer(
            track.mirrorQuality,
            track.mirrorServerTitle,
            track.mirrorServerId,
            (track.mirrorProvider as SankaProvider | undefined) || undefined
          );
          if (reqSeq !== audioPrepSeqRef.current) return;
          setActiveAudioTrack(track);
          handleUpdateAudioMixerPrefs({ preferredAudioLang: track.languageCode });
          if (!options?.silent) {
            flashControlFeedback(`Audio Track: ${track.nativeLabel}`);
          }
        } finally {
          if (reqSeq === audioPrepSeqRef.current) {
            setPreparingAudioTrackId(null);
          }
        }
        return;
      }

      // 4. Live Synced Multi-Language Audio Track (Bangla, Hindi, English, Arabic, 100+ languages)
      if (!dubPlayerRef.current) {
        dubPlayerRef.current = new LiveDubAudioPlayer({
          onSpeakingChange: (speaking) => setIsDubSpeaking(speaking),
        });
      }
      // Unlock HTML5 Audio & WebAudio synchronously inside user tap BEFORE any async fetch!
      if (!options?.silent) {
        dubPlayerRef.current.unlockAudio();
      }

      const targetLang = track.languageCode.toLowerCase();
      setPreparingAudioTrackId(track.id);
      dubPlayerRef.current.stop();
      lastSpokenCueKeyRef.current = '';

      const activateDubCues = (cues: SubtitleCue[], statusWord: string) => {
        const nowTime = isDirectVideoStreamRef.current
          ? videoRef.current?.currentTime ?? 0
          : subClockSecRef.current;
        dubPlayerRef.current?.prefetchUpcoming(cues, nowTime, targetLang, 5);
        setAudioDubCues(cues);
        setActiveAudioTrack(track);
        handleUpdateAudioMixerPrefs({ preferredAudioLang: targetLang });
        if (!isDirectVideoStreamRef.current) setIframeSubRunning(true);
        if (!options?.silent) {
          flashControlFeedback(`Audio Track: ${track.nativeLabel} ${statusWord}`);
        }
      };

      try {
        // Fast path A: Reuse active subtitle cues if they already match the chosen audio language
        if (
          activeSubTrackRef.current?.languageCode.toLowerCase() === targetLang &&
          activeSubCuesRef.current.length > 0
        ) {
          if (reqSeq !== audioPrepSeqRef.current) return;
          activateDubCues(activeSubCuesRef.current, 'Active');
          return;
        }

        // Ensure we have online tracks searched for this episode
        let tracksPool = subTracksRef.current;
        if (tracksPool.length === 0) {
          tracksPool = await runOnlineSubtitleSearchRef.current(
            parsedSubQuery.baseTitle,
            parsedSubQuery.season,
            parsedSubQuery.episode,
            { autoPickPreferred: false }
          );
          if (reqSeq !== audioPrepSeqRef.current) return;
        }

        // Fast path B: Check if OpenSubtitles already has a native human script in the target audio language
        // (fetched independently without modifying the on-screen CC subtitle track!)
        const nativeTargetTracks = tracksPool.filter(
          (t) => t.languageCode.toLowerCase() === targetLang
        );
        for (const candidate of nativeTargetTracks.slice(0, 3)) {
          try {
            const cues = await fetchCuesForTrack(candidate);
            if (reqSeq !== audioPrepSeqRef.current) return;
            if (cues.length > 0) {
              activateDubCues(cues, 'Ready');
              return;
            }
          } catch {
            // Try next candidate
          }
        }

        // Path C: Translate the best available episode dialogue script into the chosen audio language
        let sourceCues: SubtitleCue[] =
          originalSubCuesRef.current.length > 0
            ? originalSubCuesRef.current
            : activeSubCuesRef.current;

        if (sourceCues.length === 0 && tracksPool.length > 0) {
          const ordered = getOrderedSubtitleCandidates(tracksPool, 'en', 'en');
          for (const cand of ordered.slice(0, 3)) {
            try {
              const fetched = await fetchCuesForTrack(cand);
              if (reqSeq !== audioPrepSeqRef.current) return;
              if (fetched.length > 0) {
                sourceCues = fetched;
                break;
              }
            } catch {
              // try next
            }
          }
        }

        if (sourceCues.length === 0) {
          throw new Error(
            'No timed dialogue script found for this episode yet. Load or upload a subtitle (.srt/.vtt) in CC to play Multi-Language Audio.'
          );
        }

        const trRes = await fetch('/api/subtitles/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cues: sourceCues,
            targetLang,
            sourceLang: 'auto',
          }),
        });
        const trData = await trRes.json().catch(() => null);
        if (reqSeq !== audioPrepSeqRef.current) return;
        if (!trRes.ok || !Array.isArray(trData?.cues) || trData.cues.length === 0) {
          throw new Error(trData?.error || 'Could not prepare audio dialogue track.');
        }

        activateDubCues(trData.cues as SubtitleCue[], 'Active');
      } catch (err) {
        if (reqSeq !== audioPrepSeqRef.current) return;
        setAudioTrackError(
          err instanceof Error ? err.message : 'Failed to activate selected audio track.'
        );
      } finally {
        if (reqSeq === audioPrepSeqRef.current) {
          setPreparingAudioTrackId(null);
        }
      }
    },
    [
      fetchCuesForTrack,
      flashControlFeedback,
      handleUpdateAudioMixerPrefs,
      parsedSubQuery.baseTitle,
      parsedSubQuery.episode,
      parsedSubQuery.season,
    ]
  );

  // Auto-restore user's preferred Audio Track (Studio Dub / HLS Multi-Audio / Multi-Language Audio) across episodes
  const autoRestoredAudioEpRef = useRef<string>('');
  useEffect(() => {
    const pref = audioMixerPrefsRef.current.preferredAudioLang;
    if (!pref || pref === 'original') return;
    const epKey = `${item.id}:${parsedSubQuery.season}:${parsedSubQuery.episode}:${pref}`;
    if (autoRestoredAudioEpRef.current === epKey) return;

    const matchingNative = availableAudioTracks.find(
      (t) =>
        (t.source === 'hls-native' || t.source === 'dub-mirror' || t.source === 'fan-dub') &&
        t.languageCode.toLowerCase() === pref.toLowerCase()
    );
    if (matchingNative) {
      autoRestoredAudioEpRef.current = epKey;
      if (activeAudioTrackRef.current.id !== matchingNative.id) {
        void handleSelectAudioTrack(matchingNative, { silent: true });
      }
      return;
    }

    // For live multi-language audio tracks, wait until episode script search completes or CC cues exist
    if (subSearching) return;
    if (subTracks.length === 0 && activeSubCues.length === 0 && originalSubCuesRef.current.length === 0) {
      return;
    }
    const matchingDub =
      availableAudioTracks.find(
        (t) => t.source === 'live-dub' && t.languageCode.toLowerCase() === pref.toLowerCase()
      ) || makeLiveDubAudioTrack(pref);
    autoRestoredAudioEpRef.current = epKey;
    if (activeAudioTrackRef.current.id !== matchingDub.id) {
      void handleSelectAudioTrack(matchingDub, { silent: true });
    }
  }, [
    activeSubCues.length,
    availableAudioTracks,
    handleSelectAudioTrack,
    item.id,
    parsedSubQuery.episode,
    parsedSubQuery.season,
    subSearching,
    subTracks.length,
  ]);

  // Automatic failover across mirrors & cross-provider sources if HTML5 <video> or HLS playback fails
  const handleVideoPlaybackFailure = useCallback(async () => {
    if (failoverInFlightRef.current) return;
    failoverInFlightRef.current = true;
    const brokenUrl = sankaStreamUrl;
    if (brokenUrl) {
      failedUrlsRef.current.add(brokenUrl);
    }

    const currentProvider = mirrorProviderRef.current || activeProvider;
    let switchedMirror = false;

    try {
      const untriedMirrors = collectUntriedMirrors(
        sankaQualities,
        activeServerLabel,
        failedServerIdsRef.current
      );

      for (const mirror of untriedMirrors) {
        failedServerIdsRef.current.add(mirror.serverId);
        try {
          const params = new URLSearchParams({
            provider: currentProvider,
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
            if (!isMountedRef.current) return;
            setActiveServerLabel(mirror.label);
            setStreamKind(nextKind);
            setSankaStreamUrl(nextUrl);
            setStreamError(null);
            switchedMirror = true;
            flashControlFeedback(`Switched to mirror: ${mirror.serverTitle}`);
            return;
          }
        } catch {
          // Try next mirror
        }
      }

      // All mirrors on the current provider failed; escalate to cross-provider resolution
      if (currentProvider) failedProvidersRef.current.add(currentProvider);
      if (activeProvider) failedProvidersRef.current.add(activeProvider);

      if (!isMountedRef.current) return;
      setSankaStreamUrl('');
      setStreamError(null);
      setLoadingStream(true);

      const wantsUncensored =
        Boolean(ageVerified18) ||
        Boolean(isAdultMediaItem(item)) ||
        (item.genres || []).some((g) =>
          /ecchi|hentai|erotica|adult|18\+|uncensored/i.test(String(g || ''))
        );

      const excludeProvider = buildExcludeProviderParam(failedProvidersRef.current);
      const resolveParams = new URLSearchParams({
        title: item.title,
        nativeTitle: item.nativeTitle || '',
        aliases: (item.aliases || []).join('|'),
        ep: String(currentEpisode?.number || 1),
        mediaType: item.mediaType,
      });
      if (excludeProvider) resolveParams.set('excludeProvider', excludeProvider);
      if (wantsUncensored) resolveParams.set('includeAdult', '1');

      const altRes = await fetch(`/api/stream/resolve-by-title?${resolveParams.toString()}`).catch(
        () => null
      );
      const altData = altRes && altRes.ok ? await altRes.json() : null;
      const altUrl =
        typeof altData?.defaultStreamingUrl === 'string'
          ? altData.defaultStreamingUrl.trim()
          : '';
      const altKind = altData?.streamKind === 'video' ? 'video' : 'iframe';

      if (
        altData?.found &&
        altUrl &&
        !failedUrlsRef.current.has(altUrl) &&
        isEmbedStreamAllowed(altUrl, altKind) &&
        altData?.streamEmbeddable !== false
      ) {
        if (!isMountedRef.current) return;
        const nextProvider = (altData.provider as SankaProvider) || currentProvider;
        mirrorProviderRef.current = nextProvider;
        if (Array.isArray(altData.qualities)) {
          setSankaQualities(altData.qualities);
        }
        const nextLabel =
          typeof altData.activeServerLabel === 'string' && altData.activeServerLabel
            ? altData.activeServerLabel
            : `Global Mirror · ${String(nextProvider).toUpperCase()}`;
        setActiveServerLabel(nextLabel);
        setStreamKind(altKind);
        setSankaStreamUrl(altUrl);
        setStreamError(null);
        switchedMirror = true;
        flashControlFeedback(`Switched to alternate source: ${nextLabel}`);
        return;
      }

      // Final fallback: verified full-episode YouTube stream
      const ytParams = new URLSearchParams({
        title: item.title,
        aliases: (item.aliases || []).join('|'),
        ep: String(currentEpisode?.number || 1),
        mediaType: item.mediaType,
      });
      const ytRes = await fetch(`/api/anime-video?${ytParams.toString()}`).catch(() => null);
      const ytData = ytRes && ytRes.ok ? await ytRes.json() : null;
      if (typeof ytData?.youtubeVideoId === 'string' && ytData.youtubeVideoId) {
        if (!isMountedRef.current) return;
        setFallbackYoutubeId(ytData.youtubeVideoId);
        setStreamError(null);
        switchedMirror = true;
        flashControlFeedback('Switched to verified YouTube stream');
        return;
      }

      if (isMountedRef.current && !switchedMirror) {
        setStreamError('All verified video mirrors failed to decode for this episode.');
      }
    } finally {
      if (isMountedRef.current) {
        setLoadingStream(false);
      }
      failoverInFlightRef.current = false;
    }
  }, [
    activeProvider,
    activeServerLabel,
    ageVerified18,
    currentEpisode?.number,
    flashControlFeedback,
    item,
    sankaQualities,
    sankaStreamUrl,
  ]);

  const handleVideoPlaybackFailureRef = useRef(handleVideoPlaybackFailure);
  handleVideoPlaybackFailureRef.current = handleVideoPlaybackFailure;

  // Automatic Stall Watchdog: recovers hung HLS streams or switches to a faster mirror if "Buffering stream..." stalls
  useEffect(() => {
    if (streamKind !== 'video' || !sankaStreamUrl || loadingStream || resolvingSeries) {
      stallSinceMsRef.current = 0;
      stallRecoveryCountRef.current = 0;
      return;
    }

    stallSinceMsRef.current = 0;
    stallRecoveryCountRef.current = 0;
    const streamIsHls = isHlsStreamUrl(sankaStreamUrl);

    const timer = window.setInterval(() => {
      const vid = videoRef.current;
      if (!vid || vid.paused || vid.ended || failoverInFlightRef.current) {
        stallSinceMsRef.current = 0;
        return;
      }

      const moved = normalizeProgressAdvance(lastPlayingTimeRef.current, vid.currentTime, 0.02);
      if (moved) {
        lastPlayingTimeRef.current = vid.currentTime;
        stallSinceMsRef.current = 0;
        stallRecoveryCountRef.current = 0;
        setIsBuffering((prev) => (prev ? false : prev));
        return;
      }

      const waitingForFrames = isBuffering || vid.readyState < 3;
      if (!waitingForFrames) {
        stallSinceMsRef.current = 0;
        return;
      }

      if (!stallSinceMsRef.current) {
        stallSinceMsRef.current = Date.now();
        return;
      }

      const elapsed = Date.now() - stallSinceMsRef.current;
      const action = evaluatePlaybackStallRecovery({
        isStreamVideo: true,
        hasStreamUrl: Boolean(sankaStreamUrl),
        isLoadingStream: loadingStream,
        isPaused: vid.paused,
        isEnded: vid.ended,
        isBuffering: waitingForFrames,
        readyState: vid.readyState,
        stallElapsedMs: elapsed,
        recoveryAttempt: stallRecoveryCountRef.current,
        isHls: streamIsHls,
      });

      if (action === 'hls-restart-load') {
        stallRecoveryCountRef.current += 1;
        flashControlFeedback(
          uiLanguage === 'bn' ? 'স্ট্রীম রিকানেক্ট করা হচ্ছে...' : 'Reconnecting stream buffer...'
        );
        try {
          hlsRef.current?.startLoad();
        } catch {
          // ignore
        }
      } else if (action === 'switch-mirror') {
        stallSinceMsRef.current = 0;
        stallRecoveryCountRef.current = 0;
        setIsBuffering(false);
        flashControlFeedback(
          uiLanguage === 'bn'
            ? 'সার্ভার ধীর — দ্রুত মিররে সুইচ হচ্ছে...'
            : 'Slow mirror detected — switching server...'
        );
        void handleVideoPlaybackFailureRef.current();
      }
    }, 1000);

    return () => {
      window.clearInterval(timer);
    };
  }, [isBuffering, loadingStream, resolvingSeries, sankaStreamUrl, streamKind, uiLanguage, flashControlFeedback]);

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
        capLevelToPlayerSize: false,
        abrEwmaDefaultEstimate: 2_500_000,
        abrBandWidthFactor: 0.9,
        abrBandWidthUpFactor: 0.78,
        startLevel: -1,
        maxBufferLength: 26,
        maxMaxBufferLength: 55,
        maxBufferSize: 36 * 1000 * 1000,
        backBufferLength: 15,
        maxBufferHole: 0.5,
        nudgeOffset: 0.2,
        nudgeMaxRetry: 5,
        fragLoadingMaxRetry: 3,
        fragLoadingRetryDelay: 400,
        fragLoadingMaxRetryTimeout: 5000,
        manifestLoadingMaxRetry: 2,
        manifestLoadingRetryDelay: 500,
        levelLoadingMaxRetry: 2,
        startFragPrefetch: true,
        loader: OfflineAwareHlsLoader as any,
      });
      hlsRef.current = hls;
      let mediaErrorRecoveries = 0;
      const pickBestHlsLevel = (targetRes: VideoResolution) => {
        const levels = hls.levels || [];
        if (levels.length === 0) return;
        const maxHeight =
          targetRes === '360p'
            ? 360
            : targetRes === '480p'
              ? 480
              : targetRes === '720p'
                ? 720
                : targetRes === '1080p'
                  ? 1080
                  : 4320;
        let bestIdx = levels.length - 1;
        let bestHeight = -1;
        levels.forEach((lvl, idx) => {
          const h = Number(lvl.height || 0);
          if (h > 0 && h <= maxHeight && h >= bestHeight) {
            bestHeight = h;
            bestIdx = idx;
          }
        });
        if (bestHeight < 0) {
          // Pick highest available level when stream heights are unlabeled or higher than cap
          let highestIdx = 0;
          let highestScore = -1;
          levels.forEach((lvl, idx) => {
            const score = Number(lvl.height || 0) * 100000 + Number(lvl.bitrate || 0);
            if (score >= highestScore) {
              highestScore = score;
              highestIdx = idx;
            }
          });
          bestIdx = highestIdx;
        }
        if (targetRes === 'Auto') {
          hls.autoLevelCapping = -1;
          hls.currentLevel = -1;
          hls.nextLoadLevel = bestIdx;
        } else {
          hls.autoLevelCapping = bestIdx;
          hls.currentLevel = bestIdx;
          hls.nextLevel = bestIdx;
        }
      };
      hls.loadSource(sankaStreamUrl);
      hls.attachMedia(video);
      const syncHlsAudioTracks = () => {
        const list = Array.isArray(hls.audioTracks)
          ? hls.audioTracks.map((t: any, idx: number) => ({
              id: typeof t?.id === 'number' ? t.id : idx,
              name: String(t?.name || t?.lang || `Track ${idx + 1}`),
              lang: typeof t?.lang === 'string' ? t.lang : undefined,
              default: Boolean(t?.default),
            }))
          : [];
        setHlsAudioTracks(list);
      };
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        pickBestHlsLevel(resolution);
        syncHlsAudioTracks();
        if (activeSubCuesRef.current.length > 0) {
          hls.subtitleDisplay = false;
        }
        video.playbackRate = playbackRate;
        void video.play().catch(() => {});
      });
      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => {
        syncHlsAudioTracks();
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            hls.destroy();
            void handleVideoPlaybackFailure();
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            mediaErrorRecoveries += 1;
            if (mediaErrorRecoveries === 1) {
              hls.recoverMediaError();
            } else if (mediaErrorRecoveries === 2) {
              hls.swapAudioCodec();
              hls.recoverMediaError();
            } else {
              hls.destroy();
              void handleVideoPlaybackFailure();
            }
          } else {
            hls.destroy();
            void handleVideoPlaybackFailure();
          }
        }
      });
      return () => {
        setHlsAudioTracks([]);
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

  // Dynamically switch HLS quality level when user picks a resolution (1080p/720p/480p/360p/Auto)
  useEffect(() => {
    const hls = hlsRef.current;
    if (!hls || !hls.levels || hls.levels.length === 0) return;
    const maxHeight =
      resolution === '360p'
        ? 360
        : resolution === '480p'
          ? 480
          : resolution === '720p'
            ? 720
            : resolution === '1080p'
              ? 1080
              : 4320;
    let bestIdx = hls.levels.length - 1;
    let bestHeight = -1;
    hls.levels.forEach((lvl, idx) => {
      const h = Number(lvl.height || 0);
      if (h > 0 && h <= maxHeight && h >= bestHeight) {
        bestHeight = h;
        bestIdx = idx;
      }
    });
    if (resolution === 'Auto') {
      hls.autoLevelCapping = -1;
      hls.currentLevel = -1;
    } else if (bestHeight > 0) {
      hls.autoLevelCapping = bestIdx;
      hls.currentLevel = bestIdx;
      hls.nextLevel = bestIdx;
    }
  }, [resolution]);

  // Fetch exact verified AniSkip v2 timestamps (OP / Recap / ED) for the active episode
  useEffect(() => {
    let active = true;
    setEpisodeSkipTimes(EMPTY_SKIP_TIMES);
    const epNumber = currentEpisode?.number || 1;
    const malMatch = String(item.id || '').match(/^(?:mal|jikan)-(\d+)$/i);
    const resolvedMalId =
      typeof item.malId === 'number' && item.malId > 0
        ? String(item.malId)
        : malMatch
          ? malMatch[1]
          : '';
    const params = new URLSearchParams({
      title: item.title,
      episode: String(epNumber),
    });
    if (resolvedMalId) {
      params.set('malId', resolvedMalId);
    }
    if (Array.isArray(item.aliases) && item.aliases.length > 0) {
      params.set('aliases', item.aliases.slice(0, 4).join('||'));
    }
    if (currentEpisode?.durationSeconds && currentEpisode.durationSeconds > 60) {
      params.set('duration', String(Math.round(currentEpisode.durationSeconds)));
    }
    fetch(`/api/anime/skip-times?${params.toString()}`)
      .then((res) => (res.ok ? res.json() : EMPTY_SKIP_TIMES))
      .then((data: EpisodeSkipTimes) => {
        if (!active) return;
        if (data && typeof data === 'object' && data.found) {
          setEpisodeSkipTimes(data);
        } else {
          setEpisodeSkipTimes(EMPTY_SKIP_TIMES);
        }
      })
      .catch(() => {
        if (active) setEpisodeSkipTimes(EMPTY_SKIP_TIMES);
      });
    return () => {
      active = false;
    };
  }, [item.id, item.malId, item.title, item.aliases, currentEpisode?.number, currentEpisode?.durationSeconds]);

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
    setMomentClips(loadMediaMomentClips(item.id));
  }, [item.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (momentsDrawerOpen) {
          setMomentsDrawerOpen(false);
        } else if (audioDrawerOpen) {
          setAudioDrawerOpen(false);
        } else if (subDrawerOpen) {
          setSubDrawerOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [audioDrawerOpen, momentsDrawerOpen, onClose, subDrawerOpen]);

  const handleToggleHardsubMask = useCallback(() => {
    setHardsubMaskEnabled((prev) => {
      const next = !prev;
      saveHardsubMaskPref(next);
      flashControlFeedback(next ? 'Hardsub Cover ON' : 'Hardsub Cover OFF');
      return next;
    });
  }, [flashControlFeedback]);

  const handleSaveMomentClip = useCallback(
    (note: string) => {
      const liveTime = videoRef.current ? videoRef.current.currentTime : currentTime;
      const all = loadAllMomentClips();
      const updatedAll = upsertMomentClip(all, {
        mediaId: item.id,
        mediaTitle: item.title,
        episodeNumber: currentEpisode.number,
        episodeTitle: currentEpisode.title,
        timestampSeconds: liveTime,
        note,
      });
      persistMomentClips(updatedAll);
      setMomentClips(sortMomentClips(updatedAll.filter((c) => c.mediaId === item.id)));
      flashControlFeedback(`Saved moment @ ${formatClipTimestamp(liveTime)}`);
    },
    [currentEpisode.number, currentEpisode.title, currentTime, flashControlFeedback, item.id, item.title]
  );

  const handleDeleteMomentClip = useCallback(
    (clipId: string) => {
      const updatedAll = removeMomentClip(loadAllMomentClips(), clipId);
      persistMomentClips(updatedAll);
      setMomentClips(sortMomentClips(updatedAll.filter((c) => c.mediaId === item.id)));
      flashControlFeedback('Moment deleted');
    },
    [flashControlFeedback, item.id]
  );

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

  const handleSelectEpisode = useCallback((nextNum: number) => {
    setUpNextCountdown(null);
    setEpNum(nextNum);
    setCurrentTime(0);
    setIsPlaying(true);
    setIsBuffering(false);
  }, []);

  const handleJumpToMomentClip = useCallback(
    (clip: MomentClip) => {
      setMomentsDrawerOpen(false);
      if (clip.episodeNumber !== currentEpisode.number) {
        handleSelectEpisode(clip.episodeNumber);
        window.setTimeout(() => {
          handleSeekTo(clip.timestampSeconds);
        }, 700);
      } else {
        handleSeekTo(clip.timestampSeconds);
      }
      flashControlFeedback(
        `Jumped to Ep ${clip.episodeNumber} · ${formatClipTimestamp(clip.timestampSeconds)}`
      );
    },
    [currentEpisode.number, flashControlFeedback, handleSeekTo, handleSelectEpisode]
  );

  const activeSkipSegment = useMemo(
    () => findActiveSkipSegment(currentTime, episodeSkipTimes),
    [currentTime, episodeSkipTimes]
  );

  const handleSkipSegment = () => {
    if (!activeSkipSegment) return;
    if (activeSkipSegment.type === 'ed' && hasNextEpisode && nextEpisodeObj) {
      handleSelectEpisode(nextEpisodeObj.number);
      return;
    }
    const effectiveDuration =
      videoDuration > 60 ? videoDuration : currentEpisode.durationSeconds || 1440;
    const targetTime = Math.min(effectiveDuration - 1, activeSkipSegment.end);
    if (videoRef.current) {
      videoRef.current.currentTime = targetTime;
    }
    setCurrentTime(targetTime);
    setPlaybackSignal((prev) => ({ seq: prev.seq + 1, kind: 'seek' }));
    flashControlFeedback(`Skipped ${activeSkipSegment.type === 'recap' ? 'Recap' : activeSkipSegment.type === 'ed' ? 'Outro' : 'Intro'} → ${formatDuration(targetTime)}`);
  };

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
  const epAdKey = makeEpisodeAdKey(item.id, currentEpisode.number);
  const directVipAllowed = isEpisodeAllowed(
    subscription.tier,
    currentEpisode.number,
    isSuperAdmin ? user?.email : null
  );
  const episodeAllowed =
    directVipAllowed || isAdFreeUser || !adConfig.enabled || isContentAdUnlocked(epAdKey);

  // Automatically open the unskippable ad modal when a Free user navigates to an unlocked episode
  useEffect(() => {
    if (!user || episodeAllowed || rewardedAdState.isOpen) return;
    if (autoTriggeredAdKeyRef.current === epAdKey) return;
    autoTriggeredAdKeyRef.current = epAdKey;
    requestAdUnlock({
      kind: 'episode',
      itemKey: epAdKey,
      itemLabel: `${item.title} — Episode ${currentEpisode.number}`,
      itemLabelBn: `${item.title} — পর্ব ${currentEpisode.number}`,
    });
  }, [user, episodeAllowed, rewardedAdState.isOpen, epAdKey, item.title, currentEpisode.number, requestAdUnlock]);

  if (!user) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Streaming player for ${item.title}`}
        className="fixed inset-0 z-50 bg-[#050508] flex flex-col items-center justify-center p-4 animate-modal-in"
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
        aria-label={`Pre-roll ad required for ${item.title} Episode ${currentEpisode.number}`}
        className="fixed inset-0 z-50 bg-[#050508] flex items-center justify-center p-4 animate-modal-in"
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
            <Play className="w-7 h-7 fill-current ml-0.5" />
          </div>
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[11px] font-bold">
              <Lock className="w-3.5 h-3.5" />
              <span>FREE STARTER · 1 UNSKIPPABLE AD</span>
            </span>
            <h2 className="text-xl font-display font-extrabold text-white">
              {item.title} — Ep. {currentEpisode.number}
            </h2>
            <p className="text-xs sm:text-sm text-[#CBD0DA] leading-relaxed">
              Watch 1 complete unskippable ad ({adConfig.countdownSeconds}s) to unlock and stream Episode {currentEpisode.number} for free, or upgrade to VIP for 100% ad-free HD/4K streaming.
            </p>
          </div>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() =>
                requestAdUnlock({
                  kind: 'episode',
                  itemKey: epAdKey,
                  itemLabel: `${item.title} — Episode ${currentEpisode.number}`,
                  itemLabelBn: `${item.title} — পর্ব ${currentEpisode.number}`,
                })
              }
              className="soraka-btn-primary w-full py-3.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 min-h-[46px]"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Watch Ad ({adConfig.countdownSeconds}s) & Start Episode {currentEpisode.number}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                openPricingModal(
                  `Upgrade to Soraka VIP or Otaku Legend to watch "${item.title}" 100% ad-free.`,
                  'vip'
                );
              }}
              className="w-full py-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-xs font-bold text-amber-200 flex items-center justify-center gap-2 min-h-[44px]"
            >
              <Crown className="w-4 h-4 text-amber-300" />
              <span>Upgrade to VIP — 100% Ad-Free</span>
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
      className="fixed inset-0 z-50 bg-[#050508] flex flex-col overflow-y-auto animate-modal-in"
    >
      {/* Top Player Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-2.5 px-4 sm:px-6 py-3 border-b border-[#a855f7]/20 bg-[#08060e]">
        <div className="min-w-0 w-full sm:w-auto sm:flex-1">
          <p className="text-xs text-[#9BA1AE] truncate">
            {item.origin} · {item.mediaType} · {activeServerLabel} · {resolution} · {playbackRate}x
          </p>
          <h2 className="text-sm sm:text-base font-semibold text-[#F4F5F7] truncate">
            {item.title} — Ep. {currentEpisode.number}: {currentEpisode.title}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            data-testid="audio-track-button"
            onClick={() => setAudioDrawerOpen(true)}
            aria-label="Open audio tracks and multi-language dubbing"
            title="Audio Tracks (Bangla, Hindi, English, Original — runs alongside Subtitles)"
            className={`px-2.5 py-2 text-xs font-bold rounded-lg border flex items-center gap-1.5 whitespace-nowrap min-h-[38px] transition-colors ${
              activeAudioTrack.source !== 'original'
                ? 'bg-[#a855f7]/30 border-[#d946ef] text-[#f0abfc] shadow-[0_0_16px_rgba(168,85,247,0.3)]'
                : 'bg-[#141022] hover:bg-[#1e1833] text-[#e9d5ff] border-[#a855f7]/35'
            }`}
          >
            <Headphones className="w-4 h-4 text-[#d946ef]" aria-hidden="true" />
            <span>
              {activeAudioTrack.source !== 'original'
                ? `Audio · ${activeAudioTrack.nativeLabel}`
                : 'Audio'}
            </span>
          </button>

          <button
            type="button"
            data-testid="cc-sub-button"
            onClick={() => setSubDrawerOpen(true)}
            aria-label="Open online subtitles and CC"
            title="Online human-made subtitles (Bangla, English, Hindi & more)"
            className={`px-2.5 py-2 text-xs font-bold rounded-lg border flex items-center gap-1.5 whitespace-nowrap min-h-[38px] transition-colors ${
              subtitlesEnabled && activeSubTrack
                ? 'bg-[#a855f7]/30 border-[#d946ef] text-[#f0abfc] shadow-[0_0_16px_rgba(168,85,247,0.3)]'
                : 'bg-[#141022] hover:bg-[#1e1833] text-[#e9d5ff] border-[#a855f7]/35'
            }`}
          >
            <Captions className="w-4 h-4 text-[#d946ef]" aria-hidden="true" />
            <span>
              {subtitlesEnabled && activeSubTrack
                ? `CC · ${activeSubTrack.languageCode.toUpperCase()}`
                : subTracks.length > 0
                  ? `CC (${subTracks.length})`
                  : 'CC / Sub'}
            </span>
          </button>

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
                episodeId: currentEpisode.sankaEpisodeId || `ep-${currentEpisode.number}`,
                episodeNumber: currentEpisode.number,
                episodeTitle: currentEpisode.title,
                totalEpisodes: resolvedEpisodes.length,
                streamUrl: sankaStreamUrl || undefined,
                streamKind: sankaStreamUrl
                  ? streamKind
                  : fallbackYoutubeId
                    ? 'youtube'
                    : 'iframe',
                youtubeVideoId: !sankaStreamUrl ? fallbackYoutubeId || undefined : undefined,
                position: currentTime,
                isPlaying,
                subtitleLang: activeSubTrack?.languageCode || null,
              })
            }
            aria-label="Cast episode to Smart TV or mobile"
            className={`px-2.5 py-2 text-xs font-semibold rounded-lg border flex items-center gap-1.5 whitespace-nowrap min-h-[38px] transition-colors ${
              activePairedCast || activeCastCode
                ? 'bg-[#a855f7]/25 border-[#d946ef] text-[#f0abfc]'
                : 'bg-[#141022] hover:bg-[#1e1833] text-[#e9d5ff] border-white/[0.1]'
            }`}
          >
            <Cast className="w-3.5 h-3.5 text-[#d946ef]" aria-hidden="true" />
            <span className="hidden lg:inline">
              {activePairedCast
                ? 'Casting'
                : activeCastCode
                  ? `Cast (${activeCastCode})`
                  : 'Cast'}
            </span>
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
              data-fullscreen={isStageFullscreen ? 'true' : 'false'}
              className={
                pseudoFullscreen
                  ? 'fixed inset-0 z-[9999] w-screen h-screen bg-black overflow-hidden'
                  : isNativeFullscreen
                    ? 'relative w-screen h-screen bg-black overflow-hidden'
                    : 'relative aspect-video w-full rounded-xl overflow-hidden bg-black border border-[#a855f7]/25'
              }
            >
              {controlFeedback && (
                <div className="pointer-events-none absolute top-3 right-3 z-40 px-3 py-1.5 rounded-lg bg-[#0e0b16]/90 border border-[#d946ef]/50 text-xs font-bold text-[#f0abfc] shadow-lg animate-fade-in">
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
                    <>
                      <video
                        ref={videoRef}
                        key={offlineDirectBlobUrl || sankaStreamUrl}
                        src={isCurrentHls ? undefined : offlineDirectBlobUrl || sankaStreamUrl}
                        autoPlay
                        playsInline
                        preload="auto"
                        onLoadedMetadata={(e) => {
                          e.currentTarget.playbackRate = playbackRate;
                          if (Number.isFinite(e.currentTarget.duration)) {
                            setVideoDuration(e.currentTarget.duration);
                          }
                        }}
                        onDurationChange={(e) => {
                          if (Number.isFinite(e.currentTarget.duration)) {
                            setVideoDuration(e.currentTarget.duration);
                          }
                        }}
                        onProgress={(e) => {
                          const b = e.currentTarget.buffered;
                          if (b && b.length > 0) {
                            setBufferedEnd(b.end(b.length - 1));
                          }
                        }}
                        onLoadedData={(e) => {
                          if (bufferingTimerRef.current) {
                            window.clearTimeout(bufferingTimerRef.current);
                            bufferingTimerRef.current = 0;
                          }
                          setIsBuffering(false);
                          setSubClockSec(e.currentTarget.currentTime);
                        }}
                        onCanPlay={() => {
                          if (bufferingTimerRef.current) {
                            window.clearTimeout(bufferingTimerRef.current);
                            bufferingTimerRef.current = 0;
                          }
                          setIsBuffering(false);
                        }}
                        onPlaying={(e) => {
                          if (bufferingTimerRef.current) {
                            window.clearTimeout(bufferingTimerRef.current);
                            bufferingTimerRef.current = 0;
                          }
                          lastPlayingTimeRef.current = e.currentTarget.currentTime;
                          setIsBuffering(false);
                          setSubClockSec(e.currentTarget.currentTime);
                        }}
                        onWaiting={(e) => {
                          const vid = e.currentTarget;
                          if (vid.paused || vid.ended || vid.readyState >= 3) return;
                          if (bufferingTimerRef.current) return;
                          bufferingTimerRef.current = window.setTimeout(() => {
                            bufferingTimerRef.current = 0;
                            const cur = videoRef.current;
                            if (cur && !cur.paused && !cur.ended && cur.readyState < 3) {
                              setIsBuffering(true);
                            }
                          }, 450);
                        }}
                        onStalled={(e) => {
                          const vid = e.currentTarget;
                          if (vid.paused || vid.ended || vid.readyState >= 3) return;
                          if (bufferingTimerRef.current) return;
                          bufferingTimerRef.current = window.setTimeout(() => {
                            bufferingTimerRef.current = 0;
                            const cur = videoRef.current;
                            if (cur && !cur.paused && !cur.ended && cur.readyState < 3) {
                              setIsBuffering(true);
                            }
                          }, 850);
                        }}
                        onPlay={(e) => {
                          e.currentTarget.playbackRate = playbackRate;
                          if (bufferingTimerRef.current) {
                            window.clearTimeout(bufferingTimerRef.current);
                            bufferingTimerRef.current = 0;
                          }
                          setIsBuffering(false);
                          setIsPlaying(true);
                          if (Date.now() > remoteSyncGuardUntilRef.current) {
                            timeRef.current = e.currentTarget.currentTime;
                            setCurrentTime(e.currentTarget.currentTime);
                            setPlaybackSignal((prev) => ({ seq: prev.seq + 1, kind: 'play' }));
                          }
                        }}
                        onPause={(e) => {
                          if (bufferingTimerRef.current) {
                            window.clearTimeout(bufferingTimerRef.current);
                            bufferingTimerRef.current = 0;
                          }
                          setIsBuffering(false);
                          setIsPlaying(false);
                          if (Date.now() > remoteSyncGuardUntilRef.current) {
                            timeRef.current = e.currentTarget.currentTime;
                            setCurrentTime(e.currentTarget.currentTime);
                            setPlaybackSignal((prev) => ({ seq: prev.seq + 1, kind: 'pause' }));
                          }
                        }}
                        onSeeked={(e) => {
                          if (bufferingTimerRef.current) {
                            window.clearTimeout(bufferingTimerRef.current);
                            bufferingTimerRef.current = 0;
                          }
                          setIsBuffering(false);
                          const seekTime = e.currentTarget.currentTime;
                          lastPlayingTimeRef.current = seekTime;
                          timeRef.current = seekTime;
                          setCurrentTime(seekTime);
                          setSubClockSec(seekTime);
                          dubPlayerRef.current?.stop();
                          lastSpokenCueKeyRef.current = '';
                          if (Date.now() > remoteSyncGuardUntilRef.current) {
                            setPlaybackSignal((prev) => ({ seq: prev.seq + 1, kind: 'seek' }));
                          }
                        }}
                        onTimeUpdate={(e) => {
                          const t = e.currentTarget.currentTime;
                          timeRef.current = t;
                          if (t > lastPlayingTimeRef.current + 0.04) {
                            lastPlayingTimeRef.current = t;
                            if (bufferingTimerRef.current) {
                              window.clearTimeout(bufferingTimerRef.current);
                              bufferingTimerRef.current = 0;
                            }
                            setIsBuffering((prev) => (prev ? false : prev));
                          }
                          const nowMs = performance.now();
                          if (nowMs - lastUiTimeUpdateMsRef.current >= 450) {
                            lastUiTimeUpdateMsRef.current = nowMs;
                            setCurrentTime(t);
                          }
                          if (subtitlesEnabledRef.current && nowMs - lastSubClockUpdateMsRef.current >= 180) {
                            lastSubClockUpdateMsRef.current = nowMs;
                            setSubClockSec(t);
                          }
                        }}
                        onError={() => {
                          if (bufferingTimerRef.current) {
                            window.clearTimeout(bufferingTimerRef.current);
                            bufferingTimerRef.current = 0;
                          }
                          setIsBuffering(false);
                          void handleVideoPlaybackFailure();
                        }}
                        onEnded={() => {
                          if (bufferingTimerRef.current) {
                            window.clearTimeout(bufferingTimerRef.current);
                            bufferingTimerRef.current = 0;
                          }
                          setIsBuffering(false);
                          setIsPlaying(false);
                          dubPlayerRef.current?.stop();
                          if (hasNextEpisode) {
                            if (autoNextEnabled) {
                              setUpNextCountdown(5);
                            } else {
                              handleSelectEpisode(currentEpisode.number + 1);
                            }
                          }
                        }}
                        className="w-full h-full bg-black object-contain"
                      >
                        {nativeVttBlobUrl && (
                          <track
                            ref={nativeTrackRef}
                            kind="subtitles"
                            src={nativeVttBlobUrl}
                            srcLang={activeSubTrack?.languageCode || 'en'}
                            label={activeSubTrack?.languageNative || 'Subtitles'}
                          />
                        )}
                      </video>
                      <SorakaVideoOverlayControls
                        videoRef={videoRef}
                        stageRef={stageRef}
                        title={item.title}
                        episodeLabel={`Ep ${currentEpisode.number} · ${currentEpisode.title}`}
                        isPlaying={isPlaying}
                        isBuffering={isBuffering}
                        currentTime={currentTime}
                        duration={videoDuration || currentEpisode.durationSeconds || 0}
                        bufferedEnd={bufferedEnd}
                        playbackRate={playbackRate}
                        onPlaybackRateChange={(rate) => {
                          setPlaybackRate(rate);
                          if (videoRef.current) videoRef.current.playbackRate = rate;
                          flashControlFeedback(`Speed ${rate}x`);
                        }}
                        subtitlesEnabled={subtitlesEnabled}
                        activeSubtitleLabel={activeSubTrack?.languageNative || null}
                        onOpenSubtitles={() => setSubDrawerOpen(true)}
                        onToggleSubtitles={() => {
                          setSubtitlesEnabled((prev) => {
                            const next = !prev;
                            if (next && activeSubCues.length === 0 && subTracks.length > 0) {
                              const best = getOrderedSubtitleCandidates(
                                subTracks,
                                subPrefs.preferredLang === 'off' ? '' : subPrefs.preferredLang,
                                uiLanguage === 'bn' ? 'bn' : 'en'
                              )[0];
                              if (best) void handleSelectSubtitleTrack(best);
                            }
                            flashControlFeedback(next ? 'Subtitles ON (CC)' : 'Subtitles OFF');
                            return next;
                          });
                        }}
                        activeAudioLabel={activeAudioTrack.nativeLabel}
                        isCustomAudioActive={activeAudioTrack.source !== 'original'}
                        onOpenAudioTracks={() => setAudioDrawerOpen(true)}
                        hasNextEpisode={hasNextEpisode}
                        onNextEpisode={
                          hasNextEpisode && nextEpisodeObj
                            ? () => handleSelectEpisode(nextEpisodeObj.number)
                            : undefined
                        }
                        isFullscreen={isStageFullscreen}
                        onToggleFullscreen={handleToggleFullscreen}
                        onSeekTo={handleSeekTo}
                        onHudVisibilityChange={setCustomHudVisible}
                        hardsubMaskEnabled={hardsubMaskEnabled}
                        onToggleHardsubMask={handleToggleHardsubMask}
                        onOpenMoments={() => setMomentsDrawerOpen(true)}
                        momentCount={momentClips.length}
                      />
                    </>
                  ) : (
                    <>
                      <iframe
                        key={sankaStreamUrl}
                        title={`${item.title} Episode ${currentEpisode.number} (${activeServerLabel})`}
                        src={sankaStreamUrl}
                        allow="autoplay; encrypted-media; picture-in-picture"
                        referrerPolicy="strict-origin-when-cross-origin"
                        className="w-full h-full border-0"
                      />
                      <button
                        type="button"
                        data-testid="iframe-stage-fullscreen-btn"
                        onClick={handleToggleFullscreen}
                        aria-label={isStageFullscreen ? 'Exit fullscreen' : 'Enter fullscreen with subtitles'}
                        title={isStageFullscreen ? 'Exit Fullscreen' : 'Fullscreen (keeps CC subtitles visible)'}
                        className="absolute top-3 right-3 z-30 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black/75 hover:bg-[#7c3aed] text-white text-xs font-bold border border-[#a855f7]/50 backdrop-blur-sm shadow-lg transition-colors"
                      >
                        {isStageFullscreen ? (
                          <>
                            <Minimize className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Exit Fullscreen</span>
                          </>
                        ) : (
                          <>
                            <Maximize className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Fullscreen (CC)</span>
                          </>
                        )}
                      </button>
                    </>
                  )}
                  {isBuffering && streamKind === 'video' && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/32 z-20">
                      <div className="pointer-events-auto flex flex-col items-center gap-2.5 px-5 py-3.5 rounded-2xl bg-[#0e0b16]/92 border border-white/15 shadow-2xl">
                        <span
                          aria-hidden="true"
                          className="w-7 h-7 rounded-full border-[2.5px] border-white/20 border-t-[var(--soraka-accent-2)] animate-spin"
                        />
                        <span className="text-[11px] font-semibold text-white/95">
                          {uiLanguage === 'bn' ? 'স্ট্রীম বাফার হচ্ছে...' : 'Buffering stream...'}
                        </span>
                        <button
                          type="button"
                          data-testid="switch-faster-mirror-btn"
                          onClick={() => {
                            stallSinceMsRef.current = 0;
                            setIsBuffering(false);
                            void handleVideoPlaybackFailureRef.current();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#a855f7]/25 hover:bg-[#a855f7]/45 border border-[#d946ef]/45 text-[10px] font-bold text-[#f0abfc] transition-colors"
                        >
                          {uiLanguage === 'bn' ? 'দ্রুত মিরর পরিবর্তন করুন' : 'Switch Faster Mirror'}
                        </button>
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
                    allow="autoplay; encrypted-media; picture-in-picture"
                    referrerPolicy="strict-origin-when-cross-origin"
                    className="w-full h-full border-0"
                  />
                  <button
                    type="button"
                    data-testid="iframe-stage-fullscreen-btn"
                    onClick={handleToggleFullscreen}
                    aria-label={isStageFullscreen ? 'Exit fullscreen' : 'Enter fullscreen with subtitles'}
                    title={isStageFullscreen ? 'Exit Fullscreen' : 'Fullscreen (keeps CC subtitles visible)'}
                    className="absolute top-3 right-3 z-30 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black/75 hover:bg-[#7c3aed] text-white text-xs font-bold border border-[#a855f7]/50 backdrop-blur-sm shadow-lg transition-colors"
                  >
                    {isStageFullscreen ? (
                      <>
                        <Minimize className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Exit Fullscreen</span>
                      </>
                    ) : (
                      <>
                        <Maximize className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Fullscreen (CC)</span>
                      </>
                    )}
                  </button>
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

              {/* Verified AniSkip Intro / Recap / Outro Button (never shown without verified timestamps or on errored/unloaded streams) */}
              {activeSkipSegment &&
                !loadingStream &&
                !resolvingSeries &&
                !streamError &&
                upNextCountdown === null &&
                ((Boolean(sankaStreamUrl) &&
                  (isDirectVideoStream ? videoDuration > 60 && currentTime > 0 : isPlaying)) ||
                  (!sankaStreamUrl && Boolean(fallbackYoutubeId) && isPlaying)) && (
                <button
                  type="button"
                  data-testid="skip-segment-btn"
                  onClick={handleSkipSegment}
                  className={
                    activeSkipSegment.type === 'ed' && hasNextEpisode && nextEpisodeObj
                      ? 'soraka-btn-primary absolute top-3 right-3 sm:top-auto sm:bottom-20 sm:right-4 z-30 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl text-white text-[11px] sm:text-xs font-bold flex items-center gap-1.5 shadow-[0_6px_24px_rgba(217,70,239,0.5)]'
                      : 'absolute top-3 right-3 sm:top-auto sm:bottom-20 sm:right-4 z-30 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl bg-[#0e0b16]/90 hover:bg-[#7c3aed] text-white text-[11px] sm:text-xs font-bold border border-[#a855f7]/60 shadow-[0_6px_24px_rgba(124,58,237,0.45)] flex items-center gap-1.5 transition-colors'
                  }
                >
                  {activeSkipSegment.type === 'ed' && hasNextEpisode && nextEpisodeObj ? (
                    <>
                      <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Skip Outro · Next Ep {nextEpisodeObj.number}</span>
                    </>
                  ) : (
                    <>
                      <FastForward className="w-3.5 h-3.5 text-[#f0abfc]" aria-hidden="true" />
                      <span>{activeSkipSegment.label}</span>
                    </>
                  )}
                </button>
              )}

              {/* Sleek Zero-Blur Hardsub Cover Shade Bar (Masks burned-in foreign subtitles cleanly) */}
              {hardsubMaskEnabled && (
                <div
                  data-testid="hardsub-mask-bar"
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-x-0 bottom-0 z-20 transition-opacity duration-200 ${
                    isStageFullscreen ? 'h-[20%] min-h-[72px] max-h-[160px]' : 'h-[17%] min-h-[54px] max-h-[115px]'
                  } bg-gradient-to-t from-black via-black/95 to-transparent`}
                />
              )}

              {/* Synced Online Subtitle Overlay (Stays 100% visible in Fullscreen!) */}
              {subtitlesEnabled && activeVisibleSubCues.length > 0 && (
                <div
                  data-testid="subtitle-overlay"
                  aria-live="polite"
                  className={`pointer-events-none absolute inset-x-0 z-30 flex flex-col items-center gap-1 px-4 sm:px-10 text-center transition-[bottom] duration-200 ${
                    subPrefs.verticalPosition === 'raised' ||
                    isLikelyHardsubSource(`${activeProvider} ${activeServerLabel}`)
                      ? isStageFullscreen
                        ? customHudVisible
                          ? 'bottom-28 sm:bottom-36'
                          : 'bottom-16 sm:bottom-24'
                        : customHudVisible
                          ? 'bottom-24 sm:bottom-28'
                          : 'bottom-14 sm:bottom-20'
                      : isDirectVideoStream
                        ? customHudVisible
                          ? isStageFullscreen
                            ? 'bottom-24 sm:bottom-28'
                            : 'bottom-20 sm:bottom-24'
                          : isStageFullscreen
                            ? 'bottom-8 sm:bottom-12'
                            : 'bottom-5 sm:bottom-7'
                        : 'bottom-4 sm:bottom-8'
                  }`}
                >
                  {activeVisibleSubCues.map((cue, idx) => (
                    <div
                      key={`${cue.start}-${idx}`}
                      className={`max-w-[92%] sm:max-w-[82%] rounded-lg px-3.5 py-1.5 font-semibold leading-snug whitespace-pre-line break-words ${
                        subPrefs.fontSize === 'sm'
                          ? isStageFullscreen
                            ? 'text-sm sm:text-lg'
                            : 'text-xs sm:text-sm'
                          : subPrefs.fontSize === 'lg'
                            ? isStageFullscreen
                              ? 'text-xl sm:text-3xl'
                              : 'text-base sm:text-xl'
                            : subPrefs.fontSize === 'xl'
                              ? isStageFullscreen
                                ? 'text-2xl sm:text-4xl'
                                : 'text-lg sm:text-2xl'
                              : isStageFullscreen
                                ? 'text-lg sm:text-2xl'
                                : 'text-sm sm:text-base'
                      } ${
                        subPrefs.textColor === 'yellow'
                          ? 'text-amber-300'
                          : subPrefs.textColor === 'cyan'
                            ? 'text-cyan-200'
                            : 'text-white'
                      } ${
                        subPrefs.bgOpacity === 'none'
                          ? 'bg-transparent [text-shadow:0_2px_6px_rgba(0,0,0,0.98),0_0_3px_#000,0_0_8px_#000]'
                          : subPrefs.bgOpacity === 'solid'
                            ? 'bg-black/95 shadow-lg'
                            : 'bg-black/88 shadow-md'
                      }`}
                    >
                      {cue.text}
                    </div>
                  ))}
                </div>
              )}

              {/* Near-End Floating Up Next Card (final 10 seconds of episode) */}
              {upNextCountdown === null &&
                hasNextEpisode &&
                nextEpisodeObj &&
                streamKind === 'video' &&
                videoDuration > 45 &&
                videoDuration - currentTime > 0.5 &&
                videoDuration - currentTime <= 10 &&
                nearEndDismissedForEp !== currentEpisode.number && (
                  <div className="absolute bottom-20 right-4 sm:right-6 z-30 w-64 sm:w-72 rounded-2xl bg-[#0e0b16]/95 border border-[#d946ef]/50 p-3.5 shadow-[0_14px_40px_rgba(0,0,0,0.8)] space-y-2.5 animate-fade-in">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#d946ef]">
                        Up Next · {Math.ceil(videoDuration - currentTime)}s
                      </span>
                      <button
                        type="button"
                        onClick={() => setNearEndDismissedForEp(currentEpisode.number)}
                        aria-label="Dismiss Up Next prompt"
                        className="text-[#9BA1AE] hover:text-white p-0.5 rounded"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <p className="text-xs sm:text-sm font-bold text-white line-clamp-1">
                      Episode {nextEpisodeObj.number}: {nextEpisodeObj.title}
                    </p>
                    <button
                      type="button"
                      onClick={() => handleSelectEpisode(nextEpisodeObj.number)}
                      className="soraka-btn-primary w-full py-2 text-xs font-bold rounded-xl text-white"
                    >
                      Play Next Episode
                    </button>
                  </div>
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

              {/* Subtitle & Audio Track Drawers mounted inside Fullscreen stage when Fullscreen is active */}
              {isStageFullscreen && (
                <>
                  <SubtitleDrawer
                    containerMode="absolute"
                    isOpen={subDrawerOpen}
                    onClose={() => setSubDrawerOpen(false)}
                    defaultTitle={parsedSubQuery.baseTitle}
                    defaultSeason={parsedSubQuery.season}
                    defaultEpisode={parsedSubQuery.episode}
                    mediaType={item.mediaType}
                    subtitlesEnabled={subtitlesEnabled}
                    onToggleEnabled={(enabled) => {
                      setSubtitlesEnabled(enabled);
                      handleUpdateSubPrefs({
                        preferredLang: enabled
                          ? activeSubTrack?.languageCode || (uiLanguage === 'bn' ? 'bn' : 'en')
                          : 'off',
                      });
                      if (enabled && activeSubCues.length === 0 && subTracks.length > 0) {
                        const best = getOrderedSubtitleCandidates(
                          subTracks,
                          '',
                          uiLanguage === 'bn' ? 'bn' : 'en'
                        )[0];
                        if (best) void handleSelectSubtitleTrack(best);
                      }
                      flashControlFeedback(enabled ? 'Subtitles Enabled (CC)' : 'Subtitles Hidden (CC OFF)');
                    }}
                    tracks={subTracks}
                    availableLanguages={subLanguages}
                    resolvedTitle={subResolvedTitle}
                    searching={subSearching}
                    searchError={subSearchError}
                    activeTrack={activeSubTrack}
                    activeCues={activeSubCues}
                    loadingTrackId={loadingSubTrackId}
                    translatingLang={translatingSubLang}
                    offsetSeconds={subOffsetSec}
                    onOffsetChange={handleSubOffsetChange}
                    speedFactor={subSpeedFactor}
                    onSpeedFactorChange={handleSubSpeedFactorChange}
                    syncDiagnostic={subtitleSyncDiagnostic}
                    onTryNextTrack={subTracks.length > 1 ? handleTryNextSubtitleTrack : undefined}
                    isIframeMode={!isDirectVideoStream}
                    iframeClockSec={subClockSec}
                    iframeClockRunning={iframeSubRunning}
                    onToggleIframeClock={() => setIframeSubRunning((v) => !v)}
                    onResetIframeClock={(sec) => setSubClockSec(typeof sec === 'number' ? Math.max(0, sec) : 0)}
                    prefs={subPrefs}
                    onUpdatePrefs={handleUpdateSubPrefs}
                    onSearch={(q, s, e) => void runOnlineSubtitleSearch(q, s, e)}
                    onSelectTrack={(track) => void handleSelectSubtitleTrack(track)}
                    onTranslateActive={(lang) => void handleTranslateActiveSubtitle(lang)}
                    onRestoreOriginal={handleRestoreOriginalSubtitle}
                    hasOriginalTrack={Boolean(originalSubTrackRef.current && originalSubCuesRef.current.length > 0)}
                    onUploadLocalFile={handleUploadLocalSubtitle}
                  />
                  <AudioTrackDrawer
                    containerMode="absolute"
                    isOpen={audioDrawerOpen}
                    onClose={() => setAudioDrawerOpen(false)}
                    title={item.title}
                    episodeLabel={`Ep. ${currentEpisode.number}`}
                    tracks={availableAudioTracks}
                    activeTrack={activeAudioTrack}
                    preparingTrackId={preparingAudioTrackId}
                    audioError={audioTrackError}
                    dubCueCount={audioDubCues.length}
                    isDubSpeaking={isDubSpeaking}
                    subtitlesEnabled={subtitlesEnabled}
                    activeSubtitleLabel={activeSubTrack?.languageNative || null}
                    onOpenSubtitles={() => setSubDrawerOpen(true)}
                    mixerPrefs={audioMixerPrefs}
                    onUpdateMixerPrefs={handleUpdateAudioMixerPrefs}
                    onSelectTrack={(track) => void handleSelectAudioTrack(track)}
                  />
                  <MomentClipsDrawer
                    containerMode="absolute"
                    isOpen={momentsDrawerOpen}
                    onClose={() => setMomentsDrawerOpen(false)}
                    mediaTitle={item.title}
                    currentEpisodeNumber={currentEpisode.number}
                    currentTime={currentTime}
                    clips={momentClips}
                    onSaveMoment={handleSaveMomentClip}
                    onJumpToMoment={handleJumpToMomentClip}
                    onDeleteMoment={handleDeleteMomentClip}
                  />
                </>
              )}
            </div>

            {/* Compact Audio + Subtitle Sync Bar (shown on iframe embeds whenever CC Subtitles or Multi-Language Audio is active) */}
            {!isDirectVideoStream &&
              ((activeSubTrack && activeSubCues.length > 0 && subtitlesEnabled) ||
                (activeAudioTrack.source === 'live-dub' && audioDubCues.length > 0)) && (
              <div
                data-testid="iframe-subtitle-sync-bar"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#120d21] border border-[#a855f7]/35 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setIframeSubRunning((v) => !v)}
                    aria-label={iframeSubRunning ? 'Pause sync timer' : 'Play sync timer'}
                    className="p-1.5 rounded-lg bg-[#a855f7] hover:bg-[#9333ea] text-white shrink-0"
                  >
                    {iframeSubRunning ? (
                      <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>
                  <span className="font-mono-nums font-bold text-[#f0abfc] shrink-0">
                    {formatDuration(subClockSec)}
                  </span>
                  <span className="text-[11px] text-[#CBD0DA] truncate">
                    {activeAudioTrack.source === 'live-dub' && audioDubCues.length > 0 && activeSubTrack && subtitlesEnabled
                      ? `Audio (${activeAudioTrack.nativeLabel}) + CC (${activeSubTrack.languageNative})`
                      : activeAudioTrack.source === 'live-dub' && audioDubCues.length > 0
                        ? `Audio Sync · ${activeAudioTrack.nativeLabel}`
                        : `CC Sync · ${activeSubTrack?.languageNative || ''}`}
                    {subOffsetSec !== 0 ? ` (${subOffsetSec > 0 ? '+' : ''}${subOffsetSec.toFixed(1)}s)` : ''}
                  </span>
                </div>

                <div className="flex items-center gap-1 flex-wrap">
                  {[-5, -1, 1, 5].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() => setSubClockSec((t) => Math.max(0, t + delta))}
                      className="px-2 py-1 rounded-md bg-[#1d1533] hover:bg-[#2a1f47] text-[11px] font-mono-nums font-semibold text-white border border-white/10"
                    >
                      {delta > 0 ? `+${delta}s` : `${delta}s`}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setSubClockSec(0)}
                    title="Reset timer to 00:00"
                    aria-label="Reset sync timer"
                    className="p-1.5 rounded-md bg-[#1d1533] hover:bg-[#2a1f47] text-[#CBD0DA] border border-white/10"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  </button>
                  {activeAudioTrack.source === 'live-dub' && (
                    <button
                      type="button"
                      onClick={() => setAudioDrawerOpen(true)}
                      className="px-2.5 py-1 rounded-md bg-[#a855f7]/25 hover:bg-[#a855f7]/40 text-[11px] font-bold text-[#f0abfc] border border-[#a855f7]/40"
                    >
                      Audio
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSubDrawerOpen(true)}
                    className="px-2.5 py-1 rounded-md bg-[#a855f7]/25 hover:bg-[#a855f7]/40 text-[11px] font-bold text-[#f0abfc] border border-[#a855f7]/40"
                  >
                    CC Settings
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleFullscreen}
                    aria-label={isStageFullscreen ? 'Exit fullscreen' : 'Fullscreen with subtitles'}
                    className="px-2.5 py-1 rounded-md bg-[#7c3aed] hover:bg-[#6d28d9] text-[11px] font-bold text-white flex items-center gap-1"
                  >
                    {isStageFullscreen ? (
                      <Minimize className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <Maximize className="w-3 h-3" aria-hidden="true" />
                    )}
                    <span>{isStageFullscreen ? 'Exit' : 'Fullscreen'}</span>
                  </button>
                </div>
              </div>
            )}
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

      {/* Online Subtitles (CC) & Multi-Language Audio Track Drawers (Portaled when not in stage fullscreen) */}
      {!isStageFullscreen && (
        <>
          <SubtitleDrawer
            isOpen={subDrawerOpen}
            onClose={() => setSubDrawerOpen(false)}
            defaultTitle={parsedSubQuery.baseTitle}
            defaultSeason={parsedSubQuery.season}
            defaultEpisode={parsedSubQuery.episode}
            mediaType={item.mediaType}
            subtitlesEnabled={subtitlesEnabled}
            onToggleEnabled={(enabled) => {
              setSubtitlesEnabled(enabled);
              handleUpdateSubPrefs({
                preferredLang: enabled
                  ? activeSubTrack?.languageCode || (uiLanguage === 'bn' ? 'bn' : 'en')
                  : 'off',
              });
              if (enabled && activeSubCues.length === 0 && subTracks.length > 0) {
                const best = getOrderedSubtitleCandidates(
                  subTracks,
                  '',
                  uiLanguage === 'bn' ? 'bn' : 'en'
                )[0];
                if (best) void handleSelectSubtitleTrack(best);
              }
              flashControlFeedback(enabled ? 'Subtitles Enabled (CC)' : 'Subtitles Hidden (CC OFF)');
            }}
            tracks={subTracks}
            availableLanguages={subLanguages}
            resolvedTitle={subResolvedTitle}
            searching={subSearching}
            searchError={subSearchError}
            activeTrack={activeSubTrack}
            activeCues={activeSubCues}
            loadingTrackId={loadingSubTrackId}
            translatingLang={translatingSubLang}
            offsetSeconds={subOffsetSec}
            onOffsetChange={handleSubOffsetChange}
            speedFactor={subSpeedFactor}
            onSpeedFactorChange={handleSubSpeedFactorChange}
            syncDiagnostic={subtitleSyncDiagnostic}
            onTryNextTrack={subTracks.length > 1 ? handleTryNextSubtitleTrack : undefined}
            isIframeMode={!isDirectVideoStream}
            iframeClockSec={subClockSec}
            iframeClockRunning={iframeSubRunning}
            onToggleIframeClock={() => setIframeSubRunning((v) => !v)}
            onResetIframeClock={(sec) => setSubClockSec(typeof sec === 'number' ? Math.max(0, sec) : 0)}
            prefs={subPrefs}
            onUpdatePrefs={handleUpdateSubPrefs}
            onSearch={(q, s, e) => void runOnlineSubtitleSearch(q, s, e)}
            onSelectTrack={(track) => void handleSelectSubtitleTrack(track)}
            onTranslateActive={(lang) => void handleTranslateActiveSubtitle(lang)}
            onRestoreOriginal={handleRestoreOriginalSubtitle}
            hasOriginalTrack={Boolean(originalSubTrackRef.current && originalSubCuesRef.current.length > 0)}
            onUploadLocalFile={handleUploadLocalSubtitle}
          />
          <AudioTrackDrawer
            isOpen={audioDrawerOpen}
            onClose={() => setAudioDrawerOpen(false)}
            title={item.title}
            episodeLabel={`Ep. ${currentEpisode.number}`}
            tracks={availableAudioTracks}
            activeTrack={activeAudioTrack}
            preparingTrackId={preparingAudioTrackId}
            audioError={audioTrackError}
            dubCueCount={audioDubCues.length}
            isDubSpeaking={isDubSpeaking}
            subtitlesEnabled={subtitlesEnabled}
            activeSubtitleLabel={activeSubTrack?.languageNative || null}
            onOpenSubtitles={() => setSubDrawerOpen(true)}
            mixerPrefs={audioMixerPrefs}
            onUpdateMixerPrefs={handleUpdateAudioMixerPrefs}
            onSelectTrack={(track) => void handleSelectAudioTrack(track)}
          />
          <MomentClipsDrawer
            isOpen={momentsDrawerOpen}
            onClose={() => setMomentsDrawerOpen(false)}
            mediaTitle={item.title}
            currentEpisodeNumber={currentEpisode.number}
            currentTime={currentTime}
            clips={momentClips}
            onSaveMoment={handleSaveMomentClip}
            onJumpToMoment={handleJumpToMomentClip}
            onDeleteMoment={handleDeleteMomentClip}
          />
        </>
      )}
    </div>
  );
}
