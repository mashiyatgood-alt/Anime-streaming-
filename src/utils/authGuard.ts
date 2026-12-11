export type AuthGatedAction = 'watch' | 'read' | 'select' | 'library' | 'search';

export function shouldShowAuthGate(
  user: unknown,
  hasInteracted: boolean,
  elapsedSeconds: number
): boolean {
  if (Boolean(user)) return false;
  if (hasInteracted) return true;
  return elapsedSeconds >= 4;
}

export function formatAuthGateReason(
  action: AuthGatedAction,
  title: string | undefined,
  locale: 'en' | 'bn',
  extraNumber?: number
): string {
  if (locale === 'bn') {
    switch (action) {
      case 'watch':
        return `"${title || 'এই এনিমে'}"${extraNumber ? ` পর্ব ${extraNumber}` : ''} দেখতে সাইন ইন বা সাইন আপ বাধ্যতামূলক।`;
      case 'read':
        return `"${title || 'এই মাঙ্গা'}"${extraNumber ? ` চ্যাপ্টার ${extraNumber}` : ''} পড়তে সাইন ইন বা সাইন আপ বাধ্যতামূলক।`;
      case 'select':
        return `"${title || 'কন্টেন্ট'}" দেখতে, পড়তে ও রিভিউ দেখতে সাইন ইন বা সাইন আপ করুন।`;
      case 'library':
        return 'আপনার লাইব্রেরি ও বুকমার্ক ব্যবহার করতে সাইন ইন করুন।';
      case 'search':
        return 'সার্চ করতে দয়া করে সাইন ইন বা সাইন আপ করুন।';
    }
  }

  switch (action) {
    case 'watch':
      return `Sign in or sign up is required to stream "${title || 'anime'}"${extraNumber ? ` Episode ${extraNumber}` : ''} in HD.`;
    case 'read':
      return `Sign in or sign up is required to read "${title || 'manga'}"${extraNumber ? ` Chapter ${extraNumber}` : ''}.`;
    case 'select':
      return `Sign in or sign up to stream, read, or review "${title || 'content'}".`;
    case 'library':
      return 'Sign in to access your cloud library and saved bookmarks.';
    case 'search':
      return 'Sign in or sign up to search worldwide anime and manga.';
  }
}
