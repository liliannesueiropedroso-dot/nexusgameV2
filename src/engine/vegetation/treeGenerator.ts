import * as THREE from 'three';
import type { WindFoliageConfig } from '../core/types';
import { mulberry32, resolveWindFoliageConfig, type ResolvedWindFoliageConfig } from './species';

export interface TreeTrunkColliderCapsule {
  cx: number;
  cy: number;
  cz: number;
  radius: number;
  halfHeight: number;
  totalHeight: number;
}

export interface ProceduralTreeRawData {
  barkPositions: number[];
  barkNormals: number[];
  barkUvs: number[];
  barkIndices: number[];
  leafPositions: number[];
  leafNormals: number[];
  leafUvs: number[];
  leafMasks: number[];
  leafIndices: number[];
}

function appendTaperedTube(
  outPos: number[],
  outNorm: number[],
  outUv: number[],
  outIdx: number[],
  points: Array<{ x: number; y: number; z: number }>,
  rStart: number,
  rEnd: number,
  radialSegs: number,
  flareFactor: number
): void {
  const segCount = points.length - 1;
  if (segCount < 1) return;
  const baseVert = outPos.length / 3;

  const up = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const refVec = new THREE.Vector3(1, 0, 0);

  for (let i = 0; i <= segCount; i++) {
    const t = i / segCount;
    const p = points[i];
    const pPrev = points[Math.max(0, i - 1)];
    const pNext = points[Math.min(segCount, i + 1)];
    tangent.set(pNext.x - pPrev.x, pNext.y - pPrev.y, pNext.z - pPrev.z);
    if (tangent.lengthSq() < 1e-6) tangent.copy(up);
    else tangent.normalize();

    refVec.set(Math.abs(tangent.x) > 0.85 ? 0 : 1, Math.abs(tangent.x) > 0.85 ? 1 : 0, 0);
    binormal.crossVectors(tangent, refVec).normalize();
    normal.crossVectors(binormal, tangent).normalize();

    const rootFlare = i === 0 ? flareFactor : 1.0;
    const radius = (rStart + (rEnd - rStart) * t) * rootFlare;

    for (let s = 0; s <= radialSegs; s++) {
      const ang = (s / radialSegs) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const nx = normal.x * ca + binormal.x * sa;
      const ny = normal.y * ca + binormal.y * sa;
      const nz = normal.z * ca + binormal.z * sa;
      outPos.push(p.x + nx * radius, p.y + ny * radius, p.z + nz * radius);
      outNorm.push(nx, ny, nz);
      outUv.push(s / radialSegs, t * 2);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < segCount; i++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = baseVert + i * stride + s;
      const b = baseVert + (i + 1) * stride + s;
      const c = baseVert + (i + 1) * stride + (s + 1);
      const d = baseVert + i * stride + (s + 1);
      outIdx.push(a, b, d, b, c, d);
    }
  }
}

function appendCrossLeafCard(
  outPos: number[],
  outNorm: number[],
  outUv: number[],
  outMask: number[],
  outIdx: number[],
  cx: number,
  cy: number,
  cz: number,
  size: number,
  yaw: number,
  pitch: number,
  crossPlanes = 2
): void {
  const half = size * 0.5;
  const euler = new THREE.Euler(pitch, yaw, 0, 'YXZ');
  const q = new THREE.Quaternion().setFromEuler(euler);
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let p = 0; p < crossPlanes; p++) {
    const planeYaw = (p / crossPlanes) * Math.PI;
    const pq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), planeYaw);
    const fullQ = q.clone().multiply(pq);

    const corners: Array<[number, number, number, number, number]> = [
      [-half, -half * 0.55, 0, 0, 0],
      [half, -half * 0.55, 0, 1, 0],
      [half, half * 0.85, 0, 1, 1],
      [-half, half * 0.85, 0, 0, 1],
    ];
    n.set(0, 0.35, 1).normalize().applyQuaternion(fullQ);

    const baseVert = outPos.length / 3;
    for (const [lx, ly, lz, u, uvY] of corners) {
      v.set(lx, ly, lz).applyQuaternion(fullQ);
      outPos.push(cx + v.x, cy + v.y, cz + v.z);
      outNorm.push(n.x, n.y, n.z);
      outUv.push(u, uvY);
      outMask.push(1.0);
    }
    outIdx.push(baseVert, baseVert + 1, baseVert + 2, baseVert, baseVert + 2, baseVert + 3);
  }
}

