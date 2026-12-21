import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  BookOpen,
  Calendar,
  Cast,
  CheckCheck,
  Command,
  Compass,
  Crown,
  Languages,
  Library,
  Newspaper,
  Palette,
  Search,
  ShieldAlert,
  ShieldCheck,
  User,
  Users,
  VenetianMask,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { playUiSound, uiSoundEngine, type UiSoundSettings } from '../utils/soundFx';
import type { User as FirebaseUser } from 'firebase/auth';
import type { SorakaAuthUser } from '../utils/localAuth';
import { AVATAR_DECORATION_OPTIONS } from '../data/customizationTemplates';
import { useI18n } from '../context/I18nContext';
import sorakaBrandLogo from '../assets/soraka-brand-logo.png';
import { usePlatform } from '../context/PlatformContext';
import type { ReleaseNotification } from '../utils/notifications';
import { MediaPoster } from './MediaPoster';
import { PWAInstallButton } from './PWAInstallButton';
import { AtmosphereStudioPopover } from './AtmosphereStudioPopover';
import type { UiAmbienceEffect } from '../data/customizationTemplates';

export type AppRoute = 'discover' | 'manga' | 'schedule' | 'news' | 'search' | 'mature' | 'library' | 'admin';

interface TopNavProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  user: FirebaseUser | SorakaAuthUser | null;
  onAuthClick: () => void;
  notifications?: ReleaseNotification[];
  onNotificationSelect?: (notif: ReleaseNotification) => void;
  onMarkAllRead?: (ids: string[]) => void;
  onOpenCommandPalette?: () => void;
  currentAmbience?: UiAmbienceEffect;
  onChangeAmbience?: (effect: UiAmbienceEffect) => void;
  onSurpriseTheme?: () => void;
  pushPermission?: NotificationPermission | 'unsupported';
  pushEnabled?: boolean;
  onRequestPushPermission?: () => Promise<boolean>;
  onTogglePushEnabled?: (enabled: boolean) => void;
  pushMaxPerDay?: number;
  onChangePushMaxPerDay?: (cap: number) => void;
}

import {
  FestivalHeaderBackdrop,
  FestivalLogoBadge,
  FestivalNavPillGarland,
} from './FestivalDecorations';

