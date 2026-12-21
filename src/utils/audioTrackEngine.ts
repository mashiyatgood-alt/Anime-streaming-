import type { OnlineSubtitleTrack, SubtitleCue } from './subtitleEngine';
import { getSubtitleLanguagePriority } from './subtitleEngine';
import { findTranslateLanguage } from './translateLanguages';

export type AudioTrackSource = 'original' | 'hls-native' | 'dub-mirror' | 'fan-dub' | 'live-dub';

export interface AudioTrackOption {
  id: string;
  source: AudioTrackSource;
  languageCode: string;
  label: string;
  nativeLabel: string;
  badge: string;
  description: string;
  originKind?: 'official' | 'unofficial' | 'multi';
  mirrorProvider?: string;
  hlsTrackId?: number;
  mirrorQuality?: string;
  mirrorServerTitle?: string;
  mirrorServerId?: string;
}

export interface HlsNativeAudioTrackInfo {
  id: number;
  name: string;
  lang?: string;
  default?: boolean;
}

export interface QualityServerGroup {
  title: string;
  serverList: Array<{ title: string; serverId: string }>;
}

export interface AudioMixerPrefs {
  preferredAudioLang: string;
  autoDuck: boolean;
  originalDuckLevel: number;
  dubVolume: number;
  voiceSpeedBoost: number;
}

export const DEFAULT_AUDIO_MIXER_PREFS: AudioMixerPrefs = {
  preferredAudioLang: 'original',
  autoDuck: true,
  originalDuckLevel: 0.22,
  dubVolume: 0.95,
  voiceSpeedBoost: 1.05,
};

const AUDIO_PREFS_KEY = 'soraka_audio_track_prefs_v1';

export interface DubLanguagePreset {
  code: string;
  label: string;
  nativeLabel: string;
  bcp47: string;
}

export const POPULAR_AUDIO_DUB_LANGUAGES: DubLanguagePreset[] = [
  { code: 'bn', label: 'Bangla', nativeLabel: 'বাংলা', bcp47: 'bn-BD' },
  { code: 'en', label: 'English', nativeLabel: 'English', bcp47: 'en-US' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', bcp47: 'hi-IN' },
  { code: 'ja', label: 'Japanese', nativeLabel: '日本語', bcp47: 'ja-JP' },
  { code: 'ur', label: 'Urdu', nativeLabel: 'اردو', bcp47: 'ur-PK' },
  { code: 'ar', label: 'Arabic', nativeLabel: 'العربية', bcp47: 'ar-SA' },
  { code: 'id', label: 'Indonesian', nativeLabel: 'Bahasa Indonesia', bcp47: 'id-ID' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español', bcp47: 'es-ES' },
  { code: 'fr', label: 'French', nativeLabel: 'Français', bcp47: 'fr-FR' },
  { code: 'ko', label: 'Korean', nativeLabel: '한국어', bcp47: 'ko-KR' },
  { code: 'pt', label: 'Portuguese', nativeLabel: 'Português', bcp47: 'pt-BR' },
  { code: 'de', label: 'German', nativeLabel: 'Deutsch', bcp47: 'de-DE' },
  { code: 'ru', label: 'Russian', nativeLabel: 'Русский', bcp47: 'ru-RU' },
  { code: 'tr', label: 'Turkish', nativeLabel: 'Türkçe', bcp47: 'tr-TR' },
  { code: 'th', label: 'Thai', nativeLabel: 'ไทย', bcp47: 'th-TH' },
  { code: 'vi', label: 'Vietnamese', nativeLabel: 'Tiếng Việt', bcp47: 'vi-VN' },
];

export const ORIGINAL_AUDIO_TRACK: AudioTrackOption = {
  id: 'audio-original',
  source: 'original',
  languageCode: 'original',
  label: 'Original Stream Audio',
  nativeLabel: 'Original (Japanese / Default)',
  badge: 'Original',
  description: 'Native episode soundtrack with full OST & voice acting.',
};

export function sanitizeAudioMixerPrefs(raw: Partial<AudioMixerPrefs> | null | undefined): AudioMixerPrefs {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_AUDIO_MIXER_PREFS };
  const clamp = (val: unknown, min: number, max: number, fallback: number): number => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.round(Math.max(min, Math.min(max, n)) * 100) / 100;
  };
  return {
    preferredAudioLang:
      typeof raw.preferredAudioLang === 'string' && raw.preferredAudioLang.trim()
        ? raw.preferredAudioLang.trim().toLowerCase()
        : DEFAULT_AUDIO_MIXER_PREFS.preferredAudioLang,
    autoDuck:
      typeof raw.autoDuck === 'boolean' ? raw.autoDuck : DEFAULT_AUDIO_MIXER_PREFS.autoDuck,
    originalDuckLevel: clamp(raw.originalDuckLevel, 0, 0.85, DEFAULT_AUDIO_MIXER_PREFS.originalDuckLevel),
    dubVolume: clamp(raw.dubVolume, 0.15, 1, DEFAULT_AUDIO_MIXER_PREFS.dubVolume),
    voiceSpeedBoost: clamp(raw.voiceSpeedBoost, 0.85, 1.35, DEFAULT_AUDIO_MIXER_PREFS.voiceSpeedBoost),
  };
}

