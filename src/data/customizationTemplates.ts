export type UiSurfaceStyle = 'obsidian' | 'glass' | 'amoled' | 'midnight' | 'sakura-dusk';
export type UiRadiusPreset = 'sharp' | 'balanced' | 'pill';
export type UiGlowIntensity = 'subtle' | 'vivid' | 'hyper';
export type UiAmbienceEffect =
  | 'none'
  | 'aurora'
  | 'stars'
  | 'cybergrid'
  | 'sakura'
  | 'embers'
  | 'rain';
export type UiFontScale = 'compact' | 'normal' | 'large';
export type UiCardDensity = 'compact' | 'cozy' | 'cinematic';
export type UiNavbarStyle = 'floating' | 'classic' | 'minimal';
export type DiscordPresenceStatus = 'online' | 'idle' | 'dnd' | 'invisible';

export type UiFontFamily =
  | 'Outfit'
  | 'Plus Jakarta Sans'
  | 'Space Grotesk'
  | 'Syne'
  | 'Orbitron'
  | 'Cinzel'
  | 'Bebas Neue'
  | 'Oswald'
  | 'Playfair Display'
  | 'Chakra Petch'
  | 'Poppins'
  | 'Montserrat'
  | 'Rubik'
  | 'Righteous'
  | 'JetBrains Mono'
  | 'Hind Siliguri'
  | 'Noto Sans Bengali'
  | 'Tiro Bangla';

export interface UiFontOption {
  id: UiFontFamily;
  label: string;
  labelBn: string;
  category: 'display' | 'sans' | 'serif' | 'mono' | 'bengali';
  cssStack: string;
  googleFamilyParam: string;
  sampleText: string;
}