export function computeProceduralTreeRawData(
  cfg: ResolvedWindFoliageConfig,
  seed: number,
  lod: 'near' | 'mid' | 'far'
): ProceduralTreeRawData {
  const rand = mulberry32(seed);
  const barkPositions: number[] = [];
  const barkNormals: number[] = [];
  const barkUvs: number[] = [];
  const barkIndices: number[] = [];
  const leafPositions: number[] = [];
  const leafNormals: number[] = [];
  const leafUvs: number[] = [];
  const leafMasks: number[] = [];
  const leafIndices: number[] = [];

  const H = cfg.trunk.height;
  const r0 = cfg.trunk.baseRadius;
  const r1 = cfg.trunk.topRadius;
  const curve = cfg.trunk.curve;
  const flare = cfg.trunk.flare;

  if (lod === 'far') {
    const totalH = H * 1.38;
    const trunkW = Math.max(0.2, r0 * 1.35);
    const trunkPts = [
      { x: 0, y: 0, z: 0 },
      { x: curve * 0.25, y: H * 0.5, z: 0 },
      { x: curve * 0.45, y: H * 0.9, z: 0 },
    ];
    appendTaperedTube(barkPositions, barkNormals, barkUvs, barkIndices, trunkPts, trunkW, r1 * 1.1, 4, 1.2);
    appendCrossLeafCard(
      leafPositions,
      leafNormals,
      leafUvs,
      leafMasks,
      leafIndices,
      curve * 0.4,
      H * 0.92,
      0,
      cfg.leaves.cardSize * 1.85,
      rand() * Math.PI,
      0,
      2
    );
    void totalH;
    return {
      barkPositions,
      barkNormals,
      barkUvs,
      barkIndices,
      leafPositions,
      leafNormals,
      leafUvs,
      leafMasks,
      leafIndices,
    };
  }

  // Tronco principal curvado
  const trunkSteps = lod === 'near' ? 6 : 3;
  const trunkRadial = lod === 'near' ? 7 : 4;
  const bendDir = rand() * Math.PI * 2;
  const bx = Math.cos(bendDir) * curve;
  const bz = Math.sin(bendDir) * curve;
  const trunkPts: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 0; i <= trunkSteps; i++) {
    const t = i / trunkSteps;
    const arch = Math.sin(t * Math.PI * 0.5) * t;
    trunkPts.push({
      x: bx * arch + (rand() - 0.5) * 0.05 * t,
      y: H * t,
      z: bz * arch + (rand() - 0.5) * 0.05 * t,
    });
  }
  appendTaperedTube(
    barkPositions,
    barkNormals,
    barkUvs,
    barkIndices,
    trunkPts,
    r0,
    r1,
    trunkRadial,
    flare
  );

  // Ramas primarias + secundarias + tarjetas de hojas
  const bCount = lod === 'near' ? Math.max(2, cfg.branches.count) : Math.max(2, Math.ceil(cfg.branches.count * 0.6));
  const levels = lod === 'near' ? Math.max(1, Math.min(2, cfg.branches.levels)) : 1;
  const angleRad = (cfg.branches.angleDeg * Math.PI) / 180;
  const spreadRad = (cfg.branches.spreadDeg * Math.PI) / 180;
  const golden = 2.3999632;
  const isPalm = cfg.leaves.pattern === 'palm' || cfg.speciesId === 'palm';
  const hangingRatio = Math.max(0, Math.min(1, cfg.branches.hangingFoliage ?? 0));

  for (let bi = 0; bi < bCount; bi++) {
    const tTrunk = isPalm ? 0.94 + (bi / bCount) * 0.05 : 0.45 + (bi / Math.max(1, bCount)) * 0.5;
    const tIdx = Math.min(trunkSteps - 1, Math.floor(tTrunk * trunkSteps));
    const localF = tTrunk * trunkSteps - tIdx;
    const pA = trunkPts[tIdx];
    const pB = trunkPts[tIdx + 1];
    const ox = pA.x + (pB.x - pA.x) * localF;
    const oy = pA.y + (pB.y - pA.y) * localF;
    const oz = pA.z + (pB.z - pA.z) * localF;

    const yaw = bi * golden + (rand() - 0.5) * spreadRad;
    const pitch = angleRad + (rand() - 0.5) * spreadRad * 0.45;
    const bLen = H * cfg.branches.lengthRatio * (0.82 + rand() * 0.34) * (isPalm ? 1.0 : 1.0 - tTrunk * 0.25);

    const dx = Math.cos(yaw) * Math.sin(pitch);
    const dy = Math.cos(pitch);
    const dz = Math.sin(yaw) * Math.sin(pitch);

    const midX = ox + dx * bLen * 0.55;
    const midY = oy + dy * bLen * 0.58;
    const midZ = oz + dz * bLen * 0.55;
    const tipX = ox + dx * bLen;
    const tipY = oy + dy * bLen - (isPalm ? bLen * 0.28 : 0);
    const tipZ = oz + dz * bLen;

    const brRadius = Math.max(0.035, r1 * 0.85);
    appendTaperedTube(
      barkPositions,
      barkNormals,
      barkUvs,
      barkIndices,
      [
        { x: ox, y: oy, z: oz },
        { x: midX, y: midY, z: midZ },
        { x: tipX, y: tipY, z: tipZ },
      ],
      brRadius,
      brRadius * 0.42,
      lod === 'near' ? 5 : 3,
      1.0
    );

    const cardSize = cfg.leaves.cardSize * (lod === 'near' ? 0.92 + rand() * 0.28 : 1.25);
    appendCrossLeafCard(
      leafPositions,
      leafNormals,
      leafUvs,
      leafMasks,
      leafIndices,
      tipX,
      tipY + (isPalm ? -0.1 : 0.08),
      tipZ,
      cardSize,
      yaw,
      isPalm ? 0.42 : (rand() - 0.5) * 0.45,
      lod === 'near' ? 2 : 1
    );

    // Sub-ramas y follaje colgante en LOD cercano
    if (levels >= 2) {
      for (let sub = 0; sub < 2; sub++) {
        const subYaw = yaw + (sub === 0 ? 0.65 : -0.65) + (rand() - 0.5) * 0.3;
        const subLen = bLen * 0.54;
        const sx = midX + Math.cos(subYaw) * subLen * 0.78;
        const sy = midY + subLen * 0.42;
        const sz = midZ + Math.sin(subYaw) * subLen * 0.78;
        appendTaperedTube(
          barkPositions,
          barkNormals,
          barkUvs,
          barkIndices,
          [
            { x: midX, y: midY, z: midZ },
            { x: sx, y: sy, z: sz },
          ],
          brRadius * 0.62,
          brRadius * 0.25,
          4,
          1.0
        );
        appendCrossLeafCard(
          leafPositions,
          leafNormals,
          leafUvs,
          leafMasks,
          leafIndices,
          sx,
          sy,
          sz,
          cardSize * 0.88,
          subYaw,
          (rand() - 0.5) * 0.5,
          2
        );
      }
    }

    // Follaje colgante / lianas opcionales bajo las ramas
    if (lod === 'near' && hangingRatio > 0.05 && rand() < hangingRatio + 0.15) {
      appendCrossLeafCard(
        leafPositions,
        leafNormals,
        leafUvs,
        leafMasks,
        leafIndices,
        tipX * 0.85,
        tipY - cardSize * 0.45,
        tipZ * 0.85,
        cardSize * 0.58,
        yaw + 0.5,
        0.15,
        1
      );
    }
  }

  // Corona superior del árbol
  const topPt = trunkPts[trunkPts.length - 1];
  const crownCards = lod === 'near' ? 3 : 2;
  for (let c = 0; c < crownCards; c++) {
    appendCrossLeafCard(
      leafPositions,
      leafNormals,
      leafUvs,
      leafMasks,
      leafIndices,
      topPt.x + (rand() - 0.5) * 0.35,
      topPt.y + 0.2 + c * 0.18,
      topPt.z + (rand() - 0.5) * 0.35,
      cfg.leaves.cardSize * (lod === 'near' ? 1.05 : 1.35),
      rand() * Math.PI,
      (rand() - 0.5) * 0.35,
      2
    );
  }

  return {
    barkPositions,
    barkNormals,
    barkUvs,
    barkIndices,
    leafPositions,
    leafNormals,
    leafUvs,
    leafMasks,
    leafIndices,
  };
}

