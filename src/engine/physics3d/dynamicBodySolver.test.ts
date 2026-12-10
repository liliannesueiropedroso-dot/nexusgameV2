import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameObject } from '../objects/factory';
import { createSceneForProject } from '../../project/models/project';
import {
  applyDynamicBodyRollingAndDamping3D,
  resolveDynamicBodyPair3D,
  type DynamicBodyLike,
} from './dynamicBodySolver';
import { createSimulation3DState } from './physics3d';
import {
  createInitialSmartCameraState,
  raycastSegmentTrimesh3D,
  stepSmartCamera3D,
  type CameraWallOccluder3D,
} from '../camera/smartCamera';

function makeDynamicSphereBody(id: string, x: number, y: number, z: number): DynamicBodyLike {
  const src = createGameObject('mesh_3d', [], { name: id });
  src.id = id;
  src.transform3d = { x, y, z, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };
  src.mesh3d = {
    shape: 'sphere',
    color: '#ef4444',
    metalness: 0.1,
    roughness: 0.5,
    castShadow: true,
    receiveShadow: true,
  };
  src.physics3d = {
    enabled: true,
    bodyType: 'dynamic',
    shape: 'sphere',
    radius: 0.5,
    halfExtents: { x: 0.5, y: 0.5, z: 0.5 },
    mass: 1,
    restitution: 0.65,
    friction: 0.4,
    gravityScale: 1,
    isTrigger: false,
  };
  return {
    id,
    vx: 0,
    vy: 0,
    vz: 0,
    isGrounded: true,
    t3: { ...src.transform3d },
    source: src,
  };
}

function makePlayerBody(id: string, x: number, y: number, z: number): DynamicBodyLike {
  const src = createGameObject('mesh_3d', [], { name: id });
  src.id = id;
  src.transform3d = { x, y, z, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1.8, sz: 1 };
  src.components = [
    { id: 'c_p3d', type: 'player_3d', enabled: true, config: { moveSpeed: 6 } },
  ];
  src.physics3d = {
    enabled: true,
    bodyType: 'dynamic',
    shape: 'capsule',
    halfExtents: { x: 0.45, y: 0.9, z: 0.45 },
    mass: 2,
    restitution: 0,
    friction: 0.7,
    gravityScale: 1,
    isTrigger: false,
  };
  return {
    id,
    vx: 5,
    vy: 0,
    vz: 0,
    isGrounded: true,
    t3: { ...src.transform3d },
    source: src,
  };
}

test('resolveDynamicBodyPair3D separa y empuja esfera y caja dinámica con rotación rodante', () => {
  const player = makePlayerBody('player', 0, 1, 0);
  const sphere = makeDynamicSphereBody('ball', 0.7, 0.5, 0);

  const collided = resolveDynamicBodyPair3D(player, sphere, player.id, null, true);
  assert.equal(collided, true);
  assert.ok(sphere.vx > 2.5, 'La esfera debe adquirir velocidad hacia delante al ser chocada por el jugador');
  assert.ok(sphere.t3.x > 0.7, 'La esfera debe separarse posicionalmente del jugador');

  const rxBefore = sphere.t3.rx;
  const rzBefore = sphere.t3.rz;
  applyDynamicBodyRollingAndDamping3D(sphere, 0.05, player.id, null);
  assert.notEqual(sphere.t3.rz, rzBefore, 'La esfera debe girar en Z al rodar en el eje X');
  assert.equal(sphere.t3.rx, rxBefore);

  // Caja dinámica también recibe empuje al ser contactada por el jugador
  const crate = makePlayerBody('crate', 0.75, 0.6, 0);
  crate.source.components = [];
  crate.source.physics3d = {
    enabled: true,
    bodyType: 'dynamic',
    shape: 'box',
    halfExtents: { x: 0.5, y: 0.5, z: 0.5 },
    mass: 1,
    restitution: 0.25,
    friction: 0.6,
    gravityScale: 1,
    isTrigger: false,
  };
  crate.vx = 0;
  const boxHit = resolveDynamicBodyPair3D(player, crate, player.id, null, true);
  assert.equal(boxHit, true);
  assert.ok(crate.vx > 1.5);
});

