import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
  Check,
  Copy,
  Crown,
  Download,
  Eye,
  Gift,
  Image as ImageIcon,
  Lock,
  Palette,
  RotateCcw,
  Save,
  Shuffle,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  Upload,
  UserCircle2,
  Volume2,
  VolumeX,
  Wallpaper,
  X,
} from 'lucide-react';
import {
  AVATAR_DECORATION_OPTIONS,
  CUSTOMIZATION_TEMPLATES,
  PROFILE_BADGE_OPTIONS,
  PROFILE_EFFECT_OPTIONS,
  UI_FONT_OPTIONS,
  type DiscordPresenceStatus,
  type ProfileBadgeId,
  type SiteThemeConfig,
  type UiAmbienceEffect,
  type UiCardDensity,
  type UiFontFamily,
  type UiFontScale,
  type UiGlowIntensity,
  type UiNavbarStyle,
  type UiRadiusPreset,
  type UiSurfaceStyle,
} from '../data/customizationTemplates';
import {
  exportThemeConfigJson,
  generateRandomAnimeTheme,
  getFontCssStack,
  importThemeConfigJson,
  loadGoogleFontFamily,
} from '../utils/customization';
import { useI18n } from '../context/I18nContext';
import { usePlatform, type StudioTabId } from '../context/PlatformContext';
import { DiscordProfileCard } from './DiscordProfileCard';
import { InfiniteAnimeMediaPicker } from './InfiniteAnimeMediaPicker';
import {
  UI_SOUND_PACKS,
  playUiSound,
  uiSoundEngine,
  type UiSoundSettings,
} from '../utils/soundFx';