export const UI_FONT_OPTIONS: UiFontOption[] = [
  {
    id: 'Outfit',
    label: 'Outfit',
    labelBn: 'আউটফিট (ডিফল্ট)',
    category: 'display',
    cssStack: "'Outfit', system-ui, sans-serif",
    googleFamilyParam: 'Outfit:wght@400;500;600;700;800;900',
    sampleText: 'SOLO LEVELING • অ্যানিমে',
  },
  {
    id: 'Plus Jakarta Sans',
    label: 'Plus Jakarta Sans',
    labelBn: 'প্লাস জাকার্তা স্যান্স',
    category: 'sans',
    cssStack: "'Plus Jakarta Sans', system-ui, sans-serif",
    googleFamilyParam: 'Plus+Jakarta+Sans:wght@400;500;600;700;800',
    sampleText: 'Clean Cinema Streaming UI',
  },
  {
    id: 'Space Grotesk',
    label: 'Space Grotesk',
    labelBn: 'স্পেস গ্রোটেস্ক',
    category: 'display',
    cssStack: "'Space Grotesk', system-ui, sans-serif",
    googleFamilyParam: 'Space+Grotesk:wght@400;500;600;700',
    sampleText: 'NEO TOKYO ARCHIVE 2099',
  },
  {
    id: 'Syne',
    label: 'Syne',
    labelBn: 'সাইন স্টুডিও',
    category: 'display',
    cssStack: "'Syne', system-ui, sans-serif",
    googleFamilyParam: 'Syne:wght@500;600;700;800',
    sampleText: 'AVANT-GARDE ANIME',
  },
  {
    id: 'Orbitron',
    label: 'Orbitron',
    labelBn: 'অরবিট্রন সাইবার',
    category: 'display',
    cssStack: "'Orbitron', system-ui, sans-serif",
    googleFamilyParam: 'Orbitron:wght@500;600;700;800;900',
    sampleText: 'CYBER MECHA SYSTEM',
  },
  {
    id: 'Chakra Petch',
    label: 'Chakra Petch',
    labelBn: 'চক্র পেচ (ট্যাকটিক্যাল)',
    category: 'display',
    cssStack: "'Chakra Petch', system-ui, sans-serif",
    googleFamilyParam: 'Chakra+Petch:wght@400;500;600;700',
    sampleText: 'SHADOW MONARCH HUD',
  },
  {
    id: 'Cinzel',
    label: 'Cinzel',
    labelBn: 'সিনজেল ফ্যান্টাসি',
    category: 'serif',
    cssStack: "'Cinzel', Georgia, serif",
    googleFamilyParam: 'Cinzel:wght@500;600;700;800;900',
    sampleText: 'ROYAL FANTASY SAGA',
  },
  {
    id: 'Playfair Display',
    label: 'Playfair Display',
    labelBn: 'প্লেফেয়ার ক্লাসিক',
    category: 'serif',
    cssStack: "'Playfair Display', Georgia, serif",
    googleFamilyParam: 'Playfair+Display:wght@500;600;700;800;900',
    sampleText: 'Sakura Twilight Chronicle',
  },
  {
    id: 'Bebas Neue',
    label: 'Bebas Neue',
    labelBn: 'বেবাস বোল্ড মাঙ্গা',
    category: 'display',
    cssStack: "'Bebas Neue', 'Outfit', sans-serif",
    googleFamilyParam: 'Bebas+Neue',
    sampleText: 'SHONEN JUMP PREMIERE',
  },
  {
    id: 'Oswald',
    label: 'Oswald',
    labelBn: 'অসওয়াল্ড কন্ডেন্সড',
    category: 'display',
    cssStack: "'Oswald', 'Outfit', sans-serif",
    googleFamilyParam: 'Oswald:wght@400;500;600;700',
    sampleText: 'DOMAIN EXPANSION',
  },
  {
    id: 'Righteous',
    label: 'Righteous',
    labelBn: 'রাইটিয়াস আর্কেড',
    category: 'display',
    cssStack: "'Righteous', system-ui, sans-serif",
    googleFamilyParam: 'Righteous',
    sampleText: 'RETRO ANIME CLUB',
  },
  {
    id: 'Poppins',
    label: 'Poppins',
    labelBn: 'পপিন্স স্মুথ',
    category: 'sans',
    cssStack: "'Poppins', system-ui, sans-serif",
    googleFamilyParam: 'Poppins:wght@400;500;600;700;800',
    sampleText: 'Smooth Modern Rounded UI',
  },
  {
    id: 'Montserrat',
    label: 'Montserrat',
    labelBn: 'মন্টসেরাট সিনেমা',
    category: 'sans',
    cssStack: "'Montserrat', system-ui, sans-serif",
    googleFamilyParam: 'Montserrat:wght@400;500;600;700;800;900',
    sampleText: 'WORLDWIDE STREAMING',
  },
  {
    id: 'Rubik',
    label: 'Rubik',
    labelBn: 'রুবিক সফট',
    category: 'sans',
    cssStack: "'Rubik', system-ui, sans-serif",
    googleFamilyParam: 'Rubik:wght@400;500;600;700;800',
    sampleText: 'Soft Friendly Subtitles',
  },
  {
    id: 'JetBrains Mono',
    label: 'JetBrains Mono',
    labelBn: 'জেটব্রেইনস মোনো',
    category: 'mono',
    cssStack: "'JetBrains Mono', monospace",
    googleFamilyParam: 'JetBrains+Mono:wght@400;500;600;700',
    sampleText: 'EP_01 // 1080P_SUB',
  },
  {
    id: 'Hind Siliguri',
    label: 'Hind Siliguri (বাংলা)',
    labelBn: 'হিন্দ শিলিগুড়ি (বাংলা মডার্ন)',
    category: 'bengali',
    cssStack: "'Hind Siliguri', 'Outfit', sans-serif",
    googleFamilyParam: 'Hind+Siliguri:wght@400;500;600;700',
    sampleText: 'সোরাকা টিভি • অ্যানিমে ও মাঙ্গা',
  },
  {
    id: 'Noto Sans Bengali',
    label: 'Noto Sans Bengali (বাংলা)',
    labelBn: 'নোটো স্যান্স বাংলা (ক্লিন)',
    category: 'bengali',
    cssStack: "'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif",
    googleFamilyParam: 'Noto+Sans+Bengali:wght@400;500;600;700;800',
    sampleText: 'সেরা অ্যানিমে স্ট্রিমিং বাংলায়',
  },
  {
    id: 'Tiro Bangla',
    label: 'Tiro Bangla (বাংলা ক্লাসিক)',
    labelBn: 'তিরো বাংলা (সাহিত্য ক্লাসিক)',
    category: 'bengali',
    cssStack: "'Tiro Bangla', Georgia, serif",
    googleFamilyParam: 'Tiro+Bangla',
    sampleText: 'অ্যানিমে, মাঙ্গা ও গল্পের জগৎ',
  },
];

export type AvatarDecorationId =
  | 'none'
  | 'nitro-prism'
  | 'shadow-monarch'
  | 'cursed-energy'
  | 'sakura-orbit'
  | 'cyber-hud'
  | 'celestial-halo'
  | 'crimson-sharingan'
  | 'glitch-matrix';

export type ProfileEffectId =
  | 'none'
  | 'sakura-petals'
  | 'cursed-sparks'
  | 'cyber-scanlines'
  | 'starlight-drift'
  | 'crimson-embers';