function rawToBufferGeometry(
  positions: number[],
  normals: number[],
  uvs: number[],
  indices: number[],
  leafMaskValOrArr: number | number[]
): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const safePos = positions.length >= 9 ? new Float32Array(positions) : new Float32Array([0, 0, 0, 0.01, 0, 0, 0, 0.01, 0]);
  const vertCount = safePos.length / 3;
  geom.setAttribute('position', new THREE.BufferAttribute(safePos, 3));
  if (normals.length === vertCount * 3) {
    geom.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3));
  } else {
    geom.computeVertexNormals();
  }
  if (uvs.length === vertCount * 2) {
    geom.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  }
  if (Array.isArray(leafMaskValOrArr) && leafMaskValOrArr.length === vertCount) {
    geom.setAttribute('aLeafMask', new THREE.BufferAttribute(new Float32Array(leafMaskValOrArr), 1));
  } else {
    const maskVal = typeof leafMaskValOrArr === 'number' ? leafMaskValOrArr : 0;
    const arr = new Float32Array(vertCount);
    arr.fill(maskVal);
    geom.setAttribute('aLeafMask', new THREE.BufferAttribute(arr, 1));
  }
  if (indices.length >= 3 && positions.length >= 9) {
    geom.setIndex(indices);
  }
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

export interface TreeLodGeometries {
  near: { bark: THREE.BufferGeometry; leaves: THREE.BufferGeometry };
  mid: { bark: THREE.BufferGeometry; leaves: THREE.BufferGeometry };
  far: { bark: THREE.BufferGeometry; leaves: THREE.BufferGeometry };
}

