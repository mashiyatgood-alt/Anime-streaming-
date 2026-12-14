import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Ban,
  BookOpen,
  Cast,
  ChevronLeft,
  ChevronRight,
  Crown,
  Globe,
  Infinity as InfinityIcon,
  Loader2,
  LogOut,
  Play,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
} from 'lucide-react';
import { AuthGateModal } from './components/AuthGateModal';
import sorakaBrandLogo from './assets/soraka-brand-logo.png';
import { CastModal } from './components/CastModal';
import { CastReceiverView } from './components/CastReceiverView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FamilyProfileModal } from './components/FamilyProfileModal';
import { LibraryProfileView } from './components/LibraryProfileView';
import { MangaHomeView } from './components/MangaHomeView';
import { MangaReaderModal } from './components/MangaReaderModal';
import { MediaCard } from './components/MediaCard';
import { MediaDetailView } from './components/MediaDetailView';
import { MediaPoster } from './components/MediaPoster';
import { OfflineIndicator, useOnlineStatus } from './components/OfflineIndicator';
import { ReleaseScheduleView } from './components/ReleaseScheduleView';
import { SearchExploreView } from './components/SearchExploreView';
import { SubscriptionPricingModal } from './components/SubscriptionPricingModal';
import { TopNav, type AppRoute } from './components/TopNav';
import { VideoPlayerModal } from './components/VideoPlayerModal';
import { WatchPartyLauncherModal } from './components/WatchPartyPanel';
import { AdminDashboardView } from './components/AdminDashboardView';
import { CustomizationStudioModal } from './components/CustomizationStudioModal';
import { AnimeIntelligenceHub } from './components/AnimeIntelligenceHub';


import { I18nProvider, useI18n } from './context/I18nContext';
import { PlatformProvider, usePlatform } from './context/PlatformContext';
import { ALL_GENRES, WORLDWIDE_CATALOG } from './data/catalog';
import { ALL_VISUAL_GENRES } from './data/profileCustomization';
import { isChapterAllowed, isEpisodeAllowed } from './data/subscriptions';
import type { MediaItem, SearchMode } from './types/media';
import { AgeVerificationModal } from './components/AgeVerificationModal';
import { filterHomepageSfwItems, isAdultMediaItem } from './utils/ageVerification';
import { buildReleaseNotifications, type ReleaseNotification } from './utils/notifications';
import { isReadableMediaType } from './utils/progress';
import { formatAuthGateReason } from './utils/authGuard';
import { isItemAllowedForProfile } from './utils/familyProfiles';
import type { ScheduleEntry } from './utils/scheduleHelpers';
import { buildWatchPartyFallbackMediaItem, type WatchPartyRoomState } from './utils/watchParty';
import { canReadChapterOffline, hasOfflineChaptersAccess } from './utils/offlineChapters';

