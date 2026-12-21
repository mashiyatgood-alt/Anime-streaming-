import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Sparkles,
  Volume2,
  VolumeX,
  Wand2,
  Waves,
  MousePointerClick,
} from 'lucide-react';
import type { UiAmbienceEffect } from '../data/customizationTemplates';
import {
  UI_SOUND_PACKS,
  uiSoundEngine,
  type UiSoundPack,
  type UiSoundSettings,
} from '../utils/soundFx';

interface AtmosphereStudioPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  anchorRef: React.RefObject<HTMLButtonElement | null>;
  locale: 'en' | 'bn';
  soundSettings: UiSoundSettings;
  currentAmbience: UiAmbienceEffect;
  onChangeAmbience: (effect: UiAmbienceEffect) => void;
  onSurpriseTheme: () => void;
}

const AMBIENCE_CHOICES: Array<{ id: UiAmbienceEffect; label: string; labelBn: string }> = [
  { id: 'aurora', label: 'Aurora', labelBn: 'অরোরা' },
  { id: 'stars', label: 'Stars', labelBn: 'তারা' },
  { id: 'sakura', label: 'Sakura', labelBn: 'সাকুরা' },
  { id: 'embers', label: 'Embers', labelBn: 'স্ফুলিঙ্গ' },
  { id: 'cybergrid', label: 'Grid', labelBn: 'গ্রিড' },
  { id: 'rain', label: 'Rain', labelBn: 'বৃষ্টি' },
  { id: 'none', label: 'Clean', labelBn: 'ক্লিন' },
];

