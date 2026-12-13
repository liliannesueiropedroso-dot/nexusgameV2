import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import JSZip from 'jszip';
import type { NexusProject } from '../../project/models/project';
import { PORTAL_TARGETS } from '../../export/html5/portalSdks';
import {
  generateIndexHtml,
  generatePortalSdkJs,
} from '../../export/html5/runtimeTemplate';
import { compileProjectToHtml5Zip } from '../../export/html5/html5Compiler';
import { buildHtml5RulesRuntimeScript } from '../../export/html5/rulesExportRuntime';
import { PortalBridge } from '../wiring/portalBridge';
import { EventBus } from '../wiring/eventBus';

function makeProject(mode: '2d' | '3d'): NexusProject {
  return {
    id: `proj_gpx_${mode}`,
    formatVersion: '1.0.0',
    mode,
    name: 'GamePix Test',
    createdAt: 1000,
    updatedAt: 2000,
    settings: {
      width: 1280,
      height: 720,
      orientation: 'horizontal',
      backgroundColor: '#0f172a',
    },
    activeSceneId: 'scene_1',
    scenes: [
      {
        id: 'scene_1',
        name: 'Nivel_1',
        backgroundColor: '#0f172a',
        gridVisible: true,
        gridSize: 32,
        snapToGrid: false,
        objects: [],
      },
    ],
    assets: [],
  };
}

test('PORTAL_TARGETS registers GamePix SDK v3 metadata cleanly', () => {
  const spec = PORTAL_TARGETS.find((p) => p.id === 'gamepix');
  assert.ok(spec, 'Expected gamepix portal spec');
  assert.equal(spec.sdkScriptUrl, 'https://integration.gamepix.com/sdk/v3/gamepix.sdk.js');
  assert.ok(spec.name.includes('GamePix'));
  assert.ok(spec.injectedFiles.includes('js/portal-sdk.js'));
});

test('generateIndexHtml puts GamePixConfig manual before gamepix.sdk.js in <head> and before engine scripts', () => {
  for (const mode of ['2d', '3d'] as const) {
    const html = generateIndexHtml(
      'Demo GamePix',
      {
        portal: 'gamepix',
        scaleMode: 'letterbox',
        touchControls: true,
        showFullscreenButton: false,
      },
      mode
    );

    const headClose = html.indexOf('</head>');
    const cfgIdx = html.indexOf("window.GamePixConfig = { lifecycle: 'manual' };");
    const sdkIdx = html.indexOf('https://integration.gamepix.com/sdk/v3/gamepix.sdk.js');
    const cssIdx = html.indexOf('css/style.css');
    const dataIdx = html.indexOf('js/game-data.js');
    const portalIdx = html.indexOf('js/portal-sdk.js');

    assert.ok(cfgIdx > 0, 'GamePixConfig should be present');
    assert.ok(sdkIdx > cfgIdx, 'gamepix.sdk.js must load after GamePixConfig');
    assert.ok(cssIdx > sdkIdx && headClose > sdkIdx, 'GamePix scripts must be in <head> before CSS');
    assert.ok(dataIdx > headClose && portalIdx > headClose, 'Runtime scripts must follow <head>');
  }
});

test('compileProjectToHtml5Zip emits valid GamePix 2D and 3D packages without forbidden localStorage iteration', async () => {
  for (const mode of ['2d', '3d'] as const) {
    const res = await compileProjectToHtml5Zip(
      makeProject(mode),
      new Map(),
      {
        portal: 'gamepix',
        scaleMode: 'letterbox',
        touchControls: true,
        showFullscreenButton: false,
        offlineAssets: true,
      },
      mode === '2d' ? '/* pixi */' : undefined,
      mode === '3d' ? '/* three */' : undefined
    );

    assert.equal(res.filename, 'gamepix_test_gamepix_html5.zip');
    const zip = await JSZip.loadAsync(await res.blob.arrayBuffer());
    const indexHtml = await zip.file('index.html')!.async('string');
    const portalJs = await zip.file('js/portal-sdk.js')!.async('string');
    const readme = await zip.file('README_DEPLOY.txt')!.async('string');
    const runtimeJs = await zip
      .file(mode === '2d' ? 'js/nexus-runtime.js' : 'js/nexus-3d-runtime.js')!
      .async('string');

    assert.ok(indexHtml.includes("window.GamePixConfig = { lifecycle: 'manual' };"));
    assert.ok(indexHtml.includes('https://integration.gamepix.com/sdk/v3/gamepix.sdk.js'));
    assert.ok(readme.includes('GamePix'));

    assert.doesNotThrow(() => new Function(portalJs));
    assert.doesNotThrow(() => new Function(runtimeJs));

    assert.ok(!portalJs.includes('Object.keys(localStorage'));
    assert.ok(!portalJs.includes('Object.keys(window.localStorage'));
    assert.ok(!portalJs.includes('localStorage.key('));
    assert.ok(!runtimeJs.includes('Object.keys(localStorage'));
    assert.ok(!runtimeJs.includes('localStorage.key('));

    assert.ok(runtimeJs.includes('portalPaused'));
    assert.ok(runtimeJs.includes('portalMuted'));
    assert.ok(runtimeJs.includes('window.NexusPortal.getLang'));
    assert.ok(runtimeJs.includes('loadingProgress'));
  }
});

