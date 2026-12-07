import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { GameObjectData, SceneData } from '../core/types';
import {
  mulberry32,
  resolveWindFoliageConfig,
  canPlaceVegetation,
  scatterVegetationInstances,
  eraseVegetationInstances,
  computeProceduralTreeRawData,
  extractTreeTrunkColliders,
  VegetationTrampleTracker,
} from '../vegetation';
import { createSimulation3DState } from '../physics3d/physics3d';
import { generateNexus3DRuntimeJs } from '../../export/html5/threeRuntimeTemplate';

const T2D = { x: 0, y: 0, width: 32, height: 32, anchorX: 0.5, anchorY: 0.5, rotation: 0, scaleX: 1, scaleY: 1 };
const PHYS_STATIC = { enabled: true, bodyType: 'static' as const, shape: 'box' as const, mass: 0, gravityScale: 0, restitution: 0.1, friction: 0.8 };

function makeTerrainScene(opts?: {
  withDirtCenter?: boolean;
  withCliffEast?: boolean;
  withWaterSouth?: boolean;
  withRoadSpline?: boolean;
}): SceneData {
  const seg = 20;
  const stride = seg + 1;
  const heights = new Array<number>(stride * stride).fill(0);
  const splatWeights = new Array<number>(stride * stride * 4).fill(0);

  for (let iz = 0; iz < stride; iz++) {
    for (let ix = 0; ix < stride; ix++) {
      const idx = iz * stride + ix;
      const wx = (ix / seg - 0.5) * 40;
      const wz = (iz / seg - 0.5) * 40;

      if (opts?.withCliffEast && wx > 6.5) {
        heights[idx] = (wx - 6.5) * 2.5; // > 68 deg slope
      } else if (opts?.withWaterSouth && wz > 6.5) {
        heights[idx] = -Math.min(2.0, (wz - 6.5) * 0.35); // orilla suave hacia el lago
      }

      if (opts?.withDirtCenter && Math.abs(wx) <= 4 && Math.abs(wz) <= 4) {
        splatWeights[idx * 4 + 0] = 0.05; // grass
        splatWeights[idx * 4 + 1] = 0.92; // dirt/camino
        splatWeights[idx * 4 + 2] = 0.03;
        splatWeights[idx * 4 + 3] = 0.0;
      } else {
        splatWeights[idx * 4 + 0] = 1.0;
      }
    }
  }

  const objects: GameObjectData[] = [
    {
      id: 'terrain_1',
      name: 'Terreno_Test',
      type: 'mesh_3d',
      visible: true,
      locked: false,
      parentId: null,
      opacity: 1,
      layer: 'Default',
      tags: [],
      components: [],
      transform: { ...T2D },
      transform3d: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 },
      mesh3d: {
        shape: 'terrain',
        color: '#3f6212',
        metalness: 0.05,
        roughness: 0.9,
        castShadow: false,
        receiveShadow: true,
        terrainData: {
          width: 40,
          depth: 40,
          segments: seg,
          seed: 1,
          amplitude: 1,
          frequency: 0.05,
          octaves: 2,
          heights,
          splatWeights,
        },
      },
      physics3d: { ...PHYS_STATIC },
    },
  ];

  if (opts?.withWaterSouth) {
    objects.push({
      id: 'water_1',
      name: 'Lago_Sur',
      type: 'mesh_3d',
      visible: true,
      locked: false,
      parentId: null,
      opacity: 1,
      layer: 'Default',
      tags: [],
      components: [],
      transform: { ...T2D },
      transform3d: { x: 0, y: -0.5, z: 12, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 },
      mesh3d: {
        shape: 'water',
        color: '#38bdf8',
        metalness: 0.1,
        roughness: 0.2,
        castShadow: false,
        receiveShadow: true,
        waterConfig: {
          width: 36,
          depth: 14,
          flowX: 0.3,
          flowZ: 0.1,
          waveAmplitude: 0.08,
          waveSpeed: 1.4,
          shallowColor: '#38bdf8',
          deepColor: '#0c4a6e',
          foamIntensity: 0.7,
        },
      },
      physics3d: { ...PHYS_STATIC, isTrigger: true },
    });
  }

  return {
    id: 'scene_veg',
    name: 'Prado_Test',
    backgroundColor: '#131722',
    gridVisible: true,
    gridSize: 1,
    snapToGrid: false,
    objects,
    splines3d: opts?.withRoadSpline
      ? [
          {
            id: 'road_1',
            name: 'Camino',
            kind: 'road',
            width: 4.5,
            closed: false,
            points: [
              { x: -16, y: 0, z: -8 },
              { x: 16, y: 0, z: -8 },
            ],
          },
        ]
      : [],
  };
}

