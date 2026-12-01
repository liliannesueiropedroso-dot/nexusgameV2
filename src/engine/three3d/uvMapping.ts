import * as THREE from 'three';
import type { UvProjectionMode, UvTransformConfig } from '../core/types';
import type { ResourceDisposer } from './resourceDisposer';

export const DEFAULT_UV_TRANSFORM: UvTransformConfig = {
  repeatX: 1,
  repeatY: 1,
  offsetX: 0,
  offsetY: 0,
  rotationDeg: 0,
  wrapMode: 'repeat',
  projection: 'mesh_uv',
};

export function hasCustomUvTransform(uv?: UvTransformConfig | null): boolean {
  if (!uv) return false;
  return Boolean(
    Math.abs((uv.repeatX ?? 1) - 1) > 1e-4 ||
      Math.abs((uv.repeatY ?? 1) - 1) > 1e-4 ||
      Math.abs(uv.offsetX ?? 0) > 1e-4 ||
      Math.abs(uv.offsetY ?? 0) > 1e-4 ||
      Math.abs(uv.rotationDeg ?? 0) > 1e-3 ||
      (uv.wrapMode && uv.wrapMode !== 'repeat') ||
      (uv.projection && uv.projection !== 'mesh_uv')
  );
}

/**
 * Regenera coordenadas UV directamente sobre una BufferGeometry según el modo de proyección elegido
 * (`box_triplanar`, `planar_xz`, `planar_xy`, `cylindrical`).
 */
export function generateUvProjectionForGeometry(
  geometry: THREE.BufferGeometry,
  mode: UvProjectionMode
): void {
  if (!mode || mode === 'mesh_uv') return;
  const posAttr = geometry.getAttribute('position');
  if (!posAttr || posAttr.count === 0) return;

  geometry.computeBoundingBox();
  const bb = geometry.boundingBox ?? new THREE.Box3();
  const size = new THREE.Vector3();
  bb.getSize(size);
  const sx = Math.max(1e-4, size.x);
  const sy = Math.max(1e-4, size.y);
  const sz = Math.max(1e-4, size.z);
  const min = bb.min;

  let normAttr = geometry.getAttribute('normal');
  if (!normAttr) {
    geometry.computeVertexNormals();
    normAttr = geometry.getAttribute('normal');
  }

  const uvArray = new Float32Array(posAttr.count * 2);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let i = 0; i < posAttr.count; i++) {
    p.fromBufferAttribute(posAttr, i);
    if (normAttr) n.fromBufferAttribute(normAttr, i);
    else n.set(0, 1, 0);

    const nx = (p.x - min.x) / sx;
    const ny = (p.y - min.y) / sy;
    const nz = (p.z - min.z) / sz;

    let u = nx;
    let v = ny;

    if (mode === 'planar_xz') {
      u = nx;
      v = 1 - nz;
    } else if (mode === 'planar_xy') {
      u = nx;
      v = ny;
    } else if (mode === 'cylindrical') {
      const cx = p.x - (min.x + sx * 0.5);
      const cz = p.z - (min.z + sz * 0.5);
      u = Math.atan2(cx, cz) / (Math.PI * 2) + 0.5;
      v = ny;
    } else {
      // box_triplanar
      const ax = Math.abs(n.x);
      const ay = Math.abs(n.y);
      const az = Math.abs(n.z);
      if (ax >= ay && ax >= az) {
        u = n.x >= 0 ? 1 - nz : nz;
        v = ny;
      } else if (ay >= ax && ay >= az) {
        u = nx;
        v = n.y >= 0 ? 1 - nz : nz;
      } else {
        u = n.z >= 0 ? nx : 1 - nx;
        v = ny;
      }
    }

    uvArray[i * 2] = u;
    uvArray[i * 2 + 1] = v;
  }

  const uvAttr = new THREE.BufferAttribute(uvArray, 2);
  geometry.setAttribute('uv', uvAttr);
  if (geometry.getAttribute('uv2')) {
    geometry.setAttribute('uv2', uvAttr.clone());
  }
}

