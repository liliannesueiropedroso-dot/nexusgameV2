import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCENE_KIND_LABELS,
  type SceneData,
  type SceneKind,
  type SmartCameraConfig,
} from '../core/types';
import { getWorldTransform } from '../core/math';
import { buildObjectMap } from '../core/sceneGraph';
import { createGameObject } from '../objects/factory';
import { createSceneForProject, resolveSceneContextForKind } from '../../project/models/project';
import { createInitialSmartCameraState, stepSmartCamera3D } from '../camera/smartCamera';
import { createSimulation3DState } from '../physics3d/physics3d';
import { createSimulationState, stepSimulation } from '../runtime/stepGameSimulation';
import { spawnRuntimeProjectile, stepEmitterParticles } from '../runtime/behaviorRuntime';

test('1. createSceneForProject crea todas las variantes de SceneKind con contexto, grid y luz 3D válidos', () => {
  const existing: SceneData[] = [];
  const kinds = Object.keys(SCENE_KIND_LABELS) as SceneKind[];

  for (const kind of kinds) {
    const sc = createSceneForProject({
      id: `sc_${kind}`,
      name: `Escena_${kind}`,
      kind,
      backgroundColor: '#111827',
      mode: '3d',
      existingScenes: existing,
    });
    existing.push(sc);

    assert.equal(sc.kind, kind);
    assert.equal(sc.sceneContext, resolveSceneContextForKind(kind));
    assert.ok(sc.lighting, `Escena 3D (${kind}) debe incluir iluminación inicial`);
    const expectGrid = kind === 'level' || kind === 'cutscene' || kind === 'custom';
    assert.equal(sc.gridVisible, expectGrid);
  }

  // Verificar deduplicación automática de nombres si el usuario crea dos escenas con igual nombre
  const dup = createSceneForProject({
    id: 'sc_dup',
    name: 'Escena_main_menu',
    kind: 'main_menu',
    backgroundColor: '#111827',
    mode: '3d',
    existingScenes: existing,
  });
  assert.notEqual(dup.name, 'Escena_main_menu');
  assert.ok(dup.name.startsWith('Escena_main_menu_'));
});

test('2. Cámara 3D respeta y persiste distancias cercanas (<2.5) y lejanas en tercera persona y seguimiento', () => {
  const makeCfg = (mode: SmartCameraConfig['mode'], distance: number): SmartCameraConfig => ({
    isMainCamera: true,
    mode,
    dampingFactor: 1,
    lookAhead: 0,
    offsetX: 0,
    offsetY: 4,
    offsetZ: 8,
    distance,
    pitchMinDeg: -50,
    pitchMaxDeg: 25,
    fov: 62,
    deadzoneW: 2,
    deadzoneH: 2,
    collideWithWalls: false,
    useBounds: false,
    boundsMinX: -100,
    boundsMaxX: 100,
    boundsMinY: -20,
    boundsMaxY: 100,
    boundsMinZ: -100,
    boundsMaxZ: 100,
  });

  // a) third_person_orbit con distancia cercana (1.5) no se fuerza a >= 2.5
  const orbitClose = createInitialSmartCameraState('cam', { x: 0, y: 2, z: 2 });
  for (let i = 0; i < 6; i++) {
    stepSmartCamera3D(
      orbitClose,
      makeCfg('third_person_orbit', 1.5),
      { x: 0, y: 2, z: 2 },
      { x: 0, y: 0, z: 0 },
      [],
      1 / 60
    );
  }
  const distClose = Math.hypot(
    orbitClose.posX - orbitClose.lookAtX,
    orbitClose.posY - orbitClose.lookAtY,
    orbitClose.posZ - orbitClose.lookAtZ
  );
  assert.ok(Math.abs(distClose - 1.5) < 0.05, `Distancia orbital cercana esperada ~1.5, obtuvo ${distClose}`);

  // b) third_person_orbit con distancia personalizada (21)
  const orbitFar = createInitialSmartCameraState('cam', { x: 0, y: 4, z: 10 });
  for (let i = 0; i < 6; i++) {
    stepSmartCamera3D(
      orbitFar,
      makeCfg('third_person_orbit', 21),
      { x: 0, y: 4, z: 10 },
      { x: 0, y: 0, z: 0 },
      [],
      1 / 60
    );
  }
  const distFar = Math.hypot(
    orbitFar.posX - orbitFar.lookAtX,
    orbitFar.posY - orbitFar.lookAtY,
    orbitFar.posZ - orbitFar.lookAtZ
  );
  assert.ok(Math.abs(distFar - 21) < 0.1, `Distancia orbital lejana esperada ~21, obtuvo ${distFar}`);

  // c) smooth_follow también respeta config.distance
  const followState = createInitialSmartCameraState('cam', { x: 0, y: 5, z: 10 });
  for (let i = 0; i < 6; i++) {
    stepSmartCamera3D(
      followState,
      makeCfg('smooth_follow', 24),
      { x: 0, y: 5, z: 10 },
      { x: 0, y: 0, z: 0 },
      [],
      1 / 60
    );
  }
  const followDist = Math.hypot(
    followState.posX - followState.lookAtX,
    followState.posY - followState.lookAtY,
    followState.posZ - followState.lookAtZ
  );
  assert.ok(Math.abs(followDist - 24) < 0.1, `smooth_follow debe respetar distance=24, obtuvo ${followDist}`);
});

