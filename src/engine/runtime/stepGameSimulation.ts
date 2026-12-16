import type { NexusPluginPackage, NexusScriptAsset, PrefabDefinition } from '../../project/models/project';
import { compileRuntimePlugins, type CompiledRuntimePlugin } from '../../plugins/pluginSystem';
import { createId } from '../../utils/id';
import { getWorldTransform, stageDeltaToParentLocal } from '../core/math';
import { stepSmartCamera2D } from '../camera/smartCamera2d';
import { planFixedStepPacing } from './framePacing';
import {
  evaluateSequenceAtTime,
  normalizeSequenceTime,
  type SequencePlaybackState,
  type SequencerCameraPose,
} from '../animation/sequencer';
import { buildGridNav2D, findPath2D, hasLineOfSight2D, type GridNav2D } from '../ai2d/gridPathfinding2d';
import {
  resolvePlatformerConfig,
  resolveTopDownConfig,
  moveTowards,
} from '../physics/characterController2d';
import {
  canLayersCollide,
  computeWorldColliderMTV,
  getWorldColliders,
  shouldObjectActAsSolid2D,
  worldCollidersOverlap,
  type WorldCollider,
} from '../physics/collision2d';
import type {
  ActionDefinition,
  AnimDirection8,
  GameMechanic,
  GameObjectData,
  I18nLocale,
  ParticleBurstVisual,
  ProjectVariable,
  ProjectVariableValue,
  SceneData,
  SceneTransitionType,
  StageResolution,
} from '../core/types';
import { getTileCollisionKind } from '../tilemap/autotile2d';
import {
  applyDamageToObject,
  applyObjectTweens,
  cloneTemplateObject,
  emitParticlesFromConfig,
  getParticlePresetDefaults,
  stepEmitterParticles,
  stepExtendedObjectBehavior,
  type RuntimeParticle,
} from './behaviorRuntime';
import { evaluateNumericExpression, type VariableMap } from './expressionEvaluator';
import {
  compileNexusScript,
  type CompiledScriptEntry,
  type NexusObjectHandle,
  type NexusScriptAPI,
} from '../scripting/scriptRuntime';
import { stepAnimationFSM } from './animFsmEvaluator';
import { getBehaviorEntry } from '../components/behaviorRegistry';
import { PersistenceStore } from '../wiring/persistenceStore';
import { PortalBridge } from '../wiring/portalBridge';
import { EngineWiringSystem } from '../wiring/wiringEngine';
import { isObjectEffectivelyVisible } from './visibilityHibernation';
import {
  createRulesRuntimeStore,
  executeActionListWithAdapter,
  executeMechanicWithBranches,
  stepRulesRuntimeMaintenance,
  type RuleObjectSnapshot,
  type RuleRuntimeAdapter,
  type RulesRuntimeStore,
  type RuleTriggerDispatch,
} from './rulesRuntime';

export const FIXED_DT = 1 / 60;

export interface InputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  jump: boolean;
  axisX?: number;
  axisY?: number;
  action1?: boolean;
  action2?: boolean;
  pointerX?: number;
  pointerY?: number;
  pressedKeys?: Set<string> | string[];
  justPressedKeys?: Set<string> | string[];
  pointerDown?: boolean;
  pointerJustPressed?: boolean;
  pointerJustReleased?: boolean;
  swipeDir?: 'left' | 'right' | 'up' | 'down' | null;
  mouseRightJustPressed?: boolean;
  mouseDoubleClicked?: boolean;
  wheelDeltaY?: number;
  touchCount?: number;
  pinchScale?: number;
  tilt?: { alpha: number; beta: number; gamma: number };
  deviceShaken?: boolean;
  typedText?: string;
  gamepadButtons?: boolean[];
  gamepadAxes?: number[];
  gamepadConnected?: boolean;
  windowFocused?: boolean;
  windowResized?: boolean;
  deviceKind?: 'pc' | 'mobile' | 'touch';
  orientation?: 'landscape' | 'portrait';
  dragState?: 'start' | 'move' | 'end' | null;
  justLongPressed?: boolean;
  justDoubleTapped?: boolean;
}

export interface BodyPhysicsState {
  vx: number;
  vy: number;
  ax: number;
  ay: number;
  grounded: boolean;
  wasGrounded?: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
  jumpsUsed: number;
  originX: number;
  originY: number;
  patrolPhase: number;
  waypointIndex: number;
  waypointForward?: boolean;
  customInitialized?: boolean;
  health: number;
  maxHealth: number;
  invulnerableTimer: number;
  lifetimeRemaining?: number;
}

export interface PendingSoundEvent {
  kind: 'asset' | 'synth' | 'setVolume' | 'musicPlay' | 'musicStop' | 'stopAll';
  assetId?: string;
  preset?: 'coin' | 'jump' | 'hit' | 'powerup' | 'step' | 'win';
  channel: 'music' | 'sfx' | 'ui';
  volume?: number;
  pitch?: number;
  loop?: boolean;
  keepIfSame?: boolean;
  setChannel?: 'master' | 'music' | 'sfx' | 'ui';
  spatialX?: number;
  spatialY?: number;
}

export interface PendingWaitAction {
  remainingSec: number;
  actions: ActionDefinition[];
  mechId: string;
  ownerId?: string;
  otherId?: string;
}

export interface PendingSceneCommand {
  kind: 'load' | 'overlay' | 'pop' | 'restart' | 'nextLevel';
  sceneId?: string;
  transition?: SceneTransitionType;
}

export interface LeaderboardEntry {
  name: string;
  score: number;
  date: number;
}

export interface StorageAdapter {
  get: (key: string) => string | null;
  set: (key: string, value: string) => void;
}

export interface ScreenFlashEffect {
  color: string;
  alpha: number;
  duration: number;
  age: number;
}

export interface SimulationState {
  scene: SceneData;
  elapsed: number;
  accumulator: number;
  score: number;
  bodies: Map<string, BodyPhysicsState>;
  variables: VariableMap;
  prevVariables: VariableMap;
  initialVarDefaults?: Map<string, ProjectVariableValue>;
  persistentVarNames: Set<string>;
  storageAdapter?: StorageAdapter;
  leaderboard: LeaderboardEntry[];
  sceneStarted: boolean;
  activeCollisions: Set<string>;
  activeTriggers: Set<string>;
  activeAreas?: Set<string>;
  prevInput: InputState;
  prevGrounded?: Map<string, boolean>;
  prevHealth?: Map<string, number>;
  prevOnScreen?: Set<string>;
  prevStates?: Map<string, string>;
  prevWindowFocused?: boolean;
  prevGamepadConnected?: boolean;
  rulesStore: RulesRuntimeStore;
  timerAccumulators: Map<string, number>;
  runtimeTimers: Map<string, number>;
  soundQueue: PendingSoundEvent[];
  particles: ParticleBurstVisual[];
  emitterParticles: RuntimeParticle[];
  screenFlash: ScreenFlashEffect | null;
  flashTimers: Map<string, { color: string; remaining: number }>;
  visualSquash: Map<string, { sx: number; sy: number }>;
  tweenStates: Map<string, { elapsed: number; playing: boolean }>;
  sequenceStates?: Map<string, SequencePlaybackState>;
  shakeTimeRemaining: number;
  shakeIntensity: number;
  runtimeLogs: string[];
  clickedObjectIds: string[];
  hoveredObjectId: string | null;
  emittedEvents: string[];
  portalEventsQueue: Array<'adClosed' | 'rewarded'>;
  countdownZeroQueue: string[];
  pendingWaits: PendingWaitAction[];
  pendingSceneCommand: PendingSceneCommand | null;
  pendingPauseToggle: boolean;
  paused: boolean;
  checkpoint: { x: number; y: number } | null;
  cameraPos: { x: number; y: number };
  prefabMap: Map<string, PrefabDefinition>;
  stage: StageResolution;
  compiledScripts?: Map<string, CompiledScriptEntry>;
  compiledPlugins?: CompiledRuntimePlugin[];
  pluginsStarted?: boolean;
  scriptObjectData?: Map<string, Record<string, unknown>>;
  startedScriptBindings?: Set<string>;
  scriptActivePairs?: Set<string>;
  loggedScriptErrors?: Set<string>;
  scriptTweens?: Array<{
    targetId: string;
    elapsed: number;
    duration: number;
    from: Record<string, number>;
    to: Record<string, number>;
  }>;
  pendingUiCommands?: Array<{ op: 'open' | 'close' | 'toggle'; target: string }>;
  dynamicToasts?: Array<{ id: string; text: string; remaining: number }>;
  dynamicWidgets?: Array<{
    id: string;
    html: string;
    x: number;
    y: number;
    width?: number;
    height?: number;
    css?: string;
    style?: Record<string, string>;
    visible: boolean;
  }>;
  wiringSys?: EngineWiringSystem;
  cameraFollowOverrideId?: string | null;
  cameraScriptLocked?: boolean;
  pendingDialogueId?: string | null;
  pendingLocale?: I18nLocale | null;
  tileDamageZones?: Array<{ left: number; right: number; top: number; bottom: number; dps: number }>;
}

type SolidBox = WorldCollider;

function getHealthComponent(obj: GameObjectData) {
  return obj.components.find(
    (c) => c.enabled && (c.type === 'health' || c.type === 'combat.health_system')
  );
}

function createBodyForObject(obj: GameObjectData): BodyPhysicsState {
  const healthComp = getHealthComponent(obj);
  const destructible = obj.components.find(
    (c) => c.enabled && c.type === 'arcade.destructible'
  );
  const projComp = obj.components.find((c) => c.enabled && c.type === 'projectile');
  const maxHealth = Number(
    healthComp?.config.maxHealth ??
      healthComp?.config.maxHp ??
      destructible?.config.hitsToBreak ??
      100
  );
  const currentHealth = Number(
    healthComp?.config.currentHealth ?? healthComp?.config.currentHp ?? maxHealth
  );
  const lifetime = projComp?.config.lifetime ?? projComp?.config.lifetimeSec;
  return {
    vx: projComp ? Number(projComp.config.vx ?? 360) : 0,
    vy: projComp ? Number(projComp.config.vy ?? 0) : 0,
    ax: 0,
    ay: 0,
    grounded: false,
    wasGrounded: false,
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    jumpsUsed: 0,
    originX: obj.transform.x,
    originY: obj.transform.y,
    patrolPhase: 0,
    waypointIndex: 0,
    waypointForward: true,
    health: currentHealth,
    maxHealth,
    invulnerableTimer: 0,
    lifetimeRemaining: projComp ? Number(lifetime ?? 2.5) : undefined,
  };
}

function collectSolidBoxes(
  objects: GameObjectData[],
  objectMap: Map<string, GameObjectData>,
  damageZones?: Array<{ left: number; right: number; top: number; bottom: number; dps: number }>
): SolidBox[] {
  const boxes: SolidBox[] = [];
  for (const obj of objects) {
    if (!isObjectEffectivelyVisible(obj, objectMap)) continue;
    const hasSolid = obj.components.some((c) => c.enabled && c.type === 'solid');
    if (!shouldObjectActAsSolid2D(obj)) continue;

    if (obj.type === 'tilemap' && obj.tilemap && hasSolid) {
      const tm = obj.tilemap;
      const sx = obj.transform.scaleX;
      const sy = obj.transform.scaleY;
      const originX = obj.transform.x - tm.cols * tm.tileWidth * sx * obj.transform.anchorX;
      const originY = obj.transform.y - tm.rows * tm.tileHeight * sy * obj.transform.anchorY;
      const tw = tm.tileWidth * sx;
      const th = tm.tileHeight * sy;
      for (const [key, tileIdx] of Object.entries(tm.cells)) {
        const [cs, rs] = key.split(',');
        const col = Number(cs);
        const row = Number(rs);
        if (!Number.isFinite(col) || !Number.isFinite(row)) continue;
        const tileMeta = getTileCollisionKind(tm, Number(tileIdx));
        if (tileMeta.kind === 'none') continue;
        const left = originX + col * tw;
        const top = originY + row * th;
        if (tileMeta.kind === 'damage') {
          damageZones?.push({
            left,
            right: left + tw,
            top,
            bottom: top + th,
            dps: tileMeta.damagePerSec,
          });
          continue;
        }
        boxes.push({
          kind: 'box',
          objectId: obj.id,
          colliderId: `tile_${col}_${row}`,
          isSensor: false,
          left,
          right: left + tw,
          top,
          bottom: top + th,
          cx: left + tw * 0.5,
          cy: top + th * 0.5,
          layer: obj.layer ?? 'Ground',
          oneWay: tileMeta.kind === 'one_way',
        });
      }
    } else {
      const cols = getWorldColliders(obj, objectMap);
      for (const c of cols) {
        if (c.isSensor) continue;
        boxes.push(c);
      }
    }
  }
  return boxes;
}

function getMoverSolidColliders(
  obj: GameObjectData,
  objectMap?: Map<string, GameObjectData>
): WorldCollider[] {
  return getWorldColliders(obj, objectMap).filter((c) => !c.isSensor);
}

