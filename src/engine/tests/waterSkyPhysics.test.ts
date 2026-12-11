import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WATER_PRESETS,
  applyWaterPresetConfig,
  computeWaterDepthField,
  createWaterDepthTexture,
} from '../three3d/waterEffects';
import { computeDayNightLighting } from '../three3d/terrainSystem';
import {
  stepAnimationFSM,
  ensureWaterSwimFsmStates,
  hasWaterSwimFsmStates,
  evaluateAnimConditionExpr,
} from '../runtime/animFsmEvaluator';
import {
  sortDynamicBodiesBottomUp3D,
  resolveDynamicBodyPair3D,
  type DynamicBodyLike,
} from '../physics3d/dynamicBodySolver';
import type { AnimationStateMachineConfig, GameObjectData } from '../core/types';

function makeBoxObj(
  id: string,
  x: number,
  y: number,
  z: number,
  sx = 1,
  sy = 1,
  sz = 1,
  overrides?: Partial<GameObjectData>
): DynamicBodyLike {
  const source: GameObjectData = {
    id,
    name: id,
    type: 'mesh_3d',
    parentId: null,
    visible: true,
    locked: false,
    opacity: 1,
    layer: 'World',
    tags: [],
    transform: { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, width: 64, height: 64, anchorX: 0.5, anchorY: 0.5 },
    transform3d: { x, y, z, rx: 0, ry: 0, rz: 0, sx, sy, sz },
    mesh3d: { shape: 'box', color: '#38bdf8', roughness: 0.5, metalness: 0.1, castShadow: true, receiveShadow: true },
    physics3d: {
      enabled: true,
      bodyType: 'dynamic',
      shape: 'box',
      mass: 1,
      restitution: 0.05,
      friction: 0.75,
      isTrigger: false,
      gravityScale: 1,
    },
    components: [],
    ...overrides,
  };
  return {
    id,
    vx: 0,
    vy: 0,
    vz: 0,
    isGrounded: false,
    t3: { ...source.transform3d! },
    source,
  };
}

test('WATER_PRESETS and applyWaterPresetConfig configure shoreline, optics and waterfalls', () => {
  const keys = Object.keys(WATER_PRESETS) as Array<keyof typeof WATER_PRESETS>;
  assert.deepEqual(
    keys.sort(),
    ['lake', 'ocean_beach', 'river', 'swamp', 'tropical_lagoon', 'waterfall']
  );

  const customTex = 'asset_custom_foam_01';
  const ocean = applyWaterPresetConfig('ocean_beach', {
    width: 60,
    depth: 48,
    foamTextureAssetId: customTex,
  });
  assert.equal(ocean.preset, 'ocean_beach');
  assert.equal(ocean.width, 60);
  assert.equal(ocean.depth, 48);
  assert.equal(ocean.foamTextureAssetId, customTex);
  assert.ok((ocean.shoreFoamWidth ?? 0) > 2);
  assert.ok((ocean.causticsIntensity ?? 0) > 0.5);

  const wf = applyWaterPresetConfig('waterfall', undefined, false);
  assert.equal(wf.preset, 'waterfall');
  assert.ok((wf.waterfallCurve ?? 0) > 0);
  assert.ok((wf.waterfallMistIntensity ?? 0) > 1);
});

test('computeWaterDepthField bakes beach shorelines, obstacle rings and deep water into RGBA DataTexture', () => {
  // Terrain slopes from +2.0 (west beach at x=-10) down to -4.0 (east deep ocean at x=+10)
  const field = computeWaterDepthField({
    waterX: 0,
    waterY: 0,
    waterZ: 0,
    width: 20,
    depth: 20,
    gridSize: 32,
    sampleGroundY: (wx) => {
      // linear slope: wx = -10 => +2, wx = 0 => -1, wx = +10 => -4
      return -1 - wx * 0.3;
    },
    solids: [
      { x: 4, y: 0, z: 0, hx: 1.0, hy: 1.5, hz: 1.0, isSphere: true },
    ],
  });

  assert.equal(field.gridSize, 32);
  assert.ok(field.shoreCount > 0, 'Expected baked shore cells along sloped beach and rock');

  // West pixel (row 16, col 1 => beach above water) -> R=0 (shallow/dry), G=255 (full shore foam), B=255 (terrainShore)
  const beachIdx = (16 * 32 + 1) * 4;
  assert.equal(field.data[beachIdx], 0);
  assert.equal(field.data[beachIdx + 1], 255);
  assert.equal(field.data[beachIdx + 2], 255);

  // Open water pixel away from perimeter & rock (row 16, col 27 => wx = +7.42, rawDepth = 3.22m) -> R > 180, G == 0
  const deepIdx = (16 * 32 + 27) * 4;
  assert.ok(field.data[deepIdx] > 180, `Expected deep water depth > 180, got ${field.data[deepIdx]}`);
  assert.equal(field.data[deepIdx + 1], 0);

  // Near rock obstacle at x=+4, z=0 -> col ~ (4 + 10)/20 * 32 = 22 -> G > 100
  const rockShoreIdx = (16 * 32 + 23) * 4;
  assert.ok(field.data[rockShoreIdx + 1] > 100, `Expected rock shore foam > 100, got ${field.data[rockShoreIdx + 1]}`);

  const tex = createWaterDepthTexture(field);
  assert.equal(tex.image.width, 32);
  assert.equal(tex.image.height, 32);
});