test('3. createSimulation3DState usa activeCameraId, parentId mundial, fov y shoulderSide sin mutar escena fuente', () => {
  const player = createGameObject('mesh_3d', [], {
    name: 'Player',
    shape3d: 'cylinder',
    x3d: 10,
    y3d: 2,
    z3d: -4,
  });
  const cam1 = createGameObject('camera_3d', [player], {
    name: 'CamSecundaria',
    x3d: 0,
    y3d: 5,
    z3d: 8,
  });
  cam1.camera3d!.isMainCamera = false;
  cam1.camera3d!.distance = 8;

  const cam2 = createGameObject('camera_3d', [player, cam1], {
    name: 'CamTerceraPersona',
    x3d: 2,
    y3d: 1,
    z3d: 5,
  });
  cam2.parentId = player.id;
  cam2.camera3d!.isMainCamera = true;
  cam2.camera3d!.mode = 'third_person_orbit';
  cam2.camera3d!.targetObjectId = player.id;
  cam2.camera3d!.distance = 17.5;
  cam2.camera3d!.fov = 68;
  cam2.camera3d!.shoulderSide = -1;

  const scene: SceneData = {
    id: 'sc_cam_persist',
    name: 'Nivel_Cam',
    backgroundColor: '#111827',
    gridVisible: true,
    snapToGrid: false,
    gridSize: 32,
    activeCameraId: cam2.id,
    objects: [player, cam1, cam2],
  };

  const sim3d = createSimulation3DState(scene);
  assert.equal(sim3d.cameraState.activeCameraId, cam2.id);
  assert.equal(sim3d.cameraState.fov, 68);
  assert.equal(sim3d.cameraState.shoulderSide, -1);
  // Posición inicial debe reflejar world transform (player pos=(10,2,-4) scale=(2,2,2) + cam2 local=(2,1,5) => (14,4,6))
  assert.equal(sim3d.cameraState.posX, 14);
  assert.equal(sim3d.cameraState.posY, 4);
  assert.equal(sim3d.cameraState.posZ, 6);

  for (let i = 0; i < 10; i++) {
    sim3d.step({ dt: 1 / 60, heldKeys: new Set(), justPressedKeys: new Set() });
  }
  const orbDist = Math.hypot(
    sim3d.cameraState.posX - sim3d.cameraState.lookAtX,
    sim3d.cameraState.posY - sim3d.cameraState.lookAtY,
    sim3d.cameraState.posZ - sim3d.cameraState.lookAtZ
  );
  assert.ok(orbDist > 12, `La cámara orbital debe mantener su distancia configurada (orbDist=${orbDist})`);
  assert.equal(cam2.camera3d!.distance, 17.5);
});

