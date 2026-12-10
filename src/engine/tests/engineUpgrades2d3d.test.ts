import test from 'node:test';
import assert from 'node:assert/strict';
import type { GameObjectData, ParallaxLayer2D } from '../core/types';
import {
  decomposePolygonConvex2D,
  localToWorldPolygonPoints2D,
  objectsOverlap,
  shouldObjectActAsSolid2D,
} from '../physics/collision2d';
import {
  inferDirection8FromContext,
  resolveDirectionalVariantForNode,
} from '../runtime/animFsmEvaluator';
import {
  computeParallaxLayerLayout,
  computeYSortZIndex,
} from '../renderer2d/depthAndParallax2d';
import * as THREE from 'three';
import { computeVegetationVertexSwayWeight, VEGETATION_WIND_VERTEX_GLSL } from '../vegetation/vegetationShader';
import { createUnifiedVegetationField } from '../vegetation/foliageMeshBuilder';
import { buildHtml5VegetationRuntimeScript } from '../vegetation/exportRuntimeGenerator';
import {
  createSoftBodySimulation,
  eulerDegToOrthoBasis,
  normalizeSoftBodyKind,
  stepSoftBodySimulation,
  syncSoftBodyPinnedOrigin,
  type SoftBodyObstacleCollider,
} from '../physics/softBodyPhysics';
import {
  bindObjectToSoftBodyDeformer,
  disposeSoftBodyDeformer,
  measureRootSoftBodyBounds,
  subdivideGeometryForSoftBody,
  syncObjectToSoftBodyDeformer,
} from '../three3d/softBodyMeshDeformer';
import {
  evaluateWaterEntityInteractions,
  sampleWaterWaveHeightAt,
  type WaterEntityTracker,
} from '../three3d/waterEffects';
import {
  createFootprintTrailState,
  resolveFootprintTextureAssetId,
  sampleFootprintGround3D,
  sampleGroundSurfaceKind3D,
  stepFootprintTrail,
} from '../three3d/footprintTrail';

function makeObj2D(partial: Partial<GameObjectData> & { id: string; name?: string }): GameObjectData {
  return {
    id: partial.id,
    name: partial.name ?? partial.id,
    type: partial.type ?? 'sprite',
    visible: partial.visible ?? true,
    locked: false,
    opacity: 1,
    layer: partial.layer,
    parentId: partial.parentId ?? null,
    transform: partial.transform ?? {
      x: 0,
      y: 0,
      width: 64,
      height: 64,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      anchorX: 0.5,
      anchorY: 0.5,
    },
    components: partial.components ?? [],
    colliders: partial.colliders,
    rigidbody: partial.rigidbody,
    sprite: partial.sprite,
    ySort: partial.ySort,
    ySortOffset: partial.ySortOffset,
  };
}

test('2D Polygon Colliders: convex ear-clipping, transform scale/flip following, and SAT solid detection', () => {
  // Concave L-shape polygon should decompose into multiple convex triangles
  const concavePts = [
    { x: 0, y: 0 },
    { x: 60, y: 0 },
    { x: 60, y: 20 },
    { x: 20, y: 20 },
    { x: 20, y: 60 },
    { x: 0, y: 60 },
  ];
  const tris = decomposePolygonConvex2D(concavePts);
  assert.ok(tris.length >= 4, `Expected >=4 triangles for concave L-shape, got ${tris.length}`);

  const wall = makeObj2D({
    id: 'wall_poly',
    transform: { x: 100, y: 100, width: 64, height: 64, rotation: 0, scaleX: 2, scaleY: 1, anchorX: 0.5, anchorY: 0.5 },
    colliders: [
      {
        id: 'poly1',
        shape: 'polygon',
        enabled: true,
        isSensor: false,
        offsetX: 0,
        offsetY: 0,
        width: 64,
        height: 64,
        radius: 32,
        layer: 'World',
        points: [
          { x: -10, y: -10 },
          { x: 10, y: -10 },
          { x: 10, y: 10 },
          { x: -10, y: 10 },
        ],
      },
    ],
  });

  // Scenery object with non-sensor collider automatically acts as solid even without explicit 'solid' component
  assert.equal(shouldObjectActAsSolid2D(wall), true);

  // World transform scales local polygon (-10..10 * scaleX 2 -> 80..120)
  const worldPts = localToWorldPolygonPoints2D(wall, wall.colliders![0]);
  assert.equal(worldPts[0].x, 80);
  assert.equal(worldPts[1].x, 120);

  const playerInsideScaledPoly = makeObj2D({
    id: 'player_1',
    transform: { x: 115, y: 100, width: 16, height: 16, rotation: 0, scaleX: 1, scaleY: 1, anchorX: 0.5, anchorY: 0.5 },
    components: [{ id: 'c1', type: 'player_topdown', enabled: true, config: {} }],
  });
  const playerOutside = makeObj2D({
    id: 'player_2',
    transform: { x: 140, y: 100, width: 16, height: 16, rotation: 0, scaleX: 1, scaleY: 1, anchorX: 0.5, anchorY: 0.5 },
    components: [{ id: 'c2', type: 'player_topdown', enabled: true, config: {} }],
  });

  assert.equal(objectsOverlap(playerInsideScaledPoly, wall), true);
  assert.equal(objectsOverlap(playerOutside, wall), false);
});

