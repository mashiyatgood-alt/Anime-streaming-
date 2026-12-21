import type { SubscriptionPlan, SubscriptionTier, VideoResolution } from '../types/media';

export const SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    id: 'free',
    name: 'Free Explorer',
    nameBn: 'ফ্রি এক্সপ্লোরার (স্টার্টার)',
    tagline: 'Ad-Supported Episodes & Manga',
    taglineBn: 'অ্যাড দেখে ফ্রি এপিসোড ও মাঙ্গা',
    monthlyPriceBdt: 0,
    monthlyPriceUsd: 0,
    yearlyPriceBdt: 0,
    yearlyPriceUsd: 0,
    badge: 'STARTER',
    mascotImageUrl: '/assets/aistudio/file_00000000bf4482088128e176b3d45a7b_ab5159db.png',
    features: [
      'Full worldwide Anime & Manga catalog search',
      'Watch full Anime episodes (1 unskippable ad per episode)',
      'Read Manga & Manhwa chapters (1 unskippable ad per chapter)',
      'Free profile picture & banner customization (zero ads)',
      'Upgrade to VIP or Legend anytime for 100% ad-free HD/4K',
    ],
    featuresBn: [
      'সমস্ত অ্যানিমে ও মাঙ্গা ক্যাটালগ ব্রাউজ ও সার্চ',
      'ফ্রি সম্পূর্ণ অ্যানিমে পর্ব (প্রতি এপিসোডে ১টি পূর্ণ অ্যাড)',
      'ফ্রি মাঙ্গা ও মানহোয়া চ্যাপ্টার (প্রতি চ্যাপ্টারে ১টি পূর্ণ অ্যাড)',
      'প্রোফাইল পিকচার ও ব্যানার বদলাতে কোনো অ্যাড নেই',
      '১০০% অ্যাড-ফ্রি HD/4K দেখতে VIP বা Legend নিন',
    ],
    maxResolution: '480p',
    maxEpisodesFree: 0,
    allowOffline: false,
    maxScreens: 1,
  },
  {
    id: 'vip',
    name: 'Soraka VIP',
    nameBn: 'সোরাকা ভিআইপি প্রো',
    tagline: '1080p Full HD Unlimited Anime & Manga',
    taglineBn: '১০৮০p ফুল এইচডি আনলিমিটেড অ্যানিমে ও মাঙ্গা',
    monthlyPriceBdt: 199,
    monthlyPriceUsd: 2.99,
    yearlyPriceBdt: 1990,
    yearlyPriceUsd: 29.99,
    badge: 'MOST POPULAR',
    popular: true,
    mascotImageUrl: '/assets/aistudio/file_000000007f508208967038ed10d1d6d7_b7bb98b5.png',
    features: [
      'Unlock ALL Anime, Donghua & Movie Episodes',
      'Unlock ALL Manga, Manhwa & Manhua Chapters',
      '1080p Full HD crystal-clear ad-free streams',
      'Cross-device & Smart TV Cast (2 screens)',
      'Multi-source streams & subtitle sync',
      'Zero popup ads & priority CDN',
    ],
    featuresBn: [
      'সমস্ত অ্যানিমে, ডংহুয়া ও মুভি পর্ব আনলকড',
      'সমস্ত মাঙ্গা, মানহোয়া ও মানহুয়া চ্যাপ্টার আনলকড',
      '১০৮০p ফুল এইচডি বিজ্ঞাপন-মুক্ত স্ট্রিম',
      'টিভি ও মোবাইল কাস্ট সুবিধা (একসাথে ২টি স্ক্রিন)',
      'মাল্টিপল সার্ভার ও বাংলা/ইংরেজি সাবটাইটেল সিঙ্ক',
      'জিরো পপআপ অ্যাড ও ফাস্ট সিডিএন',
    ],
    maxResolution: '1080p',
    maxEpisodesFree: 99999,
    allowOffline: false,
    maxScreens: 2,
  },
  {
    id: 'ultimate',
    name: 'Otaku Legend',
    nameBn: 'ওটাকু লেজেন্ড (আল্টিমেট)',
    tagline: '4K Ultra HD, Offline Reader & 4-TV Cast',
    taglineBn: '৪কে আল্ট্রা এইচডি, অফলাইন ও ৪ ডিভাইস কাস্ট',
    monthlyPriceBdt: 399,
    monthlyPriceUsd: 4.99,
    yearlyPriceBdt: 3990,
    yearlyPriceUsd: 49.99,
    badge: 'BEST VALUE',
    mascotImageUrl: '/assets/aistudio/file_00000000687082089bf9940954b8abef_6879c6e9.png',
    features: [
      'Everything in Soraka VIP included',
      '4K Ultra HD (2160p) + 60FPS high bitrate',
      'Unlimited Offline Manga Chapter downloads',
      'Simulcast early releases & alerts',
      '4 simultaneous Smart TV & Mobile Cast screens',
      'Exclusive glowing Otaku Crown profile badge',
    ],
    featuresBn: [
      'সোরাকা ভিআইপি প্ল্যানের সকল সুবিধা অন্তর্ভুক্ত',
      '৪কে আল্ট্রা এইচডি (২১৬০p) + ৬০ এফপিএস বিটরেট',
      'আনলিমিটেড অফলাইন মাঙ্গা ডাউনলোড সুবিধা',
      'সিমুলকাস্ট নতুন পর্বের আর্লি অ্যালার্ট',
      'একসাথে ৪টি টিভি ও মোবাইলে কাস্ট করার সুযোগ',
      'এক্সক্লুসিভ ওটাকু ক্রাউন প্রোফাইল ব্যাজ',
    ],
    maxResolution: '2160p',
    maxEpisodesFree: 99999,
    allowOffline: true,
    maxScreens: 4,
  },
];

