import { useEffect, useState } from 'react';
import { WifiOff } from './icons';

export default function OfflineBanner() {
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => {
    const on  = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener('online',  on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  if (!offline) return null;
  return (
    <div className="fixed top-0 left-0 right-0 z-50 bg-primary text-white text-sm font-semibold py-2 px-4 flex items-center justify-center gap-2 shadow-lift animate-in">
      <WifiOff size={16} />
      <span>No internet connection</span>
    </div>
  );
}
