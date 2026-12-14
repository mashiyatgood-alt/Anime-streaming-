import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  ArrowLeft,
  BookOpen,
  Cast,
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  Disc3,
  Download,
  ExternalLink,
  Film,
  FolderPlus,
  HardDriveDownload,
  Heart,
  Lock,
  MessageSquare,
  Music,
  Play,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  Star,
  ThumbsUp,
  Users,
  X,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { isChapterAllowed, isEpisodeAllowed, isOfflineAllowed } from '../data/subscriptions';
import { isChapterSavedOffline } from '../utils/offlineChapters';
import type { MediaItem, WatchlistStatus } from '../types/media';
import {
  buildFullEpisodeSequence,
  buildYoutubeEmbedUrl,
  getAnimeSagaGroups,
  resolveMediaEpisodes,
} from '../utils/episodeHelpers';
import { formatProgressLabel, isReadableMediaType } from '../utils/progress';
import { BLUEPRINT_LIMITS, validateReviewInput } from '../utils/validation';
import { MediaCard } from './MediaCard';
import { MediaPoster } from './MediaPoster';
import { SmartDropdown } from './SmartDropdown';

interface MediaDetailViewProps {
  item: MediaItem;
  similarItems: MediaItem[];
  onBack: () => void;
  onWatch: (item: MediaItem, episodeNumber?: number) => void;
  onStartWatchParty?: (item: MediaItem, episodeNumber?: number) => void;
  onRead: (item: MediaItem, chapterNumber?: number) => void;
  onSelectMedia: (item: MediaItem) => void;
}

function ReviewerAvatar({ name, photo }: { name: string; photo?: string }) {
  const [broken, setBroken] = useState(!photo);
  useEffect(() => {
    setBroken(!photo);
  }, [photo]);

  const initial = (name || 'S').trim().charAt(0).toUpperCase();

  if (broken || !photo) {
    return (
      <div
        aria-hidden="true"
        className="w-8 h-8 rounded-full bg-gradient-to-br from-[#d946ef]/30 to-[#7c3aed]/40 border border-[#a855f7]/50 text-[#f0abfc] flex items-center justify-center text-xs font-bold shrink-0"
      >
        {initial}
      </div>
    );
  }

  return (
    <img
      src={photo}
      alt=""
      onError={() => setBroken(true)}
      className="w-8 h-8 rounded-full object-cover border border-[#a855f7] shrink-0"
    />
  );
}

