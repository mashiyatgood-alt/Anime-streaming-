import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Calendar,
  Cast,
  Command,
  Compass,
  Crown,
  Film,
  Languages,
  Library,
  Newspaper,
  Palette,
  Search,
  ShieldAlert,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  Wand2,
  Wrench,
  X,
} from 'lucide-react';
import type { SiteThemeConfig, UiAmbienceEffect } from '../data/customizationTemplates';
import type { MediaItem } from '../types/media';
import { UI_SOUND_PACKS, playUiSound, uiSoundEngine, type UiSoundSettings } from '../utils/soundFx';
import { MediaPoster } from './MediaPoster';
import type { AppRoute } from './TopNav';

interface CommandAction {
  id: string;
  group: 'navigate' | 'studio' | 'sound' | 'media';
  title: string;
  subtitle: string;
  keywords: string;
  icon: typeof Compass;
  shortcut?: string;
  mediaItem?: MediaItem;
  run: () => void;
}

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  locale: 'en' | 'bn';
  toggleLocale: () => void;
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  catalog: MediaItem[];
  onSelectMedia: (item: MediaItem) => void;
  showMatureNavLink: boolean;
  canAccessAdminConsole: boolean;
  currentAmbience: UiAmbienceEffect;
  onChangeAmbience: (effect: UiAmbienceEffect) => void;
  onSurpriseTheme: () => void;
  onOpenCustomizationStudio: () => void;
  onOpenWatchParty: () => void;
  onOpenCast: () => void;
  onOpenPricing: () => void;
}