export function loadAudioMixerPrefs(): AudioMixerPrefs {
  if (typeof window === 'undefined') return { ...DEFAULT_AUDIO_MIXER_PREFS };
  try {
    const raw = window.localStorage.getItem(AUDIO_PREFS_KEY);
    if (!raw) return { ...DEFAULT_AUDIO_MIXER_PREFS };
    return sanitizeAudioMixerPrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_AUDIO_MIXER_PREFS };
  }
}

export function saveAudioMixerPrefs(prefs: AudioMixerPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUDIO_PREFS_KEY, JSON.stringify(sanitizeAudioMixerPrefs(prefs)));
  } catch {
    // ignore
  }
}

const GLOBAL_DUB_MATCHERS: Array<{
  regex: RegExp;
  code: string;
  label: string;
  nativeLabel: string;
}> = [
  { regex: /\b(bangla\s*dub|bengali\s*dub|bangla|bengali|\bbn\s*dub)\b/i, code: 'bn', label: 'Bangla Dub', nativeLabel: 'বাংলা Dub' },
  { regex: /\b(hindi\s*dub|hin\s*dub|hindi)\b/i, code: 'hi', label: 'Hindi Dub', nativeLabel: 'हिन्दी Dub' },
  { regex: /\b(urdu\s*dub|urdu)\b/i, code: 'ur', label: 'Urdu Dub', nativeLabel: 'اردو Dub' },
  { regex: /\b(indo\s*dub|indonesian\s*dub|dub\s*indo|bahasa\s*indo)\b/i, code: 'id', label: 'Indonesian Dub', nativeLabel: 'Indo Dub' },
  { regex: /\b(arabic\s*dub|ar\s*dub|arabic)\b/i, code: 'ar', label: 'Arabic Dub', nativeLabel: 'العربية Dub' },
  { regex: /\b(spanish\s*dub|latino\s*dub|esp\s*dub|castellano|espa[ñn]ol)\b/i, code: 'es', label: 'Spanish Dub', nativeLabel: 'Español Dub' },
  { regex: /\b(portuguese\s*dub|dublado|pt-?br\s*dub)\b/i, code: 'pt', label: 'Portuguese Dub', nativeLabel: 'Português Dub' },
  { regex: /\b(french\s*dub|vf\b|french)\b/i, code: 'fr', label: 'French Dub', nativeLabel: 'Français Dub' },
  { regex: /\b(german\s*dub|ger\s*dub|deutsch)\b/i, code: 'de', label: 'German Dub', nativeLabel: 'Deutsch Dub' },
  { regex: /\b(russian\s*dub|rus\s*dub|anilibria|ru\s*dub)\b/i, code: 'ru', label: 'Russian Dub', nativeLabel: 'Русский Dub' },
  { regex: /\b(turkish\s*dub|tr\s*dub)\b/i, code: 'tr', label: 'Turkish Dub', nativeLabel: 'Türkçe Dub' },
  { regex: /\b(korean\s*dub|kr\s*dub)\b/i, code: 'ko', label: 'Korean Dub', nativeLabel: '한국어 Dub' },
  { regex: /\b(chinese\s*dub|mandarin\s*dub|cantonese\s*dub|cn\s*dub)\b/i, code: 'zh', label: 'Chinese Dub', nativeLabel: '中文 Dub' },
  { regex: /\b(thai\s*dub|th\s*dub)\b/i, code: 'th', label: 'Thai Dub', nativeLabel: 'ไทย Dub' },
  { regex: /\b(vietnamese\s*dub|vi\s*dub|thuyet\s*minh)\b/i, code: 'vi', label: 'Vietnamese Dub', nativeLabel: 'Tiếng Việt Dub' },
  { regex: /\b(tagalog\s*dub|filipino\s*dub)\b/i, code: 'tl', label: 'Filipino Dub', nativeLabel: 'Tagalog Dub' },
  { regex: /\b(italian\s*dub|ita\s*dub)\b/i, code: 'it', label: 'Italian Dub', nativeLabel: 'Italiano Dub' },
  { regex: /\b(tamil\s*dub|tam\s*dub)\b/i, code: 'ta', label: 'Tamil Dub', nativeLabel: 'தமிழ் Dub' },
  { regex: /\b(telugu\s*dub|tel\s*dub)\b/i, code: 'te', label: 'Telugu Dub', nativeLabel: 'తెలుగు Dub' },
  { regex: /\b(multi[\s-]*audio|dual[\s-]*audio)\b/i, code: 'en', label: 'Multi-Audio Dub', nativeLabel: 'Dual / Multi Audio' },
  { regex: /\b(eng\s*dub|english\s*dub|dubbed|\bdub\b)\b/i, code: 'en', label: 'English Dub', nativeLabel: 'English Dub' },
];

