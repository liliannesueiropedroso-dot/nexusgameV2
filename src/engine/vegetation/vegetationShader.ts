import * as THREE from 'three';
import type { ResolvedWindFoliageConfig } from './species';

export const TRAMPLE_SLOT_COUNT = 16;

export interface TramplePoint {
  x: number;
  z: number;
  squash: number;
  radius: number;
}

/**
 * Rastreador puro de huellas de pisoteo sobre hierba/juncos/flores con recuperación exponencial.
 */
export class VegetationTrampleTracker {
  public readonly points: TramplePoint[] = [];

  public reset(): void {
    this.points.length = 0;
  }

  public recordActorPosition(x: number, z: number, radius = 1.15, squash = 1.0): void {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    const safeRadius = Math.max(0.35, radius);
    const safeSquash = Math.max(0, Math.min(1, squash));
    // Reutilizar el slot cercano existente para soportar múltiples actores simultáneos sin pisarse
    let closestIdx = -1;
    let closestDist = 0.42;
    for (let i = this.points.length - 1; i >= 0; i--) {
      const pt = this.points[i];
      const dist = Math.hypot(x - pt.x, z - pt.z);
      if (dist < closestDist) {
        closestDist = dist;
        closestIdx = i;
      }
    }
    if (closestIdx >= 0) {
      const slot = this.points[closestIdx];
      slot.x = x;
      slot.z = z;
      slot.squash = Math.max(slot.squash, safeSquash);
      slot.radius = Math.max(slot.radius, safeRadius);
      return;
    }
    this.points.push({
      x,
      z,
      squash: safeSquash,
      radius: safeRadius,
    });
    if (this.points.length > TRAMPLE_SLOT_COUNT) {
      this.points.shift();
    }
  }

  public recordActorPositions(
    actors: ReadonlyArray<{ x: number; z: number; radius?: number }>,
    defaultRadius = 1.15,
    squash = 0.85
  ): void {
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      this.recordActorPosition(a.x, a.z, a.radius ?? defaultRadius, squash);
    }
  }

  public step(dt: number, recoverySec: number): void {
    if (dt <= 0 || this.points.length === 0) return;
    const safeRec = Math.max(0.25, recoverySec);
    const decay = Math.exp(-dt / safeRec);
    for (let i = this.points.length - 1; i >= 0; i--) {
      this.points[i].squash *= decay;
      if (this.points[i].squash < 0.02) {
        this.points.splice(i, 1);
      }
    }
  }

  public writeToVector4Array(target: THREE.Vector4[]): void {
    for (let i = 0; i < TRAMPLE_SLOT_COUNT; i++) {
      const pt = this.points[i];
      if (!target[i]) {
        target[i] = new THREE.Vector4();
      }
      if (pt) {
        target[i].set(pt.x, pt.z, pt.squash, pt.radius);
      } else {
        target[i].set(9999, 9999, 0, 0.1);
      }
    }
  }
}

export const VEGETATION_WIND_UNIFORMS_GLSL = `
attribute float aVariant;
attribute float aLeafMask;
uniform float uTime;
uniform float uWindStrength;
uniform float uWindSpeed;
uniform vec2 uWindDir;
uniform float uGustStrength;
uniform float uGustFreq;
uniform float uStiffness;
uniform float uGustResponse;
uniform float uShakeVsBend;
uniform float uRefHeight;
uniform float uBaseY;
uniform float uTrunkAnchorFrac;
uniform vec3 uPlayerPos;
uniform float uInteractionRadius;
uniform vec4 uTramplePoints[16];
`;

