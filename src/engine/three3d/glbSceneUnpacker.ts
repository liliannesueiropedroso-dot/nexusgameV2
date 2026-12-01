import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type {
  GameObjectData,
  Light3DProperties,
  Mesh3DProperties,
  SmartCameraConfig,
  Transform3D,
} from '../core/types';
import { createGameObject } from '../objects/factory';
import { sanitizeBrokenSkinnedMeshes } from './modelLoader';
import type { ResourceDisposer } from './resourceDisposer';
import { applyUvTransformToMaterial, cloneGeometryWithUvProjection } from './uvMapping';

export interface UnpackGlbStats {
  totalObjects: number;
  meshes: number;
  groups: number;
  lights: number;
  cameras: number;
}

export interface UnpackGlbSceneResult {
  createdObjects: GameObjectData[];
  rootId: string;
  clipNames: string[];
  stats: UnpackGlbStats;
}

export interface UnpackedTextureOverrides {
  textureMap?: THREE.Texture | null;
  normalMap?: THREE.Texture | null;
  roughnessMap?: THREE.Texture | null;
  metalnessMap?: THREE.Texture | null;
  aoMap?: THREE.Texture | null;
  emissiveMap?: THREE.Texture | null;
}

export interface ExtractedNodeMaterialInfo {
  color: string;
  metalness: number;
  roughness: number;
  emissive: string;
  emissiveIntensity: number;
  opacity: number;
  clearcoat: number;
  clearcoatRoughness: number;
  transmission: number;
  hasEmbeddedTexture: boolean;
}

const _tmpEuler = new THREE.Euler(0, 0, 0, 'XYZ');

function roundPos(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 10000) / 10000;
}

function roundDeg(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 1000) / 1000;
}

function roundScale(n: number): number {
  if (!Number.isFinite(n)) return 1;
  if (Math.abs(n) < 1e-5) return n < 0 ? -1e-4 : 1e-4;
  return Math.round(n * 100000) / 100000;
}

export function safeScaleComponent3D(v: number): number {
  if (!Number.isFinite(v)) return 1;
  if (Math.abs(v) < 1e-4) return v < 0 ? -1e-4 : 1e-4;
  return v;
}

export function extractLocalTransform3D(node: THREE.Object3D): Transform3D {
  node.updateMatrix();
  _tmpEuler.setFromQuaternion(node.quaternion, 'XYZ');
  return {
    x: roundPos(node.position.x),
    y: roundPos(node.position.y),
    z: roundPos(node.position.z),
    rx: roundDeg(THREE.MathUtils.radToDeg(_tmpEuler.x)),
    ry: roundDeg(THREE.MathUtils.radToDeg(_tmpEuler.y)),
    rz: roundDeg(THREE.MathUtils.radToDeg(_tmpEuler.z)),
    sx: roundScale(node.scale.x),
    sy: roundScale(node.scale.y),
    sz: roundScale(node.scale.z),
  };
}

function toHexColor(color: THREE.Color | undefined | null, fallback = '#ffffff'): string {
  if (!color || typeof color.getHexString !== 'function') return fallback;
  return `#${color.getHexString()}`;
}

