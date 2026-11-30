import test from 'node:test';
import assert from 'node:assert/strict';
import type { SceneData, SceneSequence, TweenKeyframeTrack } from '../core/types';
import {
  evaluateCameraCarouselPose,
  evaluateCameraRailPose,
  evaluateKeyframeCurve,
  evaluateSequenceAtTime,
  evaluateTweenTrackValue,
} from './sequencer';
import { ParticlePool, interpolateHexColor } from '../vfx/particlePool';

function makeDummyScene(): SceneData {
  return {
    id: 'scene_test',
    name: 'Escena Cine',
    backgroundColor: '#111115',
    gridVisible: true,
    gridSize: 32,
    snapToGrid: false,
    objects: [],
  };
}

test('evaluateKeyframeCurve handles step, linear, smooth, and bezier curves accurately', () => {
  const linearKfs = [
    { id: 'k1', time: 0, value: 0, interpolation: 'linear' as const },
    { id: 'k2', time: 2, value: 10, interpolation: 'linear' as const },
    { id: 'k3', time: 4, value: 2, interpolation: 'step' as const },
  ];
  assert.equal(evaluateKeyframeCurve(linearKfs, -1), 0);
  assert.equal(evaluateKeyframeCurve(linearKfs, 1), 5);
  assert.equal(evaluateKeyframeCurve(linearKfs, 2), 10);
  assert.equal(evaluateKeyframeCurve(linearKfs, 3), 6);
  assert.equal(evaluateKeyframeCurve(linearKfs, 5), 2);

  const stepKfs = [
    { id: 's1', time: 0, value: 3, interpolation: 'step' as const },
    { id: 's2', time: 2, value: 9, interpolation: 'step' as const },
  ];
  assert.equal(evaluateKeyframeCurve(stepKfs, 1.5), 3);
  assert.equal(evaluateKeyframeCurve(stepKfs, 2), 9);

  const bezKfs = [
    { id: 'b1', time: 0, value: 0, interpolation: 'bezier' as const, outTangent: 5 },
    { id: 'b2', time: 2, value: 10, interpolation: 'bezier' as const, inTangent: 0 },
  ];
  const mid = evaluateKeyframeCurve(bezKfs, 1);
  assert.ok(mid > 5 && mid < 12, `Expected bezier overshoot/ease near 5..12, got ${mid}`);
});

test('evaluateTweenTrackValue supports multi-keyframe loop and pingPong playback', () => {
  const track: TweenKeyframeTrack = {
    id: 'tw1',
    name: 'curva_altura',
    property: 'y',
    from: 0,
    to: 10,
    duration: 2,
    delay: 0,
    easing: 'linear',
    loop: true,
    pingPong: true,
    autoPlay: true,
    keyframes: [
      { id: 'a', time: 0, value: 0, interpolation: 'linear' },
      { id: 'b', time: 1, value: 20, interpolation: 'linear' },
      { id: 'c', time: 2, value: 10, interpolation: 'linear' },
    ],
  };
  assert.equal(evaluateTweenTrackValue(track, 0), 0);
  assert.equal(evaluateTweenTrackValue(track, 1), 20);
  assert.equal(evaluateTweenTrackValue(track, 2), 10);
  // Cycle 1 reverses back toward 1s -> 20 at t=3
  assert.equal(evaluateTweenTrackValue(track, 3), 20);
});

test('evaluateCameraCarouselPose orbits 360 deg around object pivot', () => {
  const pose0 = evaluateCameraCarouselPose(
    {
      pivotObjectId: 'hero',
      pivotX: 0,
      pivotY: 0,
      pivotZ: 0,
      radius: 10,
      height: 4,
      startAngleDeg: 0,
      sweepDeg: 360,
      fov: 55,
    },
    0,
    (id) => (id === 'hero' ? { x: 5, y: 1, z: -2 } : null)
  );
  assert.ok(Math.abs(pose0.posX - 5) < 0.001);
  assert.ok(Math.abs(pose0.posY - 5) < 0.001);
  assert.ok(Math.abs(pose0.posZ - 8) < 0.001);
  assert.equal(pose0.lookAtX, 5);
  assert.equal(pose0.fov, 55);

  const poseQuarter = evaluateCameraCarouselPose(
    {
      pivotX: 0,
      pivotY: 0,
      pivotZ: 0,
      radius: 10,
      height: 2,
      startAngleDeg: 0,
      sweepDeg: 360,
    },
    0.25
  );
  assert.ok(Math.abs(poseQuarter.posX - 10) < 0.001);
  assert.ok(Math.abs(poseQuarter.posZ) < 0.001);
});

