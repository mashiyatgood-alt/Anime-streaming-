import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Crown,
  ExternalLink,
  PauseCircle,
  Play,
  ShieldCheck,
  Sparkles,
  Tv,
  X,
} from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { usePlatform } from '../context/PlatformContext';
import { clampAdCountdownSeconds, computeAdCountdownStep } from '../utils/adGate';

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>>;
  }
}

export function UnskippableAdModal() {
  const { locale } = useI18n();
  const {
    user,
    adConfig,
    rewardedAdState,
    completeRewardedAd,
    cancelRewardedAd,
    openPricingModal,
  } = usePlatform();

  const totalSeconds = clampAdCountdownSeconds(adConfig.countdownSeconds);
  const [remaining, setRemaining] = useState<number>(totalSeconds);
  const [syncedItemKey, setSyncedItemKey] = useState<string>('');
  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : !document.hidden
  );
  const [completing, setCompleting] = useState(false);
  const impressionSentKeyRef = useRef<string>('');
  const autoCompletedRef = useRef<boolean>(false);

  const isOpen = rewardedAdState.isOpen;
  const itemKey = rewardedAdState.itemKey;
  const kind = rewardedAdState.kind || 'customization';
  const hasAdSense = Boolean(
    adConfig.adsensePublisherId &&
      adConfig.adsenseSlotId &&
      /^ca-pub-\d{8,}$/i.test(adConfig.adsensePublisherId)
  );
  const hasDirectEmbed = Boolean(!hasAdSense && adConfig.directAdUrl);

  // Reset countdown & fire impression tracking every time a fresh ad modal opens
  useEffect(() => {
    const startSec = clampAdCountdownSeconds(adConfig.countdownSeconds);
    if (!isOpen) {
      setRemaining(startSec);
      setSyncedItemKey('');
      setCompleting(false);
      autoCompletedRef.current = false;
      impressionSentKeyRef.current = '';
      return;
    }

    setRemaining(startSec);
    setSyncedItemKey(itemKey);
    setCompleting(false);
    autoCompletedRef.current = false;

    const trackingToken = `${itemKey}:${Date.now()}`;
    if (impressionSentKeyRef.current !== itemKey) {
      impressionSentKeyRef.current = itemKey;
      const userKey = user?.email ? user.email.trim().toLowerCase() : 'guest';
      void fetch('/api/ads/track-view', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'impression',
          userKey,
          itemKey,
          token: trackingToken,
        }),
      }).catch(() => {});
    }
  }, [isOpen, itemKey, adConfig.countdownSeconds, user?.email]);

  // Dynamically load & push Google AdSense slot when configured by Admin
  useEffect(() => {
    if (!isOpen || !hasAdSense) return;
    try {
      const scriptId = 'soraka-adsense-sdk';
      if (!document.getElementById(scriptId)) {
        const script = document.createElement('script');
        script.id = scriptId;
        script.async = true;
        script.crossOrigin = 'anonymous';
        script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(
          adConfig.adsensePublisherId
        )}`;
        document.head.appendChild(script);
      }
      const timer = window.setTimeout(() => {
        try {
          (window.adsbygoogle = window.adsbygoogle || []).push({});
        } catch {
          // Non-fatal if AdSense hasn't initialized yet
        }
      }, 250);
      return () => window.clearTimeout(timer);
    } catch {
      // Non-fatal
    }
  }, [isOpen, hasAdSense, adConfig.adsensePublisherId, adConfig.adsenseSlotId, itemKey]);

  // Pause countdown when user switches tabs or minimizes window
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    const handleVisibility = () => {
      setIsTabVisible(!document.hidden);
    };
    setIsTabVisible(!document.hidden);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [isOpen]);

  // Unskippable 1-second timer tick
  useEffect(() => {
    if (!isOpen || syncedItemKey !== itemKey || remaining <= 0) return;
    const interval = window.setInterval(() => {
      setRemaining((prev) => computeAdCountdownStep(prev, !document.hidden));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isOpen, syncedItemKey, itemKey, remaining]);

  // Automatically unlock and resume episode/chapter once full unskippable ad finishes
  useEffect(() => {
    if (!isOpen || syncedItemKey !== itemKey || remaining > 0 || autoCompletedRef.current) return;
    autoCompletedRef.current = true;
    setCompleting(true);
    const t = window.setTimeout(() => {
      void completeRewardedAd();
    }, 450);
    return () => window.clearTimeout(t);
  }, [isOpen, syncedItemKey, itemKey, remaining, completeRewardedAd]);

  if (!isOpen) return null;

  const progressPct = Math.min(
    100,
    Math.max(0, Math.round(((totalSeconds - remaining) / Math.max(1, totalSeconds)) * 100))
  );

  const label = locale === 'bn' && rewardedAdState.itemLabelBn
    ? rewardedAdState.itemLabelBn
    : rewardedAdState.itemLabel;

  const headingCopy =
    kind === 'episode'
      ? locale === 'bn'
        ? 'এপিসোড শুরু করার আগে সম্পূর্ণ অ্যাড দেখুন'
        : 'Watch Full Ad to Start Episode'
      : kind === 'chapter'
        ? locale === 'bn'
          ? 'চ্যাপ্টার পড়ার আগে সম্পূর্ণ অ্যাড দেখুন'
          : 'Watch Full Ad to Unlock Chapter'
        : locale === 'bn'
          ? 'থিম আনলক করতে সম্পূর্ণ অ্যাড দেখুন'
          : 'Watch Full Ad to Unlock Style';

  const continueLabel =
    kind === 'episode'
      ? locale === 'bn'
        ? 'এপিসোড চালু হচ্ছে...'
        : 'Starting Episode...'
      : kind === 'chapter'
        ? locale === 'bn'
          ? 'চ্যাপ্টার চালু হচ্ছে...'
          : 'Opening Chapter...'
        : locale === 'bn'
          ? 'আনলক হচ্ছে...'
          : 'Unlocking...';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={headingCopy}
      data-testid="unskippable-ad-modal"
      data-ad-remaining={remaining}
      className="fixed inset-0 z-[99998] bg-[#040308]/96 flex items-center justify-center p-3 sm:p-6 animate-fade-in"
    >
      <div className="w-full max-w-2xl rounded-3xl bg-[#0e0b16] border border-[#a855f7]/45 shadow-[0_30px_110px_rgba(0,0,0,0.95)] overflow-hidden flex flex-col">
        {/* Top Bar: Unskippable Status + Countdown */}
        <div className="px-4 sm:px-6 py-3.5 bg-[#151024] border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[11px] font-black uppercase tracking-wider shrink-0">
              <Tv className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{locale === 'bn' ? 'অ্যাড · স্কিপ করা যাবে না' : 'Ad · Unskippable'}</span>
            </span>
            <p className="text-xs sm:text-sm font-bold text-white truncate">{label}</p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {remaining > 0 ? (
              <div
                aria-live="polite"
                className="px-3 py-1.5 rounded-xl bg-[#a855f7]/20 border border-[#a855f7]/45 text-xs font-mono-nums font-black text-[#f0abfc]"
              >
                {locale === 'bn' ? `${remaining} সেকেন্ড বাকি` : `${remaining}s remaining`}
              </div>
            ) : (
              <div className="px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/45 text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{continueLabel}</span>
              </div>
            )}

            <button
              type="button"
              onClick={cancelRewardedAd}
              aria-label={locale === 'bn' ? 'অ্যাড বন্ধ করে ফিরে যান' : 'Exit without watching'}
              title={locale === 'bn' ? 'অ্যাড বন্ধ করলে এপিসোড চালু হবে না' : 'Closing cancels playback'}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/15 text-[#9BA1AE] hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Unskippable Progress Bar */}
        <div className="w-full h-1.5 bg-white/10 overflow-hidden">
          <div
            style={{ width: `${progressPct}%` }}
            className="h-full bg-gradient-to-r from-[#a855f7] via-[#d946ef] to-amber-400 transition-all duration-700 ease-linear"
          />
        </div>

        {/* Tab-hidden pause warning */}
        {!isTabVisible && remaining > 0 && (
          <div className="px-5 py-2.5 bg-amber-500/15 border-b border-amber-400/35 text-amber-200 text-xs font-semibold flex items-center justify-center gap-2">
            <PauseCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              {locale === 'bn'
                ? 'ট্যাব পরিবর্তন করায় অ্যাড পজ হয়েছে — অ্যাড শেষ করতে এই পেজে থাকুন।'
                : 'Ad paused — stay on this tab to finish the countdown.'}
            </span>
          </div>
        )}

        {/* Main Ad Creative / Google AdSense / Sponsor Surface */}
        <div className="p-5 sm:p-7 space-y-5">
          <div className="text-center space-y-1">
            <h2 className="font-display text-base sm:text-lg font-extrabold text-white">
              {headingCopy}
            </h2>
            <p className="text-xs text-[#9BA1AE]">
              {locale === 'bn'
                ? 'ফ্রি স্টার্টার ইউজারদের জন্য প্রতিটি এপিসোড/চ্যাপ্টারের আগে ১টি সম্পূর্ণ অ্যাড বাধ্যতামূলক।'
                : 'Free Starter plan includes full streaming supported by 1 complete unskippable ad per episode or chapter.'}
            </p>
          </div>

          <div className="rounded-2xl bg-[#07050d] border border-[#a855f7]/30 min-h-[220px] sm:min-h-[260px] overflow-hidden flex items-center justify-center relative">
            {hasAdSense ? (
              <div className="w-full min-h-[240px] flex items-center justify-center p-3">
                <ins
                  key={`${adConfig.adsenseSlotId}-${itemKey}`}
                  className="adsbygoogle block w-full min-h-[220px]"
                  data-ad-client={adConfig.adsensePublisherId}
                  data-ad-slot={adConfig.adsenseSlotId}
                  data-ad-format="auto"
                  data-full-width-responsive="true"
                />
              </div>
            ) : hasDirectEmbed ? (
              <iframe
                src={adConfig.directAdUrl}
                title={adConfig.sponsorTitle || 'Sponsored Partner Ad'}
                sandbox="allow-scripts allow-same-origin allow-popups"
                className="w-full h-[250px] sm:h-[280px] border-0 bg-black"
              />
            ) : (
              <div className="w-full p-6 sm:p-8 text-center space-y-4 bg-[radial-gradient(circle_at_top,rgba(168,85,247,0.22),transparent_65%)]">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-[#d946ef] to-[#7c3aed] flex items-center justify-center text-white shadow-[0_0_28px_rgba(217,70,239,0.5)]">
                  <Sparkles className="w-7 h-7" aria-hidden="true" />
                </div>
                <div className="space-y-2 max-w-md mx-auto">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/10 text-[10px] font-bold uppercase tracking-widest text-[#e9d5ff]">
                    <ShieldCheck className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                    <span>{locale === 'bn' ? 'সোরাকা পার্টনার স্পন্সর' : 'Official Soraka Sponsor'}</span>
                  </span>
                  <h3 className="font-display text-lg sm:text-xl font-black text-white">
                    {adConfig.sponsorTitle || 'soraka.tv Creator Studio & Partner Network'}
                  </h3>
                  <p className="text-xs sm:text-sm text-[#CBD0DA] leading-relaxed">
                    {adConfig.sponsorDescription ||
                      'Thank you for supporting free anime & manga streaming on soraka.tv. Your episode will start automatically when the timer reaches 0.'}
                  </p>
                </div>
                {adConfig.sponsorCtaUrl && (
                  <a
                    href={adConfig.sponsorCtaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white transition-colors"
                  >
                    <span>{adConfig.sponsorCtaText || 'Learn More'}</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Action / VIP Conversion Footer */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
            {remaining > 0 ? (
              <div className="flex items-center gap-2 text-xs text-[#CBD0DA]">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
                <span>
                  {locale === 'bn'
                    ? `সম্পূর্ণ অ্যাড শেষ হতে ${remaining} সেকেন্ড অপেক্ষা করুন (স্কিপ করা যাবে না)`
                    : `Please wait ${remaining}s — your content starts automatically (cannot skip)`}
                </span>
              </div>
            ) : (
              <button
                type="button"
                disabled={completing}
                onClick={() => void completeRewardedAd()}
                className="soraka-btn-primary px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 min-h-[44px]"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>{continueLabel}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                cancelRewardedAd();
                openPricingModal(
                  locale === 'bn'
                    ? 'Soraka VIP বা Otaku Legend নিলে কোনো অ্যাড ছাড়াই সব এপিসোড ও চ্যাপ্টার সরাসরি দেখতে পারবেন।'
                    : 'Upgrade to Soraka VIP or Otaku Legend for 100% Ad-Free instant streaming across all episodes & chapters.',
                  'vip'
                );
              }}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500/20 to-[#d946ef]/20 hover:from-amber-500/30 hover:to-[#d946ef]/30 border border-amber-400/40 text-xs font-bold text-amber-200 flex items-center justify-center gap-1.5 min-h-[44px] transition-all shrink-0"
            >
              <Crown className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
              <span>
                {locale === 'bn'
                  ? 'VIP নিন — ১০০% অ্যাড-ফ্রি দেখুন'
                  : 'Go VIP — Watch 100% Ad-Free'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
