export type PortalTargetId =
  | 'web'
  | 'playboost'
  | 'poki'
  | 'crazygames'
  | 'playgama'
  | 'gamepix'
  | 'yandex'
  | 'gamedistribution'
  | 'custom';

export interface PortalTargetSpec {
  id: PortalTargetId;
  name: string;
  shortLabel: string;
  description: string;
  sdkScriptUrl: string | null;
  injectedFiles: string[];
  lifecycleNotes: string;
}

export const PORTAL_TARGETS: PortalTargetSpec[] = [
  {
    id: 'web',
    name: 'Web Estándar / itch.io',
    shortLabel: 'Web / itch.io',
    description:
      'Juego HTML5 autónomo sin dependencias externas. Ideal para itch.io, Vercel, Netlify, servidor propio o ejecución local directa.',
    sdkScriptUrl: null,
    injectedFiles: [
      'index.html',
      'css/style.css',
      'js/pixi.min.js',
      'js/nexus-runtime.js',
      'js/portal-sdk.js',
      'js/game-data.js',
      'js/nexus-offline-assets.js',
      'data/game.json',
      'assets/*',
    ],
    lifecycleNotes: 'Sin SDK externo. Persistencia de variables y ranking local con localStorage.',
  },
  {
    id: 'playboost',
    name: 'Playboost (NexusPortal SDK)',
    shortLabel: 'Playboost',
    description:
      'Inyecta el puente real window.NexusPortal y window.__NEXUS_PORTAL__ para publicar directamente en tu portal Playboost con eventos en tiempo real vía postMessage.',
    sdkScriptUrl: null,
    injectedFiles: [
      'index.html (con NexusPortal Playboost)',
      'js/portal-sdk.js',
      'js/nexus-runtime.js',
      'js/game-data.js',
      'js/nexus-offline-assets.js',
      'data/game.json',
      'assets/*',
    ],
    lifecycleNotes:
      'Envía eventos portal:init, loadingFinished, gameplayStart/Stop, adRequest, track y score al contenedor padre de Playboost.',
  },
  {
    id: 'poki',
    name: 'Poki (PokiSDK v2)',
    shortLabel: 'Poki',
    description:
      'Inyecta el SDK oficial de Poki y conecta automáticamente init(), gameLoadingFinished(), gameplayStart(), gameplayStop() y anuncios.',
    sdkScriptUrl: 'https://game-cdn.poki.com/scripts/v2/poki-sdk.js',
    injectedFiles: [
      'index.html (con poki-sdk.js)',
      'js/portal-sdk.js',
      'js/pixi.min.js',
      'js/nexus-runtime.js',
      'js/game-data.js',
      'data/game.json',
      'assets/*',
    ],
    lifecycleNotes:
      'Conecta PokiSDK.init(), commercialBreak(), rewardedBreak() y respaldo localStorage/local sin bloquear arranque offline.',
  },
  {
    id: 'crazygames',
    name: 'CrazyGames (SDK v3)',
    shortLabel: 'CrazyGames',
    description:
      'Inyecta el SDK oficial v3 de CrazyGames e inicializa loadingStart(), loadingStop(), gameplayStart(), SDK.data y anuncios.',
    sdkScriptUrl: 'https://sdk.crazygames.com/crazygames-sdk-v3.js',
    injectedFiles: [
      'index.html (con crazygames-sdk-v3.js)',
      'js/portal-sdk.js',
      'js/pixi.min.js',
      'js/nexus-runtime.js',
      'js/game-data.js',
      'data/game.json',
      'assets/*',
    ],
    lifecycleNotes:
      'Conecta CrazyGames.SDK.init(), SDK.ad y sincronización de guardado en nube vía SDK.data.',
  },
  {
    id: 'playgama',
    name: 'Playgama (Bridge SDK)',
    shortLabel: 'Playgama',
    description:
      'Inyecta Playgama Bridge como primer script en <head>, genera playgama-bridge-config.json y conecta bridge.storage, leaderboards y anuncios.',
    sdkScriptUrl: 'https://bridge.playgama.com/playgama-bridge.js',
    injectedFiles: [
      'index.html (con playgama-bridge.js)',
      'playgama-bridge-config.json',
      'js/portal-sdk.js',
      'js/pixi.min.js',
      'js/nexus-runtime.js',
      'js/game-data.js',
      'data/game.json',
      'assets/*',
    ],
    lifecycleNotes:
      'Incluye playgama-bridge-config.json y conecta bridge.storage, bridge.advertisement y bridge.leaderboards.',
  },
  {
    id: 'gamepix',
    name: 'GamePix (SDK v3)',
    shortLabel: 'GamePix',
    description:
      'Inyecta window.GamePixConfig = { lifecycle: "manual" } y gamepix.sdk.js antes de cualquier dato del juego. Conecta eventos pause/resume/authChanged, carga progresiva, anuncios intersticiales y recompensados, happyMoment/sadMoment, idioma, usuario y multijugador.',
    sdkScriptUrl: 'https://integration.gamepix.com/sdk/v3/gamepix.sdk.js',
    injectedFiles: [
      'index.html (con GamePixConfig + gamepix.sdk.js v3)',
      'js/portal-sdk.js',
      'js/nexus-runtime.js',
      'js/game-data.js',
      'data/game.json',
      'assets/*',
    ],
    lifecycleNotes:
      'Ciclo manual GamePix SDK v3: loading(0..100), loaded(), gameStart(), pausa/silencio idempotente (events.on), ads.interstitial()/reward(), happyMoment/sadMoment, lang(), user y multiplayer.',
  },
  {
    id: 'yandex',
    name: 'Yandex Games (SDK v2)',
    shortLabel: 'Yandex Games',
    description:
      'Inyecta el SDK oficial de Yandex Games (v2) y conecta LoadingAPI.ready(), GameplayAPI.start()/stop(), anuncios y guardado en jugador.',
    sdkScriptUrl: 'https://yandex.ru/games/sdk/v2',
    injectedFiles: [
      'index.html (con yandex sdk v2)',
      'js/portal-sdk.js',
      'js/pixi.min.js',
      'js/nexus-runtime.js',
      'js/game-data.js',
      'data/game.json',
      'assets/*',
    ],
    lifecycleNotes:
      'Conecta YaGames.init(), LoadingAPI, GameplayAPI, showFullscreenAdv() y showRewardedVideo() con respaldo local.',
  },
  {
    id: 'gamedistribution',
    name: 'GameDistribution (HTML5 SDK)',
    shortLabel: 'GameDist.',
    description:
      'Configura window.GD_OPTIONS e inyecta el SDK oficial de GameDistribution conectando anuncios midgame/rewarded y eventos de pausa.',
    sdkScriptUrl: 'https://html5.api.gamedistribution.com/main.min.js',
    injectedFiles: [
      'index.html (con GD_OPTIONS + main.min.js)',
      'js/portal-sdk.js',
      'js/pixi.min.js',
      'js/nexus-runtime.js',
      'js/game-data.js',
      'data/game.json',
      'assets/*',
    ],
    lifecycleNotes:
      'Configura GD_OPTIONS con tu Game ID, sincroniza SDK_GAME_PAUSE / SDK_GAME_START y conecta gdsdk.showAd().',
  },
  {
    id: 'custom',
    name: 'Portal personalizado',
    shortLabel: 'Personalizado',
    description:
      'Permite inyectar la URL del script SDK de otro portal HTML5 y exponer eventos estándar, guardado y ranking en window.NexusPortal.',
    sdkScriptUrl: null,
    injectedFiles: [
      'index.html',
      'js/portal-sdk.js',
      'js/pixi.min.js',
      'js/nexus-runtime.js',
      'js/game-data.js',
      'data/game.json',
      'assets/*',
    ],
    lifecycleNotes: 'Inyecta tu script SDK en <head> si indicas una URL y expone hooks en window.NexusPortal.',
  },
];

export interface Html5CompileOptions {
  portal: PortalTargetId;
  playboostGameId?: string;
  playboostStudioUrl?: string;
  customSdkUrl?: string;
  gameDistributionId?: string;
  scaleMode: 'letterbox' | 'cover';
  touchControls: boolean;
  showFullscreenButton: boolean;
  /**
   * Cuando es true, muestra un botón HTML de Pausa en el HUD superior derecho.
   * Por defecto es false para no inyectar botones si el desarrollador no los creó.
   */
  showPauseButton?: boolean;
  /**
   * Cuando es true (por defecto), incrusta respaldo base64 de todos los recursos en
   * js/nexus-offline-assets.js además de assets/*, permitiendo abrir index.html
   * directamente desde disco (file://) sin servidor HTTP ni errores CORS.
   */
  offlineAssets?: boolean;
}
