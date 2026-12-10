import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import type { NexusProject } from '../../project/models/project';
import { compileProjectToHtml5Zip } from './html5Compiler';

function makeTestProject(mode: '2d' | '3d' = '2d'): { project: NexusProject; blobs: Map<string, Blob> } {
  const project: NexusProject = {
    id: 'proj_html5',
    formatVersion: '1.0.0',
    mode,
    name: 'Galaxia Demo',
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
    assets: [
      {
        id: 'asset_1',
        name: 'ship',
        filename: 'ship.svg',
        mimeType: 'image/svg+xml',
        format: 'svg',
        size: 32,
        width: 64,
        height: 64,
        thumbnailDataUrl: 'data:image/png;base64,AAAA',
        createdAt: 1000,
      },
      {
        id: 'asset_audio',
        name: 'coin_sfx',
        filename: 'coin.wav',
        mimeType: 'audio/wav',
        kind: 'audio',
        format: 'wav',
        size: 16,
        width: 0,
        height: 0,
        thumbnailDataUrl: '',
        createdAt: 1000,
      },
    ],
  };

  const blobs = new Map<string, Blob>([
    ['asset_1', new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"></svg>'], { type: 'image/svg+xml' })],
    ['asset_audio', new Blob(['RIFF\x00\x00\x00\x00WAVE'], { type: 'audio/wav' })],
  ]);

  return { project, blobs };
}

test('compileProjectToHtml5Zip injects real Playgama Bridge SDK and config JSON', async () => {
  const { project, blobs } = makeTestProject();
  const result = await compileProjectToHtml5Zip(
    project,
    blobs,
    {
      portal: 'playgama',
      scaleMode: 'letterbox',
      touchControls: true,
      showFullscreenButton: true,
    },
    '/* pixi mock */'
  );

  const zip = await JSZip.loadAsync(await result.blob.arrayBuffer());
  const indexHtml = await zip.file('index.html')!.async('string');
  const configJson = await zip.file('playgama-bridge-config.json')!.async('string');
  const portalSdkJs = await zip.file('js/portal-sdk.js')!.async('string');

  assert.ok(indexHtml.includes('https://bridge.playgama.com/playgama-bridge.js'));
  assert.ok(indexHtml.includes('js/game-data.js'));
  assert.ok(indexHtml.includes('js/nexus-offline-assets.js'));
  assert.ok(zip.file('js/pixi.min.js'));
  assert.ok(zip.file('js/nexus-runtime.js'));
  assert.ok(zip.file('data/game.json'));
  assert.ok(zip.file('js/game-data.js'));
  assert.ok(zip.file('js/nexus-offline-assets.js'));
  assert.ok(zip.file('assets/asset_1_ship.svg'));
  assert.equal(JSON.parse(configJson).sdk, 'playgama-bridge');
  assert.ok(portalSdkJs.includes('window.bridge.initialize()'));
});

test('compileProjectToHtml5Zip injects Poki, CrazyGames v3, Yandex, and GameDistribution SDKs', async () => {
  const { project, blobs } = makeTestProject();

  const pokiRes = await compileProjectToHtml5Zip(
    project,
    blobs,
    { portal: 'poki', scaleMode: 'letterbox', touchControls: false, showFullscreenButton: true },
    '/* pixi */'
  );
  const pokiZip = await JSZip.loadAsync(await pokiRes.blob.arrayBuffer());
  const pokiHtml = await pokiZip.file('index.html')!.async('string');
  assert.ok(pokiHtml.includes('https://game-cdn.poki.com/scripts/v2/poki-sdk.js'));
  assert.equal(pokiZip.file('playgama-bridge-config.json'), null);

  const cgRes = await compileProjectToHtml5Zip(
    project,
    blobs,
    { portal: 'crazygames', scaleMode: 'cover', touchControls: false, showFullscreenButton: false },
    '/* pixi */'
  );
  const cgZip = await JSZip.loadAsync(await cgRes.blob.arrayBuffer());
  const cgHtml = await cgZip.file('index.html')!.async('string');
  assert.ok(cgHtml.includes('https://sdk.crazygames.com/crazygames-sdk-v3.js'));

  const yandexRes = await compileProjectToHtml5Zip(
    project,
    blobs,
    { portal: 'yandex', scaleMode: 'letterbox', touchControls: true, showFullscreenButton: true },
    '/* pixi */'
  );
  const yandexZip = await JSZip.loadAsync(await yandexRes.blob.arrayBuffer());
  const yandexHtml = await yandexZip.file('index.html')!.async('string');
  const yandexPortalJs = await yandexZip.file('js/portal-sdk.js')!.async('string');
  assert.ok(yandexHtml.includes('https://yandex.ru/games/sdk/v2'));
  assert.ok(yandexPortalJs.includes('window.YaGames.init()'));
  assert.ok(yandexPortalJs.includes('IS_FILE_PROTOCOL'));

  const gdRes = await compileProjectToHtml5Zip(
    project,
    blobs,
    {
      portal: 'gamedistribution',
      gameDistributionId: 'gd-test-1234',
      scaleMode: 'letterbox',
      touchControls: false,
      showFullscreenButton: true,
    },
    '/* pixi */'
  );
  const gdZip = await JSZip.loadAsync(await gdRes.blob.arrayBuffer());
  const gdHtml = await gdZip.file('index.html')!.async('string');
  assert.ok(gdHtml.includes('gd-test-1234'));
  assert.ok(gdHtml.includes('https://html5.api.gamedistribution.com/main.min.js'));
});

test('compileProjectToHtml5Zip embeds hybrid offline assets for serverless file:// play and supports disabling it', async () => {
  const { project, blobs } = makeTestProject('2d');
  const hybridRes = await compileProjectToHtml5Zip(
    project,
    blobs,
    {
      portal: 'web',
      scaleMode: 'letterbox',
      touchControls: true,
      showFullscreenButton: true,
      offlineAssets: true,
    },
    '/* pixi */'
  );
  const hybridZip = await JSZip.loadAsync(await hybridRes.blob.arrayBuffer());
  const gameDataJs = await hybridZip.file('js/game-data.js')!.async('string');
  const offlineAssetsJs = await hybridZip.file('js/nexus-offline-assets.js')!.async('string');
  const runtimeJs = await hybridZip.file('js/nexus-runtime.js')!.async('string');

  assert.ok(gameDataJs.startsWith('window.__NEXUS_GAME_DATA__ = '));
  assert.ok(offlineAssetsJs.startsWith('window.__NEXUS_OFFLINE_ASSETS__ = '));
  assert.ok(offlineAssetsJs.includes('data:image/svg+xml;base64,'));
  assert.ok(offlineAssetsJs.includes('data:audio/wav;base64,'));
  assert.ok(runtimeJs.includes('loadGameData2D'));
  assert.ok(runtimeJs.includes('loadPixiImageFromUrl'));

  // 3D export also includes offline helpers + GLB/FBX/texture fallback
  const { project: proj3d, blobs: blobs3d } = makeTestProject('3d');
  const res3d = await compileProjectToHtml5Zip(
    proj3d,
    blobs3d,
    {
      portal: 'web',
      scaleMode: 'letterbox',
      touchControls: false,
      showFullscreenButton: true,
      offlineAssets: true,
    },
    undefined,
    '/* three */'
  );
  const zip3d = await JSZip.loadAsync(await res3d.blob.arrayBuffer());
  const runtime3dJs = await zip3d.file('js/nexus-3d-runtime.js')!.async('string');
  assert.ok(zip3d.file('js/game-data.js'));
  assert.ok(zip3d.file('js/nexus-offline-assets.js'));
  assert.ok(runtime3dJs.includes('loadGameData3D'));
  assert.ok(runtime3dJs.includes('loadTexture3D'));
  assert.ok(runtime3dJs.includes('gltfLoader.parse'));

  // Disabling offlineAssets omits nexus-offline-assets.js to save ~33% size while keeping game-data.js
  const portalOnlyRes = await compileProjectToHtml5Zip(
    project,
    blobs,
    {
      portal: 'crazygames',
      scaleMode: 'letterbox',
      touchControls: true,
      showFullscreenButton: true,
      offlineAssets: false,
    },
    '/* pixi */'
  );
  const portalOnlyZip = await JSZip.loadAsync(await portalOnlyRes.blob.arrayBuffer());
  const portalOnlyHtml = await portalOnlyZip.file('index.html')!.async('string');
  assert.equal(portalOnlyZip.file('js/nexus-offline-assets.js'), null);
  assert.ok(portalOnlyZip.file('js/game-data.js'));
  assert.ok(!portalOnlyHtml.includes('nexus-offline-assets.js'));
});

test('exported index.html omits pause and fullscreen HUD unless explicitly enabled', async () => {
  const { project, blobs } = makeTestProject('3d');
  const defaultRes = await compileProjectToHtml5Zip(
    project,
    blobs,
    {
      portal: 'web',
      scaleMode: 'letterbox',
      touchControls: false,
      showFullscreenButton: false,
      offlineAssets: true,
    },
    undefined,
    '/* three */'
  );
  const defaultZip = await JSZip.loadAsync(await defaultRes.blob.arrayBuffer());
  const defaultHtml = await defaultZip.file('index.html')!.async('string');

  assert.equal(defaultHtml.includes('id="nx-pause-btn"'), false);
  assert.equal(defaultHtml.includes('id="nx-fs-btn"'), false);
  assert.equal(defaultHtml.includes('id="nx-hud"'), false);
  assert.ok(defaultHtml.includes('id="nx-pause-overlay"'));

  const optedInRes = await compileProjectToHtml5Zip(
    project,
    blobs,
    {
      portal: 'web',
      scaleMode: 'letterbox',
      touchControls: false,
      showFullscreenButton: true,
      showPauseButton: true,
      offlineAssets: true,
    },
    undefined,
    '/* three */'
  );
  const optedInZip = await JSZip.loadAsync(await optedInRes.blob.arrayBuffer());
  const optedInHtml = await optedInZip.file('index.html')!.async('string');
  assert.ok(optedInHtml.includes('id="nx-pause-btn"'));
  assert.ok(optedInHtml.includes('id="nx-fs-btn"'));
  assert.ok(optedInHtml.includes('id="nx-hud"'));
});

test('3D exported runtime parses cleanly and preserves skeleton FSM and sky dome parity', async () => {
  const { project, blobs } = makeTestProject('3d');
  const res3d = await compileProjectToHtml5Zip(
    project,
    blobs,
    {
      portal: 'web',
      scaleMode: 'letterbox',
      touchControls: false,
      showFullscreenButton: false,
      offlineAssets: true,
    },
    undefined,
    '/* three */'
  );
  const zip3d = await JSZip.loadAsync(await res3d.blob.arrayBuffer());
  const runtime3dJs = await zip3d.file('js/nexus-3d-runtime.js')!.async('string');

  // Must parse as valid JavaScript with zero syntax/escaping errors
  assert.doesNotThrow(() => new Function(runtime3dJs));

  // Skeleton + Animation FSM parity checks
  assert.ok(runtime3dJs.includes('function detectModelFormat3D'));
  assert.ok(runtime3dJs.includes('function retargetClipForRoot3D'));
  assert.ok(runtime3dJs.includes('function resolveActionForEntry3D'));
  assert.ok(runtime3dJs.includes('fsmJustPressed'));
  assert.ok(runtime3dJs.includes('justPressedKeys: fsmJustPressed'));
  assert.ok(runtime3dJs.includes('var oldAct = mm.activeAction || null;'));

  // Sky dome camera tracking & visibility guard checks
  assert.ok(runtime3dJs.includes('vLocalDir'));
  assert.ok(runtime3dJs.includes('skyRef.mesh.position.copy(camera.position)'));
  assert.ok(runtime3dJs.includes('Boolean(lt.dayNightEnabled && !lt.skyDomeAssetId)'));

  // Sequencer + Custom PNG multi-layer particles in 3D export
  assert.ok(runtime3dJs.includes('function evalKeyframeCurve3D'));
  assert.ok(runtime3dJs.includes('camera_carousel'));
  assert.ok(runtime3dJs.includes('camera_rail'));
  assert.ok(runtime3dJs.includes('OFFLINE_ASSETS[texAssetId]'));
});

test('2D exported runtime parses cleanly and includes Sequencer and PNG particle sprites', async () => {
  const { project, blobs } = makeTestProject('2d');
  const res2d = await compileProjectToHtml5Zip(
    project,
    blobs,
    {
      portal: 'web',
      scaleMode: 'letterbox',
      touchControls: false,
      showFullscreenButton: false,
      offlineAssets: true,
    },
    '/* pixi */'
  );
  const zip2d = await JSZip.loadAsync(await res2d.blob.arrayBuffer());
  const runtime2dJs = await zip2d.file('js/nexus-runtime.js')!.async('string');

  assert.doesNotThrow(() => new Function(runtime2dJs));
  assert.ok(runtime2dJs.includes('function evalKeyframeCurve2D'));
  assert.ok(runtime2dJs.includes('camera_carousel'));
  assert.ok(runtime2dJs.includes('camera_rail'));
  assert.ok(runtime2dJs.includes('particleSpriteContainer'));
});

test('3D HTML5 export preserves unpacked GLB nodes, UV transforms, and conditional bone sockets', async () => {
  const { project, blobs } = makeTestProject('3d');
  project.variables = [
    {
      id: 'var_sword',
      name: 'arma_equipada',
      scope: 'global',
      type: 'boolean',
      initialValue: true,
    },
  ];
  project.scenes[0].objects.push(
    {
      id: 'hero_node',
      name: 'Hero',
      type: 'mesh_3d',
      parentId: null,
      visible: true,
      locked: false,
      transform: { x: 0, y: 0, width: 64, height: 64, rotation: 0, scaleX: 1, scaleY: 1, anchorX: 0.5, anchorY: 0.5 },
      opacity: 1,
      tags: ['Player'],
      layer: 'Default',
      components: [],
      transform3d: { x: 0, y: 1, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 },
      mesh3d: {
        shape: 'glb',
        glbAssetId: 'asset_glb',
        glbNodePath: '0/1',
        glbNodeName: 'BodyMesh',
        color: '#ffffff',
        metalness: 0.2,
        roughness: 0.6,
        castShadow: true,
        receiveShadow: true,
        uvTransform: {
          repeatX: 2.5,
          repeatY: 2.5,
          offsetX: 0.1,
          offsetY: 0,
          rotationDeg: 45,
          wrapMode: 'repeat',
          projection: 'box_triplanar',
        },
      },
    },
    {
      id: 'sword_node',
      name: 'Espada',
      type: 'mesh_3d',
      parentId: 'hero_node',
      visible: true,
      locked: false,
      transform: { x: 0, y: 0, width: 64, height: 64, rotation: 0, scaleX: 1, scaleY: 1, anchorX: 0.5, anchorY: 0.5 },
      opacity: 1,
      tags: [],
      layer: 'Default',
      components: [],
      transform3d: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 },
      boneSocket: {
        parentObjectId: 'hero_node',
        boneName: 'RightHand',
        slotPreset: 'right_hand',
        offsetX: 0.05,
        offsetY: 0.1,
        offsetZ: 0.02,
        rotX: 90,
        rotY: 0,
        rotZ: 0,
        scaleX: 1.4,
        scaleY: 1.4,
        scaleZ: 1.4,
        visibilityCondition: {
          enabled: true,
          variableName: 'arma_equipada',
          operator: '==',
          value: 'true',
        },
      },
      mesh3d: {
        shape: 'box',
        color: '#e2e8f0',
        metalness: 0.85,
        roughness: 0.2,
        castShadow: true,
        receiveShadow: true,
      },
    }
  );

  const res = await compileProjectToHtml5Zip(
    project,
    blobs,
    {
      portal: 'web',
      scaleMode: 'letterbox',
      touchControls: false,
      showFullscreenButton: false,
      offlineAssets: true,
    },
    undefined,
    '/* three */'
  );
  const zip = await JSZip.loadAsync(await res.blob.arrayBuffer());
  const runtime3dJs = await zip.file('js/nexus-3d-runtime.js')!.async('string');
  const gameJson = JSON.parse(await zip.file('data/game.json')!.async('string'));

  assert.doesNotThrow(() => new Function(runtime3dJs));
  assert.ok(runtime3dJs.includes('function generateUvProjection3D'));
  assert.ok(runtime3dJs.includes('function resolveGlbNodeByPath3D'));
  assert.ok(runtime3dJs.includes('function evaluateBoneSocketVisibility3D'));
  assert.ok(runtime3dJs.includes('function resolveBoneSocketScale3D'));
  assert.ok(runtime3dJs.includes('clearRawGlbCache3D'));

  const exportedHero = gameJson.scenes[0].objects.find((o: { id: string }) => o.id === 'hero_node');
  const exportedSword = gameJson.scenes[0].objects.find((o: { id: string }) => o.id === 'sword_node');
  assert.equal(exportedHero.mesh3d.glbNodePath, '0/1');
  assert.equal(exportedHero.mesh3d.uvTransform.projection, 'box_triplanar');
  assert.equal(exportedHero.mesh3d.uvTransform.rotationDeg, 45);
  assert.equal(exportedSword.boneSocket.scaleX, 1.4);
  assert.equal(exportedSword.boneSocket.visibilityCondition.variableName, 'arma_equipada');
});

