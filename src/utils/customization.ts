import {
  AVATAR_DECORATION_OPTIONS,
  CUSTOMIZATION_TEMPLATES,
  DEFAULT_AD_CONFIG,
  DEFAULT_DISCORD_PROFILE,
  DEFAULT_SITE_THEME,
  DEFAULT_USER_CUSTOMIZATION_STATE,
  PROFILE_BADGE_OPTIONS,
  PROFILE_EFFECT_OPTIONS,
  type AdNetworkConfig,
  type AvatarDecorationId,
  type CustomizationTemplate,
  type DiscordProfileConfig,
  type ProfileBadgeId,
  type ProfileEffectId,
  type SiteThemeConfig,
  type UserCustomizationState,
} from '../data/customizationTemplates';

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

export function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

export function hexToRgbTuple(hex: string): string {
  const clean = sanitizeHexColor(hex, '#a855f7').slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `${r}, ${g}, ${b}`;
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
  const fontDisplayStack =
    theme.fontDisplay === 'Oswald'
      ? "'Oswald', 'Outfit', sans-serif"
      : theme.fontDisplay === 'Playfair Display'
        ? "'Playfair Display', Georgia, serif"
        : theme.fontDisplay === 'Plus Jakarta Sans'
          ? "'Plus Jakarta Sans', system-ui, sans-serif"
          : "'Outfit', system-ui, sans-serif";

  const accentRgb = hexToRgbTuple(theme.accentColor);
  const accent2Rgb = hexToRgbTuple(theme.accentSecondaryColor);
  const surfaceRgb = hexToRgbTuple(theme.surfaceColor);

  return {
    '--soraka-bg': sanitizeHexColor(theme.bgColor, DEFAULT_SITE_THEME.bgColor),
    '--soraka-surface': sanitizeHexColor(theme.surfaceColor, DEFAULT_SITE_THEME.surfaceColor),
    '--soraka-surface-2': sanitizeHexColor(
      theme.surfaceAltColor,
      DEFAULT_SITE_THEME.surfaceAltColor
    ),
    '--soraka-surface-rgb': surfaceRgb,
    '--soraka-accent': sanitizeHexColor(theme.accentColor, DEFAULT_SITE_THEME.accentColor),
    '--soraka-accent-2': sanitizeHexColor(
      theme.accentSecondaryColor,
      DEFAULT_SITE_THEME.accentSecondaryColor
    ),
    '--soraka-accent-3': sanitizeHexColor(
      theme.accentTertiaryColor,
      DEFAULT_SITE_THEME.accentTertiaryColor
    ),
    '--soraka-accent-rgb': accentRgb,
    '--soraka-accent-2-rgb': accent2Rgb,
    '--soraka-text': sanitizeHexColor(theme.textColor, DEFAULT_SITE_THEME.textColor),
    '--soraka-muted': sanitizeHexColor(
      theme.mutedTextColor,
      DEFAULT_SITE_THEME.mutedTextColor
    ),
    '--soraka-radius': radiusValue,
    '--soraka-glow-alpha': glowSpread,
    '--color-soraka-dark': sanitizeHexColor(theme.bgColor, DEFAULT_SITE_THEME.bgColor),
    '--color-soraka-card': sanitizeHexColor(theme.surfaceColor, DEFAULT_SITE_THEME.surfaceColor),
    '--color-soraka-purple': sanitizeHexColor(
      theme.accentColor,
      DEFAULT_SITE_THEME.accentColor
    ),
    '--color-soraka-pink': sanitizeHexColor(
      theme.accentSecondaryColor,
      DEFAULT_SITE_THEME.accentSecondaryColor
    ),
    '--color-soraka-violet': sanitizeHexColor(
      theme.accentTertiaryColor,
      DEFAULT_SITE_THEME.accentTertiaryColor
    ),
    '--font-display': fontDisplayStack,
  };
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
  if (itemKey && itemKey !== 'diy:custom-publish') {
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
    siteTheme: { ...template.siteTheme },
    discordProfile: {
      ...state.discordProfile,
      ...template.discordProfilePatch,
    },
    updatedAtMs: Date.now(),
  };
}

export function sanitizeCustomizationState(
  raw: unknown
): UserCustomizationState {
  const base = DEFAULT_USER_CUSTOMIZATION_STATE;
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;
  const rawTheme = (r.siteTheme && typeof r.siteTheme === 'object'
    ? r.siteTheme
    : {}) as Record<string, unknown>;
  const rawDiscord = (r.discordProfile && typeof r.discordProfile === 'object'
    ? r.discordProfile
    : {}) as Record<string, unknown>;

  const validSurface = new Set(['obsidian', 'glass', 'amoled', 'midnight', 'sakura-dusk']);
  const validRadius = new Set(['sharp', 'balanced', 'pill']);
  const validGlow = new Set(['subtle', 'vivid', 'hyper']);
  const validAmbience = new Set(['none', 'aurora', 'stars', 'cybergrid', 'sakura']);
  const validFont = new Set(['Outfit', 'Plus Jakarta Sans', 'Oswald', 'Playfair Display']);
  const validStatus = new Set(['online', 'idle', 'dnd', 'invisible']);

  const siteTheme: SiteThemeConfig = {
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
    fontDisplay: validFont.has(String(rawTheme.fontDisplay))
      ? (rawTheme.fontDisplay as SiteThemeConfig['fontDisplay'])
      : DEFAULT_SITE_THEME.fontDisplay,
  };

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
  };

  const unlockedSet = new Set<string>(FREE_UNLOCK_KEYS);
  if (Array.isArray(r.unlockedItems)) {
    for (const item of r.unlockedItems) {
      if (typeof item === 'string' && item.length <= 64) {
        unlockedSet.add(item);
      }
    }
  }

  return {
    siteTheme,
    discordProfile,
    unlockedItems: Array.from(unlockedSet),
    adsWatchedCount: Math.max(0, Math.floor(Number(r.adsWatchedCount) || 0)),
    adCredits: Math.max(0, Math.floor(Number(r.adCredits) || 0)),
    updatedAtMs: Number(r.updatedAtMs) || Date.now(),
  };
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
    ? Math.max(0.1, Math.min(100, Number(rawEcpm.toFixed(2))))
    : DEFAULT_AD_CONFIG.ecpmUsd;

  return {
    enabled: r.enabled !== false,
    vipSkipsAds: Boolean(r.vipSkipsAds),
    countdownSeconds,
    ecpmUsd,
    adsensePublisherId: safePub,
    adsenseSlotId: safeSlot,
    directAdUrl: safeHttpUrl(r.directAdUrl),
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
