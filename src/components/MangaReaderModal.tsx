import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  BookOpenCheck,
  Bookmark,
  Cast,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Crown,
  Download,
  Lock,
  Moon,
  RefreshCw,
  ScrollText,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { isChapterAllowed, isOfflineAllowed } from '../data/subscriptions';
import type { MangaChapter, MediaItem } from '../types/media';
import {
  getOfflineChapterPages,
  isChapterSavedOffline,
  listOfflineChapters,
  resolveOfflineChapterPages,
} from '../utils/offlineChapters';
import { calculateReadingProgressPercent } from '../utils/progress';
import { BLUEPRINT_LIMITS } from '../utils/validation';
import { AuthGateModal } from './AuthGateModal';
import { useOnlineStatus } from './OfflineIndicator';
import { SmartDropdown } from './SmartDropdown';

interface MangaReaderModalProps {
  item: MediaItem;
  initialChapterNumber?: number;
  onClose: () => void;
}

interface SourceInfo {
  id: string;
  label: string;
  available: boolean;
}

function MangaPageImage({
  src,
  alt,
  eager = false,
  onClick,
}: {
  src: string;
  alt: string;
  eager?: boolean;
  onClick?: () => void;
}) {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setStatus('loading');
    setAttempt(0);
  }, [src]);

  const effectiveSrc =
    attempt === 1 && src && /^https?:\/\//i.test(src)
      ? `/api/image-proxy?url=${encodeURIComponent(src)}`
      : attempt > 0 && src
        ? `${src}${src.includes('?') ? '&' : '?'}retry=${attempt}`
        : src;

  if (status === 'error') {
    return (
      <div className="w-full py-16 px-4 flex flex-col items-center justify-center gap-3 bg-[#0e0b16] text-center">
        <p className="text-xs text-[#9BA1AE]">Page image took too long to load.</p>
        <button
          type="button"
          onClick={() => {
            setStatus('loading');
            setAttempt((a) => a + 1);
          }}
          className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-[#a855f7]/20 hover:bg-[#a855f7]/35 text-[#e9d5ff] border border-[#a855f7]/40 flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Retry Page</span>
        </button>
      </div>
    );
  }

  return (
    <div className="relative w-full min-h-[260px] bg-[#0c0914]">
      {status === 'loading' && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0e0b16]">
          <div className="w-7 h-7 rounded-full border-2 border-[#a855f7] border-t-transparent animate-spin" />
        </div>
      )}
      <img
        src={effectiveSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        onLoad={() => setStatus('loaded')}
        onError={() => {
          if (attempt < 1) {
            setAttempt((a) => a + 1);
          } else {
            setStatus('error');
          }
        }}
        onClick={onClick}
        className={`w-full h-auto block transition-opacity duration-300 ${
          status === 'loaded' ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
}

export function MangaReaderModal({
  item,
  initialChapterNumber,
  onClose,
}: MangaReaderModalProps) {
  const {
    user,
    progress,
    subscription,
    offlineChapters,
    openPricingModal,
    openCastModal,
    activeCastCode,
    saveProgressBookmark,
    saveOfflineChapter,
  } = usePlatform();
  const savedProg = progress[item.id];

  const [chapters, setChapters] = useState<MangaChapter[]>(item.chapters || []);
  const [chapterNum, setChapterNum] = useState<number>(
    initialChapterNumber || savedProg?.chapterNumber || 1
  );
  const [sourcePref, setSourcePref] = useState<
    'auto' | 'weebcentral' | 'mangadex' | 'mangapill' | 'mangakatana' | 'komiku'
  >('auto');
  const [activeSource, setActiveSource] = useState<string>('auto');
  const [availableSources, setAvailableSources] = useState<SourceInfo[]>([]);

  const [pages, setPages] = useState<string[]>([]);
  const [rawPages, setRawPages] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState<number>(
    savedProg?.chapterNumber === (initialChapterNumber || savedProg?.chapterNumber || 1)
      ? Math.max(1, savedProg.pageNumber || 1)
      : 1
  );
  const [readingMode, setReadingMode] = useState<'webtoon' | 'paged' | 'double'>(
    item.mediaType === 'Manhwa' || item.mediaType === 'Manhua' ? 'webtoon' : 'paged'
  );
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [brightnessPercent, setBrightnessPercent] = useState<number>(100);
  const [chapterQuery, setChapterQuery] = useState('');
  const [sortDesc, setSortDesc] = useState(false);

  const [bookmarkNote, setBookmarkNote] = useState<string>(savedProg?.bookmarkNote || '');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [savingOffline, setSavingOffline] = useState(false);
  const [offlineSavedTick, setOfflineSavedTick] = useState(0);
  const [loadingPages, setLoadingPages] = useState(true);
  const [pagesError, setPagesError] = useState(false);
  const [pagesReloadTick, setPagesReloadTick] = useState(0);
  const [loadingChapters, setLoadingChapters] = useState(true);
  const webtoonContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    const cachedForSeries = listOfflineChapters().filter((c) => c.mediaId === item.id);
    const mergeOfflineChapters = (incoming: MangaChapter[]): MangaChapter[] => {
      const map = new Map<number, MangaChapter>();
      for (const ch of incoming) map.set(ch.number, ch);
      for (const rec of cachedForSeries) {
        if (!map.has(rec.chapterNumber)) {
          map.set(rec.chapterNumber, {
            id: `${item.id}-ch-${rec.chapterNumber}`,
            number: rec.chapterNumber,
            title: rec.chapterTitle || `Chapter ${rec.chapterNumber}`,
            pageCount: rec.pages.length || 10,
            language: 'Offline',
            releasedAt: 'On Device',
          });
        }
      }
      return Array.from(map.values()).sort((a, b) => a.number - b.number);
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setChapters(mergeOfflineChapters(item.chapters || []));
      setLoadingChapters(false);
      return;
    }

    setLoadingChapters(true);
    const chapterParams = new URLSearchParams({
      title: item.title,
      source: sourcePref,
    });
    if (item.nativeTitle) chapterParams.set('nativeTitle', item.nativeTitle);
    if (Array.isArray(item.aliases) && item.aliases.length > 0) {
      chapterParams.set('aliases', item.aliases.slice(0, 6).join('|'));
    }
    if (item.isAdult) chapterParams.set('includeAdult', '1');
    fetch(
      `/api/manga/${encodeURIComponent(item.id)}/chapters?${chapterParams.toString()}`
    )
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        if (Array.isArray(data?.chapters) && data.chapters.length > 0) {
          setChapters(mergeOfflineChapters(data.chapters));
        } else {
          setChapters((prev) => mergeOfflineChapters(prev));
        }
        if (typeof data?.activeSource === 'string') {
          setActiveSource(data.activeSource);
        }
        if (Array.isArray(data?.availableSources)) {
          setAvailableSources(data.availableSources);
        }
      })
      .catch(() => {
        if (active) {
          setChapters((prev) => mergeOfflineChapters(prev));
        }
      })
      .finally(() => {
        if (active) setLoadingChapters(false);
      });
    return () => {
      active = false;
    };
  }, [item.chapters, item.id, item.title, sourcePref]);

  const activeChapter =
    chapters.find((c) => c.number === chapterNum) ||
    (isChapterSavedOffline(item.id, chapterNum)
      ? {
          id: `${item.id}-ch-${chapterNum}`,
          number: chapterNum,
          title: `Chapter ${chapterNum}`,
          pageCount: getOfflineChapterPages(item.id, chapterNum)?.length || 10,
          language: 'Offline',
          releasedAt: 'On Device',
        }
      : chapters[0]) || {
      id: `${item.id}-ch-${chapterNum}`,
      number: chapterNum,
      title: `Chapter ${chapterNum}`,
      pageCount: 10,
      language: 'English',
      releasedAt: '2026-06-01',
    };

  const isSavedOffline = useMemo(
    () =>
      offlineChapters.some(
        (c) => c.mediaId === item.id && c.chapterNumber === activeChapter.number
      ) || isChapterSavedOffline(item.id, activeChapter.number),
    [item.id, activeChapter.number, offlineChapters, offlineSavedTick]
  );

  const isOnline = useOnlineStatus();
  const chapterAllowed = isChapterAllowed(subscription.tier, activeChapter.number, user?.email);
  const offlineAllowed = isOfflineAllowed(subscription.tier, user?.email);
  const offlineCachedBypass = !isOnline && isSavedOffline;

  useEffect(() => {
    if (!offlineCachedBypass && (!user || !chapterAllowed)) return;
    if (loadingChapters) return;

    const offlinePages = getOfflineChapterPages(item.id, activeChapter.number);
    const isOfflineMode = typeof navigator !== 'undefined' && !navigator.onLine;
    if (offlinePages && offlinePages.length > 0) {
      let activeOffline = true;
      setLoadingPages(true);
      setPagesError(false);
      void resolveOfflineChapterPages(offlinePages).then((resolvedUrls) => {
        if (!activeOffline) return;
        const hasCachedBlobs = resolvedUrls.some((u) => u.startsWith('blob:'));
        if (resolvedUrls.length > 0 && (isOfflineMode || hasCachedBlobs || pagesReloadTick === 0)) {
          setRawPages(offlinePages);
          setPages(resolvedUrls);
          setPagesError(false);
          setLoadingPages(false);
        }
      });
      if (isOfflineMode || pagesReloadTick === 0) {
        return () => {
          activeOffline = false;
        };
      }
    }

    let active = true;
    setLoadingPages(true);
    setPagesError(false);
    const params = new URLSearchParams({
      mediaId: item.id,
      title: item.title,
      aliases: (item.aliases || []).slice(0, 6).join('|'),
      chapter: String(activeChapter.number),
      externalChapterId: activeChapter.externalChapterId || '',
    });
    fetch(`/api/manga/chapter/${encodeURIComponent(activeChapter.id)}/pages?${params.toString()}`)
      .then((r) => {
        if (!r.ok) throw new Error('Failed to load pages');
        return r.json();
      })
      .then(async (data) => {
        const realPages: string[] = Array.isArray(data?.pages)
          ? data.pages.filter((p: unknown): p is string => typeof p === 'string' && !/\/api\/panel\/.*\.svg/i.test(p))
          : [];
        if (active && realPages.length > 0) {
          setRawPages(realPages);
          setPages(realPages);
        } else if (active && offlinePages && offlinePages.length > 0) {
          const resolvedUrls = await resolveOfflineChapterPages(offlinePages);
          if (active) {
            setRawPages(offlinePages);
            setPages(resolvedUrls);
          }
        } else if (active) {
          setRawPages([]);
          setPages([]);
          setPagesError(true);
        }
      })
      .catch(async () => {
        if (!active) return;
        if (offlinePages && offlinePages.length > 0) {
          const resolvedUrls = await resolveOfflineChapterPages(offlinePages);
          if (!active) return;
          setRawPages(offlinePages);
          setPages(resolvedUrls);
          setPagesError(false);
        } else {
          setRawPages([]);
          setPages([]);
          setPagesError(true);
        }
      })
      .finally(() => {
        if (active) setLoadingPages(false);
      });
    return () => {
      active = false;
    };
  }, [
    activeChapter.externalChapterId,
    activeChapter.id,
    activeChapter.number,
    chapterAllowed,
    item.id,
    item.title,
    loadingChapters,
    offlineCachedBypass,
    pagesReloadTick,
    user,
  ]);

  // Sync active page & chapter to any paired Smart TV / Cast Receiver
  useEffect(() => {
    if (!activeCastCode || !user || !chapterAllowed || pages.length === 0) return;
    void fetch(`/api/cast/session/${encodeURIComponent(activeCastCode)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chapterNumber: activeChapter.number,
        chapterTitle: activeChapter.title,
        pageNumber: currentPage,
        pageUrls: pages.slice(0, 80),
        isPlaying: true,
      }),
    }).catch(() => {});
  }, [activeCastCode, activeChapter.number, activeChapter.title, chapterAllowed, currentPage, pages, user]);

  // Prefetch next 4 manga pages ahead smoothly in every reading mode
  useEffect(() => {
    if (pages.length === 0) return;
    const toPrefetch = pages.slice(currentPage, currentPage + 4);
    for (const url of toPrefetch) {
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';
      img.src = url;
    }
  }, [currentPage, pages]);

  // Track visible page automatically while scrolling in Webtoon mode
  useEffect(() => {
    if (readingMode !== 'webtoon' || pages.length === 0) return;
    const container = webtoonContainerRef.current;
    if (!container || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        let bestPage = 0;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            const p = Number((entry.target as HTMLElement).dataset.page || 0);
            if (p > 0) {
              bestRatio = entry.intersectionRatio;
              bestPage = p;
            }
          }
        }
        if (bestPage > 0) {
          setCurrentPage(bestPage);
        }
      },
      { threshold: [0.35, 0.65] }
    );
    const items = container.querySelectorAll('[data-page]');
    items.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [readingMode, pages]);

  const pageStep = readingMode === 'double' ? 2 : 1;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (readingMode !== 'webtoon' && (e.target as HTMLElement)?.tagName !== 'INPUT') {
        if (e.key === 'ArrowRight') {
          setCurrentPage((p) => Math.min(Math.max(1, pages.length), p + pageStep));
        }
        if (e.key === 'ArrowLeft') {
          setCurrentPage((p) => Math.max(1, p - pageStep));
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, pageStep, pages.length, readingMode]);

  const handleBookmarkProgress = async (pageOverride?: number, chOverride?: number) => {
    const targetCh = chOverride ?? activeChapter.number;
    const totalP = Math.max(1, pages.length || activeChapter.pageCount || 10);
    const targetPg = Math.min(totalP, Math.max(1, pageOverride ?? currentPage));
    const totalCh = Math.max(chapters.length, item.chapterCount || 10);

    const pct = calculateReadingProgressPercent(targetCh, totalCh, targetPg, totalP);
    await saveProgressBookmark(item, {
      chapterNumber: targetCh,
      pageNumber: targetPg,
      totalPages: totalP,
      percentComplete: pct,
      bookmarkNote: bookmarkNote.trim().slice(0, BLUEPRINT_LIMITS.BOOKMARK_NOTE_MAX),
    });
    setSavedNotice(`Bookmarked Ch. ${targetCh} · Page ${targetPg}`);
    window.setTimeout(() => setSavedNotice(null), 2500);
  };

  const handleSaveOffline = async () => {
    if (!offlineAllowed) {
      openPricingModal(
        'Offline Manga & Manhwa downloads require Otaku Legend (৳399/mo).',
        'ultimate'
      );
      return;
    }
    if (pages.length === 0 || savingOffline) return;
    setSavingOffline(true);
    try {
      await saveOfflineChapter({
        item,
        chapterNumber: activeChapter.number,
        chapterTitle: activeChapter.title,
        pages: rawPages.length > 0 ? rawPages : pages,
      });
      setOfflineSavedTick((t) => t + 1);
      setSavedNotice('Saved for Offline Reading');
      window.setTimeout(() => setSavedNotice(null), 2500);
    } finally {
      setSavingOffline(false);
    }
  };

  const handleChapterChange = (nextNum: number) => {
    setChapterNum(nextNum);
    setCurrentPage(1);
    void handleBookmarkProgress(1, nextNum);
  };

  const sortedChaptersAsc = useMemo(() => {
    return [...chapters].sort((a, b) => a.number - b.number);
  }, [chapters]);

  const orderedChapters = useMemo(() => {
    const q = chapterQuery.trim().toLowerCase();
    const filtered = q
      ? sortedChaptersAsc.filter(
          (c) => c.title.toLowerCase().includes(q) || String(c.number).includes(q)
        )
      : sortedChaptersAsc;
    return sortDesc ? [...filtered].reverse() : filtered;
  }, [chapterQuery, sortedChaptersAsc, sortDesc]);

  const activeChapterIdx = sortedChaptersAsc.findIndex((c) => c.number === activeChapter.number);
  const prevChapterObj = activeChapterIdx > 0 ? sortedChaptersAsc[activeChapterIdx - 1] : null;
  const nextChapterObj =
    activeChapterIdx >= 0 && activeChapterIdx < sortedChaptersAsc.length - 1
      ? sortedChaptersAsc[activeChapterIdx + 1]
      : null;

  const totalPages = Math.max(1, pages.length);
  const enabledSources = availableSources.filter((s) => s.available);

  const widthStyle =
    readingMode === 'double'
      ? { maxWidth: `${Math.round((1020 * zoomPercent) / 100)}px` }
      : { maxWidth: `${Math.round((672 * zoomPercent) / 100)}px` };

  if (!user && !offlineCachedBypass) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Reader for ${item.title}`}
        className="fixed inset-0 z-50 bg-[#050508]/98 backdrop-blur-2xl flex flex-col items-center justify-center p-4 animate-modal-in"
      >
        <AuthGateModal
          isOpen={true}
          targetTitle={`${item.title} — ${activeChapter.title}`}
          reason={`Sign in or create an account to read chapters of "${item.title}".`}
        />
      </div>
    );
  }

  if (!chapterAllowed && !offlineCachedBypass) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Subscription required for ${item.title}`}
        className="fixed inset-0 z-50 bg-[#050508]/95 backdrop-blur-2xl flex items-center justify-center p-4 animate-modal-in"
      >
        <div className="max-w-lg w-full rounded-3xl bg-[#0e0b16] border border-[#a855f7]/45 p-6 sm:p-8 text-center space-y-5 shadow-[0_30px_90px_rgba(0,0,0,0.95)]">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#d946ef] to-[#7c3aed] mx-auto flex items-center justify-center shadow-[0_0_30px_rgba(168,85,247,0.5)]">
            <Lock className="w-8 h-8 text-white" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#1b122c] border border-[#a855f7]/40 text-xs font-bold text-[#e9d5ff]">
              <Crown className="w-3.5 h-3.5 text-[#d946ef]" />
              <span>PAID MEMBERSHIP REQUIRED</span>
            </span>
            <h2 className="text-xl sm:text-2xl font-display font-extrabold text-white">
              Unlock Full {item.mediaType} Chapters
            </h2>
            <p className="text-xs sm:text-sm text-[#CBD0DA] leading-relaxed">
              Free Explorer allows catalog browsing and official anime trailers only. Upgrade to{' '}
              <strong className="text-white">Soraka VIP</strong> or{' '}
              <strong className="text-[#f0abfc]">Otaku Legend</strong> to read all Manga, Manhwa &
              Manhua chapters ad-free and cast to Smart TV.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="button"
              onClick={() =>
                openPricingModal(
                  `Upgrade to Soraka VIP or Otaku Legend to read "${item.title}".`,
                  'vip'
                )
              }
              className="soraka-btn-primary flex-1 py-3 px-5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 min-h-[46px]"
            >
              <Crown className="w-4 h-4" />
              <span>View Plans (From ৳199/mo)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-3 rounded-xl bg-[#161224] hover:bg-[#1f1933] border border-white/10 text-sm font-semibold text-[#CBD0DA] min-h-[46px]"
            >
              Back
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
      aria-label={`Reader for ${item.title}`}
      className="fixed inset-0 z-50 bg-[#050508] flex flex-col overflow-hidden animate-modal-in"
    >
      {/* Reader Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 sm:px-6 py-3 bg-[#0e0b16] border-b border-[#a855f7]/20">
        <div className="min-w-0 max-w-full sm:max-w-[40%]">
          <p className="text-xs text-[#9BA1AE] truncate">
            {item.origin} · {item.mediaType} · {activeChapter.language}
          </p>
          <h2 className="text-sm sm:text-base font-semibold text-[#F4F5F7] truncate flex items-center gap-2">
            <span className="truncate">{item.title} — {activeChapter.title}</span>
            {isSavedOffline && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-bold text-emerald-400 shrink-0">
                <Check className="w-2.5 h-2.5" /> Offline
              </span>
            )}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-1 bg-[#050508] rounded-xl border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setReadingMode('webtoon')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1 whitespace-nowrap transition-all ${
                readingMode === 'webtoon'
                  ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white'
                  : 'text-[#9BA1AE] hover:text-white'
              }`}
            >
              <ScrollText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Scroll</span>
            </button>
            <button
              type="button"
              onClick={() => setReadingMode('paged')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1 whitespace-nowrap transition-all ${
                readingMode === 'paged'
                  ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white'
                  : 'text-[#9BA1AE] hover:text-white'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Paged</span>
            </button>
            <button
              type="button"
              onClick={() => setReadingMode('double')}
              className={`hidden md:flex px-2.5 py-1.5 text-xs font-semibold rounded-lg items-center gap-1 whitespace-nowrap transition-all ${
                readingMode === 'double'
                  ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white'
                  : 'text-[#9BA1AE] hover:text-white'
              }`}
            >
              <BookOpenCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>2-Page</span>
            </button>
          </div>

          <button
            type="button"
            disabled={pages.length === 0 || savingOffline}
            onClick={() => void handleSaveOffline()}
            className={`px-3 py-2 text-xs font-semibold rounded-xl border flex items-center gap-1.5 whitespace-nowrap min-h-[38px] transition-colors ${
              isSavedOffline
                ? 'bg-[#a855f7]/25 border-[#a855f7]/55 text-[#f0abfc]'
                : 'bg-[#161224] hover:bg-[#1f1933] text-[#F4F5F7] border-[#a855f7]/25'
            }`}
          >
            {isSavedOffline ? (
              <Check className="w-3.5 h-3.5 text-[#d946ef]" aria-hidden="true" />
            ) : !offlineAllowed ? (
              <Lock className="w-3.5 h-3.5 text-[#d946ef]" aria-hidden="true" />
            ) : (
              <Download className="w-3.5 h-3.5 text-[#c084fc]" aria-hidden="true" />
            )}
            <span>
              {savingOffline
                ? 'Saving...'
                : isSavedOffline
                  ? 'Offline Ready'
                  : !offlineAllowed
                    ? 'Offline (Legend)'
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
                chapterNumber: activeChapter.number,
                chapterTitle: activeChapter.title,
                pageNumber: currentPage,
                pageUrls: pages.slice(0, 80),
                isPlaying: true,
              })
            }
            aria-label="Cast manga to TV or device"
            className={`px-3 py-2 text-xs font-semibold rounded-xl border flex items-center gap-1.5 whitespace-nowrap min-h-[38px] transition-colors ${
              activeCastCode
                ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-300'
                : 'bg-[#161224] hover:bg-[#1f1933] text-[#e9d5ff] border-[#a855f7]/35'
            }`}
          >
            <Cast className="w-3.5 h-3.5 text-[#d946ef]" aria-hidden="true" />
            <span>{activeCastCode ? `Cast: ${activeCastCode}` : 'TV Cast'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleBookmarkProgress()}
            className="px-3 py-2 text-xs font-medium rounded-xl bg-[#161224] hover:bg-[#1f1933] text-[#F4F5F7] border border-[#a855f7]/25 flex items-center gap-1.5 whitespace-nowrap min-h-[38px]"
          >
            <Bookmark className="w-3.5 h-3.5 text-[#d946ef]" aria-hidden="true" />
            <span>{savedNotice || 'Bookmark'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close reader"
            className="p-2 rounded-xl bg-[#161224] hover:bg-[#1f1933] text-[#F4F5F7] border border-white/[0.08] min-w-[38px] min-h-[38px] flex items-center justify-center"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Chapter Navigation, Source Switcher & Pro Reader Toolbar */}
      <div className="px-3 sm:px-6 py-2.5 bg-[#090710] border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!prevChapterObj}
            onClick={() => prevChapterObj && handleChapterChange(prevChapterObj.number)}
            aria-label="Previous chapter"
            className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#161224] hover:bg-[#221b38] text-[#F4F5F7] border border-[#a855f7]/25 disabled:opacity-40 disabled:pointer-events-none min-h-[40px] min-w-[44px] flex items-center gap-1 transition-colors"
          >
            <ChevronLeft className="w-4 h-4 text-[#c084fc]" aria-hidden="true" />
            <span>Prev Ch</span>
          </button>

          <SmartDropdown<number>
            ariaLabel="Select chapter"
            value={activeChapter.number}
            onChange={handleChapterChange}
            minMenuWidth={220}
            buttonClassName="min-h-[40px] py-1.5 max-w-[180px]"
            options={(orderedChapters.length > 0 ? orderedChapters : sortedChaptersAsc).map((ch) => ({
              value: ch.number,
              label: ch.title,
            }))}
          />

          <button
            type="button"
            disabled={!nextChapterObj}
            onClick={() => nextChapterObj && handleChapterChange(nextChapterObj.number)}
            aria-label="Next chapter"
            className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#161224] hover:bg-[#221b38] text-[#F4F5F7] border border-[#a855f7]/25 disabled:opacity-40 disabled:pointer-events-none min-h-[40px] min-w-[44px] flex items-center gap-1 transition-colors"
          >
            <span>Next Ch</span>
            <ChevronRight className="w-4 h-4 text-[#c084fc]" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setSortDesc((s) => !s)}
            aria-label="Toggle chapter sort order"
            title={sortDesc ? 'Sorted Newest First' : 'Sorted Oldest First'}
            className="px-2.5 py-1.5 text-xs rounded-xl bg-[#161224] hover:bg-[#1f1933] text-[#d8b4fe] border border-white/[0.08] min-h-[38px] flex items-center gap-1"
          >
            <ArrowDownUp className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{sortDesc ? 'Newest' : 'Oldest'}</span>
          </button>

          {enabledSources.length > 1 && (
            <SmartDropdown<'auto' | 'weebcentral' | 'mangadex' | 'mangapill' | 'mangakatana' | 'komiku'>
              ariaLabel="Switch comic source"
              value={
                sourcePref === 'auto'
                  ? ((activeSource === 'weebcentral' ||
                      activeSource === 'mangadex' ||
                      activeSource === 'mangapill' ||
                      activeSource === 'mangakatana' ||
                      activeSource === 'komiku'
                      ? activeSource
                      : 'auto') as
                      | 'auto'
                      | 'weebcentral'
                      | 'mangadex'
                      | 'mangapill'
                      | 'mangakatana'
                      | 'komiku')
                  : sourcePref
              }
              onChange={(val) => setSourcePref(val)}
              minMenuWidth={220}
              buttonClassName="min-h-[38px] py-1.5"
              options={enabledSources.map((s) => ({
                value: s.id as 'weebcentral' | 'mangadex' | 'mangapill' | 'komiku',
                label: s.label,
              }))}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Quick Chapter Search */}
          <div className="relative w-32 sm:w-40">
            <Search className="w-3.5 h-3.5 text-[#9BA1AE] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={chapterQuery}
              onChange={(e) => setChapterQuery(e.target.value)}
              placeholder="Find ch..."
              aria-label="Filter chapters"
              className="w-full pl-8 pr-2 py-1.5 bg-[#161224] text-xs text-[#F4F5F7] placeholder-[#9BA1AE] rounded-xl border border-white/[0.08] focus:outline-none focus:border-[#a855f7] min-h-[36px]"
            />
          </div>

          {/* Zoom Controls */}
          <div className="flex items-center gap-1 bg-[#161224] border border-white/[0.08] rounded-xl px-1.5 py-1">
            <button
              type="button"
              onClick={() => setZoomPercent((z) => Math.max(70, z - 15))}
              aria-label="Zoom out pages"
              className="p-1 text-[#CBD0DA] hover:text-white"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-mono-nums text-[#e9d5ff] w-10 text-center">
              {zoomPercent}%
            </span>
            <button
              type="button"
              onClick={() => setZoomPercent((z) => Math.min(145, z + 15))}
              aria-label="Zoom in pages"
              className="p-1 text-[#CBD0DA] hover:text-white"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Eye Comfort Dimmer */}
          <button
            type="button"
            onClick={() =>
              setBrightnessPercent((b) => (b === 100 ? 82 : b === 82 ? 68 : 100))
            }
            aria-label="Toggle night comfort brightness"
            className={`px-2.5 py-1.5 text-xs rounded-xl border flex items-center gap-1 min-h-[36px] ${
              brightnessPercent < 100
                ? 'bg-[#a855f7]/20 border-[#a855f7]/50 text-[#f0abfc]'
                : 'bg-[#161224] border-white/[0.08] text-[#CBD0DA] hover:text-white'
            }`}
          >
            <Moon className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="font-mono-nums">{brightnessPercent}%</span>
          </button>

          <input
            type="text"
            value={bookmarkNote}
            maxLength={BLUEPRINT_LIMITS.BOOKMARK_NOTE_MAX}
            onChange={(e) => setBookmarkNote(e.target.value)}
            placeholder="Note..."
            aria-label="Reading bookmark note"
            className="hidden lg:block w-44 bg-[#161224] text-xs text-[#F4F5F7] placeholder-[#9BA1AE] rounded-xl px-3 py-1.5 border border-white/[0.08] focus:outline-none focus:border-[#a855f7] min-h-[36px]"
          />
        </div>
      </div>

      {/* Pages Viewport */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-6">
        {loadingChapters || loadingPages ? (
          <div className="max-w-2xl mx-auto py-24 flex flex-col items-center justify-center gap-3 text-center text-sm text-[#9BA1AE]">
            <div className="w-9 h-9 rounded-full border-2 border-[#a855f7] border-t-transparent animate-spin" />
            <span>
              {loadingChapters
                ? `Resolving verified comic chapters for ${item.title}...`
                : `Loading ${activeChapter.title} pages...`}
            </span>
          </div>
        ) : pagesError || pages.length === 0 ? (
          <div className="max-w-md mx-auto my-20 p-6 rounded-2xl bg-[#0e0b16] border border-[#a855f7]/25 text-center space-y-4">
            <p className="text-sm font-semibold text-[#F4F5F7]">
              Chapter pages are temporarily unavailable on this mirror.
            </p>
            <p className="text-xs text-[#9BA1AE]">
              Tap retry below or switch between English Full-HD mirrors (WeebCentral, MangaDex HD, MangaPill).
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setPagesReloadTick((t) => t + 1)}
                className="soraka-btn-primary px-4 py-2 text-xs rounded-xl inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Retry Chapter</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setSourcePref((prev) =>
                    prev === 'weebcentral'
                      ? 'mangadex'
                      : prev === 'mangadex'
                        ? 'mangapill'
                        : 'weebcentral'
                  )
                }
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-[#161224] hover:bg-[#221b38] text-[#e9d5ff] border border-[#a855f7]/35"
              >
                Switch English Mirror
              </button>
            </div>
          </div>
        ) : readingMode === 'webtoon' ? (
          <div
            ref={webtoonContainerRef}
            className="mx-auto space-y-2 transition-all"
            style={{ ...widthStyle, filter: `brightness(${brightnessPercent}%)` }}
          >
            {pages.map((src, index) => (
              <div
                key={`${activeChapter.id}-p-${index + 1}`}
                data-page={index + 1}
                className="relative bg-[#0e0b16] rounded-xl overflow-hidden border border-white/[0.06]"
              >
                <MangaPageImage
                  src={src}
                  eager={index < 5}
                  alt={`${item.title} Chapter ${activeChapter.number} Page ${index + 1}`}
                  onClick={() => setCurrentPage(index + 1)}
                />
                <div className="px-3 py-1.5 bg-[#090710] flex items-center justify-between text-[11px] font-mono-nums text-[#9BA1AE]">
                  <span>
                    Page {index + 1} / {totalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentPage(index + 1);
                      void handleBookmarkProgress(index + 1);
                    }}
                    className="text-[#c084fc] hover:text-white hover:underline font-sans font-medium"
                  >
                    Bookmark this page
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div
            className="mx-auto flex flex-col items-center space-y-4 transition-all"
            style={{ ...widthStyle, filter: `brightness(${brightnessPercent}%)` }}
          >
            <div className="relative w-full group">
              {readingMode === 'double' && pages[currentPage] ? (
                <div className="w-full grid grid-cols-1 md:grid-cols-2 gap-3 bg-[#0e0b16] rounded-xl p-2 border border-[#a855f7]/25">
                  <div className="rounded-lg overflow-hidden">
                    <MangaPageImage
                      src={pages[currentPage - 1] || pages[0]}
                      eager
                      alt={`${item.title} Chapter ${activeChapter.number} Page ${currentPage}`}
                    />
                  </div>
                  <div className="rounded-lg overflow-hidden">
                    <MangaPageImage
                      src={pages[currentPage]}
                      eager
                      alt={`${item.title} Chapter ${activeChapter.number} Page ${currentPage + 1}`}
                    />
                  </div>
                </div>
              ) : (
                <div className="w-full bg-[#0e0b16] rounded-xl overflow-hidden border border-[#a855f7]/25">
                  <MangaPageImage
                    src={pages[currentPage - 1] || pages[0]}
                    eager
                    alt={`${item.title} Chapter ${activeChapter.number} Page ${currentPage}`}
                  />
                </div>
              )}

              {/* Floating Side Page-Turn Arrows */}
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => {
                  const next = Math.max(1, currentPage - pageStep);
                  setCurrentPage(next);
                  void handleBookmarkProgress(next);
                }}
                aria-label="Previous manga page overlay"
                className="absolute left-2 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/70 hover:bg-[#a855f7] text-white border border-white/20 backdrop-blur-md flex items-center justify-center shadow-lg disabled:opacity-0 transition-all"
              >
                <ChevronLeft className="w-6 h-6" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => {
                  const next = Math.min(totalPages, currentPage + pageStep);
                  setCurrentPage(next);
                  void handleBookmarkProgress(next);
                }}
                aria-label="Next manga page overlay"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/70 hover:bg-[#a855f7] text-white border border-white/20 backdrop-blur-md flex items-center justify-center shadow-lg disabled:opacity-0 transition-all"
              >
                <ChevronRight className="w-6 h-6" aria-hidden="true" />
              </button>
            </div>

            <div className="w-full flex items-center justify-between gap-4 bg-[#0e0b16] border border-[#a855f7]/20 rounded-xl px-4 py-3">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => {
                  const next = Math.max(1, currentPage - pageStep);
                  setCurrentPage(next);
                  void handleBookmarkProgress(next);
                }}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-[#161224] hover:bg-[#231d38] text-white border border-white/[0.1] disabled:opacity-40 min-h-[44px] min-w-[44px] flex items-center gap-1"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                <span>Previous</span>
              </button>

              <span className="text-xs font-mono-nums text-[#F4F5F7]">
                Page {currentPage}
                {readingMode === 'double' && pages[currentPage] ? `–${currentPage + 1}` : ''} / {totalPages}
              </span>

              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => {
                  const next = Math.min(totalPages, currentPage + pageStep);
                  setCurrentPage(next);
                  void handleBookmarkProgress(next);
                }}
                className="soraka-btn-primary px-4 py-2 text-xs rounded-xl disabled:opacity-40 min-h-[44px] min-w-[44px] flex items-center gap-1"
              >
                <span>Next Page</span>
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
