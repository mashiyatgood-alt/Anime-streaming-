import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Radio, RefreshCw } from 'lucide-react';
import type { MediaItem, ProgressEntry } from '../types/media';
import {
  applyLiveCatalogToFeed,
  type AdminCatalogOverride,
} from '../utils/adminCatalog';
import {
  isGenuineMatureHubItem,
  type MatureHubTab,
  type MatureNewsCategory,
  type MatureNewsItem,
} from '../utils/matureHub';
import { MediaCard } from './MediaCard';

interface MatureOngoingBuckets {
  airing: MatureNewsItem[];
  upcoming: MatureNewsItem[];
  freshManga: MatureNewsItem[];
  freshManhwa: MatureNewsItem[];
}

interface MatureOngoingReleasesSectionProps {
  activeTab: MatureHubTab;
  isBn: boolean;
  progress: Record<string, ProgressEntry>;
  liveOverrides: Record<string, AdminCatalogOverride>;
  onSelectMedia: (item: MediaItem) => void;
  onOpenFullNews: () => void;
  onRegisterItems: (items: MediaItem[]) => void;
}

const POLL_INTERVAL_MS = 3 * 60 * 1000;

const FILTER_OPTIONS: Array<{
  id: MatureNewsCategory;
  label: string;
  labelBn: string;
}> = [
  { id: 'all', label: 'All Live', labelBn: 'সব লাইভ' },
  { id: 'airing', label: 'Airing Anime', labelBn: 'চলমান অ্যানিমে' },
  { id: 'fresh_manga', label: 'Fresh Manga', labelBn: 'নতুন মাঙ্গা' },
  { id: 'fresh_manhwa', label: 'Fresh Manhwa', labelBn: 'নতুন মানহোয়া' },
  { id: 'upcoming', label: 'Upcoming', labelBn: 'আসছে' },
];

