import { useEffect } from 'react';
import {
  playUiSound,
  playUiSoundAtX,
  uiSoundEngine,
  type UiSoundEvent,
} from '../utils/soundFx';

const INTERACTIVE_SELECTOR =
  'button, a[href], [role="button"], [role="tab"], [role="switch"], [role="menuitem"], summary, input[type="checkbox"], input[type="radio"], select';

const HOVER_SOUND_COOLDOWN_MS = 95;
const SCROLL_IDLE_DELAY_MS = 140;

function isDisabled(el: HTMLElement): boolean {
  return (
    el.hasAttribute('disabled') ||
    el.getAttribute('aria-disabled') === 'true' ||
    el.classList.contains('pointer-events-none')
  );
}

function classifyInteractiveSound(el: HTMLElement): UiSoundEvent {
  const explicit = el.dataset.sound as UiSoundEvent | undefined;
  if (explicit) return explicit;

  const role = el.getAttribute('role');
  if (role === 'tab') return 'tab';
  if (role === 'switch') {
    const checked = el.getAttribute('aria-checked') === 'true';
    return checked ? 'toggleOff' : 'toggleOn';
  }
  if (el.getAttribute('aria-pressed') !== null) {
    const pressed = el.getAttribute('aria-pressed') === 'true';
    return pressed ? 'toggleOff' : 'toggleOn';
  }
  if (el.matches('input[type="checkbox"], input[type="radio"]')) {
    return (el as HTMLInputElement).checked ? 'toggleOff' : 'toggleOn';
  }
  if (el.matches('select')) return 'open';
  if (el.closest('nav[aria-label="Primary navigation"], nav[aria-label="Mobile navigation"]')) {
    return 'navigate';
  }
  const ariaLabel = (el.getAttribute('aria-label') || '').toLowerCase();
  if (ariaLabel.includes('close') || ariaLabel.includes('dismiss') || ariaLabel.includes('exit')) {
    return 'close';
  }
  if (el.classList.contains('soraka-btn-primary')) return 'pop';
  return 'click';
}