test('4. Jerarquía padre-hijo 2D propaga movimiento/rotación a Light2D hijo, emisor de partículas, proyectil y cámara', () => {
  const player = createGameObject('rectangle', [], {
    name: 'Jugador2D',
    x: 200,
    y: 250,
    width: 40,
    height: 40,
  });
  player.components.push({
    id: 'td_move',
    type: 'player_topdown',
    enabled: true,
    config: { speed: 240, rotateToMovement: false },
  });

  const childLight = createGameObject('light_2d', [player], {
    name: 'LinternaHija',
    x: 30,
    y: -15,
  });
  childLight.parentId = player.id;
  childLight.light2d!.kind = 'spot';
  childLight.light2d!.directionDeg = 0;

  const childEmitter = createGameObject('rectangle', [player, childLight], {
    name: 'ChispasHijas',
    x: -20,
    y: 10,
    width: 12,
    height: 12,
  });
  childEmitter.parentId = player.id;
  childEmitter.particleEmitter = {
    enabled: true,
    preset: 'sparks',
    rate: 60,
    maxParticles: 60,
    speedMin: 0,
    speedMax: 0,
    angleDeg: 0,
    spreadDeg: 0,
    gravity: 0,
    sizeStart: 4,
    sizeEnd: 1,
    lifetime: 0.5,
    colorStart: '#fde047',
    colorEnd: '#ef4444',
    blendAlpha: 1,
  };

  const scene: SceneData = {
    id: 'sc_2d_hierarchy',
    name: 'Nivel_2D_Parent',
    backgroundColor: '#090d1a',
    gridVisible: false,
    snapToGrid: false,
    gridSize: 32,
    cameraConfig: { followObjectId: childLight.id, lerp: 1 },
    objects: [player, childLight, childEmitter],
  };

  const sim = createSimulationState(scene, [], {
    stage: { width: 1280, height: 720 },
  });

  // Mover al jugador hacia la derecha durante 0.5s
  for (let i = 0; i < 30; i++) {
    stepSimulation(sim, 1 / 60, {
      left: false,
      right: true,
      up: false,
      down: false,
      jump: false,
    });
  }

  const simPlayer = sim.scene.objects.find((o) => o.id === player.id)!;
  assert.ok(simPlayer.transform.x > 290, `El jugador debe haberse movido a la derecha (x=${simPlayer.transform.x})`);

  const objMap = buildObjectMap(sim.scene.objects);
  const simLight = sim.scene.objects.find((o) => o.id === childLight.id)!;
  const lightWorld = getWorldTransform(simLight, objMap);
  assert.ok(
    Math.abs(lightWorld.x - (simPlayer.transform.x + 30)) < 0.01 &&
      Math.abs(lightWorld.y - (simPlayer.transform.y - 15)) < 0.01,
    `La luz hija debe seguir exactamente al padre (world=${lightWorld.x},${lightWorld.y} vs parent=${simPlayer.transform.x},${simPlayer.transform.y})`
  );

  // Cámara siguiendo a un hijo debe centrarse en su posición mundial, no en (30, -15)
  assert.ok(
    Math.abs(sim.cameraPos.x - (lightWorld.x - 640)) < 5,
    `Cámara 2D debe seguir coordenadas mundiales del hijo (camX=${sim.cameraPos.x})`
  );

  // Emisor hijo debe emitir partículas alrededor de la posición mundial del padre + offset local
  stepEmitterParticles(sim, 1 / 20);
  const lastParticle = sim.emitterParticles[sim.emitterParticles.length - 1];
  assert.ok(lastParticle, 'Debe emitirse al menos una partícula del emisor hijo');
  assert.ok(
    Math.abs(lastParticle.x - (simPlayer.transform.x - 20)) < 5,
    `Partícula debe originarse en el mundo del hijo (${lastParticle.x} vs ${simPlayer.transform.x - 20})`
  );

  // Proyectil lanzado desde hijo debe nacer en su posición mundial
  const simEmitter = sim.scene.objects.find((o) => o.id === childEmitter.id)!;
  const emitterWorld = getWorldTransform(simEmitter, objMap);
  spawnRuntimeProjectile(sim, objMap, simEmitter, 300, 0, 10, '#ffffff', 'Projectile');
  const spawnedProj = sim.scene.objects.find((o) => o.id.startsWith('proj_'))!;
  assert.ok(
    Math.abs(spawnedProj.transform.x - (emitterWorld.x + 18)) < 0.01,
    `Proyectil de hijo debe nacer en world.x (${spawnedProj.transform.x} vs ${emitterWorld.x + 18})`
  );
});
