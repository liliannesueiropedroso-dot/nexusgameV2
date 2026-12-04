import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createGameObject } from '../objects/factory';
import type { SceneData } from '../core/types';
import type { NexusScriptAsset } from '../../project/models/project';
import {
  getHibernationMask,
  isObjectEffectivelyVisible,
  sanitizeCameraPose3D,
  shouldResizeWebGLBuffer,
} from '../runtime/visibilityHibernation';
import { createSimulation3DState } from '../physics3d/physics3d';
import { createSimulationState, stepSimulation } from '../runtime/stepGameSimulation';
import {
  attachChildToBoneCompensated,
  computeBoneRigCompensationFromScales,
  detachFromBoneCompensator,
} from '../three3d/boneSocketUtils';
import {
  buildEquipmentTemplatePreviewGroup,
  buildEquipmentTemplateSceneObjects,
  EQUIPMENT_TEMPLATES,
} from '../three3d/equipmentTemplates';
import { generateNexusRuntimeJs } from '../../export/html5/runtimeTemplate';
import { generateNexus3DRuntimeJs } from '../../export/html5/threeRuntimeTemplate';

function make3DTestScene(objects: SceneData['objects']): SceneData {
  return {
    id: 'sc-3d',
    name: 'Escena 3D Test',
    kind: 'level',
    backgroundColor: '#0f172a',
    gridVisible: true,
    gridSize: 32,
    snapToGrid: false,
    objects,
    mechanics: [],
  };
}

function make2DTestScene(objects: SceneData['objects']): SceneData {
  return {
    id: 'sc-2d',
    name: 'Escena 2D Test',
    kind: 'level',
    backgroundColor: '#0f172a',
    gridVisible: true,
    gridSize: 32,
    snapToGrid: false,
    objects,
    mechanics: [],
  };
}

test('isObjectEffectivelyVisible hereda visibilidad del contenedor padre y protege contra ciclos', () => {
  const folder = createGameObject('container', [], { name: 'CarpetaSecretos' });
  folder.visible = false;
  const child = createGameObject('mesh_3d', [folder], { name: 'EspadaOculta' });
  child.visible = true;
  child.parentId = folder.id;

  const map = new Map([
    [folder.id, folder],
    [child.id, child],
  ]);

  assert.equal(isObjectEffectivelyVisible(folder, map), false);
  assert.equal(isObjectEffectivelyVisible(child, map), false);
  assert.deepEqual(getHibernationMask(false), {
    hibernated: true,
    skipRender: true,
    skipPhysics: true,
    skipAi: true,
    skipScripts: true,
    skipAnimation: true,
    skipParticles: true,
    skipLights: true,
    skipAudioUpdates: true,
  });

  folder.visible = true;
  assert.equal(isObjectEffectivelyVisible(child, map), true);
  assert.equal(getHibernationMask(true).hibernated, false);

  // Ciclo parentId mutuo no debe colgar
  folder.parentId = child.id;
  assert.equal(isObjectEffectivelyVisible(child, map), true);
});

test('shouldResizeWebGLBuffer y sanitizeCameraPose3D previenen parpadeos negros', () => {
  assert.equal(shouldResizeWebGLBuffer(1280, 720, 1, 1280, 720, 1), false);
  assert.equal(shouldResizeWebGLBuffer(1280, 720, 1, 1280.4, 719.6, 1.01), false);
  assert.equal(shouldResizeWebGLBuffer(1280, 720, 1, 1281, 720, 1), true);
  assert.equal(shouldResizeWebGLBuffer(1280, 720, 1, 1280, 720, 2), true);

  const corrupted = sanitizeCameraPose3D({
    posX: Number.NaN,
    posY: Number.POSITIVE_INFINITY,
    posZ: 5,
    lookAtX: 0,
    lookAtY: 6.5,
    lookAtZ: 5,
    fov: 999,
  });
  assert.equal(Number.isFinite(corrupted.posX), true);
  assert.equal(Number.isFinite(corrupted.posY), true);
  assert.equal(corrupted.fov, 130);
  const dist = Math.hypot(
    corrupted.lookAtX - corrupted.posX,
    corrupted.lookAtY - corrupted.posY,
    corrupted.lookAtZ - corrupted.posZ
  );
  assert.ok(dist >= 0.025);
});