function boxOverlaps(
  a: WorldCollider,
  b: SolidBox
): boolean {
  if (a.kind !== 'box' || b.kind !== 'box') {
    return worldCollidersOverlap(a, b);
  }
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function applyStagePushout(
  obj: GameObjectData,
  dxStage: number,
  dyStage: number,
  objectMap: Map<string, GameObjectData>
): void {
  if (!obj.parentId) {
    obj.transform.x += dxStage;
    obj.transform.y += dyStage;
    return;
  }
  const local = stageDeltaToParentLocal(dxStage, dyStage, obj.parentId, objectMap);
  obj.transform.x += local.x;
  obj.transform.y += local.y;
}

function resolveAxisHorizontal(
  obj: GameObjectData,
  body: BodyPhysicsState,
  solids: SolidBox[],
  objectMap: Map<string, GameObjectData>
): boolean {
  let collided = false;
  for (let pass = 0; pass < 3; pass++) {
    let adjusted = false;
    const cols = getMoverSolidColliders(obj, objectMap);
    for (const col of cols) {
      for (const solid of solids) {
        if (solid.oneWay || solid.objectId === obj.id) continue;
        if (!canLayersCollide(col.layer, solid.layer, col.mask, solid.mask)) continue;
        if (col.kind === 'box' && solid.kind === 'box') {
          if (col.left < solid.right && col.right > solid.left && col.top < solid.bottom && col.bottom > solid.top) {
            collided = true;
            if (body.vx > 0) {
              applyStagePushout(obj, -(col.right - solid.left), 0, objectMap);
            } else if (body.vx < 0) {
              applyStagePushout(obj, solid.right - col.left, 0, objectMap);
            } else if (col.cx < solid.cx) {
              applyStagePushout(obj, -(col.right - solid.left), 0, objectMap);
            } else {
              applyStagePushout(obj, solid.right - col.left, 0, objectMap);
            }
            body.vx = 0;
            adjusted = true;
            break;
          }
        } else {
          const mtv = computeWorldColliderMTV(col, solid);
          if (mtv && (Math.abs(mtv.x) > 1e-4 || Math.abs(mtv.y) > 1e-4)) {
            collided = true;
            if (mtv.y < 0 && Math.abs(mtv.y) <= Math.abs(mtv.x) * 1.45 && body.vy >= -20) {
              // Rampa suave en polígono o círculo: permite subir pendientes al caminar
              applyStagePushout(obj, mtv.x, mtv.y, objectMap);
            } else {
              applyStagePushout(obj, mtv.x, 0, objectMap);
              if (Math.abs(mtv.x) >= Math.abs(mtv.y) * 0.5) body.vx = 0;
            }
            adjusted = true;
            break;
          }
        }
      }
      if (adjusted) break;
    }
    if (!adjusted) break;
  }
  return collided;
}

function resolveAxisVertical(
  obj: GameObjectData,
  body: BodyPhysicsState,
  solids: SolidBox[],
  objectMap: Map<string, GameObjectData>
): void {
  body.grounded = false;
  for (let pass = 0; pass < 3; pass++) {
    let adjusted = false;
    const cols = getMoverSolidColliders(obj, objectMap);
    for (const col of cols) {
      for (const solid of solids) {
        if (solid.objectId === obj.id) continue;
        if (!canLayersCollide(col.layer, solid.layer, col.mask, solid.mask)) continue;
        if (col.kind === 'box' && solid.kind === 'box') {
          if (col.left < solid.right && col.right > solid.left && col.top < solid.bottom && col.bottom > solid.top) {
            if (solid.oneWay) {
              const prevBottom = col.bottom - body.vy * FIXED_DT;
              if (body.vy >= 0 && prevBottom <= solid.top + 8) {
                applyStagePushout(obj, 0, -(col.bottom - solid.top), objectMap);
                body.vy = 0;
                body.grounded = true;
                adjusted = true;
                break;
              }
              continue;
            }
            if (body.vy >= 0) {
              applyStagePushout(obj, 0, -(col.bottom - solid.top), objectMap);
              body.vy = 0;
              body.grounded = true;
            } else {
              applyStagePushout(obj, 0, solid.bottom - col.top, objectMap);
              body.vy = 0;
            }
            adjusted = true;
            break;
          }
        } else {
          const mtv = computeWorldColliderMTV(col, solid);
          if (mtv && (Math.abs(mtv.x) > 1e-4 || Math.abs(mtv.y) > 1e-4)) {
            if (solid.oneWay) {
              const prevBottom = col.bottom - body.vy * FIXED_DT;
              if (body.vy >= 0 && prevBottom <= solid.top + 8 && mtv.y < 0) {
                applyStagePushout(obj, 0, mtv.y, objectMap);
                body.vy = 0;
                body.grounded = true;
                adjusted = true;
                break;
              }
              continue;
            }
            applyStagePushout(obj, mtv.x, mtv.y, objectMap);
            if (mtv.y < -1e-3 && body.vy >= 0) {
              body.vy = 0;
              body.grounded = true;
            } else if (mtv.y > 1e-3 && body.vy < 0) {
              body.vy = 0;
            }
            adjusted = true;
            break;
          }
        }
      }
      if (adjusted) break;
    }
    if (!adjusted) break;
  }
}

function persistVariableIfNeeded(state: SimulationState, name: string, value: ProjectVariableValue): void {
  if (state.persistentVarNames.has(name) && state.storageAdapter) {
    try {
      state.storageAdapter.set(`nx_var_${name}`, JSON.stringify(value));
    } catch {
      // Ignorar errores de almacenamiento restringido
    }
  }
}

function readPersistedVariable(
  adapter: StorageAdapter | undefined,
  name: string,
  fallback: ProjectVariableValue
): ProjectVariableValue {
  if (!adapter) return fallback;
  try {
    const raw = adapter.get(`nx_var_${name}`);
    if (raw === null || raw === undefined) return fallback;
    const parsed = JSON.parse(raw);
    if (parsed !== undefined) {
      return parsed as ProjectVariableValue;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

function loadLeaderboard(adapter?: StorageAdapter): LeaderboardEntry[] {
  if (!adapter) return [];
  try {
    const raw = adapter.get('nx_leaderboard');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((e) => e && typeof e.name === 'string' && typeof e.score === 'number')
      .sort((a, b) => b.score - a.score)
      .slice(0, 10);
  } catch {
    return [];
  }
}

function saveLeaderboard(adapter: StorageAdapter | undefined, entries: LeaderboardEntry[]): void {
  if (!adapter) return;
  try {
    adapter.set('nx_leaderboard', JSON.stringify(entries.slice(0, 10)));
  } catch {
    // Ignorar errores de cuota
  }
}

export function createSimulationState(
  sourceScene: SceneData,
  projectVariables: ProjectVariable[] = [],
  options?: {
    prefabs?: PrefabDefinition[];
    scripts?: NexusScriptAsset[];
    plugins?: NexusPluginPackage[];
    stage?: StageResolution;
    preservedVariables?: Map<string, ProjectVariableValue>;
    storageAdapter?: StorageAdapter;
    leaderboard?: LeaderboardEntry[];
  }
): SimulationState {
  const scene = structuredClone(sourceScene);
  const bodies = new Map<string, BodyPhysicsState>();
  const prevGrounded = new Map<string, boolean>();
  const prevHealth = new Map<string, number>();
  const prevStates = new Map<string, string>();
  for (const obj of scene.objects) {
    const b = createBodyForObject(obj);
    bodies.set(obj.id, b);
    prevGrounded.set(obj.id, b.grounded);
    prevHealth.set(obj.id, b.health);
    if (obj.stateMachine?.currentState) prevStates.set(obj.id, obj.stateMachine.currentState);
  }

  const persistentVarNames = new Set<string>();
  const variables: VariableMap = new Map<string, ProjectVariableValue>();
  const initialVarDefaults = new Map<string, ProjectVariableValue>();
  for (const v of projectVariables) {
    initialVarDefaults.set(v.name, structuredClone(v.initialValue));
    if (v.persistent) {
      persistentVarNames.add(v.name);
      variables.set(v.name, readPersistedVariable(options?.storageAdapter, v.name, v.initialValue));
    } else {
      variables.set(v.name, structuredClone(v.initialValue));
    }
  }
  if (options?.preservedVariables) {
    for (const [k, val] of options.preservedVariables.entries()) {
      variables.set(k, structuredClone(val));
    }
  }
  if (!variables.has('puntos')) {
    variables.set('puntos', 0);
    initialVarDefaults.set('puntos', 0);
  }

  const prefabMap = new Map<string, PrefabDefinition>();
  for (const pf of options?.prefabs ?? []) {
    prefabMap.set(pf.id, structuredClone(pf));
  }

  const compiledScripts = new Map<string, CompiledScriptEntry>();
  const runtimeLogs: string[] = [];
  for (const sc of options?.scripts ?? []) {
    if (sc.kind === 'script') {
      const compiled = compileNexusScript(sc);
      compiledScripts.set(sc.id, compiled);
      if (compiled.error) {
        runtimeLogs.push(`Error compilando ${sc.name}: ${compiled.error}`);
      }
    }
  }
  const compiledPlugins = compileRuntimePlugins(options?.plugins ?? []);

  const leaderboard = options?.leaderboard ?? loadLeaderboard(options?.storageAdapter);

  const storeAdapter = options?.storageAdapter;
  const persistence = new PersistenceStore('local_player');
  if (storeAdapter) {
    try {
      const rawSaved = storeAdapter.get('local_player');
      if (rawSaved) {
        const parsed = JSON.parse(rawSaved) as Partial<typeof persistence.state>;
        if (parsed && typeof parsed === 'object') {
          persistence.state = { ...persistence.state, ...parsed };
        }
      }
    } catch {
      // Ignore malformed custom adapter save
    }
  } else {
    persistence.loadLocal();
  }
  const wiringSys = new EngineWiringSystem(persistence, new PortalBridge('auto'));
  wiringSys.setSceneContext(scene.sceneContext ?? 'gameplay');
  wiringSys.wiringLinks = [...(scene.wiringLinks ?? [])];
  for (const obj of scene.objects) {
    const ent = wiringSys.createEntity({
      id: obj.id,
      name: obj.name,
      role: obj.role ?? (obj.tags?.includes('Player') || obj.tags?.includes('player') ? 'player' : 'generic'),
      transform: { x: obj.transform.x, y: obj.transform.y, z: 0, rotY: obj.transform.rotation },
    });
    for (const c of obj.components) {
      if (c.enabled) {
        const entry = getBehaviorEntry(c.type);
        const inst = wiringSys.addBehavior(obj.id, c.type, c.config, c.source ?? 'manual');
        if (inst && (c.contexts || entry?.contexts)) {
          inst.contexts = c.contexts ?? entry?.contexts ?? ['gameplay'];
        }
      }
    }
    ent.started = true;
  }

  return {
    scene,
    elapsed: 0,
    accumulator: 0,
    score: Number(variables.get('puntos') ?? 0) || 0,
    bodies,
    variables,
    prevVariables: new Map(variables),
    initialVarDefaults,
    persistentVarNames,
    storageAdapter: options?.storageAdapter,
    leaderboard,
    sceneStarted: false,
    activeCollisions: new Set<string>(),
    activeTriggers: new Set<string>(),
    activeAreas: new Set<string>(),
    prevInput: {
      left: false,
      right: false,
      up: false,
      down: false,
      jump: false,
      pressedKeys: [],
      pointerDown: false,
    },
    prevGrounded,
    prevHealth,
    prevOnScreen: new Set<string>(),
    prevStates,
    prevWindowFocused: true,
    prevGamepadConnected: false,
    rulesStore: createRulesRuntimeStore(),
    timerAccumulators: new Map<string, number>(),
    runtimeTimers: new Map<string, number>(),
    soundQueue: [],
    particles: [],
    emitterParticles: [],
    screenFlash: null,
    flashTimers: new Map(),
    visualSquash: new Map(),
    tweenStates: new Map(),
    sequenceStates: new Map(),
    shakeTimeRemaining: 0,
    shakeIntensity: 0,
    runtimeLogs,
    clickedObjectIds: [],
    hoveredObjectId: null,
    emittedEvents: [],
    portalEventsQueue: [],
    countdownZeroQueue: [],
    pendingWaits: [],
    pendingSceneCommand: null,
    pendingPauseToggle: false,
    paused: false,
    checkpoint: null,
    cameraPos: { x: 0, y: 0 },
    prefabMap,
    stage: options?.stage ?? { width: 1280, height: 720 },
    compiledScripts,
    compiledPlugins,
    pluginsStarted: false,
    scriptObjectData: new Map(),
    startedScriptBindings: new Set(),
    scriptActivePairs: new Set(),
    loggedScriptErrors: new Set(),
    scriptTweens: [],
    pendingUiCommands: [],
    dynamicToasts: [],
    dynamicWidgets: [],
    wiringSys,
    cameraFollowOverrideId: null,
    cameraScriptLocked: false,
  };
}

export function isKeyPressed(key: string, input: InputState): boolean {
  if (input.pressedKeys) {
    if (input.pressedKeys instanceof Set) {
      if (input.pressedKeys.has(key)) return true;
    } else if (Array.isArray(input.pressedKeys)) {
      if (input.pressedKeys.includes(key)) return true;
    }
  }
  switch (key) {
    case 'Space':
      return Boolean(input.jump);
    case 'ArrowLeft':
    case 'KeyA':
      return Boolean(input.left);
    case 'ArrowRight':
    case 'KeyD':
      return Boolean(input.right);
    case 'ArrowUp':
    case 'KeyW':
      return Boolean(input.up);
    case 'ArrowDown':
    case 'KeyS':
      return Boolean(input.down);
    case 'KeyE':
    case 'KeyJ':
    case 'KeyZ':
      return Boolean(input.action1);
    case 'KeyK':
    case 'KeyX':
    case 'ShiftLeft':
      return Boolean(input.action2);
    default:
      return false;
  }
}

function to2DRuleSnapshot(obj: GameObjectData, state: SimulationState): RuleObjectSnapshot {
  const b = state.bodies.get(obj.id);
  const cols = getWorldColliders(obj);
  return {
    id: obj.id,
    name: obj.name,
    visible: obj.visible,
    layer: obj.layer ?? 'Default',
    tags: obj.tags ?? [],
    x: obj.transform.x,
    y: obj.transform.y,
    z: 0,
    vx: b?.vx ?? 0,
    vy: b?.vy ?? 0,
    vz: 0,
    rotation: obj.transform.rotation,
    scaleX: obj.transform.scaleX,
    scaleY: obj.transform.scaleY,
    scaleZ: 1,
    opacity: obj.opacity,
    color: obj.rectangle?.fillColor ?? obj.circle?.fillColor ?? '#ffffff',
    grounded: Boolean(b?.grounded),
    onWall: false,
    onCeiling: false,
    inWater: false,
    flippedX: Boolean(obj.sprite?.flipX),
    animating: Boolean(obj.sprite?.animation?.enabled && obj.sprite.animation.playing),
    health: b?.health ?? 0,
    maxHealth: b?.maxHealth ?? 100,
    stateName: obj.stateMachine?.currentState ?? '',
    parentId: obj.parentId ?? null,
    // @ts-ignore extra metadata optional
    colliderCount: cols.length,
  } as RuleObjectSnapshot;
}

function create2DRulesAdapter(
  state: SimulationState,
  objectMap: Map<string, GameObjectData>,
  input: InputState
): RuleRuntimeAdapter {
  if (!state.rulesStore) state.rulesStore = createRulesRuntimeStore();
  const store = state.rulesStore;
  const resolveObj = (ref?: unknown, ctx?: { ownerId?: string; otherId?: string }): GameObjectData | undefined => {
    if (!ref) return undefined;
    const raw = String(ref).trim();
    if (!raw) return undefined;
    const s = raw.startsWith('$var:') ? String(state.variables.get(raw.slice(5)) ?? '') : raw;
    if (s === '$self' || s === 'self') return ctx?.ownerId ? objectMap.get(ctx.ownerId) : undefined;
    if (s === '$other' || s === 'other') return ctx?.otherId ? objectMap.get(ctx.otherId) : undefined;
    const varTarget = state.variables.get(s);
    if (typeof varTarget === 'string' && objectMap.has(varTarget)) return objectMap.get(varTarget);
    const direct = objectMap.get(s);
    if (direct) return direct;
    for (const o of state.scene.objects) {
      if (o.name === s) return o;
    }
    return undefined;
  };

  return {
    store,
    variables: state.variables,
    initialVariableDefaults: state.initialVarDefaults ?? new Map(),
    sceneId: state.scene.id,
    sceneName: state.scene.name,
    levelNumber: Math.max(1, Number((state.scene as unknown as { levelNumber?: number }).levelNumber ?? 1)),
    allMechanics: state.scene.mechanics ?? [],
    listObjects: () => state.scene.objects.map((o) => to2DRuleSnapshot(o, state)),
    getObject: (ref, ctx) => {
      const o = resolveObj(ref, ctx);
      return o ? to2DRuleSnapshot(o, state) : null;
    },
    resolveTargetId: (ref, ctx) => resolveObj(ref, ctx)?.id ?? null,
    isKeyHeld: (key) => isKeyPressed(key, input),
    isKeyJustPressed: (key) => isKeyPressed(key, input) && !isKeyPressed(key, state.prevInput),
    getAllPressedKeys: () => {
      const arr: string[] = [];
      if (input.pressedKeys) {
        for (const k of input.pressedKeys) arr.push(k);
      }
      if (input.left) arr.push('ArrowLeft');
      if (input.right) arr.push('ArrowRight');
      if (input.up) arr.push('ArrowUp');
      if (input.down) arr.push('ArrowDown');
      if (input.jump) arr.push('Space');
      if (input.action1) arr.push('KeyE');
      return Array.from(new Set(arr));
    },
    areObjectsTouching: (aId, bId) => {
      const a = objectMap.get(aId);
      const b = objectMap.get(bId);
      if (!a || !b || !a.visible || !b.visible) return false;
      const aCols = getWorldColliders(a, objectMap);
      const bCols = getWorldColliders(b, objectMap);
      return aCols.some((ac) =>
        bCols.some((bc) => ac.left < bc.right && ac.right > bc.left && ac.top < bc.bottom && ac.bottom > bc.top)
      );
    },
    isObjectInArea: (objId, areaId, radiusOverride) => {
      const o = objectMap.get(objId);
      const area = objectMap.get(areaId);
      if (!o || !area || !o.visible || !area.visible) return false;
      if (radiusOverride !== undefined) {
        return Math.hypot(o.transform.x - area.transform.x, o.transform.y - area.transform.y) <= radiusOverride;
      }
      const hw = Math.max(16, (area.transform.width * Math.abs(area.transform.scaleX)) * 0.5);
      const hh = Math.max(16, (area.transform.height * Math.abs(area.transform.scaleY)) * 0.5);
      return (
        Math.abs(o.transform.x - area.transform.x) <= hw &&
        Math.abs(o.transform.y - area.transform.y) <= hh
      );
    },
    isObjectOnScreen: (objId) => {
      const o = objectMap.get(objId);
      if (!o || !o.visible) return false;
      const sx = o.transform.x - state.cameraPos.x;
      const sy = o.transform.y - state.cameraPos.y;
      return sx >= -64 && sx <= state.stage.width + 64 && sy >= -64 && sy <= state.stage.height + 64;
    },
    hasLineOfSight: (aId, bId) => {
      const a = objectMap.get(aId);
      const b = objectMap.get(bId);
      if (!a || !b) return false;
      const solidObjs = state.scene.objects.filter(
        (o) => o.visible && o.id !== aId && o.id !== bId && o.components.some((c) => c.enabled && c.type === 'solid')
      );
      return hasLineOfSight2D({ x: a.transform.x, y: a.transform.y }, { x: b.transform.x, y: b.transform.y }, solidObjs);
    },
    canReachObject: (aId, bId) => {
      const a = objectMap.get(aId);
      const b = objectMap.get(bId);
      if (!a || !b) return false;
      const nav = buildGridNav2D(state.scene, Math.max(1280, state.stage.width), Math.max(720, state.stage.height), 32);
      const path = findPath2D(nav, { x: a.transform.x, y: a.transform.y }, { x: b.transform.x, y: b.transform.y });
      return path.length > 0 || Math.hypot(a.transform.x - b.transform.x, a.transform.y - b.transform.y) <= 48;
    },
    isAudioPlaying: (channel) => state.soundQueue.some((s) => channel === 'any' || s.channel === channel),
    setObjectVisible: (id, visible) => {
      const o = objectMap.get(id);
      if (o) o.visible = visible;
    },
    destroyObject: (id) => {
      const o = objectMap.get(id);
      if (o && o.visible) {
        o.visible = false;
        for (const c of o.components) {
          if (c.enabled && c.type === 'audio.sound_trigger' && c.config.event === 'onDestroy') {
            const aid = String(c.config.audioAssetId ?? '');
            const ch = (c.config.channel as 'sfx' | 'music' | 'ui') ?? 'sfx';
            if (aid) state.soundQueue.push({ kind: 'asset', assetId: aid, channel: ch, volume: Number(c.config.volume ?? 1) });
            else state.soundQueue.push({ kind: 'synth', preset: (c.config.preset as PendingSoundEvent['preset']) ?? 'hit', channel: ch });
          }
        }
      }
    },
    moveObject: (id, dx, dy) => {
      const o = objectMap.get(id);
      if (o) {
        o.transform.x += dx;
        o.transform.y += dy;
      }
    },
    teleportObject: (id, x, y, _z, toCheckpoint) => {
      const o = objectMap.get(id);
      if (!o) return;
      if (toCheckpoint && state.checkpoint) {
        o.transform.x = state.checkpoint.x;
        o.transform.y = state.checkpoint.y;
      } else {
        if (x !== undefined) o.transform.x = x;
        if (y !== undefined) o.transform.y = y;
      }
      const b = state.bodies.get(id);
      if (b) { b.vx = 0; b.vy = 0; }
    },
    spawnObjectClone: (templateId, x, y) => {
      const tpl = objectMap.get(templateId);
      if (!tpl) return null;
      const cloned = cloneTemplateObject(state, objectMap, tpl, x, y);
      return cloned.id;
    },
    spawnPrefab: (prefabId, x, y) => {
      const pf = state.prefabMap.get(prefabId) ?? Array.from(state.prefabMap.values()).find((p) => p.name === prefabId);
      if (!pf) return [];
      const spawned = spawnPrefabInstance(pf, x, y, state);
      for (const sp of spawned) objectMap.set(sp.id, sp);
      return spawned.map((sp) => sp.id);
    },
    setObjectProperty: (id, prop, val) => {
      const o = objectMap.get(id);
      if (!o) return;
      const num = Number(val);
      if (prop === 'x' && Number.isFinite(num)) o.transform.x = num;
      else if (prop === 'y' && Number.isFinite(num)) o.transform.y = num;
      else if (prop === 'rotation' && Number.isFinite(num)) o.transform.rotation = num;
      else if (prop === 'scaleX' && Number.isFinite(num)) o.transform.scaleX = num;
      else if (prop === 'scaleY' && Number.isFinite(num)) o.transform.scaleY = num;
      else if (prop === 'opacity' && Number.isFinite(num)) o.opacity = Math.max(0, Math.min(1, num));
      else if (prop === 'flipX' && o.sprite) o.sprite.flipX = Boolean(val);
      else if (prop === 'text' && o.text) o.text.text = String(val ?? '');
    },
    rotateObjectToward: (id, targetId) => {
      const o = objectMap.get(id);
      const t = objectMap.get(targetId);
      if (o && t) {
        o.transform.rotation = (Math.atan2(t.transform.y - o.transform.y, t.transform.x - o.transform.x) * 180) / Math.PI;
      }
    },
    flashObjectOrScreen: (targetId, color, duration) => {
      const dur = Math.max(0.05, duration);
      if (targetId) state.flashTimers.set(targetId, { color, remaining: dur });
      else state.screenFlash = { color, alpha: 0.7, duration: dur, age: 0 };
    },
    toggleComponent: (id, compType, mode) => {
      const o = objectMap.get(id);
      if (!o) return;
      for (const c of o.components) {
        if (c.type === compType) c.enabled = mode === 'toggle' ? !c.enabled : mode === 'true';
      }
    },
    addTag: (id, tag) => {
      const o = objectMap.get(id);
      if (o && tag) {
        if (!Array.isArray(o.tags)) o.tags = [];
        if (!o.tags.includes(tag)) o.tags.push(tag);
      }
    },
    removeTag: (id, tag) => {
      const o = objectMap.get(id);
      if (o) o.tags = (o.tags ?? []).filter((t) => t !== tag);
    },
    setLayer: (id, layer) => {
      const o = objectMap.get(id);
      if (o) o.layer = layer as GameObjectData['layer'];
    },
    setSolid: (id, solid) => {
      const o = objectMap.get(id);
      if (!o) return;
      const cmp = o.components.find((c) => c.type === 'solid');
      if (cmp) cmp.enabled = solid;
      else if (solid) o.components.push({ id: createId('cmp'), type: 'solid', enabled: true, config: {} });
    },
    setParent: (id, parentId) => {
      const o = objectMap.get(id);
      if (o) o.parentId = parentId;
    },
    setFlip: (id, flipX, flipY) => {
      const o = objectMap.get(id);
      if (o?.sprite) {
        if (flipX !== undefined) o.sprite.flipX = flipX;
        if (flipY !== undefined) o.sprite.flipY = flipY;
      }
    },
    setSpriteOrColor: (id, assetId, color) => {
      const o = objectMap.get(id);
      if (!o) return;
      if (assetId && o.sprite) o.sprite.assetId = assetId;
      if (color) {
        if (o.rectangle) o.rectangle.fillColor = color;
        if (o.circle) o.circle.fillColor = color;
        if (o.text) o.text.color = color;
        if (o.sprite) o.sprite.tint = color;
      }
    },
    applyImpulse: (id, ix, iy) => {
      const b = state.bodies.get(id);
      if (b) { b.vx += ix; b.vy += iy; }
    },
    applyForce: (id, fx, fy) => {
      const b = state.bodies.get(id);
      if (b) { b.ax += fx; b.ay += fy; }
    },
    setVelocity: (id, vx, vy) => {
      const b = state.bodies.get(id);
      if (b) {
        if (vx !== undefined) b.vx = vx;
        if (vy !== undefined) b.vy = vy;
        (b as BodyPhysicsState & { scriptVelocityDriven?: boolean }).scriptVelocityDriven = true;
      }
    },
    setPhysicsParam: (id, key, value) => {
      const applyToObj = (o: GameObjectData) => {
        if (key === 'gravityScale') {
          if (o.rigidbody) o.rigidbody.gravityScale = value;
          for (const c of o.components) {
            if (c.type === 'player_platformer' || c.type === 'movement.platformer_pro') {
              c.config.gravity = 1320 * value;
            }
          }
        } else if (o.rigidbody) {
          if (key === 'mass') o.rigidbody.mass = value;
          else if (key === 'friction') o.rigidbody.friction = value;
          else if (key === 'restitution') o.rigidbody.restitution = value;
        }
      };
      if (id) {
        const o = objectMap.get(id);
        if (o) applyToObj(o);
      } else {
        for (const o of state.scene.objects) applyToObj(o);
      }
    },
    raycast: (fromId, angleDeg, maxDist) => {
      const o = objectMap.get(fromId);
      if (!o) return { hit: false, x: 0, y: 0, z: 0 };
      const rad = (angleDeg * Math.PI) / 180;
      const ndx = Math.cos(rad);
      const ndy = Math.sin(rad);
      const steps = 28;
      for (let s = 1; s <= steps; s++) {
        const d = (maxDist * s) / steps;
        const px = o.transform.x + ndx * d;
        const py = o.transform.y + ndy * d;
        for (const cand of state.scene.objects) {
          if (!cand.visible || cand.id === fromId) continue;
          const cols = getWorldColliders(cand, objectMap);
          if (cols.some((c) => px >= c.left && px <= c.right && py >= c.top && py <= c.bottom)) {
            return { hit: true, targetId: cand.id, x: px, y: py, z: 0 };
          }
        }
      }
      return { hit: false, x: o.transform.x + ndx * maxDist, y: o.transform.y + ndy * maxDist, z: 0 };
    },
    explosion: (cx, cy, _cz, radius, force, damage) => {
      state.particles.push({ x: cx, y: cy, color: '#f97316', count: 24, age: 0, duration: 0.55 });
      for (const cand of state.scene.objects) {
        if (!cand.visible) continue;
        const dx = cand.transform.x - cx;
        const dy = cand.transform.y - cy;
        const d = Math.hypot(dx, dy);
        if (d <= radius && d > 0.01) {
          const k = 1 - d / radius;
          const b = state.bodies.get(cand.id);
          if (b) { b.vx += (dx / d) * force * k; b.vy += (dy / d) * force * k; }
          if (damage > 0) applyDamageToObject(state, cand, damage * k, 0.15);
        }
      }
    },
    damageObject: (id, amount, invulnSec) => {
      const o = objectMap.get(id);
      if (o && !(store.invulnerableTimers.get(id) ?? 0)) {
        applyDamageToObject(state, o, amount, invulnSec);
      }
    },
    healObject: (id, amount) => {
      const b = state.bodies.get(id);
      if (b) {
        b.health = Math.min(b.maxHealth, b.health + amount);
        state.variables.set('salud', b.health);
      }
    },
    setMaxHealth: (id, maxHp, healFull) => {
      const b = state.bodies.get(id);
      if (b) {
        b.maxHealth = maxHp;
        b.health = healFull ? maxHp : Math.min(b.health, maxHp);
      }
    },
    reviveObject: (id, pct) => {
      const o = objectMap.get(id);
      const b = state.bodies.get(id);
      if (o) o.visible = true;
      if (b) b.health = Math.max(1, (b.maxHealth * Math.max(1, Math.min(100, pct))) / 100);
    },
    playAnimation: (id, clip) => {
      const o = objectMap.get(id);
      if (o?.sprite?.animation) {
        o.sprite.animation.enabled = true;
        o.sprite.animation.playing = true;
        o.sprite.animation.activeClip = clip;
      }
    },
    playTween: (id, trackName) => {
      const o = objectMap.get(id);
      if (o?.tweens) {
        for (const tr of o.tweens) {
          if (!trackName || tr.name === trackName || tr.id === trackName) {
            state.tweenStates.set(`${o.id}:${tr.id}`, { elapsed: 0, playing: true });
          }
        }
      }
    },
    setObjectState: (id, stateName) => {
      const o = objectMap.get(id);
      if (o) {
        const prev = o.stateMachine ?? { currentState: stateName, states: [stateName] };
        o.stateMachine = {
          currentState: stateName,
          states: prev.states.includes(stateName) ? prev.states : [...prev.states, stateName],
        };
      }
    },
    cameraShake: (intensity, duration) => {
      state.shakeIntensity = Math.max(state.shakeIntensity, intensity);
      state.shakeTimeRemaining = Math.max(state.shakeTimeRemaining, duration);
    },
    cameraFollow: (targetId) => {
      state.cameraFollowOverrideId = targetId;
      state.cameraScriptLocked = false;
      if (state.scene.cameraConfig) state.scene.cameraConfig.followObjectId = targetId;
    },
    cameraMoveTo: (x, y) => {
      state.cameraPos.x = x - state.stage.width * 0.5;
      state.cameraPos.y = y - state.stage.height * 0.5;
      state.cameraScriptLocked = true;
    },
    cameraSwitch: (camId) => {
      if (state.scene.cameraConfig) state.scene.cameraConfig.followObjectId = camId;
      state.cameraFollowOverrideId = camId;
    },
    emitParticles: (x, y, _z, preset, color, count) => {
      const pKey = (preset as 'explosion' | 'fire' | 'smoke' | 'sparks' | 'magic' | 'dust' | 'rain' | 'snow') || 'sparks';
      const defs = getParticlePresetDefaults(pKey);
      emitParticlesFromConfig(
        state,
        x,
        y,
        {
          enabled: true,
          preset: pKey,
          rate: 30,
          maxParticles: 120,
          speedMin: defs.speedMin ?? 80,
          speedMax: defs.speedMax ?? 220,
          angleDeg: defs.angleDeg ?? 0,
          spreadDeg: defs.spreadDeg ?? 360,
          gravity: defs.gravity ?? 120,
          sizeStart: defs.sizeStart ?? 6,
          sizeEnd: defs.sizeEnd ?? 1,
          lifetime: defs.lifetime ?? 0.5,
          colorStart: color || defs.colorStart || '#fde047',
          colorEnd: defs.colorEnd ?? '#dc2626',
          blendAlpha: defs.blendAlpha ?? 1,
        },
        Math.max(4, Math.min(48, count || 16))
      );
    },
    playAudio: (kind, p) => {
      if (kind === 'synth') {
        state.soundQueue.push({
          kind: 'synth',
          preset: (p.preset as PendingSoundEvent['preset']) ?? 'coin',
          channel: (p.channel as 'music' | 'sfx' | 'ui') ?? 'sfx',
          volume: Number(p.volume ?? 1),
          pitch: Number(p.pitch ?? 1),
        });
      } else if (kind === 'asset' && (p.assetId || p.asset)) {
        state.soundQueue.push({
          kind: 'asset',
          assetId: String(p.assetId ?? p.asset),
          channel: (p.channel as 'music' | 'sfx' | 'ui') ?? 'sfx',
          volume: Number(p.volume ?? 1),
          pitch: Number(p.pitch ?? 1),
          loop: Boolean(p.loop),
        });
      } else if (kind === 'musicPlay' && (p.assetId || p.asset)) {
        state.soundQueue.push({
          kind: 'musicPlay',
          assetId: String(p.assetId ?? p.asset),
          channel: 'music',
          volume: Number(p.volume ?? 0.85),
          loop: p.loop !== false,
        });
      } else if (kind === 'musicStop' || kind === 'musicPause') {
        state.soundQueue.push({ kind: 'musicStop', channel: 'music' });
      } else if (kind === 'stopAll') {
        state.soundQueue.push({ kind: 'stopAll', channel: 'sfx' });
      } else if (kind === 'setVolume' || kind === 'mute') {
        state.soundQueue.push({
          kind: 'setVolume',
          channel: 'sfx',
          setChannel: (p.channel as 'master' | 'music' | 'sfx' | 'ui') ?? 'master',
          volume: kind === 'mute' ? (p.muted === false ? 1 : 0) : Number(p.volume ?? 0.8),
        });
      }
    },
    sceneCommand: (kind, sceneId) => {
      if (kind === 'pause') {
        state.pendingPauseToggle = true;
      } else if (kind === 'quit') {
        store.gameOutcome = 'defeat';
      } else {
        state.pendingSceneCommand = { kind, sceneId: sceneId || state.scene.nextSceneId || undefined, transition: 'fadeBlack' };
      }
    },
    saveCheckpoint: (id) => {
      const o = objectMap.get(id);
      if (o) state.checkpoint = { x: o.transform.x, y: o.transform.y };
    },
    setTile: (mapId, col, row, tileId) => {
      const tmObj = mapId ? objectMap.get(mapId) : state.scene.objects.find((o) => o.type === 'tilemap');
      if (tmObj?.tilemap) {
        if (!tmObj.tilemap.cells) tmObj.tilemap.cells = {};
        if (tileId < 0) delete tmObj.tilemap.cells[`${col},${row}`];
        else tmObj.tilemap.cells[`${col},${row}`] = tileId;
      }
    },
    setAmbientLight: (color, intensity) => {
      if (!state.scene.lighting) {
        state.scene.lighting = {
          enabled: true,
          ambientColor: color,
          ambientIntensity: intensity,
          smartBounce: false,
          bounceIntensity: 0,
          skyColor: '#bae6fd',
          groundColor: '#1e293b',
          sunColor: '#fff7ed',
          sunIntensity: 1,
          fogEnabled: false,
          fogColor: '#0f172a',
          fogNear: 20,
          fogFar: 100,
        };
      } else {
        state.scene.lighting.ambientColor = color;
        state.scene.lighting.ambientIntensity = intensity;
      }
    },
    setSkyColor: (skyColor) => {
      state.scene.backgroundColor = skyColor;
    },
    playSequence: (sequenceId) => {
      if (!state.sequenceStates) state.sequenceStates = new Map();
      const seq = (state.scene.sequences ?? []).find((s) => s.id === sequenceId || s.name === sequenceId);
      if (seq) state.sequenceStates.set(seq.id, { sequenceId: seq.id, elapsed: 0, playing: true, lastEvalTime: 0 });
    },
    startDialogue: (dialogueId) => {
      state.pendingDialogueId = dialogueId;
    },
    uiInterfaceCommand: (op, target) => {
      const widget = state.scene.objects.find((o) => o.type === 'ui_widget' && (o.id === target || o.name === target));
      if (widget) widget.visible = op === 'open' ? true : op === 'close' ? false : !widget.visible;
      state.pendingUiCommands?.push({ op, target });
    },
    setAiMode: (id, mode, p) => {
      const o = objectMap.get(id);
      if (!o) return;
      if (mode === 'chase') {
        const c = o.components.find((x) => x.type === 'chase_player');
        if (c) c.enabled = true;
        else o.components.push({ id: createId('cmp'), type: 'chase_player', enabled: true, config: { speed: Number(p.speed ?? 130) } });
      } else if (mode === 'patrol') {
        const c = o.components.find((x) => x.type === 'patrol');
        if (c) c.enabled = true;
        else o.components.push({ id: createId('cmp'), type: 'patrol', enabled: true, config: { speed: Number(p.speed ?? 90), distance: Number(p.distance ?? 120) } });
      } else if (mode === 'stop') {
        for (const c of o.components) {
          if (c.type === 'chase_player' || c.type === 'patrol') c.enabled = false;
        }
        const b = state.bodies.get(id);
        if (b) { b.vx = 0; b.vy = 0; }
      } else if (mode === 'moveTo') {
        const tx = Number(p.x ?? o.transform.x);
        const ty = Number(p.y ?? o.transform.y);
        const dx = tx - o.transform.x;
        const dy = ty - o.transform.y;
        const d = Math.hypot(dx, dy) || 1;
        const spd = Number(p.speed ?? 140);
        const b = state.bodies.get(id);
        if (b) {
          b.vx = (dx / d) * spd;
          b.vy = (dy / d) * spd;
          (b as BodyPhysicsState & { scriptVelocityDriven?: boolean }).scriptVelocityDriven = true;
        }
      } else if (mode === 'flee') {
        const fromId = resolveObj(p.fromTarget ?? p.awayFrom)?.id;
        const from = fromId ? objectMap.get(fromId) : state.scene.objects.find((x) => Array.isArray(x.tags) && x.tags.includes('Player'));
        const b = state.bodies.get(id);
        if (from && b) {
          const dx = o.transform.x - from.transform.x;
          const dy = o.transform.y - from.transform.y;
          const d = Math.hypot(dx, dy) || 1;
          const spd = Number(p.speed ?? 150);
          b.vx = (dx / d) * spd;
          b.vy = (dy / d) * spd;
          (b as BodyPhysicsState & { scriptVelocityDriven?: boolean }).scriptVelocityDriven = true;
        }
      } else if (mode === 'wander') {
        const ang = Math.random() * Math.PI * 2;
        const spd = Number(p.speed ?? 90);
        const b = state.bodies.get(id);
        if (b) {
          b.vx = Math.cos(ang) * spd;
          b.vy = Math.sin(ang) * spd;
          (b as BodyPhysicsState & { scriptVelocityDriven?: boolean }).scriptVelocityDriven = true;
        }
      }
    },
    toggleVehicle: () => {
      // Soportado en modo 3D
    },
    callScript: (scriptId, methodName, ownerId, arg, target) => {
      if (!state.compiledScripts) return;
      const mName = String(methodName || '').trim();
      if (!mName) return;
      const hasArg = arg !== undefined && arg !== '';
      const explicitTarget = target
        ? state.scene.objects.find((o) => o.id === target || o.name === target)
        : ownerId
          ? objectMap.get(ownerId)
          : undefined;
      if (explicitTarget) {
        const h = build2DObjectHandle(explicitTarget, state, objectMap, {});
        if (hasArg) h.call(mName, arg);
        else h.call(mName);
        return;
      }
      if (!scriptId) return;
      const entry = state.compiledScripts.get(scriptId);
      const fn = entry?.hooks[mName];
      if (!entry || typeof fn !== 'function') return;
      const typedFn = fn as (...a: unknown[]) => unknown;
      const api = build2DScriptApi(state, objectMap, 0);
      let calledObj = false;
      for (const so of state.scene.objects) {
        const sb = (so.scriptBindings ?? []).find((b) => b.enabled && b.scriptId === scriptId);
        if (!sb) continue;
        calledObj = true;
        const params = { ...(entry.hooks.params ?? {}), ...(sb.params ?? {}) };
        const h = build2DObjectHandle(so, state, objectMap, params);
        const fnArgs = hasArg ? [h, arg, api] : typedFn.length >= 3 ? [h, undefined, api] : [h, api];
        typedFn.apply(entry.hooks, fnArgs);
      }
      if (!calledObj) {
        const sh = build2DSceneHandle(state, objectMap, { ...(entry.hooks.params ?? {}) });
        const sArgs = hasArg ? [sh, arg, api] : typedFn.length >= 3 ? [sh, undefined, api] : [sh, api];
        typedFn.apply(entry.hooks, sArgs);
      }
    },
    savePersistentVar: (name, val) => {
      state.persistentVarNames.add(name);
      persistVariableIfNeeded(state, name, val);
      if ((name === 'puntos' || name === 'score') && typeof val === 'number') state.score = val;
    },
    loadPersistentVar: (name) => readPersistedVariable(state.storageAdapter, name, state.variables.get(name) ?? 0),
    submitLeaderboard: (playerName, scoreVal) => {
      state.leaderboard = [
        ...state.leaderboard,
        { name: playerName || 'Jugador', score: Math.round(scoreVal), date: Date.now() },
      ].sort((a, b) => b.score - a.score).slice(0, 10);
      saveLeaderboard(state.storageAdapter, state.leaderboard);
    },
    readStorageKey: (key) => state.storageAdapter?.get(key) ?? null,
    writeStorageKey: (key, val) => state.storageAdapter?.set(key, val),
    log: (msg) => {
      state.runtimeLogs.push(msg);
      if (state.runtimeLogs.length > 60) state.runtimeLogs.shift();
    },
    toast: (msg, duration = 2.5) => {
      if (!state.dynamicToasts) state.dynamicToasts = [];
      state.dynamicToasts.push({ id: createId('toast'), text: msg, remaining: Math.max(0.3, duration) });
      if (state.dynamicToasts.length > 5) state.dynamicToasts.shift();
    },
  };
}

function spawnPrefabInstance(
  prefab: PrefabDefinition,
  x: number,
  y: number,
  state: SimulationState
): GameObjectData[] {
  const idRemap = new Map<string, string>();
  for (const o of prefab.objects) {
    idRemap.set(o.id, createId('inst'));
  }
  const rootOld = prefab.objects.find((o) => o.id === prefab.rootObjectId) ?? prefab.objects[0];
  const baseX = rootOld ? rootOld.transform.x : 0;
  const baseY = rootOld ? rootOld.transform.y : 0;

  return prefab.objects.map((orig) => {
    const copy = structuredClone(orig);
    copy.id = idRemap.get(orig.id)!;
    copy.prefabId = prefab.id;
    copy.parentId = orig.parentId && idRemap.has(orig.parentId) ? idRemap.get(orig.parentId)! : null;
    if (copy.parentId === null) {
      copy.transform.x = x + (orig.transform.x - baseX);
      copy.transform.y = y + (orig.transform.y - baseY);
    }
    state.scene.objects.push(copy);
    state.bodies.set(copy.id, createBodyForObject(copy));
    return copy;
  });
}

function log2DScriptError(
  state: SimulationState,
  errorKey: string,
  scriptName: string,
  err: unknown
): void {
  if (!state.loggedScriptErrors) state.loggedScriptErrors = new Set();
  if (state.loggedScriptErrors.has(errorKey)) return;
  state.loggedScriptErrors.add(errorKey);
  const msg = `Script ${scriptName}: ${err instanceof Error ? err.message : String(err)}`;
  state.runtimeLogs.push(msg);
  if (state.runtimeLogs.length > 60) state.runtimeLogs.shift();
}

function build2DScriptApi(
  state: SimulationState,
  objectMap: Map<string, GameObjectData>,
  dt: number,
  input?: InputState
): NexusScriptAPI {
  const playSfxFn = (id: string, vol = 1) => {
    const knownPresets = new Set(['coin', 'jump', 'hit', 'powerup', 'step', 'win']);
    if (knownPresets.has(id)) {
      state.soundQueue.push({
        kind: 'synth',
        preset: id as PendingSoundEvent['preset'],
        channel: 'sfx',
        volume: vol,
      });
    } else {
      state.soundQueue.push({ kind: 'asset', assetId: id, channel: 'sfx', volume: vol });
    }
  };
  const resolveLinkedObjects2D = (selfHandle: NexusObjectHandle, portId: string): NexusObjectHandle[] => {
    const raw = String(selfHandle?.params?.[`__port_${portId}`] ?? '').trim();
    if (!raw) return [];
    const seen = new Set<string>();
    const out: NexusObjectHandle[] = [];
    for (const part of raw.split(',')) {
      const ref = part.trim();
      if (!ref || seen.has(ref)) continue;
      const found = objectMap.get(ref) ?? state.scene.objects.find((o) => o.id === ref || o.name === ref);
      if (found && !seen.has(found.id)) {
        seen.add(found.id);
        out.push(build2DObjectHandle(found, state, objectMap, {}, input));
      }
    }
    return out;
  };
  return {
    dt,
    time: state.elapsed,
    is3D: false,
    findByName: (name, includeHidden = true) => {
      const f = state.scene.objects.find(
        (o) => (includeHidden || isObjectEffectivelyVisible(o, objectMap)) && o.name === name
      );
      return f ? build2DObjectHandle(f, state, objectMap, {}, input) : null;
    },
    findById: (id, includeHidden = true) => {
      const f = objectMap.get(id);
      return f && (includeHidden || isObjectEffectivelyVisible(f, objectMap))
        ? build2DObjectHandle(f, state, objectMap, {}, input)
        : null;
    },
    findByTag: (tag, includeHidden = false) =>
      state.scene.objects
        .filter((o) => (includeHidden || isObjectEffectivelyVisible(o, objectMap)) && o.tags?.includes(tag))
        .map((o) => build2DObjectHandle(o, state, objectMap, {}, input)),
    getAll: (includeHidden = false) =>
      state.scene.objects
        .filter((o) => includeHidden || isObjectEffectivelyVisible(o, objectMap))
        .map((o) => build2DObjectHandle(o, state, objectMap, {}, input)),
    getLinkedObjects: (selfHandle, portId) => resolveLinkedObjects2D(selfHandle, portId),
    getLinkedObject: (selfHandle, portId) => resolveLinkedObjects2D(selfHandle, portId)[0] ?? null,
    show: (nameOrId) => {
      const f = objectMap.get(nameOrId) ?? state.scene.objects.find((o) => o.name === nameOrId);
      if (!f) return null;
      f.visible = true;
      return build2DObjectHandle(f, state, objectMap, {}, input);
    },
    hide: (nameOrId) => {
      const f = objectMap.get(nameOrId) ?? state.scene.objects.find((o) => o.name === nameOrId);
      if (!f) return null;
      f.visible = false;
      const b = state.bodies.get(f.id);
      if (b) { b.vx = 0; b.vy = 0; }
      return build2DObjectHandle(f, state, objectMap, {}, input);
    },
    setVisible: (nameOrId, visible) => {
      const f = objectMap.get(nameOrId) ?? state.scene.objects.find((o) => o.name === nameOrId);
      if (!f) return null;
      f.visible = Boolean(visible);
      if (!f.visible) {
        const b = state.bodies.get(f.id);
        if (b) { b.vx = 0; b.vy = 0; }
      }
      return build2DObjectHandle(f, state, objectMap, {}, input);
    },
    spawnPrefab: (nameOrId, x = 640, y = 360) => {
      const pf = Array.from(state.prefabMap.values()).find(
        (p) => p.id === nameOrId || p.name === nameOrId
      );
      if (pf) {
        const list = spawnPrefabInstance(pf, x, y, state);
        for (const sp of list) objectMap.set(sp.id, sp);
        return list[0] ? build2DObjectHandle(list[0], state, objectMap, {}, input) : null;
      }
      return null;
    },
    destroyById: (id) => {
      const f = objectMap.get(id);
      if (f) f.visible = false;
    },
    emitEvent: (evName) => {
      if (evName) state.emittedEvents.push(evName);
    },
    events: {
      emit: (evName) => {
        if (evName) state.emittedEvents.push(evName);
      },
    },
    log: (msg) => {
      state.runtimeLogs.push(String(msg));
      if (state.runtimeLogs.length > 60) state.runtimeLogs.shift();
    },
    vars: {
      get: (name) => state.variables.get(name),
      set: (name, value) => {
        state.variables.set(name, value);
        persistVariableIfNeeded(state, name, value);
        if ((name === 'puntos' || name === 'score') && typeof value === 'number') state.score = value;
      },
      add: (name, delta) => {
        const next = (Number(state.variables.get(name) ?? 0) || 0) + delta;
        state.variables.set(name, next);
        persistVariableIfNeeded(state, name, next);
        if (name === 'puntos' || name === 'score') state.score = next;
        return next;
      },
    },
    audio: {
      play: playSfxFn,
      playSfx: playSfxFn,
      playMusic: (id, vol = 0.8) => {
        state.soundQueue.push({ kind: 'musicPlay', assetId: id, channel: 'music', volume: vol, loop: true });
      },
      stopMusic: () => state.soundQueue.push({ kind: 'musicStop', channel: 'music' }),
      setBusVolume: (bus, vol) =>
        state.soundQueue.push({ kind: 'setVolume', channel: 'sfx', setChannel: bus, volume: vol }),
      setBusMuted: (bus, muted) =>
        state.soundQueue.push({ kind: 'setVolume', channel: 'sfx', setChannel: bus, volume: muted ? 0 : 1 }),
    },
    particles: {
      burst: (x, y, presetOrColor = '#fde047', countOrPreset = 16, maybeCount) => {
        const count =
          typeof countOrPreset === 'number'
            ? countOrPreset
            : typeof maybeCount === 'number'
              ? maybeCount
              : 16;
        const rawStyle =
          typeof presetOrColor === 'string'
            ? presetOrColor
            : typeof countOrPreset === 'string'
              ? countOrPreset
              : '#fde047';
        const color = rawStyle.startsWith('#') ? rawStyle : '#fde047';
        state.particles.push({
          x,
          y,
          color,
          count: Math.max(4, Math.min(40, Number(count) || 14)),
          age: 0,
          duration: 0.45,
        });
      },
    },
    vfx: {
      emit: (opts) => {
        const tgt =
          typeof opts.target === 'string'
            ? state.scene.objects.find((o) => o.id === opts.target || o.name === opts.target)
            : opts.target?.id
              ? objectMap.get(opts.target.id)
              : undefined;
        const tgtW = tgt ? (tgt.parentId ? getWorldTransform(tgt, objectMap) : tgt.transform) : null;
        const x = opts.x ?? tgtW?.x ?? 640;
        const y = opts.y ?? tgtW?.y ?? 360;
        const presetId = (opts.preset ?? 'sparks') as 'fire' | 'smoke' | 'sparks' | 'magic' | 'explosion' | 'liquid' | 'waterfall' | 'ripple';
        const defs = getParticlePresetDefaults(presetId);
        emitParticlesFromConfig(
          state,
          x,
          y,
          {
            enabled: true,
            preset: presetId,
            rate: defs.rate ?? 30,
            maxParticles: defs.maxParticles ?? 140,
            speedMin: defs.speedMin ?? 80,
            speedMax: defs.speedMax ?? 220,
            angleDeg: defs.angleDeg ?? -90,
            spreadDeg: defs.spreadDeg ?? 360,
            gravity: defs.gravity ?? 120,
            sizeStart: defs.sizeStart ?? 6,
            sizeEnd: defs.sizeEnd ?? 1,
            lifetime: defs.lifetime ?? 0.6,
            colorStart: opts.color ?? defs.colorStart ?? '#fde047',
            colorEnd: defs.colorEnd ?? '#dc2626',
            blendAlpha: defs.blendAlpha ?? 1,
            particleShape: defs.particleShape,
            emitterShape: defs.emitterShape,
          },
          Math.max(4, Math.min(60, Number(opts.count ?? 20)))
        );
      },
      spawnBurst: (x, y, zOrPreset = 'sparks', presetOrColor, count = 20) => {
        const rawStyle = typeof zOrPreset === 'string' ? zOrPreset : presetOrColor ?? 'sparks';
        const isHex = rawStyle.startsWith('#');
        const presetId = (!isHex ? rawStyle : 'sparks') as 'fire' | 'smoke' | 'sparks' | 'magic' | 'explosion' | 'liquid' | 'waterfall' | 'ripple';
        const defs = getParticlePresetDefaults(presetId);
        emitParticlesFromConfig(
          state,
          x,
          y,
          {
            enabled: true,
            preset: presetId,
            rate: defs.rate ?? 30,
            maxParticles: defs.maxParticles ?? 140,
            speedMin: defs.speedMin ?? 80,
            speedMax: defs.speedMax ?? 220,
            angleDeg: defs.angleDeg ?? -90,
            spreadDeg: defs.spreadDeg ?? 360,
            gravity: defs.gravity ?? 120,
            sizeStart: defs.sizeStart ?? 6,
            sizeEnd: defs.sizeEnd ?? 1,
            lifetime: defs.lifetime ?? 0.6,
            colorStart: (isHex ? rawStyle : defs.colorStart) ?? '#fde047',
            colorEnd: defs.colorEnd ?? '#dc2626',
            blendAlpha: defs.blendAlpha ?? 1,
            particleShape: defs.particleShape,
          },
          Math.max(4, Math.min(60, Number(count) || 20))
        );
      },
    },
    tween: (target, props, durationSec = 0.35) => {
      const targetId = typeof target === 'string' ? target : target?.id;
      const obj = targetId
        ? state.scene.objects.find((o) => o.id === targetId || o.name === targetId)
        : undefined;
      if (!obj) return;
      const from: Record<string, number> = {};
      const to: Record<string, number> = {};
      for (const [k, v] of Object.entries(props)) {
        if (typeof v !== 'number' || !Number.isFinite(v)) continue;
        to[k] = v;
        if (k === 'x') from[k] = obj.transform.x;
        else if (k === 'y') from[k] = obj.transform.y;
        else if (k === 'rotation' || k === 'rz') from[k] = obj.transform.rotation;
        else if (k === 'scaleX') from[k] = obj.transform.scaleX;
        else if (k === 'scaleY') from[k] = obj.transform.scaleY;
        else if (k === 'opacity') from[k] = obj.opacity;
      }
      if (!state.scriptTweens) state.scriptTweens = [];
      state.scriptTweens.push({
        targetId: obj.id,
        elapsed: 0,
        duration: Math.max(0.02, durationSec),
        from,
        to,
      });
    },
    camera: {
      shake: (intensity = 8, duration = 0.25) => {
        state.shakeIntensity = Math.max(state.shakeIntensity, intensity);
        state.shakeTimeRemaining = Math.max(state.shakeTimeRemaining, duration);
      },
      switchCamera: (targetNameOrId) => {
        const followObj = state.scene.objects.find(
          (o) => o.id === targetNameOrId || o.name === targetNameOrId
        );
        if (followObj && state.scene.cameraConfig) {
          state.scene.cameraConfig.followObjectId = followObj.id;
        }
        state.cameraScriptLocked = false;
      },
      getForward: () => ({ x: 1, y: 0, z: 0 }),
      getRight: () => ({ x: 1, y: 0, z: 0 }),
      setPosition: (x, y) => {
        if (Number.isFinite(x)) state.cameraPos.x = x;
        if (Number.isFinite(y)) state.cameraPos.y = y;
        state.cameraScriptLocked = true;
      },
      lookAt: (x, y) => {
        if (Number.isFinite(x)) state.cameraPos.x = x - state.stage.width * 0.5;
        if (Number.isFinite(y)) state.cameraPos.y = y - state.stage.height * 0.5;
        state.cameraScriptLocked = true;
      },
      blendTo: (opts) => {
        if (opts.x !== undefined) state.cameraPos.x = opts.x;
        if (opts.y !== undefined) state.cameraPos.y = opts.y;
        state.cameraScriptLocked = true;
      },
    },
    scene: {
      load: (sceneRef) => {
        state.pendingSceneCommand = { kind: 'load', sceneId: sceneRef, transition: 'fadeBlack' };
      },
      restart: () => {
        state.pendingSceneCommand = { kind: 'restart', transition: 'fadeBlack' };
      },
      nextLevel: () => {
        state.pendingSceneCommand = { kind: 'nextLevel', transition: 'fadeBlack' };
      },
    },
    ui: {
      open: (target) => {
        const w = state.scene.objects.find((o) => o.type === 'ui_widget' && (o.id === target || o.name === target));
        if (w) w.visible = true;
        state.pendingUiCommands?.push({ op: 'open', target });
      },
      close: (target) => {
        const w = state.scene.objects.find((o) => o.type === 'ui_widget' && (o.id === target || o.name === target));
        if (w) w.visible = false;
        state.pendingUiCommands?.push({ op: 'close', target });
      },
      toggle: (target) => {
        const w = state.scene.objects.find((o) => o.type === 'ui_widget' && (o.id === target || o.name === target));
        if (w) w.visible = !w.visible;
        state.pendingUiCommands?.push({ op: 'toggle', target });
      },
      showToast: (text, durationSec = 2.5) => {
        if (!state.dynamicToasts) state.dynamicToasts = [];
        const clean = String(text ?? '').trim();
        if (!clean) return;
        state.dynamicToasts.push({ id: createId('toast'), text: clean, remaining: Math.max(0.4, durationSec) });
        if (state.dynamicToasts.length > 5) state.dynamicToasts.shift();
      },
      createWidget: (id, html, opts) => {
        if (!state.dynamicWidgets) state.dynamicWidgets = [];
        const idx = state.dynamicWidgets.findIndex((w) => w.id === id);
        const entry = {
          id,
          html: String(html ?? ''),
          x: opts?.x ?? 24,
          y: opts?.y ?? 24,
          width: opts?.width,
          height: opts?.height,
          css: opts?.css,
          style: opts?.style,
          visible: opts?.visible !== false,
        };
        if (idx >= 0) state.dynamicWidgets[idx] = entry;
        else state.dynamicWidgets.push(entry);
      },
      updateWidget: (id, patch) => {
        const w = state.dynamicWidgets?.find((item) => item.id === id);
        if (!w) return;
        if (patch.html !== undefined) w.html = patch.html;
        if (patch.text !== undefined) w.html = patch.text;
        if (patch.css !== undefined) w.css = patch.css;
        if (patch.x !== undefined) w.x = patch.x;
        if (patch.y !== undefined) w.y = patch.y;
        if (patch.width !== undefined) w.width = patch.width;
        if (patch.height !== undefined) w.height = patch.height;
        if (patch.style !== undefined) w.style = patch.style;
        if (patch.visible !== undefined) w.visible = Boolean(patch.visible);
      },
      removeWidget: (id) => {
        if (!state.dynamicWidgets) return;
        const idx = state.dynamicWidgets.findIndex((item) => item.id === id);
        if (idx >= 0) state.dynamicWidgets.splice(idx, 1);
      },
      clearWidgets: () => {
        if (state.dynamicWidgets) state.dynamicWidgets.length = 0;
      },
    },
    spawn: {
      clone: (nameOrId, x = 640, y = 360) => {
        const tpl = state.scene.objects.find((o) => o.id === nameOrId || o.name === nameOrId);
        if (tpl) {
          const sp = cloneTemplateObject(state, objectMap, tpl, x, y);
          return build2DObjectHandle(sp, state, objectMap, {}, input);
        }
        return build2DScriptApi(state, objectMap, dt, input).spawnPrefab(nameOrId, x, y);
      },
      primitive: (shape, opts = {}) => {
        const id = createId('prim2d');
        const size = Math.max(16, Number(opts.sx ?? 1) * 48);
        const hSize = Math.max(16, Number(opts.sy ?? 1) * 48);
        const obj: GameObjectData = {
          id,
          name: opts.name || `Forma_${state.scene.objects.length + 1}`,
          type: shape === 'sphere' ? 'circle' : 'rectangle',
          parentId: null,
          visible: true,
          locked: false,
          opacity: 1,
          layer: 'World',
          tags: ['spawned'],
          transform: {
            x: Number(opts.x ?? 640),
            y: Number(opts.y ?? 360),
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            width: size,
            height: hSize,
            anchorX: 0.5,
            anchorY: 0.5,
          },
          rectangle: shape !== 'sphere' ? { fillColor: opts.color || '#38bdf8', strokeColor: '#ffffff', strokeWidth: 0, cornerRadius: 4 } : undefined,
          circle: shape === 'sphere' ? { fillColor: opts.color || '#38bdf8', strokeColor: '#ffffff', strokeWidth: 0, radius: size * 0.5 } : undefined,
          components: opts.physics === false ? [] : [{ id: createId('cmp'), type: opts.dynamic ? 'rigidbody_box' : 'solid', enabled: true, config: {} }],
        };
        state.scene.objects.push(obj);
        objectMap.set(id, obj);
        state.bodies.set(id, createBodyForObject(obj));
        return build2DObjectHandle(obj, state, objectMap, {}, input);
      },
    },
    world: {
      raycast: (ox, oy, _oz, dx, dy, _dz, maxDist = 800) => {
        const dLen = Math.hypot(dx, dy) || 1;
        const ndx = dx / dLen;
        const ndy = dy / dLen;
        const steps = 32;
        for (let s = 1; s <= steps; s++) {
          const dist = (maxDist * s) / steps;
          const px = ox + ndx * dist;
          const py = oy + ndy * dist;
          for (const cand of state.scene.objects) {
            if (!cand.visible) continue;
            const cols = getWorldColliders(cand, objectMap);
            if (cols.some((c) => px >= c.left && px <= c.right && py >= c.top && py <= c.bottom)) {
              return { hit: true, objectId: cand.id, objectName: cand.name, distance: dist, x: px, y: py, z: 0 };
            }
          }
        }
        return { hit: false, distance: maxDist, x: ox + ndx * maxDist, y: oy + ndy * maxDist, z: 0 };
      },
      getTerrainHeight: () => 0,
      getSurfaceHeight: (x, _z = 0, surfaces) => {
        const surfaceIds = surfaces && surfaces.length > 0 ? new Set(surfaces.map((s) => s.id)) : null;
        let bestTop: number | null = null;
        for (const cand of state.scene.objects) {
          if (!isObjectEffectivelyVisible(cand, objectMap)) continue;
          if (surfaceIds) {
            if (!surfaceIds.has(cand.id)) continue;
          } else if (!shouldObjectActAsSolid2D(cand)) {
            continue;
          }
          const cols = getWorldColliders(cand, objectMap);
          for (const col of cols) {
            if (col.isSensor) continue;
            if (x >= col.left && x <= col.right) {
              if (bestTop === null || col.top < bestTop) bestTop = col.top;
            }
          }
        }
        return bestTop !== null ? bestTop : state.stage.height - 40;
      },
    },
    lights: {
      setSun: (opts) => {
        if (!state.scene.lighting) return;
        if (opts.intensity !== undefined) state.scene.lighting.ambientIntensity = opts.intensity;
        if (opts.color !== undefined) state.scene.lighting.ambientColor = opts.color;
      },
      setLight: (nameOrId, opts) => {
        const lObj = state.scene.objects.find((o) => o.id === nameOrId || o.name === nameOrId);
        if (!lObj || !lObj.light2d) return;
        if (opts.intensity !== undefined) lObj.light2d.intensity = opts.intensity;
        if (opts.color !== undefined) lObj.light2d.color = opts.color;
        if (opts.distance !== undefined) lObj.light2d.radius = opts.distance;
        if (opts.visible !== undefined) lObj.visible = Boolean(opts.visible);
      },
    },
    input: {
      isHeld: (k) => (input ? isKeyPressed(k, input) : false),
      justPressed: (k) => (input ? isKeyPressed(k, input) && !isKeyPressed(k, state.prevInput) : false),
      getAxis: () => {
        if (!input) return { x: 0, y: 0 };
        const kx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
        const ky = (input.down ? 1 : 0) - (input.up ? 1 : 0);
        const ax = Math.abs(input.axisX ?? 0) > 0.05 ? Number(input.axisX) : kx;
        const ay = Math.abs(input.axisY ?? 0) > 0.05 ? Number(input.axisY) : ky;
        return { x: ax, y: ay };
      },
    },
  };
}

function build2DSceneHandle(
  state: SimulationState,
  objectMap: Map<string, GameObjectData>,
  params: Record<string, unknown>,
  input?: InputState
): NexusObjectHandle {
  if (!state.scriptObjectData) state.scriptObjectData = new Map();
  const key = `__scene__:${state.scene.id}`;
  let data = state.scriptObjectData.get(key);
  if (!data) {
    data = {};
    state.scriptObjectData.set(key, data);
  }
  return {
    get id() { return state.scene.id; },
    get name() { return state.scene.name; },
    get type() { return 'scene'; },
    get tags() { return ['scene']; },
    x: 0,
    y: 0,
    z: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    rotation: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    opacity: 1,
    visible: true,
    isGrounded: false,
    speed: 0,
    data,
    params,
    hasTag: (tag) => tag === 'scene',
    addTag: () => {},
    removeTag: () => {},
    moveTowards: () => {},
    applyImpulse: () => {},
    setVelocity: () => {},
    playAnim: () => {},
    setAnimState: () => {},
    playState: () => {},
    call(methodName, ...args) {
      if (!state.compiledScripts) return undefined;
      for (const sid of state.scene.scriptIds ?? []) {
        const entry = state.compiledScripts.get(sid);
        const fn = entry?.hooks[methodName];
        if (typeof fn === 'function') {
          return (fn as (...a: unknown[]) => unknown)(
            build2DSceneHandle(state, objectMap, { ...(entry?.hooks.params ?? {}) }, input),
            ...args,
            build2DScriptApi(state, objectMap, 0, input)
          );
        }
      }
      return undefined;
    },
    destroy: () => {},
  };
}

function build2DObjectHandle(
  obj: GameObjectData,
  state: SimulationState,
  objectMap: Map<string, GameObjectData>,
  params: Record<string, unknown>,
  input?: InputState
): NexusObjectHandle {
  const body = state.bodies.get(obj.id);
  if (!state.scriptObjectData) state.scriptObjectData = new Map();
  let data = state.scriptObjectData.get(obj.id);
  if (!data) {
    data = {};
    state.scriptObjectData.set(obj.id, data);
  }
  return {
    get id() { return obj.id; },
    get name() { return obj.name; },
    get type() { return obj.type; },
    get tags() { return obj.tags ?? []; },
    get x() { return obj.transform.x; },
    set x(v: number) { if (Number.isFinite(v)) obj.transform.x = v; },
    get y() { return obj.transform.y; },
    set y(v: number) { if (Number.isFinite(v)) obj.transform.y = v; },
    get z() { return 0; },
    set z(_v: number) {},
    get rx() { return 0; },
    set rx(_v: number) {},
    get ry() { return 0; },
    set ry(_v: number) {},
    get rz() { return obj.transform.rotation; },
    set rz(v: number) { if (Number.isFinite(v)) obj.transform.rotation = v; },
    get rotation() { return obj.transform.rotation; },
    set rotation(v: number) { if (Number.isFinite(v)) obj.transform.rotation = v; },
    get vx() { return body?.vx ?? 0; },
    set vx(v: number) {
      if (body && Number.isFinite(v)) {
        body.vx = v;
        (body as BodyPhysicsState & { scriptVelocityDriven?: boolean }).scriptVelocityDriven = true;
      }
    },
    get vy() { return body?.vy ?? 0; },
    set vy(v: number) {
      if (body && Number.isFinite(v)) {
        body.vy = v;
        (body as BodyPhysicsState & { scriptVelocityDriven?: boolean }).scriptVelocityDriven = true;
      }
    },
    get vz() { return 0; },
    set vz(_v: number) {},
    get scaleX() { return obj.transform.scaleX; },
    set scaleX(v: number) { if (Number.isFinite(v)) obj.transform.scaleX = v; },
    get scaleY() { return obj.transform.scaleY; },
    set scaleY(v: number) { if (Number.isFinite(v)) obj.transform.scaleY = v; },
    get scaleZ() { return 1; },
    set scaleZ(_v: number) {},
    get opacity() { return obj.opacity; },
    set opacity(v: number) { if (Number.isFinite(v)) obj.opacity = v; },
    get visible() { return obj.visible; },
    set visible(v: boolean) { obj.visible = Boolean(v); },
    get isGrounded() { return Boolean(body?.grounded); },
    get speed() { return body ? Math.hypot(body.vx, body.vy) : 0; },
    data,
    params,
    hasTag(tag) {
      return Array.isArray(obj.tags) && obj.tags.includes(tag);
    },
    addTag(tag) {
      if (!Array.isArray(obj.tags)) obj.tags = [];
      if (tag && !obj.tags.includes(tag)) obj.tags.push(tag);
    },
    removeTag(tag) {
      if (Array.isArray(obj.tags)) obj.tags = obj.tags.filter((t) => t !== tag);
    },
    moveTowards(
      targetOrX: { x: number; y: number; z?: number } | number,
      speedOrY: number,
      dtOrMaxStep: number,
      maybeDt?: number
    ) {
      let tx = obj.transform.x;
      let ty = obj.transform.y;
      let maxStep = 0;
      if (typeof targetOrX === 'object' && targetOrX !== null) {
        tx = Number(targetOrX.x ?? obj.transform.x);
        ty = Number(targetOrX.y ?? obj.transform.y);
        maxStep = Number(speedOrY || 0) * Number(dtOrMaxStep || 0);
      } else {
        tx = Number(targetOrX);
        ty = Number(speedOrY);
        maxStep = maybeDt !== undefined ? Number(dtOrMaxStep || 0) * Number(maybeDt || 0) : Number(dtOrMaxStep || 0);
      }
      if (!Number.isFinite(tx) || !Number.isFinite(ty) || !Number.isFinite(maxStep) || maxStep <= 0) return;
      const dx = tx - obj.transform.x;
      const dy = ty - obj.transform.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.001) {
        const s = Math.min(d, maxStep);
        obj.transform.x += (dx / d) * s;
        obj.transform.y += (dy / d) * s;
      }
    },
    applyImpulse(ix, iy) {
      if (body) {
        body.vx += Number(ix || 0);
        body.vy += Number(iy || 0);
        (body as BodyPhysicsState & { scriptVelocityDriven?: boolean }).scriptVelocityDriven = true;
      }
    },
    setVelocity(vx, vy) {
      if (body) {
        body.vx = Number(vx || 0);
        body.vy = Number(vy || 0);
        (body as BodyPhysicsState & { scriptVelocityDriven?: boolean }).scriptVelocityDriven = true;
      }
    },
    playAnim(clipName) {
      if (obj.sprite?.animation) {
        obj.sprite.animation.activeClip = clipName;
        obj.sprite.animation.playing = true;
      }
    },
    setAnimState(stateName) {
      const states = obj.animStateMachine?.states ?? [];
      const matched = states.find((s) => s.name === stateName || s.id === stateName);
      const resolvedName = matched?.name ?? stateName;
      obj.stateMachine = {
        currentState: resolvedName,
        states: states.map((s) => s.name),
      };
      if (obj.sprite) {
        if (!obj.sprite.animation) {
          obj.sprite.animation = {
            enabled: true,
            cols: matched?.cols ?? 4,
            rows: matched?.rows ?? 1,
            frameCount: matched?.frameCount ?? 4,
            fps: 8,
            loop: true,
            playing: true,
          };
        }
        const anim = obj.sprite.animation;
        anim.enabled = true;
        anim.playing = true;
        anim.activeClip = matched?.clipName ?? stateName;
        if (matched) {
          anim.fsmActiveState = {
            stateName: matched.name,
            assetId: matched.assetId ?? obj.sprite.assetId,
            cols: matched.cols ?? anim.cols ?? 4,
            rows: matched.rows ?? anim.rows ?? 1,
            startFrame: matched.startFrame ?? 0,
            frameCount: matched.frameCount ?? anim.frameCount ?? 4,
            fps: Math.max(1, (anim.fps || 8) * Math.max(0.1, matched.timeScale || 1)),
            loop: matched.loopMode !== 'LoopOnce',
          };
        }
      }
    },
    playState(stateName) {
      this.setAnimState(stateName);
    },
    call(methodName, ...args) {
      if (!state.compiledScripts) return undefined;
      for (const b of obj.scriptBindings ?? []) {
        if (!b.enabled) continue;
        const entry = state.compiledScripts.get(b.scriptId);
        const fn = entry?.hooks[methodName];
        if (typeof fn === 'function') {
          const typedFn = fn as (...a: unknown[]) => unknown;
          const h = build2DObjectHandle(obj, state, objectMap, { ...(entry?.hooks.params ?? {}), ...(b.params ?? {}) }, input);
          const apiObj = build2DScriptApi(state, objectMap, 0, input);
          if (args.length === 0 && typedFn.length >= 3) {
            return typedFn(h, undefined, apiObj);
          }
          return typedFn(h, ...args, apiObj);
        }
      }
      return undefined;
    },
    destroy() {
      obj.visible = false;
    },
  };
}

export function stepSimulationFixed(
  state: SimulationState,
  rawDt: number,
  input: InputState
): SimulationState {
  const plan = planFixedStepPacing(state.accumulator, rawDt, FIXED_DT, 4, 0.08);
  state.accumulator = plan.nextAccumulator;
  for (let i = 0; i < plan.steps; i++) {
    stepSimulation(state, plan.stepDt, input);
  }
  return state;
}

function matchesCollisionTarget(
  obj: GameObjectData,
  mech: GameMechanic
): boolean {
  if (!obj.visible) return false;
  if (mech.trigger.target && obj.id === mech.trigger.target) return true;
  if (mech.trigger.tag && obj.tags?.includes(mech.trigger.tag)) return true;
  if (mech.trigger.layer && obj.layer === mech.trigger.layer) return true;
  return false;
}

export function stepSimulation(
  state: SimulationState,
  dtRaw: number,
  input: InputState
): SimulationState {
  const dt = Math.min(Math.max(dtRaw, 0), 0.05);
  state.elapsed += dt;

  if (state.dynamicToasts && state.dynamicToasts.length > 0) {
    for (let i = state.dynamicToasts.length - 1; i >= 0; i--) {
      state.dynamicToasts[i].remaining -= dt;
      if (state.dynamicToasts[i].remaining <= 0) state.dynamicToasts.splice(i, 1);
    }
  }
  if (state.shakeTimeRemaining > 0) {
    state.shakeTimeRemaining = Math.max(0, state.shakeTimeRemaining - dt);
  }
  if (state.screenFlash) {
    state.screenFlash.age += dt;
    if (state.screenFlash.age >= state.screenFlash.duration) {
      state.screenFlash = null;
    }
  }
  for (const [id, fl] of state.flashTimers.entries()) {
    fl.remaining -= dt;
    if (fl.remaining <= 0) {
      state.flashTimers.delete(id);
    }
  }
  state.particles = state.particles
    .map((pt) => ({ ...pt, age: pt.age + dt }))
    .filter((pt) => pt.age < pt.duration);

  const objects = state.scene.objects;
  const objectMap = new Map(objects.map((o) => [o.id, o]));
  const damageZones: Array<{ left: number; right: number; top: number; bottom: number; dps: number }> = [];
  const solids = collectSolidBoxes(objects, objectMap, damageZones);
  state.tileDamageZones = damageZones;

  const adapter2d = create2DRulesAdapter(state, objectMap, input);
  const effectiveDt = dt * (state.rulesStore?.timeScale ?? 1);

  // Actualizar temporizadores y mantenimientos de reglas (Wait, smoothFollow, orbit, etc.)
  stepRulesRuntimeMaintenance(adapter2d, effectiveDt);
  if (state.pendingWaits.length > 0) {
    const stillWaiting: PendingWaitAction[] = [];
    for (const w of state.pendingWaits) {
      w.remainingSec -= effectiveDt;
      if (w.remainingSec <= 0) {
        executeActionListWithAdapter(w.actions, w.mechId, adapter2d, {
          ownerId: w.ownerId,
          otherId: w.otherId,
        });
      } else {
        stillWaiting.push(w);
      }
    }
    state.pendingWaits = stillWaiting;
  }

  // Detectar botones UI pulsados
  const clickedSet = new Set(state.clickedObjectIds);
  state.clickedObjectIds = [];
  for (const cid of clickedSet) {
    const btn = objectMap.get(cid);
    if (btn && btn.visible && btn.type === 'ui_button' && btn.uiButton) {
      if (btn.uiButton.clickSoundAssetId) {
        state.soundQueue.push({
          kind: 'asset',
          assetId: btn.uiButton.clickSoundAssetId,
          channel: 'ui',
          volume: btn.uiButton.clickSoundVolume ?? 1,
        });
      } else if (btn.uiButton.clickSoundPreset !== 'none') {
        state.soundQueue.push({
          kind: 'synth',
          preset: (btn.uiButton.clickSoundPreset as PendingSoundEvent['preset']) || 'coin',
          channel: 'ui',
          volume: btn.uiButton.clickSoundVolume ?? 1,
        });
      }
      const act = btn.uiButton.onClickAction;
      if (act === 'load_scene' && btn.uiButton.targetSceneId) {
        state.pendingSceneCommand = {
          kind: 'load',
          sceneId: btn.uiButton.targetSceneId,
          transition: btn.uiButton.transition ?? 'fadeBlack',
        };
      } else if (act === 'overlay_scene' && btn.uiButton.targetSceneId) {
        state.pendingSceneCommand = {
          kind: 'overlay',
          sceneId: btn.uiButton.targetSceneId,
          transition: btn.uiButton.transition ?? 'none',
        };
      } else if (act === 'pop_scene') {
        state.pendingSceneCommand = { kind: 'pop' };
      } else if (act === 'restart_scene') {
        state.pendingSceneCommand = {
          kind: 'restart',
          transition: btn.uiButton.transition ?? 'fadeBlack',
        };
      } else if (act === 'next_level') {
        state.pendingSceneCommand = {
          kind: 'nextLevel',
          sceneId: state.scene.nextSceneId ?? undefined,
          transition: btn.uiButton.transition ?? 'fadeBlack',
        };
      } else if (act === 'emit_event' && btn.uiButton.eventName) {
        state.emittedEvents.push(btn.uiButton.eventName);
      }
    }
  }

  // Localizar jugadores (cualquier controlador jugable)
  const players: GameObjectData[] = [];
  for (const obj of objects) {
    if (!isObjectEffectivelyVisible(obj, objectMap)) continue;
    const isPlayer = obj.components.some(
      (c) =>
        c.enabled &&
        (c.type === 'player_platformer' ||
          c.type === 'player_topdown' ||
          c.type === 'movement.platformer_pro' ||
          c.type === 'movement.topdown_8dir' ||
          c.type === 'movement.vehicle_drift')
    );
    if (isPlayer) players.push(obj);
  }

  const zeroHealthObjectIds = new Set<string>();
  const wasKeyFn = (code: string) => isKeyPressed(code, state.prevInput);

  let gridNav2dCache: GridNav2D | null = null;
  let solidObjectsCache: GameObjectData[] | null = null;
  const ensureNav2d = () => {
    if (!gridNav2dCache) {
      gridNav2dCache = buildGridNav2D(state.scene, Math.max(1280, state.stage.width), Math.max(720, state.stage.height), 32);
    }
    if (!solidObjectsCache) {
      solidObjectsCache = objects.filter(
        (o) => isObjectEffectivelyVisible(o, objectMap) && o.components.some((c) => c.enabled && c.type === 'solid')
      );
    }
    return { nav: gridNav2dCache, solidObjs: solidObjectsCache };
  };

  // 1. Tweens + Comportamientos autónomos + Proyectiles
  for (const obj of objects) {
    if (!isObjectEffectivelyVisible(obj, objectMap)) continue;
    applyObjectTweens(obj, dt, state.tweenStates);

    const body = state.bodies.get(obj.id);
    if (!body) continue;

    if (body.invulnerableTimer > 0) {
      body.invulnerableTimer = Math.max(0, body.invulnerableTimer - dt);
    }

    for (const comp of obj.components) {
      if (!comp.enabled) continue;

      if (comp.type === 'spin') {
        const degPerSec = Number(comp.config.degPerSec ?? 90);
        obj.transform.rotation = (obj.transform.rotation + degPerSec * dt) % 360;
      } else if (comp.type === 'patrol') {
        const axis = comp.config.axis === 'y' ? 'y' : 'x';
        const distance = Number(comp.config.distance ?? 120);
        const speed = Number(comp.config.speed ?? 90);
        const omega = distance > 0 ? speed / distance : 0;
        body.patrolPhase += omega * dt;
        const offset = Math.sin(body.patrolPhase) * distance;
        const prevX = obj.transform.x;
        if (axis === 'x') {
          obj.transform.x = body.originX + offset;
          body.vx = dt > 0 ? (obj.transform.x - prevX) / dt : 0;
        } else {
          const prevY = obj.transform.y;
          obj.transform.y = body.originY + offset;
          body.vy = dt > 0 ? (obj.transform.y - prevY) / dt : 0;
        }
      } else if (comp.type === 'chase_player' && players.length > 0) {
        const baseSpeed = Number(comp.config.speed ?? 130);
        const detectRadius = Number(comp.config.detectRadius ?? 420);
        const stopDistance = Number(comp.config.stopDistance ?? 36);
        const target = players[0];
        const targetBody = state.bodies.get(target.id);
        const fleeRatio = Number(comp.config.fleeHealthRatio ?? obj.aiAgent?.fleeHealthRatio ?? 0.25);
        const insistRatio = Number(comp.config.insistDamageRatio ?? obj.aiAgent?.insistDamageRatio ?? 0.45);
        const myHpRatio = body.maxHealth > 0 ? body.health / body.maxHealth : 1;
        const targetHpRatio = targetBody && targetBody.maxHealth > 0 ? targetBody.health / targetBody.maxHealth : 1;
        const isFleeing = myHpRatio <= fleeRatio;
        const isInsisting = !isFleeing && targetHpRatio <= insistRatio;

        const dx = target.transform.x - obj.transform.x;
        const dy = target.transform.y - obj.transform.y;
        const dist = Math.hypot(dx, dy);

        const rawConeDeg = Number(comp.config.visionFovDeg ?? obj.aiAgent?.visionFovDeg ?? 360);
        const useCone =
          comp.config.requireVisionCone === true ||
          (comp.config.visionFovDeg !== undefined && rawConeDeg < 359) ||
          (Boolean(obj.aiAgent?.enabled) && rawConeDeg < 359);
        const visionFov = useCone ? Math.min(359, Math.max(10, Number(comp.config.visionFovDeg ?? obj.aiAgent?.visionFovDeg ?? 140))) : 360;
        const facingX = obj.sprite?.flipX ? -1 : 1;
        const cosHalfFov = Math.cos(((Math.min(360, visionFov) * 0.5) * Math.PI) / 180);
        const dot = dist > 0.001 ? (dx / dist) * facingX : 1;
        const inCone = !useCone || visionFov >= 359 || dot >= cosHalfFov || dist <= 96;
        const { nav, solidObjs } = ensureNav2d();
        const requireLos = comp.config.requireLineOfSight === true;
        const hasLos =
          !requireLos ||
          hasLineOfSight2D(
            { x: obj.transform.x, y: obj.transform.y },
            { x: target.transform.x, y: target.transform.y },
            solidObjs
          );

        const memKey = `chaseMem:${obj.id}`;
        const memDuration = Math.max(0, Number(comp.config.targetMemorySec ?? 3.5));
        const seesNow = inCone && hasLos && dist <= detectRadius;
        if (seesNow && memDuration > 0) {
          state.runtimeTimers.set(memKey, memDuration);
        } else {
          const prevMem = state.runtimeTimers.get(memKey) ?? 0;
          if (prevMem > 0) {
            state.runtimeTimers.set(memKey, Math.max(0, prevMem - dt));
          }
        }
        const hasMemory = (state.runtimeTimers.get(memKey) ?? 0) > 0;

        if ((isFleeing || ((seesNow || hasMemory) && dist <= detectRadius * (hasMemory ? 1.25 : 1))) && (isFleeing || dist > stopDistance) && dist > 0.001) {
          let goalX = isFleeing ? obj.transform.x - dx : target.transform.x;
          let goalY = isFleeing ? obj.transform.y - dy : target.transform.y;
          if (!isFleeing && !hasLineOfSight2D({ x: obj.transform.x, y: obj.transform.y }, { x: target.transform.x, y: target.transform.y }, solidObjs)) {
            const path = findPath2D(nav, { x: obj.transform.x, y: obj.transform.y }, { x: target.transform.x, y: target.transform.y });
            if (path.length > 0) {
              goalX = path[0].x;
              goalY = path[0].y;
            }
          }
          const gx = goalX - obj.transform.x;
          const gy = goalY - obj.transform.y;
          const gLen = Math.hypot(gx, gy) || 1;
          const spd = isFleeing ? baseSpeed * 1.12 : isInsisting ? baseSpeed * 1.25 : baseSpeed;
          body.vx = (gx / gLen) * spd;
          body.vy = (gy / gLen) * spd;
          obj.transform.x += body.vx * dt;
          resolveAxisHorizontal(obj, body, solids, objectMap);
          obj.transform.y += body.vy * dt;
          resolveAxisVertical(obj, body, solids, objectMap);
          if (obj.sprite) obj.sprite.flipX = body.vx < 0;
        } else {
          body.vx = 0;
          body.vy = 0;
        }
      } else if (comp.type === 'projectile') {
        obj.transform.x += body.vx * dt;
        obj.transform.y += body.vy * dt;
        if (comp.config.destroyOnSolid) {
          const pCols = getWorldColliders(obj, objectMap);
          if (solids.some((sb) => pCols.some((pc) => worldCollidersOverlap(pc, sb)))) {
            obj.visible = false;
          }
        }
        // Colisión de proyectil con objetos con salud o destructibles
        if (obj.visible) {
          const ownerId = String(comp.config.ownerId ?? '');
          const dmg = Number(comp.config.damage ?? 25);
          const pCols = getWorldColliders(obj, objectMap);
          for (const target of objects) {
            if (!target.visible || target.id === obj.id || target.id === ownerId) continue;
            const isEnemyProj = obj.layer === 'Enemy';
            const isTargetPlayer = players.some((p) => p.id === target.id);
            if (isEnemyProj && !isTargetPlayer) continue;
            if (!isEnemyProj && isTargetPlayer) continue;
            const canTakeDmg = target.components.some(
              (c) =>
                c.enabled &&
                (c.type === 'health' || c.type === 'combat.health_system' || c.type === 'arcade.destructible')
            );
            if (!canTakeDmg) continue;
            const tCols = getWorldColliders(target, objectMap);
            if (pCols.some((pc) => tCols.some((tc) => worldCollidersOverlap(pc, tc)))) {
              applyDamageToObject(state, target, dmg, 0.12);
              obj.visible = false;
              const burstColor = String(
                target.components.find((c) => c.type === 'arcade.destructible')?.config.burstColor ?? '#f97316'
              );
              state.particles.push({
                x: obj.transform.x,
                y: obj.transform.y,
                color: burstColor,
                count: 8,
                age: 0,
                duration: 0.25,
              });
              break;
            }
          }
        }
        if (body.lifetimeRemaining !== undefined) {
          body.lifetimeRemaining -= dt;
          if (body.lifetimeRemaining <= 0) {
            obj.visible = false;
          }
        }
      } else {
        const sceneCtx = state.scene.sceneContext ?? 'gameplay';
        const regEntry = getBehaviorEntry(comp.type);
        const allowedCtxs = comp.contexts ?? regEntry?.contexts;
        const isMenuOnlyScene = sceneCtx === 'menu' || sceneCtx === 'pause';
        const contextAllows =
          !allowedCtxs || allowedCtxs.length === 0
            ? !isMenuOnlyScene || comp.type.startsWith('ui.') || comp.type.startsWith('audio.') || comp.type.startsWith('portal.') || comp.type.startsWith('persistence.')
            : allowedCtxs.includes(sceneCtx) ||
              (sceneCtx === 'gameplay' && allowedCtxs.includes('open_world')) ||
              (sceneCtx === 'open_world' && allowedCtxs.includes('gameplay'));

        if (contextAllows) {
          stepExtendedObjectBehavior({
            obj,
            comp,
            state,
            objectMap,
            players,
            input,
            hasKey: isKeyPressed,
            wasKey: wasKeyFn,
            clickedIds: clickedSet,
            solids,
            resolveHorizontal: (o) => resolveAxisHorizontal(o, state.bodies.get(o.id)!, solids, objectMap),
            resolveVertical: (o) => resolveAxisVertical(o, state.bodies.get(o.id)!, solids, objectMap),
            dt,
            stage: state.stage,
          });
        }
      }
    }

    // Física genérica para objetos dinámicos sin controlador de jugador
    const isControlledPlayer = obj.components.some(
      (c) =>
        c.enabled &&
        (c.type === 'player_platformer' ||
          c.type === 'player_topdown' ||
          c.type === 'movement.platformer_pro' ||
          c.type === 'movement.topdown_8dir' ||
          c.type === 'movement.vehicle_drift')
    );
    if (!isControlledPlayer && obj.rigidbody?.bodyType === 'dynamic') {
      const rb = obj.rigidbody;
      body.vy += 1200 * (rb.gravityScale ?? 1) * dt;
      body.vx += body.ax * dt;
      body.vy += body.ay * dt;
      body.ax = 0;
      body.ay = 0;
      if (rb.linearDamping > 0) {
        const damp = Math.max(0, 1 - rb.linearDamping * dt);
        body.vx *= damp;
      }
      obj.transform.x += body.vx * dt;
      resolveAxisHorizontal(obj, body, solids, objectMap);
      obj.transform.y += body.vy * dt;
      resolveAxisVertical(obj, body, solids, objectMap);
    } else if (
      !isControlledPlayer &&
      (body as BodyPhysicsState & { scriptVelocityDriven?: boolean }).scriptVelocityDriven
    ) {
      obj.transform.x += body.vx * dt;
      obj.transform.y += body.vy * dt;
    }
  }

  // 2. Actualizar jugadores (Platformer estándar, Platformer Pro, Top-Down estándar)
  const jumpJustPressed =
    (input.jump && !state.prevInput.jump) || (input.up && !state.prevInput.up);
  const jumpReleased =
    (!input.jump && state.prevInput.jump) || (!input.up && state.prevInput.up);

  for (const obj of players) {
    const body = state.bodies.get(obj.id);
    if (!body) continue;

    const platPro = obj.components.find((c) => c.enabled && c.type === 'movement.platformer_pro');
    const plat = obj.components.find((c) => c.enabled && c.type === 'player_platformer');
    const topdown = obj.components.find((c) => c.enabled && c.type === 'player_topdown');

    if (platPro) {
      const cfg = platPro.config;
      const maxSpeed = Number(cfg.maxSpeed ?? 260);
      const accel = Number(cfg.acceleration ?? 1900);
      const decel = Number(cfg.deceleration ?? 2400);
      const jumpForce = Number(cfg.jumpForce ?? 520);
      const gravity = Number(cfg.gravity ?? 1320);
      const maxJumps = Math.max(1, Number(cfg.maxJumps ?? 2));
      const coyoteMax = Number(cfg.coyoteTime ?? 0.12);
      const keyMove =
        (isKeyPressed('ArrowRight', input) || isKeyPressed('KeyD', input) || input.right ? 1 : 0) -
        (isKeyPressed('ArrowLeft', input) || isKeyPressed('KeyA', input) || input.left ? 1 : 0);
      const moveInput =
        keyMove !== 0 ? keyMove : Math.abs(input.axisX ?? 0) > 0.05 ? Number(input.axisX) : 0;

      const dashKey = String(cfg.dashKey ?? 'ShiftLeft');
      const dashActKey = `ppro_dash:${obj.id}`;
      const dashCdKey = `ppro_cd:${obj.id}`;
      const dashAct = Math.max(0, (state.runtimeTimers.get(dashActKey) ?? 0) - dt);
      const dashCd = Math.max(0, (state.runtimeTimers.get(dashCdKey) ?? 0) - dt);
      state.runtimeTimers.set(dashActKey, dashAct);
      state.runtimeTimers.set(dashCdKey, dashCd);

      if (
        cfg.dashEnabled !== false &&
        isKeyPressed(dashKey, input) &&
        !wasKeyFn(dashKey) &&
        dashCd <= 0 &&
        dashAct <= 0
      ) {
        const dirX = moveInput !== 0 ? moveInput : obj.sprite?.flipX ? -1 : 1;
        const dirY = (input.down ? 1 : 0) - (input.up ? 1 : 0);
        const len = Math.hypot(dirX, dirY) || 1;
        const dashSpeed = Number(cfg.dashSpeed ?? 640);
        body.vx = (dirX / len) * dashSpeed;
        body.vy = (dirY / len) * dashSpeed * 0.65;
        state.runtimeTimers.set(dashActKey, Number(cfg.dashDuration ?? 0.16));
        state.runtimeTimers.set(dashCdKey, Number(cfg.dashCooldown ?? 0.5));
        state.soundQueue.push({ kind: 'synth', preset: 'step', channel: 'sfx', pitch: 1.6 });
      }

      if (body.grounded) {
        body.coyoteTimer = coyoteMax;
        body.jumpsUsed = 0;
      } else {
        body.coyoteTimer = Math.max(0, body.coyoteTimer - dt);
      }

      if (jumpJustPressed) {
        body.jumpBufferTimer = 0.12;
      } else {
        body.jumpBufferTimer = Math.max(0, body.jumpBufferTimer - dt);
      }

      if (dashAct <= 0) {
        body.vx = moveTowards(
          body.vx + body.ax * dt,
          moveInput * maxSpeed,
          (moveInput !== 0 ? accel : decel) * dt
        );
        body.ax = 0;
      }

      if (moveInput < 0 && obj.sprite) obj.sprite.flipX = true;
      if (moveInput > 0 && obj.sprite) obj.sprite.flipX = false;

      obj.transform.x += body.vx * dt;
      const hitWall = resolveAxisHorizontal(obj, body, solids, objectMap);

      // Wall-slide & Wall-jump
      const wallSliding = Boolean(
        cfg.wallSlideEnabled !== false && !body.grounded && hitWall && body.vy > 0
      );
      if (wallSliding && jumpJustPressed) {
        const wallKickX = Number(cfg.wallJumpForceX ?? 320);
        const wallKickY = Number(cfg.wallJumpForceY ?? 490);
        body.vx = (moveInput > 0 ? -1 : 1) * wallKickX;
        body.vy = -wallKickY;
        body.jumpBufferTimer = 0;
      } else {
        const canGroundJump = body.coyoteTimer > 0 && body.jumpsUsed === 0;
        const canAirJump = !canGroundJump && body.jumpsUsed < maxJumps && jumpJustPressed;
        if (body.jumpBufferTimer > 0 && (canGroundJump || canAirJump)) {
          body.vy = -jumpForce;
          body.grounded = false;
          body.coyoteTimer = 0;
          body.jumpBufferTimer = 0;
          body.jumpsUsed += 1;
          const jumpAssetId = String(cfg.jumpSoundAssetId ?? '');
          if (jumpAssetId) {
            state.soundQueue.push({ kind: 'asset', assetId: jumpAssetId, channel: 'sfx' });
          }
        }
      }

      if (jumpReleased && body.vy < 0) {
        body.vy *= 0.5;
      }

      if (dashAct <= 0) {
        const maxFall = wallSliding ? Number(cfg.wallSlideSpeed ?? 95) : 960;
        body.vy = Math.min(maxFall, body.vy + (gravity + body.ay) * dt);
        body.ay = 0;
      }

      obj.transform.y += body.vy * dt;
      resolveAxisVertical(obj, body, solids, objectMap);
    } else if (plat) {
      const params = resolvePlatformerConfig(plat.config);
      const keyMove = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const moveInput =
        keyMove !== 0 ? keyMove : Math.abs(input.axisX ?? 0) > 0.05 ? Number(input.axisX) : 0;

      if (body.grounded) {
        body.coyoteTimer = params.coyoteTime;
        body.jumpsUsed = 0;
      } else {
        body.coyoteTimer = Math.max(0, body.coyoteTimer - dt);
      }

      if (jumpJustPressed) {
        body.jumpBufferTimer = params.jumpBuffer;
      } else {
        body.jumpBufferTimer = Math.max(0, body.jumpBufferTimer - dt);
      }

      const targetVx = moveInput * params.maxSpeed;
      const accelRate =
        moveInput !== 0
          ? params.acceleration * (body.grounded ? 1 : params.airControl)
          : params.deceleration *
            (body.grounded ? params.groundFriction : params.airControl * 0.7);
      body.vx = moveTowards(body.vx + body.ax * dt, targetVx, accelRate * dt);
      body.ax = 0;

      if (moveInput < 0 && obj.sprite) obj.sprite.flipX = true;
      if (moveInput > 0 && obj.sprite) obj.sprite.flipX = false;

      const canGroundJump = body.coyoteTimer > 0 && body.jumpsUsed === 0;
      const canAirJump = !canGroundJump && body.jumpsUsed < params.maxJumps && jumpJustPressed;
      if (body.jumpBufferTimer > 0 && (canGroundJump || canAirJump)) {
        body.vy = -params.jumpForce;
        body.grounded = false;
        body.coyoteTimer = 0;
        body.jumpBufferTimer = 0;
        body.jumpsUsed += 1;
        const jumpAssetId = String(plat.config.jumpSoundAssetId ?? '');
        if (jumpAssetId) {
          state.soundQueue.push({ kind: 'asset', assetId: jumpAssetId, channel: 'sfx' });
        }
      }

      if (jumpReleased && body.vy < 0) {
        body.vy *= params.variableJumpCut;
      }

      const grav = body.vy > 0 ? params.gravity * params.fallGravityMultiplier : params.gravity;
      body.vy = Math.min(params.maxFallSpeed, body.vy + (grav + body.ay) * dt);
      body.ay = 0;

      obj.transform.x += body.vx * dt;
      const hitWall = resolveAxisHorizontal(obj, body, solids, objectMap);

      // Complemento opcional movement.wall_slide
      const wallSlideComp = obj.components.find((c) => c.enabled && c.type === 'movement.wall_slide');
      if (wallSlideComp && !body.grounded && hitWall && body.vy > 0) {
        body.vy = Math.min(body.vy, Number(wallSlideComp.config.slideMaxFall ?? 90));
        if (jumpJustPressed) {
          body.vx = (moveInput > 0 ? -1 : 1) * Number(wallSlideComp.config.kickX ?? 300);
          body.vy = -Number(wallSlideComp.config.kickY ?? 480);
        }
      }

      obj.transform.y += body.vy * dt;
      resolveAxisVertical(obj, body, solids, objectMap);
    } else if (topdown) {
      const params = resolveTopDownConfig(topdown.config);
      const keyMx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const keyMy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
      let mx = keyMx !== 0 ? keyMx : Math.abs(input.axisX ?? 0) > 0.05 ? Number(input.axisX) : 0;
      let my = keyMy !== 0 ? keyMy : Math.abs(input.axisY ?? 0) > 0.05 ? Number(input.axisY) : 0;
      const mag = Math.hypot(mx, my);
      if (mag > 1) {
        mx /= mag;
        my /= mag;
      }
      const rateX = mx !== 0 ? params.acceleration : params.deceleration;
      const rateY = my !== 0 ? params.acceleration : params.deceleration;
      body.vx = moveTowards(body.vx + body.ax * dt, mx * params.maxSpeed, rateX * dt);
      body.vy = moveTowards(body.vy + body.ay * dt, my * params.maxSpeed, rateY * dt);
      body.ax = 0;
      body.ay = 0;

      if (mx < 0 && obj.sprite) obj.sprite.flipX = true;
      if (mx > 0 && obj.sprite) obj.sprite.flipX = false;

      obj.transform.x += body.vx * dt;
      resolveAxisHorizontal(obj, body, solids, objectMap);

      obj.transform.y += body.vy * dt;
      resolveAxisVertical(obj, body, solids, objectMap);
    }
  }

  // 3. Evaluar Máquina de Estados de Animación 2D y/o vincular reproducción al movimiento
  for (const obj of objects) {
    if (!obj.visible || obj.type !== 'sprite' || !obj.sprite) continue;
    const body = state.bodies.get(obj.id);
    if (!body) continue;

    const fsm = obj.animStateMachine;
    if (fsm && fsm.states.length > 0) {
      const curState =
        obj.sprite.animation?.fsmActiveState?.stateName ??
        obj.stateMachine?.currentState ??
        '';
      const animTimerKey = `fsm_t:${obj.id}`;
      const animElapsed = state.runtimeTimers.get(animTimerKey) ?? 0;
      const curNode = fsm.states.find((s) => s.name === curState || s.id === curState);
      const baseFps = obj.sprite.animation?.fps || 8;
      const curFps = Math.max(1, baseFps * Math.max(0.1, curNode?.timeScale ?? 1));
      const curFrames = Math.max(1, curNode?.frameCount ?? obj.sprite.animation?.frameCount ?? 4);
      const clipDuration = curFrames / curFps;
      const animProgress = curNode ? Math.min(1, animElapsed / Math.max(0.05, clipDuration)) : 0;
      const animFinished = Boolean(
        curNode && curNode.loopMode === 'LoopOnce' && animElapsed >= clipDuration
      );

      const justPressed2d = new Set<string>();
      if (input.justPressedKeys) {
        for (const k of input.justPressedKeys) justPressed2d.add(k);
      }
      if (input.pressedKeys) {
        const prevSet2d =
          state.prevInput.pressedKeys instanceof Set
            ? state.prevInput.pressedKeys
            : new Set(state.prevInput.pressedKeys ?? []);
        for (const k of input.pressedKeys) {
          if (!prevSet2d.has(k)) justPressed2d.add(k);
        }
      }

      const dirList: AnimDirection8[] = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];
      const dirKey = `fsm_dir:${obj.id}`;
      const savedDirIdx = state.runtimeTimers.get(dirKey);
      const lastDir8 =
        savedDirIdx !== undefined && savedDirIdx >= 0 && savedDirIdx < dirList.length
          ? dirList[savedDirIdx]
          : undefined;
      const curFsmState = obj.sprite.animation?.fsmActiveState;
      const activeVariantKey = curFsmState
        ? `${curFsmState.stateName}:${curFsmState.startFrame}:${curFsmState.flipX ? 1 : 0}:${curFsmState.assetId ?? ''}`
        : undefined;

      const res = stepAnimationFSM(fsm, curState, {
        speed: Math.hypot(body.vx, body.vy),
        vy: -body.vy,
        isGrounded: body.grounded,
        animFinished,
        animProgress,
        moveX: body.vx,
        moveY: body.vy,
        lastDir8,
        spriteFlipX: Boolean(obj.sprite.flipX),
        heldKeys: input.pressedKeys,
        justPressedKeys: justPressed2d,
        variables: state.variables,
      });
      if (res) {
        if (res.resolvedDir) {
          const dIdx = dirList.indexOf(res.resolvedDir);
          if (dIdx >= 0) state.runtimeTimers.set(dirKey, dIdx);
        }
        const nextCols = res.cols ?? res.node.cols ?? obj.sprite.animation?.cols ?? 4;
        const nextRows = res.rows ?? res.node.rows ?? obj.sprite.animation?.rows ?? 1;
        const nextStart = res.startFrame ?? res.node.startFrame ?? 0;
        const nextCount = res.frameCount ?? res.node.frameCount ?? obj.sprite.animation?.frameCount ?? 4;
        const nextAid = res.assetId ?? res.node.assetId ?? obj.sprite.assetId;
        const nextKey = `${res.stateName}:${nextStart}:${res.flipX ? 1 : 0}:${nextAid ?? ''}`;
        const variantSwitched = Boolean(
          res.activeVariantId && activeVariantKey !== nextKey
        );

        if (res.changed || variantSwitched || !obj.sprite.animation?.fsmActiveState) {
          state.runtimeTimers.set(animTimerKey, 0);
          if (!obj.sprite.animation) {
            obj.sprite.animation = {
              enabled: true,
              cols: nextCols,
              rows: nextRows,
              frameCount: nextCount,
              fps: 8,
              loop: true,
              playing: true,
            };
          }
          const anim = obj.sprite.animation;
          anim.enabled = true;
          anim.playing = true;
          anim.activeClip = res.clipName;
          anim.fsmActiveState = {
            stateName: res.stateName,
            assetId: nextAid,
            cols: nextCols,
            rows: nextRows,
            startFrame: nextStart,
            frameCount: nextCount,
            fps: Math.max(1, (anim.fps || 8) * Math.max(0.1, res.timeScale)),
            loop: res.loopMode !== 'LoopOnce',
            flipX: res.flipX,
          };
          if (res.flipX !== undefined) {
            obj.sprite.flipX = res.flipX;
          }
          obj.stateMachine = {
            currentState: res.stateName,
            states: fsm.states.map((s) => s.name),
          };
        } else {
          const nextEl = animElapsed + dt;
          state.runtimeTimers.set(animTimerKey, nextEl);
          // Disparar Animation Frame Events 2D
          const evList = [
            ...(res.node.frameEvents ?? []),
            ...(obj.sprite.frameEvents ?? []),
          ];
          if (evList.length > 0) {
            const prevFrame = Math.floor(animElapsed * curFps) % curFrames;
            const curFrame = Math.floor(nextEl * curFps) % curFrames;
            if (curFrame !== prevFrame || animElapsed === 0) {
              for (const fe of evList) {
                if (fe.frameIndex === curFrame) {
                  if (fe.eventName) state.emittedEvents.push(fe.eventName);
                  if (fe.soundAssetId) {
                    state.soundQueue.push({
                      kind: 'asset',
                      assetId: fe.soundAssetId,
                      channel: 'sfx',
                      spatialX: obj.transform.x,
                      spatialY: obj.transform.y,
                    });
                  }
                }
              }
            }
          }
        }
        continue;
      }
    }

    const anim = obj.sprite.animation;
    if (!anim?.enabled || !anim.linkToMovement) continue;

    const hasPlatformer = obj.components.some(
      (c) => c.enabled && (c.type === 'player_platformer' || c.type === 'movement.platformer_pro')
    );
    const movingHoriz = Math.abs(body.vx) > 8;
    const movingAny = movingHoriz || Math.abs(body.vy) > 8;

    let desiredClip = 'idle';
    if (hasPlatformer && !body.grounded && Math.abs(body.vy) > 25) {
      desiredClip = body.vy < 0 ? 'jump' : 'fall';
    } else if (hasPlatformer ? movingHoriz : movingAny) {
      desiredClip = 'walk';
    }

    if (anim.clips && anim.clips.length > 0) {
      const hasDesired = anim.clips.some((c) => c.name === desiredClip);
      anim.activeClip = hasDesired
        ? desiredClip
        : movingAny && anim.clips.some((c) => c.name === 'walk')
          ? 'walk'
          : anim.clips[0].name;
      anim.playing = true;
    } else {
      anim.activeClip = desiredClip;
      anim.playing = movingHoriz || (!hasPlatformer && movingAny);
    }
  }

  // 4. Comprobar sensores integrados (checkpoint, goal_portal) y salud en cero
  for (const obj of objects) {
    const body = state.bodies.get(obj.id);
    if (body && body.health <= 0 && getHealthComponent(obj)) {
      zeroHealthObjectIds.add(obj.id);
    }
  }
  if (players.length > 0) {
    const playerCols = players.map((p) => ({ obj: p, cols: getWorldColliders(p, objectMap) }));
    for (const obj of objects) {
      if (!obj.visible) continue;
      const cp = obj.components.find((c) => c.enabled && c.type === 'checkpoint');
      const goal = obj.components.find((c) => c.enabled && c.type === 'goal_portal');
      if (!cp && !goal) continue;
      const objCols = getWorldColliders(obj, objectMap);
      const hit = playerCols.some(({ cols }) =>
        cols.some((pc) =>
          objCols.some(
            (oc) => pc.left < oc.right && pc.right > oc.left && pc.top < oc.bottom && pc.bottom > oc.top
          )
        )
      );
      if (hit) {
        if (cp) {
          state.checkpoint = { x: obj.transform.x, y: obj.transform.y };
          if (cp.config.healOnTouch) {
            for (const { obj: p } of playerCols) {
              const pb = state.bodies.get(p.id);
              if (pb) pb.health = pb.maxHealth;
            }
          }
        }
        if (goal && !state.pendingSceneCommand) {
          const targetId = String(goal.config.targetSceneId ?? state.scene.nextSceneId ?? '');
          state.pendingSceneCommand = targetId
            ? {
                kind: 'load',
                sceneId: targetId,
                transition: (goal.config.transition as SceneTransitionType) ?? 'fadeBlack',
              }
            : {
                kind: 'nextLevel',
                transition: (goal.config.transition as SceneTransitionType) ?? 'fadeBlack',
              };
        }
      }
    }
    if (damageZones.length > 0) {
      for (const { obj: p, cols } of playerCols) {
        const dzHit = damageZones.find((dz) =>
          cols.some((pc) => pc.left < dz.right && pc.right > dz.left && pc.top < dz.bottom && pc.bottom > dz.top)
        );
        if (dzHit) {
          applyDamageToObject(state, p, Math.max(1, dzHit.dps * 0.25), 0.35);
        }
      }
    }
  }

  // 5. Evaluar reglas estructuradas (GameMechanic[] — Sistema Completo Sin Techo)
  const mechanics = [...(state.scene.mechanics ?? [])]
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));

  const collisionHandledIds = new Set<string>();
  for (const m of mechanics) {
    if (
      m.enabled &&
      (m.trigger.event === 'collision.enter' || m.trigger.event === 'trigger.enter') &&
      m.trigger.target
    ) {
      collisionHandledIds.add(m.trigger.target);
    }
  }

  const nextActiveCollisions = new Set<string>();
  const nextActiveTriggers = new Set<string>();
  const nextActiveAreas = new Set<string>();
  const emittedThisFrame = [...state.emittedEvents];
  state.emittedEvents = [];
  const portalEventsThisFrame = [...state.portalEventsQueue];
  state.portalEventsQueue = [];
  const countdownZeroThisFrame = [...state.countdownZeroQueue];
  state.countdownZeroQueue = [];

  // Actualizar estado extendido del store de reglas desde input/frame actual
  const rulesStore = state.rulesStore ?? (state.rulesStore = createRulesRuntimeStore());
  rulesStore.paused = state.paused;
  rulesStore.mouseX = input.pointerX ?? rulesStore.mouseX;
  rulesStore.mouseY = input.pointerY ?? rulesStore.mouseY;
  rulesStore.mouseDown = Boolean(input.pointerDown);
  rulesStore.mouseRightJustPressed = Boolean(input.mouseRightJustPressed);
  rulesStore.mouseDoubleClicked = Boolean(input.mouseDoubleClicked);
  rulesStore.wheelDeltaY = input.wheelDeltaY ?? 0;
  rulesStore.prevHoveredObjectId = rulesStore.hoveredObjectId;
  rulesStore.hoveredObjectId = state.hoveredObjectId;
  rulesStore.touchCount = input.touchCount ?? 0;
  rulesStore.pinchScale = input.pinchScale ?? 1;
  if (input.tilt) rulesStore.tilt = input.tilt;
  rulesStore.deviceShaken = Boolean(input.deviceShaken);
  if (input.gamepadButtons) rulesStore.gamepadButtons = input.gamepadButtons;
  if (input.gamepadAxes) rulesStore.gamepadAxes = input.gamepadAxes;
  rulesStore.gamepadConnected = Boolean(input.gamepadConnected);
  if (input.deviceKind) rulesStore.deviceKind = input.deviceKind;
  if (input.orientation) rulesStore.orientation = input.orientation;
  if (input.windowFocused !== undefined) rulesStore.windowFocused = input.windowFocused;

  // Recoger eventos automáticos de movimiento/salud/pantalla/estado por objeto
  const autoEvents: RuleTriggerDispatch[] = [...rulesStore.eventQueue];
  rulesStore.eventQueue = [];

  for (const evName of emittedThisFrame) {
    autoEvents.push({ event: 'custom.event', eventName: evName });
  }
  if (portalEventsThisFrame.includes('adClosed')) autoEvents.push({ event: 'portal.adClosed' });
  if (portalEventsThisFrame.includes('rewarded')) autoEvents.push({ event: 'portal.rewarded' });
  for (const cVar of countdownZeroThisFrame) {
    autoEvents.push({ event: 'countdown.zero', variable: cVar });
  }
  if (input.typedText) autoEvents.push({ event: 'input.text', value: input.typedText });
  if (input.windowFocused === false && state.prevWindowFocused !== false) autoEvents.push({ event: 'window.blur' });
  if (input.windowFocused === true && state.prevWindowFocused === false) autoEvents.push({ event: 'window.focus' });
  state.prevWindowFocused = input.windowFocused ?? true;
  if (input.windowResized) autoEvents.push({ event: 'window.resize' });
  if (input.gamepadConnected && !state.prevGamepadConnected) autoEvents.push({ event: 'gamepad.connected' });
  if (input.gamepadConnected === false && state.prevGamepadConnected) autoEvents.push({ event: 'gamepad.disconnected' });
  state.prevGamepadConnected = Boolean(input.gamepadConnected);

  if (rulesStore.hoveredObjectId && rulesStore.hoveredObjectId !== rulesStore.prevHoveredObjectId) {
    autoEvents.push({ event: 'mouse.enter', ownerId: rulesStore.hoveredObjectId });
  }
  if (rulesStore.prevHoveredObjectId && rulesStore.hoveredObjectId !== rulesStore.prevHoveredObjectId) {
    autoEvents.push({ event: 'mouse.exit', ownerId: rulesStore.prevHoveredObjectId });
  }

  for (const obj of objects) {
    const body = state.bodies.get(obj.id);
    if (body) {
      const wasG = state.prevGrounded?.get(obj.id) ?? false;
      if (!wasG && body.grounded) autoEvents.push({ event: 'movement.landed', ownerId: obj.id });
      if (wasG && !body.grounded && body.vy < -20) autoEvents.push({ event: 'movement.jumped', ownerId: obj.id });
      if (!body.grounded && body.vy > 20 && (body.ay >= 0)) autoEvents.push({ event: 'movement.falling', ownerId: obj.id });
      state.prevGrounded?.set(obj.id, body.grounded);

      const prevHp = state.prevHealth?.get(obj.id) ?? body.health;
      if (body.health !== prevHp) {
        autoEvents.push({ event: 'health.changed', ownerId: obj.id, value: body.health });
        const pct = body.maxHealth > 0 ? (body.health / body.maxHealth) * 100 : 0;
        if (pct > 0 && pct <= 25) autoEvents.push({ event: 'health.lowPct', ownerId: obj.id, value: pct });
        if (body.health >= body.maxHealth && body.maxHealth > 0) autoEvents.push({ event: 'health.full', ownerId: obj.id });
      }
      state.prevHealth?.set(obj.id, body.health);
    }
    const onScr = adapter2d.isObjectOnScreen(obj.id);
    const wasOnScr = state.prevOnScreen?.has(obj.id) ?? onScr;
    if (onScr && !wasOnScr) autoEvents.push({ event: 'object.enterScreen', ownerId: obj.id });
    if (!onScr && wasOnScr) autoEvents.push({ event: 'object.exitScreen', ownerId: obj.id });
    if (onScr) state.prevOnScreen?.add(obj.id);
    else state.prevOnScreen?.delete(obj.id);

    const curState = obj.stateMachine?.currentState ?? '';
    const prevState = state.prevStates?.get(obj.id) ?? '';
    if (curState && curState !== prevState) {
      autoEvents.push({ event: 'state.changed', ownerId: obj.id, eventName: curState });
      state.prevStates?.set(obj.id, curState);
    }
  }

  for (const mech of mechanics) {
    const ev = mech.trigger.event;
    if (ev === 'rule.subroutine') continue;

    let triggered = false;
    const matchedContexts: Array<{ ownerId?: string; otherId?: string }> = [];

    if (ev === 'scene.start' && !state.sceneStarted) {
      triggered = true;
    } else if (ev === 'scene.paused' && state.paused) {
      triggered = true;
    } else if (ev === 'game.paused' && state.paused) {
      triggered = true;
    } else if (ev === 'game.resumed' && !state.paused && state.sceneStarted) {
      // Disparado al reanudar o mediante cola
      if (autoEvents.some((a) => a.event === 'game.resumed')) triggered = true;
    } else if (ev === 'tick') {
      triggered = true;
    } else if (ev === 'ui.click') {
      if (mech.trigger.target && clickedSet.has(mech.trigger.target)) triggered = true;
    } else if (ev === 'mouse.clickGlobal' && input.pointerJustPressed) {
      triggered = true;
    } else if (ev === 'mouse.hold' && input.pointerDown) {
      triggered = true;
    } else if (ev === 'mouse.release' && input.pointerJustReleased) {
      triggered = true;
    } else if (ev === 'mouse.rightClick' && input.mouseRightJustPressed) {
      triggered = true;
    } else if (ev === 'mouse.doubleClick' && input.mouseDoubleClicked) {
      triggered = true;
    } else if (ev === 'mouse.wheel' && (input.wheelDeltaY ?? 0) !== 0) {
      triggered = true;
    } else if (ev === 'touch.swipe' && input.swipeDir) {
      const expected = mech.trigger.swipeDir ?? 'any';
      if (expected === 'any' || expected === input.swipeDir) triggered = true;
    } else if (ev === 'touch.tap' && input.pointerJustPressed) {
      triggered = true;
    } else if (ev === 'touch.doubleTap' && (input.justDoubleTapped || input.mouseDoubleClicked)) {
      triggered = true;
    } else if (ev === 'touch.longPress' && input.justLongPressed) {
      triggered = true;
    } else if (ev === 'drag.start' && input.dragState === 'start') {
      triggered = true;
    } else if (ev === 'drag.move' && input.dragState === 'move') {
      triggered = true;
    } else if (ev === 'drag.end' && input.dragState === 'end') {
      triggered = true;
    } else if (ev === 'touch.pinch' && input.pinchScale !== undefined && Math.abs(input.pinchScale - 1) > 0.01) {
      triggered = true;
    } else if (ev === 'touch.multi' && (input.touchCount ?? 0) >= 2) {
      triggered = true;
    } else if (ev === 'device.tilt' && input.tilt && (Math.abs(input.tilt.beta) > 5 || Math.abs(input.tilt.gamma) > 5)) {
      triggered = true;
    } else if (ev === 'device.shake' && input.deviceShaken) {
      triggered = true;
    } else if (ev === 'input.pressed' || ev === 'input.held' || ev === 'input.released') {
      const key = mech.trigger.key ?? 'Space';
      const isDown = isKeyPressed(key, input);
      const wasDown = isKeyPressed(key, state.prevInput);
      if (ev === 'input.pressed' && isDown && !wasDown) triggered = true;
      else if (ev === 'input.held' && isDown) triggered = true;
      else if (ev === 'input.released' && !isDown && wasDown) triggered = true;
    } else if (ev === 'input.anyKey') {
      const keys = adapter2d.getAllPressedKeys();
      if (keys.some((k) => !isKeyPressed(k, state.prevInput))) triggered = true;
    } else if (ev === 'input.combo') {
      const parts = String(mech.trigger.keyCombo ?? mech.trigger.key ?? '').split('+').map((s) => s.trim()).filter(Boolean);
      if (parts.length > 0 && parts.every((k) => isKeyPressed(k, input)) && parts.some((k) => !isKeyPressed(k, state.prevInput))) {
        triggered = true;
      }
    } else if (ev === 'input.sequence') {
      const seq = String(mech.trigger.keyCombo ?? mech.trigger.key ?? '').split('>').map((s) => s.trim()).filter(Boolean);
      if (seq.length > 0) {
        const prog = rulesStore.sequenceProgress.get(mech.id) ?? { idx: 0, lastTime: -10 };
        if (rulesStore.elapsed - prog.lastTime > 1.2) prog.idx = 0;
        const expectedKey = seq[prog.idx];
        if (expectedKey && isKeyPressed(expectedKey, input) && !isKeyPressed(expectedKey, state.prevInput)) {
          prog.idx += 1;
          prog.lastTime = rulesStore.elapsed;
          if (prog.idx >= seq.length) {
            prog.idx = 0;
            triggered = true;
          }
          rulesStore.sequenceProgress.set(mech.id, prog);
        }
      }
    } else if (ev === 'input.doubleTap') {
      const key = mech.trigger.key ?? 'KeyD';
      if (isKeyPressed(key, input) && !isKeyPressed(key, state.prevInput)) {
        const prevT = rulesStore.doubleTapLastTime.get(`${mech.id}:${key}`) ?? -10;
        if (rulesStore.elapsed - prevT <= 0.35) triggered = true;
        rulesStore.doubleTapLastTime.set(`${mech.id}:${key}`, rulesStore.elapsed);
      }
    } else if (ev === 'gamepad.button') {
      const btn = Number(mech.trigger.gamepadButton ?? 0);
      if (rulesStore.gamepadButtons[btn]) triggered = true;
    } else if (ev === 'gamepad.axis') {
      const ax = Number(mech.trigger.gamepadAxis ?? 0);
      if (Math.abs(rulesStore.gamepadAxes[ax] ?? 0) > 0.2) triggered = true;
    } else if (ev === 'timer.elapsed') {
      const interval = Math.max(0.05, Number(mech.trigger.intervalSec ?? 1));
      const acc = (state.timerAccumulators.get(mech.id) ?? 0) + effectiveDt;
      if (acc >= interval) {
        state.timerAccumulators.set(mech.id, acc - interval);
        triggered = true;
      } else {
        state.timerAccumulators.set(mech.id, acc);
      }
    } else if (ev === 'timer.random') {
      const minS = Math.max(0.05, Number(mech.trigger.minIntervalSec ?? 1));
      const maxS = Math.max(minS, Number(mech.trigger.maxIntervalSec ?? 3));
      if (!rulesStore.randomTimerTargets.has(mech.id)) {
        rulesStore.randomTimerTargets.set(mech.id, minS + Math.random() * (maxS - minS));
      }
      const acc = (state.timerAccumulators.get(mech.id) ?? 0) + effectiveDt;
      const tgtS = rulesStore.randomTimerTargets.get(mech.id)!;
      if (acc >= tgtS) {
        state.timerAccumulators.set(mech.id, 0);
        rulesStore.randomTimerTargets.set(mech.id, minS + Math.random() * (maxS - minS));
        triggered = true;
      } else {
        state.timerAccumulators.set(mech.id, acc);
      }
    } else if (ev === 'music.beat') {
      const bpm = Math.max(20, Number(mech.trigger.bpm ?? 120));
      const beatSec = 60 / bpm;
      const curBeat = Math.floor(rulesStore.elapsed / beatSec);
      const prevBeat = rulesStore.beatLastCount.get(mech.id) ?? -1;
      if (curBeat > prevBeat && rulesStore.elapsed > 0) {
        rulesStore.beatLastCount.set(mech.id, curBeat);
        triggered = true;
      }
    } else if (ev === 'world.timeReached') {
      const targetHour = Number(mech.trigger.targetHour ?? 18);
      if (Math.abs(rulesStore.worldTimeOfDay - targetHour) < 0.15) triggered = true;
    } else if (ev === 'time.elapsedReached') {
      const targetSec = Number(mech.trigger.intervalSec ?? mech.trigger.threshold ?? 10);
      const k = `elapsed:${mech.id}`;
      if (rulesStore.elapsed >= targetSec && !rulesStore.thresholdCrossed.get(k)) {
        rulesStore.thresholdCrossed.set(k, true);
        triggered = true;
      }
    } else if (ev === 'variable.changed') {
      const vn = mech.trigger.variable;
      if (vn && state.variables.get(vn) !== state.prevVariables.get(vn)) triggered = true;
    } else if (ev === 'variable.threshold') {
      const vn = mech.trigger.variable;
      const th = Number(mech.trigger.threshold ?? 10);
      if (vn) {
        const curV = Number(state.variables.get(vn) ?? 0);
        const crossed = curV >= th;
        const wasCrossed = rulesStore.thresholdCrossed.get(`${mech.id}:${vn}`) ?? false;
        if (crossed && !wasCrossed) triggered = true;
        rulesStore.thresholdCrossed.set(`${mech.id}:${vn}`, crossed);
      }
    } else if (ev === 'health.zero') {
      if (mech.trigger.target && zeroHealthObjectIds.has(mech.trigger.target)) triggered = true;
    } else if (ev === 'object.near' || ev === 'object.far' || ev === 'ai.seesObject') {
      const src = (mech.trigger.sourceObjectId ? objectMap.get(mech.trigger.sourceObjectId) : players[0]) ?? players[0];
      const tgt = mech.trigger.target ? (objectMap.get(mech.trigger.target) ?? objects.find((o) => o.name === mech.trigger.target || o.tags?.includes(mech.trigger.target!))) : undefined;
      if (src && tgt && src.visible && tgt.visible) {
        const d = Math.hypot(src.transform.x - tgt.transform.x, src.transform.y - tgt.transform.y);
        const rad = Number(mech.trigger.radius ?? 160);
        if (ev === 'object.near' && d <= rad) {
          triggered = true;
          matchedContexts.push({ ownerId: src.id, otherId: tgt.id });
        } else if (ev === 'object.far' && d > rad) {
          triggered = true;
          matchedContexts.push({ ownerId: src.id, otherId: tgt.id });
        } else if (ev === 'ai.seesObject' && d <= rad && adapter2d.hasLineOfSight(src.id, tgt.id)) {
          triggered = true;
          matchedContexts.push({ ownerId: src.id, otherId: tgt.id });
        }
      }
    } else if (ev === 'area.enter' || ev === 'area.exit') {
      const targetObjs = objects.filter((o) => matchesCollisionTarget(o, mech));
      const sources = mech.trigger.sourceObjectId
        ? [objectMap.get(mech.trigger.sourceObjectId)].filter((x): x is GameObjectData => Boolean(x && x.visible))
        : players;
      for (const areaObj of targetObjs) {
        for (const src of sources) {
          if (src.id === areaObj.id) continue;
          const pairKey = `${mech.id}:${src.id}:${areaObj.id}`;
          const inside = adapter2d.isObjectInArea(src.id, areaObj.id, mech.trigger.radius);
          if (inside) {
            nextActiveAreas.add(pairKey);
            if (ev === 'area.enter' && !(state.activeAreas?.has(pairKey))) {
              triggered = true;
              matchedContexts.push({ ownerId: src.id, otherId: areaObj.id });
            }
          } else if (ev === 'area.exit' && state.activeAreas?.has(pairKey)) {
            triggered = true;
            matchedContexts.push({ ownerId: src.id, otherId: areaObj.id });
          }
        }
      }
    } else if (
      ev === 'collision.enter' ||
      ev === 'collision.stay' ||
      ev === 'collision.exit' ||
      ev === 'trigger.enter' ||
      ev === 'trigger.exit'
    ) {
      const targetObjs = objects.filter((o) => matchesCollisionTarget(o, mech));
      const sources = mech.trigger.sourceObjectId
        ? [objectMap.get(mech.trigger.sourceObjectId)].filter(
            (x): x is GameObjectData => Boolean(x && x.visible)
          )
        : players;

      if (targetObjs.length > 0 && sources.length > 0) {
        for (const targetObj of targetObjs) {
          const targetCols = getWorldColliders(targetObj, objectMap);
          for (const src of sources) {
            if (src.id === targetObj.id) continue;
            const srcCols = getWorldColliders(src, objectMap);
            const overlapsNow = srcCols.some((sc) =>
              targetCols.some(
                (tc) =>
                  canLayersCollide(sc.layer, tc.layer, sc.mask, tc.mask) &&
                  sc.left < tc.right &&
                  sc.right > tc.left &&
                  sc.top < tc.bottom &&
                  sc.bottom > tc.top
              )
            );
            const pairKey = `${mech.id}:${src.id}:${targetObj.id}`;
            const isTrigEv = ev === 'trigger.enter' || ev === 'trigger.exit';
            const prevSet = isTrigEv ? state.activeTriggers : state.activeCollisions;
            const nextSet = isTrigEv ? nextActiveTriggers : nextActiveCollisions;

            if (overlapsNow) {
              nextSet.add(pairKey);
              if ((ev === 'collision.enter' || ev === 'trigger.enter') && !prevSet.has(pairKey)) {
                triggered = true;
                matchedContexts.push({ ownerId: src.id, otherId: targetObj.id });
              } else if (ev === 'collision.stay') {
                triggered = true;
                matchedContexts.push({ ownerId: src.id, otherId: targetObj.id });
              }
            } else if ((ev === 'collision.exit' || ev === 'trigger.exit') && prevSet.has(pairKey)) {
              triggered = true;
              matchedContexts.push({ ownerId: src.id, otherId: targetObj.id });
            }
          }
        }
      }
    } else {
      // Disparadores guiados por eventos despachados (inventario, misiones, salud, movimiento, diálogo, etc.)
      for (const ae of autoEvents) {
        if (ae.event !== ev) continue;
        if (mech.trigger.eventName && ae.eventName && mech.trigger.eventName !== ae.eventName) continue;
        if (mech.trigger.variable && ae.variable && mech.trigger.variable !== ae.variable) continue;
        if (mech.trigger.itemId && ae.itemId && mech.trigger.itemId !== ae.itemId) continue;
        if (mech.trigger.questId && ae.questId && mech.trigger.questId !== ae.questId) continue;
        if (mech.trigger.sourceObjectId && ae.ownerId && mech.trigger.sourceObjectId !== ae.ownerId) continue;
        triggered = true;
        if (ae.ownerId || ae.otherId) matchedContexts.push({ ownerId: ae.ownerId, otherId: ae.otherId });
      }
    }

    if (triggered) {
      if (matchedContexts.length > 0) {
        for (const pairCtx of matchedContexts) {
          executeMechanicWithBranches(mech, adapter2d, pairCtx);
        }
      } else {
        executeMechanicWithBranches(mech, adapter2d);
      }
    }
  }

  // Procesar eventos encadenados que se hayan encolado al ejecutar acciones en este tick
  if (rulesStore.eventQueue.length > 0) {
    const chained = rulesStore.eventQueue.splice(0, rulesStore.eventQueue.length);
    for (const ce of chained) {
      for (const mech of mechanics) {
        if (mech.trigger.event !== ce.event) continue;
        if (mech.trigger.eventName && ce.eventName && mech.trigger.eventName !== ce.eventName) continue;
        if (mech.trigger.variable && ce.variable && mech.trigger.variable !== ce.variable) continue;
        if (mech.trigger.itemId && ce.itemId && mech.trigger.itemId !== ce.itemId) continue;
        if (mech.trigger.questId && ce.questId && mech.trigger.questId !== ce.questId) continue;
        executeMechanicWithBranches(mech, adapter2d, { ownerId: ce.ownerId, otherId: ce.otherId });
      }
    }
  }
  state.activeAreas = nextActiveAreas;
  const sScore = Number(state.variables.get('puntos') ?? state.score) || 0;
  state.score = sScore;

  // 5b. Ejecutar Scripts JS de Escena y Objetos + parpadeo de luces 2D
  for (const obj of objects) {
    if (!obj.visible || obj.type !== 'light_2d' || !obj.light2d) continue;
    const flick = obj.components.find((c) => c.enabled && c.type === 'lighting.flicker');
    if (flick) {
      const spd = Number(flick.config.speed ?? 8);
      const amt = Number(flick.config.amount ?? 0.25);
      const base = (obj.light2d as unknown as { __baseIntensity?: number }).__baseIntensity ?? obj.light2d.intensity;
      (obj.light2d as unknown as { __baseIntensity?: number }).__baseIntensity = base;
      obj.light2d.intensity = Math.max(0.1, base * (1 + Math.sin(state.elapsed * spd) * amt));
    }
  }

  // Actualizar tweens creados por scripts (nexus.tween)
  if (state.scriptTweens && state.scriptTweens.length > 0) {
    const activeTweens = [];
    for (const tw of state.scriptTweens) {
      tw.elapsed += dt;
      const t = Math.min(1, tw.elapsed / Math.max(0.01, tw.duration));
      const ease = 1 - Math.pow(1 - t, 2);
      const target = objectMap.get(tw.targetId);
      if (target && !isObjectEffectivelyVisible(target, objectMap)) {
        activeTweens.push(tw);
        continue;
      }
      if (target) {
        for (const [k, toVal] of Object.entries(tw.to)) {
          const fromVal = tw.from[k] ?? toVal;
          const v = fromVal + (toVal - fromVal) * ease;
          if (k === 'x') target.transform.x = v;
          else if (k === 'y') target.transform.y = v;
          else if (k === 'rotation' || k === 'rz') target.transform.rotation = v;
          else if (k === 'scaleX') target.transform.scaleX = v;
          else if (k === 'scaleY') target.transform.scaleY = v;
          else if (k === 'opacity') target.opacity = Math.max(0, Math.min(1, v));
        }
      }
      if (t < 1) activeTweens.push(tw);
    }
    state.scriptTweens = activeTweens;
  }

  if (state.compiledScripts && state.compiledScripts.size > 0) {
    const api = build2DScriptApi(state, objectMap, dt, input);
    if (!state.startedScriptBindings) state.startedScriptBindings = new Set();
    if (!state.scriptActivePairs) state.scriptActivePairs = new Set();

    // 5b-1. onStart para scripts de escena (funciona incluso en escenas vacías)
    for (const sid of state.scene.scriptIds ?? []) {
      const e = state.compiledScripts.get(sid);
      if (!e || e.error) continue;
      const startKey = `scene:${state.scene.id}:${sid}`;
      if (!state.startedScriptBindings.has(startKey)) {
        state.startedScriptBindings.add(startKey);
        if (typeof e.hooks.onStart === 'function') {
          try {
            e.hooks.onStart(build2DSceneHandle(state, objectMap, { ...(e.hooks.params ?? {}) }, input), api);
          } catch (err) {
            log2DScriptError(state, `${startKey}:onStart`, e.name, err);
          }
        }
      }
    }

    // 5b-2. onStart para cada binding en objetos (incluidos prefabs recién generados)
    for (const obj of [...objects]) {
      if (!isObjectEffectivelyVisible(obj, objectMap)) continue;
      for (const b of obj.scriptBindings ?? []) {
        if (!b.enabled) continue;
        const e = state.compiledScripts.get(b.scriptId);
        if (!e || e.error) continue;
        const startKey = `obj:${obj.id}:${b.id}`;
        if (!state.startedScriptBindings.has(startKey)) {
          state.startedScriptBindings.add(startKey);
          if (typeof e.hooks.onStart === 'function') {
            try {
              e.hooks.onStart(
                build2DObjectHandle(obj, state, objectMap, { ...(e.hooks.params ?? {}), ...(b.params ?? {}) }, input),
                api
              );
            } catch (err) {
              log2DScriptError(state, `${startKey}:onStart`, e.name, err);
            }
          }
        }
      }
    }

    // 5b-3. Colisiones 2D onCollisionEnter simétricas para objetos con scriptBindings
    const nextScriptPairs = new Set<string>();
    const scriptColliderObjects = objects.filter(
      (o) => isObjectEffectivelyVisible(o, objectMap) && o.type !== 'ui_widget'
    );
    const hasCollisionHooks = scriptColliderObjects.some((o) =>
      (o.scriptBindings ?? []).some((b) => {
        if (!b.enabled) return false;
        const e = state.compiledScripts?.get(b.scriptId);
        return typeof e?.hooks.onCollisionEnter === 'function';
      })
    );
    if (hasCollisionHooks) {
      const boxCache = new Map<string, WorldCollider[]>();
      const getBoxes = (o: GameObjectData) => {
        let cols = boxCache.get(o.id);
        if (!cols) {
          cols = getWorldColliders(o, objectMap);
          boxCache.set(o.id, cols);
        }
        return cols;
      };
      for (let i = 0; i < scriptColliderObjects.length; i++) {
        const a = scriptColliderObjects[i];
        const aHas = (a.scriptBindings ?? []).some(
          (b) => b.enabled && typeof state.compiledScripts?.get(b.scriptId)?.hooks.onCollisionEnter === 'function'
        );
        const aCols = getBoxes(a);
        if (aCols.length === 0) continue;
        for (let j = i + 1; j < scriptColliderObjects.length; j++) {
          const bObj = scriptColliderObjects[j];
          const bHas = (bObj.scriptBindings ?? []).some(
            (b) => b.enabled && typeof state.compiledScripts?.get(b.scriptId)?.hooks.onCollisionEnter === 'function'
          );
          if (!aHas && !bHas) continue;
          const bCols = getBoxes(bObj);
          if (bCols.length === 0) continue;
          const overlaps = aCols.some((ac) =>
            bCols.some(
              (bc) =>
                canLayersCollide(ac.layer, bc.layer, ac.mask, bc.mask) &&
                ac.left < bc.right &&
                ac.right > bc.left &&
                ac.top < bc.bottom &&
                ac.bottom > bc.top
            )
          );
          if (!overlaps) continue;
          const pairKey = a.id < bObj.id ? `${a.id}|${bObj.id}` : `${bObj.id}|${a.id}`;
          nextScriptPairs.add(pairKey);
          if (!state.scriptActivePairs.has(pairKey)) {
            for (const bind of a.scriptBindings ?? []) {
              if (!bind.enabled) continue;
              const ent = state.compiledScripts.get(bind.scriptId);
              if (typeof ent?.hooks.onCollisionEnter === 'function') {
                try {
                  ent.hooks.onCollisionEnter(
                    build2DObjectHandle(a, state, objectMap, { ...(ent.hooks.params ?? {}), ...(bind.params ?? {}) }, input),
                    build2DObjectHandle(bObj, state, objectMap, {}, input),
                    api
                  );
                } catch (err) {
                  log2DScriptError(state, `${a.id}:${bind.scriptId}:onCollisionEnter`, ent.name, err);
                }
              }
            }
            for (const bind of bObj.scriptBindings ?? []) {
              if (!bind.enabled) continue;
              const ent = state.compiledScripts.get(bind.scriptId);
              if (typeof ent?.hooks.onCollisionEnter === 'function') {
                try {
                  ent.hooks.onCollisionEnter(
                    build2DObjectHandle(bObj, state, objectMap, { ...(ent.hooks.params ?? {}), ...(bind.params ?? {}) }, input),
                    build2DObjectHandle(a, state, objectMap, {}, input),
                    api
                  );
                } catch (err) {
                  log2DScriptError(state, `${bObj.id}:${bind.scriptId}:onCollisionEnter`, ent.name, err);
                }
              }
            }
          }
        }
      }
    }
    state.scriptActivePairs = nextScriptPairs;

    // 5b-4. onUpdate de escena
    for (const sid of state.scene.scriptIds ?? []) {
      const e = state.compiledScripts.get(sid);
      if (e && !e.error && typeof e.hooks.onUpdate === 'function') {
        try {
          e.hooks.onUpdate(
            build2DSceneHandle(state, objectMap, { ...(e.hooks.params ?? {}) }, input),
            dt,
            api
          );
        } catch (err) {
          log2DScriptError(state, `scene:${sid}:onUpdate`, e.name, err);
        }
      }
    }

    // 5b-5. onUpdate y onClick por objeto
    for (const obj of [...objects]) {
      if (!isObjectEffectivelyVisible(obj, objectMap)) continue;
      for (const b of obj.scriptBindings ?? []) {
        if (!b.enabled) continue;
        const e = state.compiledScripts.get(b.scriptId);
        if (!e || e.error) continue;
        if (typeof e.hooks.onUpdate === 'function') {
          try {
            e.hooks.onUpdate(
              build2DObjectHandle(obj, state, objectMap, { ...(e.hooks.params ?? {}), ...(b.params ?? {}) }, input),
              dt,
              api
            );
          } catch (err) {
            log2DScriptError(state, `${obj.id}:${b.scriptId}:onUpdate`, e.name, err);
          }
        }
        if (clickedSet.has(obj.id) && typeof e.hooks.onClick === 'function') {
          try {
            e.hooks.onClick(
              build2DObjectHandle(obj, state, objectMap, { ...(e.hooks.params ?? {}), ...(b.params ?? {}) }, input),
              api
            );
          } catch (err) {
            log2DScriptError(state, `${obj.id}:${b.scriptId}:onClick`, e.name, err);
          }
        }
      }
    }

    if (state.compiledPlugins && state.compiledPlugins.length > 0) {
      if (!state.pluginsStarted) {
        state.pluginsStarted = true;
        for (const plg of state.compiledPlugins) {
          if (plg.onStart) {
            try {
              plg.onStart(api);
            } catch (err) {
              log2DScriptError(state, `plugin:${plg.id}:onStart`, plg.name, err);
            }
          }
        }
      }
      for (const plg of state.compiledPlugins) {
        if (plg.onUpdate) {
          try {
            plg.onUpdate(dt, api);
          } catch (err) {
            log2DScriptError(state, `plugin:${plg.id}:onUpdate`, plg.name, err);
          }
        }
        if (plg.onEvent && emittedThisFrame.length > 0) {
          for (const evName of emittedThisFrame) {
            try {
              plg.onEvent(evName, undefined, api);
            } catch (err) {
              log2DScriptError(state, `plugin:${plg.id}:onEvent`, plg.name, err);
            }
          }
        }
      }
    }
  }

  state.sceneStarted = true;
  state.activeCollisions = nextActiveCollisions;
  state.activeTriggers = nextActiveTriggers;
  state.prevInput = {
    ...input,
    pressedKeys: input.pressedKeys
      ? Array.from(input.pressedKeys)
      : [],
  };
  state.prevVariables = new Map(state.variables);

  // 6. Coleccionables simples y magnetizados
  if (players.length > 0) {
    const playerCols = players.map((p) => getWorldColliders(p, objectMap));
    for (const obj of objects) {
      if (!isObjectEffectivelyVisible(obj, objectMap) || collisionHandledIds.has(obj.id)) continue;
      const col = obj.components.find(
        (c) =>
          c.enabled &&
          (c.type === 'collectible' || c.type === 'arcade.collectible_magnet_target')
      );
      if (!col) continue;
      const objCols = getWorldColliders(obj, objectMap);
      const touched = playerCols.some((pCols) =>
        pCols.some((pc) =>
          objCols.some(
            (oc) =>
              pc.left < oc.right && pc.right > oc.left && pc.top < oc.bottom && pc.bottom > oc.top
          )
        )
      );
      if (touched) {
        obj.visible = false;
        const basePts = Number(col.config.points ?? 10);
        const mult = Number(state.variables.get('multiplicador') ?? 1) || 1;
        const pts = Math.round(basePts * mult);
        const prevScore = Number(state.variables.get('puntos') ?? state.score) || 0;
        const nextScore = prevScore + pts;
        state.score = nextScore;
        state.variables.set('puntos', nextScore);
        persistVariableIfNeeded(state, 'puntos', nextScore);
        const colSoundId = String(col.config.soundAssetId ?? '');
        const colSoundVol = Number(col.config.soundVolume ?? 1);
        if (colSoundId) {
          state.soundQueue.push({ kind: 'asset', assetId: colSoundId, channel: 'sfx', volume: colSoundVol });
        } else {
          state.soundQueue.push({ kind: 'synth', preset: 'coin', channel: 'sfx', volume: colSoundVol });
        }
        const objW = obj.parentId ? getWorldTransform(obj, objectMap) : obj.transform;
        state.particles.push({
          x: objW.x,
          y: objW.y,
          color: '#34d399',
          count: 10,
          age: 0,
          duration: 0.4,
        });
      }
    }
  }

  // 7. Partículas continuas de emisores
  stepEmitterParticles(state, dt);

  // 7.5. Secuenciador de Escena 2D (Curvas multi-keyframe, Carrusel/Riel de Cámara, Cortes, Sacudida, VFX)
  let seqCameraPose: SequencerCameraPose | null = null;
  let seqShake2D = { x: 0, y: 0 };
  if (state.scene.sequences && state.scene.sequences.length > 0) {
    if (!state.sequenceStates) state.sequenceStates = new Map();
    const resolvePos2D = (id: string) => {
      const tgt = objectMap.get(id);
      if (!tgt) return null;
      const wt = tgt.parentId ? getWorldTransform(tgt, objectMap) : tgt.transform;
      return { x: wt.x, y: wt.y, z: 0 };
    };
    for (const seq of state.scene.sequences) {
      let ps = state.sequenceStates.get(seq.id);
      if (!ps) {
        ps = { sequenceId: seq.id, elapsed: 0, playing: Boolean(seq.autoPlay), lastEvalTime: 0 };
        state.sequenceStates.set(seq.id, ps);
      }
      if (!ps.playing) continue;
      ps.elapsed += dt;
      const norm = normalizeSequenceTime(seq, ps.elapsed);
      if (norm.finished) {
        ps.playing = false;
      }
      const out = evaluateSequenceAtTime(seq, state.scene, norm.timeSec, resolvePos2D, ps.lastEvalTime);
      ps.lastEvalTime = norm.timeSec;
      for (const [objId, patch] of out.objectOverrides.entries()) {
        const tgt = objectMap.get(objId);
        if (!tgt) continue;
        if (patch.x !== undefined) tgt.transform.x = patch.x;
        if (patch.y !== undefined) tgt.transform.y = patch.y;
        if (patch.rotation !== undefined) tgt.transform.rotation = patch.rotation;
        else if (patch.rz !== undefined) tgt.transform.rotation = patch.rz;
        if (patch.scaleX !== undefined) tgt.transform.scaleX = patch.scaleX;
        if (patch.scaleY !== undefined) tgt.transform.scaleY = patch.scaleY;
        if (patch.opacity !== undefined) tgt.opacity = Math.max(0, Math.min(1, patch.opacity));
      }
      for (const vfx of out.triggeredVfxObjectIds) {
        const tgt = objectMap.get(vfx.objectId);
        if (tgt && tgt.particleEmitter) {
          const wt = tgt.parentId ? getWorldTransform(tgt, objectMap) : tgt.transform;
          emitParticlesFromConfig(state, wt.x, wt.y, tgt.particleEmitter, vfx.count);
        }
      }
      if (out.cameraPose) {
        seqCameraPose = out.cameraPose;
      }
      seqShake2D.x += out.shakeOffset.x * 24;
      seqShake2D.y += out.shakeOffset.y * 24;
    }
  }

  // 8. Cámara inteligente 2D (Fija, Seguimiento, Lateral, Isométrica, Deadzone, Room Snap + Mundo expandible)
  if (seqCameraPose) {
    if (seqCameraPose.zoom2d && seqCameraPose.zoom2d > 0) {
      if (!state.scene.cameraConfig) state.scene.cameraConfig = {};
      state.scene.cameraConfig.zoom2d = seqCameraPose.zoom2d;
    }
    if (seqCameraPose.activeCameraId) {
      const cutObj = objectMap.get(seqCameraPose.activeCameraId);
      if (cutObj) {
        const wt = cutObj.parentId ? getWorldTransform(cutObj, objectMap) : cutObj.transform;
        state.cameraPos.x = wt.x - state.stage.width * 0.5 + seqShake2D.x;
        state.cameraPos.y = wt.y - state.stage.height * 0.5 + seqShake2D.y;
      }
    } else {
      state.cameraPos.x = seqCameraPose.posX - state.stage.width * 0.5 + seqShake2D.x;
      state.cameraPos.y = seqCameraPose.posY - state.stage.height * 0.5 + seqShake2D.y;
    }
  } else if (!state.cameraScriptLocked) {
    const camStep = stepSmartCamera2D({
      camCfg: state.scene.cameraConfig,
      stage: state.stage,
      objects,
      bodies: state.bodies,
      cameraPos: state.cameraPos,
      cameraFollowOverrideId: state.cameraFollowOverrideId,
    });
    state.cameraPos.x = camStep.nextX + seqShake2D.x;
    state.cameraPos.y = camStep.nextY + seqShake2D.y;

    if (camStep.deltaX !== 0 || camStep.deltaY !== 0) {
      for (const obj of objects) {
        const px = obj.components.find((c) => c.enabled && c.type === 'juice.parallax_layer');
        if (px) {
          obj.transform.x += camStep.deltaX * (1 - Number(px.config.factorX ?? 0.4));
          obj.transform.y += camStep.deltaY * (1 - Number(px.config.factorY ?? 0.15));
        }
      }
    }
  }

  if (state.rulesStore?.cameraBounds) {
    const b = state.rulesStore.cameraBounds;
    state.cameraPos.x = Math.max(b.minX, Math.min(b.maxX, state.cameraPos.x));
    state.cameraPos.y = Math.max(b.minY, Math.min(b.maxY, state.cameraPos.y));
  }

  return state;
}
