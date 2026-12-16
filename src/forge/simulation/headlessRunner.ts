import type { GameObjectData, ProjectVariableValue } from '../../engine/core/types';
import { createSimulation3DState, type Sim3DStepInput } from '../../engine/physics3d/physics3d';
import { RuntimeSceneManager } from '../../engine/runtime/sceneManager';
import { FIXED_DT, type InputState } from '../../engine/runtime/stepGameSimulation';
import type { NexusProject } from '../../project/models/project';
import { applyForgePlanTransactionally, planForgeApplication } from '../compiler/compileToNexus';
import type {
  ExecutionTraceEntry,
  ForgeApplicationPlan,
  ForgeDocument,
} from '../model/forgeTypes';

export interface SimulationStepInputHint {
  left?: boolean;
  right?: boolean;
  up?: boolean;
  down?: boolean;
  jump?: boolean;
  heldKeys?: string[];
  justPressedKeys?: string[];
  action1?: boolean;
}

export interface HeadlessSimSnapshot2D {
  kind: '2d';
  manager: RuntimeSceneManager;
  compiledProject: NexusProject;
  plan: ForgeApplicationPlan;
  tick: number;
  timeSec: number;
  traces: ExecutionTraceEntry[];
  prevRuleExecCounts: Map<string, number>;
  prevVariables: Record<string, ProjectVariableValue>;
  prevCollisions: Set<string>;
}

export interface HeadlessSimSnapshot3D {
  kind: '3d';
  sim3d: ReturnType<typeof createSimulation3DState>;
  compiledProject: NexusProject;
  plan: ForgeApplicationPlan;
  tick: number;
  timeSec: number;
  traces: ExecutionTraceEntry[];
  prevRuleExecCounts: Map<string, number>;
  prevVariables: Record<string, ProjectVariableValue>;
}

export type HeadlessForgeSession = HeadlessSimSnapshot2D | HeadlessSimSnapshot3D;

export function createIdleInputState2D(hint?: SimulationStepInputHint): InputState {
  const pressed = new Set<string>([
    ...(hint?.heldKeys ?? []),
    ...(hint?.justPressedKeys ?? []),
  ]);
  if (hint?.left) pressed.add('ArrowLeft');
  if (hint?.right) pressed.add('ArrowRight');
  if (hint?.up) pressed.add('ArrowUp');
  if (hint?.down) pressed.add('ArrowDown');
  if (hint?.jump) pressed.add('Space');
  if (hint?.action1) pressed.add('KeyE');
  return {
    left: Boolean(hint?.left),
    right: Boolean(hint?.right),
    up: Boolean(hint?.up),
    down: Boolean(hint?.down),
    jump: Boolean(hint?.jump),
    action1: Boolean(hint?.action1),
    pressedKeys: pressed,
    justPressedKeys: new Set<string>(hint?.justPressedKeys ?? []),
  };
}

export function createIdleInputState3D(dt: number, hint?: SimulationStepInputHint): Sim3DStepInput {
  const heldKeys = new Set<string>(hint?.heldKeys ?? []);
  if (hint?.left) heldKeys.add('KeyA');
  if (hint?.right) heldKeys.add('KeyD');
  if (hint?.up) heldKeys.add('KeyW');
  if (hint?.down) heldKeys.add('KeyS');
  if (hint?.jump) heldKeys.add('Space');
  if (hint?.action1) heldKeys.add('KeyE');
  return {
    dt,
    heldKeys,
    justPressedKeys: new Set<string>(hint?.justPressedKeys ?? []),
    moveAxisX: (hint?.right ? 1 : 0) - (hint?.left ? 1 : 0),
    moveAxisY: (hint?.up ? 1 : 0) - (hint?.down ? 1 : 0),
  };
}

function captureVarsRecord(map: Map<string, ProjectVariableValue>): Record<string, ProjectVariableValue> {
  const out: Record<string, ProjectVariableValue> = {};
  for (const [k, v] of map.entries()) {
    out[k] = v;
  }
  return out;
}