export function extractNodeMaterialDefaults(mesh: THREE.Mesh): ExtractedNodeMaterialInfo {
  const rawMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const validMats = rawMats.filter((m): m is THREE.Material => Boolean(m));
  if (validMats.length === 0) {
    return {
      color: '#cccccc',
      metalness: 0.15,
      roughness: 0.65,
      emissive: '#000000',
      emissiveIntensity: 0,
      opacity: 1,
      clearcoat: 0,
      clearcoatRoughness: 0.12,
      transmission: 0,
      hasEmbeddedTexture: false,
    };
  }

  const first = validMats[0] as THREE.MeshStandardMaterial &
    THREE.MeshPhysicalMaterial &
    THREE.MeshBasicMaterial;

  const hasEmbeddedTexture = validMats.some((m) =>
    Boolean((m as THREE.MeshStandardMaterial).map)
  );
  const color = first.color ? toHexColor(first.color, '#ffffff') : '#ffffff';
  const metalness = typeof first.metalness === 'number' ? Number(first.metalness.toFixed(3)) : 0.15;
  const roughness = typeof first.roughness === 'number' ? Number(first.roughness.toFixed(3)) : 0.65;
  const emissive = first.emissive ? toHexColor(first.emissive, '#000000') : '#000000';
  const emissiveIntensity =
    typeof first.emissiveIntensity === 'number'
      ? Number(first.emissiveIntensity.toFixed(3))
      : 0;
  const opacity =
    typeof first.opacity === 'number'
      ? Math.max(0, Math.min(1, Number(first.opacity.toFixed(3))))
      : 1;
  const clearcoat = typeof first.clearcoat === 'number' ? Number(first.clearcoat.toFixed(3)) : 0;
  const clearcoatRoughness =
    typeof first.clearcoatRoughness === 'number'
      ? Number(first.clearcoatRoughness.toFixed(3))
      : 0.12;
  const transmission =
    typeof first.transmission === 'number' ? Number(first.transmission.toFixed(3)) : 0;

  return {
    color,
    metalness,
    roughness,
    emissive,
    emissiveIntensity,
    opacity,
    clearcoat,
    clearcoatRoughness,
    transmission,
    hasEmbeddedTexture,
  };
}

function hasVisualOrSceneDescendant(node: THREE.Object3D): boolean {
  if (
    (node as THREE.Mesh).isMesh ||
    (node as THREE.Light).isLight ||
    (node as THREE.Camera).isCamera
  ) {
    return true;
  }
  for (const ch of node.children) {
    if (hasVisualOrSceneDescendant(ch)) return true;
  }
  return false;
}

function makeUniqueNodeName(base: string, usedNames: Set<string>): string {
  const clean = base.trim() || 'Objeto';
  if (!usedNames.has(clean)) {
    usedNames.add(clean);
    return clean;
  }
  let idx = 2;
  while (usedNames.has(`${clean}_${idx}`)) idx += 1;
  const unique = `${clean}_${idx}`;
  usedNames.add(unique);
  return unique;
}

function extractLight3DProps(light: THREE.Light): Light3DProperties {
  const anyLight = light as THREE.PointLight & THREE.SpotLight & THREE.DirectionalLight;
  const lightType: Light3DProperties['lightType'] = (light as THREE.DirectionalLight)
    .isDirectionalLight
    ? 'directional'
    : (light as THREE.SpotLight).isSpotLight
      ? 'spot'
      : 'point';
  return {
    lightType,
    color: toHexColor(light.color, '#fde68a'),
    intensity:
      typeof light.intensity === 'number' && Number.isFinite(light.intensity)
        ? Math.max(0.05, Number(light.intensity.toFixed(2)))
        : 3.5,
    distance:
      typeof anyLight.distance === 'number' && Number.isFinite(anyLight.distance)
        ? Math.max(0, Number(anyLight.distance.toFixed(2)))
        : 24,
    decay:
      typeof anyLight.decay === 'number' && Number.isFinite(anyLight.decay)
        ? Math.max(0, Number(anyLight.decay.toFixed(2)))
        : 1.5,
    angleDeg:
      typeof anyLight.angle === 'number' && Number.isFinite(anyLight.angle)
        ? Math.round(THREE.MathUtils.radToDeg(anyLight.angle) * 10) / 10
        : 45,
    penumbra:
      typeof anyLight.penumbra === 'number' && Number.isFinite(anyLight.penumbra)
        ? Math.max(0, Math.min(1, Number(anyLight.penumbra.toFixed(2))))
        : 0.35,
    castShadow: Boolean(light.castShadow),
  };
}