export const VEGETATION_WIND_VERTEX_GLSL = `
#include <begin_vertex>
float vVar = aVariant;
float refH = max(0.25, uRefHeight);
float localHeightY = max(0.0, position.y - uBaseY);
float hNorm = clamp(localHeightY / refH, 0.0, 1.0);
float isTree = step(0.05, uTrunkAnchorFrac);
float rawHMask = isTree > 0.5
  ? smoothstep(uTrunkAnchorFrac, 1.0, hNorm)
  : pow(hNorm, 1.15);
float hMask = rawHMask * (isTree > 0.5 ? rawHMask : 1.0);
float flexMask = isTree > 0.5 ? max(hMask, aLeafMask * smoothstep(uTrunkAnchorFrac * 0.72, 0.96, hNorm)) : max(hMask, aLeafMask);
vec4 instOrigin = vec4(0.0, 0.0, 0.0, 1.0);
mat4 totalModelMat = modelMatrix;
#ifdef USE_INSTANCING
  instOrigin = instanceMatrix * instOrigin;
  totalModelMat = modelMatrix * instanceMatrix;
#endif
vec4 worldOrigin = modelMatrix * instOrigin;
float gustPhase = dot(worldOrigin.xz, uWindDir) * 0.22 - uTime * uGustFreq;
float gustWave = sin(gustPhase) * 0.5 + 0.5;
float gustBurst = pow(gustWave, 1.65) * uGustStrength * uGustResponse;
float amp = (uWindStrength + gustBurst) / max(0.25, uStiffness);
float instPhase = vVar * 6.28318;
float instBias = 0.78 + vVar * 0.44;
float swayWave = sin(uTime * uWindSpeed + dot(worldOrigin.xz, vec2(0.85, 0.65)) + instPhase);
float bendAmt = swayWave * amp * instBias * flexMask * (1.0 - uShakeVsBend * 0.45);
float leafFlutterMask = isTree > 0.5 ? aLeafMask : max(aLeafMask, hMask * 0.75);
float flutter = sin(uTime * (uWindSpeed * 3.7 + 1.2) + position.x * 8.5 + position.y * 7.2 + instPhase * 2.0) * amp * 0.24 * uShakeVsBend * leafFlutterMask;
transformed.x += uWindDir.x * bendAmt + flutter;
transformed.z += uWindDir.y * bendAmt + flutter * 0.7;
transformed.y -= abs(bendAmt) * 0.14 * hMask;
if (isTree < 0.5) {
  float partStrength = 0.0;
  vec2 partWorldDir = vec2(0.0, 0.0);
  float interactR = max(0.35, uInteractionRadius);
  vec2 away = worldOrigin.xz - uPlayerPos.xz;
  float distP = length(away);
  float playerYDiff = abs(worldOrigin.y - uPlayerPos.y);
  if (distP < interactR && distP > 0.001 && playerYDiff < 2.8) {
    partStrength = smoothstep(interactR, 0.08, distP);
    partWorldDir = away / distP;
  }
  for (int ti = 0; ti < 16; ti++) {
    vec4 tp = uTramplePoints[ti];
    if (tp.z > 0.02) {
      vec2 tAway = worldOrigin.xz - tp.xy;
      float tDist = length(tAway);
      float tRad = max(0.35, tp.w);
      if (tDist < tRad && tDist > 0.001) {
        float tWeight = smoothstep(tRad, 0.08, tDist) * tp.z * 0.85;
        if (tWeight > partStrength) {
          partStrength = tWeight;
          partWorldDir = tAway / tDist;
        }
      }
    }
  }
  if (partStrength > 0.005) {
    vec3 localDir3 = (vec4(partWorldDir.x, 0.0, partWorldDir.y, 0.0) * totalModelMat).xyz;
    vec2 localDirXZ = vec2(localDir3.x, localDir3.z);
    float ldLen = length(localDirXZ);
    if (ldLen > 0.0005) {
      localDirXZ /= ldLen;
    } else {
      localDirXZ = vec2(1.0, 0.0);
    }
    float bendAngle = partStrength * 0.54 * hMask;
    float stemH = max(0.05, localHeightY);
    float leanXZ = sin(bendAngle) * stemH * 0.72;
    float arcDrop = stemH * (1.0 - cos(bendAngle)) * 0.45;
    transformed.x += localDirXZ.x * leanXZ;
    transformed.z += localDirXZ.y * leanXZ;
    transformed.y -= arcDrop;
  }
}
`;

export function computeVegetationVertexSwayWeight(
  localY: number,
  refHeight: number,
  trunkAnchorFrac: number,
  leafMask = 0
): number {
  const safeH = Math.max(0.25, refHeight);
  const hNorm = Math.max(0, Math.min(1, localY / safeH));
  const smoothstep = (edge0: number, edge1: number, x: number): number => {
    const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)));
    return t * t * (3 - 2 * t);
  };
  if (trunkAnchorFrac > 0.05) {
    const s = smoothstep(trunkAnchorFrac, 1, hNorm);
    const hMask = s * s;
    const leafWeighted = leafMask * smoothstep(trunkAnchorFrac * 0.72, 0.96, hNorm);
    return Math.max(hMask, leafWeighted);
  }
  const hMask = Math.pow(hNorm, 1.15);
  return Math.max(hMask, leafMask);
}

