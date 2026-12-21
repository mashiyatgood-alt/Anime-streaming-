import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// When running inside soraka.tv Android APK in authorized-domain standalone mode,
// GET/HEAD requests are intercepted same-origin via WebViewClient.shouldInterceptRequest,
// while POST/PUT/PATCH/DELETE /api/* mutations (whose bodies Android does not pass to
// shouldInterceptRequest) route directly to the embedded loopback server.
if (typeof window !== 'undefined') {
  const androidBridge = (window as any).SorakaAndroid;
  const isStandalone = Boolean(androidBridge?.isStandaloneMode?.());
  const localApiBase: string = isStandalone
    ? String(androidBridge?.getLocalUrl?.() || '').replace(/\/+$/, '')
    : '';

  if (isStandalone && localApiBase && typeof window.fetch === 'function') {
    const nativeFetch = window.fetch.bind(window);
    window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      try {
        const method = String(
          init?.method || (input instanceof Request ? input.method : 'GET')
        ).toUpperCase();
        if (method !== 'GET' && method !== 'HEAD') {
          const rawUrl =
            typeof input === 'string'
              ? input
              : input instanceof URL
                ? input.toString()
                : input instanceof Request
                  ? input.url
                  : '';
          let apiPathAndQuery: string | null = null;
          if (rawUrl.startsWith('/api/')) {
            apiPathAndQuery = rawUrl;
          } else if (rawUrl.startsWith(window.location.origin + '/api/')) {
            apiPathAndQuery = rawUrl.slice(window.location.origin.length);
          }
          if (apiPathAndQuery) {
            const target = `${localApiBase}${apiPathAndQuery}`;
            if (input instanceof Request) {
              return nativeFetch(new Request(target, input), init);
            }
            return nativeFetch(target, init);
          }
        }
      } catch {
        // Fall through to native fetch
      }
      return nativeFetch(input, init);
    };
  }

  if ('serviceWorker' in navigator) {
    registerSW({ immediate: true });
  }
}

import { FestivalProvider } from './context/FestivalContext';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <FestivalProvider>
      <App />
    </FestivalProvider>
  </StrictMode>
);