test('createSimulation3DState mueve al jugador, empuja esfera dinámica y la hace rodar y rebotar', () => {
  const scene = createSceneForProject({
    id: 'scene_dyn',
    name: 'Dinamica3D',
    kind: 'level',
    backgroundColor: '#0f172a',
    mode: '3d',
  });

  const floor = createGameObject('mesh_3d', [], { name: 'Suelo' });
  floor.id = 'floor';
  floor.transform3d = { x: 0, y: -0.5, z: 0, rx: 0, ry: 0, rz: 0, sx: 40, sy: 1, sz: 40 };
  floor.physics3d = {
    enabled: true,
    bodyType: 'static',
    shape: 'box',
    halfExtents: { x: 20, y: 0.5, z: 20 },
    mass: 0,
    restitution: 0.3,
    friction: 0.6,
    gravityScale: 0,
    isTrigger: false,
  };

  const wall = createGameObject('mesh_3d', [], { name: 'MuroRebote' });
  wall.id = 'wall';
  wall.transform3d = { x: 5.5, y: 1.5, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 3, sz: 10 };
  wall.physics3d = {
    enabled: true,
    bodyType: 'static',
    shape: 'box',
    halfExtents: { x: 0.5, y: 1.5, z: 5 },
    mass: 0,
    restitution: 0.7,
    friction: 0.4,
    gravityScale: 0,
    isTrigger: false,
  };

  const player = createGameObject('mesh_3d', [], { name: 'Jugador' });
  player.id = 'p1';
  player.transform3d = { x: 0, y: 0.9, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1.8, sz: 1 };
  player.components = [
    { id: 'cp', type: 'player_3d', enabled: true, config: { moveSpeed: 7, jumpSpeed: 6 } },
  ];
  player.physics3d = {
    enabled: true,
    bodyType: 'dynamic',
    shape: 'capsule',
    halfExtents: { x: 0.45, y: 0.9, z: 0.45 },
    mass: 2,
    restitution: 0,
    friction: 0.7,
    gravityScale: 1,
    isTrigger: false,
  };

  const sphere = createGameObject('mesh_3d', [], { name: 'EsferaDinamica' });
  sphere.id = 'esfera';
  sphere.transform3d = { x: 1.4, y: 0.5, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };
  sphere.mesh3d = {
    shape: 'sphere',
    color: '#22c55e',
    metalness: 0.1,
    roughness: 0.5,
    castShadow: true,
    receiveShadow: true,
  };
  sphere.physics3d = {
    enabled: true,
    bodyType: 'dynamic',
    shape: 'sphere',
    radius: 0.5,
    halfExtents: { x: 0.5, y: 0.5, z: 0.5 },
    mass: 1,
    restitution: 0.75,
    friction: 0.35,
    gravityScale: 1,
    isTrigger: false,
  };

  scene.objects.push(floor, wall, player, sphere);
  const sim = createSimulation3DState(scene);
  const held = new Set<string>(['KeyD']);
  const emptyPressed = new Set<string>();

  for (let i = 0; i < 45; i++) {
    sim.step({ dt: 1 / 60, heldKeys: held, justPressedKeys: emptyPressed });
  }

  const simBall = sim.objects.find((o) => o.id === 'esfera')!;
  const simPlayer = sim.objects.find((o) => o.id === 'p1')!;
  assert.ok(simBall.t3.x > 1.8, `La esfera debe haberse desplazado tras el choque (x=${simBall.t3.x})`);
  assert.ok(Math.abs(simBall.t3.rz) > 10, `La esfera debe rotar visualmente al rodar (rz=${simBall.t3.rz})`);
  assert.ok(simPlayer.t3.x < simBall.t3.x, 'El jugador no debe atravesar por completo a la esfera');
});

