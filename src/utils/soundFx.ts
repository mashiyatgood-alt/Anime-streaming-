export type UiSoundPack =
  | 'crystal'
  | 'synth'
  | 'bell'
  | 'harp'
  | 'celestial'
  | 'arcade';

export type UiSoundEvent =
  | 'click'
  | 'hover'
  | 'navigate'
  | 'open'
  | 'close'
  | 'success'
  | 'sparkle'
  | 'tab'
  | 'toggleOn'
  | 'toggleOff'
  | 'whoosh'
  | 'pop'
  | 'error';

export interface UiSoundSettings {
  enabled: boolean;
  volume: number; // 0..1
  pack: UiSoundPack;
  hoverEnabled: boolean;
  ripplesEnabled: boolean;
}

export const UI_SOUND_PACKS: Array<{
  id: UiSoundPack;
  name: string;
  nameBn: string;
  desc: string;
  descBn: string;
}> = [
  {
    id: 'crystal',
    name: 'Crystal Shrine',
    nameBn: 'ক্রিস্টাল শ্রাইন',
    desc: 'Delicate glass & bell harmonics',
    descBn: 'স্বচ্ছ গ্লাস ও বেল হারমোনিক্স',
  },
  {
    id: 'synth',
    name: 'Tokyo Neon',
    nameBn: 'টোকিও নিয়ন',
    desc: 'Sleek cyberpunk FM plucks',
    descBn: 'স্লিক সাইবারপাঙ্ক প্লাক টোন',
  },
  {
    id: 'bell',
    name: 'Lo-Fi Chime',
    nameBn: 'লো-ফাই চাইম',
    desc: 'Warm mellow wooden taps',
    descBn: 'উষ্ণ ও শান্ত উডেন চাইম',
  },
  {
    id: 'harp',
    name: 'Sakura Harp',
    nameBn: 'সাকুরা হার্প',
    desc: 'Airy pentatonic koto strings',
    descBn: 'মিষ্টি জাপানি কোটো হার্প',
  },
  {
    id: 'celestial',
    name: 'Aurora Glass',
    nameBn: 'অরোরা গ্লাস',
    desc: 'Lush astral fifths & shimmer',
    descBn: 'নরম নক্ষত্রিক অরোরা শিমার',
  },
  {
    id: 'arcade',
    name: 'Retro Pulse',
    nameBn: 'রেট্রো পালস',
    desc: 'Crisp tactile synth clicks',
    descBn: 'ক্রিস্প ট্যাকটাইল আর্কেড ক্লিক',
  },
];

export const DEFAULT_UI_SOUND_SETTINGS: UiSoundSettings = {
  enabled: true,
  volume: 0.48,
  pack: 'crystal',
  hoverEnabled: true,
  ripplesEnabled: true,
};

const STORAGE_KEY = 'soraka_ui_sound_fx_v1';
const VALID_PACKS = new Set<UiSoundPack>([
  'crystal',
  'synth',
  'bell',
  'harp',
  'celestial',
  'arcade',
]);

export function sanitizeUiSoundSettings(raw: unknown): UiSoundSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_UI_SOUND_SETTINGS };
  const obj = raw as Record<string, unknown>;
  const packRaw = String(obj.pack || '').trim().toLowerCase() as UiSoundPack;
  const volNum = Number(obj.volume);
  const volume = Number.isFinite(volNum)
    ? Math.max(0, Math.min(1, Number(volNum.toFixed(2))))
    : DEFAULT_UI_SOUND_SETTINGS.volume;
  return {
    enabled: obj.enabled !== false,
    volume,
    pack: VALID_PACKS.has(packRaw) ? packRaw : DEFAULT_UI_SOUND_SETTINGS.pack,
    hoverEnabled: obj.hoverEnabled !== false,
    ripplesEnabled: obj.ripplesEnabled !== false,
  };
}

export function computeStereoPanFromX(
  clientX: number | undefined,
  viewportWidth: number | undefined
): number {
  if (
    typeof clientX !== 'number' ||
    typeof viewportWidth !== 'number' ||
    !Number.isFinite(clientX) ||
    !Number.isFinite(viewportWidth) ||
    viewportWidth <= 0
  ) {
    return 0;
  }
  const normalized = (clientX / viewportWidth) * 2 - 1;
  return Math.max(-0.4, Math.min(0.4, Number((normalized * 0.4).toFixed(3))));
}

