import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRulesOverlaySignature,
  DEFAULT_FIXED_DT,
  planFixedStepPacing,
} from './framePacing';

test('60Hz jittered frames execute consistently 1 step per frame without 0/2 oscillation', () => {
  const jittered60Hz = [
    0.0158, 0.0174, 0.0161, 0.0169, 0.0155, 0.0179, 0.0163, 0.0167, 0.0185, 0.0149,
  ];
  let acc = 0;
  const counts: number[] = [];
  for (const dt of jittered60Hz) {
    const plan = planFixedStepPacing(acc, dt, DEFAULT_FIXED_DT);
    acc = plan.nextAccumulator;
    counts.push(plan.steps);
  }
  assert.deepEqual(
    counts,
    jittered60Hz.map(() => 1)
  );
});

test('120Hz display alternates 0 and 1 step cleanly without double-stepping', () => {
  let acc = 0;
  const counts: number[] = [];
  for (let i = 0; i < 8; i++) {
    const plan = planFixedStepPacing(acc, 1 / 120, DEFAULT_FIXED_DT);
    acc = plan.nextAccumulator;
    counts.push(plan.steps);
  }
  assert.deepEqual(counts, [0, 1, 0, 1, 0, 1, 0, 1]);
});

test('30Hz display runs 2 catch-up steps per frame', () => {
  let acc = 0;
  const counts: number[] = [];
  for (let i = 0; i < 6; i++) {
    const plan = planFixedStepPacing(acc, 1 / 30, DEFAULT_FIXED_DT);
    acc = plan.nextAccumulator;
    counts.push(plan.steps);
  }
  assert.deepEqual(counts, [2, 2, 2, 2, 2, 2]);
});

test('large lag spike caps substeps and discards stale debt', () => {
  const plan = planFixedStepPacing(0.01, 0.5, DEFAULT_FIXED_DT, 3, 0.055);
  assert.equal(plan.steps, 3);
  assert.ok(plan.nextAccumulator < DEFAULT_FIXED_DT * 0.5);
});

test('computeRulesOverlaySignature stays identical when idle overlay fields do not change', () => {
  const base = {
    weather: null,
    letterboxEnabled: false,
    cameraFadeAlpha: 0,
    cameraFadeColor: '#000000',
    activePopup: null,
    activeDialogueChoice: null,
    activeSubtitle: null,
    typewriterText: null,
    floatingNumbers: [],
    gameOutcome: null,
    gameOutcomeMessage: null,
  };
  const s1 = computeRulesOverlaySignature(base);
  const s2 = computeRulesOverlaySignature({ ...base, floatingNumbers: [] });
  assert.equal(s1, s2);

  const s3 = computeRulesOverlaySignature({
    ...base,
    floatingNumbers: [{ id: 'f1', x: 100, y: 200, value: '+10', color: '#fff' }],
  });
  assert.notEqual(s1, s3);
});
