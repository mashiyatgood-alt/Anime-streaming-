import { memo, useEffect, useRef } from 'react';
import type { UiAmbienceEffect } from '../data/customizationTemplates';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  rot: number;
  vRot: number;
}

interface AmbientCanvasLayerProps {
  ambience: UiAmbienceEffect;
  paused?: boolean;
}

const TARGET_FRAME_MS = 33; // Smooth ~30 FPS ambient motion — cuts GPU/CPU load in half

function createAuroraSprite(rgb: string, radius: number): HTMLCanvasElement {
  const size = Math.max(2, Math.ceil(radius * 2));
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  if (octx) {
    const grad = octx.createRadialGradient(radius, radius, 0, radius, radius, radius);
    grad.addColorStop(0, `rgba(${rgb}, 0.085)`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    octx.fillStyle = grad;
    octx.beginPath();
    octx.arc(radius, radius, radius, 0, Math.PI * 2);
    octx.fill();
  }
  return off;
}

/**
 * Ultra-lightweight GPU-friendly ambient particle layer.
 * - Completely shuts down while video player / reader modal is open (`paused`).
 * - Caps frame rate at ~30 FPS with DPR=1 so soft glows never waste fill-rate.
 * - Pre-renders aurora radial gradients once instead of allocating per frame.
 * - Caches theme accent colors via MutationObserver instead of polling getComputedStyle.
 */
export const AmbientCanvasLayer = memo(function AmbientCanvasLayer({
  ambience,
  paused: externallyPaused = false,
}: AmbientCanvasLayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (ambience === 'none' || externallyPaused || typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    if (document.documentElement.getAttribute('data-soraka-reduced-motion') === 'true') return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let rafId = 0;
    let paused = document.hidden;
    let lastDrawTime = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let resizeTimer = 0;

    // Soft ambient background effects never benefit from supersampled DPR; DPR=1 cuts fill-rate 2.25x-4x
    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width));
      canvas.height = Math.max(1, Math.floor(height));
    };
    resize();

    const onResize = () => {
      if (resizeTimer) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(resize, 160);
    };

    const isMobile = width < 768;
    const baseCount =
      ambience === 'rain' ? 24 : ambience === 'aurora' ? 4 : ambience === 'cybergrid' ? 12 : 18;
    const count = isMobile ? Math.max(3, Math.round(baseCount * 0.6)) : baseCount;

    const particles: Particle[] = Array.from({ length: count }, (_, i) => {
      const seed = (i + 1) * 0.6180339;
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        vx:
          ambience === 'rain'
            ? -3.4
            : ambience === 'sakura'
              ? 0.65 + Math.random() * 0.9
              : ambience === 'aurora'
                ? (Math.random() - 0.5) * 0.48
                : (Math.random() - 0.5) * 0.58,
        vy:
          ambience === 'rain'
            ? 14 + Math.random() * 7
            : ambience === 'embers'
              ? -(0.75 + Math.random() * 1.25)
              : ambience === 'sakura'
                ? 0.78 + Math.random() * 1.05
                : ambience === 'stars'
                  ? 0
                  : (Math.random() - 0.5) * 0.36,
        size:
          ambience === 'aurora'
            ? 140 + (i % 3) * 70
            : ambience === 'sakura'
              ? 4 + Math.random() * 5
              : ambience === 'rain'
                ? 14 + Math.random() * 14
                : 1.5 + Math.random() * 2.5,
        alpha: 0.22 + (seed % 0.45),
        phase: Math.random() * Math.PI * 2,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.05,
      };
    });

    const readAccent = (varName: string, fallback: string) =>
      window.getComputedStyle(document.documentElement).getPropertyValue(varName).trim() || fallback;

    let accent1 = readAccent('--soraka-accent-rgb', '168, 85, 247');
    let accent2 = readAccent('--soraka-accent-2-rgb', '217, 70, 239');
    let auroraSprites: HTMLCanvasElement[] = [];

    const rebuildAuroraSprites = () => {
      if (ambience !== 'aurora') return;
      auroraSprites = particles.map((p, i) =>
        createAuroraSprite(i % 2 === 0 ? accent1 : accent2, p.size)
      );
    };
    rebuildAuroraSprites();

    // Update cached colors ONLY when theme attributes actually mutate on <html>
    const themeObserver = new MutationObserver(() => {
      const next1 = readAccent('--soraka-accent-rgb', '168, 85, 247');
      const next2 = readAccent('--soraka-accent-2-rgb', '217, 70, 239');
      if (next1 !== accent1 || next2 !== accent2) {
        accent1 = next1;
        accent2 = next2;
        rebuildAuroraSprites();
      }
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'data-soraka-custom-theme'],
    });

    const draw = (timeMs: number) => {
      if (paused) {
        rafId = 0;
        return;
      }
      rafId = window.requestAnimationFrame(draw);
      if (timeMs - lastDrawTime < TARGET_FRAME_MS) return;
      lastDrawTime = timeMs;

      ctx.clearRect(0, 0, width, height);
      const t = timeMs * 0.001;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        if (ambience === 'sakura') {
          p.x += p.vx + Math.sin(t + p.phase) * 0.65;
          p.y += p.vy;
          p.rot += p.vRot;
          if (p.y > height + 16) {
            p.y = -14;
            p.x = Math.random() * width;
          }
          if (p.x > width + 16) p.x = -12;

          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = `rgba(249, 168, 212, ${p.alpha * 0.65})`;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size, p.size * 0.56, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (ambience === 'embers') {
          p.x += p.vx + Math.sin(t * 1.4 + p.phase) * 0.55;
          p.y += p.vy;
          if (p.y < -12) {
            p.y = height + 12;
            p.x = Math.random() * width;
          }
          const twinkle = 0.55 + Math.sin(t * 3 + p.phase) * 0.45;
          const color = i % 2 === 0 ? '251, 146, 60' : '244, 63, 94';
          ctx.fillStyle = `rgba(${color}, ${p.alpha * twinkle * 0.72})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (ambience === 'stars') {
          const twinkle = 0.28 + Math.sin(t * 1.8 + p.phase) * 0.52;
          const rgb = i % 3 === 0 ? accent2 : '255, 255, 255';
          ctx.fillStyle = `rgba(${rgb}, ${Math.max(0.05, p.alpha * twinkle * 0.75)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (ambience === 'rain') {
          p.x += p.vx;
          p.y += p.vy;
          if (p.y > height + 24) {
            p.y = -24;
            p.x = Math.random() * (width + 120);
          }
          ctx.strokeStyle = `rgba(${accent1}, ${p.alpha * 0.26})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - 4, p.y + p.size);
          ctx.stroke();
        } else if (ambience === 'aurora') {
          p.x += p.vx;
          p.y += p.vy;
          if (p.x < -p.size) p.x = width + p.size * 0.6;
          if (p.x > width + p.size) p.x = -p.size * 0.6;
          if (p.y < -p.size) p.y = height + p.size * 0.6;
          if (p.y > height + p.size) p.y = -p.size * 0.6;

          const sprite = auroraSprites[i];
          if (sprite) {
            ctx.drawImage(sprite, p.x - p.size, p.y - p.size);
          }
        } else if (ambience === 'cybergrid') {
          p.y += 0.65 + (i % 3) * 0.25;
          if (p.y > height + 20) {
            p.y = -20;
            p.x = Math.floor(Math.random() * (width / 46)) * 46;
          }
          ctx.fillStyle = `rgba(${accent2}, ${p.alpha * 0.42})`;
          ctx.fillRect(p.x - 1, p.y - 6, 2, 12);
        }
      }
    };

    const onVisibility = () => {
      paused = document.hidden;
      if (!paused && !rafId) {
        rafId = window.requestAnimationFrame(draw);
      } else if (paused && rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    window.addEventListener('resize', onResize, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    rafId = window.requestAnimationFrame(draw);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (resizeTimer) window.clearTimeout(resizeTimer);
      themeObserver.disconnect();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [ambience, externallyPaused]);

  if (ambience === 'none' || externallyPaused) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none opacity-90"
    />
  );
});
