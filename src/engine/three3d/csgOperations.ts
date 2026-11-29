/**
 * Operaciones Booleanas CSG reales mediante `three-bvh-csg`.
 * Permite unir (ADDITION) o perforar/sustraer (SUBTRACTION) objetos 3D directamente en el editor,
 * preservando cortes limpios/cerrados, normales nítidas y devolviendo geometría serializada lista
 * para el proyecto y exportación HTML5.
 */

import * as THREE from 'three';
import { ADDITION, Brush, Evaluator, HalfEdgeMap, SUBTRACTION } from 'three-bvh-csg';
import { MeshBVH } from 'three-mesh-bvh';
import type { GameObjectData, SerializedCsgGeometry } from '../core/types';
import { buildModularGeometry, serializeBufferGeometry } from './geometryBuilders';

export type CsgBooleanMode = 'union' | 'subtract';

const NON_SOLID_CSG_SHAPES = new Set(['glb', 'terrain', 'water', 'grass_field']);

type CsgPreparedGeometry = THREE.BufferGeometry & {
  boundsTree?: MeshBVH | null;
  halfEdges?: HalfEdgeMap | null;
};

function validateCsgObject(obj: GameObjectData): void {
  if (obj.type !== 'mesh_3d' || !obj.mesh3d) {
    throw new Error(`El objeto "${obj.name}" no es una malla 3D válida para CSG.`);
  }
  if (NON_SOLID_CSG_SHAPES.has(obj.mesh3d.shape)) {
    throw new Error(
      `El objeto "${obj.name}" (${obj.mesh3d.shape}) no es un sólido cerrado compatible con operaciones CSG.`
    );
  }
}

function computeLocalMatrix3D(obj: GameObjectData): THREE.Matrix4 {
  const t = obj.transform3d ?? {
    x: 0,
    y: 0,
    z: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    sx: 1,
    sy: 1,
    sz: 1,
  };
  const sx = Number.isFinite(t.sx) ? Math.max(0.05, t.sx) : 1;
  const sy = Number.isFinite(t.sy) ? Math.max(0.05, t.sy) : 1;
  const sz = Number.isFinite(t.sz) ? Math.max(0.05, t.sz) : 1;
  return new THREE.Matrix4().compose(
    new THREE.Vector3(
      Number.isFinite(t.x) ? t.x : 0,
      Number.isFinite(t.y) ? t.y : 0,
      Number.isFinite(t.z) ? t.z : 0
    ),
    new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        THREE.MathUtils.degToRad(Number.isFinite(t.rx) ? t.rx : 0),
        THREE.MathUtils.degToRad(Number.isFinite(t.ry) ? t.ry : 0),
        THREE.MathUtils.degToRad(Number.isFinite(t.rz) ? t.rz : 0)
      )
    ),
    new THREE.Vector3(sx, sy, sz)
  );
}

