import * as THREE from 'three';
import type { SceneData, WindFoliageConfig } from '../core/types';
import { resolveWindFoliageConfig, type ResolvedWindFoliageConfig } from './species';
import {
  applyVegetationWindShader,
  createVegetationWindUniforms,
  VegetationTrampleTracker,
  type VegetationWindUniforms,
} from './vegetationShader';
import { getBotanicalAlphaTexture } from './botanicalTextures';
import { buildProceduralTreeLodGeometries } from './treeGenerator';
import { vegetationGroundHeightAt } from './placementMask';

export interface VegetationFieldOptions {
  leafTexture?: THREE.Texture | null;
  barkTexture?: THREE.Texture | null;
  alignToNormalScene?: SceneData | null;
  castShadow?: boolean;
  receiveShadow?: boolean;
  isSoftwareGl?: boolean;
}

export interface VegetationFieldHandle {
  mesh: THREE.Group;
  /** Uniforms principales para compatibilidad con sistemas existentes (uTime, uPlayerPos, etc.) */
  uniforms: VegetationWindUniforms;
  uniformsList: VegetationWindUniforms[];
  disposableGeometries: THREE.BufferGeometry[];
  disposableMaterials: THREE.Material[];
  resolvedConfig: ResolvedWindFoliageConfig;
  trampleTracker: VegetationTrampleTracker;
  update: (
    elapsedTime: number,
    dt: number,
    cameraPos?: { x: number; y: number; z: number } | null,
    playerPos?: { x: number; y: number; z: number } | null
  ) => void;
}

