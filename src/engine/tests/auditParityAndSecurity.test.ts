import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateNumericExpression } from '../runtime/expressionEvaluator';
import { NexusMcpBridge } from '../../server/mcpBridge';
import { BEHAVIOR_REGISTRY } from '../components/behaviorRegistry';
import { generateNexusRuntimeJs } from '../../export/html5/runtimeTemplate';
import { generateNexus3DRuntimeJs } from '../../export/html5/threeRuntimeTemplate';

test('expressionEvaluator rejects unknown/unsafe math function calls and supports safe helpers', () => {
  const vars = new Map<string, number>([['hp', 42]]);

  assert.equal(evaluateNumericExpression('sign(-15)', vars), -1);
  assert.equal(evaluateNumericExpression('sign(15)', vars), 1);
  assert.equal(evaluateNumericExpression('length(hp)', vars), 42);

  const rnd = evaluateNumericExpression('randInt(3, 7)', vars);
  assert.ok(rnd >= 3 && rnd <= 7 && Number.isInteger(rnd));

  assert.throws(
    () => evaluateNumericExpression('unknownExec(1)', vars),
    /desconocida|no permitida/i
  );
  assert.throws(
    () => evaluateNumericExpression('eval(42)', vars),
    /desconocida|no permitida/i
  );
});

test('NexusMcpBridge defaults disabled and enforces token auth when configured', async () => {
  const bridge = new NexusMcpBridge();
  const cfg = bridge.getConfig();
  assert.equal(cfg.enabled, false);
  assert.equal(cfg.token, '');

  // Disabled bridge rejects tools/list with 503
  const disabledReply = await bridge.handleJsonRpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  assert.equal(disabledReply.status, 503);

  // Enabled bridge with token requires matching bearer/query token
  bridge.updateConfig({ enabled: true, token: 'secret-nexus-token-123' });
  assert.equal(bridge.verifyAuthHeader('Bearer secret-nexus-token-123'), true);
  assert.equal(bridge.verifyAuthHeader('Bearer wrong-token'), false);
  assert.equal(bridge.verifyAuthHeader(undefined), false);

  const unauthReply = await bridge.handleJsonRpc(
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { authorization: 'Bearer wrong-token' }
  );
  assert.equal(unauthReply.status, 401);

  const authReply = await bridge.handleJsonRpc(
    { jsonrpc: '2.0', id: 3, method: 'tools/list' },
    { authorization: 'Bearer secret-nexus-token-123' }
  );
  assert.equal(authReply.status, 200);
});

test('All P0 super behaviors and actions exist in both 2D and 3D HTML5 export runtimes', () => {
  const opts = {
    portal: 'web' as const,
    scaleMode: 'letterbox' as const,
    touchControls: true,
    showFullscreenButton: true,
  };
  const js2d = generateNexusRuntimeJs(opts);
  const js3d = generateNexus3DRuntimeJs(opts);

  assert.doesNotThrow(() => new Function(js2d));
  assert.doesNotThrow(() => new Function(js3d));

  const p0Behaviors = [
    'rpg.quest_giver',
    'rpg.shop_vendor',
    'rpg.crafting_station',
    'rpg.equipment_stats',
    'world.day_night_weather',
    'world.fire_status',
    'world.crop_farm',
    'world.interactive_surface',
    'world.zone_portal',
    'world.chest_storage',
    'ai.stealth_sensor',
    'persistence.player_save',
    'tool.equippable',
  ];

  for (const id of p0Behaviors) {
    assert.ok(js2d.includes(id), `2D HTML5 export missing P0 behavior ${id}`);
    assert.ok(js3d.includes(id), `3D HTML5 export missing P0 behavior ${id}`);
  }

  for (const act of ['animation.play', 'component.toggle', 'scene.overlay', 'scene.pop']) {
    assert.ok(js3d.includes(act), `3D HTML5 export missing action ${act}`);
  }

  for (const uiAct of ['scene.next', 'ui.open', 'ui.close', 'ui.toggle']) {
    assert.ok(js2d.includes(uiAct), `2D HTML5 export missing widget action ${uiAct}`);
    assert.ok(js3d.includes(uiAct), `3D HTML5 export missing widget action ${uiAct}`);
  }

  // Unimplemented multi-server behaviors must stay explicitly tagged as planned
  const planned = BEHAVIOR_REGISTRY.filter((b) => b.status === 'planned').map((b) => b.type);
  assert.ok(planned.includes('net.entity_sync'));
  assert.ok(planned.includes('world.grid_builder'));
  assert.ok(planned.includes('portal.sdk_bridge'));
});