export type ProfileBadgeId =
  | 'early-supporter'
  | 'nitro-stylist'
  | 'anime-sage'
  | 'manga-archivist'
  | 'watch-party-host'
  | 'ad-patron'
  | 'shadow-monarch-crest'
  | 'sakura-bloom';

export interface SiteThemeConfig {
  templateId: string;
  bgColor: string;
  surfaceColor: string;
  surfaceAltColor: string;
  accentColor: string;
  accentSecondaryColor: string;
  accentTertiaryColor: string;
  textColor: string;
  mutedTextColor: string;
  surfaceStyle: UiSurfaceStyle;
  radiusPreset: UiRadiusPreset;
  glowIntensity: UiGlowIntensity;
  ambienceEffect: UiAmbienceEffect;
  fontDisplay: UiFontFamily;
  fontBody: UiFontFamily;
  fontScale: UiFontScale;
  cardDensity: UiCardDensity;
  navbarStyle: UiNavbarStyle;
  glassBlur: number;
  customWallpaperUrl: string;
  wallpaperBlur: number;
  wallpaperDim: number;
  eyeComfortWarmth: number;
  reduceMotion: boolean;
}

export interface SavedThemePreset {
  id: string;
  name: string;
  createdAtMs: number;
  siteTheme: SiteThemeConfig;
}

export interface DiscordProfileConfig {
  bannerGradientFrom: string;
  bannerGradientTo: string;
  cardPrimaryColor: string;
  cardAccentColor: string;
  presenceStatus: DiscordPresenceStatus;
  statusEmoji: string;
  statusText: string;
  pronouns: string;
  bio: string;
  avatarDecoration: AvatarDecorationId;
  profileEffect: ProfileEffectId;
  badges: ProfileBadgeId[];
  customPhotoUrl?: string;
  customBannerUrl?: string;
}

export interface UserCustomizationState {
  siteTheme: SiteThemeConfig;
  discordProfile: DiscordProfileConfig;
  unlockedItems: string[];
  savedPresets?: SavedThemePreset[];
  adsWatchedCount: number;
  adCredits: number;
  updatedAtMs: number;
}

export interface CustomizationTemplate {
  id: string;
  name: string;
  nameBn: string;
  tagline: string;
  taglineBn: string;
  freeDefault?: boolean;
  siteTheme: SiteThemeConfig;
  discordProfilePatch: Partial<DiscordProfileConfig>;
  unlockKey: string;
}

export interface AvatarDecorationOption {
  id: AvatarDecorationId;
  name: string;
  nameBn: string;
  previewRing: string;
  freeDefault?: boolean;
  unlockKey: string;
}

export interface ProfileEffectOption {
  id: ProfileEffectId;
  name: string;
  nameBn: string;
  description: string;
  freeDefault?: boolean;
  unlockKey: string;
}

export interface ProfileBadgeOption {
  id: ProfileBadgeId;
  name: string;
  nameBn: string;
  description: string;
  accent: string;
  freeDefault?: boolean;
  autoOnAdsWatched?: number;
  unlockKey: string;
}

export interface AdNetworkConfig {
  enabled: boolean;
  vipSkipsAds: boolean;
  countdownSeconds: number;
  ecpmUsd: number;
  adsensePublisherId: string;
  adsenseSlotId: string;
  directAdUrl: string;
  sponsorTitle: string;
  sponsorDescription: string;
  sponsorCtaText: string;
  sponsorCtaUrl: string;
}

export interface AdStatsSummary {
  totalImpressions: number;
  totalCompletedViews: number;
  totalUnlocks: number;
  lastUpdatedMs: number;
}

export const DEFAULT_SITE_THEME: SiteThemeConfig = {
  templateId: 'soraka-obsidian',
  bgColor: '#050508',
  surfaceColor: '#0e0b16',
  surfaceAltColor: '#161124',
  accentColor: '#a855f7',
  accentSecondaryColor: '#d946ef',
  accentTertiaryColor: '#7c3aed',
  textColor: '#f3e8ff',
  mutedTextColor: '#9BA1AE',
  surfaceStyle: 'obsidian',
  radiusPreset: 'balanced',
  glowIntensity: 'vivid',
  ambienceEffect: 'none',
  fontDisplay: 'Outfit',
  fontBody: 'Plus Jakarta Sans',
  fontScale: 'normal',
  cardDensity: 'cozy',
  navbarStyle: 'classic',
  glassBlur: 14,
  customWallpaperUrl: '',
  wallpaperBlur: 6,
  wallpaperDim: 72,
  eyeComfortWarmth: 0,
  reduceMotion: false,
};

