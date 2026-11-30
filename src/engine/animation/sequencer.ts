/**
 * Motor puro de Secuenciador / Timeline estilo Unreal Engine Sequencer para Escenas 3D y 2D.
 * Soporta curvas Bezier / Smooth / Lineal / Step multi-keyframe, Carruseles Orbitales de Cámara,
 * Rieles / Splines de Cámara y Objetos, Cortes de Cámara (Director), Sacudida orgánica y Disparos VFX.
 */

import type {
  KeyframePoint,
  SceneData,
  SceneSequence,
  SceneSequenceTrack,
  SequenceCarouselConfig,
  SequenceRailConfig,
  SequenceRigPoint,
  SplinePathData,
  TweenEasing,
  TweenKeyframeTrack,
} from '../core/types';
import { sampleSpline3D } from '../three3d/splineTerrain';

export interface Vec3Pose {
  x: number;
  y: number;
  z: number;
}

export interface SequencerCameraPose {
  posX: number;
  posY: number;
  posZ: number;
  lookAtX: number;
  lookAtY: number;
  lookAtZ: number;
  fov?: number;
  zoom2d?: number;
  activeCameraId?: string | null;
  blendDuration?: number;
}

export interface SequencerFrameOutput {
  objectOverrides: Map<string, Partial<Record<string, number>>>;
  cameraPose: SequencerCameraPose | null;
  activeCameraCutId: string | null;
  cameraBlendDuration?: number;
  shakeOffset: { x: number; y: number; z: number };
  triggeredVfxObjectIds: Array<{ objectId: string; count: number }>;
}

export interface SequencePlaybackState {
  sequenceId: string;
  elapsed: number;
  playing: boolean;
  lastEvalTime: number;
}

export function evaluateSimpleEasing(easing: TweenEasing, t: number): number {
  const x = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'linear':
      return x;
    case 'easeIn':
      return x * x * x;
    case 'easeOut':
      return 1 - Math.pow(1 - x, 3);
    case 'easeInOut':
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case 'bounce': {
      const n1 = 7.5625;
      const d1 = 2.75;
      if (x < 1 / d1) return n1 * x * x;
      if (x < 2 / d1) {
        const y = x - 1.5 / d1;
        return n1 * y * y + 0.75;
      }
      if (x < 2.5 / d1) {
        const y = x - 2.25 / d1;
        return n1 * y * y + 0.9375;
      }
      const y = x - 2.625 / d1;
      return n1 * y * y + 0.984375;
    }
    default:
      return x;
  }
}

export function sortKeyframes(keyframes: KeyframePoint[]): KeyframePoint[] {
  return [...keyframes].sort((a, b) => a.time - b.time);
}

/**
 * Evalúa una curva de keyframes multi-punto en `timeSec`:
 * - `step`: mantiene el valor anterior hasta el siguiente keyframe
 * - `linear`: interpolación lineal
 * - `smooth`: interpolación cúbica suave (hermite smoothstep / Catmull-Rom)
 * - `bezier`: Hermite cúbica usando outTangent / inTangent (o auto-tangentes suaves si faltan)
 */
