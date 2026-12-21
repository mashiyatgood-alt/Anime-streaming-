export const MAX_CUSTOM_AVATAR_URL_CHARS = 9_500;
export const MAX_CUSTOM_BANNER_URL_CHARS = 15_500;
export const MAX_CUSTOMIZATION_PAYLOAD_CHARS = 30_500;

export const STICKY_PROFILE_MEDIA_KEY = 'soraka_active_device_profile_media_v1';

const SAFE_DATA_IMAGE_RE = /^data:image\/(webp|jpeg|jpg|png|gif);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_HTTP_IMAGE_RE = /^https?:\/\/[^\s"'<>]+$/i;
const SAFE_LOCAL_ASSET_RE = /^\/(?:api|assets)\/[^\s"'<>]+$/i;

export function sanitizeProfileMediaUrl(
  value: unknown,
  maxChars: number = MAX_CUSTOM_BANNER_URL_CHARS
): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxChars) return '';
  if (SAFE_HTTP_IMAGE_RE.test(trimmed)) return trimmed;
  if (SAFE_LOCAL_ASSET_RE.test(trimmed)) return trimmed;
  if (SAFE_DATA_IMAGE_RE.test(trimmed)) return trimmed;
  return '';
}

export function isCloudSafeProfileMediaUrl(
  url: string,
  kind: 'avatar' | 'banner'
): boolean {
  const limit = kind === 'avatar' ? MAX_CUSTOM_AVATAR_URL_CHARS : MAX_CUSTOM_BANNER_URL_CHARS;
  return Boolean(sanitizeProfileMediaUrl(url, limit));
}

export function fitProfileMediaToPayloadBudget<T extends {
  discordProfile: {
    customPhotoUrl?: string;
    customBannerUrl?: string;
  };
}>(state: T, maxBytes: number = MAX_CUSTOMIZATION_PAYLOAD_CHARS): T {
  const serialized = JSON.stringify(state);
  if (serialized.length <= maxBytes) return state;

  // Step 1: Drop inline data URL banner if too big (preserve HTTPS/local URLs)
  const clone: T = {
    ...state,
    discordProfile: { ...state.discordProfile },
  };
  if (
    clone.discordProfile.customBannerUrl &&
    clone.discordProfile.customBannerUrl.startsWith('data:')
  ) {
    clone.discordProfile.customBannerUrl = '';
    if (JSON.stringify(clone).length <= maxBytes) return clone;
  }

  // Step 2: Drop inline data URL avatar if still over budget
  if (
    clone.discordProfile.customPhotoUrl &&
    clone.discordProfile.customPhotoUrl.startsWith('data:')
  ) {
    clone.discordProfile.customPhotoUrl = '';
  }
  return clone;
}

export function mergeProfileMediaUrl(
  preferred: string | undefined,
  fallback: string | undefined,
  maxChars: number
): string | undefined {
  const cleanPreferred = sanitizeProfileMediaUrl(preferred, maxChars);
  if (cleanPreferred) return cleanPreferred;
  if (preferred === '') return '';
  const cleanFallback = sanitizeProfileMediaUrl(fallback, maxChars);
  return cleanFallback || undefined;
}

export function compressCanvasImageForCloud(
  img: HTMLImageElement,
  kind: 'avatar' | 'banner'
): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const maxChars = kind === 'avatar' ? MAX_CUSTOM_AVATAR_URL_CHARS : MAX_CUSTOM_BANNER_URL_CHARS;
  const attempts =
    kind === 'avatar'
      ? [
          { size: 192, quality: 0.78 },
          { size: 160, quality: 0.68 },
          { size: 128, quality: 0.58 },
          { size: 112, quality: 0.48 },
        ]
      : [
          { width: 640, quality: 0.72 },
          { width: 520, quality: 0.62 },
          { width: 420, quality: 0.54 },
          { width: 340, quality: 0.46 },
        ];

  const mimes = ['image/webp', 'image/jpeg'];

  for (const step of attempts) {
    if (kind === 'avatar' && 'size' in step) {
      canvas.width = step.size;
      canvas.height = step.size;
      const minSide = Math.max(1, Math.min(img.width || step.size, img.height || step.size));
      const sx = Math.max(0, ((img.width || minSide) - minSide) / 2);
      const sy = Math.max(0, ((img.height || minSide) - minSide) / 2);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, step.size, step.size);
    } else if ('width' in step) {
      const targetW = Math.min(step.width, Math.max(1, img.width || step.width));
      const ratio = img.width > 0 ? img.height / img.width : 0.36;
      const targetH = Math.max(120, Math.min(360, Math.round(targetW * ratio)));
      canvas.width = targetW;
      canvas.height = targetH;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, targetW, targetH);
    }

    for (const mime of mimes) {
      try {
        const dataUrl = canvas.toDataURL(mime, step.quality);
        if (dataUrl.startsWith(`data:${mime};base64,`) && dataUrl.length <= maxChars) {
          return dataUrl;
        }
      } catch {
        // Ignore unsupported format
      }
    }
  }

  return '';
}