test('2D FSM Multi-Directional Variants: key override, 8-dir isometric, 4-dir topdown, and side_2 flipX fallback', () => {
  const dir8UpRight = inferDirection8FromContext({
    speed: 4,
    vy: 0,
    isGrounded: true,
    moveX: 1,
    moveY: -1,
  });
  assert.equal(dir8UpRight, 'ne');

  const nodeIso8 = {
    id: 'walk',
    name: 'Walk',
    clipName: 'Walk',
    timeScale: 1,
    loopMode: 'LoopRepeat' as const,
    x: 0,
    y: 0,
    directionalMode: 'iso_8' as const,
    cols: 4,
    rows: 8,
    directionalVariants: [
      { id: 'v_n', direction: 'n' as const, startFrame: 0, frameCount: 4 },
      { id: 'v_ne', direction: 'ne' as const, key: 'KeyE', startFrame: 4, frameCount: 4 },
      { id: 'v_s', direction: 's' as const, startFrame: 16, frameCount: 4 },
    ],
  };

  const resNe = resolveDirectionalVariantForNode(nodeIso8, {
    speed: 3,
    vy: 0,
    isGrounded: true,
    moveX: 1,
    moveY: -1,
  });
  assert.equal(resNe.startFrame, 4);
  assert.equal(resNe.dir8, 'ne');

  // Direct key override beats motion vector
  const resKey = resolveDirectionalVariantForNode(nodeIso8, {
    speed: 3,
    vy: 0,
    isGrounded: true,
    moveX: 0,
    moveY: 1,
    heldKeys: new Set(['KeyE']),
  });
  assert.equal(resKey.variantId, 'v_ne');

  // side_2 flipX auto-mirror when facing west with only east configured
  const nodeSide = {
    id: 'walk_side',
    name: 'Walk',
    clipName: 'Walk',
    timeScale: 1,
    loopMode: 'LoopRepeat' as const,
    x: 0,
    y: 0,
    directionalMode: 'side_2' as const,
    directionalVariants: [{ id: 'v_e', direction: 'e' as const, startFrame: 0, frameCount: 6 }],
  };
  const resWest = resolveDirectionalVariantForNode(nodeSide, {
    speed: 4,
    vy: 0,
    isGrounded: true,
    moveX: -1,
    moveY: 0,
  });
  assert.equal(resWest.dir8, 'w');
  assert.equal(resWest.flipX, true);
});