function extractCamera3DProps(
  cam: THREE.Camera,
  isMainCamera: boolean
): SmartCameraConfig {
  const pCam = cam as THREE.PerspectiveCamera;
  const fov =
    pCam.isPerspectiveCamera && typeof pCam.fov === 'number' && Number.isFinite(pCam.fov)
      ? Math.max(20, Math.min(120, Math.round(pCam.fov)))
      : 60;
  return {
    isMainCamera,
    mode: 'fixed',
    targetObjectId: null,
    dampingFactor: 0.12,
    lookAhead: 0,
    offsetX: 0,
    offsetY: 0,
    offsetZ: 0,
    distance: 10,
    pitchMinDeg: -75,
    pitchMaxDeg: 75,
    fov,
    deadzoneW: 0.25,
    deadzoneH: 0.25,
    collideWithWalls: false,
    useBounds: false,
    boundsMinX: -100,
    boundsMaxX: 100,
    boundsMinY: -50,
    boundsMaxY: 100,
    boundsMinZ: -100,
    boundsMaxZ: 100,
  };
}

/**
 * Convierte una jerarquía completa de Three.js (`gltf.scene`) en objetos independientes
 * del SceneGraph (`container`, `mesh_3d`, `light_3d`, `camera_3d`) preservando relaciones padre-hijo,
 * transformaciones locales (posición, rotación XYZ y escala) y materiales/texturas base.
 */
export function buildSceneObjectsFromThreeHierarchy(
  root: THREE.Object3D,
  assetId: string,
  rootName: string,
  existingObjects: GameObjectData[],
  animations: THREE.AnimationClip[] = []
): UnpackGlbSceneResult {
  const usedNames = new Set(existingObjects.map((o) => o.name));
  const createdObjects: GameObjectData[] = [];
  const clipNames = animations.map((c, idx) => c.name || `Clip_${idx + 1}`);
  const stats: UnpackGlbStats = {
    totalObjects: 0,
    meshes: 0,
    groups: 0,
    lights: 0,
    cameras: 0,
  };
  const alreadyHasMainCam = existingObjects.some(
    (o) => o.type === 'camera_3d' && o.camera3d?.isMainCamera
  );
  let assignedMainCam = alreadyHasMainCam;

  const visit = (
    node: THREE.Object3D,
    parentObjId: string | null,
    nodePath: string,
    isRootNode: boolean
  ): string | null => {
    // Omitir cadenas puras de huesos de esqueleto que no contienen mallas/luces/cámaras
    if ((node as THREE.Bone).isBone && !hasVisualOrSceneDescendant(node)) {
      return null;
    }

    const t3 = extractLocalTransform3D(node);
    const contextList = [...existingObjects, ...createdObjects];
    const isMesh = Boolean((node as THREE.Mesh).isMesh);
    const isLight = Boolean((node as THREE.Light).isLight);
    const isCamera = Boolean((node as THREE.Camera).isCamera);

    const fallbackPrefix = isRootNode
      ? rootName
      : isMesh
        ? 'Pieza_GLB'
        : isLight
          ? 'Luz_GLB'
          : isCamera
            ? 'Camara_GLB'
            : 'Grupo_GLB';
    const preferredRawName = isRootNode
      ? rootName || node.name || 'ModeloGLB'
      : node.name?.trim() || fallbackPrefix;
    const uniqueName = makeUniqueNodeName(preferredRawName, usedNames);

    let created: GameObjectData;

    if (isMesh) {
      const meshNode = node as THREE.Mesh;
      const matInfo = extractNodeMaterialDefaults(meshNode);
      const isSkinned = Boolean((meshNode as THREE.SkinnedMesh).isSkinnedMesh);
      created = createGameObject('mesh_3d', contextList, {
        name: uniqueName,
        parentId: parentObjId,
        shape3d: 'glb',
        glbAssetId: assetId,
        x3d: t3.x,
        y3d: t3.y,
        z3d: t3.z,
        color: matInfo.color,
      });
      created.transform3d = t3;
      created.opacity = matInfo.opacity;
      created.mesh3d = {
        shape: 'glb',
        color: matInfo.color,
        metalness: matInfo.metalness,
        roughness: matInfo.roughness,
        emissive: matInfo.emissive,
        emissiveIntensity: matInfo.emissiveIntensity,
        clearcoat: matInfo.clearcoat,
        clearcoatRoughness: matInfo.clearcoatRoughness,
        transmission: matInfo.transmission,
        castShadow: meshNode.castShadow !== false,
        receiveShadow: meshNode.receiveShadow !== false,
        textureAssetId: null,
        normalAssetId: null,
        glbAssetId: assetId,
        glbNodePath: nodePath,
        glbNodeName: node.name || uniqueName,
        glbHasEmbeddedTexture: matInfo.hasEmbeddedTexture,
        glbBaselineColor: matInfo.color,
        glbBaselineMetalness: matInfo.metalness,
        glbBaselineRoughness: matInfo.roughness,
        glbBaselineEmissive: matInfo.emissive,
        glbBaselineEmissiveIntensity: matInfo.emissiveIntensity,
        clipNames: isSkinned || isRootNode ? [...clipNames] : [],
      };
      stats.meshes += 1;
    } else if (isLight) {
      const lightNode = node as THREE.Light;
      const lCfg = extractLight3DProps(lightNode);
      created = createGameObject('light_3d', contextList, {
        name: uniqueName,
        parentId: parentObjId,
        x3d: t3.x,
        y3d: t3.y,
        z3d: t3.z,
        color: lCfg.color,
      });
      created.transform3d = t3;
      created.light3d = lCfg;
      stats.lights += 1;
    } else if (isCamera) {
      const camNode = node as THREE.Camera;
      const isMain = !assignedMainCam;
      if (isMain) assignedMainCam = true;
      created = createGameObject('camera_3d', contextList, {
        name: uniqueName,
        parentId: parentObjId,
        x3d: t3.x,
        y3d: t3.y,
        z3d: t3.z,
      });
      created.transform3d = t3;
      created.camera3d = extractCamera3DProps(camNode, isMain);
      stats.cameras += 1;
    } else {
      created = createGameObject('container', contextList, {
        name: uniqueName,
        parentId: parentObjId,
        x3d: t3.x,
        y3d: t3.y,
        z3d: t3.z,
      });
      created.transform3d = t3;
      stats.groups += 1;
    }

    created.visible = node.visible !== false;
    createdObjects.push(created);
    stats.totalObjects += 1;

    node.children.forEach((child, idx) => {
      const childPath = nodePath === 'root' ? String(idx) : `${nodePath}/${idx}`;
      visit(child, created.id, childPath, false);
    });

    return created.id;
  };

  const rootId = visit(root, null, 'root', true) ?? '';
  return {
    createdObjects,
    rootId,
    clipNames,
    stats,
  };
}

