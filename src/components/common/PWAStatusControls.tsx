import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  HardDrive,
  Laptop,
  Smartphone,
  Terminal,
  WifiOff,
  X,
} from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function detectIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    nav.standalone === true
  );
}

function detectPlatformHint(): 'ios' | 'desktop' | 'android' {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  if (/android/.test(ua)) return 'android';
  return 'desktop';
}

export const PWAStatusControls: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(detectIsStandalone);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [swReady, setSwReady] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const platformHint = detectPlatformHint();
  const inIframe =
    typeof window !== 'undefined' &&
    (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      setIsStandalone(true);
      setGuideOpen(false);
    };
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    const mql = window.matchMedia?.('(display-mode: standalone)');
    const onDisplayChange = () => setIsStandalone(detectIsStandalone());

    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    mql?.addEventListener?.('change', onDisplayChange);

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
      mql?.removeEventListener?.('change', onDisplayChange);
    };
  }, []);

  useEffect(() => {
    if (!guideOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setGuideOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [guideOpen]);

  const handleInstall = async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      const { outcome } = await installPrompt.userChoice;
      if (outcome === 'accepted') {
        setInstallPrompt(null);
        setIsStandalone(true);
      }
      return;
    }
    setGuideOpen(true);
  };

  const handleCopyText = async (value: string, target: 'url' | 'cmd') => {
    try {
      await navigator.clipboard.writeText(value);
      if (target === 'url') {
        setCopiedUrl(true);
        setTimeout(() => setCopiedUrl(false), 1800);
      } else {
        setCopiedCmd(true);
        setTimeout(() => setCopiedCmd(false), 1800);
      }
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  };

  const currentUrl = typeof window !== 'undefined' ? window.location.href : 'http://localhost:3000';
  const localCmd = 'npm install && npm run build && npm start';

  return (
    <>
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
            className="hidden lg:inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-300 whitespace-nowrap"
          >
            <HardDrive className="h-3 w-3 text-emerald-400" />
            <span>Listo Offline</span>
          </span>
        )}

        {isStandalone ? (
          <span
            title="Ejecutándose como aplicación local instalada"
            className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-600/15 px-2.5 py-1 text-xs font-medium text-emerald-300 whitespace-nowrap shrink-0"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{compact ? 'Instalado' : 'App Local'}</span>
          </span>
        ) : (
          <button
            type="button"
            data-testid="pwa-install-btn"
            onClick={() => void handleInstall()}
            title={
              installPrompt
                ? 'Instalar NEXUS GAME ENGINE en 1 clic como app local'
                : 'Ver opciones e instalar NEXUS GAME ENGINE en local'
            }
            className="inline-flex items-center gap-1.5 rounded border border-blue-500/50 bg-blue-600/20 px-3 py-1.5 text-xs font-semibold text-blue-200 hover:bg-blue-600/35 hover:text-white whitespace-nowrap shrink-0 transition-colors"
          >
            <Download className="h-3.5 w-3.5 text-blue-300" />
            <span>{compact ? 'Instalar' : 'Instalar en local'}</span>
          </button>
        )}
      </div>

      {guideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="nexus-install-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setGuideOpen(false);
          }}
        >
          <div className="w-full max-w-xl overflow-hidden rounded-xl border border-[#32323d] bg-[#18181d] text-zinc-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#2b2b34] bg-[#1d1d24] px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-500/40 bg-blue-600/20">
                  <Download className="h-4 w-4 text-blue-400" />
                </div>
                <div>
                  <h2 id="nexus-install-title" className="text-sm font-bold text-white">
                    Instalar NEXUS GAME ENGINE en tu equipo
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    Úsalo como aplicación de escritorio/móvil 100 % offline con tus proyectos locales.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Cerrar diálogo de instalación"
                onClick={() => setGuideOpen(false)}
                className="rounded p-1.5 text-zinc-400 hover:bg-[#2a2a34] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3.5 p-5 text-xs leading-relaxed text-zinc-300">
              {inIframe && (
                <div className="rounded-lg border border-blue-500/35 bg-blue-950/25 p-3.5">
                  <div className="font-semibold text-blue-300">
                    Estás viendo el motor dentro de una vista embebida
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-300">
                    Los navegadores bloquean el botón nativo de instalación dentro de un marco embebido. Abre la dirección directa en una pestaña independiente y verás el icono de instalación directa en la barra del navegador.
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <a
                      href={currentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-500"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Abrir en pestaña directa</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopyText(currentUrl, 'url')}
                      className="inline-flex items-center gap-1.5 rounded border border-[#3a3a46] bg-[#22222b] px-3 py-1.5 text-[11px] font-medium text-zinc-200 hover:bg-[#2c2c38]"
                    >
                      {copiedUrl ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedUrl ? 'URL copiada' : 'Copiar dirección'}</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div
                  className={`rounded-lg border p-3.5 ${
                    platformHint === 'desktop'
                      ? 'border-emerald-500/45 bg-emerald-950/15'
                      : 'border-[#2c2c36] bg-[#1e1e25]'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold text-white">
                    <Laptop className="h-4 w-4 text-emerald-400" />
                    <span>Chrome / Edge / Brave (PC)</span>
                  </div>
                  <ol className="mt-2 list-decimal space-y-1 pl-4 text-[11px] text-zinc-300">
                    <li>Abre la pestaña directa del motor.</li>
                    <li>Pulsa el icono <strong>Instalar aplicación</strong> en el lado derecho de la barra de direcciones (o menú <strong>⋮ → Guardar y compartir → Instalar</strong>).</li>
                    <li>Se creará un acceso directo en tu escritorio como app independiente.</li>
                  </ol>
                </div>

                <div
                  className={`rounded-lg border p-3.5 ${
                    platformHint !== 'desktop'
                      ? 'border-emerald-500/45 bg-emerald-950/15'
                      : 'border-[#2c2c36] bg-[#1e1e25]'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold text-white">
                    <Smartphone className="h-4 w-4 text-sky-400" />
                    <span>Móvil / iOS / Safari</span>
                  </div>
                  <ol className="mt-2 list-decimal space-y-1 pl-4 text-[11px] text-zinc-300">
                    <li>En <strong>Android Chrome</strong>: menú <strong>⋮ → Instalar aplicación</strong>.</li>
                    <li>En <strong>iPhone/iPad/Mac Safari</strong>: botón <strong>Compartir</strong> → <strong>Añadir a pantalla de inicio</strong> / <strong>Añadir al Dock</strong>.</li>
                  </ol>
                </div>
              </div>

              <div className="rounded-lg border border-[#2c2c36] bg-[#15151a] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-zinc-200">
                    <Terminal className="h-4 w-4 text-violet-400" />
                    <span>Ejecución 100 % local en tu PC (Node.js)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(localCmd, 'cmd')}
                    className="inline-flex items-center gap-1 rounded border border-[#343440] bg-[#1f1f27] px-2 py-1 text-[10px] font-medium text-zinc-200 hover:bg-[#2a2a34]"
                  >
                    {copiedCmd ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedCmd ? 'Copiado' : 'Copiar comando'}</span>
                  </button>
                </div>
                <pre className="mt-2 overflow-x-auto rounded border border-[#282832] bg-[#101014] px-3 py-2 font-mono text-[11px] text-emerald-300">
                  {localCmd}
                </pre>
                <p className="mt-1.5 text-[11px] text-zinc-400">
                  Luego abre <code className="text-zinc-200">http://localhost:3000</code> en tu navegador y podrás instalar la app PWA en 1 clic sin depender de internet.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-[#2b2b34] bg-[#1b1b22] px-5 py-3">
              <span className="text-[11px] text-zinc-400">
                {swReady
                  ? 'Caché offline activa: proyectos y compilador listos.'
                  : 'Todos tus proyectos se guardan localmente en IndexedDB.'}
              </span>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="rounded bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
