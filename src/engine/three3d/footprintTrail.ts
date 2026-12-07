import * as THREE from 'three';
import type { FootprintTrailConfig, GameObjectData } from '../core/types';

export interface FootprintDecal {
  active: boolean;
  x: number;
  y: number;
  z: number;
  yawRad: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  side: -1 | 1;
  age: number;
  maxAge: number;
  size: number;
  opacity: number;
  color: string;
}

export interface FootprintTrailState {
  decals: FootprintDecal[];
  lastX: number;
  lastZ: number;
  initialized: boolean;
  distAcc: number;
  nextSide: -1 | 1;
}

export type GroundSurfaceKind3D = 'snow' | 'sand_dirt' | 'rock' | 'grass' | 'other';

let cachedBootFootprintTex: THREE.CanvasTexture | null = null;

/**
 * Genera y cachea una textura procedural de suela/bota para pisadas en nieve, arena o tierra.
 */
export function getProceduralFootprintTexture(): THREE.CanvasTexture | null {
  if (cachedBootFootprintTex) return cachedBootFootprintTex;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, 128, 128);

  // Suela superior (puntera + metatarsiano)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.beginPath();
  ctx.ellipse(64, 42, 22, 30, 0, 0, Math.PI * 2);
  ctx.fill();

  // Tacón
  ctx.beginPath();
  ctx.ellipse(64, 92, 16, 17, 0, 0, Math.PI * 2);
  ctx.fill();

  // Surcos de agarre de la bota para dar relieve en nieve/lodo
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  for (let y = 26; y <= 58; y += 10) {
    ctx.fillRect(42, y, 44, 3);
  }
  ctx.fillRect(46, 90, 36, 3);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedBootFootprintTex = tex;
  return tex;
}

export function createFootprintTrailState(maxDecals = 48): FootprintTrailState {
  const safeMax = Math.max(4, Math.min(200, Math.round(maxDecals)));
  const decals: FootprintDecal[] = [];
  for (let i = 0; i < safeMax; i++) {
    decals.push({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      yawRad: 0,
      normalX: 0,
      normalY: 1,
      normalZ: 0,
      side: 1,
      age: 0,
      maxAge: 6,
      size: 0.42,
      opacity: 0,
      color: '#334155',
    });
  }
  return {
    decals,
    lastX: 0,
    lastZ: 0,
    initialized: false,
    distAcc: 0,
    nextSide: -1,
  };
}

/**
 * Calcula la normal unitaria del terreno por diferencias finitas alrededor de (x, z).
 */
