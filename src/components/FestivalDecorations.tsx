import React from 'react';
import { useFestival } from '../context/FestivalContext';
import { useI18n } from '../context/I18nContext';
import type { FestivalId } from '../utils/festivalEngine';

const AMBIENT_PARTICLES = Array.from({ length: 24 }, (_, idx) => {
  const left = ((idx * 17 + 7) % 94) + 3;
  const dur = 10 + (idx % 7) * 2.1;
  const delay = -((idx * 1.35) % 14);
  const drift = (idx % 2 === 0 ? 1 : -1) * (12 + (idx % 5) * 6);
  const size = idx % 4 === 0 ? 15 : idx % 3 === 0 ? 11 : 8;
  const variant = idx % 3;
  const rot = (idx * 37) % 360;
  return { id: idx, left, dur, delay, drift, size, variant, rot };
});

/**
 * Shared hanging charm renderer so desktop nav garland and mobile header ribbon
 * share 100% visual parity across all 6 international festivals.
 */
function FestivalHangingCharm({
  festival,
  color,
  delay,
  index,
  compact = false,
}: {
  festival: FestivalId;
  color: string;
  delay: string;
  index: number;
  compact?: boolean;
}) {
  if (festival === 'eid') {
    const w = compact ? 9 : 11;
    const h = compact ? 13 : 15;
    return (
      <span
        style={{
          color,
          animationDelay: delay,
          filter: `drop-shadow(0 0 6px ${color})`,
        }}
        className="soraka-lantern-sway soraka-bulb-twinkle block"
      >
        <svg width={w} height={h} viewBox="0 0 12 16" fill="none">
          <path d="M6 0.5L9 3.5H3L6 0.5Z" fill="#d97706" />
          <polygon points="3,3.5 9,3.5 8,11.5 4,11.5" fill={color} />
          <line x1="6" y1="3.5" x2="6" y2="11.5" stroke="#fffbeb" strokeOpacity="0.65" strokeWidth="0.9" />
          <polygon points="4,11.5 8,11.5 6,15" fill="#b45309" />
        </svg>
      </span>
    );
  }

  if (festival === 'halloween') {
    const isPumpkin = index % 2 === 0;
    if (isPumpkin) {
      const w = compact ? 11 : 13;
      const h = compact ? 10 : 12;
      return (
        <span
          style={{
            color: '#f97316',
            animationDelay: delay,
            filter: 'drop-shadow(0 0 6px rgba(249,115,22,0.8))',
          }}
          className="soraka-lantern-sway soraka-bulb-twinkle block"
        >
          <svg width={w} height={h} viewBox="0 0 14 12" fill="none">
            <rect x="6.2" y="0" width="1.6" height="2.4" rx="0.6" fill="#65a30d" />
            <ellipse cx="7" cy="7" rx="6" ry="4.5" fill="#ea580c" />
            <ellipse cx="7" cy="7" rx="3.4" ry="4.4" fill="#f97316" />
            <polygon points="4.3,5.5 5.8,6.5 4.1,6.8" fill="#fef08a" />
            <polygon points="9.7,5.5 8.2,6.5 9.9,6.8" fill="#fef08a" />
            <path d="M4.6 8.6C5.8 9.6 8.2 9.6 9.4 8.6" stroke="#fef08a" strokeWidth="0.9" strokeLinecap="round" />
          </svg>
        </span>
      );
    }
    return (
      <span
        style={{
          color,
          backgroundColor: color,
          boxShadow: `0 0 9px ${color}, 0 0 16px ${color}`,
          animationDelay: delay,
        }}
        className={`${compact ? 'w-2 h-3' : 'w-2.5 h-3.5'} rounded-b-full rounded-t-sm block soraka-bulb-twinkle`}
      />
    );
  }

  if (festival === 'newyear') {
    const sz = compact ? 11 : 13;
    return (
      <span
        style={{
          color,
          animationDelay: delay,
          filter: `drop-shadow(0 0 7px ${color})`,
        }}
        className="soraka-lantern-sway soraka-bulb-twinkle block"
      >
        <svg width={sz} height={sz} viewBox="0 0 14 14" fill="none">
          <path
            d="M7 0.5L8.7 5.3L13.5 7L8.7 8.7L7 13.5L5.3 8.7L0.5 7L5.3 5.3L7 0.5Z"
            fill={color}
          />
          <circle cx="7" cy="7" r="1.4" fill="#ffffff" />
        </svg>
      </span>
    );
  }

  if (festival === 'sakura') {
    const sz = compact ? 10 : 12;
    return (
      <span
        style={{
          color,
          animationDelay: delay,
          filter: `drop-shadow(0 0 7px ${color})`,
        }}
        className="soraka-lantern-sway soraka-bulb-twinkle block"
      >
        <svg width={sz} height={sz + 2} viewBox="0 0 12 14" fill="none">
          <circle cx="6" cy="7" r="4.6" fill={color} />
          <circle cx="6" cy="7" r="2.2" fill="#fff1f2" opacity="0.72" />
          <path d="M4.2 11.4H7.8L6.8 13.4H5.2L4.2 11.4Z" fill="#db2777" />
          <line x1="6" y1="0" x2="6" y2="2.6" stroke="#f9a8d4" strokeWidth="1" />
        </svg>
      </span>
    );
  }

  if (festival === 'valentine') {
    const sz = compact ? 10 : 12;
    return (
      <span
        style={{
          color,
          animationDelay: delay,
          filter: `drop-shadow(0 0 7px ${color})`,
        }}
        className="soraka-lantern-sway soraka-bulb-twinkle block"
      >
        <svg width={sz} height={sz} viewBox="0 0 14 14" fill="none">
          <path
            d="M7 12.6C7 12.6 1.6 9.1 1.6 5.2C1.6 3.3 3 2 4.7 2C5.8 2 6.6 2.6 7 3.4C7.4 2.6 8.2 2 9.3 2C11 2 12.4 3.3 12.4 5.2C12.4 9.1 7 12.6 7 12.6Z"
            fill={color}
          />
          <circle cx="4.8" cy="4.4" r="0.9" fill="#ffe4e6" opacity="0.85" />
        </svg>
      </span>
    );
  }

  // Christmas classic sculpted glowing teardrop bulb
  return (
    <span
      style={{
        color,
        backgroundColor: color,
        boxShadow: `0 0 10px ${color}, 0 0 18px ${color}`,
        animationDelay: delay,
      }}
      className={`${compact ? 'w-2 h-3' : 'w-2.5 h-3.5'} rounded-b-full rounded-t-sm block soraka-bulb-twinkle`}
    />
  );
}

/**
 * Custom crisp SVG ornament docked onto the soraka.tv brand logo corner.
 * Uses tilted bob for hats/pumpkins and upright float for symmetric icons.
 */
