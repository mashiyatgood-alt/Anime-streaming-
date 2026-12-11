import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export function OfflineIndicator({ label = 'Offline Mode — Cached & saved chapters active' }: { label?: string }) {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 xl:bottom-4 left-3 right-3 sm:right-auto sm:max-w-sm z-40 flex items-center gap-2 rounded-xl bg-[#18102b]/95 border border-[#a855f7]/50 px-3.5 py-2 text-xs font-medium text-[#f0abfc] shadow-[0_10px_30px_rgba(0,0,0,0.6)] backdrop-blur-md"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#d946ef] shrink-0" aria-hidden="true" />
      <span className="truncate">{label}</span>
    </div>
  );
}
