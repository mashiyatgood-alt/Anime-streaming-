import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  Download,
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
  fileCount: number;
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
          ? 'APK ডাউনলোড'
          : 'Download APK');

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
              className="w-[calc(100vw-2rem)] max-w-lg rounded-3xl bg-[#0e0b16] border border-[#a855f7]/45 p-5 sm:p-6 shadow-[0_24px_80px_rgba(0,0,0,0.92)] space-y-5 my-auto"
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
                        ? 'soraka.tv Android APK ও মোবাইল অ্যাপ'
                        : 'soraka.tv Android APK & Mobile App'}
                    </h3>
                    <p className="text-xs text-[#c084fc]">
                      {locale === 'bn'
                        ? 'ফোনে সরাসরি .apk ডাউনলোড ও ইনস্টল করুন · অটো লাইভ সিঙ্ক'
                        : 'Direct installable .apk for Android · Live web-to-app OTA sync'}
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

              {/* Option 1: Direct Installable soraka.tv.apk Download */}
              <div className="rounded-2xl bg-[#141022] border border-[#d946ef]/45 p-4 space-y-3 shadow-[0_0_28px_rgba(217,70,239,0.14)]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#f0abfc] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#d946ef]" />
                    <span>
                      {locale === 'bn'
                        ? 'সরাসরি Android অ্যাপ ফাইল (.apk)'
                        : 'Direct Android Installer (.apk)'}
                    </span>
                  </span>
                  <span className="text-[11px] font-mono-nums text-[#c084fc] shrink-0">
                    {apkMeta?.config?.versionName ? `v${apkMeta.config.versionName}` : 'v1.0.0'}
                    {apkSizeMbLabel ? ` · ${apkSizeMbLabel}` : ''}
                  </span>
                </div>

                <p className="text-xs text-[#CBD0DA] leading-relaxed">
                  {locale === 'bn'
                    ? 'এক ক্লিকেই আপনার ফোনে soraka.tv.apk ডাউনলোড করে ইনস্টল করুন। অফলাইন সেভ শুধুমাত্র আপনার ফোনের স্টোরেজেই থাকবে এবং ওয়েবসাইটের সব আপডেট অ্যাপেও চলবে।'
                    : 'Download and install soraka.tv.apk directly on your Android phone. All site updates sync automatically inside the app, and offline saves stay strictly on your device.'}
                </p>

                <button
                  type="button"
                  disabled={downloadingApk || apkMeta?.apkReady === false}
                  onClick={() => void handleDownloadApkBinary()}
                  className="soraka-btn-primary w-full py-3 px-4 rounded-xl text-xs sm:text-sm font-bold text-white flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {downloadingApk
                      ? locale === 'bn'
                        ? 'APK ডাউনলোড হচ্ছে...'
                        : 'Starting APK Download...'
                      : locale === 'bn'
                        ? `soraka.tv.apk ডাউনলোড করুন${apkSizeMbLabel ? ` (${apkSizeMbLabel})` : ''}`
                        : `Download soraka.tv.apk${apkSizeMbLabel ? ` (${apkSizeMbLabel})` : ''}`}
                  </span>
                </button>
              </div>

              {/* Option 2: Instant Browser WebAPK / iOS Add to Home Screen */}
              <div className="rounded-2xl bg-[#120d20] border border-[#a855f7]/30 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#c084fc]">
                    {locale === 'bn'
                      ? 'ইনস্ট্যান্ট ব্রাউজার অ্যাপ (PWA)'
                      : 'Instant Standalone App (PWA)'}
                  </span>
                  {isInstalled && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#c084fc]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Installed
                    </span>
                  )}
                </div>

                {isInstallable && !isInstalled ? (
                  <button
                    type="button"
                    onClick={() => void install()}
                    className="w-full py-2.5 rounded-xl bg-[#1b142c] hover:bg-[#271d3f] border border-[#a855f7]/45 text-xs sm:text-sm font-bold text-white flex items-center justify-center gap-2 min-h-[40px]"
                  >
                    <Download className="w-4 h-4 text-[#d946ef]" />
                    <span>
                      {locale === 'bn'
                        ? 'ব্রাউজার থেকে ইনস্টল করুন'
                        : 'Install via Browser'}
                    </span>
                  </button>
                ) : isIOS ? (
                  <p className="text-xs text-[#CBD0DA] leading-relaxed">
                    {locale === 'bn'
                      ? 'Safari-তে Share আইকনে ট্যাপ করে "Add to Home Screen" সিলেক্ট করুন।'
                      : 'Tap Share in Safari and choose "Add to Home Screen" for standalone theater mode.'}
                  </p>
                ) : (
                  <p className="text-xs text-[#CBD0DA] leading-relaxed">
                    {isInstalled
                      ? locale === 'bn'
                        ? 'soraka.tv ইতিমধ্যেই ইনস্টল করা আছে।'
                        : 'soraka.tv is running as an installed app synced live with the latest platform.'
                      : locale === 'bn'
                        ? 'Chrome মেনু (⋮) থেকে "Install App" চাপলে সরাসরি ওয়েব-অ্যাপ ইনস্টল হবে।'
                        : 'Open Chrome menu (⋮) → "Install App" for an instant desktop or mobile web app.'}
                  </p>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
