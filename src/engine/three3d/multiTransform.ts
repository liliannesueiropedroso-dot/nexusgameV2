import * as THREE from 'three';
import { buildObjectMap, getWorldTransform3D } from '../core/sceneGraph';
import type { GameObjectData, Transform3D } from '../core/types';

export interface MultiTransformTargetSnapshot {
  id: string;
  parentId: string | null;
  eulerOrder: THREE.EulerOrder;
  worldPos: { x: number; y: number; z: number };
  worldQuat: { x: number; y: number; z: number; w: number };
  worldScale: { x: number; y: number; z: number };
  parentWorldInvElements: number[] | null;
}

export interface MultiTransformSnapshot {
  targetIds: string[];
  centroid: { x: number; y: number; z: number };
  targets: MultiTransformTargetSnapshot[];
}

const DEFAULT_T3D: Transform3D = {
  x: 0,
  y: 0.5,
  z: 0,
  rx: 0,
  ry: 0,
  rz: 0,
  sx: 1,
  sy: 1,
  sz: 1,
};

function isTransformable3DObject(obj: GameObjectData): boolean {
  if (obj.locked) return false;
  if (obj.type === 'ui_widget') return false;
  return (
    Boolean(obj.transform3d) ||
    obj.type === 'mesh_3d' ||
    obj.type === 'light_3d' ||
    obj.type === 'camera_3d' ||
    obj.type === 'container'
  );
}

/**
 * Resuelve los IDs efectivos a transformar en 3D:
 * - Excluye objetos bloqueados o puramente UI 2D.
 * - Si un ancestro ya está seleccionado, excluye a sus descendientes para no duplicar la transformación.
 */
export function resolveMultiTransformTargetIds(
  objects: GameObjectData[],
  selectedIds: string[]
): string[] {
  if (selectedIds.length === 0) return [];
  const map = buildObjectMap(objects);
  const selectedSet = new Set(selectedIds);
  const result: string[] = [];
  const seen = new Set<string>();

  for (const id of selectedIds) {
    if (seen.has(id)) continue;
    const obj = map.get(id);
    if (!obj || !isTransformable3DObject(obj)) continue;

    let hasSelectedAncestor = false;
    let cursor = obj.parentId;
    const visited = new Set<string>([obj.id]);
    while (cursor && !visited.has(cursor)) {
      visited.add(cursor);
      if (selectedSet.has(cursor)) {
        const anc = map.get(cursor);
        if (anc && isTransformable3DObject(anc)) {
          hasSelectedAncestor = true;
          break;
        }
      }
      cursor = map.get(cursor)?.parentId ?? null;
    }

    if (!hasSelectedAncestor) {
      seen.add(id);
      result.push(id);
    }
  }

  return result;
}

/**
 * Calcula el punto mediano (centroide mundial 3D estilo Blender) de los objetos objetivo.
 */
export function computeSelectionCentroid3D(
  objects: GameObjectData[],
  targetIds: string[]
): { x: number; y: number; z: number } {
  if (targetIds.length === 0) return { x: 0, y: 0, z: 0 };
  const map = buildObjectMap(objects);
  let sx = 0;
  let sy = 0;
  let sz = 0;
  let count = 0;

  for (const id of targetIds) {
    const obj = map.get(id);
    if (!obj) continue;
    const world = getWorldTransform3D(obj, map);
    sx += world.x;
    sy += world.y;
    sz += world.z;
    count++;
  }

  if (count === 0) return { x: 0, y: 0, z: 0 };
  return {
    x: Number((sx / count).toFixed(4)),
    y: Number((sy / count).toFixed(4)),
    z: Number((sz / count).toFixed(4)),
  };
}

function buildWorldMatrixFromT3D(t: Transform3D, order: THREE.EulerOrder): THREE.Matrix4 {
  const pos = new THREE.Vector3(t.x, t.y, t.z);
  const quat = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(
      THREE.MathUtils.degToRad(t.rx),
      THREE.MathUtils.degToRad(t.ry),
      THREE.MathUtils.degToRad(t.rz),
      order
    )
  );
  const scale = new THREE.Vector3(
    Math.abs(t.sx) < 1e-4 ? (t.sx < 0 ? -1e-4 : 1e-4) : t.sx,
    Math.abs(t.sy) < 1e-4 ? (t.sy < 0 ? -1e-4 : 1e-4) : t.sy,
    Math.abs(t.sz) < 1e-4 ? (t.sz < 0 ? -1e-4 : 1e-4) : t.sz
  );
  return new THREE.Matrix4().compose(pos, quat, scale);
}