test('Hibernación cero-recursos en 3D suspende física y scripts mientras está oculto y despierta con show()', () => {
  const sleeper = createGameObject('mesh_3d', [], {
    name: 'CofreSecreto',
    x3d: 0,
    y3d: 10,
    z3d: 0,
  });
  sleeper.visible = false;
  sleeper.physics3d = {
    enabled: true,
    bodyType: 'dynamic',
    shape: 'box',
    isTrigger: false,
    mass: 1,
    gravityScale: 1,
    friction: 0.5,
    restitution: 0,
  };

  const scriptAsset: NexusScriptAsset = {
    id: 'scr-hib3d',
    name: 'TickSleeper',
    kind: 'script',
    code: `
      export function onStart(obj, nexus) {
        nexus.vars.set('starts', Number(nexus.vars.get('starts') || 0) + 1);
      }
      export function onUpdate(obj, dt, nexus) {
        nexus.vars.set('ticks', Number(nexus.vars.get('ticks') || 0) + 1);
      }
    `,
    updatedAt: Date.now(),
  };
  sleeper.scriptBindings = [{ id: 'bind-hib3d', scriptId: scriptAsset.id, enabled: true }];

  const scene = make3DTestScene([sleeper]);
  const sim = createSimulation3DState(scene, [scriptAsset]);

  for (let i = 0; i < 10; i++) {
    sim.step({ dt: 1 / 60, heldKeys: new Set(), justPressedKeys: new Set() });
  }
  const st = sim.objects.find((o) => o.id === sleeper.id)!;
  assert.equal(st.t3.y, 10, 'Objeto oculto no debe caer ni simular gravedad');
  assert.equal(sim.variables.get('starts') ?? 0, 0, 'onStart debe diferirse mientras está oculto');
  assert.equal(sim.variables.get('ticks') ?? 0, 0, 'onUpdate no debe consumir CPU mientras está oculto');

  // Despertar vía API nexus.show(...)
  sim.getApi().show('CofreSecreto');
  for (let i = 0; i < 5; i++) {
    sim.step({ dt: 1 / 60, heldKeys: new Set(), justPressedKeys: new Set() });
  }
  assert.equal(st.visible, true);
  assert.equal(sim.variables.get('starts'), 1, 'onStart debe ejecutarse exactamente una vez al despertar');
  assert.equal(sim.variables.get('ticks'), 5, 'onUpdate debe ejecutarse tras mostrar');
  assert.ok(st.t3.y < 10, 'La física 3D debe activarse tras despertar');
});

test('Hibernación cero-recursos en 2D suspende física y scripts mientras está oculto y despierta al mostrar', () => {
  const actor = createGameObject('sprite', [], { name: 'JefeOculto', x: 200, y: 100 });
  actor.visible = false;
  actor.components.push({
    id: 'comp-plat',
    type: 'player_platformer',
    enabled: true,
    config: { moveSpeed: 220, jumpForce: 450, gravityScale: 1 },
  });
  actor.rigidbody = {
    bodyType: 'dynamic',
    mass: 1,
    linearDamping: 0.05,
    gravityScale: 1,
    restitution: 0,
    fixedRotation: true,
  };

  const scriptAsset: NexusScriptAsset = {
    id: 'scr-hib2d',
    name: 'TickSleeper2D',
    kind: 'script',
    code: `
      export function onStart(obj, nexus) {
        nexus.vars.set('starts2d', Number(nexus.vars.get('starts2d') || 0) + 1);
      }
      export function onUpdate(obj, dt, nexus) {
        nexus.vars.set('ticks2d', Number(nexus.vars.get('ticks2d') || 0) + 1);
      }
    `,
    updatedAt: Date.now(),
  };
  actor.scriptBindings = [{ id: 'bind-hib2d', scriptId: scriptAsset.id, enabled: true }];

  const scene = make2DTestScene([actor]);
  const sim = createSimulationState(scene, [], { scripts: [scriptAsset] });
  const input = {
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
    pressedKeys: new Set<string>(),
    justPressedKeys: new Set<string>(),
    justReleasedKeys: new Set<string>(),
    mouseButtons: new Set<number>(),
    pointerX: 0,
    pointerY: 0,
  };

  for (let i = 0; i < 8; i++) {
    stepSimulation(sim, 1 / 60, input);
  }
  const st = sim.scene.objects.find((o) => o.id === actor.id)!;
  assert.equal(st.transform.y, 100, 'Objeto 2D oculto no debe aplicar gravedad');
  assert.equal(sim.variables.get('starts2d') ?? 0, 0);
  assert.equal(sim.variables.get('ticks2d') ?? 0, 0);

  st.visible = true;
  for (let i = 0; i < 4; i++) {
    stepSimulation(sim, 1 / 60, input);
  }
  assert.equal(sim.variables.get('starts2d'), 1);
  assert.equal(sim.variables.get('ticks2d'), 4);
  assert.ok(st.transform.y > 100, 'Al mostrarse en 2D debe retomar gravedad y simulación');
});

