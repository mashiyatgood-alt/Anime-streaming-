import type { AudioLanguage, Episode } from '../types/media';

export interface SceneAudioProfile {
  rootHz: number;
  chordMultipliers: number[];
  melodyMultipliers: number[];
  noiseCutoffHz: number;
  noiseGain: number;
}

const BCP47_MAP: Record<string, string> = {
  Japanese: 'ja-JP',
  English: 'en-US',
  Bangla: 'bn-BD',
  Hindi: 'hi-IN',
  Mandarin: 'zh-CN',
  Korean: 'ko-KR',
  Spanish: 'es-ES',
  French: 'fr-FR',
};

export function getLanguageBcp47(lang: AudioLanguage | string): string {
  return BCP47_MAP[lang] || 'en-US';
}

export function getSceneAudioProfile(theme: Episode['sceneTheme']): SceneAudioProfile {
  switch (theme) {
    case 'eclipse-moon':
      return {
        rootHz: 196.0, // G3 dramatic minor
        chordMultipliers: [1, 1.189, 1.498],
        melodyMultipliers: [1, 1.189, 1.335, 1.498, 1.782],
        noiseCutoffHz: 620,
        noiseGain: 0.045,
      };
    case 'jade-peaks':
      return {
        rootHz: 220.0, // A3 pentatonic
        chordMultipliers: [1, 1.25, 1.5],
        melodyMultipliers: [1, 1.122, 1.335, 1.5, 1.682],
        noiseCutoffHz: 950,
        noiseGain: 0.035,
      };
    case 'night-train':
      return {
        rootHz: 174.61, // F3 warm nocturnal
        chordMultipliers: [1, 1.2, 1.5],
        melodyMultipliers: [1, 1.122, 1.25, 1.5, 1.888],
        noiseCutoffHz: 520,
        noiseGain: 0.055,
      };
    case 'kyoto-rain':
    default:
      return {
        rootHz: 207.65, // G#3 / Ab3 atmospheric
        chordMultipliers: [1, 1.189, 1.498],
        melodyMultipliers: [1, 1.189, 1.335, 1.498, 1.888],
        noiseCutoffHz: 840,
        noiseGain: 0.05,
      };
  }
}

export interface VoiceLike {
  lang: string;
  name: string;
  default?: boolean;
}

export function selectPreferredVoice<T extends VoiceLike>(
  voices: T[],
  lang: AudioLanguage | string
): T | undefined {
  if (!voices || voices.length === 0) return undefined;
  const target = getLanguageBcp47(lang).toLowerCase();
  const base = target.split('-')[0];

  const exact = voices.find((v) => v.lang.toLowerCase() === target);
  if (exact) return exact;

  const prefix = voices.find((v) => v.lang.toLowerCase().startsWith(base));
  if (prefix) return prefix;

  return voices.find((v) => v.default) || voices[0];
}

export type EngineAudioState = 'running' | 'suspended' | 'muted' | 'paused';