export function TopNav({
  activeRoute,
  onNavigate,
  user,
  onAuthClick,
  notifications = [],
  onNotificationSelect,
  onMarkAllRead,
  onOpenCommandPalette,
  currentAmbience = 'none',
  onChangeAmbience,
  onSurpriseTheme,
  pushPermission = 'unsupported',
  pushEnabled = false,
  onRequestPushPermission,
  onTogglePushEnabled,
  pushMaxPerDay = 3,
  onChangePushMaxPerDay,
}: TopNavProps) {
  const { locale, toggleLocale, t } = useI18n();
  const {
    profile,
    isSuperAdmin,
    canAccessAdminConsole,
    userRole,
    subscription,
    openPricingModal,
    openCastModal,
    activeFamilyProfile,
    activeWatchPartyCode,
    openWatchPartyLauncher,
    customization,
    openCustomizationStudio,
    showMatureNavLink,
    incognitoMode,
    setIncognitoMode,
  } = usePlatform();
  const [bellOpen, setBellOpen] = useState(false);
  const [fxOpen, setFxOpen] = useState(false);
  const [popoverCoords, setPopoverCoords] = useState({ top: 72, left: 12, width: 320 });
  const [soundFxState, setSoundFxState] = useState<UiSoundSettings>(() =>
    uiSoundEngine.getSettings()
  );
  const bellBtnRef = useRef<HTMLButtonElement | null>(null);
  const fxBtnRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return uiSoundEngine.subscribe(setSoundFxState);
  }, []);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const navItems: Array<{
    id: AppRoute;
    label: string;
    compactLabel?: string;
    mobileLabel: string;
    icon: typeof Compass;
  }> = [
    { id: 'discover', label: t.animeMode, compactLabel: locale === 'bn' ? 'অ্যানিমে' : 'Anime', mobileLabel: locale === 'bn' ? 'অ্যানিমে' : 'Anime', icon: Compass },
    { id: 'manga', label: t.mangaMode, compactLabel: locale === 'bn' ? 'মাঙ্গা' : 'Manga', mobileLabel: locale === 'bn' ? 'মাঙ্গা' : 'Manga', icon: BookOpen },
    { id: 'schedule', label: t.schedule, mobileLabel: locale === 'bn' ? 'শিডিউল' : 'Sched', icon: Calendar },
    { id: 'news', label: locale === 'bn' ? 'নিউজ ও ফ্যাক্টস' : 'Anime Intel', compactLabel: locale === 'bn' ? 'নিউজ' : 'Intel', mobileLabel: locale === 'bn' ? 'নিউজ' : 'Intel', icon: Newspaper },
    { id: 'search', label: t.search, mobileLabel: locale === 'bn' ? 'সার্চ' : 'Search', icon: Search },
    ...(showMatureNavLink
      ? [
          {
            id: 'mature' as AppRoute,
            label: locale === 'bn' ? 'ম্যাচিউর ১৮+' : 'Mature 18+',
            compactLabel: '18+',
            mobileLabel: '18+',
            icon: ShieldAlert,
          },
        ]
      : []),
    { id: 'library', label: t.myLibrary, compactLabel: locale === 'bn' ? 'লাইব্রেরি' : 'Library', mobileLabel: locale === 'bn' ? 'লাইব্রেরি' : 'Library', icon: Library },
  ];

  const updatePopoverPosition = () => {
    const btn = bellBtnRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 12;
    const width = Math.min(340, vw - pad * 2);
    const left = Math.max(pad, Math.min(rect.right - width, vw - width - pad));
    const top = Math.min(rect.bottom + 8, vh - 260);
    setPopoverCoords({ top, left, width });
  };

  useLayoutEffect(() => {
    if (!bellOpen) return;
    updatePopoverPosition();
  }, [bellOpen]);

  useEffect(() => {
    if (!bellOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (bellBtnRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      setBellOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBellOpen(false);
    };
    const handleResize = () => updatePopoverPosition();

    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', handleResize);
    };
  }, [bellOpen]);

  const activeDeco = AVATAR_DECORATION_OPTIONS.find(
    (d) => d.id === customization.discordProfile.avatarDecoration
  );

  return (
    <>
      <header className="sticky top-0 z-40 h-14 sm:h-16 md:h-[72px] soraka-themed-header backdrop-blur-md">
        <FestivalHeaderBackdrop />
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4 relative z-10 min-w-0">
          {/* Zone 1: Brand Logo */}
          <button
            type="button"
            aria-label="soraka.tv home"
            onClick={() => onNavigate('discover')}
            className="relative flex items-center shrink-0 group focus-visible:outline-2 focus-visible:outline-[#a855f7] rounded-xl py-1"
          >
            <FestivalLogoBadge />
            <img
              src={sorakaBrandLogo}
              alt="soraka.tv"
              loading="eager"
              decoding="async"
              onError={(e) => {
                const img = e.currentTarget;
                if (!img.dataset.fallbackTried) {
                  img.dataset.fallbackTried = '1';
                  img.src = '/pwa-192x192.png';
                }
              }}
              className="h-7 sm:h-9 2xl:h-10 w-auto object-contain drop-shadow-[0_2px_14px_rgba(var(--soraka-accent-rgb),0.4)] transition-transform duration-300 group-hover:scale-[1.04]"
            />
          </button>

          {/* Zone 2: Clean Editorial Unboxed Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden xl:flex relative items-center gap-1 2xl:gap-2 px-1 shrink-0"
          >
            <FestivalNavPillGarland />
            {navItems.map((item) => {
              const isActive = activeRoute === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    playUiSound('navigate');
                    onNavigate(item.id);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative px-2.5 2xl:px-3.5 py-2 text-xs 2xl:text-[13px] font-semibold rounded-xl transition-all duration-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'soraka-nav-glow text-white bg-white/[0.08]'
                      : 'text-[#A6ACBA] hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 2xl:w-4 2xl:h-4 shrink-0 transition-colors ${
                      isActive ? 'text-[var(--soraka-accent-2)]' : 'opacity-80'
                    }`}
                    aria-hidden="true"
                  />
                  {item.compactLabel ? (
                    <>
                      <span className="2xl:hidden">{item.compactLabel}</span>
                      <span className="hidden 2xl:inline">{item.label}</span>
                    </>
                  ) : (
                    <span>{item.label}</span>
                  )}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="soraka-nav-underline absolute left-3 right-3 -bottom-1 h-[2px] rounded-full"
                    />
                  )}
                </button>
              );
            })}

            {canAccessAdminConsole && (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                aria-current={activeRoute === 'admin' ? 'page' : undefined}
                className={`relative ml-1 px-2.5 2xl:px-3 py-2 text-xs 2xl:text-[13px] font-bold rounded-xl transition-all duration-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  activeRoute === 'admin'
                    ? 'text-white bg-rose-500/20'
                    : 'text-[#f0abfc] hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                <Wrench className="w-3.5 h-3.5 shrink-0 text-[var(--soraka-accent-2)]" aria-hidden="true" />
                <span>{isSuperAdmin ? 'Admin' : userRole === 'moderator' ? 'Mod' : userRole === 'staff' ? 'Staff' : 'Admin'}</span>
                {activeRoute === 'admin' && (
                  <span
                    aria-hidden="true"
                    className="absolute left-3 right-3 -bottom-1 h-[2px] rounded-full bg-gradient-to-r from-rose-500 to-[#d946ef] shadow-[0_0_10px_rgba(244,63,94,0.65)]"
                  />
                )}
              </button>
            )}
          </nav>

          {/* Zone 3: Sleek Translucent Utility Actions & Account */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {canAccessAdminConsole && (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                aria-label="Open Admin Console"
                title={isSuperAdmin ? 'Admin Console' : userRole === 'moderator' ? 'Moderator Console' : userRole === 'staff' ? 'Staff Console' : 'Admin Console'}
                className={`xl:hidden px-2 py-1.5 text-[11px] sm:text-xs font-bold rounded-xl flex items-center justify-center gap-1 min-w-[34px] min-h-[36px] whitespace-nowrap transition-all ${
                  activeRoute === 'admin'
                    ? 'bg-rose-500/25 text-white ring-1 ring-rose-400/50'
                    : 'bg-white/[0.05] hover:bg-white/[0.1] text-[#f0abfc]'
                }`}
              >
                <Wrench className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">{isSuperAdmin ? 'Admin' : userRole === 'moderator' ? 'Mod' : userRole === 'staff' ? 'Staff' : 'Admin'}</span>
              </button>
            )}
            {incognitoMode && (
              <button
                type="button"
                onClick={() => setIncognitoMode(false)}
                aria-label={locale === 'bn' ? 'ইনকগনিটো মোড চালু আছে, বন্ধ করতে ট্যাপ করুন' : 'Incognito mode active, click to turn off'}
                title={locale === 'bn' ? 'ইনকগনিটো চালু — হিস্ট্রি সেভ হবে না' : 'Incognito On — History not saved'}
                className="p-2 2xl:px-2.5 text-[11px] sm:text-xs font-bold rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 text-emerald-200 flex items-center justify-center gap-1 min-w-[34px] min-h-[36px] whitespace-nowrap transition-colors"
              >
                <VenetianMask className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
                <span className="hidden 2xl:inline">{locale === 'bn' ? 'প্রাইভেট' : 'Private'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleLocale}
              aria-label={locale === 'en' ? 'Switch language to Bengali' : 'Switch language to English'}
              title={locale === 'en' ? 'বাংলায় দেখুন' : 'Switch to English'}
              className="px-2 py-1.5 text-[11px] sm:text-xs font-semibold rounded-xl hover:bg-white/[0.08] text-[#D7DBE6] hover:text-white flex items-center justify-center gap-1 min-w-[34px] min-h-[36px] whitespace-nowrap transition-all active:scale-95"
            >
              <Languages className="w-3.5 h-3.5 text-[var(--soraka-accent)] shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">{locale === 'en' ? 'বাংলা' : 'EN'}</span>
            </button>

            <PWAInstallButton compact />

            {/* Subtle grouped icon actions on desktop */}
            <div className="hidden sm:flex items-center gap-0.5 rounded-xl bg-white/[0.04] p-0.5">
              {onOpenCommandPalette && (
                <button
                  type="button"
                  onClick={() => {
                    playUiSound('open');
                    onOpenCommandPalette();
                  }}
                  aria-label={locale === 'bn' ? 'কুইক স্পটলাইট ও কমান্ড খুলুন (Ctrl+K)' : 'Open Quick Command Spotlight (Ctrl+K)'}
                  title={locale === 'bn' ? 'কুইক স্পটলাইট (Ctrl+K)' : 'Quick Command Spotlight (Ctrl+K)'}
                  className="p-2 2xl:px-2.5 rounded-lg text-[#CBD0DA] hover:text-white hover:bg-white/[0.08] transition-all min-w-[34px] min-h-[34px] flex items-center justify-center gap-1.5 text-xs font-semibold active:scale-95"
                >
                  <Command className="w-3.5 h-3.5 text-[var(--soraka-accent-2)] shrink-0" aria-hidden="true" />
                  <kbd className="hidden 2xl:inline text-[10px] font-mono text-[#9BA1AE]">⌘K</kbd>
                </button>
              )}

              <button
                ref={fxBtnRef}
                type="button"
                onClick={() => {
                  uiSoundEngine.unlock();
                  setBellOpen(false);
                  setFxOpen((o) => !o);
                }}
                aria-expanded={fxOpen}
                aria-haspopup="dialog"
                aria-label={
                  locale === 'bn'
                    ? 'সাউন্ড ও অ্যাটমোস্ফিয়ার স্টুডিও খুলুন'
                    : 'Open Sound & FX Studio'
                }
                title={
                  locale === 'bn'
                    ? 'সাউন্ড প্যাক, ভলিউম ও লাইভ অ্যাম্বিয়েন্স'
                    : 'Sound packs, volume & live ambience'
                }
                className={`p-2 rounded-lg transition-all min-w-[34px] min-h-[34px] flex items-center justify-center gap-1 active:scale-95 ${
                  fxOpen
                    ? 'bg-[var(--soraka-accent)]/25 text-white ring-1 ring-[var(--soraka-accent-2)]/45'
                    : soundFxState.enabled
                      ? 'text-[var(--soraka-accent-2)] hover:text-white hover:bg-white/[0.08]'
                      : 'text-[#8B93A5] hover:text-white hover:bg-white/[0.08]'
                }`}
              >
                {soundFxState.enabled ? (
                  <>
                    <Volume2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="hidden 2xl:flex items-end gap-[2px] h-2.5" aria-hidden="true">
                      <span className="w-[2px] h-full rounded-full bg-current origin-bottom soraka-eq-bar-1" />
                      <span className="w-[2px] h-full rounded-full bg-current origin-bottom soraka-eq-bar-2" />
                      <span className="w-[2px] h-full rounded-full bg-current origin-bottom soraka-eq-bar-3" />
                    </span>
                  </>
                ) : (
                  <VolumeX className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  playUiSound('click');
                  openWatchPartyLauncher();
                }}
                aria-label={locale === 'bn' ? 'ওয়াচ পার্টি রুমে যোগ দিন বা তৈরি করুন' : 'Open Watch Party rooms'}
                title={locale === 'bn' ? 'Watch Party — বন্ধুদের সাথে অ্যানিমে দেখুন' : 'Watch Party — Co-Watch Live'}
                className={`relative p-2 2xl:px-2.5 rounded-lg transition-all min-w-[34px] min-h-[34px] flex items-center justify-center gap-1.5 text-xs font-semibold active:scale-95 ${
                  activeWatchPartyCode
                    ? 'bg-[var(--soraka-accent)]/25 text-white'
                    : 'text-[#CBD0DA] hover:text-white hover:bg-white/[0.08]'
                }`}
              >
                <Users className="w-3.5 h-3.5 text-[var(--soraka-accent-2)] shrink-0" aria-hidden="true" />
                <span className="hidden 2xl:inline">
                  {activeWatchPartyCode ? activeWatchPartyCode : locale === 'bn' ? 'পার্টি' : 'Party'}
                </span>
                {activeWatchPartyCode && (
                  <span className="2xl:hidden absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[#d946ef]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  playUiSound('click');
                  openCastModal(null);
                }}
                aria-label={locale === 'bn' ? 'টিভি বা ডিভাইসে কাস্ট করুন' : 'Cast to TV or Device'}
                title={locale === 'bn' ? 'TV ও মোবাইল কাস্ট' : 'TV & Mobile Cast'}
                className="p-2 rounded-lg text-[#CBD0DA] hover:text-white hover:bg-white/[0.08] transition-all min-w-[34px] min-h-[34px] flex items-center justify-center active:scale-95"
              >
                <Cast className="w-3.5 h-3.5 text-[var(--soraka-accent)]" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => {
                  playUiSound('click');
                  openCustomizationStudio('templates');
                }}
                aria-label={locale === 'bn' ? 'থিম ও প্রোফাইল কাস্টমাইজ করুন' : 'Customize Website UI & Profile'}
                title={locale === 'bn' ? 'থিম ও প্রোফাইল স্টুডিও' : 'Customize UI & Discord Profile'}
                className="p-2 rounded-lg text-[#CBD0DA] hover:text-white hover:bg-white/[0.08] transition-all min-w-[34px] min-h-[34px] flex items-center justify-center active:scale-95"
              >
                <Palette className="w-3.5 h-3.5 text-[var(--soraka-accent-2)] shrink-0" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => openCustomizationStudio('templates')}
              aria-label={locale === 'bn' ? 'থিম ও প্রোফাইল কাস্টমাইজ করুন' : 'Customize Website UI & Profile'}
              title={locale === 'bn' ? 'থিম ও প্রোফাইল স্টুডিও' : 'Customize UI & Discord Profile'}
              className="sm:hidden p-2 rounded-xl hover:bg-white/[0.08] text-[#f0abfc] transition-colors min-w-[34px] min-h-[36px] flex items-center justify-center"
            >
              <Palette className="w-4 h-4 text-[var(--soraka-accent-2)] shrink-0" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => openPricingModal()}
              aria-label="Subscription plans"
              className={`soraka-swatch-preserve px-2.5 py-1.5 text-[11px] sm:text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 min-w-[34px] min-h-[36px] whitespace-nowrap transition-all active:scale-95 ${
                subscription.tier === 'free'
                  ? 'soraka-btn-primary text-white'
                  : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/35'
              }`}
            >
              <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">
                {subscription.tier === 'ultimate'
                  ? 'Legend'
                  : subscription.tier === 'vip'
                    ? 'VIP'
                    : locale === 'bn'
                      ? 'সাবস্ক্রাইব'
                      : 'Go VIP'}
              </span>
            </button>

            <button
              ref={bellBtnRef}
              type="button"
              onClick={() => setBellOpen((o) => !o)}
              aria-expanded={bellOpen}
              aria-haspopup="dialog"
              aria-label={t.notificationsTitle}
              className="relative p-2 rounded-xl hover:bg-white/[0.08] text-[#CBD0DA] hover:text-white transition-all min-w-[36px] min-h-[36px] flex items-center justify-center active:scale-95"
            >
              <Bell className="w-4 h-4" aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="absolute top-0.5 right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-[9px] font-extrabold text-white flex items-center justify-center shadow-[0_0_10px_rgba(217,70,239,0.7)]">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onAuthClick}
              aria-label="Account and Family Profiles"
              className="pl-1.5 pr-2.5 py-1 text-xs font-semibold rounded-full bg-white/[0.06] hover:bg-white/[0.11] text-[#F4F5F7] transition-all flex items-center gap-2 min-h-[36px] max-w-[140px] active:scale-95"
            >
              <span
                style={
                  activeDeco && activeDeco.id !== 'none'
                    ? { background: activeDeco.previewRing, padding: '2px' }
                    : undefined
                }
                className="rounded-full shrink-0 flex items-center justify-center"
              >
                {activeFamilyProfile && !activeFamilyProfile.isOwner && activeFamilyProfile.avatarUrl ? (
                  <img
                    src={activeFamilyProfile.avatarUrl}
                    alt=""
                    className="w-6 h-6 rounded-full object-cover shrink-0"
                  />
                ) : profile.photoUrl || user?.photoURL ? (
                  <img
                    src={profile.photoUrl || user?.photoURL || ''}
                    alt=""
                    className="w-6 h-6 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <div className="w-6 h-6 rounded-full bg-[var(--soraka-accent)]/25 text-[var(--soraka-accent-2)] flex items-center justify-center shrink-0">
                    <User className="w-3.5 h-3.5" />
                  </div>
                )}
              </span>
              {activeFamilyProfile?.kidsSafe && (
                <ShieldCheck
                  className="w-3.5 h-3.5 text-[#d946ef] shrink-0"
                  aria-label="Kids Safe Mode Active"
                />
              )}
              <span className="hidden sm:inline truncate max-w-[76px]">
                {user
                  ? (activeFamilyProfile && !activeFamilyProfile.isOwner
                      ? activeFamilyProfile.name
                      : user.displayName || profile.displayName || 'Account'
                    ).split(' ')[0]
                  : t.signIn}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Portal Release Notification Popover */}
      {bellOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={t.notificationsTitle}
            style={{
              position: 'fixed',
              top: popoverCoords.top,
              left: popoverCoords.left,
              width: popoverCoords.width,
              maxHeight: 'min(70vh, 460px)',
              zIndex: 9999,
            }}
            className="soraka-glass-panel rounded-2xl flex flex-col overflow-hidden animate-fade-in"
          >
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/[0.08] bg-white/[0.02]">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[var(--soraka-accent-2)]" aria-hidden="true" />
                <span className="text-xs font-bold text-white">{t.notificationsTitle}</span>
              </div>
              {unreadCount > 0 && onMarkAllRead && (
                <button
                  type="button"
                  onClick={() => onMarkAllRead(notifications.map((n) => n.id))}
                  className="text-[11px] font-semibold text-[var(--soraka-accent)] hover:text-white flex items-center gap-1 transition-colors"
                >
                  <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.markAllRead}</span>
                </button>
              )}
            </div>

            {/* Smart Push Alert Opt-In & Anti-Spam Cap Strip */}
            {(pushPermission !== 'unsupported' || onRequestPushPermission) && (
              <div className="px-4 py-2.5 border-b border-white/[0.08] bg-[#120d21] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-[#e9d5ff] truncate">
                    {locale === 'bn' ? 'অটো পুশ নোটিফিকেশন' : 'Live Push Alerts'}
                  </p>
                  <p className="text-[10px] text-[#9BA1AE] truncate">
                    {pushPermission === 'granted' && pushEnabled
                      ? locale === 'bn'
                        ? `সক্রিয় · দিনে সর্বোচ্চ ${pushMaxPerDay}টি · রাতে শান্ত মোড`
                        : `Active · Max ${pushMaxPerDay}/day · Quiet 11PM–8AM`
                      : pushPermission === 'denied'
                        ? locale === 'bn'
                          ? 'ব্রাউজারে ব্লক করা আছে'
                          : 'Blocked in browser settings'
                        : locale === 'bn'
                          ? 'নতুন রিলিজের সাথে সাথেই অ্যালার্ট পান'
                          : 'Get instant alerts for live drops'}
                  </p>
                </div>
                {pushPermission === 'granted' ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {onChangePushMaxPerDay && (
                      <select
                        value={pushMaxPerDay}
                        aria-label="Daily push alert limit"
                        onChange={(e) => onChangePushMaxPerDay(Number(e.target.value))}
                        className="px-1.5 py-1 rounded-lg bg-[#090710] border border-white/15 text-[10px] font-bold text-[#f0abfc]"
                      >
                        <option value={1}>1/d</option>
                        <option value={2}>2/d</option>
                        <option value={3}>3/d</option>
                        <option value={5}>5/d</option>
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={() => onTogglePushEnabled?.(!pushEnabled)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                        pushEnabled
                          ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                          : 'bg-white/5 border-white/15 text-[#9BA1AE]'
                      }`}
                    >
                      {pushEnabled ? (locale === 'bn' ? 'চালু' : 'ON') : locale === 'bn' ? 'বন্ধ' : 'OFF'}
                    </button>
                  </div>
                ) : pushPermission !== 'denied' ? (
                  <button
                    type="button"
                    data-testid="enable-push-alerts-btn"
                    onClick={() => void onRequestPushPermission?.()}
                    className="soraka-btn-primary px-2.5 py-1.5 rounded-lg text-[10px] font-bold text-white shrink-0"
                  >
                    {locale === 'bn' ? 'চালু করুন' : 'Enable'}
                  </button>
                ) : null}
              </div>
            )}

            <div className="overflow-y-auto divide-y divide-white/[0.06]">
              {notifications.length === 0 ? (
                <p className="p-5 text-xs text-[#9BA1AE] text-center leading-relaxed">
                  {t.noNotifications}
                </p>
              ) : (
                notifications.map((notif) => (
                  <button
                    key={notif.id}
                    type="button"
                    onClick={() => {
                      setBellOpen(false);
                      onNotificationSelect?.(notif);
                    }}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-white/[0.06] transition-colors ${
                      notif.isRead ? 'opacity-70' : 'bg-[var(--soraka-accent)]/[0.08]'
                    }`}
                  >
                    <div className="w-10 h-14 rounded-lg overflow-hidden shrink-0 bg-[#141022]">
                      <MediaPoster
                        src={notif.coverUrl}
                        alt={notif.title}
                        title={notif.title}
                        mediaType={notif.mediaItem.mediaType}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-white truncate">{notif.title}</p>
                        {!notif.isRead && (
                          <span className="w-2 h-2 rounded-full bg-[var(--soraka-accent-2)] shrink-0 shadow-[0_0_8px_rgba(var(--soraka-accent-2-rgb),0.8)]" />
                        )}
                      </div>
                      <p className="text-[11px] text-[#d8b4fe] line-clamp-2">{notif.message}</p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>,
          document.body
        )}

      <AtmosphereStudioPopover
        isOpen={fxOpen}
        onClose={() => setFxOpen(false)}
        anchorRef={fxBtnRef}
        locale={locale}
        soundSettings={soundFxState}
        currentAmbience={currentAmbience}
        onChangeAmbience={(effect) => onChangeAmbience?.(effect)}
        onSurpriseTheme={() => onSurpriseTheme?.()}
      />

      {/* Mobile & Tablet Fixed Bottom Tab Dock */}
      <nav
        aria-label="Mobile navigation"
        className={`xl:hidden fixed bottom-0 left-0 right-0 z-40 min-h-[64px] pb-safe soraka-themed-dock backdrop-blur-md shadow-[0_-12px_38px_rgba(0,0,0,0.68)] grid ${
          showMatureNavLink ? 'grid-cols-7' : 'grid-cols-6'
        } items-center px-1`}
      >
        {navItems.map((item) => {
          const isActive = activeRoute === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                playUiSound('navigate');
                onNavigate(item.id);
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`relative min-h-[48px] min-w-[44px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-all active:scale-95 ${
                isActive
                  ? 'text-white'
                  : 'text-[#9BA1AE] hover:text-white'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="soraka-nav-underline absolute top-0 w-7 h-[2px] rounded-full"
                />
              )}
              <Icon
                className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                  isActive ? 'stroke-[2.5] scale-110 text-[var(--soraka-accent-2)]' : ''
                }`}
                aria-hidden="true"
              />
              <span className="truncate max-w-full">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
