import * as THREE from 'three';
import type {
  GameObjectData,
  SceneData,
  SceneLightingConfig,
  TerrainData,
  WaterConfig,
  WindFoliageConfig,
  WindFoliageInstance,
} from '../core/types';
import { scatterVegetationInstances } from '../vegetation/placementMask';
import {
  createUnifiedVegetationField,
  type VegetationFieldHandle,
} from '../vegetation/foliageMeshBuilder';
import {
  computeWaterDepthField,
  createWaterDepthTexture,
  getProceduralWaterFoamTexture,
  getProceduralWaterNormalTexture,
  getProceduralWaterfallTexture,
  type WaterShoreSolidFootprint,
} from './waterEffects';

// ============================================================================
// 1. RUIDO DETERMINISTA & TERRENO PROCEDURAL 3D
// ============================================================================

function hash2D(ix: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed | 0, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  n = n ^ (n >>> 16);
  return ((n >>> 0) % 100000) / 100000;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smoothstep(x - ix);
  const fz = smoothstep(z - iz);
  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);
  const ab = a + (b - a) * fx;
  const cd = c + (d - c) * fx;
  return (ab + (cd - ab) * fz) * 2 - 1;
}

export function fbm2D(
  x: number,
  z: number,
  seed: number,
  octaves = 4,
  frequency = 0.08
): number {
  let sum = 0;
  let amp = 1;
  let freq = frequency;
  let norm = 0;
  const safeOct = Math.max(1, Math.min(8, Math.round(octaves)));
  for (let o = 0; o < safeOct; o++) {
    sum += valueNoise2D(x * freq, z * freq, seed + o * 101) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return norm > 0 ? sum / norm : 0;
}

export interface TerrainGenerationParams {
  width?: number;
  depth?: number;
  segments?: number;
  seed?: number;
  amplitude?: number;
  frequency?: number;
  octaves?: number;
}

export function generateProceduralTerrain(params: TerrainGenerationParams = {}): TerrainData {
  const width = Math.max(8, params.width ?? 48);
  const depth = Math.max(8, params.depth ?? 48);
  const segments = Math.max(8, Math.min(96, Math.round(params.segments ?? 40)));
  const seed = Math.round(params.seed ?? 1337);
  const amplitude = Math.max(0, params.amplitude ?? 4.5);
  const frequency = Math.max(0.005, params.frequency ?? 0.085);
  const octaves = Math.max(1, Math.min(6, Math.round(params.octaves ?? 4)));

  const vertsPerSide = segments + 1;
  const heights = new Array<number>(vertsPerSide * vertsPerSide);
  const splatWeights = new Array<number>(vertsPerSide * vertsPerSide * 4);

  for (let rz = 0; rz < vertsPerSide; rz++) {
    const vz = (rz / segments - 0.5) * depth;
    for (let cx = 0; cx < vertsPerSide; cx++) {
      const vx = (cx / segments - 0.5) * width;
      const idx = rz * vertsPerSide + cx;
      // Suave cuenco en el centro jugable y elevaciones hacia los bordes / colinas
      const n = fbm2D(vx, vz, seed, octaves, frequency);
      const ridge = 1 - Math.abs(n);
      const h = (n * 0.65 + (ridge - 0.5) * 0.35) * amplitude;
      heights[idx] = Number(h.toFixed(4));

      // Pesos iniciales de textura según altura: [hierba, tierra, roca, arena]
      const si = idx * 4;
      if (h < -amplitude * 0.25) {
        splatWeights[si] = 0.1;
        splatWeights[si + 1] = 0.25;
        splatWeights[si + 2] = 0.05;
        splatWeights[si + 3] = 0.6; // arena
      } else if (h > amplitude * 0.38) {
        splatWeights[si] = 0.15;
        splatWeights[si + 1] = 0.2;
        splatWeights[si + 2] = 0.65; // roca
        splatWeights[si + 3] = 0;
      } else {
        splatWeights[si] = 0.78; // hierba
        splatWeights[si + 1] = 0.22;
        splatWeights[si + 2] = 0;
        splatWeights[si + 3] = 0;
      }
    }
  }

  return {
    width,
    depth,
    segments,
    seed,
    amplitude,
    frequency,
    octaves,
    heights,
    splatWeights,
  };
}

/**
 * Expande un terreno existente preservando el relieve ya esculpido y los pesos splat
 * en la zona central original, rellenando las áreas nuevas con terreno procedural suave.
 */
export function expandTerrainData(
  td: TerrainData,
  newWidth: number,
  newDepth: number,
  newSegments?: number
): TerrainData {
  const width = Math.max(8, Math.round(newWidth));
  const depth = Math.max(8, Math.round(newDepth));
  const segments = Math.max(8, Math.min(128, Math.round(newSegments ?? Math.max(td.segments, 48))));
  const vertsPerSide = segments + 1;
  const heights = new Array<number>(vertsPerSide * vertsPerSide);
  const splatWeights = new Array<number>(vertsPerSide * vertsPerSide * 4);

  const oldSeg = Math.max(1, td.segments);
  const oldStride = oldSeg + 1;
  const oldHalfW = td.width * 0.5;
  const oldHalfD = td.depth * 0.5;

  for (let rz = 0; rz < vertsPerSide; rz++) {
    const vz = (rz / segments - 0.5) * depth;
    for (let cx = 0; cx < vertsPerSide; cx++) {
      const vx = (cx / segments - 0.5) * width;
      const idx = rz * vertsPerSide + cx;
      const si = idx * 4;

      if (Math.abs(vx) <= oldHalfW && Math.abs(vz) <= oldHalfD) {
        const u = Math.max(0, Math.min(1, (vx + oldHalfW) / td.width));
        const v = Math.max(0, Math.min(1, (vz + oldHalfD) / td.depth));
        const gx = u * oldSeg;
        const gz = v * oldSeg;
        const x0 = Math.min(oldSeg - 1, Math.floor(gx));
        const z0 = Math.min(oldSeg - 1, Math.floor(gz));
        const fx = gx - x0;
        const fz = gz - z0;

        const h00 = td.heights[z0 * oldStride + x0] ?? 0;
        const h10 = td.heights[z0 * oldStride + x0 + 1] ?? 0;
        const h01 = td.heights[(z0 + 1) * oldStride + x0] ?? 0;
        const h11 = td.heights[(z0 + 1) * oldStride + x0 + 1] ?? 0;
        const hx0 = h00 + (h10 - h00) * fx;
        const hx1 = h01 + (h11 - h01) * fx;
        heights[idx] = Number((hx0 + (hx1 - hx0) * fz).toFixed(4));

        const nearIdx = Math.round(gz) * oldStride + Math.round(gx);
        const osi = nearIdx * 4;
        splatWeights[si] = td.splatWeights[osi] ?? 0.78;
        splatWeights[si + 1] = td.splatWeights[osi + 1] ?? 0.22;
        splatWeights[si + 2] = td.splatWeights[osi + 2] ?? 0;
        splatWeights[si + 3] = td.splatWeights[osi + 3] ?? 0;
      } else {
        const n = fbm2D(vx, vz, td.seed, td.octaves, td.frequency);
        const ridge = 1 - Math.abs(n);
        const h = (n * 0.65 + (ridge - 0.5) * 0.35) * td.amplitude;
        heights[idx] = Number(h.toFixed(4));
        splatWeights[si] = 0.78;
        splatWeights[si + 1] = 0.22;
        splatWeights[si + 2] = 0;
        splatWeights[si + 3] = 0;
      }
    }
  }

  return {
    ...td,
    width,
    depth,
    segments,
    heights,
    splatWeights,
  };
}

export function sampleTerrainHeightAt(
  obj: GameObjectData,
  worldX: number,
  worldZ: number
): number | null {
  const td = obj.mesh3d?.terrainData;
  if (!td || obj.mesh3d?.shape !== 'terrain') return null;
  const t = obj.transform3d ?? { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };
  const sx = Math.max(0.05, Math.abs(t.sx || 1));
  const sy = Math.max(0.05, Math.abs(t.sy || 1));
  const sz = Math.max(0.05, Math.abs(t.sz || 1));

  const lx = (worldX - t.x) / sx;
  const lz = (worldZ - t.z) / sz;
  const halfW = td.width * 0.5;
  const halfD = td.depth * 0.5;
  if (lx < -halfW || lx > halfW || lz < -halfD || lz > halfD) return null;

  const u = Math.max(0, Math.min(1, (lx + halfW) / td.width));
  const v = Math.max(0, Math.min(1, (lz + halfD) / td.depth));
  const seg = Math.max(1, td.segments);
  const gx = u * seg;
  const gz = v * seg;
  const x0 = Math.min(seg - 1, Math.floor(gx));
  const z0 = Math.min(seg - 1, Math.floor(gz));
  const fx = gx - x0;
  const fz = gz - z0;
  const stride = seg + 1;

  const h00 = td.heights[z0 * stride + x0] ?? 0;
  const h10 = td.heights[z0 * stride + x0 + 1] ?? 0;
  const h01 = td.heights[(z0 + 1) * stride + x0] ?? 0;
  const h11 = td.heights[(z0 + 1) * stride + x0 + 1] ?? 0;
  const hx0 = h00 + (h10 - h00) * fx;
  const hx1 = h01 + (h11 - h01) * fx;
  return t.y + (hx0 + (hx1 - hx0) * fz) * sy;
}

/**
 * Devuelve la altura real del suelo en cualquier punto (x, z) de la escena:
 * combina Terreno Procedural + planos/cubos/rampas estáticas para que los
 * pinceles de Scatter o Valla Magnética jamás dejen objetos flotando.
 */
export function groundHeightAt(scene: SceneData, worldX: number, worldZ: number): number {
  let bestY: number | null = null;
  for (const obj of scene.objects) {
    if (!obj.visible || obj.type !== 'mesh_3d') continue;
    if (obj.mesh3d?.shape === 'terrain') {
      const th = sampleTerrainHeightAt(obj, worldX, worldZ);
      if (th !== null && (bestY === null || th > bestY)) {
        bestY = th;
      }
      continue;
    }
    if (obj.mesh3d?.shape === 'water' || obj.mesh3d?.shape === 'grass_field') continue;
    if (obj.softBody?.enabled) continue;
    if (obj.navRole === 'obstacle' || obj.navRole === 'ignore') continue;
    if (obj.physics3d?.bodyType === 'dynamic') continue;
    const t = obj.transform3d;
    if (!t) continue;
    const hx = Math.max(0.1, Math.abs(t.sx) * 0.5);
    const hz = Math.max(0.1, Math.abs(t.sz) * 0.5);
    if (Math.abs(worldX - t.x) <= hx && Math.abs(worldZ - t.z) <= hz) {
      const topY = t.y + Math.abs(t.sy) * 0.5;
      if (bestY === null || topY > bestY) {
        bestY = topY;
      }
    }
  }
  return bestY ?? 0;
}

export type TerrainBrushMode = 'raise' | 'lower' | 'flatten' | 'smooth' | 'paint';

export function applyTerrainSculptBrush(
  obj: GameObjectData,
  worldX: number,
  worldZ: number,
  mode: TerrainBrushMode,
  radius: number,
  strength: number,
  paintChannel: 0 | 1 | 2 | 3 = 0,
  flattenTarget?: number
): TerrainData | null {
  const td = obj.mesh3d?.terrainData;
  if (!td) return null;
  const t = obj.transform3d ?? { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };
  const sx = Math.max(0.05, Math.abs(t.sx || 1));
  const sz = Math.max(0.05, Math.abs(t.sz || 1));
  const lxCenter = (worldX - t.x) / sx;
  const lzCenter = (worldZ - t.z) / sz;

  const seg = Math.max(1, td.segments);
  const stride = seg + 1;
  const nextHeights = [...td.heights];
  const nextSplat = [...td.splatWeights];
  const safeRad = Math.max(0.6, radius);

  const centerLocalH = sampleTerrainHeightAt(obj, worldX, worldZ);
  const targetH = flattenTarget ?? (centerLocalH !== null ? (centerLocalH - t.y) / (t.sy || 1) : 0);

  for (let rz = 0; rz < stride; rz++) {
    const vz = (rz / seg - 0.5) * td.depth;
    for (let cx = 0; cx < stride; cx++) {
      const vx = (cx / seg - 0.5) * td.width;
      const dist = Math.hypot(vx - lxCenter, vz - lzCenter);
      if (dist > safeRad) continue;
      const falloff = Math.pow(1 - dist / safeRad, 1.6) * strength;
      const idx = rz * stride + cx;

      if (mode === 'raise') {
        nextHeights[idx] += falloff;
      } else if (mode === 'lower') {
        nextHeights[idx] -= falloff;
      } else if (mode === 'flatten') {
        nextHeights[idx] += (targetH - nextHeights[idx]) * Math.min(1, falloff * 0.45);
      } else if (mode === 'smooth') {
        let sum = nextHeights[idx];
        let cnt = 1;
        if (cx > 0) { sum += td.heights[idx - 1]; cnt++; }
        if (cx < seg) { sum += td.heights[idx + 1]; cnt++; }
        if (rz > 0) { sum += td.heights[idx - stride]; cnt++; }
        if (rz < seg) { sum += td.heights[idx + stride]; cnt++; }
        const avg = sum / cnt;
        nextHeights[idx] += (avg - nextHeights[idx]) * Math.min(1, falloff * 0.6);
      } else if (mode === 'paint') {
        const si = idx * 4;
        const w = Math.min(1, falloff * 0.65);
        for (let ch = 0; ch < 4; ch++) {
          if (ch === paintChannel) {
            nextSplat[si + ch] = Math.min(1, (nextSplat[si + ch] ?? 0) + w);
          } else {
            nextSplat[si + ch] = Math.max(0, (nextSplat[si + ch] ?? 0) * (1 - w));
          }
        }
        const total =
          (nextSplat[si] ?? 0) +
          (nextSplat[si + 1] ?? 0) +
          (nextSplat[si + 2] ?? 0) +
          (nextSplat[si + 3] ?? 0);
        if (total > 0.0001) {
          nextSplat[si] /= total;
          nextSplat[si + 1] /= total;
          nextSplat[si + 2] /= total;
          nextSplat[si + 3] /= total;
        }
      }
    }
  }

  return {
    ...td,
    heights: nextHeights,
    splatWeights: nextSplat,
  };
}

export function buildTerrainGeometry(td: TerrainData): THREE.BufferGeometry {
  const seg = Math.max(1, td.segments);
  const stride = seg + 1;
  const geom = new THREE.PlaneGeometry(td.width, td.depth, seg, seg);
  geom.rotateX(-Math.PI / 2);

  const pos = geom.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  // Paleta splat: [hierba #2d7a47, tierra #6b4c35, roca #64748b, arena #d6b87c]
  const cGrass = new THREE.Color('#2d7a47');
  const cDirt = new THREE.Color('#6b4c35');
  const cRock = new THREE.Color('#64748b');
  const cSand = new THREE.Color('#d6b87c');

  for (let i = 0; i < pos.count && i < stride * stride; i++) {
    const h = td.heights[i] ?? 0;
    pos.setY(i, h);

    const si = i * 4;
    const wg = td.splatWeights[si] ?? 1;
    const wd = td.splatWeights[si + 1] ?? 0;
    const wr = td.splatWeights[si + 2] ?? 0;
    const ws = td.splatWeights[si + 3] ?? 0;
    const sum = Math.max(0.0001, wg + wd + wr + ws);

    colors[i * 3] = (cGrass.r * wg + cDirt.r * wd + cRock.r * wr + cSand.r * ws) / sum;
    colors[i * 3 + 1] = (cGrass.g * wg + cDirt.g * wd + cRock.g * wr + cSand.g * ws) / sum;
    colors[i * 3 + 2] = (cGrass.b * wg + cDirt.b * wd + cRock.b * wr + cSand.b * ws) / sum;
  }

  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geom.computeVertexNormals();
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

// ============================================================================
// 2. PINCEL MAGNÉTICO DE VALLAS / MUROS & SCATTER DE VEGETACIÓN
// ============================================================================

export function computeMagneticFenceSnap(
  scene: SceneData,
  cursorX: number,
  cursorZ: number,
  segmentLength = 2.4,
  snapRadius = 2.6
): { x: number; y: number; z: number; ry: number; snappedToId?: string } {
  let bestDist = snapRadius;
  let snapped: { x: number; z: number; ry: number; id: string } | null = null;

  for (const obj of scene.objects) {
    if (obj.type !== 'mesh_3d' || !obj.transform3d) continue;
    const isWallOrFence =
      obj.tags?.includes('valla') ||
      obj.tags?.includes('muro') ||
      /valla|muro|fence|wall/i.test(obj.name);
    if (!isWallOrFence) continue;
    const t = obj.transform3d;
    const rad = (t.ry * Math.PI) / 180;
    const halfLen = Math.max(0.5, Math.abs(t.sx) * 0.5);
    // Probar ambos extremos de la valla existente
    for (const sign of [-1, 1]) {
      const endX = t.x + Math.cos(rad) * halfLen * sign;
      const endZ = t.z - Math.sin(rad) * halfLen * sign;
      const dist = Math.hypot(cursorX - endX, cursorZ - endZ);
      if (dist < bestDist) {
        bestDist = dist;
        const dirAngle = Math.atan2(-(cursorZ - endZ), cursorX - endX);
        // Alinear a incrementos de 45° o seguir el ángulo exacto
        const snappedRad = Math.round(dirAngle / (Math.PI / 4)) * (Math.PI / 4);
        const centerX = endX + Math.cos(snappedRad) * (segmentLength * 0.5);
        const centerZ = endZ - Math.sin(snappedRad) * (segmentLength * 0.5);
        snapped = {
          x: Number(centerX.toFixed(3)),
          z: Number(centerZ.toFixed(3)),
          ry: Number(((snappedRad * 180) / Math.PI).toFixed(1)),
          id: obj.id,
        };
      }
    }
  }

  const px = snapped ? snapped.x : cursorX;
  const pz = snapped ? snapped.z : cursorZ;
  const groundY = groundHeightAt(scene, px, pz);
  return {
    x: Number(px.toFixed(3)),
    y: Number((groundY + 0.55).toFixed(3)),
    z: Number(pz.toFixed(3)),
    ry: snapped ? snapped.ry : 0,
    snappedToId: snapped?.id,
  };
}

export function scatterFoliageInstances(
  scene: SceneData,
  existing: WindFoliageInstance[],
  centerX: number,
  centerZ: number,
  radius: number,
  count: number,
  minScale = 0.75,
  maxScale = 1.35,
  cfg?: Partial<WindFoliageConfig> | null
): WindFoliageInstance[] {
  const scaleOverride =
    minScale !== 0.75 || maxScale !== 1.35 ? { minScale, maxScale } : undefined;
  return scatterVegetationInstances(
    scene,
    existing,
    centerX,
    centerZ,
    radius,
    count,
    cfg,
    undefined,
    scaleOverride
  );
}

// ============================================================================
// 3. DOMO DE CIELO 3D & CICLO DÍA / NOCHE REAL
// ============================================================================

export interface DayNightResolvedState {
  zenithColor: string;
  horizonColor: string;
  sunColor: string;
  sunIntensity: number;
  ambientColor: string;
  ambientIntensity: number;
  fogColor: string;
  sunPosition: [number, number, number];
  sunDirection: [number, number, number];
  duskWeight: number;
  isNight: boolean;
}

export interface SkyDomeOptions {
  cloudsEnabled?: boolean;
  cloudDensity?: number;
  cloudSpeed?: number;
  cloudScale?: number;
  cloudOpacity?: number;
  cloudTint?: string;
  sunPosition?: [number, number, number];
  duskWeight?: number;
}

export function computeDayNightLighting(
  lighting: SceneLightingConfig | undefined,
  overrideTime?: number
): DayNightResolvedState {
  const hour = ((overrideTime ?? lighting?.timeOfDay ?? 12.5) % 24 + 24) % 24;
  // Ángulo solar: 6h = amanecer (0 rad), 12h = cenit (PI/2), 18h = ocaso (PI)
  const sunAngle = ((hour - 6) / 24) * Math.PI * 2;
  const elevation = Math.sin(sunAngle); // -1..+1
  const dist = 36;
  const sunX = Math.cos(sunAngle) * dist;
  const sunY = Math.max(-12, elevation * dist);
  const sunZ = 14;
  const sLen = Math.hypot(sunX, sunY, sunZ) || 1;

  const dayWeight = Math.max(0, Math.min(1, (elevation + 0.15) / 0.75));
  const duskWeight = Math.max(0, 1 - Math.abs(elevation) * 3.5);

  const nightZenith = new THREE.Color('#070b19');
  const dayZenith = new THREE.Color('#1d4ed8');
  const duskZenith = new THREE.Color('#4c1d95');

  const nightHorizon = new THREE.Color('#111827');
  const dayHorizon = new THREE.Color('#93c5fd');
  const duskHorizon = new THREE.Color('#fb923c');

  const zenith = nightZenith.clone().lerp(dayZenith, dayWeight).lerp(duskZenith, duskWeight * 0.55);
  const horizon = nightHorizon.clone().lerp(dayHorizon, dayWeight).lerp(duskHorizon, duskWeight * 0.75);

  const sunCol = new THREE.Color('#fef08a').lerp(new THREE.Color('#f97316'), duskWeight * 0.8);
  const ambCol = new THREE.Color('#1e293b').lerp(new THREE.Color(lighting?.ambientColor ?? '#c7d8f8'), dayWeight);

  return {
    zenithColor: '#' + zenith.getHexString(),
    horizonColor: '#' + horizon.getHexString(),
    sunColor: '#' + sunCol.getHexString(),
    sunIntensity: Number((0.12 + dayWeight * (lighting?.sunIntensity ?? 1.45)).toFixed(3)),
    ambientColor: '#' + ambCol.getHexString(),
    ambientIntensity: Number((0.22 + dayWeight * (lighting?.ambientIntensity ?? 0.5)).toFixed(3)),
    fogColor: '#' + horizon.clone().lerp(zenith, 0.25).getHexString(),
    sunPosition: [sunX, sunY, sunZ],
    sunDirection: [sunX / sLen, sunY / sLen, sunZ / sLen],
    duskWeight: Number(duskWeight.toFixed(3)),
    isNight: elevation < -0.05,
  };
}

export function createSkyDomeMesh(
  zenithHex: string,
  horizonHex: string,
  cloudsOrOpts: boolean | SkyDomeOptions = true
): {
  mesh: THREE.Mesh;
  uniforms: {
    uZenith: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uTime: { value: number };
    uClouds: { value: number };
    uCloudDensity: { value: number };
    uCloudSpeed: { value: number };
    uCloudScale: { value: number };
    uCloudOpacity: { value: number };
    uCloudColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uDusk: { value: number };
  };
} {
  const opts: SkyDomeOptions =
    typeof cloudsOrOpts === 'boolean' ? { cloudsEnabled: cloudsOrOpts } : cloudsOrOpts ?? {};
  const sp = opts.sunPosition ?? [12, 28, 14];
  const sunVec = new THREE.Vector3(sp[0], sp[1], sp[2]).normalize();

  const uniforms = {
    uZenith: { value: new THREE.Color(zenithHex) },
    uHorizon: { value: new THREE.Color(horizonHex) },
    uTime: { value: 0 },
    uClouds: { value: opts.cloudsEnabled !== false ? 1.0 : 0.0 },
    uCloudDensity: { value: Math.max(0, Math.min(1, opts.cloudDensity ?? 0.55)) },
    uCloudSpeed: { value: Math.max(0, Math.min(0.15, opts.cloudSpeed ?? 0.006)) },
    uCloudScale: { value: Math.max(0.3, Math.min(3.5, opts.cloudScale ?? 1.0)) },
    uCloudOpacity: { value: Math.max(0, Math.min(1, opts.cloudOpacity ?? 0.55)) },
    uCloudColor: { value: new THREE.Color(opts.cloudTint ?? '#f8fafc') },
    uSunDir: { value: sunVec },
    uDusk: { value: Math.max(0, Math.min(1, opts.duskWeight ?? 0)) },
  };

  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: `
      varying vec3 vLocalDir;
      void main() {
        vLocalDir = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform float uTime;
      uniform float uClouds;
      uniform float uCloudDensity;
      uniform float uCloudSpeed;
      uniform float uCloudScale;
      uniform float uCloudOpacity;
      uniform vec3 uCloudColor;
      uniform vec3 uSunDir;
      uniform float uDusk;
      varying vec3 vLocalDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      float fbmCloud(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        for (int i = 0; i < 3; i++) {
          v += noise(p) * a;
          p = p * 2.12 + vec2(17.3, 9.2);
          a *= 0.48;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vLocalDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 sky = mix(uHorizon, uZenith, pow(h, 0.58));

        // Halo y disco solar sutil cuando el sol está sobre el horizonte
        float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
        float sunVis = smoothstep(-0.08, 0.12, uSunDir.y);
        sky += mix(vec3(1.0, 0.94, 0.78), vec3(1.0, 0.58, 0.25), uDusk) * pow(sunDot, 10.0) * 0.28 * sunVis;
        sky += vec3(1.0, 0.97, 0.88) * smoothstep(0.9965, 0.9994, sunDot) * 0.75 * sunVis;

        if (uClouds > 0.5 && uCloudDensity > 0.02 && dir.y > 0.03) {
          float drift = uTime * uCloudSpeed;
          vec2 uv = dir.xz / (dir.y + 0.22) * (1.45 * uCloudScale) + vec2(drift, drift * 0.42);
          float c = fbmCloud(uv);
          float thresh = mix(0.76, 0.30, clamp(uCloudDensity, 0.0, 1.0));
          float mask = smoothstep(thresh, thresh + 0.24, c) * smoothstep(0.03, 0.24, dir.y);
          // Sombra de base y borde dorado en atardeceres
          float cloudDetail = smoothstep(thresh, thresh + 0.35, c);
          vec3 nightTint = mix(vec3(0.18, 0.23, 0.36), uCloudColor, smoothstep(-0.15, 0.25, uSunDir.y));
          vec3 litCloud = mix(nightTint, vec3(1.0, 0.72, 0.48), uDusk * 0.55 + pow(sunDot, 4.0) * 0.22 * sunVis);
          vec3 finalCloud = mix(litCloud * 0.84, litCloud, cloudDetail);
          sky = mix(sky, finalCloud, clamp(mask * uCloudOpacity, 0.0, 0.92));
        }
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const geo = new THREE.SphereGeometry(180, 28, 18);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, uniforms };
}

// ============================================================================
// 4. AGUA / RÍO / OCÉANO / CASCADA CON ORILLA INTELIGENTE Y ESPUMA
// ============================================================================

/**
 * Hornea un DataTexture de profundidad y orilla (64x64 RGBA) a partir del terreno
 * y obstáculos estáticos de la escena. Retorna null para cascadas verticales.
 */
export function buildSceneWaterDepthTexture(
  scene: SceneData,
  waterObj: GameObjectData,
  gridSize = 64
): THREE.DataTexture | null {
  const wc = waterObj.mesh3d?.waterConfig;
  if (!wc || wc.preset === 'waterfall') return null;
  const wt = waterObj.transform3d ?? { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };
  const solids: WaterShoreSolidFootprint[] = [];
  for (const obj of scene.objects) {
    if (!obj.visible || obj.id === waterObj.id || obj.type !== 'mesh_3d') continue;
    const shape = obj.mesh3d?.shape;
    if (shape === 'water' || shape === 'terrain' || shape === 'grass_field') continue;
    if (obj.physics3d?.isTrigger || obj.physics3d?.bodyType === 'dynamic') continue;
    const t = obj.transform3d;
    if (!t) continue;
    // Ignorar planos de suelo base muy anchos debajo del mar para no marcar toda el área como sólido
    if (shape === 'plane' && Math.abs(t.sx) >= wc.width * 0.75 && Math.abs(t.sz) >= wc.depth * 0.75) {
      continue;
    }
    const p3 = obj.physics3d;
    const hx = p3?.halfExtents?.x ?? Math.max(0.25, Math.abs(t.sx) * 0.5);
    const hy = p3?.halfExtents?.y ?? Math.max(0.15, Math.abs(t.sy) * 0.5);
    const hz = p3?.halfExtents?.z ?? Math.max(0.25, Math.abs(t.sz) * 0.5);
    solids.push({
      x: t.x,
      y: t.y,
      z: t.z,
      hx,
      hy,
      hz,
      isSphere: shape === 'sphere' || p3?.shape === 'sphere',
    });
  }

  const field = computeWaterDepthField({
    waterX: wt.x,
    waterY: wt.y,
    waterZ: wt.z,
    width: Math.max(4, (wc.width || 24) * Math.max(0.2, Math.abs(wt.sx || 1))),
    depth: Math.max(4, (wc.depth || 24) * Math.max(0.2, Math.abs(wt.sz || 1))),
    gridSize,
    sampleGroundY: (wx, wz) => {
      let bestH: number | null = null;
      for (const obj of scene.objects) {
        if (!obj.visible || obj.id === waterObj.id || obj.type !== 'mesh_3d') continue;
        if (obj.mesh3d?.shape === 'terrain') {
          const th = sampleTerrainHeightAt(obj, wx, wz);
          if (th !== null && (bestH === null || th > bestH)) bestH = th;
        }
      }
      return bestH;
    },
    solids,
  });

  return createWaterDepthTexture(field);
}

export function createWaterSurfaceMesh(
  cfg: WaterConfig,
  obstaclePositions: THREE.Vector3[] = [],
  textures?: {
    foamTexture?: THREE.Texture | null;
    normalTexture?: THREE.Texture | null;
    waterfallTexture?: THREE.Texture | null;
    depthTexture?: THREE.DataTexture | null;
    waterWorldPos?: { x: number; z: number };
  }
): {
  mesh: THREE.Mesh;
  uniforms: {
    uTime: { value: number };
    uFlow: { value: THREE.Vector2 };
    uAmp: { value: number };
    uSpeed: { value: number };
    uShallow: { value: THREE.Color };
    uDeep: { value: THREE.Color };
    uFoam: { value: number };
    uPlayerPos: { value: THREE.Vector3 };
    uSplashTime: { value: number };
    uObstacles: { value: THREE.Vector3[] };
    uObstacleCount: { value: number };
    uFoamTex: { value: THREE.Texture | null };
    uNormalTex: { value: THREE.Texture | null };
    uWaterfallTex: { value: THREE.Texture | null };
    uDepthTex: { value: THREE.DataTexture | null };
    uHasFoamTex: { value: number };
    uHasNormalTex: { value: number };
    uHasDepthTex: { value: number };
    uWaterBounds: { value: THREE.Vector4 };
    uShoreFoamWidth: { value: number };
    uShoreWaveSpeed: { value: number };
    uFoamScale: { value: number };
    uCaustics: { value: number };
    uFresnel: { value: number };
    uOpacity: { value: number };
  };
} {
  const isWaterfall = cfg.preset === 'waterfall';
  const paddedObs: THREE.Vector3[] = [];
  for (let i = 0; i < 8; i++) {
    paddedObs.push(obstaclePositions[i] ? obstaclePositions[i].clone() : new THREE.Vector3(9999, -999, 9999));
  }

  const foamTex = textures?.foamTexture ?? getProceduralWaterFoamTexture();
  const normalTex = textures?.normalTexture ?? getProceduralWaterNormalTexture();
  const waterfallTex = textures?.waterfallTexture ?? getProceduralWaterfallTexture();
  const depthTex = textures?.depthTexture ?? null;

  if (foamTex) {
    foamTex.wrapS = THREE.RepeatWrapping;
    foamTex.wrapT = THREE.RepeatWrapping;
  }
  if (normalTex) {
    normalTex.wrapS = THREE.RepeatWrapping;
    normalTex.wrapT = THREE.RepeatWrapping;
  }
  if (waterfallTex) {
    waterfallTex.wrapS = THREE.RepeatWrapping;
    waterfallTex.wrapT = THREE.RepeatWrapping;
  }

  const w = Math.max(2, cfg.width || 24);
  const d = Math.max(2, cfg.depth || 24);
  const wx = textures?.waterWorldPos?.x ?? 0;
  const wz = textures?.waterWorldPos?.z ?? 0;

  const uniforms = {
    uTime: { value: 0 },
    uFlow: { value: new THREE.Vector2(cfg.flowX ?? 0.6, cfg.flowZ ?? 0.2) },
    uAmp: { value: cfg.waveAmplitude ?? 0.14 },
    uSpeed: { value: cfg.waveSpeed ?? 1.8 },
    uShallow: { value: new THREE.Color(cfg.shallowColor || '#38bdf8') },
    uDeep: { value: new THREE.Color(cfg.deepColor || '#0c4a6e') },
    uFoam: { value: cfg.foamIntensity ?? 0.85 },
    uPlayerPos: { value: new THREE.Vector3(9999, -999, 9999) },
    uSplashTime: { value: -10 },
    uObstacles: { value: paddedObs },
    uObstacleCount: { value: Math.min(8, obstaclePositions.length) },
    uFoamTex: { value: foamTex },
    uNormalTex: { value: normalTex },
    uWaterfallTex: { value: waterfallTex },
    uDepthTex: { value: depthTex },
    uHasFoamTex: { value: foamTex ? 1.0 : 0.0 },
    uHasNormalTex: { value: normalTex ? 1.0 : 0.0 },
    uHasDepthTex: { value: depthTex ? 1.0 : 0.0 },
    uWaterBounds: { value: new THREE.Vector4(wx - w * 0.5, wz - d * 0.5, 1 / w, 1 / d) },
    uShoreFoamWidth: { value: cfg.shoreFoamWidth ?? 1.6 },
    uShoreWaveSpeed: { value: cfg.shoreWaveSpeed ?? 1.4 },
    uFoamScale: { value: cfg.foamScale ?? 1.2 },
    uCaustics: { value: cfg.causticsIntensity ?? 0.8 },
    uFresnel: { value: cfg.fresnelIntensity ?? 0.9 },
    uOpacity: { value: cfg.transparency ?? 0.84 },
  };

  if (isWaterfall) {
    // Cascada curva vertical: borde superior horizontal curvándose hacia caída vertical
    const geo = new THREE.PlaneGeometry(w, d, 24, 32);
    const posAttr = geo.attributes.position;
    const curveAmt = Math.max(0.05, Math.min(1.5, cfg.waterfallCurve ?? 0.45));
    for (let i = 0; i < posAttr.count; i++) {
      const py = posAttr.getY(i); // +d/2 (arriba) .. -d/2 (abajo)
      const vTopToBottom = 1 - (py + d * 0.5) / d; // 0 en cima, 1 en base
      const zCurve =
        vTopToBottom < 0.22
          ? -curveAmt * 1.8 * (1 - vTopToBottom / 0.22)
          : Math.sin(((vTopToBottom - 0.22) / 0.78) * Math.PI * 0.5) * curveAmt * 1.35;
      posAttr.setZ(i, zCurve);
    }
    geo.computeVertexNormals();

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms,
      vertexShader: `
        uniform float uTime;
        uniform float uAmp;
        uniform float uSpeed;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;
        void main() {
          vUv = uv;
          vec3 p = position;
          float dropProg = 1.0 - uv.y;
          p.z += sin(uv.x * 10.0 + uTime * uSpeed * 1.8 - dropProg * 8.0) * (uAmp * 0.45) * smoothstep(0.05, 0.9, dropProg);
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          vNormalW = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uSpeed;
        uniform vec3 uShallow;
        uniform vec3 uDeep;
        uniform float uFoam;
        uniform float uFoamScale;
        uniform float uFresnel;
        uniform float uOpacity;
        uniform sampler2D uWaterfallTex;
        uniform sampler2D uFoamTex;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;

        void main() {
          float fallSpeed = max(0.6, uSpeed) * 0.42;
          vec2 uvFast = vec2(vUv.x * 1.6 * uFoamScale, vUv.y * 2.2 + uTime * fallSpeed);
          vec2 uvSlow = vec2(vUv.x * 1.05 * uFoamScale + 0.31, vUv.y * 1.35 + uTime * fallSpeed * 0.62);
          vec4 wf1 = texture2D(uWaterfallTex, uvFast);
          vec4 wf2 = texture2D(uWaterfallTex, uvSlow);
          float streak = clamp(wf1.a * 0.65 + wf2.a * 0.55, 0.0, 1.0);

          float fCell = texture2D(uFoamTex, vec2(vUv.x * 2.4 * uFoamScale, vUv.y * 3.0 + uTime * fallSpeed * 0.85)).a;
          // Espuma intensa en el borde superior (salto) y en el impacto inferior
          float topLipFoam = smoothstep(0.78, 0.98, vUv.y);
          float bottomMistFoam = smoothstep(0.28, 0.0, vUv.y);
          float edgeFeather = smoothstep(0.0, 0.09, vUv.x) * smoothstep(1.0, 0.91, vUv.x);

          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(0.0, abs(dot(normalize(vNormalW), viewDir))), 2.6) * uFresnel;

          vec3 waterBody = mix(uDeep, uShallow, 0.48 + streak * 0.42 + fresnel * 0.25);
          float whitewater = clamp((streak * 0.72 + fCell * 0.38 + topLipFoam * 0.75 + bottomMistFoam * 0.95) * (0.45 + uFoam * 0.5), 0.0, 1.0);
          vec3 col = mix(waterBody, vec3(0.95, 0.99, 1.0), whitewater * 0.85);
          float alpha = clamp((uOpacity * 0.78 + whitewater * 0.3) * edgeFeather * (1.0 - bottomMistFoam * 0.25), 0.12, 0.96);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    const mesh = new THREE.Mesh(geo, mat);
    return { mesh, uniforms };
  }

  const geo = new THREE.PlaneGeometry(w, d, 56, 56);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms,
    vertexShader: `
      uniform float uTime;
      uniform vec2 uFlow;
      uniform float uAmp;
      uniform float uSpeed;
      uniform vec3 uPlayerPos;
      uniform float uSplashTime;
      varying vec3 vWorldPos;
      varying float vWaveH;
      varying vec3 vWaveNormal;

      void main() {
        vec3 p = position;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        float t = uTime * uSpeed;
        float px = wp.x;
        float pz = wp.z;

        float phase1 = px * 0.72 + t + uFlow.x * t * 0.7;
        float phase2 = pz * 0.62 + uFlow.y * t * 0.7;
        float phase3 = (px + pz) * 1.35 - t * 1.25;
        float w1 = sin(phase1) * cos(phase2);
        float w2 = sin(phase3) * 0.42;

        // Derivadas analíticas para iluminación Fresnel / especular realista sin costo extra
        float dHx = (cos(phase1) * 0.72 * cos(phase2) + cos(phase3) * 1.35 * 0.42) * uAmp;
        float dHz = (-sin(phase1) * sin(phase2) * 0.62 + cos(phase3) * 1.35 * 0.42) * uAmp;

        float dPlayer = distance(wp.xz, uPlayerPos.xz);
        float splashAge = uTime - uSplashTime;
        float ripple = 0.0;
        if (splashAge > 0.0 && splashAge < 2.0 && dPlayer < 6.5) {
          ripple = sin(dPlayer * 5.2 - splashAge * 9.5) * exp(-splashAge * 1.65) * exp(-dPlayer * 0.42) * 0.24;
        }
        float h = (w1 + w2) * uAmp + ripple;
        p.y += h;
        wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        vWaveH = h;
        vWaveNormal = normalize(vec3(-dHx, 1.0, -dHz));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec2 uFlow;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      uniform float uFoam;
      uniform vec3 uPlayerPos;
      uniform float uSplashTime;
      uniform vec3 uObstacles[8];
      uniform int uObstacleCount;
      uniform sampler2D uFoamTex;
      uniform sampler2D uNormalTex;
      uniform sampler2D uDepthTex;
      uniform float uHasFoamTex;
      uniform float uHasNormalTex;
      uniform float uHasDepthTex;
      uniform vec4 uWaterBounds;
      uniform float uShoreFoamWidth;
      uniform float uShoreWaveSpeed;
      uniform float uFoamScale;
      uniform float uCaustics;
      uniform float uFresnel;
      uniform float uOpacity;
      varying vec3 vWorldPos;
      varying float vWaveH;
      varying vec3 vWaveNormal;

      void main() {
        vec2 uvA = vWorldPos.xz * (0.24 * uFoamScale) - uFlow * (uTime * 0.22);
        vec2 uvB = vWorldPos.xz * (0.16 * uFoamScale) + vec2(uFlow.y, -uFlow.x) * (uTime * 0.16);

        vec3 N = normalize(vWaveNormal);
        float normalShimmer = 0.0;
        if (uHasNormalTex > 0.5) {
          vec3 n1 = texture2D(uNormalTex, uvA * 1.15).xyz * 2.0 - 1.0;
          vec3 n2 = texture2D(uNormalTex, uvB * 1.25).xyz * 2.0 - 1.0;
          N = normalize(vec3(N.x + (n1.x + n2.x) * 0.38, 1.85, N.z + (n1.y + n2.y) * 0.38));
          normalShimmer = (n1.x + n2.y) * 0.12;
        } else {
          normalShimmer = sin(uvA.x * 4.5 + uTime * 1.7) * cos(uvA.y * 4.5 - uTime * 1.4) * 0.06;
        }

        vec3 sunDir = normalize(vec3(0.45, 0.82, 0.35));
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 halfV = normalize(sunDir + viewDir);
        float specHighlight = pow(max(0.0, dot(N, halfV)), 42.0) * 0.62;
        float fresnel = pow(1.0 - max(0.0, dot(N, viewDir)), 3.2) * clamp(uFresnel, 0.0, 1.5);

        // Profundidad real respecto a playas, terreno y rocas horneadas
        float waterDepth = 0.72;
        float shoreFactor = 0.0;
        float terrainShore = 0.0;
        if (uHasDepthTex > 0.5) {
          vec2 dUv = clamp((vWorldPos.xz - uWaterBounds.xy) * uWaterBounds.zw, vec2(0.002), vec2(0.998));
          vec4 dSample = texture2D(uDepthTex, dUv);
          waterDepth = dSample.r;
          shoreFactor = dSample.g;
          terrainShore = dSample.b;
        }

        // Mezcla óptica exponencial aguas someras -> profundas + cáusticas en zona poco profunda
        float depthCurve = 1.0 - exp(-waterDepth * 3.6);
        float crest = smoothstep(0.08, 0.27, vWaveH + normalShimmer);
        vec3 base = mix(uShallow, uDeep, clamp(depthCurve * 0.86 - crest * 0.22, 0.0, 1.0));

        if (uCaustics > 0.02) {
          float cPat1 = sin(vWorldPos.x * 2.6 + uTime * 1.5 + cos(vWorldPos.z * 2.3 - uTime * 1.2));
          float cPat2 = cos(vWorldPos.z * 2.8 - uTime * 1.4 + sin(vWorldPos.x * 2.1 + uTime * 1.1));
          float caustics = pow(clamp(0.5 + 0.5 * (cPat1 * cPat2), 0.0, 1.0), 4.0);
          float shallowMask = (1.0 - smoothstep(0.08, 0.78, waterDepth)) * 0.85 + 0.15;
          base += uShallow * caustics * shallowMask * uCaustics * 0.38;
        }

        // Reflejo Fresnel cielo + brillo especular solar
        vec3 skyReflect = mix(uShallow * 0.9 + vec3(0.18, 0.25, 0.35), vec3(0.84, 0.93, 1.0), 0.55);
        base = mix(base, skyReflect, clamp(fresnel * 0.48, 0.0, 0.65));
        base += vec3(0.98, 0.99, 1.0) * specHighlight;

        // Máscara celular de espuma marina tipo encaje
        float foamCell = 0.70;
        if (uHasFoamTex > 0.5) {
          float f1 = texture2D(uFoamTex, uvA * 2.15).a;
          float f2 = texture2D(uFoamTex, uvB * 2.75).a;
          foamCell = clamp(0.24 + (f1 * 0.58 + f2 * 0.42) * 1.15, 0.12, 1.35);
        }

        // Crestas blancas sutiles
        float foam = crest * 0.22 * uFoam * foamCell;

        // Rompiente de olas animada y espuma en orillas / playas / rocas
        if (shoreFactor > 0.04) {
          float shoreMask = pow(clamp(shoreFactor, 0.0, 1.0), 1.45);
          float shoreBand = smoothstep(0.18, 0.94, shoreMask * clamp(uShoreFoamWidth * 0.45, 0.25, 1.35));
          float wavePhase = shoreFactor * (9.5 + uShoreFoamWidth * 2.0) + uTime * uShoreWaveSpeed * 2.6 + normalShimmer * 5.0;
          float breakingBands = smoothstep(0.46, 0.94, 0.5 + 0.5 * sin(wavePhase));
          float shorelineEdge = smoothstep(0.74, 0.98, shoreFactor);
          float shoreSurf = (shoreBand * breakingBands * 0.72 + shorelineEdge * 0.94) * foamCell;
          foam += shoreSurf * uFoam * 0.88;
        }

        // Espuma concéntrica alrededor de rocas/pilares/islas dinámicas
        for (int i = 0; i < 8; i++) {
          if (i >= uObstacleCount) break;
          float d = distance(vWorldPos.xz, uObstacles[i].xz);
          float ring = 1.0 - smoothstep(0.5, 1.95, d);
          float ringWave = 0.45 + 0.55 * sin(d * 7.5 - uTime * (2.6 + uShoreWaveSpeed));
          foam += ring * ringWave * 0.72 * uFoam * foamCell;
        }

        // Onda expansiva y estela donde entra/nada el jugador
        float dp = distance(vWorldPos.xz, uPlayerPos.xz);
        if (dp < 3.8) {
          float age = max(0.0, uTime - uSplashTime);
          float pulse = (1.0 - smoothstep(0.0, 3.4, dp)) * (0.45 + 0.55 * sin(dp * 6.0 - uTime * 7.0));
          foam += pulse * (age < 1.5 ? 0.95 : 0.38) * uFoam * foamCell;
        }

        float foamClamp = clamp(foam, 0.0, 0.96);
        vec3 finalCol = mix(base, vec3(0.95, 0.99, 1.0), foamClamp);
        float beachFeather = uHasDepthTex > 0.5 && terrainShore > 0.5 ? smoothstep(0.0, 0.075, waterDepth + shoreFactor * 0.03) : 1.0;
        float baseAlpha = clamp(mix(uOpacity * 0.72, 0.95, depthCurve * 0.65) + foamClamp * 0.22, 0.35, 0.96);
        gl_FragColor = vec4(finalCol, baseAlpha * beachFeather);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  return { mesh, uniforms };
}

// ============================================================================
// 5. HIERBA / ARBUSTOS CON VIENTO E INTERACCIÓN DEL JUGADOR (InstancedMesh)
// ============================================================================

export function createWindFoliageInstancedMesh(
  cfg: WindFoliageConfig
): VegetationFieldHandle {
  return createUnifiedVegetationField(cfg);
}