export interface VegetationWindUniforms {
  uTime: { value: number };
  uWindStrength: { value: number };
  uWindSpeed: { value: number };
  uWindDir: { value: THREE.Vector2 };
  uGustStrength: { value: number };
  uGustFreq: { value: number };
  uStiffness: { value: number };
  uGustResponse: { value: number };
  uShakeVsBend: { value: number };
  uRefHeight: { value: number };
  uBaseY: { value: number };
  uTrunkAnchorFrac: { value: number };
  uPlayerPos: { value: THREE.Vector3 };
  uInteractionRadius: { value: number };
  uTramplePoints: { value: THREE.Vector4[] };
}

export function createVegetationWindUniforms(
  cfg: ResolvedWindFoliageConfig,
  overrides?: {
    stiffness?: number;
    shakeVsBend?: number;
    refHeight?: number;
    baseY?: number;
    trunkAnchorFrac?: number;
  }
): VegetationWindUniforms {
  const rad = ((cfg.windDirDeg ?? 35) * Math.PI) / 180;
  const trampleVecs: THREE.Vector4[] = [];
  for (let i = 0; i < TRAMPLE_SLOT_COUNT; i++) {
    trampleVecs.push(new THREE.Vector4(9999, 9999, 0, 0.1));
  }
  const defaultRefH = cfg.kind === 'tree' ? Math.max(1, cfg.trunk.height) : 1.0;
  const defaultAnchor = cfg.kind === 'tree' ? 0.45 : 0.0;
  return {
    uTime: { value: 0 },
    uWindStrength: { value: cfg.windStrength },
    uWindSpeed: { value: cfg.windSpeed },
    uWindDir: { value: new THREE.Vector2(Math.cos(rad), Math.sin(rad)).normalize() },
    uGustStrength: { value: cfg.gustStrength },
    uGustFreq: { value: cfg.gustFreq },
    uStiffness: { value: Math.max(0.25, overrides?.stiffness ?? cfg.stiffness) },
    uGustResponse: { value: cfg.gustResponse },
    uShakeVsBend: { value: overrides?.shakeVsBend ?? cfg.shakeVsBend },
    uRefHeight: { value: overrides?.refHeight ?? defaultRefH },
    uBaseY: { value: overrides?.baseY ?? 0.0 },
    uTrunkAnchorFrac: { value: overrides?.trunkAnchorFrac ?? defaultAnchor },
    uPlayerPos: { value: new THREE.Vector3(9999, -999, 9999) },
    uInteractionRadius: { value: cfg.interactionRadius },
    uTramplePoints: { value: trampleVecs },
  };
}

export function applyVegetationWindShader(
  material: THREE.Material,
  uniforms: VegetationWindUniforms,
  cacheSuffix = 'v4'
): void {
  material.customProgramCacheKey = () => `nx_veg_v4_${cacheSuffix}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWindStrength = uniforms.uWindStrength;
    shader.uniforms.uWindSpeed = uniforms.uWindSpeed;
    shader.uniforms.uWindDir = uniforms.uWindDir;
    shader.uniforms.uGustStrength = uniforms.uGustStrength;
    shader.uniforms.uGustFreq = uniforms.uGustFreq;
    shader.uniforms.uStiffness = uniforms.uStiffness;
    shader.uniforms.uGustResponse = uniforms.uGustResponse;
    shader.uniforms.uShakeVsBend = uniforms.uShakeVsBend;
    shader.uniforms.uRefHeight = uniforms.uRefHeight;
    shader.uniforms.uBaseY = uniforms.uBaseY;
    shader.uniforms.uTrunkAnchorFrac = uniforms.uTrunkAnchorFrac;
    shader.uniforms.uPlayerPos = uniforms.uPlayerPos;
    shader.uniforms.uInteractionRadius = uniforms.uInteractionRadius;
    shader.uniforms.uTramplePoints = uniforms.uTramplePoints;

    shader.vertexShader =
      VEGETATION_WIND_UNIFORMS_GLSL +
      shader.vertexShader.replace('#include <begin_vertex>', VEGETATION_WIND_VERTEX_GLSL);
  };
}