export function CustomizationStudioModal() {
  const { locale } = useI18n();
  const {
    user,
    profile,
    subscription,
    customization,
    isAdFreeUser,
    studioModalState,
    closeCustomizationStudio,
    requestAdUnlock,
    applyCustomizationTemplate,
    updateDiyCustomization,
    resetCustomizationToDefault,
    setPreviewSiteTheme,
    saveCustomThemePreset,
    deleteCustomThemePreset,
    updateProfilePrefs,
    isItemUnlocked,
  } = usePlatform();

  const [activeTab, setActiveTab] = useState<StudioTabId>(studioModalState.initialTab);
  const [diyDraft, setDiyDraft] = useState<SiteThemeConfig>(customization.siteTheme);
  const [liveSitePreview, setLiveSitePreview] = useState(true);
  const [mediaSubTab, setMediaSubTab] = useState<'avatar' | 'banner'>('avatar');
  const [fontPickerTarget, setFontPickerTarget] = useState<'display' | 'body'>('display');
  const [presetNameInput, setPresetNameInput] = useState('');
  const [showImportExport, setShowImportExport] = useState(false);
  const [importJsonText, setImportJsonText] = useState('');
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);
  const [soundFxState, setSoundFxState] = useState<UiSoundSettings>(() =>
    uiSoundEngine.getSettings()
  );

  useEffect(() => {
    return uiSoundEngine.subscribe(setSoundFxState);
  }, []);

  // Sync draft when studio opens
  useEffect(() => {
    if (studioModalState.isOpen) {
      setActiveTab(studioModalState.initialTab);
      setDiyDraft(customization.siteTheme);
      playUiSound('open');
    }
  }, [studioModalState.initialTab, studioModalState.isOpen, customization.siteTheme]);

  // Lock body scroll & Escape key close while open (prevents background scroll drift)
  useEffect(() => {
    if (!studioModalState.isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeCustomizationStudio();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [closeCustomizationStudio, studioModalState.isOpen]);

  // Live whole-app preview while editing inside DIY tab
  useEffect(() => {
    if (!studioModalState.isOpen) {
      setPreviewSiteTheme(null);
      return;
    }
    if (activeTab === 'diy' && liveSitePreview) {
      setPreviewSiteTheme(diyDraft);
    } else {
      setPreviewSiteTheme(null);
    }
  }, [activeTab, diyDraft, liveSitePreview, setPreviewSiteTheme, studioModalState.isOpen]);

  // Preload Google Fonts when DIY tab opens so users see true font previews
  useEffect(() => {
    if (!studioModalState.isOpen || activeTab !== 'diy') return;
    for (const font of UI_FONT_OPTIONS) {
      loadGoogleFontFamily(font.id);
    }
  }, [activeTab, studioModalState.isOpen]);

  if (!studioModalState.isOpen || typeof document === 'undefined') return null;

  const notify = (msg: string) => {
    setFeedbackToast(msg);
    window.setTimeout(() => {
      setFeedbackToast((prev) => (prev === msg ? null : prev));
    }, 2800);
  };

  const patchDiy = (patch: Partial<SiteThemeConfig>) => {
    playUiSound('click');
    setDiyDraft((prev) => ({
      ...prev,
      ...patch,
      templateId: patch.templateId || 'custom',
    }));
  };

  const handleTemplateSelect = (tpl: (typeof CUSTOMIZATION_TEMPLATES)[number]) => {
    if (isItemUnlocked(tpl.unlockKey)) {
      playUiSound('success');
      setPreviewSiteTheme(null);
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
        playUiSound('success');
        setPreviewSiteTheme(null);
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

  const handleSaveDiyTheme = () => {
    playUiSound('success');
    setPreviewSiteTheme(null);
    updateDiyCustomization({ siteTheme: { ...diyDraft, templateId: 'custom' } });
    notify(
      locale === 'bn'
        ? 'আপনার নিজস্ব থিম, ফন্ট ও লেআউট সম্পূর্ণ সাইটে সেভ হয়েছে!'
        : 'Your custom theme, fonts & layout are now live across the entire app!'
    );
  };

  const handleSurpriseTheme = () => {
    playUiSound('sparkle');
    const next = generateRandomAnimeTheme(diyDraft);
    loadGoogleFontFamily(next.fontDisplay);
    loadGoogleFontFamily(next.fontBody);
    setDiyDraft(next);
    notify(
      locale === 'bn'
        ? 'নতুন সারপ্রাইজ অ্যানিমে থিম তৈরি হয়েছে! পছন্দ হলে সেভ করুন।'
        : 'Generated a fresh surprise anime theme! Click Save to keep it.'
    );
  };

  const handleSavePreset = () => {
    const clean = presetNameInput.trim();
    if (!clean) {
      notify(locale === 'bn' ? 'প্রিসেটের একটি নাম লিখুন।' : 'Enter a preset name first.');
      return;
    }
    saveCustomThemePreset(clean, diyDraft);
    setPresetNameInput('');
    notify(
      locale === 'bn'
        ? `"${clean}" প্রিসেট সেভ করা হয়েছে!`
        : `Saved custom preset "${clean}"!`
    );
  };

  const handleCopyThemeJson = async () => {
    const json = exportThemeConfigJson(diyDraft);
    try {
      await navigator.clipboard.writeText(json);
      notify(
        locale === 'bn'
          ? 'থিম JSON কপি হয়েছে! বন্ধুদের সাথে শেয়ার করতে পারবেন।'
          : 'Theme JSON copied to clipboard! Share it with anyone.'
      );
    } catch {
      setImportJsonText(json);
      setShowImportExport(true);
      notify(locale === 'bn' ? 'নিচে থেকে থিম JSON কপি করুন।' : 'Copy the Theme JSON below.');
    }
  };

  const handleImportThemeJson = () => {
    const parsed = importThemeConfigJson(importJsonText);
    if (!parsed) {
      notify(
        locale === 'bn'
          ? 'সঠিক থিম JSON দিন।'
          : 'Invalid theme JSON. Please check and try again.'
      );
      return;
    }
    setDiyDraft(parsed);
    updateDiyCustomization({ siteTheme: parsed });
    setImportJsonText('');
    setShowImportExport(false);
    notify(
      locale === 'bn'
        ? 'থিম সফলভাবে ইমপোর্ট ও চালু হয়েছে!'
        : 'Imported & applied custom theme across the entire app!'
    );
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

  const savedPresets = customization.savedPresets || [];
  const activeFontValue: UiFontFamily =
    fontPickerTarget === 'display' ? diyDraft.fontDisplay : diyDraft.fontBody;

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={locale === 'bn' ? 'সম্পূর্ণ সাইট কাস্টমাইজেশন স্টুডিও' : 'Whole-App Customization Studio'}
      onClick={closeCustomizationStudio}
      className="fixed inset-0 z-[99995] bg-black/75 backdrop-blur-xl flex items-center justify-center p-2.5 sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl h-[92vh] max-h-[92vh] rounded-3xl bg-[#0b0914] border border-white/15 shadow-[0_30px_100px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden animate-modal-in"
      >
        {/* Studio Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[#120e1f] border-b border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl soraka-btn-primary flex items-center justify-center shrink-0">
              <Palette className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-xl font-black text-white truncate">
                {locale === 'bn'
                  ? 'কাস্টমাইজেশন স্টুডিও • থিম, ফন্ট ও ইনফাইনাইট অ্যানিমে মিডিয়া'
                  : 'Customization Studio · Whole-App Themes, 18 Fonts & Infinite Art'}
              </h2>
              <p className="text-[11px] sm:text-xs text-[#9BA1AE] truncate">
                {locale === 'bn'
                  ? 'সম্পূর্ণ সাইটের রঙ, ১৮টি বাংলা/ইংরেজি ফন্ট, ওয়ালপেপার এবং আনলিমিটেড অ্যানিমে প্রোফাইল পিকচার ও ব্যানার সাজান — PFP বদলাতে কোনো অ্যাড নেই'
                  : 'Transform every color, 18 English/Bengali fonts, wallpaper, and infinite anime PFPs & banners — zero ads for PFP or DIY themes'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isAdFreeUser ? (
              <span className="hidden sm:inline-flex px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-xs font-bold text-emerald-300 items-center gap-1.5">
                <Crown className="w-3.5 h-3.5 text-amber-300" />
                <span>{locale === 'bn' ? '১০০% অ্যাড-ফ্রি' : '100% Ad-Free'}</span>
              </span>
            ) : (
              <span className="hidden sm:inline-flex px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/35 text-xs font-bold text-amber-300 items-center gap-1.5">
                <Gift className="w-3.5 h-3.5" />
                <span>
                  {customization.adsWatchedCount} {locale === 'bn' ? 'অ্যাড' : 'Ads'}
                </span>
              </span>
            )}

            <button
              type="button"
              onClick={() => {
                resetCustomizationToDefault();
                notify(locale === 'bn' ? 'ডিফল্ট থিমে ফিরে এসেছে' : 'Reset to Soraka Obsidian default');
              }}
              title={locale === 'bn' ? 'ডিফল্ট রিসেট করুন' : 'Reset to default'}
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
        <div className="px-4 sm:px-6 pt-2.5 bg-[#120e1f]/70 border-b border-white/[0.08] flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar shrink-0">
          {[
            {
              id: 'templates' as StudioTabId,
              label: locale === 'bn' ? 'ফুল সাইট টেমপ্লেট (১০)' : 'Site Themes (10)',
              icon: Sparkles,
            },
            {
              id: 'diy' as StudioTabId,
              label: locale === 'bn' ? 'DIY থিম, ১৮ ফন্ট ও ওয়ালপেপার' : 'DIY Theme, 18 Fonts & Layout',
              icon: Sliders,
            },
            {
              id: 'media' as StudioTabId,
              label: locale === 'bn' ? 'ইনফাইনাইট অ্যানিমে PFP ও ব্যানার' : 'Infinite Anime PFP & Banners',
              icon: ImageIcon,
            },
            {
              id: 'discord' as StudioTabId,
              label: locale === 'bn' ? 'ডিসকর্ড প্রোফাইল ও ফ্রেম' : 'Discord Profile & Frames',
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
                className={`px-3.5 sm:px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors ${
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
          <div className="mx-4 sm:mx-6 mt-3 px-4 py-2.5 rounded-xl bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 text-xs font-bold flex items-center gap-2 shrink-0">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{feedbackToast}</span>
          </div>
        )}

        {/* Studio Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {/* TAB 1: FULL SITE TEMPLATES */}
          {activeTab === 'templates' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {CUSTOMIZATION_TEMPLATES.map((tpl) => {
                const unlocked = isItemUnlocked(tpl.unlockKey);
                const isActive = customization.siteTheme.templateId === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    style={{ backgroundColor: tpl.siteTheme.surfaceColor }}
                    className={`soraka-swatch-preserve rounded-2xl border p-4 flex flex-col justify-between gap-4 transition-all ${
                      isActive
                        ? 'border-white ring-2 ring-white/60 shadow-lg'
                        : 'border-white/10 hover:border-white/30'
                    }`}
                  >
                    <div className="space-y-3">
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
                            className="h-8 flex-1 rounded-lg border border-white/10 px-2 flex items-center text-[10px] font-bold"
                          >
                            <span
                              style={{
                                color: tpl.siteTheme.textColor,
                                fontFamily: getFontCssStack(tpl.siteTheme.fontDisplay),
                              }}
                              className="truncate"
                            >
                              {tpl.siteTheme.fontDisplay}
                            </span>
                          </span>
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
                            <span className="text-[11px] font-bold text-emerald-400">Active</span>
                          ) : !unlocked ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300">
                              <Lock className="w-3 h-3" />
                              <span>Ad</span>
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
                      style={
                        isActive
                          ? undefined
                          : unlocked
                            ? { backgroundColor: 'rgba(255,255,255,0.1)' }
                            : {
                                background: `linear-gradient(135deg, ${tpl.siteTheme.accentColor}, ${tpl.siteTheme.accentSecondaryColor})`,
                              }
                      }
                      className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                        isActive
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                          : 'text-white hover:brightness-110'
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
                                : 'Apply Full Site Theme'}
                          </span>
                        </>
                      ) : (
                        <>
                          <Gift className="w-3.5 h-3.5" />
                          <span>
                            {locale === 'bn' ? 'অ্যাড দেখে আনলক করুন' : 'Watch Ad to Unlock'}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 2: WHOLE-APP DIY THEME, 18 FONTS, WALLPAPER, LAYOUT & PRESETS */}
          {activeTab === 'diy' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left Column: All Controls */}
              <div className="lg:col-span-8 space-y-5">
                {/* Action Ribbon: Live Preview + Surprise Theme + Export/Import */}
                <div className="rounded-2xl bg-[#130f22] border border-white/10 p-4 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSurpriseTheme}
                      className="px-3.5 py-2 rounded-xl soraka-btn-primary text-xs font-extrabold flex items-center gap-1.5"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      <span>{locale === 'bn' ? 'সারপ্রাইজ থিম' : 'Surprise Theme'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setLiveSitePreview((prev) => !prev)}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors ${
                        liveSitePreview
                          ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                          : 'bg-white/5 border-white/15 text-[#CBD0DA]'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>
                        {locale === 'bn'
                          ? liveSitePreview
                            ? 'লাইভ প্রিভিউ চালু'
                            : 'লাইভ প্রিভিউ বন্ধ'
                          : liveSitePreview
                            ? 'Live Site Preview: ON'
                            : 'Live Site Preview: OFF'}
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyThemeJson()}
                      className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-xs font-bold text-white flex items-center gap-1.5"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{locale === 'bn' ? 'এক্সপোর্ট' : 'Export'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowImportExport((prev) => !prev)}
                      className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-xs font-bold text-white flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{locale === 'bn' ? 'ইমপোর্ট' : 'Import'}</span>
                    </button>
                  </div>
                </div>

                {showImportExport && (
                  <div className="rounded-2xl bg-[#130f22] border border-white/15 p-4 space-y-2.5">
                    <p className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Download className="w-3.5 h-3.5 text-[var(--soraka-accent-2)]" />
                      <span>
                        {locale === 'bn'
                          ? 'থিম JSON পেস্ট করে ইমপোর্ট করুন'
                          : 'Paste Theme JSON to Import'}
                      </span>
                    </p>
                    <textarea
                      rows={3}
                      value={importJsonText}
                      onChange={(e) => setImportJsonText(e.target.value)}
                      placeholder='{"siteTheme": { "bgColor": "#05080f", ... }}'
                      className="w-full p-3 rounded-xl bg-black/50 border border-white/15 text-xs font-mono text-white outline-none resize-none"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowImportExport(false)}
                        className="px-3 py-1.5 rounded-lg bg-white/5 text-xs font-bold text-[#CBD0DA]"
                      >
                        {locale === 'bn' ? 'বাতিল' : 'Cancel'}
                      </button>
                      <button
                        type="button"
                        onClick={handleImportThemeJson}
                        className="px-4 py-1.5 rounded-lg soraka-btn-primary text-xs font-bold"
                      >
                        {locale === 'bn' ? 'ইমপোর্ট ও চালু করুন' : 'Import & Apply'}
                      </button>
                    </div>
                  </div>
                )}

                {/* 8 Whole-App Color Pickers */}
                <div className="rounded-2xl bg-[#130f22] border border-white/10 p-4 sm:p-5 space-y-3.5">
                  <div>
                    <h3 className="font-display text-sm sm:text-base font-bold text-white">
                      {locale === 'bn'
                        ? 'সম্পূর্ণ ওয়েবসাইটের কালার প্যালেট (৮টি কালার)'
                        : 'Full Website Color Palette (8 Live Channels)'}
                    </h3>
                    <p className="text-xs text-[#9BA1AE]">
                      {locale === 'bn'
                        ? 'যেকোনো কালার বদলালেই নেভবার, কার্ড, বাটন, বর্ডার ও ব্যাকগ্রাউন্ড সাথে সাথে পুরো অ্যাপে বদলে যাবে।'
                        : 'Every color updates the navbar, cards, gradients, borders, badges, and buttons across the entire app.'}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {[
                      { key: 'bgColor' as const, label: locale === 'bn' ? 'মূল ব্যাকগ্রাউন্ড' : 'Canvas BG' },
                      { key: 'surfaceColor' as const, label: locale === 'bn' ? 'কার্ড সারফেস' : 'Card Surface' },
                      { key: 'surfaceAltColor' as const, label: locale === 'bn' ? 'সেকেন্ডারি কার্ড' : 'Alt Surface' },
                      { key: 'accentColor' as const, label: locale === 'bn' ? 'প্রাইমারি অ্যাকসেন্ট' : 'Primary Accent' },
                      { key: 'accentSecondaryColor' as const, label: locale === 'bn' ? 'সেকেন্ডারি গ্লো' : 'Secondary Glow' },
                      { key: 'accentTertiaryColor' as const, label: locale === 'bn' ? 'থার্ড গ্র্যাডিয়েন্ট' : 'Tertiary Tint' },
                      { key: 'textColor' as const, label: locale === 'bn' ? 'মেইন টেক্সট' : 'Main Text' },
                      { key: 'mutedTextColor' as const, label: locale === 'bn' ? 'সাব টেক্সট' : 'Muted Text' },
                    ].map((field) => (
                      <label
                        key={field.key}
                        className="p-2.5 rounded-xl bg-black/45 border border-white/10 hover:border-white/25 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                      >
                        <div className="min-w-0">
                          <span className="block text-[11px] font-bold text-white truncate">
                            {field.label}
                          </span>
                          <span className="block text-[10px] font-mono text-[#9BA1AE] uppercase">
                            {diyDraft[field.key]}
                          </span>
                        </div>
                        <input
                          type="color"
                          value={diyDraft[field.key]}
                          onChange={(e) => patchDiy({ [field.key]: e.target.value })}
                          className="w-8 h-8 rounded-lg bg-transparent border-0 cursor-pointer shrink-0"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {/* 18 Fonts Studio (Display + Body, English + Bengali) */}
                <div className="rounded-2xl bg-[#130f22] border border-white/10 p-4 sm:p-5 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Type className="w-4 h-4 text-[var(--soraka-accent-2)]" />
                      <h3 className="font-display text-sm sm:text-base font-bold text-white">
                        {locale === 'bn'
                          ? '১৮টি প্রিমিয়াম ফন্ট (বাংলা ও ইংরেজি)'
                          : '18 Premium Fonts (English & Bengali)'}
                      </h3>
                    </div>

                    <div className="flex items-center gap-1 p-1 rounded-xl bg-black/50 border border-white/10">
                      <button
                        type="button"
                        onClick={() => setFontPickerTarget('display')}
                        className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                          fontPickerTarget === 'display'
                            ? 'bg-white text-black'
                            : 'text-[#CBD0DA] hover:text-white'
                        }`}
                      >
                        {locale === 'bn' ? `হেডিং: ${diyDraft.fontDisplay}` : `Heading: ${diyDraft.fontDisplay}`}
                      </button>
                      <button
                        type="button"
                        onClick={() => setFontPickerTarget('body')}
                        className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                          fontPickerTarget === 'body'
                            ? 'bg-white text-black'
                            : 'text-[#CBD0DA] hover:text-white'
                        }`}
                      >
                        {locale === 'bn' ? `বডি: ${diyDraft.fontBody}` : `Body: ${diyDraft.fontBody}`}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-60 overflow-y-auto pr-1">
                    {UI_FONT_OPTIONS.map((font) => {
                      const isSelected = activeFontValue === font.id;
                      return (
                        <button
                          key={font.id}
                          type="button"
                          onClick={() => {
                            loadGoogleFontFamily(font.id);
                            if (fontPickerTarget === 'display') {
                              patchDiy({ fontDisplay: font.id });
                            } else {
                              patchDiy({ fontBody: font.id });
                            }
                          }}
                          className={`p-2.5 rounded-xl border text-left transition-all ${
                            isSelected
                              ? 'bg-white/15 border-white ring-1 ring-white/50'
                              : 'bg-black/35 border-white/10 hover:border-white/30'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-bold text-white truncate">
                              {locale === 'bn' ? font.labelBn : font.label}
                            </span>
                            {isSelected && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                          </div>
                          <p
                            style={{ fontFamily: font.cssStack }}
                            className="text-xs text-[#CBD0DA] truncate mt-1"
                          >
                            {font.sampleText}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Surface, Ambience, Radius, Glow, Scale, Density, Navbar & Comfort */}
                <div className="rounded-2xl bg-[#130f22] border border-white/10 p-4 sm:p-5 space-y-4">
                  <h3 className="font-display text-sm sm:text-base font-bold text-white">
                    {locale === 'bn'
                      ? 'সারফেস, অ্যানিমেশন, লেআউট ও আই-কমফোর্ট'
                      : 'Surface, Ambience, Layout & Eye Comfort'}
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <span className="text-xs font-bold text-[#CBD0DA]">
                        {locale === 'bn' ? 'সারফেস স্টাইল' : 'Surface Material'}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {(['obsidian', 'glass', 'amoled', 'midnight', 'sakura-dusk'] as UiSurfaceStyle[]).map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => patchDiy({ surfaceStyle: s })}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold capitalize ${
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

                    <div className="space-y-1.5">
                      <span className="text-xs font-bold text-[#CBD0DA]">
                        {locale === 'bn' ? 'গ্লোবাল অ্যাম্বিয়েন্ট ইফেক্ট (৭টি)' : 'Global Ambience (7)'}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {(['none', 'aurora', 'stars', 'cybergrid', 'sakura', 'embers', 'rain'] as UiAmbienceEffect[]).map((amb) => (
                          <button
                            key={amb}
                            type="button"
                            onClick={() => patchDiy({ ambienceEffect: amb })}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold capitalize ${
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

                    <div className="space-y-1.5">
                      <span className="text-xs font-bold text-[#CBD0DA]">
                        {locale === 'bn' ? 'কর্নার রেডিয়াস' : 'Corner Radius'}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {(['sharp', 'balanced', 'pill'] as UiRadiusPreset[]).map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => patchDiy({ radiusPreset: r })}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold capitalize ${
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

                    <div className="space-y-1.5">
                      <span className="text-xs font-bold text-[#CBD0DA]">
                        {locale === 'bn' ? 'গ্লো ইনটেনসিটি' : 'Neon Glow Intensity'}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {(['subtle', 'vivid', 'hyper'] as UiGlowIntensity[]).map((g) => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => patchDiy({ glowIntensity: g })}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold capitalize ${
                              diyDraft.glowIntensity === g
                                ? 'bg-white text-black'
                                : 'bg-white/5 text-[#CBD0DA] hover:bg-white/15'
                            }`}
                          >
                            {g}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-xs font-bold text-[#CBD0DA]">
                        {locale === 'bn' ? 'ফন্ট সাইজ স্কেল' : 'Font Size Scale'}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {(['compact', 'normal', 'large'] as UiFontScale[]).map((sc) => (
                          <button
                            key={sc}
                            type="button"
                            onClick={() => patchDiy({ fontScale: sc })}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold capitalize ${
                              diyDraft.fontScale === sc
                                ? 'bg-white text-black'
                                : 'bg-white/5 text-[#CBD0DA] hover:bg-white/15'
                            }`}
                          >
                            {sc}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-xs font-bold text-[#CBD0DA]">
                        {locale === 'bn' ? 'নেভবার ও কার্ড ডেনসিটি' : 'Navbar & Card Density'}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {(['classic', 'floating', 'minimal'] as UiNavbarStyle[]).map((nav) => (
                          <button
                            key={nav}
                            type="button"
                            onClick={() => patchDiy({ navbarStyle: nav })}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold capitalize ${
                              diyDraft.navbarStyle === nav
                                ? 'bg-white text-black'
                                : 'bg-white/5 text-[#CBD0DA] hover:bg-white/15'
                            }`}
                          >
                            Nav: {nav}
                          </button>
                        ))}
                        {(['compact', 'cozy', 'cinematic'] as UiCardDensity[]).map((den) => (
                          <button
                            key={den}
                            type="button"
                            onClick={() => patchDiy({ cardDensity: den })}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold capitalize ${
                              diyDraft.cardDensity === den
                                ? 'bg-white text-black'
                                : 'bg-white/5 text-[#CBD0DA] hover:bg-white/15'
                            }`}
                          >
                            {den}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Sliders: Glass Blur, Eye Comfort Warmth, Reduce Motion */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-white/[0.08]">
                    <label className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-bold text-[#CBD0DA]">
                        <span>{locale === 'bn' ? 'গ্লাস ব্লার' : 'Glass Blur'}</span>
                        <span className="font-mono text-white">{diyDraft.glassBlur}px</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={32}
                        value={diyDraft.glassBlur}
                        onChange={(e) => patchDiy({ glassBlur: Number(e.target.value) })}
                        className="w-full accent-[var(--soraka-accent)]"
                      />
                    </label>

                    <label className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-bold text-[#CBD0DA]">
                        <span>{locale === 'bn' ? 'আই-কমফোর্ট ওয়ার্মথ' : 'Eye Comfort Warmth'}</span>
                        <span className="font-mono text-white">{diyDraft.eyeComfortWarmth}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={40}
                        value={diyDraft.eyeComfortWarmth}
                        onChange={(e) => patchDiy({ eyeComfortWarmth: Number(e.target.value) })}
                        className="w-full accent-amber-400"
                      />
                    </label>

                    <div className="flex items-center justify-between p-2.5 rounded-xl bg-black/35 border border-white/10">
                      <span className="text-[11px] font-bold text-[#CBD0DA]">
                        {locale === 'bn' ? 'রিডিউস মোশন' : 'Reduce Motion'}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={diyDraft.reduceMotion}
                        onClick={() => patchDiy({ reduceMotion: !diyDraft.reduceMotion })}
                        className={`w-11 h-6 rounded-full transition-colors p-0.5 ${
                          diyDraft.reduceMotion ? 'bg-emerald-500' : 'bg-white/20'
                        }`}
                      >
                        <span
                          className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                            diyDraft.reduceMotion ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Interactive UI Sound Effects Studio */}
                <div className="rounded-2xl bg-[#130f22] border border-white/10 p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {soundFxState.enabled ? (
                        <Volume2 className="w-4 h-4 text-[var(--soraka-accent-2)]" />
                      ) : (
                        <VolumeX className="w-4 h-4 text-[#9BA1AE]" />
                      )}
                      <div>
                        <h3 className="font-display text-sm sm:text-base font-bold text-white">
                          {locale === 'bn'
                            ? 'ইন্টারঅ্যাক্টিভ UI সাউন্ড ইফেক্ট স্টুডিও'
                            : 'Interactive UI Sound Effects Studio'}
                        </h3>
                        <p className="text-[11px] text-[#9BA1AE]">
                          {locale === 'bn'
                            ? 'ক্লিক, নেভিগেশন ও কার্ড হোভারে প্রিমিয়াম অ্যানিমে চাইম যুক্ত করুন'
                            : 'Tactile Web Audio chimes on navigation, cards, modals & theme remixes'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={soundFxState.enabled}
                      onClick={() => uiSoundEngine.toggleEnabled()}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                        soundFxState.enabled
                          ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40'
                          : 'bg-white/10 text-[#CBD0DA] hover:bg-white/15'
                      }`}
                    >
                      {soundFxState.enabled ? (
                        <Volume2 className="w-3.5 h-3.5" />
                      ) : (
                        <VolumeX className="w-3.5 h-3.5" />
                      )}
                      <span>{soundFxState.enabled ? (locale === 'bn' ? 'সাউন্ড চালু' : 'Sound On') : (locale === 'bn' ? 'মিউট' : 'Muted')}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {UI_SOUND_PACKS.map((pack) => {
                      const isActive = soundFxState.pack === pack.id;
                      return (
                        <button
                          key={pack.id}
                          type="button"
                          onClick={() => {
                            uiSoundEngine.updateSettings({ enabled: true, pack: pack.id });
                            playUiSound('sparkle', true);
                          }}
                          className={`p-2.5 rounded-xl text-left transition-all ${
                            isActive
                              ? 'bg-[var(--soraka-accent)]/25 text-white ring-1 ring-[var(--soraka-accent-2)]'
                              : 'bg-black/35 text-[#CBD0DA] hover:bg-white/[0.08] border border-white/[0.07]'
                          }`}
                        >
                          <p className="text-xs font-bold text-white truncate">
                            {locale === 'bn' ? pack.nameBn : pack.name}
                          </p>
                          <p className="text-[10px] text-[#9BA1AE] line-clamp-1 mt-0.5">{pack.desc}</p>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <label className="flex-1 min-w-[180px] space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-bold text-[#CBD0DA]">
                        <span>{locale === 'bn' ? 'সাউন্ড ভলিউম' : 'UI Sound Volume'}</span>
                        <span className="font-mono text-white">{Math.round(soundFxState.volume * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={100}
                        value={Math.round(soundFxState.volume * 100)}
                        onChange={(e) =>
                          uiSoundEngine.updateSettings({ volume: Number(e.target.value) / 100 })
                        }
                        className="w-full accent-[var(--soraka-accent-2)]"
                      />
                    </label>

                    <div className="flex items-center gap-1.5">
                      {(['click', 'navigate', 'success', 'sparkle'] as const).map((evt) => (
                        <button
                          key={evt}
                          type="button"
                          onClick={() => playUiSound(evt, true)}
                          className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-[11px] font-semibold text-[#E2E6F0] capitalize transition-colors"
                        >
                          {evt}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Custom Site Background Wallpaper */}
                <div className="rounded-2xl bg-[#130f22] border border-white/10 p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Wallpaper className="w-4 h-4 text-[var(--soraka-accent-2)]" />
                      <h3 className="font-display text-sm sm:text-base font-bold text-white">
                        {locale === 'bn'
                          ? 'কাস্টম সাইট ব্যাকগ্রাউন্ড ওয়ালপেপার'
                          : 'Custom Full-Site Anime Wallpaper'}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMediaSubTab('banner');
                        setActiveTab('media');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-bold text-white flex items-center gap-1.5"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-[var(--soraka-accent-2)]" />
                      <span>
                        {locale === 'bn'
                          ? 'ইনফাইনাইট ব্যানার থেকে বেছে নিন'
                          : 'Pick from Infinite Banners'}
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      value={diyDraft.customWallpaperUrl}
                      onChange={(e) => patchDiy({ customWallpaperUrl: e.target.value })}
                      placeholder="https://s4.anilist.co/file/anilistcdn/media/anime/banner/..."
                      className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white placeholder:text-[#9BA1AE] outline-none"
                    />
                    {diyDraft.customWallpaperUrl && (
                      <button
                        type="button"
                        onClick={() => patchDiy({ customWallpaperUrl: '' })}
                        className="px-3 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/35 text-xs font-bold text-red-200"
                      >
                        {locale === 'bn' ? 'রিমুভ' : 'Clear'}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-bold text-[#CBD0DA]">
                        <span>{locale === 'bn' ? 'ওয়ালপেপার ব্লার' : 'Wallpaper Blur'}</span>
                        <span className="font-mono text-white">{diyDraft.wallpaperBlur}px</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={24}
                        value={diyDraft.wallpaperBlur}
                        onChange={(e) => patchDiy({ wallpaperBlur: Number(e.target.value) })}
                        className="w-full accent-[var(--soraka-accent)]"
                      />
                    </label>
                    <label className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-bold text-[#CBD0DA]">
                        <span>{locale === 'bn' ? 'ডার্ক ডিমনেস' : 'Background Dimness'}</span>
                        <span className="font-mono text-white">{diyDraft.wallpaperDim}%</span>
                      </div>
                      <input
                        type="range"
                        min={20}
                        max={95}
                        value={diyDraft.wallpaperDim}
                        onChange={(e) => patchDiy({ wallpaperDim: Number(e.target.value) })}
                        className="w-full accent-[var(--soraka-accent)]"
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* Right Column: Live Mock Preview + Save CTA + Personal Saved Presets */}
              <div className="lg:col-span-4 space-y-4">
                <div className="rounded-2xl bg-[#130f22] border border-white/10 p-4 sm:p-5 space-y-4 sticky top-0">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#9BA1AE]">
                    {locale === 'bn' ? 'লাইভ থিম প্রিভিউ' : 'Live Theme Preview'}
                  </span>

                  <div
                    style={{
                      backgroundColor: diyDraft.bgColor,
                      color: diyDraft.textColor,
                      fontFamily: getFontCssStack(diyDraft.fontBody),
                      borderRadius:
                        diyDraft.radiusPreset === 'sharp'
                          ? '0.5rem'
                          : diyDraft.radiusPreset === 'pill'
                            ? '1.5rem'
                            : '1rem',
                    }}
                    className="soraka-swatch-preserve p-4 border border-white/15 space-y-3.5 shadow-2xl relative overflow-hidden"
                  >
                    {diyDraft.customWallpaperUrl && (
                      <div
                        style={{
                          backgroundImage: `url("${diyDraft.customWallpaperUrl}")`,
                          opacity: Math.max(0.12, 1 - diyDraft.wallpaperDim / 100),
                        }}
                        className="absolute inset-0 bg-cover bg-center pointer-events-none"
                      />
                    )}
                    <div
                      style={{ backgroundColor: diyDraft.surfaceColor }}
                      className="relative z-10 p-3 rounded-xl border border-white/10 flex items-center justify-between"
                    >
                      <span
                        style={{ fontFamily: getFontCssStack(diyDraft.fontDisplay) }}
                        className="font-black text-sm"
                      >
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

                    <div className="relative z-10 grid grid-cols-2 gap-2.5">
                      <div
                        style={{ backgroundColor: diyDraft.surfaceColor }}
                        className="p-2.5 rounded-xl border border-white/10 space-y-1.5"
                      >
                        <div
                          style={{ backgroundColor: diyDraft.surfaceAltColor }}
                          className="h-14 rounded-lg"
                        />
                        <p
                          style={{ fontFamily: getFontCssStack(diyDraft.fontDisplay) }}
                          className="text-xs font-bold truncate"
                        >
                          Solo Leveling
                        </p>
                        <p style={{ color: diyDraft.accentColor }} className="text-[10px] font-bold">
                          HD Sub / Dub
                        </p>
                      </div>
                      <div
                        style={{ backgroundColor: diyDraft.surfaceColor }}
                        className="p-2.5 rounded-xl border border-white/10 space-y-1.5"
                      >
                        <div
                          style={{ backgroundColor: diyDraft.surfaceAltColor }}
                          className="h-14 rounded-lg"
                        />
                        <p
                          style={{ fontFamily: getFontCssStack(diyDraft.fontDisplay) }}
                          className="text-xs font-bold truncate"
                        >
                          One Piece
                        </p>
                        <p style={{ color: diyDraft.accentSecondaryColor }} className="text-[10px] font-bold">
                          {diyDraft.fontDisplay}
                        </p>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveDiyTheme}
                    className="w-full py-3.5 px-4 rounded-xl soraka-btn-primary text-xs sm:text-sm font-black flex items-center justify-center gap-2"
                  >
                    <Check className="w-4 h-4" />
                    <span>
                      {locale === 'bn'
                        ? 'পুরো ওয়েবসাইটে সেভ ও চালু করুন'
                        : 'Save & Apply to Whole Website'}
                    </span>
                  </button>

                  {/* Saved Custom Presets */}
                  <div className="pt-3 border-t border-white/[0.08] space-y-2.5">
                    <p className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Save className="w-3.5 h-3.5 text-[var(--soraka-accent-2)]" />
                      <span>
                        {locale === 'bn' ? 'আমার সেভড থিম প্রিসেট' : 'My Saved Theme Presets'}
                      </span>
                    </p>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        maxLength={40}
                        value={presetNameInput}
                        onChange={(e) => setPresetNameInput(e.target.value)}
                        placeholder={locale === 'bn' ? 'প্রিসেটের নাম...' : 'Preset name (e.g. Gojo Blue)...'}
                        className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white placeholder:text-[#9BA1AE] outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleSavePreset}
                        className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white shrink-0"
                      >
                        {locale === 'bn' ? 'সেভ' : 'Save'}
                      </button>
                    </div>

                    {savedPresets.length > 0 && (
                      <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                        {savedPresets.map((preset) => (
                          <div
                            key={preset.id}
                            className="flex items-center justify-between gap-2 p-2 rounded-xl bg-black/40 border border-white/10"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setDiyDraft(preset.siteTheme);
                                updateDiyCustomization({ siteTheme: preset.siteTheme });
                                notify(
                                  locale === 'bn'
                                    ? `"${preset.name}" প্রিসেট চালু হয়েছে!`
                                    : `Loaded preset "${preset.name}"!`
                                );
                              }}
                              className="flex-1 flex items-center gap-2 text-left min-w-0"
                            >
                              <span
                                style={{
                                  background: `linear-gradient(135deg, ${preset.siteTheme.accentColor}, ${preset.siteTheme.accentSecondaryColor})`,
                                }}
                                className="soraka-swatch-preserve w-5 h-5 rounded-full border border-white/25 shrink-0"
                              />
                              <span className="text-xs font-bold text-white truncate">
                                {preset.name}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteCustomThemePreset(preset.id)}
                              aria-label={`Delete preset ${preset.name}`}
                              className="p-1.5 rounded-lg text-[#9BA1AE] hover:text-red-400 hover:bg-red-500/15"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: INFINITE ANIME PFP & HD BANNERS (100% FREE, ZERO ADS) */}
          {activeTab === 'media' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#130f22] border border-white/10">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMediaSubTab('avatar')}
                    className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-all ${
                      mediaSubTab === 'avatar'
                        ? 'soraka-btn-primary text-white'
                        : 'bg-white/5 hover:bg-white/15 text-[#CBD0DA]'
                    }`}
                  >
                    {locale === 'bn'
                      ? 'ইনফাইনাইট অ্যানিমে প্রোফাইল পিকচার (PFP)'
                      : 'Infinite Anime Profile Pictures (PFP)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMediaSubTab('banner')}
                    className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-all ${
                      mediaSubTab === 'banner'
                        ? 'soraka-btn-primary text-white'
                        : 'bg-white/5 hover:bg-white/15 text-[#CBD0DA]'
                    }`}
                  >
                    {locale === 'bn'
                      ? 'ইনফাইনাইট HD অ্যানিমে ব্যানার ও ওয়ালপেপার'
                      : 'Infinite HD Anime Banners & Wallpapers'}
                  </button>
                </div>

                <span className="text-[11px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-400/30 px-3 py-1.5 rounded-xl">
                  {locale === 'bn'
                    ? '১০০% ফ্রি • প্রোফাইল পিকচার/ব্যানারে কোনো অ্যাড নেই'
                    : '100% Free · Zero Ads for PFP & Banners'}
                </span>
              </div>

              <InfiniteAnimeMediaPicker
                kind={mediaSubTab}
                activeUrl={mediaSubTab === 'avatar' ? profile.photoUrl || user?.photoURL || '' : profile.bannerUrl || ''}
                activeWallpaperUrl={customization.siteTheme.customWallpaperUrl}
                maxGridHeightClass="max-h-[54vh]"
                onSelect={(url, label) => {
                  if (mediaSubTab === 'avatar') {
                    void updateProfilePrefs({ photoUrl: url });
                    notify(
                      locale === 'bn'
                        ? `${label || 'নতুন অ্যানিমে'} প্রোফাইল পিকচার সেট হয়েছে!`
                        : `Profile picture updated to ${label || 'Anime Avatar'}!`
                    );
                  } else {
                    void updateProfilePrefs({ bannerUrl: url });
                    notify(
                      locale === 'bn'
                        ? `${label || 'নতুন HD'} প্রোফাইল ব্যানার সেট হয়েছে!`
                        : `Profile banner updated to ${label || 'Anime Banner'}!`
                    );
                  }
                }}
                onSetAsSiteWallpaper={
                  mediaSubTab === 'banner'
                    ? (url, label) => {
                        const nextTheme: SiteThemeConfig = {
                          ...customization.siteTheme,
                          customWallpaperUrl: url,
                          templateId: 'custom',
                        };
                        setDiyDraft(nextTheme);
                        updateDiyCustomization({ siteTheme: nextTheme });
                        notify(
                          locale === 'bn'
                            ? `"${label || 'অ্যানিমে'}" ব্যানার সম্পূর্ণ সাইটের ওয়ালপেপার হিসেবে সেট হয়েছে!`
                            : `Set "${label || 'Anime'}" as your live site background wallpaper!`
                        );
                      }
                    : undefined
                }
              />
            </div>
          )}

          {/* TAB 4: DISCORD PROFILE, FRAMES & BADGES */}
          {activeTab === 'discord' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 space-y-5">
                <div className="soraka-swatch-preserve">
                  <DiscordProfileCard
                    displayName={user?.displayName || profile.displayName || 'Otaku Member'}
                    usernameHandle={user?.email ? `@${user.email.split('@')[0]}` : '@soraka_guest'}
                    avatarUrl={profile.photoUrl || user?.photoURL || ''}
                    bannerImageUrl={profile.bannerUrl}
                    discordProfile={customization.discordProfile}
                    tierLabel={subscription.tier.toUpperCase()}
                    compact
                  />
                </div>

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

              <div className="lg:col-span-7 space-y-6">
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
                              className="soraka-swatch-preserve w-8 h-8 rounded-full border border-white/25 shrink-0"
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
                              className="soraka-swatch-preserve text-xs font-black truncate"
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

  return createPortal(modalContent, document.body);
}
