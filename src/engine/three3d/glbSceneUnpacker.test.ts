import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  buildObjectMap,
  buildSceneTree,
  duplicateObjectsByIds,
  getWorldTransform3D,
  removeObjectsByIds,
} from '../core/sceneGraph';
import { ResourceDisposer } from './resourceDisposer';
import {
  buildSceneObjectsFromThreeHierarchy,
  extractUnpackedNodeVisual,
  resolveThreeNodeByPath,
  safeCloneObject3D,
  unpackGlbBlobToSceneObjects,
} from './glbSceneUnpacker';
import {
  applyUvTransformToTexture,
  generateUvProjectionForGeometry,
} from './uvMapping';
import {
  evaluateBoneSocketVisibility,
  matchBonePresetToNames,
  resolveBoneSocketScale,
} from './boneSocketUtils';

// Node.js no define ProgressEvent por defecto; FileLoader de Three.js lo usa para URIs data:
if (typeof (globalThis as Record<string, unknown>).ProgressEvent === 'undefined') {
  (globalThis as Record<string, unknown>).ProgressEvent = class ProgressEventPolyfill extends Event {
    loaded: number;
    total: number;
    constructor(type: string, init?: { loaded?: number; total?: number }) {
      super(type);
      this.loaded = init?.loaded ?? 0;
      this.total = init?.total ?? 0;
    }
  };
}

function createTinyValidGltfBlob(): Blob {
  const pos = new Float32Array([
    0, 0, 0,
    1, 0, 0,
    0, 1, 0,
  ]);
  const binB64 = Buffer.from(pos.buffer).toString('base64');

  const gltfJson = {
    asset: { version: '2.0', generator: 'NexusTest' },
    scene: 0,
    scenes: [{ name: 'EscenaTest', nodes: [0] }],
    nodes: [
      {
        name: 'VehiculoPadre',
        translation: [10, 2, -5],
        rotation: [0, Math.sin(Math.PI / 4), 0, Math.cos(Math.PI / 4)],
        scale: [0.01, 0.01, 0.01],
        children: [1, 2],
      },
      {
        name: 'Chasis',
        mesh: 0,
        translation: [100, 50, 0],
      },
      {
        name: 'RuedaDelantera',
        mesh: 1,
        translation: [-50, 0, 80],
        scale: [2, 2, 2],
      },
    ],
    meshes: [
      {
        name: 'MallaChasis',
        primitives: [{ attributes: { POSITION: 0 }, material: 0 }],
      },
      {
        name: 'MallaRueda',
        primitives: [{ attributes: { POSITION: 0 }, material: 1 }],
      },
    ],
    materials: [
      {
        name: 'PinturaRoja',
        pbrMetallicRoughness: {
          baseColorFactor: [0.9, 0.1, 0.1, 1.0],
          metallicFactor: 0.75,
          roughnessFactor: 0.25,
        },
      },
      {
        name: 'CauchoOscuro',
        pbrMetallicRoughness: {
          baseColorFactor: [0.1, 0.1, 0.12, 1.0],
          metallicFactor: 0.05,
          roughnessFactor: 0.9,
        },
      },
    ],
    buffers: [
      {
        uri: `data:application/octet-stream;base64,${binB64}`,
        byteLength: pos.byteLength,
      },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: pos.byteLength, target: 34962 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 3,
        type: 'VEC3',
        min: [0, 0, 0],
        max: [1, 1, 0],
      },
    ],
  };

  return new Blob([JSON.stringify(gltfJson)], { type: 'model/gltf+json' });
}