export function evaluateKeyframeCurve(
  keyframes: KeyframePoint[] | undefined,
  timeSec: number,
  fallbackValue = 0
): number {
  if (!keyframes || keyframes.length === 0) return fallbackValue;
  const sorted = sortKeyframes(keyframes);
  if (sorted.length === 1) return sorted[0].value;
  if (timeSec <= sorted[0].time) return sorted[0].value;
  const last = sorted[sorted.length - 1];
  if (timeSec >= last.time) return last.value;

  for (let i = 0; i < sorted.length - 1; i++) {
    const k0 = sorted[i];
    const k1 = sorted[i + 1];
    if (timeSec >= k0.time && timeSec <= k1.time) {
      const dt = Math.max(0.0001, k1.time - k0.time);
      const u = Math.max(0, Math.min(1, (timeSec - k0.time) / dt));
      const mode = k0.interpolation ?? 'smooth';
      if (mode === 'step') return k0.value;
      if (mode === 'linear') return k0.value + (k1.value - k0.value) * u;
      if (mode === 'bezier') {
        const prev = sorted[Math.max(0, i - 1)];
        const next = sorted[Math.min(sorted.length - 1, i + 2)];
        const autoM0 =
          i === 0
            ? (k1.value - k0.value) / dt
            : (k1.value - prev.value) / Math.max(0.0001, k1.time - prev.time);
        const autoM1 =
          i + 1 === sorted.length - 1
            ? (k1.value - k0.value) / dt
            : (next.value - k0.value) / Math.max(0.0001, next.time - k0.time);
        const m0 = (k0.outTangent !== undefined ? k0.outTangent : autoM0) * dt;
        const m1 = (k1.inTangent !== undefined ? k1.inTangent : autoM1) * dt;
        const u2 = u * u;
        const u3 = u2 * u;
        const h00 = 2 * u3 - 3 * u2 + 1;
        const h10 = u3 - 2 * u2 + u;
        const h01 = -2 * u3 + 3 * u2;
        const h11 = u3 - u2;
        return h00 * k0.value + h10 * m0 + h01 * k1.value + h11 * m1;
      }
      // 'smooth': Catmull-Rom / Smoothstep blend
      const s = u * u * (3 - 2 * u);
      return k0.value + (k1.value - k0.value) * s;
    }
  }
  return last.value;
}

/**
 * Evalúa una pista TweenKeyframeTrack (compatible tanto con legacy from/to como con multi-keyframes).
 */
export function evaluateTweenTrackValue(
  track: TweenKeyframeTrack,
  activeTimeSec: number
): number {
  const kfs = track.keyframes;
  const delay = Math.max(0, track.delay || 0);
  const tAfterDelay = Math.max(0, activeTimeSec - delay);
  if (kfs && kfs.length >= 2) {
    const sorted = sortKeyframes(kfs);
    const clipDur = Math.max(
      0.05,
      track.duration || sorted[sorted.length - 1].time || 1
    );
    let sampleTime = tAfterDelay;
    if (track.pingPong) {
      const cycle = Math.floor(tAfterDelay / clipDur);
      const frac = tAfterDelay - cycle * clipDur;
      if (!track.loop && cycle >= 2) {
        sampleTime = 0;
      } else {
        sampleTime = cycle % 2 === 1 ? clipDur - frac : frac;
      }
    } else if (track.loop) {
      sampleTime = tAfterDelay % clipDur;
    } else {
      sampleTime = Math.min(clipDur, tAfterDelay);
    }
    return evaluateKeyframeCurve(sorted, sampleTime, track.from);
  }
  const dur = Math.max(0.05, track.duration || 0.5);
  let progress = tAfterDelay / dur;
  if (track.pingPong) {
    const cycle = Math.floor(progress);
    const frac = progress - cycle;
    if (!track.loop && cycle >= 2) progress = 0;
    else progress = cycle % 2 === 1 ? 1 - frac : frac;
  } else if (track.loop) {
    progress = progress % 1;
  } else {
    progress = Math.max(0, Math.min(1, progress));
  }
  return track.from + (track.to - track.from) * evaluateSimpleEasing(track.easing, progress);
}

/**
 * Calcula la pose orbital (Carrusel 360° / Arco) para cámara 3D o 2D en progreso [0..1].
 */
export function evaluateCameraCarouselPose(
  carousel: SequenceCarouselConfig,
  progress01: number,
  resolveObjectPos?: (id: string) => Vec3Pose | null
): SequencerCameraPose {
  const u = Math.max(0, Math.min(1, progress01));
  const pivotObj =
    carousel.pivotObjectId && resolveObjectPos
      ? resolveObjectPos(carousel.pivotObjectId)
      : null;
  const px = pivotObj ? pivotObj.x : carousel.pivotX;
  const py = pivotObj ? pivotObj.y : carousel.pivotY;
  const pz = pivotObj ? pivotObj.z : carousel.pivotZ;
  const angleDeg = carousel.startAngleDeg + carousel.sweepDeg * u;
  const rad = (angleDeg * Math.PI) / 180;
  const tiltRad = ((carousel.tiltDeg ?? 0) * Math.PI) / 180;
  const r = Math.max(0.5, carousel.radius);
  const posX = px + Math.sin(rad) * r;
  const posZ = pz + Math.cos(rad) * r;
  const posY = py + carousel.height + Math.sin(rad) * Math.sin(tiltRad) * r * 0.35;
  return {
    posX,
    posY,
    posZ,
    lookAtX: px,
    lookAtY: py + 0.6,
    lookAtZ: pz,
    fov: carousel.fov,
    zoom2d: carousel.zoom2d,
  };
}

