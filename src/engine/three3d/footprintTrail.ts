import * as THREE from 'three';
import type { FootprintMode3D, FootprintTrailConfig, GameObjectData } from '../core/types';
import { sampleTerrainHeightAt } from './terrainSystem';

export type FootprintSlotKey = 'L' | 'R' | 'FL' | 'FR' | 'RL' | 'RR';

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
  slotKey: FootprintSlotKey;
  lengthScale: number;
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
  gaitIndex: number;
}

export type GroundSurfaceKind3D = 'snow' | 'sand_dirt' | 'rock' | 'grass' | 'other';

const cachedFootprintTextures: Record<string, THREE.CanvasTexture | undefined> = {};

/**
 * Genera y cachea una textura procedural de suela/bota (izquierda, derecha o simétrica).
 */
export function getProceduralFootprintTexture(side: 'L' | 'R' | 'center' = 'center'): THREE.CanvasTexture | null {
  const key = `boot_${side}`;
  if (cachedFootprintTextures[key]) return cachedFootprintTextures[key]!;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, 128, 128);

  if (side === 'R') {
    ctx.translate(128, 0);
    ctx.scale(-1, 1);
  }

  // Suela superior anatómica con ligera curvatura de arco si es pie I/D
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.beginPath();
  if (side === 'center') {
    ctx.ellipse(64, 42, 22, 30, 0, 0, Math.PI * 2);
  } else {
    ctx.ellipse(61, 42, 21, 30, -0.08, 0, Math.PI * 2);
  }
  ctx.fill();

  // Tacón
  ctx.beginPath();
  ctx.ellipse(side === 'center' ? 64 : 66, 92, 16, 17, 0, 0, Math.PI * 2);
  ctx.fill();

  // Surcos de agarre de la bota
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  for (let y = 26; y <= 58; y += 10) {
    ctx.fillRect(38, y, 48, 3);
  }
  ctx.fillRect(46, 90, 38, 3);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedFootprintTextures[key] = tex;
  return tex;
}

/**
 * Genera textura procedural de pata de animal / cuadrúpedo (almohadilla + 4 dedos).
 */