test('portal-sdk.js executes GamePix v3 manual lifecycle, monotonic loading, strict ads, moments, and idempotent pause/resume', async () => {
  const portalJs = generatePortalSdkJs({
    portal: 'gamepix',
    scaleMode: 'letterbox',
    touchControls: false,
    showFullscreenButton: false,
  });

  const calls: Array<{ fn: string; arg?: unknown }> = [];
  const listeners = new Map<string, Array<(payload?: unknown) => void>>();
  const dispatched: Array<{ name: string; detail?: unknown }> = [];
  let resolveLoaded!: () => void;
  const loadedPromise = new Promise<void>((resolve) => {
    resolveLoaded = resolve;
  });
  let nextRewardResult = { success: true, reason: 'ok' };

  class FakeCustomEvent {
    type: string;
    detail: unknown;
    constructor(type: string, init?: { detail?: unknown }) {
      this.type = type;
      this.detail = init?.detail;
    }
  }

  const localData = new Map<string, string>();
  const fakeWindow: Record<string, unknown> = {
    location: { protocol: 'https:' },
    localStorage: {
      getItem(k: string) { return localData.get(k) ?? null; },
      setItem(k: string, v: string) { localData.set(k, String(v)); },
      removeItem(k: string) { localData.delete(k); },
    },
    addEventListener: () => {},
    dispatchEvent: (ev: { type: string; detail?: unknown }) => {
      dispatched.push({ name: ev.type, detail: ev.detail });
      return true;
    },
    GamePix: {
      events: {
        on(ev: string, cb: (p?: unknown) => void) {
          calls.push({ fn: 'events.on', arg: ev });
          const list = listeners.get(ev) || [];
          list.push(cb);
          listeners.set(ev, list);
        },
      },
      lifecycle: {
        loading(pct: number) { calls.push({ fn: 'lifecycle.loading', arg: pct }); },
        loaded() {
          calls.push({ fn: 'lifecycle.loaded' });
          return loadedPromise;
        },
        gameStart() { calls.push({ fn: 'lifecycle.gameStart' }); },
      },
      ads: {
        async interstitial() {
          calls.push({ fn: 'ads.interstitial' });
          (listeners.get('pause') || []).forEach((cb) => cb());
          (listeners.get('resume') || []).forEach((cb) => cb());
          return { success: true };
        },
        async reward() {
          calls.push({ fn: 'ads.reward' });
          (listeners.get('pause') || []).forEach((cb) => cb());
          (listeners.get('resume') || []).forEach((cb) => cb());
          return nextRewardResult;
        },
      },
      happyMoment(t?: string) { calls.push({ fn: 'happyMoment', arg: t }); },
      sadMoment(t?: string) { calls.push({ fn: 'sadMoment', arg: t }); },
      lang() { return 'en-US'; },
      user: {
        async getUser() { return { loggedIn: true, user: { id: 'u1', name: 'Player' } }; },
      },
      multiplayer: {
        isInstantMultiplayer() { return true; },
      },
    },
  };
  fakeWindow.window = fakeWindow;

  const ctx = vm.createContext({
    window: fakeWindow,
    navigator: { language: 'es-ES' },
    CustomEvent: FakeCustomEvent,
    setTimeout,
    clearTimeout,
    Promise,
    console,
  });

  vm.runInContext(portalJs, ctx);
  const nexus = fakeWindow.NexusPortal as Record<string, unknown>;
  assert.equal(nexus.target, 'gamepix');
  assert.equal(nexus.name, 'gamepix');

  // Listeners registered right away
  assert.deepEqual(
    calls.filter((c) => c.fn === 'events.on').map((c) => c.arg),
    ['pause', 'resume', 'authChanged']
  );

  // Idempotent pause/resume
  (listeners.get('pause') || []).forEach((cb) => cb());
  (listeners.get('pause') || []).forEach((cb) => cb());
  (listeners.get('resume') || []).forEach((cb) => cb());
  (listeners.get('resume') || []).forEach((cb) => cb());
  assert.deepEqual(
    dispatched.filter((d) => d.name === 'nx-portal-pause' || d.name === 'nx-portal-resume').map((d) => d.name),
    ['nx-portal-pause', 'nx-portal-resume']
  );

  // authChanged forwards event
  (listeners.get('authChanged') || []).forEach((cb) => cb({ loggedIn: true }));
  assert.ok(dispatched.some((d) => d.name === 'nx-portal-auth'));

  // Init & monotonic loading progress
  await (nexus.init as () => Promise<void>)();
  (nexus.loadingProgress as (p: number) => void)(20);
  (nexus.loadingProgress as (p: number) => void)(10);
  (nexus.loadingProgress as (p: number) => void)(65.4);
  (nexus.loadingProgress as (p: number) => void)(65);
  (nexus.loadingProgress as (p: number) => void)(120);

  const loadingVals = calls.filter((c) => c.fn === 'lifecycle.loading').map((c) => c.arg);
  assert.deepEqual(loadingVals, [0, 20, 65, 100]);

  // Moments & gameStart before loaded() completes must be gated
  (nexus.happyMoment as (t?: string) => void)('early');
  assert.equal(calls.some((c) => c.fn === 'happyMoment'), false);

  // Start loadingFinished and trigger gameplayStart while loaded() is pending
  const finPromise = (nexus.loadingFinished as () => Promise<void>)();
  (nexus.gameplayStart as () => void)();
  assert.equal(calls.some((c) => c.fn === 'lifecycle.gameStart'), false, 'gameStart must wait for loaded()');

  resolveLoaded();
  await finPromise;

  assert.equal(calls.filter((c) => c.fn === 'lifecycle.loaded').length, 1);
  assert.equal(calls.filter((c) => c.fn === 'lifecycle.gameStart').length, 1);

  // Additional gameplayStart() after pause/ad must not fire lifecycle.gameStart again
  (nexus.gameplayStop as () => void)();
  (nexus.gameplayStart as () => void)();
  assert.equal(calls.filter((c) => c.fn === 'lifecycle.gameStart').length, 1);

  // No loading() calls after loaded()
  (nexus.loadingProgress as (p: number) => void)(99);
  assert.deepEqual(calls.filter((c) => c.fn === 'lifecycle.loading').map((c) => c.arg), [0, 20, 65, 100]);

  // Moments after loaded() sanitize type to snake_case
  (nexus.happyMoment as (t?: string) => void)('Big Victory!!');
  (nexus.sadMoment as (t?: string) => void)('Boss Fail');
  assert.ok(calls.some((c) => c.fn === 'happyMoment' && c.arg === 'big_victory'));
  assert.ok(calls.some((c) => c.fn === 'sadMoment' && c.arg === 'boss_fail'));

  // Rewarded ad strictly checks res.success === true
  nextRewardResult = { success: true, reason: 'ok' };
  const granted = await (nexus.showRewarded as () => Promise<boolean>)();
  assert.equal(granted, true);
  assert.ok(dispatched.some((d) => d.name === 'nx-portal-event' && (d.detail as { type: string }).type === 'rewarded'));

  dispatched.length = 0;
  nextRewardResult = { success: false, reason: 'closed' };
  const denied = await (nexus.showRewarded as () => Promise<boolean>)();
  assert.equal(denied, false);
  assert.equal(dispatched.some((d) => (d.detail as { type?: string })?.type === 'rewarded'), false);
  assert.ok(dispatched.some((d) => (d.detail as { type?: string })?.type === 'adFailed'));

  // Language + user + multiplayer passthrough
  assert.equal((nexus.getLang as () => string)(), 'en-US');
  const userRes = await (nexus.user as { getUser: () => Promise<{ loggedIn: boolean }> }).getUser();
  assert.equal(userRes.loggedIn, true);
  assert.equal((nexus.multiplayer as { isInstantMultiplayer: () => boolean }).isInstantMultiplayer(), true);
});