test('compileProjectToHtml5Zip injects Playboost NexusPortal SDK and normalizes endpoints cleanly', async () => {
  const { project, blobs } = makeTestProject('3d');
  const { normalizePlayboostGameId, isValidPlayboostEndpointUrl } = await import('./playboostPublisher');

  assert.equal(normalizePlayboostGameId('  Mi Juego 3D! ', project.name), 'mi-juego-3d');
  assert.equal(isValidPlayboostEndpointUrl('https://playboost.example.com/api/publish'), true);
  assert.equal(isValidPlayboostEndpointUrl('/api/playboost/upload'), true);
  assert.equal(isValidPlayboostEndpointUrl('javascript:alert(1)'), false);
  assert.equal(isValidPlayboostEndpointUrl('//evil.example.com'), false);

  const pbRes = await compileProjectToHtml5Zip(
    project,
    blobs,
    {
      portal: 'playboost',
      playboostGameId: 'aventura-galaxia',
      scaleMode: 'letterbox',
      touchControls: true,
      showFullscreenButton: false,
      offlineAssets: true,
    },
    undefined,
    '/* three */'
  );

  const pbZip = await JSZip.loadAsync(await pbRes.blob.arrayBuffer());
  const indexHtml = await pbZip.file('index.html')!.async('string');
  const portalJs = await pbZip.file('js/portal-sdk.js')!.async('string');
  const gameJson = JSON.parse(await pbZip.file('data/game.json')!.async('string'));

  assert.ok(indexHtml.includes('window.__NEXUS_PORTAL__'));
  assert.ok(indexHtml.includes('"portal": "playboost"') || indexHtml.includes('portal: "playboost"'));
  assert.ok(indexHtml.includes('aventura-galaxia'));
  assert.ok(portalJs.includes('nexus-portal-sdk'));
  assert.ok(portalJs.includes('portal:gameplayStart'));
  assert.ok(portalJs.includes('portal:track'));
  assert.equal(gameJson.portal, 'playboost');
  assert.equal(gameJson.playboostGameId, 'aventura-galaxia');
});