export const MatureOngoingReleasesSection = memo(function MatureOngoingReleasesSection({
  activeTab,
  isBn,
  progress,
  liveOverrides,
  onSelectMedia,
  onOpenFullNews,
  onRegisterItems,
}: MatureOngoingReleasesSectionProps) {
  const [filter, setFilter] = useState<MatureNewsCategory>('all');
  const [allItems, setAllItems] = useState<MatureNewsItem[]>([]);
  const [buckets, setBuckets] = useState<MatureOngoingBuckets>({
    airing: [],
    upcoming: [],
    freshManga: [],
    freshManhwa: [],
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const userChoseFilterRef = useRef(false);

  // Sync default filter subtly with active hub tab until the user manually picks a pill
  useEffect(() => {
    if (userChoseFilterRef.current) return;
    if (activeTab === 'anime') setFilter('airing');
    else if (activeTab === 'manga') setFilter('fresh_manga');
    else if (activeTab === 'manhwa') setFilter('fresh_manhwa');
    else setFilter('all');
  }, [activeTab]);

  const fetchLiveReleases = useCallback(
    async (force = false, silent = false) => {
      if (!silent) {
        if (force) setRefreshing(true);
        else setLoading(true);
      }
      try {
        const res = await fetch(
          force ? '/api/mature-hub/news?category=all&page=1&refresh=1' : '/api/mature-hub/news?category=all&page=1'
        );
        if (!res.ok) return;
        const data = await res.json();
        const incoming: MatureNewsItem[] = Array.isArray(data?.items)
          ? (data.items as MatureNewsItem[]).filter((it) => isGenuineMatureHubItem(it))
          : [];
        const rawBuckets = data?.buckets || {};
        const nextBuckets: MatureOngoingBuckets = {
          airing: Array.isArray(rawBuckets.airing)
            ? rawBuckets.airing.filter((it: MatureNewsItem) => isGenuineMatureHubItem(it))
            : incoming.filter((it) => it.newsCategory === 'airing'),
          upcoming: Array.isArray(rawBuckets.upcoming)
            ? rawBuckets.upcoming.filter((it: MatureNewsItem) => isGenuineMatureHubItem(it))
            : incoming.filter((it) => it.newsCategory === 'upcoming'),
          freshManga: Array.isArray(rawBuckets.freshManga)
            ? rawBuckets.freshManga.filter((it: MatureNewsItem) => isGenuineMatureHubItem(it))
            : incoming.filter((it) => it.newsCategory === 'fresh_manga'),
          freshManhwa: Array.isArray(rawBuckets.freshManhwa)
            ? rawBuckets.freshManhwa.filter((it: MatureNewsItem) => isGenuineMatureHubItem(it))
            : incoming.filter((it) => it.newsCategory === 'fresh_manhwa'),
        };

        setAllItems(incoming);
        setBuckets(nextBuckets);
        setUpdatedAt(typeof data?.updatedAt === 'string' ? data.updatedAt : new Date().toISOString());

        const toRegister = [
          ...incoming,
          ...nextBuckets.airing,
          ...nextBuckets.upcoming,
          ...nextBuckets.freshManga,
          ...nextBuckets.freshManhwa,
        ];
        if (toRegister.length > 0) {
          onRegisterItems(toRegister);
        }
      } catch {
        // Keep previous live snapshot cleanly on transient network errors
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onRegisterItems]
  );

  // Initial fetch + silent real-time auto-polling while tab is visible
  useEffect(() => {
    void fetchLiveReleases(false, false);
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void fetchLiveReleases(true, true);
      }
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [fetchLiveReleases]);

  const visibleItems = useMemo(() => {
    let source: MatureNewsItem[];
    if (filter === 'airing') source = buckets.airing;
    else if (filter === 'fresh_manga') source = buckets.freshManga;
    else if (filter === 'fresh_manhwa') source = buckets.freshManhwa;
    else if (filter === 'upcoming') source = buckets.upcoming;
    else source = allItems;

    // Graceful fallback if a single bucket temporarily came back empty
    if (source.length === 0 && allItems.length > 0) {
      source = allItems;
    }

    return applyLiveCatalogToFeed(source, liveOverrides, 'mature', {
      injectNew: false,
    }).slice(0, 12) as MatureNewsItem[];
  }, [allItems, buckets, filter, liveOverrides]);

  const getCountFor = (cat: MatureNewsCategory) => {
    if (cat === 'airing') return buckets.airing.length;
    if (cat === 'fresh_manga') return buckets.freshManga.length;
    if (cat === 'fresh_manhwa') return buckets.freshManhwa.length;
    if (cat === 'upcoming') return buckets.upcoming.length;
    return allItems.length;
  };

  return (
    <section
      aria-label={isBn ? 'ম্যাচিউর চলমান লাইভ রিলিজ' : 'Ongoing Live Mature Releases'}
      className="space-y-4 border-b border-white/[0.08] pb-7"
    >
      {/* Editorial Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="soraka-section-bar" aria-hidden="true" />
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-nums font-bold uppercase tracking-[0.16em] text-emerald-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="relative flex h-2 w-2" aria-hidden="true">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                </span>
                <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isBn ? 'লাইভ চলমান আপডেট' : 'LIVE ONGOING FEED'}</span>
              </span>
              {updatedAt && (
                <>
                  <span aria-hidden="true" className="text-white/25">·</span>
                  <span className="text-[#9BA1AE] font-medium normal-case tracking-normal">
                    {isBn
                      ? `সিঙ্ক: ${new Date(updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                      : `Synced ${new Date(updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
                  </span>
                </>
              )}
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F5F7] tracking-tight">
              {isBn ? 'চলমান ও লাইভ রিলিজ (১৮+)' : 'Ongoing Live Releases'}
            </h2>
            <p className="text-xs sm:text-sm text-[#9BA1AE]">
              {isBn
                ? 'এই মুহূর্তে চলমান ম্যাচিউর অ্যানিমে, নতুন মাঙ্গা ও মানহোয়া চ্যাপ্টার সরাসরি লাইভ আপডেট হচ্ছে।'
                : 'Currently airing mature anime episodes and freshly updated manga & manhwa chapters, synced live.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto shrink-0">
          <div className="hidden sm:flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollRef.current?.scrollBy({ left: -540, behavior: 'smooth' })}
              aria-label={isBn ? 'বামে স্ক্রল করুন' : 'Scroll ongoing releases left'}
              className="w-8 h-8 rounded-full soraka-btn-glass flex items-center justify-center"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => scrollRef.current?.scrollBy({ left: 540, behavior: 'smooth' })}
              aria-label={isBn ? 'ডানে স্ক্রল করুন' : 'Scroll ongoing releases right'}
              className="w-8 h-8 rounded-full soraka-btn-glass flex items-center justify-center"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            disabled={loading || refreshing}
            onClick={() => void fetchLiveReleases(true, false)}
            aria-label={isBn ? 'লাইভ রিলিজ রিফ্রেশ করুন' : 'Refresh ongoing live releases'}
            className="soraka-btn-glass px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 min-h-[36px] disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span className="hidden sm:inline">{isBn ? 'রিফ্রেশ' : 'Sync'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenFullNews}
            className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[var(--soraka-accent-2)] hover:text-white transition-colors px-2 py-1.5 whitespace-nowrap"
          >
            <span>{isBn ? 'সব লাইভ' : 'View All'}</span>
            <ArrowRight className="w-3.5 h-3.5 soraka-link-arrow" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Category Filter Strip */}
      <div
        role="tablist"
        aria-label={isBn ? 'চলমান রিলিজ ফিল্টার' : 'Filter ongoing live releases'}
        className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
      >
        {FILTER_OPTIONS.map((opt) => {
          const isActive = filter === opt.id;
          const count = getCountFor(opt.id);
          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                userChoseFilterRef.current = true;
                setFilter(opt.id);
              }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-all active:scale-95 min-h-[34px] ${
                isActive
                  ? 'soraka-btn-primary text-white'
                  : 'bg-white/[0.04] hover:bg-white/[0.09] text-[#A6ACBA] hover:text-white ring-1 ring-white/[0.07]'
              }`}
            >
              <span>{isBn ? opt.labelBn : opt.label}</span>
              {count > 0 && (
                <span
                  className={`font-mono-nums text-[10px] ${
                    isActive ? 'text-white/90' : 'text-[#7F8696]'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Live Ongoing Cards Rail */}
      {loading && visibleItems.length === 0 ? (
        <div className="flex gap-4 overflow-hidden">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="w-[156px] sm:w-[184px] shrink-0 aspect-[3/4] rounded-2xl soraka-skeleton"
            />
          ))}
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="soraka-surface-card rounded-2xl p-6 text-center text-xs sm:text-sm text-[#9BA1AE]">
          {isBn
            ? 'এই মুহূর্তে কোনো লাইভ রিলিজ পাওয়া যায়নি। রিফ্রেশ করে আবার চেষ্টা করুন।'
            : 'No live releases available right now. Tap Sync to check again.'}
        </div>
      ) : (
        <div
          ref={scrollRef}
          className="flex items-stretch gap-4 sm:gap-5 overflow-x-auto pb-2 snap-x snap-mandatory no-scrollbar"
        >
          {visibleItems.map((item, idx) => {
            const badgeColor =
              item.newsCategory === 'airing'
                ? 'bg-emerald-600/95 text-white'
                : item.newsCategory === 'upcoming'
                  ? 'bg-amber-600/95 text-white'
                  : item.newsCategory === 'fresh_manhwa'
                    ? 'bg-fuchsia-700/95 text-white'
                    : 'bg-violet-700/95 text-white';

            return (
              <div
                key={`live-ongoing-${item.id}`}
                className="w-[156px] sm:w-[184px] shrink-0 snap-start flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-1 px-0.5 text-[10px]">
                  <span
                    className={`soraka-swatch-preserve inline-flex items-center px-1.5 py-0.5 rounded font-extrabold uppercase tracking-wider ${badgeColor}`}
                  >
                    {isBn ? item.newsBadgeBn || item.newsBadge : item.newsBadge}
                  </span>
                  {item.releaseDate && (
                    <span className="font-mono-nums text-[#9BA1AE] truncate">
                      {item.releaseDate}
                    </span>
                  )}
                </div>
                <MediaCard
                  item={item}
                  index={idx}
                  progress={progress[item.id]}
                  onSelect={onSelectMedia}
                />
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
});