export function CommandPaletteModal({
  isOpen,
  onClose,
  locale,
  toggleLocale,
  activeRoute,
  onNavigate,
  catalog,
  onSelectMedia,
  showMatureNavLink,
  canAccessAdminConsole,
  currentAmbience,
  onChangeAmbience,
  onSurpriseTheme,
  onOpenCustomizationStudio,
  onOpenWatchParty,
  onOpenCast,
  onOpenPricing,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [soundState, setSoundState] = useState<UiSoundSettings>(() => uiSoundEngine.getSettings());
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return uiSoundEngine.subscribe(setSoundState);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setSelectedIndex(0);
    playUiSound('open');
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  const actions = useMemo<CommandAction[]>(() => {
    const isBn = locale === 'bn';
    const baseActions: CommandAction[] = [
      {
        id: 'nav-discover',
        group: 'navigate',
        title: isBn ? 'অ্যানিমে ডিসকভার হোম' : 'Anime Discover Home',
        subtitle: activeRoute === 'discover' ? (isBn ? 'বর্তমান পেজ' : 'Current screen') : (isBn ? 'হোমপেজে যান' : 'Jump to home showcase'),
        keywords: 'home discover anime trending',
        icon: Compass,
        shortcut: '1',
        run: () => {
          onNavigate('discover');
          onClose();
        },
      },
      {
        id: 'nav-manga',
        group: 'navigate',
        title: isBn ? 'মাঙ্গা ও মানহুয়া রিডার' : 'Manga & Manhwa Reader Hub',
        subtitle: isBn ? 'চ্যাপ্টার ও ওয়েবটুন পড়ুন' : 'Read manga, manhwa & manhua',
        keywords: 'manga manhwa comic reader chapters',
        icon: BookOpen,
        shortcut: '2',
        run: () => {
          onNavigate('manga');
          onClose();
        },
      },
      {
        id: 'nav-schedule',
        group: 'navigate',
        title: isBn ? 'সাপ্তাহিক রিলিজ শিডিউল' : 'Weekly Release Schedule',
        subtitle: isBn ? 'নতুন পর্বের সময়সূচি' : 'Airing calendar & countdowns',
        keywords: 'schedule calendar airing episodes',
        icon: Calendar,
        shortcut: '3',
        run: () => {
          onNavigate('schedule');
          onClose();
        },
      },
      {
        id: 'nav-news',
        group: 'navigate',
        title: isBn ? 'অ্যানিমে ইন্টেল ও নিউজ' : 'Anime Intel & Studio News',
        subtitle: isBn ? 'সর্বশেষ অ্যানিমে খবর ও ফ্যাক্টস' : 'Industry updates & deep dives',
        keywords: 'news intel facts updates',
        icon: Newspaper,
        shortcut: '4',
        run: () => {
          onNavigate('news');
          onClose();
        },
      },
      {
        id: 'nav-search',
        group: 'navigate',
        title: isBn ? 'ইউনিভার্সাল সার্চ ও ইমেজ সার্চ' : 'Universal & Screenshot Search',
        subtitle: isBn ? 'নাম বা ছবি দিয়ে খুঁজুন' : 'Search across worldwide libraries',
        keywords: 'search filter image screenshot find',
        icon: Search,
        shortcut: '5',
        run: () => {
          onNavigate('search');
          onClose();
        },
      },
      {
        id: 'nav-library',
        group: 'navigate',
        title: isBn ? 'আমার লাইব্রেরি ও প্রোফাইল' : 'My Library & Profile',
        subtitle: isBn ? 'বুকমার্ক, হিস্ট্রি ও সেভ করা কালেকশন' : 'Watchlist, history & custom shelves',
        keywords: 'library bookmarks history profile',
        icon: Library,
        shortcut: '6',
        run: () => {
          onNavigate('library');
          onClose();
        },
      },
      ...(showMatureNavLink
        ? [
            {
              id: 'nav-mature',
              group: 'navigate' as const,
              title: isBn ? 'ম্যাচিউর ১৮+ কালেকশন' : 'Mature 18+ Collection',
              subtitle: isBn ? 'ভেরিফায়েড অ্যাডাল্ট লাইব্রেরি' : 'Age-verified uncut catalog',
              keywords: 'mature 18+ adult uncut',
              icon: ShieldAlert,
              run: () => {
                onNavigate('mature');
                onClose();
              },
            },
          ]
        : []),
      ...(canAccessAdminConsole
        ? [
            {
              id: 'nav-admin',
              group: 'navigate' as const,
              title: isBn ? 'সুপার অ্যাডমিন লাইভ কন্ট্রোল' : 'Admin Live Control Console',
              subtitle: isBn ? 'রিয়েল-টাইম ক্যাটালগ ও সাইট সেটিংস' : 'Real-time catalog & moderation',
              keywords: 'admin console live catalog control',
              icon: Wrench,
              run: () => {
                onNavigate('admin');
                onClose();
              },
            },
          ]
        : []),
      // Creative Studio, Sound & Ambience features
      {
        id: 'fx-sound-toggle',
        group: 'sound',
        title: soundState.enabled
          ? isBn
            ? 'UI সাউন্ড ইফেক্ট মিউট করুন'
            : 'Mute UI Sound Effects'
          : isBn
            ? 'UI সাউন্ড ইফেক্ট চালু করুন'
            : 'Enable UI Sound Effects',
        subtitle: `${isBn ? 'বর্তমান প্যাক' : 'Active pack'}: ${
          UI_SOUND_PACKS.find((p) => p.id === soundState.pack)?.name || 'Crystal Shrine'
        }`,
        keywords: 'sound audio fx mute unmute chime effects',
        icon: soundState.enabled ? Volume2 : VolumeX,
        run: () => {
          uiSoundEngine.toggleEnabled();
        },
      },
      {
        id: 'fx-sound-cycle',
        group: 'sound',
        title: isBn ? 'পরবর্তী সাউন্ড প্যাক বদলান' : 'Switch UI Sound Pack',
        subtitle: UI_SOUND_PACKS.map((p) => p.name).join(' · '),
        keywords: 'sound pack crystal synth bell harp audio',
        icon: Volume2,
        run: () => {
          const idx = UI_SOUND_PACKS.findIndex((p) => p.id === soundState.pack);
          const next = UI_SOUND_PACKS[(idx + 1) % UI_SOUND_PACKS.length];
          uiSoundEngine.updateSettings({ enabled: true, pack: next.id });
          playUiSound('sparkle', true);
        },
      },
      {
        id: 'studio-surprise-theme',
        group: 'studio',
        title: isBn ? 'সারপ্রাইজ অ্যানিমে থিম জেনারেট করুন' : 'Generate Surprise Anime Theme',
        subtitle: isBn ? 'নতুন কালার, ফন্ট ও অ্যাম্বিয়েন্স সাথে সাথে চালু হবে' : 'Instantly remix site palette, fonts & glow',
        keywords: 'surprise random theme colors neon palette remix',
        icon: Wand2,
        run: () => {
          playUiSound('sparkle');
          onSurpriseTheme();
          onClose();
        },
      },
      {
        id: 'studio-open',
        group: 'studio',
        title: isBn ? 'থিম ও প্রোফাইল স্টুডিও খুলুন' : 'Open UI & Profile Studio',
        subtitle: isBn ? 'ওয়ালপেপার, ডিসকর্ড ফ্রেম, অ্যাম্বিয়েন্স ও সাউন্ড' : 'Themes, Discord rings, fonts & sound lab',
        keywords: 'theme studio customize wallpaper font discord',
        icon: Palette,
        run: () => {
          playUiSound('click');
          onClose();
          onOpenCustomizationStudio();
        },
      },
      {
        id: 'feature-watch-party',
        group: 'studio',
        title: isBn ? 'লাইভ ওয়াচ পার্টি রুম' : 'Launch Watch Party Room',
        subtitle: isBn ? 'বন্ধুদের সাথে সিংক করে অ্যানিমে দেখুন' : 'Co-watch synced streams with live chat',
        keywords: 'watch party room cowatch friends sync',
        icon: Users,
        run: () => {
          playUiSound('click');
          onClose();
          onOpenWatchParty();
        },
      },
      {
        id: 'feature-cast',
        group: 'studio',
        title: isBn ? 'স্মার্ট টিভি কাস্ট' : 'Smart TV & Device Cast',
        subtitle: isBn ? 'QR কোড দিয়ে টিভিতে প্লে করুন' : 'Pair any TV browser in seconds',
        keywords: 'tv cast smart qr receiver screen',
        icon: Cast,
        run: () => {
          playUiSound('click');
          onClose();
          onOpenCast();
        },
      },
      {
        id: 'feature-locale',
        group: 'studio',
        title: isBn ? 'ভাষা পরিবর্তন (English)' : 'Switch Language (বাংলা)',
        subtitle: isBn ? 'সাইটের ভাষা ইংরেজিতে পরিবর্তন করুন' : 'Toggle interface between English and Bangla',
        keywords: 'language bangla english locale',
        icon: Languages,
        run: () => {
          playUiSound('click');
          toggleLocale();
          onClose();
        },
      },
      {
        id: 'feature-vip',
        group: 'studio',
        title: isBn ? 'মেম্বারশিপ ও VIP প্ল্যান' : 'Membership & VIP Plans',
        subtitle: isBn ? '৪কে স্ট্রিমিং ও বিজ্ঞাপনমুক্ত অভিজ্ঞতা' : 'Ad-free 4K streaming & offline vault',
        keywords: 'vip subscription plan upgrade legend',
        icon: Crown,
        run: () => {
          playUiSound('click');
          onClose();
          onOpenPricing();
        },
      },
      ...(['aurora', 'sakura', 'stars', 'cybergrid', 'embers', 'rain', 'none'] as UiAmbienceEffect[]).map(
        (effect) => ({
          id: `amb-${effect}`,
          group: 'studio' as const,
          title: isBn ? `অ্যাম্বিয়েন্ট মোড: ${effect}` : `Set Ambience: ${effect}`,
          subtitle:
            currentAmbience === effect
              ? isBn
                ? 'বর্তমানে সক্রিয়'
                : 'Currently active'
              : isBn
                ? 'ব্যাকগ্রাউন্ড অ্যানিমেশন বদলান'
                : 'Switch atmospheric backdrop effect',
          keywords: `ambience background effect ${effect}`,
          icon: Sparkles,
          run: () => {
            playUiSound('sparkle');
            onChangeAmbience(effect);
          },
        })
      ),
    ];

    const cleaned = query.trim().toLowerCase();
    if (!cleaned) {
      return baseActions;
    }

    const tokens = cleaned.split(/\s+/).filter(Boolean);
    const matchedActions = baseActions.filter((action) => {
      const hay = `${action.title} ${action.subtitle} ${action.keywords}`.toLowerCase();
      return tokens.every((tk) => hay.includes(tk));
    });

    const seenTitles = new Set<string>();
    const mediaMatches: CommandAction[] = [];
    for (const item of catalog) {
      const hay = `${item.title} ${item.nativeTitle || ''} ${(item.aliases || []).join(' ')} ${item.genres.join(' ')}`.toLowerCase();
      if (!tokens.every((tk) => hay.includes(tk))) continue;
      const key = item.title.toLowerCase();
      if (seenTitles.has(key)) continue;
      seenTitles.add(key);
      mediaMatches.push({
        id: `media-${item.id}`,
        group: 'media',
        title: item.title,
        subtitle: `${item.mediaType} · ${item.origin} · ★ ${item.rating.toFixed(1)}`,
        keywords: item.title,
        icon: Film,
        mediaItem: item,
        run: () => {
          playUiSound('click');
          onSelectMedia(item);
          onClose();
        },
      });
      if (mediaMatches.length >= 6) break;
    }

    return [...mediaMatches, ...matchedActions];
  }, [
    activeRoute,
    canAccessAdminConsole,
    catalog,
    currentAmbience,
    locale,
    onChangeAmbience,
    onClose,
    onNavigate,
    onOpenCast,
    onOpenCustomizationStudio,
    onOpenPricing,
    onOpenWatchParty,
    onSelectMedia,
    onSurpriseTheme,
    query,
    showMatureNavLink,
    soundState.enabled,
    soundState.pack,
    toggleLocale,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, actions.length]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        playUiSound('close');
        onClose();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (actions.length > 0) {
          playUiSound('hover');
          setSelectedIndex((prev) => (prev + 1) % actions.length);
        }
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (actions.length > 0) {
          playUiSound('hover');
          setSelectedIndex((prev) => (prev - 1 + actions.length) % actions.length);
        }
        return;
      }
      if (e.key === 'Enter' && actions.length > 0) {
        const chosen = actions[selectedIndex] || actions[0];
        if (chosen) {
          e.preventDefault();
          chosen.run();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [actions, isOpen, onClose, selectedIndex]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex items-start justify-center pt-[10vh] px-3 sm:px-6 bg-black/75 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={locale === 'bn' ? 'কুইক স্পটলাইট কমান্ড প্যালেট' : 'Quick Command Spotlight'}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          playUiSound('close');
          onClose();
        }
      }}
    >
      <div className="soraka-modal-pop soraka-glass-panel w-full max-w-2xl rounded-3xl overflow-hidden shadow-[0_32px_90px_rgba(0,0,0,0.85),0_0_45px_rgba(var(--soraka-accent-rgb),0.26)]">
        {/* Search Input Header */}
        <div className="flex items-center gap-3 px-4 sm:px-5 py-3.5 border-b border-white/[0.08] bg-black/30">
          <div className="w-9 h-9 rounded-xl bg-[var(--soraka-accent)]/20 flex items-center justify-center text-[var(--soraka-accent-2)] shrink-0">
            <Command className="w-4 h-4" aria-hidden="true" />
          </div>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              locale === 'bn'
                ? 'যেকোনো অ্যানিমে, মাঙ্গা, থিম, অ্যাম্বিয়েন্স বা সাউন্ড খুঁজুন...'
                : 'Jump to anime, manga, theme studio, ambience, or UI sounds...'
            }
            aria-label="Search commands or titles"
            className="flex-1 bg-transparent text-sm sm:text-base text-white placeholder:text-[#9BA1AE] outline-none"
          />
          <button
            type="button"
            onClick={() => {
              playUiSound('close');
              onClose();
            }}
            aria-label="Close command spotlight"
            className="p-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] text-[#CBD0DA] hover:text-white transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Interactive Quick Strips */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-2.5 bg-white/[0.02] border-b border-white/[0.06] text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            {UI_SOUND_PACKS.map((pack) => {
              const activePack = soundState.enabled && soundState.pack === pack.id;
              return (
                <button
                  key={pack.id}
                  type="button"
                  onClick={() => {
                    uiSoundEngine.updateSettings({ enabled: true, pack: pack.id });
                    playUiSound('sparkle', true);
                  }}
                  className={`px-2.5 py-1 rounded-lg font-semibold transition-all ${
                    activePack
                      ? 'bg-[var(--soraka-accent)] text-white shadow-[0_0_12px_rgba(var(--soraka-accent-rgb),0.45)]'
                      : 'bg-white/[0.05] text-[#CBD0DA] hover:bg-white/[0.12] hover:text-white'
                  }`}
                >
                  {locale === 'bn' ? pack.nameBn : pack.name}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => uiSoundEngine.toggleEnabled()}
            className={`px-2.5 py-1 rounded-lg font-bold inline-flex items-center gap-1.5 transition-colors ${
              soundState.enabled
                ? 'bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                : 'bg-white/[0.06] text-[#9BA1AE] hover:text-white'
            }`}
          >
            {soundState.enabled ? (
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{soundState.enabled ? 'Sound On' : 'Muted'}</span>
          </button>
        </div>

        {/* Results List */}
        <div className="max-h-[54vh] overflow-y-auto p-2.5 space-y-1">
          {actions.length === 0 ? (
            <div className="py-10 text-center text-xs sm:text-sm text-[#9BA1AE]">
              {locale === 'bn'
                ? `"${query}" এর সাথে মিলে এমন কিছু পাওয়া যায়নি।`
                : `No matching titles or controls found for "${query}".`}
            </div>
          ) : (
            actions.map((action, idx) => {
              const Icon = action.icon;
              const isSelected = idx === selectedIndex;
              return (
                <button
                  key={action.id}
                  type="button"
                  onMouseEnter={() => {
                    if (selectedIndex !== idx) {
                      setSelectedIndex(idx);
                      playUiSound('hover');
                    }
                  }}
                  onClick={action.run}
                  className={`w-full text-left px-3 py-2.5 rounded-2xl flex items-center gap-3 transition-all ${
                    isSelected
                      ? 'bg-[var(--soraka-accent)]/22 text-white ring-1 ring-[var(--soraka-accent-2)]/50'
                      : 'text-[#D7DBE6] hover:bg-white/[0.05]'
                  }`}
                >
                  {action.mediaItem ? (
                    <div className="w-9 h-12 rounded-lg overflow-hidden shrink-0 bg-[#141022]">
                      <MediaPoster
                        src={action.mediaItem.coverUrl}
                        alt={action.mediaItem.title}
                        title={action.mediaItem.title}
                        origin={action.mediaItem.origin}
                        mediaType={action.mediaItem.mediaType}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : (
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? 'bg-[var(--soraka-accent)] text-white'
                          : 'bg-white/[0.06] text-[var(--soraka-accent-2)]'
                      }`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="text-xs sm:text-sm font-bold text-white truncate">
                      {action.title}
                    </p>
                    <p className="text-[11px] text-[#9BA1AE] truncate">{action.subtitle}</p>
                  </div>

                  {action.shortcut && (
                    <kbd className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md bg-white/[0.06] text-[10px] font-mono text-[#CBD0DA]">
                      {action.shortcut}
                    </kbd>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Clean Keyboard Guide */}
        <div className="px-4 sm:px-5 py-2.5 border-t border-white/[0.06] bg-black/25 flex items-center justify-between text-[11px] text-[#9BA1AE]">
          <span>
            {locale === 'bn'
              ? 'নেভিগেট করতে ↑↓ · ওপেন করতে Enter · বন্ধ করতে Esc'
              : 'Navigate ↑↓ · Launch Enter · Close Esc'}
          </span>
          <span className="font-mono text-[#CBD0DA]">Ctrl / ⌘ + K</span>
        </div>
      </div>
    </div>,
    document.body
  );
}