/**
 * Captura el estado inicial en espacio mundial de todos los objetos seleccionados
 * antes de iniciar un arrastre con el gizmo grupal.
 */
export function captureMultiTransformSnapshot(
  objects: GameObjectData[],
  targetIds: string[]
): MultiTransformSnapshot {
  const map = buildObjectMap(objects);
  const centroid = computeSelectionCentroid3D(objects, targetIds);
  const targets: MultiTransformTargetSnapshot[] = [];

  for (const id of targetIds) {
    const obj = map.get(id);
    if (!obj) continue;
    const order: THREE.EulerOrder = obj.vehicle?.enabled ? 'YXZ' : 'XYZ';
    const world = getWorldTransform3D(obj, map);
    const worldQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        THREE.MathUtils.degToRad(world.rx),
        THREE.MathUtils.degToRad(world.ry),
        THREE.MathUtils.degToRad(world.rz),
        'XYZ'
      )
    );

    let parentWorldInvElements: number[] | null = null;
    if (obj.parentId) {
      const parentObj = map.get(obj.parentId);
      if (parentObj) {
        const pw = getWorldTransform3D(parentObj, map);
        const pMat = buildWorldMatrixFromT3D(pw, parentObj.vehicle?.enabled ? 'YXZ' : 'XYZ');
        parentWorldInvElements = pMat.invert().elements.slice();
      }
    }

    targets.push({
      id: obj.id,
      parentId: obj.parentId,
      eulerOrder: order,
      worldPos: { x: world.x, y: world.y, z: world.z },
      worldQuat: { x: worldQuat.x, y: worldQuat.y, z: worldQuat.z, w: worldQuat.w },
      worldScale: {
        x: Math.abs(world.sx) < 1e-4 ? (world.sx < 0 ? -1e-4 : 1e-4) : world.sx,
        y: Math.abs(world.sy) < 1e-4 ? (world.sy < 0 ? -1e-4 : 1e-4) : world.sy,
        z: Math.abs(world.sz) < 1e-4 ? (world.sz < 0 ? -1e-4 : 1e-4) : world.sz,
      },
      parentWorldInvElements,
    });
  }

  return {
    targetIds: targets.map((t) => t.id),
    centroid,
    targets,
  };
}

/**
 * Aplica traslación, rotación y escala alrededor del pivote mediano (estilo Blender)
 * a todos los objetos capturados en `snapshot`.
 */