export const DEFAULT_DISCORD_PROFILE: DiscordProfileConfig = {
  bannerGradientFrom: '#7c3aed',
  bannerGradientTo: '#d946ef',
  cardPrimaryColor: '#141022',
  cardAccentColor: '#26143d',
  presenceStatus: 'online',
  statusEmoji: '✨',
  statusText: 'Streaming anime on soraka.tv',
  pronouns: 'Otaku',
  bio: 'Anime & Manga enthusiast exploring new worlds on soraka.tv.',
  avatarDecoration: 'none',
  profileEffect: 'none',
  badges: ['early-supporter'],
};

export const DEFAULT_USER_CUSTOMIZATION_STATE: UserCustomizationState = {
  siteTheme: DEFAULT_SITE_THEME,
  discordProfile: DEFAULT_DISCORD_PROFILE,
  unlockedItems: ['tpl:soraka-obsidian', 'dec:none', 'fx:none', 'badge:early-supporter'],
  savedPresets: [],
  adsWatchedCount: 0,
  adCredits: 0,
  updatedAtMs: 0,
};

export const DEFAULT_AD_CONFIG: AdNetworkConfig = {
  enabled: true,
  vipSkipsAds: true,
  countdownSeconds: 12,
  ecpmUsd: 4.5,
  adsensePublisherId: '',
  adsenseSlotId: '',
  directAdUrl: '',
  sponsorTitle: 'soraka.tv Creator Studio & Partner Network',
  sponsorDescription:
    'Watch this complete partner ad to start your Anime episode or Manga chapter for free. VIP & Otaku Legend subscribers always enjoy 100% ad-free streaming.',
  sponsorCtaText: 'Visit Official Partner',
  sponsorCtaUrl: '',
};

