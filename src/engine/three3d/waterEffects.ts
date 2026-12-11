import * as THREE from 'three';
import type { WaterConfig, WaterPresetId } from '../core/types';

let cachedFoamTex: THREE.CanvasTexture | null = null;
let cachedRippleTex: THREE.CanvasTexture | null = null;
let cachedSplashTex: THREE.CanvasTexture | null = null;
let cachedNormalTex: THREE.CanvasTexture | null = null;
let cachedWaterfallTex: THREE.CanvasTexture | null = null;

export interface WaterPresetDefinition {
  id: Exclude<WaterPresetId, 'custom'>;
  label: string;
  description: string;
  config: Partial<WaterConfig>;
}

export const WATER_PRESETS: Record<Exclude<WaterPresetId, 'custom'>, WaterPresetDefinition> = {
  ocean_beach: {
    id: 'ocean_beach',
    label: 'Océano / Playa',
    description: 'Olas amplias con rompiente de espuma en orillas y reflejo costero.',
    config: {
      preset: 'ocean_beach',
      width: 44,
      depth: 44,
      flowX: 0.2,
      flowZ: -0.95,
      waveAmplitude: 0.24,
      waveSpeed: 1.45,
      shallowColor: '#22d3ee',
      deepColor: '#073b66',
      foamIntensity: 1.15,
      shoreFoamWidth: 2.6,
      shoreWaveSpeed: 1.45,
      foamScale: 1.25,
      causticsIntensity: 0.9,
      fresnelIntensity: 0.95,
      transparency: 0.84,
      buoyancyDrag: 1.35,
    },
  },
  river: {
    id: 'river',
    label: 'Río',
    description: 'Corriente direccional rápida con espuma en rocas y riberas.',
    config: {
      preset: 'river',
      width: 14,
      depth: 36,
      flowX: 0.15,
      flowZ: 2.25,
      waveAmplitude: 0.08,
      waveSpeed: 2.2,
      shallowColor: '#38bdf8',
      deepColor: '#0c4a6e',
      foamIntensity: 0.95,
      shoreFoamWidth: 1.15,
      shoreWaveSpeed: 1.85,
      foamScale: 1.35,
      causticsIntensity: 0.75,
      fresnelIntensity: 0.8,
      transparency: 0.8,
      buoyancyDrag: 1.15,
    },
  },
  waterfall: {
    id: 'waterfall',
    label: 'Cascada',
    description: 'Cortina de agua cayendo con chorros de espuma y neblina inferior.',
    config: {
      preset: 'waterfall',
      width: 8,
      depth: 12,
      flowX: 0,
      flowZ: 3.4,
      waveAmplitude: 0.18,
      waveSpeed: 3.6,
      shallowColor: '#7dd3fc',
      deepColor: '#0284c7',
      foamIntensity: 1.45,
      shoreFoamWidth: 1.8,
      shoreWaveSpeed: 2.8,
      foamScale: 1.4,
      causticsIntensity: 0.65,
      fresnelIntensity: 0.7,
      transparency: 0.88,
      waterfallCurve: 0.45,
      waterfallMistIntensity: 1.35,
      buoyancyDrag: 1.5,
    },
  },
  lake: {
    id: 'lake',
    label: 'Lago',
    description: 'Superficie calma con reflejos suaves y ligera espuma en borde.',
    config: {
      preset: 'lake',
      width: 28,
      depth: 28,
      flowX: 0.12,
      flowZ: 0.08,
      waveAmplitude: 0.05,
      waveSpeed: 0.95,
      shallowColor: '#38bdf8',
      deepColor: '#0f3d5e',
      foamIntensity: 0.55,
      shoreFoamWidth: 0.85,
      shoreWaveSpeed: 0.7,
      foamScale: 1.0,
      causticsIntensity: 0.55,
      fresnelIntensity: 1.15,
      transparency: 0.78,
      buoyancyDrag: 1.1,
    },
  },
  tropical_lagoon: {
    id: 'tropical_lagoon',
    label: 'Laguna Tropical',
    description: 'Agua cristalina turquesa con cáusticas luminosas y orilla suave.',
    config: {
      preset: 'tropical_lagoon',
      width: 30,
      depth: 30,
      flowX: 0.3,
      flowZ: -0.25,
      waveAmplitude: 0.1,
      waveSpeed: 1.25,
      shallowColor: '#2dd4bf',
      deepColor: '#0369a1',
      foamIntensity: 0.9,
      shoreFoamWidth: 1.65,
      shoreWaveSpeed: 1.1,
      foamScale: 1.15,
      causticsIntensity: 1.2,
      fresnelIntensity: 0.9,
      transparency: 0.72,
      buoyancyDrag: 1.2,
    },
  },
  swamp: {
    id: 'swamp',
    label: 'Pantano',
    description: 'Agua densa verdosa de movimiento lento.',
    config: {
      preset: 'swamp',
      width: 24,
      depth: 24,
      flowX: 0.05,
      flowZ: 0.05,
      waveAmplitude: 0.03,
      waveSpeed: 0.55,
      shallowColor: '#65a30d',
      deepColor: '#14532d',
      foamIntensity: 0.35,
      shoreFoamWidth: 0.65,
      shoreWaveSpeed: 0.4,
      foamScale: 0.9,
      causticsIntensity: 0.25,
      fresnelIntensity: 0.55,
      transparency: 0.92,
      buoyancyDrag: 1.65,
    },
  },
};

