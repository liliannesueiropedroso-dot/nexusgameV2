import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCameraViewportRect2D,
  resolveWorldBounds2D,
  resolveZoom2D,
  stepSmartCamera2D,
} from '../camera/smartCamera2d';
import { shouldAutoShowTouchControls } from '../input/touchAutoDetect';
import { createGameObject } from '../objects/factory';
import {
  createSceneForProject,
  NEXUS_FORMAT_VERSION,
  type NexusProject,
} from '../../project/models/project';
import {
  createPluginFromCommandCode,
  evaluatePluginModule,
  exportPluginToZipBlob,
  importPluginFromZipBlob,
  runEditorPluginAction,
} from '../../plugins/pluginSystem';
import { NexusMcpBridge } from '../../server/mcpBridge';
import { executeMcpToolOnEditor } from '../../mcp/editorMcpExecutor';
import { generateIndexHtml, generateNexusRuntimeJs } from '../../export/html5/runtimeTemplate';
import { generateNexus3DRuntimeJs } from '../../export/html5/threeRuntimeTemplate';

function makeTestProject(id: string, name: string, mode: '2d' | '3d' = '2d'): NexusProject {
  const scene = createSceneForProject({
    id: `scene_${id}`,
    name: 'Escena Principal',
    kind: 'level',
    backgroundColor: '#131b2e',
    mode,
  });
  return {
    id,
    formatVersion: NEXUS_FORMAT_VERSION,
    name,
    mode,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    activeSceneId: scene.id,
    initialSceneId: scene.id,
    settings: {
      width: 1280,
      height: 720,
      orientation: 'horizontal',
      backgroundColor: '#131b2e',
    },
    scenes: [scene],
    assets: [],
    variables: [],
    scripts: [],
    plugins: [],
  };
}

import { type BodyPhysicsState } from '../runtime/stepGameSimulation';

const TEST_COMPILE_OPTS = {
  portal: 'web' as const,
  scaleMode: 'letterbox' as const,
  touchControls: true,
  showFullscreenButton: true,
  offlineAssets: true,
};

test('3D HTML5 runtime template preserves bind pose skeletons without calculateInverses and auto-detects mobile touch', () => {
  const js3d = generateNexus3DRuntimeJs(TEST_COMPILE_OPTS);
  assert.equal(js3d.includes('calculateInverses'), false, 'must not call calculateInverses() on imported skeletons');
  assert.equal(js3d.includes('wrapper.updateMatrixWorld(true)'), true);
  assert.equal(js3d.includes('ch.frustumCulled = ch.isSkinnedMesh ? false'), true);
  assert.equal(js3d.includes('rootmotion'), true);
  assert.equal(js3d.includes('animFinished'), true);
  assert.equal(js3d.includes('shouldAutoShowTouch3D'), true);
});

test('2D HTML5 export starts touch overlay hidden on desktop and includes smart 2D camera & bounds helpers', () => {
  const project = makeTestProject('p_export_2d', 'Juego 2D Smart', '2d');
  const html = generateIndexHtml(project.name, TEST_COMPILE_OPTS, '2d');
  const js2d = generateNexusRuntimeJs(TEST_COMPILE_OPTS);

  assert.equal(html.includes('id="nx-touch-controls" class="hidden"'), true);
  assert.equal(js2d.includes('shouldAutoShowTouch2D'), true);
  assert.equal(js2d.includes('resolveWorldBounds2DExport'), true);
  assert.equal(js2d.includes('resolveZoom2DExport'), true);
  assert.equal(js2d.includes('follow_side'), true);
  assert.equal(js2d.includes('follow_isometric'), true);
  assert.equal(js2d.includes('room_snap'), true);
});