export function detectDubMirrorsFromQualities(
  qualities: QualityServerGroup[],
  opts?: { provider?: string; seriesTitle?: string; includeTitleTaggedServers?: boolean }
): AudioTrackOption[] {
  if (!Array.isArray(qualities) || qualities.length === 0) return [];
  const results: AudioTrackOption[] = [];
  const seen = new Set<string>();
  const seriesTitleLower = String(opts?.seriesTitle || '').toLowerCase();
  const seriesIsFanDub = /\b(fan[\s-]*dub|fandub|unofficial|community[\s-]*dub|amateur)\b/i.test(seriesTitleLower);
  const seriesMatchedLang = GLOBAL_DUB_MATCHERS.find((m) => m.regex.test(seriesTitleLower)) || null;

  for (const q of qualities) {
    for (const srv of q.serverList || []) {
      const serverCombined = `${q.title} ${srv.title}`.toLowerCase();
      const isFanDub =
        seriesIsFanDub ||
        /\b(fan[\s-]*dub|fandub|unofficial|community[\s-]*dub|amateur|ai[\s-]*dub|fdub)\b/i.test(serverCombined);
      const isMulti = /\b(multi[\s-]*audio|dual[\s-]*audio)\b/i.test(serverCombined);

      let matchedLang = GLOBAL_DUB_MATCHERS.find((m) => m.regex.test(serverCombined)) || null;
      if (!matchedLang && opts?.includeTitleTaggedServers && seriesMatchedLang) {
        matchedLang = seriesMatchedLang;
      }
      if (!matchedLang && isFanDub) {
        matchedLang = { regex: /.*/, code: 'en', label: 'Fan Dub', nativeLabel: 'Community Fan-Dub' };
      }
      if (!matchedLang || seen.has(`${opts?.provider || 'cur'}:${srv.serverId}`)) continue;
      seen.add(`${opts?.provider || 'cur'}:${srv.serverId}`);

      const originKind: AudioTrackOption['originKind'] = isFanDub
        ? 'unofficial'
        : isMulti
          ? 'multi'
          : 'official';
      const source: AudioTrackSource = isFanDub ? 'fan-dub' : 'dub-mirror';
      const badge = isFanDub
        ? 'Unofficial / Fan-Dub'
        : isMulti
          ? 'Multi-Audio Mirror'
          : 'Studio Dub Mirror';
      const providerNote = opts?.provider ? ` via ${opts.provider}` : '';

      results.push({
        id: `${source}-${opts?.provider || 'cur'}-${srv.serverId}`,
        source,
        originKind,
        languageCode: matchedLang.code,
        label: `${matchedLang.label} (${srv.title.trim()})`,
        nativeLabel: isFanDub ? `${matchedLang.nativeLabel} · Fan` : matchedLang.nativeLabel,
        badge,
        description: `Switch stream server to ${q.title} · ${srv.title.trim()}${providerNote}`,
        mirrorProvider: opts?.provider,
        mirrorQuality: q.title,
        mirrorServerTitle: srv.title.trim(),
        mirrorServerId: srv.serverId,
      });
    }
  }
  return results;
}

