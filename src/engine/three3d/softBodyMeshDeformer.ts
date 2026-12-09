import * as THREE from 'three';
import type { SoftBodyConfig } from '../core/types';
import {
  normalizeSoftBodyKind,
  type SoftBodyLocalBounds,
  type SoftBodySimulationState,
} from '../physics/softBodyPhysics';

interface TriVert {
  px: number;
  py: number;
  pz: number;
  nx: number;
  ny: number;
  nz: number;
  u: number;
  v: number;
}

function axisComponent(v: TriVert, axis: 'x' | 'y' | 'z'): number {
  return axis === 'x' ? v.px : axis === 'y' ? v.py : v.pz;
}

function lerpTriVert(a: TriVert, b: TriVert, t: number): TriVert {
  const nx = a.nx + (b.nx - a.nx) * t;
  const ny = a.ny + (b.ny - a.ny) * t;
  const nz = a.nz + (b.nz - a.nz) * t;
  const nl = Math.hypot(nx, ny, nz) || 1;
  return {
    px: a.px + (b.px - a.px) * t,
    py: a.py + (b.py - a.py) * t,
    pz: a.pz + (b.pz - a.pz) * t,
    nx: nx / nl,
    ny: ny / nl,
    nz: nz / nl,
    u: a.u + (b.u - a.u) * t,
    v: a.v + (b.v - a.v) * t,
  };
}

function sliceTrianglesByPlane(
  tris: TriVert[],
  axis: 'x' | 'y' | 'z',
  planeVal: number,
  maxOutputTris = 18000
): TriVert[] {
  if (tris.length / 3 >= maxOutputTris) return tris;
  const out: TriVert[] = [];
  const eps = 1e-5;

  for (let i = 0; i + 2 < tris.length; i += 3) {
    const v0 = tris[i];
    const v1 = tris[i + 1];
    const v2 = tris[i + 2];
    const d0 = axisComponent(v0, axis) - planeVal;
    const d1 = axisComponent(v1, axis) - planeVal;
    const d2 = axisComponent(v2, axis) - planeVal;

    const p0 = d0 > eps;
    const p1 = d1 > eps;
    const p2 = d2 > eps;
    const n0 = d0 < -eps;
    const n1 = d1 < -eps;
    const n2 = d2 < -eps;

    if ((!p0 && !p1 && !p2) || (!n0 && !n1 && !n2)) {
      out.push(v0, v1, v2);
      continue;
    }

    // Identificar el vértice solitario de un lado y los otros dos en orden de devanado
    const posCount = (p0 ? 1 : 0) + (p1 ? 1 : 0) + (p2 ? 1 : 0);
    let solo: TriVert;
    let a: TriVert;
    let b: TriVert;
    let dSolo: number;
    let dA: number;
    let dB: number;

    if (posCount === 1) {
      if (p0) {
        solo = v0; a = v1; b = v2; dSolo = d0; dA = d1; dB = d2;
      } else if (p1) {
        solo = v1; a = v2; b = v0; dSolo = d1; dA = d2; dB = d0;
      } else {
        solo = v2; a = v0; b = v1; dSolo = d2; dA = d0; dB = d1;
      }
    } else {
      // 1 vértice negativo (o 0/neg) y 2 positivos -> solitario es el negativo
      if (n0 && !n1 && !n2) {
        solo = v0; a = v1; b = v2; dSolo = d0; dA = d1; dB = d2;
      } else if (n1 && !n0 && !n2) {
        solo = v1; a = v2; b = v0; dSolo = d1; dA = d2; dB = d0;
      } else {
        solo = v2; a = v0; b = v1; dSolo = d2; dA = d0; dB = d1;
      }
    }

    const tA = dSolo / (dSolo - dA || 1e-8);
    const tB = dSolo / (dSolo - dB || 1e-8);
    const iA = lerpTriVert(solo, a, Math.max(0, Math.min(1, tA)));
    const iB = lerpTriVert(solo, b, Math.max(0, Math.min(1, tB)));

    out.push(solo, iA, iB);
    out.push(iA, a, b);
    out.push(iA, b, iB);
  }
  return out;
}