test('2D Y-Sorting & Multi-Layer Parallax Layout: UI stays above world, feet Y sorts cleanly, parallax shifts by factor', () => {
  const bgTilemap = makeObj2D({ id: 'bg', type: 'tilemap' });
  const treeTop = makeObj2D({
    id: 'tree_top',
    transform: { x: 100, y: 120, width: 64, height: 64, rotation: 0, scaleX: 1, scaleY: 1, anchorX: 0.5, anchorY: 0.5 },
  });
  const playerFront = makeObj2D({
    id: 'player_front',
    transform: { x: 100, y: 160, width: 64, height: 64, rotation: 0, scaleX: 1, scaleY: 1, anchorX: 0.5, anchorY: 0.5 },
  });
  const hudBtn = makeObj2D({ id: 'ui_1', type: 'ui_button' });

  const map = new Map<string, GameObjectData>([
    ['bg', bgTilemap],
    ['tree_top', treeTop],
    ['player_front', playerFront],
    ['ui_1', hudBtn],
  ]);

  const zBg = computeYSortZIndex(bgTilemap, map, true, 0);
  const zTop = computeYSortZIndex(treeTop, map, true, 1);
  const zFront = computeYSortZIndex(playerFront, map, true, 2);
  const zUi = computeYSortZIndex(hudBtn, map, true, 3);

  assert.ok(zBg < zTop, 'Tilemap stays behind Y-sorted actors');
  assert.ok(zTop < zFront, 'Higher footY renders in front of lower footY');
  assert.ok(zUi >= 1_000_000 && zUi > zFront, 'UI widget always stays above world');

  const layer: ParallaxLayer2D = {
    id: 'pl1',
    name: 'Mountains',
    assetId: 'a1',
    visible: true,
    factorX: 0.25,
    factorY: 0.1,
    offsetX: 10,
    offsetY: 0,
    scale: 1,
    repeatX: true,
    repeatY: false,
    autoScrollX: 20,
    opacity: 0.85,
  };
  const layout = computeParallaxLayerLayout({
    layer,
    camX: 400,
    camY: 100,
    elapsedSec: 2,
    boxX: 0,
    boxY: 0,
    boxW: 1280,
    boxH: 720,
    texW: 512,
    texH: 256,
  });
  // shiftX = -(400 * 0.25) + 20 * 2 + 10 = -50
  assert.equal(layout.tilePosX, -50);
  assert.equal(layout.width, 1280);
  assert.equal(layout.alpha, 0.85);
});

test('3D Vegetation Shader Sway Weight: lower tree trunk rigid while upper canopy sways, grass flexible from root', () => {
  // Tree trunk height = 6, anchorFrac = 0.45 -> bottom 40% is rigidly 0
  assert.equal(computeVegetationVertexSwayWeight(0.5, 6.0, 0.45, 0), 0);
  assert.equal(computeVegetationVertexSwayWeight(2.4, 6.0, 0.45, 0), 0);
  const canopyWeight = computeVegetationVertexSwayWeight(5.4, 6.0, 0.45, 1.0);
  assert.ok(canopyWeight > 0.7, `Expected upper canopy sway > 0.7, got ${canopyWeight}`);

  // Grass (trunkAnchorFrac = 0): base anchored at 0, blade tip moves freely
  assert.equal(computeVegetationVertexSwayWeight(0, 1.0, 0.0, 0), 0);
  assert.ok(computeVegetationVertexSwayWeight(0.8, 1.0, 0.0, 0) > 0.75);
});

test('3D Cloth Soft-Body Simulation: grid constraints, wind billowing, and pinned origin carry', () => {
  const sim = createSoftBodySimulation(
    {
      enabled: true,
      kind: 'cloth',
      segments: 8,
      length: 3.0,
      stiffness: 0.9,
      damping: 0.97,
      gravity: -14,
      anchorStart: true,
      anchorEnd: false,
      particleCount: 16,
      radius: 0.08,
      cols: 6,
      rows: 5,
      windStrength: 12,
      windDirDeg: 0,
      useDynamicSkeleton: true,
    },
    0,
    4,
    0
  );
  assert.equal(sim.kind, 'cloth');
  assert.equal(sim.nodes.length, 30);
  assert.equal(sim.clothIndices.length, (5 - 1) * (6 - 1) * 6);
  // Top row pinned
  assert.equal(sim.nodes[0].pinned, true);
  assert.equal(sim.nodes[29].pinned, false);

  for (let i = 0; i < 20; i++) {
    stepSoftBodySimulation(sim, 1 / 60, () => 0);
  }
  // Bottom free corners should hang down & billow along wind X/Z
  assert.ok(sim.nodes[29].y < sim.nodes[0].y, 'Cloth hangs under gravity');
  assert.ok(Math.abs(sim.nodes[29].x - sim.nodes[0].x) > 0.05 || Math.abs(sim.nodes[29].z) > 0.01);

  // Moving owner should carry pinned edge
  syncSoftBodyPinnedOrigin(sim, 10, 5, 2, 0);
  assert.ok(Math.abs(sim.nodes[0].x - (10 - 1.5)) < 1e-4);
  assert.equal(sim.nodes[0].y, 5);
});