export const CUSTOMIZATION_TEMPLATES: CustomizationTemplate[] = [
  {
    id: 'soraka-obsidian',
    name: 'Soraka Obsidian',
    nameBn: 'সোরাকা অবসিডিয়ান (ডিফল্ট)',
    tagline: 'Signature deep obsidian canvas with royal violet gradients',
    taglineBn: 'সোরাকা-র ক্লাসিক অবসিডিয়ান পার্পল থিম',
    freeDefault: true,
    unlockKey: 'tpl:soraka-obsidian',
    siteTheme: { ...DEFAULT_SITE_THEME },
    discordProfilePatch: {
      bannerGradientFrom: '#7c3aed',
      bannerGradientTo: '#d946ef',
      cardPrimaryColor: '#141022',
      cardAccentColor: '#26143d',
      avatarDecoration: 'none',
      profileEffect: 'none',
    },
  },
  {
    id: 'discord-nitro-prism',
    name: 'Discord Nitro Prism',
    nameBn: 'ডিসকর্ড নাইট্রো প্রিজম',
    tagline: 'Blurple & iridescent magenta Nitro two-tone UI + prism ring',
    taglineBn: 'ব্লার্পল ও নাইট্রো গ্র্যাডিয়েন্ট সম্পূর্ণ সাইট ও প্রোফাইল প্যাক',
    unlockKey: 'tpl:discord-nitro-prism',
    siteTheme: {
      ...DEFAULT_SITE_THEME,
      templateId: 'discord-nitro-prism',
      bgColor: '#0b0d18',
      surfaceColor: '#14172b',
      surfaceAltColor: '#1d223d',
      accentColor: '#5865f2',
      accentSecondaryColor: '#eb459e',
      accentTertiaryColor: '#9b59b6',
      textColor: '#f2f3f5',
      mutedTextColor: '#b5bac1',
      surfaceStyle: 'glass',
      radiusPreset: 'balanced',
      glowIntensity: 'hyper',
      ambienceEffect: 'aurora',
      fontDisplay: 'Space Grotesk',
      fontBody: 'Plus Jakarta Sans',
      glassBlur: 20,
    },
    discordProfilePatch: {
      bannerGradientFrom: '#5865f2',
      bannerGradientTo: '#eb459e',
      cardPrimaryColor: '#18192c',
      cardAccentColor: '#3b1d4e',
      avatarDecoration: 'nitro-prism',
      profileEffect: 'starlight-drift',
    },
  },
  {
    id: 'shadow-monarch',
    name: 'Shadow Monarch',
    nameBn: 'শ্যাডো মনার্ক (সোলো লেভেলিং)',
    tagline: 'Arise-inspired abyssal indigo with sovereign neon violet flame',
    taglineBn: 'অ্যাবিসাল ইনডিগো ও সোভেরেইন ভায়োলেট অরা থিম',
    unlockKey: 'tpl:shadow-monarch',
    siteTheme: {
      ...DEFAULT_SITE_THEME,
      templateId: 'shadow-monarch',
      bgColor: '#04050d',
      surfaceColor: '#090c1c',
      surfaceAltColor: '#111633',
      accentColor: '#6366f1',
      accentSecondaryColor: '#8b5cf6',
      accentTertiaryColor: '#38bdf8',
      textColor: '#eef2ff',
      mutedTextColor: '#94a3b8',
      surfaceStyle: 'obsidian',
      radiusPreset: 'sharp',
      glowIntensity: 'hyper',
      ambienceEffect: 'stars',
      fontDisplay: 'Chakra Petch',
      fontBody: 'Plus Jakarta Sans',
    },
    discordProfilePatch: {
      bannerGradientFrom: '#1e1b4b',
      bannerGradientTo: '#6366f1',
      cardPrimaryColor: '#090b1a',
      cardAccentColor: '#1e1b4b',
      avatarDecoration: 'shadow-monarch',
      profileEffect: 'cursed-sparks',
    },
  },
  {
    id: 'cursed-domain',
    name: 'Cursed Domain',
    nameBn: 'কার্সড ডোমেইন',
    tagline: 'Domain expansion crimson-violet contrast with cursed embers',
    taglineBn: 'ডার্ক ক্রিমসন ও কার্সড এনার্জি ডোমেইন প্যাক',
    unlockKey: 'tpl:cursed-domain',
    siteTheme: {
      ...DEFAULT_SITE_THEME,
      templateId: 'cursed-domain',
      bgColor: '#09040a',
      surfaceColor: '#140812',
      surfaceAltColor: '#210d1b',
      accentColor: '#e11d48',
      accentSecondaryColor: '#9333ea',
      accentTertiaryColor: '#f43f5e',
      textColor: '#ffe4e6',
      mutedTextColor: '#fda4af',
      surfaceStyle: 'obsidian',
      radiusPreset: 'balanced',
      glowIntensity: 'vivid',
      ambienceEffect: 'embers',
      fontDisplay: 'Oswald',
      fontBody: 'Poppins',
    },
    discordProfilePatch: {
      bannerGradientFrom: '#9f1239',
      bannerGradientTo: '#581c87',
      cardPrimaryColor: '#140810',
      cardAccentColor: '#3b0764',
      avatarDecoration: 'cursed-energy',
      profileEffect: 'crimson-embers',
    },
  },
  {
    id: 'sakura-tokyo-dusk',
    name: 'Sakura Tokyo Dusk',
    nameBn: 'সাকুরা টোকিও ডাস্ক',
    tagline: 'Warm twilight plum canvas with drifting cherry blossom petals',
    taglineBn: 'সফট সাকুরা পিঙ্ক ও টোয়াইলাইট প্লাম অ্যানিমেটেড থিম',
    unlockKey: 'tpl:sakura-tokyo-dusk',
    siteTheme: {
      ...DEFAULT_SITE_THEME,
      templateId: 'sakura-tokyo-dusk',
      bgColor: '#120814',
      surfaceColor: '#1f1023',
      surfaceAltColor: '#2d1733',
      accentColor: '#f472b6',
      accentSecondaryColor: '#fb7185',
      accentTertiaryColor: '#c084fc',
      textColor: '#fdf2f8',
      mutedTextColor: '#f5d0fe',
      surfaceStyle: 'sakura-dusk',
      radiusPreset: 'pill',
      glowIntensity: 'vivid',
      ambienceEffect: 'sakura',
      fontDisplay: 'Playfair Display',
      fontBody: 'Poppins',
    },
    discordProfilePatch: {
      bannerGradientFrom: '#db2777',
      bannerGradientTo: '#f472b6',
      cardPrimaryColor: '#211026',
      cardAccentColor: '#4a153b',
      avatarDecoration: 'sakura-orbit',
      profileEffect: 'sakura-petals',
    },
  },
  {
    id: 'cyberpunk-edgerunners',
    name: 'Night City Pulse',
    nameBn: 'নাইট সিটি পালস',
    tagline: 'Electric cybernetic yellow-cyan HUD with synth grid backdrop',
    taglineBn: 'সাইবার পাঙ্ক নিয়ন গ্রিড ও ফিউচারিস্টিক হাড থিম',
    unlockKey: 'tpl:cyberpunk-edgerunners',
    siteTheme: {
      ...DEFAULT_SITE_THEME,
      templateId: 'cyberpunk-edgerunners',
      bgColor: '#05080f',
      surfaceColor: '#0b1220',
      surfaceAltColor: '#121c33',
      accentColor: '#06b6d4',
      accentSecondaryColor: '#facc15',
      accentTertiaryColor: '#ec4899',
      textColor: '#ecfeff',
      mutedTextColor: '#94a3b8',
      surfaceStyle: 'midnight',
      radiusPreset: 'sharp',
      glowIntensity: 'hyper',
      ambienceEffect: 'cybergrid',
      fontDisplay: 'Orbitron',
      fontBody: 'Space Grotesk',
    },
    discordProfilePatch: {
      bannerGradientFrom: '#06b6d4',
      bannerGradientTo: '#ec4899',
      cardPrimaryColor: '#09111e',
      cardAccentColor: '#162238',
      avatarDecoration: 'cyber-hud',
      profileEffect: 'cyber-scanlines',
    },
  },
  {
    id: 'moonlight-hashira',
    name: 'Moonlight Hashira',
    nameBn: 'মুনলাইট হাশিরা',
    tagline: 'Serene silver-blue moonlight mist with crisp glassmorphic panels',
    taglineBn: 'চাঁদের আলোর নীল-সিলভার গ্লাস থিম',
    unlockKey: 'tpl:moonlight-hashira',
    siteTheme: {
      ...DEFAULT_SITE_THEME,
      templateId: 'moonlight-hashira',
      bgColor: '#060a14',
      surfaceColor: '#0e1628',
      surfaceAltColor: '#16223d',
      accentColor: '#38bdf8',
      accentSecondaryColor: '#818cf8',
      accentTertiaryColor: '#22d3ee',
      textColor: '#f0f9ff',
      mutedTextColor: '#bae6fd',
      surfaceStyle: 'glass',
      radiusPreset: 'balanced',
      glowIntensity: 'subtle',
      ambienceEffect: 'rain',
      fontDisplay: 'Cinzel',
      fontBody: 'Plus Jakarta Sans',
      glassBlur: 22,
    },
    discordProfilePatch: {
      bannerGradientFrom: '#0284c7',
      bannerGradientTo: '#4f46e5',
      cardPrimaryColor: '#0c1526',
      cardAccentColor: '#1e293b',
      avatarDecoration: 'celestial-halo',
      profileEffect: 'starlight-drift',
    },
  },
  {
    id: 'celestial-jade',
    name: 'Celestial Jade',
    nameBn: 'সেলেস্টিয়াল জেড',
    tagline: 'Emerald donghua spirit energy with luminous mint highlights',
    taglineBn: 'ডংহুয়া এমারেল্ড ও জেড গ্রিন প্রিমিয়াম থিম',
    unlockKey: 'tpl:celestial-jade',
    siteTheme: {
      ...DEFAULT_SITE_THEME,
      templateId: 'celestial-jade',
      bgColor: '#030b08',
      surfaceColor: '#071711',
      surfaceAltColor: '#0d261c',
      accentColor: '#10b981',
      accentSecondaryColor: '#14b8a6',
      accentTertiaryColor: '#34d399',
      textColor: '#ecfdf5',
      mutedTextColor: '#a7f3d0',
      surfaceStyle: 'obsidian',
      radiusPreset: 'balanced',
      glowIntensity: 'vivid',
      ambienceEffect: 'aurora',
      fontDisplay: 'Syne',
      fontBody: 'Montserrat',
    },
    discordProfilePatch: {
      bannerGradientFrom: '#059669',
      bannerGradientTo: '#0d9488',
      cardPrimaryColor: '#06150f',
      cardAccentColor: '#0f2d21',
      avatarDecoration: 'celestial-halo',
      profileEffect: 'starlight-drift',
    },
  },
  {
    id: 'akatsuki-eclipse',
    name: 'Akatsuki Eclipse',
    nameBn: 'আকাৎসুকি ইক্লিপ্স',
    tagline: 'Obsidian clouds accented with crimson eclipse glows',
    taglineBn: 'লাল ও কালোর ইক্লিপ্স কনট্রাস্ট প্রোফাইল ও ইউআই প্যাক',
    unlockKey: 'tpl:akatsuki-eclipse',
    siteTheme: {
      ...DEFAULT_SITE_THEME,
      templateId: 'akatsuki-eclipse',
      bgColor: '#070405',
      surfaceColor: '#12080a',
      surfaceAltColor: '#1e0c10',
      accentColor: '#ef4444',
      accentSecondaryColor: '#dc2626',
      accentTertiaryColor: '#f97316',
      textColor: '#fef2f2',
      mutedTextColor: '#fca5a5',
      surfaceStyle: 'amoled',
      radiusPreset: 'balanced',
      glowIntensity: 'hyper',
      ambienceEffect: 'embers',
      fontDisplay: 'Bebas Neue',
      fontBody: 'Rubik',
    },
    discordProfilePatch: {
      bannerGradientFrom: '#7f1d1d',
      bannerGradientTo: '#ef4444',
      cardPrimaryColor: '#14080a',
      cardAccentColor: '#2d0b10',
      avatarDecoration: 'crimson-sharingan',
      profileEffect: 'crimson-embers',
    },
  },
  {
    id: 'amoled-pure-pitch',
    name: 'AMOLED Pure Pitch',
    nameBn: 'অ্যামোলেড পিউর পিচ',
    tagline: 'True #000000 OLED battery saver with crisp gold accents',
    taglineBn: 'পিউর #000000 ব্ল্যাক ও গোল্ড প্রিমিয়াম থিম',
    unlockKey: 'tpl:amoled-pure-pitch',
    siteTheme: {
      ...DEFAULT_SITE_THEME,
      templateId: 'amoled-pure-pitch',
      bgColor: '#000000',
      surfaceColor: '#08080a',
      surfaceAltColor: '#121216',
      accentColor: '#f59e0b',
      accentSecondaryColor: '#fbbf24',
      accentTertiaryColor: '#d97706',
      textColor: '#fafafa',
      mutedTextColor: '#a1a1aa',
      surfaceStyle: 'amoled',
      radiusPreset: 'sharp',
      glowIntensity: 'subtle',
      ambienceEffect: 'none',
      fontDisplay: 'Montserrat',
      fontBody: 'Plus Jakarta Sans',
    },
    discordProfilePatch: {
      bannerGradientFrom: '#78350f',
      bannerGradientTo: '#f59e0b',
      cardPrimaryColor: '#070709',
      cardAccentColor: '#1c1506',
      avatarDecoration: 'glitch-matrix',
      profileEffect: 'none',
    },
  },
];