function catmull1D(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

export function sampleRigPointsCurve(
  points: SequenceRigPoint[],
  closed: boolean,
  progress01: number
): {
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  fov?: number;
  lookAt?: Vec3Pose;
} {
  if (points.length === 0) {
    return { x: 0, y: 5, z: 10, tx: 0, ty: 0, tz: -1 };
  }
  if (points.length === 1) {
    const p = points[0];
    return {
      x: p.x,
      y: p.y,
      z: p.z,
      tx: 0,
      ty: 0,
      tz: -1,
      fov: p.fov,
      lookAt:
        p.lookAtX !== undefined && p.lookAtY !== undefined && p.lookAtZ !== undefined
          ? { x: p.lookAtX, y: p.lookAtY, z: p.lookAtZ }
          : undefined,
    };
  }
  const u = Math.max(0, Math.min(1, progress01));
  const segCount = closed ? points.length : points.length - 1;
  const scaled = u * segCount;
  const seg = Math.min(segCount - 1, Math.floor(scaled));
  const localT = scaled - seg;
  const getPt = (idx: number): SequenceRigPoint => {
    if (closed) return points[((idx % points.length) + points.length) % points.length];
    return points[Math.max(0, Math.min(points.length - 1, idx))];
  };
  const p0 = getPt(seg - 1);
  const p1 = getPt(seg);
  const p2 = getPt(seg + 1);
  const p3 = getPt(seg + 2);
  const x = catmull1D(p0.x, p1.x, p2.x, p3.x, localT);
  const y = catmull1D(p0.y, p1.y, p2.y, p3.y, localT);
  const z = catmull1D(p0.z, p1.z, p2.z, p3.z, localT);
  const eps = 0.02;
  const tNext = Math.min(1, localT + eps);
  const nx = catmull1D(p0.x, p1.x, p2.x, p3.x, tNext);
  const ny = catmull1D(p0.y, p1.y, p2.y, p3.y, tNext);
  const nz = catmull1D(p0.z, p1.z, p2.z, p3.z, tNext);
  const len = Math.max(0.0001, Math.hypot(nx - x, ny - y, nz - z));
  const fov =
    p1.fov !== undefined && p2.fov !== undefined
      ? p1.fov + (p2.fov - p1.fov) * localT
      : p1.fov ?? p2.fov;
  const lookAt =
    p1.lookAtX !== undefined &&
    p2.lookAtX !== undefined &&
    p1.lookAtY !== undefined &&
    p2.lookAtY !== undefined &&
    p1.lookAtZ !== undefined &&
    p2.lookAtZ !== undefined
      ? {
          x: p1.lookAtX + (p2.lookAtX - p1.lookAtX) * localT,
          y: p1.lookAtY + (p2.lookAtY - p1.lookAtY) * localT,
          z: p1.lookAtZ + (p2.lookAtZ - p1.lookAtZ) * localT,
        }
      : undefined;
  return {
    x,
    y,
    z,
    tx: (nx - x) / len,
    ty: (ny - y) / len,
    tz: (nz - z) / len,
    fov,
    lookAt,
  };
}

/**
 * Calcula pose de Riel / Spline de Cámara (enlazado a splines3d o puntos propios del riel).
 */
export function evaluateCameraRailPose(
  rail: SequenceRailConfig,
  splines: SplinePathData[] | undefined,
  progress01: number,
  resolveObjectPos?: (id: string) => Vec3Pose | null
): SequencerCameraPose {
  const u = Math.max(0, Math.min(1, progress01));
  const linkedSpline = rail.splineId
    ? (splines ?? []).find((s) => s.id === rail.splineId)
    : undefined;

  let x = 0;
  let y = 4;
  let z = 10;
  let tx = 0;
  let ty = 0;
  let tz = -1;
  let pointLookAt: Vec3Pose | undefined;
  let pointFov: number | undefined;

  if (linkedSpline && linkedSpline.points.length >= 2) {
    const sp = sampleSpline3D(linkedSpline.points, linkedSpline.closed, u);
    x = sp.x;
    y = sp.y + 1.8;
    z = sp.z;
    tx = sp.tx;
    ty = 0;
    tz = sp.tz;
  } else if (rail.points && rail.points.length >= 1) {
    const samp = sampleRigPointsCurve(rail.points, Boolean(rail.closed), u);
    x = samp.x;
    y = samp.y;
    z = samp.z;
    tx = samp.tx;
    ty = samp.ty;
    tz = samp.tz;
    pointLookAt = samp.lookAt;
    pointFov = samp.fov;
  }

  const lookAtObj =
    rail.lookAtObjectId && resolveObjectPos
      ? resolveObjectPos(rail.lookAtObjectId)
      : null;

  let lookAtX = x + tx * 8;
  let lookAtY = y + ty * 8;
  let lookAtZ = z + tz * 8;

  if (lookAtObj) {
    lookAtX = lookAtObj.x;
    lookAtY = lookAtObj.y + (rail.lookAtOffsetY ?? 0.6);
    lookAtZ = lookAtObj.z;
  } else if (pointLookAt && !rail.followTangent) {
    lookAtX = pointLookAt.x;
    lookAtY = pointLookAt.y;
    lookAtZ = pointLookAt.z;
  }

  return {
    posX: x,
    posY: y,
    posZ: z,
    lookAtX,
    lookAtY,
    lookAtZ,
    fov: pointFov ?? rail.fov,
    zoom2d: rail.zoom2d,
  };
}

export function normalizeSequenceTime(
  seq: SceneSequence,
  rawElapsedSec: number
): { timeSec: number; finished: boolean } {
  const dur = Math.max(0.1, seq.duration || 4);
  if (seq.pingPong) {
    const cycle = Math.floor(rawElapsedSec / dur);
    const frac = rawElapsedSec - cycle * dur;
    if (!seq.loop && cycle >= 2) return { timeSec: 0, finished: true };
    return { timeSec: cycle % 2 === 1 ? dur - frac : frac, finished: false };
  }
  if (seq.loop) {
    return { timeSec: rawElapsedSec % dur, finished: false };
  }
  if (rawElapsedSec >= dur) {
    return { timeSec: dur, finished: true };
  }
  return { timeSec: Math.max(0, rawElapsedSec), finished: false };
}

function trackProgress01(
  track: SceneSequenceTrack,
  seqDuration: number,
  timeSec: number
): number {
  const dur = Math.max(0.1, seqDuration || 4);
  if (track.keyframes && track.keyframes.length >= 2) {
    return Math.max(0, Math.min(1, evaluateKeyframeCurve(track.keyframes, timeSec, timeSec / dur)));
  }
  return Math.max(0, Math.min(1, timeSec / dur));
}

function mergeCameraPose(
  prev: SequencerCameraPose | null,
  next: SequencerCameraPose
): SequencerCameraPose {
  return {
    ...next,
    fov: next.fov ?? prev?.fov,
    zoom2d: next.zoom2d ?? prev?.zoom2d,
    activeCameraId: prev?.activeCameraId,
    blendDuration: prev?.blendDuration,
  };
}

function applyCameraCutToPose(
  prev: SequencerCameraPose | null,
  activeCameraCutId: string | null,
  blendDuration: number | undefined,
  fovOverride: number | undefined,
  zoomOverride: number | undefined
): SequencerCameraPose {
  if (prev) {
    return {
      ...prev,
      activeCameraId: activeCameraCutId,
      fov: fovOverride ?? prev.fov,
      zoom2d: zoomOverride ?? prev.zoom2d,
      blendDuration,
    };
  }
  return {
    posX: 0,
    posY: 0,
    posZ: 0,
    lookAtX: 0,
    lookAtY: 0,
    lookAtZ: 0,
    activeCameraId: activeCameraCutId,
    fov: fovOverride,
    zoom2d: zoomOverride,
    blendDuration,
  };
}

/**
 * Evalúa todas las pistas de una `SceneSequence` en un instante exacto `timeSec`.
 */
export function evaluateSequenceAtTime(
  seq: SceneSequence,
  scene: SceneData,
  timeSec: number,
  resolveObjectPos?: (id: string) => Vec3Pose | null,
  prevTimeSec?: number
): SequencerFrameOutput {
  const objectOverrides = new Map<string, Partial<Record<string, number>>>();
  let cameraPose: SequencerCameraPose | null = null;
  let activeCameraCutId: string | null = null;
  let cameraBlendDuration: number | undefined;
  const shakeOffset = { x: 0, y: 0, z: 0 };
  const triggeredVfxObjectIds: Array<{ objectId: string; count: number }> = [];

  for (const track of seq.tracks) {
    if (!track.enabled || track.muted) continue;

    if (track.kind === 'transform' && track.targetObjectId && track.property) {
      if (!track.keyframes || track.keyframes.length === 0) continue;
      const val = evaluateKeyframeCurve(track.keyframes, timeSec, 0);
      const prevMap = objectOverrides.get(track.targetObjectId) ?? {};
      prevMap[track.property] = val;
      objectOverrides.set(track.targetObjectId, prevMap);
    } else if (track.kind === 'camera_carousel' && track.carousel) {
      const prog = trackProgress01(track, seq.duration, timeSec);
      const pose = evaluateCameraCarouselPose(track.carousel, prog, resolveObjectPos);
      cameraPose = mergeCameraPose(cameraPose, pose);
    } else if (track.kind === 'camera_rail' && track.rail) {
      const prog = trackProgress01(track, seq.duration, timeSec);
      const pose = evaluateCameraRailPose(track.rail, scene.splines3d, prog, resolveObjectPos);
      if (track.rail.driveTargetObjectId) {
        const yawDeg = (Math.atan2(pose.lookAtX - pose.posX, pose.lookAtZ - pose.posZ) * 180) / Math.PI;
        const tgtPatch = objectOverrides.get(track.rail.driveTargetObjectId) ?? {};
        tgtPatch.x = pose.posX;
        tgtPatch.y = pose.posY;
        tgtPatch.z = pose.posZ;
        tgtPatch.ry = yawDeg;
        objectOverrides.set(track.rail.driveTargetObjectId, tgtPatch);
      } else {
        cameraPose = mergeCameraPose(cameraPose, pose);
      }
    } else if (track.kind === 'camera_cut' && track.cuts && track.cuts.length > 0) {
      const clip = track.cuts.find(
        (c) => timeSec >= c.startTime && timeSec <= c.endTime
      );
      if (clip) {
        activeCameraCutId = clip.cameraObjectId ?? null;
        cameraBlendDuration = clip.blendDuration;
        if (clip.fovOverride !== undefined || clip.zoomOverride !== undefined) {
          cameraPose = applyCameraCutToPose(
            cameraPose,
            activeCameraCutId,
            clip.blendDuration,
            clip.fovOverride,
            clip.zoomOverride
          );
        }
      }
    } else if (track.kind === 'camera_shake') {
      const amp =
        track.keyframes && track.keyframes.length > 0
          ? evaluateKeyframeCurve(track.keyframes, timeSec, 0)
          : 0.25;
      const freq = Math.max(1, track.shakeFrequency ?? 14);
      if (amp > 0.001) {
        shakeOffset.x += Math.sin(timeSec * freq * 1.73) * amp;
        shakeOffset.y += Math.cos(timeSec * freq * 2.11) * amp * 0.75;
        shakeOffset.z += Math.sin(timeSec * freq * 1.37 + 1.2) * amp * 0.5;
      }
    } else if (track.kind === 'vfx_burst' && track.targetObjectId && track.keyframes) {
      if (prevTimeSec !== undefined) {
        for (const kf of track.keyframes) {
          const crossed =
            prevTimeSec <= timeSec
              ? kf.time > prevTimeSec && kf.time <= timeSec
              : kf.time <= timeSec;
          if (crossed) {
            triggeredVfxObjectIds.push({
              objectId: track.targetObjectId,
              count: Math.max(1, Math.round(kf.value || track.burstCount || 24)),
            });
          }
        }
      }
    }
  }

  return {
    objectOverrides,
    cameraPose,
    activeCameraCutId,
    cameraBlendDuration,
    shakeOffset,
    triggeredVfxObjectIds,
  };
}