export function MediaDetailView({
  item: baseItem,
  similarItems,
  onBack,
  onWatch,
  onStartWatchParty,
  onRead,
  onSelectMedia,
}: MediaDetailViewProps) {
  const {
    user,
    library,
    progress,
    reviews,
    collections,
    subscription,
    openPricingModal,
    openCastModal,
    registerMediaItems,
    setWatchlistStatus,
    toggleFavorite,
    toggleLike,
    submitReview,
    createCollection,
    toggleInCollection,
    saveOfflineChapter,
    offlineChapters,
  } = usePlatform();

  const [fetchedDetail, setFetchedDetail] = useState<MediaItem | null>(null);
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);
  const [linkedManga, setLinkedManga] = useState<MediaItem | null>(null);
  const [loadingLinkedManga, setLoadingLinkedManga] = useState(false);
  const [musicThemes, setMusicThemes] = useState<{ openings: string[]; endings: string[] } | null>(
    () => baseItem.featuredMusic || null
  );
  const [loadingMusic, setLoadingMusic] = useState(false);

  const [trailerCandidates, setTrailerCandidates] = useState<string[]>(() =>
    baseItem.trailerYoutubeId ? [baseItem.trailerYoutubeId] : []
  );
  const [activeTrailerIdx, setActiveTrailerIdx] = useState(0);
  const [loadingTrailer, setLoadingTrailer] = useState(false);

  useEffect(() => {
    setFetchedDetail(null);
    setLinkedManga(null);
    setMusicThemes(baseItem.featuredMusic || null);
    setTrailerCandidates(baseItem.trailerYoutubeId ? [baseItem.trailerYoutubeId] : []);
    setActiveTrailerIdx(0);
    let active = true;

    if (isReadableMediaType(baseItem.mediaType)) {
      if (baseItem.chapters && baseItem.chapters.length > 0) {
        setLoadingEpisodes(false);
        return;
      }
      setLoadingEpisodes(true);
      fetch(
        `/api/manga/${encodeURIComponent(baseItem.id)}/chapters?title=${encodeURIComponent(baseItem.title)}${baseItem.isAdult ? '&includeAdult=1' : ''}`
      )
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!active || !Array.isArray(data?.chapters) || data.chapters.length === 0) return;
          const merged: MediaItem = {
            ...baseItem,
            chapters: data.chapters,
            chapterCount: Math.max(baseItem.chapterCount || 0, data.chapters.length),
          };
          setFetchedDetail(merged);
          if (!baseItem.isAdult) {
            registerMediaItems([merged]);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoadingEpisodes(false);
        });
      return () => {
        active = false;
      };
    }

    setLoadingEpisodes(true);
    const detailUrl = baseItem.sankaAnimeId
      ? `/api/sanka/anime/${encodeURIComponent(baseItem.sankaAnimeId)}?provider=${encodeURIComponent(
          baseItem.sankaProvider || ''
        )}&id=${encodeURIComponent(baseItem.id)}`
      : `/api/resolve-anime?${new URLSearchParams({
          title: baseItem.title,
          nativeTitle: baseItem.nativeTitle || '',
          aliases: (baseItem.aliases || []).join('|'),
          mediaType: baseItem.mediaType,
        }).toString()}`;

    fetch(detailUrl)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.item) return;
        const resolved = data.item as MediaItem;
        const keepBasePoster =
          baseItem.coverUrl &&
          !baseItem.coverUrl.includes('otakudesu.blog') &&
          !baseItem.coverUrl.includes('/api/artwork/');
        const preferredSynopsis =
          baseItem.synopsis && baseItem.synopsis.length > 60
            ? baseItem.synopsis
            : resolved.synopsis || baseItem.synopsis;
        const mergedTrailer = baseItem.trailerYoutubeId || resolved.trailerYoutubeId || '';
        const merged: MediaItem = {
          ...baseItem,
          episodes:
            resolved.episodes && resolved.episodes.length > 0
              ? resolved.episodes.map((ep) => ({
                  ...ep,
                  stillUrl:
                    ep.stillUrl &&
                    !ep.stillUrl.includes('otakudesu.blog') &&
                    !ep.stillUrl.includes('/api/artwork/')
                      ? ep.stillUrl
                      : keepBasePoster
                        ? baseItem.bannerUrl || baseItem.coverUrl
                        : resolved.bannerUrl || resolved.coverUrl || ep.stillUrl,
                  synopsis: preferredSynopsis || ep.synopsis,
                }))
              : baseItem.episodes,
          episodeCount:
            resolved.episodes && resolved.episodes.length > 0
              ? resolved.episodes.length
              : resolved.episodeCount || baseItem.episodeCount,
          sankaAnimeId: resolved.sankaAnimeId || baseItem.sankaAnimeId,
          sankaProvider: resolved.sankaProvider || baseItem.sankaProvider,
          trailerYoutubeId: mergedTrailer || undefined,
          coverUrl: keepBasePoster ? baseItem.coverUrl : resolved.coverUrl || baseItem.coverUrl,
          bannerUrl: keepBasePoster
            ? baseItem.bannerUrl || baseItem.coverUrl
            : resolved.bannerUrl || resolved.coverUrl || baseItem.bannerUrl,
          genres:
            baseItem.genres && baseItem.genres.length > 1
              ? baseItem.genres
              : resolved.genres || baseItem.genres,
          synopsis:
            baseItem.synopsis && baseItem.synopsis.length > 60
              ? baseItem.synopsis
              : resolved.synopsis || baseItem.synopsis,
          releaseDay: baseItem.releaseDay || resolved.releaseDay,
          latestReleaseDate: baseItem.latestReleaseDate || resolved.latestReleaseDate,
        };
        setFetchedDetail(merged);
        registerMediaItems([merged]);
        if (mergedTrailer) {
          setTrailerCandidates((prev) =>
            prev.includes(mergedTrailer) ? prev : [mergedTrailer, ...prev]
          );
        }
      })
      .catch(() => {
        // Keep baseItem metadata if provider fetch fails
      })
      .finally(() => {
        if (active) setLoadingEpisodes(false);
      });

    // Crunchyroll-style Linked Manga / Manhwa / Manhua Lookup
    setLoadingLinkedManga(true);
    const mangaParams = new URLSearchParams({
      title: baseItem.title,
      nativeTitle: baseItem.nativeTitle || '',
    });
    fetch(`/api/anime/linked-manga?${mangaParams.toString()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.manga) return;
        const m = data.manga as MediaItem;
        setLinkedManga(m);
        registerMediaItems([m]);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingLinkedManga(false);
      });

    // Featured Music (OP / ED themes) lookup
    if (!baseItem.featuredMusic) {
      setLoadingMusic(true);
      const musicParams = new URLSearchParams({
        title: baseItem.title,
        malId: baseItem.malId ? String(baseItem.malId) : '',
      });
      fetch(`/api/anime/music?${musicParams.toString()}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!active || !data) return;
          const openings = Array.isArray(data.openings) ? data.openings : [];
          const endings = Array.isArray(data.endings) ? data.endings : [];
          if (openings.length > 0 || endings.length > 0) {
            setMusicThemes({ openings, endings });
          }
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoadingMusic(false);
        });
    }

    return () => {
      active = false;
    };
  }, [baseItem, registerMediaItems]);

  const item = fetchedDetail || baseItem;
  const readable = isReadableMediaType(item.mediaType);
  const libEntry = library[item.id];
  const progEntry = progress[item.id];

  const [downloadingChapterNum, setDownloadingChapterNum] = useState<number | null>(null);
  const [batchDownloading, setBatchDownloading] = useState(false);
  const [offlineToast, setOfflineToast] = useState<string | null>(null);

  const handleDownloadChapter = async (ch: {
    id: string;
    number: number;
    title: string;
    externalChapterId?: string;
  }) => {
    if (!isOfflineAllowed(subscription.tier, user?.email)) {
      openPricingModal(
        'Offline Manga & Manhwa downloads require Otaku Legend (৳399/mo).',
        'ultimate'
      );
      return;
    }
    if (downloadingChapterNum !== null) return;
    setDownloadingChapterNum(ch.number);
    try {
      const params = new URLSearchParams({
        mediaId: item.id,
        title: item.title,
        chapter: String(ch.number),
        externalChapterId: ch.externalChapterId || '',
      });
      const res = await fetch(
        `/api/manga/chapter/${encodeURIComponent(ch.id)}/pages?${params.toString()}`
      );
      if (!res.ok) throw new Error('Failed to load chapter pages');
      const data = await res.json();
      const realPages: string[] = Array.isArray(data?.pages)
        ? data.pages.filter(
            (p: unknown): p is string =>
              typeof p === 'string' && !/\/api\/panel\/.*\.svg/i.test(p)
          )
        : [];
      if (realPages.length === 0) {
        throw new Error('No pages available for this chapter');
      }
      await saveOfflineChapter({
        item,
        chapterNumber: ch.number,
        chapterTitle: ch.title,
        pages: realPages,
      });
      setOfflineToast(`Saved Ch. ${ch.number} for offline reading`);
      window.setTimeout(() => setOfflineToast(null), 3000);
    } catch (err: any) {
      setOfflineToast(`Could not cache Ch. ${ch.number}: ${err?.message || 'Error'}`);
      window.setTimeout(() => setOfflineToast(null), 3500);
    } finally {
      setDownloadingChapterNum(null);
    }
  };

  const handleBatchDownloadVisible = async (
    targets: Array<{ id: string; number: number; title: string; externalChapterId?: string }>
  ) => {
    if (!isOfflineAllowed(subscription.tier, user?.email)) {
      openPricingModal(
        'Offline Manga & Manhwa downloads require Otaku Legend (৳399/mo).',
        'ultimate'
      );
      return;
    }
    if (batchDownloading || targets.length === 0) return;
    setBatchDownloading(true);
    let successCount = 0;
    try {
      for (const ch of targets.slice(0, 10)) {
        if (isChapterSavedOffline(item.id, ch.number)) {
          successCount++;
          continue;
        }
        setDownloadingChapterNum(ch.number);
        try {
          const params = new URLSearchParams({
            mediaId: item.id,
            title: item.title,
            chapter: String(ch.number),
            externalChapterId: ch.externalChapterId || '',
          });
          const res = await fetch(
            `/api/manga/chapter/${encodeURIComponent(ch.id)}/pages?${params.toString()}`
          );
          if (res.ok) {
            const data = await res.json();
            const realPages: string[] = Array.isArray(data?.pages)
              ? data.pages.filter(
                  (p: unknown): p is string =>
                    typeof p === 'string' && !/\/api\/panel\/.*\.svg/i.test(p)
                )
              : [];
            if (realPages.length > 0) {
              await saveOfflineChapter({
                item,
                chapterNumber: ch.number,
                chapterTitle: ch.title,
                pages: realPages,
              });
              successCount++;
            }
          }
        } catch {
          // ignore single chapter error and continue batch
        }
      }
      setOfflineToast(`Cached ${successCount} chapters offline on your device!`);
      window.setTimeout(() => setOfflineToast(null), 3500);
    } finally {
      setDownloadingChapterNum(null);
      setBatchDownloading(false);
    }
  };

  // Fetch verified globally embeddable YouTube trailer candidates when needed
  useEffect(() => {
    if (readable) return;
    let active = true;
    const params = new URLSearchParams({
      title: item.title,
      ep: '1',
      trailerId: item.trailerYoutubeId || '',
    });
    setLoadingTrailer(true);
    fetch(`/api/anime-trailer?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const list = [
          typeof data.youtubeVideoId === 'string' ? data.youtubeVideoId : '',
          ...(Array.isArray(data.alternateVideoIds) ? data.alternateVideoIds : []),
          item.trailerYoutubeId || '',
        ].filter((id): id is string => Boolean(id && id.length >= 6));
        const unique = Array.from(new Set(list));
        if (unique.length > 0) {
          setTrailerCandidates(unique);
          setActiveTrailerIdx(0);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingTrailer(false);
      });

    return () => {
      active = false;
    };
  }, [item.id, item.title, item.trailerYoutubeId, readable]);

  const activeTrailerId =
    trailerCandidates[activeTrailerIdx] ||
    trailerCandidates[0] ||
    item.trailerYoutubeId ||
    '';

  const itemReviews = useMemo(
    () => reviews.filter((r) => r.mediaId === item.id),
    [reviews, item.id]
  );

  const avgScore = useMemo(() => {
    if (itemReviews.length === 0) return item.rating;
    const sum = itemReviews.reduce((acc, r) => acc + r.rating, item.rating);
    return Number((sum / (itemReviews.length + 1)).toFixed(1));
  }, [item.rating, itemReviews]);

  const [activeTab, setActiveTab] = useState<'content' | 'music' | 'similar' | 'reviews'>('content');
  const [ratingInput, setRatingInput] = useState(9);
  const [commentInput, setCommentInput] = useState('');
  const [spoilerInput, setSpoilerInput] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [selectedSagaId, setSelectedSagaId] = useState<string>('');
  const [selectedSeasonTab, setSelectedSeasonTab] = useState<number>(1);
  const [chapterPageTab, setChapterPageTab] = useState<number>(1);
  const [listFilterQuery, setListFilterQuery] = useState('');
  const [sortDesc, setSortDesc] = useState(false);
  const [showTrailer, setShowTrailer] = useState(false);
  const [showCollectionPicker, setShowCollectionPicker] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [shareCopied, setShareCopied] = useState(false);

  useEffect(() => {
    setActiveTab('content');
    setSelectedSagaId('');
    setSelectedSeasonTab(1);
    setChapterPageTab(1);
    setListFilterQuery('');
    setShowTrailer(false);
    setShowCollectionPicker(false);
  }, [baseItem.id]);

  const fullEpisodesSequence = useMemo(() => {
    if (readable) return [];
    const resolved = resolveMediaEpisodes(item);
    const minNum = resolved.reduce((m, e) => Math.min(m, e.number), resolved[0]?.number || 1);
    if (minNum > 1 || (item.episodeCount || 0) > resolved.length) {
      return buildFullEpisodeSequence(item, resolved, new Map(), item.episodeCount);
    }
    return resolved;
  }, [item, readable]);

  const sagaGroups = useMemo(() => {
    if (readable) return [];
    return getAnimeSagaGroups(item.title, fullEpisodesSequence);
  }, [fullEpisodesSequence, item.title, readable]);

  const activeSaga = useMemo(() => {
    if (sagaGroups.length === 0) return null;
    return sagaGroups.find((g) => g.id === selectedSagaId) || sagaGroups[0];
  }, [sagaGroups, selectedSagaId]);

  const episodesList = useMemo(() => {
    if (readable) return [];
    const q = listFilterQuery.trim().toLowerCase();
    // Search across full sequence when user types a filter query, otherwise show the active Saga
    const source = q ? fullEpisodesSequence : activeSaga ? activeSaga.episodes : fullEpisodesSequence;
    const filtered = q
      ? source.filter((ep) => ep.title.toLowerCase().includes(q) || String(ep.number).includes(q))
      : source;
    return sortDesc ? [...filtered].reverse() : filtered;
  }, [activeSaga, fullEpisodesSequence, listFilterQuery, readable, sortDesc]);

  const seasonCount = useMemo(() => {
    return Math.max(1, Math.ceil(episodesList.length / 24));
  }, [episodesList.length]);

  const visibleEpisodes = useMemo(() => {
    const startIdx = (selectedSeasonTab - 1) * 24;
    return episodesList.slice(startIdx, startIdx + 24);
  }, [episodesList, selectedSeasonTab]);

  const chaptersList = useMemo(() => {
    if (!readable) return [];
    const offlineForItem = offlineChapters.filter((c) => c.mediaId === item.id);
    const baseChapters =
      item.chapters && item.chapters.length > 0
        ? [...item.chapters]
        : Array.from({ length: Math.max(1, Math.min(24, item.chapterCount || 10)) }, (_, idx) => ({
            id: `${item.id}-ch-${idx + 1}`,
            number: idx + 1,
            title: `Chapter ${idx + 1}`,
            pageCount: 10,
            language: 'English · Bangla',
            releasedAt: '2026-06-01',
          }));
    const existingNumbers = new Set(baseChapters.map((c) => c.number));
    for (const rec of offlineForItem) {
      if (!existingNumbers.has(rec.chapterNumber)) {
        baseChapters.push({
          id: `${item.id}-ch-${rec.chapterNumber}`,
          number: rec.chapterNumber,
          title: rec.chapterTitle || `Chapter ${rec.chapterNumber}`,
          pageCount: rec.pages.length || 10,
          language: 'Offline',
          releasedAt: 'On Device',
        });
      }
    }
    baseChapters.sort((a, b) => a.number - b.number);
    const q = listFilterQuery.trim().toLowerCase();
    const filtered = q
      ? baseChapters.filter((c) => c.title.toLowerCase().includes(q) || String(c.number).includes(q))
      : baseChapters;
    return sortDesc ? [...filtered].reverse() : filtered;
  }, [item, listFilterQuery, offlineChapters, readable, sortDesc]);

  const chapterChunksCount = useMemo(
    () => Math.max(1, Math.ceil(chaptersList.length / 36)),
    [chaptersList.length]
  );

  const visibleChapters = useMemo(() => {
    const start = (chapterPageTab - 1) * 36;
    return chaptersList.slice(start, start + 36);
  }, [chapterPageTab, chaptersList]);

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}?media=${encodeURIComponent(item.id)}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${item.title} on Soraka.Tv`,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard copy
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      // Ignore clipboard restriction
    }
    setShareCopied(true);
    window.setTimeout(() => setShareCopied(false), 2200);
  };

  const handleTriggerCast = () => {
    const currentEp = episodesList.find(
      (e) => e.number === (progEntry?.episodeNumber || 1)
    );
    const currentCh = chaptersList.find(
      (c) => c.number === (progEntry?.chapterNumber || 1)
    );
    openCastModal({
      mediaId: item.id,
      title: item.title,
      mediaType: item.mediaType,
      coverUrl: item.coverUrl,
      bannerUrl: item.bannerUrl,
      episodeNumber: readable ? undefined : currentEp?.number || 1,
      episodeTitle: readable ? undefined : currentEp?.title,
      chapterNumber: readable ? currentCh?.number || 1 : undefined,
      chapterTitle: readable ? currentCh?.title : undefined,
      pageNumber: readable ? progEntry?.pageNumber || 1 : undefined,
      streamKind: activeTrailerId ? 'youtube' : undefined,
      youtubeVideoId: activeTrailerId || undefined,
      isPlaying: true,
    });
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateReviewInput(ratingInput, commentInput, spoilerInput);
    if (!check.valid || !check.sanitized) {
      setReviewError(check.error || 'Invalid review input.');
      return;
    }
    setReviewError(null);
    setSubmitting(true);
    try {
      await submitReview(
        item.id,
        check.sanitized.rating,
        check.sanitized.comment,
        check.sanitized.spoiler
      );
      setCommentInput('');
      setSpoilerInput(false);
    } catch (err: any) {
      setReviewError(err?.message || 'Unable to post review right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const isFreeLocked = readable
    ? !isChapterAllowed(subscription.tier, 1)
    : !isEpisodeAllowed(subscription.tier, 1);

  return (
    <div className="pb-28 md:pb-16 bg-[#050508] text-[#F4F5F7]">
      {/* Crunchyroll-inspired Obsidian-Purple Hero Banner */}
      <div className="relative h-80 sm:h-[420px] w-full overflow-hidden bg-[#0e0b16]">
        <MediaPoster
          src={item.bannerUrl || item.coverUrl}
          fallbackSrc={item.coverUrl}
          alt={`${item.title} backdrop`}
          title={item.title}
          origin={item.origin}
          mediaType={item.mediaType}
          className="w-full h-full object-cover opacity-55 scale-105"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#050508] via-[#050508]/75 to-black/35"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#050508]/90 via-transparent to-[#050508]/60"
        />

        {/* Top Translucent Utility Header (Back + Cast + Share) */}
        <div className="absolute top-4 sm:top-6 left-4 sm:left-8 right-4 sm:right-8 flex items-center justify-between gap-3 z-20">
          <button
            type="button"
            onClick={onBack}
            className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-black/70 hover:bg-[#191229] text-white border border-[#a855f7]/30 backdrop-blur-md flex items-center gap-2 min-h-[44px] transition-colors shadow-lg"
          >
            <ArrowLeft className="w-4 h-4 text-[#c084fc]" aria-hidden="true" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTriggerCast}
              aria-label="Cast to Smart TV or Phone"
              className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-black/70 hover:bg-[#191229] text-[#e9d5ff] border border-[#a855f7]/35 backdrop-blur-md flex items-center gap-1.5 min-h-[44px] min-w-[44px] transition-colors shadow-lg"
            >
              <Cast className="w-4 h-4 text-[#d946ef]" aria-hidden="true" />
              <span className="hidden sm:inline">Cast TV</span>
            </button>

            <button
              type="button"
              onClick={() => void handleShare()}
              aria-label="Share this title"
              className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-black/70 hover:bg-[#191229] text-[#e9d5ff] border border-white/15 backdrop-blur-md flex items-center gap-1.5 min-h-[44px] min-w-[44px] transition-colors shadow-lg"
            >
              {shareCopied ? (
                <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              ) : (
                <Share2 className="w-4 h-4 text-[#c084fc]" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">{shareCopied ? 'Copied' : 'Share'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Container */}
      <div className="max-w-7xl mx-auto px-4 sm:px-8 -mt-36 sm:-mt-44 relative z-10 space-y-10">
        <div className="grid grid-cols-1 md:grid-cols-[240px_1fr] lg:grid-cols-[270px_1fr] gap-6 sm:gap-8 items-start">
          {/* Poster Column */}
          <div className="w-44 sm:w-56 md:w-full mx-auto md:mx-0">
            <div className="aspect-[3/4] rounded-2xl overflow-hidden border-2 border-[#a855f7]/35 bg-[#120e1e] shadow-[0_20px_50px_rgba(0,0,0,0.8)]">
              <MediaPoster
                src={item.coverUrl}
                fallbackSrc={item.bannerUrl && item.bannerUrl !== item.coverUrl ? item.bannerUrl : undefined}
                alt={`${item.title} poster`}
                title={item.title}
                origin={item.origin}
                mediaType={item.mediaType}
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          {/* Info & Crunchyroll-Style Action Column */}
          <div className="space-y-5 pt-2">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-black uppercase tracking-wider bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white shadow-[0_0_12px_rgba(168,85,247,0.45)]">
                  {item.origin}
                </span>
                <span className="text-xs sm:text-sm text-[#c084fc] font-semibold">
                  {item.mediaType} · {item.year} · {item.status} · {item.studioOrAuthor}
                </span>
              </div>
              <h1 className="font-display text-3xl sm:text-5xl font-black text-white tracking-tight text-balance leading-[1.08]">
                {item.title}
              </h1>
              {item.nativeTitle && (
                <p className="text-sm font-medium text-[#9BA1AE]">{item.nativeTitle}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs sm:text-sm text-[#CBD0DA]">
              <div className="flex items-center gap-1.5 font-mono-nums font-bold text-white px-3 py-1.5 rounded-xl bg-[#0e0b16] border border-[#a855f7]/35">
                <Star className="w-4 h-4 text-[#d946ef] fill-[#d946ef]" aria-hidden="true" />
                <span>{avgScore.toFixed(1)}</span>
                <span className="text-[11px] text-[#9BA1AE] font-normal">
                  ({item.ratingCount + itemReviews.length} reviews)
                </span>
              </div>
              <span className="font-medium text-[#e9d5ff]">{item.genres.join(' · ')}</span>
              {progEntry && (
                <span className="font-mono-nums text-[#d946ef] font-semibold">
                  Saved: {formatProgressLabel(progEntry)}
                </span>
              )}
            </div>

            <p className="text-sm sm:text-base text-[#CBD0DA] leading-relaxed max-w-3xl">
              {item.synopsis}
            </p>

            {/* Technical Specs Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-[#0e0b16]/95 border border-[#a855f7]/25 text-xs backdrop-blur-xl">
              {!readable && (
                <div>
                  <span className="block text-[#9BA1AE] mb-1 font-semibold">Audio Dubs</span>
                  <span className="text-white font-medium">
                    {item.audioLanguages.join(', ') || 'Japanese, English'}
                  </span>
                </div>
              )}
              <div>
                <span className="block text-[#9BA1AE] mb-1 font-semibold">Origin & Format</span>
                <span className="text-white font-medium">
                  {item.origin} · {item.mediaType}
                </span>
              </div>
              {!readable ? (
                <div>
                  <span className="block text-[#9BA1AE] mb-1 font-semibold">Video Resolution</span>
                  <span className="text-white font-mono-nums font-medium">
                    {item.resolutions.join(' · ') || '2160p · 1080p'}
                  </span>
                </div>
              ) : (
                <div>
                  <span className="block text-[#9BA1AE] mb-1 font-semibold">Total Chapters</span>
                  <span className="text-white font-mono-nums font-medium">
                    {item.chapterCount || chaptersList.length} Chapters
                  </span>
                </div>
              )}
            </div>

            {/* Primary CTA + Trailer + Quick Icon Action Bar */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {readable ? (
                <button
                  type="button"
                  onClick={() => onRead(item, progEntry?.chapterNumber || 1)}
                  className="soraka-btn-primary px-6 py-3.5 text-sm rounded-xl flex items-center gap-2.5 min-h-[48px] shadow-[0_0_24px_rgba(168,85,247,0.4)]"
                >
                  {isFreeLocked ? (
                    <Crown className="w-4 h-4 text-[#f0abfc]" aria-hidden="true" />
                  ) : (
                    <BookOpen className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>
                    {progEntry?.chapterNumber
                      ? `Resume Chapter ${progEntry.chapterNumber}`
                      : 'Start Reading Ch. 1'}
                  </span>
                  {isFreeLocked && (
                    <span className="ml-1 px-1.5 py-0.5 rounded bg-black/35 text-[10px] font-black tracking-wider">
                      VIP
                    </span>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onWatch(item, progEntry?.episodeNumber || 1)}
                  className="soraka-btn-primary px-6 py-3.5 text-sm rounded-xl flex items-center gap-2.5 min-h-[48px] shadow-[0_0_24px_rgba(168,85,247,0.4)]"
                >
                  {isFreeLocked ? (
                    <Crown className="w-4 h-4 text-[#f0abfc]" aria-hidden="true" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
                  )}
                  <span>
                    {progEntry?.episodeNumber
                      ? `Resume Episode ${progEntry.episodeNumber}`
                      : 'Start Watching E1'}
                  </span>
                  {isFreeLocked && (
                    <span className="ml-1 px-1.5 py-0.5 rounded bg-black/35 text-[10px] font-black tracking-wider">
                      VIP
                    </span>
                  )}
                </button>
              )}

              {!readable && onStartWatchParty && (
                <button
                  type="button"
                  onClick={() => onStartWatchParty(item, progEntry?.episodeNumber || 1)}
                  className="px-4 py-3 text-sm font-bold rounded-xl bg-[#18102b] hover:bg-[#241640] text-[#f0abfc] border border-[#d946ef]/55 flex items-center gap-2 min-h-[48px] transition-all shadow-[0_0_20px_rgba(217,70,239,0.22)]"
                >
                  <Users className="w-4 h-4 text-[#d946ef]" aria-hidden="true" />
                  <span>Live Watch Party</span>
                </button>
              )}

              {!readable && (activeTrailerId || loadingTrailer) && (
                <button
                  type="button"
                  onClick={() => setShowTrailer(true)}
                  className="px-4 py-3 text-sm font-semibold rounded-xl bg-[#141022] hover:bg-[#1e1833] text-[#e9d5ff] border border-[#a855f7]/40 flex items-center gap-2 min-h-[48px] transition-colors"
                >
                  <Film className="w-4 h-4 text-[#d946ef]" aria-hidden="true" />
                  <span>{loadingTrailer && !activeTrailerId ? 'Loading Trailer...' : 'Official Trailer'}</span>
                </button>
              )}

              <SmartDropdown<WatchlistStatus>
                id="watchlist-select"
                ariaLabel="Watchlist status"
                value={libEntry?.watchlistStatus || 'None'}
                onChange={(val) => void setWatchlistStatus(item, val)}
                minMenuWidth={200}
                buttonClassName="min-h-[48px] px-4 py-3 text-sm font-semibold"
                options={[
                  { value: 'None', label: '+ My List' },
                  { value: 'Watching', label: 'Watching / Reading' },
                  { value: 'Plan to Watch', label: 'Plan to Watch' },
                  { value: 'Completed', label: 'Completed' },
                  { value: 'On Hold', label: 'On Hold' },
                ]}
              />

              {/* Crunchyroll-style Quick Icon Actions */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void toggleFavorite(item)}
                  aria-pressed={Boolean(libEntry?.isFavorite)}
                  aria-label="Favorite"
                  className={`px-3.5 py-3 text-xs sm:text-sm font-semibold rounded-xl border flex items-center gap-1.5 min-h-[48px] transition-colors ${
                    libEntry?.isFavorite
                      ? 'bg-[#a855f7]/25 border-[#a855f7] text-white'
                      : 'bg-[#120e1e] border-white/[0.12] text-[#CBD0DA] hover:bg-[#1b152c]'
                  }`}
                >
                  <Heart
                    className={`w-4 h-4 ${libEntry?.isFavorite ? 'text-[#d946ef] fill-[#d946ef]' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{libEntry?.isFavorite ? 'Favorited' : 'Favorite'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void toggleLike(item)}
                  aria-pressed={Boolean(libEntry?.isLiked)}
                  aria-label="Like"
                  className={`px-3.5 py-3 text-xs sm:text-sm font-semibold rounded-xl border flex items-center gap-1.5 min-h-[48px] transition-colors ${
                    libEntry?.isLiked
                      ? 'bg-[#a855f7]/20 border-[#a855f7]/60 text-white'
                      : 'bg-[#120e1e] border-white/[0.12] text-[#CBD0DA] hover:bg-[#1b152c]'
                  }`}
                >
                  <ThumbsUp
                    className={`w-4 h-4 ${libEntry?.isLiked ? 'text-[#c084fc]' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{libEntry?.isLiked ? 'Liked' : 'Like'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowCollectionPicker((s) => !s)}
                  className="px-3.5 py-3 text-xs sm:text-sm font-semibold rounded-xl bg-[#120e1e] hover:bg-[#1b152c] border border-white/[0.12] text-[#CBD0DA] flex items-center gap-1.5 min-h-[48px] transition-colors"
                >
                  <FolderPlus className="w-4 h-4 text-[#c084fc]" aria-hidden="true" />
                  <span>Collect</span>
                </button>
              </div>
            </div>

            {/* Crunchyroll-style Linked Manga / Manhwa / Manhua Adaptation Card */}
            {!readable && (linkedManga || loadingLinkedManga) && (
              <div className="pt-1">
                {loadingLinkedManga && !linkedManga ? (
                  <div className="p-3.5 rounded-2xl bg-[#0e0b16] border border-[#a855f7]/20 flex items-center gap-3 text-xs text-[#9BA1AE]">
                    <Sparkles className="w-4 h-4 text-[#a855f7] animate-pulse" />
                    <span>Checking available Manga / Manhwa / Manhua adaptation...</span>
                  </div>
                ) : linkedManga ? (
                  <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-[#1a112b] via-[#120c1f] to-[#0e0b16] border border-[#a855f7]/45 shadow-[0_8px_30px_rgba(168,85,247,0.18)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-12 h-16 rounded-xl overflow-hidden shrink-0 border border-[#a855f7]/35">
                        <MediaPoster
                          src={linkedManga.coverUrl}
                          alt={linkedManga.title}
                          title={linkedManga.title}
                          origin={linkedManga.origin}
                          mediaType={linkedManga.mediaType}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-[#d946ef]/20 border border-[#d946ef]/40 text-[10px] font-extrabold uppercase tracking-wider text-[#f0abfc]">
                            Available {linkedManga.mediaType}
                          </span>
                          <span className="text-[11px] text-[#9BA1AE]">
                            {linkedManga.chapterCount ? `${linkedManga.chapterCount}+ Chapters` : 'Read Original Source'}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-white truncate mt-1">
                          {linkedManga.title}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onRead(linkedManga, 1)}
                        className="soraka-btn-primary px-4 py-2.5 text-xs sm:text-sm font-bold rounded-xl flex items-center gap-2 min-h-[44px]"
                      >
                        <BookOpen className="w-4 h-4" aria-hidden="true" />
                        <span>Read {linkedManga.mediaType}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectMedia(linkedManga);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="px-3.5 py-2.5 text-xs font-semibold rounded-xl bg-[#161224] hover:bg-[#231b38] text-[#e9d5ff] border border-[#a855f7]/35 min-h-[44px]"
                      >
                        Chapters
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            )}

            {showCollectionPicker && (
              <div className="p-4 rounded-2xl bg-[#0e0b16] border border-[#a855f7]/35 space-y-3 animate-fade-in max-w-md">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#e9d5ff]">
                    Save to Custom Collection
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowCollectionPicker(false)}
                    className="text-xs text-[#9BA1AE] hover:text-white"
                  >
                    Close
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {collections.map((col) => {
                    const included = col.items.some((i) => i.id === item.id);
                    return (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => toggleInCollection(col.id, item)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-xl border flex items-center gap-1.5 transition-all ${
                          included
                            ? 'bg-[#a855f7]/25 border-[#a855f7] text-white'
                            : 'bg-[#161224] border-white/10 text-[#CBD0DA] hover:text-white'
                        }`}
                      >
                        {included && <Check className="w-3 h-3 text-[#d946ef]" />}
                        <span>{col.name}</span>
                      </button>
                    );
                  })}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newCollectionName.trim()) return;
                    createCollection(newCollectionName);
                    setNewCollectionName('');
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={newCollectionName}
                    onChange={(e) => setNewCollectionName(e.target.value)}
                    placeholder="New collection name..."
                    className="flex-1 px-3 py-2 text-xs rounded-xl bg-[#050508] border border-white/10 text-white focus:outline-none focus:border-[#a855f7]"
                  />
                  <button
                    type="submit"
                    className="soraka-btn-primary px-3 py-2 text-xs rounded-xl"
                  >
                    Create
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>

        {/* Crunchyroll-style Obsidian-Purple Content Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Series sections"
          className="flex items-center gap-6 border-b border-white/[0.08] overflow-x-auto no-scrollbar"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'content'}
            onClick={() => setActiveTab('content')}
            className={`pb-3.5 text-sm font-extrabold uppercase tracking-wider whitespace-nowrap border-b-2 transition-colors ${
              activeTab === 'content'
                ? 'border-[#a855f7] text-white'
                : 'border-transparent text-[#9BA1AE] hover:text-white'
            }`}
          >
            {readable
              ? `Chapters (${chaptersList.length})`
              : `Episodes (${fullEpisodesSequence.length})`}
          </button>

          {!readable && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'music'}
              onClick={() => setActiveTab('music')}
              className={`pb-3.5 text-sm font-extrabold uppercase tracking-wider whitespace-nowrap border-b-2 transition-colors flex items-center gap-1.5 ${
                activeTab === 'music'
                  ? 'border-[#a855f7] text-white'
                  : 'border-transparent text-[#9BA1AE] hover:text-white'
              }`}
            >
              <Music className="w-4 h-4 text-[#d946ef]" aria-hidden="true" />
              <span>
                Featured Music
                {musicThemes
                  ? ` (${musicThemes.openings.length + musicThemes.endings.length})`
                  : ''}
              </span>
            </button>
          )}

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'similar'}
            onClick={() => setActiveTab('similar')}
            className={`pb-3.5 text-sm font-extrabold uppercase tracking-wider whitespace-nowrap border-b-2 transition-colors ${
              activeTab === 'similar'
                ? 'border-[#a855f7] text-white'
                : 'border-transparent text-[#9BA1AE] hover:text-white'
            }`}
          >
            More Like This ({similarItems.length})
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'reviews'}
            onClick={() => setActiveTab('reviews')}
            className={`pb-3.5 text-sm font-extrabold uppercase tracking-wider whitespace-nowrap border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'reviews'
                ? 'border-[#a855f7] text-white'
                : 'border-transparent text-[#9BA1AE] hover:text-white'
            }`}
          >
            <MessageSquare className="w-4 h-4 text-[#c084fc]" aria-hidden="true" />
            <span>Reviews ({itemReviews.length})</span>
          </button>
        </div>

        {/* TAB 1: Episodes / Chapters */}
        {activeTab === 'content' && (
          <section className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <h2 className="font-display text-2xl font-extrabold text-white">
                  {readable
                    ? `Chapters (${chaptersList.length})`
                    : `Episodes (${fullEpisodesSequence.length})`}
                </h2>
                {loadingEpisodes && (
                  <span className="text-xs text-[#a855f7] font-medium animate-pulse">
                    Syncing feed...
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-44 sm:w-52">
                  <Search className="w-3.5 h-3.5 text-[#9BA1AE] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={listFilterQuery}
                    onChange={(e) => {
                      setListFilterQuery(e.target.value);
                      setSelectedSeasonTab(1);
                      setChapterPageTab(1);
                    }}
                    placeholder={readable ? 'Search chapter...' : 'Search episode...'}
                    aria-label={readable ? 'Search chapters' : 'Search episodes'}
                    className="w-full pl-9 pr-3 py-2 bg-[#0e0b16] text-xs text-white placeholder-[#9BA1AE] rounded-xl border border-white/[0.1] focus:outline-none focus:border-[#a855f7] min-h-[40px]"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setSortDesc((s) => !s)}
                  className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-[#0e0b16] hover:bg-[#171226] text-[#e9d5ff] border border-white/[0.1] flex items-center gap-1.5 min-h-[40px]"
                >
                  <ArrowDownUp className="w-3.5 h-3.5 text-[#c084fc]" aria-hidden="true" />
                  <span>{sortDesc ? 'Newest First' : 'Oldest First'}</span>
                </button>
              </div>
            </div>

            {/* Crunchyroll-Style Story Saga / Arc Selector */}
            {!readable && sagaGroups.length > 1 && !listFilterQuery.trim() && (
              <div className="space-y-2">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-[#c084fc]">
                  Story Sagas & Seasons
                </span>
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                  {sagaGroups.map((saga) => {
                    const active = activeSaga?.id === saga.id;
                    return (
                      <button
                        key={saga.id}
                        type="button"
                        onClick={() => {
                          setSelectedSagaId(saga.id);
                          setSelectedSeasonTab(1);
                        }}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 border transition-all min-h-[38px] ${
                          active
                            ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white border-[#a855f7] shadow-[0_0_16px_rgba(168,85,247,0.35)]'
                            : 'bg-[#0e0b16] text-[#CBD0DA] border-white/[0.08] hover:border-[#a855f7]/45 hover:text-white'
                        }`}
                      >
                        {saga.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {!readable && seasonCount > 1 && (
              <div className="flex items-center gap-2 bg-[#0e0b16] p-1.5 rounded-xl border border-white/[0.08]">
                <button
                  type="button"
                  disabled={selectedSeasonTab <= 1}
                  onClick={() => setSelectedSeasonTab((p) => Math.max(1, p - 1))}
                  aria-label="Previous episode range"
                  className="p-2 rounded-lg bg-[#161224] hover:bg-[#241d3a] text-white disabled:opacity-35 min-w-[38px] min-h-[38px] flex items-center justify-center shrink-0"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="flex flex-wrap items-center gap-1.5 flex-1">
                  {Array.from({ length: seasonCount }, (_, i) => i + 1).map((seasonNum) => {
                    const firstEp = episodesList[(seasonNum - 1) * 24]?.number ?? (seasonNum - 1) * 24 + 1;
                    const lastEp =
                      episodesList[Math.min(episodesList.length - 1, seasonNum * 24 - 1)]?.number ??
                      seasonNum * 24;
                    return (
                      <button
                        key={seasonNum}
                        type="button"
                        onClick={() => setSelectedSeasonTab(seasonNum)}
                        className={`px-3 py-1.5 text-xs font-bold font-mono-nums rounded-lg transition-colors whitespace-nowrap min-h-[36px] ${
                          selectedSeasonTab === seasonNum
                            ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white shadow'
                            : 'text-[#9BA1AE] hover:text-white'
                        }`}
                      >
                        Ep {firstEp}–{lastEp}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  disabled={selectedSeasonTab >= seasonCount}
                  onClick={() => setSelectedSeasonTab((p) => Math.min(seasonCount, p + 1))}
                  aria-label="Next episode range"
                  className="p-2 rounded-lg bg-[#161224] hover:bg-[#241d3a] text-white disabled:opacity-35 min-w-[38px] min-h-[38px] flex items-center justify-center shrink-0"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {readable && chapterChunksCount > 1 && (
              <div className="flex items-center gap-2 bg-[#0e0b16] p-1.5 rounded-xl border border-white/[0.08]">
                <button
                  type="button"
                  disabled={chapterPageTab <= 1}
                  onClick={() => setChapterPageTab((p) => Math.max(1, p - 1))}
                  aria-label="Previous chapter range"
                  className="p-2 rounded-lg bg-[#161224] hover:bg-[#241d3a] text-white disabled:opacity-35 min-w-[38px] min-h-[38px] flex items-center justify-center shrink-0"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="flex flex-wrap items-center gap-1.5 flex-1">
                  {Array.from({ length: chapterChunksCount }, (_, i) => i + 1).map((pageNum) => {
                    const firstCh = chaptersList[(pageNum - 1) * 36]?.number ?? (pageNum - 1) * 36 + 1;
                    const lastCh =
                      chaptersList[Math.min(chaptersList.length - 1, pageNum * 36 - 1)]?.number ??
                      pageNum * 36;
                    return (
                      <button
                        key={pageNum}
                        type="button"
                        onClick={() => setChapterPageTab(pageNum)}
                        className={`px-3 py-1.5 text-xs font-bold font-mono-nums rounded-lg transition-colors whitespace-nowrap min-h-[36px] ${
                          chapterPageTab === pageNum
                            ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white shadow'
                            : 'text-[#9BA1AE] hover:text-white'
                        }`}
                      >
                        Ch {firstCh}–{lastCh}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  disabled={chapterPageTab >= chapterChunksCount}
                  onClick={() => setChapterPageTab((p) => Math.min(chapterChunksCount, p + 1))}
                  aria-label="Next chapter range"
                  className="p-2 rounded-lg bg-[#161224] hover:bg-[#241d3a] text-white disabled:opacity-35 min-w-[38px] min-h-[38px] flex items-center justify-center shrink-0"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {readable ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4 rounded-2xl bg-[#0e0b16] border border-[#a855f7]/30">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-[#a855f7]/20 flex items-center justify-center text-[#f0abfc] shrink-0">
                      <HardDriveDownload className="w-4 h-4 text-[#d946ef]" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-white flex items-center gap-2">
                        <span>Offline Chapters Storage</span>
                        <span className="text-[10px] font-mono-nums px-2 py-0.5 rounded-md bg-[#a855f7]/20 text-[#c084fc]">
                          {offlineChapters.filter((c) => c.mediaId === item.id).length} cached
                        </span>
                      </p>
                      <p className="text-[11px] text-[#9BA1AE]">
                        Cache chapters on your Android device for reading without internet
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={batchDownloading || visibleChapters.length === 0}
                    onClick={() => void handleBatchDownloadVisible(visibleChapters)}
                    className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#d946ef]/20 to-[#7c3aed]/25 hover:from-[#d946ef]/35 hover:to-[#7c3aed]/40 border border-[#d946ef]/50 text-xs font-bold text-white flex items-center gap-2 transition-all disabled:opacity-50 min-h-[38px] shadow-[0_0_15px_rgba(217,70,239,0.15)]"
                  >
                    {batchDownloading ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 text-[#d946ef] animate-spin" />
                        <span>Caching Chapters...</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5 text-[#d946ef]" />
                        <span>Cache Next 10 Chapters</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                  {visibleChapters.map((ch) => {
                    const isCurrent = progEntry?.chapterNumber === ch.number;
                    const isSaved =
                      offlineChapters.some(
                        (c) => c.mediaId === item.id && c.chapterNumber === ch.number
                      ) || isChapterSavedOffline(item.id, ch.number);
                    const isDownloading = downloadingChapterNum === ch.number;

                    return (
                      <div
                        key={ch.id}
                        className={`group p-3.5 sm:p-4 rounded-2xl border transition-all flex items-center justify-between gap-3 min-h-[72px] ${
                          isCurrent
                            ? 'bg-[#171226] border-[#a855f7] shadow-[0_0_20px_rgba(168,85,247,0.2)]'
                            : 'bg-[#0e0b16] border-white/[0.07] hover:bg-[#151024] hover:border-[#a855f7]/35'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onRead(item, ch.number)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="text-sm font-bold text-white group-hover:text-[#f0abfc] transition-colors truncate">
                            {ch.title}
                          </p>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="text-xs text-[#9BA1AE] font-mono-nums">
                              {ch.pageCount} pages
                            </span>
                            {ch.releasedAt && (
                              <>
                                <span className="text-[#9BA1AE] text-[10px]">·</span>
                                <span className="text-[11px] text-[#9BA1AE] font-mono-nums">
                                  {ch.releasedAt}
                                </span>
                              </>
                            )}
                          </div>
                        </button>

                        <div className="flex items-center gap-2 shrink-0">
                          {isSaved ? (
                            <span
                              title="Saved for offline reading on this device"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-bold text-emerald-400"
                            >
                              <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                              <span className="hidden sm:inline">Offline</span>
                            </span>
                          ) : isDownloading ? (
                            <span
                              title="Downloading pages..."
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#a855f7]/25 border border-[#d946ef]/45 text-[11px] font-bold text-[#f0abfc] animate-pulse"
                            >
                              <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#d946ef]" aria-hidden="true" />
                              <span className="hidden sm:inline">Saving</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleDownloadChapter(ch);
                              }}
                              title={`Cache ${ch.title} for offline reading`}
                              aria-label={`Download ${ch.title} for offline reading`}
                              className="p-2 sm:px-2.5 sm:py-1.5 rounded-xl bg-[#171126] hover:bg-[#251b3d] text-[#c084fc] hover:text-white border border-[#a855f7]/30 transition-all flex items-center gap-1 text-xs font-semibold"
                            >
                              <Download className="w-3.5 h-3.5 text-[#c084fc]" aria-hidden="true" />
                              <span className="hidden sm:inline">Save</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => onRead(item, ch.number)}
                            aria-label={`Read ${ch.title}`}
                            className="p-2 rounded-xl bg-[#1b142d] hover:bg-gradient-to-r hover:from-[#d946ef] hover:to-[#7c3aed] text-white border border-[#a855f7]/35 transition-all"
                          >
                            <BookOpen className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                {visibleEpisodes.map((ep) => {
                  const isCurrent = progEntry?.episodeNumber === ep.number;
                  return (
                    <div
                      key={ep.number}
                      className={`group p-3.5 sm:p-4 rounded-2xl border transition-all flex flex-col justify-between gap-2.5 ${
                        isCurrent
                          ? 'bg-[#171226] border-[#a855f7] shadow-[0_0_20px_rgba(168,85,247,0.25)]'
                          : 'bg-[#0e0b16] border-white/[0.07] hover:bg-[#161124] hover:border-[#a855f7]/35'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onWatch(item, ep.number)}
                        className="text-left flex items-start gap-3.5 w-full"
                      >
                        <div className="relative aspect-video w-32 sm:w-36 rounded-xl overflow-hidden bg-[#141022] shrink-0 border border-[#a855f7]/25">
                          <MediaPoster
                            src={ep.stillUrl || item.bannerUrl || item.coverUrl}
                            fallbackSrc={item.bannerUrl || item.coverUrl}
                            alt={`${item.title} Episode ${ep.number}`}
                            title={item.title}
                            lookupTitle={item.title}
                            origin={item.origin}
                            mediaType={item.mediaType}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          <div className="absolute inset-0 flex items-center justify-center bg-black/40 group-hover:bg-black/20 transition-colors">
                            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#d946ef] to-[#7c3aed] text-white flex items-center justify-center shadow-[0_0_16px_rgba(168,85,247,0.65)]">
                              {isFreeLocked ? (
                                <Crown className="w-4 h-4" />
                              ) : (
                                <Play className="w-4 h-4 fill-current ml-0.5" />
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="min-w-0 flex-1 py-0.5">
                          <p className="text-xs font-mono-nums text-[#c084fc] font-bold">
                            Episode {ep.number} · {ep.releasedAt || `${Math.round(ep.durationSeconds / 60)}m`}
                          </p>
                          <p className="text-sm font-bold text-white truncate mt-1">
                            {ep.title}
                          </p>
                          <p className="text-xs text-[#9BA1AE] line-clamp-2 mt-1 leading-snug">
                            {ep.synopsis}
                          </p>
                        </div>
                      </button>

                      {onStartWatchParty && (
                        <div className="flex items-center justify-end pt-1 border-t border-white/[0.05]">
                          <button
                            type="button"
                            onClick={() => onStartWatchParty(item, ep.number)}
                            aria-label={`Start Live Watch Party for Episode ${ep.number}`}
                            className="px-2.5 py-1 rounded-lg bg-[#18102b] hover:bg-[#251742] text-[11px] font-semibold text-[#f0abfc] border border-[#a855f7]/35 flex items-center gap-1.5 transition-colors"
                          >
                            <Users className="w-3 h-3 text-[#d946ef]" aria-hidden="true" />
                            <span>Watch Party Ep. {ep.number}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 2: Featured Music (OP & ED Themes) */}
        {!readable && activeTab === 'music' && (
          <section className="space-y-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-extrabold text-white">
                  Featured Music · OP & ED Themes
                </h2>
                <p className="text-xs sm:text-sm text-[#9BA1AE] mt-0.5">
                  Official opening and ending soundtracks indexed for {item.title}.
                </p>
              </div>
              {loadingMusic && (
                <span className="text-xs text-[#c084fc] animate-pulse">Loading soundtrack list...</span>
              )}
            </div>

            {!musicThemes || (musicThemes.openings.length === 0 && musicThemes.endings.length === 0) ? (
              <div className="bg-[#0e0b16] border border-[#a855f7]/20 rounded-2xl p-8 text-center text-sm text-[#9BA1AE]">
                {loadingMusic
                  ? 'Fetching opening and ending soundtracks...'
                  : 'No opening or ending tracks indexed for this title yet.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-[#0e0b16] border border-[#a855f7]/30 rounded-2xl p-5 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#f0abfc]">
                    <Disc3 className="w-4 h-4 text-[#d946ef]" />
                    <span>Opening Themes ({musicThemes.openings.length})</span>
                  </div>
                  {musicThemes.openings.length === 0 ? (
                    <p className="text-xs text-[#9BA1AE]">No opening tracks listed.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {musicThemes.openings.map((track, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-3 p-3 rounded-xl bg-[#151024] border border-white/[0.07]"
                        >
                          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#d946ef] to-[#7c3aed] text-white font-mono-nums text-xs font-black flex items-center justify-center shrink-0">
                            OP{idx + 1}
                          </div>
                          <p className="text-xs sm:text-sm text-white font-medium leading-snug">
                            {track}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-[#0e0b16] border border-[#a855f7]/30 rounded-2xl p-5 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#c084fc]">
                    <Music className="w-4 h-4 text-[#a855f7]" />
                    <span>Ending Themes ({musicThemes.endings.length})</span>
                  </div>
                  {musicThemes.endings.length === 0 ? (
                    <p className="text-xs text-[#9BA1AE]">No ending tracks listed.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {musicThemes.endings.map((track, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-3 p-3 rounded-xl bg-[#151024] border border-white/[0.07]"
                        >
                          <div className="w-9 h-9 rounded-xl bg-[#1f1636] border border-[#a855f7]/45 text-[#e9d5ff] font-mono-nums text-xs font-black flex items-center justify-center shrink-0">
                            ED{idx + 1}
                          </div>
                          <p className="text-xs sm:text-sm text-white font-medium leading-snug">
                            {track}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        )}

        {/* TAB 3: Similar Titles */}
        {activeTab === 'similar' && (
          <section className="space-y-4">
            <h2 className="font-display text-2xl font-extrabold text-white">
              More Like This
            </h2>
            {similarItems.length === 0 ? (
              <div className="bg-[#0e0b16] border border-[#a855f7]/20 rounded-2xl p-8 text-center text-sm text-[#9BA1AE]">
                More recommendations will appear as you browse the catalog.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                {similarItems.map((sim) => (
                  <MediaCard
                    key={sim.id}
                    item={sim}
                    onSelect={(it) => {
                      onSelectMedia(it);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {/* TAB 3: Ratings, Reviews & Comments */}
        {activeTab === 'reviews' && (
          <section className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-8">
            <form
              onSubmit={handleReviewSubmit}
              className="space-y-5 bg-[#0e0b16] border border-[#a855f7]/25 rounded-2xl p-6 shadow-xl backdrop-blur-xl h-fit"
            >
              <h2 className="font-display text-xl font-bold text-white">
                Rate & Review
              </h2>

              <div className="space-y-2">
                <label htmlFor="rating-select" className="block text-xs font-semibold text-[#9BA1AE]">
                  Your Rating (1–10)
                </label>
                <div className="grid grid-cols-5 gap-2" id="rating-select">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((score) => (
                    <button
                      key={score}
                      type="button"
                      onClick={() => setRatingInput(score)}
                      className={`py-2 rounded-xl text-xs font-mono-nums font-bold transition-all ${
                        ratingInput === score
                          ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white shadow-[0_0_15px_rgba(168,85,247,0.4)]'
                          : 'bg-[#161224] text-[#CBD0DA] hover:bg-[#211b35]'
                      }`}
                    >
                      {score}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="review-comment" className="block text-xs font-semibold text-[#9BA1AE]">
                  Review or Comment
                </label>
                <textarea
                  id="review-comment"
                  rows={4}
                  maxLength={BLUEPRINT_LIMITS.COMMENT_MAX}
                  value={commentInput}
                  onChange={(e) => setCommentInput(e.target.value)}
                  placeholder="Share your thoughts on animation, story, dubbing, or chapters..."
                  className="w-full bg-[#050508] text-sm text-white placeholder-[#9BA1AE] rounded-xl p-3.5 border border-white/10 focus:outline-none focus:border-[#a855f7]"
                />
              </div>

              <label className="flex items-center gap-2.5 text-xs font-medium text-[#CBD0DA] cursor-pointer">
                <input
                  type="checkbox"
                  checked={spoilerInput}
                  onChange={(e) => setSpoilerInput(e.target.checked)}
                  className="accent-[#a855f7] w-4 h-4 rounded"
                />
                <span>Contains plot spoilers</span>
              </label>

              {reviewError && (
                <p role="alert" className="text-xs text-[#f0abfc] font-semibold">
                  {reviewError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="soraka-btn-primary w-full py-3.5 px-4 text-sm font-bold rounded-xl text-white disabled:opacity-50 shadow-lg min-h-[46px]"
              >
                {submitting ? 'Posting...' : 'Post Review'}
              </button>
            </form>

            <div className="space-y-5">
              <h2 className="font-display text-xl font-bold text-white">
                Community Reviews & Comments ({itemReviews.length})
              </h2>
              {itemReviews.length === 0 ? (
                <div className="bg-[#0e0b16] border border-[#a855f7]/20 rounded-2xl p-8 text-center space-y-2">
                  <p className="text-sm font-semibold text-white">No reviews yet.</p>
                  <p className="text-xs text-[#9BA1AE]">Be the first to rate and comment on {item.title}.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {itemReviews.map((rev) => {
                    const isHiddenSpoiler = rev.spoiler && !revealedSpoilers[rev.reviewId];
                    return (
                      <article key={rev.reviewId} className="bg-[#0e0b16] border border-white/10 rounded-2xl p-5 space-y-3">
                        <div className="flex items-center justify-between gap-4">
                          <div className="flex items-center gap-3">
                            <ReviewerAvatar name={rev.authorName} photo={rev.authorPhoto} />
                            <div>
                              <span className="block text-xs font-bold text-white">{rev.authorName}</span>
                              <span className="text-[10px] font-mono-nums text-[#9BA1AE]">
                                {new Date(rev.createdAtMs).toLocaleDateString()}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="px-2.5 py-1 rounded-lg bg-[#a855f7]/20 text-[#a855f7] font-mono-nums font-bold text-xs">
                              {rev.rating}/10
                            </span>
                            {rev.spoiler && (
                              <span className="px-2 py-1 rounded-lg bg-[#d946ef]/20 text-[#f0abfc] text-[10px] font-semibold">
                                Spoiler
                              </span>
                            )}
                          </div>
                        </div>

                        {isHiddenSpoiler ? (
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedSpoilers((prev) => ({
                                ...prev,
                                [rev.reviewId]: true,
                              }))
                            }
                            className="w-full py-3 rounded-xl bg-black/40 text-xs font-semibold text-[#a855f7] hover:bg-black/60 transition-colors"
                          >
                            Spoiler hidden — Click to reveal review
                          </button>
                        ) : (
                          <p className="text-sm text-[#CBD0DA] leading-relaxed">{rev.comment}</p>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}
      </div>

      {/* Official Trailer Modal (Error 153 Fixed via strict-origin-when-cross-origin + Verified PV Fallback) */}
      {showTrailer && activeTrailerId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Trailer for ${item.title}`}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-modal-in"
          onClick={() => setShowTrailer(false)}
        >
          <div
            className="w-full max-w-4xl rounded-2xl overflow-hidden bg-[#0e0b16] border border-[#a855f7]/40 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-white/[0.08]">
              <div className="min-w-0 flex-1">
                <span className="text-sm font-semibold text-white truncate block">
                  {item.title} — Official Trailer
                </span>
              </div>

              <div className="flex items-center gap-2">
                {trailerCandidates.length > 1 && (
                  <div className="flex items-center gap-1">
                    {trailerCandidates.slice(0, 3).map((vid, idx) => (
                      <button
                        key={vid}
                        type="button"
                        onClick={() => setActiveTrailerIdx(idx)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                          activeTrailerIdx === idx
                            ? 'bg-[#a855f7] text-white'
                            : 'bg-[#161224] text-[#CBD0DA] hover:text-white'
                        }`}
                      >
                        PV {idx + 1}
                      </button>
                    ))}
                  </div>
                )}

                <a
                  href={`https://www.youtube.com/watch?v=${encodeURIComponent(activeTrailerId)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 rounded-lg bg-[#161224] hover:bg-[#231b38] text-[#e9d5ff] border border-[#a855f7]/30 text-[11px] font-semibold flex items-center gap-1"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>YouTube</span>
                </a>

                <button
                  type="button"
                  onClick={() => setShowTrailer(false)}
                  aria-label="Close trailer"
                  className="p-2 rounded-lg bg-white/5 hover:bg-white/15 text-white min-w-[36px] min-h-[36px] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="aspect-video w-full bg-black">
              <iframe
                key={activeTrailerId}
                src={buildYoutubeEmbedUrl(activeTrailerId)}
                title={`${item.title} Official Trailer`}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                className="w-full h-full border-0"
              />
            </div>
          </div>
        </div>
      )}

      {offlineToast && (
        <div
          role="status"
          className="fixed bottom-20 xl:bottom-6 right-6 z-50 flex items-center gap-2.5 rounded-2xl bg-[#140e24]/95 border border-[#d946ef]/60 px-4 py-3 text-xs font-bold text-white shadow-[0_12px_40px_rgba(0,0,0,0.85)] backdrop-blur-md animate-fade-in"
        >
          <HardDriveDownload className="w-4 h-4 text-[#d946ef] shrink-0" aria-hidden="true" />
          <span>{offlineToast}</span>
        </div>
      )}
    </div>
  );
}
