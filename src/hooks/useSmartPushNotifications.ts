import { useCallback, useEffect, useRef, useState } from 'react';
import type { LibraryEntry, MediaItem, ProgressEntry } from '../types/media';
import type { ScheduleEntry } from '../utils/scheduleHelpers';
import {
  buildSmartEngagementCandidates,
  loadNotificationDeliveryState,
  loadNotificationPrefs,
  recordDelivery,
  resolveEffectiveLang,
  saveNotificationDeliveryState,
  saveNotificationPrefs,
  selectNextDeliverableNotification,
  type BroadcastNotificationRecord,
  type NotificationPreferences,
  type SmartNotificationItem,
} from '../utils/smartNotifications';

export function useSmartPushNotifications(params: {
  locale: 'en' | 'bn';
  library: Record<string, LibraryEntry>;
  progress: Record<string, ProgressEntry>;
  scheduleEntries: ScheduleEntry[];
  trendingItems: MediaItem[];
}) {
  const { locale, library, progress, scheduleEntries, trendingItems } = params;
  const [prefs, setPrefs] = useState<NotificationPreferences>(() => loadNotificationPrefs());
  const [broadcasts, setBroadcasts] = useState<BroadcastNotificationRecord[]>([]);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      return 'unsupported';
    }
    return Notification.permission;
  });
  const checkedRef = useRef(false);

  const syncPrefsToAndroidBridge = useCallback((next: NotificationPreferences) => {
    try {
      const bridge = (window as unknown as {
        SorakaAndroid?: { saveNotificationPrefs?: (json: string) => void };
      }).SorakaAndroid;
      bridge?.saveNotificationPrefs?.(JSON.stringify(next));
    } catch {
      // ignore if running outside Android WebView
    }
  }, []);

  const updatePrefs = useCallback(
    (patch: Partial<NotificationPreferences>) => {
      setPrefs((prev) => {
        const next: NotificationPreferences = {
          ...prev,
          ...patch,
          categories: {
            ...prev.categories,
            ...(patch.categories || {}),
          },
        };
        saveNotificationPrefs(next);
        syncPrefsToAndroidBridge(next);
        return next;
      });
    },
    [syncPrefsToAndroidBridge]
  );

  const requestPushPermission = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined') return false;
    try {
      const bridge = (window as unknown as {
        SorakaAndroid?: { requestNotificationPermission?: () => void };
      }).SorakaAndroid;
      bridge?.requestNotificationPermission?.();
    } catch {
      // ignore
    }
    if (typeof Notification === 'undefined') return false;
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === 'granted') {
        updatePrefs({ enabled: true });
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [updatePrefs]);

  // Fetch live broadcasts feed on mount and every 20 minutes (lightweight, zero lag)
  useEffect(() => {
    let active = true;
    const fetchFeed = async () => {
      try {
        const res = await fetch('/api/notifications/feed');
        if (!res.ok) return;
        const data = (await res.json()) as { broadcasts?: BroadcastNotificationRecord[] };
        if (active && Array.isArray(data?.broadcasts)) {
          setBroadcasts(data.broadcasts);
        }
      } catch {
        // offline or transient failure
      }
    };
    void fetchFeed();
    const timer = window.setInterval(() => void fetchFeed(), 20 * 60 * 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const displayNativeNotification = useCallback(async (item: SmartNotificationItem) => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
    if (Notification.permission !== 'granted') return false;
    const options: NotificationOptions = {
      body: item.body,
      icon: item.imageUrl || '/pwa-192x192.png',
      badge: '/favicon-192x192.png',
      tag: item.id,
      data: { url: item.deepLink },
    };
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(item.title, options);
          return true;
        }
      }
      const n = new Notification(item.title, options);
      n.onclick = () => {
        window.focus();
        if (item.deepLink && item.deepLink.startsWith('/')) {
          window.location.href = item.deepLink;
        }
        n.close();
      };
      return true;
    } catch {
      return false;
    }
  }, []);

  // Deliver at most 1 smart notification per cooldown window when permitted
  useEffect(() => {
    if (permission !== 'granted' || !prefs.enabled) return;
    if (checkedRef.current && broadcasts.length === 0) return;
    checkedRef.current = true;

    const effectiveLang = resolveEffectiveLang(prefs.lang, locale);
    const candidates = buildSmartEngagementCandidates({
      locale: effectiveLang,
      library,
      progress,
      scheduleEntries,
      trendingItems,
      broadcasts,
    });
    const deliveryState = loadNotificationDeliveryState();
    const next = selectNextDeliverableNotification({
      candidates,
      prefs,
      deliveryState,
    });
    if (!next) return;

    const nextState = recordDelivery(deliveryState, next.id);
    saveNotificationDeliveryState(nextState);
    void displayNativeNotification(next);
  }, [
    broadcasts,
    displayNativeNotification,
    library,
    locale,
    permission,
    prefs,
    progress,
    scheduleEntries,
    trendingItems,
  ]);

  return {
    prefs,
    updatePrefs,
    permission,
    requestPushPermission,
    broadcasts,
  };
}
