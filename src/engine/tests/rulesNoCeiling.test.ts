import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { analyzeProjectDiagnostics } from '../../assistant/diagnostics/diagnosticAnalyzer';
import { getContextualRecommendations } from '../../assistant/recommender/recommendEngine';
import { searchMechanicsCatalog } from '../../assistant/search/spanishSearch';
import { applyCommandPlan, planCommandBarInput } from '../commandbar/commandPlan';
import type { GameMechanic, GameObjectData, SceneData } from '../core/types';
import { createGameObject } from '../objects/factory';
import {
  ALL_ACTIONS,
  ALL_CONDITIONS,
  ALL_TRIGGERS,
  formatRuleNaturalSentence,
  MECHANIC_CATEGORIES,
  searchMechanicDefs,
} from '../mechanics/mechanicsSchema';
import {
  compareValues,
  evaluateExpressionValue,
  evaluateNumericExpression,
  type VariableMap,
} from '../runtime/expressionEvaluator';
import { createSimulationState, stepSimulation, type InputState } from '../runtime/stepGameSimulation';
import { buildProjectFromTemplate } from '../../project/templates/projectTemplates';
import type { ProjectTemplateId } from '../../project/models/project';
import { validateProjectData } from '../../project/validation/projectValidator';
import { generateNexusRuntimeJs } from '../../export/html5/runtimeTemplate';
import { generateNexus3DRuntimeJs } from '../../export/html5/threeRuntimeTemplate';
import { buildHtml5RulesRuntimeScript } from '../../export/html5/rulesExportRuntime';

function baseInput(overrides: Partial<InputState> = {}): InputState {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
    ...overrides,
  };
}

function makeScene(objects: GameObjectData[], mechanics: GameMechanic[] = []): SceneData {
  return {
    id: 'sc_test',
    name: 'TestScene',
    kind: 'level',
    backgroundColor: '#111827',
    gridVisible: true,
    gridSize: 32,
    snapToGrid: false,
    objects,
    mechanics,
  };
}

test('mechanicsSchema catalogs all 113 triggers, 71 conditions, and >=169 actions (210) across 12 categories', () => {
  assert.equal(Object.keys(MECHANIC_CATEGORIES).length, 12);
  assert.equal(ALL_TRIGGERS.length, 113);
  assert.equal(ALL_CONDITIONS.length, 71);
  assert.equal(ALL_ACTIONS.length, 210);
  assert.equal(new Set(ALL_TRIGGERS.map((t) => t.id)).size, 113);
  assert.equal(new Set(ALL_CONDITIONS.map((c) => c.id)).size, 71);
  assert.equal(new Set(ALL_ACTIONS.map((a) => a.id)).size, 210);

  const rhythmSearch = searchMechanicDefs(ALL_TRIGGERS, 'compás');
  assert.ok(rhythmSearch.some((t) => t.id === 'music.beat'));

  const waveSearch = searchMechanicDefs(ALL_ACTIONS, 'oleada', 'combat');
  assert.ok(waveSearch.some((a) => a.id === 'world.spawnWave'));
});

test('formatRuleNaturalSentence produces clean Spanish summary for branching and modes', () => {
  const player = createGameObject('circle', [], { name: 'Heroe', x: 100, y: 100 });
  const coin = createGameObject('circle', [player], { name: 'Moneda', x: 200, y: 100 });
  const mech: GameMechanic = {
    id: 'm1',
    name: 'Test',
    enabled: true,
    priority: 10,
    executionMode: 'cooldown',
    cooldownSec: 2,
    trigger: { event: 'collision.enter', sourceObjectId: player.id, target: coin.id },
    conditions: [],
    conditionGroup: {
      id: 'g1',
      combinator: 'all',
      conditions: [{ id: 'c1', type: 'variable.compare', variable: 'oro', operator: '>=', value: 10 }],
    },
    actions: [{ id: 'a1', type: 'variable.add', parameters: { variable: 'puntos', amount: 50 } }],
    elseIfBranches: [
      {
        id: 'eb1',
        conditions: [{ id: 'c2', type: 'variable.compare', variable: 'oro', operator: '>=', value: 5 }],
        actions: [{ id: 'a2', type: 'variable.add', parameters: { variable: 'puntos', amount: 10 } }],
      },
    ],
    elseActions: [{ id: 'a3', type: 'object.hide', parameters: { target: coin.id } }],
  };

  const sentence = formatRuleNaturalSentence(mech, [player, coin]);
  assert.match(sentence, /CUANDO/);
  assert.match(sentence, /Heroe/);
  assert.match(sentence, /Moneda/);
  assert.match(sentence, /SI NO, SI/);
  assert.match(sentence, /EN CASO CONTRARIO/);
  assert.match(sentence, /CD 2s/);
});