function buildCrossedCardGeometry(
  width: number,
  height: number,
  planes: number,
  yOffset = 0,
  tiltRad = 0
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const leafMasks: number[] = [];
  const indices: number[] = [];

  const hw = width * 0.5;
  const qRot = new THREE.Quaternion();
  const qTilt = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3(1, 0, 0);

  for (let p = 0; p < planes; p++) {
    const yaw = (p / planes) * Math.PI;
    qRot.setFromAxisAngle(up, yaw);
    qTilt.setFromAxisAngle(right, p % 2 === 0 ? tiltRad : -tiltRad);
    qRot.multiply(qTilt);

    const base = positions.length / 3;
    const corners: Array<[number, number, number, number, number]> = [
      [-hw, yOffset, 0, 0, 0],
      [hw, yOffset, 0, 1, 0],
      [hw, yOffset + height, 0, 1, 1],
      [-hw, yOffset + height, 0, 0, 1],
    ];
    n.set(0, 0.3, 1).normalize().applyQuaternion(qRot);
    for (const [cx, cy, cz, u, uvY] of corners) {
      v.set(cx, cy, cz).applyQuaternion(qRot);
      positions.push(v.x, v.y, v.z);
      normals.push(n.x, n.y, n.z);
      uvs.push(u, uvY);
      leafMasks.push(Math.max(0, Math.min(1, (cy - yOffset) / Math.max(0.1, height))));
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  geom.setAttribute('aLeafMask', new THREE.BufferAttribute(new Float32Array(leafMasks), 1));
  geom.setIndex(indices);
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

function buildGrassTuftGeometry(height: number, width: number, bladeCount: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const leafMasks: number[] = [];
  const indices: number[] = [];

  for (let b = 0; b < bladeCount; b++) {
    const yaw = (b / bladeCount) * Math.PI * 2 + (b % 2) * 0.25;
    const ox = Math.cos(yaw) * width * 0.22;
    const oz = Math.sin(yaw) * width * 0.22;
    const ca = Math.cos(yaw + Math.PI * 0.5);
    const sa = Math.sin(yaw + Math.PI * 0.5);
    const leanX = Math.cos(yaw) * width * 0.28;
    const leanZ = Math.sin(yaw) * width * 0.28;
    const bw = width * 0.13;
    const bh = height * (0.82 + ((b % 3) * 0.14));

    const base = positions.length / 3;
    // 5 vértices por brizna segmentada (base I/D, medio I/D, punta) para curvatura suave al viento
    const pts: Array<[number, number, number, number, number, number]> = [
      [ox - ca * bw, 0, oz - sa * bw, 0, 0, 0],
      [ox + ca * bw, 0, oz + sa * bw, 1, 0, 0],
      [ox + leanX * 0.35 - ca * bw * 0.55, bh * 0.52, oz + leanZ * 0.35 - sa * bw * 0.55, 0.15, 0.5, 0.55],
      [ox + leanX * 0.35 + ca * bw * 0.55, bh * 0.52, oz + leanZ * 0.35 + sa * bw * 0.55, 0.85, 0.5, 0.55],
      [ox + leanX, bh, oz + leanZ, 0.5, 1, 1],
    ];
    for (const [px, py, pz, u, v, mask] of pts) {
      positions.push(px, py, pz);
      normals.push(Math.cos(yaw) * 0.25, 0.9, Math.sin(yaw) * 0.25);
      uvs.push(u, v);
      leafMasks.push(mask);
    }
    indices.push(base, base + 1, base + 3, base, base + 3, base + 2, base + 2, base + 3, base + 4);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  geom.setAttribute('aLeafMask', new THREE.BufferAttribute(new Float32Array(leafMasks), 1));
  geom.setIndex(indices);
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

function attachVariantAttribute(
  geom: THREE.BufferGeometry,
  variants: Float32Array
): THREE.InstancedBufferAttribute {
  const safe = variants.length > 0 ? variants : new Float32Array([0.5]);
  const attr = new THREE.InstancedBufferAttribute(safe, 1);
  geom.setAttribute('aVariant', attr);
  return attr;
}

function buildInstanceMatrix(
  x: number,
  y: number,
  z: number,
  rotY: number,
  scale: number,
  alignToNormal: boolean,
  scene: SceneData | null | undefined
): THREE.Matrix4 {
  const mat = new THREE.Matrix4();
  const up = new THREE.Vector3(0, 1, 0);
  const qSpin = new THREE.Quaternion().setFromAxisAngle(up, rotY);
  let qTot = qSpin;
  if (alignToNormal && scene) {
    const hL = vegetationGroundHeightAt(scene, x - 0.35, z);
    const hR = vegetationGroundHeightAt(scene, x + 0.35, z);
    const hD = vegetationGroundHeightAt(scene, x, z - 0.35);
    const hU = vegetationGroundHeightAt(scene, x, z + 0.35);
    const norm = new THREE.Vector3(hL - hR, 0.7, hD - hU).normalize();
    const qTilt = new THREE.Quaternion().setFromUnitVectors(up, norm);
    qTot = qTilt.multiply(qSpin);
  }
  const s = Math.max(0.2, scale);
  mat.compose(new THREE.Vector3(x, y, z), qTot, new THREE.Vector3(s, s, s));
  return mat;
}

export function createUnifiedVegetationField(
  cfgInput: Partial<WindFoliageConfig> | null | undefined,
  options: VegetationFieldOptions = {}
): VegetationFieldHandle {
  const cfg = resolveWindFoliageConfig(cfgInput);
  const group = new THREE.Group();
  const trampleTracker = new VegetationTrampleTracker();
  const disposableGeometries: THREE.BufferGeometry[] = [];
  const disposableMaterials: THREE.Material[] = [];
  const uniformsList: VegetationWindUniforms[] = [];

  const instances = cfg.instances;
  const count = instances.length;
  const isSoft = Boolean(options.isSoftwareGl);
  const allowCast = Boolean(options.castShadow) && !isSoft;
  const allowRecv = options.receiveShadow !== false && !isSoft;

  const primaryUniforms = createVegetationWindUniforms(cfg);
  uniformsList.push(primaryUniforms);

  // Pre-calcular matrices, variantes y colores deterministas una sola vez
  const matrices = new Float32Array(Math.max(1, count) * 16);
  const variants = new Float32Array(Math.max(1, count));
  const colors = new Float32Array(Math.max(1, count) * 3);
  const positionsXZ = new Float32Array(Math.max(1, count) * 3);

  const baseCol = new THREE.Color(cfg.colorBase);
  const tipCol = new THREE.Color(cfg.colorTip);
  const tmpCol = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const it = instances[i];
    const m = buildInstanceMatrix(
      it.x,
      it.y,
      it.z,
      it.rotY || 0,
      it.scale || 1,
      cfg.alignToNormal,
      options.alignToNormalScene
    );
    matrices.set(m.elements, i * 16);
    const v = it.variant !== undefined ? Number(it.variant) : ((i * 0.6180339) % 1);
    const normVar = v > 1 ? (v % 5) / 4 : Math.max(0, Math.min(1, v));
    variants[i] = normVar;

    positionsXZ[i * 3] = it.x;
    positionsXZ[i * 3 + 1] = it.y;
    positionsXZ[i * 3 + 2] = it.z;

    const blend = 0.28 + normVar * 0.72;
    tmpCol.copy(baseCol).lerp(tipCol, blend);
    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }

  let updateLodFn: ((camPos?: { x: number; y: number; z: number } | null) => void) | null = null;

  if (cfg.kind === 'tree') {
    const lodGeoms = buildProceduralTreeLodGeometries(cfg, cfg.seed);
    const leafTex = options.leafTexture ?? getBotanicalAlphaTexture(cfg.leaves.pattern);
    const barkTex = options.barkTexture ?? null;

    const treeRefH = Math.max(1, cfg.trunk.height);
    const barkUniforms = createVegetationWindUniforms(cfg, {
      stiffness: Math.max(1.35, cfg.stiffness * 2.1),
      shakeVsBend: 0.0,
      refHeight: treeRefH,
      trunkAnchorFrac: 0.45,
    });
    const leafUniforms = createVegetationWindUniforms(cfg, {
      stiffness: Math.max(1.05, cfg.stiffness * 1.55),
      shakeVsBend: cfg.shakeVsBend,
      refHeight: treeRefH,
      trunkAnchorFrac: 0.42,
    });
    uniformsList.length = 0;
    uniformsList.push(leafUniforms, barkUniforms);

    const barkMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(barkTex ? '#ffffff' : cfg.trunk.color),
      map: barkTex ?? null,
      roughness: 0.9,
      metalness: 0.04,
    });
    applyVegetationWindShader(barkMat, barkUniforms, 'tree_bark');
    disposableMaterials.push(barkMat);

    const leafMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      map: leafTex ?? null,
      alphaTest: leafTex ? cfg.leaves.alphaCutoff ?? 0.38 : 0.0,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.02,
    });
    applyVegetationWindShader(leafMat, leafUniforms, 'tree_leaf');
    disposableMaterials.push(leafMat);

    const maxAlloc = Math.max(1, count);
    const makeLodPair = (pair: { bark: THREE.BufferGeometry; leaves: THREE.BufferGeometry }) => {
      const bGeom = pair.bark;
      const lGeom = pair.leaves;
      const bVar = attachVariantAttribute(bGeom, new Float32Array(maxAlloc));
      const lVar = attachVariantAttribute(lGeom, new Float32Array(maxAlloc));
      disposableGeometries.push(bGeom, lGeom);

      const bInst = new THREE.InstancedMesh(bGeom, barkMat, maxAlloc);
      const lInst = new THREE.InstancedMesh(lGeom, leafMat, maxAlloc);
      bInst.castShadow = allowCast;
      bInst.receiveShadow = allowRecv;
      lInst.castShadow = allowCast;
      lInst.receiveShadow = allowRecv;
      bInst.frustumCulled = false;
      lInst.frustumCulled = false;
      bInst.count = 0;
      lInst.count = 0;

      // Inicializar color blanco neutro en bark y tintes de copa en leaves
      const white = new THREE.Color('#ffffff');
      const brightTip = new THREE.Color('#ffffff').lerp(tipCol, 0.45);
      for (let i = 0; i < maxAlloc; i++) {
        bInst.setColorAt(i, white);
        lInst.setColorAt(i, brightTip);
      }
      group.add(bInst, lInst);
      return { bInst, lInst, bVar, lVar };
    };

    const nearBatch = makeLodPair(lodGeoms.near);
    const midBatch = makeLodPair(lodGeoms.mid);
    const farBatch = makeLodPair(lodGeoms.far);

    let lastCamX = Number.NaN;
    let lastCamZ = Number.NaN;

    const partitionTreeLods = (camPos?: { x: number; y: number; z: number } | null) => {
      const cx = camPos?.x ?? 0;
      const cz = camPos?.z ?? 0;
      if (Number.isFinite(lastCamX) && Math.hypot(cx - lastCamX, cz - lastCamZ) < 2.5) {
        return;
      }
      lastCamX = cx;
      lastCamZ = cz;

      let nNear = 0;
      let nMid = 0;
      let nFar = 0;
      const nearSq = cfg.lodNear * cfg.lodNear;
      const midSq = cfg.lodMid * cfg.lodMid;
      const farSq = cfg.lodFar * cfg.lodFar;

      const writeTo = (
        batch: ReturnType<typeof makeLodPair>,
        slot: number,
        srcIdx: number
      ) => {
        const srcMatOff = srcIdx * 16;
        const dstMatOff = slot * 16;
        batch.bInst.instanceMatrix.array.set(matrices.subarray(srcMatOff, srcMatOff + 16), dstMatOff);
        batch.lInst.instanceMatrix.array.set(matrices.subarray(srcMatOff, srcMatOff + 16), dstMatOff);
        (batch.bVar.array as Float32Array)[slot] = variants[srcIdx];
        (batch.lVar.array as Float32Array)[slot] = variants[srcIdx];
        if (batch.lInst.instanceColor) {
          const r = 0.72 + colors[srcIdx * 3] * 0.42;
          const g = 0.72 + colors[srcIdx * 3 + 1] * 0.42;
          const b = 0.72 + colors[srcIdx * 3 + 2] * 0.42;
          batch.lInst.instanceColor.array[slot * 3] = Math.min(1.15, r);
          batch.lInst.instanceColor.array[slot * 3 + 1] = Math.min(1.15, g);
          batch.lInst.instanceColor.array[slot * 3 + 2] = Math.min(1.15, b);
        }
      };

      for (let i = 0; i < count; i++) {
        const dx = positionsXZ[i * 3] - cx;
        const dz = positionsXZ[i * 3 + 2] - cz;
        const dSq = dx * dx + dz * dz;
        if (dSq <= nearSq) {
          writeTo(nearBatch, nNear++, i);
        } else if (dSq <= midSq) {
          writeTo(midBatch, nMid++, i);
        } else if (dSq <= farSq) {
          writeTo(farBatch, nFar++, i);
        }
      }

      for (const [b, cnt] of [
        [nearBatch, nNear],
        [midBatch, nMid],
        [farBatch, nFar],
      ] as const) {
        b.bInst.count = cnt;
        b.lInst.count = cnt;
        b.bInst.instanceMatrix.needsUpdate = true;
        b.lInst.instanceMatrix.needsUpdate = true;
        b.bVar.needsUpdate = true;
        b.lVar.needsUpdate = true;
        if (b.lInst.instanceColor) b.lInst.instanceColor.needsUpdate = true;
      }
    };

    partitionTreeLods(null);
    updateLodFn = partitionTreeLods;
  } else {
    // Hierba corta, Hierba alta, Junco de orilla, Flores, Arbusto / Helecho
    let geom: THREE.BufferGeometry;
    let useAlphaTex = false;

    if (cfg.kind === 'short_lawn') {
      geom = buildGrassTuftGeometry(0.46, 0.56, 4);
    } else if (cfg.kind === 'tall_grass') {
      geom = buildGrassTuftGeometry(0.98, 0.65, 3);
    } else if (cfg.kind === 'reed') {
      geom = buildCrossedCardGeometry(0.95, 1.55, 2, 0, 0.05);
      useAlphaTex = true;
    } else if (cfg.kind === 'flower') {
      geom = buildCrossedCardGeometry(0.68, 0.78, 2, 0, 0.08);
      useAlphaTex = true;
    } else {
      // 'bush' / 'fern'
      geom = buildCrossedCardGeometry(1.15, 1.05, 3, 0, 0.14);
      useAlphaTex = true;
    }

    const customTex = options.leafTexture ?? null;
    const autoTex = useAlphaTex || Boolean(customTex)
      ? customTex ?? getBotanicalAlphaTexture(cfg.leaves.pattern)
      : null;

    attachVariantAttribute(geom, variants);
    disposableGeometries.push(geom);

    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(autoTex ? '#ffffff' : cfg.colorTip),
      map: autoTex ?? null,
      alphaTest: autoTex ? cfg.leaves.alphaCutoff ?? 0.38 : 0.0,
      side: THREE.DoubleSide,
      roughness: 0.8,
      metalness: 0.03,
    });
    applyVegetationWindShader(mat, primaryUniforms, `fol_${cfg.kind}`);
    disposableMaterials.push(mat);

    const inst = new THREE.InstancedMesh(geom, mat, Math.max(1, count));
    inst.castShadow = allowCast && cfg.kind === 'bush';
    inst.receiveShadow = allowRecv;
    inst.frustumCulled = false;
    inst.count = count;

    if (count > 0) {
      inst.instanceMatrix.array.set(matrices.subarray(0, count * 16));
      for (let i = 0; i < count; i++) {
        if (autoTex && cfg.kind === 'bush') {
          tmpCol.setRGB(
            0.78 + colors[i * 3] * 0.35,
            0.78 + colors[i * 3 + 1] * 0.35,
            0.78 + colors[i * 3 + 2] * 0.35
          );
        } else if (autoTex) {
          tmpCol.setRGB(
            0.75 + colors[i * 3] * 0.4,
            0.75 + colors[i * 3 + 1] * 0.4,
            0.75 + colors[i * 3 + 2] * 0.4
          );
        } else {
          tmpCol.setRGB(colors[i * 3], colors[i * 3 + 1], colors[i * 3 + 2]);
        }
        inst.setColorAt(i, tmpCol);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    }
    group.add(inst);
  }

  return {
    mesh: group,
    uniforms: primaryUniforms,
    uniformsList,
    disposableGeometries,
    disposableMaterials,
    resolvedConfig: cfg,
    trampleTracker,
    update(elapsedTime, dt, cameraPos, playerPos) {
      if (playerPos && cfg.trampleRecoverySec > 0) {
        trampleTracker.recordActorPosition(playerPos.x, playerPos.z, cfg.interactionRadius * 0.72, 1.0);
        trampleTracker.step(dt, cfg.trampleRecoverySec);
      }
      for (const u of uniformsList) {
        u.uTime.value = elapsedTime;
        if (playerPos) {
          u.uPlayerPos.value.set(playerPos.x, playerPos.y, playerPos.z);
        }
        trampleTracker.writeToVector4Array(u.uTramplePoints.value);
      }
      if (updateLodFn) {
        updateLodFn(cameraPos);
      }
    },
  };
}