function SorakaPlatformApp() {
  const { t, locale } = useI18n();
  const {
    user,
    isSuperAdmin,
    canAccessAdminConsole,
    ageVerified18,
    authReady,
    accountStatus,
    signOutUser,
    library,
    progress,
    recommendations,
    extraCatalogItems,
    readNotificationIds,
    subscription,
    pricingModalState,
    openPricingModal,
    closePricingModal,
    openCastModal,
    activeReceiverCode,
    tvDisplayMode,
    enterCastReceiver,
    exitCastReceiver,
    activeFamilyProfile,
    familyModalOpen,
    closeFamilyModal,
    activeWatchPartyCode,
    setActiveWatchPartyCode,
    watchPartyLauncherOpen,
    openWatchPartyLauncher,
    closeWatchPartyLauncher,
    registerMediaItems,
    markNotificationRead,
    markAllNotificationsRead,
    customization,
    studioModalState,
    rewardedAdState,
    offlineChapters,
  } = usePlatform();
  const isOnline = useOnlineStatus();
  const verifiedAdminEmail = isSuperAdmin ? user?.email : null;
  const [route, setRoute] = useState<AppRoute>('discover');
  const [selectedMedia, setSelectedMedia] = useState<MediaItem | null>(null);
  const [pendingAdultMedia, setPendingAdultMedia] = useState<MediaItem | null>(null);
  const [searchMode, setSearchMode] = useState<SearchMode>('universal');
  const [quickQuery, setQuickQuery] = useState('');
  const [selectedGenreTab, setSelectedGenreTab] = useState<string>('All');
  const [ongoingAnime, setOngoingAnime] = useState<MediaItem[]>([]);
  const [completedAnime, setCompletedAnime] = useState<MediaItem[]>([]);
  const [liveManga, setLiveManga] = useState<MediaItem[]>([]);
  const [scheduleEntries, setScheduleEntries] = useState<ScheduleEntry[]>([]);
  const [loadingHomeFeed, setLoadingHomeFeed] = useState<boolean>(true);
  const [deepLinkHandled, setDeepLinkHandled] = useState<boolean>(false);

  const [authGateData, setAuthGateData] = useState<{
    open: boolean;
    reason?: string;
    targetTitle?: string;
    pendingAction?: () => void;
  }>({ open: false });

  const [playerState, setPlayerState] = useState<{
    item: MediaItem;
    episodeNumber: number;
    partyCode?: string | null;
    autoOpenWatchParty?: boolean;
    autoCreateWatchParty?: boolean;
  } | null>(null);

  const [readerState, setReaderState] = useState<{
    item: MediaItem;
    chapterNumber: number;
  } | null>(null);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const genreRibbonRef = useRef<HTMLDivElement | null>(null);
  const genreExploreRef = useRef<HTMLElement | null>(null);
  const handledPartyCodesRef = useRef<Set<string>>(new Set());
  const animeSentinelRef = useRef<HTMLDivElement | null>(null);

  const [infiniteAnimeItems, setInfiniteAnimeItems] = useState<MediaItem[]>([]);
  const [infiniteAnimePage, setInfiniteAnimePage] = useState(1);
  const [infiniteAnimeHasMore, setInfiniteAnimeHasMore] = useState(true);
  const [infiniteAnimeLoading, setInfiniteAnimeLoading] = useState(false);

  // Silent /admin URL guard: unauthorized users are silently redirected to / with zero 403 UI
  useEffect(() => {
    if (!authReady) return;
    const isAdminUrl = window.location.pathname.toLowerCase().startsWith('/admin');
    if (isAdminUrl) {
      if (canAccessAdminConsole) {
        setRoute('admin');
      } else {
        setRoute('discover');
        try {
          window.history.replaceState({}, '', '/');
        } catch {
          // ignore history error
        }
      }
    } else if (route === 'admin' && !canAccessAdminConsole) {
      setRoute('discover');
      try {
        window.history.replaceState({}, '', '/');
      } catch {
        // ignore history error
      }
    }
  }, [authReady, canAccessAdminConsole, route]);

  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 520);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // The Clever Trap: If user is not signed in, after 4.5 seconds of initial browsing, lock the Auth Gate!
  // When offline with saved chapters on-device, allow uninterrupted offline vault reading.
  useEffect(() => {
    if (activeReceiverCode || tvDisplayMode || studioModalState.isOpen) return;
    if (user) {
      if (authGateData.pendingAction) {
        const act = authGateData.pendingAction;
        setAuthGateData({ open: false });
        act();
      } else if (authGateData.open) {
        setAuthGateData({ open: false });
      }
      return;
    }

    if (hasOfflineChaptersAccess(isOnline) || (!isOnline && offlineChapters.length > 0)) {
      return;
    }

    const timer = setTimeout(() => {
      const stillOfflineWithVault =
        typeof navigator !== 'undefined' && !navigator.onLine && offlineChapters.length > 0;
      if (stillOfflineWithVault) return;
      setAuthGateData((prev) => {
        if (!prev.open && !user) {
          return {
            open: true,
            reason:
              locale === 'bn'
                ? 'Soraka.Tv-তে আনলিমিটেড অ্যানিমে ও মাঙ্গা স্ট্রিম করতে সাইন ইন বা সাইন আপ বাধ্যতামূলক।'
                : 'Sign in or sign up to stream full anime episodes and read manga on Soraka.Tv.',
          };
        }
        return prev;
      });
    }, 4500);

    return () => clearTimeout(timer);
  }, [
    activeReceiverCode,
    tvDisplayMode,
    studioModalState.isOpen,
    user,
    locale,
    authGateData.open,
    authGateData.pendingAction,
    isOnline,
    offlineChapters.length,
  ]);

  const defaultTrendingHeroItems: MediaItem[] = [
    {
      id: 'anilist-151807-Solo-Leveling',
      title: 'Solo Leveling',
      nativeTitle: '俺だけレベルアップな件',
      aliases: ['Ore dake Level Up na Ken'],
      mediaType: 'Anime',
      origin: 'Korean',
      year: 2024,
      status: 'Ongoing',
      studioOrAuthor: 'A-1 Pictures',
      rating: 9.5,
      ratingCount: 15400,
      popularity: 999,
      genres: ['Action', 'Adventure', 'Dark Fantasy', 'Dungeon'],
      synopsis:
        'In a world where hunters with magical powers battle deadly monsters, a weak hunter named Sung Jinwoo is dangerously close to death when a mysterious quest window opens before him.',
      coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx151807-it355ZgzquUd.png',
      bannerUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/151807-37yfQA3ym8PA.jpg',
      audioLanguages: ['Japanese', 'English', 'Bangla', 'Korean', 'Spanish'],
      subtitleLanguages: ['English', 'Bangla'],
      resolutions: ['Auto', '2160p', '1080p', '720p'],
      episodeCount: 24,
      chapterCount: 0,
      sourceLabel: 'Now Trending #1',
      trailerYoutubeId: 'HkIKAnwLZCw',
    },
    {
      id: 'anilist-16498-Attack-on-Titan',
      title: 'Attack on Titan Final Season',
      nativeTitle: '進撃の巨人',
      mediaType: 'Anime',
      origin: 'Japanese',
      year: 2023,
      status: 'Completed',
      studioOrAuthor: 'MAPPA',
      rating: 9.8,
      ratingCount: 42000,
      popularity: 980,
      genres: ['Action', 'Drama', 'Dark Fantasy', 'Mystery'],
      synopsis:
        'After his hometown is destroyed and his mother is killed, young Eren Jaeger vows to cleanse the earth of the giant humanoid Titans that have brought humanity to the brink of extinction.',
      coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx16498-buvcRTBx4NSm.jpg',
      bannerUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/16498-8jpFCOcDmneX.jpg',
      audioLanguages: ['Japanese', 'English', 'Bangla'],
      subtitleLanguages: ['English', 'Bangla'],
      resolutions: ['Auto', '1080p', '720p'],
      episodeCount: 89,
      chapterCount: 0,
      sourceLabel: 'Now Trending #2',
      trailerYoutubeId: 'M_OauHnAFcI',
    },
    {
      id: 'anilist-113415-Jujutsu-Kaisen-S2',
      title: 'Jujutsu Kaisen Season 2',
      nativeTitle: '呪術廻戦',
      mediaType: 'Anime',
      origin: 'Japanese',
      year: 2023,
      status: 'Completed',
      studioOrAuthor: 'MAPPA',
      rating: 9.6,
      ratingCount: 31000,
      popularity: 975,
      genres: ['Action', 'Dark Fantasy', 'Supernatural'],
      synopsis:
        'The Shibuya Incident unfolds as sorcerers and curse users clash in a chaotic battle for Tokyo, revealing long-kept secrets and testing bonds to the limit.',
      coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx113415-LHBAeoZDIsnF.jpg',
      bannerUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/113415-jQBSkxWAAk83.jpg',
      audioLanguages: ['Japanese', 'English', 'Bangla'],
      subtitleLanguages: ['English', 'Bangla'],
      resolutions: ['Auto', '1080p', '720p'],
      episodeCount: 23,
      chapterCount: 0,
      sourceLabel: 'Now Trending #3',
      trailerYoutubeId: 'OZX9P4eW1u0',
    },
    {
      id: 'anilist-101922-Demon-Slayer-Hashira',
      title: 'Demon Slayer: Kimetsu no Yaiba',
      nativeTitle: '鬼滅の刃',
      mediaType: 'Anime',
      origin: 'Japanese',
      year: 2024,
      status: 'Ongoing',
      studioOrAuthor: 'ufotable',
      rating: 9.4,
      ratingCount: 28000,
      popularity: 960,
      genres: ['Action', 'Fantasy', 'Supernatural', 'Historical'],
      synopsis:
        'Tanjiro Kamado joins the elite Hashira training camp to prepare for the final showdown against Muzan Kibutsuji and save his sister Nezuko.',
      coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx101922-WBsBl0ClmgYL.jpg',
      bannerUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/101922-33MtJGsUSxga.jpg',
      audioLanguages: ['Japanese', 'English', 'Bangla'],
      subtitleLanguages: ['English', 'Bangla'],
      resolutions: ['Auto', '1080p', '720p'],
      episodeCount: 11,
      chapterCount: 0,
      sourceLabel: 'Now Trending #4',
      trailerYoutubeId: 'VQW42u0G87I',
    },
    {
      id: 'anilist-21-One-Piece',
      title: 'One Piece',
      nativeTitle: 'ワンピース',
      mediaType: 'Anime',
      origin: 'Japanese',
      year: 1999,
      status: 'Ongoing',
      studioOrAuthor: 'Toei Animation',
      rating: 9.7,
      ratingCount: 50000,
      popularity: 995,
      genres: ['Action', 'Adventure', 'Fantasy'],
      synopsis:
        'Monkey D. Luffy sets off on an epic voyage across the Grand Line with his pirate crew to find the legendary treasure known as One Piece and become the King of the Pirates.',
      coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx21-ELSYx3yMPcKM.jpg',
      bannerUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/21-wf37VakJmZqs.jpg',
      audioLanguages: ['Japanese', 'English', 'Bangla'],
      subtitleLanguages: ['English', 'Bangla'],
      resolutions: ['Auto', '1080p', '720p'],
      episodeCount: 1100,
      chapterCount: 1110,
      sourceLabel: 'Now Trending #5',
      trailerYoutubeId: 'A8u5q_Gb1d4',
    },
  ];

  const [trendingHeroItems, setTrendingHeroItems] = useState<MediaItem[]>(defaultTrendingHeroItems);
  const [currentHeroIndex, setCurrentHeroIndex] = useState(0);

  useEffect(() => {
    let active = true;
    async function loadHomeFeed() {
      try {
        const res = await fetch('/api/home-feed');
        if (!res.ok) return;
        const data = await res.json();
        if (!active) return;

        const nextTrending: MediaItem[] = Array.isArray(data?.trending) ? data.trending : [];
        const nextOngoing: MediaItem[] = Array.isArray(data?.ongoing) ? data.ongoing : [];
        const nextCompleted: MediaItem[] = Array.isArray(data?.completed) ? data.completed : [];
        const nextManga: MediaItem[] = Array.isArray(data?.manga) ? data.manga : [];

        if (nextTrending.length >= 4) {
          setTrendingHeroItems(nextTrending.slice(0, 5));
        }
        if (nextOngoing.length > 0) setOngoingAnime(nextOngoing);
        if (nextCompleted.length > 0) setCompletedAnime(nextCompleted);
        if (nextManga.length > 0) setLiveManga(nextManga);

        const combined = [...nextTrending, ...nextOngoing, ...nextCompleted, ...nextManga];
        if (combined.length > 0) {
          registerMediaItems(combined);
        }
      } catch {
        // Keep graceful fallback
      } finally {
        if (active) setLoadingHomeFeed(false);
      }
    }

    void loadHomeFeed();
    const hourlySync = window.setInterval(() => {
      void loadHomeFeed();
    }, 30 * 60 * 1000);

    // Also fetch weekly schedule for Release Alerts & Schedule view
    fetch('/api/schedule')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !Array.isArray(data?.entries)) return;
        const entries = data.entries as ScheduleEntry[];
        setScheduleEntries(entries);
        const items = entries.map((e) => e.mediaItem).filter(Boolean);
        if (items.length > 0) registerMediaItems(items);
      })
      .catch(() => {});

    return () => {
      active = false;
      window.clearInterval(hourlySync);
    };
  }, [registerMediaItems]);

  const loadInfiniteAnimePage = useCallback(
    async (pageNum: number, reset = false) => {
      setInfiniteAnimeLoading(true);
      try {
        const params = new URLSearchParams({
          type: 'anime',
          page: String(pageNum),
          genre: selectedGenreTab,
        });
        const res = await fetch(`/api/infinite-feed?${params.toString()}`);
        if (!res.ok) return;
        const data = await res.json();
        const incoming: MediaItem[] = Array.isArray(data?.items) ? data.items : [];
        if (incoming.length > 0) {
          registerMediaItems(incoming);
        }
        setInfiniteAnimeItems((prev) => {
          const base = reset ? [] : prev;
          const seen = new Set(base.map((m) => m.id));
          const merged = [...base];
          for (const item of incoming) {
            if (!seen.has(item.id)) {
              seen.add(item.id);
              merged.push(item);
            }
          }
          return merged;
        });
        setInfiniteAnimePage(pageNum);
        setInfiniteAnimeHasMore(data?.hasMore !== false && incoming.length > 0);
      } catch {
        // resilient retry on scroll
      } finally {
        setInfiniteAnimeLoading(false);
      }
    },
    [registerMediaItems, selectedGenreTab]
  );

  useEffect(() => {
    setInfiniteAnimeItems([]);
    setInfiniteAnimePage(1);
    setInfiniteAnimeHasMore(true);
    void loadInfiniteAnimePage(1, true);
  }, [loadInfiniteAnimePage]);

  useEffect(() => {
    if (route !== 'discover' || selectedMedia) return;
    const node = animeSentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !infiniteAnimeLoading && infiniteAnimeHasMore) {
          void loadInfiniteAnimePage(infiniteAnimePage + 1, false);
        }
      },
      { rootMargin: '420px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [
    route,
    selectedMedia,
    infiniteAnimeLoading,
    infiniteAnimeHasMore,
    infiniteAnimePage,
    loadInfiniteAnimePage,
  ]);

  const safeHeroItems = useMemo(() => {
    const filtered = trendingHeroItems.filter((item) =>
      isItemAllowedForProfile(item, activeFamilyProfile)
    );
    return filtered.length > 0 ? filtered : trendingHeroItems;
  }, [trendingHeroItems, activeFamilyProfile]);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentHeroIndex((prev) => (prev + 1) % safeHeroItems.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [currentHeroIndex, safeHeroItems.length]);

  const activeHero = safeHeroItems[currentHeroIndex % safeHeroItems.length] || safeHeroItems[0];

  const allKnownItems = useMemo(() => {
    const map = new Map<string, MediaItem>();
    for (const t of trendingHeroItems) map.set(t.id, t);
    for (const m of ongoingAnime) map.set(m.id, m);
    for (const m of completedAnime) map.set(m.id, m);
    for (const m of liveManga) map.set(m.id, m);
    for (const s of scheduleEntries) {
      if (s.mediaItem) map.set(s.mediaItem.id, s.mediaItem);
    }
    for (const m of WORLDWIDE_CATALOG) map.set(m.id, m);
    for (const m of Object.values(extraCatalogItems)) map.set(m.id, m);
    return Array.from(map.values());
  }, [completedAnime, extraCatalogItems, liveManga, ongoingAnime, scheduleEntries, trendingHeroItems]);

  // Deep-link support (?media=<id>)
  useEffect(() => {
    if (deepLinkHandled) return;
    try {
      const params = new URLSearchParams(window.location.search);
      const mediaParam = params.get('media');
      if (!mediaParam) {
        setDeepLinkHandled(true);
        return;
      }
      const match = allKnownItems.find((item) => item.id === mediaParam);
      if (match) {
        setSelectedMedia(match);
        setDeepLinkHandled(true);
      }
    } catch {
      setDeepLinkHandled(true);
    }
  }, [allKnownItems, deepLinkHandled]);

  // Deep-link ?party=CODE support
  useEffect(() => {
    if (!activeWatchPartyCode || playerState) return;
    if (handledPartyCodesRef.current.has(activeWatchPartyCode)) return;
    handledPartyCodesRef.current.add(activeWatchPartyCode);

    let active = true;
    fetch(`/api/watch-party/${encodeURIComponent(activeWatchPartyCode)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        const room = data?.room as WatchPartyRoomState | undefined;
        if (!room) {
          setActiveWatchPartyCode(null);
          try {
            const u = new URL(window.location.href);
            u.searchParams.delete('party');
            window.history.replaceState({}, '', u.toString());
          } catch {
            // ignore URL errors
          }
          return;
        }
        const match = allKnownItems.find((m) => m.id === room.mediaId);
        const targetItem: MediaItem = match || buildWatchPartyFallbackMediaItem(room);
        const epNum = room.episodeNumber || 1;
        if (!user) {
          setAuthGateData({
            open: true,
            reason: formatAuthGateReason('watch', targetItem.title, locale, epNum),
            targetTitle: targetItem.title,
            pendingAction: () =>
              setPlayerState({
                item: targetItem,
                episodeNumber: epNum,
                partyCode: room.code,
                autoOpenWatchParty: true,
              }),
          });
        } else {
          setPlayerState({
            item: targetItem,
            episodeNumber: epNum,
            partyCode: room.code,
            autoOpenWatchParty: true,
          });
        }
      })
      .catch(() => {
        setActiveWatchPartyCode(null);
      });

    return () => {
      active = false;
    };
  }, [activeWatchPartyCode, allKnownItems, locale, playerState, setActiveWatchPartyCode, user]);

  const releaseNotifications = useMemo(
    () =>
      buildReleaseNotifications({
        library,
        progress,
        liveItems: [...ongoingAnime, ...liveManga],
        scheduleEntries,
        readIds: readNotificationIds,
      }),
    [library, liveManga, ongoingAnime, progress, readNotificationIds, scheduleEntries]
  );

  const handleNotificationSelect = (notif: ReleaseNotification) => {
    markNotificationRead(notif.id);
    setSelectedMedia(notif.mediaItem);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const selectExploreGenre = useCallback((nextGenre: string) => {
    setSelectedGenreTab(nextGenre);
    if (nextGenre !== 'All') {
      window.setTimeout(() => {
        genreExploreRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  }, []);

  const activeVisualGenre = useMemo(
    () =>
      ALL_VISUAL_GENRES.find(
        (vg) => vg.genre.toLowerCase() === selectedGenreTab.toLowerCase()
      ) || null,
    [selectedGenreTab]
  );

  const genreFilteredAnime = useMemo(() => {
    if (selectedGenreTab === 'All') return [];
    const targetLower = selectedGenreTab.toLowerCase();
    const pool = [
      ...infiniteAnimeItems,
      ...ongoingAnime,
      ...completedAnime,
      ...allKnownItems,
    ];
    const seenIds = new Set<string>();
    const seenTitles = new Set<string>();
    const matched: MediaItem[] = [];
    for (const m of pool) {
      if (isReadableMediaType(m.mediaType)) continue;
      if (isAdultMediaItem(m)) continue;
      if (!isItemAllowedForProfile(m, activeFamilyProfile)) continue;
      if (!m.genres.some((g) => g.toLowerCase() === targetLower)) continue;
      const titleKey = m.title.trim().toLowerCase();
      if (seenIds.has(m.id) || seenTitles.has(titleKey)) continue;
      seenIds.add(m.id);
      seenTitles.add(titleKey);
      matched.push(m);
    }
    return matched;
  }, [
    selectedGenreTab,
    infiniteAnimeItems,
    ongoingAnime,
    completedAnime,
    allKnownItems,
    activeFamilyProfile,
  ]);

  const filterByGenre = (list: MediaItem[]) => {
    const profileSafe = filterHomepageSfwItems(list).filter((m) =>
      isItemAllowedForProfile(m, activeFamilyProfile)
    );
    if (selectedGenreTab === 'All') return profileSafe;
    return profileSafe.filter((m) =>
      m.genres.some((g) => g.toLowerCase() === selectedGenreTab.toLowerCase())
    );
  };

  const filteredOngoing = useMemo(
    () => filterByGenre(ongoingAnime),
    [ongoingAnime, selectedGenreTab, activeFamilyProfile]
  );

  const filteredCompleted = useMemo(
    () => filterByGenre(completedAnime),
    [completedAnime, selectedGenreTab, activeFamilyProfile]
  );

  const filteredManga = useMemo(
    () => filterByGenre(liveManga),
    [liveManga, selectedGenreTab, activeFamilyProfile]
  );

  const safeRecommendations = useMemo(
    () => recommendations.filter((r) => isItemAllowedForProfile(r.item, activeFamilyProfile)),
    [recommendations, activeFamilyProfile]
  );

  const continueList = useMemo(() => {
    return Object.values(progress)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .map((prog) => {
        const match = allKnownItems.find((m) => m.id === prog.mediaId);
        const item: MediaItem = match || {
          id: prog.mediaId,
          title: prog.title,
          mediaType: prog.mediaType,
          origin: prog.origin,
          year: 2026,
          status: 'Ongoing',
          studioOrAuthor: 'soraka.tv Archive',
          rating: 8.8,
          ratingCount: 100,
          popularity: 500,
          genres: prog.genres,
          synopsis: '',
          coverUrl: prog.coverUrl,
          bannerUrl: prog.coverUrl,
          audioLanguages: ['Japanese', 'English', 'Bangla'],
          subtitleLanguages: ['English', 'Bangla'],
          resolutions: ['Auto', '1080p', '720p'],
          episodeCount: prog.totalEpisodes || 12,
          chapterCount: 24,
          sourceLabel: 'Resume',
        };
        return { item, prog };
      });
  }, [allKnownItems, progress]);

  const similarForSelected = useMemo(() => {
    if (!selectedMedia) return [];
    const targetGenres = new Set(selectedMedia.genres);
    return allKnownItems
      .filter((m) => m.id !== selectedMedia.id)
      .map((m) => ({
        item: m,
        overlap: m.genres.filter((g) => targetGenres.has(g)).length,
      }))
      .sort((a, b) => b.overlap - a.overlap || b.item.rating - a.item.rating)
      .slice(0, 6)
      .map((x) => x.item);
  }, [allKnownItems, selectedMedia]);

  const handleWatch = (item: MediaItem, ep = 1) => {
    if (!user) {
      setAuthGateData({
        open: true,
        reason: formatAuthGateReason('watch', item.title, locale, ep),
        targetTitle: item.title,
        pendingAction: () => setPlayerState({ item, episodeNumber: ep }),
      });
      return;
    }
    if (!isEpisodeAllowed(subscription.tier, ep, verifiedAdminEmail)) {
      openPricingModal(
        locale === 'bn'
          ? `ফ্রি প্ল্যানে "${item.title}" দেখা যাবে না। সব অ্যানিমে পর্ব দেখতে Soraka VIP বা Otaku Legend প্ল্যান নিন।`
          : `Free Explorer allows catalog browsing only. Upgrade to Soraka VIP or Otaku Legend to watch "${item.title}".`,
        'vip'
      );
      return;
    }
    setPlayerState({ item, episodeNumber: ep });
  };

  const handleStartWatchParty = (item: MediaItem, ep = 1) => {
    const launchParty = () =>
      setPlayerState({
        item,
        episodeNumber: ep,
        autoOpenWatchParty: true,
        autoCreateWatchParty: true,
      });

    if (!user) {
      setAuthGateData({
        open: true,
        reason: formatAuthGateReason('watch', item.title, locale, ep),
        targetTitle: item.title,
        pendingAction: launchParty,
      });
      return;
    }
    if (!isEpisodeAllowed(subscription.tier, ep, verifiedAdminEmail)) {
      openPricingModal(
        locale === 'bn'
          ? `ফ্রি প্ল্যানে "${item.title}" লাইভ ওয়াচ পার্টি করা যাবে না। সব অ্যানিমে দেখতে Soraka VIP বা Otaku Legend প্ল্যান নিন।`
          : `Free Explorer allows catalog browsing only. Upgrade to Soraka VIP or Otaku Legend to host Live Watch Party for "${item.title}".`,
        'vip'
      );
      return;
    }
    launchParty();
  };

  const handleRead = (item: MediaItem, ch = 1) => {
    if (canReadChapterOffline(item.id, ch, isOnline)) {
      setReaderState({ item, chapterNumber: ch });
      return;
    }
    if (!user) {
      setAuthGateData({
        open: true,
        reason: formatAuthGateReason('read', item.title, locale, ch),
        targetTitle: item.title,
        pendingAction: () => setReaderState({ item, chapterNumber: ch }),
      });
      return;
    }
    if (!isChapterAllowed(subscription.tier, ch, verifiedAdminEmail)) {
      openPricingModal(
        locale === 'bn'
          ? `ফ্রি প্ল্যানে "${item.title}" পড়া যাবে না। সব মাঙ্গা ও মানহোয়া চ্যাপ্টার পড়তে Soraka VIP বা Otaku Legend প্ল্যান নিন।`
          : `Free Explorer allows catalog browsing only. Upgrade to Soraka VIP or Otaku Legend to read "${item.title}".`,
        'vip'
      );
      return;
    }
    setReaderState({ item, chapterNumber: ch });
  };

  const handleSelectMedia = (item: MediaItem) => {
    if (isAdultMediaItem(item)) {
      if (activeFamilyProfile?.kidsSafe) {
        return;
      }
      if (!ageVerified18) {
        setPendingAdultMedia(item);
        return;
      }
    }
    const hasOfflineItem =
      !isOnline && offlineChapters.some((c) => c.mediaId === item.id);
    if (!user && !hasOfflineItem) {
      setAuthGateData({
        open: true,
        reason: formatAuthGateReason('select', item.title, locale),
        targetTitle: item.title,
        pendingAction: () => {
          setSelectedMedia(item);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        },
      });
      return;
    }
    setSelectedMedia(item);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (nextRoute: AppRoute) => {
    if (nextRoute === 'admin' && !canAccessAdminConsole) {
      setSelectedMedia(null);
      setRoute('discover');
      try {
        window.history.replaceState({}, '', '/');
      } catch {
        // ignore history error
      }
      return;
    }
    if (!user && (nextRoute === 'library' || nextRoute === 'search')) {
      setAuthGateData({
        open: true,
        reason: formatAuthGateReason(nextRoute === 'library' ? 'library' : 'search', undefined, locale),
        pendingAction: () => {
          setSelectedMedia(null);
          setRoute(nextRoute);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        },
      });
      return;
    }
    setSelectedMedia(null);
    if (nextRoute === 'manga') {
      setSearchMode('universal');
    }
    if (nextRoute !== 'admin' && window.location.pathname.toLowerCase().startsWith('/admin')) {
      try {
        window.history.replaceState({}, '', '/');
      } catch {
        // ignore history error
      }
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleQuickSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setAuthGateData({
        open: true,
        reason: formatAuthGateReason('search', undefined, locale),
        pendingAction: () => {
          setSelectedMedia(null);
          setRoute('search');
        },
      });
      return;
    }
    setSelectedMedia(null);
    setRoute('search');
  };

  if (activeReceiverCode || tvDisplayMode) {
    return (
      <CastReceiverView
        code={activeReceiverCode || undefined}
        tvDisplayMode={tvDisplayMode}
        onActivateCode={enterCastReceiver}
        onExit={exitCastReceiver}
      />
    );
  }

  if (user && !isSuperAdmin && (accountStatus === 'banned' || accountStatus === 'blocked')) {
    return (
      <div className="min-h-screen bg-[#050508] text-[#F4F5F7] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl bg-[#0e0b16] border border-red-500/45 p-8 text-center space-y-5 shadow-[0_28px_90px_rgba(239,68,68,0.25)]">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-red-500/20 border border-red-500/50 flex items-center justify-center text-red-400">
            <Ban className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-2xl font-black text-white">
              {accountStatus === 'banned' ? 'Account Permanently Banned' : 'Account Temporarily Blocked'}
            </h1>
            <p className="text-xs sm:text-sm text-[#CBD0DA] leading-relaxed">
              Access for <span className="font-mono text-white">{user.email}</span> has been suspended by the Super Admin. Contact{' '}
              <span className="text-[#c084fc] font-semibold">mashiyatcat@gmail.com</span> if you believe this is a mistake.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="w-full py-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white border border-white/15 flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen soraka-themed-shell flex flex-col overflow-x-clip selection:bg-[#a855f7] selection:text-white">
      {customization.siteTheme.ambienceEffect !== 'none' && (
        <div
          aria-hidden="true"
          className={`soraka-ambience-layer soraka-ambience-${customization.siteTheme.ambienceEffect}`}
        />
      )}

      <TopNav
        activeRoute={route}
        onNavigate={handleNavigate}
        user={user}
        notifications={releaseNotifications}
        onNotificationSelect={handleNotificationSelect}
        onMarkAllRead={markAllNotificationsRead}
        onAuthClick={() => {
          if (user) {
            handleNavigate('library');
          } else {
            setAuthGateData({
              open: true,
              reason:
                locale === 'bn'
                  ? 'আপনার প্রোফাইল, লাইব্রেরি এবং ওয়াচলিস্টে যেতে সাইন ইন করুন।'
                  : 'Sign in to access your profile, watchlists, and cloud bookmarks.',
            });
          }
        }}
      />

      <main className="relative z-10 flex-1">
        {selectedMedia ? (
          <MediaDetailView
            item={selectedMedia}
            similarItems={similarForSelected}
            onBack={() => setSelectedMedia(null)}
            onWatch={handleWatch}
            onStartWatchParty={handleStartWatchParty}
            onRead={handleRead}
            onSelectMedia={handleSelectMedia}
          />
        ) : route === 'search' ? (
          <SearchExploreView
            initialMode={searchMode}
            initialQuery={quickQuery}
            onSelectMedia={handleSelectMedia}
          />
        ) : route === 'news' ? (
          <AnimeIntelligenceHub
            onOpenTitle={(titleQuery) => {
              setQuickQuery(titleQuery);
              setSearchMode('universal');
              handleNavigate('search');
            }}
            onSelectMedia={handleSelectMedia}
          />
        ) : route === 'schedule' ? (
          <ReleaseScheduleView
            initialEntries={scheduleEntries}
            onSelectMedia={handleSelectMedia}
            onWatch={handleWatch}
          />
        ) : route === 'manga' ? (
          <MangaHomeView
            onSelectMedia={handleSelectMedia}
            onRead={handleRead}
            onOpenSearch={(q = '') => {
              setQuickQuery(q);
              setSearchMode('universal');
              handleNavigate('search');
            }}
            onSwitchToAnimeMode={() => handleNavigate('discover')}
          />
        ) : route === 'library' ? (
          <LibraryProfileView
            onSelectMedia={handleSelectMedia}
            onWatch={handleWatch}
            onRead={handleRead}
          />
        ) : route === 'admin' ? (
          <AdminDashboardView onExitAdmin={() => handleNavigate('discover')} />
        ) : (
          /* Discover Anime Mode Screen */
          <div className="pb-24 md:pb-16 space-y-10 animate-fade-in">
            {/* Hero Spotlight Carousel (Top 5 Trending items sliding) */}
            <section className="relative min-h-[500px] sm:min-h-[600px] flex items-end overflow-hidden border-b border-[#a855f7]/20 group">
              {safeHeroItems.map((item, idx) => {
                const isActive = idx === currentHeroIndex % safeHeroItems.length;
                return (
                  <div
                    key={item.id}
                    className={`absolute inset-0 transition-all duration-1000 ease-out ${
                      isActive ? 'opacity-100 scale-100 z-10 pointer-events-auto' : 'opacity-0 scale-105 z-0 pointer-events-none'
                    }`}
                  >
                    <MediaPoster
                      src={item.bannerUrl || item.coverUrl}
                      fallbackSrc={item.coverUrl}
                      alt={`${item.title} key visual`}
                      title={item.title}
                      origin={item.origin}
                      mediaType={item.mediaType}
                      eager
                      className={`absolute inset-0 w-full h-full object-cover object-center ${
                        isActive ? 'animate-ken-burns' : 'scale-105'
                      }`}
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#050508] via-[#050508]/60 to-black/30"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-r from-[#050508]/95 via-[#050508]/50 to-transparent"
                    />
                  </div>
                );
              })}

              {/* Ambient Obsidian-Purple Hero Aura & Decorative Chibi Mascot */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full bg-[#a855f7]/20 blur-[110px] z-10 animate-float"
              />
              <img
                src="/assets/aistudio/file_000000007f508208967038ed10d1d6d7_b7bb98b5.png"
                alt=""
                aria-hidden="true"
                className="hidden lg:block pointer-events-none select-none absolute right-6 xl:right-14 bottom-6 z-20 h-60 xl:h-72 w-auto object-contain drop-shadow-[0_14px_40px_rgba(168,85,247,0.55)] opacity-90 animate-float"
              />

              <div className="relative z-20 max-w-7xl w-full mx-auto px-4 sm:px-8 py-12 sm:py-16 space-y-5 lg:pr-72">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider bg-gradient-to-r from-[#d946ef] via-[#a855f7] to-[#7c3aed] text-white shadow-[0_0_22px_rgba(168,85,247,0.55)]">
                      Now Trending #{(currentHeroIndex % safeHeroItems.length) + 1}
                    </span>
                    {activeFamilyProfile?.kidsSafe && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#a855f7]/25 border border-[#a855f7]/45 text-[11px] font-bold text-[#f0abfc]">
                        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Kids Safe Active</span>
                      </span>
                    )}
                    <span className="text-xs sm:text-sm text-[#e9d5ff] font-medium">
                      {activeHero.origin} · {activeHero.mediaType} · {activeHero.year}
                    </span>
                    <div className="flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-black/60 backdrop-blur-md text-xs font-bold text-white border border-[#a855f7]/30">
                      <Star className="w-3.5 h-3.5 text-[#d946ef] fill-[#d946ef]" />
                      <span>{activeHero.rating.toFixed(1)}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleNavigate('manga')}
                    className="px-3.5 py-1.5 rounded-xl bg-[#120e1f]/85 hover:bg-[#1c1530] text-xs font-semibold text-[#e9d5ff] border border-[#a855f7]/35 backdrop-blur-md transition-all flex items-center gap-1.5"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-[#c084fc]" aria-hidden="true" />
                    <span>{t.switchToManga}</span>
                  </button>
                </div>

                <h1
                  className="font-display font-black text-white tracking-tight text-balance max-w-2xl leading-[1.05] drop-shadow-lg transition-opacity duration-300"
                  style={{ fontSize: 'clamp(2.2rem, 4.5vw, 4rem)' }}
                >
                  {activeHero.title}
                </h1>

                <p className="text-sm sm:text-base text-[#d8b4fe]/90 max-w-xl leading-relaxed line-clamp-3">
                  {activeHero.synopsis}
                </p>

                <div className="flex flex-wrap items-center gap-3.5 pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleWatch(
                        activeHero,
                        progress[activeHero.id]?.episodeNumber || 1
                      )
                    }
                    className="soraka-btn-primary px-6 py-3.5 text-sm rounded-xl flex items-center gap-2.5 active:scale-95"
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
                    <span>
                      {progress[activeHero.id]?.episodeNumber
                        ? `${t.resumeEp} ${progress[activeHero.id].episodeNumber}`
                        : t.watchEp1}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectMedia(activeHero)}
                    className="px-6 py-3.5 text-sm font-semibold rounded-xl bg-[#141022]/90 hover:bg-[#1e1833] text-[#F4F5F7] border border-[#a855f7]/30 backdrop-blur-md transition-colors"
                  >
                    {t.detailsReviews}
                  </button>
                </div>

                {/* Carousel Indicators / Dots & Controls */}
                <div className="flex items-center justify-between pt-4">
                  <div className="flex items-center gap-2">
                    {safeHeroItems.map((item, idx) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setCurrentHeroIndex(idx)}
                        aria-label={`Go to trending slide ${idx + 1}`}
                        className={`h-2 transition-all rounded-full ${
                          idx === currentHeroIndex % safeHeroItems.length
                            ? 'w-8 bg-[#a855f7]'
                            : 'w-2 bg-white/30 hover:bg-white/60'
                        }`}
                      />
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setCurrentHeroIndex((prev) => (prev - 1 + safeHeroItems.length) % safeHeroItems.length)
                      }
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-black/65 hover:bg-[#a855f7] text-white border border-[#a855f7]/35 backdrop-blur-md transition-colors"
                      aria-label="Previous trending anime"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrentHeroIndex((prev) => (prev + 1) % safeHeroItems.length)}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-black/65 hover:bg-[#a855f7] text-white border border-[#a855f7]/35 backdrop-blur-md transition-colors"
                      aria-label="Next trending anime"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Quick Universal Search Workspace Bar & Genre Filter Tabs */}
            <section className="max-w-7xl mx-auto px-4 sm:px-8 space-y-6">
              <form
                onSubmit={handleQuickSearchSubmit}
                className="bg-[#0e0b16] border border-[#a855f7]/25 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row items-stretch md:items-center gap-3 shadow-xl backdrop-blur-xl"
              >
                <div
                  role="group"
                  aria-label="Search mode"
                  className="inline-flex items-center p-1 bg-[#050508] rounded-xl border border-white/[0.08] shrink-0 self-start md:self-auto"
                >
                  <button
                    type="button"
                    onClick={() => setSearchMode('normal')}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap min-h-[38px] transition-all ${
                      searchMode === 'normal'
                        ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white shadow'
                        : 'text-[#9BA1AE] hover:text-white'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Normal</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSearchMode('universal')}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap min-h-[38px] transition-all ${
                      searchMode === 'universal'
                        ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white shadow'
                        : 'text-[#9BA1AE] hover:text-white'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Universal</span>
                  </button>
                </div>

                <div className="relative flex-1">
                  <Search
                    className="w-4 h-4 text-[#c084fc] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={quickQuery}
                    onChange={(e) => setQuickQuery(e.target.value)}
                    aria-label="Quick search titles"
                    placeholder={
                      searchMode === 'universal'
                        ? 'Universal search across Anime, Manga, Manhwa, Chinese, Japanese, English...'
                        : 'Search anime, donghua, films...'
                    }
                    className="w-full pl-11 pr-4 py-3 bg-[#050508] border border-white/[0.08] focus:border-[#a855f7] rounded-xl text-sm text-[#F4F5F7] placeholder-[#9BA1AE] focus:outline-none transition-colors min-h-[44px]"
                  />
                </div>

                <button
                  type="submit"
                  className="soraka-btn-primary px-6 py-3 text-sm rounded-xl whitespace-nowrap min-h-[44px]"
                >
                  Search
                </button>
              </form>

              {/* Genre Filter Ribbon with Smooth Scroll Arrows */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => genreRibbonRef.current?.scrollBy({ left: -240, behavior: 'smooth' })}
                  aria-label="Scroll genres left"
                  className="hidden sm:flex shrink-0 w-9 h-9 rounded-xl bg-[#0e0b16] hover:bg-[#1b142c] text-[#c084fc] border border-[#a855f7]/25 items-center justify-center transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div
                  ref={genreRibbonRef}
                  role="region"
                  aria-label="Genre filters"
                  className="flex-1 flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar"
                >
                  {['All', ...ALL_GENRES.slice(0, 10)].map((genre) => {
                    const isActive = selectedGenreTab === genre;
                    return (
                      <button
                        key={genre}
                        type="button"
                        onClick={() => selectExploreGenre(genre)}
                        className={`px-4 py-2 text-xs font-semibold rounded-xl whitespace-nowrap transition-all shrink-0 min-h-[38px] ${
                          isActive
                            ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white shadow-[0_0_16px_rgba(168,85,247,0.4)]'
                            : 'bg-[#0e0b16] text-[#9BA1AE] hover:text-white border border-white/[0.08]'
                        }`}
                      >
                        {genre}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => genreRibbonRef.current?.scrollBy({ left: 240, behavior: 'smooth' })}
                  aria-label="Scroll genres right"
                  className="hidden sm:flex shrink-0 w-9 h-9 rounded-xl bg-[#0e0b16] hover:bg-[#1b142c] text-[#c084fc] border border-[#a855f7]/25 items-center justify-center transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Crunchyroll-Inspired Explore by Visual Genre Cards Grid */}
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg sm:text-xl font-extrabold text-white">
                    {locale === 'bn' ? 'জনরা অনুযায়ী এক্সপ্লোর করুন' : 'Explore by Visual Genre'}
                  </h2>
                  {selectedGenreTab !== 'All' && (
                    <button
                      type="button"
                      onClick={() => selectExploreGenre('All')}
                      className="text-xs font-semibold text-[#c084fc] hover:text-white"
                    >
                      {locale === 'bn' ? 'সব জনরা দেখুন' : 'Reset Genre'}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 sm:gap-3">
                  {ALL_VISUAL_GENRES.map((vg) => {
                    const isSelected =
                      selectedGenreTab.toLowerCase() === vg.genre.toLowerCase();
                    return (
                      <button
                        key={vg.genre}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() =>
                          selectExploreGenre(isSelected ? 'All' : vg.genre)
                        }
                        className={`group relative h-24 rounded-2xl overflow-hidden border text-left transition-all ${
                          isSelected
                            ? 'border-[#d946ef] ring-2 ring-[#a855f7] shadow-[0_0_22px_rgba(168,85,247,0.45)]'
                            : 'border-white/[0.08] hover:border-[#a855f7]/55'
                        }`}
                      >
                        <MediaPoster
                          src={vg.coverUrl}
                          alt={vg.genre}
                          title={vg.genre}
                          className="absolute inset-0 w-full h-full object-cover opacity-65 group-hover:scale-110 transition-transform duration-500"
                        />
                        <div
                          aria-hidden="true"
                          className="absolute inset-0"
                          style={{
                            background: `linear-gradient(180deg, rgba(5,5,8,0.18) 0%, ${vg.accentTo}d9 100%)`,
                          }}
                        />
                        <div className="relative z-10 h-full p-2.5 flex flex-col justify-end">
                          <span className="text-xs font-extrabold text-white leading-tight drop-shadow">
                            {locale === 'bn' ? vg.titleBn : vg.genre}
                          </span>
                          <span className="text-[10px] text-[#e9d5ff]/85 line-clamp-1 mt-0.5">
                            {vg.tagline}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {selectedGenreTab !== 'All' ? (
              /* Dedicated Explore-Style Filtered Anime Results View */
              <section
                ref={genreExploreRef}
                aria-label={`${selectedGenreTab} Explore Results`}
                className="max-w-7xl mx-auto px-4 sm:px-8 space-y-5 scroll-mt-20"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0e0b16] border border-[#a855f7]/35 rounded-2xl p-4 sm:p-5">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-[11px] font-bold uppercase tracking-wider text-white">
                        {locale === 'bn' ? 'জনরা এক্সপ্লোর' : 'Genre Explore'}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-[#161124] border border-[#a855f7]/30 text-xs font-mono-nums text-[#c084fc]">
                        {genreFilteredAnime.length} {locale === 'bn' ? 'টি অ্যানিমে' : 'Anime'}
                      </span>
                    </div>
                    <h2 className="font-display text-xl sm:text-2xl font-extrabold text-white">
                      {locale === 'bn'
                        ? `${activeVisualGenre?.titleBn || selectedGenreTab} — শুধুমাত্র এই ক্যাটাগরির অ্যানিমে`
                        : `${selectedGenreTab} Anime Collection`}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#9BA1AE]">
                      {activeVisualGenre?.tagline ||
                        `Showing all worldwide ${selectedGenreTab} Anime, Donghua & Films`}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setQuickQuery(selectedGenreTab);
                        setSearchMode('normal');
                        handleNavigate('search');
                      }}
                      className="px-4 py-2 rounded-xl bg-[#161224] hover:bg-[#231b38] border border-[#a855f7]/35 text-xs font-semibold text-[#e9d5ff] flex items-center gap-1.5 min-h-[38px]"
                    >
                      <Search className="w-3.5 h-3.5 text-[#c084fc]" aria-hidden="true" />
                      <span>
                        {locale === 'bn' ? 'ইউনিভার্সাল সার্চ' : 'Deep Search'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => selectExploreGenre('All')}
                      className="soraka-btn-primary px-4 py-2 rounded-xl text-xs font-bold text-white min-h-[38px]"
                    >
                      {locale === 'bn' ? 'সব ক্যাটাগরি দেখুন' : 'Show All Categories'}
                    </button>
                  </div>
                </div>

                {infiniteAnimeLoading && genreFilteredAnime.length === 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                    {Array.from({ length: 12 }).map((_, i) => (
                      <div
                        key={i}
                        className="aspect-[3/4] rounded-2xl soraka-skeleton"
                      />
                    ))}
                  </div>
                ) : genreFilteredAnime.length === 0 ? (
                  <div className="bg-[#0e0b16] border border-[#a855f7]/25 rounded-2xl p-8 text-center space-y-3">
                    <p className="text-sm font-semibold text-white">
                      {locale === 'bn'
                        ? `"${selectedGenreTab}" ক্যাটাগরিতে এই মুহূর্তে কোনো অ্যানিমে পাওয়া যায়নি।`
                        : `No anime titles matched "${selectedGenreTab}" yet.`}
                    </p>
                    <button
                      type="button"
                      onClick={() => selectExploreGenre('All')}
                      className="soraka-btn-primary px-5 py-2.5 rounded-xl text-xs font-bold text-white"
                    >
                      {locale === 'bn' ? 'হোম ফিডে ফিরে যান' : 'Back to All Categories'}
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                    {genreFilteredAnime.map((item, idx) => (
                      <MediaCard
                        key={`genre-${selectedGenreTab}-${item.id}`}
                        item={item}
                        index={idx}
                        progress={progress[item.id]}
                        onSelect={handleSelectMedia}
                      />
                    ))}
                  </div>
                )}

                <div ref={animeSentinelRef} className="pt-2 flex justify-center">
                  {infiniteAnimeHasMore && (
                    <button
                      type="button"
                      disabled={infiniteAnimeLoading}
                      onClick={() => void loadInfiniteAnimePage(infiniteAnimePage + 1, false)}
                      className="px-6 py-3 rounded-xl bg-[#0e0b16] hover:bg-[#191229] border border-[#a855f7]/40 text-xs sm:text-sm font-bold text-[#e9d5ff] flex items-center gap-2 transition-all"
                    >
                      {infiniteAnimeLoading ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[#d946ef]" />
                      ) : (
                        <InfinityIcon className="w-4 h-4 text-[#d946ef]" />
                      )}
                      <span>
                        {infiniteAnimeLoading
                          ? locale === 'bn'
                            ? `${selectedGenreTab} অ্যানিমে লোড হচ্ছে...`
                            : `Loading more ${selectedGenreTab} anime...`
                          : locale === 'bn'
                            ? `আরও ${selectedGenreTab} অ্যানিমে দেখুন`
                            : `Load More ${selectedGenreTab} Anime`}
                      </span>
                    </button>
                  )}
                </div>
              </section>
            ) : (
              <>
            {/* Continue Watching & Reading Bookmarks */}
            {continueList.length > 0 && (
              <section className="max-w-7xl mx-auto px-4 sm:px-8 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F5F7]">
                    {t.continueTitle}
                  </h2>
                  <button
                    type="button"
                    onClick={() => handleNavigate('library')}
                    className="text-xs sm:text-sm font-medium text-[#c084fc] hover:text-white"
                  >
                    {t.viewAllHistory}
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                  {continueList.slice(0, 6).map(({ item, prog }) => (
                    <MediaCard
                      key={item.id}
                      item={item}
                      progress={prog}
                      onSelect={(it) =>
                        isReadableMediaType(it.mediaType)
                          ? handleRead(it, prog.chapterNumber || 1)
                          : handleWatch(it, prog.episodeNumber || 1)
                      }
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Personalized Recommendations */}
            {(loadingHomeFeed || safeRecommendations.length > 0) && (
              <section className="max-w-7xl mx-auto px-4 sm:px-8 space-y-4">
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F5F7]">
                    {t.recommendedTitle}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#9BA1AE] mt-0.5">
                    {t.recommendedSub}
                  </p>
                </div>
                {loadingHomeFeed && safeRecommendations.length === 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div key={i} className="aspect-[3/4] rounded-2xl soraka-skeleton" />
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                    {safeRecommendations.slice(0, 6).map(({ item, reason }, idx) => (
                      <MediaCard
                        key={item.id}
                        item={item}
                        index={idx}
                        progress={progress[item.id]}
                        reason={reason}
                        onSelect={handleSelectMedia}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Live Ongoing Anime Releases Shelf */}
            <section className="max-w-7xl mx-auto px-4 sm:px-8 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F5F7]">
                    {t.ongoingTitle}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#9BA1AE] mt-0.5">
                    {t.ongoingSub}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleNavigate('schedule')}
                  className="text-xs sm:text-sm font-medium text-[#c084fc] hover:text-white shrink-0"
                >
                  {t.schedule}
                </button>
              </div>
              {loadingHomeFeed && filteredOngoing.length === 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="aspect-[3/4] rounded-2xl soraka-skeleton" />
                  ))}
                </div>
              ) : filteredOngoing.length === 0 ? (
                <div className="bg-[#0e0b16] border border-[#a855f7]/20 rounded-xl p-6 text-sm text-[#9BA1AE]">
                  No ongoing anime matched the selected genre filter.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                  {filteredOngoing.slice(0, 12).map((item, idx) => (
                    <MediaCard
                      key={item.id}
                      item={item}
                      index={idx}
                      progress={progress[item.id]}
                      onSelect={handleSelectMedia}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Live Completed Anime Series Shelf */}
            <section className="max-w-7xl mx-auto px-4 sm:px-8 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F5F7]">
                    {t.completedTitle}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#9BA1AE] mt-0.5">
                    {t.completedSub}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSearchMode('normal');
                    handleNavigate('search');
                  }}
                  className="text-xs sm:text-sm font-medium text-[#c084fc] hover:text-white shrink-0"
                >
                  {t.exploreCatalog}
                </button>
              </div>
              {loadingHomeFeed && filteredCompleted.length === 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="aspect-[3/4] rounded-2xl soraka-skeleton" />
                  ))}
                </div>
              ) : filteredCompleted.length === 0 ? (
                <div className="bg-[#0e0b16] border border-[#a855f7]/20 rounded-xl p-6 text-sm text-[#9BA1AE]">
                  No completed anime matched the selected genre filter.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                  {filteredCompleted.slice(0, 12).map((item, idx) => (
                    <MediaCard
                      key={item.id}
                      item={item}
                      index={idx}
                      progress={progress[item.id]}
                      onSelect={handleSelectMedia}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Soraka VIP Sanctuary & Watch Party Premium Showcase Banner */}
            <section className="max-w-7xl mx-auto px-4 sm:px-8">
              <div className="relative overflow-hidden rounded-3xl border border-[#a855f7]/40 p-6 sm:p-10 shadow-[0_24px_80px_rgba(124,58,237,0.22)]">
                <img
                  src="/src/assets/images/soraka_aurora_sanctuary_1796372588149.jpg"
                  alt="Soraka Aurora Kyoto Rooftop Sanctuary"
                  className="absolute inset-0 w-full h-full object-cover opacity-60"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-r from-[#050508]/92 via-[#0e0b16]/72 to-[#160b29]/45"
                />
                <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
                  <div className="max-w-xl space-y-3">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#a855f7]/25 border border-[#d946ef]/45 text-[11px] font-bold uppercase tracking-wider text-[#f0abfc]">
                      <Sparkles className="w-3.5 h-3.5 text-[#d946ef]" />
                      <span>
                        {locale === 'bn'
                          ? 'সোরাকা অরোরা স্যাংচুয়ারি · কো-ওয়াচ ও টিভি কাস্ট'
                          : 'Soraka VIP Sanctuary & Live Watch Party'}
                      </span>
                    </span>
                    <h2 className="font-display text-2xl sm:text-3xl font-black text-white leading-tight">
                      {locale === 'bn'
                        ? 'বন্ধুদের সাথে একসাথে অ্যানিমে দেখুন, অথবা স্মার্ট টিভিতে কাস্ট করুন'
                        : 'Host Synced Watch Parties & Stream Crystal-Clear 4K to Smart TV'}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#CBD0DA] leading-relaxed">
                      {locale === 'bn'
                        ? 'এক ক্লিকেই লাইভ ওয়াচ পার্টি রুম তৈরি করুন, স্মার্ট টিভিতে QR কোড দিয়ে কাস্ট করুন এবং যেকোনো ডিভাইস থেকে নিরবচ্ছিন্ন অ্যানিমে ও মাঙ্গা উপভোগ করুন।'
                        : 'Create an instant real-time Watch Party room, pair your Smart TV in seconds, and enjoy smooth Anime & Manga streaming on any device.'}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={openWatchPartyLauncher}
                        className="soraka-btn-primary px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-white flex items-center gap-2"
                      >
                        <Users className="w-4 h-4" />
                        <span>{locale === 'bn' ? 'ওয়াচ পার্টি চালু করুন' : 'Launch Watch Party'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openCastModal(null)}
                        className="px-4 py-2.5 rounded-xl bg-[#161224]/90 hover:bg-[#231b38] border border-[#a855f7]/40 text-xs sm:text-sm font-semibold text-[#e9d5ff] flex items-center gap-2"
                      >
                        <Cast className="w-4 h-4 text-[#c084fc]" />
                        <span>{locale === 'bn' ? 'টিভি কাস্ট হাব' : 'Smart TV Cast'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openPricingModal(undefined, 'vip')}
                        className="px-4 py-2.5 rounded-xl bg-[#d946ef]/20 hover:bg-[#d946ef]/35 border border-[#d946ef]/45 text-xs sm:text-sm font-bold text-[#f0abfc] flex items-center gap-1.5"
                      >
                        <Crown className="w-4 h-4" />
                        <span>{locale === 'bn' ? 'মেম্বারশিপ প্ল্যান' : 'Membership Plans'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Three Chibi Mascot Guardians Showcase */}
                  <div className="flex items-end gap-3 self-center lg:self-auto shrink-0">
                    {[
                      {
                        src: '/assets/aistudio/file_00000000bf4482088128e176b3d45a7b_ab5159db.png',
                        label: 'Explorer',
                      },
                      {
                        src: '/assets/aistudio/file_000000007f508208967038ed10d1d6d7_b7bb98b5.png',
                        label: 'VIP',
                      },
                      {
                        src: '/assets/aistudio/file_00000000687082089bf9940954b8abef_6879c6e9.png',
                        label: 'Legend',
                      },
                    ].map((m) => (
                      <div
                        key={m.label}
                        className="w-20 sm:w-24 h-24 sm:h-28 rounded-2xl bg-[#0e0b16]/80 border border-[#a855f7]/35 p-2 flex flex-col items-center justify-end backdrop-blur-md shadow-[0_12px_30px_rgba(168,85,247,0.28)]"
                      >
                        <img
                          src={m.src}
                          alt={`Soraka ${m.label} mascot`}
                          className="h-16 sm:h-20 w-auto object-contain drop-shadow-[0_6px_14px_rgba(217,70,239,0.5)]"
                        />
                        <span className="text-[10px] font-bold text-[#e9d5ff] mt-0.5">{m.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* Trending Manga, Manhwa & Manhua Shelf */}
            <section className="max-w-7xl mx-auto px-4 sm:px-8 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F5F7]">
                    {t.mangaShelfTitle}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#9BA1AE] mt-0.5">
                    {t.mangaShelfSub}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSearchMode('universal');
                    handleNavigate('manga');
                  }}
                  className="text-xs sm:text-sm font-medium text-[#c084fc] hover:text-white shrink-0"
                >
                  {t.openReader}
                </button>
              </div>
              {loadingHomeFeed && filteredManga.length === 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="aspect-[3/4] rounded-2xl soraka-skeleton" />
                  ))}
                </div>
              ) : filteredManga.length === 0 ? (
                <div className="bg-[#0e0b16] border border-[#a855f7]/20 rounded-xl p-6 text-sm text-[#9BA1AE]">
                  No manga or manhwa matched the selected genre filter.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                  {filteredManga.slice(0, 12).map((item, idx) => (
                    <MediaCard
                      key={item.id}
                      item={item}
                      index={idx}
                      progress={progress[item.id]}
                      onSelect={handleSelectMedia}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Endless Anime & Donghua Universe (True Infinite Scroll) */}
            <section
              aria-label="Endless Anime and Donghua Universe"
              className="max-w-7xl mx-auto px-4 sm:px-8 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#d946ef]/30 to-[#7c3aed]/30 border border-[#a855f7]/45 flex items-center justify-center text-[#f0abfc]">
                    <InfinityIcon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F4F5F7]">
                      {locale === 'bn'
                        ? 'অবিরাম অ্যানিমে ও ডংহুয়া ইউনিভার্স'
                        : 'Endless Anime & Donghua Universe'}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#9BA1AE] mt-0.5">
                      {locale === 'bn'
                        ? 'নিচে স্ক্রল করলেই হাজার হাজার অ্যানিমে ও ডংহুয়া স্বয়ংক্রিয়ভাবে লোড হতে থাকবে'
                        : 'Scroll endlessly through thousands of worldwide Anime, Donghua & Movies — loads live as you scroll'}
                    </p>
                  </div>
                </div>
                <span className="px-3 py-1 rounded-lg bg-[#0e0b16] border border-[#a855f7]/30 text-xs font-mono-nums text-[#c084fc]">
                  {infiniteAnimeItems.length} Titles Loaded · Page {infiniteAnimePage}
                </span>
              </div>

              {infiniteAnimeItems.length === 0 && infiniteAnimeLoading ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                  {Array.from({ length: 12 }).map((_, i) => (
                    <div
                      key={i}
                      className="aspect-[3/4] rounded-2xl soraka-skeleton"
                    />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-6">
                  {infiniteAnimeItems
                    .filter((m) => isItemAllowedForProfile(m, activeFamilyProfile))
                    .map((item, idx) => (
                      <MediaCard
                        key={`inf-anime-${item.id}`}
                        item={item}
                        index={idx}
                        progress={progress[item.id]}
                        onSelect={handleSelectMedia}
                      />
                    ))}
                </div>
              )}

              <div ref={animeSentinelRef} className="pt-2 flex justify-center">
                {infiniteAnimeHasMore && (
                  <button
                    type="button"
                    disabled={infiniteAnimeLoading}
                    onClick={() => void loadInfiniteAnimePage(infiniteAnimePage + 1, false)}
                    className="px-6 py-3 rounded-xl bg-[#0e0b16] hover:bg-[#191229] border border-[#a855f7]/40 text-xs sm:text-sm font-bold text-[#e9d5ff] flex items-center gap-2 transition-all"
                  >
                    {infiniteAnimeLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#d946ef]" />
                    ) : (
                      <InfinityIcon className="w-4 h-4 text-[#d946ef]" />
                    )}
                    <span>
                      {infiniteAnimeLoading
                        ? locale === 'bn'
                          ? 'আরও অ্যানিমে লোড হচ্ছে...'
                          : 'Loading more anime...'
                        : locale === 'bn'
                          ? 'আরও অ্যানিমে দেখুন'
                          : 'Load More Anime & Donghua'}
                    </span>
                  </button>
                )}
              </div>
            </section>
              </>
            )}
          </div>
        )}
      </main>

      {/* Minimalist Glass Footer */}
      <footer className="relative z-10 soraka-themed-footer py-10 mb-16 xl:mb-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 text-xs text-[#9BA1AE]">
          <div className="flex items-center gap-4">
            <img
              src="/assets/aistudio/file_00000000bf4482088128e176b3d45a7b_ab5159db.png"
              alt="Soraka companion mascot"
              className="hidden sm:block h-14 w-auto object-contain drop-shadow-[0_6px_18px_rgba(168,85,247,0.45)]"
            />
            <div className="space-y-2">
              <img
                src={sorakaBrandLogo}
                alt="soraka.tv"
                loading="eager"
                onError={(e) => {
                  const img = e.currentTarget;
                  if (!img.dataset.fallbackTried) {
                    img.dataset.fallbackTried = '1';
                    img.src = '/pwa-192x192.png';
                  }
                }}
                className="h-10 sm:h-12 w-auto object-contain"
              />
              <p>© 2026 soraka.tv · Worldwide Anime, Donghua, Manga & Manhwa Streaming Platform.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-6 font-semibold">
            <button type="button" onClick={() => handleNavigate('discover')} className="hover:text-white">
              {t.animeMode}
            </button>
            <button type="button" onClick={() => handleNavigate('manga')} className="hover:text-white">
              {t.mangaMode}
            </button>
            <button type="button" onClick={() => handleNavigate('schedule')} className="hover:text-white">
              {t.schedule}
            </button>
            <button
              type="button"
              onClick={() => {
                setSearchMode('universal');
                handleNavigate('search');
              }}
              className="hover:text-white"
            >
              {t.search}
            </button>
            <button type="button" onClick={() => handleNavigate('library')} className="hover:text-white">
              {t.myLibrary}
            </button>
          </div>
        </div>
      </footer>

      <OfflineIndicator label={t.offlineBanner} />

      {showBackToTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Scroll back to top"
          className="fixed bottom-20 xl:bottom-6 right-4 sm:right-6 z-30 w-11 h-11 rounded-full bg-gradient-to-br from-[#d946ef] to-[#7c3aed] text-white shadow-[0_6px_24px_rgba(168,85,247,0.5)] border border-white/20 flex items-center justify-center hover:scale-105 transition-transform"
        >
          <ArrowUp className="w-5 h-5" aria-hidden="true" />
        </button>
      )}

      {/* Immersive Video Player Modal */}
      {playerState && (
        <VideoPlayerModal
          item={playerState.item}
          initialEpisodeNumber={playerState.episodeNumber}
          initialWatchPartyCode={playerState.partyCode}
          autoOpenWatchParty={playerState.autoOpenWatchParty}
          autoCreateWatchParty={playerState.autoCreateWatchParty}
          onClose={() => {
            setPlayerState(null);
            setActiveWatchPartyCode(null);
            try {
              const u = new URL(window.location.href);
              if (u.searchParams.has('party')) {
                u.searchParams.delete('party');
                window.history.replaceState({}, '', u.toString());
              }
            } catch {
              // ignore URL errors
            }
          }}
        />
      )}

      {/* Immersive Manga / Manhwa / Manhua Chapter Reader Modal */}
      {readerState && (
        <MangaReaderModal
          item={readerState.item}
          initialChapterNumber={readerState.chapterNumber}
          onClose={() => setReaderState(null)}
        />
      )}

      {/* 3-Tier Membership Pricing Modal */}
      <SubscriptionPricingModal
        isOpen={pricingModalState.isOpen}
        onClose={closePricingModal}
        highlightTier={pricingModalState.highlightTier}
        blockedReason={pricingModalState.blockedReason}
      />

      {/* PIN-Locked Family Profiles Modal */}
      <FamilyProfileModal isOpen={familyModalOpen} onClose={closeFamilyModal} />

      {/* Watch Party Co-Watching Room Launcher */}
      <WatchPartyLauncherModal
        isOpen={watchPartyLauncherOpen}
        onClose={closeWatchPartyLauncher}
        availableAnime={allKnownItems.filter(
          (m) => !isReadableMediaType(m.mediaType) && isItemAllowedForProfile(m, activeFamilyProfile)
        )}
        onEnterPartyPlayer={(item, ep, partyCode) => {
          handledPartyCodesRef.current.add(partyCode);
          if (!user) {
            setAuthGateData({
              open: true,
              reason: formatAuthGateReason('watch', item.title, locale, ep),
              targetTitle: item.title,
              pendingAction: () => setPlayerState({ item, episodeNumber: ep, partyCode }),
            });
            return;
          }
          setPlayerState({ item, episodeNumber: ep, partyCode });
        }}
      />

      {/* Cross-Device & Smart TV Cast Modal */}
      <CastModal />

      {/* Discord-Style UI & Profile Customization Studio */}
      <CustomizationStudioModal />

      {/* One-Time 18+ Age Verification Gate when opening a mature search result */}
      <AgeVerificationModal
        isOpen={Boolean(pendingAdultMedia)}
        onClose={() => setPendingAdultMedia(null)}
        onVerified={() => {
          const target = pendingAdultMedia;
          setPendingAdultMedia(null);
          if (target) {
            setSelectedMedia(target);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }}
      />

      {/* Mandatory Inescapable Auth Gate */}
      <AuthGateModal
        isOpen={authGateData.open}
        reason={authGateData.reason}
        targetTitle={authGateData.targetTitle}
        onOpenPricing={() =>
          openPricingModal(
            locale === 'bn'
              ? 'ফ্রি, ভিআইপি ও লিজেন্ড — ৩টি মেম্বারশিপ প্ল্যান দেখুন। আনলক করতে সাইন ইন করুন।'
              : 'Explore our 3 plans (Free Explorer, Soraka VIP & Otaku Legend). Sign in to subscribe & unlock.',
            'vip'
          )
        }
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <I18nProvider>
        <PlatformProvider>
          <SorakaPlatformApp />
        </PlatformProvider>
      </I18nProvider>
    </ErrorBoundary>
  );
}