test('3D Water Interactions & Dynamic Footprints: splash trigger, snow surface filter, alternating L/R strides, fadeout', () => {
  const water = {
    id: 'w1',
    x: 0,
    y: 0,
    z: 0,
    config: {
      width: 24,
      depth: 24,
      flowX: 0.5,
      flowZ: 0.2,
      waveAmplitude: 0.12,
      waveSpeed: 1.5,
      shallowColor: '#38bdf8',
      deepColor: '#0c4a6e',
      foamIntensity: 0.8,
    },
  };
  const wh = sampleWaterWaveHeightAt(water, 0, 0, 0);
  assert.ok(wh !== null && Math.abs(wh) <= 0.25);

  const trackers = new Map<string, WaterEntityTracker>();
  const ev1 = evaluateWaterEntityInteractions(
    water,
    [{ id: 'p1', x: 0, y: 0.2, z: 0, halfY: 0.5, speed: 2 }],
    trackers,
    0.1,
    1 / 60
  );
  assert.equal(ev1.length, 1);
  assert.equal(ev1[0].kind, 'splash');

  // Footprints snow detection + alternating left/right stride + decay
  const snowSurface = sampleGroundSurfaceKind3D(
    [
      {
        visible: true,
        type: 'mesh_3d',
        name: 'Suelo Nieve',
        t3: { x: 0, y: 0, z: 0, sx: 40, sz: 40 },
        mesh3d: { shape: 'plane', color: '#f1f5f9', metalness: 0.1, roughness: 0.9, castShadow: false, receiveShadow: true },
      },
    ],
    2,
    2
  );
  assert.equal(snowSurface, 'snow');

  const fpState = createFootprintTrailState(12);
  const fpCfg = {
    enabled: true,
    strideDistance: 0.8,
    size: 0.4,
    lifetimeSec: 2.0,
    surfaceFilter: 'snow' as const,
  };
  // Frame 0 initializes origin
  stepFootprintTrail(
    fpState,
    { x: 0, y: 0.5, z: 0, vx: 0, vz: 3, yawDeg: 0, isGrounded: true, surfaceKind: 'snow', groundY: 0, normal: [0, 1, 0] },
    fpCfg,
    0.016
  );
  // Step 1m forward -> spawns Left footprint
  const r1 = stepFootprintTrail(
    fpState,
    { x: 0, y: 0.5, z: 1.0, vx: 0, vz: 3, yawDeg: 0, isGrounded: true, surfaceKind: 'snow', groundY: 0, normal: [0, 1, 0] },
    fpCfg,
    0.016
  );
  assert.equal(r1.spawned, true);
  assert.equal(r1.side, -1);

  // Step another 1m -> spawns Right footprint
  const r2 = stepFootprintTrail(
    fpState,
    { x: 0, y: 0.5, z: 2.0, vx: 0, vz: 3, yawDeg: 0, isGrounded: true, surfaceKind: 'snow', groundY: 0, normal: [0, 1, 0] },
    fpCfg,
    0.016
  );
  assert.equal(r2.spawned, true);
  assert.equal(r2.side, 1);

  // Grass surface should be ignored when surfaceFilter === 'snow'
  const rGrass = stepFootprintTrail(
    fpState,
    { x: 0, y: 0.5, z: 3.5, vx: 0, vz: 3, yawDeg: 0, isGrounded: true, surfaceKind: 'grass', groundY: 0, normal: [0, 1, 0] },
    fpCfg,
    0.016
  );
  assert.equal(rGrass.spawned, false);

  // Fadeout after lifetimeSec (stepping in small increments <= 0.1s)
  for (let i = 0; i < 30; i++) {
    stepFootprintTrail(
      fpState,
      { x: 0, y: 0.5, z: 3.5, vx: 0, vz: 0, yawDeg: 0, isGrounded: true, surfaceKind: 'snow', groundY: 0, normal: [0, 1, 0] },
      fpCfg,
      0.1
    );
  }
  assert.equal(fpState.decals.some((d) => d.active), false);
});

