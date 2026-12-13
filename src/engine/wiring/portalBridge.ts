import type { PortalTargetId } from '../../export/html5/portalSdks';
import { EventBus } from './eventBus';

interface GamePixSDKGlobal {
  events?: {
    on?: (event: 'pause' | 'resume' | 'authChanged', cb: (payload?: unknown) => void) => void;
    off?: (event: 'pause' | 'resume' | 'authChanged', cb: (payload?: unknown) => void) => void;
  };
  lifecycle?: {
    loading?: (percentage: number) => void;
    loaded?: () => Promise<void> | void;
    gameStart?: () => void;
  };
  ads?: {
    interstitial?: () => Promise<{ success?: boolean; reason?: string }>;
    reward?: () => Promise<{ success?: boolean; reason?: string }>;
  };
  happyMoment?: (type?: string) => void;
  sadMoment?: (type?: string) => void;
  lang?: () => string;
  user?: {
    getUser?: () => Promise<{ loggedIn: boolean; user: unknown }>;
    requestLogin?: () => Promise<{ loggedIn: boolean; user: unknown }>;
    showBackpack?: () => Promise<unknown>;
    getFriends?: () => Promise<{ friends: unknown[] }>;
  };
  multiplayer?: {
    updateRoom?: (room: unknown) => Promise<void>;
    leftRoom?: () => Promise<void>;
    inviteParams?: () => Record<string, string> | null;
    addJoinRoomListener?: (cb: (params: Record<string, string>) => void) => void;
    removeJoinRoomListener?: (cb: (params: Record<string, string>) => void) => void;
    inviteLink?: () => string | null;
    isInstantMultiplayer?: () => boolean;
    showInvite?: (opts?: unknown) => Promise<void>;
    joinFriend?: (friendId: string) => Promise<void>;
  };
}

interface PortalGlobalWindow extends Window {
  PokiSDK?: {
    init?: () => Promise<void>;
    gameLoadingFinished?: () => void;
    gameplayStart?: () => void;
    gameplayStop?: () => void;
    commercialBreak?: () => Promise<void>;
    rewardedBreak?: () => Promise<boolean>;
  };
  CrazyGames?: {
    SDK?: {
      init?: () => Promise<void>;
      game?: {
        loadingStart?: () => void;
        loadingStop?: () => void;
        gameplayStart?: () => void;
        gameplayStop?: () => void;
      };
      ad?: {
        requestAd?: (
          type: 'midgame' | 'rewarded',
          callbacks: { adFinished?: () => void; adError?: () => void; adDismissed?: () => void }
        ) => void;
      };
      data?: {
        getItem?: (key: string) => Promise<string | null> | string | null;
        setItem?: (key: string, val: string) => Promise<void> | void;
      };
    };
  };
  bridge?: {
    initialize?: () => Promise<void>;
    platform?: { sendMessage?: (msg: string) => void };
    advertisement?: {
      showInterstitial?: () => Promise<void>;
      showRewarded?: () => Promise<boolean>;
    };
    storage?: {
      get?: (keys: string[]) => Promise<Array<string | null>>;
      set?: (keys: string[], values: string[]) => Promise<void>;
    };
  };
  GamePix?: GamePixSDKGlobal;
}

/**
 * Adaptador unificado para Poki, CrazyGames, Playgama, GamePix y Web estándar.
 * Funciona de manera segura tanto en editor/preview local como en exportaciones HTML5.
 */
export class PortalBridge {
  portal: PortalTargetId;
  bus: EventBus;
  gameplayActive = false;
  muted = false;
  paused = false;
  initialized = false;
  private gpxEventsRegistered = false;
  private gpxLastPct = -1;
  private gpxLoaded = false;
  private gpxLoadedPromise: Promise<void> | null = null;
  private gpxGameStarted = false;
  private gpxAdInFlight = false;

  constructor(portal: PortalTargetId | 'auto' | null = 'auto', bus = new EventBus()) {
    this.bus = bus;
    this.portal = portal && portal !== 'auto' ? portal : this.detectPortal();
    this.registerGamePixEvents();
  }

  private getWin(): PortalGlobalWindow | null {
    return typeof window !== 'undefined' ? (window as PortalGlobalWindow) : null;
  }

  private registerGamePixEvents(): void {
    if (this.gpxEventsRegistered || this.portal !== 'gamepix') return;
    const w = this.getWin();
    if (!w?.GamePix?.events?.on) return;
    this.gpxEventsRegistered = true;
    try {
      w.GamePix.events.on('pause', () => {
        if (!this.paused) {
          this.paused = true;
          this.setMuted(true);
          this.bus.emit('portal:paused', { portal: this.portal });
        }
      });
      w.GamePix.events.on('resume', () => {
        if (this.paused) {
          this.paused = false;
          this.setMuted(false);
          this.bus.emit('portal:resumed', { portal: this.portal });
        }
      });
      w.GamePix.events.on('authChanged', (payload) => {
        this.bus.emit('portal:authChanged', { portal: this.portal, payload });
      });
    } catch {
      // Safe fallback
    }
  }