function spawnClickRipple(el: HTMLElement, clientX: number, clientY: number): void {
  if (typeof window === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  if (document.documentElement.getAttribute('data-soraka-reduced-motion') === 'true') return;
  if (el.dataset.noRipple === 'true') return;

  const rect = el.getBoundingClientRect();
  if (rect.width < 18 || rect.height < 18 || rect.width > 560 || rect.height > 260) return;

  const computed = window.getComputedStyle(el);
  if (computed.overflow === 'visible' && !el.classList.contains('soraka-btn-primary')) {
    const ring = document.createElement('span');
    ring.className = 'soraka-click-burst';
    ring.setAttribute('aria-hidden', 'true');
    ring.style.left = `${clientX}px`;
    ring.style.top = `${clientY}px`;
    document.body.appendChild(ring);
    ring.addEventListener('animationend', () => ring.remove(), { once: true });
    window.setTimeout(() => ring.remove(), 600);
    return;
  }

  const size = Math.max(rect.width, rect.height) * 1.15;
  const ripple = document.createElement('span');
  ripple.className = 'soraka-ripple-wave';
  ripple.setAttribute('aria-hidden', 'true');
  ripple.style.width = `${size}px`;
  ripple.style.height = `${size}px`;
  ripple.style.left = `${clientX - rect.left - size / 2}px`;
  ripple.style.top = `${clientY - rect.top - size / 2}px`;
  if (computed.position === 'static') {
    el.style.position = 'relative';
  }
  el.appendChild(ripple);
  ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
  window.setTimeout(() => ripple.remove(), 650);
}

/**
 * Mounts global delegated tactile UI sound effects, click ripples,
 * and zero-recalc GPU-translated desktop cursor spotlight across the app.
 * - Moves `#soraka-pointer-spotlight` directly with `transform: translate3d(...)`
 *   instead of mutating `:root` CSS variables (eliminates full-DOM style recalcs).
 * - Throttles hover audio and pauses hover FX + spotlight while scrolling or
 *   when Video Player / Manga Reader is open (`data-soraka-media-open="true"`).
 */
export function useGlobalUiEffects(): void {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    let lastHoverTarget: HTMLElement | null = null;
    let lastHoverSoundMs = 0;
    let rafPointer = 0;
    let latestX = window.innerWidth * 0.5;
    let latestY = window.innerHeight * 0.2;
    let isScrolling = false;
    let scrollTimer = 0;

    const isFinePointer = window.matchMedia?.('(pointer: fine)').matches;
    const isMediaOpen = () => document.documentElement.getAttribute('data-soraka-media-open') === 'true';

    const onScroll = () => {
      isScrolling = true;
      if (scrollTimer) window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => {
        isScrolling = false;
      }, SCROLL_IDLE_DELAY_MS);
    };

    const onPointerDown = (e: PointerEvent) => {
      uiSoundEngine.unlock();
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const interactive = target.closest(INTERACTIVE_SELECTOR) as HTMLElement | null;
      if (!interactive || isDisabled(interactive)) return;
      if (interactive.dataset.sound === 'none') return;

      const soundEvent = classifyInteractiveSound(interactive);
      playUiSoundAtX(soundEvent, e.clientX);

      const settings = uiSoundEngine.getSettings();
      if (settings.ripplesEnabled && !interactive.matches('select, input')) {
        spawnClickRipple(interactive, e.clientX, e.clientY);
      }
    };

    const onPointerOver = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || isScrolling || isMediaOpen()) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const interactive = target.closest(INTERACTIVE_SELECTOR) as HTMLElement | null;
      if (!interactive || interactive === lastHoverTarget || isDisabled(interactive)) return;
      lastHoverTarget = interactive;
      if (interactive.dataset.sound === 'none') return;

      const now = performance.now();
      if (now - lastHoverSoundMs < HOVER_SOUND_COOLDOWN_MS) return;
      lastHoverSoundMs = now;
      playUiSoundAtX('hover', e.clientX);
    };

    const onChange = (e: Event) => {
      uiSoundEngine.unlock();
      const target = e.target as HTMLElement | null;
      if (!target || target.dataset.sound === 'none') return;
      if (target.matches('input[type="range"]')) {
        const now = performance.now();
        if (now - lastHoverSoundMs < HOVER_SOUND_COOLDOWN_MS) return;
        lastHoverSoundMs = now;
        playUiSound('hover');
      } else if (target.matches('select')) {
        playUiSound('tab');
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      uiSoundEngine.unlock();
      if (e.key === 'Escape') {
        playUiSound('close');
      }
    };

    let spotlightEl: HTMLElement | null = document.getElementById('soraka-pointer-spotlight');
    const applySpotlight = () => {
      rafPointer = 0;
      if (isScrolling || isMediaOpen()) return;
      if (!spotlightEl || !spotlightEl.isConnected) {
        spotlightEl = document.getElementById('soraka-pointer-spotlight');
      }
      if (!spotlightEl) return;
      spotlightEl.style.transform = `translate3d(${Math.round(latestX)}px, ${Math.round(latestY)}px, 0) translate(-50%, -50%)`;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isFinePointer || e.pointerType !== 'mouse' || isScrolling || isMediaOpen()) return;
      latestX = e.clientX;
      latestY = e.clientY;
      if (!rafPointer) {
        rafPointer = window.requestAnimationFrame(applySpotlight);
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('pointerdown', onPointerDown, { passive: true, capture: true });
    document.addEventListener('pointerover', onPointerOver, { passive: true });
    document.addEventListener('change', onChange, { passive: true });
    document.addEventListener('keydown', onKeyDown, { passive: true });
    if (isFinePointer) {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
    }

    return () => {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointerover', onPointerOver);
      document.removeEventListener('change', onChange);
      document.removeEventListener('keydown', onKeyDown);
      if (isFinePointer) {
        window.removeEventListener('pointermove', onPointerMove);
      }
      if (rafPointer) window.cancelAnimationFrame(rafPointer);
      if (scrollTimer) window.clearTimeout(scrollTimer);
    };
  }, []);
}