/**
 * Resuelve un nodo dentro del grafo Three.js original mediante su ruta de índices `"0/2/1"`
 * (o `"root"`), con respaldo por nombre si es necesario.
 */
export function resolveThreeNodeByPath(
  root: THREE.Object3D,
  nodePath: string,
  fallbackName?: string | null
): THREE.Object3D | null {
  if (!nodePath || nodePath === 'root') return root;
  const parts = nodePath.split('/').filter((p) => p.length > 0);
  let cursor: THREE.Object3D | null = root;
  for (const part of parts) {
    const idx = Number(part);
    if (!Number.isInteger(idx) || idx < 0 || !cursor || idx >= cursor.children.length) {
      cursor = null;
      break;
    }
    cursor = cursor.children[idx];
  }
  if (cursor) return cursor;

  if (fallbackName) {
    let foundByName: THREE.Object3D | null = null;
    root.traverse((cand) => {
      if (!foundByName && cand.name === fallbackName) {
        foundByName = cand;
      }
    });
    return foundByName;
  }
  return null;
}

function cloneMaterialWithOverrides(
  srcMat: THREE.Material,
  mCfg: Mesh3DProperties,
  opacity: number,
  overrides: UnpackedTextureOverrides,
  isSoftwareGl: boolean,
  hasMultipleSlots: boolean,
  disposer?: ResourceDisposer
): THREE.Material {
  const cloned = srcMat.clone();
  if (disposer) disposer.trackMaterial(cloned);

  const std = cloned as THREE.MeshStandardMaterial &
    THREE.MeshPhysicalMaterial &
    THREE.MeshBasicMaterial;
  const srcStd = srcMat as THREE.MeshStandardMaterial & THREE.MeshPhysicalMaterial;

  const colorEdited =
    Boolean(mCfg.glbBaselineColor) &&
    mCfg.color.toLowerCase() !== mCfg.glbBaselineColor!.toLowerCase();
  const metalEdited =
    typeof mCfg.glbBaselineMetalness === 'number' &&
    Math.abs(mCfg.metalness - mCfg.glbBaselineMetalness) > 0.005;
  const roughEdited =
    typeof mCfg.glbBaselineRoughness === 'number' &&
    Math.abs(mCfg.roughness - mCfg.glbBaselineRoughness) > 0.005;
  const emissiveEdited =
    Boolean(mCfg.glbBaselineEmissive) &&
    (mCfg.emissive ?? '#000000').toLowerCase() !== mCfg.glbBaselineEmissive!.toLowerCase();
  const emissiveIntEdited =
    typeof mCfg.glbBaselineEmissiveIntensity === 'number' &&
    Math.abs((mCfg.emissiveIntensity ?? 0) - mCfg.glbBaselineEmissiveIntensity) > 0.005;

  if (overrides.textureMap) {
    std.map = overrides.textureMap;
    if (std.color) {
      std.color.set(colorEdited ? mCfg.color : '#ffffff');
    }
  } else if (std.color) {
    if (colorEdited || (!hasMultipleSlots && !srcStd.map && !mCfg.glbHasEmbeddedTexture)) {
      std.color.set(mCfg.color || '#ffffff');
    }
  }

  if (overrides.normalMap && mCfg.normalMapEnabled !== false && 'normalMap' in std) {
    std.normalMap = overrides.normalMap;
    if (std.normalScale) {
      const ns = typeof mCfg.normalScale === 'number' ? mCfg.normalScale : 1;
      std.normalScale.set(ns, ns);
    }
  } else if (mCfg.normalMapEnabled === false && 'normalMap' in std) {
    std.normalMap = null;
  }
  if (overrides.roughnessMap && mCfg.roughnessMapEnabled !== false && 'roughnessMap' in std) {
    std.roughnessMap = overrides.roughnessMap;
  } else if (mCfg.roughnessMapEnabled === false && 'roughnessMap' in std) {
    std.roughnessMap = null;
  }
  if (overrides.metalnessMap && mCfg.metalnessMapEnabled !== false && 'metalnessMap' in std) {
    std.metalnessMap = overrides.metalnessMap;
  } else if (mCfg.metalnessMapEnabled === false && 'metalnessMap' in std) {
    std.metalnessMap = null;
  }
  if (overrides.aoMap && mCfg.aoMapEnabled !== false && 'aoMap' in std) {
    std.aoMap = overrides.aoMap;
    std.aoMapIntensity = typeof mCfg.aoIntensity === 'number' ? mCfg.aoIntensity : 0.9;
  } else if (mCfg.aoMapEnabled === false && 'aoMap' in std) {
    std.aoMap = null;
  }
  if (overrides.emissiveMap && mCfg.emissiveMapEnabled !== false && 'emissiveMap' in std) {
    std.emissiveMap = overrides.emissiveMap;
  } else if (mCfg.emissiveMapEnabled === false && 'emissiveMap' in std) {
    std.emissiveMap = null;
  }

  if (typeof std.metalness === 'number' && (metalEdited || !hasMultipleSlots)) {
    std.metalness = mCfg.metalness ?? std.metalness;
  }
  if (typeof std.roughness === 'number' && (roughEdited || !hasMultipleSlots)) {
    std.roughness = mCfg.roughness ?? std.roughness;
  }
  if (std.emissive && (emissiveEdited || (!hasMultipleSlots && mCfg.emissive !== undefined))) {
    std.emissive.set(mCfg.emissive ?? '#000000');
  }
  if (
    typeof std.emissiveIntensity === 'number' &&
    (emissiveIntEdited || (!hasMultipleSlots && mCfg.emissiveIntensity !== undefined))
  ) {
    std.emissiveIntensity = mCfg.emissiveIntensity ?? 0;
  }

  if ('clearcoat' in std && typeof mCfg.clearcoat === 'number' && mCfg.clearcoat > 0) {
    std.clearcoat = mCfg.clearcoat;
    std.clearcoatRoughness = mCfg.clearcoatRoughness ?? 0.12;
  }
  if (!isSoftwareGl && 'transmission' in std && typeof mCfg.transmission === 'number') {
    std.transmission = mCfg.transmission;
  }

  const baseOpacity = typeof srcMat.opacity === 'number' ? srcMat.opacity : 1;
  const effectiveOpacity = opacity < 1 ? opacity : baseOpacity;
  std.transparent = Boolean(srcMat.transparent) || effectiveOpacity < 0.999 || (!isSoftwareGl && (mCfg.transmission ?? 0) > 0);
  std.opacity = effectiveOpacity;
  std.needsUpdate = true;

  return cloned;
}

