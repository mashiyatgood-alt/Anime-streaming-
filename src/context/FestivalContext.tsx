import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  detectActiveFestivalForDate,
  FESTIVAL_SPECS,
  getFestivalSpec,
  type FestivalId,
  type FestivalThemeSpec,
} from '../utils/festivalEngine';

export type FestivalType = FestivalId;

export const FESTIVAL_SCHEDULES = FESTIVAL_SPECS;

interface FestivalContextType {
  currentFestival: FestivalId;
  festivalName: string;
  isFestivalActive: boolean;
  spec: FestivalThemeSpec;
}

const defaultSpec = getFestivalSpec('none');

const FestivalContext = createContext<FestivalContextType>({
  currentFestival: 'none',
  festivalName: 'Standard',
  isFestivalActive: false,
  spec: defaultSpec,
});

function resolveFestivalNow(): FestivalId {
  if (typeof window !== 'undefined') {
    try {
      const q = new URLSearchParams(window.location.search).get('festival');
      if (
        q &&
        (q === 'christmas' ||
          q === 'newyear' ||
          q === 'valentine' ||
          q === 'sakura' ||
          q === 'eid' ||
          q === 'halloween' ||
          q === 'none')
      ) {
        return q;
      }
    } catch {
      // Ignore query parse edge cases
    }
  }
  return detectActiveFestivalForDate(new Date());
}

export function FestivalProvider({ children }: { children: React.ReactNode }) {
  const [currentFestival, setCurrentFestival] = useState<FestivalId>(() => resolveFestivalNow());

  useEffect(() => {
    const syncFestival = () => {
      const next = resolveFestivalNow();
      setCurrentFestival((prev) => (prev === next ? prev : next));
    };

    syncFestival();
    const timer = window.setInterval(syncFestival, 60_000);
    const onVisibility = () => {
      if (!document.hidden) syncFestival();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Stamp non-overridable festival attribute on <html> for CSS seasonal accents
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (currentFestival === 'none') {
      root.removeAttribute('data-soraka-festival');
    } else {
      root.setAttribute('data-soraka-festival', currentFestival);
    }
  }, [currentFestival]);

  const value = useMemo<FestivalContextType>(() => {
    const spec = getFestivalSpec(currentFestival);
    return {
      currentFestival,
      festivalName: spec.name,
      isFestivalActive: currentFestival !== 'none',
      spec,
    };
  }, [currentFestival]);

  return <FestivalContext.Provider value={value}>{children}</FestivalContext.Provider>;
}

export function useFestival() {
  return useContext(FestivalContext);
}
