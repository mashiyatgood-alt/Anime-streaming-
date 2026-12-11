import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { motion } from 'motion/react';
import { usePlatform } from '../context/PlatformContext';
import { useI18n } from '../context/I18nContext';
import { SUBSCRIPTION_PLANS } from '../data/subscriptions';
import type { SubscriptionTier } from '../types/media';

interface SubscriptionPricingModalProps {
  isOpen: boolean;
  onClose: () => void;
  highlightTier?: SubscriptionTier;
  blockedReason?: string;
}

const PAYMENT_INSTRUCTIONS: Record<
  'bKash' | 'Nagad' | 'Card' | 'GooglePay',
  { label: string; labelBn: string; account: string; hint: string; hintBn: string }
> = {
  bKash: {
    label: 'bKash Send Money / Payment',
    labelBn: 'বিকাশ সেন্ড মানি / পেমেন্ট',
    account: '01876-543210',
    hint: 'Send exact BDT amount via bKash App and enter your sender number + TrxID below.',
    hintBn: 'বিকাশ অ্যাপ থেকে নির্ধারিত টাকা পাঠিয়ে আপনার নম্বর ও TrxID নিচে দিন।',
  },
  Nagad: {
    label: 'Nagad Send Money',
    labelBn: 'নগদ সেন্ড মানি',
    account: '01712-345678',
    hint: 'Send exact BDT amount via Nagad App and enter your sender number + TrxID below.',
    hintBn: 'নগদ অ্যাপ থেকে নির্ধারিত টাকা পাঠিয়ে আপনার নম্বর ও TrxID নিচে দিন।',
  },
  Card: {
    label: 'Visa / MasterCard Reference',
    labelBn: 'ভিসা / মাস্টারকার্ড রেফারেন্স',
    account: 'SORAKA-CARD-4242',
    hint: 'Enter the last 4 digits of your card and your bank authorization/reference code.',
    hintBn: 'আপনার কার্ডের শেষ ৪ ডিজিট এবং ব্যাংকের ট্রানজ্যাকশন রেফারেন্স কোড দিন।',
  },
  GooglePay: {
    label: 'Google Pay Receipt',
    labelBn: 'গুগল পে রিসিট',
    account: 'pay@soraka.tv',
    hint: 'Enter your Google Pay account email/phone and GPA order transaction ID.',
    hintBn: 'আপনার Google Pay অ্যাকাউন্ট নম্বর/ইমেইল এবং GPA অর্ডার আইডি দিন।',
  },
};