/**
 * Clona de forma segura una jerarquía Three.js con esqueletos (`SkinnedMesh`),
 * tolerando mallas marcadas como `SkinnedMesh` sin `.skeleton` válido (algo frecuente
 * en archivos glTF con atributos `JOINTS_0` sin `skin` asignado).
 */
export function safeCloneObject3D(source: THREE.Object3D): THREE.Object3D {
  const sourceLookup = new Map<THREE.Object3D, THREE.Object3D>();
  const cloneLookup = new Map<THREE.Object3D, THREE.Object3D>();
  const clonedRoot = source.clone();

  const walkPair = (src: THREE.Object3D, cln: THREE.Object3D) => {
    sourceLookup.set(cln, src);
    cloneLookup.set(src, cln);
    const count = Math.min(src.children.length, cln.children.length);
    for (let i = 0; i < count; i++) {
      walkPair(src.children[i], cln.children[i]);
    }
  };
  walkPair(source, clonedRoot);

  const orphanSkinnedNodes: THREE.SkinnedMesh[] = [];
  clonedRoot.traverse((node) => {
    const clonedMesh = node as THREE.SkinnedMesh;
    if (!clonedMesh.isSkinnedMesh) return;
    const sourceMesh = sourceLookup.get(node) as THREE.SkinnedMesh | undefined;
    if (!sourceMesh?.skeleton?.bones || sourceMesh.skeleton.bones.length === 0) {
      orphanSkinnedNodes.push(clonedMesh);
      return;
    }
    const clonedSkeleton = sourceMesh.skeleton.clone();
    clonedMesh.skeleton = clonedSkeleton;
    if (sourceMesh.bindMatrix) {
      clonedMesh.bindMatrix.copy(sourceMesh.bindMatrix);
    }
    clonedSkeleton.bones = sourceMesh.skeleton.bones.map(
      (bone) => (cloneLookup.get(bone) as THREE.Bone | undefined) ?? bone
    );
    clonedMesh.bind(clonedSkeleton, clonedMesh.bindMatrix);
  });

  // Convertir cualquier SkinnedMesh sin esqueleto en THREE.Mesh estático para que WebGLRenderer nunca falle
  for (const orphan of orphanSkinnedNodes) {
    const parent = orphan.parent;
    if (!parent) continue;
    const staticMesh = new THREE.Mesh(orphan.geometry, orphan.material);
    staticMesh.name = orphan.name;
    staticMesh.visible = orphan.visible;
    staticMesh.castShadow = orphan.castShadow;
    staticMesh.receiveShadow = orphan.receiveShadow;
    staticMesh.position.copy(orphan.position);
    staticMesh.quaternion.copy(orphan.quaternion);
    staticMesh.scale.copy(orphan.scale);
    staticMesh.userData = { ...orphan.userData };
    while (orphan.children.length > 0) {
      staticMesh.add(orphan.children[0]);
    }
    const idx = parent.children.indexOf(orphan);
    parent.remove(orphan);
    if (idx >= 0 && idx <= parent.children.length) {
      parent.add(staticMesh);
      const last = parent.children.pop();
      if (last) parent.children.splice(idx, 0, last);
    } else {
      parent.add(staticMesh);
    }
  }

  return clonedRoot;
}

