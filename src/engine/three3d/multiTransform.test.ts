import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createGameObject } from '../objects/factory';
import {
  applyGroupPivotTransformDelta,
  captureMultiTransformSnapshot,
  computeSelectionCentroid3D,
  doesBox3IntersectScreenRect,
  resolveMultiTransformTargetIds,
  translateObjects3DRelative,
} from './multiTransform';

test('resolveMultiTransformTargetIds omits locked objects and descendants of already-selected parents', () => {
  const folder = createGameObject('container', [], {
    name: 'Grupo',
    x3d: 0,
    y3d: 0,
    z3d: 0,
  });
  folder.transform3d = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };

  const child = createGameObject('mesh_3d', [folder], {
    name: 'Hijo',
    x3d: 2,
    y3d: 0,
    z3d: 0,
    parentId: folder.id,
  });
  const lockedObj = createGameObject('mesh_3d', [folder, child], {
    name: 'Bloqueado',
    x3d: 5,
    y3d: 0,
    z3d: 0,
  });
  lockedObj.locked = true;
  const freeObj = createGameObject('mesh_3d', [folder, child, lockedObj], {
    name: 'Libre',
    x3d: 4,
    y3d: 0,
    z3d: 0,
  });

  const ids = resolveMultiTransformTargetIds(
    [folder, child, lockedObj, freeObj],
    [folder.id, child.id, lockedObj.id, freeObj.id]
  );

  assert.deepEqual(ids, [folder.id, freeObj.id]);
});

test('multi-object median centroid translate moves all selected objects together', () => {
  const a = createGameObject('mesh_3d', [], { name: 'A', x3d: -2, y3d: 1, z3d: 0 });
  const b = createGameObject('mesh_3d', [a], { name: 'B', x3d: 2, y3d: 3, z3d: 4 });

  const centroid = computeSelectionCentroid3D([a, b], [a.id, b.id]);
  assert.deepEqual(centroid, { x: 0, y: 2, z: 2 });

  const snapshot = captureMultiTransformSnapshot([a, b], [a.id, b.id]);
  const moved = applyGroupPivotTransformDelta({
    objects: [a, b],
    snapshot,
    pivotPos: { x: centroid.x + 5, y: centroid.y - 1, z: centroid.z + 2 },
    pivotQuat: { x: 0, y: 0, z: 0, w: 1 },
    pivotScale: { x: 1, y: 1, z: 1 },
  });

  assert.equal(moved[0].transform3d?.x, 3);
  assert.equal(moved[0].transform3d?.y, 0);
  assert.equal(moved[0].transform3d?.z, 2);

  assert.equal(moved[1].transform3d?.x, 7);
  assert.equal(moved[1].transform3d?.y, 2);
  assert.equal(moved[1].transform3d?.z, 6);
});

test('multi-object 90deg Y rotation orbits objects around median pivot like Blender', () => {
  const a = createGameObject('mesh_3d', [], { name: 'A', x3d: -2, y3d: 0, z3d: 0 });
  const b = createGameObject('mesh_3d', [a], { name: 'B', x3d: 2, y3d: 0, z3d: 0 });
  const snapshot = captureMultiTransformSnapshot([a, b], [a.id, b.id]);

  const q90 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  const rotated = applyGroupPivotTransformDelta({
    objects: [a, b],
    snapshot,
    pivotPos: snapshot.centroid,
    pivotQuat: { x: q90.x, y: q90.y, z: q90.z, w: q90.w },
    pivotScale: { x: 1, y: 1, z: 1 },
  });

  // (-2,0,0) rotated +90deg around Y -> (0,0,2); (2,0,0) -> (0,0,-2)
  assert.ok(Math.abs((rotated[0].transform3d?.x ?? 99) - 0) < 0.01);
  assert.ok(Math.abs((rotated[0].transform3d?.z ?? 99) - 2) < 0.01);
  assert.ok(Math.abs((rotated[0].transform3d?.ry ?? 0) - 90) < 0.5);

  assert.ok(Math.abs((rotated[1].transform3d?.x ?? 99) - 0) < 0.01);
  assert.ok(Math.abs((rotated[1].transform3d?.z ?? 99) - -2) < 0.01);
  assert.ok(Math.abs((rotated[1].transform3d?.ry ?? 0) - 90) < 0.5);
});

test('multi-object scale scales both offsets from centroid and individual scales', () => {
  const a = createGameObject('mesh_3d', [], { name: 'A', x3d: -1, y3d: 0, z3d: 0 });
  const b = createGameObject('mesh_3d', [a], { name: 'B', x3d: 1, y3d: 0, z3d: 0 });
  a.transform3d = { ...a.transform3d!, sx: 1, sy: 1, sz: 1 };
  b.transform3d = { ...b.transform3d!, sx: 1, sy: 1, sz: 1 };
  const snapshot = captureMultiTransformSnapshot([a, b], [a.id, b.id]);

  const scaled = applyGroupPivotTransformDelta({
    objects: [a, b],
    snapshot,
    pivotPos: snapshot.centroid,
    pivotQuat: { x: 0, y: 0, z: 0, w: 1 },
    pivotScale: { x: 2, y: 2, z: 2 },
  });

  assert.equal(scaled[0].transform3d?.x, -2);
  assert.equal(scaled[0].transform3d?.sx, 2);
  assert.equal(scaled[1].transform3d?.x, 2);
  assert.equal(scaled[1].transform3d?.sy, 2);
});

test('translateObjects3DRelative shifts children properly under unselected parent', () => {
  const parent = createGameObject('container', [], { name: 'P' });
  parent.transform3d = { x: 10, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };
  const c1 = createGameObject('mesh_3d', [parent], {
    name: 'C1',
    x3d: 1,
    y3d: 0,
    z3d: 0,
    parentId: parent.id,
  });
  const rootObj = createGameObject('mesh_3d', [parent, c1], {
    name: 'Root',
    x3d: 0,
    y3d: 0,
    z3d: 0,
  });

  const next = translateObjects3DRelative([parent, c1, rootObj], [c1.id, rootObj.id], {
    dx: 3,
    dy: 2,
    dz: -1,
  });

  assert.equal(next[1].transform3d?.x, 4);
  assert.equal(next[1].transform3d?.y, 2);
  assert.equal(next[1].transform3d?.z, -1);
  assert.equal(next[2].transform3d?.x, 3);
  assert.equal(next[2].transform3d?.y, 2);
  assert.equal(next[2].transform3d?.z, -1);
});

test('doesBox3IntersectScreenRect detects boxes inside and outside 3D marquee', () => {
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100);
  cam.position.set(0, 0, 10);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();

  const centerBox = new THREE.Box3(
    new THREE.Vector3(-0.5, -0.5, -0.5),
    new THREE.Vector3(0.5, 0.5, 0.5)
  );
  const farRightBox = new THREE.Box3(
    new THREE.Vector3(5, -0.5, -0.5),
    new THREE.Vector3(6, 0.5, 0.5)
  );

  const centerMarquee = { left: 450, top: 250, right: 830, bottom: 470 };
  assert.equal(doesBox3IntersectScreenRect(centerBox, cam, 1280, 720, centerMarquee), true);
  assert.equal(doesBox3IntersectScreenRect(farRightBox, cam, 1280, 720, centerMarquee), false);
});

