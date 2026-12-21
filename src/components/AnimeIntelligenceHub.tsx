import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
  BookOpen,
  CalendarDays,
  Compass,
  ExternalLink,
  Flame,
  HelpCircle,
  Lightbulb,
  Megaphone,
  Play,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import type { MediaItem } from '../types/media';
import type {
  AnimeNewsArticle,
  AnimeNewsCategory,
} from '../utils/animeIntelligence';
import { MediaPoster } from './MediaPoster';

interface AnimeIntelligenceHubProps {
  onOpenTitle: (titleQuery: string) => void;
  onSelectMedia: (item: MediaItem) => void;
}

interface IntelligencePayload {
  updatedAtMs: number;
  articles: AnimeNewsArticle[];
  upcomingHighlights: MediaItem[];
  liveSources?: string[];
  isRealtime?: boolean;
}

export function AnimeIntelligenceHub({ onOpenTitle, onSelectMedia }: AnimeIntelligenceHubProps) {
  const { locale } = useI18n();
  const [payload, setPayload] = useState<IntelligencePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeCategory, setActiveCategory] = useState<AnimeNewsCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedArticle, setSelectedArticle] = useState<AnimeNewsArticle | null>(null);
  const [pollVotes, setPollVotes] = useState<Record<string, 'A' | 'B'>>({});
  const [ttsSpeaking, setTtsSpeaking] = useState(false);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());
  const modalScrollRef = useRef<HTMLDivElement | null>(null);
  const modalOverlayRef = useRef<HTMLDivElement | null>(null);

  const fetchHubData = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await fetch(`/api/news-pulse${forceRefresh ? '?refresh=1' : ''}`);
      if (res.ok) {
        const data = (await res.json()) as IntelligencePayload;
        setPayload(data);
        setNowTickMs(Date.now());
      }
    } catch {
      // Retain existing state on network hiccup
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchHubData(false);
    // 90-second real-time live refresh
    const autoSyncTimer = window.setInterval(() => {
      void fetchHubData(true);
    }, 90 * 1000);
    const clockTick = window.setInterval(() => {
      setNowTickMs(Date.now());
    }, 15 * 1000);
    return () => {
      window.clearInterval(autoSyncTimer);
      window.clearInterval(clockTick);
    };
  }, [fetchHubData]);

  useLayoutEffect(() => {
    if (selectedArticle) {
      if (modalScrollRef.current) {
        modalScrollRef.current.scrollTop = 0;
        modalScrollRef.current.focus({ preventScroll: true });
      }
      if (modalOverlayRef.current) {
        modalOverlayRef.current.scrollTop = 0;
      }
    }
  }, [selectedArticle]);

  useEffect(() => {
    if (!selectedArticle) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedArticle(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [selectedArticle]);

  const relativeUpdatedLabel = useMemo(() => {
    if (!payload?.updatedAtMs) return locale === 'bn' ? 'লাইভ সিঙ্ক হচ্ছে...' : 'Syncing live...';
    const diffSec = Math.max(0, Math.floor((nowTickMs - payload.updatedAtMs) / 1000));
    if (diffSec < 30) return locale === 'bn' ? 'এইমাত্র আপডেট হয়েছে' : 'Updated just now';
    if (diffSec < 60) return locale === 'bn' ? `${diffSec} সেকেন্ড আগে আপডেট` : `Updated ${diffSec}s ago`;
    const mins = Math.floor(diffSec / 60);
    return locale === 'bn' ? `${mins} মিনিট আগে আপডেট` : `Updated ${mins}m ago`;
  }, [locale, nowTickMs, payload?.updatedAtMs]);

  const categories: Array<{
    id: AnimeNewsCategory;
    label: string;
    icon: typeof Sparkles;
  }> = [
    { id: 'all', label: locale === 'bn' ? 'সব আপডেট ও ফ্যাক্ট' : 'All Intel', icon: Sparkles },
    { id: 'updates', label: locale === 'bn' ? 'অ্যানিমে আপডেট' : 'Anime Updates', icon: Megaphone },
    { id: 'news', label: locale === 'bn' ? 'তাজা নিউজ' : 'Anime News', icon: Flame },
    { id: 'events', label: locale === 'bn' ? 'এক্সক্লুসিভ ইভেন্ট' : 'Anime Events', icon: CalendarDays },
    { id: 'facts', label: locale === 'bn' ? 'অজানা ফ্যাক্টস' : 'Anime Facts', icon: Lightbulb },
    { id: 'myths', label: locale === 'bn' ? 'মিথ ও গুঞ্জন' : 'Anime Myths', icon: HelpCircle },
    { id: 'theories', label: locale === 'bn' ? 'কনস্পিরেসি থিওরি' : 'Theories', icon: Compass },
  ];

  const articles = payload?.articles || [];
  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return articles.filter((art) => {
      if (activeCategory !== 'all' && art.category !== activeCategory) return false;
      if (!q) return true;
      return (
        art.title.toLowerCase().includes(q) ||
        art.titleBn.toLowerCase().includes(q) ||
        art.hook.toLowerCase().includes(q) ||
        art.summary.toLowerCase().includes(q) ||
        art.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [activeCategory, articles, searchQuery]);

  const featuredArticle = filteredArticles[0] || null;
  const gridArticles = featuredArticle ? filteredArticles.slice(1) : [];

  const getCategoryBadge = (cat: AnimeNewsCategory) => {
    switch (cat) {
      case 'updates':
        return locale === 'bn' ? 'অ্যানিমে আপডেট' : 'Anime Update';
      case 'news':
        return locale === 'bn' ? 'তাজা নিউজ' : 'Anime News';
      case 'events':
        return locale === 'bn' ? 'এক্সক্লুসিভ ইভেন্ট' : 'Anime Event';
      case 'facts':
        return locale === 'bn' ? 'অজানা ফ্যাক্ট' : 'Anime Fact';
      case 'myths':
        return locale === 'bn' ? 'মিথ বা গুঞ্জন' : 'Anime Myth';
      case 'theories':
        return locale === 'bn' ? 'কনস্পিরেসি থিওরি' : 'Conspiracy Theory';
      default:
        return locale === 'bn' ? 'ইনসাইট' : 'Intelligence';
    }
  };

  const handleSpeakText = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (ttsSpeaking) {
      window.speechSynthesis.cancel();
      setTtsSpeaking(false);
      return;
    }
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 0.95;
    utter.onend = () => setTtsSpeaking(false);
    utter.onerror = () => setTtsSpeaking(false);
    setTtsSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-12 xl:pb-14 space-y-8 animate-fade-in">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-2.5 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              <Radio className="w-3.5 h-3.5 text-emerald-400 animate-pulse" aria-hidden="true" />
              <span>
                {locale === 'bn' ? 'রিয়েল-টাইম লাইভ ফিড' : 'Real-Time Live Pulse'} · {relativeUpdatedLabel}
              </span>
            </div>
            {payload?.liveSources && payload.liveSources.length > 0 && (
              <span className="text-[11px] font-semibold text-[#c084fc] bg-[#a855f7]/15 border border-[#a855f7]/30 px-2.5 py-1 rounded-lg">
                {payload.liveSources.join(' · ')}
              </span>
            )}
          </div>
          <h1 className="font-display text-2xl sm:text-4xl font-black text-white tracking-tight">
            {locale === 'bn'
              ? 'অ্যানিমে নিউজ, ফ্যাক্টস ও কনস্পিরেসি থিওরি'
              : 'Anime News, Facts & Conspiracy Theories'}
          </h1>
          <p className="text-xs sm:text-sm text-[#9BA1AE] leading-relaxed">
            {locale === 'bn'
              ? 'বিশ্বজুড়ে অ্যানিমে ও মাঙ্গা জগতের রিয়েল-টাইম ব্রেকিং নিউজ, সঠিক সিরিজের অফিসিয়াল আর্টওয়ার্ক, অজানা ফ্যাক্টস, মিথ এবং কনস্পিরেসি থিওরি — প্রতি ৯০ সেকেন্ডে স্বয়ংক্রিয়ভাবে লাইভ আপডেট হয়।'
              : 'Real-time breaking anime & manga dispatches, verified series-matched artwork, hidden studio facts, myth-busting, and lore theories — auto-synced live every 90 seconds.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchHubData(true)}
          disabled={refreshing}
          className="px-4 py-2.5 rounded-xl bg-[#0e0b16] hover:bg-[#191229] border border-[#a855f7]/40 text-xs sm:text-sm font-bold text-[#e9d5ff] flex items-center gap-2 self-start md:self-auto min-h-[42px] transition-colors"
        >
          <RefreshCw
            className={`w-4 h-4 text-[#d946ef] ${refreshing ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>{refreshing ? (locale === 'bn' ? 'লাইভ আপডেট হচ্ছে...' : 'Syncing Live...') : locale === 'bn' ? 'লাইভ ফিড রিফ্রেশ করুন' : 'Refresh Live Intel'}</span>
        </button>
      </div>

      {/* Category Tabs + Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="Anime news and facts categories"
          className="flex flex-wrap items-center gap-2"
        >
          {categories.map((cat) => {
            const Icon = cat.icon;
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveCategory(cat.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all min-h-[40px] ${
                  active
                    ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white shadow-[0_0_18px_rgba(168,85,247,0.4)]'
                    : 'soraka-themed-panel text-[#CBD0DA] hover:text-white border border-white/[0.08]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <Search
            className="w-4 h-4 text-[#c084fc] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search anime news and facts"
            placeholder={locale === 'bn' ? 'অ্যানিমে নিউজ বা ফ্যাক্ট খুঁজুন...' : 'Search news, facts or theories...'}
            className="w-full pl-10 pr-4 py-2.5 bg-[#0e0b16] border border-[#a855f7]/25 focus:border-[#a855f7] rounded-xl text-xs sm:text-sm text-white placeholder-[#9BA1AE] focus:outline-none min-h-[40px]"
          />
        </div>
      </div>

      {/* Upcoming Radar Carousel */}
      {payload?.upcomingHighlights && payload.upcomingHighlights.length > 0 && (
        <section aria-label="Upcoming premiere radar" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-[#d946ef]" aria-hidden="true" />
              <span>
                {locale === 'bn' ? 'আসন্ন অ্যানিমে প্রিমিয়ার র‍্যাডার' : 'Upcoming Premiere Radar'}
              </span>
            </h2>
            <span className="text-[11px] font-mono-nums text-[#c084fc]">
              {payload.upcomingHighlights.length} Tracked Releases
            </span>
          </div>

          <div className="flex items-stretch gap-3 overflow-x-auto no-scrollbar pb-2">
            {payload.upcomingHighlights.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectMedia(item)}
                className="w-56 shrink-0 text-left soraka-themed-panel rounded-2xl overflow-hidden border border-[#a855f7]/25 hover:border-[#d946ef]/60 transition-all group"
              >
                <div className="relative h-28 bg-[#120e1e]">
                  <MediaPoster
                    src={item.bannerUrl || item.coverUrl}
                    fallbackSrc={item.coverUrl}
                    alt={item.title}
                    title={item.title}
                    origin={item.origin}
                    mediaType={item.mediaType}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0e0b16] via-transparent to-black/30" />
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-[#7c3aed]/90 text-[10px] font-bold text-white">
                    {item.year > 2020 ? `Coming ${item.year}` : 'Upcoming'}
                  </span>
                </div>
                <div className="p-3 space-y-1">
                  <p className="text-xs font-bold text-white truncate">{item.title}</p>
                  <p className="text-[11px] text-[#9BA1AE] truncate">
                    {item.genres.slice(0, 2).join(' · ') || item.mediaType}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Articles Feed */}
      {loading && articles.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-72 rounded-2xl soraka-skeleton" />
          ))}
        </div>
      ) : !featuredArticle ? (
        <div className="soraka-themed-panel rounded-2xl border border-[#a855f7]/25 p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-white">
            {locale === 'bn' ? 'এই ক্যাটাগরিতে কোনো আর্টিকেল পাওয়া যায়নি।' : 'No articles matched your filter.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setActiveCategory('all');
              setSearchQuery('');
            }}
            className="soraka-btn-primary px-4 py-2 rounded-xl text-xs font-bold text-white"
          >
            {locale === 'bn' ? 'সব আর্টিকেল দেখুন' : 'Show All Articles'}
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Featured Hero Article */}
          <button
            type="button"
            onClick={() => setSelectedArticle(featuredArticle)}
            className="w-full text-left relative overflow-hidden rounded-3xl soraka-themed-panel border border-[#a855f7]/40 hover:border-[#d946ef]/70 transition-all group grid grid-cols-1 lg:grid-cols-12 shadow-[0_20px_60px_rgba(124,58,237,0.2)]"
          >
            <div className="lg:col-span-5 relative min-h-[220px] lg:min-h-[300px] bg-[#120e1e]">
              <MediaPoster
                src={featuredArticle.imageUrl}
                alt={featuredArticle.title}
                title={featuredArticle.linkedTitle || featuredArticle.title}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t lg:bg-gradient-to-r from-[#0e0b16] via-[#0e0b16]/30 to-transparent" />
              <span className="absolute top-4 left-4 px-3 py-1 rounded-lg bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-[11px] font-bold text-white shadow">
                {getCategoryBadge(featuredArticle.category)}
              </span>
            </div>

            <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#c084fc] font-semibold">
                  <span>{featuredArticle.sourceLabel}</span>
                  <span>·</span>
                  <span>{featuredArticle.publishedAt}</span>
                  <span>·</span>
                  <span>{featuredArticle.readMinutes} min read</span>
                </div>

                <h2 className="font-display text-xl sm:text-2xl lg:text-3xl font-black text-white leading-tight group-hover:text-[#f0abfc] transition-colors">
                  {locale === 'bn' ? featuredArticle.titleBn : featuredArticle.title}
                </h2>

                <p className="text-xs sm:text-sm text-[#CBD0DA] leading-relaxed">
                  {locale === 'bn' ? featuredArticle.hookBn : featuredArticle.hook}
                </p>

                <div className="p-3.5 rounded-2xl bg-[#18112b] border border-[#a855f7]/35 text-xs text-[#e9d5ff] leading-relaxed">
                  <span className="font-bold text-[#d946ef] mr-1.5">
                    {locale === 'bn' ? 'বিশ্লেষণ ও প্রভাব:' : 'Deep Analysis:'}
                  </span>
                  {locale === 'bn' ? featuredArticle.deepAnalysisBn : featuredArticle.deepAnalysis}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex flex-wrap gap-1.5">
                  {featuredArticle.tags.map((tag) => (
                    <span
                      key={tag}
                      className="px-2.5 py-1 rounded-lg bg-[#161224] border border-white/[0.08] text-[11px] text-[#CBD0DA]"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
                <span className="text-xs font-bold text-[#f0abfc]">
                  {locale === 'bn' ? 'সম্পূর্ণ পড়ুন →' : 'Read Full Intel →'}
                </span>
              </div>
            </div>
          </button>

          {/* Grid of Articles */}
          {gridArticles.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {gridArticles.map((art) => (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => setSelectedArticle(art)}
                  className="text-left soraka-themed-panel rounded-2xl overflow-hidden border border-white/[0.08] hover:border-[#a855f7]/55 transition-all flex flex-col group"
                >
                  <div className="relative h-44 bg-[#120e1e] overflow-hidden">
                    <MediaPoster
                      src={art.imageUrl}
                      alt={art.title}
                      title={art.linkedTitle || art.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0e0b16] via-[#0e0b16]/35 to-transparent" />
                    <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-[#0e0b16]/85 backdrop-blur-md border border-[#a855f7]/45 text-[10px] font-bold text-[#f0abfc]">
                      {getCategoryBadge(art.category)}
                    </span>
                    <span className="absolute bottom-3 left-3 text-[11px] font-mono-nums text-[#CBD0DA]">
                      {art.sourceLabel} · {art.publishedAt}
                    </span>
                  </div>

                  <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3">
                    <div className="space-y-2">
                      <h3 className="font-display text-base font-extrabold text-white leading-snug line-clamp-2 group-hover:text-[#f0abfc] transition-colors">
                        {locale === 'bn' ? art.titleBn : art.title}
                      </h3>
                      <p className="text-xs text-[#9BA1AE] line-clamp-3 leading-relaxed">
                        {locale === 'bn' ? art.hookBn : art.hook}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-[#c084fc] font-semibold truncate">
                        {art.linkedTitle ? `Series: ${art.linkedTitle}` : `${art.readMinutes} min read`}
                      </span>
                      <span className="text-white font-bold shrink-0">
                        {locale === 'bn' ? 'বিস্তারিত' : 'Read'} →
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Reader Modal (Portal-mounted so it always centers in viewport cleanly) */}
      {selectedArticle &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={modalOverlayRef}
            role="dialog"
            aria-modal="true"
            aria-label={selectedArticle.title}
            className="fixed inset-0 z-[99995] bg-black/85 backdrop-blur-md p-3 sm:p-6 flex justify-center items-center"
            onClick={() => {
              if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                window.speechSynthesis.cancel();
              }
              setTtsSpeaking(false);
              setSelectedArticle(null);
            }}
          >
            <div
              ref={modalScrollRef}
              tabIndex={-1}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl bg-[#0e0b16] border border-[#a855f7]/45 shadow-[0_24px_90px_rgba(0,0,0,0.85)] animate-modal-in outline-none focus:outline-none"
            >
            <div className="relative h-56 sm:h-64 bg-[#120e1e]">
              <MediaPoster
                src={selectedArticle.imageUrl}
                alt={selectedArticle.title}
                title={selectedArticle.linkedTitle || selectedArticle.title}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0e0b16] via-[#0e0b16]/45 to-black/30" />
              <button
                type="button"
                onClick={() => setSelectedArticle(null)}
                aria-label="Close article reader"
                className="absolute top-4 right-4 w-10 h-10 rounded-xl bg-black/65 hover:bg-black/85 text-white border border-white/15 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
              <span className="absolute bottom-4 left-6 px-3 py-1 rounded-lg bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-[11px] font-bold text-white">
                {getCategoryBadge(selectedArticle.category)}
              </span>
            </div>

            <div className="p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#c084fc] font-semibold">
                  <span>{selectedArticle.sourceLabel}</span>
                  <span>·</span>
                  <span>{selectedArticle.publishedAt}</span>
                  <span>·</span>
                  <span>{selectedArticle.readMinutes} min read</span>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    handleSpeakText(
                      locale === 'bn'
                        ? `${selectedArticle.titleBn}. ${selectedArticle.summaryBn}`
                        : `${selectedArticle.title}. ${selectedArticle.summary}`
                    )
                  }
                  className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors ${
                    ttsSpeaking
                      ? 'bg-[#d946ef] border-[#f0abfc] text-white animate-pulse'
                      : 'bg-[#161224] border-white/15 text-[#e9d5ff] hover:bg-[#231b38]'
                  }`}
                >
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{ttsSpeaking ? (locale === 'bn' ? 'থামাচ্ছি...' : 'Stop Audio') : locale === 'bn' ? 'শুনে নিন (Audio)' : 'Listen (TTS)'}</span>
                </button>
              </div>

              <h2 className="font-display text-2xl sm:text-3xl font-black text-white leading-tight">
                {locale === 'bn' ? selectedArticle.titleBn : selectedArticle.title}
              </h2>

              <p className="text-sm font-medium text-[#e9d5ff] leading-relaxed">
                {locale === 'bn' ? selectedArticle.hookBn : selectedArticle.hook}
              </p>

              <p className="text-sm text-[#CBD0DA] leading-relaxed">
                {locale === 'bn' ? selectedArticle.summaryBn : selectedArticle.summary}
              </p>

              <div className="p-4 rounded-2xl bg-[#18112b] border border-[#a855f7]/40 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#f0abfc]">
                  <Award className="w-4 h-4 text-[#d946ef]" aria-hidden="true" />
                  <span>
                    {locale === 'bn' ? 'গভীর বিশ্লেষণ ও প্রভাব' : 'Deep Lore Analysis'}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-[#e9d5ff] leading-relaxed">
                  {locale === 'bn' ? selectedArticle.deepAnalysisBn : selectedArticle.deepAnalysis}
                </p>
              </div>

              {/* Interactive Poll Component if present */}
              {selectedArticle.poll && (
                <div className="p-4 rounded-2xl bg-[#120e1e] border border-[#a855f7]/30 space-y-3">
                  <p className="text-xs font-bold text-white flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-[#d946ef]" aria-hidden="true" />
                    <span>{locale === 'bn' ? selectedArticle.poll.questionBn : selectedArticle.poll.question}</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setPollVotes((prev) => ({ ...prev, [selectedArticle.id]: 'A' }))}
                      className={`p-3 rounded-xl border text-left text-xs font-semibold transition-colors flex items-center justify-between ${
                        pollVotes[selectedArticle.id] === 'A'
                          ? 'bg-[#a855f7]/30 border-[#d946ef] text-white'
                          : 'bg-[#18112b] border-white/10 text-[#CBD0DA] hover:border-[#a855f7]/50'
                      }`}
                    >
                      <span>{locale === 'bn' ? selectedArticle.poll.optionABn : selectedArticle.poll.optionA}</span>
                      <span className="font-mono text-[#c084fc]">
                        {selectedArticle.poll.votesA + (pollVotes[selectedArticle.id] === 'A' ? 1 : 0)} votes
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPollVotes((prev) => ({ ...prev, [selectedArticle.id]: 'B' }))}
                      className={`p-3 rounded-xl border text-left text-xs font-semibold transition-colors flex items-center justify-between ${
                        pollVotes[selectedArticle.id] === 'B'
                          ? 'bg-[#a855f7]/30 border-[#d946ef] text-white'
                          : 'bg-[#18112b] border-white/10 text-[#CBD0DA] hover:border-[#a855f7]/50'
                      }`}
                    >
                      <span>{locale === 'bn' ? selectedArticle.poll.optionBBn : selectedArticle.poll.optionB}</span>
                      <span className="font-mono text-[#c084fc]">
                        {selectedArticle.poll.votesB + (pollVotes[selectedArticle.id] === 'B' ? 1 : 0)} votes
                      </span>
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-2">
                {selectedArticle.linkedTitle && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedArticle.linkedTitle!;
                      setSelectedArticle(null);
                      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                        window.speechSynthesis.cancel();
                      }
                      setTtsSpeaking(false);
                      onOpenTitle(target);
                    }}
                    className="soraka-btn-primary px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-white flex items-center gap-2"
                  >
                    <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                    <span>
                      {locale === 'bn'
                        ? `"${selectedArticle.linkedTitle}" অ্যানিমে/মাঙ্গা দেখুন`
                        : `Explore "${selectedArticle.linkedTitle}" on soraka.tv`}
                    </span>
                  </button>
                )}

                {selectedArticle.externalUrl && (
                  <a
                    href={selectedArticle.externalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2.5 rounded-xl bg-[#161224] hover:bg-[#231b38] border border-white/15 text-xs font-semibold text-[#CBD0DA] hover:text-white flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Original Source</span>
                  </a>
                )}
              </div>
            </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
