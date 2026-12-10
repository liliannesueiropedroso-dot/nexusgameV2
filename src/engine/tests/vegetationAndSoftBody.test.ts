import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TRAMPLE_SLOT_COUNT,
  VegetationTrampleTracker,
} from '../vegetation/vegetationShader';
import {
  resolveVegetationInteractingActors,
  resolveWindFoliageConfig,
  type VegetationActorCandidate,
} from '../vegetation/species';
import {
  createSoftBodySimulation,
  stepSoftBodySimulation,
  type SoftBodyObstacleCollider,
} from '../physics/softBodyPhysics';

test('VegetationTrampleTracker soporta múltiples actores simultáneos y recuperación exponencial', () => {
  const tracker = new VegetationTrampleTracker();
  tracker.recordActorPositions(
    [
      { x: 0, z: 0, radius: 1.5 },
      { x: 5, z: 4, radius: 1.2 },
      { x: -3, z: 2, radius: 1.4 },
    ],
    1.15,
    0.85
  );
  assert.equal(tracker.points.length, 3);

  // Reutilización espacial cuando el jugador se mueve < 0.42m
  tracker.recordActorPosition(0.15, 0.1, 1.5, 1.0);
  assert.equal(tracker.points.length, 3);
  assert.ok(tracker.points[0].squash >= 0.99);

  // Decaimiento con step()
  for (let i = 0; i < 60; i++) {
    tracker.step(0.1, 1.0);
  }
  assert.equal(tracker.points.length, 0);
  assert.equal(TRAMPLE_SLOT_COUNT, 16);
});

test('resolveVegetationInteractingActors respeta player_auto, selected (+ Añadir) y all_actors', () => {
  const candidates: VegetationActorCandidate[] = [
    { id: 'player', x: 0, y: 0, z: 0, isPlayer: true, isDynamic: true },
    { id: 'npc_1', x: 2, y: 0, z: 1, isPlayer: false, isDynamic: true },
    { id: 'car_1', x: 5, y: 0, z: 2, isPlayer: false, isDynamic: true },
    { id: 'rock_1', x: 8, y: 0, z: 3, isPlayer: false, isDynamic: false },
  ];

  const autoCfg = resolveWindFoliageConfig({
    interactionMode: 'player_auto',
    interactionTargetIds: ['npc_1'],
  });
  assert.deepEqual(
    resolveVegetationInteractingActors(autoCfg, candidates).map((c) => c.id),
    ['player', 'npc_1']
  );

  const selectedCfg = resolveWindFoliageConfig({
    interactionMode: 'selected',
    interactionTargetIds: ['car_1'],
  });
  assert.deepEqual(
    resolveVegetationInteractingActors(selectedCfg, candidates).map((c) => c.id),
    ['car_1']
  );

  const allCfg = resolveWindFoliageConfig({
    interactionMode: 'all_actors',
    interactionTargetIds: [],
  });
  assert.deepEqual(
    resolveVegetationInteractingActors(allCfg, candidates).map((c) => c.id),
    ['player', 'npc_1', 'car_1']
  );
});

test('Soft-body respeta cápsula vertical de actor y sujeción final contra obstáculos y suelo', () => {
  const sim = createSoftBodySimulation(
    {
      enabled: true,
      kind: 'cloth',
      segments: 10,
      length: 3,
      subdivisions: 5,
      gravity: -18,
      damping: 0.97,
      stiffness: 0.95,
      anchorStart: true,
      anchorEnd: false,
      windStrength: 0,
      anchorPreset: 'top_edge',
    },
    0,
    2.5,
    0
  );

  const obstacle: SoftBodyObstacleCollider = {
    id: 'obs_crate',
    shape: 'box',
    x: 0,
    y: 0.9,
    z: 0.25,
    hx: 1.2,
    hy: 0.9,
    hz: 0.8,
    radius: 1.2,
    halfHeight: 0.9,
  };

  for (let f = 0; f < 40; f++) {
    stepSoftBodySimulation(
      sim,
      1 / 60,
      () => 0,
      { x: 0, y: 1.4, z: 0, radius: 0.6, halfHeight: 0.95 },
      [obstacle]
    );
  }

  for (const node of sim.nodes) {
    assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y) && Number.isFinite(node.z));
    assert.ok(node.y >= sim.radius - 1e-4, `Nodo penetró suelo: y=${node.y}`);
  }
});