export function makeLiveDubAudioTrack(langCode: string): AudioTrackOption {
  const code = (langCode || 'bn').trim().toLowerCase();
  const preset = POPULAR_AUDIO_DUB_LANGUAGES.find((p) => p.code === code);
  if (preset) {
    return {
      id: `live-dub-${preset.code}`,
      source: 'live-dub',
      languageCode: preset.code,
      label: `${preset.label} Audio Track`,
      nativeLabel: preset.nativeLabel,
      badge: 'Live Synced Dub',
      description: `Synced ${preset.label} voice track with automatic original BGM ducking.`,
    };
  }
  const world = findTranslateLanguage(code);
  return {
    id: `live-dub-${world.code}`,
    source: 'live-dub',
    languageCode: world.code,
    label: `${world.name} Audio Track`,
    nativeLabel: world.nativeName,
    badge: 'Live Synced Dub',
    description: `Synced ${world.name} voice track with automatic original BGM ducking.`,
  };
}

export function buildAvailableAudioTracks(opts: {
  hlsAudioTracks?: HlsNativeAudioTrackInfo[];
  qualities?: QualityServerGroup[];
  externalDubTracks?: AudioTrackOption[];
  originLabel?: string;
}): AudioTrackOption[] {
  const list: AudioTrackOption[] = [
    {
      ...ORIGINAL_AUDIO_TRACK,
      nativeLabel: opts.originLabel ? `Original (${opts.originLabel})` : ORIGINAL_AUDIO_TRACK.nativeLabel,
    },
  ];

  const hlsTracks = Array.isArray(opts.hlsAudioTracks) ? opts.hlsAudioTracks : [];
  if (hlsTracks.length > 1) {
    for (const t of hlsTracks) {
      const lang = (t.lang || 'und').toLowerCase();
      list.push({
        id: `hls-audio-${t.id}`,
        source: 'hls-native',
        originKind: 'official',
        languageCode: lang,
        label: t.name || `Stream Track #${t.id + 1}`,
        nativeLabel: t.name || `Audio Track ${t.id + 1}`,
        badge: 'HLS Multi-Audio',
        description: `Embedded stream audio track (${lang.toUpperCase()})`,
        hlsTrackId: t.id,
      });
    }
  }

  const seenMirrors = new Set<string>();
  const addMirror = (t: AudioTrackOption) => {
    const key = `${t.mirrorProvider || 'cur'}:${t.mirrorServerId || t.id}`;
    if (seenMirrors.has(key)) return;
    seenMirrors.add(key);
    list.push(t);
  };

  for (const t of detectDubMirrorsFromQualities(opts.qualities || [])) {
    addMirror(t);
  }
  if (Array.isArray(opts.externalDubTracks)) {
    for (const t of opts.externalDubTracks) {
      addMirror(t);
    }
  }

  for (const preset of POPULAR_AUDIO_DUB_LANGUAGES) {
    list.push(makeLiveDubAudioTrack(preset.code));
  }

  return list;
}

export function computeDuckedVideoVolume(
  baseVolume: number,
  isDubSpeaking: boolean,
  autoDuck: boolean,
  originalDuckLevel: number
): number {
  const safeBase = Math.max(0, Math.min(1, Number.isFinite(baseVolume) ? baseVolume : 1));
  if (!isDubSpeaking || !autoDuck) return safeBase;
  const safeDuck = Math.max(0, Math.min(0.85, Number.isFinite(originalDuckLevel) ? originalDuckLevel : 0.22));
  return Math.round(safeBase * safeDuck * 1000) / 1000;
}