export function cloneGeometryWithUvProjection(
  geometry: THREE.BufferGeometry,
  mode?: UvProjectionMode
): THREE.BufferGeometry {
  if (!mode || mode === 'mesh_uv') return geometry;
  const cloned = geometry.clone();
  generateUvProjectionForGeometry(cloned, mode);
  return cloned;
}

export function resolveThreeWrapping(mode?: UvTransformConfig['wrapMode']): THREE.Wrapping {
  if (mode === 'clamp') return THREE.ClampToEdgeWrapping;
  if (mode === 'mirror') return THREE.MirroredRepeatWrapping;
  return THREE.RepeatWrapping;
}

/**
 * Crea un clon ligero de textura con repeat/offset/rotation/wrap personalizados por objeto,
 * evitando mutar la textura compartida en `texCache` entre objetos distintos.
 */
export function applyUvTransformToTexture(
  baseTex: THREE.Texture,
  uvCfg?: UvTransformConfig | null,
  disposer?: ResourceDisposer
): THREE.Texture {
  if (!uvCfg) return baseTex;
  const rx = Number.isFinite(uvCfg.repeatX) && Math.abs(uvCfg.repeatX) > 1e-4 ? uvCfg.repeatX : 1;
  const ry = Number.isFinite(uvCfg.repeatY) && Math.abs(uvCfg.repeatY) > 1e-4 ? uvCfg.repeatY : 1;
  const ox = Number.isFinite(uvCfg.offsetX) ? uvCfg.offsetX : 0;
  const oy = Number.isFinite(uvCfg.offsetY) ? uvCfg.offsetY : 0;
  const rotRad = THREE.MathUtils.degToRad(Number.isFinite(uvCfg.rotationDeg) ? uvCfg.rotationDeg : 0);
  const wrap = resolveThreeWrapping(uvCfg.wrapMode);

  const isIdentity =
    Math.abs(rx - 1) <= 1e-4 &&
    Math.abs(ry - 1) <= 1e-4 &&
    Math.abs(ox) <= 1e-4 &&
    Math.abs(oy) <= 1e-4 &&
    Math.abs(rotRad) <= 1e-4 &&
    wrap === THREE.RepeatWrapping;

  if (isIdentity) return baseTex;

  const texClone = baseTex.clone();
  texClone.wrapS = wrap;
  texClone.wrapT = wrap;
  texClone.center.set(0.5, 0.5);
  texClone.repeat.set(rx, ry);
  texClone.offset.set(ox, oy);
  texClone.rotation = rotRad;
  if (texClone.image) {
    texClone.needsUpdate = true;
  } else {
    const pending = (baseTex.userData.__uvPendingClones as THREE.Texture[] | undefined) ?? [];
    pending.push(texClone);
    baseTex.userData.__uvPendingClones = pending;
  }
  if (disposer) disposer.trackTexture(texClone);
  return texClone;
}

const MAT_TEX_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
] as const;

/**
 * Aplica la transformación UV a todos los mapas PBR de un material o arreglo de materiales.
 */
export function applyUvTransformToMaterial(
  matInput: THREE.Material | THREE.Material[],
  uvCfg?: UvTransformConfig | null,
  disposer?: ResourceDisposer
): void {
  if (!uvCfg) return;
  const mats = Array.isArray(matInput) ? matInput : [matInput];
  for (const mat of mats) {
    if (!mat) continue;
    const rec = mat as unknown as Record<string, THREE.Texture | null | undefined>;
    let changed = false;
    for (const key of MAT_TEX_SLOTS) {
      const tx = rec[key];
      if (tx && typeof tx.clone === 'function') {
        const nextTx = applyUvTransformToTexture(tx, uvCfg, disposer);
        if (nextTx !== tx) {
          rec[key] = nextTx;
          changed = true;
        }
      }
    }
    if (changed) mat.needsUpdate = true;
  }
}

export function createUvCheckerTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cells = 8;
  const cell = 512 / cells;
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const even = (x + y) % 2 === 0;
      ctx.fillStyle = even ? '#1e293b' : '#334155';
      ctx.fillRect(x * cell, y * cell, cell, cell);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.strokeRect(x * cell, y * cell, cell, cell);
    }
  }
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 508, 508);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('U+', 440, 492);
  ctx.fillStyle = '#f59e0b';
  ctx.fillText('V+', 14, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