test('smartCamera colisiona con techos en interiores (malla, losa box y plano elevado) sin traspasarlos', () => {
  const roofTriangles = new Float32Array([
    -6, 4, -6, 6, 4, -6, 6, 4, 6,
    -6, 4, -6, 6, 4, 6, -6, 4, 6,
  ]);
  const roofBox: CameraWallOccluder3D = {
    minX: -6,
    maxX: 6,
    minY: 3.9,
    maxY: 4.1,
    minZ: -6,
    maxZ: 6,
    triangles: roofTriangles,
    cameraCollision: 'auto',
  };

  // Detecta impacto contra el techo tanto en trimesh como en stepSmartCamera3D
  const rawHit = raycastSegmentTrimesh3D(0, 1.5, 0, 0, 4.5, 6, roofBox, roofTriangles, false);
  assert.notEqual(rawHit, null);

  const camCfg = {
    isMainCamera: true,
    mode: 'third_person_orbit' as const,
    targetObjectId: 'player',
    dampingFactor: 0.2,
    lookAhead: 0,
    offsetX: 0,
    offsetY: 2.2,
    offsetZ: 6,
    shoulderOffsetX: 0,
    shoulderOffsetY: 0,
    distance: 6,
    pitchMinDeg: -60,
    pitchMaxDeg: 60,
    fov: 55,
    fovKick: 0,
    deadzoneW: 0,
    deadzoneH: 0,
    collideWithWalls: true,
    interiorFadeEnabled: true,
    interiorFadeOpacity: 0.2,
    useBounds: false,
    boundsMinX: -50,
    boundsMaxX: 50,
    boundsMinY: 0,
    boundsMaxY: 50,
    boundsMinZ: -50,
    boundsMaxZ: 50,
  };

  // 1) Techo trimesh (casa GLB / CSG) a Y=4 -> la cámara no puede subir por encima de Y=4
  const camStateTri = createInitialSmartCameraState('cam_tri', { x: 0, y: 5.5, z: 6 });
  for (let i = 0; i < 6; i++) {
    stepSmartCamera3D(
      camStateTri,
      camCfg,
      { x: 0, y: 5.5, z: 6 },
      { x: 0, y: 0.9, z: 0 },
      [roofBox],
      0.016
    );
  }
  assert.ok(camStateTri.posY < 3.95, `La cámara no debe traspasar el techo trimesh (posY=${camStateTri.posY})`);

  // 2) Techo plano hecho con caja delgada (bh = 0.3 < 1.25) -> tampoco es ignorado como prop pequeño
  const slabCeiling: CameraWallOccluder3D = {
    minX: -6,
    maxX: 6,
    minY: 3.5,
    maxY: 3.8,
    minZ: -6,
    maxZ: 6,
    cameraCollision: 'auto',
  };
  const camStateSlab = createInitialSmartCameraState('cam_slab', { x: 0, y: 5.5, z: 6 });
  for (let i = 0; i < 6; i++) {
    stepSmartCamera3D(
      camStateSlab,
      { ...camCfg, mode: 'smooth_follow', offsetY: 5.5, offsetZ: 8 },
      { x: 0, y: 5.5, z: 8 },
      { x: 0, y: 0.9, z: 0 },
      [slabCeiling],
      0.016
    );
  }
  assert.ok(camStateSlab.posY < 3.5, `La cámara no debe traspasar techo de losa box (posY=${camStateSlab.posY})`);

  // 3) Simulación completa con escena 3D interior: paredes + techo box/plane delgado
  const scene = createSceneForProject({
    id: 'scene_room',
    name: 'CuartoInterior',
    kind: 'level',
    backgroundColor: '#0f172a',
    mode: '3d',
  });
  const player = createGameObject('mesh_3d', [], { name: 'Jugador' });
  player.id = 'p_room';
  player.transform3d = { x: 0, y: 0.9, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1.8, sz: 1 };
  player.components = [{ id: 'cp_r', type: 'player_3d', enabled: true, config: { moveSpeed: 6 } }];
  player.physics3d = {
    enabled: true,
    bodyType: 'dynamic',
    shape: 'capsule',
    halfExtents: { x: 0.45, y: 0.9, z: 0.45 },
    mass: 1,
    restitution: 0,
    friction: 0.6,
    gravityScale: 0,
    isTrigger: false,
  };
  const ceilingPlane = createGameObject('mesh_3d', [], { name: 'TechoPlano', shape3d: 'plane' });
  ceilingPlane.id = 'ceil_plane';
  ceilingPlane.transform3d = { x: 0, y: 3.4, z: 0, rx: 0, ry: 0, rz: 0, sx: 14, sy: 0.25, sz: 14 };
  ceilingPlane.physics3d = {
    enabled: true,
    bodyType: 'static',
    shape: 'box',
    halfExtents: { x: 7, y: 0.125, z: 7 },
    mass: 0,
    restitution: 0,
    friction: 0.6,
    gravityScale: 0,
    isTrigger: false,
  };
  const camObj = createGameObject('camera_3d', [], { name: 'Camara' });
  camObj.id = 'cam_room';
  scene.objects.push(player, ceilingPlane, camObj);
  const sim = createSimulation3DState(scene);
  for (let i = 0; i < 20; i++) {
    sim.step({ dt: 1 / 60, heldKeys: new Set(), justPressedKeys: new Set() });
  }
  assert.ok(sim.cameraState.posY < 3.3, `Simulación interior: la cámara debe quedar bajo el techo (posY=${sim.cameraState.posY})`);
});