export function FestivalLogoBadge() {
  const { currentFestival, isFestivalActive } = useFestival();
  if (!isFestivalActive) return null;

  const isTilted = currentFestival === 'christmas' || currentFestival === 'halloween';

  return (
    <span
      aria-hidden="true"
      data-testid="festival-logo-badge"
      data-festival={currentFestival}
      className={`absolute -top-2 -right-2 sm:-top-2.5 sm:-right-2.5 z-30 pointer-events-none select-none ${
        isTilted ? 'soraka-hat-bob' : 'soraka-ornament-float'
      }`}
    >
      {currentFestival === 'christmas' && (
        <svg
          width="34"
          height="30"
          viewBox="0 0 34 30"
          fill="none"
          className="w-7 h-6 sm:w-8 sm:h-7 drop-shadow-[0_3px_8px_rgba(220,38,38,0.65)]"
        >
          <defs>
            <linearGradient id="sorakaSantaRed" x1="4" y1="2" x2="26" y2="24" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ff4d5a" />
              <stop offset="55%" stopColor="#dc2626" />
              <stop offset="100%" stopColor="#991b1b" />
            </linearGradient>
          </defs>
          <path
            d="M4 21C5 10 13 3 22 4C27 4.6 30 9 30 14C27 12.2 24 12.5 22 14.2C20.8 17 20 19.5 20.5 21.5L4 21Z"
            fill="url(#sorakaSantaRed)"
          />
          <path d="M18 11C21 10 24.5 11.2 27.5 13.5" stroke="#7f1d1d" strokeWidth="1.2" strokeLinecap="round" opacity="0.55" />
          <path
            d="M2.5 21.5C2.5 19.3 4.3 18 6.4 18.4C7.8 17.5 10.2 17.5 11.6 18.5C13.2 17.6 15.6 17.7 17 18.7C18.8 18.2 21 19.4 21 21.5C21 23.7 19.2 25 17 24.8C15.1 25.4 12.9 25.4 11.2 24.7C9.4 25.4 7.2 25.3 5.7 24.6C3.7 24.8 2.5 23.5 2.5 21.5Z"
            fill="#ffffff"
          />
          <circle cx="29.5" cy="14.5" r="3.4" fill="#ffffff" />
          <circle cx="28.6" cy="13.6" r="1.1" fill="#e2e8f0" opacity="0.7" />
        </svg>
      )}

      {currentFestival === 'eid' && (
        <svg
          width="32"
          height="32"
          viewBox="0 0 32 32"
          fill="none"
          className="w-7 h-7 sm:w-8 sm:h-8 drop-shadow-[0_2px_10px_rgba(251,191,36,0.75)]"
        >
          <defs>
            <linearGradient id="sorakaEidGold" x1="8" y1="4" x2="26" y2="26" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="55%" stopColor="#fbbf24" />
              <stop offset="100%" stopColor="#d97706" />
            </linearGradient>
          </defs>
          <path
            d="M17.5 4.2C11.7 5.2 7.8 10.6 8.8 16.4C9.8 22.1 15.2 26 21 25C22.9 24.7 24.6 23.8 26 22.6C21.9 23.3 17.8 20.8 16.6 16.7C15.4 12.6 17.4 8.2 21.1 6.4C20.1 5.1 18.8 4.4 17.5 4.2Z"
            fill="url(#sorakaEidGold)"
            stroke="#fffbeb"
            strokeOpacity="0.45"
            strokeWidth="0.7"
          />
          <path
            d="M23.5 7.5L24.5 10.1L27.2 10.4L25.1 12.2L25.7 14.8L23.5 13.4L21.3 14.8L21.9 12.2L19.8 10.4L22.5 10.1L23.5 7.5Z"
            fill="#fef3c7"
          />
          <path d="M27.6 17.4L28.1 18.7L29.4 19.2L28.1 19.7L27.6 21L27.1 19.7L25.8 19.2L27.1 18.7L27.6 17.4Z" fill="#34d399" />
        </svg>
      )}

      {currentFestival === 'halloween' && (
        <svg
          width="32"
          height="30"
          viewBox="0 0 32 30"
          fill="none"
          className="w-7 h-7 sm:w-8 sm:h-7 drop-shadow-[0_3px_10px_rgba(249,115,22,0.8)]"
        >
          <defs>
            <linearGradient id="sorakaPumpkinGrad" x1="6" y1="8" x2="26" y2="27" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fb923c" />
              <stop offset="55%" stopColor="#ea580c" />
              <stop offset="100%" stopColor="#9a3412" />
            </linearGradient>
          </defs>
          <path d="M14.8 4.4C15.4 2.1 17.6 1.5 19.5 2.6C17.8 3.9 17.2 5.4 17.2 7H14.2C14.2 5.8 14.4 5 14.8 4.4Z" fill="#65a30d" />
          <ellipse cx="16" cy="17.8" rx="11.8" ry="9.2" fill="url(#sorakaPumpkinGrad)" />
          <ellipse cx="16" cy="17.8" rx="7.2" ry="9.1" fill="#f97316" opacity="0.88" />
          <ellipse cx="16" cy="17.8" rx="3.1" ry="8.9" fill="#fb923c" opacity="0.82" />
          <polygon points="9.6,13.6 13.1,16.1 9.1,16.8" fill="#fef08a" />
          <polygon points="22.4,13.6 18.9,16.1 22.9,16.8" fill="#fef08a" />
          <polygon points="16,16.6 14.9,18.6 17.1,18.6" fill="#fef08a" />
          <path d="M9.8 20.6C12.2 23.4 19.8 23.4 22.2 20.6L19.8 22.1L18.1 20.5L16 22.3L13.9 20.5L12.2 22.1L9.8 20.6Z" fill="#fef08a" />
        </svg>
      )}

      {currentFestival === 'newyear' && (
        <svg
          width="32"
          height="30"
          viewBox="0 0 32 30"
          fill="none"
          className="w-7 h-7 sm:w-8 sm:h-7 drop-shadow-[0_2px_10px_rgba(251,191,36,0.85)]"
        >
          <defs>
            <linearGradient id="sorakaCrownGold" x1="4" y1="5" x2="28" y2="24" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="52%" stopColor="#fbbf24" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
          </defs>
          <path
            d="M4 22.5L6.8 9.2L13 15.2L16 5L19 15.2L25.2 9.2L28 22.5C22 24.2 10 24.2 4 22.5Z"
            fill="url(#sorakaCrownGold)"
            stroke="#fffbeb"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <rect x="6" y="20.6" width="20" height="2.4" rx="1.2" fill="#92400e" opacity="0.45" />
          <circle cx="16" cy="4.4" r="2.1" fill="#ffffff" />
          <circle cx="6.8" cy="8.5" r="1.7" fill="#f472b6" />
          <circle cx="25.2" cy="8.5" r="1.7" fill="#38bdf8" />
          <circle cx="16" cy="18.2" r="1.9" fill="#e879f9" />
          <circle cx="11" cy="19.3" r="1.2" fill="#38bdf8" />
          <circle cx="21" cy="19.3" r="1.2" fill="#fde047" />
        </svg>
      )}

      {currentFestival === 'sakura' && (
        <svg
          width="32"
          height="32"
          viewBox="0 0 32 32"
          fill="none"
          className="w-7 h-7 sm:w-8 sm:h-8 drop-shadow-[0_2px_9px_rgba(244,114,182,0.8)]"
        >
          <defs>
            <radialGradient id="sorakaSakuraGrad" cx="50%" cy="50%" r="55%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="48%" stopColor="#fbcfe8" />
              <stop offset="100%" stopColor="#f472b6" />
            </radialGradient>
          </defs>
          {[0, 72, 144, 216, 288].map((deg) => (
            <path
              key={deg}
              transform={`rotate(${deg} 16 16)`}
              d="M16 15.5C11.4 10.6 11.4 4.8 14.3 3.7L16 5.6L17.7 3.7C20.6 4.8 20.6 10.6 16 15.5Z"
              fill="url(#sorakaSakuraGrad)"
              stroke="#ec4899"
              strokeWidth="0.6"
            />
          ))}
          <circle cx="16" cy="16" r="3" fill="#fde047" />
          <circle cx="14.2" cy="13.8" r="0.8" fill="#fb7185" />
          <circle cx="17.8" cy="13.8" r="0.8" fill="#fb7185" />
          <circle cx="16" cy="18.6" r="0.8" fill="#fb7185" />
        </svg>
      )}

      {currentFestival === 'valentine' && (
        <svg
          width="32"
          height="30"
          viewBox="0 0 32 30"
          fill="none"
          className="w-7 h-7 sm:w-8 sm:h-7 drop-shadow-[0_2px_10px_rgba(244,63,94,0.82)]"
        >
          <defs>
            <linearGradient id="sorakaHeartGrad" x1="6" y1="5" x2="26" y2="26" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fda4af" />
              <stop offset="42%" stopColor="#f43f5e" />
              <stop offset="100%" stopColor="#9f1239" />
            </linearGradient>
          </defs>
          <path
            d="M16 26C16 26 4.5 19.2 4.5 11.3C4.5 7.7 7.3 5 10.7 5C13 5 14.9 6.2 16 8C17.1 6.2 19 5 21.3 5C24.7 5 27.5 7.7 27.5 11.3C27.5 19.2 16 26 16 26Z"
            fill="url(#sorakaHeartGrad)"
            stroke="#ffe4e6"
            strokeOpacity="0.45"
            strokeWidth="0.7"
          />
          <path d="M9.5 9C10.5 7.8 11.9 7.6 13.1 8.2" stroke="#ffe4e6" strokeWidth="1.6" strokeLinecap="round" />
          <path
            d="M27.6 4.2C27.6 4.2 25 2.7 25 1.1C25 0.3 25.6 -0.2 26.3 -0.2C26.9 -0.2 27.3 0.1 27.6 0.5C27.9 0.1 28.3 -0.2 28.9 -0.2C29.6 -0.2 30.2 0.3 30.2 1.1C30.2 2.7 27.6 4.2 27.6 4.2Z"
            fill="#fda4af"
            transform="translate(-1.2 2.6)"
          />
        </svg>
      )}
    </span>
  );
}

