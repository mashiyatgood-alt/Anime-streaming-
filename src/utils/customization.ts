import {
  AVATAR_DECORATION_OPTIONS,
  CUSTOMIZATION_TEMPLATES,
  DEFAULT_AD_CONFIG,
  DEFAULT_DISCORD_PROFILE,
  DEFAULT_SITE_THEME,
  DEFAULT_USER_CUSTOMIZATION_STATE,
  PROFILE_BADGE_OPTIONS,
  PROFILE_EFFECT_OPTIONS,
  UI_FONT_OPTIONS,
  type AdNetworkConfig,
  type AvatarDecorationId,
  type CustomizationTemplate,
  type DiscordProfileConfig,
  type ProfileBadgeId,
  type ProfileEffectId,
  type SavedThemePreset,
  type SiteThemeConfig,
  type UiFontFamily,
  type UserCustomizationState,
} from '../data/customizationTemplates';
import {
  MAX_CUSTOM_AVATAR_URL_CHARS,
  MAX_CUSTOM_BANNER_URL_CHARS,
  fitProfileMediaToPayloadBudget,
  mergeProfileMediaUrl,
  sanitizeProfileMediaUrl,
} from './profileMedia';
import { isFrameBlockedStreamUrl } from './sankaMapper';

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
const VALID_FONT_SET = new Set<string>(UI_FONT_OPTIONS.map((f) => f.id));
const FONT_OPTION_MAP = new Map<UiFontFamily, (typeof UI_FONT_OPTIONS)[number]>(
  UI_FONT_OPTIONS.map((f) => [f.id, f])
);
const LOADED_GOOGLE_FONTS = new Set<string>(['Outfit', 'Plus Jakarta Sans', 'JetBrains Mono']);

export function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

