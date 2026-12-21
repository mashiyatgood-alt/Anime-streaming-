import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  EyeOff,
  Infinity as InfinityIcon,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  VenetianMask,
  X,
} from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { usePlatform } from '../context/PlatformContext';
import type { MediaItem } from '../types/media';
import {
  MATURE_HUB_TABS,
  MATURE_QUICK_SEARCH_SUGGESTIONS,
  canAccessMatureHub,
  isGenuineMatureHubItem,
  mergeMatureCatalogPages,
  type MatureHubTab,
  type MatureNewsCategory,
  type MatureNewsItem,
  type MatureSortOrder,
} from '../utils/matureHub';
import { AgeVerificationModal } from './AgeVerificationModal';
import { ImageSearchModal } from './ImageSearchModal';
import { MediaCard } from './MediaCard';
import { MediaPoster } from './MediaPoster';
import { SmartDropdown } from './SmartDropdown';
import { MatureOngoingReleasesSection } from './MatureOngoingReleasesSection';

import {
  applyLiveCatalogToFeed,
  type AdminCatalogOverride,
} from '../utils/adminCatalog';

interface MatureHubViewProps {
  onSelectMedia: (item: MediaItem) => void;
  onExitHub: () => void;
  liveOverrides?: Record<string, AdminCatalogOverride>;
  liveCatalogVersion?: number;
}