  detectPortal(): PortalTargetId {
    const w = this.getWin();
    if (!w) return 'web';
    if (w.GamePix) return 'gamepix';
    if (w.PokiSDK) return 'poki';
    if (w.CrazyGames?.SDK) return 'crazygames';
    if (w.bridge) return 'playgama';
    return 'web';
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    const w = this.getWin();
    this.registerGamePixEvents();
    try {
      if (this.portal === 'poki' && w?.PokiSDK?.init) {
        await w.PokiSDK.init();
      } else if (this.portal === 'crazygames' && w?.CrazyGames?.SDK?.init) {
        await w.CrazyGames.SDK.init();
      } else if (this.portal === 'playgama' && w?.bridge?.initialize) {
        await w.bridge.initialize();
      } else if (this.portal === 'gamepix') {
        this.loadingProgress(0);
      }
    } catch {
      // Tolerante a bloqueadores de anuncios / entorno local
    }
    this.initialized = true;
    this.bus.emit('portal:initialized', { portal: this.portal });
  }

  loadingProgress(percentage: number): void {
    if (this.portal !== 'gamepix' || this.gpxLoaded) return;
    const clamped = Math.max(0, Math.min(100, Math.round(Number(percentage) || 0)));
    if (clamped <= this.gpxLastPct) return;
    this.gpxLastPct = clamped;
    const w = this.getWin();
    try {
      w?.GamePix?.lifecycle?.loading?.(clamped);
    } catch {
      // No bloquear carga
    }
  }

  async loadingFinished(): Promise<void> {
    const w = this.getWin();
    try {
      if (this.portal === 'gamepix') {
        if (!this.gpxLoadedPromise) {
          this.loadingProgress(100);
          this.gpxLoadedPromise = Promise.resolve()
            .then(async () => {
              if (w?.GamePix?.lifecycle?.loaded) {
                await w.GamePix.lifecycle.loaded();
              }
            })
            .catch(() => {
              // Tolerante a SDK ausente
            })
            .finally(() => {
              this.gpxLoaded = true;
            });
        }
        await this.gpxLoadedPromise;
      } else if (this.portal === 'poki') w?.PokiSDK?.gameLoadingFinished?.();
      else if (this.portal === 'crazygames') w?.CrazyGames?.SDK?.game?.loadingStop?.();
      else if (this.portal === 'playgama') w?.bridge?.platform?.sendMessage?.('game_ready');
    } catch {
      // No bloquear arranque
    }
    this.bus.emit('portal:loadingFinished', { portal: this.portal });
  }

  gameplayStart(): void {
    const w = this.getWin();
    if (this.portal === 'gamepix') {
      if (this.gpxGameStarted) return;
      this.gameplayActive = true;
      if (this.gpxLoaded) {
        this.gpxGameStarted = true;
        try {
          w?.GamePix?.lifecycle?.gameStart?.();
        } catch {
          // Safe fallback
        }
        this.bus.emit('portal:gameplayStart', { portal: this.portal });
      }
      return;
    }
    if (this.gameplayActive) return;
    this.gameplayActive = true;
    try {
      if (this.portal === 'poki') w?.PokiSDK?.gameplayStart?.();
      else if (this.portal === 'crazygames') w?.CrazyGames?.SDK?.game?.gameplayStart?.();
    } catch {
      // Safe fallback
    }
    this.bus.emit('portal:gameplayStart', { portal: this.portal });
  }

  gameplayStop(): void {
    if (!this.gameplayActive) return;
    this.gameplayActive = false;
    if (this.portal === 'gamepix') {
      this.bus.emit('portal:gameplayStop', { portal: this.portal });
      return;
    }
    const w = this.getWin();
    try {
      if (this.portal === 'poki') w?.PokiSDK?.gameplayStop?.();
      else if (this.portal === 'crazygames') w?.CrazyGames?.SDK?.game?.gameplayStop?.();
    } catch {
      // Safe fallback
    }
    this.bus.emit('portal:gameplayStop', { portal: this.portal });
  }

  setMuted(muted: boolean): void {
    if (this.muted === muted) return;
    this.muted = muted;
    this.bus.emit('portal:muteChanged', { muted });
  }