/**
 * Construye la representación visual aislada de una pieza desplegada de un GLB/GLTF
 * (solo la malla de ese nodo con su geometría compartida y materiales clonados editables,
 * sin duplicar sus hijos que ya son nodos independientes del SceneGraph).
 */
export function extractUnpackedNodeVisual(
  glbRoot: THREE.Object3D,
  mCfg: Mesh3DProperties,
  opacity: number,
  overrides: UnpackedTextureOverrides,
  isSoftwareGl: boolean,
  disposer?: ResourceDisposer
): THREE.Group | null {
  const nodePath = mCfg.glbNodePath;
  if (!nodePath) return null;
  const target = resolveThreeNodeByPath(glbRoot, nodePath, mCfg.glbNodeName);
  if (!target || !(target as THREE.Mesh).isMesh) return null;

  const srcMesh = target as THREE.Mesh;
  const wrapper = new THREE.Group();

  const buildMaterialForMesh = (origMat: THREE.Material | THREE.Material[]) => {
    if (Array.isArray(origMat)) {
      const hasMulti = origMat.length > 1;
      return origMat.map((m) =>
        cloneMaterialWithOverrides(m, mCfg, opacity, overrides, isSoftwareGl, hasMulti, disposer)
      );
    }
    return cloneMaterialWithOverrides(
      origMat,
      mCfg,
      opacity,
      overrides,
      isSoftwareGl,
      false,
      disposer
    );
  };

  const skinnedSrc = srcMesh as THREE.SkinnedMesh;
  const hasValidSkeleton = Boolean(
    skinnedSrc.isSkinnedMesh &&
      skinnedSrc.skeleton &&
      Array.isArray(skinnedSrc.skeleton.bones) &&
      skinnedSrc.skeleton.bones.length > 0
  );

  if (hasValidSkeleton) {
    const clonedRig = safeCloneObject3D(glbRoot);
    const clonedTarget = resolveThreeNodeByPath(clonedRig, nodePath, mCfg.glbNodeName);
    clonedRig.traverse((ch) => {
      if ((ch as THREE.Mesh).isMesh) {
        const cm = ch as THREE.Mesh;
        if (cm === clonedTarget) {
          cm.visible = true;
          cm.castShadow = mCfg.castShadow && !isSoftwareGl;
          cm.receiveShadow = mCfg.receiveShadow && !isSoftwareGl;
          cm.frustumCulled = false;
          if (mCfg.uvTransform?.projection && mCfg.uvTransform.projection !== 'mesh_uv' && cm.geometry) {
            const projGeom = cloneGeometryWithUvProjection(cm.geometry, mCfg.uvTransform.projection);
            if (projGeom !== cm.geometry && disposer) disposer.trackGeometry(projGeom);
            cm.geometry = projGeom;
          }
          if (cm.material) {
            cm.material = buildMaterialForMesh(cm.material);
            if (mCfg.uvTransform) {
              applyUvTransformToMaterial(cm.material, mCfg.uvTransform, disposer);
            }
          }
          if (overrides.aoMap && cm.geometry?.attributes?.uv && !cm.geometry.attributes.uv2) {
            cm.geometry.setAttribute('uv2', cm.geometry.attributes.uv);
          }
          if ((cm as THREE.SkinnedMesh).isSkinnedMesh && (cm as THREE.SkinnedMesh).skeleton) {
            (cm as THREE.SkinnedMesh).skeleton.update();
          }
        } else {
          cm.visible = false;
        }
      }
    });
    wrapper.add(clonedRig);
    return wrapper;
  }

  const nextMat = srcMesh.material
    ? buildMaterialForMesh(srcMesh.material)
    : new THREE.MeshStandardMaterial({
        color: mCfg.color || '#cccccc',
        metalness: mCfg.metalness ?? 0.15,
        roughness: mCfg.roughness ?? 0.65,
      });
  if (!srcMesh.material && disposer) {
    disposer.trackMaterial(nextMat);
  }

  const rawGeom = srcMesh.geometry;
  const projGeom =
    mCfg.uvTransform?.projection && mCfg.uvTransform.projection !== 'mesh_uv'
      ? cloneGeometryWithUvProjection(rawGeom, mCfg.uvTransform.projection)
      : rawGeom;
  if (projGeom !== rawGeom && disposer) {
    disposer.trackGeometry(projGeom);
  }

  if (mCfg.uvTransform) {
    applyUvTransformToMaterial(nextMat, mCfg.uvTransform, disposer);
  }

  const mesh = new THREE.Mesh(projGeom, nextMat);
  mesh.castShadow = mCfg.castShadow && !isSoftwareGl;
  mesh.receiveShadow = mCfg.receiveShadow && !isSoftwareGl;
  mesh.name = srcMesh.name;
  if (srcMesh.morphTargetInfluences) {
    mesh.morphTargetInfluences = [...srcMesh.morphTargetInfluences];
  }
  if (srcMesh.morphTargetDictionary) {
    mesh.morphTargetDictionary = { ...srcMesh.morphTargetDictionary };
  }
  if (overrides.aoMap && mesh.geometry.attributes.uv && !mesh.geometry.attributes.uv2) {
    mesh.geometry.setAttribute('uv2', mesh.geometry.attributes.uv);
  }

  wrapper.add(mesh);
  return wrapper;
}

