import { isSuperAdminEmail } from '../data/subscriptions';
import type { SubscriptionTier } from '../types/media';

export type AdGateContentKind = 'episode' | 'chapter' | 'customization';

/**
 * Paid subscribers (Soraka VIP & Otaku Legend) and verified Super Admins
 * are ALWAYS 100% ad-free everywhere across soraka.tv.
 */
export function isAdFreeTier(
  tier: SubscriptionTier = 'free',
  userEmail?: string | null
): boolean {
  if (isSuperAdminEmail(userEmail)) return true;
  return tier === 'vip' || tier === 'ultimate';
}

export function makeEpisodeAdKey(mediaId: string, episodeNumber: number): string {
  const safeId = String(mediaId || 'unknown').trim().slice(0, 48);
  const safeEp = Math.max(1, Math.floor(Number(episodeNumber) || 1));
  return `ep:${safeId}:${safeEp}`;
}

export function makeChapterAdKey(mediaId: string, chapterNumber: number): string {
  const safeId = String(mediaId || 'unknown').trim().slice(0, 48);
  const safeCh = Math.max(1, Math.floor(Number(chapterNumber) || 1));
  return `ch:${safeId}:${safeCh}`;
}

export function isMediaContentAdKey(itemKey: string): boolean {
  return itemKey.startsWith('ep:') || itemKey.startsWith('ch:');
}

/**
 * Determines whether a user must watch a mandatory unskippable pre-roll ad
 * before watching a specific episode or reading a specific chapter.
 * - VIP / Otaku Legend / Super Admin => NEVER requires ads (always false)
 * - Global ad network disabled by admin => false
 * - Already unlocked that exact episode/chapter in the current session => false
 * - Free (Starter) user opening a new episode/chapter => true (per-episode enforcement!)
 */
export function requiresPreRollAd(params: {
  tier: SubscriptionTier;
  userEmail?: string | null;
  adEnabled: boolean;
  contentKey: string;
  sessionUnlockedKeys: ReadonlySet<string>;
}): boolean {
  if (isAdFreeTier(params.tier, params.userEmail)) return false;
  if (!params.adEnabled) return false;
  if (!params.contentKey) return false;
  return !params.sessionUnlockedKeys.has(params.contentKey);
}

/**
 * Pure countdown step function for unskippable ads.
 * Pauses automatically when the browser tab is hidden so users cannot skip by switching tabs.
 */
export function computeAdCountdownStep(
  remainingSeconds: number,
  isTabVisible: boolean
): number {
  const safe = Math.max(0, Math.floor(Number(remainingSeconds) || 0));
  if (!isTabVisible || safe <= 0) return safe;
  return safe - 1;
}

export function clampAdCountdownSeconds(seconds: number): number {
  if (!Number.isFinite(seconds)) return 12;
  return Math.max(5, Math.min(45, Math.round(seconds)));
}
