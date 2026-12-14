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
  /^(http:\/\/|https?:\/\/[^/]*(otakudesu|samehadaku|komiku|desustream|shikimori|mangadex|wp\.com|blogspot|blogger)\.)/i;

function getInitialImageSource(rawSrc: string, title = ''): { url: string; usedProxy: boolean } {
  const trimmed = String(rawSrc || '').trim();
  if (!trimmed) return { url: '', usedProxy: true };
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
      url: `/api/image-proxy?url=${encodeURIComponent(trimmed)}&title=${encodeURIComponent(title)}`,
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
  const initial = getInitialImageSource(effectiveInitialRaw, effectiveLookupTitle);
  const [activeRawSrc, setActiveRawSrc] = useState(effectiveInitialRaw);
  const [imgSrc, setImgSrc] = useState(initial.url);
  const [triedProxy, setTriedProxy] = useState(initial.usedProxy);
  const [triedFallback, setTriedFallback] = useState(
    !fallbackSrc || String(src || '').trim() === String(fallbackSrc || '').trim()
  );
  const [failed, setFailed] = useState(!initial.url);

  useEffect(() => {
    const cleanPrimary = String(src || '').trim();
    const cleanFallback = String(fallbackSrc || '').trim();
    const startRaw = cleanPrimary || cleanFallback;
    const next = getInitialImageSource(startRaw, effectiveLookupTitle);
    setActiveRawSrc(startRaw);
    setImgSrc(next.url);
    setTriedProxy(next.usedProxy);
    setTriedFallback(!cleanFallback || startRaw === cleanFallback);
    setFailed(!next.url);
  }, [src, fallbackSrc, effectiveLookupTitle]);

  const handleError = () => {
    if (!triedProxy && /^https?:\/\//i.test(activeRawSrc)) {
      setTriedProxy(true);
      setImgSrc(
        `/api/image-proxy?url=${encodeURIComponent(activeRawSrc)}&title=${encodeURIComponent(effectiveLookupTitle)}`
      );
      return;
    }
    const cleanFallback = String(fallbackSrc || '').trim();
    if (!triedFallback && cleanFallback && cleanFallback !== activeRawSrc) {
      const next = getInitialImageSource(cleanFallback, effectiveLookupTitle);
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
      onError={handleError}
      onLoad={(e) => {
        if (e.currentTarget.naturalWidth === 0) {
          handleError();
        }
      }}
      className={className}
    />
  );
}