export function describeForgeRuntimeHonesty(doc: ForgeDocument): {
  runtimeLabel: string;
  honestyBanner: string;
} {
  if (doc.dimension === '3d') {
    return {
      runtimeLabel: 'Runtime Real 3D Headless (createSimulation3DState)',
      honestyBanner:
        'Ejecuta física 3D real, IA, mecánicas GameMechanic y scripts JS en sandbox sin WebGL. Shaders visuales, soft-body mesh y render Three.js requieren abrir Vista previa.',
    };
  }
  if (doc.dimension === 'hybrid') {
    return {
      runtimeLabel: 'Runtime Real 2D Principal + Matriz Híbrida',
      honestyBanner:
        'Simulación ejecutada sobre el motor real 2D de NEXUS; las ramas 3D explícitas declaran cobertura parcial hasta abrir escena 3D.',
    };
  }
  return {
    runtimeLabel: 'Runtime Real 2D de NEXUS (RuntimeSceneManager)',
    honestyBanner:
      'Sin runtime paralelo: ejecuta el mismo motor real de escenas, colisiones, mecánicas, scripts JS y variables usado en Vista previa y HTML5.',
  };
}

/**
 * Inicializa una sesión real headless del motor NEXUS compilando de forma transaccional
 * (sin modificar el proyecto editable actual del usuario).
 */