test('shouldAutoShowTouchControls hides virtual controls on desktop browsers and enables on mobile/tablet', () => {
  assert.equal(
    shouldAutoShowTouchControls(true, {
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/128.0.0.0 Safari/537.36',
      maxTouchPoints: 0,
      coarsePointer: false,
      hoverNone: false,
      innerWidth: 1440,
    }),
    false
  );

  assert.equal(
    shouldAutoShowTouchControls(true, {
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari/537.36',
      maxTouchPoints: 5,
      coarsePointer: true,
      hoverNone: true,
      innerWidth: 390,
    }),
    true
  );

  assert.equal(
    shouldAutoShowTouchControls(true, {
      userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
      maxTouchPoints: 5,
      coarsePointer: true,
      hoverNone: true,
      innerWidth: 820,
    }),
    true
  );

  assert.equal(
    shouldAutoShowTouchControls(false, {
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile',
      maxTouchPoints: 5,
      coarsePointer: true,
      hoverNone: true,
      innerWidth: 390,
    }),
    false
  );
});

test('smartCamera2d supports negative left/up bounds, viewport rects, zoom2d, side look-ahead, isometric and room_snap', () => {
  const stage = { width: 1280, height: 720 };
  const bounds = resolveWorldBounds2D(
    {
      worldMinX: -1280,
      worldMinY: -720,
      worldWidth: 3840,
      worldHeight: 2160,
    },
    stage
  );
  assert.equal(bounds.minX, -1280);
  assert.equal(bounds.minY, -720);
  assert.equal(bounds.maxX, 2560);
  assert.equal(bounds.maxY, 1440);
  assert.equal(bounds.isExpanded, true);

  assert.equal(resolveZoom2D({ zoom2d: 2 }), 2);
  assert.equal(resolveZoom2D({ zoom2d: 10 }), 4);

  const player = createGameObject('sprite', [], { name: 'Hero', x: 1500, y: 100 });
  const rect = computeCameraViewportRect2D(
    {
      mode2d: 'follow_isometric',
      followObjectId: player.id,
      zoom2d: 2,
      worldMinX: -1280,
      worldMinY: -720,
      worldWidth: 3840,
      worldHeight: 2160,
      clampToBounds: true,
    },
    stage,
    [player]
  );
  assert.equal(rect.width, 640);
  assert.equal(rect.height, 360);
  assert.equal(rect.x, 1500 - 320);
  assert.equal(rect.y, 100 - 180);

  const bodies = new Map([
    [
      player.id,
      {
        vx: 220,
        vy: 0,
        grounded: true,
        coyoteTimer: 0,
        jumpBufferTimer: 0,
        jumpsUsed: 0,
        health: 100,
        maxHealth: 100,
        invulnTimer: 0,
        patrolDir: 1,
        patrolTimer: 0,
        shootTimer: 0,
        spawnX: 0,
        spawnY: 0,
      },
    ],
  ]);

  const sideStep = stepSmartCamera2D({
    camCfg: {
      mode2d: 'follow_side',
      followObjectId: player.id,
      lookAheadX: 120,
      lerp: 1,
      worldMinX: -1280,
      worldMinY: -720,
      worldWidth: 3840,
      worldHeight: 2160,
      clampToBounds: true,
    },
    stage,
    objects: [player],
    bodies: bodies as unknown as Map<string, BodyPhysicsState>,
    cameraPos: { x: 0, y: 0 },
  });
  assert.ok(sideStep.nextX > 1500 - 640, 'follow_side shifts ahead in movement direction');

  // Negative room snap (player in upper-left quadrant [-1280..0, -720..0])
  const negPlayer = createGameObject('sprite', [], { name: 'RoomHero', x: -300, y: -200 });
  const snapStep = stepSmartCamera2D({
    camCfg: {
      mode2d: 'room_snap',
      followObjectId: negPlayer.id,
      lerp: 1,
      worldMinX: -1280,
      worldMinY: -720,
      worldWidth: 3840,
      worldHeight: 2160,
      clampToBounds: true,
    },
    stage,
    objects: [negPlayer],
    cameraPos: { x: 0, y: 0 },
  });
  assert.equal(snapStep.nextX, -1280);
  assert.equal(snapStep.nextY, -720);
});

