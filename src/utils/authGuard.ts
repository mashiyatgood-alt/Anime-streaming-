export type AuthGatedAction = 'watch' | 'read' | 'select' | 'library' | 'search';

/**
 * Guests can freely scroll, explore, and search the entire platform without any
 * automatic pop-up timer. The Sign In / Create Account gate only appears when an
 * unauthenticated user actively clicks an anime, movie, episode, manga, or library action.
 */
export function shouldShowAuthGate(
  user: unknown,
  hasInteracted: boolean,
  _elapsedSeconds = 0
): boolean {
  if (Boolean(user)) return false;
  return Boolean(hasInteracted);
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
        return `"${title || 'এই এনিমে'}"${extraNumber ? ` পর্ব ${extraNumber}` : ''} দেখতে সাইন ইন বা অ্যাকাউন্ট তৈরি করা বাধ্যতামূলক।`;
      case 'read':
        return `"${title || 'এই মাঙ্গা'}"${extraNumber ? ` চ্যাপ্টার ${extraNumber}` : ''} পড়তে সাইন ইন বা অ্যাকাউন্ট তৈরি করা বাধ্যতামূলক।`;
      case 'select':
        return `"${title || 'এই অ্যানিমে/মুভি'}" দেখতে সাইন ইন করুন অথবা নতুন অ্যাকাউন্ট তৈরি করুন।`;
      case 'library':
        return 'আপনার লাইব্রেরি ও বুকমার্ক ব্যবহার করতে সাইন ইন করুন।';
      case 'search':
        return 'সার্চ করতে দয়া করে সাইন ইন বা সাইন আপ করুন।';
    }
  }

  switch (action) {
    case 'watch':
      return `Sign in or create an account to stream "${title || 'anime'}"${extraNumber ? ` Episode ${extraNumber}` : ''} in HD.`;
    case 'read':
      return `Sign in or create an account to read "${title || 'manga'}"${extraNumber ? ` Chapter ${extraNumber}` : ''}.`;
    case 'select':
      return `Sign in or create an account to watch or read "${title || 'this title'}".`;
    case 'library':
      return 'Sign in to access your cloud library and saved bookmarks.';
    case 'search':
      return 'Sign in or sign up to search worldwide anime and manga.';
  }
}
