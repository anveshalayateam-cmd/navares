import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-11 left-4 z-50 flex items-center gap-2 rounded-xl border border-amber-400/40 bg-[#0B0F17]/56 px-3 py-1.5 text-xs font-medium text-amber-200 backdrop-blur-xl shadow-xl"
    >
      <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" aria-hidden="true" />
      <span>Offline Mode — Cached terrain &amp; data active</span>
    </div>
  );
}