export function applyGroupPivotTransformDelta(params: {
  objects: GameObjectData[];
  snapshot: MultiTransformSnapshot;
  pivotPos: { x: number; y: number; z: number };
  pivotQuat: { x: number; y: number; z: number; w: number };
  pivotScale: { x: number; y: number; z: number };
}): GameObjectData[] {
  const { objects, snapshot, pivotPos, pivotQuat, pivotScale } = params;
  if (snapshot.targets.length === 0) return objects;

  const centroid = new THREE.Vector3(
    snapshot.centroid.x,
    snapshot.centroid.y,
    snapshot.centroid.z
  );
  const curPivotPos = new THREE.Vector3(pivotPos.x, pivotPos.y, pivotPos.z);
  const deltaQuat = new THREE.Quaternion(
    pivotQuat.x,
    pivotQuat.y,
    pivotQuat.z,
    pivotQuat.w
  ).normalize();
  const scaleVec = new THREE.Vector3(
    Math.abs(pivotScale.x) < 1e-4 ? 1e-4 : pivotScale.x,
    Math.abs(pivotScale.y) < 1e-4 ? 1e-4 : pivotScale.y,
    Math.abs(pivotScale.z) < 1e-4 ? 1e-4 : pivotScale.z
  );

  const updates = new Map<string, Transform3D>();
  const rel = new THREE.Vector3();
  const initQuat = new THREE.Quaternion();
  const newWorldQuat = new THREE.Quaternion();
  const newWorldScale = new THREE.Vector3();
  const worldMat = new THREE.Matrix4();
  const parentInv = new THREE.Matrix4();
  const localMat = new THREE.Matrix4();
  const outPos = new THREE.Vector3();
  const outQuat = new THREE.Quaternion();
  const outScale = new THREE.Vector3();
  const outEuler = new THREE.Euler();

  for (const tSnap of snapshot.targets) {
    rel.set(
      tSnap.worldPos.x - centroid.x,
      tSnap.worldPos.y - centroid.y,
      tSnap.worldPos.z - centroid.z
    );
    rel.multiply(scaleVec);
    rel.applyQuaternion(deltaQuat);
    const newWorldPos = curPivotPos.clone().add(rel);

    initQuat.set(
      tSnap.worldQuat.x,
      tSnap.worldQuat.y,
      tSnap.worldQuat.z,
      tSnap.worldQuat.w
    );
    newWorldQuat.multiplyQuaternions(deltaQuat, initQuat).normalize();

    newWorldScale.set(
      Math.abs(tSnap.worldScale.x * scaleVec.x) < 1e-4 ? 1e-4 : tSnap.worldScale.x * scaleVec.x,
      Math.abs(tSnap.worldScale.y * scaleVec.y) < 1e-4 ? 1e-4 : tSnap.worldScale.y * scaleVec.y,
      Math.abs(tSnap.worldScale.z * scaleVec.z) < 1e-4 ? 1e-4 : tSnap.worldScale.z * scaleVec.z
    );

    if (tSnap.parentWorldInvElements) {
      worldMat.compose(newWorldPos, newWorldQuat, newWorldScale);
      parentInv.fromArray(tSnap.parentWorldInvElements);
      localMat.multiplyMatrices(parentInv, worldMat);
      localMat.decompose(outPos, outQuat, outScale);
    } else {
      outPos.copy(newWorldPos);
      outQuat.copy(newWorldQuat);
      outScale.copy(newWorldScale);
    }

    outEuler.setFromQuaternion(outQuat, tSnap.eulerOrder);
    updates.set(tSnap.id, {
      x: Number(outPos.x.toFixed(4)),
      y: Number(outPos.y.toFixed(4)),
      z: Number(outPos.z.toFixed(4)),
      rx: Number(THREE.MathUtils.radToDeg(outEuler.x).toFixed(2)),
      ry: Number(THREE.MathUtils.radToDeg(outEuler.y).toFixed(2)),
      rz: Number(THREE.MathUtils.radToDeg(outEuler.z).toFixed(2)),
      sx: Number((Math.abs(outScale.x) < 1e-4 ? 1e-4 : outScale.x).toFixed(5)),
      sy: Number((Math.abs(outScale.y) < 1e-4 ? 1e-4 : outScale.y).toFixed(5)),
      sz: Number((Math.abs(outScale.z) < 1e-4 ? 1e-4 : outScale.z).toFixed(5)),
    });
  }

  return objects.map((obj) => {
    const nextT3d = updates.get(obj.id);
    if (!nextT3d) return obj;
    const mergedT3d = {
      ...(obj.transform3d ?? DEFAULT_T3D),
      ...nextT3d,
    };
    const nextPhysics = syncPhysicsColliderWithScale(obj, mergedT3d);
    return {
      ...obj,
      transform3d: mergedT3d,
      ...(nextPhysics ? { physics3d: nextPhysics } : {}),
    };
  });
}

function safeScaleVal(val: number | undefined, fallback = 1): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  if (Math.abs(n) < 1e-4) return n < 0 ? -1e-4 : 1e-4;
  return n;
}

/**
 * Escala proporcionalmente `physics3d.halfExtents`, `offset` y `radius` cuando cambia la escala 3D (`sx`/`sy`/`sz`)
 * del objeto, evitando desincronización entre la malla visual y el colisionador en Editor, Preview y Exportación.
 */