export function MatureHubView({
  onSelectMedia,
  onExitHub,
  liveOverrides = {},
}: MatureHubViewProps) {
  const { locale } = useI18n();
  const isBn = locale === 'bn';
  const {
    ageVerified18,
    revokeAgeVerification18,
    activeFamilyProfile,
    setMatureHubHidden,
    incognitoMode,
    setIncognitoMode,
    progress,
    registerMediaItems,
  } = usePlatform();

  const isKidsMode = Boolean(activeFamilyProfile?.kidsSafe);
  const accessState = canAccessMatureHub({ isKidsMode, ageVerified18 });

  const [tab, setTab] = useState<MatureHubTab>('anime');
  const [genre, setGenre] = useState<string>('All');
  const [sort, setSort] = useState<MatureSortOrder>('popular');
  const [items, setItems] = useState<MediaItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [sourcesQueried, setSourcesQueried] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [forceNewsRefresh, setForceNewsRefresh] = useState(false);
  const [newsUpdatedAt, setNewsUpdatedAt] = useState<string | null>(null);
  const [ageModalOpen, setAgeModalOpen] = useState(false);

  // Dedicated Mature-only Search + Image Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchResults, setSearchResults] = useState<MediaItem[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchActive, setSearchActive] = useState(false);
  const [recommendedItems, setRecommendedItems] = useState<MediaItem[]>([]);
  const [imageSearchOpen, setImageSearchOpen] = useState(false);

  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const inFlightMoreRef = useRef(false);
  const filterKeyRef = useRef('');

  const activeTabMeta = useMemo(
    () => MATURE_HUB_TABS.find((t) => t.id === tab) || MATURE_HUB_TABS[0],
    [tab]
  );

  const handleTabChange = useCallback((nextTab: MatureHubTab) => {
    setTab(nextTab);
    setGenre('All');
  }, []);

  const mapGenreToNewsCategory = useCallback((g: string): MatureNewsCategory => {
    const low = g.trim().toLowerCase();
    if (low === 'airing now') return 'airing';
    if (low === 'upcoming') return 'upcoming';
    if (low === 'fresh manga') return 'fresh_manga';
    if (low === 'fresh manhwa') return 'fresh_manhwa';
    return 'all';
  }, []);

  useEffect(() => {
    if (accessState !== 'allowed') return;
    const controller = new AbortController();
    const isNews = tab === 'news';
    const currentKey = `${tab}|${genre}|${sort}|${retryTick}`;
    filterKeyRef.current = currentKey;
    inFlightMoreRef.current = false;

    setLoading(true);
    setLoadingMore(false);
    setError(null);
    setLoadMoreError(null);
    setPage(1);
    setHasMore(true);

    const requestUrl = isNews
      ? `/api/mature-hub/news?${new URLSearchParams({
          category: mapGenreToNewsCategory(genre),
          page: '1',
          ...(forceNewsRefresh ? { refresh: '1' } : {}),
        }).toString()}`
      : `/api/mature-hub?${new URLSearchParams({
          tab,
          genre,
          sort,
          page: '1',
        }).toString()}`;

    fetch(requestUrl, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        return res.json();
      })
      .then((data) => {
        if (controller.signal.aborted || filterKeyRef.current !== currentKey) return;
        const list = Array.isArray(data?.items)
          ? (data.items as MediaItem[]).filter((it) => isGenuineMatureHubItem(it))
          : [];
        setItems(list);
        setPage(1);
        setHasMore(Boolean(data?.hasMore));
        setSourcesQueried(Array.isArray(data?.sourcesQueried) ? data.sourcesQueried : []);
        if (isNews) {
          setNewsUpdatedAt(typeof data?.updatedAt === 'string' ? data.updatedAt : new Date().toISOString());
          if (forceNewsRefresh) setForceNewsRefresh(false);
        }
        registerMediaItems(list);
      })
      .catch((err) => {
        if (controller.signal.aborted || filterKeyRef.current !== currentKey) return;
        setError(err instanceof Error ? err.message : 'Unable to load collection.');
      })
      .finally(() => {
        if (!controller.signal.aborted && filterKeyRef.current === currentKey) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [accessState, forceNewsRefresh, genre, mapGenreToNewsCategory, registerMediaItems, retryTick, sort, tab]);

  const loadNextPage = useCallback(async () => {
    if (accessState !== 'allowed' || loading || loadingMore || !hasMore || inFlightMoreRef.current) {
      return;
    }
    const requestKey = filterKeyRef.current;
    const nextPage = page + 1;
    const isNews = tab === 'news';
    inFlightMoreRef.current = true;
    setLoadingMore(true);
    setLoadMoreError(null);

    try {
      const requestUrl = isNews
        ? `/api/mature-hub/news?${new URLSearchParams({
            category: mapGenreToNewsCategory(genre),
            page: String(nextPage),
          }).toString()}`
        : `/api/mature-hub?${new URLSearchParams({
            tab,
            genre,
            sort,
            page: String(nextPage),
          }).toString()}`;
      const res = await fetch(requestUrl);
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      if (filterKeyRef.current !== requestKey) return;

      const incoming = Array.isArray(data?.items)
        ? (data.items as MediaItem[]).filter((it) => isGenuineMatureHubItem(it))
        : [];
      registerMediaItems(incoming);
      setItems((prev) => mergeMatureCatalogPages(prev, incoming).items);
      setPage(nextPage);
      setHasMore(Boolean(data?.hasMore));
    } catch (err) {
      if (filterKeyRef.current !== requestKey) return;
      setLoadMoreError(err instanceof Error ? err.message : 'Unable to load more titles.');
    } finally {
      if (filterKeyRef.current === requestKey) {
        inFlightMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [accessState, genre, hasMore, loading, loadingMore, mapGenreToNewsCategory, page, registerMediaItems, sort, tab]);

  useEffect(() => {
    if (accessState !== 'allowed' || !hasMore || loading) return;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadNextPage();
        }
      },
      { rootMargin: '750px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [accessState, hasMore, loadNextPage, loading, page]);

  // Close search dropdown on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Populate mature-only recommendations once hub opens or items load
  useEffect(() => {
    if (accessState !== 'allowed') return;
    if (items.length > 0 && recommendedItems.length === 0) {
      setRecommendedItems(items.filter((it) => isGenuineMatureHubItem(it)).slice(0, 8));
    }
  }, [accessState, items, recommendedItems.length]);

  // Debounced live mature-scoped search
  useEffect(() => {
    if (accessState !== 'allowed') return;
    const q = searchQuery.trim();
    if (!q || q.length < 2) {
      setSearchActive(false);
      setSearchResults([]);
      setSearchLoading(false);
      return;
    }
    const controller = new AbortController();
    setSearchLoading(true);
    setSearchActive(true);
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ q, tab: 'all' });
      fetch(`/api/mature-hub/search?${params.toString()}`, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : { items: [] }))
        .then((data) => {
          if (controller.signal.aborted) return;
          const list = Array.isArray(data?.items)
            ? (data.items as MediaItem[]).filter((it) => isGenuineMatureHubItem(it))
            : [];
          setSearchResults(list);
          registerMediaItems(list);
        })
        .catch(() => {
          if (!controller.signal.aborted) setSearchResults([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearchLoading(false);
        });
    }, 260);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [accessState, registerMediaItems, searchQuery]);

  const dropdownSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return recommendedItems.length > 0
        ? recommendedItems.slice(0, 6)
        : items.filter((it) => isGenuineMatureHubItem(it)).slice(0, 6);
    }
    if (searchResults.length > 0) return searchResults.slice(0, 6);
    return items
      .filter((it) => isGenuineMatureHubItem(it) && it.title.toLowerCase().includes(q))
      .slice(0, 6);
  }, [items, recommendedItems, searchQuery, searchResults]);

  const liveItems = useMemo(() => {
    if (tab === 'news') return applyLiveCatalogToFeed(items, liveOverrides, 'mature', { injectNew: false });
    const kindFilter = tab === 'anime' ? 'anime' : tab === 'manga' || tab === 'manhwa' ? 'manga' : 'all';
    return applyLiveCatalogToFeed(items, liveOverrides, 'mature', { kindFilter });
  }, [items, liveOverrides, tab]);

  const liveSearchResults = useMemo(() => {
    return applyLiveCatalogToFeed(searchResults, liveOverrides, 'mature', { injectNew: false });
  }, [searchResults, liveOverrides]);

  if (accessState === 'kids_blocked') {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 pb-28 text-center space-y-5 animate-fade-in">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-[#a855f7]/20 border border-[#a855f7]/40 flex items-center justify-center text-[#d8b4fe]">
          <ShieldCheck className="w-8 h-8" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            {isBn ? 'কিডস প্রোফাইলে এই বিভাগটি লক করা' : 'Locked in Kids Safe Mode'}
          </h1>
          <p className="text-sm text-[#9BA1AE] max-w-md mx-auto leading-relaxed">
            {isBn
              ? 'কিডস সেফ প্রোফাইল চালু থাকা অবস্থায় ১৮+ ম্যাচিউর কালেকশন অ্যাক্সেস করা যাবে না। অনুগ্রহ করে অ্যাডাল্ট প্রোফাইলে ফিরে যান।'
              : 'The discreet 18+ Mature & Late-Night Collection is unavailable while Kids Safe Mode is active. Switch to an adult profile to continue.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onExitHub}
          className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-sm font-bold text-white min-h-[42px]"
        >
          {isBn ? 'হোমপেজে ফিরে যান' : 'Return Home'}
        </button>
      </div>
    );
  }

  if (accessState === 'needs_verification') {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 pb-28 text-center space-y-6 animate-fade-in">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-center text-rose-300">
          <ShieldAlert className="w-8 h-8" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-rose-300">
            {isBn ? '১৮+ গোপন বিভাগ · নন-এক্সপ্লিসিট' : '18+ Discreet Section · Non-Explicit'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            {isBn ? 'ম্যাচিউর ও লেট-নাইট কালেকশন' : 'Mature & Late-Night Collection'}
          </h1>
          <p className="text-sm text-[#9BA1AE] max-w-lg mx-auto leading-relaxed">
            {isBn
              ? 'এটি একটি আলাদা, গোপন ও নন-এক্সপ্লিসিট ১৮+ বিভাগ (Seinen, Josei, Psychological, Thriller, Horror ও Ecchi রোমান্স)। একবার বয়স ভেরিফাই করলেই মেনুতে আনলক হবে—চাইলে যেকোনো সময় Hide করে রাখতে পারবেন।'
              : 'Access curated non-explicit mature Anime, Manga, Manhwa, Manhua, and late-night Ecchi & Romance series. This section stays hidden until you verify once, and can be hidden again anytime.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => setAgeModalOpen(true)}
            className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#d946ef] to-[#7c3aed] hover:opacity-95 text-sm font-bold text-white shadow-[0_0_24px_rgba(217,70,239,0.4)] flex items-center gap-2 min-h-[44px]"
          >
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>{isBn ? '১৮+ ভেরিফাই ও আনলক করুন' : 'Verify 18+ to Enter'}</span>
          </button>
          <button
            type="button"
            onClick={onExitHub}
            className="px-5 py-3 rounded-xl bg-[#0e0b16] hover:bg-[#191229] border border-white/[0.1] text-sm font-semibold text-[#CBD0DA] min-h-[44px]"
          >
            {isBn ? 'ফিরে যান' : 'Go Back'}
          </button>
        </div>
        <AgeVerificationModal
          isOpen={ageModalOpen}
          onClose={() => setAgeModalOpen(false)}
          onVerified={() => setMatureHubHidden(false)}
        />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-12 xl:pb-14 space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-rose-300">
            {isBn
              ? '১৮+ ভেরিফায়েড · গোপন বিভাগ · নন-এক্সপ্লিসিট'
              : '18+ Verified · Discreet Section · Non-Explicit'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F5F7] tracking-tight">
            {isBn ? 'ম্যাচিউর ও লেট-নাইট কালেকশন' : 'Mature & Late-Night Collection'}
          </h1>
          <p className="text-sm text-[#9BA1AE]">
            {isBn ? activeTabMeta.subtitleBn : activeTabMeta.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-end">
          <button
            type="button"
            onClick={() => setIncognitoMode(!incognitoMode)}
            aria-pressed={incognitoMode}
            className={`px-3.5 py-2 text-xs font-semibold rounded-xl border flex items-center gap-1.5 min-h-[40px] transition-colors ${
              incognitoMode
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30'
                : 'bg-[#0e0b16] border-white/[0.12] text-[#CBD0DA] hover:bg-[#191229] hover:border-emerald-400/40'
            }`}
          >
            <VenetianMask className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {incognitoMode
                ? isBn
                  ? 'ইনকগনিটো চালু'
                  : 'Incognito On'
                : isBn
                  ? 'ইনকগনিটো বন্ধ'
                  : 'Incognito Off'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMatureHubHidden(true);
              onExitHub();
            }}
            className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-[#0e0b16] hover:bg-[#191229] border border-white/[0.12] hover:border-[#a855f7]/45 text-[#CBD0DA] flex items-center gap-1.5 min-h-[40px] transition-colors"
          >
            <EyeOff className="w-3.5 h-3.5 text-[#c084fc]" aria-hidden="true" />
            <span>{isBn ? 'ক্যাটাগরি লুকান' : 'Hide Category'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              revokeAgeVerification18();
              onExitHub();
            }}
            className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-200 flex items-center gap-1.5 min-h-[40px] transition-colors"
          >
            <Lock className="w-3.5 h-3.5 text-rose-300" aria-hidden="true" />
            <span>{isBn ? '১৮+ লক' : 'Lock 18+'}</span>
          </button>
        </div>
      </div>

      {/* Live Incognito Notice Banner */}
      {incognitoMode && (
        <div className="rounded-2xl bg-emerald-500/10 border border-emerald-400/35 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-emerald-100">
          <div className="flex items-center gap-2.5">
            <VenetianMask className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
            <span>
              {isBn
                ? 'ইনকগনিটো মোড চালু আছে: আপনি যা দেখবেন, পড়বেন বা সার্চ করবেন তা ব্রাউজ হিস্ট্রি বা লাইব্রেরিতে সেভ হবে না।'
                : 'Incognito mode is active: views, reading progress, searches, and library changes are not saved.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIncognitoMode(false)}
            className="text-emerald-200 hover:text-white underline font-semibold self-start sm:self-auto shrink-0"
          >
            {isBn ? 'বন্ধ করুন' : 'Turn off'}
          </button>
        </div>
      )}

      {/* Dedicated Mature-Only Search Bar with Recommendations & Image Search */}
      <div ref={searchContainerRef} className="relative z-30">
        <div className="flex items-center gap-2 p-1.5 rounded-2xl bg-[#0e0b16] border border-[#d946ef]/35 focus-within:border-[#d946ef] focus-within:shadow-[0_0_24px_rgba(217,70,239,0.2)] transition-all">
          <Search className="w-4 h-4 text-[#d946ef] ml-2.5 shrink-0" aria-hidden="true" />
          <input
            type="text"
            inputMode="search"
            value={searchQuery}
            onFocus={() => setSearchFocused(true)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchFocused(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setSearchFocused(false);
            }}
            placeholder={
              isBn
                ? 'ম্যাচিউর অ্যানিমে, মাঙ্গা বা মানহোয়া খুঁজুন (যেমন: High School DxD, Prison School)...'
                : 'Search mature anime, manga, or manhwa (e.g. High School DxD, Prison School)...'
            }
            aria-label={isBn ? 'ম্যাচিউর কালেকশনে সার্চ করুন' : 'Search mature collection'}
            className="flex-1 bg-transparent text-sm text-white placeholder-[#7c7894] focus:outline-none py-2 min-w-0"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSearchActive(false);
                setSearchResults([]);
              }}
              aria-label={isBn ? 'সার্চ মুছুন' : 'Clear search'}
              className="p-2 rounded-xl text-[#9BA1AE] hover:text-white hover:bg-white/[0.08] transition-colors shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setImageSearchOpen(true)}
            title={isBn ? 'স্ক্রিনশট বা ছবি দিয়ে খুঁজুন' : 'Search by screenshot or image'}
            aria-label={isBn ? 'ছবি দিয়ে অ্যানিমে খুঁজুন' : 'Search by image'}
            className="soraka-swatch-preserve px-3 py-2 rounded-xl bg-gradient-to-r from-[#a21caf] to-[#6d28d9] hover:from-[#c026d3] hover:to-[#7c3aed] border border-[#f0abfc]/60 text-xs font-bold text-white flex items-center gap-1.5 min-h-[38px] shrink-0 transition-colors shadow-[0_2px_12px_rgba(162,28,175,0.35)]"
          >
            <Camera className="w-4 h-4 text-white" aria-hidden="true" />
            <span className="hidden sm:inline">{isBn ? 'ছবি সার্চ' : 'Image'}</span>
          </button>
        </div>

        {/* Instant Mature-Only Recommendations Dropdown */}
        {searchFocused && (
          <div className="soraka-swatch-preserve absolute left-0 right-0 mt-2 rounded-2xl bg-[#0b0712] border border-[#a855f7]/55 shadow-[0_28px_80px_rgba(0,0,0,0.96)] p-3 sm:p-4 space-y-3 z-40">
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-[#d8b4fe]">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#d946ef]" aria-hidden="true" />
                <span>
                  {searchQuery.trim().length >= 2
                    ? isBn
                      ? 'ম্যাচিউর সার্চ রেজাল্ট'
                      : 'Mature Search Matches'
                    : isBn
                      ? 'রিকমেন্ডেড ম্যাচিউর টাইটেল (নন-এক্সপ্লিসিট)'
                      : 'Recommended Mature Titles (Non-Explicit)'}
                </span>
              </span>
              {searchLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#d946ef]" />}
            </div>

            {/* Quick Mature Keyword Chips */}
            <div className="flex flex-wrap gap-1.5">
              {MATURE_QUICK_SEARCH_SUGGESTIONS.slice(0, 8).map((term) => (
                <button
                  key={term}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setSearchQuery(term);
                    setSearchFocused(false);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#1a132b] hover:bg-[#2a1d44] border border-[#a855f7]/35 text-[11px] font-semibold text-[#e9d5ff] transition-colors"
                >
                  {term}
                </button>
              ))}
            </div>

            {/* Poster Recommendations */}
            {dropdownSuggestions.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {dropdownSuggestions.map((item) => (
                  <button
                    key={`sug-${item.id}`}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setSearchFocused(false);
                      onSelectMedia(item);
                    }}
                    className="flex items-center gap-3 p-2 rounded-xl bg-[#161024] hover:bg-[#23193b] border border-white/[0.06] hover:border-[#d946ef]/50 text-left transition-all"
                  >
                    <div className="w-10 h-14 rounded-lg overflow-hidden shrink-0 bg-[#141022]">
                      <MediaPoster
                        src={item.coverUrl}
                        alt={item.title}
                        title={item.title}
                        mediaType={item.mediaType}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-xs font-bold text-white truncate">{item.title}</p>
                      <p className="text-[11px] text-[#9BA1AE] truncate">
                        {item.mediaType} · {item.genres.slice(0, 2).join(', ')}
                      </p>
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#f0abfc]">
                        <Star className="w-3 h-3 fill-[#d946ef] text-[#d946ef]" aria-hidden="true" />
                        {(item.rating || 0).toFixed(1)}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            ) : !searchLoading && searchQuery.trim().length >= 2 ? (
              <p className="text-xs text-[#9BA1AE] py-2 text-center">
                {isBn
                  ? 'এই নামে কোনো নন-এক্সপ্লিসিট ম্যাচিউর টাইটেল পাওয়া যায়নি।'
                  : 'No non-explicit mature titles matched that search.'}
              </p>
            ) : null}
          </div>
        )}
      </div>

      {/* Sub-Tabs */}
      <div
        role="tablist"
        aria-label="Mature hub sections"
        className="flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap items-center gap-1.5 sm:gap-2 p-1.5 soraka-glass-panel rounded-2xl w-full sm:w-fit max-w-full"
      >
        {MATURE_HUB_TABS.map((t) => {
          const isActive = t.id === tab;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleTabChange(t.id)}
              className={`px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl transition-all whitespace-nowrap shrink-0 min-h-[38px] sm:min-h-[40px] active:scale-95 ${
                isActive
                  ? 'soraka-btn-primary text-white'
                  : 'text-[#A6ACBA] hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              {isBn ? t.labelBn : t.label}
            </button>
          );
        })}
      </div>

      {/* Live Ongoing Releases Section (always visible like Anime Home & Manga Home) */}
      {!searchActive && tab !== 'news' && (
        <MatureOngoingReleasesSection
          activeTab={tab}
          isBn={isBn}
          progress={progress}
          liveOverrides={liveOverrides}
          onSelectMedia={onSelectMedia}
          onOpenFullNews={() => handleTabChange('news')}
          onRegisterItems={registerMediaItems}
        />
      )}

      {/* Genre Strip + Sort Dropdown (or Live News Refresh Bar) */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div role="group" aria-label={tab === 'news' ? 'News category filter' : 'Mature genre filter'} className="flex flex-wrap items-center gap-1.5">
          {activeTabMeta.genres.map((g) => {
            const isSelected = genre.toLowerCase() === g.toLowerCase();
            return (
              <button
                key={g}
                type="button"
                onClick={() => setGenre(g)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors min-h-[34px] ${
                  isSelected
                    ? 'bg-[#a855f7]/25 border-[#d946ef]/60 text-white'
                    : 'bg-[#0e0b16] border-white/[0.08] text-[#9BA1AE] hover:text-white hover:border-[#a855f7]/40'
                }`}
              >
                {g}
              </button>
            );
          })}
        </div>

        {tab === 'news' ? (
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              setForceNewsRefresh(true);
              setRetryTick((t) => t + 1);
            }}
            className="soraka-swatch-preserve px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#a21caf] to-[#6d28d9] hover:from-[#c026d3] hover:to-[#7c3aed] border border-[#f0abfc]/45 text-xs font-bold text-white inline-flex items-center gap-1.5 min-h-[38px] self-start md:self-auto disabled:opacity-60 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{isBn ? 'লাইভ আপডেট রিফ্রেশ' : 'Refresh Live Feed'}</span>
          </button>
        ) : (
          <SmartDropdown<MatureSortOrder>
            ariaLabel="Sort mature catalog"
            value={sort}
            onChange={setSort}
            minMenuWidth={180}
            buttonClassName="min-h-[38px]"
            options={[
              { value: 'popular', label: isBn ? 'সবচেয়ে জনপ্রিয়' : 'Most Popular' },
              { value: 'rating', label: isBn ? 'সেরা রেটিং' : 'Top Rated' },
              { value: 'newest', label: isBn ? 'নতুন আগে' : 'Newest First' },
            ]}
          />
        )}
      </div>

      {/* Results Meta */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9BA1AE]">
        <span className="font-semibold text-[#e9d5ff] inline-flex items-center gap-1.5">
          <InfinityIcon className="w-3.5 h-3.5 text-[#d946ef]" aria-hidden="true" />
          <span>
            {loading
              ? isBn
                ? tab === 'news'
                  ? 'লাইভ রিলিজ ও নিউজ আনা হচ্ছে...'
                  : 'লোড হচ্ছে...'
                : tab === 'news'
                  ? 'Fetching live releases & news...'
                  : 'Loading collection...'
              : tab === 'news'
                ? isBn
                  ? `${items.length}টি নতুন রিলিজ ও নিউজ লোড হয়েছে · পেজ ${page}${newsUpdatedAt ? ` · আপডেট: ${new Date(newsUpdatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}`
                  : `${items.length} Live Releases Loaded · Page ${page}${newsUpdatedAt ? ` · Synced ${new Date(newsUpdatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}`
                : isBn
                  ? `${items.length}টি টাইটেল লোড হয়েছে · পেজ ${page}`
                  : `${items.length} Titles Loaded · Page ${page}`}
          </span>
        </span>
        {sourcesQueried.length > 0 && (
          <span className="truncate">{sourcesQueried.join(' · ')}</span>
        )}
      </div>

      {/* Search Mode Results View */}
      {searchActive && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs sm:text-sm font-semibold text-[#e9d5ff]">
              {searchLoading
                ? isBn
                  ? 'ম্যাচিউর ক্যাটালগে খোঁজা হচ্ছে...'
                  : 'Searching mature catalog...'
                : isBn
                  ? `"${searchQuery}" এর জন্য ${searchResults.length}টি রেজাল্ট`
                  : `${searchResults.length} mature results for "${searchQuery}"`}
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSearchActive(false);
                setSearchResults([]);
              }}
              className="text-xs font-semibold text-[#f0abfc] hover:text-white underline"
            >
              {isBn ? 'সব কালেকশনে ফিরে যান' : 'Back to full collection'}
            </button>
          </div>

          {searchLoading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="space-y-2 animate-pulse">
                  <div className="aspect-[2/3] rounded-2xl bg-[#161224] border border-white/[0.06]" />
                  <div className="h-3 w-3/4 rounded bg-[#161224]" />
                </div>
              ))}
            </div>
          ) : liveSearchResults.length === 0 ? (
            <div className="rounded-2xl bg-[#0e0b16] border border-white/[0.08] p-8 text-center space-y-2">
              <p className="text-sm text-[#CBD0DA]">
                {isBn
                  ? 'এই সার্চে কোনো নন-এক্সপ্লিসিট ম্যাচিউর টাইটেল পাওয়া যায়নি। অন্য নাম বা ছবি সার্চ ব্যবহার করে দেখুন।'
                  : 'No non-explicit mature titles matched. Try another title or use Image Search.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
              {liveSearchResults.map((item) => (
                <MediaCard
                  key={`sr-${item.id}`}
                  item={item}
                  progress={progress[item.id]}
                  onSelect={onSelectMedia}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Grid / Loading / Error / Empty */}
      {!searchActive && (loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="space-y-2 animate-pulse">
              <div className="aspect-[2/3] rounded-2xl bg-[#161224] border border-white/[0.06]" />
              <div className="h-3 w-3/4 rounded bg-[#161224]" />
              <div className="h-2.5 w-1/2 rounded bg-[#161224]" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl bg-[#0e0b16] border border-red-500/35 p-8 text-center space-y-3">
          <p className="text-sm text-red-200">{error}</p>
          <button
            type="button"
            onClick={() => setRetryTick((t) => t + 1)}
            className="px-4 py-2 rounded-xl bg-[#a855f7]/25 hover:bg-[#a855f7]/40 border border-[#a855f7]/40 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isBn ? 'আবার চেষ্টা করুন' : 'Retry'}</span>
          </button>
        </div>
      ) : liveItems.length === 0 ? (
        <div className="rounded-2xl bg-[#0e0b16] border border-white/[0.08] p-10 text-center space-y-3">
          <p className="text-sm text-[#CBD0DA]">
            {isBn
              ? 'এই ফিল্টারে কোনো টাইটেল পাওয়া যায়নি।'
              : 'No titles matched this genre filter.'}
          </p>
          <button
            type="button"
            onClick={() => setGenre('All')}
            className="px-4 py-2 rounded-xl bg-[#a855f7]/20 hover:bg-[#a855f7]/35 border border-[#a855f7]/40 text-xs font-semibold text-[#e9d5ff]"
          >
            {isBn ? 'সব জনরা দেখুন' : 'Reset Genre Filter'}
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {liveItems.map((item) => {
              const newsItem = tab === 'news' ? (item as MatureNewsItem) : null;
              const badgeColorClass =
                newsItem?.newsCategory === 'airing'
                  ? 'bg-emerald-600/95 border-emerald-300/60 text-white'
                  : newsItem?.newsCategory === 'upcoming'
                    ? 'bg-amber-600/95 border-amber-300/60 text-white'
                    : newsItem?.newsCategory === 'fresh_manhwa'
                      ? 'bg-fuchsia-700/95 border-fuchsia-300/60 text-white'
                      : 'bg-violet-700/95 border-violet-300/60 text-white';
              return (
                <div key={item.id} className="relative flex flex-col gap-1.5">
                  {newsItem?.newsBadge && (
                    <div className="flex items-center justify-between gap-1 px-0.5">
                      <span
                        className={`soraka-swatch-preserve inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase tracking-wider shadow-sm ${badgeColorClass}`}
                      >
                        {isBn ? newsItem.newsBadgeBn || newsItem.newsBadge : newsItem.newsBadge}
                      </span>
                      {newsItem.releaseDate && (
                        <span className="text-[10px] font-medium text-[#CBD0DA] tabular-nums truncate">
                          {newsItem.releaseDate}
                        </span>
                      )}
                    </div>
                  )}
                  <MediaCard
                    item={item}
                    progress={progress[item.id]}
                    onSelect={onSelectMedia}
                  />
                </div>
              );
            })}
          </div>

          {/* Infinite Scroll Sentinel & Load More Fallback */}
          <div ref={sentinelRef} className="pt-2 flex flex-col items-center justify-center gap-3">
            {loadMoreError && (
              <p role="alert" className="text-xs text-red-200">
                {loadMoreError}
              </p>
            )}
            {hasMore ? (
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void loadNextPage()}
                className="px-6 py-2.5 rounded-xl bg-[#0e0b16] hover:bg-[#191229] border border-[#a855f7]/35 hover:border-[#d946ef]/60 text-xs sm:text-sm font-semibold text-[#e9d5ff] inline-flex items-center gap-2 min-h-[42px] disabled:opacity-65 transition-colors"
              >
                {loadingMore ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#d946ef]" aria-hidden="true" />
                    <span>{isBn ? 'আরও টাইটেল লোড হচ্ছে...' : 'Loading more titles...'}</span>
                  </>
                ) : (
                  <>
                    <InfinityIcon className="w-4 h-4 text-[#d946ef]" aria-hidden="true" />
                    <span>
                      {loadMoreError
                        ? isBn
                          ? 'আবার লোড করুন'
                          : 'Retry Loading More'
                        : isBn
                          ? 'আরও টাইটেল লোড করুন'
                          : 'Load More Titles'}
                    </span>
                  </>
                )}
              </button>
            ) : (
              <p className="text-xs text-[#9BA1AE]">
                {isBn
                  ? `সব ${items.length}টি টাইটেল লোড সম্পন্ন হয়েছে।`
                  : `All ${items.length} available titles loaded.`}
              </p>
            )}
          </div>
        </div>
      ))}

      <ImageSearchModal
        isOpen={imageSearchOpen}
        onClose={() => setImageSearchOpen(false)}
        catalog={items}
        includeAdult={false}
        isBn={isBn}
        onSelectMedia={(media) => {
          setImageSearchOpen(false);
          onSelectMedia(media);
        }}
        onSearchTitle={(title) => {
          setImageSearchOpen(false);
          setSearchQuery(title);
          setSearchFocused(false);
        }}
      />
    </div>
  );
}