/**
 * Carga un archivo `.glb` o `.gltf` (más archivos acompañantes opcionales como `.bin` o texturas)
 * sin normalizar escala y lo despliega en nodos independientes para la escena activa.
 */
export async function unpackGlbBlobToSceneObjects(
  blob: Blob,
  filenameOrFormat: string,
  assetId: string,
  rootName: string,
  existingObjects: GameObjectData[],
  companionFiles: File[] = []
): Promise<UnpackGlbSceneResult> {
  const manager = new THREE.LoadingManager();
  const tempUrls: string[] = [];

  if (companionFiles.length > 0 && typeof URL.createObjectURL === 'function') {
    const companionByUri = new Map<string, string>();
    for (const file of companionFiles) {
      const objUrl = URL.createObjectURL(file);
      tempUrls.push(objUrl);
      companionByUri.set(file.name, objUrl);
      companionByUri.set(file.name.toLowerCase(), objUrl);
      const webkitRel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
      if (webkitRel) {
        companionByUri.set(webkitRel, objUrl);
      }
    }

    manager.setURLModifier((requestedUrl: string) => {
      if (requestedUrl.startsWith('data:') || requestedUrl.startsWith('blob:')) {
        return requestedUrl;
      }
      const clean = requestedUrl.split('?')[0].split('#')[0];
      const base = clean.split('/').pop() ?? clean;
      return (
        companionByUri.get(clean) ??
        companionByUri.get(base) ??
        companionByUri.get(base.toLowerCase()) ??
        requestedUrl
      );
    });
  }

  try {
    const loader = new GLTFLoader(manager);
    const buffer = await blob.arrayBuffer();
    const gltf = await loader.parseAsync(buffer, '');
    const sceneRoot = gltf.scene ?? new THREE.Group();
    sanitizeBrokenSkinnedMeshes(sceneRoot);
    const animations = Array.isArray(gltf.animations) ? [...gltf.animations] : [];
    const cleanRootName =
      rootName.trim() ||
      filenameOrFormat.replace(/\.[^.]+$/, '') ||
      'Escena_GLB';

    return buildSceneObjectsFromThreeHierarchy(
      sceneRoot,
      assetId,
      cleanRootName,
      existingObjects,
      animations
    );
  } finally {
    for (const u of tempUrls) {
      try {
        URL.revokeObjectURL(u);
      } catch {
        // Ignorar revocación fallida
      }
    }
  }
}