test('mulberry32 y scatterVegetationInstances son 100% deterministas por semilla', () => {
  const rA = mulberry32(4219);
  const rB = mulberry32(4219);
  const rC = mulberry32(9991);
  assert.deepEqual([rA(), rA(), rA()], [rB(), rB(), rB()]);
  assert.notEqual(rA(), rC());

  const scene = makeTerrainScene();
  const cfgA = resolveWindFoliageConfig({ speciesId: 'oak', seed: 7711 });
  const cfgB = resolveWindFoliageConfig({ speciesId: 'oak', seed: 7711 });
  const cfgC = resolveWindFoliageConfig({ speciesId: 'oak', seed: 1234 });

  const instA = scatterVegetationInstances(scene, [], 0, 0, 14, 18, cfgA);
  const instB = scatterVegetationInstances(scene, [], 0, 0, 14, 18, cfgB);
  const instC = scatterVegetationInstances(scene, [], 0, 0, 14, 18, cfgC);

  assert.ok(instA.length >= 6);
  assert.deepEqual(instA, instB);
  assert.notDeepEqual(instA, instC);
});

test('canPlaceVegetation excluye splat de tierra, carreteras, pendientes y agua; reed respeta la orilla', () => {
  const scene = makeTerrainScene({
    withDirtCenter: true,
    withCliffEast: true,
    withWaterSouth: true,
    withRoadSpline: true,
  });

  const oak = resolveWindFoliageConfig({ speciesId: 'oak' });
  assert.equal(canPlaceVegetation(oak, scene, -12, 0).allowed, true);
  assert.equal(canPlaceVegetation(oak, scene, 0, 0).reason, 'road'); // splat tierra
  assert.equal(canPlaceVegetation(oak, scene, 0, -8).reason, 'road'); // spline road
  assert.equal(canPlaceVegetation(oak, scene, 12, 0).reason, 'slope'); // acantilado este
  assert.equal(canPlaceVegetation(oak, scene, 0, 12).reason, 'water'); // lago sur

  const reed = resolveWindFoliageConfig({ speciesId: 'reed' });
  const reedRes = canPlaceVegetation(reed, scene, -8, 4.9);
  assert.equal(reedRes.allowed, true, `reed en orilla rechazado: ${JSON.stringify(reedRes)}`);
  assert.equal(canPlaceVegetation(reed, scene, 0, 14).reason, 'water'); // demasiado profundo
});

test('eraseVegetationInstances elimina dentro del radio y filtra por especie', () => {
  const mixed = [
    { x: 0, y: 0, z: 0, scale: 1, rotY: 0, speciesId: 'oak' },
    { x: 0.5, y: 0, z: 0.5, scale: 1, rotY: 0, speciesId: 'tall_grass' },
    { x: 10, y: 0, z: 10, scale: 1, rotY: 0, speciesId: 'oak' },
  ];
  const onlyOakErased = eraseVegetationInstances(mixed, 0, 0, 2.0, 'oak');
  assert.equal(onlyOakErased.length, 2);
  assert.equal(onlyOakErased[0].speciesId, 'tall_grass');
  assert.equal(onlyOakErased[1].x, 10);

  const allNearErased = eraseVegetationInstances(mixed, 0, 0, 2.0);
  assert.equal(allNearErased.length, 1);
  assert.equal(allNearErased[0].x, 10);
});

test('computeProceduralTreeRawData genera 3 LODs distintos por especie y extractTreeTrunkColliders solo crea colision de tronco', () => {
  const oakCfg = resolveWindFoliageConfig({
    speciesId: 'oak',
    seed: 55,
    instances: [{ x: 4, y: 0, z: 3, scale: 1.2, rotY: 0.5, speciesId: 'oak' }],
  });
  const pineCfg = resolveWindFoliageConfig({ speciesId: 'pine', seed: 55 });
  const palmCfg = resolveWindFoliageConfig({ speciesId: 'palm', seed: 55 });

  const oakNear = computeProceduralTreeRawData(oakCfg, 55, 'near');
  const oakMid = computeProceduralTreeRawData(oakCfg, 55, 'mid');
  const oakFar = computeProceduralTreeRawData(oakCfg, 55, 'far');
  const pineNear = computeProceduralTreeRawData(pineCfg, 55, 'near');
  const palmNear = computeProceduralTreeRawData(palmCfg, 55, 'near');

  assert.ok(oakNear.barkIndices.length >= oakMid.barkIndices.length);
  assert.ok(oakMid.barkIndices.length >= oakFar.barkIndices.length);
  assert.ok(oakNear.leafIndices.length >= oakFar.leafIndices.length);
  assert.notEqual(oakNear.barkPositions.length, pineNear.barkPositions.length);
  assert.notEqual(oakNear.leafPositions.length, palmNear.leafPositions.length);

  const oakTrunks = extractTreeTrunkColliders(oakCfg, { x: 0, y: 0, z: 0, sx: 1, sy: 1, sz: 1 });
  assert.equal(oakTrunks.length, 1);
  assert.ok(oakTrunks[0].radius > 0.25 && oakTrunks[0].radius < 0.8);
  assert.equal(oakTrunks[0].cx, 4);
  assert.equal(oakTrunks[0].cz, 3);

  const grassCfg = resolveWindFoliageConfig({
    speciesId: 'tall_grass',
    instances: [{ x: 1, y: 0, z: 1, scale: 1, rotY: 0 }],
  });
  assert.equal(extractTreeTrunkColliders(grassCfg).length, 0);
});