/**
 * Full-width sculpted top crest + mathematically aligned hanging garland charms
 * beneath the primary desktop navigation pill for all 6 international festivals.
 */
export function FestivalNavPillGarland({ bulbCount = 14 }: { bulbCount?: number }) {
  const { currentFestival, isFestivalActive, spec } = useFestival();
  if (!isFestivalActive || spec.bulbColors.length === 0) return null;

  const bulbs = Array.from({ length: bulbCount }, (_, i) => ({
    id: i,
    color: spec.bulbColors[i % spec.bulbColors.length],
    delay: `${((i * 0.37) % 2.1).toFixed(2)}s`,
  }));

  return (
    <div
      aria-hidden="true"
      data-testid="festival-nav-garland"
      className="pointer-events-none select-none"
    >
      {/* Top Festive Crest spanning cleanly along the rounded pill rim */}
      {spec.navCapKind === 'snow' && (
        <svg
          className="absolute -top-[14px] left-1 right-1 w-[calc(100%-0.5rem)] h-[13px] overflow-visible pointer-events-none drop-shadow-[0_2px_6px_rgba(224,242,254,0.4)]"
          preserveAspectRatio="none"
          viewBox="0 0 600 24"
        >
          <defs>
            <linearGradient id="sorakaNavSnowGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="68%" stopColor="#f1f5f9" />
              <stop offset="100%" stopColor="#dbeafe" />
            </linearGradient>
          </defs>
          <path
            d="M4,18 C6,12 18,9 32,10 C48,4 74,4 92,10 C112,6 138,5 158,10 C180,3 212,3 234,9 C254,5 280,5 300,10 C322,3 354,3 376,9 C398,5 426,6 446,10 C468,4 498,4 520,10 C538,6 562,6 576,11 C586,11 594,14 596,18 C596,20 591,21 584,19 C572,22 556,17 540,18 C524,22 508,17 490,18 C472,21 456,17 438,18 C420,22 402,17 384,18 C366,21 348,17 330,18 C312,22 292,17 274,18 C256,21 238,17 220,18 C202,22 184,17 166,18 C148,21 130,17 112,18 C94,22 76,17 58,18 C42,21 26,17 14,19 C7,21 3,20 4,18 Z"
            fill="url(#sorakaNavSnowGrad)"
            stroke="rgba(255,255,255,0.65)"
            strokeWidth="0.6"
          />
        </svg>
      )}

      {spec.navCapKind === 'gold-arch' && (
        <svg
          className="absolute -top-[10px] left-1 right-1 w-[calc(100%-0.5rem)] h-[16px] overflow-visible pointer-events-none drop-shadow-[0_2px_8px_rgba(251,191,36,0.55)]"
          preserveAspectRatio="none"
          viewBox="0 0 600 24"
        >
          <defs>
            <linearGradient id="sorakaEidArchGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="rgba(251,191,36,0.1)" />
              <stop offset="20%" stopColor="#fbbf24" />
              <stop offset="50%" stopColor="#fef08a" />
              <stop offset="80%" stopColor="#10b981" />
              <stop offset="100%" stopColor="rgba(251,191,36,0.1)" />
            </linearGradient>
          </defs>
          <path
            d="M4,19 Q50,11 100,19 Q150,7 200,19 Q250,4 300,12 Q350,4 400,19 Q450,7 500,19 Q550,11 596,19"
            fill="none"
            stroke="url(#sorakaEidArchGrad)"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          {[100, 200, 300, 400, 500].map((cx, idx) => (
            <circle
              key={cx}
              cx={cx}
              cy={idx === 2 ? 9 : 13}
              r={idx === 2 ? 3.2 : 2.3}
              fill={idx % 2 === 0 ? '#fef08a' : '#34d399'}
            />
          ))}
          <path d="M300,1 L302,6 L307,7.5 L302,9 L300,14 L298,9 L293,7.5 L298,6 Z" fill="#fde047" />
        </svg>
      )}

      {spec.navCapKind === 'cobweb' && (
        <svg
          className="absolute -top-[10px] left-1 right-1 w-[calc(100%-0.5rem)] h-[18px] overflow-visible pointer-events-none drop-shadow-[0_2px_8px_rgba(249,115,22,0.5)]"
          preserveAspectRatio="none"
          viewBox="0 0 600 26"
        >
          <defs>
            <linearGradient id="sorakaHalTrim" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#f97316" />
              <stop offset="30%" stopColor="#9333ea" />
              <stop offset="50%" stopColor="#f97316" />
              <stop offset="70%" stopColor="#9333ea" />
              <stop offset="100%" stopColor="#f97316" />
            </linearGradient>
          </defs>
          <path
            d="M4,20 C40,12 80,14 120,19 C165,10 215,10 260,19 C300,8 340,10 380,19 C425,11 475,11 520,19 C552,13 576,14 596,20"
            fill="none"
            stroke="url(#sorakaHalTrim)"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          {/* Corner cobwebs */}
          <path d="M6,20 L38,6 M6,20 L26,20 M16,15 C20,14 23,16 25,19 M24,11 C28,12 31,15 33,19" stroke="#e4e4e7" strokeOpacity="0.6" strokeWidth="1" strokeLinecap="round" />
          <path d="M594,20 L562,6 M594,20 L574,20 M584,15 C580,14 577,16 575,19 M576,11 C572,12 569,15 567,19" stroke="#e4e4e7" strokeOpacity="0.6" strokeWidth="1" strokeLinecap="round" />
          {/* Tiny silhouettes of bats perched along crest */}
          <path d="M180,11 C177,7 172,7 169,9 C172,11 176,12 180,13 C184,12 188,11 191,9 C188,7 183,7 180,11 Z" fill="#a855f7" />
          <path d="M420,11 C417,7 412,7 409,9 C412,11 416,12 420,13 C424,12 428,11 431,9 C428,7 423,7 420,11 Z" fill="#f97316" />
          <circle cx="300" cy="11" r="3" fill="#fef08a" opacity="0.9" />
        </svg>
      )}

      {spec.navCapKind === 'spark-trim' && (
        <svg
          className="absolute -top-[10px] left-1 right-1 w-[calc(100%-0.5rem)] h-[16px] overflow-visible pointer-events-none drop-shadow-[0_2px_10px_rgba(251,191,36,0.65)]"
          preserveAspectRatio="none"
          viewBox="0 0 600 24"
        >
          <defs>
            <linearGradient id="sorakaNyTrim" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="rgba(251,191,36,0.1)" />
              <stop offset="22%" stopColor="#fbbf24" />
              <stop offset="50%" stopColor="#f472b6" />
              <stop offset="78%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="rgba(251,191,36,0.1)" />
            </linearGradient>
          </defs>
          <path
            d="M4,19 Q60,9 120,18 Q180,8 240,18 Q300,6 360,18 Q420,8 480,18 Q540,9 596,19"
            fill="none"
            stroke="url(#sorakaNyTrim)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          {[75, 165, 255, 300, 345, 435, 525].map((x, idx) => {
            const col = idx % 3 === 0 ? '#fde047' : idx % 3 === 1 ? '#f472b6' : '#38bdf8';
            const y = idx === 3 ? 8 : idx % 2 === 0 ? 12 : 14;
            const r = idx === 3 ? 6 : 4;
            return (
              <path
                key={x}
                d={`M${x},${y - r} L${x + r * 0.3},${y - r * 0.3} L${x + r},${y} L${x + r * 0.3},${y + r * 0.3} L${x},${y + r} L${x - r * 0.3},${y + r * 0.3} L${x - r},${y} L${x - r * 0.3},${y - r * 0.3} Z`}
                fill={col}
              />
            );
          })}
        </svg>
      )}

      {spec.navCapKind === 'sakura-vine' && (
        <svg
          className="absolute -top-[10px] left-1 right-1 w-[calc(100%-0.5rem)] h-[18px] overflow-visible pointer-events-none drop-shadow-[0_2px_8px_rgba(244,114,182,0.55)]"
          preserveAspectRatio="none"
          viewBox="0 0 600 26"
        >
          {/* Curving cherry branch */}
          <path
            d="M4,19 C75,12 150,18 225,13 C300,9 375,18 450,13 C515,9 560,15 596,19"
            fill="none"
            stroke="#831843"
            strokeOpacity="0.85"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          {/* Soft green leaves */}
          {[95, 240, 390, 515].map((lx, idx) => (
            <ellipse
              key={lx}
              cx={lx}
              cy={idx % 2 === 0 ? 15 : 13}
              rx="6"
              ry="2.6"
              transform={`rotate(${idx % 2 === 0 ? -18 : 16} ${lx} ${idx % 2 === 0 ? 15 : 13})`}
              fill="#86efac"
              opacity="0.72"
            />
          ))}
          {/* Clustered sakura blossoms */}
          {[
            [52, 16, 4.2, '#fbcfe8'],
            [142, 14, 5, '#f9a8d4'],
            [196, 14, 3.8, '#fff1f2'],
            [295, 11, 5.4, '#fbcfe8'],
            [316, 13, 3.8, '#f472b6'],
            [425, 14, 5, '#fbcfe8'],
            [486, 12, 4, '#fff1f2'],
            [558, 16, 4.5, '#f9a8d4'],
          ].map(([cx, cy, r, fill], idx) => (
            <g key={idx}>
              <circle cx={cx as number} cy={cy as number} r={r as number} fill={fill as string} />
              <circle cx={(cx as number) - 2} cy={(cy as number) + 2} r={(r as number) * 0.65} fill="#fce7f3" />
              <circle cx={cx as number} cy={cy as number} r="1.4" fill="#fde047" />
            </g>
          ))}
        </svg>
      )}

      {spec.navCapKind === 'rose-lace' && (
        <svg
          className="absolute -top-[10px] left-1 right-1 w-[calc(100%-0.5rem)] h-[16px] overflow-visible pointer-events-none drop-shadow-[0_2px_8px_rgba(244,63,94,0.55)]"
          preserveAspectRatio="none"
          viewBox="0 0 600 24"
        >
          <defs>
            <linearGradient id="sorakaValLace" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="rgba(251,113,133,0.18)" />
              <stop offset="25%" stopColor="#fb7185" />
              <stop offset="50%" stopColor="#ffe4e6" />
              <stop offset="75%" stopColor="#f43f5e" />
              <stop offset="100%" stopColor="rgba(251,113,133,0.18)" />
            </linearGradient>
          </defs>
          <path
            d="M4,19 Q34,11 64,19 Q94,11 124,19 Q154,11 184,19 Q214,11 244,19 Q274,11 304,19 Q334,11 364,19 Q394,11 424,19 Q454,11 484,19 Q514,11 544,19 Q574,11 596,19"
            fill="none"
            stroke="url(#sorakaValLace)"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          {[94, 184, 300, 424, 514].map((hx, idx) => (
            <path
              key={hx}
              transform={`translate(${hx - 6} ${idx === 2 ? 4 : 7})`}
              d="M6 10.5C6 10.5 1.2 7.5 1.2 4.3C1.2 2.7 2.4 1.6 3.9 1.6C4.8 1.6 5.6 2.1 6 2.8C6.4 2.1 7.2 1.6 8.1 1.6C9.6 1.6 10.8 2.7 10.8 4.3C10.8 7.5 6 10.5 6 10.5Z"
              fill={idx === 2 ? '#f43f5e' : '#fda4af'}
            />
          ))}
        </svg>
      )}

      {/* Draping Wire + Hanging Festival Charms beneath the navbar */}
      <div className="absolute -bottom-[15px] left-2.5 right-2.5 h-5 flex items-start justify-between">
        <svg
          className="absolute top-0 left-0 w-full h-3.5 overflow-visible text-zinc-400/55"
          preserveAspectRatio="none"
          viewBox="0 0 600 16"
        >
          <path
            d="M0,2 Q50,13 100,2 Q150,13 200,2 Q250,13 300,2 Q350,13 400,2 Q450,13 500,2 Q550,13 600,2"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>

        {bulbs.map((b, idx) => {
          const t = (bulbs.length > 1 ? idx / (bulbs.length - 1) : 0.5) * 6;
          const local = t - Math.floor(t);
          const svgY = 2 + 2 * local * (1 - local) * 11;
          const wireTopPx = (svgY / 16) * 14 - 1;
          return (
            <div
              key={b.id}
              style={{ marginTop: `${Math.max(1, wireTopPx).toFixed(1)}px` }}
              className="relative flex flex-col items-center"
            >
              <span className="w-1.5 h-1 rounded-t-sm bg-zinc-700 border border-zinc-500/50 block" />
              <FestivalHangingCharm
                festival={currentFestival}
                color={b.color}
                delay={b.delay}
                index={idx}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Header-wide subtle festive ribbon for mobile/tablet screens (< xl)
 * using the exact same festival-specific hanging charms as desktop.
 */
export function FestivalHeaderBackdrop() {
  const { currentFestival, isFestivalActive, spec } = useFestival();
  if (!isFestivalActive || spec.bulbColors.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="xl:hidden pointer-events-none select-none absolute inset-x-0 -bottom-3.5 h-4 overflow-visible px-4 flex justify-between items-start z-20"
    >
      <svg className="absolute top-0 inset-x-0 w-full h-3 overflow-visible text-zinc-400/45" preserveAspectRatio="none" viewBox="0 0 600 16">
        <path
          d="M0,2 Q75,13 150,2 Q225,13 300,2 Q375,13 450,2 Q525,13 600,2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </svg>
      {Array.from({ length: 12 }, (_, i) => {
        const color = spec.bulbColors[i % spec.bulbColors.length];
        const t = (i / 11) * 4;
        const local = t - Math.floor(t);
        const svgY = 2 + 2 * local * (1 - local) * 11;
        const wireTopPx = (svgY / 16) * 12 - 1;
        return (
          <div key={i} style={{ marginTop: `${Math.max(1, wireTopPx).toFixed(1)}px` }} className="flex flex-col items-center">
            <span className="w-1.5 h-1 rounded-t-sm bg-zinc-700 block" />
            <FestivalHangingCharm
              festival={currentFestival}
              color={color}
              delay={`${(i * 0.25).toFixed(2)}s`}
              index={i}
              compact
            />
          </div>
        );
      })}
    </div>
  );
}

/**
 * Global viewport-level 60fps ambient particle layer with 3 distinct crisp
 * variants per festival so every celebration looks rich and never clipped.
 */
export function FestivalAmbientOverlay() {
  const { isFestivalActive, spec } = useFestival();
  if (!isFestivalActive || spec.particleKind === 'none') return null;

  const isRising = spec.particleKind === 'lantern' || spec.particleKind === 'hearts';

  return (
    <div
      aria-hidden="true"
      data-testid="festival-ambient-overlay"
      className="fixed inset-0 z-[35] pointer-events-none overflow-hidden select-none"
    >
      {AMBIENT_PARTICLES.map((p) => (
        <div
          key={p.id}
          style={
            {
              left: `${p.left}%`,
              '--soraka-drift': `${p.drift}px`,
              '--soraka-fall-dur': `${p.dur}s`,
              animationDelay: `${p.delay}s`,
            } as React.CSSProperties
          }
          className={`absolute top-0 ${isRising ? 'soraka-particle-rise' : 'soraka-particle-fall'}`}
        >
          {spec.particleKind === 'snow' && (
            p.variant === 0 ? (
              <svg width={p.size} height={p.size} viewBox="0 0 16 16" fill="none" className="text-white/75">
                <path
                  d="M8 1V15M1 8H15M3.1 3.1L12.9 12.9M12.9 3.1L3.1 12.9"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            ) : p.variant === 1 ? (
              <svg width={p.size} height={p.size} viewBox="0 0 12 12" fill="none" className="text-white/85">
                <rect x="5" y="1" width="2" height="10" fill="currentColor" />
                <rect x="1" y="5" width="10" height="2" fill="currentColor" />
              </svg>
            ) : (
              <span
                style={{ width: Math.max(3, p.size * 0.45), height: Math.max(3, p.size * 0.45) }}
                className="block rounded-[1px] bg-white/70 shadow-[0_0_6px_rgba(255,255,255,0.75)]"
              />
            )
          )}

          {spec.particleKind === 'lantern' && (
            p.variant === 0 ? (
              <svg width={p.size + 4} height={p.size + 8} viewBox="0 0 16 20" fill="none">
                <ellipse cx="8" cy="9" rx="5.5" ry="7" fill="rgba(251,191,36,0.28)" />
                <path d="M5 4H11L12.8 13H3.2L5 4Z" fill="#fbbf24" opacity="0.88" />
                <rect x="5" y="3" width="6" height="1.5" rx="0.5" fill="#b45309" />
                <ellipse cx="8" cy="13.5" rx="3" ry="1.2" fill="#fef08a" />
              </svg>
            ) : p.variant === 1 ? (
              <svg width={p.size} height={p.size} viewBox="0 0 16 16" fill="none" className="soraka-sparkle-pulse">
                <path d="M8 1L9.6 6.4L15 8L9.6 9.6L8 15L6.4 9.6L1 8L6.4 6.4L8 1Z" fill="#fde68a" opacity="0.88" />
              </svg>
            ) : (
              <span
                style={{ width: Math.max(5, p.size * 0.5), height: Math.max(5, p.size * 0.5) }}
                className="block rounded-full bg-amber-300/75 shadow-[0_0_10px_rgba(251,191,36,0.85)]"
              />
            )
          )}

          {spec.particleKind === 'bats' && (
            p.variant === 0 ? (
              <svg width={p.size + 8} height={p.size + 1} viewBox="0 0 24 14" fill="none" className="text-purple-400/80">
                <path
                  d="M12 8C10 5 5 2 1 5C3 7 4 10 2 12C6 10 9 10 12 12C15 10 18 10 22 12C20 10 21 7 23 5C19 2 14 5 12 8Z"
                  fill="currentColor"
                />
              </svg>
            ) : p.variant === 1 ? (
              <svg width={p.size} height={p.size} viewBox="0 0 14 14" fill="none" style={{ transform: `rotate(${p.rot}deg)` }}>
                <path d="M7 1L9 5L13 6L9.5 8.5L10.5 13L7 10.5L3.5 13L4.5 8.5L1 6L5 5L7 1Z" fill="#ea580c" opacity="0.78" />
              </svg>
            ) : (
              <span className="block w-2.5 h-2.5 rounded-full bg-orange-400/80 shadow-[0_0_10px_rgba(249,115,22,0.9)]" />
            )
          )}

          {spec.particleKind === 'confetti' && (
            p.variant === 0 ? (
              <span
                style={{
                  width: Math.max(5, p.size * 0.55),
                  height: Math.max(9, p.size * 0.9),
                  backgroundColor: spec.bulbColors[p.id % spec.bulbColors.length],
                  transform: `rotate(${p.rot}deg)`,
                }}
                className="block rounded-[2px] opacity-85"
              />
            ) : p.variant === 1 ? (
              <svg width={p.size} height={p.size} viewBox="0 0 14 14" fill="none" className="soraka-sparkle-pulse">
                <path
                  d="M7 0.5L8.6 5.4L13.5 7L8.6 8.6L7 13.5L5.4 8.6L0.5 7L5.4 5.4L7 0.5Z"
                  fill={spec.bulbColors[p.id % spec.bulbColors.length]}
                  opacity="0.92"
                />
              </svg>
            ) : (
              <svg width={p.size + 2} height={p.size + 4} viewBox="0 0 12 18" fill="none">
                <path
                  d="M6 1C9 4 3 8 6 11C9 14 4 16 6 17"
                  stroke={spec.bulbColors[p.id % spec.bulbColors.length]}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  opacity="0.82"
                />
              </svg>
            )
          )}

          {spec.particleKind === 'petals' && (
            p.variant === 0 ? (
              <svg width={p.size + 2} height={p.size + 2} viewBox="0 0 16 16" fill="none">
                <path d="M8 1C12.5 3.5 14 9 8.5 14.5C7.6 13.5 6.8 13.5 6 14.5C1.5 9.5 3.2 3.5 8 1Z" fill="#fbcfe8" opacity="0.86" />
              </svg>
            ) : p.variant === 1 ? (
              <svg width={p.size} height={p.size} viewBox="0 0 14 14" fill="none">
                <path d="M7 1C11 3 12.5 8 7.5 13C3.5 10.5 2 6 7 1Z" fill="#fff1f2" opacity="0.82" />
              </svg>
            ) : (
              <svg width={Math.max(8, p.size - 1)} height={Math.max(8, p.size - 1)} viewBox="0 0 12 12" fill="none" className="soraka-sparkle-pulse">
                <circle cx="6" cy="6" r="2.2" fill="#f9a8d4" opacity="0.8" />
                <circle cx="6" cy="6" r="0.9" fill="#fef08a" />
              </svg>
            )
          )}

          {spec.particleKind === 'hearts' && (
            p.variant === 0 ? (
              <svg width={p.size + 1} height={p.size + 1} viewBox="0 0 16 16" fill="none">
                <path
                  d="M8 14C8 14 2 10.2 2 5.9C2 3.9 3.5 2.5 5.3 2.5C6.5 2.5 7.5 3.1 8 4.1C8.5 3.1 9.5 2.5 10.7 2.5C12.5 2.5 14 3.9 14 5.9C14 10.2 8 14 8 14Z"
                  fill="#f43f5e"
                  opacity="0.82"
                />
              </svg>
            ) : p.variant === 1 ? (
              <svg width={p.size} height={p.size} viewBox="0 0 16 16" fill="none">
                <path
                  d="M8 13.6C8 13.6 2.4 10 2.4 6C2.4 4.2 3.8 2.8 5.4 2.8C6.5 2.8 7.5 3.4 8 4.3C8.5 3.4 9.5 2.8 10.6 2.8C12.2 2.8 13.6 4.2 13.6 6C13.6 10 8 13.6 8 13.6Z"
                  fill="rgba(253,164,175,0.22)"
                  stroke="#fda4af"
                  strokeWidth="1.2"
                />
              </svg>
            ) : (
              <svg width={p.size} height={p.size} viewBox="0 0 14 14" fill="none">
                <path d="M7 1C11 3.5 12 8.2 7 13C3 9.8 2.5 5.5 7 1Z" fill="#fb7185" opacity="0.76" />
              </svg>
            )
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * Rich full-width scenic footer landscape diorama for all 6 international festivals
 * with localized English/Bengali greetings and zero edge clipping.
 */
export function FestivalFooterLandscape() {
  const { currentFestival, isFestivalActive, spec } = useFestival();
  const { locale } = useI18n();
  if (!isFestivalActive || spec.footerScene === 'none') return null;

  const greetingText = locale === 'bn' && spec.greetingBn ? spec.greetingBn : spec.greeting;

  return (
    <div
      aria-hidden="true"
      data-testid="festival-footer-landscape"
      className="pointer-events-none select-none w-full max-w-4xl mx-auto px-4 pt-3 pb-1 flex flex-col items-center"
    >
      {currentFestival === 'christmas' && (
        <div className="relative w-full h-16 flex items-end justify-between px-4 sm:px-12 overflow-visible">
          <div className="flex items-end gap-2 sm:gap-3 z-10">
            <svg width="24" height="36" viewBox="0 0 24 36" fill="none">
              <rect x="10" y="28" width="4" height="8" fill="#78350f" />
              <polygon points="12,2 3,16 21,16" fill="#15803d" />
              <polygon points="12,9 2,24 22,24" fill="#16a34a" />
              <polygon points="12,17 1,30 23,30" fill="#22c55e" />
              <circle cx="12" cy="2" r="2" fill="#facc15" />
              <circle cx="9" cy="19" r="1.4" fill="#ef4444" />
              <circle cx="15" cy="24" r="1.4" fill="#38bdf8" />
            </svg>
            <svg width="30" height="44" viewBox="0 0 30 44" fill="none">
              <rect x="13" y="34" width="4" height="10" fill="#78350f" />
              <polygon points="15,2 4,19 26,19" fill="#166534" />
              <polygon points="15,11 3,28 27,28" fill="#15803d" />
              <polygon points="15,20 2,36 28,36" fill="#22c55e" />
              <polygon points="15,0 16.2,3.2 19.5,3.2 16.8,5.2 17.8,8.5 15,6.5 12.2,8.5 13.2,5.2 10.5,3.2 13.8,3.2" fill="#fde047" />
              <circle cx="12" cy="22" r="1.5" fill="#f43f5e" />
              <circle cx="18" cy="29" r="1.5" fill="#fbbf24" />
            </svg>
            <svg width="26" height="34" viewBox="0 0 26 34" fill="none">
              <circle cx="13" cy="24" r="7.5" fill="#f8fafc" />
              <circle cx="13" cy="13" r="5" fill="#ffffff" />
              <rect x="8.5" y="16.5" width="9" height="2.4" rx="1" fill="#ef4444" />
              <rect x="14.5" y="18" width="2.4" height="5" rx="1" fill="#dc2626" />
              <rect x="8.5" y="6.5" width="9" height="1.8" fill="#18181b" />
              <rect x="10" y="2" width="6" height="5" fill="#27272a" />
              <circle cx="11.2" cy="12" r="0.9" fill="#09090b" />
              <circle cx="14.8" cy="12" r="0.9" fill="#09090b" />
              <polygon points="13,13 17,14 13,14.8" fill="#f97316" />
            </svg>
          </div>

          <div className="soraka-swatch-preserve z-10 pb-6 hidden sm:flex items-center gap-2 text-[11px] font-bold tracking-wider uppercase text-white/95 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
            <span className="w-1.5 h-1.5 rounded-full bg-red-400 shadow-[0_0_8px_#f87171]" />
            <span>{greetingText}</span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
          </div>

          <div className="flex items-end gap-2 sm:gap-3 z-10">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <rect x="3" y="8" width="18" height="14" rx="2" fill="#dc2626" />
              <rect x="10.5" y="8" width="3" height="14" fill="#facc15" />
              <rect x="3" y="13.5" width="18" height="3" fill="#facc15" />
              <path d="M12 8C10 5 7 5.5 8 8M12 8C14 5 17 5.5 16 8" stroke="#fde047" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
              <rect x="2" y="5" width="14" height="11" rx="1.5" fill="#16a34a" />
              <rect x="7.8" y="5" width="2.4" height="11" fill="#ef4444" />
              <rect x="2" y="9.5" width="14" height="2.4" fill="#ef4444" />
            </svg>
            <svg width="30" height="44" viewBox="0 0 30 44" fill="none">
              <rect x="13" y="34" width="4" height="10" fill="#78350f" />
              <polygon points="15,2 4,19 26,19" fill="#166534" />
              <polygon points="15,11 3,28 27,28" fill="#15803d" />
              <polygon points="15,20 2,36 28,36" fill="#22c55e" />
              <circle cx="15" cy="2" r="2.2" fill="#fde047" />
              <circle cx="11" cy="27" r="1.5" fill="#ef4444" />
              <circle cx="19" cy="21" r="1.5" fill="#38bdf8" />
            </svg>
          </div>

          <svg className="absolute inset-x-0 bottom-0 w-full h-5" preserveAspectRatio="none" viewBox="0 0 800 24">
            <path d="M0,22 C110,8 220,10 340,16 C450,6 590,8 700,16 C745,14 778,16 800,22 L800,24 L0,24 Z" fill="url(#sorakaSnowBank)" />
            <defs>
              <linearGradient id="sorakaSnowBank" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="rgba(255,255,255,0)" />
                <stop offset="20%" stopColor="rgba(241,245,249,0.72)" />
                <stop offset="50%" stopColor="rgba(255,255,255,0.88)" />
                <stop offset="80%" stopColor="rgba(241,245,249,0.72)" />
                <stop offset="100%" stopColor="rgba(255,255,255,0)" />
              </linearGradient>
            </defs>
          </svg>
        </div>
      )}

      {currentFestival === 'eid' && (
        <div className="relative w-full h-16 flex items-end justify-between px-4 sm:px-12 overflow-visible">
          {/* Left: Illuminated Mosque Dome & Twin Minarets */}
          <div className="flex items-end gap-2 z-10">
            <svg width="76" height="48" viewBox="0 0 76 48" fill="none">
              <rect x="6" y="16" width="8" height="32" fill="#064e3b" />
              <polygon points="10,6 5,16 15,16" fill="#059669" />
              <circle cx="10" cy="4.5" r="2" fill="#fbbf24" />
              <rect x="62" y="16" width="8" height="32" fill="#064e3b" />
              <polygon points="66,6 61,16 71,16" fill="#059669" />
              <circle cx="66" cy="4.5" r="2" fill="#fbbf24" />
              <path d="M18 48V28C18 16 29 10 38 10C47 10 58 16 58 28V48H18Z" fill="#065f46" />
              <path d="M38 10L38 4" stroke="#fbbf24" strokeWidth="1.4" />
              <circle cx="38" cy="3" r="1.8" fill="#fef08a" />
              <path d="M31 48V35C31 31 34 28 38 28C42 28 45 31 45 35V48H31Z" fill="#fbbf24" opacity="0.88" />
              <circle cx="25" cy="32" r="2" fill="#fde68a" />
              <circle cx="51" cy="32" r="2" fill="#fde68a" />
            </svg>
            <svg width="16" height="28" viewBox="0 0 16 28" fill="none">
              <line x1="8" y1="0" x2="8" y2="7" stroke="#d97706" strokeWidth="1.2" />
              <polygon points="8,7 13,12 11,22 5,22 3,12" fill="#fbbf24" />
              <polygon points="5,22 11,22 8,27" fill="#b45309" />
            </svg>
          </div>

          <div className="soraka-swatch-preserve z-10 pb-6 hidden sm:flex items-center gap-2 text-[11px] font-bold tracking-wider uppercase text-amber-200 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shadow-[0_0_8px_#fbbf24]" />
            <span>{greetingText}</span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
          </div>

          {/* Right: Glowing Lantern, Crescent & Palm Silhouette */}
          <div className="flex items-end gap-2 sm:gap-3 z-10">
            <svg width="18" height="30" viewBox="0 0 18 30" fill="none">
              <line x1="9" y1="0" x2="9" y2="8" stroke="#d97706" strokeWidth="1.2" />
              <polygon points="9,8 14,13 12,23 6,23 4,13" fill="#34d399" />
              <polygon points="6,23 12,23 9,28" fill="#fbbf24" />
            </svg>
            <svg width="42" height="44" viewBox="0 0 42 44" fill="none">
              <path d="M24 4C15.8 5.2 10 12.6 11.4 20.8C12.7 28.8 20.2 34.4 28.3 33C30.8 32.5 33 31.3 34.8 29.7C29.4 30.6 24 27.2 22.6 21.8C21.1 16.4 23.6 10.6 28.4 8C27.1 6 25.6 4.7 24 4Z" fill="#fbbf24" />
              <path d="M31 11L32 13.5L34.7 13.8L32.7 15.6L33.2 18.2L31 16.9L28.8 18.2L29.3 15.6L27.3 13.8L30 13.5L31 11Z" fill="#fef08a" />
            </svg>
            <svg width="28" height="42" viewBox="0 0 28 42" fill="none">
              <path d="M13 42C12 31 12 22 14 14" stroke="#78350f" strokeWidth="3" strokeLinecap="round" />
              <path d="M14 14C8 10 3 12 1 16M14 14C20 10 25 12 27 16M14 14C10 6 5 5 2 8M14 14C18 6 23 5 26 8" stroke="#10b981" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
          </div>

          <svg className="absolute inset-x-0 bottom-0 w-full h-5" preserveAspectRatio="none" viewBox="0 0 800 24">
            <path d="M0,22 C130,10 250,14 400,10 C550,6 680,14 800,22 L800,24 L0,24 Z" fill="url(#sorakaEidBank)" />
            <defs>
              <linearGradient id="sorakaEidBank" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="rgba(251,191,36,0)" />
                <stop offset="22%" stopColor="rgba(16,185,129,0.55)" />
                <stop offset="50%" stopColor="rgba(251,191,36,0.72)" />
                <stop offset="78%" stopColor="rgba(16,185,129,0.55)" />
                <stop offset="100%" stopColor="rgba(251,191,36,0)" />
              </linearGradient>
            </defs>
          </svg>
        </div>
      )}

      {currentFestival === 'halloween' && (
        <div className="relative w-full h-16 flex items-end justify-between px-4 sm:px-12 overflow-visible">
          {/* Left: Spooky Tree & Glowing Jack-o'-Lantern Trio */}
          <div className="flex items-end gap-2 z-10">
            <svg width="36" height="48" viewBox="0 0 36 48" fill="none">
              <path d="M18 48V24M18 28L8 16M18 24L29 13M18 32L6 28M18 22L14 10M24 18L31 20" stroke="#581c87" strokeWidth="3" strokeLinecap="round" />
              <circle cx="13" cy="14" r="1.6" fill="#facc15" />
            </svg>
            <svg width="30" height="26" viewBox="0 0 30 26" fill="none">
              <rect x="13.5" y="1" width="3" height="5" rx="1" fill="#65a30d" />
              <ellipse cx="15" cy="15" rx="12" ry="9" fill="#ea580c" />
              <ellipse cx="15" cy="15" rx="7" ry="8.8" fill="#f97316" />
              <polygon points="9.5,12 12.8,14 9,14.8" fill="#fef08a" />
              <polygon points="20.5,12 17.2,14 21,14.8" fill="#fef08a" />
              <path d="M10 18C12.5 21 17.5 21 20 18" stroke="#fef08a" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <svg width="20" height="18" viewBox="0 0 20 18" fill="none">
              <ellipse cx="10" cy="11" rx="8" ry="6.2" fill="#c2410c" />
              <circle cx="7.2" cy="9.5" r="1.3" fill="#fef08a" />
              <circle cx="12.8" cy="9.5" r="1.3" fill="#fef08a" />
            </svg>
          </div>

          <div className="soraka-swatch-preserve z-10 pb-6 hidden sm:flex items-center gap-2 text-[11px] font-bold tracking-wider uppercase text-orange-200 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
            <span className="w-1.5 h-1.5 rounded-full bg-orange-400 shadow-[0_0_8px_#f97316]" />
            <span>{greetingText}</span>
            <span className="w-1.5 h-1.5 rounded-full bg-purple-400 shadow-[0_0_8px_#a855f7]" />
          </div>

          {/* Right: Flying Bats, Tombstones & Spooky Pumpkin */}
          <div className="flex items-end gap-2 sm:gap-3 z-10">
            <svg width="22" height="28" viewBox="0 0 22 28" fill="none">
              <path d="M3 28V12C3 6 19 6 19 12V28H3Z" fill="#3f3f46" />
              <path d="M11 11V19M8 14H14" stroke="#a1a1aa" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <svg width="28" height="24" viewBox="0 0 28 24" fill="none">
              <rect x="12.5" y="1" width="3" height="4" rx="1" fill="#84cc16" />
              <ellipse cx="14" cy="14" rx="11" ry="8.5" fill="#ea580c" />
              <polygon points="9,11 12,13 8.5,13.8" fill="#fef08a" />
              <polygon points="19,11 16,13 19.5,13.8" fill="#fef08a" />
              <path d="M9.5 17C12 19.5 16 19.5 18.5 17" stroke="#fef08a" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <svg width="34" height="40" viewBox="0 0 34 40" fill="none">
              <path d="M16 14C13 9 7 7 3 10C6 12 7 15 5 18C9 15 13 15 16 17C19 15 23 15 27 18C25 15 26 12 29 10C25 7 19 9 16 14Z" fill="#a855f7" />
              <path d="M22 28C20 25 16 24 14 26C16 27 16.5 29 15.5 31C18 29 20 29 22 30.5C24 29 26 29 28.5 31C27.5 29 28 27 30 26C28 24 24 25 22 28Z" fill="#f97316" opacity="0.85" />
            </svg>
          </div>

          <svg className="absolute inset-x-0 bottom-0 w-full h-5" preserveAspectRatio="none" viewBox="0 0 800 24">
            <path d="M0,22 C120,8 260,18 400,10 C540,6 680,16 800,22 L800,24 L0,24 Z" fill="url(#sorakaHalBank)" />
            <defs>
              <linearGradient id="sorakaHalBank" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="rgba(147,51,234,0)" />
                <stop offset="22%" stopColor="rgba(147,51,234,0.58)" />
                <stop offset="50%" stopColor="rgba(249,115,22,0.65)" />
                <stop offset="78%" stopColor="rgba(147,51,234,0.58)" />
                <stop offset="100%" stopColor="rgba(147,51,234,0)" />
              </linearGradient>
            </defs>
          </svg>
        </div>
      )}

      {currentFestival === 'newyear' && (
        <div className="relative w-full h-16 flex items-end justify-between px-4 sm:px-12 overflow-visible">
          {/* Left: City Skyline & Bursting Gold/Pink Firework */}
          <div className="flex items-end gap-2 z-10">
            <svg width="78" height="48" viewBox="0 0 78 48" fill="none">
              {/* Firework burst */}
              {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
                <line
                  key={deg}
                  x1="28"
                  y1="14"
                  x2={28 + Math.cos((deg * Math.PI) / 180) * 11}
                  y2={14 + Math.sin((deg * Math.PI) / 180) * 11}
                  stroke={deg % 90 === 0 ? '#fde047' : '#f472b6'}
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              ))}
              {/* Skyline towers */}
              <rect x="4" y="28" width="12" height="20" fill="#1e1b4b" />
              <rect x="20" y="22" width="14" height="26" fill="#312e81" />
              <rect x="38" y="30" width="16" height="18" fill="#1e1b4b" />
              <rect x="58" y="25" width="14" height="23" fill="#3b0764" />
              <rect x="7" y="32" width="2" height="2" fill="#fde047" />
              <rect x="11" y="36" width="2" height="2" fill="#38bdf8" />
              <rect x="24" y="27" width="2" height="2" fill="#fde047" />
              <rect x="29" y="32" width="2" height="2" fill="#f472b6" />
              <rect x="43" y="34" width="2" height="2" fill="#38bdf8" />
              <rect x="62" y="30" width="2" height="2" fill="#fde047" />
            </svg>
          </div>

          <div className="soraka-swatch-preserve z-10 pb-6 hidden sm:flex items-center gap-2 text-[11px] font-bold tracking-wider uppercase text-amber-100 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shadow-[0_0_8px_#fbbf24]" />
            <span>{greetingText}</span>
            <span className="w-1.5 h-1.5 rounded-full bg-fuchsia-400 shadow-[0_0_8px_#e879f9]" />
          </div>

          {/* Right: Cyan/Gold Firework & Celebration Towers */}
          <div className="flex items-end gap-2 z-10">
            <svg width="78" height="48" viewBox="0 0 78 48" fill="none">
              {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
                <line
                  key={deg}
                  x1="50"
                  y1="14"
                  x2={50 + Math.cos((deg * Math.PI) / 180) * 11}
                  y2={14 + Math.sin((deg * Math.PI) / 180) * 11}
                  stroke={deg % 90 === 0 ? '#38bdf8' : '#fbbf24'}
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              ))}
              <rect x="6" y="26" width="13" height="22" fill="#312e81" />
              <rect x="24" y="30" width="15" height="18" fill="#1e1b4b" />
              <rect x="44" y="19" width="14" height="29" fill="#3b0764" />
              <rect x="62" y="28" width="12" height="20" fill="#1e1b4b" />
              <rect x="10" y="31" width="2" height="2" fill="#f472b6" />
              <rect x="49" y="24" width="2" height="2" fill="#fde047" />
              <rect x="53" y="30" width="2" height="2" fill="#38bdf8" />
              <rect x="66" y="34" width="2" height="2" fill="#fde047" />
            </svg>
          </div>

          <svg className="absolute inset-x-0 bottom-0 w-full h-5" preserveAspectRatio="none" viewBox="0 0 800 24">
            <path d="M0,22 C150,8 300,14 400,10 C500,6 650,14 800,22 L800,24 L0,24 Z" fill="url(#sorakaNyBank)" />
            <defs>
              <linearGradient id="sorakaNyBank" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="rgba(251,191,36,0)" />
                <stop offset="22%" stopColor="rgba(168,85,247,0.58)" />
                <stop offset="50%" stopColor="rgba(251,191,36,0.75)" />
                <stop offset="78%" stopColor="rgba(56,189,248,0.58)" />
                <stop offset="100%" stopColor="rgba(251,191,36,0)" />
              </linearGradient>
            </defs>
          </svg>
        </div>
      )}

      {currentFestival === 'sakura' && (
        <div className="relative w-full h-16 flex items-end justify-between px-4 sm:px-12 overflow-visible">
          {/* Left: Blossoming Sakura Tree & Stone Lantern */}
          <div className="flex items-end gap-2 z-10">
            <svg width="56" height="48" viewBox="0 0 56 48" fill="none">
              <path d="M26 48C26 36 22 28 16 20M28 48C28 36 33 27 42 21M27 32L27 18" stroke="#78350f" strokeWidth="3.5" strokeLinecap="round" />
              <circle cx="16" cy="18" r="10" fill="#fbcfe8" />
              <circle cx="28" cy="13" r="11" fill="#f9a8d4" />
              <circle cx="40" cy="19" r="9.5" fill="#fce7f3" />
              <circle cx="23" cy="14" r="3" fill="#fff1f2" opacity="0.85" />
              <circle cx="34" cy="17" r="2.5" fill="#f472b6" opacity="0.65" />
            </svg>
            <svg width="20" height="28" viewBox="0 0 20 28" fill="none">
              <rect x="6" y="23" width="8" height="5" fill="#94a3b8" />
              <rect x="8" y="16" width="4" height="7" fill="#cbd5e1" />
              <rect x="6" y="9" width="8" height="7" rx="1" fill="#fde68a" />
              <polygon points="10,2 2,9 18,9" fill="#64748b" />
            </svg>
          </div>

          <div className="soraka-swatch-preserve z-10 pb-6 hidden sm:flex items-center gap-2 text-[11px] font-bold tracking-wider uppercase text-pink-100 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
            <span className="w-1.5 h-1.5 rounded-full bg-pink-300 shadow-[0_0_8px_#f9a8d4]" />
            <span>{greetingText}</span>
            <span className="w-1.5 h-1.5 rounded-full bg-rose-300 shadow-[0_0_8px_#fda4af]" />
          </div>

          {/* Right: Vermilion Japanese Torii Gate & Sakura Branch */}
          <div className="flex items-end gap-2 z-10">
            <svg width="64" height="48" viewBox="0 0 64 48" fill="none">
              <path d="M6 12C18 9 46 9 58 12L56 16C44 13 20 13 8 16L6 12Z" fill="#e11d48" />
              <rect x="12" y="20" width="40" height="3.5" fill="#be123c" />
              <rect x="16" y="15" width="4.5" height="33" fill="#e11d48" />
              <rect x="43.5" y="15" width="4.5" height="33" fill="#e11d48" />
              <rect x="30" y="14" width="4" height="7" fill="#fde047" />
              <circle cx="11" cy="14" r="5" fill="#fbcfe8" />
              <circle cx="53" cy="15" r="5.5" fill="#f9a8d4" />
            </svg>
          </div>

          <svg className="absolute inset-x-0 bottom-0 w-full h-5" preserveAspectRatio="none" viewBox="0 0 800 24">
            <path d="M0,22 C140,8 260,12 400,15 C540,7 660,12 800,22 L800,24 L0,24 Z" fill="url(#sorakaSakuraBank)" />
            <defs>
              <linearGradient id="sorakaSakuraBank" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="rgba(249,168,212,0)" />
                <stop offset="22%" stopColor="rgba(251,207,232,0.62)" />
                <stop offset="50%" stopColor="rgba(244,114,182,0.72)" />
                <stop offset="78%" stopColor="rgba(251,207,232,0.62)" />
                <stop offset="100%" stopColor="rgba(249,168,212,0)" />
              </linearGradient>
            </defs>
          </svg>
        </div>
      )}

      {currentFestival === 'valentine' && (
        <div className="relative w-full h-16 flex items-end justify-between px-4 sm:px-12 overflow-visible">
          {/* Left: Blooming Rose Cluster & Glowing Candles */}
          <div className="flex items-end gap-2.5 z-10">
            <svg width="42" height="36" viewBox="0 0 42 36" fill="none">
              <ellipse cx="21" cy="28" rx="18" ry="8" fill="#881337" opacity="0.7" />
              <circle cx="12" cy="23" r="6" fill="#e11d48" />
              <circle cx="22" cy="19" r="7" fill="#f43f5e" />
              <circle cx="31" cy="24" r="5.5" fill="#fb7185" />
              <circle cx="21" cy="18" r="2.2" fill="#ffe4e6" opacity="0.75" />
            </svg>
            <svg width="24" height="32" viewBox="0 0 24 32" fill="none">
              <rect x="4" y="14" width="6" height="18" rx="1.5" fill="#ffe4e6" />
              <ellipse cx="7" cy="10" rx="2.5" ry="4" fill="#fbbf24" />
              <rect x="13" y="18" width="6" height="14" rx="1.5" fill="#fda4af" />
              <ellipse cx="16" cy="14" rx="2.2" ry="3.5" fill="#fde047" />
            </svg>
          </div>

          <div className="soraka-swatch-preserve z-10 pb-6 hidden sm:flex items-center gap-2 text-[11px] font-bold tracking-wider uppercase text-rose-100 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shadow-[0_0_8px_#fb7185]" />
            <span>{greetingText}</span>
            <span className="w-1.5 h-1.5 rounded-full bg-pink-300 shadow-[0_0_8px_#f9a8d4]" />
          </div>

          {/* Right: Floral Heart Arch & Floating Heart Balloons */}
          <div className="flex items-end gap-2 z-10">
            <svg width="56" height="46" viewBox="0 0 56 46" fill="none">
              <path d="M12 46V26C12 12 44 12 44 26V46" stroke="#fb7185" strokeWidth="3.5" fill="none" />
              <path d="M28 24C28 24 20 19 20 13.5C20 10.8 22.1 8.8 24.6 8.8C26.2 8.8 27.3 9.7 28 11C28.7 9.7 29.8 8.8 31.4 8.8C33.9 8.8 36 10.8 36 13.5C36 19 28 24 28 24Z" fill="#f43f5e" />
              <circle cx="13" cy="24" r="3" fill="#fda4af" />
              <circle cx="43" cy="24" r="3" fill="#fda4af" />
              <path d="M47 16C47 16 42 13 42 9.6C42 8 43.3 6.8 44.8 6.8C45.7 6.8 46.5 7.3 47 8.1C47.5 7.3 48.3 6.8 49.2 6.8C50.7 6.8 52 8 52 9.6C52 13 47 16 47 16Z" fill="#fb7185" />
            </svg>
          </div>

          <svg className="absolute inset-x-0 bottom-0 w-full h-5" preserveAspectRatio="none" viewBox="0 0 800 24">
            <path d="M0,22 C130,8 260,15 400,11 C540,7 670,15 800,22 L800,24 L0,24 Z" fill="url(#sorakaValBank)" />
            <defs>
              <linearGradient id="sorakaValBank" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="rgba(244,63,94,0)" />
                <stop offset="22%" stopColor="rgba(251,113,133,0.58)" />
                <stop offset="50%" stopColor="rgba(244,63,94,0.72)" />
                <stop offset="78%" stopColor="rgba(251,113,133,0.58)" />
                <stop offset="100%" stopColor="rgba(244,63,94,0)" />
              </linearGradient>
            </defs>
          </svg>
        </div>
      )}
    </div>
  );
}