test('PortalBridge enforces GamePix v3 lifecycle gating, strict reward checking, and idempotent pause/mute', async () => {
  const prevWin = (globalThis as { window?: unknown }).window;
  const events: Array<{ name: string; arg?: unknown }> = [];
  const handlers: Record<string, Array<() => void>> = {};
  let rewardSuccess = false;

  (globalThis as { window?: unknown }).window = {
    GamePix: {
      events: {
        on(ev: string, cb: () => void) {
          handlers[ev] = handlers[ev] || [];
          handlers[ev].push(cb);
        },
      },
      lifecycle: {
        loading(p: number) { events.push({ name: 'loading', arg: p }); },
        async loaded() { events.push({ name: 'loaded' }); },
        gameStart() { events.push({ name: 'gameStart' }); },
      },
      ads: {
        async reward() {
          events.push({ name: 'reward' });
          return { success: rewardSuccess };
        },
        async interstitial() {
          events.push({ name: 'interstitial' });
          return { success: true };
        },
      },
      happyMoment(t?: string) { events.push({ name: 'happyMoment', arg: t }); },
      sadMoment(t?: string) { events.push({ name: 'sadMoment', arg: t }); },
      lang() { return 'pt'; },
    },
  };

  try {
    const bus = new EventBus();
    const emitted: string[] = [];
    bus.on('portal:paused', () => emitted.push('paused'));
    bus.on('portal:resumed', () => emitted.push('resumed'));
    bus.on('portal:muteChanged', (p) => emitted.push(`mute:${Boolean((p as { muted: boolean }).muted)}`));

    const bridge = new PortalBridge('auto', bus);
    assert.equal(bridge.portal, 'gamepix');
    assert.equal(bridge.getLang(), 'pt');

    await bridge.init();
    bridge.loadingProgress(30);
    bridge.loadingProgress(10);
    await bridge.loadingFinished();
    bridge.gameplayStart();
    bridge.gameplayStart();
    assert.equal(events.filter((e) => e.name === 'gameStart').length, 1);
    assert.deepEqual(events.filter((e) => e.name === 'loading').map((e) => e.arg), [0, 30, 100]);

    handlers.pause?.forEach((cb) => cb());
    handlers.pause?.forEach((cb) => cb());
    handlers.resume?.forEach((cb) => cb());
    handlers.resume?.forEach((cb) => cb());
    assert.deepEqual(emitted, ['mute:true', 'paused', 'mute:false', 'resumed']);

    let rewardCallbackCount = 0;
    rewardSuccess = false;
    const g1 = await bridge.showRewardedAd(() => { rewardCallbackCount++; });
    assert.equal(g1, false);
    assert.equal(rewardCallbackCount, 0);

    rewardSuccess = true;
    const g2 = await bridge.showRewardedAd(() => { rewardCallbackCount++; });
    assert.equal(g2, true);
    assert.equal(rewardCallbackCount, 1);

    bridge.happyMoment('Level Up!');
    bridge.sadMoment('Out Of Time');
    assert.ok(events.some((e) => e.name === 'happyMoment' && e.arg === 'level_up'));
    assert.ok(events.some((e) => e.name === 'sadMoment' && e.arg === 'out_of_time'));
  } finally {
    if (prevWin === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWin;
  }
});

test('rulesExportRuntime includes portal.happyMoment, portal.sadMoment, and NexusPortal ad dispatch', () => {
  const rulesRuntimeJs = buildHtml5RulesRuntimeScript();
  assert.doesNotThrow(() => new Function(rulesRuntimeJs));
  assert.ok(rulesRuntimeJs.includes("at === 'portal.happyMoment'"));
  assert.ok(rulesRuntimeJs.includes("at === 'portal.sadMoment'"));
  assert.ok(rulesRuntimeJs.includes('window.NexusPortal.happyMoment'));
  assert.ok(rulesRuntimeJs.includes('window.NexusPortal.sadMoment'));
});