export const SUPER_ADMIN_EMAILS = ['mashiyatcat@gmail.com', 'mashiyatuse@gmail.com'];

export interface VerifiedAdminCandidate {
  email?: string | null;
  emailVerified?: boolean;
  isLocalSession?: boolean;
  providerId?: string | null;
}

export function isSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return SUPER_ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

/**
 * Super Admin check: requires a verified Google account session (via Firebase Auth
 * or authenticated Android device Google session) whose email is in SUPER_ADMIN_EMAILS.
 * Disallows arbitrary local password sessions or unverified accounts.
 */
export function isVerifiedSuperAdmin(user?: VerifiedAdminCandidate | null): boolean {
  if (!user || !user.email) return false;
  const email = user.email.trim().toLowerCase();
  if (!isSuperAdminEmail(email)) return false;

  // Reject local password accounts
  if (user.isLocalSession && user.providerId !== 'google.com') {
    return false;
  }

  // Reject explicitly unverified emails
  if (user.emailVerified === false) {
    return false;
  }

  return true;
}

export function isEpisodeAllowed(tier: SubscriptionTier = 'free', _episodeNumber = 1, userEmail?: string | null): boolean {
  if (isSuperAdminEmail(userEmail)) return true;
  return tier === 'vip' || tier === 'ultimate';
}

export function isChapterAllowed(tier: SubscriptionTier = 'free', _chapterNumber = 1, userEmail?: string | null): boolean {
  if (isSuperAdminEmail(userEmail)) return true;
  return tier === 'vip' || tier === 'ultimate';
}

export function isOfflineAllowed(tier: SubscriptionTier = 'free', userEmail?: string | null): boolean {
  if (isSuperAdminEmail(userEmail)) return true;
  return tier === 'ultimate';
}

export function isResolutionAllowed(
  tier: SubscriptionTier = 'free',
  resolution: VideoResolution,
  userEmail?: string | null
): boolean {
  if (isSuperAdminEmail(userEmail)) return true;
  if (tier === 'ultimate') return true;
  if (tier === 'vip') {
    return resolution !== '2160p';
  }
  return resolution === '480p' || resolution === 'Auto';
}