/**
 * Subdivide cualquier BufferGeometry (Plane, Box, Cylinder o malla GLB) a lo largo de
 * los ejes de deformación indicados, conservando normales y coordenadas UV exactas.
 */
export function subdivideGeometryForSoftBody(
  sourceGeom: THREE.BufferGeometry,
  subdivisions: number,
  kind: 'cloth' | 'rope' | 'chain',
  primaryAxis: 'x' | 'y' | 'z',
  clothU: 'x' | 'y' | 'z',
  clothV: 'x' | 'y' | 'z'
): THREE.BufferGeometry {
  const posAttr = sourceGeom.getAttribute('position');
  if (!posAttr || posAttr.count < 3) return sourceGeom.clone();

  const normAttr = sourceGeom.getAttribute('normal');
  const uvAttr = sourceGeom.getAttribute('uv');
  const index = sourceGeom.getIndex();

  const readVert = (idx: number): TriVert => ({
    px: posAttr.getX(idx),
    py: posAttr.getY(idx),
    pz: posAttr.getZ(idx),
    nx: normAttr ? normAttr.getX(idx) : 0,
    ny: normAttr ? normAttr.getY(idx) : 1,
    nz: normAttr ? normAttr.getZ(idx) : 0,
    u: uvAttr ? uvAttr.getX(idx) : 0,
    v: uvAttr ? uvAttr.getY(idx) : 0,
  });

  let tris: TriVert[] = [];
  if (index) {
    const arr = index.array;
    for (let i = 0; i + 2 < arr.length; i += 3) {
      tris.push(readVert(arr[i]), readVert(arr[i + 1]), readVert(arr[i + 2]));
    }
  } else {
    for (let i = 0; i + 2 < posAttr.count; i += 3) {
      tris.push(readVert(i), readVert(i + 1), readVert(i + 2));
    }
  }
  if (tris.length < 3) return sourceGeom.clone();

  sourceGeom.computeBoundingBox();
  const bb = sourceGeom.boundingBox ?? new THREE.Box3();
  const divs = Math.max(2, Math.min(24, Math.round(subdivisions || 8)));

  const axesToSlice: Array<'x' | 'y' | 'z'> =
    kind === 'cloth'
      ? clothU === clothV
        ? [clothU]
        : [clothU, clothV]
      : [primaryAxis];

  for (const ax of axesToSlice) {
    const minA = ax === 'x' ? bb.min.x : ax === 'y' ? bb.min.y : bb.min.z;
    const maxA = ax === 'x' ? bb.max.x : ax === 'y' ? bb.max.y : bb.max.z;
    const span = maxA - minA;
    if (span < 1e-4) continue;
    for (let k = 1; k < divs; k++) {
      const planeVal = minA + (k / divs) * span;
      tris = sliceTrianglesByPlane(tris, ax, planeVal);
    }
  }

  const outPos = new Float32Array(tris.length * 3);
  const outNorm = new Float32Array(tris.length * 3);
  const outUv = new Float32Array(tris.length * 2);
  for (let i = 0; i < tris.length; i++) {
    const t = tris[i];
    outPos[i * 3] = t.px;
    outPos[i * 3 + 1] = t.py;
    outPos[i * 3 + 2] = t.pz;
    outNorm[i * 3] = t.nx;
    outNorm[i * 3 + 1] = t.ny;
    outNorm[i * 3 + 2] = t.nz;
    outUv[i * 2] = t.u;
    outUv[i * 2 + 1] = t.v;
  }

  const out = new THREE.BufferGeometry();
  const posB = new THREE.BufferAttribute(outPos, 3);
  posB.setUsage(THREE.DynamicDrawUsage);
  out.setAttribute('position', posB);
  out.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
  if (!normAttr) out.computeVertexNormals();
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/**
 * Mide los límites del objeto 3D en espacio escalado relativo a su nodo raíz
 * (para que una escala `(4, 1, 3)` sea un paño real de 4x3m en Verlet).
 */
export function measureRootSoftBodyBounds(
  ownerRoot: THREE.Object3D,
  fallbackBounds?: SoftBodyLocalBounds
): SoftBodyLocalBounds {
  const prevPos = ownerRoot.position.clone();
  const prevQuat = ownerRoot.quaternion.clone();
  ownerRoot.position.set(0, 0, 0);
  ownerRoot.quaternion.identity();
  ownerRoot.updateMatrixWorld(true);

  const v = new THREE.Vector3();
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  let found = false;

  ownerRoot.traverse((ch) => {
    const m = ch as THREE.Mesh;
    if (!m.isMesh || !m.geometry || m.userData.isSoftBodyHelper) return;
    const posAttr = m.geometry.getAttribute('position');
    if (!posAttr) return;
    for (let i = 0; i < posAttr.count; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(m.matrixWorld);
      if (v.x < minX) minX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.z < minZ) minZ = v.z;
      if (v.x > maxX) maxX = v.x;
      if (v.y > maxY) maxY = v.y;
      if (v.z > maxZ) maxZ = v.z;
      found = true;
    }
  });

  ownerRoot.position.copy(prevPos);
  ownerRoot.quaternion.copy(prevQuat);
  ownerRoot.updateMatrixWorld(true);

  if (!found || !Number.isFinite(minX)) {
    return fallbackBounds ?? { minX: -2, minY: -2, minZ: -0.05, maxX: 2, maxY: 0, maxZ: 0.05 };
  }
  return { minX, minY, minZ, maxX, maxY, maxZ };
}