test('attachChildToBoneCompensated compensa esqueletos Mixamo (0.00555) y preserva escala del personaje', () => {
  const comp = computeBoneRigCompensationFromScales(
    { x: 1, y: 1, z: 1 },
    { x: 0.00555, y: 0.00555, z: 0.00555 }
  );
  assert.ok(Math.abs(comp.x - 1 / 0.00555) < 0.01);

  const charOuter = new THREE.Group();
  charOuter.scale.set(2, 2, 2); // Personaje escalado 2x en escena
  const rawArmature = new THREE.Group();
  rawArmature.scale.set(0.00555, 0.00555, 0.00555); // Rig interno comprimido
  const handBone = new THREE.Bone();
  handBone.name = 'mixamorigRightHand';
  rawArmature.add(handBone);
  charOuter.add(rawArmature);

  const palo = new THREE.Group();
  palo.name = 'palo';

  const compGroup = attachChildToBoneCompensated(
    charOuter,
    handBone,
    palo,
    { sx: 1, sy: 1, sz: 1 },
    {
      parentObjectId: 'player',
      boneName: 'mixamorigRightHand',
      slotPreset: 'right_hand',
      offsetX: 0,
      offsetY: 0.05,
      offsetZ: 0.06,
      rotX: 90,
      rotY: 0,
      rotZ: 0,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1,
    }
  );

  palo.updateMatrixWorld(true);
  const worldScale = new THREE.Vector3();
  palo.getWorldScale(worldScale);
  // Con personaje en 2x, el arma debe quedar exactamente en 2x (y NO 0.011x ni 180x)
  assert.ok(Math.abs(worldScale.x - 2) < 0.01);
  assert.ok(Math.abs(worldScale.y - 2) < 0.01);
  assert.ok(Math.abs(worldScale.z - 2) < 0.01);
  assert.equal(compGroup.userData.isBoneRigCompensator, true);

  detachFromBoneCompensator(palo);
  assert.equal(handBone.children.length, 0);
});

test('EQUIPMENT_TEMPLATES genera geometrías Three.js y objetos de escena multi-pieza coherentes', () => {
  for (const tpl of EQUIPMENT_TEMPLATES) {
    const previewGrp = buildEquipmentTemplatePreviewGroup(tpl.id);
    assert.equal(previewGrp.children.length, tpl.parts.length);

    const { rootObject, createdObjects } = buildEquipmentTemplateSceneObjects(tpl.id, []);
    assert.equal(rootObject.type, 'container');
    assert.equal(createdObjects.length, tpl.parts.length + 1);
    const children = createdObjects.filter((o) => o.parentId === rootObject.id);
    assert.equal(children.length, tpl.parts.length);
  }
});

test('Runtimes HTML5 exportados (2D y 3D) compilan sin errores sintácticos e incluyen hibernación y compensador de huesos', () => {
  const opts = {
    portal: 'web' as const,
    scaleMode: 'letterbox' as const,
    touchControls: true,
    showFullscreenButton: true,
  };
  const js2d = generateNexusRuntimeJs(opts);
  assert.doesNotThrow(() => new Function(js2d));
  assert.ok(js2d.includes('isWorldVisible2D'));
  assert.ok(js2d.includes('show:'));

  const js3d = generateNexus3DRuntimeJs(opts);
  assert.doesNotThrow(() => new Function(js3d));
  assert.ok(js3d.includes('isWorldVisible3D'));
  assert.ok(js3d.includes('attachChildToBoneCompensated3D'));
  assert.ok(js3d.includes('lastBufW3D'));
});