export function getOrderedSubtitleCandidates(
  tracks: OnlineSubtitleTrack[],
  preferredLang: string,
  appLanguage: 'en' | 'bn' = 'en'
): OnlineSubtitleTrack[] {
  if (!Array.isArray(tracks) || tracks.length === 0) return [];
  const normPref = (preferredLang || '').trim().toLowerCase();
  if (normPref === 'off') return [];

  const desiredCodes: string[] = [];
  if (normPref) desiredCodes.push(normPref);
  const defaultCode = appLanguage === 'bn' ? 'bn' : 'en';
  if (!desiredCodes.includes(defaultCode)) desiredCodes.push(defaultCode);
  if (!desiredCodes.includes('en')) desiredCodes.push('en');
  if (!desiredCodes.includes('bn')) desiredCodes.push('bn');

  const ordered: OnlineSubtitleTrack[] = [];
  const seen = new Set<string>();

  for (const code of desiredCodes) {
    const matches = tracks.filter((t) => t.languageCode.toLowerCase() === code);
    for (const m of matches) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        ordered.push(m);
      }
    }
  }

  const rest = [...tracks]
    .filter((t) => !seen.has(t.id))
    .sort((a, b) => {
      const mDiff = (b.isBestMatch ? 1 : 0) - (a.isBestMatch ? 1 : 0);
      if (mDiff !== 0) return mDiff;
      return getSubtitleLanguagePriority(b.languageCode) - getSubtitleLanguagePriority(a.languageCode);
    });

  return [...ordered, ...rest];
}

export function pickBestAutoSubtitleTrack(
  tracks: OnlineSubtitleTrack[],
  preferredLang: string,
  appLanguage: 'en' | 'bn' = 'en'
): OnlineSubtitleTrack | null {
  return getOrderedSubtitleCandidates(tracks, preferredLang, appLanguage)[0] || null;
}

export function normalizeTtsText(rawText: string): string {
  const cleaned = String(rawText || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\[Note:[^\]]*\]/gi, ' ')
    .replace(/^\s*♪.*♪\s*$/gm, ' ')
    .replace(/[♪♫]/g, ' ')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned;
}

