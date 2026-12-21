import { useEffect, useState } from 'react';
import {
  applyCatalogRealtimeEvent,
  type AdminCatalogOverride,
  type CatalogRealtimeEvent,
} from '../utils/adminCatalog';

export interface LiveCatalogState {
  overrides: Record<string, AdminCatalogOverride>;
  version: number;
  connected: boolean;
}

/**
 * Subscribes once to the server-authoritative SSE channel (/api/catalog/live)
 * so every admin add/update/hide/block/featured change appears in real time
 * across all open tabs and visitors with zero manual refresh.
 */
export function useLiveCatalogOverrides(): LiveCatalogState {
  const [overrides, setOverrides] = useState<Record<string, AdminCatalogOverride>>({});
  const [version, setVersion] = useState(0);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let active = true;
    let source: EventSource | null = null;

    const loadInitialSnapshot = async () => {
      try {
        const res = await fetch('/api/catalog/overrides/public', { cache: 'no-store' });
        if (!res.ok || !active) return;
        const data = await res.json();
        if (!active || !data || typeof data !== 'object') return;
        if (data.overrides && typeof data.overrides === 'object') {
          setOverrides((prev) =>
            applyCatalogRealtimeEvent(prev, {
              type: 'catalog:init',
              version: Number(data.version) || 1,
              timestamp: Date.now(),
              overrides: data.overrides,
            })
          );
          if (typeof data.version === 'number') setVersion(data.version);
        }
      } catch {
        // Silent fallback — EventSource below will reconnect when server is ready.
      }
    };

    void loadInitialSnapshot();

    if (typeof EventSource !== 'undefined') {
      source = new EventSource('/api/catalog/live');

      source.onopen = () => {
        if (active) setConnected(true);
      };

      const handleCatalogEvent = (ev: MessageEvent) => {
        if (!active || !ev.data) return;
        try {
          const parsed = JSON.parse(String(ev.data)) as CatalogRealtimeEvent;
          setOverrides((prev) => applyCatalogRealtimeEvent(prev, parsed));
          if (typeof parsed.version === 'number') {
            setVersion(parsed.version);
          }
          setConnected(true);
        } catch {
          // Ignore malformed keepalive/event payloads safely.
        }
      };

      source.addEventListener('catalog', handleCatalogEvent);
      source.onerror = () => {
        if (active) setConnected(false);
        // Browser EventSource handles automatic exponential reconnect natively.
      };

      return () => {
        active = false;
        source?.removeEventListener('catalog', handleCatalogEvent);
        source?.close();
      };
    }

    return () => {
      active = false;
    };
  }, []);

  return { overrides, version, connected };
}
