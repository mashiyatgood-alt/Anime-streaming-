import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Film,
  Loader2,
  Lock,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tv,
  UserPlus,
  X,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { useI18n } from '../context/I18nContext';
import sorakaBrandLogo from '../assets/soraka-brand-logo.png';

interface AuthGateModalProps {
  isOpen: boolean;
  reason?: string;
  targetTitle?: string;
  onOpenPricing?: () => void;
  onClose?: () => void;
}

export function AuthGateModal({
  isOpen,
  reason,
  targetTitle,
  onOpenPricing,
  onClose,
}: AuthGateModalProps) {
  const {
    user,
    authError,
    detectedDeviceGoogleEmail,
    isAndroidApk,
    clearAuthError,
    signInWithGoogle,
    signInWithPhoneGoogleAccount,
    signInWithEmail,
    signUpWithEmail,
  } = usePlatform();
  const { locale } = useI18n();

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || Boolean(user)) return null;

  const isBn = locale === 'bn';

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setLocalError(null);
    clearAuthError();
    try {
      await signInWithGoogle();
    } catch (err: any) {
      setLocalError(err?.message || 'Google sign-in was cancelled or blocked.');
    } finally {
      setLoading(false);
    }
  };

  const handlePhoneAutoLogin = async () => {
    setLoading(true);
    setLocalError(null);
    clearAuthError();
    try {
      await signInWithPhoneGoogleAccount();
    } catch (err: any) {
      setLocalError(err?.message || 'Could not detect a Google account on this device.');
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      setLocalError(isBn ? 'দয়া করে ইমেইল এবং পাসওয়ার্ড দিন।' : 'Please enter your email and password.');
      return;
    }

    setLoading(true);
    setLocalError(null);
    clearAuthError();

    try {
      if (mode === 'signup') {
        if (password.length < 6) {
          setLocalError(isBn ? 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' : 'Password must be at least 6 characters.');
          setLoading(false);
          return;
        }
        await signUpWithEmail(email, password, displayName);
      } else {
        await signInWithEmail(email, password);
      }
    } catch (err: any) {
      setLocalError(err?.message || 'Authentication failed. Please verify your details.');
    } finally {
      setLoading(false);
    }
  };

  const displayError = localError || authError;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sign In or Create Account"
      className="fixed inset-0 z-[99999] bg-[#050508]/94 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-5 overflow-y-auto animate-fade-in"
      onClick={(e) => {
        if (onClose && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      {/* Background Animated Purple Nebula Aura */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none overflow-hidden"
      >
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] rounded-full bg-gradient-to-tr from-[#a855f7]/25 via-[#7c3aed]/20 to-[#d946ef]/15 blur-[120px] animate-pulse" />
        <div className="absolute bottom-10 left-10 w-72 h-72 rounded-full bg-[#7c3aed]/15 blur-[100px]" />
        <div className="absolute top-10 right-10 w-72 h-72 rounded-full bg-[#d946ef]/15 blur-[100px]" />
      </div>

      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md my-auto rounded-3xl bg-[#0e0b16]/98 border border-[#a855f7]/40 p-5 sm:p-7 shadow-[0_25px_80px_rgba(0,0,0,0.95)] space-y-5 text-center"
      >
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={isBn ? 'বন্ধ করে ব্রাউজ চালিয়ে যান' : 'Close sign in modal and keep browsing'}
            className="absolute top-4 right-4 w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] text-[#CBD0DA] hover:text-white border border-white/[0.1] flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
        {/* Brand & Glowing Badge Header */}
        <div className="space-y-2.5">
          <div className="flex justify-center">
            <div className="relative inline-block">
              <img
                src={sorakaBrandLogo}
                alt="soraka.tv"
                loading="eager"
                onError={(e) => {
                  const img = e.currentTarget;
                  if (!img.dataset.fallbackTried) {
                    img.dataset.fallbackTried = '1';
                    img.src = '/pwa-192x192.png';
                  }
                }}
                className="h-10 sm:h-11 w-auto object-contain mx-auto drop-shadow-[0_0_20px_rgba(168,85,247,0.7)]"
              />
              <span className="absolute -top-2 -right-3 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white shadow-[0_0_12px_rgba(217,70,239,0.7)] border border-white/20">
                VIP
              </span>
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1b122c] border border-[#a855f7]/40 text-xs font-bold text-[#e9d5ff]">
            <Lock className="w-3.5 h-3.5 text-[#d946ef]" />
            <span>{isBn ? 'সাইন ইন / সাইন আপ করে ভেতরে যান' : 'Sign In or Create Account'}</span>
          </div>

          <h2 className="text-xl sm:text-2xl font-display font-extrabold text-white tracking-tight leading-tight">
            {targetTitle ? (
              <>
                <span className="text-[#d8b4fe]">{targetTitle}</span>
                <span className="block text-sm sm:text-base font-semibold text-white/90 mt-1">
                  {isBn ? 'উপভোগ করতে আপনার অ্যাকাউন্টে প্রবেশ করুন' : 'Unlock streaming & reading now'}
                </span>
              </>
            ) : isBn ? (
              'অ্যানিমে দেখা ও মাঙ্গা পড়ার জন্য সাইন ইন করুন'
            ) : (
              'Unlock Full Anime & Manga Access'
            )}
          </h2>

          <p className="text-xs sm:text-sm text-[#CBD0DA] leading-relaxed max-w-sm mx-auto">
            {reason ||
              (isBn
                ? 'ফোনের গুগল অ্যাকাউন্ট দিয়ে এক ক্লিকে অটো-লগইন করুন অথবা ইমেইল দিয়ে অ্যাকাউন্ট খুলুন।'
                : 'Sign in with Google in one tap or use your email and password below.')}
          </p>
        </div>

        {/* Feature Badges Grid */}
        <div className="grid grid-cols-2 gap-2 text-left">
          <div className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#141022] border border-[#a855f7]/20 text-[11px] font-medium text-[#d8b4fe]">
            <Tv className="w-3.5 h-3.5 text-[#d946ef] shrink-0" />
            <span className="truncate">{isBn ? '১০৮০p এইচডি স্ট্রিম' : '1080p HD Stream'}</span>
          </div>
          <div className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#141022] border border-[#a855f7]/20 text-[11px] font-medium text-[#d8b4fe]">
            <Film className="w-3.5 h-3.5 text-[#a855f7] shrink-0" />
            <span className="truncate">{isBn ? 'মাঙ্গা ও মানহোয়া' : 'Manga & Manhwa'}</span>
          </div>
          <button
            type="button"
            onClick={() => onOpenPricing?.()}
            className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#141022] hover:bg-[#1e1535] border border-[#a855f7]/30 hover:border-[#d946ef]/60 text-[11px] font-medium text-[#d8b4fe] text-left transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#c084fc] shrink-0" />
            <span className="truncate underline decoration-[#d946ef]/50 underline-offset-2">
              {isBn ? 'ভিআইপি ও লিজেন্ড প্ল্যান' : 'VIP & Legend Plans'}
            </span>
          </button>
          <div className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#141022] border border-[#a855f7]/20 text-[11px] font-medium text-[#d8b4fe]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />
            <span className="truncate">{isBn ? 'ক্লাউড সিঙ্ক' : 'Cloud History Sync'}</span>
          </div>
        </div>

        {/* Error Alert */}
        {displayError && (
          <div
            role="alert"
            className="flex items-start gap-2 p-3 rounded-xl bg-purple-950/60 border border-[#a855f7]/50 text-xs text-[#f5d0fe] text-left animate-shake"
          >
            <AlertCircle className="w-4 h-4 text-[#d946ef] shrink-0 mt-0.5" />
            <span className="leading-snug">{displayError}</span>
          </div>
        )}

        {/* Primary Google & Device Auto-Login Actions */}
        <div className="space-y-2.5">
          {(isAndroidApk || detectedDeviceGoogleEmail) && (
            <button
              type="button"
              onClick={() => void handlePhoneAutoLogin()}
              disabled={loading}
              className="w-full min-h-[46px] px-4 py-3 rounded-xl bg-gradient-to-r from-[#d946ef] via-[#a855f7] to-[#7c3aed] hover:from-[#c026d3] hover:to-[#6d28d9] text-white font-bold text-sm flex items-center justify-center gap-2.5 shadow-[0_0_24px_rgba(168,85,247,0.5)] hover:shadow-[0_0_32px_rgba(217,70,239,0.7)] transition-all disabled:opacity-50 cursor-pointer active:scale-[0.98]"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">
                {detectedDeviceGoogleEmail
                  ? isBn
                    ? `অটো লগইন (${detectedDeviceGoogleEmail})`
                    : `Auto Sign In (${detectedDeviceGoogleEmail})`
                  : isBn
                    ? 'ফোনের গুগল ইমেইল দিয়ে অটো লগইন'
                    : "Auto Sign In with Phone's Google Account"}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleGoogleSignIn()}
            disabled={loading}
            className={`w-full min-h-[46px] px-4 py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2.5 transition-all disabled:opacity-50 cursor-pointer active:scale-[0.98] ${
              isAndroidApk || detectedDeviceGoogleEmail
                ? 'bg-[#191229] hover:bg-[#23193b] border border-[#a855f7]/50 text-white'
                : 'bg-gradient-to-r from-[#d946ef] via-[#a855f7] to-[#7c3aed] hover:from-[#c026d3] hover:to-[#6d28d9] text-white shadow-[0_0_24px_rgba(168,85,247,0.5)] hover:shadow-[0_0_32px_rgba(217,70,239,0.7)]'
            }`}
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <svg className="w-4 h-4 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#FFFFFF" />
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#FFFFFF" />
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" fill="#FFFFFF" />
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" fill="#FFFFFF" />
              </svg>
            )}
            <span>{isBn ? 'গুগল দিয়ে সরাসরি সাইন ইন করুন' : 'Continue with Google'}</span>
          </button>

          <div className="relative flex items-center justify-center pt-0.5">
            <div className="border-t border-white/10 flex-1" />
            <span className="bg-[#0e0b16] px-3 text-[11px] font-semibold text-[#9BA1AE] uppercase tracking-wider whitespace-nowrap shrink-0">
              {isBn ? 'অথবা ইমেইল ব্যবহার করুন' : 'or with email'}
            </span>
            <div className="border-t border-white/10 flex-1" />
          </div>

          {/* Mode Switch Tabs */}
          <div className="flex rounded-xl bg-[#050508] p-1 border border-white/10">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setLocalError(null);
                clearAuthError();
              }}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                mode === 'signin'
                  ? 'bg-gradient-to-r from-[#a855f7] to-[#7c3aed] text-white shadow'
                  : 'text-[#9BA1AE] hover:text-white'
              }`}
            >
              {isBn ? 'সাইন ইন (লগইন)' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setLocalError(null);
                clearAuthError();
              }}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                mode === 'signup'
                  ? 'bg-gradient-to-r from-[#d946ef] to-[#a855f7] text-white shadow'
                  : 'text-[#9BA1AE] hover:text-white'
              }`}
            >
              {isBn ? 'অ্যাকাউন্ট তৈরি (সাইন আপ)' : 'Create Account'}
            </button>
          </div>

          {/* Email / Password Form */}
          <form onSubmit={handleEmailAuth} className="space-y-2.5 pt-0.5">
            {mode === 'signup' && (
              <div>
                <input
                  type="text"
                  required
                  aria-label="Your Name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={isBn ? 'আপনার নাম (যেমন: তানভীর)' : 'Your Name'}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#050508] border border-white/10 focus:border-[#a855f7] text-xs sm:text-sm text-white placeholder-[#9BA1AE] focus:outline-none transition-colors"
                />
              </div>
            )}

            <div>
              <input
                type="email"
                required
                aria-label="Email Address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#050508] border border-white/10 focus:border-[#a855f7] text-xs sm:text-sm text-white placeholder-[#9BA1AE] focus:outline-none transition-colors"
              />
            </div>

            <div>
              <input
                type="password"
                required
                aria-label="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isBn ? 'পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)' : 'Password (min. 6 characters)'}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#050508] border border-white/10 focus:border-[#a855f7] text-xs sm:text-sm text-white placeholder-[#9BA1AE] focus:outline-none transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[42px] px-4 py-2.5 rounded-xl bg-[#1b142c] hover:bg-[#251a3d] border border-[#a855f7]/50 text-[#f0abfc] hover:text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : mode === 'signup' ? (
                <>
                  <UserPlus className="w-4 h-4 text-[#d946ef]" />
                  <span>{isBn ? 'ফ্রি অ্যাকাউন্ট খুলুন' : 'Create Free Account'}</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 text-[#a855f7]" />
                  <span>{isBn ? 'সাইন ইন করে ভেতরে যান' : 'Sign In To Proceed'}</span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* Footer Note */}
        <p className="text-[11px] text-[#9BA1AE]/80 leading-relaxed pt-1 border-t border-white/[0.06]">
          {isBn
            ? 'ডাউনলোড করা অফলাইন মাঙ্গা ইন্টারনেট ছাড়াই পড়া যায়। ফোনের গুগল ইমেইল যুক্ত করলে পরের বার অটো লগইন হবে।'
            : 'Link your phone Google account once for instant auto-login on every launch. Offline manga stays readable without internet.'}
        </p>
      </div>
    </div>
  );
}