test('pluginSystem converts CommandBar DSL/JSON into executable plugin and preserves it across ZIP export/import', async () => {
  const project = makeTestProject('proj_plug', 'Plugin Test', '2d');
  const sceneId = project.scenes[0].id;

  const plugin = createPluginFromCommandCode({
    name: 'Generador Torre',
    description: 'Crea una caja desde comando',
    author: 'Tester',
    commandText: 'crear caja nombre=TorrePlugin x=320 y=240 color=#ef4444',
    mode: 'dsl',
  });

  const evalRes = evaluatePluginModule(plugin);
  assert.equal(evalRes.error, undefined);
  assert.ok(evalRes.editorTools.length >= 1);

  const exec = runEditorPluginAction(project, sceneId, [], plugin, {
    kind: 'tool',
    toolId: evalRes.editorTools[0].id,
  });
  assert.equal(exec.ok, true);
  assert.ok(exec.nextProject.scenes[0].objects.some((o) => o.name === 'TorrePlugin'));

  const zipBlob = await exportPluginToZipBlob(plugin);
  const imported = await importPluginFromZipBlob(zipBlob, `${plugin.name}.zip`);
  assert.equal(imported.name, plugin.name);
  assert.equal(imported.code.includes('nexusPlugin.register'), true);
});

test('MCP bridge handles initialize, tools/list, bearer auth, and live editor tool execution', async () => {
  const bridge = new NexusMcpBridge();
  bridge.updateConfig({ enabled: true, token: 'secret-token-123', clientPreset: 'claude' });

  // Auth rejection check
  const denied = await bridge.handleJsonRpc(
    { jsonrpc: '2.0', id: 1, method: 'initialize' },
    { authorization: '' }
  );
  assert.equal(denied.status, 401);

  // Authorized initialize & tools/list
  const initRes = await bridge.handleJsonRpc(
    { jsonrpc: '2.0', id: 1, method: 'initialize' },
    { authorization: 'Bearer secret-token-123' }
  );
  assert.equal(initRes.status, 200);
  assert.ok((initRes.body.result as { serverInfo: { name: string } }).serverInfo.name.includes('nexus'));

  const toolsRes = await bridge.handleJsonRpc(
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { authorization: 'Bearer secret-token-123' }
  );
  assert.equal(toolsRes.status, 200);
  const tools = (toolsRes.body.result as { tools: Array<{ name: string }> }).tools;
  assert.ok(tools.some((t) => t.name === 'nexus_create_object'));
  assert.ok(tools.some((t) => t.name === 'nexus_set_camera_2d'));

  // Execute MCP editor tool logic end-to-end
  let project = makeTestProject('proj_mcp', 'MCP Live Project', '2d');

  const createObjOutcome = executeMcpToolOnEditor({
    tool: 'nexus_create_object',
    args: { type: 'rectangle', name: 'MCP_Player', x: 400, y: 300, color: '#22c55e' },
    project,
    selectedIds: [],
    plugins: [],
  });
  assert.equal(createObjOutcome.ok, true);
  assert.ok(createObjOutcome.nextProject);
  project = createObjOutcome.nextProject!;
  const playerObj = project.scenes[0].objects.find((o) => o.name === 'MCP_Player');
  assert.ok(playerObj);

  const camOutcome = executeMcpToolOnEditor({
    tool: 'nexus_set_camera_2d',
    args: {
      mode2d: 'follow_isometric',
      followObjectId: playerObj!.id,
      zoom2d: 1.5,
      worldMinX: -1280,
      worldMinY: -720,
      worldWidth: 3840,
      worldHeight: 2160,
      isometricGrid: true,
    },
    project,
    selectedIds: [],
    plugins: [],
  });
  assert.equal(camOutcome.ok, true);
  assert.equal(camOutcome.nextProject!.scenes[0].cameraConfig?.mode2d, 'follow_isometric');
  assert.equal(camOutcome.nextProject!.scenes[0].cameraConfig?.isometricGrid, true);
});