test('Animation FSM smart water integration switches Idle/Walk <-> SwimIdle/Swim and blocks land falling', () => {
  const baseFsm: AnimationStateMachineConfig = {
    initialStateId: 'st_idle',
    states: [
      { id: 'st_idle', name: 'Idle', clipName: 'idle', timeScale: 1, loopMode: 'LoopRepeat', x: 40, y: 80 },
      { id: 'st_walk', name: 'Walk', clipName: 'walk', timeScale: 1, loopMode: 'LoopRepeat', x: 260, y: 80 },
      {
        id: 'st_fall',
        name: 'Fall',
        clipName: 'fall',
        timeScale: 1,
        loopMode: 'LoopRepeat',
        fromAnyState: true,
        conditionExpr: 'isGrounded == false && vy < -0.5',
        returnMode: 'smart_locomotion',
        returnOn: 'grounded',
        x: 40,
        y: 220,
      },
    ],
    transitions: [
      { id: 't1', fromStateId: 'st_idle', toStateId: 'st_walk', conditionExpr: 'speed > 0.1', blendDuration: 0.15 },
      { id: 't2', fromStateId: 'st_walk', toStateId: 'st_idle', conditionExpr: 'speed <= 0.1', blendDuration: 0.15 },
    ],
  };

  assert.equal(hasWaterSwimFsmStates(baseFsm), false);

  // Without Swim states, being stationary in water must NOT stay stuck in Walk
  const noSwimWalkRes = stepAnimationFSM(baseFsm, 'Walk', {
    speed: 0,
    vy: 0,
    isGrounded: false,
    isInWater: true,
    waterDepth: 0.7,
    heldKeys: new Set(),
    justPressedKeys: new Set(),
  });
  assert.equal(noSwimWalkRes?.stateName, 'Idle');
  assert.equal(evaluateAnimConditionExpr('falling', { speed: 0, vy: -2, isGrounded: false, isInWater: true, heldKeys: new Set(), justPressedKeys: new Set() }), false);

  // Auto-wiring adds SwimIdle + Swim
  let seq = 0;
  const wired = ensureWaterSwimFsmStates(baseFsm, ['idle', 'walk', 'tread_water', 'swim_forward'], (p) => `${p}_w_${++seq}`);
  assert.equal(wired.changed, true);
  assert.equal(hasWaterSwimFsmStates(wired.config), true);
  const fsm = wired.config;

  // Entering water while falling or walking -> SwimIdle when stationary
  const enterWaterIdle = stepAnimationFSM(fsm, 'Walk', {
    speed: 0.05,
    vy: -2.0,
    isGrounded: false,
    isInWater: true,
    waterDepth: 0.85,
    heldKeys: new Set(),
    justPressedKeys: new Set(),
  });
  assert.equal(enterWaterIdle?.stateName, 'SwimIdle');
  assert.equal(enterWaterIdle?.clipName, 'tread_water');

  // Swimming fast in water (even with isGrounded:false & negative vy) stays in Swim, never hijacked by Fall
  const swimMove = stepAnimationFSM(fsm, 'SwimIdle', {
    speed: 3.4,
    vy: -1.4,
    isGrounded: false,
    isInWater: true,
    waterDepth: 1.1,
    heldKeys: new Set(['KeyW']),
    justPressedKeys: new Set(),
  });
  assert.equal(swimMove?.stateName, 'Swim');
  assert.equal(swimMove?.clipName, 'swim_forward');

  // Still swimming with falling vy must NOT switch to Fall
  const staySwim = stepAnimationFSM(fsm, 'Swim', {
    speed: 3.0,
    vy: -2.5,
    isGrounded: false,
    isInWater: true,
    waterDepth: 1.0,
    heldKeys: new Set(['KeyW']),
    justPressedKeys: new Set(),
  });
  assert.equal(staySwim?.stateName, 'Swim');

  // Exiting water to dry land returns cleanly to locomotion
  const exitToLand = stepAnimationFSM(fsm, 'Swim', {
    speed: 0,
    vy: 0,
    isGrounded: true,
    isInWater: false,
    waterDepth: 0,
    heldKeys: new Set(),
    justPressedKeys: new Set(),
  });
  assert.equal(exitToLand?.stateName, 'Idle');
});