function computeWorldMatrix3D(
  obj: GameObjectData,
  allObjects?: GameObjectData[]
): THREE.Matrix4 {
  if (!allObjects || !obj.parentId) {
    return computeLocalMatrix3D(obj);
  }
  const byId = new Map(allObjects.map((o) => [o.id, o]));
  const chain: GameObjectData[] = [];
  const visited = new Set<string>();
  let current: GameObjectData | undefined = obj;
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    chain.push(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  const worldMat = new THREE.Matrix4();
  for (let i = chain.length - 1; i >= 0; i--) {
    worldMat.multiply(computeLocalMatrix3D(chain[i]));
  }
  return worldMat;
}

/**
 * Convierte cualquier BufferGeometry (indexada o no, con drawRange opcional) a geometría
 * limpia no-indexada, filtrando vértices no finitos y triángulos degenerados de área nula,
 * y preservando normales válidas (con respaldo de normal de cara si faltan o son nulas).
 */
export function sanitizeBufferGeometry(geom: THREE.BufferGeometry): THREE.BufferGeometry {
  const posAttr = geom.getAttribute('position');
  const normAttr = geom.getAttribute('normal');
  const uvAttr = geom.getAttribute('uv');
  const indexAttr = geom.getIndex();

  const outPositions: number[] = [];
  const outNormals: number[] = [];
  const outUvs: number[] = [];

  if (posAttr && posAttr.count >= 3) {
    const dr = geom.drawRange;
    const totalCount = indexAttr ? indexAttr.count : posAttr.count;
    const start = Math.max(0, dr?.start ?? 0);
    const end =
      dr && dr.count !== Infinity
        ? Math.min(totalCount, start + dr.count)
        : totalCount;

    const p0 = new THREE.Vector3();
    const p1 = new THREE.Vector3();
    const p2 = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const faceNormal = new THREE.Vector3();
    const nVec = new THREE.Vector3();

    const getIndexAt = (k: number): number => (indexAttr ? indexAttr.getX(k) : k);

    for (let i = start; i + 2 < end; i += 3) {
      const i0 = getIndexAt(i);
      const i1 = getIndexAt(i + 1);
      const i2 = getIndexAt(i + 2);
      if (
        i0 < 0 ||
        i1 < 0 ||
        i2 < 0 ||
        i0 >= posAttr.count ||
        i1 >= posAttr.count ||
        i2 >= posAttr.count
      ) {
        continue;
      }

      p0.fromBufferAttribute(posAttr, i0);
      p1.fromBufferAttribute(posAttr, i1);
      p2.fromBufferAttribute(posAttr, i2);

      if (
        !Number.isFinite(p0.x) ||
        !Number.isFinite(p0.y) ||
        !Number.isFinite(p0.z) ||
        !Number.isFinite(p1.x) ||
        !Number.isFinite(p1.y) ||
        !Number.isFinite(p1.z) ||
        !Number.isFinite(p2.x) ||
        !Number.isFinite(p2.y) ||
        !Number.isFinite(p2.z)
      ) {
        continue;
      }

      e1.subVectors(p1, p0);
      e2.subVectors(p2, p0);
      faceNormal.crossVectors(e1, e2);
      const areaSq = faceNormal.lengthSq();
      if (!Number.isFinite(areaSq) || areaSq < 1e-12) {
        continue;
      }
      faceNormal.normalize();

      outPositions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);

      const indices = [i0, i1, i2];
      for (const idx of indices) {
        if (normAttr && idx < normAttr.count) {
          nVec.fromBufferAttribute(normAttr, idx);
          if (
            Number.isFinite(nVec.x) &&
            Number.isFinite(nVec.y) &&
            Number.isFinite(nVec.z) &&
            nVec.lengthSq() > 1e-10
          ) {
            nVec.normalize();
            outNormals.push(nVec.x, nVec.y, nVec.z);
          } else {
            outNormals.push(faceNormal.x, faceNormal.y, faceNormal.z);
          }
        } else {
          outNormals.push(faceNormal.x, faceNormal.y, faceNormal.z);
        }

        if (uvAttr && idx < uvAttr.count) {
          const u = uvAttr.getX(idx);
          const v = uvAttr.getY(idx);
          outUvs.push(Number.isFinite(u) ? u : 0, Number.isFinite(v) ? v : 0);
        } else {
          outUvs.push(0, 0);
        }
      }
    }
  }

  const clean = new THREE.BufferGeometry();
  clean.setAttribute('position', new THREE.Float32BufferAttribute(outPositions, 3));
  clean.setAttribute('normal', new THREE.Float32BufferAttribute(outNormals, 3));
  clean.setAttribute('uv', new THREE.Float32BufferAttribute(outUvs, 2));
  return clean;
}

function prepareCsgBrush(cleanNonIndexed: THREE.BufferGeometry): Brush {
  const vertCount = cleanNonIndexed.getAttribute('position')?.count ?? 0;
  const indices = new Uint32Array(vertCount);
  for (let i = 0; i < vertCount; i++) {
    indices[i] = i;
  }
  cleanNonIndexed.setIndex(new THREE.BufferAttribute(indices, 1));

  const brush = new Brush(cleanNonIndexed, new THREE.MeshStandardMaterial());
  brush.updateMatrixWorld(true);
  brush.prepareGeometry();

  // Workaround para three-bvh-csg@0.0.18 + three-mesh-bvh@0.10.0:
  // bvhcast ya resuelve resolveTriangleIndex y three-bvh-csg lo invoca por segunda vez,
  // corrompiendo los índices cuando indirect=true. Al reconstruir boundsTree con indirect=false
  // manteniendo el index ya asignado antes de prepareGeometry(), brush._hash no se invalida.
  const geom = brush.geometry as CsgPreparedGeometry;
  geom.boundsTree = new MeshBVH(geom, { targetLeafSize: 3, indirect: false });
  if (!geom.halfEdges) {
    geom.halfEdges = new HalfEdgeMap();
  }
  geom.halfEdges.updateFrom(geom);

  return brush;
}