export function sanitizeWallpaperUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2000) return '';
  if (/^https?:\/\//i.test(trimmed) || /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

export function hexToRgbTuple(hex: string): string {
  const clean = sanitizeHexColor(hex, '#a855f7').slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `${r}, ${g}, ${b}`;
}

export function getFontCssStack(fontId: UiFontFamily, fallback: UiFontFamily = 'Outfit'): string {
  return (
    FONT_OPTION_MAP.get(fontId)?.cssStack ||
    FONT_OPTION_MAP.get(fallback)?.cssStack ||
    "'Outfit', system-ui, sans-serif"
  );
}

export function loadGoogleFontFamily(fontId: UiFontFamily): void {
  if (typeof document === 'undefined') return;
  const option = FONT_OPTION_MAP.get(fontId);
  if (!option || LOADED_GOOGLE_FONTS.has(option.id)) return;
  const existing = document.querySelector(`link[data-soraka-font="${option.id}"]`);
  if (existing) {
    LOADED_GOOGLE_FONTS.add(option.id);
    return;
  }
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${option.googleFamilyParam}&display=swap`;
  link.setAttribute('data-soraka-font', option.id);
  document.head.appendChild(link);
  LOADED_GOOGLE_FONTS.add(option.id);
}

export function hasCustomSiteThemePalette(theme: SiteThemeConfig): boolean {
  const eq = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  return !(
    eq(theme.bgColor, DEFAULT_SITE_THEME.bgColor) &&
    eq(theme.surfaceColor, DEFAULT_SITE_THEME.surfaceColor) &&
    eq(theme.surfaceAltColor, DEFAULT_SITE_THEME.surfaceAltColor) &&
    eq(theme.accentColor, DEFAULT_SITE_THEME.accentColor) &&
    eq(theme.accentSecondaryColor, DEFAULT_SITE_THEME.accentSecondaryColor) &&
    eq(theme.accentTertiaryColor, DEFAULT_SITE_THEME.accentTertiaryColor) &&
    eq(theme.textColor, DEFAULT_SITE_THEME.textColor) &&
    eq(theme.mutedTextColor, DEFAULT_SITE_THEME.mutedTextColor) &&
    !theme.customWallpaperUrl
  );
}

export function resolveEffectiveThemeCssVars(
  theme: SiteThemeConfig
): Record<string, string> {
  const radiusValue =
    theme.radiusPreset === 'sharp'
      ? '0.5rem'
      : theme.radiusPreset === 'pill'
        ? '1.5rem'
        : '1rem';
  const glowSpread =
    theme.glowIntensity === 'subtle'
      ? '0.16'
      : theme.glowIntensity === 'hyper'
        ? '0.58'
        : '0.35';

  const safeBg = sanitizeHexColor(theme.bgColor, DEFAULT_SITE_THEME.bgColor);
  const safeSurface = sanitizeHexColor(theme.surfaceColor, DEFAULT_SITE_THEME.surfaceColor);
  const safeSurface2 = sanitizeHexColor(theme.surfaceAltColor, DEFAULT_SITE_THEME.surfaceAltColor);
  const safeAccent = sanitizeHexColor(theme.accentColor, DEFAULT_SITE_THEME.accentColor);
  const safeAccent2 = sanitizeHexColor(
    theme.accentSecondaryColor,
    DEFAULT_SITE_THEME.accentSecondaryColor
  );
  const safeAccent3 = sanitizeHexColor(
    theme.accentTertiaryColor,
    DEFAULT_SITE_THEME.accentTertiaryColor
  );
  const safeText = sanitizeHexColor(theme.textColor, DEFAULT_SITE_THEME.textColor);
  const safeMuted = sanitizeHexColor(theme.mutedTextColor, DEFAULT_SITE_THEME.mutedTextColor);

  const fontDisplayStack = getFontCssStack(theme.fontDisplay, 'Outfit');
  const fontBodyStack = getFontCssStack(theme.fontBody, 'Plus Jakarta Sans');
  const glassBlurPx = `${Math.max(0, Math.min(32, Math.round(Number(theme.glassBlur ?? 14))))}px`;
  const wallpaperBlurPx = `${Math.max(0, Math.min(24, Math.round(Number(theme.wallpaperBlur ?? 6))))}px`;
  const wallpaperDimAlpha = String(
    Math.max(0.2, Math.min(0.95, Number(theme.wallpaperDim ?? 72) / 100)).toFixed(2)
  );
  const eyeWarmthAlpha = String(
    Math.max(0, Math.min(0.4, Number(theme.eyeComfortWarmth ?? 0) / 100)).toFixed(2)
  );

  return {
    '--soraka-bg': safeBg,
    '--soraka-bg-rgb': hexToRgbTuple(safeBg),
    '--soraka-surface': safeSurface,
    '--soraka-surface-2': safeSurface2,
    '--soraka-surface-rgb': hexToRgbTuple(safeSurface),
    '--soraka-surface-2-rgb': hexToRgbTuple(safeSurface2),
    '--soraka-accent': safeAccent,
    '--soraka-accent-2': safeAccent2,
    '--soraka-accent-3': safeAccent3,
    '--soraka-accent-rgb': hexToRgbTuple(safeAccent),
    '--soraka-accent-2-rgb': hexToRgbTuple(safeAccent2),
    '--soraka-accent-3-rgb': hexToRgbTuple(safeAccent3),
    '--soraka-text': safeText,
    '--soraka-muted': safeMuted,
    '--soraka-radius': radiusValue,
    '--soraka-glow-alpha': glowSpread,
    '--soraka-glass-blur': glassBlurPx,
    '--soraka-wallpaper-blur': wallpaperBlurPx,
    '--soraka-wallpaper-dim': wallpaperDimAlpha,
    '--soraka-eye-warmth': eyeWarmthAlpha,
    '--color-soraka-dark': safeBg,
    '--color-soraka-card': safeSurface,
    '--color-soraka-purple': safeAccent,
    '--color-soraka-pink': safeAccent2,
    '--color-soraka-violet': safeAccent3,
    '--font-display': fontDisplayStack,
    '--font-sans': fontBodyStack,
  };
}

const SURPRISE_ANIME_PALETTES: Array<Partial<SiteThemeConfig>> = [
  {
    bgColor: '#040a0e',
    surfaceColor: '#091620',
    surfaceAltColor: '#102434',
    accentColor: '#06b6d4',
    accentSecondaryColor: '#38bdf8',
    accentTertiaryColor: '#0284c7',
    textColor: '#ecfeff',
    mutedTextColor: '#94a3b8',
    ambienceEffect: 'rain',
    fontDisplay: 'Orbitron',
    fontBody: 'Space Grotesk',
    surfaceStyle: 'glass',
  },
  {
    bgColor: '#0c0408',
    surfaceColor: '#190811',
    surfaceAltColor: '#280d1c',
    accentColor: '#f43f5e',
    accentSecondaryColor: '#fb7185',
    accentTertiaryColor: '#be123c',
    textColor: '#fff1f2',
    mutedTextColor: '#fda4af',
    ambienceEffect: 'embers',
    fontDisplay: 'Bebas Neue',
    fontBody: 'Poppins',
    surfaceStyle: 'obsidian',
  },
  {
    bgColor: '#030d09',
    surfaceColor: '#071b13',
    surfaceAltColor: '#0e2d20',
    accentColor: '#10b981',
    accentSecondaryColor: '#34d399',
    accentTertiaryColor: '#059669',
    textColor: '#ecfdf5',
    mutedTextColor: '#a7f3d0',
    ambienceEffect: 'aurora',
    fontDisplay: 'Syne',
    fontBody: 'Montserrat',
    surfaceStyle: 'obsidian',
  },
  {
    bgColor: '#0b0803',
    surfaceColor: '#171106',
    surfaceAltColor: '#261c0b',
    accentColor: '#f59e0b',
    accentSecondaryColor: '#fbbf24',
    accentTertiaryColor: '#d97706',
    textColor: '#fffbeb',
    mutedTextColor: '#fcd34d',
    ambienceEffect: 'stars',
    fontDisplay: 'Cinzel',
    fontBody: 'Plus Jakarta Sans',
    surfaceStyle: 'midnight',
  },
  {
    bgColor: '#070612',
    surfaceColor: '#110e24',
    surfaceAltColor: '#1b163a',
    accentColor: '#818cf8',
    accentSecondaryColor: '#c084fc',
    accentTertiaryColor: '#4f46e5',
    textColor: '#eef2ff',
    mutedTextColor: '#c7d2fe',
    ambienceEffect: 'cybergrid',
    fontDisplay: 'Chakra Petch',
    fontBody: 'Rubik',
    surfaceStyle: 'glass',
  },
  {
    bgColor: '#120711',
    surfaceColor: '#210e20',
    surfaceAltColor: '#311530',
    accentColor: '#f472b6',
    accentSecondaryColor: '#e879f9',
    accentTertiaryColor: '#db2777',
    textColor: '#fdf2f8',
    mutedTextColor: '#f5d0fe',
    ambienceEffect: 'sakura',
    fontDisplay: 'Playfair Display',
    fontBody: 'Poppins',
    surfaceStyle: 'sakura-dusk',
  },
];

export function generateRandomAnimeTheme(currentTheme?: SiteThemeConfig): SiteThemeConfig {
  const candidates = SURPRISE_ANIME_PALETTES.filter(
    (p) => !currentTheme || p.accentColor?.toLowerCase() !== currentTheme.accentColor.toLowerCase()
  );
  const pool = candidates.length > 0 ? candidates : SURPRISE_ANIME_PALETTES;
  const picked = pool[Math.floor(Math.random() * pool.length)];
  return {
    ...DEFAULT_SITE_THEME,
    ...(currentTheme || {}),
    ...picked,
    templateId: 'custom',
  };
}

export function exportThemeConfigJson(theme: SiteThemeConfig): string {
  return JSON.stringify(
    {
      format: 'soraka-theme-v2',
      exportedAt: new Date().toISOString(),
      siteTheme: theme,
    },
    null,
    2
  );
}

export function importThemeConfigJson(rawJson: string): SiteThemeConfig | null {
  try {
    const parsed = JSON.parse(rawJson);
    const candidate =
      parsed && typeof parsed === 'object' && parsed.siteTheme
        ? parsed.siteTheme
        : parsed;
    if (!candidate || typeof candidate !== 'object') return null;
    const sanitized = sanitizeCustomizationState({ siteTheme: candidate });
    return {
      ...sanitized.siteTheme,
      templateId: 'custom',
    };
  } catch {
    return null;
  }
}

export const FREE_UNLOCK_KEYS = new Set<string>([
  'tpl:soraka-obsidian',
  'dec:none',
  'fx:none',
  'badge:early-supporter',
]);

export function isCustomizationItemUnlocked(
  state: Pick<UserCustomizationState, 'unlockedItems' | 'adsWatchedCount'>,
  itemKey: string,
  isSuperAdmin = false,
  vipBypass = false
): boolean {
  if (isSuperAdmin || vipBypass) return true;
  if (FREE_UNLOCK_KEYS.has(itemKey)) return true;
  if (itemKey === 'badge:ad-patron' && state.adsWatchedCount >= 3) return true;
  return Array.isArray(state.unlockedItems) && state.unlockedItems.includes(itemKey);
}

export function grantAdRewardUnlock(
  state: UserCustomizationState,
  itemKey: string
): UserCustomizationState {
  const nextAdsWatched = (state.adsWatchedCount || 0) + 1;
  const unlockedSet = new Set<string>([...FREE_UNLOCK_KEYS, ...(state.unlockedItems || [])]);
  const isMediaKey = itemKey.startsWith('ep:') || itemKey.startsWith('ch:');
  if (itemKey && itemKey !== 'diy:custom-publish' && !isMediaKey) {
    unlockedSet.add(itemKey);
  }
  const badges = new Set<ProfileBadgeId>(state.discordProfile.badges || ['early-supporter']);
  if (nextAdsWatched >= 3) {
    unlockedSet.add('badge:ad-patron');
    badges.add('ad-patron');
  }
  if (itemKey.startsWith('badge:')) {
    const rawBadge = itemKey.slice('badge:'.length) as ProfileBadgeId;
    if (PROFILE_BADGE_OPTIONS.some((b) => b.id === rawBadge)) {
      badges.add(rawBadge);
    }
  }
  return {
    ...state,
    unlockedItems: Array.from(unlockedSet),
    adsWatchedCount: nextAdsWatched,
    adCredits:
      itemKey === 'diy:custom-publish'
        ? state.adCredits || 0
        : (state.adCredits || 0) + 1,
    discordProfile: {
      ...state.discordProfile,
      badges: Array.from(badges),
    },
    updatedAtMs: Date.now(),
  };
}

export function applyTemplateToCustomizationState(
  state: UserCustomizationState,
  template: CustomizationTemplate
): UserCustomizationState {
  return {
    ...state,
    siteTheme: {
      ...DEFAULT_SITE_THEME,
      ...template.siteTheme,
      // Keep user's accessibility preferences when switching palette templates
      fontScale: state.siteTheme.fontScale || DEFAULT_SITE_THEME.fontScale,
      eyeComfortWarmth: state.siteTheme.eyeComfortWarmth || 0,
      reduceMotion: Boolean(state.siteTheme.reduceMotion),
    },
    discordProfile: {
      ...state.discordProfile,
      ...template.discordProfilePatch,
    },
    updatedAtMs: Date.now(),
  };
}

export function sanitizeSiteThemeConfig(raw: unknown): SiteThemeConfig {
  const rawTheme = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const validSurface = new Set(['obsidian', 'glass', 'amoled', 'midnight', 'sakura-dusk']);
  const validRadius = new Set(['sharp', 'balanced', 'pill']);
  const validGlow = new Set(['subtle', 'vivid', 'hyper']);
  const validAmbience = new Set(['none', 'aurora', 'stars', 'cybergrid', 'sakura', 'embers', 'rain']);
  const validFontScale = new Set(['compact', 'normal', 'large']);
  const validDensity = new Set(['compact', 'cozy', 'cinematic']);
  const validNavbar = new Set(['floating', 'classic', 'minimal']);

  const clampInt = (val: unknown, min: number, max: number, fallback: number): number => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
  };

  return {
    templateId:
      typeof rawTheme.templateId === 'string' &&
      (rawTheme.templateId === 'custom' ||
        CUSTOMIZATION_TEMPLATES.some((t) => t.id === rawTheme.templateId))
        ? rawTheme.templateId
        : DEFAULT_SITE_THEME.templateId,
    bgColor: sanitizeHexColor(rawTheme.bgColor, DEFAULT_SITE_THEME.bgColor),
    surfaceColor: sanitizeHexColor(rawTheme.surfaceColor, DEFAULT_SITE_THEME.surfaceColor),
    surfaceAltColor: sanitizeHexColor(
      rawTheme.surfaceAltColor,
      DEFAULT_SITE_THEME.surfaceAltColor
    ),
    accentColor: sanitizeHexColor(rawTheme.accentColor, DEFAULT_SITE_THEME.accentColor),
    accentSecondaryColor: sanitizeHexColor(
      rawTheme.accentSecondaryColor,
      DEFAULT_SITE_THEME.accentSecondaryColor
    ),
    accentTertiaryColor: sanitizeHexColor(
      rawTheme.accentTertiaryColor,
      DEFAULT_SITE_THEME.accentTertiaryColor
    ),
    textColor: sanitizeHexColor(rawTheme.textColor, DEFAULT_SITE_THEME.textColor),
    mutedTextColor: sanitizeHexColor(rawTheme.mutedTextColor, DEFAULT_SITE_THEME.mutedTextColor),
    surfaceStyle: validSurface.has(String(rawTheme.surfaceStyle))
      ? (rawTheme.surfaceStyle as SiteThemeConfig['surfaceStyle'])
      : DEFAULT_SITE_THEME.surfaceStyle,
    radiusPreset: validRadius.has(String(rawTheme.radiusPreset))
      ? (rawTheme.radiusPreset as SiteThemeConfig['radiusPreset'])
      : DEFAULT_SITE_THEME.radiusPreset,
    glowIntensity: validGlow.has(String(rawTheme.glowIntensity))
      ? (rawTheme.glowIntensity as SiteThemeConfig['glowIntensity'])
      : DEFAULT_SITE_THEME.glowIntensity,
    ambienceEffect: validAmbience.has(String(rawTheme.ambienceEffect))
      ? (rawTheme.ambienceEffect as SiteThemeConfig['ambienceEffect'])
      : DEFAULT_SITE_THEME.ambienceEffect,
    fontDisplay: VALID_FONT_SET.has(String(rawTheme.fontDisplay))
      ? (rawTheme.fontDisplay as UiFontFamily)
      : DEFAULT_SITE_THEME.fontDisplay,
    fontBody: VALID_FONT_SET.has(String(rawTheme.fontBody))
      ? (rawTheme.fontBody as UiFontFamily)
      : DEFAULT_SITE_THEME.fontBody,
    fontScale: validFontScale.has(String(rawTheme.fontScale))
      ? (rawTheme.fontScale as SiteThemeConfig['fontScale'])
      : DEFAULT_SITE_THEME.fontScale,
    cardDensity: validDensity.has(String(rawTheme.cardDensity))
      ? (rawTheme.cardDensity as SiteThemeConfig['cardDensity'])
      : DEFAULT_SITE_THEME.cardDensity,
    navbarStyle: validNavbar.has(String(rawTheme.navbarStyle))
      ? (rawTheme.navbarStyle as SiteThemeConfig['navbarStyle'])
      : DEFAULT_SITE_THEME.navbarStyle,
    glassBlur: clampInt(rawTheme.glassBlur, 0, 32, DEFAULT_SITE_THEME.glassBlur),
    customWallpaperUrl: sanitizeWallpaperUrl(rawTheme.customWallpaperUrl),
    wallpaperBlur: clampInt(rawTheme.wallpaperBlur, 0, 24, DEFAULT_SITE_THEME.wallpaperBlur),
    wallpaperDim: clampInt(rawTheme.wallpaperDim, 20, 95, DEFAULT_SITE_THEME.wallpaperDim),
    eyeComfortWarmth: clampInt(rawTheme.eyeComfortWarmth, 0, 40, DEFAULT_SITE_THEME.eyeComfortWarmth),
    reduceMotion: Boolean(rawTheme.reduceMotion),
  };
}

export function sanitizeCustomizationState(
  raw: unknown
): UserCustomizationState {
  const base = DEFAULT_USER_CUSTOMIZATION_STATE;
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;
  const rawDiscord = (r.discordProfile && typeof r.discordProfile === 'object'
    ? r.discordProfile
    : {}) as Record<string, unknown>;

  const validStatus = new Set(['online', 'idle', 'dnd', 'invisible']);
  const siteTheme = sanitizeSiteThemeConfig(r.siteTheme);

  const validDecorations = new Set(AVATAR_DECORATION_OPTIONS.map((d) => d.id));
  const validEffects = new Set(PROFILE_EFFECT_OPTIONS.map((e) => e.id));
  const validBadges = new Set(PROFILE_BADGE_OPTIONS.map((b) => b.id));

  const badgesRaw = Array.isArray(rawDiscord.badges)
    ? (rawDiscord.badges as string[]).filter((b) => validBadges.has(b as ProfileBadgeId))
    : DEFAULT_DISCORD_PROFILE.badges;

  const discordProfile: DiscordProfileConfig = {
    bannerGradientFrom: sanitizeHexColor(
      rawDiscord.bannerGradientFrom,
      DEFAULT_DISCORD_PROFILE.bannerGradientFrom
    ),
    bannerGradientTo: sanitizeHexColor(
      rawDiscord.bannerGradientTo,
      DEFAULT_DISCORD_PROFILE.bannerGradientTo
    ),
    cardPrimaryColor: sanitizeHexColor(
      rawDiscord.cardPrimaryColor,
      DEFAULT_DISCORD_PROFILE.cardPrimaryColor
    ),
    cardAccentColor: sanitizeHexColor(
      rawDiscord.cardAccentColor,
      DEFAULT_DISCORD_PROFILE.cardAccentColor
    ),
    presenceStatus: validStatus.has(String(rawDiscord.presenceStatus))
      ? (rawDiscord.presenceStatus as DiscordProfileConfig['presenceStatus'])
      : DEFAULT_DISCORD_PROFILE.presenceStatus,
    statusEmoji: String(rawDiscord.statusEmoji ?? DEFAULT_DISCORD_PROFILE.statusEmoji).slice(0, 8),
    statusText: String(rawDiscord.statusText ?? DEFAULT_DISCORD_PROFILE.statusText).slice(0, 64),
    pronouns: String(rawDiscord.pronouns ?? DEFAULT_DISCORD_PROFILE.pronouns).slice(0, 28),
    bio: String(rawDiscord.bio ?? DEFAULT_DISCORD_PROFILE.bio).slice(0, 240),
    avatarDecoration: validDecorations.has(String(rawDiscord.avatarDecoration) as AvatarDecorationId)
      ? (rawDiscord.avatarDecoration as AvatarDecorationId)
      : DEFAULT_DISCORD_PROFILE.avatarDecoration,
    profileEffect: validEffects.has(String(rawDiscord.profileEffect) as ProfileEffectId)
      ? (rawDiscord.profileEffect as ProfileEffectId)
      : DEFAULT_DISCORD_PROFILE.profileEffect,
    badges: (badgesRaw.length > 0 ? badgesRaw : ['early-supporter']) as ProfileBadgeId[],
    ...(typeof rawDiscord.customPhotoUrl === 'string'
      ? { customPhotoUrl: sanitizeProfileMediaUrl(rawDiscord.customPhotoUrl, MAX_CUSTOM_AVATAR_URL_CHARS) }
      : {}),
    ...(typeof rawDiscord.customBannerUrl === 'string'
      ? { customBannerUrl: sanitizeProfileMediaUrl(rawDiscord.customBannerUrl, MAX_CUSTOM_BANNER_URL_CHARS) }
      : {}),
  };

  const unlockedSet = new Set<string>(FREE_UNLOCK_KEYS);
  if (Array.isArray(r.unlockedItems)) {
    for (const item of r.unlockedItems) {
      if (typeof item === 'string' && item.length <= 64) {
        unlockedSet.add(item);
      }
    }
  }

  const savedPresets: SavedThemePreset[] = [];
  if (Array.isArray(r.savedPresets)) {
    for (const preset of r.savedPresets.slice(0, 16)) {
      if (!preset || typeof preset !== 'object') continue;
      const p = preset as Record<string, unknown>;
      const id = typeof p.id === 'string' && p.id.trim() ? p.id.trim().slice(0, 48) : '';
      const name = typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 48) : '';
      if (!id || !name) continue;
      savedPresets.push({
        id,
        name,
        createdAtMs: Number(p.createdAtMs) || Date.now(),
        siteTheme: sanitizeSiteThemeConfig(p.siteTheme),
      });
    }
  }

  return {
    siteTheme,
    discordProfile,
    unlockedItems: Array.from(unlockedSet),
    savedPresets,
    adsWatchedCount: Math.max(0, Math.floor(Number(r.adsWatchedCount) || 0)),
    adCredits: Math.max(0, Math.floor(Number(r.adCredits) || 0)),
    updatedAtMs:
      typeof r.updatedAtMs === 'number' && Number.isFinite(r.updatedAtMs) && r.updatedAtMs > 0
        ? r.updatedAtMs
        : Number(r.updatedAtMs) > 0
          ? Number(r.updatedAtMs)
          : 0,
  };
}

export const ACTIVE_DEVICE_CUSTOMIZATION_KEY = 'soraka_active_device_theme_v1';

export function mergeCustomizationStates(
  localState: UserCustomizationState,
  remoteState: UserCustomizationState | null | undefined,
  opts?: { preferRemoteWhenEqual?: boolean }
): UserCustomizationState {
  const cleanLocal = sanitizeCustomizationState(localState);
  if (!remoteState) return cleanLocal;
  const cleanRemote = sanitizeCustomizationState(remoteState);

  const localTs = cleanLocal.updatedAtMs || 0;
  const remoteTs = cleanRemote.updatedAtMs || 0;
  const preferRemote =
    remoteTs > localTs || (Boolean(opts?.preferRemoteWhenEqual) && remoteTs === localTs && remoteTs > 0);
  const winner = preferRemote ? cleanRemote : cleanLocal;

  const mergedUnlocked = Array.from(
    new Set([...(cleanLocal.unlockedItems || []), ...(cleanRemote.unlockedItems || [])])
  );
  const presetMap = new Map<string, SavedThemePreset>();
  const primaryPresets = (preferRemote ? cleanRemote.savedPresets : cleanLocal.savedPresets) || [];
  const secondaryPresets = (preferRemote ? cleanLocal.savedPresets : cleanRemote.savedPresets) || [];
  for (const preset of [...primaryPresets, ...secondaryPresets]) {
    if (preset?.id && !presetMap.has(preset.id)) {
      presetMap.set(preset.id, preset);
    }
  }

  const winnerPhoto = winner.discordProfile.customPhotoUrl;
  const loserPhoto = (preferRemote ? cleanLocal : cleanRemote).discordProfile.customPhotoUrl;
  const winnerBanner = winner.discordProfile.customBannerUrl;
  const loserBanner = (preferRemote ? cleanLocal : cleanRemote).discordProfile.customBannerUrl;
  const mergedPhoto = mergeProfileMediaUrl(winnerPhoto, loserPhoto, MAX_CUSTOM_AVATAR_URL_CHARS);
  const mergedBanner = mergeProfileMediaUrl(winnerBanner, loserBanner, MAX_CUSTOM_BANNER_URL_CHARS);

  const mergedState: UserCustomizationState = {
    ...winner,
    discordProfile: {
      ...winner.discordProfile,
      ...(mergedPhoto !== undefined ? { customPhotoUrl: mergedPhoto } : {}),
      ...(mergedBanner !== undefined ? { customBannerUrl: mergedBanner } : {}),
    },
    unlockedItems: mergedUnlocked,
    savedPresets: Array.from(presetMap.values()).slice(0, 16),
    adsWatchedCount: Math.max(cleanLocal.adsWatchedCount || 0, cleanRemote.adsWatchedCount || 0),
    adCredits: Math.max(cleanLocal.adCredits || 0, cleanRemote.adCredits || 0),
    updatedAtMs: Math.max(localTs, remoteTs),
  };

  return fitProfileMediaToPayloadBudget(mergedState);
}

export function computeAdRevenueEstimateUsd(
  completedViews: number,
  ecpmUsd: number
): number {
  const safeViews = Math.max(0, Number(completedViews) || 0);
  const safeEcpm = Math.max(0, Number(ecpmUsd) || 0);
  return Number(((safeViews / 1000) * safeEcpm).toFixed(4));
}

export function sanitizeAdNetworkConfig(raw: unknown): AdNetworkConfig {
  if (!raw || typeof raw !== 'object') return DEFAULT_AD_CONFIG;
  const r = raw as Record<string, unknown>;
  const safePub =
    typeof r.adsensePublisherId === 'string'
      ? r.adsensePublisherId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40)
      : '';
  const safeSlot =
    typeof r.adsenseSlotId === 'string'
      ? r.adsenseSlotId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40)
      : '';

  const safeHttpUrl = (val: unknown): string => {
    if (typeof val !== 'string') return '';
    const trimmed = val.trim().slice(0, 320);
    if (!trimmed) return '';
    return /^https?:\/\//i.test(trimmed) ? trimmed : '';
  };

  const rawCountdown = Number(r.countdownSeconds);
  const countdownSeconds = Number.isFinite(rawCountdown)
    ? Math.max(5, Math.min(45, Math.round(rawCountdown)))
    : DEFAULT_AD_CONFIG.countdownSeconds;

  const rawEcpm = Number(r.ecpmUsd);
  const ecpmUsd = Number.isFinite(rawEcpm)
    ? Math.max(0, Math.min(100, Number(rawEcpm.toFixed(2))))
    : DEFAULT_AD_CONFIG.ecpmUsd;

  return {
    enabled: r.enabled !== false,
    vipSkipsAds: true,
    countdownSeconds,
    ecpmUsd,
    adsensePublisherId: safePub,
    adsenseSlotId: safeSlot,
    directAdUrl: (() => {
      const u = safeHttpUrl(r.directAdUrl);
      if (!u || isFrameBlockedStreamUrl(u)) return '';
      return u;
    })(),
    sponsorTitle:
      typeof r.sponsorTitle === 'string' && r.sponsorTitle.trim()
        ? r.sponsorTitle.trim().slice(0, 80)
        : DEFAULT_AD_CONFIG.sponsorTitle,
    sponsorDescription:
      typeof r.sponsorDescription === 'string' && r.sponsorDescription.trim()
        ? r.sponsorDescription.trim().slice(0, 220)
        : DEFAULT_AD_CONFIG.sponsorDescription,
    sponsorCtaText:
      typeof r.sponsorCtaText === 'string' && r.sponsorCtaText.trim()
        ? r.sponsorCtaText.trim().slice(0, 40)
        : DEFAULT_AD_CONFIG.sponsorCtaText,
    sponsorCtaUrl: safeHttpUrl(r.sponsorCtaUrl),
  };
}