export class AnimeAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private padOscs: OscillatorNode[] = [];
  private padGain: GainNode | null = null;
  private noiseSource: AudioBufferSourceNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private noiseGain: GainNode | null = null;
  private chimeTimer: number | null = null;
  private stepIdx = 0;

  private currentTheme: Episode['sceneTheme'] = 'kyoto-rain';
  private isPlaying = false;
  private isMuted = false;
  private volume = 0.75;
  private playbackRate = 1;
  private isDisposed = false;

  private ensureContext(): AudioContext | null {
    if (this.isDisposed || typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;

    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return null;

    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.setValueAtTime(this.isMuted ? 0 : this.volume * 0.42, ctx.currentTime);
      master.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = master;
      this.setupAmbientBed(ctx, master);
      return ctx;
    } catch {
      return null;
    }
  }

  private setupAmbientBed(ctx: AudioContext, master: GainNode): void {
    const profile = getSceneAudioProfile(this.currentTheme);

    // Filtered atmospheric rain / night wind noise loop
    const sampleRate = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, sampleRate * 2, sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.03 * white) / 1.03;
      data[i] = lastOut * 2.2;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(profile.noiseCutoffHz, ctx.currentTime);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(this.isPlaying ? profile.noiseGain : 0, ctx.currentTime);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(master);
    noise.start();

    this.noiseSource = noise;
    this.noiseFilter = filter;
    this.noiseGain = nGain;

    // Warm harmonic pad chord
    const padGain = ctx.createGain();
    padGain.gain.setValueAtTime(this.isPlaying ? 0.085 : 0, ctx.currentTime);

    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.setValueAtTime(920, ctx.currentTime);
    padFilter.connect(padGain);
    padGain.connect(master);

    this.padGain = padGain;
    this.padOscs = profile.chordMultipliers.map((mult, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(profile.rootHz * mult, ctx.currentTime);
      osc.detune.setValueAtTime((idx - 1) * 6, ctx.currentTime);
      osc.connect(padFilter);
      osc.start();
      return osc;
    });
  }

  private playBellNote(): void {
    if (!this.ctx || !this.masterGain || !this.isPlaying || this.isMuted) return;
    if (this.ctx.state !== 'running') return;

    const profile = getSceneAudioProfile(this.currentTheme);
    const mult =
      profile.melodyMultipliers[this.stepIdx % profile.melodyMultipliers.length];
    this.stepIdx += 1;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const noteGain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(profile.rootHz * 2 * mult, now);

    noteGain.gain.setValueAtTime(0.0001, now);
    noteGain.gain.exponentialRampToValueAtTime(0.09, now + 0.04);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.8 / this.playbackRate);

    osc.connect(noteGain);
    noteGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.9);
  }

  private refreshChimeLoop(): void {
    if (this.chimeTimer !== null) {
      window.clearInterval(this.chimeTimer);
      this.chimeTimer = null;
    }
    if (this.isPlaying && !this.isMuted && !this.isDisposed) {
      const intervalMs = Math.max(900, Math.round(2100 / this.playbackRate));
      this.chimeTimer = window.setInterval(() => {
        this.playBellNote();
      }, intervalMs);
    }
  }

  public async unlock(): Promise<'running' | 'suspended'> {
    const ctx = this.ensureContext();
    if (!ctx) return 'suspended';
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return 'suspended';
      }
    }
    if (ctx.state === 'running' && this.isPlaying && !this.isMuted) {
      this.playBellNote();
    }
    return ctx.state === 'running' ? 'running' : 'suspended';
  }

  public getState(): EngineAudioState {
    if (this.isMuted) return 'muted';
    if (!this.isPlaying) return 'paused';
    if (this.ctx?.state === 'running') return 'running';
    return 'suspended';
  }

  public updateSettings(opts: {
    theme: Episode['sceneTheme'];
    isPlaying: boolean;
    isMuted: boolean;
    volume: number;
    playbackRate: number;
  }): void {
    const themeChanged = this.currentTheme !== opts.theme;
    const rateChanged = this.playbackRate !== opts.playbackRate;
    const playChanged =
      this.isPlaying !== opts.isPlaying || this.isMuted !== opts.isMuted;

    this.currentTheme = opts.theme;
    this.isPlaying = opts.isPlaying;
    this.isMuted = opts.isMuted;
    this.volume = Math.max(0, Math.min(1, opts.volume));
    this.playbackRate = opts.playbackRate;

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const targetMaster = this.isMuted || !this.isPlaying ? 0 : this.volume * 0.42;
    this.masterGain.gain.setTargetAtTime(targetMaster, now, 0.08);

    const profile = getSceneAudioProfile(this.currentTheme);
    if (this.padGain) {
      this.padGain.gain.setTargetAtTime(this.isPlaying ? 0.085 : 0, now, 0.12);
    }
    if (this.noiseGain) {
      this.noiseGain.gain.setTargetAtTime(
        this.isPlaying ? profile.noiseGain : 0,
        now,
        0.12
      );
    }

    if (themeChanged) {
      if (this.noiseFilter) {
        this.noiseFilter.frequency.setTargetAtTime(profile.noiseCutoffHz, now, 0.15);
      }
      this.padOscs.forEach((osc, idx) => {
        const mult = profile.chordMultipliers[idx] || 1;
        osc.frequency.setTargetAtTime(profile.rootHz * mult, now, 0.15);
      });
    }

    if (playChanged || rateChanged) {
      this.refreshChimeLoop();
    }

    if (this.isMuted || !this.isPlaying) {
      this.stopSpeech();
    }
  }

  public speakDialogue(
    text: string,
    lang: AudioLanguage | string,
    rate: number,
    volume: number
  ): void {
    if (
      this.isDisposed ||
      this.isMuted ||
      !this.isPlaying ||
      !text.trim() ||
      typeof window === 'undefined' ||
      !('speechSynthesis' in window)
    ) {
      return;
    }

    try {
      const synth = window.speechSynthesis;
      synth.cancel();

      const cleaned = text.replace(/^\[|\]$/g, '').trim();
      if (!cleaned) return;

      const utterance = new SpeechSynthesisUtterance(cleaned);
      utterance.lang = getLanguageBcp47(lang);
      utterance.rate = Math.max(0.75, Math.min(1.5, rate));
      utterance.volume = Math.max(0, Math.min(1, volume));

      const voices = synth.getVoices();
      const matched = selectPreferredVoice(voices, lang);
      if (matched) {
        utterance.voice = matched;
      }

      synth.speak(utterance);
    } catch {
      // Ignore speech synthesis failures on restricted platforms; Web Audio OST continues cleanly
    }
  }

  public stopSpeech(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  public dispose(): void {
    this.isDisposed = true;
    this.isPlaying = false;
    this.stopSpeech();
    if (this.chimeTimer !== null) {
      window.clearInterval(this.chimeTimer);
      this.chimeTimer = null;
    }
    try {
      this.noiseSource?.stop();
    } catch {
      // ignore
    }
    for (const osc of this.padOscs) {
      try {
        osc.stop();
      } catch {
        // ignore
      }
    }
    this.padOscs = [];
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
