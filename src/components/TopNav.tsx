import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  BookOpen,
  Calendar,
  Cast,
  CheckCheck,
  Compass,
  Crown,
  Languages,
  Library,
  Newspaper,
  Palette,
  Search,
  ShieldCheck,
  User,
  Users,
  Wrench,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import type { SorakaAuthUser } from '../utils/localAuth';
import { AVATAR_DECORATION_OPTIONS } from '../data/customizationTemplates';
import { useI18n } from '../context/I18nContext';
import sorakaBrandLogo from '../assets/soraka-brand-logo.png';
import { usePlatform } from '../context/PlatformContext';
import type { ReleaseNotification } from '../utils/notifications';
import { MediaPoster } from './MediaPoster';
import { PWAInstallButton } from './PWAInstallButton';

export type AppRoute = 'discover' | 'manga' | 'schedule' | 'news' | 'search' | 'library' | 'admin';

interface TopNavProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  user: FirebaseUser | SorakaAuthUser | null;
  onAuthClick: () => void;
  notifications?: ReleaseNotification[];
  onNotificationSelect?: (notif: ReleaseNotification) => void;
  onMarkAllRead?: (ids: string[]) => void;
}

export function TopNav({
  activeRoute,
  onNavigate,
  user,
  onAuthClick,
  notifications = [],
  onNotificationSelect,
  onMarkAllRead,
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
  } = usePlatform();
  const [bellOpen, setBellOpen] = useState(false);
  const [popoverCoords, setPopoverCoords] = useState({ top: 72, left: 12, width: 320 });
  const bellBtnRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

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
      <header className="sticky top-0 z-40 h-16 md:h-20 soraka-themed-header backdrop-blur-xl">
        <div className="max-w-7xl mx-auto h-full px-2.5 sm:px-5 flex items-center justify-between gap-1.5 sm:gap-2">
          {/* Zone 1: Brand Logo */}
          <button
            type="button"
            aria-label="soraka.tv home"
            onClick={() => onNavigate('discover')}
            className="flex items-center shrink-0 group focus-visible:outline-2 focus-visible:outline-[#a855f7] rounded-xl py-1"
          >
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
              className="h-7 sm:h-10 xl:h-11 w-auto object-contain drop-shadow-[0_2px_12px_rgba(168,85,247,0.35)] group-hover:scale-[1.03] transition-transform"
            />
          </button>

          {/* Zone 2: Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden xl:flex items-center gap-0.5 2xl:gap-1 bg-[#0e0b16]/90 p-1 rounded-2xl border border-[#a855f7]/20 backdrop-blur-md min-w-0 shrink"
          >
            {navItems.map((item) => {
              const isActive = activeRoute === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`relative px-2.5 2xl:px-3.5 py-1.5 2xl:py-2 text-xs 2xl:text-[13px] font-semibold rounded-xl transition-all duration-200 flex items-center gap-1.5 whitespace-nowrap ${
                    isActive
                      ? 'bg-gradient-to-r from-[#d946ef] via-[#a855f7] to-[#7c3aed] text-white shadow-[0_4px_20px_rgba(168,85,247,0.4)]'
                      : 'text-[#9BA1AE] hover:text-[#F4F5F7] hover:bg-white/[0.05]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 2xl:w-4 2xl:h-4 shrink-0" aria-hidden="true" />
                  {item.compactLabel ? (
                    <>
                      <span className="2xl:hidden">{item.compactLabel}</span>
                      <span className="hidden 2xl:inline">{item.label}</span>
                    </>
                  ) : (
                    <span>{item.label}</span>
                  )}
                </button>
              );
            })}

            {canAccessAdminConsole && (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className={`relative px-2.5 2xl:px-3.5 py-1.5 2xl:py-2 text-xs 2xl:text-[13px] font-bold rounded-xl transition-all duration-200 flex items-center gap-1.5 whitespace-nowrap ${
                  activeRoute === 'admin'
                    ? 'bg-gradient-to-r from-red-600 to-[#d946ef] text-white shadow-[0_4px_20px_rgba(239,68,68,0.5)]'
                    : 'text-[#f0abfc] hover:text-white bg-[#a855f7]/20 border border-[#a855f7]/40'
                }`}
              >
                <Wrench className="w-3.5 h-3.5 2xl:w-4 2xl:h-4 shrink-0 text-[#f0abfc]" aria-hidden="true" />
                <span>{isSuperAdmin ? 'Admin' : userRole === 'moderator' ? 'Mod' : userRole === 'staff' ? 'Staff' : 'Admin'}</span>
              </button>
            )}
          </nav>

          {/* Zone 3: Language, PWA Install, Watch Party, Cast, VIP, Release Alerts, Account */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 min-w-0">
            {canAccessAdminConsole && (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                aria-label="Open Admin Console"
                className={`xl:hidden px-2 py-1.5 text-[11px] sm:text-xs font-bold rounded-xl border flex items-center gap-1 min-h-[36px] whitespace-nowrap transition-all ${
                  activeRoute === 'admin'
                    ? 'bg-gradient-to-r from-red-600 to-[#d946ef] text-white border-[#f0abfc] shadow-[0_0_14px_rgba(217,70,239,0.5)]'
                    : 'bg-[#a855f7]/25 hover:bg-[#a855f7]/40 text-[#f0abfc] border-[#d946ef]/50'
                }`}
              >
                <Wrench className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{isSuperAdmin ? 'Admin' : userRole === 'moderator' ? 'Mod' : userRole === 'staff' ? 'Staff' : 'Admin'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={toggleLocale}
              aria-label={locale === 'en' ? 'Switch language to Bengali' : 'Switch language to English'}
              className="px-2 py-1.5 text-[11px] sm:text-xs font-bold rounded-xl bg-[#0e0b16] hover:bg-[#191229] text-[#e9d5ff] border border-[#a855f7]/30 flex items-center justify-center gap-1 min-w-[34px] min-h-[36px] whitespace-nowrap transition-colors"
            >
              <Languages className="w-3.5 h-3.5 text-[#c084fc] shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">{locale === 'en' ? 'বাংলা' : 'EN'}</span>
            </button>

            <PWAInstallButton compact />

            {/* Watch Party Co-Watching Launcher */}
            <button
              type="button"
              onClick={openWatchPartyLauncher}
              aria-label={locale === 'bn' ? 'ওয়াচ পার্টি রুমে যোগ দিন বা তৈরি করুন' : 'Open Watch Party rooms'}
              title={locale === 'bn' ? 'Watch Party — বন্ধুদের সাথে অ্যানিমে দেখুন' : 'Watch Party — Co-Watch Live'}
              className={`hidden sm:flex relative p-2 2xl:px-2.5 2xl:py-1.5 rounded-xl border transition-colors min-w-[36px] min-h-[36px] items-center justify-center gap-1.5 text-xs font-bold ${
                activeWatchPartyCode
                  ? 'bg-[#a855f7]/25 border-[#d946ef] text-[#f0abfc]'
                  : 'bg-[#0e0b16] hover:bg-[#191229] text-[#e9d5ff] border-white/[0.1] hover:border-[#a855f7]/50'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-[#d946ef] shrink-0" aria-hidden="true" />
              <span className="hidden 2xl:inline">
                {activeWatchPartyCode ? activeWatchPartyCode : locale === 'bn' ? 'পার্টি' : 'Party'}
              </span>
              {activeWatchPartyCode && (
                <span className="2xl:hidden absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#d946ef]" />
              )}
            </button>

            {/* UI & Discord Profile Studio */}
            <button
              type="button"
              onClick={() => openCustomizationStudio('templates')}
              aria-label={locale === 'bn' ? 'থিম ও প্রোফাইল কাস্টমাইজ করুন' : 'Customize Website UI & Profile'}
              title={locale === 'bn' ? 'থিম ও প্রোফাইল স্টুডিও' : 'Customize UI & Discord Profile'}
              className="px-2 py-1.5 rounded-xl bg-[#0e0b16] hover:bg-[#191229] text-[#f0abfc] border border-[var(--soraka-accent)]/40 transition-colors min-w-[34px] sm:min-w-[36px] min-h-[36px] flex items-center justify-center gap-1.5 text-xs font-bold whitespace-nowrap"
            >
              <Palette className="w-3.5 h-3.5 text-[var(--soraka-accent-2)] shrink-0" aria-hidden="true" />
              <span className="hidden lg:inline">
                {locale === 'bn' ? 'কাস্টমাইজ' : 'Customize'}
              </span>
            </button>

            {/* Smart TV & Mobile Cast Hub */}
            <button
              type="button"
              onClick={() => openCastModal(null)}
              aria-label={locale === 'bn' ? 'টিভি বা ডিভাইসে কাস্ট করুন' : 'Cast to TV or Device'}
              title={locale === 'bn' ? 'TV ও মোবাইল কাস্ট' : 'TV & Mobile Cast'}
              className="hidden sm:flex p-2 rounded-xl bg-[#0e0b16] hover:bg-[#191229] text-[#e9d5ff] border border-white/[0.1] hover:border-[#a855f7]/50 transition-colors min-w-[36px] min-h-[36px] items-center justify-center"
            >
              <Cast className="w-3.5 h-3.5 text-[#c084fc]" aria-hidden="true" />
            </button>

            {/* Subscription Plans / VIP Badge */}
            <button
              type="button"
              onClick={() => openPricingModal()}
              aria-label="Subscription plans"
              className={`px-2 py-1.5 text-[11px] sm:text-xs font-bold rounded-xl border flex items-center gap-1 min-h-[36px] whitespace-nowrap transition-all ${
                subscription.tier === 'free'
                  ? 'bg-gradient-to-r from-[#d946ef]/20 to-[#7c3aed]/20 hover:from-[#d946ef]/35 hover:to-[#7c3aed]/35 text-[#f0abfc] border-[#d946ef]/50 shadow-[0_0_12px_rgba(217,70,239,0.25)]'
                  : 'bg-[#1b122c] text-[#e9d5ff] border-[#a855f7]/50'
              }`}
            >
              <Crown className="w-3.5 h-3.5 text-[#d946ef] shrink-0" aria-hidden="true" />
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

            {/* Release Alerts Notification Bell */}
            <button
              ref={bellBtnRef}
              type="button"
              onClick={() => setBellOpen((o) => !o)}
              aria-expanded={bellOpen}
              aria-haspopup="dialog"
              aria-label={t.notificationsTitle}
              className="relative p-2 rounded-xl bg-[#0e0b16] hover:bg-[#191229] text-[#e9d5ff] border border-white/[0.1] hover:border-[#a855f7]/50 transition-colors min-w-[36px] min-h-[36px] flex items-center justify-center"
            >
              <Bell className="w-3.5 h-3.5 text-[#c084fc]" aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-[10px] font-bold text-white flex items-center justify-center shadow-[0_0_10px_rgba(217,70,239,0.7)]">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onAuthClick}
              aria-label="Account and Family Profiles"
              className="px-2 sm:px-2.5 py-1.5 text-xs font-semibold rounded-xl bg-[#0e0b16] hover:bg-[#191229] text-[#F4F5F7] border border-white/[0.1] hover:border-[#a855f7]/50 transition-all shadow-md flex items-center gap-1.5 min-h-[36px] max-w-[132px]"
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
                    className="w-5 h-5 rounded-full object-cover border border-[#0e0b16] shrink-0"
                  />
                ) : profile.photoUrl || user?.photoURL ? (
                  <img
                    src={profile.photoUrl || user?.photoURL || ''}
                    alt=""
                    className="w-5 h-5 rounded-full object-cover border border-[#0e0b16] shrink-0"
                  />
                ) : (
                  <div className="w-5 h-5 rounded-full bg-[#a855f7]/20 text-[#c084fc] flex items-center justify-center shrink-0">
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
              <span className="hidden sm:inline truncate max-w-[74px]">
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
            className="rounded-2xl bg-[#0e0b16] border border-[#a855f7]/40 shadow-[0_24px_60px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden animate-fade-in"
          >
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#a855f7]/20 bg-[#141022]">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#d946ef]" aria-hidden="true" />
                <span className="text-xs font-bold text-white">{t.notificationsTitle}</span>
              </div>
              {unreadCount > 0 && onMarkAllRead && (
                <button
                  type="button"
                  onClick={() => onMarkAllRead(notifications.map((n) => n.id))}
                  className="text-[11px] font-semibold text-[#c084fc] hover:text-white flex items-center gap-1"
                >
                  <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.markAllRead}</span>
                </button>
              )}
            </div>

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
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-[#191229] transition-colors ${
                      notif.isRead ? 'opacity-70' : 'bg-[#a855f7]/[0.07]'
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
                          <span className="w-2 h-2 rounded-full bg-[#d946ef] shrink-0" />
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

      {/* Mobile & Tablet Fixed Bottom Tab Dock */}
      <nav
        aria-label="Mobile navigation"
        className="xl:hidden fixed bottom-0 left-0 right-0 z-40 min-h-[64px] pb-safe soraka-themed-dock backdrop-blur-2xl shadow-[0_-10px_36px_rgba(0,0,0,0.75)] grid grid-cols-6 items-center px-1"
      >
        {navItems.map((item) => {
          const isActive = activeRoute === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative min-h-[48px] min-w-[44px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-all active:scale-95 ${
                isActive
                  ? 'text-[#f0abfc] bg-[#a855f7]/12'
                  : 'text-[#9BA1AE] hover:text-white'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0.5 w-7 h-0.5 rounded-full bg-gradient-to-r from-[#d946ef] via-[#a855f7] to-[#7c3aed] shadow-[0_0_10px_#d946ef]"
                />
              )}
              <Icon
                className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                  isActive ? 'stroke-[2.5] scale-110 text-[#d946ef]' : ''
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