test('VegetationTrampleTracker registra pisadas, decae exponencialmente y escribe 16 slots', () => {
  const tracker = new VegetationTrampleTracker();
  tracker.recordActorPosition(2, 3, 1.4, 1.0);
  tracker.recordActorPosition(2.1, 3.05, 1.4, 1.0); // dentro de 0.35m reutiliza slot
  tracker.recordActorPosition(4.5, 3.0, 1.4, 0.9); // nuevo slot
  assert.equal(tracker.points.length, 2);

  const arr: THREE.Vector4[] = Array.from({ length: 16 }, () => new THREE.Vector4());
  tracker.writeToVector4Array(arr);
  assert.equal(arr[0].x, 2.1);
  assert.equal(arr[0].y, 3.05);
  assert.equal(arr[0].z, 1.0);

  tracker.step(2.4, 2.4); // 1 constante de tiempo -> ~0.367
  tracker.writeToVector4Array(arr);
  assert.ok(arr[0].z > 0.3 && arr[0].z < 0.45);

  tracker.step(25, 2.4); // recuperacion completa
  assert.equal(tracker.points.length, 0);
});

test('Physics3D bloquea al jugador contra troncos de arboles pero no contra hierba', () => {
  const scene = makeTerrainScene();
  scene.objects.push(
    {
      id: 'player_1',
      name: 'Jugador',
      type: 'mesh_3d',
      visible: true,
      locked: false,
      parentId: null,
      opacity: 1,
      layer: 'Player',
      tags: [],
      components: [
        {
          id: 'p3d',
          type: 'player_3d',
          enabled: true,
          config: { speed: 6, jumpForce: 8 },
        },
      ],
      transform: { ...T2D },
      transform3d: { x: 0, y: 0.9, z: 0, rx: 0, ry: 0, rz: 0, sx: 0.9, sy: 1.8, sz: 0.9 },
      mesh3d: { shape: 'cylinder', color: '#38bdf8', metalness: 0.1, roughness: 0.5, castShadow: true, receiveShadow: true },
      physics3d: {
        enabled: true,
        bodyType: 'dynamic',
        shape: 'capsule',
        mass: 1,
        gravityScale: 1,
        restitution: 0,
        friction: 0.4,
        halfExtents: { x: 0.45, y: 0.9, z: 0.45 },
      },
    },
    {
      id: 'oak_field',
      name: 'Robles',
      type: 'mesh_3d',
      visible: true,
      locked: false,
      parentId: null,
      opacity: 1,
      layer: 'Default',
      tags: [],
      components: [],
      transform: { ...T2D },
      transform3d: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 },
      mesh3d: {
        shape: 'grass_field',
        color: '#2e7d32',
        metalness: 0.02,
        roughness: 0.8,
        castShadow: true,
        receiveShadow: true,
        foliageConfig: resolveWindFoliageConfig({
          speciesId: 'oak',
          trunkCollider: true,
          trunkColliderRadius: 0.5,
          instances: [{ x: 0, y: 0, z: -2.0, scale: 1, rotY: 0, speciesId: 'oak' }],
        }),
      },
      physics3d: { ...PHYS_STATIC, enabled: false },
    }
  );

  const sim = createSimulation3DState(scene, [], new Map());
  for (let i = 0; i < 60; i++) {
    sim.step({ dt: 1 / 60, heldKeys: new Set(['KeyW']), justPressedKeys: new Set() });
  }
  const player = sim.objects.find((o) => o.id === 'player_1')!;
  assert.ok(player.t3.z > -1.45, `Jugador atraveso el tronco: z=${player.t3.z}`);
});

test('HTML5 3D export incluye runtime unificado de vegetacion sin CDN ni errores de sintaxis', () => {
  const js = generateNexus3DRuntimeJs({
    portal: 'playgama',
    scaleMode: 'letterbox',
    touchControls: true,
    showFullscreenButton: true,
  });

  assert.doesNotMatch(js, /https?:\/\//i);
  assert.match(js, /NX_VEG_PRESETS/);
  assert.match(js, /extractTreeTrunkColliders/);
  assert.match(js, /nxCreateTrampleTracker/);
  assert.match(js, /nxBuildTreeLod/);
  assert.match(js, /uTramplePoints/);
  assert.match(js, /uGustStrength/);
  assert.match(js, /treeTrunkColliders3D/);

  assert.doesNotThrow(() => new Function(js));
});