export function syncPhysicsColliderWithScale(
  prevObj: GameObjectData,
  nextTransform: Transform3D
): GameObjectData['physics3d'] {
  const p3d = prevObj.physics3d;
  if (!p3d) return undefined;
  const prevT = prevObj.transform3d ?? DEFAULT_T3D;
  const psx = Math.abs(safeScaleVal(prevT.sx, 1));
  const psy = Math.abs(safeScaleVal(prevT.sy, 1));
  const psz = Math.abs(safeScaleVal(prevT.sz, 1));
  const nsx = Math.abs(safeScaleVal(nextTransform.sx, 1));
  const nsy = Math.abs(safeScaleVal(nextTransform.sy, 1));
  const nsz = Math.abs(safeScaleVal(nextTransform.sz, 1));

  const rx = nsx / psx;
  const ry = nsy / psy;
  const rz = nsz / psz;

  if (Math.abs(rx - 1) < 1e-5 && Math.abs(ry - 1) < 1e-5 && Math.abs(rz - 1) < 1e-5) {
    return p3d;
  }

  return {
    ...p3d,
    halfExtents: p3d.halfExtents
      ? {
          x: Number(Math.max(0.05, p3d.halfExtents.x * rx).toFixed(3)),
          y: Number(Math.max(0.05, p3d.halfExtents.y * ry).toFixed(3)),
          z: Number(Math.max(0.05, p3d.halfExtents.z * rz).toFixed(3)),
        }
      : p3d.halfExtents,
    offset: p3d.offset
      ? {
          x: Number((p3d.offset.x * rx).toFixed(3)),
          y: Number((p3d.offset.y * ry).toFixed(3)),
          z: Number((p3d.offset.z * rz).toFixed(3)),
        }
      : p3d.offset,
    radius:
      typeof p3d.radius === 'number' && Number.isFinite(p3d.radius)
        ? Number(Math.max(0.05, p3d.radius * Math.max(rx, ry, rz)).toFixed(3))
        : p3d.radius,
  };
}

function isSkeletonHelperNode(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if ((cur as THREE.Object3D & { isSkeletonHelper?: boolean }).isSkeletonHelper) {
      return true;
    }
    cur = cur.parent;
  }
  return false;
}

/**
 * Calcula la caja envolvente mundial de un Object3D ignorando SkeletonHelper y líneas auxiliares,
 * de modo que Enfocar (F) y el recuadro de selección apunten siempre al modelo real.
 */
export function computeBox3WithoutSkeletonHelpers(
  root: THREE.Object3D,
  outBox = new THREE.Box3()
): THREE.Box3 {
  outBox.makeEmpty();
  root.updateWorldMatrix(true, true);
  const meshBox = new THREE.Box3();
  const worldMat = new THREE.Matrix4();

  root.traverse((ch) => {
    if (isSkeletonHelperNode(ch)) return;
    if ((ch as THREE.Line).isLine || (ch as THREE.LineSegments).isLineSegments) return;
    const mesh = ch as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      if (!mesh.geometry.boundingBox) {
        mesh.geometry.computeBoundingBox();
      }
      if (mesh.geometry.boundingBox && !mesh.geometry.boundingBox.isEmpty()) {
        meshBox.copy(mesh.geometry.boundingBox);
        worldMat.copy(mesh.matrixWorld);
        meshBox.applyMatrix4(worldMat);
        outBox.union(meshBox);
      }
    }
  });

  return outBox;
}

/**
 * Aplica un desplazamiento relativo (dx, dy, dz) en unidades del mundo a múltiples objetos 3D.
 */
export function translateObjects3DRelative(
  objects: GameObjectData[],
  selectedIds: string[],
  delta: { dx: number; dy: number; dz: number }
): GameObjectData[] {
  const targetIds = resolveMultiTransformTargetIds(objects, selectedIds);
  if (targetIds.length === 0) return objects;
  const snapshot = captureMultiTransformSnapshot(objects, targetIds);
  return applyGroupPivotTransformDelta({
    objects,
    snapshot,
    pivotPos: {
      x: snapshot.centroid.x + delta.dx,
      y: snapshot.centroid.y + delta.dy,
      z: snapshot.centroid.z + delta.dz,
    },
    pivotQuat: { x: 0, y: 0, z: 0, w: 1 },
    pivotScale: { x: 1, y: 1, z: 1 },
  });
}

