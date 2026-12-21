import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { RefreshCw, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { usePlatform } from '../context/PlatformContext';

interface AgeVerificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onVerified?: () => void;
}

function generateChallenge(): { a: number; b: number; answer: number } {
  const a = 11 + Math.floor(Math.random() * 14); // 11..24
  const b = 4 + Math.floor(Math.random() * 9); // 4..12
  return { a, b, answer: a + b };
}

export function AgeVerificationModal({
  isOpen,
  onClose,
  onVerified,
}: AgeVerificationModalProps) {
  const { locale } = useI18n();
  const { verifyAge18 } = usePlatform();
  const [birthYear, setBirthYear] = useState('');
  const [birthMonth, setBirthMonth] = useState('1');
  const [birthDay, setBirthDay] = useState('1');
  const [challengeSeed, setChallengeSeed] = useState(0);
  const [challengeInput, setChallengeInput] = useState('');
  const [confirmed18, setConfirmed18] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const challenge = useMemo(() => {
    void challengeSeed;
    return generateChallenge();
  }, [challengeSeed]);

  if (!isOpen || typeof document === 'undefined') return null;

  const isBn = locale === 'bn';

  const handleRefreshChallenge = () => {
    setChallengeSeed((s) => s + 1);
    setChallengeInput('');
    setError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!confirmed18) {
      setError(
        isBn
          ? 'আনলক করতে অনুগ্রহ করে ১৮+ সম্মতি বক্সে টিক দিন।'
          : 'Please check the confirmation box to confirm you are 18 or older.'
      );
      return;
    }

    const parsedYear = Number(birthYear.trim());
    const parsedMonth = Number(birthMonth) || 1;
    const parsedDay = Math.max(1, Math.min(31, Number(birthDay) || 1));
    const result = verifyAge18(parsedYear, parsedMonth, parsedDay);

    if (!result.valid) {
      setError(
        isBn && result.age !== undefined && result.age < 18
          ? 'দুঃখিত, ১৮+ বিভাগ দেখার জন্য আপনার বয়স কমপক্ষে ১৮ বছর হতে হবে।'
          : result.error || 'Unable to verify age.'
      );
      return;
    }

    if (Number(challengeInput.trim()) !== challenge.answer) {
      setError(
        isBn
          ? `দ্রুত যাচাইকরণ উত্তরটি সঠিক হয়নি (${challenge.a} + ${challenge.b} কত?)। আবার চেষ্টা করুন।`
          : `Verification answer is incorrect (${challenge.a} + ${challenge.b} = ?). Please try again.`
      );
      return;
    }

    onVerified?.();
    onClose();
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="age-verify-title"
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md overflow-y-auto"
    >
      <div className="soraka-swatch-preserve relative w-full max-w-md rounded-3xl bg-[#0b0712] border border-[#d946ef]/50 shadow-[0_28px_90px_rgba(0,0,0,0.96)] overflow-hidden my-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08] bg-[#141022]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400">
              <ShieldAlert className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="age-verify-title" className="text-base font-bold text-white">
                {isBn ? '১৮+ বয়স যাচাইকরণ (মাত্র একবার)' : '18+ Age Verification (One-Time)'}
              </h2>
              <p className="text-[11px] text-[#9BA1AE]">
                {isBn
                  ? 'পূর্ণ জন্মতারিখ ও দ্রুত যাচাইকরণ সহ'
                  : 'Full birth date & quick human check'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close age verification dialog"
            className="p-2 rounded-xl text-[#9BA1AE] hover:text-white hover:bg-white/[0.08] transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-xs sm:text-sm text-[#CBD0DA] leading-relaxed">
            {isBn
              ? 'ভেরিফাই করলে মেনুতে একটি আলাদা নন-এক্সপ্লিসিট ১৮+ ম্যাচিউর ও লেট-নাইট কালেকশন (Ecchi, Harem, Seinen, Josei, Psychological, Thriller, Horror ও Romance) আনলক হবে। হোমপেজে এটি কখনোই দেখাবে না—চাইলে যেকোনো সময় Hide বা Lock এবং Incognito মোড ব্যবহার করতে পারবেন।'
              : 'Verifying once unlocks the discreet, non-explicit 18+ Mature & Late-Night Collection (Ecchi, Harem, Seinen, Josei, Psychological, Thriller, Horror & Romance). It never appears on the homepage and supports Hide/Lock and Incognito Mode anytime.'}
          </p>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="space-y-1.5">
              <label
                htmlFor="soraka-birth-year"
                className="block text-[11px] font-semibold text-[#e9d5ff]"
              >
                {isBn ? 'জন্ম সাল' : 'Birth Year'}
              </label>
              <input
                id="soraka-birth-year"
                type="number"
                inputMode="numeric"
                min={1920}
                max={new Date().getFullYear()}
                placeholder="1998"
                value={birthYear}
                onChange={(e) => setBirthYear(e.target.value)}
                required
                className="w-full px-3 py-2.5 rounded-xl bg-[#07050c] border border-[#a855f7]/30 focus:border-[#d946ef] text-sm text-white placeholder-[#6b7280] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="soraka-birth-month"
                className="block text-[11px] font-semibold text-[#e9d5ff]"
              >
                {isBn ? 'মাস' : 'Month'}
              </label>
              <select
                id="soraka-birth-month"
                value={birthMonth}
                onChange={(e) => setBirthMonth(e.target.value)}
                className="w-full px-2.5 py-2.5 rounded-xl bg-[#07050c] border border-[#a855f7]/30 focus:border-[#d946ef] text-sm text-white focus:outline-none"
              >
                {[
                  'Jan',
                  'Feb',
                  'Mar',
                  'Apr',
                  'May',
                  'Jun',
                  'Jul',
                  'Aug',
                  'Sep',
                  'Oct',
                  'Nov',
                  'Dec',
                ].map((m, idx) => (
                  <option key={m} value={String(idx + 1)}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="soraka-birth-day"
                className="block text-[11px] font-semibold text-[#e9d5ff]"
              >
                {isBn ? 'দিন' : 'Day'}
              </label>
              <input
                id="soraka-birth-day"
                type="number"
                inputMode="numeric"
                min={1}
                max={31}
                value={birthDay}
                onChange={(e) => setBirthDay(e.target.value)}
                required
                className="w-full px-3 py-2.5 rounded-xl bg-[#07050c] border border-[#a855f7]/30 focus:border-[#d946ef] text-sm text-white placeholder-[#6b7280] focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-2xl bg-[#141022] border border-[#a855f7]/25 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="soraka-age-challenge"
                className="text-xs font-semibold text-[#e9d5ff]"
              >
                {isBn
                  ? `দ্রুত যাচাইকরণ: ${challenge.a} + ${challenge.b} = ?`
                  : `Quick Human Check: ${challenge.a} + ${challenge.b} = ?`}
              </label>
              <button
                type="button"
                onClick={handleRefreshChallenge}
                aria-label={isBn ? 'নতুন প্রশ্ন নিন' : 'New verification question'}
                className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] text-[#c084fc] transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <input
              id="soraka-age-challenge"
              type="number"
              inputMode="numeric"
              placeholder={isBn ? 'উত্তর লিখুন' : 'Enter answer'}
              value={challengeInput}
              onChange={(e) => setChallengeInput(e.target.value)}
              required
              className="w-full px-3.5 py-2 rounded-xl bg-[#07050c] border border-[#a855f7]/30 focus:border-[#d946ef] text-sm text-white placeholder-[#6b7280] focus:outline-none"
            />
          </div>

          <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#141022] border border-white/[0.08] cursor-pointer">
            <input
              type="checkbox"
              checked={confirmed18}
              onChange={(e) => setConfirmed18(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#d946ef] rounded"
            />
            <span className="text-xs text-[#CBD0DA] leading-relaxed">
              {isBn
                ? 'আমি নিশ্চিত করছি যে আমার বয়স ১৮ বছর বা তার বেশি এবং আমি আমার দেওয়া জন্মতারিখ সঠিক।'
                : 'I confirm that I am at least 18 years old and that the birth date entered above is accurate.'}
            </span>
          </label>

          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-xl bg-red-500/15 border border-red-500/40 text-xs text-red-200 font-medium"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-[#CBD0DA] transition-colors min-h-[42px]"
            >
              {isBn ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#d946ef] to-[#7c3aed] hover:opacity-95 text-xs font-bold text-white shadow-[0_0_20px_rgba(217,70,239,0.4)] flex items-center gap-1.5 min-h-[42px]"
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>{isBn ? '১৮+ ভেরিফাই ও আনলক করুন' : 'Verify 18+ & Unlock Once'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
