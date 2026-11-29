/**
 * Constructores de geometrías 3D modulares (Caja, Rampa, Cilindro, Arco, Plano, Esfera)
 * y deserializador de mallas CSG guardadas como JSON.
 */

import * as THREE from 'three';
import type { Mesh3DProperties, SerializedCsgGeometry } from '../core/types';
import { buildTerrainGeometry } from './terrainSystem';

export function buildRampGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, -0.5);
  shape.lineTo(0.5, -0.5);
  shape.lineTo(-0.5, 0.5);
  shape.closePath();

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: 1,
    bevelEnabled: false,
    steps: 1,
  });
  extrude.translate(0, 0, -0.5);
  extrude.computeVertexNormals();
  return extrude;
}

export function buildStairsGeometry(steps = 6): THREE.BufferGeometry {
  const n = Math.max(3, Math.min(12, Math.round(steps)));
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, -0.5);
  shape.lineTo(0.5, -0.5);
  const stepW = 1 / n;
  const stepH = 1 / n;
  // Escalonado ascendente de derecha (+0.5, -0.5) hacia arriba-izquierda (-0.5, +0.5)
  // o de izquierda (-0.5, -0.5) a derecha (+0.5, +0.5): subiendo de -X hacia +X o +X hacia -X.
  // Igual que buildRampGeometry (sube hacia -X o +X): en buildRamp (-0.5,+0.5) es la cima, (+0.5,-0.5) la base.
  // Construyamos escalones subiendo de +0.5 (base baja) hacia -0.5 (cima alta) para coincidir con Rampa.
  for (let i = 0; i < n; i++) {
    const xRight = 0.5 - i * stepW;
    const yTop = -0.5 + (i + 1) * stepH;
    shape.lineTo(xRight, yTop);
    shape.lineTo(xRight - stepW, yTop);
  }
  shape.closePath();

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: 1,
    bevelEnabled: false,
    steps: 1,
  });
  extrude.translate(0, 0, -0.5);
  extrude.computeVertexNormals();
  return extrude;
}

export function buildArchGeometry(): THREE.BufferGeometry {
  // Trazo único cerrado en forma de U invertida (evita borde superpuesto y triángulos duplicados en ExtrudeGeometry)
  const outer = new THREE.Shape();
  outer.moveTo(-0.5, -0.5);
  outer.lineTo(-0.28, -0.5);
  outer.lineTo(-0.28, 0.05);
  outer.absarc(0, 0.05, 0.28, Math.PI, 0, true);
  outer.lineTo(0.28, -0.5);
  outer.lineTo(0.5, -0.5);
  outer.lineTo(0.5, 0.5);
  outer.lineTo(-0.5, 0.5);
  outer.closePath();

  const extrude = new THREE.ExtrudeGeometry(outer, {
    depth: 1,
    bevelEnabled: false,
    curveSegments: 16,
  });
  extrude.translate(0, 0, -0.5);
  extrude.computeVertexNormals();
  return extrude;
}

export function serializeBufferGeometry(geometry: THREE.BufferGeometry): SerializedCsgGeometry {
  const posAttr = geometry.getAttribute('position');
  const normAttr = geometry.getAttribute('normal');
  const uvAttr = geometry.getAttribute('uv');
  const idx = geometry.getIndex();
  const dr = geometry.drawRange;

  const positions = posAttr ? Array.from(posAttr.array as Float32Array) : [];
  const normals = normAttr ? Array.from(normAttr.array as Float32Array) : [];
  const uvs = uvAttr ? Array.from(uvAttr.array as Float32Array) : undefined;
  let indices: number[] | undefined;
  if (idx) {
    const start = Math.max(0, dr?.start ?? 0);
    const end =
      dr && dr.count !== Infinity
        ? Math.min(idx.count, start + dr.count)
        : idx.count;
    indices = [];
    for (let i = start; i < end; i++) {
      indices.push(idx.getX(i));
    }
  }

  return { positions, normals, uvs, indices };
}

export function deserializeBufferGeometry(data: SerializedCsgGeometry): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const rawPos = Array.isArray(data?.positions) ? data.positions : [];
  const vertCount = Math.floor(rawPos.length / 3);
  if (vertCount < 3) {
    return new THREE.BoxGeometry(1, 1, 1);
  }
  const safePos = new Float32Array(vertCount * 3);
  for (let i = 0; i < vertCount * 3; i++) {
    const v = Number(rawPos[i]);
    safePos[i] = Number.isFinite(v) ? v : 0;
  }
  geom.setAttribute('position', new THREE.Float32BufferAttribute(safePos, 3));

  if (Array.isArray(data.normals) && data.normals.length === vertCount * 3) {
    const safeNorm = new Float32Array(vertCount * 3);
    for (let i = 0; i < vertCount * 3; i++) {
      const v = Number(data.normals[i]);
      safeNorm[i] = Number.isFinite(v) ? v : 0;
    }
    geom.setAttribute('normal', new THREE.Float32BufferAttribute(safeNorm, 3));
  }
  if (Array.isArray(data.uvs) && data.uvs.length === vertCount * 2) {
    const safeUv = new Float32Array(vertCount * 2);
    for (let i = 0; i < vertCount * 2; i++) {
      const v = Number(data.uvs[i]);
      safeUv[i] = Number.isFinite(v) ? v : 0;
    }
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(safeUv, 2));
  }
  if (Array.isArray(data.indices) && data.indices.length >= 3) {
    const safeIndices: number[] = [];
    for (let i = 0; i + 2 < data.indices.length; i += 3) {
      const i0 = data.indices[i];
      const i1 = data.indices[i + 1];
      const i2 = data.indices[i + 2];
      if (
        Number.isInteger(i0) &&
        Number.isInteger(i1) &&
        Number.isInteger(i2) &&
        i0 >= 0 &&
        i1 >= 0 &&
        i2 >= 0 &&
        i0 < vertCount &&
        i1 < vertCount &&
        i2 < vertCount
      ) {
        safeIndices.push(i0, i1, i2);
      }
    }
    if (safeIndices.length >= 3) {
      geom.setIndex(safeIndices);
    }
  }
  if (!geom.getAttribute('normal')) {
    geom.computeVertexNormals();
  }
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

export function buildModularGeometry(mesh3d: Mesh3DProperties): THREE.BufferGeometry {
  if (mesh3d.shape === 'csg' && mesh3d.csgGeometryJson) {
    return deserializeBufferGeometry(mesh3d.csgGeometryJson);
  }
  if (mesh3d.shape === 'terrain' && mesh3d.terrainData) {
    return buildTerrainGeometry(mesh3d.terrainData);
  }
  switch (mesh3d.shape) {
    case 'box':
    case 'plane':
      return new THREE.BoxGeometry(1, 1, 1);
    case 'sphere':
      return new THREE.SphereGeometry(0.5, 24, 18);
    case 'cylinder':
      return new THREE.CylinderGeometry(0.5, 0.5, 1, 24);
    case 'ramp':
      return buildRampGeometry();
    case 'stairs':
      return buildStairsGeometry(6);
    case 'arch':
      return buildArchGeometry();
    default:
      return new THREE.BoxGeometry(1, 1, 1);
  }
}