  happyMoment(type?: string): void {
    if (this.portal !== 'gamepix' || !this.gpxLoaded) return;
    const w = this.getWin();
    try {
      const clean = typeof type === 'string'
        ? type.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '')
        : '';
      if (clean) w?.GamePix?.happyMoment?.(clean);
      else w?.GamePix?.happyMoment?.();
    } catch {
      // Safe fallback
    }
  }

  sadMoment(type?: string): void {
    if (this.portal !== 'gamepix' || !this.gpxLoaded) return;
    const w = this.getWin();
    try {
      const clean = typeof type === 'string'
        ? type.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '')
        : '';
      if (clean) w?.GamePix?.sadMoment?.(clean);
      else w?.GamePix?.sadMoment?.();
    } catch {
      // Safe fallback
    }
  }

  getLang(): string {
    const w = this.getWin();
    if (this.portal === 'gamepix') {
      try {
        const l = w?.GamePix?.lang?.();
        if (typeof l === 'string' && l.trim()) return l.trim();
      } catch {
        // Fallback below
      }
    }
    return typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'es';
  }

  async showMidrollAd(): Promise<boolean> {
    if (this.gpxAdInFlight) return false;
    const w = this.getWin();
    if (this.portal === 'gamepix') {
      if (!this.gpxLoaded) await this.loadingFinished();
      this.gpxAdInFlight = true;
      let shown = true;
      try {
        if (w?.GamePix?.ads?.interstitial) {
          const res = await w.GamePix.ads.interstitial();
          shown = res ? res.success !== false : true;
        }
      } catch {
        shown = false;
      } finally {
        this.gpxAdInFlight = false;
        if (this.paused) {
          this.paused = false;
          this.setMuted(false);
        }
      }
      this.bus.emit('portal:midrollClosed', { shown });
      return shown;
    }
    const wasActive = this.gameplayActive;
    this.gameplayStop();
    this.setMuted(true);
    let shown = true;
    try {
      if (this.portal === 'poki' && w?.PokiSDK?.commercialBreak) {
        await w.PokiSDK.commercialBreak();
      } else if (this.portal === 'crazygames' && w?.CrazyGames?.SDK?.ad?.requestAd) {
        await new Promise<void>((resolve) => {
          w.CrazyGames!.SDK!.ad!.requestAd!('midgame', {
            adFinished: () => resolve(),
            adError: () => resolve(),
            adDismissed: () => resolve(),
          });
        });
      } else if (this.portal === 'playgama' && w?.bridge?.advertisement?.showInterstitial) {
        await w.bridge.advertisement.showInterstitial();
      }
    } catch {
      shown = false;
    }
    this.setMuted(false);
    if (wasActive) this.gameplayStart();
    this.bus.emit('portal:midrollClosed', { shown });
    return shown;
  }

  async showRewardedAd(onReward?: () => void): Promise<boolean> {
    if (this.gpxAdInFlight) return false;
    const w = this.getWin();
    if (this.portal === 'gamepix') {
      if (!this.gpxLoaded) await this.loadingFinished();
      this.gpxAdInFlight = true;
      let granted = false;
      try {
        if (w?.GamePix?.ads?.reward) {
          const res = await w.GamePix.ads.reward();
          granted = Boolean(res && res.success === true);
        }
      } catch {
        granted = false;
      } finally {
        this.gpxAdInFlight = false;
        if (this.paused) {
          this.paused = false;
          this.setMuted(false);
        }
      }
      if (granted && onReward) onReward();
      this.bus.emit('portal:rewardedResult', { granted });
      return granted;
    }
    const wasActive = this.gameplayActive;
    this.gameplayStop();
    this.setMuted(true);
    let granted = false;
    try {
      if (this.portal === 'poki' && w?.PokiSDK?.rewardedBreak) {
        granted = Boolean(await w.PokiSDK.rewardedBreak());
      } else if (this.portal === 'crazygames' && w?.CrazyGames?.SDK?.ad?.requestAd) {
        await new Promise<void>((resolve) => {
          w.CrazyGames!.SDK!.ad!.requestAd!('rewarded', {
            adFinished: () => {
              granted = true;
              resolve();
            },
            adError: () => resolve(),
            adDismissed: () => resolve(),
          });
        });
      } else if (this.portal === 'playgama' && w?.bridge?.advertisement?.showRewarded) {
        granted = Boolean(await w.bridge.advertisement.showRewarded());
      } else {
        granted = true;
      }
    } catch {
      granted = false;
    }
    this.setMuted(false);
    if (granted && onReward) onReward();
    if (wasActive) this.gameplayStart();
    this.bus.emit('portal:rewardedResult', { granted });
    return granted;
  }

  async saveHybrid(key: string, value: string): Promise<void> {
    const w = this.getWin();
    try {
      w?.localStorage?.setItem(`nx_portal_${key}`, value);
    } catch {
      // Ignore quota errors
    }
    try {
      if (this.portal === 'crazygames' && w?.CrazyGames?.SDK?.data?.setItem) {
        await w.CrazyGames.SDK.data.setItem(key, value);
      } else if (this.portal === 'playgama' && w?.bridge?.storage?.set) {
        await w.bridge.storage.set([key], [value]);
      }
    } catch {
      // Hybrid fallback stays intact in localStorage
    }
  }

  async loadHybrid(key: string): Promise<string | null> {
    const w = this.getWin();
    try {
      if (this.portal === 'crazygames' && w?.CrazyGames?.SDK?.data?.getItem) {
        const remote = await w.CrazyGames.SDK.data.getItem(key);
        if (remote != null) return remote;
      } else if (this.portal === 'playgama' && w?.bridge?.storage?.get) {
        const res = await w.bridge.storage.get([key]);
        if (Array.isArray(res) && res[0] != null) return res[0];
      }
    } catch {
      // Fallback to local
    }
    try {
      return w?.localStorage?.getItem(`nx_portal_${key}`) ?? null;
    } catch {
      return null;
    }
  }
}