export function sampleGroundNormal3D(
  groundHeightFn: (wx: number, wz: number) => number,
  worldX: number,
  worldZ: number
): [number, number, number] {
  const eps = 0.3;
  const hL = groundHeightFn(worldX - eps, worldZ);
  const hR = groundHeightFn(worldX + eps, worldZ);
  const hD = groundHeightFn(worldX, worldZ - eps);
  const hU = groundHeightFn(worldX, worldZ + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

function isBrightSnowHex(hex?: string): boolean {
  if (!hex || !hex.startsWith('#') || hex.length < 7) return false;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;
  return r >= 185 && g >= 195 && b >= 205;
}

/**
 * Detecta el tipo de superficie bajo (x, z) para respetar el filtro (`all` / `snow` / `sand_dirt`).
 */
export function sampleGroundSurfaceKind3D(
  objs: Array<{
    visible: boolean;
    type: string;
    name?: string;
    tags?: string[];
    transform3d?: { x: number; y: number; z: number; sx: number; sz: number };
    t3?: { x: number; y: number; z: number; sx: number; sz: number };
    mesh3d?: GameObjectData['mesh3d'];
    source?: GameObjectData;
  }>,
  worldX: number,
  worldZ: number
): GroundSurfaceKind3D {
  for (const o of objs) {
    if (!o.visible || o.type !== 'mesh_3d') continue;
    const m3 = o.source?.mesh3d ?? o.mesh3d;
    if (!m3) continue;
    const t = o.t3 ?? o.transform3d ?? { x: 0, y: 0, z: 0, sx: 1, sz: 1 };
    const name = o.source?.name ?? o.name ?? '';
    const tags = o.source?.tags ?? o.tags ?? [];

    if (m3.shape === 'terrain' && m3.terrainData) {
      const td = m3.terrainData;
      const sx = Math.max(0.05, Math.abs(t.sx || 1));
      const sz = Math.max(0.05, Math.abs(t.sz || 1));
      const lx = (worldX - t.x) / sx;
      const lz = (worldZ - t.z) / sz;
      const halfW = td.width * 0.5;
      const halfD = td.depth * 0.5;
      if (lx >= -halfW && lx <= halfW && lz >= -halfD && lz <= halfD) {
        if (/nieve|snow|glaciar|hielo/i.test(name) || tags.some((tg) => /snow|nieve/i.test(tg))) {
          return 'snow';
        }
        const u = Math.max(0, Math.min(1, (lx + halfW) / td.width));
        const v = Math.max(0, Math.min(1, (lz + halfD) / td.depth));
        const seg = Math.max(1, td.segments);
        const cx = Math.min(seg, Math.max(0, Math.round(u * seg)));
        const rz = Math.min(seg, Math.max(0, Math.round(v * seg)));
        const si = (rz * (seg + 1) + cx) * 4;
        const wg = td.splatWeights[si] ?? 1;
        const wd = td.splatWeights[si + 1] ?? 0;
        const wr = td.splatWeights[si + 2] ?? 0;
        const ws = td.splatWeights[si + 3] ?? 0;
        if (ws + wd >= wg && ws + wd >= wr) return 'sand_dirt';
        if (wr > wg) return 'rock';
        return 'grass';
      }
    }

    if (m3.shape === 'plane' || m3.shape === 'box') {
      const hw = Math.max(0.5, Math.abs(t.sx || 1) * (m3.shape === 'plane' ? 0.5 : 0.5));
      const hd = Math.max(0.5, Math.abs(t.sz || 1) * (m3.shape === 'plane' ? 0.5 : 0.5));
      if (Math.abs(worldX - t.x) <= hw && Math.abs(worldZ - t.z) <= hd) {
        if (
          isBrightSnowHex(m3.color) ||
          /nieve|snow|ice|hielo/i.test(name) ||
          tags.some((tg) => /snow|nieve/i.test(tg))
        ) {
          return 'snow';
        }
        if (/arena|sand|tierra|dirt|lodo|mud/i.test(name) || tags.some((tg) => /sand|dirt|arena|tierra/i.test(tg))) {
          return 'sand_dirt';
        }
      }
    }
  }
  return 'other';
}

export interface FootprintStepInput {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yawDeg: number;
  isGrounded: boolean;
  surfaceKind: GroundSurfaceKind3D;
  groundY: number;
  normal: [number, number, number];
}

export interface FootprintStepResult {
  spawned: boolean;
  spawnX: number;
  spawnY: number;
  spawnZ: number;
  side: -1 | 1;
}

export function stepFootprintTrail(
  state: FootprintTrailState,
  input: FootprintStepInput,
  cfg: FootprintTrailConfig,
  dt: number
): FootprintStepResult {
  const safeDt = Math.max(0, Math.min(0.1, dt));
  for (let i = 0; i < state.decals.length; i++) {
    const d = state.decals[i];
    if (!d.active) continue;
    d.age += safeDt;
    if (d.age >= d.maxAge) {
      d.active = false;
      d.opacity = 0;
      continue;
    }
    const life = Math.max(0, 1 - d.age / Math.max(0.1, d.maxAge));
    d.opacity = Math.min(0.88, life * life * 0.9);
  }

  const noSpawn: FootprintStepResult = {
    spawned: false,
    spawnX: input.x,
    spawnY: input.groundY,
    spawnZ: input.z,
    side: state.nextSide,
  };

  if (!cfg.enabled) return noSpawn;

  if (!state.initialized) {
    state.initialized = true;
    state.lastX = input.x;
    state.lastZ = input.z;
    return noSpawn;
  }

  const dx = input.x - state.lastX;
  const dz = input.z - state.lastZ;
  const moved = Math.hypot(dx, dz);
  state.lastX = input.x;
  state.lastZ = input.z;

  const filter = cfg.surfaceFilter ?? 'all';
  const surfaceAllowed =
    filter === 'all' ||
    (filter === 'snow' && input.surfaceKind === 'snow') ||
    (filter === 'sand_dirt' && input.surfaceKind === 'sand_dirt');

  if (!input.isGrounded || !surfaceAllowed || moved < 0.002) {
    return noSpawn;
  }

  state.distAcc += moved;
  const stride = Math.max(0.22, cfg.strideDistance ?? 0.9);
  if (state.distAcc < stride) {
    return noSpawn;
  }
  state.distAcc -= stride;

  let slot = state.decals.find((d) => !d.active);
  if (!slot) {
    slot = state.decals.reduce(
      (oldest, cur) => (cur.age > oldest.age ? cur : oldest),
      state.decals[0]
    );
  }
  if (!slot) return noSpawn;

  const moveLen = Math.hypot(input.vx, input.vz);
  const headingRad =
    moveLen > 0.05
      ? Math.atan2(input.vx, input.vz)
      : (dx * dx + dz * dz > 1e-6 ? Math.atan2(dx, dz) : (input.yawDeg * Math.PI) / 180);

  const side = state.nextSide;
  state.nextSide = side === -1 ? 1 : -1;

  const size = Math.max(0.14, cfg.size ?? 0.42);
  const lateralOffset = side * size * 0.42;
  const perpX = Math.cos(headingRad);
  const perpZ = -Math.sin(headingRad);

  const px = input.x + perpX * lateralOffset;
  const pz = input.z + perpZ * lateralOffset;
  const py = input.groundY + 0.025;

  slot.active = true;
  slot.x = px;
  slot.y = py;
  slot.z = pz;
  slot.yawRad = headingRad;
  slot.normalX = input.normal[0];
  slot.normalY = input.normal[1];
  slot.normalZ = input.normal[2];
  slot.side = side;
  slot.age = 0;
  slot.maxAge = Math.max(0.5, cfg.lifetimeSec ?? 6);
  slot.size = size;
  slot.opacity = 0.85;
  slot.color = cfg.color || '#334155';

  return {
    spawned: true,
    spawnX: px,
    spawnY: py,
    spawnZ: pz,
    side,
  };
}
