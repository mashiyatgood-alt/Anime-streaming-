import React, { useEffect, useState } from 'react';
import {
  Airplay,
  BookOpen,
  Cast,
  Check,
  Copy,
  Loader2,
  MonitorSmartphone,
  Pause,
  Play,
  Share2,
  Smartphone,
  Tv,
  Wifi,
  X,
} from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { usePlatform } from '../context/PlatformContext';
import {
  buildCastShareUrl,
  formatCastCodeDisplay,
  normalizeCastCode,
  type CastSessionState,
  type TvReceiverDevice,
} from '../utils/castSession';
import { isReadableMediaType } from '../utils/progress';
import { MediaPoster } from './MediaPoster';
import { QrCodeSvg } from './QrCodeSvg';

export function CastModal() {
  const { locale } = useI18n();
  const isBn = locale === 'bn';
  const {
    user,
    castModalState,
    closeCastModal,
    activeCastCode,
    setActiveCastCode,
    enterCastReceiver,
    enterTvWaitMode,
  } = usePlatform();

  const target = castModalState.target;
  const [tab, setTab] = useState<'send' | 'receive'>(target ? 'send' : 'receive');
  const [session, setSession] = useState<CastSessionState | null>(null);
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [nativeCastStatus, setNativeCastStatus] = useState<string | null>(null);
  const [onlineTvs, setOnlineTvs] = useState<TvReceiverDevice[]>([]);
  const [tvPushCodeInput, setTvPushCodeInput] = useState('');
  const [pushingTvCode, setPushingTvCode] = useState<string | null>(null);
  const [pushSuccessMsg, setPushSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!castModalState.isOpen) return;
    setTab(target ? 'send' : 'receive');
    setNativeCastStatus(null);
    setJoinError(null);
  }, [castModalState.isOpen, target]);

  // Create or sync live Cast room whenever modal opens with a target
  useEffect(() => {
    if (!castModalState.isOpen || !target) return;
    let active = true;
    setCreating(true);

    fetch('/api/cast/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: activeCastCode || undefined,
        mediaId: target.mediaId,
        title: target.title,
        mediaType: target.mediaType,
        coverUrl: target.coverUrl,
        bannerUrl: target.bannerUrl,
        episodeNumber: target.episodeNumber,
        episodeTitle: target.episodeTitle,
        chapterNumber: target.chapterNumber,
        chapterTitle: target.chapterTitle,
        pageNumber: target.pageNumber,
        pageUrls: target.pageUrls,
        streamUrl: target.streamUrl,
        streamKind: target.streamKind,
        youtubeVideoId: target.youtubeVideoId,
        isPlaying: target.isPlaying ?? true,
        controllerName: user?.displayName || 'Soraka Viewer',
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.session) return;
        setSession(data.session);
        setActiveCastCode(data.session.code);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setCreating(false);
      });

    return () => {
      active = false;
    };
  }, [castModalState.isOpen, target, activeCastCode, setActiveCastCode, user?.displayName]);

  // Discover online waiting Smart TVs via /api/cast/tv-devices while modal is open
  useEffect(() => {
    if (!castModalState.isOpen) return;
    let active = true;
    const pollTvs = async () => {
      try {
        const res = await fetch('/api/cast/tv-devices');
        if (res.ok) {
          const data = await res.json();
          if (active && Array.isArray(data?.devices)) {
            setOnlineTvs(data.devices);
          }
        }
      } catch {
        // Ignore network errors
      }
    };
    void pollTvs();
    const timer = window.setInterval(() => void pollTvs(), 3000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [castModalState.isOpen]);

  if (!castModalState.isOpen) return null;

  const shareUrl = session
    ? buildCastShareUrl(window.location.origin, window.location.pathname, session.code)
    : '';

  const handleCopyShareLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      // Clipboard may fail in sandboxed iframe — copy fallback visually acknowledged
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleNativeShare = async () => {
    if (!shareUrl || !session) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Soraka.Tv Cast — ${session.title}`,
          text: isBn
            ? `Smart TV বা মোবাইলে "${session.title}" দেখতে এই কাস্ট কোড (${session.code}) বা লিংক ওপেন করুন:`
            : `Watch or read "${session.title}" on TV / Mobile with Cast Code ${session.code}:`,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopyShareLink();
  };

  const handleNativeWirelessCast = async () => {
    setNativeCastStatus(null);
    if (!shareUrl) return;
    const win = window as unknown as {
      PresentationRequest?: new (urls: string[]) => { start: () => Promise<unknown> };
    };
    if (typeof win.PresentationRequest === 'function') {
      try {
        const req = new win.PresentationRequest([shareUrl]);
        await req.start();
        setNativeCastStatus(
          isBn
            ? 'ওয়্যারলেস টিভি ডিসপ্লেতে কাস্ট সংযুক্ত হয়েছে!'
            : 'Connected to nearby Wireless / Smart TV display!'
        );
        return;
      } catch {
        setNativeCastStatus(
          isBn
            ? 'ব্রাউজার কাস্ট বাতিল হয়েছে — নিচের ৬-অক্ষরের টিভি কোড বা শেয়ার লিংক ব্যবহার করুন।'
            : 'Browser device picker closed or restricted in preview — use the 6-digit TV Code or Share Link below!'
        );
        return;
      }
    }
    setNativeCastStatus(
      isBn
        ? 'আপনার স্মার্ট টিভি বা অন্য মোবাইলের ব্রাউজারে নিচের লিংক বা কোড দিয়ে সরাসরি কাস্ট দেখুন।'
        : 'Open the Share Link or enter the 6-digit TV Code on any Smart TV or mobile browser for live sync!'
    );
  };

  const handleRemotePatch = async (patch: Partial<CastSessionState>) => {
    if (!session) return;
    try {
      const res = await fetch(`/api/cast/session/${encodeURIComponent(session.code)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.session) setSession(data.session);
      }
    } catch {
      // Ignore network jitter
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeCastCode(joinCodeInput);
    if (clean.length < 4) {
      setJoinError(isBn ? 'সঠিক কাস্ট কোড দিন (যেমন: SRK742)।' : 'Enter a valid Cast Pairing Code.');
      return;
    }
    setJoinError(null);
    try {
      const res = await fetch(`/api/cast/session/${encodeURIComponent(clean)}`);
      if (!res.ok) {
        setJoinError(
          isBn
            ? 'এই কোডে কোনো সক্রিয় কাস্ট সেশন পাওয়া যায়নি।'
            : 'No active cast session found for that code.'
        );
        return;
      }
      enterCastReceiver(clean);
    } catch {
      setJoinError('Network error while connecting to Cast Room.');
    }
  };

  const handlePushToTv = async (rawTvCode: string) => {
    if (!target) return;
    const cleanTv = normalizeCastCode(rawTvCode);
    if (cleanTv.length < 4) {
      setPushSuccessMsg(
        isBn ? 'টিভিতে দেখানো ৬-অক্ষরের কোড দিন।' : 'Enter a valid TV Pairing Code.'
      );
      return;
    }
    setPushingTvCode(cleanTv);
    setPushSuccessMsg(null);
    try {
      const res = await fetch('/api/cast/tv-devices/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tvCode: cleanTv,
          sessionPayload: {
            mediaId: target.mediaId,
            title: target.title,
            mediaType: target.mediaType,
            coverUrl: target.coverUrl,
            bannerUrl: target.bannerUrl,
            episodeNumber: target.episodeNumber,
            episodeTitle: target.episodeTitle,
            chapterNumber: target.chapterNumber,
            chapterTitle: target.chapterTitle,
            pageNumber: target.pageNumber,
            pageUrls: target.pageUrls,
            streamUrl: target.streamUrl,
            streamKind: target.streamKind,
            youtubeVideoId: target.youtubeVideoId,
            isPlaying: target.isPlaying ?? true,
            controllerName: user?.displayName || 'Soraka Viewer',
          },
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.session) {
          setSession(data.session);
          setActiveCastCode(data.session.code);
        }
        setTvPushCodeInput('');
        setPushSuccessMsg(
          isBn
            ? `সফল! টিভি কোড ${formatCastCodeDisplay(cleanTv)}-তে পাঠানো হয়েছে।`
            : `Sent live to Smart TV (${formatCastCodeDisplay(cleanTv)})!`
        );
      } else {
        setPushSuccessMsg(isBn ? 'টিভিতে কাস্ট পাঠানো যায়নি।' : 'Could not reach TV pairing code.');
      }
    } catch {
      setPushSuccessMsg('Network error pushing stream to TV.');
    } finally {
      setPushingTvCode(null);
    }
  };

  const isManga = target ? isReadableMediaType(target.mediaType) : false;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cross-Device and Smart TV Cast"
      className="fixed inset-0 z-[999998] bg-[#050508]/90 backdrop-blur-xl flex items-start sm:items-center justify-center p-3 sm:p-5 overflow-y-auto animate-fade-in"
      onClick={closeCastModal}
    >
      <div
        className="relative w-full max-w-lg my-auto rounded-3xl bg-[#0e0b16] border border-[#a855f7]/45 p-5 sm:p-7 shadow-[0_25px_90px_rgba(0,0,0,0.95)] space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#d946ef] to-[#7c3aed] flex items-center justify-center text-white shadow-[0_0_18px_rgba(168,85,247,0.5)]">
              <Cast className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-display font-extrabold text-white">
                {isBn ? 'টিভি ও ডিভাইস কাস্ট সিস্টেম' : 'Soraka Cast · TV & Mobile Sync'}
              </h2>
              <p className="text-xs text-[#9BA1AE]">
                {isBn
                  ? 'অ্যানিমে ও মাঙ্গা যেকোনো টিভি বা মোবাইলে কাস্ট করুন'
                  : 'Cast Anime & Manga live to any Smart TV or phone'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeCastModal}
            aria-label="Close cast dialog"
            className="p-2 rounded-xl bg-white/5 hover:bg-white/15 text-[#9BA1AE] hover:text-white min-w-[40px] min-h-[40px] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switch */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#050508] border border-white/[0.08]">
          {target && (
            <button
              type="button"
              onClick={() => setTab('send')}
              className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                tab === 'send'
                  ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white shadow'
                  : 'text-[#9BA1AE] hover:text-white'
              }`}
            >
              <Tv className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isBn ? 'টিভি / ডিভাইসে পাঠান' : 'Cast to TV / Device'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('receive')}
            className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
              !target ? 'col-span-2' : ''
            } ${
              tab === 'receive'
                ? 'bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white shadow'
                : 'text-[#9BA1AE] hover:text-white'
            }`}
          >
            <MonitorSmartphone className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isBn ? 'টিভি কোড দিয়ে দেখুন' : 'Join TV Cast Code'}</span>
          </button>
        </div>

        {tab === 'send' && target ? (
          <div className="space-y-4">
            {/* Target Preview Card */}
            <div className="flex items-center gap-3.5 p-3 rounded-2xl bg-[#141022] border border-[#a855f7]/25">
              <div className="w-12 h-16 rounded-xl overflow-hidden shrink-0 border border-white/10">
                <MediaPoster
                  src={target.coverUrl}
                  alt={target.title}
                  title={target.title}
                  mediaType={target.mediaType}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0 flex-1">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#a855f7]/20 text-[#e9d5ff] text-[10px] font-bold uppercase tracking-wider">
                  {isManga ? (
                    <>
                      <BookOpen className="w-3 h-3" />
                      <span>Manga Cast</span>
                    </>
                  ) : (
                    <>
                      <Tv className="w-3 h-3" />
                      <span>Anime Cast</span>
                    </>
                  )}
                </span>
                <p className="text-sm font-bold text-white truncate mt-1">{target.title}</p>
                <p className="text-xs text-[#c084fc] truncate">
                  {isManga
                    ? `Chapter ${target.chapterNumber || 1} · Page ${target.pageNumber || 1}`
                    : `Episode ${target.episodeNumber || 1}${target.episodeTitle ? ` — ${target.episodeTitle}` : ''}`}
                </p>
              </div>
            </div>

            {creating ? (
              <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-[#CBD0DA]">
                <Loader2 className="w-6 h-6 animate-spin text-[#d946ef]" />
                <span>{isBn ? 'লাইভ কাস্ট রুম তৈরি হচ্ছে...' : 'Creating Live Smart TV Cast Room...'}</span>
              </div>
            ) : session ? (
              <>
                {/* 6-Digit Smart TV Pairing Code + Scannable QR */}
                <div className="p-4 rounded-2xl bg-[#08060e] border border-[#a855f7]/35 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="text-center sm:text-left space-y-1.5 flex-1">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                      <Wifi className="w-3.5 h-3.5 animate-pulse" />
                      <span>{isBn ? 'টিভি পেয়ারিং কোড রেডি' : 'Live Cast Room Ready'}</span>
                    </div>
                    <p className="text-3xl font-mono-nums font-black tracking-[0.2em] text-white select-all">
                      {formatCastCodeDisplay(session.code)}
                    </p>
                    <p className="text-[11px] text-[#9BA1AE] leading-snug">
                      {isBn
                        ? 'QR স্ক্যান করুন অথবা টিভিতে কোডটি ব্যবহার করুন।'
                        : 'Scan QR or enter this PIN on your Smart TV or phone browser.'}
                    </p>
                  </div>
                  {shareUrl && <QrCodeSvg value={shareUrl} size={108} label="Cast room QR code" />}
                </div>

                {/* Discovered Smart TVs & Direct Push to TV Code */}
                <div className="p-3.5 rounded-2xl bg-[#120e1e] border border-[#a855f7]/30 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#e9d5ff] flex items-center gap-1.5">
                      <Tv className="w-3.5 h-3.5 text-[#d946ef]" />
                      <span>
                        {isBn ? 'অনলাইন স্মার্ট টিভি (১-ট্যাপ কাস্ট)' : 'Push to Waiting Smart TV'}
                      </span>
                    </span>
                    <span className="text-[10px] font-mono-nums text-emerald-400">
                      {onlineTvs.length} online
                    </span>
                  </div>

                  {onlineTvs.length > 0 && (
                    <div className="space-y-1.5">
                      {onlineTvs.map((tv) => (
                        <div
                          key={tv.code}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#08060e] border border-white/10"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate">{tv.deviceName}</p>
                            <p className="text-[10px] font-mono-nums text-[#c084fc]">
                              Code: {formatCastCodeDisplay(tv.code)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handlePushToTv(tv.code)}
                            disabled={pushingTvCode === tv.code}
                            className="soraka-btn-primary px-3 py-1.5 rounded-lg text-[11px] font-bold shrink-0"
                          >
                            {pushingTvCode === tv.code ? 'Casting...' : '1-Tap Cast'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={tvPushCodeInput}
                      onChange={(e) => setTvPushCodeInput(e.target.value.toUpperCase())}
                      placeholder={isBn ? 'টিভিতে দেখা কোড দিন...' : 'Enter code shown on TV...'}
                      maxLength={8}
                      aria-label="Enter code shown on TV"
                      className="flex-1 px-3 py-2 rounded-xl bg-[#050508] border border-white/10 focus:border-[#d946ef] text-xs font-mono-nums font-bold tracking-wider text-white uppercase focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handlePushToTv(tvPushCodeInput)}
                      disabled={Boolean(pushingTvCode)}
                      className="px-3.5 py-2 rounded-xl bg-[#7c3aed] hover:bg-[#a855f7] text-white text-xs font-bold shrink-0"
                    >
                      {isBn ? 'টিভিতে পাঠান' : 'Push to TV'}
                    </button>
                  </div>

                  {pushSuccessMsg && (
                    <p className="text-[11px] font-semibold text-emerald-300">{pushSuccessMsg}</p>
                  )}
                </div>

                {/* Share & Wireless Cast Buttons */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleNativeShare()}
                    className="soraka-btn-primary py-3 px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 min-h-[44px]"
                  >
                    <Share2 className="w-4 h-4" aria-hidden="true" />
                    <span>{isBn ? 'অন্য ডিভাইসে শেয়ার করুন' : 'Share to Phone / TV'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyShareLink()}
                    className="py-3 px-4 rounded-xl bg-[#161224] hover:bg-[#1f1933] border border-[#a855f7]/35 text-xs sm:text-sm font-semibold text-white flex items-center justify-center gap-2 min-h-[44px]"
                  >
                    {copied ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Copy className="w-4 h-4 text-[#c084fc]" />
                    )}
                    <span>{copied ? (isBn ? 'লিংক কপি হয়েছে' : 'Cast Link Copied') : isBn ? 'কাস্ট লিংক কপি' : 'Copy Cast Link'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleNativeWirelessCast()}
                    className="py-2.5 px-3.5 rounded-xl bg-[#120e1e] hover:bg-[#1b152c] border border-white/[0.12] text-xs font-semibold text-[#e9d5ff] flex items-center justify-center gap-2 min-h-[42px]"
                  >
                    <Airplay className="w-4 h-4 text-[#d946ef]" aria-hidden="true" />
                    <span>{isBn ? 'কাছের টিভিতে ওয়্যারলেস কাস্ট' : 'Wireless Cast / AirPlay'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => enterCastReceiver(session.code)}
                    className="py-2.5 px-3.5 rounded-xl bg-[#120e1e] hover:bg-[#1b152c] border border-white/[0.12] text-xs font-semibold text-[#e9d5ff] flex items-center justify-center gap-2 min-h-[42px]"
                  >
                    <Smartphone className="w-4 h-4 text-[#c084fc]" aria-hidden="true" />
                    <span>{isBn ? 'টিভি স্ক্রিন প্রিভিউ দেখুন' : 'Preview TV Receiver'}</span>
                  </button>
                </div>

                {nativeCastStatus && (
                  <p className="text-xs text-[#f0abfc] bg-[#1b122c] border border-[#a855f7]/35 rounded-xl p-3 text-center">
                    {nativeCastStatus}
                  </p>
                )}

                {/* Quick Live Remote Controls */}
                <div className="pt-2 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[#9BA1AE] font-semibold">
                    {isBn ? 'টিভি রিমোট কন্ট্রোল:' : 'Live TV Remote:'}
                  </span>
                  <div className="flex items-center gap-2">
                    {isManga ? (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            void handleRemotePatch({
                              pageNumber: Math.max(1, (session.pageNumber || 1) - 1),
                            })
                          }
                          className="px-3 py-1.5 rounded-lg bg-[#161224] hover:bg-[#231d38] text-white border border-white/10"
                        >
                          Prev Page
                        </button>
                        <span className="font-mono-nums text-[#e9d5ff]">
                          P.{session.pageNumber || 1}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleRemotePatch({
                              pageNumber: (session.pageNumber || 1) + 1,
                            })
                          }
                          className="px-3 py-1.5 rounded-lg bg-[#7c3aed] hover:bg-[#a855f7] text-white"
                        >
                          Next Page
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          void handleRemotePatch({ isPlaying: !session.isPlaying })
                        }
                        className="px-3.5 py-1.5 rounded-lg bg-[#7c3aed] hover:bg-[#a855f7] text-white font-semibold flex items-center gap-1.5"
                      >
                        {session.isPlaying ? (
                          <>
                            <Pause className="w-3.5 h-3.5" />
                            <span>Pause on TV</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5" />
                            <span>Resume on TV</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </>
            ) : null}
          </div>
        ) : (
          <form onSubmit={handleJoinSubmit} className="space-y-4">
            <div className="p-4 rounded-2xl bg-[#141022] border border-[#a855f7]/25 space-y-2">
              <p className="text-xs sm:text-sm font-semibold text-white">
                {isBn
                  ? 'অন্য ফোন বা পিসি থেকে পাওয়া ৬-অক্ষরের কাস্ট কোড দিন:'
                  : 'Enter 6-character Cast Code from another device:'}
              </p>
              <p className="text-xs text-[#9BA1AE]">
                {isBn
                  ? 'এই ডিভাইসটি সাথে সাথে স্মার্ট টিভি / সেকেন্ড স্ক্রিন রিসিভার হিসেবে চলবে।'
                  : 'Turn this Smart TV or mobile device into a live synced display.'}
              </p>
            </div>

            <div className="space-y-2">
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="e.g. SRK742"
                maxLength={8}
                aria-label="Cast pairing code"
                className="w-full px-4 py-3.5 rounded-xl bg-[#050508] border border-[#a855f7]/40 text-center text-xl font-mono-nums font-black tracking-[0.25em] text-white uppercase focus:outline-none focus:border-[#d946ef]"
              />
              {joinError && (
                <p role="alert" className="text-xs text-[#f0abfc] font-semibold text-center">
                  {joinError}
                </p>
              )}
            </div>

            <button
              type="submit"
              className="soraka-btn-primary w-full py-3.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 min-h-[46px]"
            >
              <Tv className="w-4 h-4" aria-hidden="true" />
              <span>{isBn ? 'টিভি রিসিভার চালু করুন' : 'Connect TV Receiver'}</span>
            </button>

            <div className="pt-3 border-t border-white/[0.08] space-y-2 text-center">
              <p className="text-[11px] text-[#9BA1AE]">
                {isBn
                  ? 'অথবা এই স্ক্রিনটিকে টিভি ওয়েট ডিসপ্লে বানিয়ে কোড ও QR পান:'
                  : 'Or open Smart TV Wait Mode on this screen to pair from your phone:'}
              </p>
              <button
                type="button"
                onClick={enterTvWaitMode}
                className="w-full py-2.5 px-4 rounded-xl bg-[#161224] hover:bg-[#231b38] border border-[#a855f7]/40 text-xs font-bold text-[#e9d5ff] flex items-center justify-center gap-2 min-h-[42px]"
              >
                <MonitorSmartphone className="w-4 h-4 text-[#d946ef]" />
                <span>{isBn ? 'TV ওয়েট স্ক্রিন চালু করুন (?tv=1)' : 'Open Smart TV Wait Screen (?tv=1)'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