export function SubscriptionPricingModal({
  isOpen,
  onClose,
  highlightTier = 'vip',
  blockedReason,
}: SubscriptionPricingModalProps) {
  const {
    user,
    subscription,
    pendingPayment,
    submitPaymentVerification,
    refreshUserStatus,
    cancelSubscription,
  } = usePlatform();
  const { locale } = useI18n();
  const isBn = locale === 'bn';

  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [selectedTier, setSelectedTier] = useState<SubscriptionTier>(highlightTier);
  const [paymentMethod, setPaymentMethod] = useState<'bKash' | 'Nagad' | 'Card' | 'GooglePay'>('bKash');
  const [checkoutStep, setCheckoutStep] = useState<'plans' | 'verify'>('plans');
  const [checkoutTier, setCheckoutTier] = useState<'vip' | 'ultimate'>('vip');
  const [senderNumber, setSenderNumber] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [processing, setProcessing] = useState(false);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCheckoutStep('plans');
      setErrorMessage(null);
      setSuccessMessage(null);
      setSelectedTier(highlightTier);
      if (highlightTier === 'vip' || highlightTier === 'ultimate') {
        setCheckoutTier(highlightTier);
      }
    }
  }, [isOpen, highlightTier]);

  if (!isOpen) return null;

  const activePaidPlan = SUBSCRIPTION_PLANS.find((p) => p.id === checkoutTier) || SUBSCRIPTION_PLANS[1];
  const expectedAmountBdt =
    billingCycle === 'yearly' ? activePaidPlan.yearlyPriceBdt : activePaidPlan.monthlyPriceBdt;
  const expectedAmountUsd =
    billingCycle === 'yearly' ? activePaidPlan.yearlyPriceUsd : activePaidPlan.monthlyPriceUsd;

  const handlePlanAction = async (tier: SubscriptionTier) => {
    setErrorMessage(null);
    setSuccessMessage(null);
    if (tier === 'free') {
      await cancelSubscription();
      setSuccessMessage(
        isBn
          ? 'আপনার প্ল্যান ফ্রি এক্সপ্লোরারে পরিবর্তন করা হয়েছে।'
          : 'Plan updated to Free Explorer.'
      );
      setTimeout(() => {
        setSuccessMessage(null);
        onClose();
      }, 1200);
      return;
    }

    if (!user?.email) {
      setErrorMessage(
        isBn
          ? 'পেইড প্ল্যানের পেমেন্ট ভেরিফিকেশন জমা দিতে আগে সাইন ইন করুন।'
          : 'Please sign in first before submitting payment verification.'
      );
      return;
    }

    setSelectedTier(tier);
    setCheckoutTier(tier);
    setCheckoutStep('verify');
  };

  const handleSubmitVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (senderNumber.trim().length < 4 || transactionId.trim().length < 4) {
      setErrorMessage(
        isBn
          ? 'সঠিক সেন্ডার নম্বর এবং কমপক্ষে ৪ অক্ষরের Transaction ID (TrxID) লিখুন।'
          : 'Please enter a valid Sender Number/Account and Transaction ID (TrxID, min 4 chars).'
      );
      return;
    }

    setProcessing(true);
    try {
      const result = await submitPaymentVerification({
        tier: checkoutTier,
        billingCycle,
        paymentMethod,
        senderNumber,
        transactionId,
      });

      if (!result.ok) {
        setErrorMessage(
          result.error ||
            (isBn ? 'পেমেন্ট রিকোয়েস্ট জমা দেওয়া যায়নি।' : 'Could not submit payment request.')
        );
        return;
      }

      const planName = checkoutTier === 'vip' ? 'Soraka VIP' : 'Otaku Legend';
      setSenderNumber('');
      setTransactionId('');
      setCheckoutStep('plans');
      setSuccessMessage(
        isBn
          ? `${planName} এর জন্য আপনার পেমেন্ট তথ্য (TrxID: ${result.payment?.transactionId}) জমা হয়েছে! অ্যাডমিন যাচাই করে অ্যাপ্রুভ করলেই সাথে সাথে আনলক হবে।`
          : `Payment proof submitted for ${planName} (TrxID: ${result.payment?.transactionId}). Your membership remains pending until verified & approved by Super Admin.`
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleRefreshPending = async () => {
    setRefreshingStatus(true);
    try {
      await refreshUserStatus();
    } finally {
      setRefreshingStatus(false);
    }
  };

  const payInfo = PAYMENT_INSTRUCTIONS[paymentMethod];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Subscription Pricing Plans"
      className="fixed inset-0 z-[999999] bg-[#050508]/92 backdrop-blur-2xl flex items-start sm:items-center justify-center p-3 sm:p-5 overflow-y-auto animate-fade-in"
      onClick={onClose}
    >
      {/* Background Obsidian-Purple Aurora */}
      <div aria-hidden="true" className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[640px] h-[640px] rounded-full bg-gradient-to-tr from-[#a855f7]/25 via-[#7c3aed]/15 to-[#d946ef]/15 blur-[150px]" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.28, ease: 'easeOut' }}
        className="relative w-full max-w-5xl max-h-[92vh] overflow-y-auto my-auto rounded-3xl bg-[#0b0812]/98 border border-[#a855f7]/45 shadow-[0_32px_96px_rgba(0,0,0,0.95)] space-y-6 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Bespoke VIP Amethyst Chamber Header Banner */}
        <div className="relative overflow-hidden rounded-t-3xl border-b border-[#a855f7]/30 px-5 sm:px-8 pt-7 pb-6">
          <img
            src="/src/assets/images/soraka_vip_vault_1796372589184.jpg"
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover opacity-35"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-b from-[#0b0812]/55 via-[#0b0812]/80 to-[#0b0812]"
          />

          <button
            type="button"
            onClick={onClose}
            aria-label="Close pricing modal"
            className="absolute top-4 right-4 z-20 p-2 rounded-xl bg-black/50 hover:bg-white/15 text-[#CBD0DA] hover:text-white transition-colors min-w-[40px] min-h-[40px] flex items-center justify-center border border-white/10"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="relative z-10 space-y-3 max-w-2xl mx-auto">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#19112b]/90 border border-[#a855f7]/50 text-[11px] font-bold uppercase tracking-wider text-[#e9d5ff]">
              <Crown className="w-3.5 h-3.5 text-[#d946ef]" />
              <span>{isBn ? 'সোরাকা প্রিমিয়াম মেম্বারশিপ' : 'Soraka Premium Membership'}</span>
            </div>

            <h2 className="text-2xl sm:text-4xl font-display font-black text-white tracking-tight leading-tight">
              {checkoutStep === 'verify'
                ? isBn
                  ? 'পেমেন্ট ভেরিফিকেশন জমা দিন'
                  : 'Submit Payment Verification'
                : isBn
                  ? 'আনলিমিটেড অ্যানিমে ও মাঙ্গা প্ল্যান বেছে নিন'
                  : 'Choose Your Ultimate Anime Pass'}
            </h2>

            {blockedReason && checkoutStep === 'plans' ? (
              <div className="p-3.5 rounded-2xl bg-[#190f2b]/90 border border-[#d946ef]/50 text-xs sm:text-sm text-[#f5d0fe] flex items-center justify-center gap-2.5 shadow-[0_0_24px_rgba(217,70,239,0.2)]">
                <Lock className="w-4 h-4 text-[#d946ef] shrink-0" />
                <span>{blockedReason}</span>
              </div>
            ) : (
              <p className="text-xs sm:text-sm text-[#CBD0DA] leading-relaxed">
                {checkoutStep === 'verify'
                  ? isBn
                    ? 'টাকা না পাঠিয়ে কোনো প্ল্যান আনলক হবে না। আপনার ট্রানজ্যাকশন আইডি (TrxID) জমা দিলে অ্যাডমিন যাচাই করে প্ল্যান সক্রিয় করে দেবেন।'
                    : 'Paid tiers unlock strictly after real transaction verification. Submit your Sender Number & TrxID below for Super Admin approval.'
                  : isBn
                    ? 'ফ্রি প্ল্যানে শুধুমাত্র ক্যাটালগ দেখা যাবে। সব অ্যানিমে পর্ব, মাঙ্গা চ্যাপ্টার ও স্মার্ট টিভি কাস্ট আনলক করতে ভেরিফায়েড VIP বা Otaku Legend প্ল্যান নিন।'
                    : 'Free Explorer covers catalog browsing only. Upgrade to Soraka VIP or Otaku Legend with verified checkout to unlock full episodes, manga chapters & TV Cast.'}
              </p>
            )}

            {checkoutStep === 'plans' && (
              <div className="pt-2 flex items-center justify-center gap-6 border-b border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
                  className={`pb-3 px-2 text-xs sm:text-sm font-extrabold uppercase tracking-wider border-b-2 transition-colors ${
                    billingCycle === 'monthly'
                      ? 'border-[#d946ef] text-white'
                      : 'border-transparent text-[#9BA1AE] hover:text-white'
                  }`}
                >
                  {isBn ? 'মাসিক প্ল্যান' : 'Monthly'}
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('yearly')}
                  className={`pb-3 px-2 text-xs sm:text-sm font-extrabold uppercase tracking-wider border-b-2 transition-colors flex items-center gap-2 ${
                    billingCycle === 'yearly'
                      ? 'border-[#d946ef] text-white'
                      : 'border-transparent text-[#9BA1AE] hover:text-white'
                  }`}
                >
                  <span>{isBn ? 'বার্ষিক প্ল্যান' : 'Yearly'}</span>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-gradient-to-r from-[#d946ef] to-[#7c3aed] text-white">
                    {isBn ? '১৭% সাশ্রয়' : 'SAVE 17%'}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="px-5 sm:px-8 pb-6 sm:pb-8 space-y-5">
          {/* Pending Admin Approval Status Banner */}
          {pendingPayment && pendingPayment.status === 'pending' && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-4 rounded-2xl bg-amber-950/50 border border-amber-400/45 text-left">
              <div className="flex items-start gap-3">
                <Clock className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                <div className="text-xs space-y-0.5">
                  <p className="font-bold text-amber-200">
                    {isBn
                      ? `পেমেন্ট যাচাই অপেক্ষমাণ (${pendingPayment.requestedTier === 'ultimate' ? 'Otaku Legend' : 'Soraka VIP'})`
                      : `Payment Verification Pending (${pendingPayment.requestedTier === 'ultimate' ? 'Otaku Legend' : 'Soraka VIP'})`}
                  </p>
                  <p className="text-amber-100/80 font-mono">
                    {pendingPayment.paymentMethod} · ৳{pendingPayment.amountBdt} · Sender: {pendingPayment.senderNumber} · TrxID: {pendingPayment.transactionId}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleRefreshPending()}
                disabled={refreshingStatus}
                className="px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-xs font-bold text-amber-100 flex items-center gap-1.5 shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingStatus ? 'animate-spin' : ''}`} />
                <span>{isBn ? 'স্ট্যাটাস দেখুন' : 'Refresh Status'}</span>
              </button>
            </div>
          )}

          {errorMessage && (
            <div className="flex items-center justify-center gap-2 p-3.5 rounded-2xl bg-red-950/75 border border-red-500/50 text-red-200 text-xs sm:text-sm font-semibold animate-fade-in">
              <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="flex items-center justify-center gap-2 p-3.5 rounded-2xl bg-emerald-950/75 border border-emerald-500/50 text-emerald-200 text-xs sm:text-sm font-semibold animate-fade-in">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          {checkoutStep === 'verify' ? (
            <form
              onSubmit={(e) => void handleSubmitVerification(e)}
              className="max-w-xl mx-auto text-left rounded-3xl bg-[#130d21] border border-[#a855f7]/40 p-5 sm:p-7 space-y-5 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#d946ef]">
                    {billingCycle === 'yearly' ? (isBn ? 'বার্ষিক' : 'Yearly Plan') : isBn ? 'মাসিক' : 'Monthly Plan'}
                  </span>
                  <h3 className="text-xl font-display font-black text-white">
                    {isBn ? activePaidPlan.nameBn : activePaidPlan.name}
                  </h3>
                </div>
                <div className="text-right">
                  <p className="text-2xl font-black font-mono-nums text-white">৳{expectedAmountBdt}</p>
                  <p className="text-[11px] text-[#c084fc] font-mono-nums">≈ ${expectedAmountUsd}</p>
                </div>
              </div>

              {/* Payment Method Tabs */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-[#CBD0DA]">
                  {isBn ? 'পেমেন্ট মাধ্যম বেছে নিন' : 'Select Payment Method'}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(['bKash', 'Nagad', 'Card', 'GooglePay'] as const).map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setPaymentMethod(method)}
                      className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition-all ${
                        paymentMethod === method
                          ? 'bg-gradient-to-r from-[#d946ef]/30 to-[#7c3aed]/30 text-white border-[#d946ef] shadow-[0_0_16px_rgba(217,70,239,0.3)]'
                          : 'bg-[#0b0812] text-[#9BA1AE] border-white/10 hover:text-white'
                      }`}
                    >
                      {method === 'bKash'
                        ? 'bKash (বিকাশ)'
                        : method === 'Nagad'
                          ? 'Nagad (নগদ)'
                          : method === 'Card'
                            ? 'Visa / Master'
                            : 'Google Pay'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Merchant Payment Instructions */}
              <div className="p-4 rounded-2xl bg-[#0b0812] border border-[#a855f7]/30 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#e9d5ff]">
                    {isBn ? payInfo.labelBn : payInfo.label}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-[#a855f7]/20 border border-[#a855f7]/45 text-xs font-black font-mono text-[#f0abfc]">
                    {payInfo.account}
                  </span>
                </div>
                <p className="text-xs text-[#9BA1AE] leading-relaxed">
                  {isBn ? payInfo.hintBn : payInfo.hint}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="soraka-sender-number" className="block text-xs font-bold text-[#CBD0DA]">
                    {paymentMethod === 'Card'
                      ? isBn
                        ? 'কার্ডের শেষ ৪ ডিজিট'
                        : 'Card Last 4 Digits'
                      : paymentMethod === 'GooglePay'
                        ? isBn
                          ? 'Google Pay ইমেইল / ফোন'
                          : 'Google Pay Account'
                        : isBn
                          ? 'আপনার সেন্ডার নম্বর'
                          : 'Your Sender Number'}
                  </label>
                  <input
                    id="soraka-sender-number"
                    type="text"
                    required
                    value={senderNumber}
                    onChange={(e) => setSenderNumber(e.target.value)}
                    placeholder={paymentMethod === 'Card' ? 'e.g. 4242' : 'e.g. 017XXXXXXXX'}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#050508] border border-white/15 focus:border-[#d946ef] text-sm text-white placeholder-[#9BA1AE]/60 focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="soraka-trx-id" className="block text-xs font-bold text-[#CBD0DA]">
                    {isBn ? 'ট্রানজ্যাকশন আইডি (TrxID)' : 'Transaction ID (TrxID)'}
                  </label>
                  <input
                    id="soraka-trx-id"
                    type="text"
                    required
                    value={transactionId}
                    onChange={(e) => setTransactionId(e.target.value)}
                    placeholder="e.g. BH79X4Q2K1"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#050508] border border-white/15 focus:border-[#d946ef] text-sm font-mono text-white placeholder-[#9BA1AE]/60 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setCheckoutStep('plans');
                    setErrorMessage(null);
                  }}
                  className="w-full sm:w-auto px-4 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-[#CBD0DA] flex items-center justify-center gap-1.5 min-h-[44px]"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>{isBn ? 'ফিরে যান' : 'Back to Plans'}</span>
                </button>
                <button
                  type="submit"
                  disabled={processing}
                  className="soraka-btn-primary w-full sm:flex-1 py-3 px-5 rounded-xl text-xs sm:text-sm font-bold text-white flex items-center justify-center gap-2 min-h-[44px]"
                >
                  {processing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-4 h-4" />
                  )}
                  <span>
                    {isBn
                      ? `৳${expectedAmountBdt} পেমেন্ট ভেরিফাই জমা দিন`
                      : `Submit Verification (৳${expectedAmountBdt})`}
                  </span>
                </button>
              </div>
            </form>
          ) : (
            /* 3 Mascot Portrait Membership Cards Grid */
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6 text-left pt-1">
              {SUBSCRIPTION_PLANS.map((plan, index) => {
                const isCurrent = subscription.tier === plan.id;
                const isSelected = selectedTier === plan.id;
                const price =
                  billingCycle === 'yearly' ? plan.yearlyPriceBdt : plan.monthlyPriceBdt;
                const priceUsd =
                  billingCycle === 'yearly' ? plan.yearlyPriceUsd : plan.monthlyPriceUsd;

                const cardContainerClass = plan.popular
                  ? 'border-[#a855f7] shadow-[0_0_38px_rgba(168,85,247,0.35)] bg-gradient-to-b from-[#1c1230] via-[#120c20] to-[#0b0812]'
                  : plan.id === 'ultimate'
                    ? 'border-[#d946ef] shadow-[0_0_38px_rgba(217,70,239,0.28)] bg-gradient-to-b from-[#1e102e] via-[#120a1f] to-[#0b0812]'
                    : 'border-white/[0.12] bg-gradient-to-b from-[#120e1e] to-[#090710] hover:border-[#a855f7]/45';

                return (
                  <motion.div
                    key={plan.id}
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25, delay: index * 0.06 }}
                    onClick={() => setSelectedTier(plan.id)}
                    className={`relative rounded-3xl p-5 sm:p-6 border flex flex-col justify-between transition-all cursor-pointer ${cardContainerClass} ${
                      isSelected ? 'ring-2 ring-[#c084fc]' : ''
                    }`}
                  >
                    {plan.badge && (
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <span
                          className={`px-2.5 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider border ${
                            plan.popular
                              ? 'bg-gradient-to-r from-[#d946ef] to-[#a855f7] text-white border-white/20 shadow-[0_0_12px_rgba(168,85,247,0.5)]'
                              : plan.id === 'ultimate'
                                ? 'bg-gradient-to-r from-[#e879f9] to-[#9333ea] text-white border-white/20 shadow-[0_0_12px_rgba(217,70,239,0.5)]'
                                : 'bg-[#19132b] text-[#d8b4fe] border-[#a855f7]/35'
                          }`}
                        >
                          {plan.badge}
                        </span>

                        {isCurrent && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#a855f7]/25 text-[#f0abfc] border border-[#a855f7]/50">
                            {isBn ? 'চলতি প্ল্যান' : 'ACTIVE'}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="space-y-4">
                      {plan.mascotImageUrl && (
                        <div className="relative h-36 w-full rounded-2xl overflow-hidden bg-gradient-to-b from-[#23153c]/70 via-[#140d24] to-[#0b0812] border border-[#a855f7]/25 flex items-center justify-center p-2">
                          <div
                            aria-hidden="true"
                            className={`absolute inset-0 opacity-50 ${
                              plan.id === 'ultimate'
                                ? 'bg-[radial-gradient(circle_at_50%_40%,rgba(217,70,239,0.45),transparent_70%)]'
                                : plan.popular
                                  ? 'bg-[radial-gradient(circle_at_50%_40%,rgba(168,85,247,0.45),transparent_70%)]'
                                  : 'bg-[radial-gradient(circle_at_50%_40%,rgba(124,58,237,0.35),transparent_70%)]'
                            }`}
                          />
                          <img
                            src={plan.mascotImageUrl}
                            alt={`${plan.name} mascot`}
                            className="relative h-full w-auto object-contain drop-shadow-[0_10px_24px_rgba(168,85,247,0.55)] transition-transform duration-300 hover:scale-105"
                          />
                        </div>
                      )}

                      <div>
                        <h3 className="text-xl font-display font-extrabold text-white tracking-tight">
                          {isBn ? plan.nameBn : plan.name}
                        </h3>
                        <p className="text-xs text-[#9BA1AE] mt-1 leading-snug">
                          {isBn ? plan.taglineBn : plan.tagline}
                        </p>
                      </div>

                      <div className="py-2 border-y border-white/[0.08]">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-3xl sm:text-4xl font-black font-mono-nums text-white">
                            {plan.id === 'free' ? (isBn ? 'ফ্রি' : 'Free') : `৳${price}`}
                          </span>
                          {plan.id !== 'free' && (
                            <span className="text-xs text-[#9BA1AE] font-semibold">
                              /{billingCycle === 'yearly' ? (isBn ? 'বছর' : 'year') : isBn ? 'মাস' : 'mo'}
                            </span>
                          )}
                        </div>
                        {plan.id !== 'free' ? (
                          <p className="text-[11px] text-[#c084fc] font-semibold mt-0.5 font-mono-nums">
                            ≈ ${priceUsd}{' '}
                            {billingCycle === 'yearly'
                              ? isBn
                                ? '· ২ মাস ফ্রি বোনাস'
                                : '· 2 months free included'
                              : isBn
                                ? '· যেকোনো সময় বাতিলযোগ্য'
                                : '· Admin-verified unlock'}
                          </p>
                        ) : (
                          <p className="text-[11px] text-[#9BA1AE] mt-0.5">
                            {isBn ? 'কোনো কার্ডের প্রয়োজন নেই' : 'Trailers & catalog only · Episodes locked'}
                          </p>
                        )}
                      </div>

                      <div>
                        {isCurrent ? (
                          <button
                            type="button"
                            disabled
                            className="w-full py-2.5 rounded-xl bg-white/5 border border-white/10 text-[#9BA1AE] text-xs sm:text-sm font-semibold cursor-default min-h-[42px]"
                          >
                            {isBn ? 'বর্তমানে এই প্ল্যানে আছেন' : 'Current Active Plan'}
                          </button>
                        ) : plan.id === 'free' ? (
                          <button
                            type="button"
                            onClick={() => void handlePlanAction('free')}
                            className="w-full py-2.5 rounded-xl bg-[#161124] hover:bg-[#211936] border border-white/10 text-white text-xs sm:text-sm font-semibold transition-colors min-h-[42px]"
                          >
                            {isBn ? 'ফ্রি প্ল্যানে থাকুন' : 'Continue with Free'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handlePlanAction(plan.id)}
                            className={`w-full py-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg transition-all active:scale-[0.98] min-h-[44px] ${
                              plan.popular
                                ? 'bg-gradient-to-r from-[#d946ef] via-[#a855f7] to-[#7c3aed] text-white hover:brightness-110 shadow-[0_0_24px_rgba(168,85,247,0.45)]'
                                : 'bg-gradient-to-r from-[#c026d3] via-[#9333ea] to-[#6d28d9] text-white hover:brightness-110 shadow-[0_0_24px_rgba(217,70,239,0.4)]'
                            }`}
                          >
                            <Zap className="w-4 h-4 fill-current" />
                            <span>
                              {isBn
                                ? `${plan.nameBn} কিনুন (৳${price})`
                                : `Subscribe ${plan.name} (৳${price})`}
                            </span>
                          </button>
                        )}
                      </div>

                      <div className="pt-1 space-y-2.5">
                        {(isBn ? plan.featuresBn : plan.features).map((feat, idx) => (
                          <div key={idx} className="flex items-start gap-2 text-xs text-[#CBD0DA]">
                            {plan.id === 'free' && idx >= 3 ? (
                              <Lock className="w-3.5 h-3.5 text-[#9BA1AE] shrink-0 mt-0.5" />
                            ) : (
                              <Check className="w-3.5 h-3.5 text-[#d946ef] shrink-0 mt-0.5" />
                            )}
                            <span className="leading-snug">{feat}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}

          {/* Payment Security Footer */}
          <div className="pt-4 border-t border-white/[0.08] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#9BA1AE]">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="font-semibold text-[#CBD0DA] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#c084fc]" />
                <span>{isBn ? 'পেমেন্ট মাধ্যম:' : 'Supported Methods:'}</span>
              </span>
              <span className="text-[11px] text-[#e9d5ff]">
                bKash · Nagad · Visa / MasterCard · Google Pay
              </span>
            </div>

            <div className="flex items-center gap-2 text-[11px] text-[#9BA1AE]">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>
                {isBn
                  ? 'ম্যানুয়াল TrxID ভেরিফিকেশন · ১০০% নিরাপদ পেমেন্ট'
                  : 'Verified TrxID Approval · Zero Unauthorized Unlocks'}
              </span>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