test('buildSceneObjectsFromThreeHierarchy preserves full hierarchy, tiny scale, rotation, PBR colors, textures, lights, cameras and skips bare bones', () => {
  const sceneRoot = new THREE.Group();
  sceneRoot.name = 'RootScene';

  const parentGroup = new THREE.Group();
  parentGroup.name = 'TorreGrupo';
  parentGroup.position.set(4, 1, -2);
  parentGroup.rotation.set(0, THREE.MathUtils.degToRad(90), 0, 'XYZ');
  parentGroup.scale.set(0.01, 0.01, 0.01);
  sceneRoot.add(parentGroup);

  const albedoTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  albedoTex.needsUpdate = true;

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const redMat = new THREE.MeshStandardMaterial({
    color: '#ef4444',
    metalness: 0.8,
    roughness: 0.2,
    emissive: '#330000',
    emissiveIntensity: 0.4,
    transparent: true,
    opacity: 0.85,
  });
  const baseMesh = new THREE.Mesh(boxGeo, redMat);
  baseMesh.name = 'BaseTorre';
  baseMesh.position.set(100, 0, 0);
  parentGroup.add(baseMesh);

  const texMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: albedoTex,
    roughness: 0.5,
    metalness: 0.1,
  });
  const childCupula = new THREE.Mesh(boxGeo, texMat);
  childCupula.name = 'Cupula';
  childCupula.position.set(0, 200, 0);
  baseMesh.add(childCupula);

  const pointLight = new THREE.PointLight('#ffd166', 4.5, 18, 1.5);
  pointLight.name = 'Farol';
  pointLight.position.set(0, 250, 50);
  parentGroup.add(pointLight);

  const cam = new THREE.PerspectiveCamera(50, 1.77, 0.1, 100);
  cam.name = 'CamSeguridad';
  cam.position.set(0, 150, 300);
  parentGroup.add(cam);

  const bareBone = new THREE.Bone();
  bareBone.name = 'BoneIgnorado';
  parentGroup.add(bareBone);

  const res = buildSceneObjectsFromThreeHierarchy(sceneRoot, 'asset_glb_1', 'TorreDemo', []);
  assert.equal(res.createdObjects.length, 6);
  assert.equal(res.stats.meshes, 2);
  assert.equal(res.stats.groups, 2);
  assert.equal(res.stats.lights, 1);
  assert.equal(res.stats.cameras, 1);

  const tree = buildSceneTree(res.createdObjects);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].object.id, res.rootId);
  assert.equal(tree[0].object.name, 'TorreDemo');

  const torreNode = tree[0].children.find((c) => c.object.name === 'TorreGrupo');
  assert.ok(torreNode);
  assert.equal(torreNode.object.transform3d?.sx, 0.01);
  assert.equal(Math.round(torreNode.object.transform3d?.ry ?? 0), 90);

  const baseObj = res.createdObjects.find((o) => o.name === 'BaseTorre')!;
  assert.equal(baseObj.type, 'mesh_3d');
  assert.equal(baseObj.parentId, torreNode.object.id);
  assert.equal(baseObj.mesh3d?.shape, 'glb');
  assert.equal(baseObj.mesh3d?.glbAssetId, 'asset_glb_1');
  assert.equal(baseObj.mesh3d?.glbNodePath, '0/0');
  assert.equal(baseObj.mesh3d?.color, '#ef4444');
  assert.equal(baseObj.mesh3d?.metalness, 0.8);
  assert.equal(baseObj.mesh3d?.roughness, 0.2);
  assert.equal(baseObj.mesh3d?.glbHasEmbeddedTexture, false);
  assert.equal(baseObj.opacity, 0.85);

  const cupulaObj = res.createdObjects.find((o) => o.name === 'Cupula')!;
  assert.equal(cupulaObj.parentId, baseObj.id);
  assert.equal(cupulaObj.mesh3d?.glbNodePath, '0/0/0');
  assert.equal(cupulaObj.mesh3d?.glbHasEmbeddedTexture, true);

  const map = buildObjectMap(res.createdObjects);
  const worldCupula = getWorldTransform3D(cupulaObj, map);
  assert.ok(Math.abs(worldCupula.x - 4) < 0.02);
  assert.ok(Math.abs(worldCupula.y - 3) < 0.02);
  assert.ok(Math.abs(worldCupula.z - -3) < 0.02);
  assert.equal(worldCupula.sx, 0.01);

  const frameDisposer = new ResourceDisposer();
  const baseVisual = extractUnpackedNodeVisual(
    sceneRoot,
    baseObj.mesh3d!,
    baseObj.opacity,
    {},
    false,
    frameDisposer
  );
  assert.ok(baseVisual);
  assert.equal(baseVisual.children.length, 1);
  assert.equal((baseVisual.children[0] as THREE.Mesh).isMesh, true);
  assert.equal(baseVisual.children[0].children.length, 0);

  const cupulaVisual = extractUnpackedNodeVisual(
    sceneRoot,
    cupulaObj.mesh3d!,
    cupulaObj.opacity,
    {},
    false,
    frameDisposer
  );
  assert.ok(cupulaVisual);
  const cupulaMesh = cupulaVisual.children[0] as THREE.Mesh;
  assert.equal((cupulaMesh.material as THREE.MeshStandardMaterial).map, albedoTex);

  const cacheDisposer = new ResourceDisposer();
  cacheDisposer.trackObject3D(sceneRoot);
  const counts = cacheDisposer.getTrackedCounts();
  assert.ok(counts.geometries >= 1);
  assert.ok(counts.materials >= 2);
  assert.ok(counts.textures >= 1);
  cacheDisposer.disposeAll(null);
  frameDisposer.disposeAll(null);
  assert.deepEqual(cacheDisposer.getTrackedCounts(), {
    geometries: 0,
    materials: 0,
    textures: 0,
    mixers: 0,
    renderTargets: 0,
    skeletons: 0,
  });
});