export const AVATAR_DECORATION_OPTIONS: AvatarDecorationOption[] = [
  {
    id: 'none',
    name: 'Clean Ring',
    nameBn: 'সাধারণ রিং',
    previewRing: 'border-white/25',
    freeDefault: true,
    unlockKey: 'dec:none',
  },
  {
    id: 'nitro-prism',
    name: 'Nitro Prism Orbit',
    nameBn: 'নাইট্রো প্রিজম অরবিট',
    previewRing: 'conic-gradient(#5865F2, #eb459e, #a855f7, #38bdf8, #5865F2)',
    unlockKey: 'dec:nitro-prism',
  },
  {
    id: 'shadow-monarch',
    name: 'Monarch Flame',
    nameBn: 'শ্যাডো মনার্ক ফ্লেম',
    previewRing: 'conic-gradient(#312e81, #6366f1, #38bdf8, #7c3aed, #312e81)',
    unlockKey: 'dec:shadow-monarch',
  },
  {
    id: 'cursed-energy',
    name: 'Cursed Aura',
    nameBn: 'কার্সড এনার্জি রিং',
    previewRing: 'conic-gradient(#9f1239, #9333ea, #e11d48, #581c87, #9f1239)',
    unlockKey: 'dec:cursed-energy',
  },
  {
    id: 'sakura-orbit',
    name: 'Sakura Blossom Crown',
    nameBn: 'সাকুরা ব্লসম ফ্রেম',
    previewRing: 'conic-gradient(#f472b6, #fbcfe8, #fb7185, #c084fc, #f472b6)',
    unlockKey: 'dec:sakura-orbit',
  },
  {
    id: 'cyber-hud',
    name: 'Cybernetic Reticle',
    nameBn: 'সাইবার হাড রিং',
    previewRing: 'conic-gradient(#06b6d4, #facc15, #ec4899, #06b6d4)',
    unlockKey: 'dec:cyber-hud',
  },
  {
    id: 'celestial-halo',
    name: 'Celestial Starlight',
    nameBn: 'সেলেস্টিয়াল হ্যালো',
    previewRing: 'conic-gradient(#38bdf8, #a7f3d0, #818cf8, #38bdf8)',
    unlockKey: 'dec:celestial-halo',
  },
  {
    id: 'crimson-sharingan',
    name: 'Crimson Eclipse',
    nameBn: 'ক্রিমসন ইক্লিপ্স ফ্রেম',
    previewRing: 'conic-gradient(#ef4444, #450a0a, #f97316, #dc2626, #ef4444)',
    unlockKey: 'dec:crimson-sharingan',
  },
  {
    id: 'glitch-matrix',
    name: 'AMOLED Gold Matrix',
    nameBn: 'গোল্ড ম্যাট্রিক্স রিং',
    previewRing: 'conic-gradient(#f59e0b, #fde68a, #b45309, #f59e0b)',
    unlockKey: 'dec:glitch-matrix',
  },
];