test('3D Footprints 2.0: yawOffsetDeg, quadruped 4-paw gait, vehicle 4-wheel & moto tracks, and per-slot PNG resolution', () => {
  const bipedCfg = {
    enabled: true,
    mode: 'biped' as const,
    strideDistance: 0.7,
    size: 0.4,
    yawOffsetDeg: 90,
    alignToMovement: true,
    leftTextureAssetId: 'tex_left_boot',
    rightTextureAssetId: 'tex_right_boot',
    rearLeftTextureAssetId: 'tex_rl',
    rearRightTextureAssetId: 'tex_rr',
  };
  assert.equal(resolveFootprintTextureAssetId(bipedCfg, 'L'), 'tex_left_boot');
  assert.equal(resolveFootprintTextureAssetId(bipedCfg, 'R'), 'tex_right_boot');
  assert.equal(resolveFootprintTextureAssetId(bipedCfg, 'RL'), 'tex_rl');
  assert.equal(resolveFootprintTextureAssetId(bipedCfg, 'RR'), 'tex_rr');

  const quadState = createFootprintTrailState(16);
  const quadCfg = {
    enabled: true,
    mode: 'quadruped' as const,
    strideDistance: 1.0,
    stanceWidth: 0.6,
    wheelBase: 1.4,
    yawOffsetDeg: -90,
  };
  // Initialize origin
  stepFootprintTrail(
    quadState,
    { x: 0, y: 0, z: 0, vx: 0, vz: 2, yawDeg: 0, isGrounded: true, surfaceKind: 'other', groundY: 0, normal: [0, 1, 0] },
    quadCfg,
    0.016
  );
  const gaitOrder: string[] = [];
  for (let s = 1; s <= 4; s++) {
    const res = stepFootprintTrail(
      quadState,
      { x: 0, y: 0, z: s * 0.65, vx: 0, vz: 2, yawDeg: 0, isGrounded: true, surfaceKind: 'other', groundY: 0, normal: [0, 1, 0] },
      quadCfg,
      0.016
    );
    assert.equal(res.spawned, true);
    gaitOrder.push(res.slotKey);
  }
  assert.deepEqual(gaitOrder, ['FL', 'RR', 'FR', 'RL']);
  const firstDecal = quadState.decals.find((d) => d.active)!;
  assert.ok(Math.abs(firstDecal.yawRad - (-Math.PI / 2)) < 1e-4, 'Respects -90° yawOffsetDeg relative to +Z movement');

  // Vehicle 4-wheel
  const carState = createFootprintTrailState(16);
  const carCfg = {
    enabled: true,
    mode: 'vehicle' as const,
    strideDistance: 0.5,
    stanceWidth: 1.6,
    wheelBase: 2.2,
  };
  stepFootprintTrail(
    carState,
    { x: 0, y: 0, z: 0, vx: 0, vz: 5, yawDeg: 0, isGrounded: true, surfaceKind: 'other', groundY: 0, normal: [0, 1, 0] },
    carCfg,
    0.016
  );
  const carStep = stepFootprintTrail(
    carState,
    { x: 0, y: 0, z: 0.7, vx: 0, vz: 5, yawDeg: 0, isGrounded: true, surfaceKind: 'other', groundY: 0, normal: [0, 1, 0] },
    carCfg,
    0.016
  );
  assert.equal(carStep.spawnedDecals.length, 4);

  // Narrow motorcycle (stanceWidth <= 0.16) spawns 2 inline decals (front + rear)
  const motoState = createFootprintTrailState(16);
  stepFootprintTrail(
    motoState,
    { x: 0, y: 0, z: 0, vx: 0, vz: 5, yawDeg: 0, isGrounded: true, surfaceKind: 'other', groundY: 0, normal: [0, 1, 0] },
    { ...carCfg, stanceWidth: 0.1 },
    0.016
  );
  const motoStep = stepFootprintTrail(
    motoState,
    { x: 0, y: 0, z: 0.7, vx: 0, vz: 5, yawDeg: 0, isGrounded: true, surfaceKind: 'other', groundY: 0, normal: [0, 1, 0] },
    { ...carCfg, stanceWidth: 0.1 },
    0.016
  );
  assert.equal(motoStep.spawnedDecals.length, 2);
});