export function applyWaterPresetConfig(
  presetId: Exclude<WaterPresetId, 'custom'>,
  current?: Partial<WaterConfig>,
  preserveDimensions = true
): WaterConfig {
  const def = WATER_PRESETS[presetId] ?? WATER_PRESETS.ocean_beach;
  const p = def.config;
  return {
    width: preserveDimensions && current?.width ? current.width : p.width ?? 28,
    depth: preserveDimensions && current?.depth ? current.depth : p.depth ?? 28,
    flowX: p.flowX ?? 0.4,
    flowZ: p.flowZ ?? 0.2,
    waveAmplitude: p.waveAmplitude ?? 0.14,
    waveSpeed: p.waveSpeed ?? 1.8,
    shallowColor: p.shallowColor ?? '#38bdf8',
    deepColor: p.deepColor ?? '#0c4a6e',
    foamIntensity: p.foamIntensity ?? 0.85,
    preset: presetId,
    shoreFoamWidth: p.shoreFoamWidth ?? 1.4,
    shoreWaveSpeed: p.shoreWaveSpeed ?? 1.4,
    foamScale: p.foamScale ?? 1.15,
    causticsIntensity: p.causticsIntensity ?? 0.75,
    fresnelIntensity: p.fresnelIntensity ?? 0.9,
    transparency: p.transparency ?? 0.82,
    waterfallCurve: p.waterfallCurve ?? 0.45,
    waterfallMistIntensity: p.waterfallMistIntensity ?? 1.25,
    buoyancyDrag: p.buoyancyDrag ?? 1.2,
    interactingEntities: current?.interactingEntities ? [...current.interactingEntities] : undefined,
    enableWakeTrail: current?.enableWakeTrail ?? true,
    planarReflections: current?.planarReflections,
    foamTextureAssetId: current?.foamTextureAssetId ?? null,
    splashTextureAssetId: current?.splashTextureAssetId ?? null,
    rippleTextureAssetId: current?.rippleTextureAssetId ?? null,
    normalTextureAssetId: current?.normalTextureAssetId ?? null,
    waterfallTextureAssetId: current?.waterfallTextureAssetId ?? null,
  };
}