export interface ToneStep {
  freqHz: number;
  durationSec: number;
  delaySec: number;
  wave: OscillatorType;
  gainPeak: number;
  slideToHz?: number;
  filterHz?: number;
}

export function getToneRecipe(pack: UiSoundPack, event: UiSoundEvent): ToneStep[] {
  const baseScale: Record<
    UiSoundPack,
    { wave: OscillatorType; root: number; overtone: OscillatorType; cutoff: number }
  > = {
    crystal: { wave: 'sine', root: 784, overtone: 'triangle', cutoff: 4200 },
    synth: { wave: 'triangle', root: 523.25, overtone: 'sine', cutoff: 3400 },
    bell: { wave: 'sine', root: 587.33, overtone: 'sine', cutoff: 2600 },
    harp: { wave: 'triangle', root: 659.25, overtone: 'sine', cutoff: 3800 },
    celestial: { wave: 'sine', root: 698.46, overtone: 'sine', cutoff: 4600 },
    arcade: { wave: 'square', root: 440, overtone: 'triangle', cutoff: 2200 },
  };
  const cfg = baseScale[pack] || baseScale.crystal;

  switch (event) {
    case 'hover':
      return [
        {
          freqHz: cfg.root * 1.38,
          slideToHz: cfg.root * 1.52,
          durationSec: 0.042,
          delaySec: 0,
          wave: cfg.overtone,
          gainPeak: pack === 'arcade' ? 0.025 : 0.038,
          filterHz: cfg.cutoff,
        },
      ];
    case 'click':
      return [
        {
          freqHz: cfg.root * 0.96,
          slideToHz: cfg.root * 1.18,
          durationSec: 0.07,
          delaySec: 0,
          wave: cfg.wave,
          gainPeak: pack === 'arcade' ? 0.06 : 0.1,
          filterHz: cfg.cutoff,
        },
        {
          freqHz: cfg.root * 1.5,
          durationSec: 0.065,
          delaySec: 0.012,
          wave: cfg.overtone,
          gainPeak: 0.035,
          filterHz: cfg.cutoff,
        },
      ];
    case 'pop':
      return [
        {
          freqHz: cfg.root * 0.68,
          slideToHz: cfg.root * 1.32,
          durationSec: 0.08,
          delaySec: 0,
          wave: 'sine',
          gainPeak: 0.1,
          filterHz: cfg.cutoff,
        },
      ];
    case 'tab':
      return [
        {
          freqHz: cfg.root * 1.05,
          slideToHz: cfg.root * 1.26,
          durationSec: 0.065,
          delaySec: 0,
          wave: cfg.overtone,
          gainPeak: 0.085,
          filterHz: cfg.cutoff,
        },
        {
          freqHz: cfg.root * 1.5,
          durationSec: 0.085,
          delaySec: 0.024,
          wave: 'sine',
          gainPeak: 0.055,
          filterHz: cfg.cutoff,
        },
      ];
    case 'toggleOn':
      return [
        {
          freqHz: cfg.root * 0.88,
          durationSec: 0.07,
          delaySec: 0,
          wave: cfg.wave,
          gainPeak: 0.085,
          filterHz: cfg.cutoff,
        },
        {
          freqHz: cfg.root * 1.33,
          durationSec: 0.12,
          delaySec: 0.045,
          wave: cfg.overtone,
          gainPeak: 0.095,
          filterHz: cfg.cutoff,
        },
      ];
    case 'toggleOff':
      return [
        {
          freqHz: cfg.root * 1.18,
          durationSec: 0.065,
          delaySec: 0,
          wave: cfg.wave,
          gainPeak: 0.075,
          filterHz: cfg.cutoff,
        },
        {
          freqHz: cfg.root * 0.78,
          durationSec: 0.1,
          delaySec: 0.04,
          wave: cfg.overtone,
          gainPeak: 0.07,
          filterHz: cfg.cutoff,
        },
      ];
    case 'whoosh':
      return [
        {
          freqHz: cfg.root * 0.5,
          slideToHz: cfg.root * 1.45,
          durationSec: 0.16,
          delaySec: 0,
          wave: 'sine',
          gainPeak: 0.065,
          filterHz: Math.min(2800, cfg.cutoff),
        },
        {
          freqHz: cfg.root * 1.12,
          slideToHz: cfg.root * 1.65,
          durationSec: 0.13,
          delaySec: 0.04,
          wave: cfg.overtone,
          gainPeak: 0.045,
          filterHz: cfg.cutoff,
        },
      ];
    case 'navigate':
      return [
        {
          freqHz: cfg.root * 0.75,
          slideToHz: cfg.root * 1.12,
          durationSec: 0.11,
          delaySec: 0,
          wave: cfg.wave,
          gainPeak: 0.095,
          filterHz: cfg.cutoff,
        },
        {
          freqHz: cfg.root * 1.25,
          durationSec: 0.15,
          delaySec: 0.045,
          wave: cfg.overtone,
          gainPeak: 0.075,
          filterHz: cfg.cutoff,
        },
      ];
    case 'open':
      return [
        {
          freqHz: cfg.root * 0.84,
          durationSec: 0.11,
          delaySec: 0,
          wave: cfg.wave,
          gainPeak: 0.09,
          filterHz: cfg.cutoff,
        },
        {
          freqHz: cfg.root * 1.25,
          durationSec: 0.19,
          delaySec: 0.05,
          wave: cfg.overtone,
          gainPeak: 0.085,
          filterHz: cfg.cutoff,
        },
      ];
    case 'close':
      return [
        {
          freqHz: cfg.root * 1.15,
          slideToHz: cfg.root * 0.72,
          durationSec: 0.11,
          delaySec: 0,
          wave: cfg.wave,
          gainPeak: 0.075,
          filterHz: cfg.cutoff,
        },
      ];
    case 'success':
      return [
        { freqHz: cfg.root, durationSec: 0.11, delaySec: 0, wave: cfg.wave, gainPeak: 0.1, filterHz: cfg.cutoff },
        { freqHz: cfg.root * 1.25, durationSec: 0.13, delaySec: 0.065, wave: cfg.wave, gainPeak: 0.1, filterHz: cfg.cutoff },
        { freqHz: cfg.root * 1.5, durationSec: 0.24, delaySec: 0.13, wave: cfg.overtone, gainPeak: 0.11, filterHz: cfg.cutoff },
      ];
    case 'sparkle':
      return [
        { freqHz: cfg.root, durationSec: 0.11, delaySec: 0, wave: cfg.overtone, gainPeak: 0.08, filterHz: cfg.cutoff },
        { freqHz: cfg.root * 1.335, durationSec: 0.12, delaySec: 0.048, wave: cfg.overtone, gainPeak: 0.085, filterHz: cfg.cutoff },
        { freqHz: cfg.root * 1.682, durationSec: 0.16, delaySec: 0.096, wave: cfg.overtone, gainPeak: 0.09, filterHz: cfg.cutoff },
        { freqHz: cfg.root * 2, durationSec: 0.26, delaySec: 0.145, wave: 'sine', gainPeak: 0.095, filterHz: cfg.cutoff },
      ];
    case 'error':
      return [
        {
          freqHz: Math.max(180, cfg.root * 0.45),
          slideToHz: Math.max(120, cfg.root * 0.34),
          durationSec: 0.14,
          delaySec: 0,
          wave: 'triangle',
          gainPeak: 0.1,
          filterHz: 1400,
        },
        {
          freqHz: Math.max(150, cfg.root * 0.36),
          durationSec: 0.16,
          delaySec: 0.08,
          wave: 'triangle',
          gainPeak: 0.08,
          filterHz: 1200,
        },
      ];
  }
}