test('evaluateCameraRailPose interpolates custom control points and lookAtObjectId', () => {
  const pose = evaluateCameraRailPose(
    {
      points: [
        { id: 'p1', x: 0, y: 2, z: 10, fov: 60 },
        { id: 'p2', x: 10, y: 6, z: 0, fov: 40 },
      ],
      lookAtObjectId: 'boss',
      lookAtOffsetY: 1,
    },
    [],
    0.5,
    (id) => (id === 'boss' ? { x: 2, y: 0, z: -5 } : null)
  );
  assert.ok(pose.posX > 4 && pose.posX < 6);
  assert.ok(pose.posY > 3 && pose.posY < 5);
  assert.equal(pose.lookAtX, 2);
  assert.equal(pose.lookAtY, 1);
  assert.equal(pose.lookAtZ, -5);
  assert.ok(pose.fov && Math.abs(pose.fov - 50) < 0.1);
});

test('evaluateSequenceAtTime evaluates transforms, camera cuts, shakes, and VFX burst crossings', () => {
  const scene = makeDummyScene();
  const seq: SceneSequence = {
    id: 'seq_1',
    name: 'Intro',
    duration: 4,
    loop: false,
    autoPlay: true,
    tracks: [
      {
        id: 'tr_pos',
        name: 'Hero Y',
        kind: 'transform',
        enabled: true,
        targetObjectId: 'hero',
        property: 'y',
        keyframes: [
          { id: 'k1', time: 0, value: 1, interpolation: 'linear' },
          { id: 'k2', time: 2, value: 9, interpolation: 'linear' },
        ],
      },
      {
        id: 'tr_cut',
        name: 'Cortes',
        kind: 'camera_cut',
        enabled: true,
        cuts: [
          { id: 'c1', startTime: 0, endTime: 1.5, cameraObjectId: 'cam_a', fovOverride: 55 },
          { id: 'c2', startTime: 1.5, endTime: 4, cameraObjectId: 'cam_b', fovOverride: 38, blendDuration: 0.3 },
        ],
      },
      {
        id: 'tr_shake',
        name: 'Shake',
        kind: 'camera_shake',
        enabled: true,
        shakeFrequency: 18,
        keyframes: [{ id: 'sk1', time: 0, value: 0.8, interpolation: 'linear' }],
      },
      {
        id: 'tr_vfx',
        name: 'VFX',
        kind: 'vfx_burst',
        enabled: true,
        targetObjectId: 'spark_emitter',
        burstCount: 40,
        keyframes: [{ id: 'vf1', time: 1.0, value: 64, interpolation: 'step' }],
      },
    ],
  };

  const out = evaluateSequenceAtTime(seq, scene, 1.8, undefined, 0.8);
  assert.equal(out.objectOverrides.get('hero')?.y, 8.2);
  assert.equal(out.activeCameraCutId, 'cam_b');
  assert.equal(out.cameraPose?.fov, 38);
  assert.equal(out.triggeredVfxObjectIds.length, 1);
  assert.equal(out.triggeredVfxObjectIds[0].objectId, 'spark_emitter');
  assert.equal(out.triggeredVfxObjectIds[0].count, 64);
  assert.ok(Math.abs(out.shakeOffset.x) + Math.abs(out.shakeOffset.y) > 0);
});

test('ParticlePool supports >800 particles (2400 cap), line emitter, gravityX, and 3-stop hex interpolation', () => {
  const pool = new ParticlePool();
  pool.burst('em_test', 0, 0, 0, 950, {
    enabled: true,
    preset: 'sparks',
    rate: 100,
    maxParticles: 1500,
    speedMin: 20,
    speedMax: 80,
    angleDeg: -90,
    spreadDeg: 60,
    emitterShape: 'line',
    emitterRadius: 50,
    gravity: 20,
    gravityX: 15,
    sizeStart: 10,
    sizeEnd: 2,
    blendAlpha: 1,
    colorStart: '#ff0000',
    colorMid: '#00ff00',
    colorEnd: '#0000ff',
    textureAssetId: 'png_custom_1',
    cols: 4,
    rows: 2,
    lifetime: 1.5,
  });
  const active = pool.items.filter((p) => p.active);
  assert.equal(active.length, 950);
  assert.equal(active[0].textureAssetId, 'png_custom_1');
  assert.equal(active[0].cols, 4);
  assert.equal(active[0].rows, 2);

  assert.equal(interpolateHexColor('#ff0000', '#00ff00', '#0000ff', 0), '#ff0000');
  assert.equal(interpolateHexColor('#ff0000', '#00ff00', '#0000ff', 0.5), '#00ff00');
  assert.equal(interpolateHexColor('#ff0000', '#00ff00', '#0000ff', 1), '#0000ff');
});
