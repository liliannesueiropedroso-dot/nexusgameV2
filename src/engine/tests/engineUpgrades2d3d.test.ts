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
import { computeVegetationVertexSwayWeight } from '../vegetation/vegetationShader';
import {
  createSoftBodySimulation,
  stepSoftBodySimulation,
  syncSoftBodyPinnedOrigin,
} from '../physics/softBodyPhysics';
import {
  evaluateWaterEntityInteractions,
  sampleWaterWaveHeightAt,
  type WaterEntityTracker,
} from '../three3d/waterEffects';
import {
  createFootprintTrailState,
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