function makeWorldBrush(obj: GameObjectData, allObjects?: GameObjectData[]): Brush {
  validateCsgObject(obj);
  const rawGeom = obj.mesh3d ? buildModularGeometry(obj.mesh3d) : new THREE.BoxGeometry(1, 1, 1);
  const clean = sanitizeBufferGeometry(rawGeom);
  rawGeom.dispose();

  if ((clean.getAttribute('position')?.count ?? 0) < 3) {
    clean.dispose();
    throw new Error(`El objeto "${obj.name}" no tiene triángulos válidos para CSG.`);
  }

  const worldMat = computeWorldMatrix3D(obj, allObjects);
  clean.applyMatrix4(worldMat);

  const transformedClean = sanitizeBufferGeometry(clean);
  clean.dispose();

  return prepareCsgBrush(transformedClean);
}

function evaluateCsgStep(
  baseBrush: Brush,
  toolBrush: Brush,
  op: typeof ADDITION | typeof SUBTRACTION
): Brush {
  const runWithSplitter = (useCdt: boolean): Brush => {
    const evaluator = new Evaluator() as Evaluator & { useCDTClipping?: boolean };
    evaluator.useGroups = false;
    evaluator.attributes = ['position', 'normal', 'uv'];
    evaluator.useCDTClipping = useCdt;
    return evaluator.evaluate(baseBrush, toolBrush, op);
  };

  try {
    const cdtResult = runWithSplitter(true);
    const cleanCdt = sanitizeBufferGeometry(cdtResult.geometry);
    cdtResult.geometry.dispose();
    if ((cleanCdt.getAttribute('position')?.count ?? 0) >= 3) {
      return prepareCsgBrush(cleanCdt);
    }
    cleanCdt.dispose();
  } catch {
    // Fallback al divisor clásico cuando CDT falla en cortes coplanares o complejos
  }

  const legacyResult = runWithSplitter(false);
  const cleanLegacy = sanitizeBufferGeometry(legacyResult.geometry);
  legacyResult.geometry.dispose();
  return prepareCsgBrush(cleanLegacy);
}

export interface CsgOperationResult {
  geometryJson: SerializedCsgGeometry;
  center: { x: number; y: number; z: number };
  vertexCount: number;
}

export function performCsgOperation(
  baseObj: GameObjectData,
  toolObjects: GameObjectData[],
  mode: CsgBooleanMode,
  allObjects?: GameObjectData[]
): CsgOperationResult {
  if (toolObjects.length === 0) {
    throw new Error('Se requieren al menos dos objetos 3D para ejecutar una operación booleana CSG.');
  }

  let currentBrush = makeWorldBrush(baseObj, allObjects);
  const op = mode === 'union' ? ADDITION : SUBTRACTION;

  try {
    for (const tool of toolObjects) {
      const toolBrush = makeWorldBrush(tool, allObjects);
      let nextBrush: Brush;
      try {
        nextBrush = evaluateCsgStep(currentBrush, toolBrush, op);
      } finally {
        toolBrush.geometry.dispose();
      }
      currentBrush.geometry.dispose();
      currentBrush = nextBrush;

      if ((currentBrush.geometry.getAttribute('position')?.count ?? 0) < 3) {
        throw new Error(
          'La operación CSG no dejó geometría resultante (el objeto fue eliminado por completo o no tiene triángulos válidos).'
        );
      }
    }

    const outGeom = sanitizeBufferGeometry(currentBrush.geometry);
    const vertexCount = outGeom.getAttribute('position')?.count ?? 0;
    if (vertexCount < 3) {
      outGeom.dispose();
      throw new Error(
        'La operación CSG no produjo triángulos válidos.'
      );
    }

    outGeom.computeBoundingBox();
    const box = outGeom.boundingBox ?? new THREE.Box3();
    const centerVec = new THREE.Vector3();
    box.getCenter(centerVec);

    // Centrar vértices alrededor de (0,0,0) y colocar el objeto resultante en centerVec con escala 1,1,1
    outGeom.translate(-centerVec.x, -centerVec.y, -centerVec.z);
    outGeom.computeBoundingBox();
    outGeom.computeBoundingSphere();

    const geometryJson = serializeBufferGeometry(outGeom);
    outGeom.dispose();

    return {
      geometryJson,
      center: { x: centerVec.x, y: centerVec.y, z: centerVec.z },
      vertexCount,
    };
  } finally {
    currentBrush.geometry.dispose();
  }
}