test('unpackGlbBlobToSceneObjects parses real GLTF payload, extracts baseColorFactor, and supports delete/duplicate cascade', async () => {
  const gltfBlob = createTinyValidGltfBlob();
  const res = await unpackGlbBlobToSceneObjects(
    gltfBlob,
    'vehiculo_modular.gltf',
    'asset_gltf_demo',
    'MiVehiculo',
    []
  );

  assert.equal(res.createdObjects.length, 4);
  const padre = res.createdObjects.find((o) => o.name === 'VehiculoPadre')!;
  const chasis = res.createdObjects.find((o) => o.name === 'Chasis')!;
  const rueda = res.createdObjects.find((o) => o.name === 'RuedaDelantera')!;
  assert.ok(padre && chasis && rueda);
  assert.equal(padre.type, 'container');
  assert.equal(padre.transform3d?.sx, 0.01);
  assert.ok(Math.abs((padre.transform3d?.ry ?? 0) - 90) < 0.1);
  assert.equal(chasis.parentId, padre.id);
  assert.equal(rueda.parentId, padre.id);
  assert.equal(rueda.transform3d?.sx, 2);

  assert.notEqual(chasis.mesh3d?.color?.toLowerCase(), '#ffffff');
  assert.notEqual(rueda.mesh3d?.color?.toLowerCase(), chasis.mesh3d?.color?.toLowerCase());
  assert.equal(chasis.mesh3d?.metalness, 0.75);
  assert.equal(chasis.mesh3d?.roughness, 0.25);

  const dup = duplicateObjectsByIds(res.createdObjects, [padre.id]);
  assert.equal(dup.objects.length, 7);
  const dupChasis = dup.objects.find((o) => o.id !== chasis.id && o.name === 'Chasis');
  assert.ok(dupChasis);
  assert.equal(dupChasis.mesh3d?.glbNodePath, chasis.mesh3d?.glbNodePath);

  const afterRemove = removeObjectsByIds(res.createdObjects, [padre.id]);
  assert.equal(afterRemove.length, 1);
  assert.equal(resolveThreeNodeByPath(new THREE.Group(), '99/0'), null);
});

test('uvMapping generates projections and clones per-object texture repeat/offset/rotation safely', () => {
  const geom = new THREE.BoxGeometry(2, 4, 2);
  generateUvProjectionForGeometry(geom, 'cylindrical');
  const uvAttr = geom.getAttribute('uv');
  assert.ok(uvAttr && uvAttr.count > 0);
  // Todos los UVs quedan acotados entre 0 y 1
  for (let i = 0; i < uvAttr.count; i++) {
    assert.ok(uvAttr.getX(i) >= -0.001 && uvAttr.getX(i) <= 1.001);
    assert.ok(uvAttr.getY(i) >= -0.001 && uvAttr.getY(i) <= 1.001);
  }

  const baseTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const disposer = new ResourceDisposer();
  const clonedTex = applyUvTransformToTexture(
    baseTex,
    {
      repeatX: 3,
      repeatY: 2,
      offsetX: 0.25,
      offsetY: -0.1,
      rotationDeg: 45,
      wrapMode: 'mirror',
    },
    disposer
  );

  assert.notEqual(clonedTex, baseTex);
  assert.equal(baseTex.repeat.x, 1); // Textura base compartida intacta
  assert.equal(clonedTex.repeat.x, 3);
  assert.equal(clonedTex.repeat.y, 2);
  assert.equal(clonedTex.offset.x, 0.25);
  assert.equal(clonedTex.wrapS, THREE.MirroredRepeatWrapping);
  assert.ok(Math.abs(clonedTex.rotation - Math.PI / 4) < 1e-4);
  assert.equal(disposer.getTrackedCounts().textures, 1);
  disposer.disposeAll();
});

