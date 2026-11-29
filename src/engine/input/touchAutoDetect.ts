export interface TouchDetectionEnv {
  hasTouchEvent?: boolean;
  maxTouchPoints?: number;
  coarsePointer?: boolean;
  hoverNone?: boolean;
  userAgent?: string;
  innerWidth?: number;
  innerHeight?: number;
}

export function readBrowserTouchEnv(hasTouchEvent = false): TouchDetectionEnv {
  const coarsePointer =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false;
  const hoverNone =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(hover: none)').matches
      : false;
  const maxTouchPoints =
    typeof navigator !== 'undefined' ? Number(navigator.maxTouchPoints || 0) : 0;
  const userAgent =
    typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '';
  const innerWidth =
    typeof window !== 'undefined' ? Number(window.innerWidth || 0) : 0;
  const innerHeight =
    typeof window !== 'undefined' ? Number(window.innerHeight || 0) : 0;

  return {
    hasTouchEvent,
    maxTouchPoints,
    coarsePointer,
    hoverNone,
    userAgent,
    innerWidth,
    innerHeight,
  };
}

/**
 * Determina automáticamente si los controles táctiles móviles deben mostrarse.
 * En navegadores de escritorio con mouse/teclado permanece oculto salvo interacción táctil real
 * o dispositivo móvil/tablet detectado.
 */
export function shouldAutoShowTouchControls(
  enabledByConfig: boolean,
  env: TouchDetectionEnv = readBrowserTouchEnv(false)
): boolean {
  if (!enabledByConfig) return false;
  if (env.hasTouchEvent) return true;

  const ua = String(env.userAgent || '');
  const maxTp = Number(env.maxTouchPoints || 0);
  const mobileOrTabletUa =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Tablet|Mobile|Silk|Kindle/i.test(
      ua
    );
  const ipadDesktopMode = /Macintosh/i.test(ua) && maxTp > 1;
  if (mobileOrTabletUa || ipadDesktopMode) return true;

  const minDim = Math.min(
    env.innerWidth && env.innerWidth > 0 ? env.innerWidth : 9999,
    env.innerHeight && env.innerHeight > 0 ? env.innerHeight : 9999
  );

  if (env.coarsePointer && (maxTp > 0 || env.hoverNone || minDim <= 1366)) {
    return true;
  }

  if (maxTp > 0 && minDim <= 1366) {
    return true;
  }

  return false;
}