export function AtmosphereStudioPopover({
  isOpen,
  onClose,
  anchorRef,
  locale,
  soundSettings,
  currentAmbience,
  onChangeAmbience,
  onSurpriseTheme,
}: AtmosphereStudioPopoverProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState({ top: 72, left: 16, width: 320 });
  const isBn = locale === 'bn';

  const updatePos = () => {
    const btn = anchorRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 12;
    const width = Math.min(340, vw - pad * 2);
    const left = Math.max(pad, Math.min(rect.right - width, vw - width - pad));
    const top = Math.min(rect.bottom + 8, Math.max(pad, vh - 585));
    setCoords({ top: Math.max(pad, top), left, width });
  };

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePos();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (anchorRef.current?.contains(target) || panelRef.current?.contains(target)) {
        return;
      }
      onClose();
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('resize', updatePos);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', updatePos);
    };
  }, [isOpen, onClose, anchorRef]);

  if (!isOpen || typeof document === 'undefined') return null;

  const selectPack = (pack: UiSoundPack) => {
    uiSoundEngine.unlock();
    uiSoundEngine.updateSettings({ pack, enabled: true });
    uiSoundEngine.play('sparkle', true);
  };

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-label={isBn ? 'সাউন্ড ও অ্যাটমোস্ফিয়ার স্টুডিও' : 'Sound & Atmosphere Studio'}
      style={{
        position: 'fixed',
        top: coords.top,
        left: coords.left,
        width: coords.width,
        maxHeight: 'min(88vh, 620px)',
        zIndex: 9999,
      }}
      className="soraka-glass-panel soraka-modal-pop rounded-2xl overflow-y-auto p-3.5 space-y-3 text-[#F4F5F7]"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[var(--soraka-accent-2)]" aria-hidden="true" />
          <span className="text-xs font-extrabold uppercase tracking-[0.12em] text-white">
            {isBn ? 'সাউন্ড ও অ্যাটমোস্ফিয়ার' : 'Sound & FX Studio'}
          </span>
        </div>
        <button
          type="button"
          data-sound="none"
          onClick={() => {
            uiSoundEngine.unlock();
            uiSoundEngine.toggleEnabled();
          }}
          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-all active:scale-95 ${
            soundSettings.enabled
              ? 'bg-[var(--soraka-accent)]/25 text-white ring-1 ring-[var(--soraka-accent-2)]/40'
              : 'bg-white/[0.06] text-[#9BA1AE] hover:text-white'
          }`}
        >
          {soundSettings.enabled ? (
            <>
              <Volume2 className="w-3.5 h-3.5 text-[var(--soraka-accent-2)]" aria-hidden="true" />
              <span>{isBn ? 'চালু' : 'On'}</span>
            </>
          ) : (
            <>
              <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isBn ? 'বন্ধ' : 'Muted'}</span>
            </>
          )}
        </button>
      </div>

      {/* Volume Slider */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-[#CBD0DA]">
            {isBn ? 'মাস্টার ভলিউম' : 'UI Volume'}
          </span>
          <span className="font-mono-nums font-bold text-[var(--soraka-accent-2)]">
            {Math.round(soundSettings.volume * 100)}%
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.02}
          aria-label={isBn ? 'UI সাউন্ড ভলিউম' : 'UI sound volume'}
          value={soundSettings.volume}
          onChange={(e) => {
            uiSoundEngine.unlock();
            uiSoundEngine.updateSettings({
              volume: Number(e.target.value),
              enabled: Number(e.target.value) > 0.01,
            });
          }}
          className="w-full h-1.5 rounded-full accent-[var(--soraka-accent-2)] cursor-pointer bg-white/15"
        />
      </div>

      {/* Sound Pack Selector */}
      <div className="space-y-2">
        <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9BA1AE]">
          {isBn ? 'সাউন্ড প্যাক' : 'Sound Pack'}
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {UI_SOUND_PACKS.map((pack) => {
            const active = soundSettings.pack === pack.id;
            return (
              <button
                key={pack.id}
                type="button"
                data-sound="none"
                onClick={() => selectPack(pack.id)}
                className={`p-2 rounded-xl text-left transition-all active:scale-95 ${
                  active
                    ? 'bg-[var(--soraka-accent)]/25 ring-1 ring-[var(--soraka-accent-2)]/65 text-white'
                    : 'bg-white/[0.04] hover:bg-white/[0.08] text-[#CBD0DA]'
                }`}
              >
                <span className="block text-[11px] font-bold truncate">
                  {isBn ? pack.nameBn : pack.name}
                </span>
                <span className="block text-[10px] text-[#9BA1AE] truncate mt-0.5">
                  {isBn ? pack.descBn : pack.desc}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive FX toggles */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          role="switch"
          aria-checked={soundSettings.hoverEnabled}
          onClick={() =>
            uiSoundEngine.updateSettings({ hoverEnabled: !soundSettings.hoverEnabled })
          }
          className={`px-3 py-2 rounded-xl text-[11px] font-semibold flex items-center justify-between gap-2 transition-all active:scale-95 ${
            soundSettings.hoverEnabled
              ? 'bg-white/[0.09] text-white ring-1 ring-white/20'
              : 'bg-white/[0.03] text-[#9BA1AE]'
          }`}
        >
          <span className="inline-flex items-center gap-1.5 truncate">
            <Waves className="w-3.5 h-3.5 text-[var(--soraka-accent)] shrink-0" aria-hidden="true" />
            <span>{isBn ? 'হোভার টোন' : 'Hover FX'}</span>
          </span>
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${soundSettings.hoverEnabled ? 'bg-emerald-400' : 'bg-white/25'}`} />
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={soundSettings.ripplesEnabled}
          onClick={() =>
            uiSoundEngine.updateSettings({ ripplesEnabled: !soundSettings.ripplesEnabled })
          }
          className={`px-3 py-2 rounded-xl text-[11px] font-semibold flex items-center justify-between gap-2 transition-all active:scale-95 ${
            soundSettings.ripplesEnabled
              ? 'bg-white/[0.09] text-white ring-1 ring-white/20'
              : 'bg-white/[0.03] text-[#9BA1AE]'
          }`}
        >
          <span className="inline-flex items-center gap-1.5 truncate">
            <MousePointerClick className="w-3.5 h-3.5 text-[var(--soraka-accent-2)] shrink-0" aria-hidden="true" />
            <span>{isBn ? 'ক্লিক রিপল' : 'Ripples'}</span>
          </span>
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${soundSettings.ripplesEnabled ? 'bg-emerald-400' : 'bg-white/25'}`} />
        </button>
      </div>

      {/* Live Background Ambience */}
      <div className="space-y-2 pt-2 border-t border-white/[0.08]">
        <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9BA1AE]">
          {isBn ? 'লাইভ অ্যাম্বিয়েন্স' : 'Live Ambience'}
        </span>
        <div className="flex flex-wrap gap-1.5">
          {AMBIENCE_CHOICES.map((amb) => {
            const active = currentAmbience === amb.id;
            return (
              <button
                key={amb.id}
                type="button"
                onClick={() => onChangeAmbience(amb.id)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-all active:scale-95 ${
                  active
                    ? 'soraka-btn-primary text-white'
                    : 'bg-white/[0.05] hover:bg-white/[0.1] text-[#CBD0DA]'
                }`}
              >
                {isBn ? amb.labelBn : amb.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Surprise Theme Remix */}
      <button
        type="button"
        onClick={() => {
          onSurpriseTheme();
        }}
        className="w-full py-2.5 rounded-xl soraka-btn-glass text-xs font-bold flex items-center justify-center gap-2"
      >
        <Wand2 className="w-3.5 h-3.5 text-[var(--soraka-accent-2)]" aria-hidden="true" />
        <span>{isBn ? 'এক ক্লিকে থিম রিমিক্স করুন' : 'Remix Theme & Atmosphere'}</span>
      </button>
    </div>,
    document.body
  );
}