export const PROFILE_EFFECT_OPTIONS: ProfileEffectOption[] = [
  {
    id: 'none',
    name: 'No Card Effect',
    nameBn: 'কোনো ইফেক্ট নয়',
    description: 'Clean static profile surface',
    freeDefault: true,
    unlockKey: 'fx:none',
  },
  {
    id: 'sakura-petals',
    name: 'Falling Sakura Petals',
    nameBn: 'সাকুরা পাপড়ি অ্যানিমেশন',
    description: 'Drifting soft pink petals across your Discord profile card',
    unlockKey: 'fx:sakura-petals',
  },
  {
    id: 'cursed-sparks',
    name: 'Shadow Voltage Sparks',
    nameBn: 'শ্যাডো এনার্জি স্পার্ক',
    description: 'Floating arcane violet motes shimmering inside your card',
    unlockKey: 'fx:cursed-sparks',
  },
  {
    id: 'cyber-scanlines',
    name: 'Cyber Scanlines',
    nameBn: 'সাইবার স্ক্যানলাইন',
    description: 'Holographic futuristic scan sweep overlay',
    unlockKey: 'fx:cyber-scanlines',
  },
  {
    id: 'starlight-drift',
    name: 'Starlight Constellation',
    nameBn: 'নক্ষত্রের আলো',
    description: 'Twinkling cosmic particles behind your avatar & bio',
    unlockKey: 'fx:starlight-drift',
  },
  {
    id: 'crimson-embers',
    name: 'Crimson Embers',
    nameBn: 'ক্রিমসন স্ফুলিঙ্গ',
    description: 'Rising glowing embers across the card background',
    unlockKey: 'fx:crimson-embers',
  },
];