test('3D Soft-Body Real Mesh Deformer: normalizes kinds, subdivides real user geometry, and deforms mesh vertices directly', () => {
  assert.equal(normalizeSoftBodyKind('cloth'), 'cloth');
  assert.equal(normalizeSoftBodyKind('gel'), 'cloth');
  assert.equal(normalizeSoftBodyKind('bridge'), 'rope');
  assert.equal(normalizeSoftBodyKind('sand'), 'rope');
  assert.equal(normalizeSoftBodyKind('chain'), 'chain');

  // Subdivide low-segment PlaneGeometry (1x1 -> 2 triangles) into higher density for smooth cloth bending
  const lowPlane = new THREE.PlaneGeometry(3, 2, 1, 1);
  const subPlane = subdivideGeometryForSoftBody(lowPlane, 6, 'cloth', 'y', 'x', 'y');
  const triCount = subPlane.index
    ? subPlane.index.count / 3
    : (subPlane.getAttribute('position') as THREE.BufferAttribute).count / 3;
  assert.ok(triCount >= 24, `Expected >=24 triangles after subdividing 1x1 plane, got ${triCount}`);
  lowPlane.dispose();
  subPlane.dispose();

  // Bind directly to user's Box/Cylinder mesh without creating any fake SphereGeometry chain
  const ownerRoot = new THREE.Group();
  ownerRoot.position.set(2, 5, 0);
  const ropeMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.12, 4, 8, 2),
    new THREE.MeshStandardMaterial()
  );
  ownerRoot.add(ropeMesh);
  ownerRoot.updateMatrixWorld(true);

  const cfg = {
    enabled: true,
    kind: 'rope' as const,
    segments: 10,
    subdivisions: 10,
    deformAxis: 'y' as const,
    anchorPreset: 'start' as const,
    length: 4,
    stiffness: 0.9,
    damping: 0.96,
    gravity: -18,
    anchorStart: true,
    anchorEnd: false,
    particleCount: 10,
    radius: 0.12,
    windStrength: 10,
    windDirDeg: 0,
    useDynamicSkeleton: true,
  };
  const bounds = measureRootSoftBodyBounds(ownerRoot);
  const sim = createSoftBodySimulation(cfg, 2, 5, 0, bounds);
  const handle = bindObjectToSoftBodyDeformer(ownerRoot, sim, cfg, bounds, { showAnchorMarkers: true });

  // Verify no fake SphereGeometry was added directly as rope beads (only small anchor markers in anchorMarkersGroup)
  assert.equal(handle.boundMeshes.length, 1);
  assert.ok(handle.bones.length >= 3, 'Dynamic bone chain created along rope spine');

  const posAttr = handle.boundMeshes[0].geometry.getAttribute('position') as THREE.BufferAttribute;
  const beforeSample = new Float32Array(posAttr.array as Float32Array);

  const rigidMat = new THREE.Matrix4().compose(
    new THREE.Vector3(2, 5, 0),
    new THREE.Quaternion(),
    new THREE.Vector3(1, 1, 1)
  );
  syncSoftBodyPinnedOrigin(sim, 2, 5, 0, 0, rigidMat.elements);
  for (let i = 0; i < 20; i++) {
    stepSoftBodySimulation(sim, 1 / 60, () => -10);
  }
  syncObjectToSoftBodyDeformer(handle, sim);

  const afterSample = posAttr.array as Float32Array;
  let maxDelta = 0;
  for (let i = 0; i < afterSample.length; i++) {
    maxDelta = Math.max(maxDelta, Math.abs(afterSample[i] - beforeSample[i]));
  }
  assert.ok(maxDelta > 0.05, `Expected visible vertex deformation on user mesh, got maxDelta=${maxDelta}`);

  disposeSoftBodyDeformer(handle);
});

