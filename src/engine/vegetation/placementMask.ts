import type {
  GameObjectData,
  SceneData,
  TerrainData,
  WindFoliageConfig,
  WindFoliageInstance,
} from '../core/types';
import { mulberry32, resolveWindFoliageConfig } from './species';
import { resampleSpline3D } from '../three3d/splineTerrain';

export interface SplatSample {
  grass: number;
  dirt: number;
  rock: number;
  sand: number;
  hasTerrain: boolean;
}

export interface WaterContextSample {
  inWaterBounds: boolean;
  waterY: number | null;
  distToWaterArea: number;
}

export interface PlacementCheckResult {
  allowed: boolean;
  reason?: 'road' | 'water' | 'slope' | 'dry_shore';
  groundY: number;
  slopeDeg: number;
  splat: SplatSample;
}

function sampleTerrainHeightLocal(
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

export function vegetationGroundHeightAt(
  scene: SceneData,
  worldX: number,
  worldZ: number
): number {
  let bestY: number | null = null;
  for (const obj of scene.objects) {
    if (!obj.visible || obj.type !== 'mesh_3d') continue;
    if (obj.mesh3d?.shape === 'terrain') {
      const th = sampleTerrainHeightLocal(obj, worldX, worldZ);
      if (th !== null && (bestY === null || th > bestY)) {
        bestY = th;
      }
      continue;
    }
    if (obj.mesh3d?.shape === 'water' || obj.mesh3d?.shape === 'grass_field') continue;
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

function sampleTerrainSplatRaw(td: TerrainData, obj: GameObjectData, worldX: number, worldZ: number): SplatSample | null {
  const t = obj.transform3d ?? { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };
  const sx = Math.max(0.05, Math.abs(t.sx || 1));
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

  const readCh = (idx: number, ch: number) => td.splatWeights[idx * 4 + ch] ?? (ch === 0 ? 1 : 0);
  const sampleCh = (ch: number) => {
    const a = readCh(z0 * stride + x0, ch);
    const b = readCh(z0 * stride + x0 + 1, ch);
    const c = readCh((z0 + 1) * stride + x0, ch);
    const d = readCh((z0 + 1) * stride + x0 + 1, ch);
    return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz;
  };

  const grass = sampleCh(0);
  const dirt = sampleCh(1);
  const rock = sampleCh(2);
  const sand = sampleCh(3);
  const total = Math.max(0.0001, grass + dirt + rock + sand);
  return {
    grass: grass / total,
    dirt: dirt / total,
    rock: rock / total,
    sand: sand / total,
    hasTerrain: true,
  };
}

export function sampleTerrainSplatWeightsAt(
  scene: SceneData,
  worldX: number,
  worldZ: number
): SplatSample {
  for (const obj of scene.objects) {
    if (!obj.visible || obj.type !== 'mesh_3d') continue;
    if (obj.mesh3d?.shape === 'terrain' && obj.mesh3d.terrainData) {
      const s = sampleTerrainSplatRaw(obj.mesh3d.terrainData, obj, worldX, worldZ);
      if (s) return s;
    }
  }
  return { grass: 1, dirt: 0, rock: 0, sand: 0, hasTerrain: false };
}

export function computeTerrainSlopeDegAt(
  scene: SceneData,
  worldX: number,
  worldZ: number,
  step = 0.45
): number {
  const hL = vegetationGroundHeightAt(scene, worldX - step, worldZ);
  const hR = vegetationGroundHeightAt(scene, worldX + step, worldZ);
  const hD = vegetationGroundHeightAt(scene, worldX, worldZ - step);
  const hU = vegetationGroundHeightAt(scene, worldX, worldZ + step);
  const dx = (hR - hL) / (2 * step);
  const dz = (hU - hD) / (2 * step);
  const grad = Math.hypot(dx, dz);
  return (Math.atan(grad) * 180) / Math.PI;
}

export function sampleWaterContextAt(
  scene: SceneData,
  worldX: number,
  worldZ: number
): WaterContextSample {
  let closestDist = Infinity;
  let nearestWaterY: number | null = null;
  let insideAny = false;

  for (const obj of scene.objects) {
    if (!obj.visible || obj.type !== 'mesh_3d' || obj.mesh3d?.shape !== 'water') continue;
    const t = obj.transform3d ?? { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 };
    const wc = obj.mesh3d.waterConfig;
    const hw = Math.max(1, (wc?.width ?? Math.abs(t.sx) * 20) * 0.5);
    const hd = Math.max(1, (wc?.depth ?? Math.abs(t.sz) * 20) * 0.5);
    const dx = Math.max(0, Math.abs(worldX - t.x) - hw);
    const dz = Math.max(0, Math.abs(worldZ - t.z) - hd);
    const dist = Math.hypot(dx, dz);
    if (dist === 0) {
      insideAny = true;
      if (nearestWaterY === null || t.y > nearestWaterY) {
        nearestWaterY = t.y;
      }
      closestDist = 0;
    } else if (dist < closestDist) {
      closestDist = dist;
      if (!insideAny) nearestWaterY = t.y;
    }
  }

  return {
    inWaterBounds: insideAny,
    waterY: nearestWaterY,
    distToWaterArea: closestDist,
  };
}

function isInsideRoadSpline(scene: SceneData, worldX: number, worldZ: number): boolean {
  for (const sp of scene.splines3d ?? []) {
    if (sp.kind !== 'road' || sp.points.length < 2) continue;
    const halfW = Math.max(0.8, (sp.width || 4.4) * 0.52);
    const samples = resampleSpline3D(sp.points, sp.closed, 1.1);
    for (let i = 0; i < samples.length; i++) {
      if (Math.hypot(worldX - samples[i].x, worldZ - samples[i].z) <= halfW) {
        return true;
      }
    }
  }
  return false;
}

export function canPlaceVegetation(
  cfgInput: Partial<WindFoliageConfig> | null | undefined,
  scene: SceneData,
  worldX: number,
  worldZ: number
): PlacementCheckResult {
  const cfg = resolveWindFoliageConfig(cfgInput);
  const groundY = vegetationGroundHeightAt(scene, worldX, worldZ);
  const slopeDeg = computeTerrainSlopeDegAt(scene, worldX, worldZ);
  const splat = sampleTerrainSplatWeightsAt(scene, worldX, worldZ);

  if (slopeDeg > cfg.maxSlopeDeg) {
    return { allowed: false, reason: 'slope', groundY, slopeDeg, splat };
  }

  if (cfg.avoidRoads) {
    const maxDirt = cfg.placement.maxDirtWeight ?? 0.45;
    const maxRock = cfg.placement.maxRockWeight ?? 0.6;
    if (splat.hasTerrain) {
      if (splat.dirt > maxDirt || splat.rock > maxRock) {
        return { allowed: false, reason: 'road', groundY, slopeDeg, splat };
      }
      if (!cfg.placement.allowSand && splat.sand > 0.52) {
        return { allowed: false, reason: 'road', groundY, slopeDeg, splat };
      }
    }
    if (isInsideRoadSpline(scene, worldX, worldZ)) {
      return { allowed: false, reason: 'road', groundY, slopeDeg, splat };
    }
  }

  const water = sampleWaterContextAt(scene, worldX, worldZ);
  if (cfg.kind === 'reed') {
    if (water.waterY !== null) {
      // Junco de orilla: crece en la franja húmeda / somera hasta 1.4m sobre el agua o 3.5m del borde
      const tooDeep = groundY < water.waterY - 0.55;
      const tooFarUp = groundY > water.waterY + 1.4 && water.distToWaterArea > 3.5;
      if (tooDeep || tooFarUp) {
        return { allowed: false, reason: tooDeep ? 'water' : 'dry_shore', groundY, slopeDeg, splat };
      }
    }
  } else if (cfg.avoidWater && water.inWaterBounds && water.waterY !== null) {
    if (groundY < water.waterY + 0.2) {
      return { allowed: false, reason: 'water', groundY, slopeDeg, splat };
    }
  }

  return { allowed: true, groundY, slopeDeg, splat };
}

export function scatterVegetationInstances(
  scene: SceneData,
  existing: WindFoliageInstance[],
  centerX: number,
  centerZ: number,
  radius: number,
  count: number,
  cfgInput?: Partial<WindFoliageConfig> | null,
  strokeSeed?: number,
  scaleOverride?: { minScale?: number; maxScale?: number }
): WindFoliageInstance[] {
  const cfg = resolveWindFoliageConfig(cfgInput);
  const baseSeed =
    strokeSeed ??
    ((cfg.seed + Math.round(centerX * 73) + Math.round(centerZ * 151) + existing.length * 31) | 0);
  const rand = mulberry32(baseSeed);

  const minScale = scaleOverride?.minScale ?? cfg.placement.minScale;
  const maxScale = scaleOverride?.maxScale ?? cfg.placement.maxScale;
  const safeRadius = Math.max(0.4, radius);
  const targetAttempts = Math.max(count, count * 3);
  const added: WindFoliageInstance[] = [];

  for (let i = 0; i < targetAttempts && added.length < count; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * safeRadius;
    const wx = centerX + Math.cos(a) * r;
    const wz = centerZ + Math.sin(a) * r;

    const check = canPlaceVegetation(cfg, scene, wx, wz);
    if (!check.allowed) continue;

    // Espaciado mínimo entre árboles para evitar troncos y copas superpuestas
    if (cfg.kind === 'tree') {
      const minSpacing = Math.max(2.6, cfg.trunkColliderRadius * 7.5);
      const tooClose =
        existing.some((it) => Math.hypot(it.x - wx, it.z - wz) < minSpacing) ||
        added.some((it) => Math.hypot(it.x - wx, it.z - wz) < minSpacing);
      if (tooClose) continue;
    }

    const instSeed = Math.floor(rand() * 1_000_000) + 1;
    const scale = minScale + rand() * (maxScale - minScale);
    const rotY = rand() * Math.PI * 2;
    const variant = Number(rand().toFixed(3));

    added.push({
      x: Number(wx.toFixed(3)),
      y: Number(check.groundY.toFixed(3)),
      z: Number(wz.toFixed(3)),
      scale: Number(scale.toFixed(3)),
      rotY: Number(rotY.toFixed(3)),
      variant,
      seed: instSeed,
      speciesId: cfg.speciesId,
    });
  }

  const maxTotal = cfg.kind === 'tree' ? 600 : 4500;
  return [...existing, ...added].slice(0, maxTotal);
}

export function eraseVegetationInstances(
  existing: WindFoliageInstance[],
  centerX: number,
  centerZ: number,
  radius: number,
  speciesIdFilter?: string | null
): WindFoliageInstance[] {
  const safeRad = Math.max(0.4, radius);
  return existing.filter((inst) => {
    if (speciesIdFilter && inst.speciesId && inst.speciesId !== speciesIdFilter) {
      return true;
    }
    const d = Math.hypot(inst.x - centerX, inst.z - centerZ);
    return d > safeRad;
  });
}