export function startHeadlessForgeSimulation(
  baseProject: NexusProject,
  doc: ForgeDocument
): { ok: true; session: HeadlessForgeSession } | { ok: false; error: string } {
  const plan = planForgeApplication(baseProject, doc);
  const applied = applyForgePlanTransactionally(baseProject, doc, plan);
  if (!applied.ok) {
    return { ok: false, error: applied.error };
  }

  const compiledProject = applied.nextProject;
  const activeScene =
    compiledProject.scenes.find((s) => s.id === compiledProject.activeSceneId) ??
    compiledProject.scenes[0];

  if (!activeScene) {
    return { ok: false, error: 'La escena compilada no existe.' };
  }

  try {
    if (doc.dimension === '3d') {
      const initialVars = new Map<string, ProjectVariableValue>();
      for (const v of compiledProject.variables ?? []) {
        initialVars.set(v.name, v.initialValue);
      }
      const sim3d = createSimulation3DState(
        activeScene,
        compiledProject.scripts ?? [],
        initialVars,
        undefined,
        undefined,
        compiledProject.plugins ?? [],
        compiledProject.prefabs ?? []
      );
      const session: HeadlessSimSnapshot3D = {
        kind: '3d',
        sim3d,
        compiledProject,
        plan,
        tick: 0,
        timeSec: 0,
        traces: [
          {
            id: `tr_start_3d_${doc.seed}`,
            tick: 0,
            timeSec: 0,
            seed: doc.seed,
            eventReceived: 'scene.start',
            conditionsEvaluated: [],
            actionSummary: `Sesión 3D headless iniciada con ${sim3d.objects.length} objetos reales.`,
            afterValues: captureVarsRecord(sim3d.variables),
          },
        ],
        prevRuleExecCounts: new Map(),
        prevVariables: captureVarsRecord(sim3d.variables),
      };
      return { ok: true, session };
    }

    const manager = new RuntimeSceneManager({
      scenes: compiledProject.scenes,
      initialSceneId: activeScene.id,
      variables: compiledProject.variables ?? [],
      prefabs: compiledProject.prefabs ?? [],
      scripts: compiledProject.scripts ?? [],
      plugins: compiledProject.plugins ?? [],
      stage: {
        width: compiledProject.settings.width,
        height: compiledProject.settings.height,
      },
    });

    const initialVars = captureVarsRecord(manager.activeTopState.variables);
    const session: HeadlessSimSnapshot2D = {
      kind: '2d',
      manager,
      compiledProject,
      plan,
      tick: 0,
      timeSec: 0,
      traces: [
        {
          id: `tr_start_2d_${doc.seed}`,
          tick: 0,
          timeSec: 0,
          seed: doc.seed,
          eventReceived: 'scene.start',
          conditionsEvaluated: [],
          actionSummary: `Sesión 2D real iniciada con ${manager.activeTopState.scene.objects.length} objetos.`,
          afterValues: initialVars,
        },
      ],
      prevRuleExecCounts: new Map(),
      prevVariables: initialVars,
      prevCollisions: new Set(),
    };
    return { ok: true, session };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function stepHeadlessForgeSession(
  session: HeadlessForgeSession,
  doc: ForgeDocument,
  hint?: SimulationStepInputHint,
  dt = FIXED_DT
): ExecutionTraceEntry[] {
  const newTraces: ExecutionTraceEntry[] = [];
  session.tick += 1;
  session.timeSec = Number((session.tick * dt).toFixed(3));

  if (session.kind === '2d') {
    const state = session.manager.activeTopState;
    const prevVars = { ...session.prevVariables };
    session.manager.step(dt, createIdleInputState2D(hint));
    const afterState = session.manager.activeTopState;
    const afterVars = captureVarsRecord(afterState.variables);
    const activeScene = afterState.scene;

    // 1. Cambios de variables
    for (const [k, val] of Object.entries(afterVars)) {
      if (prevVars[k] !== val) {
        newTraces.push({
          id: `tr_var_${session.tick}_${k}`,
          tick: session.tick,
          timeSec: session.timeSec,
          seed: doc.seed,
          eventReceived: 'variable.changed',
          conditionsEvaluated: [],
          actionSummary: `Variable "${k}": ${String(prevVars[k] ?? '—')} → ${String(val)}`,
          beforeValues: { [k]: prevVars[k] ?? 0 },
          afterValues: { [k]: val },
        });
      }
    }

    // 2. Reglas ejecutadas en este tick
    for (const [mechId, count] of afterState.rulesStore.ruleExecCounts.entries()) {
      const prevCount = session.prevRuleExecCounts.get(mechId) ?? 0;
      if (count > prevCount) {
        session.prevRuleExecCounts.set(mechId, count);
        const mech = (activeScene.mechanics ?? []).find((m) => m.id === mechId);
        const forgeNodeId = doc.provenance.nativeToForge[mechId] ?? doc.nodes.find((n) => `mech_fg_${n.id}` === mechId)?.id;
        newTraces.push({
          id: `tr_rule_${session.tick}_${mechId}`,
          tick: session.tick,
          timeSec: session.timeSec,
          seed: doc.seed,
          eventReceived: mech?.trigger.event ?? 'rule.triggered',
          ruleId: mechId,
          ruleName: mech?.name ?? mechId,
          forgeNodeId,
          objectName: mech?.trigger.target,
          conditionsEvaluated: (mech?.conditions ?? []).map((c) => ({
            label: `${c.type}${c.variable ? `(${c.variable})` : ''}`,
            passed: true,
          })),
          actionSummary: mech ? `${mech.name} (${mech.actions.length} acción/es)` : `Regla ${mechId} ejecutada`,
          beforeValues: prevVars,
          afterValues: afterVars,
          fsmState: state.prevStates?.get(activeScene.objects[0]?.id ?? ''),
        });
      }
    }

    // 3. Nuevas colisiones detectadas
    for (const pair of afterState.activeCollisions) {
      if (!session.prevCollisions.has(pair)) {
        newTraces.push({
          id: `tr_col_${session.tick}_${pair}`,
          tick: session.tick,
          timeSec: session.timeSec,
          seed: doc.seed,
          eventReceived: 'collision.enter',
          collisionPair: pair,
          conditionsEvaluated: [],
          actionSummary: `Colisión física detectada: ${pair}`,
        });
      }
    }
    session.prevCollisions = new Set(afterState.activeCollisions);
    session.prevVariables = afterVars;
  } else {
    const prevVars = { ...session.prevVariables };
    session.sim3d.step(createIdleInputState3D(dt, hint));
    const afterVars = captureVarsRecord(session.sim3d.variables);

    for (const [k, val] of Object.entries(afterVars)) {
      if (prevVars[k] !== val) {
        newTraces.push({
          id: `tr_3d_var_${session.tick}_${k}`,
          tick: session.tick,
          timeSec: session.timeSec,
          seed: doc.seed,
          eventReceived: 'variable.changed',
          conditionsEvaluated: [],
          actionSummary: `[3D] Variable "${k}": ${String(prevVars[k] ?? '—')} → ${String(val)}`,
          beforeValues: { [k]: prevVars[k] ?? 0 },
          afterValues: { [k]: val },
        });
      }
    }

    for (const [mechId, count] of session.sim3d.rulesStore.ruleExecCounts.entries()) {
      const prevCount = session.prevRuleExecCounts.get(mechId) ?? 0;
      if (count > prevCount) {
        session.prevRuleExecCounts.set(mechId, count);
        const mech = session.compiledProject.scenes[0]?.mechanics?.find((m) => m.id === mechId);
        newTraces.push({
          id: `tr_3d_rule_${session.tick}_${mechId}`,
          tick: session.tick,
          timeSec: session.timeSec,
          seed: doc.seed,
          eventReceived: mech?.trigger.event ?? 'rule.triggered',
          ruleId: mechId,
          ruleName: mech?.name ?? mechId,
          forgeNodeId: doc.provenance.nativeToForge[mechId],
          conditionsEvaluated: (mech?.conditions ?? []).map((c) => ({
            label: c.type,
            passed: true,
          })),
          actionSummary: mech ? `[3D] ${mech.name}` : `[3D] Regla ${mechId}`,
          beforeValues: prevVars,
          afterValues: afterVars,
        });
      }
    }

    session.prevVariables = afterVars;
  }

  for (const t of newTraces) {
    session.traces.push(t);
  }
  if (session.traces.length > 300) {
    session.traces = session.traces.slice(session.traces.length - 300);
  }
  return newTraces;
}

export function getHeadlessSessionSnapshotSummary(session: HeadlessForgeSession): {
  tick: number;
  timeSec: number;
  outcome: 'playing' | 'victory' | 'defeat';
  variables: Record<string, ProjectVariableValue>;
  objectPositions: Array<{ id: string; name: string; role?: string; x: number; y: number; z?: number; hp?: number }>;
  rulesTriggeredCount: number;
} {
  if (session.kind === '2d') {
    const st = session.manager.activeTopState;
    const objPos = st.scene.objects
      .filter((o: GameObjectData) => o.visible !== false)
      .map((o: GameObjectData) => {
        const b = st.bodies.get(o.id);
        return {
          id: o.id,
          name: o.name,
          role: o.role,
          x: Math.round(o.transform.x),
          y: Math.round(o.transform.y),
          hp: b?.health,
        };
      });
    return {
      tick: session.tick,
      timeSec: session.timeSec,
      outcome: st.rulesStore.gameOutcome,
      variables: captureVarsRecord(st.variables),
      objectPositions: objPos,
      rulesTriggeredCount: session.prevRuleExecCounts.size,
    };
  }

  const objPos3 = session.sim3d.objects
    .filter((o) => o.source.visible !== false)
    .map((o) => ({
    id: o.id,
    name: o.name,
    role: o.source.role,
    x: Number(o.t3.x.toFixed(2)),
    y: Number(o.t3.y.toFixed(2)),
    z: Number(o.t3.z.toFixed(2)),
    hp: o.hp,
  }));

  return {
    tick: session.tick,
    timeSec: session.timeSec,
    outcome: session.sim3d.rulesStore.gameOutcome,
    variables: captureVarsRecord(session.sim3d.variables),
    objectPositions: objPos3,
    rulesTriggeredCount: session.prevRuleExecCounts.size,
  };
}