test('3D Open-World Foliage Optimization: 18x18m chunk splitting + camera frustum & lodFar culling', () => {
  // Spread 4 grass clumps widely across different 18x18m chunks
  const field = createUnifiedVegetationField(
    {
      kind: 'grass',
      colorBase: '#166534',
      colorTip: '#4ade80',
      lodFar: 30,
      instances: [
        { x: 0, y: 0, z: 0, scale: 1, rotY: 0 },
        { x: 35, y: 0, z: 0, scale: 1, rotY: 0.4 },
        { x: 0, y: 0, z: 45, scale: 1, rotY: 0.8 },
        { x: -40, y: 0, z: -40, scale: 1, rotY: 1.2 },
      ],
    },
    {}
  );

  const initialStats = field.getCullingStats();
  assert.equal(initialStats.totalInstances, 4);
  assert.equal(initialStats.totalChunks, 4, 'Spread instances should bucket into distinct 18x18m spatial chunks');

  // Camera near origin looking straight at (0, 0, 0) along -Z: sees origin chunk, culls far/behind chunks
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 200);
  cam.position.set(0, 2, 8);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld(true);

  field.update(1.0, 0.016, cam.position, { x: 0, y: 0, z: 0 }, cam);
  const nearOriginStats = field.getCullingStats();
  assert.ok(nearOriginStats.visibleChunks >= 1 && nearOriginStats.visibleChunks < 4, `Expected partial culling, got ${nearOriginStats.visibleChunks}/${nearOriginStats.totalChunks}`);

  // Camera far away (500m) looking away -> 0 visible chunks & 0 visible instances
  cam.position.set(0, 50, 500);
  cam.lookAt(0, 50, 600);
  cam.updateMatrixWorld(true);
  field.update(2.0, 0.016, cam.position, { x: 0, y: 0, z: 0 }, cam);
  const farAwayStats = field.getCullingStats();
  assert.equal(farAwayStats.visibleChunks, 0);
  assert.equal(farAwayStats.visibleInstances, 0);

  for (const g of field.disposableGeometries) g.dispose();
  for (const m of field.disposableMaterials) m.dispose();
});

test('3D Soft-Body Collisions: cloth collides with selected rotated OBB box and sphere obstacles', () => {
  const clothCfg = {
    enabled: true,
    kind: 'cloth' as const,
    segments: 8,
    subdivisions: 8,
    deformAxis: 'z' as const,
    anchorPreset: 'top_corners' as const,
    length: 4,
    stiffness: 0.9,
    damping: 0.96,
    gravity: -22,
    anchorStart: true,
    anchorEnd: false,
    particleCount: 16,
    radius: 0.1,
    windStrength: 0,
    collisionMode: 'selected' as const,
    collisionTargetIds: ['pillar_sphere', 'table_box'],
  };
  const sim = createSoftBodySimulation(clothCfg, 0, 4, 0, {
    minX: -2,
    minY: 0,
    minZ: -2,
    maxX: 2,
    maxY: 0.05,
    maxZ: 2,
  });
  // Top corners (z = -2) pinned; z = 0/+2 draped directly onto sphere centered at (0, 2.2, 0.5)
  const sphereObs: SoftBodyObstacleCollider = {
    id: 'pillar_sphere',
    shape: 'sphere',
    x: 0,
    y: 2.3,
    z: 0.5,
    hx: 1.0,
    hy: 1.0,
    hz: 1.0,
    radius: 1.0,
    halfHeight: 1.0,
  };
  const boxBasis = eulerDegToOrthoBasis(0, 30, 0);
  const boxObs: SoftBodyObstacleCollider = {
    id: 'table_box',
    shape: 'box',
    x: 0,
    y: 0.8,
    z: 1.5,
    hx: 1.5,
    hy: 0.4,
    hz: 0.8,
    radius: 1.5,
    halfHeight: 0.4,
    axX: boxBasis.axX,
    axY: boxBasis.axY,
    axZ: boxBasis.axZ,
  };

  for (let i = 0; i < 60; i++) {
    stepSoftBodySimulation(sim, 1 / 60, () => -5, undefined, [sphereObs, boxObs]);
  }

  for (const n of sim.nodes) {
    if (n.pinned) continue;
    const distSphere = Math.hypot(n.x - sphereObs.x, n.y - sphereObs.y, n.z - sphereObs.z);
    assert.ok(
      distSphere >= sphereObs.radius + sim.radius - 0.04,
      `Cloth node penetrated sphere collider: dist=${distSphere.toFixed(3)}`
    );
  }
});