function createCanvas2D(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

/**
 * Genera y cachea una textura procedural tipo espuma celular marina repetible (tileable).
 */
export function getProceduralWaterFoamTexture(): THREE.CanvasTexture | null {
  if (cachedFoamTex) return cachedFoamTex;
  const pair = createCanvas2D(128);
  if (!pair) return null;
  const { canvas, ctx } = pair;
  ctx.clearRect(0, 0, 128, 128);
  ctx.fillStyle = 'rgba(224, 242, 254, 0.12)';
  ctx.fillRect(0, 0, 128, 128);
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  // Red celular tipo encaje de espuma marina (anillos entrelazados + microburbujas)
  for (let i = 0; i < 86; i++) {
    const cx = rand() * 128;
    const cy = rand() * 128;
    const r = 4.0 + rand() * 9.0;
    const alpha = 0.22 + rand() * 0.48;
    const lw = 0.9 + rand() * 1.6;
    for (let ox = -128; ox <= 128; ox += 128) {
      for (let oy = -128; oy <= 128; oy += 128) {
        const px = cx + ox;
        const py = cy + oy;
        ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
  for (let i = 0; i < 110; i++) {
    const cx = rand() * 128;
    const cy = rand() * 128;
    const r = 0.8 + rand() * 1.9;
    const alpha = 0.32 + rand() * 0.55;
    for (let ox = -128; ox <= 128; ox += 128) {
      for (let oy = -128; oy <= 128; oy += 128) {
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(cx + ox, cy + oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedFoamTex = tex;
  return tex;
}

/**
 * Genera textura procedural repetible de chorros verticales y espuma para cascadas.
 */
export function getProceduralWaterfallTexture(): THREE.CanvasTexture | null {
  if (cachedWaterfallTex) return cachedWaterfallTex;
  const pair = createCanvas2D(128);
  if (!pair) return null;
  const { canvas, ctx } = pair;
  ctx.clearRect(0, 0, 128, 128);
  ctx.fillStyle = 'rgba(186, 230, 253, 0.25)';
  ctx.fillRect(0, 0, 128, 128);
  let seed = 9001;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 56; i++) {
    const x = rand() * 128;
    const y = rand() * 128;
    const w = 2 + rand() * 6;
    const h = 24 + rand() * 54;
    const alpha = 0.22 + rand() * 0.55;
    for (let oy = -128; oy <= 128; oy += 128) {
      const grad = ctx.createLinearGradient(x, y + oy, x, y + oy + h);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
      grad.addColorStop(0.25, `rgba(255, 255, 255, ${alpha.toFixed(2)})`);
      grad.addColorStop(0.75, `rgba(224, 242, 254, ${(alpha * 0.8).toFixed(2)})`);
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x - w * 0.5, y + oy, w, h);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedWaterfallTex = tex;
  return tex;
}

/**
 * Genera y cachea una textura procedural de anillos de onda concéntricos suaves.
 */
export function getProceduralWaterRippleTexture(): THREE.CanvasTexture | null {
  if (cachedRippleTex) return cachedRippleTex;
  const pair = createCanvas2D(128);
  if (!pair) return null;
  const { canvas, ctx } = pair;
  ctx.clearRect(0, 0, 128, 128);
  const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.45, 'rgba(224,242,254,0.18)');
  grad.addColorStop(0.62, 'rgba(255,255,255,0.88)');
  grad.addColorStop(0.72, 'rgba(186,230,253,0.4)');
  grad.addColorStop(0.84, 'rgba(255,255,255,0.72)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedRippleTex = tex;
  return tex;
}

/**
 * Genera y cachea una textura procedural de salpicadura radial de gotas.
 */
export function getProceduralWaterSplashTexture(): THREE.CanvasTexture | null {
  if (cachedSplashTex) return cachedSplashTex;
  const pair = createCanvas2D(128);
  if (!pair) return null;
  const { canvas, ctx } = pair;
  ctx.clearRect(0, 0, 128, 128);
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2 + (i % 2) * 0.11;
    const dist = 18 + (i % 3) * 11;
    const px = 64 + Math.cos(ang) * dist;
    const py = 64 + Math.sin(ang) * dist;
    const r = 4 + (i % 4) * 2.5;
    const g = ctx.createRadialGradient(px, py, 1, px, py, r);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.65, 'rgba(224,242,254,0.65)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedSplashTex = tex;
  return tex;
}

/**
 * Genera un Normal Map repetible (tangent-space) para micro-olas en agua.
 */
export function getProceduralWaterNormalTexture(): THREE.CanvasTexture | null {
  if (cachedNormalTex) return cachedNormalTex;
  const pair = createCanvas2D(128);
  if (!pair) return null;
  const { canvas, ctx } = pair;
  const img = ctx.createImageData(128, 128);
  const d = img.data;
  const twoPi = Math.PI * 2;
  for (let y = 0; y < 128; y++) {
    const v = (y / 128) * twoPi;
    for (let x = 0; x < 128; x++) {
      const u = (x / 128) * twoPi;
      const dx =
        Math.cos(u * 2 + Math.sin(v * 3)) * 0.45 +
        Math.cos(u * 5 - v * 4) * 0.25;
      const dy =
        Math.sin(v * 2 + Math.cos(u * 3)) * 0.45 +
        Math.sin(v * 5 + u * 3) * 0.25;
      const nx = -dx * 0.65;
      const ny = -dy * 0.65;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      const idx = (y * 128 + x) * 4;
      d[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  cachedNormalTex = tex;
  return tex;
}

export interface WaterShoreSolidFootprint {
  x: number;
  y: number;
  z: number;
  hx: number;
  hy: number;
  hz: number;
  isSphere?: boolean;
}

export interface WaterDepthField {
  gridSize: number;
  data: Uint8Array;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  shoreCount: number;
}

/**
 * Hornea un mapa ligero de profundidad y proximidad de orilla (64x64 RGBA) al construir la escena.
 * Se ejecuta una sola vez al crear/editar el agua/terreno -> 0.00 ms de CPU por frame en renderizado!
 * R: profundidad normalizada (0 = orilla/tierra, 255 = aguas profundas >= 4m)
 * G: cercanía de costa/roca (255 = contacto directo con orilla, 0 = mar abierto)
 * B: máscara de playa suave para ondas rompientes
 */
export function computeWaterDepthField(params: {
  waterX: number;
  waterY: number;
  waterZ: number;
  width: number;
  depth: number;
  gridSize?: number;
  maxDepthMeters?: number;
  sampleGroundY?: (wx: number, wz: number) => number | null;
  solids?: WaterShoreSolidFootprint[];
}): WaterDepthField {
  const gridSize = Math.max(16, Math.min(128, Math.round(params.gridSize ?? 64)));
  const w = Math.max(4, params.width || 24);
  const d = Math.max(4, params.depth || 24);
  const minX = params.waterX - w * 0.5;
  const maxX = params.waterX + w * 0.5;
  const minZ = params.waterZ - d * 0.5;
  const maxZ = params.waterZ + d * 0.5;
  const maxDepth = Math.max(1.2, params.maxDepthMeters ?? 4.0);
  const data = new Uint8Array(gridSize * gridSize * 4);
  const solids = params.solids ?? [];
  let shoreCount = 0;

  for (let gz = 0; gz < gridSize; gz++) {
    const vz = gz / Math.max(1, gridSize - 1);
    const wz = minZ + vz * d;
    for (let gx = 0; gx < gridSize; gx++) {
      const ux = gx / Math.max(1, gridSize - 1);
      const wx = minX + ux * w;

      let waterDepth = maxDepth;
      const gY = params.sampleGroundY ? params.sampleGroundY(wx, wz) : null;
      if (gY !== null && Number.isFinite(gY)) {
        waterDepth = Math.max(0, params.waterY - gY);
      }

      let obsProx = 0;
      for (let si = 0; si < solids.length; si++) {
        const s = solids[si];
        // Solo cuenta si toca o sobresale cerca del nivel del agua
        if (s.y + s.hy < params.waterY - 1.4 || s.y - s.hy > params.waterY + 3.2) continue;
        const dx = Math.max(0, Math.abs(wx - s.x) - s.hx);
        const dz = Math.max(0, Math.abs(wz - s.z) - s.hz);
        const distOut = s.isSphere
          ? Math.max(0, Math.hypot(wx - s.x, wz - s.z) - Math.max(s.hx, s.hz))
          : Math.hypot(dx, dz);
        if (distOut < 2.2) {
          const p = 1 - distOut / 2.2;
          if (p > obsProx) obsProx = p;
          if (distOut < 0.05) waterDepth = 0;
          else waterDepth = Math.min(waterDepth, distOut * 0.9);
        }
      }

      // Borde sutil en el perímetro de la lámina por si no hay terreno envolvente
      const edgeDist = Math.min(wx - minX, maxX - wx, wz - minZ, maxZ - wz);
      const edgeShore = edgeDist < 1.1 ? 1 - edgeDist / 1.1 : 0;

      const normDepth = Math.max(0, Math.min(1, waterDepth / maxDepth));
      const terrainShore = gY !== null && Number.isFinite(gY) ? Math.max(0, 1 - waterDepth / 2.4) : 0;
      const shoreFactor = Math.max(terrainShore, obsProx, edgeShore * 0.55);
      if (shoreFactor > 0.15) shoreCount++;

      const idx = (gz * gridSize + gx) * 4;
      data[idx] = Math.round(normDepth * 255);
      data[idx + 1] = Math.round(Math.min(1, shoreFactor) * 255);
      data[idx + 2] = Math.round(Math.min(1, Math.max(terrainShore, obsProx)) * 255);
      data[idx + 3] = 255;
    }
  }

  return { gridSize, data, minX, maxX, minZ, maxZ, shoreCount };
}

export function createWaterDepthTexture(field: WaterDepthField): THREE.DataTexture {
  const tex = new THREE.DataTexture(field.data, field.gridSize, field.gridSize, THREE.RGBAFormat);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface WaterSampleTarget {
  id: string;
  x: number;
  y: number;
  z: number;
  config: WaterConfig;
}

export interface WaterTrailNode {
  x: number;
  y: number;
  z: number;
  leftX: number;
  leftZ: number;
  rightX: number;
  rightZ: number;
  age: number;
}

export interface WaterTrailState {
  nodes: WaterTrailNode[];
  maxNodes: number;
  maxAge: number;
  emitTimer: number;
}

export interface WaterRippleInstance {
  active: boolean;
  x: number;
  y: number;
  z: number;
  age: number;
  maxAge: number;
  scale: number;
  opacity: number;
}

export interface WaterEntityTracker {
  wasInWater: boolean;
  wasAboveSurface: boolean;
  rippleTimer: number;
}

export interface WaterInteractionEvent {
  kind: 'splash' | 'ripple';
  waterId: string;
  entityId: string;
  x: number;
  y: number;
  z: number;
}

/**
 * Calcula la altura exacta de la ola Y en un punto del mundo (X, Z) usando la
 * misma ecuación de onda que el Vertex Shader del agua para sincronizar flotación y visuales.
 */
export function sampleWaterWaveHeightAt(
  water: WaterSampleTarget,
  worldX: number,
  worldZ: number,
  timeSec: number
): number | null {
  const hw = Math.max(2, (water.config.width || 24) * 0.5);
  const hd = Math.max(2, (water.config.depth || 24) * 0.5);
  if (Math.abs(worldX - water.x) > hw || Math.abs(worldZ - water.z) > hd) {
    return null;
  }
  const speed = water.config.waveSpeed ?? 1.8;
  const amp = water.config.waveAmplitude ?? 0.14;
  const fx = water.config.flowX ?? 0.6;
  const fz = water.config.flowZ ?? 0.2;
  const t = timeSec * speed;
  const w1 =
    Math.sin(worldX * 0.75 + t + fx * t * 0.8) *
    Math.cos(worldZ * 0.65 + fz * t * 0.8);
  const w2 = Math.sin((worldX + worldZ) * 1.4 - t * 1.3) * 0.4;
  return water.y + (w1 + w2) * amp;
}

export function createWaterTrailState(maxNodes = 26, maxAge = 2.4): WaterTrailState {
  return {
    nodes: [],
    maxNodes,
    maxAge,
    emitTimer: 0,
  };
}

/**
 * Actualiza una cinta ligera de estela (Ribbon Trail) detrás de barcos o nadadores.
 */
export function updateWaterTrailPoints(
  trail: WaterTrailState,
  x: number,
  waterY: number,
  z: number,
  forwardX: number,
  forwardZ: number,
  speed: number,
  baseHalfWidth: number,
  dt: number
): void {
  for (let i = trail.nodes.length - 1; i >= 0; i--) {
    trail.nodes[i].age += dt;
    if (trail.nodes[i].age >= trail.maxAge) {
      trail.nodes.splice(i, 1);
    }
  }

  if (speed > 0.25) {
    trail.emitTimer += dt;
    const last = trail.nodes[0];
    const movedDist = last ? Math.hypot(x - last.x, z - last.z) : 999;
    if (trail.emitTimer >= 0.06 || movedDist >= 0.45) {
      trail.emitTimer = 0;
      const len = Math.hypot(forwardX, forwardZ) || 1;
      const nx = forwardX / len;
      const nz = forwardZ / len;
      // Vector perpendicular lateral al agua
      const perpX = -nz;
      const perpZ = nx;
      const hw = Math.max(0.35, baseHalfWidth);
      trail.nodes.unshift({
        x,
        y: waterY + 0.04,
        z,
        leftX: x - perpX * hw,
        leftZ: z - perpZ * hw,
        rightX: x + perpX * hw,
        rightZ: z + perpZ * hw,
        age: 0,
      });
      if (trail.nodes.length > trail.maxNodes) {
        trail.nodes.length = trail.maxNodes;
      }
    }
  }
}

/**
 * Construye los vértices de cinta (triángulos por segmento) y opacidades para malla BufferGeometry ligera.
 */
export function buildWaterTrailRibbonBuffers(
  trail: WaterTrailState,
  outPositions: Float32Array,
  outAlphas: Float32Array
): number {
  const count = trail.nodes.length;
  if (count < 2) return 0;
  let vIdx = 0;
  for (let i = 0; i < count - 1; i++) {
    const a = trail.nodes[i];
    const b = trail.nodes[i + 1];
    const ageA = Math.min(1, a.age / trail.maxAge);
    const ageB = Math.min(1, b.age / trail.maxAge);
    const widenA = 1 + ageA * 1.85;
    const widenB = 1 + ageB * 1.85;

    const aLx = a.x + (a.leftX - a.x) * widenA;
    const aLz = a.z + (a.leftZ - a.z) * widenA;
    const aRx = a.x + (a.rightX - a.x) * widenA;
    const aRz = a.z + (a.rightZ - a.z) * widenA;

    const bLx = b.x + (b.leftX - b.x) * widenB;
    const bLz = b.z + (b.leftZ - b.z) * widenB;
    const bRx = b.x + (b.rightX - b.x) * widenB;
    const bRz = b.z + (b.rightZ - b.z) * widenB;

    const alphaA = Math.max(0, (1 - ageA) * 0.72);
    const alphaB = Math.max(0, (1 - ageB) * 0.72);

    const triPts = [
      aLx, a.y, aLz, alphaA,
      bLx, b.y, bLz, alphaB,
      aRx, a.y, aRz, alphaA,
      aRx, a.y, aRz, alphaA,
      bLx, b.y, bLz, alphaB,
      bRx, b.y, bRz, alphaB,
    ];
    for (let k = 0; k < 6; k++) {
      if (vIdx * 3 + 2 >= outPositions.length) break;
      outPositions[vIdx * 3] = triPts[k * 4];
      outPositions[vIdx * 3 + 1] = triPts[k * 4 + 1];
      outPositions[vIdx * 3 + 2] = triPts[k * 4 + 2];
      outAlphas[vIdx] = triPts[k * 4 + 3];
      vIdx++;
    }
  }
  return vIdx;
}

export function createRippleRingPool(poolSize = 24): WaterRippleInstance[] {
  const pool: WaterRippleInstance[] = [];
  for (let i = 0; i < poolSize; i++) {
    pool.push({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      age: 0,
      maxAge: 1.35,
      scale: 0.1,
      opacity: 0,
    });
  }
  return pool;
}

export function spawnRippleInPool(
  pool: WaterRippleInstance[],
  x: number,
  y: number,
  z: number,
  maxAge = 1.35
): void {
  let slot = pool.find((r) => !r.active);
  if (!slot) {
    // Reutilizar el anillo más antiguo (zero GC)
    slot = pool.reduce((oldest, cur) => (cur.age > oldest.age ? cur : oldest), pool[0]);
  }
  if (!slot) return;
  slot.active = true;
  slot.x = x;
  slot.y = y + 0.04;
  slot.z = z;
  slot.age = 0;
  slot.maxAge = maxAge;
  slot.scale = 0.1;
  slot.opacity = 0.85;
}

export function stepRippleRingPool(pool: WaterRippleInstance[], dt: number): void {
  for (let i = 0; i < pool.length; i++) {
    const r = pool[i];
    if (!r.active) continue;
    r.age += dt;
    const p = r.age / Math.max(0.1, r.maxAge);
    if (p >= 1) {
      r.active = false;
      r.opacity = 0;
      continue;
    }
    // Escala de 0.1 a 3.0 y desvanecimiento suave de 0.85 a 0
    r.scale = 0.1 + p * 2.9;
    r.opacity = (1 - p) * 0.85;
  }
}

/**
 * Detecta cruce por superficie de agua y movimiento continuo (>0.1 m/s -> ondas cada 0.25 s)
 * exclusivamente para las entidades configuradas en `interactingEntities` (o fallback jugador).
 */
export function evaluateWaterEntityInteractions(
  water: WaterSampleTarget,
  entities: Array<{
    id: string;
    x: number;
    y: number;
    z: number;
    halfY: number;
    speed: number;
  }>,
  trackers: Map<string, WaterEntityTracker>,
  timeSec: number,
  dt: number
): WaterInteractionEvent[] {
  const events: WaterInteractionEvent[] = [];
  const configured = water.config.interactingEntities;
  const filterSet = configured && configured.length > 0 ? new Set(configured) : null;

  for (const ent of entities) {
    if (filterSet && !filterSet.has(ent.id)) continue;
    const waveY = sampleWaterWaveHeightAt(water, ent.x, ent.z, timeSec);
    const trackerKey = `${water.id}:${ent.id}`;
    let tr = trackers.get(trackerKey);
    if (!tr) {
      tr = { wasInWater: false, wasAboveSurface: true, rippleTimer: 0 };
      trackers.set(trackerKey, tr);
    }

    if (waveY === null) {
      tr.wasInWater = false;
      tr.wasAboveSurface = true;
      continue;
    }

    const bottomY = ent.y - ent.halfY;
    const topY = ent.y + ent.halfY;
    const isInWater = bottomY <= waveY + 0.35 && topY >= waveY - 3.5;
    const isAboveSurface = bottomY > waveY + 0.05;

    // Cruce por la superficie Y del agua -> salpicadura + onda inicial
    if ((tr.wasAboveSurface && !isAboveSurface && isInWater) || (!tr.wasInWater && isInWater)) {
      events.push({
        kind: 'splash',
        waterId: water.id,
        entityId: ent.id,
        x: ent.x,
        y: waveY,
        z: ent.z,
      });
      tr.rippleTimer = 0;
    } else if (isInWater && ent.speed > 0.1) {
      // Ondas circulares periódicas cada 0.25 s mientras se desplaza en el agua
      tr.rippleTimer += dt;
      if (tr.rippleTimer >= 0.25) {
        tr.rippleTimer = 0;
        events.push({
          kind: 'ripple',
          waterId: water.id,
          entityId: ent.id,
          x: ent.x,
          y: waveY,
          z: ent.z,
        });
      }
    }

    tr.wasInWater = isInWater;
    tr.wasAboveSurface = isAboveSurface;
  }

  return events;
}