export function getProceduralPawFootprintTexture(): THREE.CanvasTexture | null {
  if (cachedFootprintTextures.paw) return cachedFootprintTextures.paw;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, 128, 128);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  // Almohadilla plantar central
  ctx.beginPath();
  ctx.ellipse(64, 78, 22, 18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(52, 84, 11, 0, Math.PI * 2);
  ctx.arc(76, 84, 11, 0, Math.PI * 2);
  ctx.fill();

  // 4 dedos delanteros
  const toes: Array<[number, number, number]> = [
    [34, 48, -0.28],
    [53, 30, -0.08],
    [75, 30, 0.08],
    [94, 48, 0.28],
  ];
  for (const [tx, ty, rot] of toes) {
    ctx.beginPath();
    ctx.ellipse(tx, ty, 9, 13, rot, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedFootprintTextures.paw = tex;
  return tex;
}

/**
 * Genera textura procedural de banda de rodadura / neumático para vehículos.
 */
export function getProceduralTireTrackTexture(): THREE.CanvasTexture | null {
  if (cachedFootprintTextures.tire) return cachedFootprintTextures.tire;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, 128, 128);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  // Bloques laterales tipo chevron
  for (let y = 10; y < 118; y += 22) {
    ctx.beginPath();
    ctx.moveTo(26, y + 6);
    ctx.lineTo(58, y);
    ctx.lineTo(58, y + 12);
    ctx.lineTo(26, y + 18);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(102, y + 6);
    ctx.lineTo(70, y);
    ctx.lineTo(70, y + 12);
    ctx.lineTo(102, y + 18);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedFootprintTextures.tire = tex;
  return tex;
}

/**
 * Textura de bocanada suave de polvo / nieve levantada al pisar.
 */
export function getProceduralStepDustTexture(): THREE.CanvasTexture | null {
  if (cachedFootprintTextures.dust) return cachedFootprintTextures.dust;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.55)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedFootprintTextures.dust = tex;
  return tex;
}

export function resolveFootprintTextureAssetId(
  cfg: FootprintTrailConfig,
  slotKey: FootprintSlotKey
): string | null {
  if (slotKey === 'L') return cfg.leftTextureAssetId || cfg.textureAssetId || null;
  if (slotKey === 'R') return cfg.rightTextureAssetId || cfg.textureAssetId || null;
  if (slotKey === 'FL') return cfg.leftTextureAssetId || cfg.textureAssetId || null;
  if (slotKey === 'FR') return cfg.rightTextureAssetId || cfg.textureAssetId || null;
  if (slotKey === 'RL') return cfg.rearLeftTextureAssetId || cfg.leftTextureAssetId || cfg.textureAssetId || null;
  if (slotKey === 'RR') return cfg.rearRightTextureAssetId || cfg.rightTextureAssetId || cfg.textureAssetId || null;
  return cfg.textureAssetId || null;
}

export function createFootprintTrailState(maxDecals = 48): FootprintTrailState {
  const safeMax = Math.max(4, Math.min(240, Math.round(maxDecals)));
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
      slotKey: 'L',
      lengthScale: 1.35,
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
    gaitIndex: 0,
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
    softBody?: GameObjectData['softBody'];
    source?: GameObjectData;
  }>,
  worldX: number,
  worldZ: number
): GroundSurfaceKind3D {
  for (const o of objs) {
    if (!o.visible || o.type !== 'mesh_3d') continue;
    if (o.softBody?.enabled || o.source?.softBody?.enabled) continue;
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
      const hw = Math.max(0.5, Math.abs(t.sx || 1) * 0.5);
      const hd = Math.max(0.5, Math.abs(t.sz || 1) * 0.5);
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

export interface SampledFootprintGround3D {
  groundY: number;
  surfaceKind: GroundSurfaceKind3D;
  surfaceObjectId: string | null;
  normal: [number, number, number];
}

function detectMeshSurfaceKind(
  m3: NonNullable<GameObjectData['mesh3d']>,
  name: string,
  tags: string[],
  worldX: number,
  worldZ: number,
  t: { x: number; y: number; z: number; sx: number; sz: number }
): GroundSurfaceKind3D {
  if (m3.shape === 'terrain' && m3.terrainData) {
    if (/nieve|snow|glaciar|hielo/i.test(name) || tags.some((tg) => /snow|nieve/i.test(tg))) {
      return 'snow';
    }
    const td = m3.terrainData;
    const sx = Math.max(0.05, Math.abs(t.sx || 1));
    const sz = Math.max(0.05, Math.abs(t.sz || 1));
    const lx = (worldX - t.x) / sx;
    const lz = (worldZ - t.z) / sz;
    const u = Math.max(0, Math.min(1, (lx + td.width * 0.5) / Math.max(0.01, td.width)));
    const v = Math.max(0, Math.min(1, (lz + td.depth * 0.5) / Math.max(0.01, td.depth)));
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
  return 'other';
}

/**
 * Muestrea qué objeto sólido del escenario sostiene exactamente los pies del actor,
 * excluyendo cuerpos blandos (`softBody.enabled`), agua, hierba y techos por encima del actor.
 */
export function sampleFootprintGround3D(
  objs: Array<{
    id?: string;
    visible: boolean;
    type: string;
    name?: string;
    tags?: string[];
    transform3d?: { x: number; y: number; z: number; sx: number; sy?: number; sz: number };
    t3?: { x: number; y: number; z: number; sx: number; sy?: number; sz: number };
    mesh3d?: GameObjectData['mesh3d'];
    softBody?: GameObjectData['softBody'];
    physics3d?: GameObjectData['physics3d'];
    navRole?: GameObjectData['navRole'];
    source?: GameObjectData;
  }>,
  worldX: number,
  worldZ: number,
  actorY: number,
  excludeId?: string | null
): SampledFootprintGround3D {
  let bestY = -Infinity;
  let bestId: string | null = null;
  let bestKind: GroundSurfaceKind3D = 'other';
  let bestNormal: [number, number, number] = [0, 1, 0];
  const maxSupportY = actorY + 1.05;

  for (const o of objs) {
    if (!o.visible || o.type !== 'mesh_3d') continue;
    const oid = o.source?.id ?? o.id ?? null;
    if (excludeId && oid === excludeId) continue;
    if (o.softBody?.enabled || o.source?.softBody?.enabled) continue;
    const m3 = o.source?.mesh3d ?? o.mesh3d;
    if (!m3) continue;
    if (m3.shape === 'water' || m3.shape === 'grass_field') continue;
    const navRole = o.source?.navRole ?? o.navRole;
    if (navRole === 'ignore') continue;
    const phys = o.source?.physics3d ?? o.physics3d;
    if (phys?.bodyType === 'dynamic') continue;

    const t = o.t3 ?? o.transform3d;
    if (!t) continue;
    const name = o.source?.name ?? o.name ?? '';
    const tags = o.source?.tags ?? o.tags ?? [];

    if (m3.shape === 'terrain' && m3.terrainData) {
      const proxyObj = o.source ?? ({
        id: oid ?? 'terrain',
        name,
        type: 'mesh_3d',
        visible: true,
        locked: false,
        opacity: 1,
        parentId: null,
        transform: { x: 0, y: 0, z: 0, width: 1, height: 1, rotation: 0, scaleX: 1, scaleY: 1, anchorX: 0.5, anchorY: 0.5 },
        components: [],
        transform3d: { x: t.x, y: t.y, z: t.z, rx: 0, ry: 0, rz: 0, sx: t.sx, sy: t.sy ?? 1, sz: t.sz },
        mesh3d: m3,
      } as GameObjectData);
      const th = sampleTerrainHeightAt(proxyObj, worldX, worldZ);
      if (th !== null && th <= maxSupportY && th > bestY) {
        bestY = th;
        bestId = oid;
        bestKind = detectMeshSurfaceKind(m3, name, tags, worldX, worldZ, t);
        bestNormal = sampleGroundNormal3D((wx, wz) => sampleTerrainHeightAt(proxyObj, wx, wz) ?? th, worldX, worldZ);
      }
      continue;
    }

    const hx = Math.max(0.1, Math.abs(t.sx || 1) * 0.5);
    const hz = Math.max(0.1, Math.abs(t.sz || 1) * 0.5);
    if (Math.abs(worldX - t.x) <= hx && Math.abs(worldZ - t.z) <= hz) {
      const topY = t.y + Math.abs(t.sy ?? 1) * 0.5;
      if (topY <= maxSupportY && topY > bestY) {
        bestY = topY;
        bestId = oid;
        bestKind = detectMeshSurfaceKind(m3, name, tags, worldX, worldZ, t);
        bestNormal = [0, 1, 0];
      }
    }
  }

  return {
    groundY: Number.isFinite(bestY) ? bestY : 0,
    surfaceKind: bestKind,
    surfaceObjectId: bestId,
    normal: bestNormal,
  };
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
  surfaceObjectId?: string | null;
  onSoftBody?: boolean;
  groundY: number;
  normal: [number, number, number];
}

export interface FootprintStepResult {
  spawned: boolean;
  spawnX: number;
  spawnY: number;
  spawnZ: number;
  side: -1 | 1;
  slotKey: FootprintSlotKey;
  spawnedDecals: Array<{
    slotIndex: number;
    slotKey: FootprintSlotKey;
    x: number;
    y: number;
    z: number;
  }>;
}

const QUADRUPED_GAIT: ReadonlyArray<{ slotKey: FootprintSlotKey; sideSign: -1 | 1; fwdSign: -1 | 1 }> = [
  { slotKey: 'FL', sideSign: -1, fwdSign: 1 },
  { slotKey: 'RR', sideSign: 1, fwdSign: -1 },
  { slotKey: 'FR', sideSign: 1, fwdSign: 1 },
  { slotKey: 'RL', sideSign: -1, fwdSign: -1 },
];

function allocateDecalSlotIndex(decals: FootprintDecal[]): number {
  const emptyIdx = decals.findIndex((d) => !d.active);
  if (emptyIdx >= 0) return emptyIdx;
  let oldIdx = 0;
  for (let i = 1; i < decals.length; i++) {
    if (decals[i].age > decals[oldIdx].age) oldIdx = i;
  }
  return oldIdx;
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
    slotKey: state.nextSide === -1 ? 'L' : 'R',
    spawnedDecals: [],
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
  const allowedIds = Array.isArray(cfg.allowedSurfaceObjectIds)
    ? cfg.allowedSurfaceObjectIds.filter(Boolean)
    : [];
  const restrictByObjects = filter === 'selected_objects' || allowedIds.length > 0;
  let surfaceAllowed = false;
  if (input.onSoftBody) {
    surfaceAllowed = false;
  } else if (restrictByObjects) {
    surfaceAllowed = Boolean(input.surfaceObjectId && allowedIds.includes(input.surfaceObjectId));
  } else {
    surfaceAllowed =
      filter === 'all' ||
      (filter === 'snow' && input.surfaceKind === 'snow') ||
      (filter === 'sand_dirt' && input.surfaceKind === 'sand_dirt');
  }

  if (!input.isGrounded || !surfaceAllowed || moved < 0.002) {
    return noSpawn;
  }

  const mode: FootprintMode3D = cfg.mode ?? 'biped';
  const baseStride = Math.max(0.2, cfg.strideDistance ?? (mode === 'vehicle' ? 0.52 : 0.9));
  const stepDist = mode === 'quadruped' ? Math.max(0.16, baseStride * 0.55) : baseStride;

  state.distAcc += moved;
  if (state.distAcc < stepDist) {
    return noSpawn;
  }
  state.distAcc -= stepDist;

  const moveLen = Math.hypot(input.vx, input.vz);
  const actorYawRad = (input.yawDeg * Math.PI) / 180;
  const moveRad =
    moveLen > 0.05
      ? Math.atan2(input.vx, input.vz)
      : dx * dx + dz * dz > 1e-6
        ? Math.atan2(dx, dz)
        : actorYawRad;
  const baseHeadingRad = cfg.alignToMovement === false ? actorYawRad : moveRad;
  const decalYawRad = baseHeadingRad + ((cfg.yawOffsetDeg ?? 0) * Math.PI) / 180;

  const size = Math.max(0.14, cfg.size ?? 0.42);
  const stanceW = Math.max(0.05, cfg.stanceWidth ?? (mode === 'vehicle' ? 1.55 : mode === 'quadruped' ? 0.56 : size * 0.85));
  const wheelB = Math.max(0.2, cfg.wheelBase ?? (mode === 'vehicle' ? 2.3 : 1.25));
  const halfW = stanceW * 0.5;
  const halfB = wheelB * 0.5;

  // Vector derecha (perp) y adelante (fwd) en XZ según heading
  const fwdX = Math.sin(baseHeadingRad);
  const fwdZ = Math.cos(baseHeadingRad);
  const rightX = Math.cos(baseHeadingRad);
  const rightZ = -Math.sin(baseHeadingRad);

  const spawnedDecals: FootprintStepResult['spawnedDecals'] = [];
  const writeSlot = (
    slotKey: FootprintSlotKey,
    sideSign: -1 | 1,
    latDist: number,
    fwdDist: number,
    lenScale: number
  ) => {
    const idx = allocateDecalSlotIndex(state.decals);
    const slot = state.decals[idx];
    if (!slot) return;
    const px = input.x + rightX * latDist + fwdX * fwdDist;
    const pz = input.z + rightZ * latDist + fwdZ * fwdDist;
    const py = input.groundY + 0.025;
    slot.active = true;
    slot.x = px;
    slot.y = py;
    slot.z = pz;
    slot.yawRad = decalYawRad;
    slot.normalX = input.normal[0];
    slot.normalY = input.normal[1];
    slot.normalZ = input.normal[2];
    slot.side = sideSign;
    slot.slotKey = slotKey;
    slot.lengthScale = lenScale;
    slot.age = 0;
    slot.maxAge = Math.max(0.5, cfg.lifetimeSec ?? 6);
    slot.size = size;
    slot.opacity = 0.88;
    slot.color = cfg.color || '#334155';
    spawnedDecals.push({ slotIndex: idx, slotKey, x: px, y: py, z: pz });
  };

  let primarySide: -1 | 1 = state.nextSide;
  let primarySlotKey: FootprintSlotKey = 'L';

  if (mode === 'vehicle') {
    const narrowMoto = stanceW <= 0.16;
    if (narrowMoto) {
      writeSlot('FL', 1, 0, halfB, 1.48);
      writeSlot('RL', 1, 0, -halfB, 1.48);
    } else {
      writeSlot('FL', -1, -halfW, halfB, 1.48);
      writeSlot('FR', 1, halfW, halfB, 1.48);
      writeSlot('RL', -1, -halfW, -halfB, 1.48);
      writeSlot('RR', 1, halfW, -halfB, 1.48);
    }
    primarySlotKey = 'RL';
    primarySide = 1;
  } else if (mode === 'quadruped') {
    const gait = QUADRUPED_GAIT[state.gaitIndex % QUADRUPED_GAIT.length];
    state.gaitIndex = (state.gaitIndex + 1) % QUADRUPED_GAIT.length;
    writeSlot(gait.slotKey, gait.sideSign, gait.sideSign * halfW, gait.fwdSign * halfB, 1.18);
    primarySlotKey = gait.slotKey;
    primarySide = gait.sideSign;
  } else {
    const side = state.nextSide;
    state.nextSide = side === -1 ? 1 : -1;
    const sk: FootprintSlotKey = side === -1 ? 'L' : 'R';
    writeSlot(sk, side, side * halfW, 0, 1.35);
    primarySlotKey = sk;
    primarySide = side;
  }

  const first = spawnedDecals[0];
  return {
    spawned: spawnedDecals.length > 0,
    spawnX: first ? first.x : input.x,
    spawnY: first ? first.y : input.groundY,
    spawnZ: first ? first.z : input.z,
    side: primarySide,
    slotKey: primarySlotKey,
    spawnedDecals,
  };
}
