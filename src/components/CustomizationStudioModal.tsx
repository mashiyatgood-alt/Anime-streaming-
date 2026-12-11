import { useEffect, useState } from 'react';
import {
  Award,
  Check,
  Gift,
  Lock,
  Palette,
  RotateCcw,
  Sliders,
  Sparkles,
  UserCircle2,
  X,
} from 'lucide-react';
import {
  AVATAR_DECORATION_OPTIONS,
  CUSTOMIZATION_TEMPLATES,
  PROFILE_BADGE_OPTIONS,
  PROFILE_EFFECT_OPTIONS,
  type DiscordPresenceStatus,
  type ProfileBadgeId,
  type SiteThemeConfig,
} from '../data/customizationTemplates';
import { useI18n } from '../context/I18nContext';
import { usePlatform, type StudioTabId } from '../context/PlatformContext';
import { DiscordProfileCard } from './DiscordProfileCard';

export function CustomizationStudioModal() {
  const { locale } = useI18n();
  const {
    user,
    profile,
    subscription,
    customization,
    studioModalState,
    closeCustomizationStudio,
    requestAdUnlock,
    applyCustomizationTemplate,
    updateDiyCustomization,
    resetCustomizationToDefault,
    isItemUnlocked,
  } = usePlatform();

  const [activeTab, setActiveTab] = useState<StudioTabId>(studioModalState.initialTab);
  const [diyDraft, setDiyDraft] = useState<SiteThemeConfig>(customization.siteTheme);
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);

  useEffect(() => {
    if (studioModalState.isOpen) {
      setActiveTab(studioModalState.initialTab);
      setDiyDraft(customization.siteTheme);
    }
  }, [studioModalState.initialTab, studioModalState.isOpen, customization.siteTheme]);

  if (!studioModalState.isOpen) return null;

  const notify = (msg: string) => {
    setFeedbackToast(msg);
    window.setTimeout(() => {
      setFeedbackToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  };

  const handleTemplateSelect = (tpl: (typeof CUSTOMIZATION_TEMPLATES)[number]) => {
    if (isItemUnlocked(tpl.unlockKey)) {
      applyCustomizationTemplate(tpl);
      setDiyDraft(tpl.siteTheme);
      notify(
        locale === 'bn'
          ? `"${tpl.nameBn}" থিম সম্পূর্ণ ওয়েবসাইটে চালু হয়েছে!`
          : `Applied "${tpl.name}" across the entire site & profile!`
      );
      return;
    }

    requestAdUnlock({
      itemKey: tpl.unlockKey,
      itemLabel: tpl.name,
      itemLabelBn: tpl.nameBn,
      onUnlocked: () => {
        applyCustomizationTemplate(tpl);
        setDiyDraft(tpl.siteTheme);
        notify(
          locale === 'bn'
            ? `"${tpl.nameBn}" আনলক ও সেভ হয়েছে!`
            : `Unlocked & applied "${tpl.name}"!`
        );
      },
    });
  };

  const diyUnlocked = isItemUnlocked('diy:custom-publish');

  const handleSaveDiyTheme = () => {
    if (diyUnlocked) {
      updateDiyCustomization({ siteTheme: { ...diyDraft, templateId: 'custom' } });
      notify(
        locale === 'bn'
          ? 'আপনার নিজস্ব ডিজাইন সম্পূর্ণ সাইটে সেভ হয়েছে!'
          : 'Your custom DIY website redesign is now live!'
      );
      return;
    }

    requestAdUnlock({
      itemKey: 'diy:custom-publish',
      itemLabel: 'Custom DIY Website Redesign',
      itemLabelBn: 'নিজস্ব কাস্টম ওয়েবসাইট ডিজাইন',
      onUnlocked: () => {
        updateDiyCustomization({ siteTheme: { ...diyDraft, templateId: 'custom' } });
        notify(
          locale === 'bn'
            ? 'কাস্টম ডিজাইন সম্পূর্ণ সাইটে প্রয়োগ করা হয়েছে!'
            : 'Custom DIY Website Redesign unlocked and saved!'
        );
      },
    });
  };

  const handleSelectDecoration = (opt: (typeof AVATAR_DECORATION_OPTIONS)[number]) => {
    if (isItemUnlocked(opt.unlockKey)) {
      updateDiyCustomization({ discordProfile: { avatarDecoration: opt.id } });
      notify(locale === 'bn' ? `${opt.nameBn} সেট করা হয়েছে` : `Equipped ${opt.name}`);
      return;
    }
    requestAdUnlock({
      itemKey: opt.unlockKey,
      itemLabel: opt.name,
      itemLabelBn: opt.nameBn,
      onUnlocked: () => {
        updateDiyCustomization({ discordProfile: { avatarDecoration: opt.id } });
        notify(locale === 'bn' ? `${opt.nameBn} আনলক ও সেট হয়েছে` : `Unlocked ${opt.name}!`);
      },
    });
  };

  const handleSelectEffect = (opt: (typeof PROFILE_EFFECT_OPTIONS)[number]) => {
    if (isItemUnlocked(opt.unlockKey)) {
      updateDiyCustomization({ discordProfile: { profileEffect: opt.id } });
      notify(locale === 'bn' ? `${opt.nameBn} চালু হয়েছে` : `Applied ${opt.name}`);
      return;
    }
    requestAdUnlock({
      itemKey: opt.unlockKey,
      itemLabel: opt.name,
      itemLabelBn: opt.nameBn,
      onUnlocked: () => {
        updateDiyCustomization({ discordProfile: { profileEffect: opt.id } });
        notify(locale === 'bn' ? `${opt.nameBn} আনলক ও চালু হয়েছে` : `Unlocked ${opt.name}!`);
      },
    });
  };

  const handleToggleBadge = (badgeId: ProfileBadgeId) => {
    const opt = PROFILE_BADGE_OPTIONS.find((b) => b.id === badgeId);
    if (!opt) return;
    const currentBadges = customization.discordProfile.badges || ['early-supporter'];
    const isEquipped = currentBadges.includes(badgeId);

    if (isEquipped) {
      if (currentBadges.length <= 1) return;
      updateDiyCustomization({
        discordProfile: { badges: currentBadges.filter((b) => b !== badgeId) },
      });
      return;
    }

    if (isItemUnlocked(opt.unlockKey)) {
      updateDiyCustomization({
        discordProfile: { badges: [...currentBadges, badgeId].slice(0, 6) },
      });
      notify(locale === 'bn' ? `${opt.nameBn} ব্যাচ যোগ হয়েছে` : `Equipped ${opt.name} badge`);
      return;
    }

    requestAdUnlock({
      itemKey: opt.unlockKey,
      itemLabel: `${opt.name} Badge`,
      itemLabelBn: `${opt.nameBn} ব্যাচ`,
      onUnlocked: () => {
        updateDiyCustomization({
          discordProfile: {
            badges: Array.from(new Set([...currentBadges, badgeId])).slice(0, 6),
          },
        });
        notify(locale === 'bn' ? `${opt.nameBn} আনলক হয়েছে!` : `Unlocked ${opt.name} badge!`);
      },
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={locale === 'bn' ? 'ডিসকর্ড স্টাইল কাস্টমাইজেশন স্টুডিও' : 'Discord Style Customization Studio'}
      className="fixed inset-0 z-[105] bg-black/80 backdrop-blur-xl flex items-center justify-center p-3 sm:p-6 animate-fade-in"
    >
      <div className="w-full max-w-6xl max-h-[92vh] rounded-3xl bg-[#0b0914] border border-white/15 shadow-[0_30px_100px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden animate-modal-in">
        {/* Studio Header */}
        <div className="px-5 sm:px-6 py-4 bg-[#120e1f] border-b border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl soraka-btn-primary flex items-center justify-center shrink-0">
              <Palette className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-xl font-black text-white truncate">
                {locale === 'bn'
                  ? 'ডিসকর্ড স্টাইল UI ও প্রোফাইল কাস্টমাইজার'
                  : 'Discord-Style UI & Profile Studio'}
              </h2>
              <p className="text-xs text-[#9BA1AE] truncate">
                {locale === 'bn'
                  ? 'ছোট অ্যাড দেখে পুরো ওয়েবসাইটের কালার, টেমপ্লেট, প্রোফাইল ইফেক্ট ও ব্যাচ আনলক করুন'
                  : 'Watch a short ad to unlock full website themes, DIY redesigns, animated avatar rings & Discord badges'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/35 text-xs font-bold text-amber-300 flex items-center gap-1.5">
              <Gift className="w-3.5 h-3.5" />
              <span>
                {customization.adsWatchedCount} {locale === 'bn' ? 'টি অ্যাড দেখা হয়েছে' : 'Ads Watched'}
              </span>
            </span>

            <button
              type="button"
              onClick={() => {
                resetCustomizationToDefault();
                notify(locale === 'bn' ? 'ডিফল্ট থিমে ফিরে এসেছে' : 'Reset to Soraka Obsidian default');
              }}
              title="Reset to default"
              className="p-2.5 rounded-xl bg-white/5 hover:bg-white/15 text-[#CBD0DA] hover:text-white transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={closeCustomizationStudio}
              aria-label="Close customization studio"
              className="p-2.5 rounded-xl bg-white/5 hover:bg-white/15 text-[#CBD0DA] hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 sm:px-6 pt-3 bg-[#120e1f]/60 border-b border-white/[0.08] flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
          {[
            {
              id: 'templates' as StudioTabId,
              label: locale === 'bn' ? 'ফুল সাইট টেমপ্লেট (১০টি)' : 'Full UI Templates (10)',
              icon: Sparkles,
            },
            {
              id: 'diy' as StudioTabId,
              label: locale === 'bn' ? 'নিজস্ব ওয়েবসাইট রিডিজাইন (DIY)' : 'DIY Website Designer',
              icon: Sliders,
            },
            {
              id: 'discord' as StudioTabId,
              label: locale === 'bn' ? 'ডিসকর্ড প্রোফাইল, ফ্রেম ও ব্যাচ' : 'Discord Profile, Frames & Badges',
              icon: UserCircle2,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors ${
                  isActive
                    ? 'border-[var(--soraka-accent-2)] text-white'
                    : 'border-transparent text-[#9BA1AE] hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {feedbackToast && (
          <div className="mx-5 sm:mx-6 mt-3 px-4 py-2.5 rounded-xl bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 text-xs font-bold flex items-center gap-2 shrink-0">
            <Check className="w-4 h-4 text-emerald-400" />
            <span>{feedbackToast}</span>
          </div>
        )}

        {/* Studio Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {activeTab === 'templates' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {CUSTOMIZATION_TEMPLATES.map((tpl) => {
                const unlocked = isItemUnlocked(tpl.unlockKey);
                const isActive = customization.siteTheme.templateId === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    style={{ backgroundColor: tpl.siteTheme.surfaceColor }}
                    className={`rounded-2xl border p-4 flex flex-col justify-between gap-4 transition-all ${
                      isActive
                        ? 'border-white ring-2 ring-[var(--soraka-accent)] shadow-lg'
                        : 'border-white/10 hover:border-white/30'
                    }`}
                  >
                    <div className="space-y-3">
                      {/* Mini UI Swatch Preview */}
                      <div
                        style={{ backgroundColor: tpl.siteTheme.bgColor }}
                        className="h-24 rounded-xl border border-white/10 p-3 flex flex-col justify-between overflow-hidden relative"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            style={{ backgroundColor: tpl.siteTheme.accentColor }}
                            className="h-2.5 w-16 rounded-full"
                          />
                          <div className="flex items-center gap-1.5">
                            <span
                              style={{ backgroundColor: tpl.siteTheme.accentSecondaryColor }}
                              className="w-4 h-4 rounded-full"
                            />
                            <span
                              style={{ backgroundColor: tpl.siteTheme.accentTertiaryColor }}
                              className="w-4 h-4 rounded-full"
                            />
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            style={{ backgroundColor: tpl.siteTheme.surfaceAltColor }}
                            className="h-8 flex-1 rounded-lg border border-white/10"
                          />
                          <span
                            style={{
                              background: `linear-gradient(135deg, ${tpl.siteTheme.accentColor}, ${tpl.siteTheme.accentSecondaryColor})`,
                            }}
                            className="h-8 w-20 rounded-lg"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-sm sm:text-base font-extrabold text-white">
                            {locale === 'bn' ? tpl.nameBn : tpl.name}
                          </h3>
                          {isActive ? (
                            <span className="text-[11px] font-bold text-emerald-400">
                              Active
                            </span>
                          ) : !unlocked ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300">
                              <Lock className="w-3 h-3" />
                              <span>Ad Unlock</span>
                            </span>
                          ) : null}
                        </div>
                        <p className="text-xs text-[#9BA1AE] mt-1 leading-relaxed">
                          {locale === 'bn' ? tpl.taglineBn : tpl.tagline}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleTemplateSelect(tpl)}
                      className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                        isActive
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                          : unlocked
                            ? 'bg-white/10 hover:bg-white/20 text-white'
                            : 'soraka-btn-primary text-white'
                      }`}
                    >
                      {unlocked ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>
                            {isActive
                              ? locale === 'bn'
                                ? 'চালু আছে'
                                : 'Currently Active'
                              : locale === 'bn'
                                ? 'পুরো সাইটে চালু করুন'
                                : 'Apply Full Theme'}
                          </span>
                        </>
                      ) : (
                        <>
                          <Gift className="w-3.5 h-3.5" />
                          <span>
                            {locale === 'bn'
                              ? 'অ্যাড দেখে আনলক করুন'
                              : 'Watch Ad to Unlock'}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === 'diy' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-5 rounded-2xl bg-[#130f22] border border-white/10 p-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-bold text-white">
                      {locale === 'bn' ? 'নিজের মতো ওয়েবসাইটের রঙ ও স্টাইল সাজান' : 'Custom Color & Surface Architecture'}
                    </h3>
                    <p className="text-xs text-[#9BA1AE]">
                      {locale === 'bn'
                        ? 'প্রিভিউ দেখে পছন্দ হলে অ্যাড দেখে সম্পূর্ণ সাইটে সেভ করুন।'
                        : 'Fine-tune every palette color, surface gloss, corner radius, glow & typography.'}
                    </p>
                  </div>
                </div>

                {/* Color Pickers */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {[
                    { key: 'bgColor' as const, label: locale === 'bn' ? 'ব্যাকগ্রাউন্ড' : 'Page Background' },
                    { key: 'surfaceColor' as const, label: locale === 'bn' ? 'কার্ড সারফেস' : 'Card Surface' },
                    { key: 'surfaceAltColor' as const, label: locale === 'bn' ? 'নেভবার / হেডার' : 'Alt Surface' },
                    { key: 'accentColor' as const, label: locale === 'bn' ? 'প্রাইমারি অ্যাকসেন্ট' : 'Primary Accent' },
                    { key: 'accentSecondaryColor' as const, label: locale === 'bn' ? 'সেকেন্ডারি গ্র্যাডিয়েন্ট' : 'Gradient Glow' },
                    { key: 'textColor' as const, label: locale === 'bn' ? 'টেক্সট কালার' : 'Foreground Text' },
                  ].map((field) => (
                    <label
                      key={field.key}
                      className="p-3 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="text-xs font-semibold text-white/90 truncate">{field.label}</span>
                      <input
                        type="color"
                        value={diyDraft[field.key]}
                        onChange={(e) =>
                          setDiyDraft((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                            templateId: 'custom',
                          }))
                        }
                        className="w-8 h-8 rounded-lg bg-transparent border-0 cursor-pointer shrink-0"
                      />
                    </label>
                  ))}
                </div>

                {/* Selectors */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <span className="text-xs font-bold text-[#CBD0DA]">
                      {locale === 'bn' ? 'সারফেস স্টাইল' : 'Surface Material'}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {(['obsidian', 'glass', 'amoled', 'midnight', 'sakura-dusk'] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setDiyDraft((p) => ({ ...p, surfaceStyle: s }))}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize ${
                            diyDraft.surfaceStyle === s
                              ? 'bg-white text-black'
                              : 'bg-white/5 text-[#CBD0DA] hover:bg-white/15'
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span className="text-xs font-bold text-[#CBD0DA]">
                      {locale === 'bn' ? 'অ্যাম্বিয়েন্ট ব্যাকড্রপ' : 'Global Ambience'}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {(['none', 'aurora', 'stars', 'cybergrid', 'sakura'] as const).map((amb) => (
                        <button
                          key={amb}
                          type="button"
                          onClick={() => setDiyDraft((p) => ({ ...p, ambienceEffect: amb }))}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize ${
                            diyDraft.ambienceEffect === amb
                              ? 'bg-white text-black'
                              : 'bg-white/5 text-[#CBD0DA] hover:bg-white/15'
                          }`}
                        >
                          {amb}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span className="text-xs font-bold text-[#CBD0DA]">
                      {locale === 'bn' ? 'কর্নার রেডিয়াস' : 'Corner Radius'}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {(['sharp', 'balanced', 'pill'] as const).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setDiyDraft((p) => ({ ...p, radiusPreset: r }))}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize ${
                            diyDraft.radiusPreset === r
                              ? 'bg-white text-black'
                              : 'bg-white/5 text-[#CBD0DA] hover:bg-white/15'
                          }`}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span className="text-xs font-bold text-[#CBD0DA]">
                      {locale === 'bn' ? 'ডিসপ্লে ফন্ট' : 'Display Typography'}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {(['Outfit', 'Plus Jakarta Sans', 'Oswald', 'Playfair Display'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setDiyDraft((p) => ({ ...p, fontDisplay: f }))}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                            diyDraft.fontDisplay === f
                              ? 'bg-white text-black'
                              : 'bg-white/5 text-[#CBD0DA] hover:bg-white/15'
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Live DIY Website Mock Preview + Save CTA */}
              <div className="lg:col-span-5 flex flex-col justify-between gap-4 rounded-2xl bg-[#130f22] border border-white/10 p-5">
                <div className="space-y-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#9BA1AE]">
                    {locale === 'bn' ? 'লাইভ প্রিভিউ' : 'Live Theme Preview'}
                  </span>
                  <div
                    style={{
                      backgroundColor: diyDraft.bgColor,
                      color: diyDraft.textColor,
                      borderRadius:
                        diyDraft.radiusPreset === 'sharp'
                          ? '0.5rem'
                          : diyDraft.radiusPreset === 'pill'
                            ? '1.5rem'
                            : '1rem',
                    }}
                    className="p-4 border border-white/15 space-y-4 shadow-2xl"
                  >
                    <div
                      style={{ backgroundColor: diyDraft.surfaceColor }}
                      className="p-3 rounded-xl border border-white/10 flex items-center justify-between"
                    >
                      <span style={{ fontFamily: diyDraft.fontDisplay }} className="font-black text-sm">
                        soraka.tv
                      </span>
                      <span
                        style={{
                          background: `linear-gradient(135deg, ${diyDraft.accentColor}, ${diyDraft.accentSecondaryColor})`,
                        }}
                        className="px-3 py-1 rounded-lg text-[11px] font-bold text-white"
                      >
                        Watch Now
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div
                        style={{ backgroundColor: diyDraft.surfaceColor }}
                        className="p-3 rounded-xl border border-white/10 space-y-2"
                      >
                        <div
                          style={{ backgroundColor: diyDraft.surfaceAltColor }}
                          className="h-16 rounded-lg"
                        />
                        <p className="text-xs font-bold truncate">Anime Spotlight</p>
                        <p style={{ color: diyDraft.accentColor }} className="text-[11px] font-bold">
                          HD Stream
                        </p>
                      </div>
                      <div
                        style={{ backgroundColor: diyDraft.surfaceColor }}
                        className="p-3 rounded-xl border border-white/10 space-y-2"
                      >
                        <div
                          style={{ backgroundColor: diyDraft.surfaceAltColor }}
                          className="h-16 rounded-lg"
                        />
                        <p className="text-xs font-bold truncate">Discord Profile</p>
                        <p style={{ color: diyDraft.accentSecondaryColor }} className="text-[11px] font-bold">
                          Custom Nitro
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSaveDiyTheme}
                  className="w-full py-3.5 px-4 rounded-xl soraka-btn-primary text-xs sm:text-sm font-black flex items-center justify-center gap-2"
                >
                  {diyUnlocked ? <Check className="w-4 h-4" /> : <Gift className="w-4 h-4" />}
                  <span>
                    {diyUnlocked
                      ? locale === 'bn'
                        ? 'আমার ডিজাইন সেভ ও চালু করুন'
                        : 'Apply My Custom Website Design'
                      : locale === 'bn'
                        ? 'অ্যাড দেখে নিজস্ব ডিজাইন চালু করুন'
                        : 'Watch Ad & Publish DIY Redesign'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'discord' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Live Discord Card Preview + Identity Form */}
              <div className="lg:col-span-5 space-y-5">
                <DiscordProfileCard
                  displayName={user?.displayName || profile.displayName || 'Otaku Member'}
                  usernameHandle={user?.email ? `@${user.email.split('@')[0]}` : '@soraka_guest'}
                  avatarUrl={profile.photoUrl || user?.photoURL || ''}
                  bannerImageUrl={profile.bannerUrl}
                  discordProfile={customization.discordProfile}
                  tierLabel={subscription.tier.toUpperCase()}
                  compact
                />

                <div className="rounded-2xl bg-[#130f22] border border-white/10 p-4 space-y-3">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#9BA1AE]">
                    {locale === 'bn' ? 'নাইট্রো কার্ড কালার ও স্ট্যাটাস' : 'Nitro Card Gradient & Status'}
                  </p>

                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="p-2.5 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between text-xs cursor-pointer">
                      <span>Card Top</span>
                      <input
                        type="color"
                        value={customization.discordProfile.cardPrimaryColor}
                        onChange={(e) =>
                          updateDiyCustomization({
                            discordProfile: { cardPrimaryColor: e.target.value },
                          })
                        }
                        className="w-7 h-7 bg-transparent border-0 cursor-pointer"
                      />
                    </label>
                    <label className="p-2.5 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between text-xs cursor-pointer">
                      <span>Card Accent</span>
                      <input
                        type="color"
                        value={customization.discordProfile.cardAccentColor}
                        onChange={(e) =>
                          updateDiyCustomization({
                            discordProfile: { cardAccentColor: e.target.value },
                          })
                        }
                        className="w-7 h-7 bg-transparent border-0 cursor-pointer"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {(['online', 'idle', 'dnd', 'invisible'] as DiscordPresenceStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => updateDiyCustomization({ discordProfile: { presenceStatus: st } })}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize ${
                          customization.discordProfile.presenceStatus === st
                            ? 'bg-white text-black'
                            : 'bg-white/5 text-[#CBD0DA]'
                        }`}
                      >
                        {st === 'dnd' ? 'DND' : st}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    <input
                      type="text"
                      maxLength={4}
                      value={customization.discordProfile.statusEmoji}
                      onChange={(e) =>
                        updateDiyCustomization({ discordProfile: { statusEmoji: e.target.value } })
                      }
                      aria-label="Status emoji"
                      className="px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-center text-sm text-white"
                    />
                    <input
                      type="text"
                      maxLength={60}
                      placeholder="Custom Discord status..."
                      value={customization.discordProfile.statusText}
                      onChange={(e) =>
                        updateDiyCustomization({ discordProfile: { statusText: e.target.value } })
                      }
                      aria-label="Custom status text"
                      className="col-span-3 px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white"
                    />
                  </div>

                  <input
                    type="text"
                    maxLength={28}
                    placeholder="Pronouns / Tag (e.g. She/Her, Otaku)"
                    value={customization.discordProfile.pronouns}
                    onChange={(e) =>
                      updateDiyCustomization({ discordProfile: { pronouns: e.target.value } })
                    }
                    aria-label="Pronouns"
                    className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white"
                  />

                  <textarea
                    rows={2}
                    maxLength={220}
                    placeholder="About Me bio..."
                    value={customization.discordProfile.bio}
                    onChange={(e) =>
                      updateDiyCustomization({ discordProfile: { bio: e.target.value } })
                    }
                    aria-label="About me bio"
                    className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white resize-none"
                  />
                </div>
              </div>

              {/* Decorations, Profile Effects & Collectible Badges */}
              <div className="lg:col-span-7 space-y-6">
                {/* Avatar Decorations */}
                <div className="space-y-3">
                  <h3 className="font-display text-sm sm:text-base font-bold text-white">
                    {locale === 'bn' ? 'অ্যাভাটার ডেকোরেশন ফ্রেম' : 'Animated Avatar Decorations'}
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {AVATAR_DECORATION_OPTIONS.map((opt) => {
                      const unlocked = isItemUnlocked(opt.unlockKey);
                      const active = customization.discordProfile.avatarDecoration === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleSelectDecoration(opt)}
                          className={`p-3 rounded-xl border text-left space-y-2 transition-all ${
                            active
                              ? 'bg-white/15 border-white'
                              : 'bg-[#130f22] border-white/10 hover:border-white/30'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              style={{ background: opt.previewRing }}
                              className="w-8 h-8 rounded-full border border-white/25 shrink-0"
                            />
                            {!unlocked ? (
                              <span className="text-[10px] font-bold text-amber-300 flex items-center gap-1">
                                <Lock className="w-3 h-3" /> Ad
                              </span>
                            ) : active ? (
                              <Check className="w-4 h-4 text-emerald-400" />
                            ) : null}
                          </div>
                          <p className="text-xs font-bold text-white truncate">
                            {locale === 'bn' ? opt.nameBn : opt.name}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Profile Effects */}
                <div className="space-y-3">
                  <h3 className="font-display text-sm sm:text-base font-bold text-white">
                    {locale === 'bn' ? 'অ্যানিমেটেড প্রোফাইল কার্ড ইফেক্ট' : 'Animated Card Effects'}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {PROFILE_EFFECT_OPTIONS.map((fx) => {
                      const unlocked = isItemUnlocked(fx.unlockKey);
                      const active = customization.discordProfile.profileEffect === fx.id;
                      return (
                        <button
                          key={fx.id}
                          type="button"
                          onClick={() => handleSelectEffect(fx)}
                          className={`p-3 rounded-xl border text-left flex items-center justify-between gap-3 transition-all ${
                            active
                              ? 'bg-white/15 border-white'
                              : 'bg-[#130f22] border-white/10 hover:border-white/30'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate">
                              {locale === 'bn' ? fx.nameBn : fx.name}
                            </p>
                            <p className="text-[11px] text-[#9BA1AE] truncate">{fx.description}</p>
                          </div>
                          {!unlocked ? (
                            <span className="px-2 py-1 rounded-lg bg-amber-500/20 text-amber-300 text-[10px] font-bold shrink-0">
                              Ad Unlock
                            </span>
                          ) : active ? (
                            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Collectible Badges */}
                <div className="space-y-3">
                  <h3 className="font-display text-sm sm:text-base font-bold text-white flex items-center gap-2">
                    <Award className="w-4 h-4 text-amber-400" />
                    <span>{locale === 'bn' ? 'কালেক্টিবল ডিসকর্ড ব্যাচ' : 'Collectible Profile Badges'}</span>
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {PROFILE_BADGE_OPTIONS.map((badge) => {
                      const unlocked = isItemUnlocked(badge.unlockKey);
                      const equipped = customization.discordProfile.badges.includes(badge.id);
                      return (
                        <button
                          key={badge.id}
                          type="button"
                          onClick={() => handleToggleBadge(badge.id)}
                          className={`p-3 rounded-xl border text-left space-y-1.5 transition-all ${
                            equipped
                              ? 'bg-white/15 border-white'
                              : 'bg-[#130f22] border-white/10 hover:border-white/30'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span
                              style={{ color: badge.accent }}
                              className="text-xs font-black truncate"
                            >
                              {locale === 'bn' ? badge.nameBn : badge.name}
                            </span>
                            {!unlocked ? (
                              <Lock className="w-3 h-3 text-amber-300 shrink-0" />
                            ) : equipped ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            ) : null}
                          </div>
                          <p className="text-[10px] text-[#9BA1AE] line-clamp-2">
                            {badge.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