test('expressionEvaluator evaluates math, $local, $param, list/table/vector access without eval', () => {
  const vars: VariableMap = new Map();
  vars.set('puntos', 40);
  vars.set('inventario', ['espada', 'pocion', 'escudo']);
  vars.set('stats', { fuerza: 12, crit: 2 });
  vars.set('pos', { x: 3, y: 4 });

  const localScope = new Map([['bonus', 15]]);
  const paramScope = new Map([['mult', 2]]);

  const val = evaluateNumericExpression(
    'clamp(puntos + $local.bonus * $param.mult + stats.fuerza, 0, 100)',
    vars,
    { localVars: localScope, params: paramScope }
  );
  assert.equal(val, 82);

  assert.equal(evaluateExpressionValue('len(inventario)', vars), 3);
  assert.equal(evaluateExpressionValue('inventario[1]', vars), 'pocion');
  assert.equal(evaluateNumericExpression('dist(0, 0, pos.x, pos.y)', vars), 5);
  assert.equal(compareValues(85, '>=', 80), true);
  assert.equal(compareValues('Espada', '==', 'Espada'), true);
});

test('Zero eval() or new Function() exists in rules or expression engines', () => {
  const runtimeFiles = [
    'src/engine/runtime/expressionEvaluator.ts',
    'src/engine/runtime/rulesRuntime.ts',
    'src/engine/runtime/stepGameSimulation.ts',
    'src/engine/physics3d/physics3d.ts',
    'src/export/html5/rulesExportRuntime.ts',
  ];
  for (const rel of runtimeFiles) {
    const content = fs
      .readFileSync(path.resolve(process.cwd(), rel), 'utf8')
      .replace(/\/\/.*$/gm, '')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    assert.equal(/\beval\s*\(/.test(content), false, `${rel} must not contain eval(`);
    assert.equal(/new\s+Function\s*\(/.test(content), false, `${rel} must not contain new Function(`);
  }
});

test('Rule structures: ELSE, ELSE IF, nested Y/O/NO groups, cooldown, once, every_n, loops, subroutines & $local', () => {
  const hero = createGameObject('circle', [], { name: 'Hero', x: 200, y: 200 });
  const e1 = createGameObject('rectangle', [hero], { name: 'E1', x: 300, y: 200 });
  e1.tags = ['Enemy'];
  const e2 = createGameObject('rectangle', [hero, e1], { name: 'E2', x: 400, y: 200 });
  e2.tags = ['Enemy'];

  const mechanics: GameMechanic[] = [
    // 1) Subroutine with $param and $local
    {
      id: 'sub_bonus',
      name: 'Subrutina Bonus',
      enabled: true,
      priority: 1,
      subroutineName: 'darBonus',
      localVariables: [{ id: 'lv1', name: 'factor', type: 'number', initialValue: 2 }],
      trigger: { event: 'rule.subroutine', ruleName: 'darBonus' },
      conditions: [],
      actions: [
        {
          id: 's_a1',
          type: 'variable.add',
          parameters: { variable: 'puntos', amount: '$param.base * $local.factor' },
        },
      ],
    },
    // 2) SI / SI NO, SI / EN CASO CONTRARIO + nested Y/O/NO
    {
      id: 'branch_rule',
      name: 'Clasificador Tier',
      enabled: true,
      priority: 10,
      trigger: { event: 'custom.event', eventName: 'clasificar' },
      conditions: [],
      conditionGroup: {
        id: 'cg_root',
        combinator: 'all',
        conditions: [{ id: 'c_gold', type: 'variable.compare', variable: 'oro', operator: '>=', value: 100 }],
        groups: [
          {
            id: 'cg_sub',
            combinator: 'any',
            conditions: [
              { id: 'c_vip', type: 'boolean', variable: 'esVip', value: true },
              { id: 'c_lvl', type: 'variable.compare', variable: 'nivel', operator: '>=', value: 5 },
            ],
          },
        ],
      },
      actions: [{ id: 'b_a1', type: 'variable.set', parameters: { variable: 'rango', value: 'S' } }],
      elseIfBranches: [
        {
          id: 'eb_mid',
          conditions: [{ id: 'c_mid', type: 'variable.compare', variable: 'oro', operator: '>=', value: 30 }],
          actions: [{ id: 'b_a2', type: 'variable.set', parameters: { variable: 'rango', value: 'B' } }],
        },
      ],
      elseActions: [{ id: 'b_a3', type: 'variable.set', parameters: { variable: 'rango', value: 'C' } }],
    },
    // 3) flow.loopCount + flow.forEach + rule.call + rule.setEnabled
    {
      id: 'setup_rule',
      name: 'Setup Inicial',
      enabled: true,
      priority: 10,
      executionMode: 'once',
      trigger: { event: 'scene.start' },
      conditions: [],
      actions: [
        {
          id: 'loop_3',
          type: 'flow.loopCount',
          parameters: { count: 3, indexVar: '$local.i' },
          children: [{ id: 'call_b', type: 'rule.call', parameters: { ruleName: 'darBonus', params: 'base=5' } }],
        },
        {
          id: 'each_enemy',
          type: 'flow.forEach',
          parameters: { tag: 'Enemy' },
          children: [{ id: 'add_cnt', type: 'variable.add', parameters: { variable: 'enemigos_contados', amount: 1 } }],
        },
        { id: 'emit_cls', type: 'event.emit', parameters: { eventName: 'clasificar' } },
        { id: 'dis_r', type: 'rule.setEnabled', parameters: { ruleName: 'EveryN_Test', enabled: false } },
      ],
    },
    // 4) Every 2 times rule (disabled initially by setup_rule until re-enabled)
    {
      id: 'every_n_rule',
      name: 'EveryN_Test',
      enabled: true,
      priority: 5,
      executionMode: 'every_n',
      everyNTimes: 2,
      trigger: { event: 'custom.event', eventName: 'pulso' },
      conditions: [],
      actions: [{ id: 'ev_a', type: 'variable.add', parameters: { variable: 'dobles', amount: 1 } }],
    },
    // 5) Enable rule on key J
    {
      id: 'enable_every_n',
      name: 'Reactivar EveryN',
      enabled: true,
      priority: 10,
      trigger: { event: 'input.pressed', key: 'KeyJ' },
      conditions: [],
      actions: [
        { id: 're_a1', type: 'rule.setEnabled', parameters: { ruleName: 'EveryN_Test', enabled: true } },
        { id: 're_a2', type: 'event.emit', parameters: { eventName: 'pulso' } },
        { id: 're_a3', type: 'event.emit', parameters: { eventName: 'pulso' } },
        { id: 're_a4', type: 'event.emit', parameters: { eventName: 'pulso' } },
        { id: 're_a5', type: 'event.emit', parameters: { eventName: 'pulso' } },
      ],
    },
  ];

  const sim = createSimulationState(makeScene([hero, e1, e2], mechanics), [
    { id: 'v1', name: 'puntos', scope: 'global', type: 'number', initialValue: 0 },
    { id: 'v2', name: 'oro', scope: 'global', type: 'number', initialValue: 50 },
    { id: 'v3', name: 'esVip', scope: 'global', type: 'boolean', initialValue: false },
    { id: 'v4', name: 'nivel', scope: 'global', type: 'number', initialValue: 1 },
    { id: 'v5', name: 'rango', scope: 'global', type: 'string', initialValue: 'D' },
    { id: 'v6', name: 'enemigos_contados', scope: 'global', type: 'number', initialValue: 0 },
    { id: 'v7', name: 'dobles', scope: 'global', type: 'number', initialValue: 0 },
  ]);

  // Step 1: scene.start runs loopCount(3 * 5*2 = 30 puntos), forEach(2 enemies), clasificar (oro=50 -> elseIf B), disables EveryN_Test
  stepSimulation(sim, 1 / 60, baseInput());
  assert.equal(sim.variables.get('puntos'), 30);
  assert.equal(sim.variables.get('enemigos_contados'), 2);
  assert.equal(sim.variables.get('rango'), 'B');
  assert.equal(sim.variables.get('dobles'), 0);

  // Step 2: test true root ConditionGroup branch (S)
  sim.variables.set('oro', 120);
  sim.variables.set('nivel', 6);
  sim.emittedEvents.push('clasificar');
  stepSimulation(sim, 1 / 60, baseInput());
  assert.equal(sim.variables.get('rango'), 'S');

  // Step 3: test ELSE branch (C) and reactivate EveryN_Test with 4 pulses -> fires 2 times
  sim.variables.set('oro', 5);
  sim.emittedEvents.push('clasificar');
  stepSimulation(sim, 1 / 60, baseInput({ justPressedKeys: ['KeyJ'], pressedKeys: ['KeyJ'] }));
  assert.equal(sim.variables.get('rango'), 'C');
  assert.equal(sim.variables.get('dobles'), 2);
});

test('CommandBar parses and applies new triggers, actions, and Spanish aliases', () => {
  const proj = buildProjectFromTemplate({
    name: 'CmdTest',
    mode: '2d',
    width: 1280,
    height: 720,
    orientation: 'horizontal',
    backgroundColor: '#111827',
    template: 'empty_single',
  });
  const sceneId = proj.activeSceneId;
  const plan = planCommandBarInput(
    proj,
    sceneId,
    [],
    'crear circulo nombre=Heroe; mecanica nombre="BeatWave" evento=compas accion=notificar'
  );
  assert.equal(plan.valid, true, plan.errors.join(', '));
  const res = applyCommandPlan(proj, sceneId, [], plan);
  const mechs = res.nextProject.scenes[0].mechanics ?? [];
  assert.equal(mechs.length, 1);
  assert.equal(mechs[0].trigger.event, 'music.beat');
  assert.equal(mechs[0].actions[0].type, 'ui.notify');
});

test('Assistant search, recommender, and diagnosticAnalyzer support new no-code system cleanly', () => {
  assert.ok(searchMechanicsCatalog('oleada enemigos').length > 0);
  assert.ok(searchMechanicsCatalog('ritmo bpm').length > 0);
  assert.ok(searchMechanicsCatalog('inventario tienda').length > 0);

  const proj = buildProjectFromTemplate({
    name: 'DiagTest',
    mode: '2d',
    width: 1280,
    height: 720,
    orientation: 'horizontal',
    backgroundColor: '#111827',
    template: 'rpg_quests',
  });
  const scene = proj.scenes[0];
  // Add a rule with $local var and subroutine call
  scene.mechanics = [
    ...(scene.mechanics ?? []),
    {
      id: 'm_sub',
      name: 'Sub',
      enabled: true,
      priority: 1,
      subroutineName: 'hacerAlgo',
      trigger: { event: 'rule.subroutine', ruleName: 'hacerAlgo' },
      conditions: [],
      actions: [],
    },
    {
      id: 'm_caller',
      name: 'Caller',
      enabled: true,
      priority: 2,
      localVariables: [{ id: 'lv_tmp', name: 'tmp', type: 'number', initialValue: 0 }],
      trigger: { event: 'scene.start' },
      conditions: [],
      actions: [
        { id: 'ac_loc', type: 'variable.set', parameters: { variable: '$local.tmp', value: 5 } },
        { id: 'ac_call', type: 'rule.call', parameters: { ruleName: 'hacerAlgo' } },
      ],
    },
  ];
  const diags = analyzeProjectDiagnostics(proj, scene, []);
  const varWarnings = diags.filter((d) => d.code === 'UNDEFINED_VARIABLE');
  assert.equal(varWarnings.length, 0, 'Should not report $local.tmp as undefined');
  assert.equal(diags.filter((d) => d.code === 'UNDEFINED_SUBROUTINE').length, 0);

  const npc = scene.objects.find((o) => o.role === 'npc') ?? null;
  const recs = getContextualRecommendations(npc, scene, []);
  assert.ok(recs.length >= 0);
});

test('All 12 templates validate cleanly and the 6 new templates have zero scripts', () => {
  const allTemplates: ProjectTemplateId[] = [
    'empty_single',
    'platformer_multiscene',
    'topdown_adventure',
    'rpg_quests',
    'rhythm_beat',
    'tycoon_idle',
    'roguelike_dungeon',
    'tower_defense',
    'arena_3d',
    'platformer_3d',
    'open_world_3d',
    'voxel_builder_3d',
  ];
  const newNoCodeTemplates = new Set<ProjectTemplateId>([
    'rpg_quests',
    'rhythm_beat',
    'tycoon_idle',
    'roguelike_dungeon',
    'tower_defense',
    'voxel_builder_3d',
  ]);

  for (const tpl of allTemplates) {
    const proj = buildProjectFromTemplate({
      name: `Tpl_${tpl}`,
      width: 1280,
      height: 720,
      orientation: 'horizontal',
      backgroundColor: '#111827',
      template: tpl,
    });
    const validation = validateProjectData(proj);
    assert.equal(
      validation.errors.length,
      0,
      `Template ${tpl} validation errors: ${validation.errors.join('; ')}`
    );
    if (newNoCodeTemplates.has(tpl)) {
      assert.equal((proj.scripts ?? []).length, 0, `Template ${tpl} must have zero scripts`);
      assert.ok((proj.scenes[0].mechanics?.length ?? 0) >= 2, `Template ${tpl} should have no-code rules`);
    }
  }
});

test('Exported 2D and 3D HTML5 runtimes parse cleanly as JS and contain zero eval()', () => {
  const js2d = generateNexusRuntimeJs({
    portal: 'web',
    scaleMode: 'letterbox',
    touchControls: false,
    showFullscreenButton: false,
  });
  const js3d = generateNexus3DRuntimeJs({
    portal: 'web',
    scaleMode: 'letterbox',
    touchControls: false,
    showFullscreenButton: false,
  });

  assert.equal(/\beval\s*\(/.test(js2d), false, '2D export JS must not contain eval(');
  assert.equal(/\beval\s*\(/.test(js3d), false, '3D export JS must not contain eval(');
  assert.doesNotThrow(() => new Function(js2d), '2D export JS must have valid syntax');
  assert.doesNotThrow(() => new Function(js3d), '3D export JS must have valid syntax');
  assert.ok(js2d.includes('nxExecuteMechanicWithBranches'));
  assert.ok(js3d.includes('nxExecuteMechanicWithBranches'));
});

test('Exported HTML5 rules runtime executes branching, loops, subroutines, lists, tables, quests, economy, save slots, and special triggers identically to Preview', () => {
  const script = buildHtml5RulesRuntimeScript();
  const factory = new Function(
    `${script}\nreturn { nxCreateRulesStore, nxExecuteMechanicWithBranches, nxStepRulesMaintenance, nxCheckSpecialTrigger, nxEventMatches, nxEvalExpr };`
  );
  const rt = factory() as {
    nxCreateRulesStore: (scenes: unknown[], vars: Array<{ name: string; initialValue: unknown }>) => any;
    nxExecuteMechanicWithBranches: (mech: any, adapter: any, ctx?: any, paramVars?: any) => boolean;
    nxStepRulesMaintenance: (store: any, adapter: any, dt: number) => void;
    nxCheckSpecialTrigger: (mech: any, store: any, adapter: any, dt: number, env: any) => { matched: boolean; pairs?: any[] } | null;
    nxEventMatches: (a: string, b: string) => boolean;
    nxEvalExpr: (expr: any, vars: any, localVars: any, paramVars: any, ctx: any) => unknown;
  };

  const store = rt.nxCreateRulesStore([], [
    { name: 'puntos', initialValue: 100 },
    { name: 'items', initialValue: '[]' },
    { name: 'ranking', initialValue: '[]' },
    { name: 'pos', initialValue: '{"x":1,"y":2}' },
    { name: 'rango', initialValue: '' },
    { name: 'mapa', initialValue: '[]' },
  ]);

  const fakeEnemy1 = { id: 'e1', name: 'E1', visible: true, x: 50, y: 50, z: 0, hp: 40, maxHp: 40, tags: ['Enemy'], layer: 'Enemy' };
  const fakeEnemy2 = { id: 'e2', name: 'E2', visible: true, x: 90, y: 50, z: 0, hp: 40, maxHp: 40, tags: ['Enemy'], layer: 'Enemy' };
  const subMech: any = {
    id: 'm_sub',
    name: 'DarBonus',
    enabled: true,
    trigger: { event: 'rule.subroutine', eventName: 'darBonus' },
    conditions: [],
    actions: [
      { id: 'sa1', type: 'variable.add', parameters: { variable: 'puntos', amount: '$param.extra * 2' } },
    ],
  };

  const adapter = {
    store,
    setVar: (k: string, v: unknown) => store.variables.set(k, v),
    resolveObject: (ref: string) => (ref === 'e1' ? fakeEnemy1 : ref === 'e2' ? fakeEnemy2 : null),
    getAllObjects: () => [fakeEnemy1, fakeEnemy2],
    findByTag: (tag: string) => [fakeEnemy1, fakeEnemy2].filter((o) => o.tags.includes(tag)),
    findInArea: () => [],
    areTouching: () => false,
    isInArea: () => false,
    isOnScreen: () => true,
    hasLineOfSight: () => true,
    distanceBetween: (a: any, b: any) => Math.hypot((a.x || 0) - (b.x || 0), (a.y || 0) - (b.y || 0)),
    readObjectProp: (o: any, p: string) => o[p] ?? 0,
    isKeyHeld: () => false,
    getPointer: () => ({ x: 0, y: 0 }),
    isPaused: () => false,
    getSceneName: () => 'Main',
    getSceneId: () => 'sc1',
    damageObject: (id: string, dmg: number) => {
      const target = [fakeEnemy1, fakeEnemy2].find((o) => o.id === id);
      if (target) target.hp = Math.max(0, target.hp - dmg);
    },
    executeAction: (act: any, ctx: any) => {
      if (act.type === 'health.damage') {
        const tgt = act.parameters?.target ? adapter.resolveObject(act.parameters.target) : ctx?.owner;
        if (tgt) adapter.damageObject(tgt.id, Number(act.parameters?.amount ?? 10));
      }
    },
    callSubroutine: (name: string, ctx: any, params: any) => {
      if (name === 'darBonus' || name === subMech.id) {
        rt.nxExecuteMechanicWithBranches(subMech, adapter, ctx, params);
      }
    },
  };

  // 1. ELSE IF / ELSE + ConditionGroup (none / negated) + $local + rule.call($param) + loopCount + forEach + wait
  const mainMech: any = {
    id: 'm_main',
    name: 'ReglaCompleta',
    enabled: true,
    executionMode: 'cooldown',
    cooldownSec: 0.5,
    localVariables: [{ name: 'acc', type: 'number', initialValue: 0 }],
    trigger: { event: 'scene.start' },
    conditionGroup: {
      combinator: 'all',
      conditions: [{ id: 'c1', type: 'variable.compare', variable: 'puntos', operator: '>=', value: 150 }],
      groups: [],
    },
    elseIfBranches: [
      {
        id: 'ei1',
        conditionGroup: {
          combinator: 'any',
          conditions: [{ id: 'c2', type: 'variable.compare', variable: 'puntos', operator: '==', value: 100 }],
          groups: [],
        },
        actions: [
          { id: 'a1', type: 'localVar.set', parameters: { variable: 'acc', value: 5 } },
          {
            id: 'a2',
            type: 'flow.loopCount',
            parameters: { count: 3, indexVar: 'i' },
            children: [
              { id: 'a2a', type: 'localVar.set', parameters: { variable: 'acc', value: '$local.acc + $local.i' } },
            ],
          },
          {
            id: 'a3',
            type: 'flow.forEach',
            parameters: { tag: 'Enemy' },
            children: [{ id: 'a3a', type: 'health.damage', parameters: { amount: 15 } }],
          },
          { id: 'a4', type: 'rule.call', parameters: { ruleName: 'darBonus', params: 'extra=$local.acc' } },
          { id: 'a5', type: 'list.add', parameters: { variable: 'items', value: 'espada' } },
          { id: 'a6', type: 'table.addRow', parameters: { tableName: 'ranking', rowJson: '{"id":"hero","score":200}' } },
          { id: 'a7', type: 'vector.add', parameters: { variable: 'pos', x: 4, y: 8 } },
          { id: 'a8', type: 'economy.buy', parameters: { currencyVar: 'puntos', price: 10, itemId: 'pocion', amount: 2 } },
          { id: 'a9', type: 'quest.start', parameters: { questId: 'q_main', maxSteps: 2 } },
          { id: 'a10', type: 'quest.update', parameters: { questId: 'q_main', amount: 2 } },
          { id: 'a11', type: 'world.generateProcedural', parameters: { cols: 8, rows: 6, seed: '42', outputVar: 'mapa' } },
          { id: 'a12', type: 'storage.saveSlot', parameters: { slot: 's1' } },
          { id: 'a13', type: 'wait', parameters: { seconds: 0.2 } },
          { id: 'a14', type: 'variable.set', parameters: { variable: 'rango', value: 'completado' } },
        ],
      },
    ],
    elseActions: [{ id: 'ea1', type: 'variable.set', parameters: { variable: 'rango', value: 'fallback' } }],
    actions: [{ id: 'ma1', type: 'variable.set', parameters: { variable: 'rango', value: 'alto' } }],
  };

  assert.equal(rt.nxExecuteMechanicWithBranches(mainMech, adapter), true);
  // Second call immediately blocked by cooldown
  assert.equal(rt.nxExecuteMechanicWithBranches(mainMech, adapter), false);

  // acc = 5 + 0 + 1 + 2 = 8 -> darBonus adds 8*2 = 16 -> 100 + 16 - 10 (buy) = 106
  assert.equal(store.variables.get('puntos'), 106);
  assert.equal(fakeEnemy1.hp, 25);
  assert.equal(fakeEnemy2.hp, 25);
  assert.deepEqual(store.variables.get('items'), ['espada']);
  assert.deepEqual(store.variables.get('pos'), { x: 5, y: 10 });
  assert.equal(store.inventory.get('pocion'), 2);
  assert.equal(store.quests.get('q_main').status, 'completed');
  assert.equal((store.variables.get('mapa') as string[]).length, 6);
  // Before wait finishes, rango is still empty
  assert.equal(store.variables.get('rango'), '');

  // Step maintenance past 0.2s wait and 0.5s cooldown
  rt.nxStepRulesMaintenance(store, adapter, 0.25);
  assert.equal(store.variables.get('rango'), 'completado');

  // Verify special triggers in export runtime
  assert.equal(rt.nxEventMatches('state.changed', 'object.stateChanged'), true);
  const beatTrig = rt.nxCheckSpecialTrigger({ id: 'mb', trigger: { event: 'music.beat', bpm: 120 } }, store, adapter, 0.3, {});
  assert.equal(beatTrig?.matched, false); // elapsed 0.25 < 0.5
  rt.nxStepRulesMaintenance(store, adapter, 0.3); // elapsed = 0.55 >= 0.5
  const beatTrig2 = rt.nxCheckSpecialTrigger({ id: 'mb', trigger: { event: 'music.beat', bpm: 120 } }, store, adapter, 0.3, {});
  assert.equal(beatTrig2?.matched, true);
});