export interface ScreenRectPx {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Comprueba si la proyección en pantalla de un volumen 3D (o su centro)
 * intersecta el rectángulo de selección tipo Blender (`Caja`).
 */
export function doesBox3IntersectScreenRect(
  worldBox: THREE.Box3,
  camera: THREE.Camera,
  viewportWidth: number,
  viewportHeight: number,
  rect: ScreenRectPx
): boolean {
  if (worldBox.isEmpty() || viewportWidth <= 0 || viewportHeight <= 0) return false;
  const min = worldBox.min;
  const max = worldBox.max;
  const pts = [
    new THREE.Vector3((min.x + max.x) * 0.5, (min.y + max.y) * 0.5, (min.z + max.z) * 0.5),
    new THREE.Vector3(min.x, min.y, min.z),
    new THREE.Vector3(max.x, min.y, min.z),
    new THREE.Vector3(min.x, max.y, min.z),
    new THREE.Vector3(max.x, max.y, min.z),
    new THREE.Vector3(min.x, min.y, max.z),
    new THREE.Vector3(max.x, min.y, max.z),
    new THREE.Vector3(min.x, max.y, max.z),
    new THREE.Vector3(max.x, max.y, max.z),
  ];

  let projMinX = Infinity;
  let projMinY = Infinity;
  let projMaxX = -Infinity;
  let projMaxY = -Infinity;
  let anyInFront = false;

  for (const p of pts) {
    p.project(camera);
    if (p.z < -1 || p.z > 1) continue;
    anyInFront = true;
    const sx = (p.x * 0.5 + 0.5) * viewportWidth;
    const sy = (-p.y * 0.5 + 0.5) * viewportHeight;
    if (sx < projMinX) projMinX = sx;
    if (sx > projMaxX) projMaxX = sx;
    if (sy < projMinY) projMinY = sy;
    if (sy > projMaxY) projMaxY = sy;
  }

  if (!anyInFront) return false;
  return !(
    projMaxX < rect.left ||
    projMinX > rect.right ||
    projMaxY < rect.top ||
    projMinY > rect.bottom
  );
}

export interface FocusCameraPose {
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
}

/**
 * Calcula la posición y el objetivo de cámara óptimos para enfocar (hacer zoom limpio)
 * sobre el volumen envolvente `boxMin..boxMax` conservando el ángulo actual de vista.
 */
export function computeFocusCameraPose(
  boxMin: { x: number; y: number; z: number },
  boxMax: { x: number; y: number; z: number },
  camPos: { x: number; y: number; z: number },
  orbitTarget: { x: number; y: number; z: number },
  fovDeg = 55
): FocusCameraPose {
  const cx = (boxMin.x + boxMax.x) * 0.5;
  const cy = (boxMin.y + boxMax.y) * 0.5;
  const cz = (boxMin.z + boxMax.z) * 0.5;

  const sx = Math.max(0, boxMax.x - boxMin.x);
  const sy = Math.max(0, boxMax.y - boxMin.y);
  const sz = Math.max(0, boxMax.z - boxMin.z);
  const radius = Math.max(0.35, Math.hypot(sx, sy, sz) * 0.5);

  const halfFovRad = THREE.MathUtils.degToRad(Math.max(15, Math.min(110, fovDeg)) * 0.5);
  const dist = Math.max(0.6, Math.min(240, (radius / Math.sin(halfFovRad)) * 1.18));

  let dx = camPos.x - orbitTarget.x;
  let dy = camPos.y - orbitTarget.y;
  let dz = camPos.z - orbitTarget.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) {
    dx = 0.65;
    dy = 0.45;
    dz = 0.72;
  } else {
    dx /= len;
    dy /= len;
    dz /= len;
  }

  return {
    target: {
      x: Number(cx.toFixed(4)),
      y: Number(cy.toFixed(4)),
      z: Number(cz.toFixed(4)),
    },
    position: {
      x: Number((cx + dx * dist).toFixed(4)),
      y: Number((cy + dy * dist).toFixed(4)),
      z: Number((cz + dz * dist).toFixed(4)),
    },
  };
}

export type CameraViewPreset3D = 'free' | 'top' | 'side';