interface BoundChildMesh {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  vertexCount: number;
  // Para cloth: uFrac, vFrac, nOffset
  // Para rope/chain: tFrac, crossA, crossB
  weightsA: Float32Array;
  weightsB: Float32Array;
  weightsC: Float32Array;
}

export interface SoftBodyMeshDeformerHandle {
  kind: 'cloth' | 'rope' | 'chain';
  ownerRoot: THREE.Object3D;
  bounds: SoftBodyLocalBounds;
  boundMeshes: BoundChildMesh[];
  disposableGeometries: THREE.BufferGeometry[];
  skeletonRoot?: THREE.Bone;
  bones: THREE.Bone[];
  skeletonHelper?: THREE.SkeletonHelper;
  anchorMarkersGroup?: THREE.Group;
  anchorMarkerMeshes: THREE.Mesh[];
  anchorMarkerIndices: number[];
  disposableHelpers: Array<{ dispose: () => void }>;
  // Vectores de cuadro de torsión para cuerdas/cadenas
  frameTanX: Float32Array;
  frameTanY: Float32Array;
  frameTanZ: Float32Array;
  frameNorX: Float32Array;
  frameNorY: Float32Array;
  frameNorZ: Float32Array;
  frameBinX: Float32Array;
  frameBinY: Float32Array;
  frameBinZ: Float32Array;
  refNormal: THREE.Vector3;
  refBinormal: THREE.Vector3;
}

/**
 * Vincula directamente las mallas reales del objeto 3D (primitiva o GLB prefab) a la simulación Verlet:
 * subdivide la geometría según `subdivisions` y precalcula pesos locales FFD / columna vertebral
 * sin crear esferas artificiales.
 */