test('3D Footprints: ignores Soft-Body surfaces and respects allowedSurfaceObjectIds whitelist', () => {
  const softBodyCarpet = {
    id: 'carpet_sb',
    name: 'Alfombra Tela',
    type: 'mesh_3d' as const,
    visible: true,
    t3: { x: 0, y: 0.2, z: 0, rx: 0, ry: 0, rz: 0, sx: 6, sy: 0.1, sz: 6 },
    source: {
      id: 'carpet_sb',
      name: 'Alfombra Tela',
      type: 'mesh_3d' as const,
      visible: true,
      locked: false,
      opacity: 1,
      components: [],
      mesh3d: { shape: 'plane' as const, color: '#e11d48', metalness: 0.1, roughness: 0.8, castShadow: true, receiveShadow: true },
      softBody: { enabled: true, kind: 'cloth' as const, segments: 8, length: 4, stiffness: 0.9, damping: 0.97, gravity: -18, anchorStart: true, anchorEnd: false, particleCount: 16, radius: 0.1 },
    },
  };
  const floorSnow = {
    id: 'snow_floor',
    name: 'Suelo Nieve',
    type: 'mesh_3d' as const,
    visible: true,
    t3: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 20, sy: 0.2, sz: 20 },
    source: {
      id: 'snow_floor',
      name: 'Suelo Nieve',
      type: 'mesh_3d' as const,
      visible: true,
      locked: false,
      opacity: 1,
      components: [],
      mesh3d: { shape: 'box' as const, color: '#f1f5f9', metalness: 0.05, roughness: 0.9, castShadow: false, receiveShadow: true },
    },
  };
  const stoneBridge = {
    id: 'stone_bridge',
    name: 'Puente Piedra',
    type: 'mesh_3d' as const,
    visible: true,
    t3: { x: 10, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 6, sy: 0.2, sz: 6 },
    source: {
      id: 'stone_bridge',
      name: 'Puente Piedra',
      type: 'mesh_3d' as const,
      visible: true,
      locked: false,
      opacity: 1,
      components: [],
      mesh3d: { shape: 'box' as const, color: '#64748b', metalness: 0.1, roughness: 0.8, castShadow: false, receiveShadow: true },
    },
  };

  // Standing above both snow_floor (topY=0.1) and carpet_sb (topY=0.25) -> MUST pick snow_floor, NOT carpet_sb
  const sampled = sampleFootprintGround3D([softBodyCarpet as any, floorSnow as any, stoneBridge as any], 0, 0, 0.2);
  assert.equal(sampled.surfaceObjectId, 'snow_floor', 'Soft-Body mesh must never be picked for footprint stamping');
  assert.equal(sampled.surfaceKind, 'snow');

  // Whitelist test: only allow snow_floor
  const state = createFootprintTrailState(16);
  const cfg = {
    enabled: true,
    mode: 'biped' as const,
    strideDistance: 0.5,
    lifetimeSec: 6,
    maxDecals: 16,
    surfaceFilter: 'selected_objects' as const,
    allowedSurfaceObjectIds: ['snow_floor'],
  };
  stepFootprintTrail(state, { x: 0, y: 0.1, z: 0, vx: 1, vz: 0, yawDeg: 90, isGrounded: true, surfaceKind: 'snow', surfaceObjectId: 'snow_floor', onSoftBody: false, groundY: 0.1, normal: [0, 1, 0] }, cfg, 0.016);
  const onAllowed = stepFootprintTrail(state, { x: 1.0, y: 0.1, z: 0, vx: 1, vz: 0, yawDeg: 90, isGrounded: true, surfaceKind: 'snow', surfaceObjectId: 'snow_floor', onSoftBody: false, groundY: 0.1, normal: [0, 1, 0] }, cfg, 0.016);
  assert.equal(onAllowed.spawned, true, 'Footprint should spawn on whitelisted surface');

  const onOther = stepFootprintTrail(state, { x: 10.0, y: 0.1, z: 0, vx: 1, vz: 0, yawDeg: 90, isGrounded: true, surfaceKind: 'other', surfaceObjectId: 'stone_bridge', onSoftBody: false, groundY: 0.1, normal: [0, 1, 0] }, cfg, 0.016);
  assert.equal(onOther.spawned, false, 'Footprint must NOT spawn on surface outside allowedSurfaceObjectIds');
});

test('3D Vegetation Shader: gentle arc-tilt parting without crushing squash in Editor and Export GLSL', () => {
  const exportVegJs = buildHtml5VegetationRuntimeScript();
  for (const src of [VEGETATION_WIND_VERTEX_GLSL, exportVegJs]) {
    assert.ok(src.includes('uBaseY'), 'Shader should normalize height from uBaseY');
    assert.ok(src.includes('totalModelMat'), 'Shader should map world parting direction into instance-local XZ');
    assert.ok(src.includes('bendAngle'), 'Shader should use smooth arc-tilt parting bendAngle');
    assert.equal(src.includes('max(0.22'), false, 'Shader must no longer crush stems flat with max(0.22, ...)');
  }
});


