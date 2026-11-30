import React, { useEffect, useState } from 'react';
import { Download, HardDrive, WifiOff } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const PWAStatusControls: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [swReady, setSwReady] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstallPrompt(null);
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);

    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then(() => setSwReady(true))
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === 'accepted') setInstallPrompt(null);
  };

  return (
    <div className="flex items-center gap-1.5 shrink-0">
      {isOffline && (
        <span
          title="Trabajando sin internet: tus proyectos, compilación HTML5 y visor 2D/3D siguen funcionando localmente"
          className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-[11px] font-medium text-amber-200 whitespace-nowrap"
        >
          <WifiOff className="h-3 w-3 text-amber-400" />
          <span>{compact ? 'Offline' : 'Sin conexión · Local'}</span>
        </span>
      )}

      {!isOffline && !compact && swReady && (
        <span
          title="Motor listo en caché local para abrir sin internet y en deploy"
          className="hidden md:inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-300 whitespace-nowrap"
        >
          <HardDrive className="h-3 w-3 text-emerald-400" />
          <span>Listo Offline</span>
        </span>
      )}

      {installPrompt && (
        <button
          type="button"
          onClick={() => void handleInstall()}
          title="Instalar NEXUS GAME ENGINE como app local en tu equipo"
          className="inline-flex items-center gap-1 rounded border border-blue-500/45 bg-blue-600/20 px-2.5 py-1 text-xs font-medium text-blue-200 hover:bg-blue-600/30 hover:text-white whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{compact ? 'Instalar' : 'Instalar App'}</span>
        </button>
      )}
    </div>
  );
};