export function buildProceduralTreeLodGeometries(
  cfgInput: Partial<WindFoliageConfig> | null | undefined,
  seed?: number
): TreeLodGeometries {
  const cfg = resolveWindFoliageConfig(cfgInput);
  const useSeed = Math.floor(seed ?? cfg.seed);
  const buildLod = (lod: 'near' | 'mid' | 'far') => {
    const raw = computeProceduralTreeRawData(cfg, useSeed, lod);
    return {
      bark: rawToBufferGeometry(raw.barkPositions, raw.barkNormals, raw.barkUvs, raw.barkIndices, 0),
      leaves: rawToBufferGeometry(raw.leafPositions, raw.leafNormals, raw.leafUvs, raw.leafIndices, raw.leafMasks),
    };
  };
  return {
    near: buildLod('near'),
    mid: buildLod('mid'),
    far: buildLod('far'),
  };
}

/**
 * Extrae colisionadores de cápsula SOLO para los troncos de árboles (nunca hojas ni hierba).
 */
export function extractTreeTrunkColliders(
  cfgInput: Partial<WindFoliageConfig> | null | undefined,
  parentTransform?: { x: number; y: number; z: number; sx?: number; sy?: number; sz?: number }
): TreeTrunkColliderCapsule[] {
  const cfg = resolveWindFoliageConfig(cfgInput);
  if (cfg.kind !== 'tree' || !cfg.trunkCollider) return [];
  const ox = parentTransform?.x ?? 0;
  const oy = parentTransform?.y ?? 0;
  const oz = parentTransform?.z ?? 0;
  const psx = Math.max(0.1, Math.abs(parentTransform?.sx ?? 1));
  const psy = Math.max(0.1, Math.abs(parentTransform?.sy ?? 1));
  const psz = Math.max(0.1, Math.abs(parentTransform?.sz ?? 1));
  const pRadScale = (psx + psz) * 0.5;

  const out: TreeTrunkColliderCapsule[] = [];
  for (const inst of cfg.instances) {
    const sc = Math.max(0.25, inst.scale || 1);
    const radius = Math.max(0.1, cfg.trunkColliderRadius * sc * pRadScale);
    const totalHeight = Math.max(0.9, cfg.trunk.height * sc * psy);
    const halfHeight = totalHeight * 0.5;
    out.push({
      cx: ox + inst.x * psx,
      cy: oy + inst.y * psy + halfHeight,
      cz: oz + inst.z * psz,
      radius,
      halfHeight,
      totalHeight,
    });
  }
  return out;
}
