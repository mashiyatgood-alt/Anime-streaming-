import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Bookmark,
  Camera,
  Check,
  Copy,
  Crown,
  Film,
  FolderPlus,
  HardDriveDownload,
  ImagePlus,
  Layers,
  Lock,
  LogIn,
  LogOut,
  Pencil,
  Play,
  ShieldCheck,
  Smartphone,
  Trash2,
  User,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { ALL_GENRES, WORLDWIDE_CATALOG } from '../data/catalog';
import {
  PROFILE_AVATAR_OPTIONS,
  PROFILE_BANNER_OPTIONS,
} from '../data/profileCustomization';
import { SUBSCRIPTION_PLANS } from '../data/subscriptions';
import { useI18n } from '../context/I18nContext';
import { usePlatform } from '../context/PlatformContext';
import type {
  AudioLanguage,
  MediaItem,
  VideoResolution,
} from '../types/media';
import { formatCollectionShareText } from '../utils/collections';
import {
  formatBytesLabel,
  getDeviceStorageSummary,
  type DeviceStorageSummary,
} from '../utils/offlineVault';
import { formatProgressLabel, isReadableMediaType } from '../utils/progress';
import { DiscordProfileCard } from './DiscordProfileCard';
import { MediaPoster } from './MediaPoster';
import { PWAInstallButton } from './PWAInstallButton';
import { SmartDropdown } from './SmartDropdown';

interface LibraryProfileViewProps {
  onSelectMedia: (item: MediaItem) => void;
  onWatch: (item: MediaItem, ep?: number) => void;
  onRead: (item: MediaItem, ch?: number) => void;
}

type LibraryTab =
  | 'bookmarks'
  | 'watchlist'
  | 'collections'
  | 'offline'
  | 'favorites'
  | 'liked'
  | 'profile';