export function bindObjectToSoftBodyDeformer(
  ownerRoot: THREE.Object3D,
  sim: SoftBodySimulationState,
  cfg: SoftBodyConfig,
  bounds: SoftBodyLocalBounds,
  options?: {
    showSkeletonHelper?: boolean;
    showAnchorMarkers?: boolean;
    wireframe?: boolean;
  }
): SoftBodyMeshDeformerHandle {
  const normKind = normalizeSoftBodyKind(cfg.kind);
  const prevPos = ownerRoot.position.clone();
  const prevQuat = ownerRoot.quaternion.clone();
  ownerRoot.position.set(0, 0, 0);
  ownerRoot.quaternion.identity();
  ownerRoot.updateMatrixWorld(true);

  const boundMeshes: BoundChildMesh[] = [];
  const disposableGeometries: THREE.BufferGeometry[] = [];
  const disposableHelpers: Array<{ dispose: () => void }> = [];

  const axisVal3 = (vx: number, vy: number, vz: number, ax: 'x' | 'y' | 'z') =>
    ax === 'x' ? vx : ax === 'y' ? vy : vz;

  const spanU = Math.max(
    0.05,
    (sim.clothAxisU === 'x'
      ? bounds.maxX - bounds.minX
      : sim.clothAxisU === 'y'
        ? bounds.maxY - bounds.minY
        : bounds.maxZ - bounds.minZ)
  );
  const minU =
    sim.clothAxisU === 'x' ? bounds.minX : sim.clothAxisU === 'y' ? bounds.minY : bounds.minZ;
  const maxV =
    sim.clothAxisV === 'x' ? bounds.maxX : sim.clothAxisV === 'y' ? bounds.maxY : bounds.maxZ;
  const minV =
    sim.clothAxisV === 'x' ? bounds.minX : sim.clothAxisV === 'y' ? bounds.minY : bounds.minZ;
  const spanV = Math.max(0.05, maxV - minV);
  const midN =
    0.5 *
    ((sim.clothAxisN === 'x'
      ? bounds.minX + bounds.maxX
      : sim.clothAxisN === 'y'
        ? bounds.minY + bounds.maxY
        : bounds.minZ + bounds.maxZ));

  // Eje primario y ortogonales para soga/cadena
  const pAx = sim.deformAxis;
  const crossAxA: 'x' | 'y' | 'z' = pAx === 'y' ? 'x' : pAx === 'x' ? 'y' : 'x';
  const crossAxB: 'x' | 'y' | 'z' = pAx === 'y' ? 'z' : pAx === 'x' ? 'z' : 'y';
  const startP =
    pAx === 'y'
      ? bounds.maxY
      : pAx === 'x'
        ? bounds.minX
        : bounds.minZ;
  const endP =
    pAx === 'y'
      ? bounds.minY
      : pAx === 'x'
        ? bounds.maxX
        : bounds.maxZ;
  const spanP = endP - startP || 1;
  const sumAxisBounds = (ax: 'x' | 'y' | 'z') =>
    ax === 'x' ? bounds.minX + bounds.maxX : ax === 'y' ? bounds.minY + bounds.maxY : bounds.minZ + bounds.maxZ;
  const midA = 0.5 * sumAxisBounds(crossAxA);
  const midB = 0.5 * sumAxisBounds(crossAxB);

  const targetMeshes: THREE.Mesh[] = [];
  ownerRoot.traverse((ch) => {
    const m = ch as THREE.Mesh;
    if (m.isMesh && m.geometry && !m.userData.isSoftBodyHelper) {
      targetMeshes.push(m);
    }
  });

  const tmpV = new THREE.Vector3();
  for (const m of targetMeshes) {
    const subGeom = subdivideGeometryForSoftBody(
      m.geometry,
      sim.subdivisions,
      normKind,
      sim.deformAxis,
      sim.clothAxisU,
      sim.clothAxisV
    );
    disposableGeometries.push(subGeom);
    m.geometry = subGeom;
    m.frustumCulled = false;

    const adjustMat = (mat: THREE.Material) => {
      const sm = mat as THREE.MeshStandardMaterial;
      if (normKind === 'cloth') sm.side = THREE.DoubleSide;
      if (typeof options?.wireframe === 'boolean' && 'wireframe' in sm) {
        sm.wireframe = options.wireframe;
      }
      sm.needsUpdate = true;
    };
    if (Array.isArray(m.material)) m.material.forEach(adjustMat);
    else if (m.material) adjustMat(m.material);

    const posAttr = subGeom.getAttribute('position') as THREE.BufferAttribute;
    const vCount = posAttr.count;
    const weightsA = new Float32Array(vCount);
    const weightsB = new Float32Array(vCount);
    const weightsC = new Float32Array(vCount);

    for (let i = 0; i < vCount; i++) {
      tmpV.fromBufferAttribute(posAttr, i).applyMatrix4(m.matrixWorld);
      if (normKind === 'cloth') {
        const uVal = axisVal3(tmpV.x, tmpV.y, tmpV.z, sim.clothAxisU);
        const vVal = axisVal3(tmpV.x, tmpV.y, tmpV.z, sim.clothAxisV);
        const nVal = axisVal3(tmpV.x, tmpV.y, tmpV.z, sim.clothAxisN);
        weightsA[i] = Math.max(0, Math.min(1, (uVal - minU) / spanU));
        weightsB[i] = Math.max(0, Math.min(1, (maxV - vVal) / spanV));
        weightsC[i] = nVal - midN;
      } else {
        const pVal = axisVal3(tmpV.x, tmpV.y, tmpV.z, pAx);
        const cA = axisVal3(tmpV.x, tmpV.y, tmpV.z, crossAxA) - midA;
        const cB = axisVal3(tmpV.x, tmpV.y, tmpV.z, crossAxB) - midB;
        weightsA[i] = Math.max(0, Math.min(1, (pVal - startP) / spanP));
        weightsB[i] = cA;
        weightsC[i] = cB;
      }
    }

    boundMeshes.push({
      mesh: m,
      geometry: subGeom,
      vertexCount: vCount,
      weightsA,
      weightsB,
      weightsC,
    });
  }

  ownerRoot.position.copy(prevPos);
  ownerRoot.quaternion.copy(prevQuat);
  ownerRoot.updateMatrixWorld(true);

  const axisVec = (ax: 'x' | 'y' | 'z') =>
    new THREE.Vector3(ax === 'x' ? 1 : 0, ax === 'y' ? 1 : 0, ax === 'z' ? 1 : 0);
  const refNormal = axisVec(crossAxA);
  const refBinormal = axisVec(crossAxB);

  // Esqueleto de huesos dinámico siguiendo nodos Verlet
  const bones: THREE.Bone[] = [];
  let skeletonRoot: THREE.Bone | undefined;
  let skeletonHelper: THREE.SkeletonHelper | undefined;

  if (sim.useDynamicSkeleton || options?.showSkeletonHelper) {
    skeletonRoot = new THREE.Bone();
    skeletonRoot.name = 'SoftBodyRootBone';
    skeletonRoot.userData.isSoftBodyHelper = true;
    const boneSourceCount = normKind === 'cloth' ? sim.rows : sim.nodes.length;
    let parentBone: THREE.Bone = skeletonRoot;
    const midCol = Math.floor(sim.cols * 0.5);
    for (let i = 0; i < boneSourceCount; i++) {
      const b = new THREE.Bone();
      b.name = `SoftBodyBone_${i}`;
      const nodeIdx = normKind === 'cloth' ? i * sim.cols + midCol : i;
      const nd = sim.nodes[Math.min(sim.nodes.length - 1, nodeIdx)];
      if (i === 0) {
        b.position.set(nd.x, nd.y, nd.z);
      } else {
        const prevIdx = normKind === 'cloth' ? (i - 1) * sim.cols + midCol : i - 1;
        const pNd = sim.nodes[Math.min(sim.nodes.length - 1, prevIdx)];
        b.position.set(nd.x - pNd.x, nd.y - pNd.y, nd.z - pNd.z);
      }
      parentBone.add(b);
      bones.push(b);
      parentBone = b;
    }
    if (options?.showSkeletonHelper) {
      skeletonHelper = new THREE.SkeletonHelper(skeletonRoot);
      skeletonHelper.userData.isSoftBodyHelper = true;
    }
  }

  let anchorMarkersGroup: THREE.Group | undefined;
  const anchorMarkerMeshes: THREE.Mesh[] = [];
  const anchorMarkerIndices: number[] = [];
  if (options?.showAnchorMarkers) {
    anchorMarkersGroup = new THREE.Group();
    anchorMarkersGroup.userData.isSoftBodyHelper = true;
    const pinGeo = new THREE.SphereGeometry(0.11, 10, 8);
    const pinMat = new THREE.MeshBasicMaterial({ color: '#10b981' });
    disposableHelpers.push(pinGeo, pinMat);
    for (let i = 0; i < sim.nodes.length; i++) {
      if (!sim.nodes[i].pinned) continue;
      const pm = new THREE.Mesh(pinGeo, pinMat);
      pm.userData.isSoftBodyHelper = true;
      pm.position.set(sim.nodes[i].x, sim.nodes[i].y, sim.nodes[i].z);
      anchorMarkersGroup.add(pm);
      anchorMarkerMeshes.push(pm);
      anchorMarkerIndices.push(i);
    }
  }

  const nodeCount = Math.max(2, sim.nodes.length);
  return {
    kind: normKind,
    ownerRoot,
    bounds,
    boundMeshes,
    disposableGeometries,
    skeletonRoot,
    bones,
    skeletonHelper,
    anchorMarkersGroup,
    anchorMarkerMeshes,
    anchorMarkerIndices,
    disposableHelpers,
    frameTanX: new Float32Array(nodeCount),
    frameTanY: new Float32Array(nodeCount),
    frameTanZ: new Float32Array(nodeCount),
    frameNorX: new Float32Array(nodeCount),
    frameNorY: new Float32Array(nodeCount),
    frameNorZ: new Float32Array(nodeCount),
    frameBinX: new Float32Array(nodeCount),
    frameBinY: new Float32Array(nodeCount),
    frameBinZ: new Float32Array(nodeCount),
    refNormal,
    refBinormal,
  };
}

