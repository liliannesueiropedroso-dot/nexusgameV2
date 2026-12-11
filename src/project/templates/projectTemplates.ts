import { DEFAULT_AUDIO_BUSES } from '../../engine/audio/audioEngine';
import { buildNavMeshFromScene } from '../../engine/ai3d/navmesh';
import { generateProceduralTerrain } from '../../engine/three3d/terrainSystem';
import type { SceneData } from '../../engine/core/types';
import { createGameObject } from '../../engine/objects/factory';
import { createId } from '../../utils/id';
import {
  NEXUS_FORMAT_VERSION,
  type NexusProject,
  type ProjectMode,
  type ProjectTemplateId,
  type StageOrientation,
} from '../models/project';

export interface CreateProjectInput {
  name: string;
  mode?: ProjectMode;
  width: number;
  height: number;
  orientation: StageOrientation;
  backgroundColor: string;
  template: ProjectTemplateId;
}

export function buildProjectFromTemplate(input: CreateProjectInput): NexusProject {
  const now = Date.now();
  const mode: ProjectMode =
    input.mode ??
    (input.template === 'arena_3d' ||
    input.template === 'platformer_3d' ||
    input.template === 'open_world_3d' ||
    input.template === 'voxel_builder_3d'
      ? '3d'
      : '2d');

  const baseProject: NexusProject = {
    id: createId('proj'),
    formatVersion: NEXUS_FORMAT_VERSION,
    mode,
    name: input.name,
    createdAt: now,
    updatedAt: now,
    settings: {
      width: input.width,
      height: input.height,
      orientation: input.orientation,
      backgroundColor: input.backgroundColor,
    },
    activeSceneId: '',
    initialSceneId: '',
    scenes: [],
    assets: [],
    scripts: [],
    folders: [],
    prefabs: [],
    variables: [
      {
        id: createId('var'),
        name: 'puntos',
        scope: 'global',
        type: 'number',
        initialValue: 0,
      },
      {
        id: createId('var'),
        name: 'salud',
        scope: 'global',
        type: 'number',
        initialValue: 100,
      },
    ],
    audioBuses: structuredClone(DEFAULT_AUDIO_BUSES),
  };

  if (mode === '3d') {
    const sceneId = createId('scene');

    if (input.template === 'arena_3d') {
      const floor = createGameObject('mesh_3d', [], {
        name: 'Suelo_Arena',
        shape3d: 'plane',
        x3d: 0,
        y3d: -0.2,
        z3d: 0,
        color: '#334155',
      });
      floor.transform3d = { x: 0, y: -0.2, z: 0, rx: 0, ry: 0, rz: 0, sx: 28, sy: 0.4, sz: 28 };

      const ramp = createGameObject('mesh_3d', [floor], {
        name: 'Rampa_Central',
        shape3d: 'ramp',
        x3d: -4,
        y3d: 1.1,
        z3d: 0,
        color: '#475569',
      });
      ramp.transform3d = { x: -4, y: 1.1, z: 0, rx: 0, ry: 0, rz: 0, sx: 4.5, sy: 2.2, sz: 4 };

      const platform = createGameObject('mesh_3d', [floor, ramp], {
        name: 'Plataforma_Alta',
        shape3d: 'box',
        color: '#334155',
      });
      platform.transform3d = { x: -7.5, y: 1.1, z: 0, rx: 0, ry: 0, rz: 0, sx: 3.5, sy: 2.2, sz: 5 };

      const arch = createGameObject('mesh_3d', [floor, ramp, platform], {
        name: 'Arco_Entrada',
        shape3d: 'arch',
        color: '#6366f1',
      });
      arch.transform3d = { x: 4, y: 2, z: -5, rx: 0, ry: 0, rz: 0, sx: 5, sy: 4, sz: 1.4 };

      const wallA = createGameObject('mesh_3d', [floor, ramp, platform, arch], {
        name: 'Pilar_Obsidiana',
        shape3d: 'cylinder',
        color: '#64748b',
      });
      wallA.transform3d = { x: 5, y: 1.8, z: 4, rx: 0, ry: 0, rz: 0, sx: 2, sy: 3.6, sz: 2 };

      const player = createGameObject('mesh_3d', [floor, ramp, platform, arch, wallA], {
        name: 'Jugador_3D',
        shape3d: 'box',
        color: '#38bdf8',
      });
      player.layer = 'Player';
      player.transform3d = { x: 0, y: 1.2, z: 6, rx: 0, ry: 0, rz: 0, sx: 1.1, sy: 1.6, sz: 1.1 };
      player.physics3d = {
        enabled: true,
        bodyType: 'dynamic',
        shape: 'box',
        mass: 1,
        gravityScale: 1,
        restitution: 0.05,
        friction: 0.7,
      };
      player.components.push({
        id: createId('cmp'),
        type: 'player_3d',
        enabled: true,
        config: { speed: 7, jumpForce: 9 },
      });

      const enemy = createGameObject('mesh_3d', [floor, ramp, platform, arch, wallA, player], {
        name: 'Centinela_IA',
        shape3d: 'box',
        color: '#ef4444',
      });
      enemy.layer = 'Enemy';
      enemy.transform3d = { x: 7, y: 1.2, z: -6, rx: 0, ry: 0, rz: 0, sx: 1.2, sy: 1.8, sz: 1.2 };
      enemy.physics3d = {
        enabled: true,
        bodyType: 'dynamic',
        shape: 'box',
        mass: 1,
        gravityScale: 1,
        restitution: 0,
        friction: 0.7,
      };
      enemy.aiAgent = {
        enabled: true,
        speed: 3.6,
        acceleration: 10,
        avoidanceRadius: 1.2,
        stoppingDistance: 1.6,
        mode: 'chase',
        targetObjectId: player.id,
      };

      const mainCam = createGameObject('camera_3d', [floor, player], {
        name: 'Camara_Principal',
        x3d: 0,
        y3d: 6.5,
        z3d: 14,
      });
      if (mainCam.camera3d) {
        mainCam.camera3d.isMainCamera = true;
        mainCam.camera3d.mode = 'smooth_follow';
        mainCam.camera3d.targetObjectId = player.id;
        mainCam.camera3d.offsetX = 0;
        mainCam.camera3d.offsetY = 6.5;
        mainCam.camera3d.offsetZ = 11;
      }

      const topCam = createGameObject('camera_3d', [floor, player, mainCam], {
        name: 'Camara_Tactica',
        x3d: 0,
        y3d: 19,
        z3d: 6,
      });
      if (topCam.camera3d) {
        topCam.camera3d.isMainCamera = false;
        topCam.camera3d.mode = 'fixed';
        topCam.camera3d.targetObjectId = player.id;
      }

      const torch = createGameObject('light_3d', [floor, player], {
        name: 'Luz_Antorcha',
        x3d: 4,
        y3d: 4.5,
        z3d: -3.5,
        color: '#fb923c',
      });
      torch.components.push({
        id: createId('cmp'),
        type: 'lighting.flicker',
        enabled: true,
        config: { speed: 7, amount: 0.25 },
      });

      const hud = createGameObject('ui_widget', [floor, player, mainCam], {
        name: 'HUD_Arena_3D',
        x: 165,
        y: 164,
        width: 280,
        height: 120,
        html: `<div class="nx-hud">\n  <div class="nx-row"><strong>ARENA 3D</strong> <span data-nexus-var="salud">100</span> HP</div>\n  <div class="nx-actions">\n    <button data-nexus-action="var:puntos+=25">+25 Puntos</button>\n    <button data-nexus-action="audio:mute:music">Silenciar Música</button>\n  </div>\n</div>`,
        css: `.nx-hud{width:100%;height:100%;padding:12px;border-radius:12px;background:rgba(15,23,42,0.88);border:1px solid rgba(56,189,248,0.45);color:#f8fafc;font-family:system-ui,sans-serif;display:flex;flex-direction:column;justify-content:space-between}\n.nx-row{display:flex;justify-content:space-between;font-size:13px}\n.nx-actions{display:flex;gap:6px}\n.nx-actions button{flex:1;padding:6px 8px;border:0;border-radius:6px;background:#2563eb;color:#fff;font-size:11px;font-weight:700;cursor:pointer}`,
      });

      const orb = createGameObject('mesh_3d', [floor, player, enemy], {
        name: 'Orbe_Energia',
        shape3d: 'sphere',
        color: '#facc15',
      });
      orb.layer = 'Collectible';
      orb.transform3d = { x: -4, y: 2.8, z: 0, rx: 0, ry: 0, rz: 0, sx: 0.9, sy: 0.9, sz: 0.9 };
      if (orb.mesh3d) {
        orb.mesh3d.emissive = '#f59e0b';
        orb.mesh3d.emissiveIntensity = 0.6;
      }
      if (orb.physics3d) orb.physics3d.isTrigger = true;
      orb.components.push({
        id: createId('cmp'),
        type: 'spin',
        enabled: true,
        config: { degPerSec: 120 },
      });

      const scene: SceneData = {
        id: sceneId,
        name: 'Arena_3D',
        kind: 'level',
        backgroundColor: input.backgroundColor,
        gridVisible: true,
        gridSize: 1,
        snapToGrid: true,
        activeCameraId: mainCam.id,
        lighting: {
          ambientColor: '#94a3b8',
          ambientIntensity: 0.65,
          smartBounce: true,
          bounceIntensity: 0.45,
          skyColor: '#bae6fd',
          groundColor: '#1e293b',
          sunColor: '#fff7ed',
          sunIntensity: 1.45,
          fogEnabled: true,
          fogColor: input.backgroundColor,
          fogNear: 24,
          fogFar: 80,
          dayNightEnabled: true,
          timeOfDay: 13.5,
          dayCycleSpeed: 0,
          cloudsEnabled: true,
        },
        objects: [
          floor,
          ramp,
          platform,
          arch,
          wallA,
          player,
          enemy,
          orb,
          mainCam,
          topCam,
          torch,
          hud,
        ],
        mechanics: [
          {
            id: createId('mech'),
            name: 'Recoger Orbe de Energía (+25 Puntos)',
            enabled: true,
            priority: 10,
            trigger: {
              event: 'collision.enter',
              sourceObjectId: player.id,
              target: orb.id,
            },
            conditions: [],
            actions: [
              { id: createId('act'), type: 'variable.add', parameters: { variable: 'puntos', amount: 25 } },
              { id: createId('act'), type: 'audio.play', parameters: { preset: 'coin', volume: 0.85 } },
              { id: createId('act'), type: 'vfx.emit', parameters: { target: orb.id, count: 24, color: '#facc15' } },
              { id: createId('act'), type: 'object.hide', parameters: { target: orb.id } },
            ],
          },
          {
            id: createId('mech'),
            name: 'Contacto con Centinela (-20 Salud)',
            enabled: true,
            priority: 9,
            trigger: {
              event: 'collision.enter',
              sourceObjectId: player.id,
              target: enemy.id,
            },
            conditions: [],
            actions: [
              { id: createId('act'), type: 'variable.add', parameters: { variable: 'salud', amount: -20 } },
              { id: createId('act'), type: 'audio.play', parameters: { preset: 'hit', volume: 0.9 } },
              { id: createId('act'), type: 'camera.shake', parameters: { intensity: 0.45, duration: 0.25 } },
              { id: createId('act'), type: 'physics.impulse', parameters: { target: player.id, ix: 0, iy: 6, iz: 4 } },
            ],
          },
          {
            id: createId('mech'),
            name: 'Salto Turbo con Shift',
            enabled: true,
            priority: 5,
            trigger: {
              event: 'input.pressed',
              key: 'ShiftLeft',
            },
            conditions: [],
            actions: [
              { id: createId('act'), type: 'physics.impulse', parameters: { target: player.id, ix: 0, iy: 8, iz: 0 } },
              { id: createId('act'), type: 'vfx.emit', parameters: { target: player.id, count: 14, color: '#38bdf8' } },
            ],
          },
        ],
      };
      scene.navMesh = buildNavMeshFromScene(scene);

      baseProject.scenes = [scene];
      baseProject.initialSceneId = sceneId;
      baseProject.activeSceneId = sceneId;
      return baseProject;
    }

    if (input.template === 'platformer_3d') {
      const floor = createGameObject('mesh_3d', [], {
        name: 'Base_Inicio',
        shape3d: 'plane',
        color: '#334155',
      });
      floor.transform3d = { x: 0, y: -0.2, z: 0, rx: 0, ry: 0, rz: 0, sx: 14, sy: 0.4, sz: 12 };

      const step1 = createGameObject('mesh_3d', [floor], {
        name: 'Plataforma_1',
        shape3d: 'box',
        color: '#0ea5e9',
      });
      step1.transform3d = { x: 6, y: 1.3, z: -2, rx: 0, ry: 0, rz: 0, sx: 4.5, sy: 0.6, sz: 4.5 };

      const step2 = createGameObject('mesh_3d', [floor, step1], {
        name: 'Plataforma_2',
        shape3d: 'box',
        color: '#8b5cf6',
      });
      step2.transform3d = { x: 12, y: 2.8, z: -2, rx: 0, ry: 0, rz: 0, sx: 4.5, sy: 0.6, sz: 4.5 };

      const player = createGameObject('mesh_3d', [floor, step1, step2], {
        name: 'Jugador_3D',
        shape3d: 'box',
        color: '#38bdf8',
      });
      player.layer = 'Player';
      player.transform3d = { x: 0, y: 1.2, z: 0, rx: 0, ry: 0, rz: 0, sx: 1.1, sy: 1.6, sz: 1.1 };
      player.physics3d = {
        enabled: true,
        bodyType: 'dynamic',
        shape: 'box',
        mass: 1,
        gravityScale: 1,
        restitution: 0.05,
        friction: 0.7,
      };
      player.components.push({
        id: createId('cmp'),
        type: 'player_3d',
        enabled: true,
        config: { speed: 7.5, jumpForce: 9.5 },
      });

      const cam = createGameObject('camera_3d', [floor, player], {
        name: 'Camara_Plataformas',
        x3d: 0,
        y3d: 7,
        z3d: 12,
      });
      if (cam.camera3d) {
        cam.camera3d.isMainCamera = true;
        cam.camera3d.targetObjectId = player.id;
      }

      const goalCrystal = createGameObject('mesh_3d', [floor, step1, step2, player], {
        name: 'Meta_Cristal',
        shape3d: 'sphere',
        color: '#22c55e',
      });
      goalCrystal.layer = 'Collectible';
      goalCrystal.transform3d = { x: 12, y: 4.1, z: -2, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };
      if (goalCrystal.physics3d) goalCrystal.physics3d.isTrigger = true;
      goalCrystal.components.push({
        id: createId('cmp'),
        type: 'spin',
        enabled: true,
        config: { degPerSec: 110 },
      });

      const scene: SceneData = {
        id: sceneId,
        name: 'Nivel_3D_01',
        kind: 'level',
        backgroundColor: input.backgroundColor,
        gridVisible: true,
        gridSize: 1,
        snapToGrid: true,
        activeCameraId: cam.id,
        lighting: {
          ambientColor: '#94a3b8',
          ambientIntensity: 0.7,
          smartBounce: true,
          bounceIntensity: 0.4,
          skyColor: '#bae6fd',
          groundColor: '#1e293b',
          sunColor: '#ffffff',
          sunIntensity: 1.4,
          fogEnabled: false,
          fogColor: input.backgroundColor,
          fogNear: 25,
          fogFar: 90,
          dayNightEnabled: true,
          timeOfDay: 12,
          cloudsEnabled: true,
        },
        objects: [floor, step1, step2, player, goalCrystal, cam],
        mechanics: [
          {
            id: createId('mech'),
            name: 'Recoger Cristal Meta (+100 Puntos)',
            enabled: true,
            priority: 10,
            trigger: {
              event: 'collision.enter',
              sourceObjectId: player.id,
              target: goalCrystal.id,
            },
            conditions: [],
            actions: [
              { id: createId('act'), type: 'variable.add', parameters: { variable: 'puntos', amount: 100 } },
              { id: createId('act'), type: 'audio.play', parameters: { preset: 'powerup', volume: 0.9 } },
              { id: createId('act'), type: 'vfx.emit', parameters: { target: goalCrystal.id, count: 28, color: '#4ade80' } },
              { id: createId('act'), type: 'object.hide', parameters: { target: goalCrystal.id } },
            ],
          },
        ],
      };
      baseProject.scenes = [scene];
      baseProject.initialSceneId = sceneId;
      baseProject.activeSceneId = sceneId;
      return baseProject;
    }

    if (input.template === 'open_world_3d') {
      const worldGround = createGameObject('mesh_3d', [], {
        name: 'Terreno_Mundo_Abierto',
        shape3d: 'terrain',
        color: '#2d4a3e',
      });
      worldGround.transform3d = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };
      if (worldGround.mesh3d) {
        worldGround.mesh3d.terrainData = generateProceduralTerrain({
          width: 260,
          depth: 260,
          segments: 24,
          amplitude: 5.5,
          seed: 42,
        });
      }
      worldGround.streaming = { persistence: 'persistent' };

      const player = createGameObject('mesh_3d', [worldGround], {
        name: 'Explorador_3D',
        shape3d: 'box',
        color: '#38bdf8',
      });
      player.layer = 'Player';
      player.transform3d = { x: 0, y: 2.2, z: 8, rx: 0, ry: 0, rz: 0, sx: 1.1, sy: 1.7, sz: 1.1 };
      player.physics3d = {
        enabled: true,
        bodyType: 'dynamic',
        shape: 'box',
        mass: 1,
        gravityScale: 1,
        restitution: 0.05,
        friction: 0.75,
      };
      player.components.push({
        id: createId('cmp'),
        type: 'player_3d',
        enabled: true,
        config: { speed: 7.5, jumpForce: 9.2 },
      });

      const car = createGameObject('mesh_3d', [worldGround, player], {
        name: 'Todo_Terreno',
        shape3d: 'box',
        color: '#f97316',
      });
      car.layer = 'World';
      car.tags = ['vehiculo', 'transporte'];
      car.transform3d = { x: 7, y: 1.8, z: 4, rx: 0, ry: 0, rz: 0, sx: 2.1, sy: 1.2, sz: 4.1 };
      car.physics3d = {
        enabled: true,
        bodyType: 'dynamic',
        shape: 'box',
        mass: 12,
        gravityScale: 1,
        restitution: 0.05,
        friction: 0.8,
      };
      car.vehicle = {
        enabled: true,
        vehicleKind: 'car',
        maxTorque: 16,
        maxSpeed: 22,
        maxSteerDeg: 28,
        suspensionRestLen: 0.65,
        suspensionStiffness: 38,
        suspensionDamping: 5,
        wheelRadius: 0.45,
        wheelBase: 2.7,
        trackWidth: 1.85,
        driveType: 'awd',
        gripFactor: 0.85,
      };

      const outpostRoof = createGameObject('mesh_3d', [worldGround, player, car], {
        name: 'Base_Interior_Refugio',
        shape3d: 'arch',
        color: '#64748b',
      });
      outpostRoof.tags = ['refugio', 'interior'];
      outpostRoof.transform3d = { x: 28, y: 3, z: -24, rx: 0, ry: 0, rz: 0, sx: 14, sy: 6, sz: 14 };

      const westTower = createGameObject('mesh_3d', [worldGround, player, car, outpostRoof], {
        name: 'Ciudadela_Oeste',
        shape3d: 'box',
        color: '#6366f1',
      });
      westTower.tags = ['hlod', 'ciudad'];
      westTower.transform3d = { x: -90, y: 7, z: -90, rx: 0, ry: 0, rz: 0, sx: 10, sy: 14, sz: 10 };

      const westAnnex = createGameObject('mesh_3d', [worldGround, westTower], {
        name: 'Torre_Oeste_Anexo',
        shape3d: 'cylinder',
        color: '#818cf8',
      });
      westAnnex.tags = ['hlod', 'ciudad'];
      westAnnex.transform3d = { x: -82, y: 5, z: -84, rx: 0, ry: 0, rz: 0, sx: 6, sy: 10, sz: 6 };

      const eastCitadel = createGameObject('mesh_3d', [worldGround, westAnnex], {
        name: 'Fuerte_Este',
        shape3d: 'box',
        color: '#ec4899',
      });
      eastCitadel.tags = ['hlod', 'fortaleza'];
      eastCitadel.transform3d = { x: 110, y: 8, z: 110, rx: 0, ry: 0, rz: 0, sx: 12, sy: 16, sz: 12 };

      const eastWatch = createGameObject('mesh_3d', [worldGround, eastCitadel], {
        name: 'Atalaya_Este',
        shape3d: 'cylinder',
        color: '#f43f5e',
      });
      eastWatch.tags = ['hlod', 'fortaleza'];
      eastWatch.transform3d = { x: 118, y: 6, z: 102, rx: 0, ry: 0, rz: 0, sx: 5, sy: 12, sz: 5 };

      const mainCam = createGameObject('camera_3d', [worldGround, player], {
        name: 'Camara_Mundo_Abierto',
        x3d: 0,
        y3d: 6,
        z3d: 16,
      });
      if (mainCam.camera3d) {
        mainCam.camera3d.isMainCamera = true;
        mainCam.camera3d.mode = 'third_person_orbit';
        mainCam.camera3d.targetObjectId = player.id;
        mainCam.camera3d.distance = 8.5;
        mainCam.camera3d.shoulderOffsetX = 0.7;
        mainCam.camera3d.shoulderOffsetY = 0.45;
        mainCam.camera3d.shoulderSide = 1;
        mainCam.camera3d.allowShoulderSwap = true;
        mainCam.camera3d.terrainMinClearance = 1.5;
        mainCam.camera3d.collideWithWalls = true;
        mainCam.camera3d.fov = 64;
      }

      const scene: SceneData = {
        id: sceneId,
        name: 'Mundo_Abierto_01',
        kind: 'level',
        backgroundColor: input.backgroundColor,
        gridVisible: true,
        gridSize: 2,
        snapToGrid: true,
        activeCameraId: mainCam.id,
        worldStreaming: {
          enabled: true,
          chunkSize: 48,
          loadRadius: 110,
          unloadRadius: 165,
          farProxyRadius: 280,
          maxLoadsPerFrame: 2,
          frustumPreloadWeight: 1.35,
          velocityPreloadSec: 1.6,
          enableHlod: true,
          enableOcclusionCulling: true,
          budgetProfile: 'pc',
        },
        cameraVolumes: [
          {
            id: createId('cvol'),
            name: 'Camara_Refugio_Interior',
            enabled: true,
            priority: 10,
            zoneType: 'interior',
            mode: 'third_person_orbit',
            blendDurationSec: 0.6,
            bounds: { minX: 20, maxX: 36, minY: -2, maxY: 10, minZ: -32, maxZ: -16 },
            distance: 5.5,
            fov: 58,
            shoulderOffsetX: 0.55,
            shoulderOffsetY: 0.3,
            terrainMinClearance: 1.2,
          },
        ],
        occlusionVolumes: [
          {
            id: createId('occ'),
            name: 'Oclusor_Refugio',
            enabled: true,
            kind: 'occluder',
            bounds: { minX: 21, maxX: 35, minY: 0, maxY: 6, minZ: -31, maxZ: -17 },
          },
        ],
        lighting: {
          ambientColor: '#94a3b8',
          ambientIntensity: 0.72,
          smartBounce: true,
          bounceIntensity: 0.45,
          skyColor: '#7dd3fc',
          groundColor: '#1e293b',
          sunColor: '#fffbeb',
          sunIntensity: 1.5,
          fogEnabled: true,
          fogColor: '#93c5fd',
          fogNear: 65,
          fogFar: 240,
          dayNightEnabled: true,
          timeOfDay: 14.5,
          dayCycleSpeed: 0,
          cloudsEnabled: true,
        },
        objects: [
          worldGround,
          player,
          car,
          outpostRoof,
          westTower,
          westAnnex,
          eastCitadel,
          eastWatch,
          mainCam,
        ],
        mechanics: [
          {
            id: createId('mech'),
            name: 'Entrar o Salir del Todo Terreno (Tecla F)',
            enabled: true,
            priority: 12,
            trigger: {
              event: 'input.pressed',
              key: 'KeyF',
            },
            conditions: [],
            actions: [
              {
                id: createId('act'),
                type: 'vehicle.enterExit',
                parameters: { vehicleId: car.id, playerId: player.id },
              },
            ],
          },
        ],
      };

      baseProject.seed = 4201;
      baseProject.scenes = [scene];
      baseProject.initialSceneId = sceneId;
      baseProject.activeSceneId = sceneId;
      return baseProject;
    }

    if (input.template === 'voxel_builder_3d') {
      const floor = createGameObject('mesh_3d', [], {
        name: 'Terreno_Voxel',
        shape3d: 'plane',
        color: '#334155',
      });
      floor.transform3d = { x: 0, y: -0.25, z: 0, rx: 0, ry: 0, rz: 0, sx: 26, sy: 0.5, sz: 26 };

      const builder = createGameObject('mesh_3d', [floor], {
        name: 'Constructor_3D',
        shape3d: 'box',
        color: '#38bdf8',
      });
      builder.layer = 'Player';
      builder.role = 'player';
      builder.transform3d = { x: 0, y: 1.2, z: 4, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1.5, sz: 1 };
      builder.physics3d = {
        enabled: true,
        bodyType: 'dynamic',
        shape: 'box',
        mass: 1,
        gravityScale: 1,
        restitution: 0,
        friction: 0.7,
      };
      builder.components.push({
        id: createId('cmp'),
        type: 'player_3d',
        enabled: true,
        config: { speed: 7, jumpForce: 8 },
      });

      const blockProto = createGameObject('mesh_3d', [floor, builder], {
        name: 'Bloque_Base',
        shape3d: 'box',
        color: '#f59e0b',
      });
      blockProto.tags = ['Bloque'];
      blockProto.transform3d = { x: 2.5, y: 0.75, z: 0, rx: 0, ry: 0, rz: 0, sx: 1.5, sy: 1.5, sz: 1.5 };

      const mainCam = createGameObject('camera_3d', [floor, builder], {
        name: 'Camara_Constructor',
        x3d: 0,
        y3d: 5,
        z3d: 11,
      });
      if (mainCam.camera3d) {
        mainCam.camera3d.mode = 'third_person_orbit';
        mainCam.camera3d.targetObjectId = builder.id;
        mainCam.camera3d.distance = 8.5;
      }

      baseProject.variables = [
        ...(baseProject.variables ?? []),
        { id: createId('var'), name: 'bloques_colocados', scope: 'global', type: 'number', initialValue: 0 },
        { id: createId('var'), name: 'color_bloque', scope: 'global', type: 'color', initialValue: '#f59e0b' },
        { id: createId('var'), name: 'cursor_voxel', scope: 'global', type: 'vector', initialValue: { x: 0, y: 1, z: 0 } },
        { id: createId('var'), name: 'paleta_materiales', scope: 'global', type: 'list', initialValue: ['madera', 'piedra', 'cristal'] },
      ];

      const scene: SceneData = {
        id: sceneId,
        name: 'Taller_Voxel_3D',
        kind: 'level',
        backgroundColor: '#0f172a',
        gridVisible: true,
        gridSize: 1,
        snapToGrid: true,
        activeCameraId: mainCam.id,
        lighting: {
          ambientColor: '#94a3b8',
          ambientIntensity: 0.75,
          smartBounce: true,
          bounceIntensity: 0.35,
          skyColor: '#bae6fd',
          groundColor: '#1e293b',
          sunColor: '#fff7ed',
          sunIntensity: 1.4,
          fogEnabled: false,
          fogColor: '#0f172a',
          fogNear: 18,
          fogFar: 90,
          dayNightEnabled: true,
          timeOfDay: 11,
          dayCycleSpeed: 0.04,
        },
        objects: [floor, builder, blockProto, mainCam],
        mechanics: [
          {
            id: createId('mech'),
            name: 'Subrutina Notificar Construcción',
            enabled: true,
            priority: 1,
            subroutineName: 'registrarBloque',
            trigger: { event: 'rule.subroutine', ruleName: 'registrarBloque' },
            conditions: [],
            actions: [
              { id: createId('act'), type: 'variable.add', parameters: { variable: 'bloques_colocados', amount: 1 } },
              { id: createId('act'), type: 'audio.beep', parameters: { preset: 'coin', channel: 'sfx' } },
              { id: createId('act'), type: 'ui.notify', parameters: { text: 'Bloque colocado en el mundo 3D', duration: 1.5, color: '#f59e0b' } },
            ],
          },
          {
            id: createId('mech'),
            name: 'Colocar Bloque (Tecla B)',
            enabled: true,
            priority: 10,
            trigger: { event: 'input.pressed', key: 'KeyB' },
            conditions: [],
            actions: [
              { id: createId('act'), type: 'object.spawn', parameters: { target: blockProto.id, atObjectId: builder.id } },
              { id: createId('act'), type: 'rule.call', parameters: { ruleName: 'registrarBloque', params: '' } },
            ],
          },
          {
            id: createId('mech'),
            name: 'Guardar Mundo en Ranura (Tecla G)',
            enabled: true,
            priority: 10,
            trigger: { event: 'input.pressed', key: 'KeyG' },
            conditions: [],
            actions: [
              { id: createId('act'), type: 'storage.saveSlot', parameters: { slotId: 'voxel_1' } },
              { id: createId('act'), type: 'ui.notify', parameters: { text: 'Construcción guardada en ranura voxel_1', duration: 2, color: '#22c55e' } },
            ],
          },
        ],
      };

      baseProject.scenes = [scene];
      baseProject.initialSceneId = sceneId;
      baseProject.activeSceneId = sceneId;
      return baseProject;
    }

    // Escena 3D base limpia (suelo + luz + cámara)
    const floor = createGameObject('mesh_3d', [], {
      name: 'Suelo_Base',
      shape3d: 'plane',
      color: '#1e293b',
    });
    floor.transform3d = { x: 0, y: -0.2, z: 0, rx: 0, ry: 0, rz: 0, sx: 20, sy: 0.4, sz: 20 };

    const cam = createGameObject('camera_3d', [floor], {
      name: 'Camara_Principal',
      x3d: 0,
      y3d: 6,
      z3d: 12,
    });

    const scene: SceneData = {
      id: sceneId,
      name: 'Escena_3D_01',
      kind: 'level',
      backgroundColor: input.backgroundColor,
      gridVisible: true,
      gridSize: 1,
      snapToGrid: true,
      activeCameraId: cam.id,
      lighting: {
        ambientColor: '#94a3b8',
        ambientIntensity: 0.7,
        smartBounce: true,
        bounceIntensity: 0.35,
        skyColor: '#bae6fd',
        groundColor: '#1e293b',
        sunColor: '#ffffff',
        sunIntensity: 1.35,
        fogEnabled: false,
        fogColor: input.backgroundColor,
        fogNear: 25,
        fogFar: 85,
      },
      objects: [floor, cam],
      mechanics: [],
    };
    baseProject.scenes = [scene];
    baseProject.initialSceneId = sceneId;
    baseProject.activeSceneId = sceneId;
    return baseProject;
  }

  if (input.template === 'platformer_multiscene') {
    const menuId = createId('scene');
    const level1Id = createId('scene');
    const pauseId = createId('scene');

    const title = createGameObject('text', [], {
      name: 'Titulo_Juego',
      x: Math.round(input.width / 2),
      y: Math.round(input.height * 0.34),
      width: 520,
      height: 60,
    });
    title.text = {
      text: input.name.toUpperCase(),
      fontSize: 42,
      fontFamily: 'Plus Jakarta Sans',
      color: '#f8fafc',
      fontWeight: 'bold',
      align: 'center',
    };

    const playBtn = createGameObject('ui_button', [title], {
      name: 'Boton_Jugar',
      x: Math.round(input.width / 2),
      y: Math.round(input.height * 0.56),
      width: 220,
      height: 54,
    });
    playBtn.uiButton = {
      text: 'JUGAR',
      bgColor: '#2563eb',
      hoverColor: '#3b82f6',
      textColor: '#ffffff',
      borderColor: '#93c5fd',
      borderRadius: 10,
      fontSize: 20,
      onClickAction: 'load_scene',
      targetSceneId: level1Id,
      transition: 'fadeBlack',
    };

    const menuScene: SceneData = {
      id: menuId,
      name: 'Menu_Principal',
      kind: 'main_menu',
      nextSceneId: level1Id,
      backgroundColor: input.backgroundColor,
      gridVisible: true,
      gridSize: 32,
      snapToGrid: false,
      objects: [title, playBtn],
      mechanics: [],
    };

    const floor = createGameObject('rectangle', [], {
      name: 'Suelo',
      x: Math.round(input.width / 2),
      y: input.height - 48,
      width: input.width - 80,
      height: 56,
    });
    floor.rectangle = {
      fillColor: '#1e293b',
      strokeColor: '#475569',
      strokeWidth: 2,
      cornerRadius: 6,
    };
    floor.layer = 'Ground';
    floor.components.push({ id: createId('cmp'), type: 'solid', enabled: true, config: {} });

    const player = createGameObject('rectangle', [floor], {
      name: 'Jugador',
      x: 160,
      y: input.height - 140,
      width: 48,
      height: 56,
    });
    player.rectangle = {
      fillColor: '#3b82f6',
      strokeColor: '#93c5fd',
      strokeWidth: 2,
      cornerRadius: 8,
    };
    player.layer = 'Player';
    player.components.push({
      id: createId('cmp'),
      type: 'player_platformer',
      enabled: true,
      config: { profile: 'preciso', maxSpeed: 220, acceleration: 1500, deceleration: 2100, jumpForce: 500, gravity: 1280 },
    });

    const coin = createGameObject('circle', [floor, player], {
      name: 'Moneda_01',
      x: Math.round(input.width * 0.5),
      y: input.height - 110,
      width: 32,
      height: 32,
    });
    coin.circle = { fillColor: '#fbbf24', strokeColor: '#f59e0b', strokeWidth: 2, radius: 16 };
    coin.layer = 'Collectible';
    coin.components.push({
      id: createId('cmp'),
      type: 'collectible',
      enabled: true,
      config: { points: 25 },
    });

    const pauseBtn = createGameObject('ui_button', [floor, player, coin], {
      name: 'Boton_Pausa',
      x: input.width - 90,
      y: 42,
      width: 110,
      height: 36,
    });
    pauseBtn.uiButton = {
      text: 'PAUSA',
      bgColor: '#1e293b',
      hoverColor: '#334155',
      textColor: '#e2e8f0',
      borderColor: '#475569',
      borderRadius: 6,
      fontSize: 13,
      onClickAction: 'overlay_scene',
      targetSceneId: pauseId,
      transition: 'none',
    };

    const level1Scene: SceneData = {
      id: level1Id,
      name: 'Nivel_01',
      kind: 'level',
      backgroundColor: input.backgroundColor,
      gridVisible: true,
      gridSize: 32,
      snapToGrid: false,
      cameraConfig: { followObjectId: player.id, lerp: 0.14, clampToBounds: true, worldWidth: input.width, worldHeight: input.height },
      objects: [floor, player, coin, pauseBtn],
      mechanics: [
        {
          id: createId('mech'),
          name: 'Recoger Moneda (+25 Puntos)',
          enabled: true,
          priority: 10,
          trigger: {
            event: 'collision.enter',
            sourceObjectId: player.id,
            target: coin.id,
          },
          conditions: [],
          actions: [
            { id: createId('act'), type: 'variable.add', parameters: { variable: 'puntos', amount: 25 } },
            { id: createId('act'), type: 'audio.beep', parameters: { preset: 'coin', volume: 0.85 } },
            { id: createId('act'), type: 'particles.burst', parameters: { target: coin.id, color: '#fbbf24', count: 16 } },
            { id: createId('act'), type: 'object.destroy', parameters: { target: coin.id } },
          ],
        },
        {
          id: createId('mech'),
          name: 'Abrir Pausa con Escape',
          enabled: true,
          priority: 5,
          trigger: {
            event: 'input.pressed',
            key: 'Escape',
          },
          conditions: [],
          actions: [
            { id: createId('act'), type: 'scene.overlay', parameters: { sceneId: pauseId } },
          ],
        },
      ],
    };

    const pausePanel = createGameObject('ui_panel', [], {
      name: 'Panel_Pausa',
      x: Math.round(input.width / 2),
      y: Math.round(input.height / 2),
      width: 340,
      height: 220,
    });
    const resumeBtn = createGameObject('ui_button', [pausePanel], {
      name: 'Boton_Reanudar',
      x: Math.round(input.width / 2),
      y: Math.round(input.height / 2) + 24,
      width: 180,
      height: 44,
    });
    resumeBtn.uiButton = {
      text: 'CONTINUAR',
      bgColor: '#10b981',
      hoverColor: '#34d399',
      textColor: '#052e16',
      borderColor: '#6ee7b7',
      borderRadius: 8,
      fontSize: 16,
      onClickAction: 'pop_scene',
    };

    const pauseScene: SceneData = {
      id: pauseId,
      name: 'Pausa',
      kind: 'pause',
      backgroundColor: '#09090d',
      gridVisible: false,
      gridSize: 32,
      snapToGrid: false,
      objects: [pausePanel, resumeBtn],
      mechanics: [],
    };

    baseProject.scenes = [menuScene, level1Scene, pauseScene];
    baseProject.initialSceneId = menuId;
    baseProject.activeSceneId = menuId;
    return baseProject;
  }

  if (input.template === 'topdown_adventure') {
    const sceneId = createId('scene');
    const hero = createGameObject('circle', [], {
      name: 'Explorador',
      x: Math.round(input.width / 2),
      y: Math.round(input.height / 2),
      width: 48,
      height: 48,
    });
    hero.circle = { fillColor: '#38bdf8', strokeColor: '#0284c7', strokeWidth: 3, radius: 24 };
    hero.layer = 'Player';
    hero.components.push({
      id: createId('cmp'),
      type: 'player_topdown',
      enabled: true,
      config: { profile: 'preciso', maxSpeed: 210, acceleration: 1400, deceleration: 1800 },
    });

    const gem = createGameObject('circle', [hero], {
      name: 'Orbe_Energia',
      x: Math.round(input.width * 0.72),
      y: Math.round(input.height * 0.45),
      width: 30,
      height: 30,
    });
    gem.circle = { fillColor: '#10b981', strokeColor: '#6ee7b7', strokeWidth: 2, radius: 15 };
    gem.components.push({
      id: createId('cmp'),
      type: 'collectible',
      enabled: true,
      config: { points: 50 },
    });

    const scene: SceneData = {
      id: sceneId,
      name: 'Escena_01',
      kind: 'level',
      backgroundColor: input.backgroundColor,
      gridVisible: true,
      gridSize: 32,
      snapToGrid: false,
      cameraConfig: { followObjectId: hero.id, lerp: 0.14 },
      objects: [hero, gem],
      mechanics: [
        {
          id: createId('mech'),
          name: 'Recoger Orbe de Energía (+50 Puntos)',
          enabled: true,
          priority: 10,
          trigger: {
            event: 'collision.enter',
            sourceObjectId: hero.id,
            target: gem.id,
          },
          conditions: [],
          actions: [
            { id: createId('act'), type: 'variable.add', parameters: { variable: 'puntos', amount: 50 } },
            { id: createId('act'), type: 'audio.beep', parameters: { preset: 'powerup', volume: 0.9 } },
            { id: createId('act'), type: 'particles.burst', parameters: { target: gem.id, color: '#10b981', count: 20 } },
            { id: createId('act'), type: 'object.destroy', parameters: { target: gem.id } },
          ],
        },
      ],
    };

    baseProject.scenes = [scene];
    baseProject.initialSceneId = sceneId;
    baseProject.activeSceneId = sceneId;
    return baseProject;
  }

  if (input.template === 'rpg_quests') {
    const sceneId = createId('scene');
    const hero = createGameObject('circle', [], {
      name: 'Aventurero',
      x: Math.round(input.width * 0.25),
      y: Math.round(input.height * 0.55),
      width: 44,
      height: 44,
    });
    hero.layer = 'Player';
    hero.role = 'player';
    hero.tags = ['Player'];
    hero.circle = { fillColor: '#38bdf8', strokeColor: '#0284c7', strokeWidth: 3, radius: 22 };
    hero.components.push({
      id: createId('cmp'),
      type: 'player_topdown',
      enabled: true,
      config: { profile: 'preciso', maxSpeed: 220, acceleration: 1500, deceleration: 1800 },
    });

    const npc = createGameObject('rectangle', [hero], {
      name: 'Sabio_Aldea',
      x: Math.round(input.width * 0.45),
      y: Math.round(input.height * 0.38),
      width: 46,
      height: 54,
    });
    npc.role = 'npc';
    npc.tags = ['NPC'];
    npc.rectangle = { fillColor: '#a855f7', strokeColor: '#e9d5ff', strokeWidth: 2, cornerRadius: 8 };

    const crystal = createGameObject('circle', [hero, npc], {
      name: 'Cristal_Mision',
      x: Math.round(input.width * 0.72),
      y: Math.round(input.height * 0.55),
      width: 30,
      height: 30,
    });
    crystal.tags = ['QuestItem'];
    crystal.circle = { fillColor: '#22d3ee', strokeColor: '#cffafe', strokeWidth: 2, radius: 15 };

    const shopBtn = createGameObject('ui_button', [hero, npc, crystal], {
      name: 'Btn_ComprarPocion',
      x: Math.round(input.width - 140),
      y: 68,
      width: 190,
      height: 40,
    });
    shopBtn.uiButton = {
      text: 'Comprar Poción (40 oro)',
      bgColor: '#f59e0b',
      hoverColor: '#fbbf24',
      textColor: '#1f2937',
      borderColor: '#fde68a',
      borderRadius: 8,
      fontSize: 13,
      onClickAction: 'none',
    };

    const hudText = createGameObject('text', [hero, npc, crystal, shopBtn], {
      name: 'HUD_RPG',
      x: 24,
      y: 22,
      text: 'Oro: {oro} | Puntos: {puntos}',
    });
    hudText.transform.anchorX = 0;
    hudText.transform.anchorY = 0;
    hudText.text = {
      ...(hudText.text ?? { text: '', fontFamily: 'Plus Jakarta Sans, sans-serif', fontSize: 20, fontWeight: 'bold', color: '#f8fafc', align: 'left' }),
      fontSize: 20,
      fontWeight: 'bold',
      align: 'left',
    };

    baseProject.variables = [
      ...(baseProject.variables ?? []),
      { id: createId('var'), name: 'oro', scope: 'global', type: 'number', initialValue: 80 },
      { id: createId('var'), name: 'diario_misiones', scope: 'global', type: 'list', initialValue: ['Hablar con el Sabio'] },
      {
        id: createId('var'),
        name: 'precios_tienda',
        scope: 'global',
        type: 'table',
        initialValue: [
          { item: 'pocion', precio: 40 },
          { item: 'espada', precio: 120 },
        ],
      },
      { id: createId('var'), name: 'punto_retorno', scope: 'global', type: 'vector', initialValue: { x: 320, y: 360 } },
      { id: createId('var'), name: 'aura_rpg', scope: 'global', type: 'color', initialValue: '#22d3ee' },
    ];

    baseProject.dialogues = [
      {
        id: 'dlg_sabio',
        name: 'Encargo del Sabio',
        startNodeId: 'n1',
        nodes: [
          {
            id: 'n1',
            speaker: 'Sabio Aldea',
            text: 'Trae el Cristal del Este para restaurar la torre.',
            choices: [
              { id: 'c1', text: 'Acepto la misión', nextNodeId: null },
              { id: 'c2', text: 'Volveré luego', nextNodeId: null },
            ],
          },
        ],
      },
    ];

    const scene: SceneData = {
      id: sceneId,
      name: 'Aldea_RPG',
      kind: 'level',
      backgroundColor: '#111827',
      gridVisible: true,
      gridSize: 32,
      snapToGrid: false,
      cameraConfig: {
        followObjectId: hero.id,
        lerp: 0.14,
        clampToBounds: true,
        worldMinX: 0,
        worldMinY: 0,
        worldWidth: input.width,
        worldHeight: input.height,
      },
      objects: [hero, npc, crystal, shopBtn, hudText],
      mechanics: [
        {
          id: createId('mech'),
          name: 'Iniciar Misión Principal al Comenzar',
          enabled: true,
          priority: 10,
          executionMode: 'once',
          trigger: { event: 'scene.start' },
          conditions: [],
          actions: [
            { id: createId('act'), type: 'quest.start', parameters: { questId: 'buscar_cristal', title: 'Recuperar el Cristal', goal: 1 } },
            { id: createId('act'), type: 'ui.notify', parameters: { text: 'Misión activa: Habla con el Sabio o busca el Cristal', duration: 3, color: '#38bdf8' } },
          ],
        },
        {
          id: createId('mech'),
          name: 'Hablar con el Sabio (Colisión)',
          enabled: true,
          priority: 9,
          executionMode: 'cooldown',
          cooldownSec: 4,
          trigger: { event: 'collision.enter', sourceObjectId: hero.id, target: npc.id },
          conditions: [],
          actions: [{ id: createId('act'), type: 'dialogue.start', parameters: { dialogueId: 'dlg_sabio' } }],
        },
        {
          id: createId('mech'),
          name: 'Recoger Cristal y Completar Misión',
          enabled: true,
          priority: 10,
          trigger: { event: 'collision.enter', sourceObjectId: hero.id, target: crystal.id },
          conditions: [{ id: createId('cond'), type: 'object.visible', target: crystal.id, value: true }],
          actions: [
            { id: createId('act'), type: 'inventory.addItem', parameters: { itemId: 'cristal_luz', amount: 1 } },
            { id: createId('act'), type: 'quest.update', parameters: { questId: 'buscar_cristal', delta: 1 } },
            { id: createId('act'), type: 'quest.complete', parameters: { questId: 'buscar_cristal' } },
            { id: createId('act'), type: 'variable.add', parameters: { variable: 'puntos', amount: 150 } },
            { id: createId('act'), type: 'object.hide', parameters: { target: crystal.id } },
            { id: createId('act'), type: 'ui.notify', parameters: { text: '¡Misión completada! +150 pts', duration: 2.5, color: '#22c55e' } },
          ],
        },
        {
          id: createId('mech'),
          name: 'Tienda: Comprar Poción (SI / ELSE)',
          enabled: true,
          priority: 10,
          trigger: { event: 'ui.click', target: shopBtn.id },
          conditions: [{ id: createId('cond'), type: 'variable.compare', variable: 'oro', operator: '>=', value: 40 }],
          actions: [
            { id: createId('act'), type: 'economy.buy', parameters: { itemId: 'pocion_vida', price: 40, currencyVar: 'oro' } },
            { id: createId('act'), type: 'audio.beep', parameters: { preset: 'coin', channel: 'sfx' } },
            { id: createId('act'), type: 'ui.notify', parameters: { text: '¡Compraste una Poción de Vida!', duration: 2, color: '#eab308' } },
          ],
          elseActions: [
            { id: createId('act'), type: 'audio.beep', parameters: { preset: 'hit', channel: 'sfx' } },
            { id: createId('act'), type: 'ui.notify', parameters: { text: 'Necesitas 40 de oro', duration: 1.8, color: '#ef4444' } },
          ],
        },
      ],
    };

    baseProject.scenes = [scene];
    baseProject.initialSceneId = sceneId;
    baseProject.activeSceneId = sceneId;
    return baseProject;
  }

  if (input.template === 'rhythm_beat') {
    const sceneId = createId('scene');
    const targetZone = createGameObject('circle', [], {
      name: 'Zona_Ritmo',
      x: Math.round(input.width / 2),
      y: Math.round(input.height * 0.65),
      width: 96,
      height: 96,
    });
    targetZone.circle = { fillColor: '#ec4899', strokeColor: '#fbcfe8', strokeWidth: 4, radius: 48 };

    const noteMarker = createGameObject('circle', [targetZone], {
      name: 'Nota_Pulso',
      x: Math.round(input.width / 2),
      y: Math.round(input.height * 0.28),
      width: 56,
      height: 56,
    });
    noteMarker.circle = { fillColor: '#38bdf8', strokeColor: '#e0f2fe', strokeWidth: 3, radius: 28 };

    const hudScore = createGameObject('text', [targetZone, noteMarker], {
      name: 'HUD_Ritmo',
      x: 24,
      y: 24,
      text: 'Puntos: {puntos} | Combo: {combo} | Compás: {compas}',
    });
    hudScore.transform.anchorX = 0;
    hudScore.transform.anchorY = 0;
    hudScore.text = {
      ...(hudScore.text ?? { text: '', fontFamily: 'Plus Jakarta Sans, sans-serif', fontSize: 20, fontWeight: 'bold', color: '#f8fafc', align: 'left' }),
      fontSize: 20,
      fontWeight: 'bold',
      align: 'left',
    };

    baseProject.variables = [
      ...(baseProject.variables ?? []),
      { id: createId('var'), name: 'combo', scope: 'global', type: 'number', initialValue: 0 },
      { id: createId('var'), name: 'compas', scope: 'global', type: 'number', initialValue: 0 },
      { id: createId('var'), name: 'en_ventana_ritmo', scope: 'global', type: 'boolean', initialValue: false },
    ];

    const scene: SceneData = {
      id: sceneId,
      name: 'Pista_Ritmo_120BPM',
      kind: 'level',
      backgroundColor: '#0f0a1e',
      gridVisible: false,
      gridSize: 32,
      snapToGrid: false,
      objects: [targetZone, noteMarker, hudScore],
      mechanics: [
        {
          id: createId('mech'),
          name: 'Pulso de Compás (120 BPM)',
          enabled: true,
          priority: 10,
          trigger: { event: 'music.beat', bpm: 120 },
          conditions: [],
          actions: [
            { id: createId('act'), type: 'variable.add', parameters: { variable: 'compas', amount: 1 } },
            { id: createId('act'), type: 'variable.set', parameters: { variable: 'en_ventana_ritmo', value: true } },
            { id: createId('act'), type: 'object.flash', parameters: { target: targetZone.id, color: '#f472b6', duration: 0.14 } },
            { id: createId('act'), type: 'audio.beep', parameters: { preset: 'coin', channel: 'sfx', pitch: 1.3 } },
            { id: createId('act'), type: 'wait', parameters: { seconds: 0.25 } },
            { id: createId('act'), type: 'variable.set', parameters: { variable: 'en_ventana_ritmo', value: false } },
          ],
        },
        {
          id: createId('mech'),
          name: 'Acertar Nota con Espacio (SI / ELSE)',
          enabled: true,
          priority: 12,
          trigger: { event: 'input.pressed', key: 'Space' },
          conditions: [{ id: createId('cond'), type: 'boolean', variable: 'en_ventana_ritmo', value: true }],
          actions: [
            { id: createId('act'), type: 'variable.add', parameters: { variable: 'combo', amount: 1 } },
            { id: createId('act'), type: 'variable.add', parameters: { variable: 'puntos', amount: 100 } },
            { id: createId('act'), type: 'particles.burst', parameters: { target: targetZone.id, color: '#38bdf8', count: 22 } },
            { id: createId('act'), type: 'ui.notify', parameters: { text: '¡PERFECTO!', duration: 0.7, color: '#38bdf8' } },
          ],
          elseActions: [
            { id: createId('act'), type: 'variable.set', parameters: { variable: 'combo', value: 0 } },
            { id: createId('act'), type: 'audio.beep', parameters: { preset: 'hit', channel: 'sfx' } },
            { id: createId('act'), type: 'ui.notify', parameters: { text: 'Fallo de ritmo', duration: 0.7, color: '#f43f5e' } },
          ],
        },
      ],
    };

    baseProject.scenes = [scene];
    baseProject.initialSceneId = sceneId;
    baseProject.activeSceneId = sceneId;
    return baseProject;
  }

  if (input.template === 'tycoon_idle') {
    const sceneId = createId('scene');
    const generatorBox = createGameObject('rectangle', [], {
      name: 'Maquina_Generadora',
      x: Math.round(input.width * 0.5),
      y: Math.round(input.height * 0.42),
      width: 140,
      height: 110,
    });
    generatorBox.rectangle = { fillColor: '#f59e0b', strokeColor: '#fef3c7', strokeWidth: 3, cornerRadius: 14 };

    const clickBtn = createGameObject('ui_button', [generatorBox], {
      name: 'Btn_Producir',
      x: Math.round(input.width * 0.35),
      y: Math.round(input.height * 0.72),
      width: 210,
      height: 50,
    });
    clickBtn.uiButton = {
      text: 'Producir Monedas (+10)',
      bgColor: '#10b981',
      hoverColor: '#34d399',
      textColor: '#052e16',
      borderColor: '#6ee7b7',
      borderRadius: 10,
      fontSize: 14,
      onClickAction: 'none',
    };

    const upgradeBtn = createGameObject('ui_button', [generatorBox, clickBtn], {
      name: 'Btn_Mejorar',
      x: Math.round(input.width * 0.65),
      y: Math.round(input.height * 0.72),
      width: 220,
      height: 50,
    });
    upgradeBtn.uiButton = {
      text: 'Mejorar Fábrica (50 oro)',
      bgColor: '#3b82f6',
      hoverColor: '#60a5fa',
      textColor: '#ffffff',
      borderColor: '#93c5fd',
      borderRadius: 10,
      fontSize: 14,
      onClickAction: 'none',
    };

    const hud = createGameObject('text', [generatorBox, clickBtn, upgradeBtn], {
      name: 'HUD_Tycoon',
      x: 24,
      y: 22,
      text: 'Oro: {oro} | Nivel Fábrica: {nivel_fabrica}',
    });
    hud.transform.anchorX = 0;
    hud.transform.anchorY = 0;
    hud.text = {
      ...(hud.text ?? { text: '', fontFamily: 'Plus Jakarta Sans, sans-serif', fontSize: 20, fontWeight: 'bold', color: '#f8fafc', align: 'left' }),
      fontSize: 20,
      fontWeight: 'bold',
      align: 'left',
    };

    baseProject.variables = [
      ...(baseProject.variables ?? []),
      { id: createId('var'), name: 'oro', scope: 'global', type: 'number', initialValue: 25 },
      { id: createId('var'), name: 'nivel_fabrica', scope: 'global', type: 'number', initialValue: 1 },
      {
        id: createId('var'),
        name: 'costes_mejora',
        scope: 'global',
        type: 'table',
        initialValue: [
          { mejora: 'nivel2', coste: 50 },
          { mejora: 'nivel3', coste: 150 },
        ],
      },
    ];

    const scene: SceneData = {
      id: sceneId,
      name: 'Fabrica_Tycoon',
      kind: 'level',
      backgroundColor: '#0c1220',
      gridVisible: true,
      gridSize: 32,
      snapToGrid: false,
      objects: [generatorBox, clickBtn, upgradeBtn, hud],
      mechanics: [
        {
          id: createId('mech'),
          name: 'Ingreso Pasivo Automático cada 2s',
          enabled: true,
          priority: 10,
          trigger: { event: 'timer.elapsed', intervalSec: 2 },
          conditions: [],
          actions: [
            { id: createId('act'), type: 'variable.add', parameters: { variable: 'oro', amount: 5 } },
            { id: createId('act'), type: 'particles.burst', parameters: { target: generatorBox.id, color: '#facc15', count: 8 } },
          ],
        },
        {
          id: createId('mech'),
          name: 'Producción Manual al Clic',
          enabled: true,
          priority: 11,
          trigger: { event: 'ui.click', target: clickBtn.id },
          conditions: [],
          actions: [
            { id: createId('act'), type: 'variable.add', parameters: { variable: 'oro', amount: 10 } },
            { id: createId('act'), type: 'audio.beep', parameters: { preset: 'coin', channel: 'sfx' } },
          ],
        },
        {
          id: createId('mech'),
          name: 'Comprar Mejora de Fábrica (SI / ELSE)',
          enabled: true,
          priority: 12,
          trigger: { event: 'ui.click', target: upgradeBtn.id },
          conditions: [{ id: createId('cond'), type: 'variable.compare', variable: 'oro', operator: '>=', value: 50 }],
          actions: [
            { id: createId('act'), type: 'economy.buy', parameters: { itemId: 'mejora_fabrica', price: 50, currencyVar: 'oro' } },
            { id: createId('act'), type: 'variable.add', parameters: { variable: 'nivel_fabrica', amount: 1 } },
            { id: createId('act'), type: 'storage.saveSlot', parameters: { slotId: 'tycoon_1' } },
            { id: createId('act'), type: 'ui.notify', parameters: { text: '¡Fábrica mejorada y autoguardada!', duration: 2, color: '#22c55e' } },
          ],
          elseActions: [
            { id: createId('act'), type: 'ui.notify', parameters: { text: 'Falta oro (50 requeridos)', duration: 1.5, color: '#ef4444' } },
          ],
        },
      ],
    };

    baseProject.scenes = [scene];
    baseProject.initialSceneId = sceneId;
    baseProject.activeSceneId = sceneId;
    return baseProject;
  }

  if (input.template === 'roguelike_dungeon') {
    const sceneId = createId('scene');
    const hero = createGameObject('circle', [], {
      name: 'Heroe_Mazmorra',
      x: Math.round(input.width * 0.3),
      y: Math.round(input.height * 0.5),
      width: 40,
      height: 40,
    });
    hero.layer = 'Player';
    hero.role = 'player';
    hero.tags = ['Player'];
    hero.circle = { fillColor: '#38bdf8', strokeColor: '#bae6fd', strokeWidth: 3, radius: 20 };
    hero.components.push({
      id: createId('cmp'),
      type: 'player_topdown',
      enabled: true,
      config: { profile: 'preciso', maxSpeed: 230, acceleration: 1600, deceleration: 1900 },
    });

    const slime = createGameObject('circle', [hero], {
      name: 'Slime_Mazmorra',
      x: Math.round(input.width * 0.72),
      y: Math.round(input.height * 0.5),
      width: 36,
      height: 36,
    });
    slime.layer = 'Enemy';
    slime.tags = ['Enemy'];
    slime.circle = { fillColor: '#ef4444', strokeColor: '#fecaca', strokeWidth: 2, radius: 18 };
    slime.components.push({
      id: createId('cmp'),
      type: 'chase_player',
      enabled: true,
      config: { speed: 95, detectionRadius: 420 },
    });

    const hud = createGameObject('text', [hero, slime], {
      name: 'HUD_Roguelike',
      x: 24,
      y: 22,
      text: 'Salud: {salud} | Piso: {piso} | Bajas: {puntos}',
    });
    hud.transform.anchorX = 0;
    hud.transform.anchorY = 0;
    hud.text = {
      ...(hud.text ?? { text: '', fontFamily: 'Plus Jakarta Sans, sans-serif', fontSize: 20, fontWeight: 'bold', color: '#f8fafc', align: 'left' }),
      fontSize: 20,
      fontWeight: 'bold',
      align: 'left',
    };

    baseProject.variables = [
      ...(baseProject.variables ?? []),
      { id: createId('var'), name: 'piso', scope: 'global', type: 'number', initialValue: 1 },
      { id: createId('var'), name: 'mapaMazmorra', scope: 'global', type: 'list', initialValue: [] },
    ];

    const scene: SceneData = {
      id: sceneId,
      name: 'Mazmorra_Procedural',
      kind: 'level',
      backgroundColor: '#130d18',
      gridVisible: true,
      gridSize: 32,
      snapToGrid: false,
      cameraConfig: {
        followObjectId: hero.id,
        lerp: 0.14,
        clampToBounds: true,
        worldMinX: 0,
        worldMinY: 0,
        worldWidth: input.width,
        worldHeight: input.height,
      },
      objects: [hero, slime, hud],
      mechanics: [
        {
          id: createId('mech'),
          name: 'Generar Semilla de Mazmorra al Iniciar',
          enabled: true,
          priority: 10,
          executionMode: 'once',
          trigger: { event: 'scene.start' },
          conditions: [],
          actions: [
            { id: createId('act'), type: 'world.generateProcedural', parameters: { seed: '777', cols: 16, rows: 10, outputVar: 'mapaMazmorra' } },
            { id: createId('act'), type: 'ui.notify', parameters: { text: 'Mazmorra procedural generada', duration: 2, color: '#a855f7' } },
          ],
        },
        {
          id: createId('mech'),
          name: 'Disparo Arcano (Espacio, Cooldown 0.3s)',
          enabled: true,
          priority: 12,
          executionMode: 'cooldown',
          cooldownSec: 0.3,
          trigger: { event: 'input.pressed', key: 'Space' },
          conditions: [],
          actions: [
            { id: createId('act'), type: 'combat.shoot', parameters: { target: hero.id, speed: 500, damage: 25, angle: 0 } },
            { id: createId('act'), type: 'audio.beep', parameters: { preset: 'laser', channel: 'sfx' } },
          ],
        },
        {
          id: createId('mech'),
          name: 'Oleada de Slimes cada 6s',
          enabled: true,
          priority: 8,
          trigger: { event: 'timer.elapsed', intervalSec: 6 },
          conditions: [],
          actions: [
            { id: createId('act'), type: 'world.spawnWave', parameters: { target: slime.id, count: 2, waveNumber: 1, radius: 220 } },
          ],
        },
        {
          id: createId('mech'),
          name: 'Derrota si Salud <= 0',
          enabled: true,
          priority: 20,
          executionMode: 'once',
          trigger: { event: 'health.zero', target: hero.id },
          conditions: [],
          actions: [{ id: createId('act'), type: 'game.defeat', parameters: { message: 'Caíste en la mazmorra' } }],
        },
      ],
    };

    baseProject.scenes = [scene];
    baseProject.initialSceneId = sceneId;
    baseProject.activeSceneId = sceneId;
    return baseProject;
  }

  if (input.template === 'tower_defense') {
    const sceneId = createId('scene');
    const baseCore = createGameObject('rectangle', [], {
      name: 'Nucleo_Aliado',
      x: Math.round(input.width * 0.85),
      y: Math.round(input.height * 0.5),
      width: 64,
      height: 96,
    });
    baseCore.layer = 'Player';
    baseCore.rectangle = { fillColor: '#10b981', strokeColor: '#a7f3d0', strokeWidth: 3, cornerRadius: 10 };

    const tower = createGameObject('circle', [baseCore], {
      name: 'Torre_Centinela',
      x: Math.round(input.width * 0.45),
      y: Math.round(input.height * 0.35),
      width: 52,
      height: 52,
    });
    tower.circle = { fillColor: '#38bdf8', strokeColor: '#e0f2fe', strokeWidth: 3, radius: 26 };

    const invader = createGameObject('rectangle', [baseCore, tower], {
      name: 'Invasor',
      x: Math.round(input.width * 0.14),
      y: Math.round(input.height * 0.5),
      width: 36,
      height: 36,
    });
    invader.layer = 'Enemy';
    invader.tags = ['Enemy'];
    invader.rectangle = { fillColor: '#f43f5e', strokeColor: '#fecdd3', strokeWidth: 2, cornerRadius: 6 };
    invader.components.push({
      id: createId('cmp'),
      type: 'chase_player',
      enabled: true,
      config: { speed: 75, detectionRadius: 1200 },
    });

    const upgradeTowerBtn = createGameObject('ui_button', [baseCore, tower, invader], {
      name: 'Btn_MejorarTorre',
      x: 150,
      y: 74,
      width: 210,
      height: 40,
    });
    upgradeTowerBtn.uiButton = {
      text: 'Mejorar Torre (50 oro)',
      bgColor: '#0284c7',
      hoverColor: '#0ea5e9',
      textColor: '#ffffff',
      borderColor: '#7dd3fc',
      borderRadius: 8,
      fontSize: 13,
      onClickAction: 'none',
    };

    const hud = createGameObject('text', [baseCore, tower, invader, upgradeTowerBtn], {
      name: 'HUD_TD',
      x: 24,
      y: 22,
      text: 'Base: {salud}% | Oro: {oro} | Oleada: {oleada}',
    });
    hud.transform.anchorX = 0;
    hud.transform.anchorY = 0;
    hud.text = {
      ...(hud.text ?? { text: '', fontFamily: 'Plus Jakarta Sans, sans-serif', fontSize: 20, fontWeight: 'bold', color: '#f8fafc', align: 'left' }),
      fontSize: 20,
      fontWeight: 'bold',
      align: 'left',
    };

    baseProject.variables = [
      ...(baseProject.variables ?? []),
      { id: createId('var'), name: 'oro', scope: 'global', type: 'number', initialValue: 60 },
      { id: createId('var'), name: 'oleada', scope: 'global', type: 'number', initialValue: 1 },
      { id: createId('var'), name: 'nivel_torre', scope: 'global', type: 'number', initialValue: 1 },
    ];

    const scene: SceneData = {
      id: sceneId,
      name: 'Defensa_Torres',
      kind: 'level',
      backgroundColor: '#0f172a',
      gridVisible: true,
      gridSize: 32,
      snapToGrid: false,
      objects: [baseCore, tower, invader, upgradeTowerBtn, hud],
      mechanics: [
        {
          id: createId('mech'),
          name: 'Torre Dispara Automáticamente cada 1.2s',
          enabled: true,
          priority: 10,
          trigger: { event: 'timer.elapsed', intervalSec: 1.2 },
          conditions: [],
          actions: [
            { id: createId('act'), type: 'object.rotateToward', parameters: { target: tower.id, lookAtTarget: invader.id } },
            { id: createId('act'), type: 'combat.shoot', parameters: { target: tower.id, speed: 460, damage: 25, angle: 0 } },
          ],
        },
        {
          id: createId('mech'),
          name: 'Invocar Oleada cada 8s',
          enabled: true,
          priority: 8,
          trigger: { event: 'timer.elapsed', intervalSec: 8 },
          conditions: [],
          actions: [
            { id: createId('act'), type: 'world.spawnWave', parameters: { target: invader.id, count: 3, waveNumber: 1, radius: 180 } },
            { id: createId('act'), type: 'variable.add', parameters: { variable: 'oleada', amount: 1 } },
          ],
        },
        {
          id: createId('mech'),
          name: 'Mejorar Torre con Oro (SI / ELSE)',
          enabled: true,
          priority: 12,
          trigger: { event: 'ui.click', target: upgradeTowerBtn.id },
          conditions: [{ id: createId('cond'), type: 'variable.compare', variable: 'oro', operator: '>=', value: 50 }],
          actions: [
            { id: createId('act'), type: 'economy.buy', parameters: { itemId: 'nivel_torre', price: 50, currencyVar: 'oro' } },
            { id: createId('act'), type: 'variable.add', parameters: { variable: 'nivel_torre', amount: 1 } },
            { id: createId('act'), type: 'ui.notify', parameters: { text: '¡Torre mejorada!', duration: 2, color: '#38bdf8' } },
          ],
          elseActions: [
            { id: createId('act'), type: 'ui.notify', parameters: { text: 'Oro insuficiente (50 requeridos)', duration: 1.5, color: '#f43f5e' } },
          ],
        },
        {
          id: createId('mech'),
          name: 'Invasores Avanzan hacia el Núcleo',
          enabled: true,
          priority: 11,
          trigger: { event: 'tick' },
          conditions: [],
          actions: [
            {
              id: createId('act'),
              type: 'flow.forEach',
              parameters: { tag: 'Enemy' },
              children: [
                {
                  id: createId('act'),
                  type: 'ai.moveTo',
                  parameters: { x: baseCore.transform.x, y: baseCore.transform.y, speed: 75 },
                },
              ],
            },
          ],
        },
        {
          id: createId('mech'),
          name: 'Invasor Daña el Núcleo al Llegar',
          enabled: true,
          priority: 12,
          trigger: { event: 'collision.enter', sourceObjectId: baseCore.id, target: invader.id },
          conditions: [],
          actions: [
            { id: createId('act'), type: 'health.damage', parameters: { target: baseCore.id, amount: 15 } },
            { id: createId('act'), type: 'ui.notify', parameters: { text: '¡El núcleo sufrió daño!', duration: 1.5, color: '#f43f5e' } },
          ],
        },
      ],
    };

    baseProject.scenes = [scene];
    baseProject.initialSceneId = sceneId;
    baseProject.activeSceneId = sceneId;
    return baseProject;
  }

  // Plantilla por defecto: estrictamente 1 única escena inicial vacía (Escena_01)
  const sceneId = createId('scene');
  baseProject.scenes = [
    {
      id: sceneId,
      name: 'Escena_01',
      kind: 'level',
      backgroundColor: input.backgroundColor,
      gridVisible: true,
      gridSize: 32,
      snapToGrid: false,
      objects: [],
      mechanics: [],
    },
  ];
  baseProject.initialSceneId = sceneId;
  baseProject.activeSceneId = sceneId;
  return baseProject;
}