export function LibraryProfileView({
  onSelectMedia,
  onWatch,
  onRead,
}: LibraryProfileViewProps) {
  const { locale } = useI18n();
  const {
    user,
    authError,
    profile,
    library,
    progress,
    extraCatalogItems,
    collections,
    offlineChapters,
    offlineEpisodes,
    offlineEpisodeProgress,
    signInWithGoogle,
    signOutUser,
    updateProfilePrefs,
    removeProgressBookmark,
    createCollection,
    toggleInCollection,
    deleteCollection,
    deleteOfflineChapter,
    cancelOfflineEpisodeDownload,
    deleteOfflineEpisode,
    clearAllOfflineStorage,
    activeFamilyProfile,
    openFamilyModal,
    subscription,
    openPricingModal,
    customization,
    openCustomizationStudio,
  } = usePlatform();

  const activePlan =
    SUBSCRIPTION_PLANS.find((p) => p.id === subscription.tier) || SUBSCRIPTION_PLANS[0];

  const [activeTab, setActiveTab] = useState<LibraryTab>('bookmarks');
  const [savedPrefToast, setSavedPrefToast] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [newCollectionDesc, setNewCollectionDesc] = useState('');
  const [copiedCollectionId, setCopiedCollectionId] = useState<string | null>(null);
  const [customizerTab, setCustomizerTab] = useState<'avatar' | 'banner' | null>(null);
  const [avatarCategoryFilter, setAvatarCategoryFilter] = useState<'All' | 'Soraka Mascots' | 'Anime Heroes' | 'Dark Legends'>('All');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);
  const customizerModalRef = useRef<HTMLDivElement | null>(null);
  const customizerOverlayRef = useRef<HTMLDivElement | null>(null);
  const [deviceStorage, setDeviceStorage] = useState<DeviceStorageSummary | null>(null);
  const [confirmClearOffline, setConfirmClearOffline] = useState(false);

  useEffect(() => {
    if (customizerTab) {
      if (customizerModalRef.current) {
        customizerModalRef.current.scrollTop = 0;
        customizerModalRef.current.focus({ preventScroll: true });
      }
      if (customizerOverlayRef.current) {
        customizerOverlayRef.current.scrollTop = 0;
      }
    }
  }, [customizerTab]);

  useEffect(() => {
    if (activeTab !== 'offline') return;
    let active = true;
    void getDeviceStorageSummary().then((summary) => {
      if (active) setDeviceStorage(summary);
    });
    return () => {
      active = false;
    };
  }, [activeTab, offlineEpisodes, offlineChapters]);

  const catalogById = useMemo(() => {
    const map = new Map<string, MediaItem>();
    for (const m of WORLDWIDE_CATALOG) map.set(m.id, m);
    for (const m of Object.values(extraCatalogItems)) map.set(m.id, m);
    return map;
  }, [extraCatalogItems]);

  const progressList = useMemo(
    () => Object.values(progress).sort((a, b) => b.updatedAtMs - a.updatedAtMs),
    [progress]
  );

  const watchlistItems = useMemo(
    () =>
      Object.values(library)
        .filter((e) => e.watchlistStatus !== 'None')
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs),
    [library]
  );

  const favoriteItems = useMemo(
    () =>
      Object.values(library)
        .filter((e) => e.isFavorite)
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs),
    [library]
  );

  const likedItems = useMemo(
    () =>
      Object.values(library)
        .filter((e) => e.isLiked)
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs),
    [library]
  );

  const stats = useMemo(() => {
    let episodesWatched = 0;
    let chaptersRead = 0;
    for (const p of progressList) {
      if (isReadableMediaType(p.mediaType)) {
        chaptersRead += Math.max(0, p.chapterNumber || 0);
      } else {
        episodesWatched += Math.max(0, p.episodeNumber || 0);
      }
    }
    const completedCount = Object.values(library).filter(
      (e) => e.watchlistStatus === 'Completed'
    ).length;
    return {
      episodesWatched,
      chaptersRead,
      completedCount,
      offlineCount: offlineChapters.length + offlineEpisodes.length,
    };
  }, [library, offlineChapters.length, offlineEpisodes.length, progressList]);

  const resolveMediaItem = (
    mediaId: string,
    fallback: {
      title: string;
      mediaType: MediaItem['mediaType'];
      origin: MediaItem['origin'];
      coverUrl: string;
      genres: string[];
    }
  ): MediaItem => {
    const found = catalogById.get(mediaId);
    if (found) return found;
    return {
      id: mediaId,
      title: fallback.title,
      mediaType: fallback.mediaType,
      origin: fallback.origin,
      year: 2026,
      status: 'Ongoing',
      studioOrAuthor: 'soraka.tv Archive',
      rating: 8.8,
      ratingCount: 100,
      popularity: 500,
      genres: fallback.genres,
      synopsis: 'Saved in your soraka.tv personal library.',
      coverUrl: fallback.coverUrl,
      bannerUrl: fallback.coverUrl,
      audioLanguages: ['Japanese', 'English', 'Bangla'],
      subtitleLanguages: ['English', 'Bangla'],
      resolutions: ['Auto', '1080p', '720p'],
      episodeCount: 12,
      chapterCount: 24,
      sourceLabel: 'Personal Library',
    };
  };

  const handleToggleGenrePref = async (genre: string) => {
    const current = profile.favoriteGenres || [];
    const next = current.includes(genre)
      ? current.filter((g) => g !== genre)
      : [...current, genre].slice(0, 12);
    await updateProfilePrefs({ favoriteGenres: next });
    setSavedPrefToast(true);
    window.setTimeout(() => setSavedPrefToast(false), 1800);
  };

  const handleCreateCollection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCollectionName.trim()) return;
    createCollection(newCollectionName, newCollectionDesc);
    setNewCollectionName('');
    setNewCollectionDesc('');
  };

  const handleCopyCollection = async (colId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard blocked in sandboxed iframe — still show copied state
    }
    setCopiedCollectionId(colId);
    window.setTimeout(() => setCopiedCollectionId(null), 2000);
  };

  const handleAvatarFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    if (!file.type.startsWith('image/')) {
      setUploadError(locale === 'bn' ? 'দয়া করে একটি ছবি সিলেক্ট করুন।' : 'Please select an image file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        let quality = 0.8;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 42000 && quality > 0.3) {
          quality -= 0.12;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        void updateProfilePrefs({ photoUrl: dataUrl });
        setSavedPrefToast(true);
        window.setTimeout(() => setSavedPrefToast(false), 1800);
        setCustomizerTab(null);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const activeAvatarUrl = profile.photoUrl || user?.photoURL || '';
  const activeBannerUrl = profile.bannerUrl || PROFILE_BANNER_OPTIONS[0].url;

  const resolvedDisplayName =
    activeFamilyProfile && !activeFamilyProfile.isOwner
      ? activeFamilyProfile.name
      : user?.displayName || profile.displayName || 'Otaku Member';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 pb-24 md:pb-16 space-y-6 animate-fade-in">
      {/* Discord-Style Two-Tone Profile Card with Animated Avatar Ring, Effects & Badges */}
      <DiscordProfileCard
        displayName={resolvedDisplayName}
        usernameHandle={
          user?.email
            ? `@${user.email.split('@')[0]}`
            : locale === 'bn'
              ? 'লোকাল প্রোফাইল'
              : '@guest_viewer'
        }
        avatarUrl={activeAvatarUrl}
        bannerImageUrl={activeBannerUrl}
        discordProfile={customization.discordProfile}
        tierLabel={activePlan.name}
        onEditBannerClick={() => setCustomizerTab('banner')}
        onEditAvatarClick={() => setCustomizerTab('avatar')}
        onCustomizeClick={() => openCustomizationStudio('discord')}
        customizeLabel={
          locale === 'bn' ? 'প্রোফাইল ও থিম কাস্টমাইজ' : 'Customize UI & Profile'
        }
      />

      {/* Quick Account, Family & App Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl soraka-themed-panel border border-white/10">
        <div className="text-xs text-[#9BA1AE] flex flex-wrap items-center gap-2">
          <span>
            {user
              ? `Cloud synced (${user.email})`
              : locale === 'bn'
                ? 'এই ডিভাইসে সেভ আছে — সব ডিভাইসে সিঙ্ক করতে Google দিয়ে সাইন ইন করুন।'
                : 'Saved locally — sign in to sync your profile, avatar & lists.'}
          </span>
          {activeFamilyProfile?.kidsSafe && (
            <span className="inline-flex items-center gap-1 text-[#f0abfc] font-bold">
              · <ShieldCheck className="w-3.5 h-3.5" /> Kids Safe
            </span>
          )}
          {activeFamilyProfile?.pinHash && (
            <span className="inline-flex items-center gap-1 text-[#c084fc] font-bold">
              · <Lock className="w-3.5 h-3.5" /> PIN Locked
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openFamilyModal}
            className="px-3.5 py-2 text-xs font-bold rounded-xl bg-[#19112b] hover:bg-[#241840] text-[#f0abfc] border border-[#d946ef]/45 flex items-center gap-1.5 min-h-[40px]"
          >
            <Users className="w-3.5 h-3.5 text-[#d946ef]" />
            <span>{locale === 'bn' ? 'প্রোফাইল / PIN' : 'Family & PIN'}</span>
          </button>
          <button
            type="button"
            onClick={() => openCustomizationStudio('templates')}
            className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-[#161224] hover:bg-[#221a38] text-[#e9d5ff] border border-[#a855f7]/35 flex items-center gap-1.5 min-h-[40px]"
          >
            <Pencil className="w-3.5 h-3.5 text-[#c084fc]" />
            <span>{locale === 'bn' ? 'ফুল সাইট থিম স্টুডিও' : 'Full UI Studio'}</span>
          </button>
          <PWAInstallButton compact />
          {user ? (
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="px-4 py-2 text-xs sm:text-sm font-medium rounded-xl bg-[#141022] hover:bg-[#1d1630] text-[#F4F5F7] border border-white/[0.1] flex items-center gap-2 min-h-[40px] transition-colors"
            >
              <LogOut className="w-4 h-4 text-[#c084fc]" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="soraka-btn-primary px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl text-white flex items-center gap-2 min-h-[40px]"
            >
              <LogIn className="w-4 h-4" aria-hidden="true" />
              <span>Sign In with Google</span>
            </button>
          )}
        </div>
      </div>

      {authError && (
        <p role="alert" className="text-xs text-[#f0abfc]">
          {authError}
        </p>
      )}

      {/* Membership Subscription Card with Mascot */}
      <div className="rounded-2xl bg-gradient-to-r from-[#1a112c] via-[#130d21] to-[#0e0b16] border border-[#a855f7]/40 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_12px_36px_rgba(168,85,247,0.18)]">
        <div className="flex items-center gap-4">
          {activePlan.mascotImageUrl ? (
            <div className="w-14 h-14 rounded-2xl bg-[#1e1333] border border-[#a855f7]/45 overflow-hidden shrink-0 flex items-center justify-center p-1">
              <img
                src={activePlan.mascotImageUrl}
                alt={activePlan.name}
                className="w-full h-full object-contain"
              />
            </div>
          ) : (
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#d946ef] to-[#7c3aed] flex items-center justify-center text-white shrink-0 shadow-[0_0_20px_rgba(217,70,239,0.4)]">
              <Crown className="w-5 h-5" aria-hidden="true" />
            </div>
          )}
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm sm:text-base font-display font-extrabold text-white">
                {locale === 'bn' ? activePlan.nameBn : activePlan.name}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#a855f7]/25 text-[#f0abfc] border border-[#a855f7]/40">
                {subscription.tier === 'free'
                  ? locale === 'bn'
                    ? 'ফ্রি'
                    : 'FREE'
                  : 'ACTIVE'}
              </span>
            </div>
            <p className="text-xs text-[#CBD0DA]">
              {locale === 'bn' ? activePlan.taglineBn : activePlan.tagline} ·{' '}
              {subscription.tier === 'free'
                ? locale === 'bn'
                  ? 'পর্ব ও মাঙ্গা দেখতে VIP নিন'
                  : 'Upgrade to unlock full episodes & manga'
                : `${activePlan.maxResolution} · ${activePlan.maxScreens} ${
                    locale === 'bn' ? 'ডিভাইস' : 'screens'
                  }`}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => openPricingModal()}
          className="soraka-btn-primary px-5 py-2.5 text-xs sm:text-sm font-bold rounded-xl flex items-center justify-center gap-2 min-h-[44px] shrink-0"
        >
          <Zap className="w-4 h-4 fill-current" aria-hidden="true" />
          <span>
            {subscription.tier === 'free'
              ? locale === 'bn'
                ? 'VIP প্ল্যানে আপগ্রেড করুন'
                : 'Upgrade to VIP / Legend'
              : locale === 'bn'
                ? 'প্ল্যান পরিবর্তন করুন'
                : 'Manage Subscription'}
          </span>
        </button>
      </div>

      {/* Analytics Stats Banner */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl bg-[#0e0b16] border border-[#a855f7]/20 p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#a855f7]/15 border border-[#a855f7]/30 flex items-center justify-center shrink-0">
            <Play className="w-4 h-4 text-[#d946ef]" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xl font-black text-white font-mono-nums">{stats.episodesWatched}</p>
            <p className="text-xs text-[#9BA1AE]">
              {locale === 'bn' ? 'এপিসোড দেখা' : 'Episodes Tracked'}
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-[#0e0b16] border border-[#a855f7]/20 p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#a855f7]/15 border border-[#a855f7]/30 flex items-center justify-center shrink-0">
            <BookOpen className="w-4 h-4 text-[#c084fc]" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xl font-black text-white font-mono-nums">{stats.chaptersRead}</p>
            <p className="text-xs text-[#9BA1AE]">
              {locale === 'bn' ? 'চ্যাপ্টার পড়া' : 'Chapters Read'}
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-[#0e0b16] border border-[#a855f7]/20 p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#a855f7]/15 border border-[#a855f7]/30 flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4 text-[#a855f7]" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xl font-black text-white font-mono-nums">{collections.length}</p>
            <p className="text-xs text-[#9BA1AE]">
              {locale === 'bn' ? 'কাস্টম লিস্ট' : 'Custom Lists'}
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-[#0e0b16] border border-[#a855f7]/20 p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#a855f7]/15 border border-[#a855f7]/30 flex items-center justify-center shrink-0">
            <HardDriveDownload className="w-4 h-4 text-[#f0abfc]" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xl font-black text-white font-mono-nums">{stats.offlineCount}</p>
            <p className="text-xs text-[#9BA1AE]">
              {locale === 'bn' ? 'অফলাইন ভল্ট আইটেম' : 'Offline Synced Items'}
            </p>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Library sections"
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1"
      >
        {[
          { id: 'bookmarks', label: `Bookmarks (${progressList.length})` },
          { id: 'watchlist', label: `Watchlist (${watchlistItems.length})` },
          { id: 'collections', label: `Collections (${collections.length})` },
          { id: 'offline', label: `Offline Vault (${offlineEpisodes.length + offlineChapters.length})` },
          { id: 'favorites', label: `Favorites (${favoriteItems.length})` },
          { id: 'liked', label: `Liked (${likedItems.length})` },
          { id: 'profile', label: 'Preferences & App' },
        ].map((tab) => (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id as LibraryTab)}
            className={`px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl whitespace-nowrap shrink-0 min-h-[40px] transition-all border ${
              activeTab === tab.id
                ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white border-[#a855f7] shadow-[0_0_16px_rgba(168,85,247,0.35)]'
                : 'bg-[#0e0b16] text-[#9BA1AE] hover:text-[#F4F5F7] border-white/[0.08]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Bookmarks Tab */}
      {activeTab === 'bookmarks' && (
        <div className="space-y-4">
          {progressList.length === 0 ? (
            <div className="py-16 text-center bg-[#0e0b16] border border-[#a855f7]/20 rounded-2xl space-y-2">
              <Bookmark className="w-6 h-6 text-[#c084fc] mx-auto" aria-hidden="true" />
              <p className="text-sm font-medium text-[#F4F5F7]">No viewing or reading bookmarks yet</p>
              <p className="text-xs text-[#9BA1AE]">
                Start watching an episode or reading a chapter to track your progress automatically.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {progressList.map((entry) => {
                const resolved = resolveMediaItem(entry.mediaId, entry);
                const readable = isReadableMediaType(entry.mediaType);
                return (
                  <div
                    key={entry.mediaId}
                    className="flex gap-4 p-4 rounded-2xl bg-[#0e0b16] border border-[#a855f7]/20 items-center"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectMedia(resolved)}
                      className="w-20 aspect-[3/4] rounded-xl overflow-hidden shrink-0 bg-[#141022]"
                    >
                      <MediaPoster
                        src={entry.coverUrl}
                        alt={entry.title}
                        title={entry.title}
                        origin={entry.origin}
                        mediaType={entry.mediaType}
                        className="w-full h-full object-cover"
                      />
                    </button>

                    <div className="flex-1 min-w-0 space-y-2">
                      <div>
                        <button
                          type="button"
                          onClick={() => onSelectMedia(resolved)}
                          className="text-sm font-semibold text-[#F4F5F7] hover:text-[#d8b4fe] truncate block max-w-full text-left"
                        >
                          {entry.title}
                        </button>
                        <p className="text-xs text-[#9BA1AE] font-mono-nums mt-0.5">
                          {formatProgressLabel(entry)} · {entry.percentComplete}%
                        </p>
                      </div>

                      {entry.bookmarkNote && (
                        <p className="text-xs text-[#CBD0DA] line-clamp-1">
                          Note: {entry.bookmarkNote}
                        </p>
                      )}

                      <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[#d946ef] via-[#a855f7] to-[#7c3aed]"
                          style={{ width: `${Math.min(100, Math.max(4, entry.percentComplete))}%` }}
                        />
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            readable
                              ? onRead(resolved, entry.chapterNumber || 1)
                              : onWatch(resolved, entry.episodeNumber || 1)
                          }
                          className="soraka-btn-primary px-3.5 py-1.5 text-xs font-semibold rounded-xl text-white min-h-[36px]"
                        >
                          {readable ? 'Resume Reading' : 'Resume Watching'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove bookmark for ${entry.title}`}
                          onClick={() => void removeProgressBookmark(entry.mediaId)}
                          className="p-2 text-[#9BA1AE] hover:text-white rounded-lg bg-[#141022] border border-white/[0.08] min-h-[36px] min-w-[36px] flex items-center justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Custom Collections Tab */}
      {activeTab === 'collections' && (
        <div className="space-y-5">
          <form
            onSubmit={handleCreateCollection}
            className="bg-[#0e0b16] border border-[#a855f7]/25 rounded-2xl p-4 sm:p-5 grid grid-cols-1 md:grid-cols-3 gap-3 items-end"
          >
            <div className="space-y-1">
              <label htmlFor="collection-name-input" className="text-xs font-medium text-[#d8b4fe]">
                Collection Name
              </label>
              <input
                id="collection-name-input"
                type="text"
                value={newCollectionName}
                onChange={(e) => setNewCollectionName(e.target.value)}
                placeholder="e.g. Top Manhwa Peaks"
                className="w-full px-3.5 py-2.5 bg-[#050508] border border-white/[0.1] focus:border-[#a855f7] rounded-xl text-sm text-white placeholder-[#9BA1AE] focus:outline-none min-h-[42px]"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="collection-desc-input" className="text-xs font-medium text-[#9BA1AE]">
                Short Note (Optional)
              </label>
              <input
                id="collection-desc-input"
                type="text"
                value={newCollectionDesc}
                onChange={(e) => setNewCollectionDesc(e.target.value)}
                placeholder="Solo dungeon & regression favorites..."
                className="w-full px-3.5 py-2.5 bg-[#050508] border border-white/[0.1] focus:border-[#a855f7] rounded-xl text-sm text-white placeholder-[#9BA1AE] focus:outline-none min-h-[42px]"
              />
            </div>
            <button
              type="submit"
              className="soraka-btn-primary px-4 py-2.5 text-sm font-semibold rounded-xl text-white flex items-center justify-center gap-2 min-h-[42px]"
            >
              <FolderPlus className="w-4 h-4" aria-hidden="true" />
              <span>Create Collection</span>
            </button>
          </form>

          {collections.length === 0 ? (
            <div className="py-14 text-center bg-[#0e0b16] border border-[#a855f7]/20 rounded-2xl space-y-2">
              <Layers className="w-6 h-6 text-[#c084fc] mx-auto" aria-hidden="true" />
              <p className="text-sm font-medium text-[#F4F5F7]">No custom collections yet</p>
              <p className="text-xs text-[#9BA1AE]">
                Create a themed list above or click &ldquo;Collect&rdquo; on any anime or manga detail page.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {collections.map((col) => {
                const isCopied = copiedCollectionId === col.id;
                return (
                  <div
                    key={col.id}
                    className="rounded-2xl bg-[#0e0b16] border border-[#a855f7]/25 p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-display text-base font-bold text-white truncate">
                          {col.name}
                        </h3>
                        {col.description && (
                          <p className="text-xs text-[#9BA1AE] line-clamp-2 mt-0.5">
                            {col.description}
                          </p>
                        )}
                        <p className="text-[11px] text-[#c084fc] mt-1 font-mono-nums">
                          {col.items.length} {col.items.length === 1 ? 'title' : 'titles'}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyCollection(col.id, formatCollectionShareText(col))
                          }
                          aria-label={`Copy shareable text for ${col.name}`}
                          className="px-2.5 py-1.5 rounded-lg bg-[#141022] hover:bg-[#1e1833] text-xs font-medium text-[#e9d5ff] border border-white/[0.08] flex items-center gap-1"
                        >
                          {isCopied ? (
                            <Check className="w-3.5 h-3.5 text-[#d946ef]" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-[#c084fc]" aria-hidden="true" />
                          )}
                          <span>{isCopied ? 'Copied' : 'Copy List'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteCollection(col.id)}
                          aria-label={`Delete collection ${col.name}`}
                          className="p-2 rounded-lg bg-[#141022] hover:bg-[#1e1833] text-[#9BA1AE] hover:text-white border border-white/[0.08]"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {col.items.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {col.items.map((colItem) => (
                          <div
                            key={colItem.id}
                            className="inline-flex items-center gap-1.5 pl-1.5 pr-2 py-1 rounded-xl bg-[#141022] border border-[#a855f7]/25 text-xs text-[#F4F5F7]"
                          >
                            <button
                              type="button"
                              onClick={() => onSelectMedia(colItem)}
                              className="font-medium hover:text-[#d8b4fe] truncate max-w-[160px]"
                            >
                              {colItem.title}
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${colItem.title} from ${col.name}`}
                              onClick={() => toggleInCollection(col.id, colItem)}
                              className="text-[#9BA1AE] hover:text-white ml-0.5"
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Offline Video Episodes & Manga Sync Queue Tab */}
      {activeTab === 'offline' && (
        <div className="space-y-6">
          {/* Otaku Legend Offline Vault Status Banner */}
          <div className="rounded-2xl bg-[#120d22] border border-[#a855f7]/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#a855f7]/20 border border-[#a855f7]/45 flex items-center justify-center shrink-0">
                <HardDriveDownload className="w-5 h-5 text-[#d946ef]" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">
                  {locale === 'bn'
                    ? 'অফলাইন অ্যানিমে এপিসোড ও মাঙ্গা সিঙ্ক ভল্ট'
                    : 'Offline Anime Episodes & Manga Sync Queue'}
                </h3>
                <p className="text-xs text-[#CBD0DA]">
                  {subscription.tier === 'ultimate'
                    ? 'Otaku Legend Active — Cache episodes & chapters to watch without Wi-Fi.'
                    : 'Otaku Legend exclusive — Upgrade to cache full anime episodes & manga offline.'}
                </p>
              </div>
            </div>
            {subscription.tier !== 'ultimate' && (
              <button
                type="button"
                onClick={() =>
                  openPricingModal(
                    'Unlock Offline Anime Episodes & Manga Sync with Otaku Legend.',
                    'ultimate'
                  )
                }
                className="soraka-btn-primary px-4 py-2 rounded-xl text-xs font-bold text-white shrink-0"
              >
                Unlock Otaku Legend
              </button>
            )}
          </div>

          {/* Real Device Storage Quota Meter (100% On-Device Only) */}
          <div className="rounded-2xl bg-[#0e0b16] border border-[#a855f7]/30 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-xs font-bold uppercase tracking-wider text-[#f0abfc]">
                  {locale === 'bn'
                    ? 'ইউজারের ডিভাইস স্টোরেজ মিটার (১০০% ফোনে সেভ)'
                    : 'Your Device Offline Storage Meter'}
                </p>
                <p className="text-[11px] text-[#9BA1AE]">
                  {locale === 'bn'
                    ? 'অফলাইনে সেভ করা সব এপিসোড ও মাঙ্গা শুধুমাত্র আপনার নিজের ফোন/ব্রাউজারে সেভ থাকে — আমাদের সার্ভারে নয়।'
                    : 'Saved strictly inside this device (IndexedDB & CacheStorage) — Zero bytes stored on Soraka servers.'}
                </p>
              </div>
              {(offlineEpisodes.length > 0 || offlineChapters.length > 0) && (
                confirmClearOffline ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void clearAllOfflineStorage();
                        setConfirmClearOffline(false);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-bold text-white min-h-[34px]"
                    >
                      {locale === 'bn' ? 'হ্যাঁ, সব মুছুন' : 'Confirm Clear'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearOffline(false)}
                      className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-[#CBD0DA] min-h-[34px]"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearOffline(true)}
                    className="px-3 py-1.5 rounded-xl bg-[#141022] hover:bg-[#1f1735] border border-[#a855f7]/35 text-xs font-semibold text-[#e9d5ff] flex items-center gap-1.5 min-h-[36px]"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-[#d946ef]" />
                    <span>{locale === 'bn' ? 'ডিভাইস ক্যাশ খালি করুন' : 'Clear Device Cache'}</span>
                  </button>
                )
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-nums">
                <span className="text-[#e9d5ff] font-semibold">
                  Soraka Offline: {formatBytesLabel(deviceStorage?.totalOfflineBytes || 0)}
                </span>
                <span className="text-[#9BA1AE]">
                  {deviceStorage?.quotaBytes
                    ? `Device Quota: ${formatBytesLabel(deviceStorage.browserUsageBytes || 0)} / ${formatBytesLabel(deviceStorage.quotaBytes)}`
                    : 'Local CacheStorage Ready'}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-white/[0.07] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#d946ef] via-[#a855f7] to-[#7c3aed] transition-all duration-500"
                  style={{
                    width: `${
                      deviceStorage?.quotaBytes && deviceStorage.quotaBytes > 0
                        ? Math.min(
                            100,
                            Math.max(
                              deviceStorage.totalOfflineBytes > 0 ? 4 : 0,
                              Math.round(
                                ((deviceStorage.browserUsageBytes || deviceStorage.totalOfflineBytes) /
                                  deviceStorage.quotaBytes) *
                                  100
                              )
                            )
                          )
                        : deviceStorage?.totalOfflineBytes
                          ? 12
                          : 0
                    }%`,
                  }}
                />
              </div>
              <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#9BA1AE] font-mono-nums">
                <span>Anime Vault: {formatBytesLabel(deviceStorage?.offlineEpisodesBytes || 0)}</span>
                <span>Manga Vault: {formatBytesLabel(deviceStorage?.offlineChaptersBytes || 0)}</span>
                {deviceStorage?.persisted && (
                  <span className="text-[#c084fc]">Persistent Device Lock Active</span>
                )}
              </div>
            </div>
          </div>

          {/* Active Sync Queue Progress Bars */}
          {Object.keys(offlineEpisodeProgress).length > 0 && (
            <div className="space-y-2 rounded-2xl bg-[#0e0b16] border border-[#a855f7]/30 p-4">
              <p className="text-xs font-bold text-[#f0abfc]">Active Sync Queue</p>
              {Object.entries(offlineEpisodeProgress).map(([key, pct]) => {
                const [mediaIdPart, epPart] = key.split('::ep-');
                const epNumPart = Number(epPart || 1);
                return (
                  <div key={key} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#CBD0DA]">
                      <span className="truncate">{key}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono-nums">{pct}%</span>
                        <button
                          type="button"
                          onClick={() => cancelOfflineEpisodeDownload(mediaIdPart, epNumPart)}
                          className="text-[10px] font-bold text-[#f0abfc] hover:text-white underline"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                    <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#d946ef] to-[#7c3aed]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Cached Anime Episodes */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#c084fc] flex items-center gap-1.5">
              <Film className="w-3.5 h-3.5" />
              <span>Cached Anime Episodes ({offlineEpisodes.length})</span>
            </h4>
            {offlineEpisodes.length === 0 ? (
              <div className="py-10 text-center bg-[#0e0b16] border border-[#a855f7]/20 rounded-2xl space-y-1.5">
                <p className="text-sm font-medium text-[#F4F5F7]">No anime episodes cached offline yet</p>
                <p className="text-xs text-[#9BA1AE]">
                  Open any episode in the player and tap &ldquo;Save Offline&rdquo; to store it directly on this device.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {offlineEpisodes.map((rec) => {
                  const resolved = resolveMediaItem(rec.mediaId, {
                    title: rec.title,
                    mediaType: rec.mediaType,
                    origin: rec.origin,
                    coverUrl: rec.coverUrl,
                    genres: ['Action'],
                  });
                  const sizeLabel =
                    typeof rec.bytesCached === 'number' && rec.bytesCached > 0
                      ? formatBytesLabel(rec.bytesCached)
                      : `~${rec.estimatedSizeMb} MB`;
                  return (
                    <div
                      key={rec.key}
                      className="flex gap-4 p-4 rounded-2xl bg-[#0e0b16] border border-[#a855f7]/25 items-center"
                    >
                      <div className="w-16 aspect-[3/4] rounded-xl overflow-hidden shrink-0 bg-[#141022]">
                        <MediaPoster
                          src={rec.coverUrl}
                          alt={rec.title}
                          title={rec.title}
                          origin={resolved.origin}
                          mediaType={resolved.mediaType}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <p className="text-sm font-bold text-white truncate">{rec.title}</p>
                        <p className="text-xs text-[#c084fc] font-medium truncate">
                          Ep. {rec.episodeNumber}: {rec.episodeTitle}
                        </p>
                        <p className="text-[11px] text-[#9BA1AE] font-mono-nums">
                          {rec.resolution} · {sizeLabel} · On Device
                        </p>
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => onWatch(resolved, rec.episodeNumber)}
                            className="soraka-btn-primary px-3.5 py-1.5 text-xs font-semibold rounded-xl text-white min-h-[34px]"
                          >
                            Watch Offline
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteOfflineEpisode(rec.mediaId, rec.episodeNumber)}
                            aria-label={`Remove offline episode ${rec.episodeNumber} of ${rec.title}`}
                            className="p-2 rounded-lg bg-[#141022] hover:bg-[#1e1833] text-[#9BA1AE] hover:text-white border border-white/[0.08]"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Cached Manga Chapters */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#c084fc] flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5" />
              <span>Cached Manga & Manhwa Chapters ({offlineChapters.length})</span>
            </h4>
            {offlineChapters.length === 0 ? (
              <div className="py-10 text-center bg-[#0e0b16] border border-[#a855f7]/20 rounded-2xl space-y-1.5">
                <p className="text-sm font-medium text-[#F4F5F7]">No chapters saved for offline reading yet</p>
                <p className="text-xs text-[#9BA1AE]">
                  Open any Manga or Manhwa chapter and tap &ldquo;Save Offline&rdquo; to cache its pages on this device.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {offlineChapters.map((rec) => {
                  const resolved = resolveMediaItem(rec.mediaId, {
                    title: rec.title,
                    mediaType: rec.mediaType,
                    origin: rec.origin,
                    coverUrl: rec.coverUrl,
                    genres: ['Action'],
                  });
                  return (
                    <div
                      key={rec.key}
                      className="flex gap-4 p-4 rounded-2xl bg-[#0e0b16] border border-[#a855f7]/25 items-center"
                    >
                      <div className="w-16 aspect-[3/4] rounded-xl overflow-hidden shrink-0 bg-[#141022]">
                        <MediaPoster
                          src={rec.coverUrl}
                          alt={rec.title}
                          title={rec.title}
                          origin={resolved.origin}
                          mediaType={resolved.mediaType}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <p className="text-sm font-bold text-white truncate">{rec.title}</p>
                        <p className="text-xs text-[#c084fc] font-medium truncate">
                          Chapter {rec.chapterNumber}: {rec.chapterTitle}
                        </p>
                        <p className="text-[11px] text-[#9BA1AE] font-mono-nums">
                          {rec.pages.length} pages{rec.bytesCached ? ` · ${formatBytesLabel(rec.bytesCached)}` : ''} · On Device
                        </p>
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => onRead(resolved, rec.chapterNumber)}
                            className="soraka-btn-primary px-3.5 py-1.5 text-xs font-semibold rounded-xl text-white min-h-[34px]"
                          >
                            Read Offline
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteOfflineChapter(rec.mediaId, rec.chapterNumber)}
                            aria-label={`Remove offline chapter ${rec.chapterNumber} of ${rec.title}`}
                            className="p-2 rounded-lg bg-[#141022] hover:bg-[#1e1833] text-[#9BA1AE] hover:text-white border border-white/[0.08]"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Watchlist / Favorites / Liked */}
      {(activeTab === 'watchlist' || activeTab === 'favorites' || activeTab === 'liked') && (
        <div>
          {(() => {
            const list =
              activeTab === 'watchlist'
                ? watchlistItems
                : activeTab === 'favorites'
                  ? favoriteItems
                  : likedItems;
            if (list.length === 0) {
              return (
                <div className="py-16 text-center bg-[#0e0b16] border border-[#a855f7]/20 rounded-2xl text-sm text-[#9BA1AE]">
                  No titles in your {activeTab} list yet. Open any anime, manga, or manhwa to add it.
                </div>
              );
            }
            return (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                {list.map((entry) => {
                  const resolved = resolveMediaItem(entry.mediaId, entry);
                  return (
                    <button
                      key={entry.mediaId}
                      type="button"
                      onClick={() => onSelectMedia(resolved)}
                      className="text-left group space-y-2"
                    >
                      <div className="aspect-[3/4] rounded-xl overflow-hidden bg-[#0e0b16] border border-white/[0.08]">
                        <MediaPoster
                          src={entry.coverUrl}
                          alt={entry.title}
                          title={entry.title}
                          origin={entry.origin}
                          mediaType={entry.mediaType}
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                        />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-[#F4F5F7] line-clamp-1">
                          {entry.title}
                        </p>
                        <p className="text-xs text-[#9BA1AE]">
                          {entry.watchlistStatus !== 'None'
                            ? entry.watchlistStatus
                            : entry.mediaType}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {/* Profile Preferences & PWA */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-[#0e0b16] border border-[#a855f7]/20 rounded-2xl p-5 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[#F4F5F7]">
                Default Playback Preferences
              </h2>
              {savedPrefToast && (
                <span className="text-xs font-semibold text-[#d946ef]">Saved</span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="text-xs text-[#9BA1AE] space-y-1.5 min-w-0">
                <span className="block">Preferred Audio Language</span>
                <SmartDropdown<AudioLanguage>
                  ariaLabel="Preferred Audio Language"
                  value={profile.preferredAudio}
                  onChange={(val) => void updateProfilePrefs({ preferredAudio: val })}
                  className="w-full"
                  minMenuWidth={180}
                  options={[
                    'Japanese',
                    'English',
                    'Bangla',
                    'Hindi',
                    'Mandarin',
                    'Korean',
                    'Spanish',
                  ].map((a) => ({ value: a as AudioLanguage, label: a }))}
                />
              </div>

              <div className="text-xs text-[#9BA1AE] space-y-1.5 min-w-0">
                <span className="block">Default Resolution</span>
                <SmartDropdown<VideoResolution>
                  ariaLabel="Default Resolution"
                  value={profile.preferredResolution}
                  onChange={(val) => void updateProfilePrefs({ preferredResolution: val })}
                  className="w-full"
                  minMenuWidth={160}
                  options={['Auto', '2160p', '1080p', '720p', '480p'].map((r) => ({
                    value: r as VideoResolution,
                    label: r,
                  }))}
                />
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <p className="text-xs text-[#9BA1AE]">
                Favorite Genres (shapes your personalized recommendation engine)
              </p>
              <div className="flex flex-wrap gap-2">
                {ALL_GENRES.map((genre) => {
                  const active = profile.favoriteGenres.includes(genre);
                  return (
                    <button
                      key={genre}
                      type="button"
                      onClick={() => void handleToggleGenrePref(genre)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-xl border transition-all min-h-[36px] ${
                        active
                          ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] border-[#a855f7] text-white shadow-[0_0_14px_rgba(168,85,247,0.35)]'
                          : 'bg-[#120e1e] border-white/[0.08] text-[#CBD0DA] hover:text-white hover:border-[#a855f7]/40'
                      }`}
                    >
                      {genre}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="bg-[#0e0b16] border border-[#a855f7]/20 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-5 h-5 text-[#c084fc]" aria-hidden="true" />
                <h2 className="font-display text-lg font-semibold text-[#F4F5F7]">
                  {locale === 'bn' ? 'লাইভ মোবাইল অ্যাপ ও soraka.tv APK' : 'Live Mobile App & soraka.tv APK'}
                </h2>
              </div>
              <PWAInstallButton />
            </div>
            <p className="text-sm text-[#CBD0DA] leading-relaxed">
              {locale === 'bn'
                ? 'সরাসরি মোবাইলে WebAPK ইনস্টল করুন অথবা "soraka.tv APK" প্রজেক্ট দিয়ে লাইভ-সিঙ্ক Android অ্যাপ বিল্ড করুন — ওয়েবসাইটের সব আপডেট অ্যাপেও অটোমেটিক পৌঁছে যাবে, আর অফলাইন ডাউনলোড শুধু আপনার ডিভাইসেই জমা থাকবে।'
                : 'Install the 1-click Live WebAPK or package the live-synced soraka.tv Android APK. Site updates sync automatically into the app while offline episodes and manga stay strictly on your own device.'}
            </p>
            <div className="text-xs text-[#9BA1AE] space-y-1 pt-2 border-t border-white/[0.07]">
              <p>Supported regions: Worldwide · Zero geo-locks</p>
              <p>Supported formats: Anime · Donghua · Manga · Manhwa · Manhua · Comics · Movies</p>
            </div>
          </div>
        </div>
      )}

      {/* Crunchyroll-Style Avatar & Banner Customizer Modal */}
      {customizerTab && (
        <div
          ref={customizerOverlayRef}
          role="dialog"
          aria-modal="true"
          aria-label="Customize Profile Avatar and Background"
          className="fixed inset-0 z-[999990] bg-[#050508]/90 backdrop-blur-xl flex justify-center items-start sm:items-center p-3 sm:p-6 overflow-y-auto animate-fade-in"
          onClick={() => setCustomizerTab(null)}
        >
          <div
            ref={customizerModalRef}
            tabIndex={-1}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto outline-none focus:outline-none rounded-3xl bg-[#0e0b16] border border-[#a855f7]/45 p-5 sm:p-6 shadow-[0_25px_90px_rgba(0,0,0,0.95)] space-y-5 my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 border-b border-white/[0.08] flex-1">
                <button
                  type="button"
                  onClick={() => setCustomizerTab('avatar')}
                  className={`pb-2.5 px-2 text-xs sm:text-sm font-extrabold uppercase tracking-wider border-b-2 transition-colors ${
                    customizerTab === 'avatar'
                      ? 'border-[#d946ef] text-white'
                      : 'border-transparent text-[#9BA1AE] hover:text-white'
                  }`}
                >
                  {locale === 'bn' ? 'অ্যাভাটার বেছে নিন' : 'Edit Avatar'}
                </button>
                <button
                  type="button"
                  onClick={() => setCustomizerTab('banner')}
                  className={`pb-2.5 px-2 text-xs sm:text-sm font-extrabold uppercase tracking-wider border-b-2 transition-colors ${
                    customizerTab === 'banner'
                      ? 'border-[#d946ef] text-white'
                      : 'border-transparent text-[#9BA1AE] hover:text-white'
                  }`}
                >
                  {locale === 'bn' ? 'ব্যাকগ্রাউন্ড বদলান' : 'Edit Background'}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setCustomizerTab(null)}
                aria-label="Close customizer"
                className="p-2 rounded-xl bg-white/5 hover:bg-white/15 text-[#9BA1AE] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {customizerTab === 'avatar' ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['All', 'Soraka Mascots', 'Anime Heroes', 'Dark Legends'] as const).map(
                      (cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setAvatarCategoryFilter(cat)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                            avatarCategoryFilter === cat
                              ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white'
                              : 'bg-[#161224] text-[#9BA1AE] hover:text-white'
                          }`}
                        >
                          {cat}
                        </button>
                      )
                    )}
                  </div>

                  <div>
                    <input
                      ref={avatarFileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleAvatarFileUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => avatarFileInputRef.current?.click()}
                      className="px-3.5 py-2 rounded-xl bg-[#1b142d] hover:bg-[#271d40] border border-[#a855f7]/45 text-xs font-bold text-[#f0abfc] flex items-center gap-1.5"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>{locale === 'bn' ? 'নিজের ছবি আপলোড' : 'Upload Image'}</span>
                    </button>
                  </div>
                </div>

                {uploadError && <p className="text-xs text-[#f0abfc]">{uploadError}</p>}

                <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 max-h-72 overflow-y-auto pr-1">
                  {PROFILE_AVATAR_OPTIONS.filter(
                    (opt) => avatarCategoryFilter === 'All' || opt.category === avatarCategoryFilter
                  ).map((opt) => {
                    const selected = activeAvatarUrl === opt.url;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          void updateProfilePrefs({ photoUrl: opt.url });
                          setSavedPrefToast(true);
                          window.setTimeout(() => setSavedPrefToast(false), 1800);
                          setCustomizerTab(null);
                        }}
                        className={`p-2 rounded-2xl border text-center space-y-1.5 transition-all ${
                          selected
                            ? 'bg-[#1f1438] border-[#d946ef] ring-2 ring-[#a855f7]'
                            : 'bg-[#141022] border-white/[0.08] hover:border-[#a855f7]/50'
                        }`}
                      >
                        <div className="w-16 h-16 mx-auto rounded-full overflow-hidden bg-[#0e0b16] border border-[#a855f7]/35">
                          <img
                            src={opt.url}
                            alt={opt.label}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <p className="text-[11px] font-semibold text-white truncate">{opt.label}</p>
                        <p className="text-[9px] text-[#9BA1AE] truncate">{opt.category}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-80 overflow-y-auto pr-1">
                {PROFILE_BANNER_OPTIONS.map((banner) => {
                  const selected = activeBannerUrl === banner.url;
                  return (
                    <button
                      key={banner.id}
                      type="button"
                      onClick={() => {
                        void updateProfilePrefs({ bannerUrl: banner.url });
                        setSavedPrefToast(true);
                        window.setTimeout(() => setSavedPrefToast(false), 1800);
                        setCustomizerTab(null);
                      }}
                      className={`group rounded-2xl overflow-hidden border text-left transition-all ${
                        selected
                          ? 'border-[#d946ef] ring-2 ring-[#a855f7]'
                          : 'border-white/[0.1] hover:border-[#a855f7]/50'
                      }`}
                    >
                      <div className="relative h-24 w-full bg-[#141022]">
                        <MediaPoster
                          src={banner.url}
                          alt={banner.label}
                          title={banner.label}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 bg-gradient-to-t from-[#050508] via-transparent to-transparent"
                        />
                        {selected && (
                          <span className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-[#d946ef] text-white text-[10px] font-bold">
                            Active
                          </span>
                        )}
                      </div>
                      <div className="p-2.5 bg-[#120e1e]">
                        <p className="text-xs font-bold text-white truncate">{banner.label}</p>
                        <p className="text-[10px] text-[#9BA1AE] truncate">{banner.subtitle}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
