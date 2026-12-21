import { useEffect, useState } from 'react';
import type { MediaOrigin, MediaType } from '../types/media';

interface MediaPosterProps {
  src: string;
  fallbackSrc?: string;
  alt: string;
  title: string;
  lookupTitle?: string;
  origin?: MediaOrigin;
  mediaType?: MediaType;
  eager?: boolean;
  className?: string;
}

const EAGER_PROXY_RE =
  /^(http:\/\/|https?:\/\/[^/]*(otakudesu|samehadaku|komiku|desustream|shikimori|mangadex|weebcentral|compsci88|planeptune|lowee|leanbox|lastation|mangapill|readdetectiveconan|mangakatana|mkcdn|wp\.com|blogspot|blogger)\.|https?:\/\/.*(?:missing_original|missing_preview|noimage\.))/i;

function getInitialImageSource(
  rawSrc: string,
  title = '',
  mediaType = 'Anime'
): { url: string; usedProxy: boolean } {
  const trimmed = String(rawSrc || '').trim();
  if (!trimmed) {
    if (title.trim().length >= 2) {
      return {
        url: `/api/artwork/${encodeURIComponent(title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48) || 'poster')}.svg?title=${encodeURIComponent(title.trim())}&mediaType=${encodeURIComponent(mediaType)}`,
        usedProxy: true,
      };
    }
    return { url: '', usedProxy: true };
  }
  if (trimmed.startsWith('/api/artwork/')) {
    const hasTitle = /[?&]title=/.test(trimmed);
    if (!hasTitle && title.trim().length >= 2) {
      const sep = trimmed.includes('?') ? '&' : '?';
      return {
        url: `${trimmed}${sep}title=${encodeURIComponent(title.trim())}&mediaType=${encodeURIComponent(mediaType)}`,
        usedProxy: true,
      };
    }
    return { url: trimmed, usedProxy: true };
  }
  if (
    trimmed.startsWith('/api/') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('/src/assets/')
  ) {
    return { url: trimmed, usedProxy: true };
  }
  if (EAGER_PROXY_RE.test(trimmed)) {
    return {
      url: `/api/image-proxy?url=${encodeURIComponent(trimmed)}&title=${encodeURIComponent(title)}&mediaType=${encodeURIComponent(mediaType)}`,
      usedProxy: true,
    };
  }
  return { url: trimmed, usedProxy: false };
}

export function MediaPoster({
  src,
  fallbackSrc,
  alt,
  title,
  lookupTitle,
  origin = 'Global',
  mediaType = 'Anime',
  eager = false,
  className = '',
}: MediaPosterProps) {
  const effectiveLookupTitle = String(lookupTitle || title || '').trim();
  const effectiveInitialRaw = String(src || '').trim() || String(fallbackSrc || '').trim();
  const initial = getInitialImageSource(effectiveInitialRaw, effectiveLookupTitle, mediaType);
  const [activeRawSrc, setActiveRawSrc] = useState(effectiveInitialRaw);
  const [imgSrc, setImgSrc] = useState(initial.url);
  const [triedProxy, setTriedProxy] = useState(initial.usedProxy);
  const [triedFallback, setTriedFallback] = useState(
    !fallbackSrc || String(src || '').trim() === String(fallbackSrc || '').trim()
  );
  const [failed, setFailed] = useState(!initial.url);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const cleanPrimary = String(src || '').trim();
    const cleanFallback = String(fallbackSrc || '').trim();
    const startRaw = cleanPrimary || cleanFallback;
    const next = getInitialImageSource(startRaw, effectiveLookupTitle, mediaType);
    setActiveRawSrc(startRaw);
    setImgSrc(next.url);
    setTriedProxy(next.usedProxy);
    setTriedFallback(!cleanFallback || startRaw === cleanFallback);
    setFailed(!next.url);
    setLoaded(false);
  }, [src, fallbackSrc, effectiveLookupTitle, mediaType]);

  const handleError = () => {
    if (!triedProxy && /^https?:\/\//i.test(activeRawSrc)) {
      setTriedProxy(true);
      setImgSrc(
        `/api/image-proxy?url=${encodeURIComponent(activeRawSrc)}&title=${encodeURIComponent(effectiveLookupTitle)}&mediaType=${encodeURIComponent(mediaType)}`
      );
      return;
    }
    const cleanFallback = String(fallbackSrc || '').trim();
    if (!triedFallback && cleanFallback && cleanFallback !== activeRawSrc) {
      const next = getInitialImageSource(cleanFallback, effectiveLookupTitle, mediaType);
      setTriedFallback(true);
      setActiveRawSrc(cleanFallback);
      setTriedProxy(next.usedProxy);
      setImgSrc(next.url);
      return;
    }
    setFailed(true);
  };

  if (failed || !imgSrc) {
    return (
      <div
        className={`relative flex flex-col justify-end p-4 bg-gradient-to-b from-[#1A1429] via-[#100C1C] to-[#08060E] border border-[#a855f7]/20 overflow-hidden ${className}`}
        role="img"
        aria-label={alt || title}
      >
        <div
          className="absolute inset-0 opacity-45"
          style={{
            backgroundImage:
              'radial-gradient(circle at 75% 22%, rgba(168, 85, 247, 0.45), transparent 55%)',
          }}
        />
        <span className="relative text-[11px] font-medium text-[#c084fc] tracking-wide">
          {origin} · {mediaType}
        </span>
        <span className="relative mt-1 text-sm font-semibold text-[#F4F5F7] line-clamp-3 leading-snug">
          {title}
        </span>
      </div>
    );
  }

  return (
    <img
      src={imgSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={handleError}
      onLoad={(e) => {
        if (e.currentTarget.naturalWidth === 0) {
          handleError();
        } else {
          setLoaded(true);
        }
      }}
      className={`${className} transition-opacity duration-300 ${loaded || eager ? 'opacity-100' : 'opacity-85'}`}
    />
  );
}

