import test from 'node:test';
import assert from 'node:assert/strict';
import { PixiStageRenderer } from '../renderer2d/PixiStageRenderer';
import { createGameObject } from '../objects/factory';
import type { SceneData } from '../core/types';

function makeScene(objects: SceneData['objects']): SceneData {
  return {
    id: 'sc_pixi_safety',
    name: 'PixiSafety',
    kind: 'level',
    backgroundColor: '#131b2e',
    gridVisible: true,
    gridSize: 32,
    snapToGrid: false,
    objects,
    mechanics: [],
  };
}

function makeRendererHeadless(): PixiStageRenderer {
  const fakeHost = {} as unknown as HTMLElement;
  const renderer = new PixiStageRenderer(fakeHost, 'preview');
  const r = renderer as unknown as {
    initialized: boolean;
    destroyed: boolean;
  };
  r.initialized = true;
  r.destroyed = false;
  return renderer;
}

test('rebuildSceneDisplayObjects preserves reparented child containers when parent visual sig changes or parent is removed', () => {
  const renderer = makeRendererHeadless();
  const r = renderer as unknown as {
    currentScene: SceneData | null;
    rebuildSceneDisplayObjects: () => void;
    nodeCache: Map<string, { sig: string; container: { destroyed: boolean; position: { x: number; y: number } | null; scale: { x: number; y: number } | null } }>;
  };

  const parentPanel = {
    ...createGameObject('ui_panel', [], {
      name: 'PanelPadre',
      x: 100,
      y: 100,
      width: 240,
      height: 120,
    }),
    id: 'parent_panel',
  };
  const childText = {
    ...createGameObject('text', [parentPanel], {
      name: 'TextoHijo',
      parentId: parentPanel.id,
      x: 20,
      y: 16,
    }),
    id: 'child_label',
  };

  // Frame 1: builds parent & child and attaches child under parent container
  r.currentScene = makeScene([parentPanel, childText]);
  r.rebuildSceneDisplayObjects();

  const childCachedBefore = r.nodeCache.get(childText.id);
  assert.ok(childCachedBefore);
  assert.equal(childCachedBefore.container.destroyed, false);
  assert.ok(childCachedBefore.container.position);

  // Frame 2: parent visual signature changes (width change) -> parent container is disposed
  const updatedParent = {
    ...parentPanel,
    transform: { ...parentPanel.transform, width: 320 },
  };
  r.currentScene = makeScene([updatedParent, childText]);
  assert.doesNotThrow(() => r.rebuildSceneDisplayObjects());

  const childCachedAfterSigChange = r.nodeCache.get(childText.id);
  assert.ok(childCachedAfterSigChange);
  assert.equal(childCachedAfterSigChange.container.destroyed, false);
  assert.ok(childCachedAfterSigChange.container.position);
  assert.ok(childCachedAfterSigChange.container.scale);

  // Frame 3: parent removed from scene while child survives (reparented to sceneRoot)
  const orphanChild = { ...childText, parentId: null };
  r.currentScene = makeScene([orphanChild]);
  assert.doesNotThrow(() => r.rebuildSceneDisplayObjects());

  const childCachedAfterParentDelete = r.nodeCache.get(childText.id);
  assert.ok(childCachedAfterParentDelete);
  assert.equal(childCachedAfterParentDelete.container.destroyed, false);
  assert.ok(childCachedAfterParentDelete.container.position);
});

test('rebuildSceneDisplayObjects survives parentId cycles and externally destroyed node containers', () => {
  const renderer = makeRendererHeadless();
  const r = renderer as unknown as {
    currentScene: SceneData | null;
    rebuildSceneDisplayObjects: () => void;
    nodeCache: Map<string, { sig: string; container: { destroy: (opts?: unknown) => void; destroyed: boolean; position: unknown } }>;
  };

  const a = { ...createGameObject('rectangle', [], { name: 'A', parentId: 'obj_b' }), id: 'obj_a' };
  const b = { ...createGameObject('rectangle', [a], { name: 'B', parentId: 'obj_a' }), id: 'obj_b' };

  r.currentScene = makeScene([a, b]);
  assert.doesNotThrow(() => r.rebuildSceneDisplayObjects());

  // Simulate an externally destroyed cached container (position becomes null in PixiJS v8)
  const entryA = r.nodeCache.get(a.id);
  assert.ok(entryA);
  entryA.container.destroy({ children: true });
  assert.equal(entryA.container.position, null);

  // Next rebuild must detect the destroyed container and rebuild cleanly instead of throwing
  assert.doesNotThrow(() => r.rebuildSceneDisplayObjects());
  const rebuiltA = r.nodeCache.get(a.id);
  assert.ok(rebuiltA);
  assert.equal(rebuiltA.container.destroyed, false);
  assert.ok(rebuiltA.container.position);
});