class SorakaUiSoundEngine {
  private ctx: AudioContext | null = null;
  private settings: UiSoundSettings = { ...DEFAULT_UI_SOUND_SETTINGS };
  private loaded = false;
  private unlocked = false;
  private lastPlayedAt = new Map<UiSoundEvent, number>();
  private lastAnyPlayedAt = 0;
  private listeners = new Set<(s: UiSoundSettings) => void>();

  private loadFromStorage(): void {
    if (this.loaded || typeof window === 'undefined') return;
    this.loaded = true;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        this.settings = sanitizeUiSoundSettings(JSON.parse(raw));
      }
    } catch {
      this.settings = { ...DEFAULT_UI_SOUND_SETTINGS };
    }
  }

  public getSettings(): UiSoundSettings {
    this.loadFromStorage();
    return { ...this.settings };
  }

  public subscribe(listener: (s: UiSoundSettings) => void): () => void {
    this.loadFromStorage();
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public updateSettings(patch: Partial<UiSoundSettings>): UiSoundSettings {
    this.loadFromStorage();
    this.settings = sanitizeUiSoundSettings({ ...this.settings, ...patch });
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
      } catch {
        // Ignore storage quota errors safely
      }
    }
    for (const cb of this.listeners) {
      try {
        cb({ ...this.settings });
      } catch {
        // ignore listener failure
      }
    }
    return { ...this.settings };
  }

  public toggleEnabled(): UiSoundSettings {
    const current = this.getSettings();
    const next = this.updateSettings({ enabled: !current.enabled });
    if (next.enabled) {
      this.play('sparkle', true);
    }
    return next;
  }

  /** Called lazily on the first real user interaction so browsers never log autoplay warnings. */
  public unlock(): void {
    if (this.unlocked || typeof window === 'undefined') return;
    this.unlocked = true;
    const ctx = this.ensureAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && this.unlocked) {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor();
      return this.ctx;
    } catch {
      return null;
    }
  }

  public play(event: UiSoundEvent, force = false, pan = 0): void {
    this.loadFromStorage();
    if (event === 'hover' && !this.settings.hoverEnabled && !force) return;
    if ((!this.settings.enabled || this.settings.volume <= 0.01) && !force) return;
    // Never trigger AudioContext creation before a real user gesture unless forced
    if (!this.unlocked && !force) return;

    const nowMs = Date.now();
    const minCooldown = event === 'hover' ? 85 : 42;
    const prev = this.lastPlayedAt.get(event) || 0;
    if (!force && nowMs - prev < minCooldown) return;
    // Also prevent duplicate overlapping non-hover tones fired within 36ms (e.g. manual + global delegate)
    if (!force && event !== 'hover' && nowMs - this.lastAnyPlayedAt < 36) return;

    this.lastPlayedAt.set(event, nowMs);
    if (event !== 'hover') this.lastAnyPlayedAt = nowMs;

    const ctx = this.ensureAudioContext();
    if (!ctx || ctx.state === 'closed' || ctx.state === 'suspended') return;

    const masterVol = Math.max(0.05, this.settings.volume);
    const steps = getToneRecipe(this.settings.pack, event);
    const startBase = ctx.currentTime;
    const safePan = Math.max(-0.5, Math.min(0.5, pan));

    let pannerNode: StereoPannerNode | null = null;
    try {
      if (typeof ctx.createStereoPanner === 'function' && Math.abs(safePan) > 0.01) {
        pannerNode = ctx.createStereoPanner();
        pannerNode.pan.setValueAtTime(safePan, startBase);
        pannerNode.connect(ctx.destination);
      }
    } catch {
      pannerNode = null;
    }

    for (const step of steps) {
      try {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        const t0 = startBase + step.delaySec;
        const peak = Math.max(0.002, Math.min(0.24, step.gainPeak * masterVol));

        osc.type = step.wave;
        osc.frequency.setValueAtTime(step.freqHz, t0);
        if (step.slideToHz) {
          osc.frequency.exponentialRampToValueAtTime(
            Math.max(40, step.slideToHz),
            t0 + step.durationSec
          );
        }

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(step.filterHz || 3600, t0);
        filter.Q.setValueAtTime(0.85, t0);

        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.011);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + step.durationSec);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(pannerNode || ctx.destination);
        osc.start(t0);
        osc.stop(t0 + step.durationSec + 0.025);
      } catch {
        // Ignore transient oscillator errors on unmounted/suspended context
      }
    }
  }

  public playAtX(event: UiSoundEvent, clientX?: number, force = false): void {
    const pan =
      typeof window !== 'undefined'
        ? computeStereoPanFromX(clientX, window.innerWidth)
        : 0;
    this.play(event, force, pan);
  }
}

export const uiSoundEngine = new SorakaUiSoundEngine();

export function playUiSound(event: UiSoundEvent, force = false, pan = 0): void {
  uiSoundEngine.play(event, force, pan);
}

export function playUiSoundAtX(
  event: UiSoundEvent,
  clientX?: number,
  force = false
): void {
  uiSoundEngine.playAtX(event, clientX, force);
}