const _invChildMat = new THREE.Matrix4();
const _ownerWorldQuat = new THREE.Quaternion();
const _scratchRefN = new THREE.Vector3();
const _scratchRefB = new THREE.Vector3();
const _scratchTan = new THREE.Vector3();
const _scratchNor = new THREE.Vector3();
const _scratchBin = new THREE.Vector3();

/**
 * Actualiza los vértices reales de cada malla vinculada + esqueleto óseo + marcadores de anclaje
 * a partir del estado Verlet actual (cero asignaciones GC en 60 FPS).
 */
export function syncObjectToSoftBodyDeformer(
  handle: SoftBodyMeshDeformerHandle,
  sim: SoftBodySimulationState
): void {
  handle.ownerRoot.updateMatrixWorld(true);
  handle.ownerRoot.getWorldQuaternion(_ownerWorldQuat);

  if (handle.kind === 'cloth') {
    const cols = Math.max(2, sim.cols);
    const rows = Math.max(2, sim.rows);

    for (const bm of handle.boundMeshes) {
      _invChildMat.copy(bm.mesh.matrixWorld).invert();
      const e = _invChildMat.elements;
      const posAttr = bm.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const limit = Math.min(bm.vertexCount, Math.floor(arr.length / 3));

      for (let i = 0; i < limit; i++) {
        const uf = bm.weightsA[i] * (cols - 1);
        const vf = bm.weightsB[i] * (rows - 1);
        const nOff = bm.weightsC[i];

        const c0 = Math.min(cols - 1, Math.max(0, Math.floor(uf)));
        const r0 = Math.min(rows - 1, Math.max(0, Math.floor(vf)));
        const c1 = Math.min(cols - 1, c0 + 1);
        const r1 = Math.min(rows - 1, r0 + 1);
        const fu = uf - c0;
        const fv = vf - r0;

        const n00 = sim.nodes[r0 * cols + c0];
        const n10 = sim.nodes[r0 * cols + c1];
        const n01 = sim.nodes[r1 * cols + c0];
        const n11 = sim.nodes[r1 * cols + c1];

        const w00 = (1 - fu) * (1 - fv);
        const w10 = fu * (1 - fv);
        const w01 = (1 - fu) * fv;
        const w11 = fu * fv;

        let wx = n00.x * w00 + n10.x * w10 + n01.x * w01 + n11.x * w11;
        let wy = n00.y * w00 + n10.y * w10 + n01.y * w01 + n11.y * w11;
        let wz = n00.z * w00 + n10.z * w10 + n01.z * w01 + n11.z * w11;

        if (Math.abs(nOff) > 1e-5) {
          // Normal superficial de la celda para espesor
          const cL = sim.nodes[r0 * cols + Math.max(0, c0 - 1)];
          const cR = sim.nodes[r0 * cols + c1];
          const rU = sim.nodes[Math.max(0, r0 - 1) * cols + c0];
          const rD = sim.nodes[r1 * cols + c0];
          const tx = cR.x - cL.x;
          const ty = cR.y - cL.y;
          const tz = cR.z - cL.z;
          const bx = rD.x - rU.x;
          const by = rD.y - rU.y;
          const bz = rD.z - rU.z;
          const nx = ty * bz - tz * by;
          const ny = tz * bx - tx * bz;
          const nz = tx * by - ty * bx;
          const nl = Math.hypot(nx, ny, nz) || 1;
          wx += (nx / nl) * nOff;
          wy += (ny / nl) * nOff;
          wz += (nz / nl) * nOff;
        }

        const i3 = i * 3;
        arr[i3] = e[0] * wx + e[4] * wy + e[8] * wz + e[12];
        arr[i3 + 1] = e[1] * wx + e[5] * wy + e[9] * wz + e[13];
        arr[i3 + 2] = e[2] * wx + e[6] * wy + e[10] * wz + e[14];
      }

      posAttr.needsUpdate = true;
      bm.geometry.computeVertexNormals();
      bm.geometry.computeBoundingSphere();
    }
  } else {
    // Soga o Cadena: frames continuos sin torsión brusca a lo largo de la espina Verlet
    const nCount = sim.nodes.length;
    if (nCount >= 2) {
      _scratchRefN.copy(handle.refNormal).applyQuaternion(_ownerWorldQuat).normalize();
      _scratchRefB.copy(handle.refBinormal).applyQuaternion(_ownerWorldQuat).normalize();

      for (let i = 0; i < nCount; i++) {
        const prev = sim.nodes[Math.max(0, i - 1)];
        const next = sim.nodes[Math.min(nCount - 1, i + 1)];
        _scratchTan.set(next.x - prev.x, next.y - prev.y, next.z - prev.z);
        if (_scratchTan.lengthSq() < 1e-8) _scratchTan.set(0, -1, 0);
        else _scratchTan.normalize();

        if (i === 0) {
          _scratchBin.crossVectors(_scratchTan, _scratchRefN);
          if (_scratchBin.lengthSq() < 1e-6) {
            _scratchBin.crossVectors(_scratchTan, _scratchRefB);
          }
          _scratchBin.normalize();
          _scratchNor.crossVectors(_scratchBin, _scratchTan).normalize();
        } else {
          // Transporte paralelo desde el cuadro previo para evitar giros repentinos
          _scratchNor.set(handle.frameNorX[i - 1], handle.frameNorY[i - 1], handle.frameNorZ[i - 1]);
          const dot = _scratchNor.dot(_scratchTan);
          _scratchNor.addScaledVector(_scratchTan, -dot);
          if (_scratchNor.lengthSq() < 1e-6) {
            _scratchNor.crossVectors(_scratchRefB, _scratchTan);
          }
          _scratchNor.normalize();
          _scratchBin.crossVectors(_scratchTan, _scratchNor).normalize();
        }

        handle.frameTanX[i] = _scratchTan.x;
        handle.frameTanY[i] = _scratchTan.y;
        handle.frameTanZ[i] = _scratchTan.z;
        handle.frameNorX[i] = _scratchNor.x;
        handle.frameNorY[i] = _scratchNor.y;
        handle.frameNorZ[i] = _scratchNor.z;
        handle.frameBinX[i] = _scratchBin.x;
        handle.frameBinY[i] = _scratchBin.y;
        handle.frameBinZ[i] = _scratchBin.z;
      }

      const maxSeg = nCount - 1;
      for (const bm of handle.boundMeshes) {
        _invChildMat.copy(bm.mesh.matrixWorld).invert();
        const e = _invChildMat.elements;
        const posAttr = bm.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        const limit = Math.min(bm.vertexCount, Math.floor(arr.length / 3));

        for (let i = 0; i < limit; i++) {
          const tf = bm.weightsA[i] * maxSeg;
          const idx0 = Math.min(maxSeg, Math.max(0, Math.floor(tf)));
          const idx1 = Math.min(maxSeg, idx0 + 1);
          const f = tf - idx0;

          const p0 = sim.nodes[idx0];
          const p1 = sim.nodes[idx1];
          const cx = p0.x + (p1.x - p0.x) * f;
          const cy = p0.y + (p1.y - p0.y) * f;
          const cz = p0.z + (p1.z - p0.z) * f;

          let nX = handle.frameNorX[idx0] + (handle.frameNorX[idx1] - handle.frameNorX[idx0]) * f;
          let nY = handle.frameNorY[idx0] + (handle.frameNorY[idx1] - handle.frameNorY[idx0]) * f;
          let nZ = handle.frameNorZ[idx0] + (handle.frameNorZ[idx1] - handle.frameNorZ[idx0]) * f;
          const nl = Math.hypot(nX, nY, nZ) || 1;
          nX /= nl; nY /= nl; nZ /= nl;

          let bX = handle.frameBinX[idx0] + (handle.frameBinX[idx1] - handle.frameBinX[idx0]) * f;
          let bY = handle.frameBinY[idx0] + (handle.frameBinY[idx1] - handle.frameBinY[idx0]) * f;
          let bZ = handle.frameBinZ[idx0] + (handle.frameBinZ[idx1] - handle.frameBinZ[idx0]) * f;
          const bl = Math.hypot(bX, bY, bZ) || 1;
          bX /= bl; bY /= bl; bZ /= bl;

          const ca = bm.weightsB[i];
          const cb = bm.weightsC[i];
          const wx = cx + nX * ca + bX * cb;
          const wy = cy + nY * ca + bY * cb;
          const wz = cz + nZ * ca + bZ * cb;

          const i3 = i * 3;
          arr[i3] = e[0] * wx + e[4] * wy + e[8] * wz + e[12];
          arr[i3 + 1] = e[1] * wx + e[5] * wy + e[9] * wz + e[13];
          arr[i3 + 2] = e[2] * wx + e[6] * wy + e[10] * wz + e[14];
        }

        posAttr.needsUpdate = true;
        bm.geometry.computeVertexNormals();
        bm.geometry.computeBoundingSphere();
      }
    }
  }

  // Actualizar cadena de huesos dinámicos en mundo
  if (handle.bones.length > 0) {
    const midCol = Math.floor(sim.cols * 0.5);
    for (let i = 0; i < handle.bones.length; i++) {
      const b = handle.bones[i];
      const nIdx = handle.kind === 'cloth' ? Math.min(sim.nodes.length - 1, i * sim.cols + midCol) : i;
      const nd = sim.nodes[Math.min(sim.nodes.length - 1, nIdx)];
      if (i === 0) {
        b.position.set(nd.x, nd.y, nd.z);
      } else {
        const pIdx = handle.kind === 'cloth' ? Math.min(sim.nodes.length - 1, (i - 1) * sim.cols + midCol) : i - 1;
        const pNd = sim.nodes[Math.min(sim.nodes.length - 1, pIdx)];
        b.position.set(nd.x - pNd.x, nd.y - pNd.y, nd.z - pNd.z);
      }
      b.updateMatrixWorld(true);
    }
  }

  // Sincronizar marcadores de anclaje si están activos
  for (let i = 0; i < handle.anchorMarkerMeshes.length; i++) {
    const ni = handle.anchorMarkerIndices[i];
    const nd = sim.nodes[ni];
    if (nd) {
      handle.anchorMarkerMeshes[i].position.set(nd.x, nd.y, nd.z);
    }
  }
}

export function disposeSoftBodyDeformer(handle: SoftBodyMeshDeformerHandle): void {
  for (const g of handle.disposableGeometries) g.dispose();
  for (const h of handle.disposableHelpers) h.dispose();
  if (handle.skeletonHelper) handle.skeletonHelper.dispose();
}