export const PROFILE_BADGE_OPTIONS: ProfileBadgeOption[] = [
  {
    id: 'early-supporter',
    name: 'Early Explorer',
    nameBn: 'আর্লি এক্সপ্লোরার',
    description: 'Joined soraka.tv streaming universe',
    accent: '#a855f7',
    freeDefault: true,
    unlockKey: 'badge:early-supporter',
  },
  {
    id: 'nitro-stylist',
    name: 'Nitro Stylist',
    nameBn: 'নাইট্রো স্টাইলিস্ট',
    description: 'Customizes UI themes like Discord Nitro',
    accent: '#5865F2',
    unlockKey: 'badge:nitro-stylist',
  },
  {
    id: 'anime-sage',
    name: 'Anime Sage',
    nameBn: 'অ্যানিমে সেজ',
    description: 'Dedicated weekly anime binge watcher',
    accent: '#d946ef',
    unlockKey: 'badge:anime-sage',
  },
  {
    id: 'manga-archivist',
    name: 'Manga Archivist',
    nameBn: 'মাঙ্গা আর্কাইভিস্ট',
    description: 'Collector of classic Manga & Manhwa chapters',
    accent: '#06b6d4',
    unlockKey: 'badge:manga-archivist',
  },
  {
    id: 'watch-party-host',
    name: 'Party Host',
    nameBn: 'ওয়াচ পার্টি হোস্ট',
    description: 'Leads synchronized co-watching rooms',
    accent: '#10b981',
    unlockKey: 'badge:watch-party-host',
  },
  {
    id: 'ad-patron',
    name: 'Ad Patron',
    nameBn: 'অ্যাড প্যাট্রন',
    description: 'Auto-earned after supporting 3 creator ads',
    accent: '#f59e0b',
    autoOnAdsWatched: 3,
    unlockKey: 'badge:ad-patron',
  },
  {
    id: 'shadow-monarch-crest',
    name: 'Monarch Crest',
    nameBn: 'মনার্ক ক্রেস্ট',
    description: 'Sovereign shadow rank emblem',
    accent: '#6366f1',
    unlockKey: 'badge:shadow-monarch-crest',
  },
  {
    id: 'sakura-bloom',
    name: 'Sakura Crest',
    nameBn: 'সাকুরা ক্রেস্ট',
    description: 'Spring cherry blossom collector emblem',
    accent: '#f472b6',
    unlockKey: 'badge:sakura-bloom',
  },
];
