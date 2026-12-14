import { useState } from 'react';
import { ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { usePlatform } from '../context/PlatformContext';

interface AgeVerificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onVerified?: () => void;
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
  const [confirmed18, setConfirmed18] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const isBn = locale === 'bn';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!confirmed18) {
      setError(
        isBn
          ? 'অ্যাডাল্ট (১৮+) কনটেন্ট আনলক করতে অনুগ্রহ করে বয়স ১৮+ কনফার্মেশন বক্সে টিক দিন।'
          : 'Please check the confirmation box to confirm you are 18 or older.'
      );
      return;
    }

    const parsedYear = Number(birthYear.trim());
    const parsedMonth = Number(birthMonth) || 1;
    const result = verifyAge18(parsedYear, parsedMonth, 1);

    if (!result.valid) {
      setError(
        isBn && result.age !== undefined && result.age < 18
          ? 'দুঃখিত, ১৮+ কনটেন্ট দেখার জন্য আপনার বয়স কমপক্ষে ১৮ বছর হতে হবে।'
          : result.error || 'Unable to verify age.'
      );
      return;
    }

    onVerified?.();
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="age-verify-title"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in"
    >
      <div className="relative w-full max-w-md rounded-3xl bg-[#0e0b16] border border-[#d946ef]/40 shadow-[0_28px_90px_rgba(0,0,0,0.9)] overflow-hidden">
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
                {isBn ? 'শুধুমাত্র সার্চের মাধ্যমে ১৮+ কনটেন্টের জন্য' : 'Search-only mature & adult catalog'}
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

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <p className="text-xs sm:text-sm text-[#CBD0DA] leading-relaxed">
            {isBn
              ? 'অ্যাডাল্ট অ্যানিমে, মাঙ্গা, মানহোয়া বা হেন্তাই শুধুমাত্র সার্চ করলেই দেখাবে—হোমপেজে কখনোই আসবে না। একবার বয়স ভেরিফাই করলেই পরবর্তীতে আর কখনো ভেরিফিকেশন লাগবে না।'
              : 'Adult anime, manga, manhwa, and hentai titles never appear on the homepage and only appear when you search for them. Verify once and you will not be asked again.'}
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="soraka-birth-year"
                className="block text-xs font-semibold text-[#e9d5ff]"
              >
                {isBn ? 'জন্ম সাল (Birth Year)' : 'Birth Year'}
              </label>
              <input
                id="soraka-birth-year"
                type="number"
                inputMode="numeric"
                min={1920}
                max={new Date().getFullYear()}
                placeholder="e.g. 1998"
                value={birthYear}
                onChange={(e) => setBirthYear(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#07050c] border border-[#a855f7]/30 focus:border-[#d946ef] text-sm text-white placeholder-[#6b7280] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="soraka-birth-month"
                className="block text-xs font-semibold text-[#e9d5ff]"
              >
                {isBn ? 'জন্ম মাস (Month)' : 'Birth Month'}
              </label>
              <select
                id="soraka-birth-month"
                value={birthMonth}
                onChange={(e) => setBirthMonth(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#07050c] border border-[#a855f7]/30 focus:border-[#d946ef] text-sm text-white focus:outline-none"
              >
                {[
                  'January',
                  'February',
                  'March',
                  'April',
                  'May',
                  'June',
                  'July',
                  'August',
                  'September',
                  'October',
                  'November',
                  'December',
                ].map((m, idx) => (
                  <option key={m} value={String(idx + 1)}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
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
                ? 'আমি নিশ্চিত করছি যে আমার বয়স ১৮ বছর বা তার বেশি এবং আমি সার্চ রেজাল্টে অ্যাডাল্ট/১৮+ কনটেন্ট দেখতে সম্মত।'
                : 'I confirm that I am at least 18 years old and consent to viewing mature/18+ search results.'}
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
    </div>
  );
}