test('boneSocketUtils matches Mixamo/Rigify preset bones, evaluates conditional show/hide rules, and computes combined socket scale', () => {
  const bones = ['mixamorigHips', 'mixamorigSpine2', 'mixamorigLeftHand', 'mixamorigRightHand', 'mixamorigHead'];
  assert.equal(matchBonePresetToNames(bones, 'right_hand'), 'mixamorigRightHand');
  assert.equal(matchBonePresetToNames(bones, 'back'), 'mixamorigSpine2');
  assert.equal(matchBonePresetToNames(bones, 'head'), 'mixamorigHead');

  const vars = new Map<string, unknown>([
    ['arma_equipada', 'espada'],
    ['modo_sigilo', false],
    ['municion', 5],
  ]);

  assert.equal(
    evaluateBoneSocketVisibility({ enabled: true, variableName: 'arma_equipada', operator: '==', value: 'espada' }, vars),
    true
  );
  assert.equal(
    evaluateBoneSocketVisibility({ enabled: true, variableName: 'arma_equipada', operator: '==', value: 'arco' }, vars),
    false
  );
  assert.equal(
    evaluateBoneSocketVisibility({ enabled: true, variableName: 'municion', operator: '>', value: 0 }, vars),
    true
  );
  assert.equal(
    evaluateBoneSocketVisibility({ enabled: true, variableName: 'modo_sigilo', operator: '==', value: true }, vars),
    false
  );

  const sc = resolveBoneSocketScale(
    { sx: 0.5, sy: 0.5, sz: 0.5 },
    { parentObjectId: 'p1', boneName: 'mixamorigRightHand', offsetX: 0, offsetY: 0, offsetZ: 0, scaleX: 2, scaleY: 1.5, scaleZ: 2 }
  );
  assert.equal(sc.x, 1);
  assert.equal(sc.y, 0.75);
  assert.equal(sc.z, 1);
});

test('safeCloneObject3D and extractUnpackedNodeVisual handle SkinnedMesh with missing skeleton safely', () => {
  const root = new THREE.Group();
  const bone = new THREE.Bone();
  bone.name = 'RightHand';
  root.add(bone);

  const validSkinned = new THREE.SkinnedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: '#3b82f6' })
  );
  validSkinned.name = 'HeroBody';
  validSkinned.bind(new THREE.Skeleton([bone]), new THREE.Matrix4());
  root.add(validSkinned);

  // SkinnedMesh sin .skeleton (como genera GLTFLoader cuando falta skin en un primitivo con JOINTS_0)
  const orphanSkinned = new THREE.SkinnedMesh(
    new THREE.BoxGeometry(0.4, 0.4, 0.4),
    new THREE.MeshStandardMaterial({ color: '#ef4444' })
  );
  orphanSkinned.name = 'ChestPlate';
  (orphanSkinned as unknown as { skeleton: undefined }).skeleton = undefined;
  root.add(orphanSkinned);

  const cloned = safeCloneObject3D(root);
  const clonedOrphan = cloned.getObjectByName('ChestPlate') as THREE.Mesh | undefined;
  assert.ok(clonedOrphan, 'Orphan node must still exist after safeCloneObject3D');
  assert.equal((clonedOrphan as THREE.SkinnedMesh).isSkinnedMesh, undefined);

  const piece1 = extractUnpackedNodeVisual(
    root,
    { shape: 'glb', glbAssetId: 'a1', glbNodePath: '1', glbNodeName: 'HeroBody', color: '#ffffff', metalness: 0.2, roughness: 0.6, castShadow: true, receiveShadow: true },
    1,
    {},
    false
  );
  assert.ok(piece1, 'Valid skinned piece renders cleanly');

  const piece2 = extractUnpackedNodeVisual(
    root,
    { shape: 'glb', glbAssetId: 'a1', glbNodePath: '2', glbNodeName: 'ChestPlate', color: '#ffffff', metalness: 0.2, roughness: 0.6, castShadow: true, receiveShadow: true },
    1,
    {},
    false
  );
  assert.ok(piece2, 'Skeleton-less SkinnedMesh piece renders as static Mesh without throwing');
});

