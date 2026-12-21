import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  Download,
  FileArchive,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface ApkMetaInfo {
  available: boolean;
  apkReady?: boolean;
  apkSizeBytes?: number;
  apkDownloadUrl?: string;
  externalApkConfigured?: boolean;
  projectZipUrl?: string;
  webappBundledAtMs?: number;
  prebuiltApkAtMs?: number;
  config?: {
    appName?: string;
    applicationId?: string;
    versionName?: string;
    liveSyncUrl?: string;
  };
}

export function PWAInstallButton({
  compact = false,
  labelOverride,
}: {
  compact?: boolean;
  labelOverride?: string;
}) {
  const { locale } = useI18n();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showHub, setShowHub] = useState(false);
  const [apkMeta, setApkMeta] = useState<ApkMetaInfo | null>(null);
  const [downloadingApk, setDownloadingApk] = useState(false);
  const [downloadingProjectZip, setDownloadingProjectZip] = useState(false);

  useEffect(() => {
    if (!showHub || apkMeta) return;
    let active = true;
    fetch('/api/apk-meta')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.available) {
          setApkMeta(data as ApkMetaInfo);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [showHub, apkMeta]);

  useEffect(() => {
    if (!showHub) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowHub(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showHub]);

  const handleDownloadApkBinary = async () => {
    if (downloadingApk) return;
    setDownloadingApk(true);
    try {
      const link = document.createElement('a');
      link.href = apkMeta?.apkDownloadUrl || '/api/download-apk';
      link.download = 'soraka.tv.apk';
      document.body.appendChild(link);
      link.click();
      link.remove();
    } finally {
      window.setTimeout(() => setDownloadingApk(false), 1200);
    }
  };

  const handleDownloadApkProjectZip = async () => {
    if (downloadingProjectZip) return;
    setDownloadingProjectZip(true);
    try {
      const link = document.createElement('a');
      link.href = apkMeta?.projectZipUrl || '/api/download-apk-project';
      link.download = 'soraka.tv-APK-project.zip';
      document.body.appendChild(link);
      link.click();
      link.remove();
    } finally {
      window.setTimeout(() => setDownloadingProjectZip(false), 1200);
    }
  };

  const apkSizeMbLabel =
    apkMeta?.apkSizeBytes && apkMeta.apkSizeBytes > 0
      ? `${(apkMeta.apkSizeBytes / (1024 * 1024)).toFixed(1)} MB`
      : '';

  const buttonText =
    labelOverride ||
    (isInstallable
      ? locale === 'bn'
        ? 'অ্যাপ ইনস্টল'
        : 'Install App'
      : isIOS
        ? 'Install iOS'
        : locale === 'bn'
          ? 'APK ও অ্যাপ'
          : 'App & APK');

  return (
    <>
      <button
        type="button"
        onClick={() => setShowHub(true)}
        aria-label="Open soraka.tv APK and App Hub"
        title={buttonText}
        className={`flex items-center justify-center gap-1.5 rounded-xl border font-semibold transition-all whitespace-nowrap ${
          isInstallable && !isInstalled
            ? 'bg-[#a855f7]/25 hover:bg-[#a855f7]/40 border-[#d946ef]/55 text-[#f0abfc] shadow-[0_0_16px_rgba(168,85,247,0.28)]'
            : 'bg-[#120e1e] hover:bg-[#1a142c] border-[#a855f7]/35 text-[#d8b4fe]'
        } ${
          compact
            ? 'p-2 2xl:px-2.5 2xl:py-1.5 text-xs min-w-[36px] min-h-[36px]'
            : 'px-4 py-2.5 text-xs sm:text-sm min-h-[42px]'
        }`}
      >
        <Smartphone className="w-3.5 h-3.5 shrink-0 text-[#d946ef]" aria-hidden="true" />
        <span className={compact ? 'hidden 2xl:inline' : ''}>{buttonText}</span>
      </button>

      {showHub &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="soraka.tv App and Live-Synced Android APK Hub"
            className="fixed inset-0 z-[999990] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 overflow-y-auto animate-fade-in"
            onClick={() => setShowHub(false)}
          >
            <div
              className="w-[calc(100vw-2rem)] max-w-lg rounded-3xl bg-[#0e0b16] border border-[#a855f7]/45 p-5 sm:p-6 shadow-[0_24px_80px_rgba(0,0,0,0.92)] space-y-4 my-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#d946ef] to-[#7c3aed] flex items-center justify-center text-white shadow-[0_0_24px_rgba(168,85,247,0.5)] shrink-0">
                    <Smartphone className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="font-display text-lg font-extrabold text-white">
                      {locale === 'bn'
                        ? 'soraka.tv মোবাইল অ্যাপ ও Android APK'
                        : 'soraka.tv Mobile App & Android APK'}
                    </h3>
                    <p className="text-xs text-[#c084fc]">
                      {locale === 'bn'
                        ? 'লাইভ ওয়েব-টু-অ্যাপ OTA সিঙ্ক · সরাসরি .apk ও PWA'
                        : 'Live web-to-app OTA sync · Direct .apk & Instant PWA'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowHub(false)}
                  aria-label="Close App and APK Hub"
                  className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-[#9BA1AE] hover:text-white min-w-[36px] min-h-[36px] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Option 1: Instant Live Standalone App (PWA) - Always Latest */}
              <div className="rounded-2xl bg-[#141022] border border-[#d946ef]/45 p-4 space-y-2.5 shadow-[0_0_28px_rgba(217,70,239,0.14)]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#f0abfc] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#d946ef]" />
                    <span>
                      {locale === 'bn'
                        ? 'ইনস্ট্যান্ট লাইভ অ্যাপ (১০০% আপডেটেড)'
                        : 'Instant Live App (PWA · Always Latest)'}
                    </span>
                  </span>
                  {isInstalled && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Installed
                    </span>
                  )}
                </div>

                <p className="text-xs text-[#CBD0DA] leading-relaxed">
                  {locale === 'bn'
                    ? 'ফোনের হোমস্ক্রিনে ইনস্টল করলে প্রতি মুহূর্তে ওয়েবসাইটের সব নতুন আপডেট (বাফারিং ফিক্স, লেআউট, পুশ অ্যালার্ট, সার্চ) সাথে সাথেই চালু থাকবে।'
                    : 'Install directly to your home screen for the exact latest live build with instant updates, push alerts, and zero manual reinstalls.'}
                </p>

                {isInstallable && !isInstalled ? (
                  <button
                    type="button"
                    onClick={() => void install()}
                    className="soraka-btn-primary w-full py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold text-white flex items-center justify-center gap-2 min-h-[42px]"
                  >
                    <Download className="w-4 h-4" />
                    <span>
                      {locale === 'bn'
                        ? 'এখনই ফোনে ইনস্টল করুন (PWA)'
                        : 'Install Live App Now (PWA)'}
                    </span>
                  </button>
                ) : isIOS ? (
                  <p className="text-xs text-[#e9d5ff] bg-white/[0.04] rounded-xl px-3 py-2">
                    {locale === 'bn'
                      ? 'Safari-তে Share আইকনে ট্যাপ করে "Add to Home Screen" সিলেক্ট করুন।'
                      : 'Tap Share in Safari and choose "Add to Home Screen" for standalone theater mode.'}
                  </p>
                ) : (
                  <p className="text-xs text-[#e9d5ff] bg-white/[0.04] rounded-xl px-3 py-2">
                    {isInstalled
                      ? locale === 'bn'
                        ? 'soraka.tv ইতিমধ্যেই লাইভ অ্যাপ হিসেবে ইনস্টল করা আছে।'
                        : 'soraka.tv is running as an installed app synced live with the latest platform.'
                      : locale === 'bn'
                        ? 'Chrome মেনু (⋮) → "Install App" / "Add to Home screen" চাপলে লাইভ অ্যাপ ইনস্টল হবে।'
                        : 'Open Chrome menu (⋮) → "Install App" / "Add to Home screen" for the instant live app.'}
                  </p>
                )}
              </div>

              {/* Option 2: Direct Installable soraka.tv.apk + Updated v2.4.0 Project Bundle */}
              <div className="rounded-2xl bg-[#120d20] border border-[#a855f7]/30 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#c084fc]">
                    {locale === 'bn'
                      ? 'সরাসরি Android ইনস্টলার (.apk)'
                      : 'Direct Android Installer (.apk)'}
                  </span>
                  <span className="text-[11px] font-mono-nums text-[#c084fc] shrink-0">
                    {apkMeta?.config?.versionName ? `Project v${apkMeta.config.versionName}` : 'v2.4.0'}
                    {apkSizeMbLabel ? ` · ${apkSizeMbLabel}` : ''}
                  </span>
                </div>

                {!apkMeta?.externalApkConfigured && (
                  <p className="text-[11px] text-amber-200/90 bg-amber-500/10 border border-amber-400/25 rounded-xl px-3 py-2 leading-relaxed">
                    {locale === 'bn'
                      ? 'সার্ভারের ভেতরে Android SDK না থাকায় নিচের ডিরেক্ট .apk ফাইলটি পূর্বের প্রি-বিল্ট ভার্সন; নতুন লাইভ OTA সিঙ্কসহ সর্বশেষ v2.4.0 APK পেতে আপডেটেড প্রজেক্ট .zip নামিয়ে Android Studio বা GitHub Action থেকে বিল্ড করতে পারেন।'
                      : 'Because this cloud runtime has no Android SDK, the bundled .apk is the earlier prebuilt binary. To compile the new v2.4.0 APK with Live OTA Web Sync, download the updated project zip below.'}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    data-testid="direct-download-apk-btn"
                    disabled={downloadingApk || apkMeta?.apkReady === false}
                    onClick={() => void handleDownloadApkBinary()}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-[#1d1533] hover:bg-[#291e47] border border-[#a855f7]/45 text-xs font-bold text-white flex items-center justify-center gap-2 min-h-[42px] disabled:opacity-50 transition-colors"
                  >
                    <Download className="w-4 h-4 text-[#d946ef] shrink-0" />
                    <span className="truncate">
                      {downloadingApk
                        ? locale === 'bn'
                          ? 'ডাউনলোড হচ্ছে...'
                          : 'Downloading...'
                        : locale === 'bn'
                          ? `soraka.tv.apk${apkSizeMbLabel ? ` (${apkSizeMbLabel})` : ''}`
                          : `Download .apk${apkSizeMbLabel ? ` (${apkSizeMbLabel})` : ''}`}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="download-apk-project-zip-btn"
                    disabled={downloadingProjectZip}
                    onClick={() => void handleDownloadApkProjectZip()}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-bold text-[#e9d5ff] flex items-center justify-center gap-2 min-h-[42px] disabled:opacity-50 transition-colors"
                  >
                    <FileArchive className="w-4 h-4 text-[#c084fc] shrink-0" />
                    <span className="truncate">
                      {downloadingProjectZip
                        ? locale === 'bn'
                          ? 'প্যাকেজ হচ্ছে...'
                          : 'Packaging...'
                        : locale === 'bn'
                          ? 'আপডেটেড প্রজেক্ট (.zip)'
                          : 'Latest APK Source (.zip)'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