export function splitTtsChunks(text: string, maxChars = 175): string[] {
  const clean = normalizeTtsText(text);
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const chunks: string[] = [];
  let remaining = clean;
  while (remaining.length > maxChars) {
    let splitAt = -1;
    for (let i = maxChars; i >= Math.floor(maxChars * 0.45); i--) {
      const ch = remaining[i];
      if (ch === '.' || ch === '!' || ch === '?' || ch === '।' || ch === ',' || ch === ';' || ch === ' ') {
        splitAt = i + 1;
        break;
      }
    }
    if (splitAt <= 0) splitAt = maxChars;
    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks.filter(Boolean);
}

/**
 * Computes an adaptive TTS playback rate so longer dialogue lines fit cleanly inside
 * tight anime subtitle cue windows instead of being cut off by the next cue.
 */
export function computeAdaptiveCuePlaybackRate(
  text: string,
  cueDurationSec: number,
  baseRate: number
): number {
  const safeBase = Math.max(0.75, Math.min(1.5, Number.isFinite(baseRate) ? baseRate : 1.05));
  const cleanLen = normalizeTtsText(text).length;
  if (!Number.isFinite(cueDurationSec) || cueDurationSec <= 0.3 || cleanLen <= 12) {
    return safeBase;
  }
  // Typical TTS speed is ~13–15 chars/sec at 1.0x
  const estimatedSpeechSec = cleanLen / (14 * safeBase);
  if (estimatedSpeechSec <= cueDurationSec * 0.92) {
    return safeBase;
  }
  const pressure = estimatedSpeechSec / Math.max(0.8, cueDurationSec);
  const boosted = safeBase * Math.min(1.38, Math.max(1, pressure * 0.94));
  return Math.round(Math.max(safeBase, Math.min(1.52, boosted)) * 100) / 100;
}

// Tiny silent WAV (0.05s PCM) used strictly to unlock browser autoplay on user tap
const SILENT_UNLOCK_WAV =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

export class LiveDubAudioPlayer {
  private persistentAudioEl: HTMLAudioElement | null = null;
  private audioEl: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private unlocked = false;
  private blobCache = new Map<string, string>();
  private inflight = new Map<string, Promise<string | null>>();
  private playSeq = 0;
  private speaking = false;
  private disposed = false;
  private volume = 0.95;
  private playbackRate = 1.05;
  private onSpeakingChange?: (speaking: boolean) => void;

  constructor(opts?: { onSpeakingChange?: (speaking: boolean) => void }) {
    this.onSpeakingChange = opts?.onSpeakingChange;
  }

  private ensurePersistentAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.persistentAudioEl) {
      const el = new Audio();
      el.preload = 'auto';
      this.persistentAudioEl = el;
    }
    return this.persistentAudioEl;
  }

  /**
   * Must be called synchronously inside a user tap/click handler BEFORE async fetches
   * so Chrome, Safari, Android WebView, and iframe sandboxes permit subsequent audio clips.
   */
  public unlockAudio(): void {
    if (this.disposed || typeof window === 'undefined') return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        if (!this.audioCtx) {
          this.audioCtx = new AudioCtx();
        }
        if (this.audioCtx.state === 'suspended') {
          void this.audioCtx.resume().catch(() => {});
        }
      }
    } catch {
      // ignore AudioContext restriction
    }

    if (!this.unlocked) {
      const el = this.ensurePersistentAudio();
      if (el) {
        try {
          el.volume = 0.01;
          el.src = SILENT_UNLOCK_WAV;
          const p = el.play();
          if (p && typeof p.then === 'function') {
            p.then(() => {
              this.unlocked = true;
              if (this.audioEl !== el) {
                el.pause();
                el.currentTime = 0;
              }
            }).catch(() => {});
          } else {
            this.unlocked = true;
          }
        } catch {
          // ignore
        }
      }
    }
  }

  private setSpeaking(next: boolean): void {
    if (this.speaking === next) return;
    this.speaking = next;
    this.onSpeakingChange?.(next);
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.audioEl) {
      this.audioEl.volume = this.volume;
    }
  }

  public setPlaybackRate(rate: number): void {
    this.playbackRate = Math.max(0.75, Math.min(1.65, rate));
    if (this.audioEl) {
      this.audioEl.playbackRate = this.playbackRate;
    }
  }

  private makeKey(lang: string, text: string): string {
    return `${lang.toLowerCase()}::${text}`;
  }

  private async fetchClipBlobUrl(lang: string, text: string): Promise<string | null> {
    if (this.disposed || typeof window === 'undefined') return null;
    const key = this.makeKey(lang, text);
    const cached = this.blobCache.get(key);
    if (cached) return cached;

    const existing = this.inflight.get(key);
    if (existing) return existing;

    const p = (async () => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 4500);
      try {
        const url = `/api/audio/tts?lang=${encodeURIComponent(lang)}&text=${encodeURIComponent(text)}`;
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) return null;
        const blob = await res.blob();
        if (this.disposed || blob.size < 200) return null;
        const objUrl = URL.createObjectURL(blob);
        if (this.blobCache.size > 64) {
          const oldestKey = this.blobCache.keys().next().value;
          if (oldestKey) {
            const oldUrl = this.blobCache.get(oldestKey);
            if (oldUrl) URL.revokeObjectURL(oldUrl);
            this.blobCache.delete(oldestKey);
          }
        }
        this.blobCache.set(key, objUrl);
        return objUrl;
      } catch {
        return null;
      } finally {
        window.clearTimeout(timeoutId);
        this.inflight.delete(key);
      }
    })();

    this.inflight.set(key, p);
    return p;
  }

  public prefetchUpcoming(cues: SubtitleCue[], currentTimeSec: number, lang: string, count = 5): void {
    if (this.disposed || !cues.length || !lang || lang === 'original') return;
    let prefetched = 0;
    for (let i = 0; i < cues.length && prefetched < count; i++) {
      const cue = cues[i];
      if (cue.start >= currentTimeSec - 0.5 && cue.start <= currentTimeSec + 28) {
        const chunks = splitTtsChunks(cue.text);
        if (chunks[0]) {
          void this.fetchClipBlobUrl(lang, chunks[0]);
          prefetched++;
        }
      }
    }
  }

  public async speakCue(
    rawText: string,
    lang: string,
    opts?: { volume?: number; playbackRate?: number; cueDurationSec?: number }
  ): Promise<void> {
    if (this.disposed || typeof window === 'undefined') return;
    const chunks = splitTtsChunks(rawText);
    if (chunks.length === 0) return;

    if (typeof opts?.volume === 'number') this.setVolume(opts.volume);
    const desiredBaseRate =
      typeof opts?.playbackRate === 'number' ? opts.playbackRate : this.playbackRate;
    const effectiveRate =
      typeof opts?.cueDurationSec === 'number'
        ? computeAdaptiveCuePlaybackRate(rawText, opts.cueDurationSec, desiredBaseRate)
        : desiredBaseRate;
    this.setPlaybackRate(effectiveRate);

    this.stop();
    const mySeq = ++this.playSeq;

    // Pre-fetch remaining chunks in parallel while playing chunk 0
    if (chunks.length > 1) {
      for (let i = 1; i < chunks.length; i++) {
        void this.fetchClipBlobUrl(lang, chunks[i]);
      }
    }

    for (const chunk of chunks) {
      if (this.disposed || mySeq !== this.playSeq) return;
      const clipUrl = await this.fetchClipBlobUrl(lang, chunk);
      if (this.disposed || mySeq !== this.playSeq) return;

      if (clipUrl) {
        const played = await this.playAudioUrl(clipUrl, mySeq);
        if (played) continue;
      }
      if (this.disposed || mySeq !== this.playSeq) return;
      await this.speakViaWebSpeech(chunk, lang, mySeq);
    }

    if (mySeq === this.playSeq) {
      this.setSpeaking(false);
    }
  }

  private playAudioUrl(url: string, seq: number): Promise<boolean> {
    return new Promise((resolve) => {
      if (this.disposed || seq !== this.playSeq) {
        resolve(false);
        return;
      }
      try {
        const audio = this.ensurePersistentAudio() || new Audio();
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
        audio.src = url;
        audio.currentTime = 0;
        audio.volume = this.volume;
        audio.playbackRate = this.playbackRate;
        this.audioEl = audio;

        let settled = false;
        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          audio.onended = null;
          audio.onerror = null;
          if (this.audioEl === audio) {
            this.audioEl = null;
          }
          resolve(ok);
        };

        audio.onended = () => finish(true);
        audio.onerror = () => finish(false);

        this.setSpeaking(true);
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise
            .then(() => {
              this.unlocked = true;
            })
            .catch(() => {
              finish(false);
            });
        }
      } catch {
        resolve(false);
      }
    });
  }

  private speakViaWebSpeech(text: string, lang: string, seq: number): Promise<void> {
    return new Promise((resolve) => {
      if (
        this.disposed ||
        seq !== this.playSeq ||
        typeof window === 'undefined' ||
        !('speechSynthesis' in window)
      ) {
        resolve();
        return;
      }
      try {
        const synth = window.speechSynthesis;
        synth.cancel();
        const preset = POPULAR_AUDIO_DUB_LANGUAGES.find((p) => p.code === lang.toLowerCase());
        const bcp = preset?.bcp47 || lang;
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = bcp;
        utter.rate = Math.max(0.8, Math.min(1.5, this.playbackRate));
        utter.volume = this.volume;

        const voices = synth.getVoices();
        const base = bcp.split('-')[0].toLowerCase();
        const match =
          voices.find((v) => v.lang.toLowerCase() === bcp.toLowerCase()) ||
          voices.find((v) => v.lang.toLowerCase().startsWith(base));
        if (match) utter.voice = match;

        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        const safetyTimer = window.setTimeout(done, 7000);

        utter.onstart = () => {
          if (seq === this.playSeq) this.setSpeaking(true);
        };
        utter.onend = () => {
          window.clearTimeout(safetyTimer);
          done();
        };
        utter.onerror = () => {
          window.clearTimeout(safetyTimer);
          done();
        };
        this.setSpeaking(true);
        synth.speak(utter);
      } catch {
        resolve();
      }
    });
  }

  public stop(): void {
    this.playSeq++;
    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.currentTime = 0;
        this.audioEl.onended = null;
        this.audioEl.onerror = null;
      } catch {
        // ignore
      }
      this.audioEl = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    this.setSpeaking(false);
  }

  public dispose(): void {
    this.disposed = true;
    this.stop();
    if (this.persistentAudioEl) {
      try {
        this.persistentAudioEl.pause();
        this.persistentAudioEl.removeAttribute('src');
        this.persistentAudioEl.load();
      } catch {
        // ignore
      }
      this.persistentAudioEl = null;
    }
    if (this.audioCtx) {
      try {
        void this.audioCtx.close().catch(() => {});
      } catch {
        // ignore
      }
      this.audioCtx = null;
    }
    for (const url of this.blobCache.values()) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    }
    this.blobCache.clear();
    this.inflight.clear();
  }
}