/**
 * Calcula la posición de cámara para cambiar rápidamente entre vista Superior (Arriba),
 * Lateral o Normal (3D) conservando la distancia actual respecto al objetivo de órbita.
 */
export function computeCameraViewPresetPose(
  preset: CameraViewPreset3D,
  orbitTarget: { x: number; y: number; z: number },
  camPos: { x: number; y: number; z: number }
): { x: number; y: number; z: number } {
  const dist = Math.max(
    2.5,
    Math.hypot(
      camPos.x - orbitTarget.x,
      camPos.y - orbitTarget.y,
      camPos.z - orbitTarget.z
    )
  );
  if (preset === 'top') {
    // Pequeño desplazamiento +Z para evitar bloqueo polar exacto en OrbitControls (phi = 0)
    return {
      x: Number(orbitTarget.x.toFixed(4)),
      y: Number((orbitTarget.y + dist).toFixed(4)),
      z: Number((orbitTarget.z + Math.max(0.004, dist * 0.001)).toFixed(4)),
    };
  }
  if (preset === 'side') {
    return {
      x: Number((orbitTarget.x + dist).toFixed(4)),
      y: Number((orbitTarget.y + Math.max(0.05, dist * 0.02)).toFixed(4)),
      z: Number(orbitTarget.z.toFixed(4)),
    };
  }
  return {
    x: Number((orbitTarget.x + dist * 0.62).toFixed(4)),
    y: Number((orbitTarget.y + dist * 0.48).toFixed(4)),
    z: Number((orbitTarget.z + dist * 0.65).toFixed(4)),
  };
}

/**
 * Detecta si la cámara ha rotado fuera de una dirección fija (Arriba/Lateral).
 * Zoom y desplazamiento lateral (Pan) conservan la dirección, por lo que solo devuelve
 * true cuando el usuario orbita/rota la cámara.
 */
export function hasCameraRotatedAwayFromDirection(
  presetDir: { x: number; y: number; z: number },
  camPos: { x: number; y: number; z: number },
  orbitTarget: { x: number; y: number; z: number },
  dotThreshold = 0.996
): boolean {
  const pLen = Math.hypot(presetDir.x, presetDir.y, presetDir.z);
  const dx = camPos.x - orbitTarget.x;
  const dy = camPos.y - orbitTarget.y;
  const dz = camPos.z - orbitTarget.z;
  const cLen = Math.hypot(dx, dy, dz);
  if (pLen < 1e-5 || cLen < 1e-5) return false;
  const dot = (presetDir.x / pLen) * (dx / cLen) + (presetDir.y / pLen) * (dy / cLen) + (presetDir.z / pLen) * (dz / cLen);
  return dot < dotThreshold;
}

/**
 * Activa o restaura el modo alambre (wireframe) sobre los modelos y terreno dentro de `root`,
 * respetando helpers, líneas de selección, domo de cielo y estado original de cada material.
 */
export function applyWireframeModeToObjectRoot(
  root: THREE.Object3D,
  enabled: boolean,
  skipSubtrees?: Set<THREE.Object3D>
): number {
  let updatedMaterials = 0;
  const visit = (node: THREE.Object3D) => {
    if (skipSubtrees && skipSubtrees.has(node)) return;
    if (isSkeletonHelperNode(node)) return;
    if (!((node as THREE.Line).isLine || (node as THREE.LineSegments).isLineSegments)) {
      const mesh = node as THREE.Mesh;
      if (mesh.isMesh && mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (!mat || typeof mat !== 'object') continue;
          const wireMat = mat as THREE.Material & { wireframe?: boolean };
          if (!('wireframe' in wireMat)) continue;
          mat.userData = mat.userData || {};
          if (mat.userData.__origWireframe === undefined) {
            mat.userData.__origWireframe = Boolean(wireMat.wireframe);
          }
          const nextWire = enabled ? true : Boolean(mat.userData.__origWireframe);
          if (wireMat.wireframe !== nextWire) {
            wireMat.wireframe = nextWire;
            mat.needsUpdate = true;
            updatedMaterials++;
          }
        }
      }
    }
    for (const child of node.children) {
      visit(child);
    }
  };
  visit(root);
  return updatedMaterials;
}