test('sortDynamicBodiesBottomUp3D and resolveDynamicBodyPair3D stabilize 3-box stacks and handle edge overhang', () => {
  // Stack 3 unit boxes (halfExtent y=0.5) on floor y=0: centers should settle at 0.5, 1.5, 2.5
  const bBottom = makeBoxObj('box_1', 0, 0.5, 0);
  const bMid = makeBoxObj('box_2', 0, 1.46, 0);
  const bTop = makeBoxObj('box_3', 0, 2.42, 0);
  const bodies = [bTop, bBottom, bMid];

  for (let frame = 0; frame < 40; frame++) {
    const dt = 1 / 60;
    for (const b of bodies) {
      b.vy += -20 * dt;
      b.isGrounded = false;
      b.t3.y += b.vy * dt;
      if (b.t3.y - 0.5 <= 0) {
        b.t3.y = 0.5;
        if (b.vy < 0) b.vy = 0;
        b.isGrounded = true;
      }
    }
    sortDynamicBodiesBottomUp3D(bodies);
    for (let iter = 0; iter < 5; iter++) {
      for (let i = 0; i < bodies.length; i++) {
        for (let j = i + 1; j < bodies.length; j++) {
          resolveDynamicBodyPair3D(bodies[i], bodies[j], null, null, iter === 0);
        }
      }
    }
    // Re-clamp floor after stacking pass
    for (const b of bodies) {
      if (b.t3.y - 0.5 < 0) {
        b.t3.y = 0.5;
        if (b.vy < 0) b.vy = 0;
        b.isGrounded = true;
      }
    }
  }

  assert.ok(Math.abs(bBottom.t3.y - 0.5) < 0.02, `Bottom box sank: ${bBottom.t3.y}`);
  assert.ok(Math.abs(bMid.t3.y - 1.5) < 0.05, `Middle box unstable: ${bMid.t3.y}`);
  assert.ok(Math.abs(bTop.t3.y - 2.5) < 0.08, `Top box unstable: ${bTop.t3.y}`);

  // Horizontal friction carry when bottom box slides + overhang topple when >72% off edge
  bBottom.vx = 4.0;
  bMid.vx = 0;
  bMid.t3.y = 1.49;
  resolveDynamicBodyPair3D(bBottom, bMid, null, null, true);
  assert.ok(bMid.vx > 0.5, `Expected horizontal traction carry on upper box, got vx=${bMid.vx}`);

  const base = makeBoxObj('base', 0, 0.5, 0);
  base.isGrounded = true;
  const overhanging = makeBoxObj('overhang', 0.45, 1.49, 0);
  resolveDynamicBodyPair3D(base, overhanging, null, null, true);
  assert.ok(overhanging.vx > 0.1, `Expected edge-topple impulse on overhanging box, got vx=${overhanging.vx}`);
});

test('computeDayNightLighting produces smooth lighting across 24h cycle and valid sunDirection', () => {
  const midnight = computeDayNightLighting(undefined, 0);
  const dawn = computeDayNightLighting(undefined, 6);
  const noon = computeDayNightLighting(undefined, 12);
  const dusk = computeDayNightLighting(undefined, 18);

  assert.equal(midnight.isNight, true);
  assert.equal(noon.isNight, false);
  assert.ok(noon.sunIntensity > midnight.sunIntensity);
  assert.ok(dusk.duskWeight > 0.8 && dawn.duskWeight > 0.8);
  assert.ok(noon.duskWeight < 0.1);

  const dirLen = Math.hypot(...noon.sunDirection);
  assert.ok(Math.abs(dirLen - 1) < 0.01, `Expected normalized sunDirection, got length=${dirLen}`);
});
