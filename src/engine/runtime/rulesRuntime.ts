import type {
  ActionDefinition,
  ConditionDefinition,
  ConditionGroup,
  GameMechanic,
  I18nLocale,
  MechanicTriggerEvent,
  ProjectVariableValue,
} from '../core/types';
import {
  compareValues,
  evaluateExpressionValue,
  evaluateNumericExpression,
  normalizeVectorValue,
  type VariableMap,
} from './expressionEvaluator';

export type WeatherKind = 'clear' | 'rain' | 'snow' | 'fog' | 'storm';
export type DifficultyKind = 'easy' | 'normal' | 'hard' | 'insane';
export type PortalKind =
  | 'standalone'
  | 'poki'
  | 'crazygames'
  | 'playgama'
  | 'gamepix'
  | 'playboost'
  | 'yandex'
  | 'gamedistribution';

export interface RuleTriggerDispatch {
  event: MechanicTriggerEvent;
  ownerId?: string;
  otherId?: string;
  key?: string;
  eventName?: string;
  variable?: string;
  itemId?: string;
  questId?: string;
  frameIndex?: number;
  clipName?: string;
  value?: unknown;
}

export interface RulesPendingWait {
  remainingSec: number;
  actions: ActionDefinition[];
  mechId: string;
  ownerId?: string;
  otherId?: string;
  localSnapshot?: Array<[string, ProjectVariableValue]>;
}

export interface RulesRuntimeStore {
  elapsed: number;
  paused: boolean;
  timeScale: number;
  difficulty: DifficultyKind;
  worldTimeOfDay: number;
  dayNightSpeed: number;
  locale: I18nLocale;
  portal: PortalKind;
  weather: WeatherKind;
  deviceKind: 'pc' | 'mobile' | 'touch';
  orientation: 'landscape' | 'portrait';
  touchControlsVisible: boolean;
  fullscreenRequested: boolean;
  gameOutcome: 'playing' | 'victory' | 'defeat';
  gameOutcomeMessage: string;
  lastWaveNumber: number;
  windowFocused: boolean;
  mouseX: number;
  mouseY: number;
  mouseDown: boolean;
  mouseRightJustPressed: boolean;
  mouseDoubleClicked: boolean;
  wheelDeltaY: number;
  hoveredObjectId: string | null;
  prevHoveredObjectId: string | null;
  typedTextQueue: string[];
  gamepadButtons: boolean[];
  gamepadAxes: number[];
  gamepadConnected: boolean;
  tilt: { alpha: number; beta: number; gamma: number };
  deviceShaken: boolean;
  touchCount: number;
  pinchScale: number;
  draggingObjectId: string | null;
  lastTapTime: number;
  tapHoldTime: number;

  // Reglas y subrutinas
  ruleExecCounts: Map<string, number>;
  ruleEvalCounts: Map<string, number>;
  ruleLastExecTime: Map<string, number>;
  ruleEnabledOverrides: Map<string, boolean>;
  randomTimerTargets: Map<string, number>;
  sequenceProgress: Map<string, { idx: number; lastTime: number }>;
  doubleTapLastTime: Map<string, number>;
  beatLastCount: Map<string, number>;
  thresholdCrossed: Map<string, boolean>;
  pendingWaits: RulesPendingWait[];
  eventQueue: RuleTriggerDispatch[];
  localScopeStack: Array<Map<string, ProjectVariableValue>>;
  watchedVars: Set<string>;
  subroutineDepth: number;

  // Inventario, misiones, historia y estado de combate
  inventory: Map<string, { qty: number; equipped: boolean }>;
  quests: Map<
    string,
    {
      id: string;
      title: string;
      state: 'not_started' | 'active' | 'completed' | 'failed';
      progress: number;
      goal: number;
    }
  >;
  storyFlags: Set<string>;
  statusEffects: Map<string, Map<string, number>>;
  invulnerableTimers: Map<string, number>;
  achievements: Array<{ id: string; title: string; unlockedAt: number }>;
  saveSlots: Record<
    string,
    {
      savedAt: number;
      sceneId: string;
      score: number;
      variables: Record<string, ProjectVariableValue>;
      inventory: Array<{ itemId: string; qty: number; equipped: boolean }>;
      quests: Array<{
        id: string;
        title: string;
        state: 'not_started' | 'active' | 'completed' | 'failed';
        progress: number;
        goal: number;
      }>;
      storyFlags: string[];
    }
  >;

  // Red
  netState: {
    connected: boolean;
    isHost: boolean;
    roomId: string;
    maxPlayers: number;
    playerCount: number;
    chat: string[];
  };

  // UI, cámara y trayectorias continuas
  uiDynamicText: Map<string, string>;
  uiDynamicColor: Map<string, string>;
  uiDynamicProgress: Map<string, { value: number; max: number }>;
  uiDynamicVisible: Map<string, boolean>;
  activeTypewriter: {
    targetId?: string;
    fullText: string;
    charsPerSec: number;
    elapsed: number;
  } | null;
  activePopup: { title: string; message: string } | null;
  activeDialogueChoice: {
    speaker: string;
    text: string;
    choices: string[];
  } | null;
  activeSubtitle: { text: string; remaining: number } | null;
  floatingNumbers: Array<{
    id: string;
    x: number;
    y: number;
    z?: number;
    value: string;
    color: string;
    remaining: number;
  }>;
  cameraZoom: number;
  cameraRotateDeg: number;
  cameraBounds: { minX: number; maxX: number; minY: number; maxY: number } | null;
  cameraFade: { color: string; alpha: number; targetAlpha: number; duration: number } | null;
  letterboxEnabled: boolean;
  splitScreenEnabled: boolean;
  splitScreenTargetId: string | null;
  followPaths: Map<
    string,
    { points: Array<{ x: number; y: number; z?: number }>; idx: number; speed: number }
  >;
  smoothFollows: Map<
    string,
    { targetId: string; smoothing: number; offsetX: number; offsetY: number }
  >;
  orbits: Map<
    string,
    { centerId: string; radius: number; speedDeg: number; angleDeg: number }
  >;
  joints: Array<{ aId: string; bId: string; length: number }>;
  trails: Map<string, { color: string; enabled: boolean; points: Array<{ x: number; y: number; z?: number }> }>;
  frozenObjects: Set<string>;
}

export function createRulesRuntimeStore(initial?: {
  locale?: I18nLocale;
  worldTimeOfDay?: number;
  dayNightSpeed?: number;
}): RulesRuntimeStore {
  return {
    elapsed: 0,
    paused: false,
    timeScale: 1,
    difficulty: 'normal',
    worldTimeOfDay: initial?.worldTimeOfDay ?? 13,
    dayNightSpeed: initial?.dayNightSpeed ?? 0,
    locale: initial?.locale ?? 'es',
    portal: 'standalone',
    weather: 'clear',
    deviceKind: 'pc',
    orientation: 'landscape',
    touchControlsVisible: false,
    fullscreenRequested: false,
    gameOutcome: 'playing',
    gameOutcomeMessage: '',
    lastWaveNumber: 0,
    windowFocused: true,
    mouseX: 0,
    mouseY: 0,
    mouseDown: false,
    mouseRightJustPressed: false,
    mouseDoubleClicked: false,
    wheelDeltaY: 0,
    hoveredObjectId: null,
    prevHoveredObjectId: null,
    typedTextQueue: [],
    gamepadButtons: [],
    gamepadAxes: [],
    gamepadConnected: false,
    tilt: { alpha: 0, beta: 0, gamma: 0 },
    deviceShaken: false,
    touchCount: 0,
    pinchScale: 1,
    draggingObjectId: null,
    lastTapTime: -10,
    tapHoldTime: 0,
    ruleExecCounts: new Map(),
    ruleEvalCounts: new Map(),
    ruleLastExecTime: new Map(),
    ruleEnabledOverrides: new Map(),
    randomTimerTargets: new Map(),
    sequenceProgress: new Map(),
    doubleTapLastTime: new Map(),
    beatLastCount: new Map(),
    thresholdCrossed: new Map(),
    pendingWaits: [],
    eventQueue: [],
    localScopeStack: [],
    watchedVars: new Set(),
    subroutineDepth: 0,
    inventory: new Map(),
    quests: new Map(),
    storyFlags: new Set(),
    statusEffects: new Map(),
    invulnerableTimers: new Map(),
    achievements: [],
    saveSlots: {},
    netState: {
      connected: false,
      isHost: true,
      roomId: 'local',
      maxPlayers: 4,
      playerCount: 1,
      chat: [],
    },
    uiDynamicText: new Map(),
    uiDynamicColor: new Map(),
    uiDynamicProgress: new Map(),
    uiDynamicVisible: new Map(),
    activeTypewriter: null,
    activePopup: null,
    activeDialogueChoice: null,
    activeSubtitle: null,
    floatingNumbers: [],
    cameraZoom: 1,
    cameraRotateDeg: 0,
    cameraBounds: null,
    cameraFade: null,
    letterboxEnabled: false,
    splitScreenEnabled: false,
    splitScreenTargetId: null,
    followPaths: new Map(),
    smoothFollows: new Map(),
    orbits: new Map(),
    joints: [],
    trails: new Map(),
    frozenObjects: new Set(),
  };
}

export interface RuleObjectSnapshot {
  id: string;
  name: string;
  visible: boolean;
  layer: string;
  tags: string[];
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  opacity: number;
  color: string;
  grounded: boolean;
  onWall: boolean;
  onCeiling: boolean;
  inWater: boolean;
  flippedX: boolean;
  animating: boolean;
  health: number;
  maxHealth: number;
  stateName: string;
  parentId: string | null;
}

export interface RuleRuntimeAdapter {
  store: RulesRuntimeStore;
  variables: VariableMap;
  initialVariableDefaults: Map<string, ProjectVariableValue>;
  sceneId: string;
  sceneName: string;
  levelNumber: number;
  allMechanics: GameMechanic[];

  listObjects: () => RuleObjectSnapshot[];
  getObject: (ref?: string | null, ctx?: { ownerId?: string; otherId?: string }) => RuleObjectSnapshot | null;
  resolveTargetId: (ref?: unknown, ctx?: { ownerId?: string; otherId?: string }) => string | null;

  // Consultas espaciales
  isKeyHeld: (key: string) => boolean;
  isKeyJustPressed: (key: string) => boolean;
  getAllPressedKeys: () => string[];
  areObjectsTouching: (aId: string, bId: string) => boolean;
  isObjectInArea: (objId: string, areaId: string, radiusOverride?: number) => boolean;
  isObjectOnScreen: (objId: string) => boolean;
  hasLineOfSight: (aId: string, bId: string) => boolean;
  canReachObject: (aId: string, bId: string) => boolean;
  isAudioPlaying: (channel: string) => boolean;

  // Mutaciones sobre escena/objetos/subsistemas
  setObjectVisible: (id: string, visible: boolean) => void;
  destroyObject: (id: string) => void;
  moveObject: (id: string, dx: number, dy: number, dz: number) => void;
  teleportObject: (id: string, x: number | undefined, y: number | undefined, z: number | undefined, toCheckpoint: boolean) => void;
  spawnObjectClone: (templateId: string, x: number, y: number, z: number) => string | null;
  spawnPrefab: (prefabId: string, x: number, y: number, z: number) => string[];
  setObjectProperty: (id: string, prop: string, val: unknown) => void;
  rotateObjectToward: (id: string, targetId: string) => void;
  flashObjectOrScreen: (targetId: string | null, color: string, duration: number) => void;
  toggleComponent: (id: string, compType: string, mode: 'true' | 'false' | 'toggle') => void;
  addTag: (id: string, tag: string) => void;
  removeTag: (id: string, tag: string) => void;
  setLayer: (id: string, layer: string) => void;
  setSolid: (id: string, solid: boolean) => void;
  setParent: (id: string, parentId: string | null) => void;
  setFlip: (id: string, flipX?: boolean, flipY?: boolean) => void;
  setSpriteOrColor: (id: string, assetId?: string, color?: string) => void;

  // Física
  applyImpulse: (id: string, ix: number, iy: number, iz: number) => void;
  applyForce: (id: string, fx: number, fy: number, fz: number) => void;
  setVelocity: (id: string, vx?: number, vy?: number, vz?: number) => void;
  setPhysicsParam: (id: string | null, key: 'gravityScale' | 'mass' | 'friction' | 'restitution', value: number) => void;
  raycast: (fromId: string, angleDeg: number, maxDist: number) => { hit: boolean; targetId?: string; x: number; y: number; z: number };
  explosion: (cx: number, cy: number, cz: number, radius: number, force: number, damage: number) => void;

  // Salud, animación y estado
  damageObject: (id: string, amount: number, invulnSec: number) => void;
  healObject: (id: string, amount: number) => void;
  setMaxHealth: (id: string, maxHp: number, healFull: boolean) => void;
  reviveObject: (id: string, pct: number) => void;
  playAnimation: (id: string, clip: string, is3d?: boolean) => void;
  playTween: (id: string, trackName: string) => void;
  setObjectState: (id: string, stateName: string) => void;

  // Cámara, partículas, audio, escenas, UI, mundo y almacenamiento
  cameraShake: (intensity: number, duration: number) => void;
  cameraFollow: (targetId: string | null) => void;
  cameraMoveTo: (x: number, y: number, z: number) => void;
  cameraSwitch: (camId: string, duration: number) => void;
  emitParticles: (x: number, y: number, z: number, preset: string, color: string, count: number) => void;
  playAudio: (kind: 'asset' | 'synth' | 'musicPlay' | 'musicStop' | 'stopAll' | 'setVolume' | 'musicPause' | 'musicResume' | 'mute', opts: Record<string, unknown>) => void;
  sceneCommand: (kind: 'load' | 'overlay' | 'pop' | 'restart' | 'nextLevel' | 'pause' | 'quit', sceneId?: string) => void;
  saveCheckpoint: (id: string) => void;
  setTile: (mapId: string | null, col: number, row: number, tileId: number) => void;
  setAmbientLight: (color: string, intensity: number) => void;
  setSkyColor: (skyColor: string, fogColor: string) => void;
  playSequence: (sequenceId: string) => void;
  startDialogue: (dialogueId: string) => void;
  uiInterfaceCommand: (op: 'open' | 'close' | 'toggle', target: string) => void;
  setAiMode: (id: string, mode: 'chase' | 'moveTo' | 'stop' | 'patrol' | 'flee' | 'wander', opts: Record<string, unknown>) => void;
  toggleVehicle: (actorId?: string, vehicleId?: string) => void;
  callScript: (scriptId: string, fnName: string, ownerId?: string, arg?: unknown, target?: string) => void;
  savePersistentVar: (name: string, val: ProjectVariableValue) => void;
  loadPersistentVar: (name: string) => ProjectVariableValue | undefined;
  submitLeaderboard: (playerName: string, score: number) => void;
  readStorageKey: (key: string) => string | null;
  writeStorageKey: (key: string, val: string) => void;
  log: (msg: string) => void;
  toast: (msg: string, duration?: number) => void;
}

function resolveVarsWithLocals(adapter: RuleRuntimeAdapter): VariableMap {
  const stack = adapter.store.localScopeStack;
  if (stack.length === 0) return adapter.variables;
  const merged = new Map<string, ProjectVariableValue>(adapter.variables);
  const top = stack[stack.length - 1];
  for (const [k, v] of top.entries()) {
    merged.set(k, v);
  }
  return merged;
}

function writeVariableRespectingLocal(
  adapter: RuleRuntimeAdapter,
  varName: string,
  val: ProjectVariableValue
): void {
  const clean = varName.trim();
  if (clean.startsWith('$local.') && adapter.store.localScopeStack.length > 0) {
    adapter.store.localScopeStack[adapter.store.localScopeStack.length - 1].set(clean, val);
    return;
  }
  adapter.variables.set(clean, val);
  adapter.savePersistentVar(clean, val);
}

function readVariableRespectingLocal(
  adapter: RuleRuntimeAdapter,
  varName: string
): ProjectVariableValue | undefined {
  const clean = varName.trim();
  if (clean.startsWith('$local.') || clean.startsWith('$param.')) {
    for (let i = adapter.store.localScopeStack.length - 1; i >= 0; i--) {
      if (adapter.store.localScopeStack[i].has(clean)) {
        return adapter.store.localScopeStack[i].get(clean);
      }
    }
  }
  return adapter.variables.get(clean);
}

export function interpolateTextVariables(text: string, vars: VariableMap): string {
  return String(text ?? '').replace(/\{([^}]+)\}/g, (_m, name) => {
    const k = String(name).trim();
    const v = vars.get(k);
    if (v === undefined) return '';
    if (Array.isArray(v)) return v.join(', ');
    if (typeof v === 'object' && v !== null) return `(${v.x}, ${v.y})`;
    return String(v);
  });
}

function seededRandom(seedStr: string, stepCounter: number): number {
  let h = 2166136261 ^ stepCounter;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

function readObjProp(o: RuleObjectSnapshot, prop: string): ProjectVariableValue {
  switch (prop) {
    case 'x':
      return o.x;
    case 'y':
      return o.y;
    case 'z':
      return o.z;
    case 'vx':
      return o.vx;
    case 'vy':
      return o.vy;
    case 'vz':
      return o.vz;
    case 'speed':
      return Math.hypot(o.vx, o.vy, o.vz);
    case 'rotation':
      return o.rotation;
    case 'scaleX':
      return o.scaleX;
    case 'scaleY':
      return o.scaleY;
    case 'scaleZ':
      return o.scaleZ;
    case 'opacity':
      return o.opacity;
    case 'color':
      return o.color;
    case 'layer':
      return o.layer;
    case 'health':
      return o.health;
    case 'visible':
      return o.visible;
    case 'flipped':
      return o.flippedX;
    default:
      return 0;
  }
}

export function evaluateSingleConditionWithAdapter(
  cond: ConditionDefinition,
  adapter: RuleRuntimeAdapter,
  mechId: string,
  ctx?: { ownerId?: string; otherId?: string }
): boolean {
  const result = evaluateRawSingleCondition(cond, adapter, mechId, ctx);
  return cond.negated ? !result : result;
}

function evaluateRawSingleCondition(
  cond: ConditionDefinition,
  adapter: RuleRuntimeAdapter,
  mechId: string,
  ctx?: { ownerId?: string; otherId?: string }
): boolean {
  const vars = resolveVarsWithLocals(adapter);
  const store = adapter.store;
  const op = cond.operator ?? '==';

  switch (cond.type) {
    case 'boolean': {
      const val = cond.variable ? readVariableRespectingLocal(adapter, cond.variable) : false;
      const expected = cond.value === undefined ? true : Boolean(cond.value);
      return Boolean(val) === expected;
    }
    case 'variable.compare': {
      let left: unknown = cond.variable ? readVariableRespectingLocal(adapter, cond.variable) : undefined;
      if (left === undefined && cond.variable && (cond.variable.includes('.') || cond.variable.includes('['))) {
        left = evaluateExpressionValue(cond.variable, vars);
      }
      if (left === undefined) left = 0;
      const right =
        typeof cond.value === 'string' && /[+\-*/(]/.test(cond.value)
          ? evaluateExpressionValue(cond.value, vars)
          : cond.value ?? 0;
      return compareValues(left, op, right);
    }
    case 'variable.objectCompare': {
      const left = cond.variable ? readVariableRespectingLocal(adapter, cond.variable) ?? 0 : 0;
      const right = cond.secondaryVariable
        ? readVariableRespectingLocal(adapter, cond.secondaryVariable) ?? 0
        : 0;
      return compareValues(left, op, right);
    }
    case 'object.visible': {
      const o = adapter.getObject(cond.target, ctx);
      const expected = cond.value === undefined ? true : Boolean(cond.value);
      return Boolean(o && o.visible === expected);
    }
    case 'object.exists': {
      return Boolean(adapter.getObject(cond.target, ctx));
    }
    case 'object.grounded': {
      const o = adapter.getObject(cond.target, ctx);
      const expected = cond.value === undefined ? true : Boolean(cond.value);
      return Boolean(o && o.grounded === expected);
    }
    case 'object.property': {
      const o = adapter.getObject(cond.target, ctx);
      if (!o) return false;
      const val = readObjProp(o, cond.property ?? 'x');
      return compareValues(val, op, cond.value ?? 0);
    }
    case 'object.hasTag': {
      const o = adapter.getObject(cond.target, ctx);
      const tag = String(cond.tag ?? cond.value ?? '').trim();
      return Boolean(o && tag && o.tags.includes(tag));
    }
    case 'object.animating': {
      const o = adapter.getObject(cond.target, ctx);
      return Boolean(o?.animating);
    }
    case 'object.flipped': {
      const o = adapter.getObject(cond.target, ctx);
      const expected = cond.value === undefined ? true : Boolean(cond.value);
      return Boolean(o && o.flippedX === expected);
    }
    case 'health.compare': {
      const o = adapter.getObject(cond.target, ctx);
      if (!o) return false;
      return compareValues(o.health, cond.operator ?? '<=', Number(cond.value ?? 0));
    }
    case 'state.is': {
      const o = adapter.getObject(cond.target, ctx);
      return Boolean(o && o.stateName === String(cond.value ?? ''));
    }
    case 'input.held':
      return adapter.isKeyHeld(cond.key ?? 'Space');
    case 'input.notHeld':
      return !adapter.isKeyHeld(cond.key ?? 'Space');
    case 'distance.less': {
      const a = adapter.getObject(cond.target, ctx);
      const b = adapter.getObject(cond.secondaryTarget, ctx);
      if (!a || !b || !a.visible || !b.visible) return false;
      const maxD = Number(cond.value ?? 120);
      return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) <= maxD;
    }
    case 'distance.greater': {
      const a = adapter.getObject(cond.target, ctx);
      const b = adapter.getObject(cond.secondaryTarget, ctx);
      if (!a || !b || !a.visible || !b.visible) return false;
      const minD = Number(cond.value ?? 200);
      return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > minD;
    }
    case 'random.chance': {
      const pct = Math.max(0, Math.min(100, Number(cond.value ?? 50)));
      return Math.random() * 100 < pct;
    }
    case 'random.seededChance': {
      const pct = Math.max(0, Math.min(100, Number(cond.value ?? 50)));
      const evalCount = store.ruleEvalCounts.get(mechId) ?? 0;
      const r = seededRandom(String(cond.seed ?? mechId), evalCount);
      return r * 100 < pct;
    }

    // Texto y listas
    case 'text.contains': {
      const val = String(cond.variable ? vars.get(cond.variable) ?? '' : '').toLowerCase();
      return val.includes(String(cond.value ?? '').toLowerCase());
    }
    case 'text.startsWith': {
      const val = String(cond.variable ? vars.get(cond.variable) ?? '' : '');
      return val.startsWith(String(cond.value ?? ''));
    }
    case 'text.endsWith': {
      const val = String(cond.variable ? vars.get(cond.variable) ?? '' : '');
      return val.endsWith(String(cond.value ?? ''));
    }
    case 'text.equalsIgnoreCase': {
      const val = String(cond.variable ? vars.get(cond.variable) ?? '' : '').toLowerCase();
      return val === String(cond.value ?? '').toLowerCase();
    }
    case 'list.contains': {
      const list = cond.variable ? vars.get(cond.variable) : undefined;
      if (!Array.isArray(list)) return false;
      const target = String(cond.value ?? '');
      return list.some((item) => String(item) === target);
    }
    case 'list.empty': {
      const list = cond.variable ? vars.get(cond.variable) : undefined;
      return !Array.isArray(list) || list.length === 0;
    }
    case 'list.length': {
      const list = cond.variable ? vars.get(cond.variable) : undefined;
      const len = Array.isArray(list) ? list.length : 0;
      return compareValues(len, op, Number(cond.value ?? 0));
    }
    case 'list.atEquals': {
      const list = cond.variable ? vars.get(cond.variable) : undefined;
      if (!Array.isArray(list)) return false;
      const idx = Math.floor(evaluateNumericExpression(cond.index ?? 0, vars));
      if (idx < 0 || idx >= list.length) return false;
      return String(list[idx]) === String(cond.value ?? '');
    }
    case 'table.hasRow': {
      const tbl = vars.get(cond.tableName ?? cond.variable ?? '');
      if (!Array.isArray(tbl)) return false;
      const col = String(cond.column ?? 'id');
      const val = String(cond.value ?? '');
      return tbl.some(
        (row) => row && typeof row === 'object' && String((row as Record<string, unknown>)[col] ?? '') === val
      );
    }

    // Objetos y percepción
    case 'object.countWithTag': {
      const tag = String(cond.tag ?? '').trim();
      const count = adapter
        .listObjects()
        .filter((o) => o.visible && (!tag || o.tags.includes(tag))).length;
      return compareValues(count, op, Number(cond.value ?? 0));
    }
    case 'object.inArea': {
      const a = adapter.resolveTargetId(cond.target, ctx);
      const area = adapter.resolveTargetId(cond.secondaryTarget, ctx);
      if (!a || !area) return false;
      return adapter.isObjectInArea(a, area);
    }
    case 'object.touching': {
      const a = adapter.resolveTargetId(cond.target, ctx);
      const b = adapter.resolveTargetId(cond.secondaryTarget, ctx);
      if (!a || !b) return false;
      return adapter.areObjectsTouching(a, b);
    }
    case 'object.onScreen': {
      const id = adapter.resolveTargetId(cond.target, ctx);
      return id ? adapter.isObjectOnScreen(id) : false;
    }
    case 'ai.hasLOS': {
      const a = adapter.resolveTargetId(cond.target, ctx);
      const b = adapter.resolveTargetId(cond.secondaryTarget, ctx);
      return a && b ? adapter.hasLineOfSight(a, b) : false;
    }
    case 'ai.pathBlocked': {
      const a = adapter.resolveTargetId(cond.target, ctx);
      const b = adapter.resolveTargetId(cond.secondaryTarget, ctx);
      return a && b ? !adapter.canReachObject(a, b) : false;
    }
    case 'ai.canReach': {
      const a = adapter.resolveTargetId(cond.target, ctx);
      const b = adapter.resolveTargetId(cond.secondaryTarget, ctx);
      return a && b ? adapter.canReachObject(a, b) : false;
    }
    case 'object.facing': {
      const a = adapter.getObject(cond.target, ctx);
      const b = adapter.getObject(cond.secondaryTarget, ctx);
      if (!a || !b) return false;
      const dx = b.x - a.x;
      const facingRight = !a.flippedX;
      return facingRight ? dx >= 0 : dx <= 0;
    }
    case 'object.onWall':
      return Boolean(adapter.getObject(cond.target, ctx)?.onWall);
    case 'object.onCeiling':
      return Boolean(adapter.getObject(cond.target, ctx)?.onCeiling);
    case 'object.inWater':
      return Boolean(adapter.getObject(cond.target, ctx)?.inWater);
    case 'object.falling': {
      const o = adapter.getObject(cond.target, ctx);
      return Boolean(o && !o.grounded && o.vy > 10);
    }
    case 'object.rising': {
      const o = adapter.getObject(cond.target, ctx);
      return Boolean(o && !o.grounded && o.vy < -10);
    }
    case 'object.isChildOf': {
      const child = adapter.getObject(cond.target, ctx);
      const parent = adapter.getObject(cond.secondaryTarget, ctx);
      return Boolean(child && parent && child.parentId === parent.id);
    }
    case 'object.hasStatus': {
      const id = adapter.resolveTargetId(cond.target, ctx);
      const status = String(cond.status ?? cond.value ?? '').trim();
      if (!id || !status) return false;
      return (store.statusEffects.get(id)?.get(status) ?? 0) > 0;
    }
    case 'object.invulnerable': {
      const id = adapter.resolveTargetId(cond.target, ctx);
      return Boolean(id && (store.invulnerableTimers.get(id) ?? 0) > 0);
    }
    case 'object.layerIs': {
      const o = adapter.getObject(cond.target, ctx);
      return Boolean(o && o.layer === String(cond.layer ?? cond.value ?? ''));
    }

    // Comparar & control
    case 'number.inRange': {
      const val = Number(cond.variable ? vars.get(cond.variable) ?? 0 : 0);
      const lo = evaluateNumericExpression(cond.min ?? 0, vars);
      const hi = evaluateNumericExpression(cond.max ?? 100, vars);
      return val >= lo && val <= hi;
    }
    case 'rule.everyN': {
      const n = Math.max(1, Math.floor(Number(cond.everyN ?? cond.value ?? 2)));
      const cnt = (store.ruleEvalCounts.get(mechId) ?? 0) + 1;
      store.ruleEvalCounts.set(mechId, cnt);
      return cnt % n === 0;
    }
    case 'rule.cooldownReady': {
      const cd = Math.max(0.01, Number(cond.cooldownSec ?? cond.value ?? 1));
      const last = store.ruleLastExecTime.get(mechId) ?? -9999;
      return store.elapsed - last >= cd;
    }
    case 'rule.execCount': {
      const cnt = store.ruleExecCounts.get(mechId) ?? 0;
      return compareValues(cnt, op, Number(cond.value ?? 0));
    }

    // Escena y juego
    case 'scene.is': {
      const target = String(cond.sceneId ?? cond.value ?? '').trim();
      return adapter.sceneId === target || adapter.sceneName === target;
    }
    case 'scene.levelNumber':
      return compareValues(adapter.levelNumber, op, Number(cond.value ?? 1));
    case 'game.paused':
      return store.paused;
    case 'time.elapsed':
      return compareValues(store.elapsed, op, Number(cond.value ?? 0));
    case 'world.timeOfDay':
      return compareValues(store.worldTimeOfDay, op, Number(cond.value ?? 12));
    case 'time.dayOfWeek':
      return String(new Date().getDay()) === String(cond.value ?? '1');
    case 'game.difficulty':
      return store.difficulty === String(cond.value ?? 'normal');

    // Entrada y dispositivo
    case 'gamepad.buttonHeld': {
      const idx = Math.max(0, Math.floor(Number(cond.button ?? 0)));
      return Boolean(store.gamepadButtons[idx]);
    }
    case 'gamepad.axisCompare': {
      const idx = Math.max(0, Math.floor(Number(cond.axis ?? 0)));
      const val = store.gamepadAxes[idx] ?? 0;
      return compareValues(val, op, Number(cond.value ?? 0.5));
    }
    case 'mouse.positionCompare': {
      const coord = cond.property === 'y' ? store.mouseY : store.mouseX;
      return compareValues(coord, op, Number(cond.value ?? 0));
    }
    case 'mouse.over': {
      const id = adapter.resolveTargetId(cond.target, ctx);
      return Boolean(id && store.hoveredObjectId === id);
    }
    case 'device.is':
      return store.deviceKind === String(cond.value ?? 'pc');
    case 'device.orientation':
      return store.orientation === String(cond.value ?? 'landscape');
    case 'i18n.localeIs':
      return store.locale === String(cond.value ?? 'es');
    case 'portal.is':
      return store.portal === String(cond.value ?? 'standalone');

    // Inventario y misiones
    case 'inventory.hasItem': {
      const itemId = String(cond.itemId ?? '').trim();
      if (!itemId) return false;
      const entry = store.inventory.get(itemId);
      const minQty = Math.max(1, Number(cond.value ?? 1));
      return Boolean(entry && entry.qty >= minQty);
    }
    case 'inventory.isEquipped': {
      const itemId = String(cond.itemId ?? '').trim();
      return Boolean(itemId && store.inventory.get(itemId)?.equipped);
    }
    case 'quest.stateIs': {
      const qid = String(cond.questId ?? '').trim();
      const q = qid ? store.quests.get(qid) : undefined;
      const curState = q?.state ?? 'not_started';
      return curState === String(cond.value ?? 'active');
    }
    case 'story.flagActive': {
      const flag = String(cond.flag ?? '').trim();
      return Boolean(flag && store.storyFlags.has(flag));
    }

    // Audio
    case 'audio.isPlaying':
      return adapter.isAudioPlaying(String(cond.channel ?? 'any'));

    // Red
    case 'net.isHost':
      return store.netState.isHost;
    case 'net.playerCount':
      return compareValues(store.netState.playerCount, op, Number(cond.value ?? 1));
    case 'net.playerConnected':
      return store.netState.connected;

    default:
      return true;
  }
}

export function evaluateConditionGroupWithAdapter(
  group: ConditionGroup | undefined,
  flatConditions: ConditionDefinition[] | undefined,
  flatCombinator: GameMechanic['conditionCombinator'],
  adapter: RuleRuntimeAdapter,
  mechId: string,
  ctx?: { ownerId?: string; otherId?: string }
): boolean {
  if (group) {
    const condResults = group.conditions.map((c) =>
      evaluateSingleConditionWithAdapter(c, adapter, mechId, ctx)
    );
    const subResults = (group.groups ?? []).map((g) =>
      evaluateConditionGroupWithAdapter(g, undefined, undefined, adapter, mechId, ctx)
    );
    const allResults = [...condResults, ...subResults];
    let combined = true;
    if (allResults.length > 0) {
      if (group.combinator === 'any') combined = allResults.some(Boolean);
      else if (group.combinator === 'none') combined = allResults.every((r) => !r);
      else combined = allResults.every(Boolean);
    }
    return group.negated ? !combined : combined;
  }

  const list = flatConditions ?? [];
  if (list.length === 0) return true;
  const comb = flatCombinator ?? 'all';
  if (comb === 'any') {
    return list.some((c) => evaluateSingleConditionWithAdapter(c, adapter, mechId, ctx));
  }
  if (comb === 'none') {
    return list.every((c) => !evaluateSingleConditionWithAdapter(c, adapter, mechId, ctx));
  }
  return list.every((c) => evaluateSingleConditionWithAdapter(c, adapter, mechId, ctx));
}

export function stepRulesRuntimeMaintenance(adapter: RuleRuntimeAdapter, dt: number): void {
  const store = adapter.store;
  store.elapsed += dt;

  if (store.dayNightSpeed !== 0) {
    store.worldTimeOfDay = (store.worldTimeOfDay + store.dayNightSpeed * dt) % 24;
  }

  // Decrementar cooldowns de invulnerabilidad y efectos de estado
  for (const [id, rem] of store.invulnerableTimers.entries()) {
    const next = rem - dt;
    if (next <= 0) store.invulnerableTimers.delete(id);
    else store.invulnerableTimers.set(id, next);
  }
  for (const [objId, map] of store.statusEffects.entries()) {
    for (const [status, rem] of map.entries()) {
      if (status === 'poison' || status === 'burn') {
        adapter.damageObject(objId, (status === 'burn' ? 12 : 6) * dt, 0);
      }
      const next = rem - dt;
      if (next <= 0) map.delete(status);
      else map.set(status, next);
    }
    if (map.size === 0) store.statusEffects.delete(objId);
  }

  // Typewriter, subtitle, fade, floating numbers
  if (store.activeTypewriter) {
    store.activeTypewriter.elapsed += dt;
    const shown = Math.floor(store.activeTypewriter.elapsed * store.activeTypewriter.charsPerSec);
    const slice = store.activeTypewriter.fullText.slice(0, shown);
    if (store.activeTypewriter.targetId) {
      adapter.setObjectProperty(store.activeTypewriter.targetId, 'text', slice);
    }
    if (shown >= store.activeTypewriter.fullText.length) {
      store.activeTypewriter = null;
    }
  }
  if (store.activeSubtitle) {
    store.activeSubtitle.remaining -= dt;
    if (store.activeSubtitle.remaining <= 0) store.activeSubtitle = null;
  }
  for (let i = store.floatingNumbers.length - 1; i >= 0; i--) {
    store.floatingNumbers[i].y -= 28 * dt;
    store.floatingNumbers[i].remaining -= dt;
    if (store.floatingNumbers[i].remaining <= 0) store.floatingNumbers.splice(i, 1);
  }
  if (store.cameraFade) {
    const step = dt / Math.max(0.05, store.cameraFade.duration);
    if (store.cameraFade.alpha < store.cameraFade.targetAlpha) {
      store.cameraFade.alpha = Math.min(store.cameraFade.targetAlpha, store.cameraFade.alpha + step);
    } else if (store.cameraFade.alpha > store.cameraFade.targetAlpha) {
      store.cameraFade.alpha = Math.max(store.cameraFade.targetAlpha, store.cameraFade.alpha - step);
    }
  }

  // Trayectorias continuas, smoothFollow y órbitas
  for (const [id, fp] of store.followPaths.entries()) {
    const o = adapter.getObject(id);
    if (!o || fp.points.length === 0) continue;
    const pt = fp.points[fp.idx % fp.points.length];
    const dx = pt.x - o.x;
    const dy = pt.y - o.y;
    const dz = (pt.z ?? o.z) - o.z;
    const d = Math.hypot(dx, dy, dz);
    if (d <= Math.max(4, fp.speed * dt * 1.2)) {
      fp.idx = (fp.idx + 1) % fp.points.length;
    } else if (d > 0.001) {
      adapter.moveObject(id, (dx / d) * fp.speed * dt, (dy / d) * fp.speed * dt, (dz / d) * fp.speed * dt);
    }
  }
  for (const [id, sf] of store.smoothFollows.entries()) {
    const o = adapter.getObject(id);
    const tgt = adapter.getObject(sf.targetId);
    if (!o || !tgt) continue;
    const nx = o.x + (tgt.x + sf.offsetX - o.x) * sf.smoothing;
    const ny = o.y + (tgt.y + sf.offsetY - o.y) * sf.smoothing;
    adapter.teleportObject(id, nx, ny, undefined, false);
  }
  for (const [id, orb] of store.orbits.entries()) {
    const center = adapter.getObject(orb.centerId);
    if (!center) continue;
    orb.angleDeg = (orb.angleDeg + orb.speedDeg * dt) % 360;
    const rad = (orb.angleDeg * Math.PI) / 180;
    adapter.teleportObject(
      id,
      center.x + Math.cos(rad) * orb.radius,
      center.y + Math.sin(rad) * orb.radius,
      undefined,
      false
    );
  }
  for (const j of store.joints) {
    const a = adapter.getObject(j.aId);
    const b = adapter.getObject(j.bId);
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    if (d > j.length && d > 0.001) {
      const pull = (d - j.length) * 0.5;
      adapter.moveObject(j.bId, -(dx / d) * pull, -(dy / d) * pull, 0);
    }
  }
  for (const [id, tr] of store.trails.entries()) {
    if (!tr.enabled) continue;
    const o = adapter.getObject(id);
    if (!o) continue;
    tr.points.push({ x: o.x, y: o.y, z: o.z });
    if (tr.points.length > 24) tr.points.shift();
  }

  // Procesar esperas pendientes (Wait / sequence)
  if (store.pendingWaits.length > 0) {
    const still: RulesPendingWait[] = [];
    for (const w of store.pendingWaits) {
      w.remainingSec -= dt;
      if (w.remainingSec <= 0) {
        if (w.localSnapshot) {
          store.localScopeStack.push(new Map(w.localSnapshot));
        }
        try {
          executeActionListWithAdapter(w.actions, w.mechId, adapter, {
            ownerId: w.ownerId,
            otherId: w.otherId,
          });
        } finally {
          if (w.localSnapshot) store.localScopeStack.pop();
        }
      } else {
        still.push(w);
      }
    }
    store.pendingWaits = still;
  }
}

export function canMechanicRunNow(mech: GameMechanic, adapter: RuleRuntimeAdapter): boolean {
  const store = adapter.store;
  const override = store.ruleEnabledOverrides.get(mech.id) ?? store.ruleEnabledOverrides.get(mech.name);
  const enabled = override !== undefined ? override : mech.enabled;
  if (!enabled) return false;

  const execCount = store.ruleExecCounts.get(mech.id) ?? 0;
  if (mech.maxExecutions && mech.maxExecutions > 0 && execCount >= mech.maxExecutions) {
    return false;
  }
  if (mech.executionMode === 'once' && execCount >= 1) {
    return false;
  }
  if (mech.executionMode === 'cooldown') {
    const cd = Math.max(0.05, Number(mech.cooldownSec ?? 1));
    const last = store.ruleLastExecTime.get(mech.id) ?? -9999;
    if (store.elapsed - last < cd) return false;
  }
  if (mech.executionMode === 'every_n') {
    const n = Math.max(1, Math.floor(Number(mech.everyNTimes ?? 2)));
    const evCount = (store.ruleEvalCounts.get(`mode:${mech.id}`) ?? 0) + 1;
    store.ruleEvalCounts.set(`mode:${mech.id}`, evCount);
    if (evCount % n !== 0) return false;
  }
  return true;
}

export function recordMechanicExecuted(mech: GameMechanic, adapter: RuleRuntimeAdapter): void {
  const store = adapter.store;
  store.ruleExecCounts.set(mech.id, (store.ruleExecCounts.get(mech.id) ?? 0) + 1);
  store.ruleLastExecTime.set(mech.id, store.elapsed);
}

export function executeMechanicWithBranches(
  mech: GameMechanic,
  adapter: RuleRuntimeAdapter,
  ctx?: { ownerId?: string; otherId?: string }
): boolean {
  if (!canMechanicRunNow(mech, adapter)) return false;

  // Inicializar scope local si la regla define localVariables
  const localMap = new Map<string, ProjectVariableValue>();
  for (const lv of mech.localVariables ?? []) {
    localMap.set(`$local.${lv.name}`, lv.initialValue);
  }
  adapter.store.localScopeStack.push(localMap);

  try {
    const mainOk = evaluateConditionGroupWithAdapter(
      mech.conditionGroup,
      mech.conditions,
      mech.conditionCombinator,
      adapter,
      mech.id,
      ctx
    );

    if (mainOk) {
      recordMechanicExecuted(mech, adapter);
      executeActionListWithAdapter(mech.actions, mech.id, adapter, ctx);
      return true;
    }

    // Evaluar ramas SI NO, SI... (ELSE IF)
    for (const branch of mech.elseIfBranches ?? []) {
      const brOk = evaluateConditionGroupWithAdapter(
        branch.conditionGroup,
        branch.conditions,
        branch.conditionCombinator,
        adapter,
        mech.id,
        ctx
      );
      if (brOk) {
        recordMechanicExecuted(mech, adapter);
        executeActionListWithAdapter(branch.actions, mech.id, adapter, ctx);
        return true;
      }
    }

    // Evaluar EN CASO CONTRARIO (ELSE)
    if (mech.elseActions && mech.elseActions.length > 0) {
      recordMechanicExecuted(mech, adapter);
      executeActionListWithAdapter(mech.elseActions, mech.id, adapter, ctx);
      return true;
    }
    return false;
  } finally {
    adapter.store.localScopeStack.pop();
  }
}

export function executeActionListWithAdapter(
  actions: ActionDefinition[],
  mechId: string,
  adapter: RuleRuntimeAdapter,
  ctx?: { ownerId?: string; otherId?: string }
): void {
  const store = adapter.store;

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];
    const p = action.parameters ?? {};
    const vars = resolveVarsWithLocals(adapter);

    if (action.type === 'wait') {
      const waitSec = Math.max(0.01, evaluateNumericExpression((p.seconds ?? p.duration ?? 0.5) as string | number, vars));
      const remaining = actions.slice(i + 1);
      if (remaining.length > 0) {
        const topLocals =
          store.localScopeStack.length > 0
            ? Array.from(store.localScopeStack[store.localScopeStack.length - 1].entries())
            : undefined;
        store.pendingWaits.push({
          remainingSec: waitSec,
          actions: remaining,
          mechId,
          ownerId: ctx?.ownerId,
          otherId: ctx?.otherId,
          localSnapshot: topLocals,
        });
      }
      break;
    }

    // Flujo y estructura (A)
    if (action.type === 'flow.ifElse') {
      const ok = evaluateConditionGroupWithAdapter(
        action.conditionGroup,
        action.conditions,
        'all',
        adapter,
        `${mechId}:${action.id}`,
        ctx
      );
      if (ok && action.children?.length) {
        executeActionListWithAdapter(action.children, mechId, adapter, ctx);
      } else if (!ok && action.elseChildren?.length) {
        executeActionListWithAdapter(action.elseChildren, mechId, adapter, ctx);
      }
      continue;
    }

    if (action.type === 'flow.loopCount') {
      const count = Math.max(0, Math.min(500, Math.floor(evaluateNumericExpression((p.count ?? 5) as string | number, vars))));
      const indexVar = String(p.indexVar ?? '').trim();
      for (let k = 0; k < count; k++) {
        if (indexVar) writeVariableRespectingLocal(adapter, indexVar, k);
        if (action.children?.length) {
          executeActionListWithAdapter(action.children, mechId, adapter, ctx);
        }
      }
      continue;
    }

    if (action.type === 'flow.loopWhile') {
      const maxIter = Math.max(1, Math.min(500, Math.floor(Number(p.maxIterations ?? 64))));
      let iter = 0;
      while (
        iter < maxIter &&
        evaluateConditionGroupWithAdapter(
          action.conditionGroup,
          action.conditions,
          'all',
          adapter,
          `${mechId}:${action.id}`,
          ctx
        )
      ) {
        iter++;
        if (action.children?.length) {
          executeActionListWithAdapter(action.children, mechId, adapter, ctx);
        }
      }
      continue;
    }

    if (action.type === 'flow.forEach') {
      const tag = String(p.tag ?? '').trim();
      const areaId = adapter.resolveTargetId(p.areaObjectId, ctx);
      const itemVar = String(p.itemVar ?? '$item').trim();
      const allObjs = adapter.listObjects();
      for (const obj of allObjs) {
        if (!obj.visible) continue;
        if (tag && !obj.tags.includes(tag)) continue;
        if (areaId && !adapter.isObjectInArea(obj.id, areaId)) continue;
        if (itemVar) writeVariableRespectingLocal(adapter, itemVar, obj.id);
        if (action.children?.length) {
          executeActionListWithAdapter(action.children, mechId, adapter, {
            ownerId: obj.id,
            otherId: ctx?.otherId,
          });
        }
      }
      continue;
    }

    if (action.type === 'flow.parallel') {
      for (const child of action.children ?? []) {
        executeActionListWithAdapter([child], mechId, adapter, ctx);
      }
      continue;
    }

    if (action.type === 'flow.sequence') {
      if (action.children?.length) {
        executeActionListWithAdapter(action.children, mechId, adapter, ctx);
      }
      continue;
    }

    if (action.type === 'rule.setEnabled') {
      const ref = String(p.ruleName ?? p.ruleId ?? '').trim();
      if (ref) {
        const targetRule = adapter.allMechanics.find((m) => m.id === ref || m.name === ref);
        const key = targetRule ? targetRule.id : ref;
        const cur = store.ruleEnabledOverrides.get(key) ?? targetRule?.enabled ?? true;
        const mode = String(p.enabled ?? 'true');
        const nextVal = mode === 'toggle' ? !cur : mode === 'true' || p.enabled === true;
        store.ruleEnabledOverrides.set(key, nextVal);
      }
      continue;
    }

    if (action.type === 'rule.call') {
      const rName = String(p.ruleName ?? p.ruleId ?? p.subroutine ?? '').trim();
      if (rName && store.subroutineDepth < 16) {
        const sub = adapter.allMechanics.find(
          (m) =>
            m.trigger.event === 'rule.subroutine' &&
            (m.subroutineName === rName || m.trigger.ruleName === rName || m.name === rName || m.id === rName)
        );
        if (sub) {
          store.subroutineDepth += 1;
          const scope = new Map<string, ProjectVariableValue>();
          for (const lv of sub.localVariables ?? []) {
            scope.set(`$local.${lv.name}`, lv.initialValue);
          }
          if (p.arg0 !== undefined) scope.set('$param.0', evaluateExpressionValue(p.arg0, vars));
          if (p.arg1 !== undefined) scope.set('$param.1', evaluateExpressionValue(p.arg1, vars));
          if (p.arg2 !== undefined) scope.set('$param.2', evaluateExpressionValue(p.arg2, vars));
          if (typeof p.params === 'string' && p.params.trim()) {
            for (const part of p.params.split(/[,;]+/)) {
              const eqIdx = part.indexOf('=');
              if (eqIdx > 0) {
                const pk = part.slice(0, eqIdx).trim();
                const pv = part.slice(eqIdx + 1).trim();
                if (pk) scope.set(`$param.${pk}`, evaluateExpressionValue(pv, vars));
              }
            }
          }
          for (const [pk, pv] of Object.entries(p)) {
            if (pk !== 'ruleName' && pk !== 'ruleId' && pk !== 'subroutine' && pk !== 'params') {
              scope.set(`$param.${pk}`, evaluateExpressionValue(pv, vars));
            }
          }
          store.localScopeStack.push(scope);
          try {
            if (
              evaluateConditionGroupWithAdapter(
                sub.conditionGroup,
                sub.conditions,
                sub.conditionCombinator,
                adapter,
                sub.id,
                ctx
              )
            ) {
              executeActionListWithAdapter(sub.actions, sub.id, adapter, ctx);
            }
          } finally {
            store.localScopeStack.pop();
            store.subroutineDepth -= 1;
          }
        }
      }
      continue;
    }

    const targetId = adapter.resolveTargetId(p.target, ctx);

    switch (action.type) {
      // Variables, fórmulas, listas, tablas y vectores
      case 'variable.add': {
        const vn = String(p.variable ?? 'puntos');
        const cur = Number(readVariableRespectingLocal(adapter, vn) ?? 0) || 0;
        const delta = evaluateNumericExpression(p.amount as string | number, vars);
        writeVariableRespectingLocal(adapter, vn, cur + delta);
        break;
      }
      case 'variable.subtract': {
        const vn = String(p.variable ?? 'puntos');
        const cur = Number(readVariableRespectingLocal(adapter, vn) ?? 0) || 0;
        const delta = evaluateNumericExpression(p.amount as string | number, vars);
        writeVariableRespectingLocal(adapter, vn, cur - delta);
        break;
      }
      case 'variable.multiply': {
        const vn = String(p.variable ?? 'puntos');
        const cur = Number(readVariableRespectingLocal(adapter, vn) ?? 0) || 0;
        const factor = evaluateNumericExpression(p.amount as string | number, vars);
        writeVariableRespectingLocal(adapter, vn, cur * factor);
        break;
      }
      case 'variable.divide': {
        const vn = String(p.variable ?? 'puntos');
        const cur = Number(readVariableRespectingLocal(adapter, vn) ?? 0) || 0;
        const div = evaluateNumericExpression(p.amount as string | number, vars);
        if (Math.abs(div) > 1e-9) writeVariableRespectingLocal(adapter, vn, cur / div);
        break;
      }
      case 'variable.modulo': {
        const vn = String(p.variable ?? 'puntos');
        const cur = Number(readVariableRespectingLocal(adapter, vn) ?? 0) || 0;
        const div = evaluateNumericExpression(p.amount as string | number, vars);
        if (Math.abs(div) > 1e-9) writeVariableRespectingLocal(adapter, vn, cur % div);
        break;
      }
      case 'variable.set':
      case 'localVar.set': {
        const rawName = String(p.variable ?? 'temp');
        const vn = action.type === 'localVar.set' && !rawName.startsWith('$local.') ? `$local.${rawName}` : rawName;
        const val = evaluateExpressionValue(p.value, vars);
        writeVariableRespectingLocal(adapter, vn, val);
        break;
      }
      case 'variable.formula': {
        const vn = String(p.variable ?? 'puntos');
        const val = evaluateNumericExpression(String(p.formula ?? p.value ?? '0'), vars);
        writeVariableRespectingLocal(adapter, vn, val);
        break;
      }
      case 'variable.random': {
        const vn = String(p.variable ?? 'dado');
        const min = evaluateNumericExpression((p.min ?? 1) as string | number, vars);
        const max = evaluateNumericExpression((p.max ?? 6) as string | number, vars);
        const isInt = p.integer !== false;
        const raw = min + Math.random() * (max - min);
        writeVariableRespectingLocal(adapter, vn, isInt ? Math.floor(min + Math.random() * (max - min + 1)) : raw);
        break;
      }
      case 'variable.clamp': {
        const vn = String(p.variable ?? 'puntos');
        const cur = Number(readVariableRespectingLocal(adapter, vn) ?? 0) || 0;
        const min = evaluateNumericExpression((p.min ?? 0) as string | number, vars);
        const max = evaluateNumericExpression((p.max ?? 100) as string | number, vars);
        writeVariableRespectingLocal(adapter, vn, Math.max(min, Math.min(max, cur)));
        break;
      }
      case 'variable.round': {
        const vn = String(p.variable ?? 'puntos');
        const cur = Number(readVariableRespectingLocal(adapter, vn) ?? 0) || 0;
        const mode = String(p.mode ?? 'round');
        const res = mode === 'floor' ? Math.floor(cur) : mode === 'ceil' ? Math.ceil(cur) : Math.round(cur);
        writeVariableRespectingLocal(adapter, vn, res);
        break;
      }
      case 'variable.toggle': {
        const vn = String(p.variable ?? 'activo');
        const cur = Boolean(readVariableRespectingLocal(adapter, vn));
        writeVariableRespectingLocal(adapter, vn, !cur);
        break;
      }
      case 'variable.joinText': {
        const vn = String(p.variable ?? 'mensaje');
        const left = interpolateTextVariables(String(p.left ?? ''), vars);
        const right = interpolateTextVariables(String(p.right ?? ''), vars);
        writeVariableRespectingLocal(adapter, vn, `${left}${right}`);
        break;
      }
      case 'variable.reset': {
        const vn = String(p.variable ?? 'puntos');
        const def = adapter.initialVariableDefaults.get(vn);
        writeVariableRespectingLocal(adapter, vn, def !== undefined ? structuredClone(def) : 0);
        break;
      }
      case 'variable.convert': {
        const vn = String(p.variable ?? 'puntos');
        const cur = readVariableRespectingLocal(adapter, vn);
        const toType = String(p.toType ?? 'number');
        if (toType === 'number') writeVariableRespectingLocal(adapter, vn, Number(cur ?? 0) || 0);
        else if (toType === 'string') writeVariableRespectingLocal(adapter, vn, String(cur ?? ''));
        else writeVariableRespectingLocal(adapter, vn, Boolean(cur));
        break;
      }
      case 'list.add': {
        const vn = String(p.variable ?? 'lista');
        const prev = readVariableRespectingLocal(adapter, vn);
        const arr = Array.isArray(prev) ? [...prev] : [];
        arr.push(evaluateExpressionValue(p.value, vars) as string | number | boolean);
        writeVariableRespectingLocal(adapter, vn, arr);
        store.eventQueue.push({ event: 'list.changed', variable: vn });
        break;
      }
      case 'list.remove': {
        const vn = String(p.variable ?? 'lista');
        const prev = readVariableRespectingLocal(adapter, vn);
        if (Array.isArray(prev)) {
          const arr = [...prev];
          if (p.value !== undefined && String(p.value) !== '') {
            const idx = arr.findIndex((x) => String(x) === String(p.value));
            if (idx >= 0) arr.splice(idx, 1);
          } else {
            const idx = Math.floor(evaluateNumericExpression((p.index ?? 0) as string | number, vars));
            if (idx >= 0 && idx < arr.length) arr.splice(idx, 1);
          }
          writeVariableRespectingLocal(adapter, vn, arr);
          store.eventQueue.push({ event: 'list.changed', variable: vn });
        }
        break;
      }
      case 'list.set': {
        const vn = String(p.variable ?? 'lista');
        const prev = readVariableRespectingLocal(adapter, vn);
        const arr = Array.isArray(prev) ? [...prev] : [];
        const idx = Math.max(0, Math.floor(evaluateNumericExpression((p.index ?? 0) as string | number, vars)));
        arr[idx] = evaluateExpressionValue(p.value, vars) as string | number | boolean;
        writeVariableRespectingLocal(adapter, vn, arr);
        store.eventQueue.push({ event: 'list.changed', variable: vn });
        break;
      }
      case 'list.get': {
        const vn = String(p.variable ?? 'lista');
        const out = String(p.outputVar ?? 'temp');
        const prev = readVariableRespectingLocal(adapter, vn);
        const idx = Math.floor(evaluateNumericExpression((p.index ?? 0) as string | number, vars));
        if (Array.isArray(prev) && idx >= 0 && idx < prev.length) {
          writeVariableRespectingLocal(adapter, out, prev[idx] as ProjectVariableValue);
        }
        break;
      }
      case 'list.sort': {
        const vn = String(p.variable ?? 'lista');
        const prev = readVariableRespectingLocal(adapter, vn);
        if (Array.isArray(prev)) {
          const arr = [...prev].sort((a, b) => {
            if (typeof a === 'number' && typeof b === 'number') return a - b;
            return String(a).localeCompare(String(b));
          });
          if (p.descending) arr.reverse();
          writeVariableRespectingLocal(adapter, vn, arr);
          store.eventQueue.push({ event: 'list.changed', variable: vn });
        }
        break;
      }
      case 'list.shuffle': {
        const vn = String(p.variable ?? 'lista');
        const prev = readVariableRespectingLocal(adapter, vn);
        if (Array.isArray(prev)) {
          const arr = [...prev];
          for (let k = arr.length - 1; k > 0; k--) {
            const j = Math.floor(Math.random() * (k + 1));
            const tmp = arr[k];
            arr[k] = arr[j];
            arr[j] = tmp;
          }
          writeVariableRespectingLocal(adapter, vn, arr);
          store.eventQueue.push({ event: 'list.changed', variable: vn });
        }
        break;
      }
      case 'list.find': {
        const vn = String(p.variable ?? 'lista');
        const out = String(p.outputVar ?? 'indiceEncontrado');
        const prev = readVariableRespectingLocal(adapter, vn);
        const target = String(p.value ?? '');
        const idx = Array.isArray(prev) ? prev.findIndex((x) => String(x) === target) : -1;
        writeVariableRespectingLocal(adapter, out, idx);
        break;
      }
      case 'list.clear': {
        const vn = String(p.variable ?? 'lista');
        writeVariableRespectingLocal(adapter, vn, []);
        store.eventQueue.push({ event: 'list.changed', variable: vn });
        break;
      }
      case 'table.readRow': {
        const tn = String(p.tableName ?? p.variable ?? 'tabla');
        const tbl = readVariableRespectingLocal(adapter, tn);
        const rowIdx = Math.floor(evaluateNumericExpression((p.rowIndex ?? 0) as string | number, vars));
        const col = String(p.column ?? 'nombre');
        const out = String(p.outputVar ?? 'valorCelda');
        if (Array.isArray(tbl) && tbl[rowIdx] && typeof tbl[rowIdx] === 'object') {
          const row = tbl[rowIdx] as Record<string, string | number | boolean>;
          if (row[col] !== undefined) writeVariableRespectingLocal(adapter, out, row[col]);
        }
        break;
      }
      case 'table.writeRow': {
        const tn = String(p.tableName ?? p.variable ?? 'tabla');
        const tbl = readVariableRespectingLocal(adapter, tn);
        const arr = Array.isArray(tbl) ? tbl.map((r) => ({ ...(r as Record<string, string | number | boolean>) })) : [];
        const rowIdx = Math.max(0, Math.floor(evaluateNumericExpression((p.rowIndex ?? 0) as string | number, vars)));
        const col = String(p.column ?? 'nombre');
        while (arr.length <= rowIdx) arr.push({});
        arr[rowIdx][col] = evaluateExpressionValue(p.value, vars) as string | number | boolean;
        writeVariableRespectingLocal(adapter, tn, arr);
        break;
      }
      case 'table.findRow': {
        const tn = String(p.tableName ?? p.variable ?? 'tabla');
        const tbl = readVariableRespectingLocal(adapter, tn);
        const col = String(p.column ?? 'id');
        const target = String(p.value ?? '');
        const out = String(p.outputVar ?? 'filaEncontrada');
        const idx = Array.isArray(tbl)
          ? tbl.findIndex((r) => r && typeof r === 'object' && String((r as Record<string, unknown>)[col] ?? '') === target)
          : -1;
        writeVariableRespectingLocal(adapter, out, idx);
        break;
      }
      case 'table.addRow': {
        const tn = String(p.tableName ?? p.variable ?? 'tabla');
        const tbl = readVariableRespectingLocal(adapter, tn);
        const arr = Array.isArray(tbl) ? [...tbl] : [];
        let rowObj: Record<string, string | number | boolean> = {};
        if (typeof p.rowJson === 'string' && p.rowJson.trim().startsWith('{')) {
          try {
            rowObj = JSON.parse(p.rowJson);
          } catch {
            rowObj = { value: p.rowJson };
          }
        } else if (p.row && typeof p.row === 'object') {
          rowObj = p.row as Record<string, string | number | boolean>;
        }
        arr.push(rowObj as never);
        writeVariableRespectingLocal(adapter, tn, arr);
        break;
      }
      case 'vector.set': {
        const vn = String(p.variable ?? 'posicion');
        writeVariableRespectingLocal(adapter, vn, {
          x: evaluateNumericExpression((p.x ?? 0) as string | number, vars),
          y: evaluateNumericExpression((p.y ?? 0) as string | number, vars),
          z: evaluateNumericExpression((p.z ?? 0) as string | number, vars),
        });
        break;
      }
      case 'vector.add': {
        const vn = String(p.variable ?? 'posicion');
        const cur = normalizeVectorValue(readVariableRespectingLocal(adapter, vn));
        writeVariableRespectingLocal(adapter, vn, {
          x: cur.x + evaluateNumericExpression((p.dx ?? 0) as string | number, vars),
          y: cur.y + evaluateNumericExpression((p.dy ?? 0) as string | number, vars),
          z: (cur.z ?? 0) + evaluateNumericExpression((p.dz ?? 0) as string | number, vars),
        });
        break;
      }

      // Audio
      case 'audio.beep':
        adapter.playAudio('synth', p);
        break;
      case 'audio.play':
      case 'audio.playSpatial':
        adapter.playAudio('asset', p);
        break;
      case 'music.play':
      case 'music.crossfade':
        adapter.playAudio('musicPlay', p);
        break;
      case 'music.stop':
        adapter.playAudio('musicStop', p);
        break;
      case 'music.pause':
        adapter.playAudio('musicPause', p);
        break;
      case 'music.resume':
        adapter.playAudio('musicResume', p);
        break;
      case 'audio.stopAll':
        adapter.playAudio('stopAll', p);
        break;
      case 'audio.setVolume':
      case 'audio.fadeVolume':
        adapter.playAudio('setVolume', p);
        break;
      case 'audio.setPitch':
        adapter.playAudio('synth', { ...p, preset: 'step' });
        break;
      case 'audio.playRandom': {
        const list = String(p.presets ?? 'coin,step,powerup')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const chosen = list[Math.floor(Math.random() * list.length)] ?? 'coin';
        adapter.playAudio('synth', { ...p, preset: chosen });
        break;
      }
      case 'audio.muteChannel':
        adapter.playAudio('mute', p);
        break;

      // Objetos
      case 'object.destroy':
        if (targetId) {
          adapter.destroyObject(targetId);
          store.eventQueue.push({ event: 'object.destroyed', ownerId: targetId });
        }
        break;
      case 'object.destroyByTag': {
        const tag = String(p.tag ?? '').trim();
        for (const o of adapter.listObjects()) {
          if (o.visible && (!tag || o.tags.includes(tag))) {
            adapter.destroyObject(o.id);
            store.eventQueue.push({ event: 'object.destroyed', ownerId: o.id });
          }
        }
        break;
      }
      case 'object.show':
        if (targetId) adapter.setObjectVisible(targetId, true);
        break;
      case 'object.hide':
        if (targetId) adapter.setObjectVisible(targetId, false);
        break;
      case 'object.move':
        if (targetId) {
          adapter.moveObject(
            targetId,
            evaluateNumericExpression((p.dx ?? 0) as string | number, vars),
            evaluateNumericExpression((p.dy ?? 0) as string | number, vars),
            evaluateNumericExpression((p.dz ?? 0) as string | number, vars)
          );
        }
        break;
      case 'object.teleport':
        if (targetId) {
          adapter.teleportObject(
            targetId,
            p.x !== undefined && p.x !== '' ? evaluateNumericExpression(p.x as string | number, vars) : undefined,
            p.y !== undefined && p.y !== '' ? evaluateNumericExpression(p.y as string | number, vars) : undefined,
            p.z !== undefined && p.z !== '' ? evaluateNumericExpression(p.z as string | number, vars) : undefined,
            Boolean(p.toCheckpoint)
          );
        }
        break;
      case 'object.spawn': {
        if (targetId) {
          const anchorId = adapter.resolveTargetId(p.atObjectId, ctx);
          const anchor = anchorId ? adapter.getObject(anchorId) : null;
          const x = anchor ? anchor.x + Number(p.offsetX ?? 0) : evaluateNumericExpression((p.x ?? 640) as string | number, vars);
          const y = anchor ? anchor.y + Number(p.offsetY ?? 0) : evaluateNumericExpression((p.y ?? 360) as string | number, vars);
          const z = anchor ? anchor.z + Number(p.offsetZ ?? 0) : evaluateNumericExpression((p.z ?? 0) as string | number, vars);
          const createdId = adapter.spawnObjectClone(targetId, x, y, z);
          if (createdId) store.eventQueue.push({ event: 'object.created', ownerId: createdId });
        }
        break;
      }
      case 'object.spawnInArea': {
        if (targetId) {
          const minX = evaluateNumericExpression((p.minX ?? 100) as string | number, vars);
          const maxX = evaluateNumericExpression((p.maxX ?? 1100) as string | number, vars);
          const minY = evaluateNumericExpression((p.minY ?? 100) as string | number, vars);
          const maxY = evaluateNumericExpression((p.maxY ?? 600) as string | number, vars);
          const sx = minX + Math.random() * (maxX - minX);
          const sy = minY + Math.random() * (maxY - minY);
          const createdId = adapter.spawnObjectClone(targetId, sx, sy, 0);
          if (createdId) store.eventQueue.push({ event: 'object.created', ownerId: createdId });
        }
        break;
      }
      case 'object.setProperty':
        if (targetId) adapter.setObjectProperty(targetId, String(p.property ?? 'opacity'), p.value);
        break;
      case 'object.rotateToward': {
        const lookId = adapter.resolveTargetId(p.lookAtTarget, ctx);
        if (targetId && lookId) adapter.rotateObjectToward(targetId, lookId);
        break;
      }
      case 'object.flash':
        adapter.flashObjectOrScreen(targetId, String(p.color ?? '#ffffff'), Number(p.duration ?? 0.18));
        break;
      case 'component.toggle':
        if (targetId && p.componentType) {
          const mode = p.enabled === 'toggle' ? 'toggle' : p.enabled === false || p.enabled === 'false' ? 'false' : 'true';
          adapter.toggleComponent(targetId, String(p.componentType), mode);
        }
        break;
      case 'object.addTag':
        if (targetId && p.tag) adapter.addTag(targetId, String(p.tag));
        break;
      case 'object.removeTag':
        if (targetId && p.tag) adapter.removeTag(targetId, String(p.tag));
        break;
      case 'object.setSprite':
        if (targetId) adapter.setSpriteOrColor(targetId, p.assetId ? String(p.assetId) : undefined, p.color ? String(p.color) : undefined);
        break;
      case 'object.flip':
        if (targetId) adapter.setFlip(targetId, p.flipX !== undefined ? Boolean(p.flipX) : undefined, p.flipY !== undefined ? Boolean(p.flipY) : undefined);
        break;
      case 'object.fade':
        if (targetId) adapter.setObjectProperty(targetId, 'opacity', Number(p.targetOpacity ?? 0));
        break;
      case 'object.followPath': {
        if (targetId) {
          const pts = String(p.points ?? '')
            .split(';')
            .map((pair) => pair.split(',').map(Number))
            .filter((nums) => nums.length >= 2 && Number.isFinite(nums[0]) && Number.isFinite(nums[1]))
            .map((nums) => ({ x: nums[0], y: nums[1], z: Number.isFinite(nums[2]) ? nums[2] : undefined }));
          if (pts.length > 0) {
            store.followPaths.set(targetId, { points: pts, idx: 0, speed: Math.max(1, Number(p.speed ?? 120)) });
          }
        }
        break;
      }
      case 'object.smoothFollow': {
        const followId = adapter.resolveTargetId(p.followTarget, ctx);
        if (targetId && followId) {
          store.smoothFollows.set(targetId, {
            targetId: followId,
            smoothing: Math.max(0.01, Math.min(1, Number(p.smoothing ?? 0.12))),
            offsetX: Number(p.offsetX ?? 0),
            offsetY: Number(p.offsetY ?? 0),
          });
        }
        break;
      }
      case 'object.orbit': {
        const centerId = adapter.resolveTargetId(p.centerTarget, ctx);
        if (targetId && centerId) {
          store.orbits.set(targetId, {
            centerId,
            radius: Number(p.radius ?? 90),
            speedDeg: Number(p.speedDeg ?? 140),
            angleDeg: 0,
          });
        }
        break;
      }
      case 'object.bounce': {
        const o = targetId ? adapter.getObject(targetId) : null;
        if (o && targetId) {
          const rest = Number(p.restitution ?? 1);
          adapter.setVelocity(
            targetId,
            p.invertX !== false ? -o.vx * rest : o.vx,
            p.invertY ? -o.vy * rest : o.vy,
            undefined
          );
        }
        break;
      }
      case 'object.setParent': {
        if (targetId) {
          const parentId = adapter.resolveTargetId(p.parentTarget, ctx);
          adapter.setParent(targetId, parentId);
        }
        break;
      }
      case 'object.setSolid':
        if (targetId) adapter.setSolid(targetId, p.solid !== false);
        break;
      case 'object.setLayer':
        if (targetId && p.layer) {
          adapter.setLayer(targetId, String(p.layer));
          store.eventQueue.push({ event: 'object.layerChanged', ownerId: targetId });
        }
        break;
      case 'object.shake':
        if (targetId) adapter.flashObjectOrScreen(targetId, '#ffffff', Number(p.duration ?? 0.2));
        break;
      case 'object.leaveTrail':
        if (targetId) {
          const prev = store.trails.get(targetId);
          store.trails.set(targetId, {
            color: String(p.color ?? '#38bdf8'),
            enabled: p.enabled !== false,
            points: prev?.points ?? [],
          });
        }
        break;

      // Física
      case 'physics.impulse':
        if (targetId) adapter.applyImpulse(targetId, Number(p.ix ?? 0), Number(p.iy ?? 0), Number(p.iz ?? 0));
        break;
      case 'physics.force':
        if (targetId) adapter.applyForce(targetId, Number(p.fx ?? 0), Number(p.fy ?? 0), Number(p.fz ?? 0));
        break;
      case 'physics.setVelocity':
        if (targetId) {
          adapter.setVelocity(
            targetId,
            p.vx !== undefined && p.vx !== '' ? Number(p.vx) : undefined,
            p.vy !== undefined && p.vy !== '' ? Number(p.vy) : undefined,
            p.vz !== undefined && p.vz !== '' ? Number(p.vz) : undefined
          );
        }
        break;
      case 'physics.setGravity':
        adapter.setPhysicsParam(targetId, 'gravityScale', Number(p.gravityScale ?? 1));
        break;
      case 'physics.setMass':
        if (targetId) adapter.setPhysicsParam(targetId, 'mass', Math.max(0.05, Number(p.mass ?? 1)));
        break;
      case 'physics.setFriction':
        if (targetId) adapter.setPhysicsParam(targetId, 'friction', Math.max(0, Number(p.friction ?? 0.5)));
        break;
      case 'physics.setRestitution':
        if (targetId) adapter.setPhysicsParam(targetId, 'restitution', Math.max(0, Number(p.restitution ?? 0.6)));
        break;
      case 'physics.raycast': {
        if (targetId) {
          const res = adapter.raycast(targetId, Number(p.angleDeg ?? 0), Number(p.maxDist ?? 400));
          const hv = String(p.hitVar ?? 'rayHit');
          writeVariableRespectingLocal(adapter, hv, res.hit);
        }
        break;
      }
      case 'physics.explosion': {
        const cObj = targetId ? adapter.getObject(targetId) : null;
        const cx = cObj ? cObj.x : Number(p.x ?? 640);
        const cy = cObj ? cObj.y : Number(p.y ?? 360);
        const cz = cObj ? cObj.z : Number(p.z ?? 0);
        adapter.explosion(cx, cy, cz, Number(p.radius ?? 180), Number(p.force ?? 480), Number(p.damage ?? 40));
        break;
      }
      case 'physics.joint': {
        const bId = adapter.resolveTargetId(p.otherTarget, ctx);
        if (targetId && bId) {
          store.joints.push({ aId: targetId, bId, length: Math.max(10, Number(p.length ?? 120)) });
        }
        break;
      }
      case 'physics.freeze': {
        if (targetId) {
          if (p.frozen === false) store.frozenObjects.delete(targetId);
          else {
            store.frozenObjects.add(targetId);
            adapter.setVelocity(targetId, 0, 0, 0);
          }
        }
        break;
      }
      case 'time.setScale':
        store.timeScale = Math.max(0.05, Math.min(4, Number(p.scale ?? 1)));
        break;

      // Combate
      case 'health.damage':
        if (targetId) adapter.damageObject(targetId, Math.max(0, Number(p.amount ?? 10)), Number(p.invulnerability ?? 0.35));
        break;
      case 'health.heal':
        if (targetId) adapter.healObject(targetId, Math.max(0, Number(p.amount ?? 20)));
        break;
      case 'health.setMax':
        if (targetId) adapter.setMaxHealth(targetId, Math.max(1, Number(p.maxHealth ?? 100)), p.healToFull !== false);
        break;
      case 'health.revive':
        if (targetId) adapter.reviveObject(targetId, Number(p.healthPct ?? 100));
        break;
      case 'combat.setInvulnerable':
        if (targetId) store.invulnerableTimers.set(targetId, Math.max(0.1, Number(p.duration ?? 2)));
        break;
      case 'combat.applyStatus': {
        if (targetId && p.status) {
          let map = store.statusEffects.get(targetId);
          if (!map) {
            map = new Map();
            store.statusEffects.set(targetId, map);
          }
          map.set(String(p.status), Math.max(0.2, Number(p.duration ?? 4)));
        }
        break;
      }
      case 'combat.shoot': {
        const shooter = targetId ? adapter.getObject(targetId) : null;
        if (shooter) {
          const rad = (Number(p.angleDeg ?? 0) * Math.PI) / 180;
          const spd = Number(p.speed ?? 420);
          const projTpl = adapter.resolveTargetId(p.projectileTarget, ctx) ?? shooter.id;
          const projId = adapter.spawnObjectClone(projTpl, shooter.x + Math.cos(rad) * 28, shooter.y + Math.sin(rad) * 28, shooter.z);
          if (projId) {
            adapter.setVelocity(projId, Math.cos(rad) * spd, Math.sin(rad) * spd, 0);
            store.eventQueue.push({ event: 'object.created', ownerId: projId });
          }
        }
        break;
      }
      case 'combat.melee': {
        const attacker = targetId ? adapter.getObject(targetId) : null;
        if (attacker) {
          const reach = Number(p.reach ?? 70);
          const dmg = Number(p.damage ?? 25);
          for (const cand of adapter.listObjects()) {
            if (!cand.visible || cand.id === attacker.id) continue;
            if (Math.hypot(cand.x - attacker.x, cand.y - attacker.y, cand.z - attacker.z) <= reach) {
              adapter.damageObject(cand.id, dmg, 0.2);
              const d = Math.hypot(cand.x - attacker.x, cand.y - attacker.y) || 1;
              const knock = Number(p.knockback ?? 220);
              adapter.applyImpulse(cand.id, ((cand.x - attacker.x) / d) * knock, ((cand.y - attacker.y) / d) * knock, 0);
            }
          }
        }
        break;
      }
      case 'combat.damageArea': {
        const center = targetId ? adapter.getObject(targetId) : null;
        if (center) {
          const rad = Number(p.radius ?? 140);
          const dmg = Number(p.damage ?? 20);
          const tag = String(p.tag ?? '').trim();
          for (const cand of adapter.listObjects()) {
            if (!cand.visible || cand.id === center.id) continue;
            if (tag && !cand.tags.includes(tag)) continue;
            if (Math.hypot(cand.x - center.x, cand.y - center.y, cand.z - center.z) <= rad) {
              adapter.damageObject(cand.id, dmg, 0.2);
            }
          }
        }
        break;
      }
      case 'combat.knockback': {
        const victim = targetId ? adapter.getObject(targetId) : null;
        const fromId = adapter.resolveTargetId(p.fromTarget, ctx);
        const from = fromId ? adapter.getObject(fromId) : null;
        if (victim && from && targetId) {
          const dx = victim.x - from.x;
          const dy = victim.y - from.y;
          const len = Math.hypot(dx, dy) || 1;
          const f = Number(p.force ?? 320);
          adapter.applyImpulse(targetId, (dx / len) * f, (dy / len) * f, 0);
        }
        break;
      }
      case 'combat.dropLoot': {
        const itemId = String(p.itemId ?? 'moneda');
        const qty = Math.max(1, Math.floor(Number(p.amount ?? 1)));
        const cur = store.inventory.get(itemId) ?? { qty: 0, equipped: false };
        cur.qty += qty;
        store.inventory.set(itemId, cur);
        store.eventQueue.push({ event: 'inventory.gained', itemId });
        break;
      }

      // IA
      case 'ai.chase':
        if (targetId) adapter.setAiMode(targetId, 'chase', p);
        break;
      case 'ai.moveTo':
        if (targetId) adapter.setAiMode(targetId, 'moveTo', p);
        break;
      case 'ai.stop':
        if (targetId) adapter.setAiMode(targetId, 'stop', p);
        break;
      case 'ai.patrol':
        if (targetId) adapter.setAiMode(targetId, 'patrol', p);
        break;
      case 'ai.flee':
        if (targetId) adapter.setAiMode(targetId, 'flee', p);
        break;
      case 'ai.wander':
        if (targetId) adapter.setAiMode(targetId, 'wander', p);
        break;
      case 'ai.lookAt': {
        const lookId = adapter.resolveTargetId(p.lookTarget, ctx);
        if (targetId && lookId) adapter.rotateObjectToward(targetId, lookId);
        break;
      }
      case 'ai.attackInRange': {
        const att = targetId ? adapter.getObject(targetId) : null;
        const vicId = adapter.resolveTargetId(p.victimTarget, ctx);
        const vic = vicId ? adapter.getObject(vicId) : null;
        if (att && vic && Math.hypot(att.x - vic.x, att.y - vic.y, att.z - vic.z) <= Number(p.range ?? 120)) {
          adapter.damageObject(vic.id, Number(p.damage ?? 12), 0.4);
        }
        break;
      }
      case 'object.findNearest': {
        const origin = targetId ? adapter.getObject(targetId) : null;
        const tag = String(p.tag ?? 'Enemy').trim();
        const out = String(p.outputVar ?? 'objetivoCercano');
        if (origin) {
          let bestId = '';
          let bestDist = Infinity;
          for (const cand of adapter.listObjects()) {
            if (!cand.visible || cand.id === origin.id) continue;
            if (tag && !cand.tags.includes(tag)) continue;
            const d = Math.hypot(cand.x - origin.x, cand.y - origin.y, cand.z - origin.z);
            if (d < bestDist) {
              bestDist = d;
              bestId = cand.id;
            }
          }
          writeVariableRespectingLocal(adapter, out, bestId);
        }
        break;
      }
      case 'ai.setVision':
        if (targetId) adapter.setObjectProperty(targetId, 'aiVision', p);
        break;
      case 'ai.flock': {
        const goal = targetId ? adapter.getObject(targetId) : null;
        const tag = String(p.tag ?? 'Enemy').trim();
        const spd = Number(p.speed ?? 105);
        if (goal) {
          for (const cand of adapter.listObjects()) {
            if (!cand.visible || cand.id === goal.id) continue;
            if (tag && !cand.tags.includes(tag)) continue;
            const dx = goal.x - cand.x;
            const dy = goal.y - cand.y;
            const d = Math.hypot(dx, dy) || 1;
            adapter.setVelocity(cand.id, (dx / d) * spd, (dy / d) * spd, 0);
          }
        }
        break;
      }
      case 'ai.alertAllies': {
        const src = targetId ? adapter.getObject(targetId) : null;
        const rad = Number(p.radius ?? 260);
        const tag = String(p.tag ?? 'Enemy').trim();
        if (src) {
          for (const cand of adapter.listObjects()) {
            if (!cand.visible || cand.id === src.id) continue;
            if (tag && !cand.tags.includes(tag)) continue;
            if (Math.hypot(cand.x - src.x, cand.y - src.y, cand.z - src.z) <= rad) {
              adapter.addTag(cand.id, 'Alertado');
            }
          }
        }
        break;
      }

      // Animación, estado y cámara
      case 'animation.play':
        if (targetId) adapter.playAnimation(targetId, String(p.clip ?? 'walk'), false);
        break;
      case 'anim3d.setState':
        if (targetId) adapter.playAnimation(targetId, String(p.state ?? 'Idle'), true);
        break;
      case 'tween.play':
        if (targetId) adapter.playTween(targetId, String(p.trackName ?? ''));
        break;
      case 'state.set':
        if (targetId) {
          adapter.setObjectState(targetId, String(p.state ?? 'idle'));
          store.eventQueue.push({ event: 'state.changed', ownerId: targetId, eventName: String(p.state ?? 'idle') });
        }
        break;
      case 'camera.shake':
        adapter.cameraShake(Number(p.intensity ?? 8), Number(p.duration ?? 0.25));
        break;
      case 'camera.follow':
        adapter.cameraFollow(targetId);
        break;
      case 'camera.zoom':
        store.cameraZoom = Math.max(0.25, Math.min(4, Number(p.zoom ?? 1)));
        break;
      case 'camera.moveTo':
        adapter.cameraMoveTo(Number(p.x ?? 640), Number(p.y ?? 360), Number(p.z ?? 10));
        break;
      case 'camera.setBounds':
        store.cameraBounds = {
          minX: Number(p.minX ?? 0),
          maxX: Number(p.maxX ?? 2560),
          minY: Number(p.minY ?? 0),
          maxY: Number(p.maxY ?? 1440),
        };
        break;
      case 'camera.fade':
        store.cameraFade = {
          color: String(p.color ?? '#000000'),
          alpha: p.alpha === 0 ? 1 : 0,
          targetAlpha: Math.max(0, Math.min(1, Number(p.alpha ?? 1))),
          duration: Math.max(0.05, Number(p.duration ?? 0.5)),
        };
        break;
      case 'camera.flash':
        adapter.flashObjectOrScreen(null, String(p.color ?? '#ffffff'), Number(p.duration ?? 0.2));
        break;
      case 'camera.rotate':
        store.cameraRotateDeg = Number(p.angleDeg ?? 0);
        break;
      case 'camera.splitScreen':
        store.splitScreenEnabled = p.enabled !== false;
        store.splitScreenTargetId = adapter.resolveTargetId(p.player2Target, ctx);
        break;
      case 'camera.letterbox':
        store.letterboxEnabled = p.enabled !== false;
        break;
      case 'camera.switch':
        if (targetId) adapter.cameraSwitch(targetId, Number(p.duration ?? 0.6));
        break;
      case 'particles.burst':
      case 'particles.emit':
      case 'vfx.emit': {
        const o = targetId ? adapter.getObject(targetId) : null;
        adapter.emitParticles(
          o ? o.x : Number(p.x ?? 640),
          o ? o.y : Number(p.y ?? 360),
          o ? o.z : Number(p.z ?? 0),
          String(p.preset ?? 'sparks'),
          String(p.color ?? '#34d399'),
          Number(p.count ?? 18)
        );
        break;
      }

      // Escenas y partida
      case 'scene.load':
        adapter.sceneCommand('load', String(p.sceneId ?? ''));
        break;
      case 'scene.overlay':
        adapter.sceneCommand('overlay', String(p.sceneId ?? ''));
        break;
      case 'scene.pop':
        adapter.sceneCommand('pop');
        break;
      case 'scene.restart':
        adapter.sceneCommand('restart');
        break;
      case 'scene.nextLevel':
        adapter.sceneCommand('nextLevel');
        break;
      case 'scene.pause':
        adapter.sceneCommand('pause');
        break;
      case 'game.quit':
        adapter.sceneCommand('quit');
        break;
      case 'game.victory':
        store.gameOutcome = 'victory';
        store.gameOutcomeMessage = interpolateTextVariables(String(p.message ?? '¡Victoria!'), vars);
        store.eventQueue.push({ event: 'game.victory' });
        break;
      case 'game.defeat':
        store.gameOutcome = 'defeat';
        store.gameOutcomeMessage = interpolateTextVariables(String(p.message ?? 'Fin de la partida'), vars);
        store.eventQueue.push({ event: 'game.defeat' });
        break;
      case 'checkpoint.save':
        if (targetId) adapter.saveCheckpoint(targetId);
        break;
      case 'prefab.spawn': {
        const pid = String(p.prefabId ?? '');
        if (pid) {
          const anchorId = adapter.resolveTargetId(p.atObjectId, ctx);
          const anchor = anchorId ? adapter.getObject(anchorId) : null;
          const ids = adapter.spawnPrefab(
            pid,
            anchor ? anchor.x + Number(p.offsetX ?? 0) : evaluateNumericExpression((p.x ?? 640) as string | number, vars),
            anchor ? anchor.y + Number(p.offsetY ?? 0) : evaluateNumericExpression((p.y ?? 360) as string | number, vars),
            anchor ? anchor.z : evaluateNumericExpression((p.z ?? 0) as string | number, vars)
          );
          for (const cid of ids) store.eventQueue.push({ event: 'object.created', ownerId: cid });
        }
        break;
      }

      // UI / Historia / Diálogo
      case 'ui.openInterface':
        adapter.uiInterfaceCommand('open', String(p.target ?? ''));
        break;
      case 'ui.closeInterface':
        adapter.uiInterfaceCommand('close', String(p.target ?? ''));
        break;
      case 'ui.toggleInterface':
        adapter.uiInterfaceCommand('toggle', String(p.target ?? ''));
        break;
      case 'ui.setText': {
        const text = interpolateTextVariables(String(p.text ?? ''), vars);
        if (targetId) {
          store.uiDynamicText.set(targetId, text);
          adapter.setObjectProperty(targetId, 'text', text);
        }
        break;
      }
      case 'ui.setImage':
        if (targetId) adapter.setSpriteOrColor(targetId, String(p.assetId ?? ''), undefined);
        break;
      case 'ui.setColor':
        if (targetId) {
          store.uiDynamicColor.set(targetId, String(p.color ?? '#ffffff'));
          adapter.setSpriteOrColor(targetId, undefined, String(p.color ?? '#ffffff'));
        }
        break;
      case 'ui.setProgress':
        if (targetId) {
          const val = evaluateNumericExpression(p.value as string | number, vars);
          const max = Math.max(1, evaluateNumericExpression(p.max as string | number, vars));
          store.uiDynamicProgress.set(targetId, { value: val, max });
        }
        break;
      case 'ui.setVisible':
        if (targetId) {
          const vis = p.visible !== false;
          store.uiDynamicVisible.set(targetId, vis);
          adapter.setObjectVisible(targetId, vis);
        }
        break;
      case 'ui.notify':
        adapter.toast(interpolateTextVariables(String(p.text ?? ''), vars), Number(p.duration ?? 2.5));
        break;
      case 'ui.damageNumber': {
        const o = targetId ? adapter.getObject(targetId) : null;
        store.floatingNumbers.push({
          id: `fn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          x: o ? o.x : Number(p.x ?? 640),
          y: o ? o.y - 24 : Number(p.y ?? 320),
          z: o?.z,
          value: interpolateTextVariables(String(p.value ?? '-10'), vars),
          color: String(p.color ?? '#ef4444'),
          remaining: 0.95,
        });
        break;
      }
      case 'ui.typewriter':
        store.activeTypewriter = {
          targetId: targetId ?? undefined,
          fullText: interpolateTextVariables(String(p.text ?? ''), vars),
          charsPerSec: Math.max(5, Number(p.charsPerSec ?? 30)),
          elapsed: 0,
        };
        break;
      case 'ui.popup':
        store.activePopup = {
          title: interpolateTextVariables(String(p.title ?? 'Aviso'), vars),
          message: interpolateTextVariables(String(p.message ?? ''), vars),
        };
        break;
      case 'ui.textInput': {
        const vn = String(p.variable ?? 'nombreJugador');
        if (!vars.has(vn)) writeVariableRespectingLocal(adapter, vn, 'Jugador');
        break;
      }
      case 'ui.inventoryGrid':
        store.uiDynamicVisible.set('__inventoryGrid__', p.visible !== false);
        break;
      case 'ui.slider':
        if (p.variable) writeVariableRespectingLocal(adapter, String(p.variable), Number(vars.get(String(p.variable)) ?? p.min ?? 50));
        break;
      case 'ui.dragDrop':
        if (targetId) adapter.setObjectProperty(targetId, 'draggable', p.enabled !== false);
        break;
      case 'dialogue.start':
        adapter.startDialogue(String(p.dialogueId ?? ''));
        break;
      case 'dialogue.showChoices':
        store.activeDialogueChoice = {
          speaker: String(p.speaker ?? 'Personaje'),
          text: interpolateTextVariables(String(p.text ?? ''), vars),
          choices: String(p.choices ?? 'Continuar')
            .split('|')
            .map((s) => s.trim())
            .filter(Boolean),
        };
        break;
      case 'story.setFlag': {
        const flag = String(p.flag ?? '').trim();
        if (flag) {
          if (p.value === false) store.storyFlags.delete(flag);
          else store.storyFlags.add(flag);
        }
        break;
      }
      case 'quest.start': {
        const qid = String(p.questId ?? '').trim();
        if (qid) {
          store.quests.set(qid, {
            id: qid,
            title: String(p.title ?? qid),
            state: 'active',
            progress: 0,
            goal: Math.max(1, Number(p.goal ?? 1)),
          });
          store.eventQueue.push({ event: 'quest.started', questId: qid });
        }
        break;
      }
      case 'quest.update': {
        const qid = String(p.questId ?? '').trim();
        const q = store.quests.get(qid);
        if (q && q.state === 'active') {
          q.progress = Math.max(0, q.progress + Number(p.delta ?? p.progress ?? p.amount ?? 1));
          if (q.progress >= q.goal) {
            q.state = 'completed';
            store.eventQueue.push({ event: 'quest.completed', questId: qid });
          }
        }
        break;
      }
      case 'quest.complete': {
        const qid = String(p.questId ?? '').trim();
        if (qid) {
          const prev = store.quests.get(qid) ?? { id: qid, title: qid, state: 'active' as const, progress: 1, goal: 1 };
          prev.state = 'completed';
          prev.progress = prev.goal;
          store.quests.set(qid, prev);
          store.eventQueue.push({ event: 'quest.completed', questId: qid });
        }
        break;
      }
      case 'quest.fail': {
        const qid = String(p.questId ?? '').trim();
        if (qid) {
          const prev = store.quests.get(qid) ?? { id: qid, title: qid, state: 'active' as const, progress: 0, goal: 1 };
          prev.state = 'failed';
          store.quests.set(qid, prev);
          store.eventQueue.push({ event: 'quest.failed', questId: qid });
        }
        break;
      }
      case 'sequence.play':
        adapter.playSequence(String(p.sequenceId ?? ''));
        break;
      case 'ui.subtitle':
        store.activeSubtitle = {
          text: interpolateTextVariables(String(p.text ?? ''), vars),
          remaining: Math.max(0.4, Number(p.duration ?? 3)),
        };
        break;
      case 'i18n.setLocale':
        store.locale = (p.locale as I18nLocale) ?? 'es';
        break;

      // Inventario y economía
      case 'inventory.addItem': {
        const itemId = String(p.itemId ?? '').trim();
        if (itemId) {
          const cur = store.inventory.get(itemId) ?? { qty: 0, equipped: false };
          cur.qty += Math.max(1, Math.floor(Number(p.amount ?? 1)));
          store.inventory.set(itemId, cur);
          store.eventQueue.push({ event: 'inventory.gained', itemId });
        }
        break;
      }
      case 'inventory.removeItem': {
        const itemId = String(p.itemId ?? '').trim();
        const cur = store.inventory.get(itemId);
        if (cur) {
          cur.qty -= Math.max(1, Math.floor(Number(p.amount ?? 1)));
          if (cur.qty <= 0) store.inventory.delete(itemId);
        }
        break;
      }
      case 'inventory.equipItem': {
        const itemId = String(p.itemId ?? '').trim();
        if (itemId) {
          const cur = store.inventory.get(itemId) ?? { qty: 1, equipped: false };
          cur.equipped = true;
          store.inventory.set(itemId, cur);
          store.eventQueue.push({ event: 'inventory.equipped', itemId });
        }
        break;
      }
      case 'inventory.useItem': {
        const itemId = String(p.itemId ?? '').trim();
        const cur = store.inventory.get(itemId);
        if (cur && cur.qty > 0) {
          cur.qty -= 1;
          if (cur.qty <= 0) store.inventory.delete(itemId);
          store.eventQueue.push({ event: 'inventory.used', itemId });
        }
        break;
      }
      case 'economy.buy': {
        const cVar = String(p.currencyVar ?? 'oro');
        const money = Number(readVariableRespectingLocal(adapter, cVar) ?? 0) || 0;
        const price = Math.max(0, Number(p.price ?? 50));
        const itemId = String(p.itemId ?? '').trim();
        if (money >= price && itemId) {
          writeVariableRespectingLocal(adapter, cVar, money - price);
          const cur = store.inventory.get(itemId) ?? { qty: 0, equipped: false };
          cur.qty += 1;
          store.inventory.set(itemId, cur);
          store.eventQueue.push({ event: 'inventory.gained', itemId });
        }
        break;
      }
      case 'economy.sell': {
        const cVar = String(p.currencyVar ?? 'oro');
        const money = Number(readVariableRespectingLocal(adapter, cVar) ?? 0) || 0;
        const price = Math.max(0, Number(p.price ?? 25));
        const itemId = String(p.itemId ?? '').trim();
        const cur = store.inventory.get(itemId);
        if (cur && cur.qty > 0) {
          cur.qty -= 1;
          if (cur.qty <= 0) store.inventory.delete(itemId);
          writeVariableRespectingLocal(adapter, cVar, money + price);
        }
        break;
      }
      case 'economy.craft': {
        const pairs = String(p.ingredients ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((pair) => {
            const [id, q] = pair.split(':');
            return { id: (id ?? '').trim(), qty: Math.max(1, Number(q ?? 1)) };
          })
          .filter((r) => r.id.length > 0);
        const canCraft = pairs.every((req) => (store.inventory.get(req.id)?.qty ?? 0) >= req.qty);
        const outId = String(p.resultItemId ?? '').trim();
        if (canCraft && outId) {
          for (const req of pairs) {
            const cur = store.inventory.get(req.id)!;
            cur.qty -= req.qty;
            if (cur.qty <= 0) store.inventory.delete(req.id);
          }
          const outEntry = store.inventory.get(outId) ?? { qty: 0, equipped: false };
          outEntry.qty += Math.max(1, Math.floor(Number(p.resultAmount ?? 1)));
          store.inventory.set(outId, outEntry);
          store.eventQueue.push({ event: 'inventory.gained', itemId: outId });
        }
        break;
      }

      // Mundo, clima y tiles
      case 'tile.set':
        adapter.setTile(targetId, Math.floor(Number(p.col ?? 0)), Math.floor(Number(p.row ?? 0)), Math.floor(Number(p.tileId ?? 1)));
        break;
      case 'tile.destroy':
        adapter.setTile(targetId, Math.floor(Number(p.col ?? 0)), Math.floor(Number(p.row ?? 0)), -1);
        break;
      case 'world.generateProcedural': {
        const cols = Math.max(4, Math.min(64, Math.floor(Number(p.cols ?? 16))));
        const rows = Math.max(4, Math.min(64, Math.floor(Number(p.rows ?? 10))));
        const seedStr = String(p.seed ?? '1234');
        const cells: string[] = [];
        for (let r = 0; r < rows; r++) {
          let line = '';
          for (let c = 0; c < cols; c++) {
            const isBorder = r === 0 || c === 0 || r === rows - 1 || c === cols - 1;
            const wall = isBorder || seededRandom(seedStr, r * cols + c) < 0.22;
            line += wall ? '#' : '.';
          }
          cells.push(line);
        }
        writeVariableRespectingLocal(adapter, String(p.outputVar ?? 'mapaProcedural'), cells);
        break;
      }
      case 'world.spawnWave': {
        const cnt = Math.max(1, Math.min(50, Math.floor(Number(p.count ?? 5))));
        const rad = Number(p.radius ?? 280);
        store.lastWaveNumber = Number(p.waveNumber ?? store.lastWaveNumber + 1);
        if (targetId) {
          for (let w = 0; w < cnt; w++) {
            const ang = (w / cnt) * Math.PI * 2;
            const cid = adapter.spawnObjectClone(targetId, 640 + Math.cos(ang) * rad, 360 + Math.sin(ang) * rad, Math.sin(ang) * (rad * 0.05));
            if (cid) store.eventQueue.push({ event: 'object.created', ownerId: cid });
          }
        }
        break;
      }
      case 'world.setZoneLoaded': {
        const tag = String(p.zoneId ?? '').trim();
        const loaded = p.loaded !== false;
        if (tag) {
          for (const o of adapter.listObjects()) {
            if (o.tags.includes(tag)) adapter.setObjectVisible(o.id, loaded);
          }
          if (loaded) store.eventQueue.push({ event: 'world.chunkLoaded', eventName: tag });
        }
        break;
      }
      case 'world.setAmbientLight':
        adapter.setAmbientLight(String(p.color ?? '#94a3b8'), Number(p.intensity ?? 0.5));
        break;
      case 'world.setWeather':
        store.weather = (p.weather as WeatherKind) ?? 'clear';
        break;
      case 'world.setDayNight':
        store.worldTimeOfDay = Math.max(0, Math.min(24, Number(p.timeOfDay ?? 13)));
        if (p.speed !== undefined) store.dayNightSpeed = Number(p.speed ?? 0);
        break;
      case 'world.setSky':
        adapter.setSkyColor(String(p.skyColor ?? '#38bdf8'), String(p.fogColor ?? '#93c5fd'));
        break;

      // Guardado y ranuras
      case 'storage.save': {
        const vn = String(p.variable ?? 'puntos');
        const val = readVariableRespectingLocal(adapter, vn);
        if (val !== undefined) {
          adapter.savePersistentVar(vn, val);
          adapter.writeStorageKey(`nx_var_${vn}`, JSON.stringify(val));
        }
        break;
      }
      case 'storage.load': {
        const vn = String(p.variable ?? 'puntos');
        const loaded = adapter.loadPersistentVar(vn);
        if (loaded !== undefined) writeVariableRespectingLocal(adapter, vn, loaded);
        break;
      }
      case 'storage.saveSlot':
      case 'storage.autoSave': {
        const slotId = action.type === 'storage.autoSave' ? 'autosave' : String(p.slotId ?? 'slot_1');
        const varsRecord: Record<string, ProjectVariableValue> = {};
        for (const [k, v] of adapter.variables.entries()) {
          if (!k.startsWith('$')) varsRecord[k] = structuredClone(v);
        }
        const payload = {
          savedAt: Date.now(),
          sceneId: adapter.sceneId,
          score: Number(adapter.variables.get('puntos') ?? 0) || 0,
          variables: varsRecord,
          inventory: Array.from(store.inventory.entries()).map(([itemId, info]) => ({
            itemId,
            qty: info.qty,
            equipped: info.equipped,
          })),
          quests: Array.from(store.quests.values()).map((q) => ({ ...q })),
          storyFlags: Array.from(store.storyFlags),
        };
        store.saveSlots[slotId] = payload;
        adapter.writeStorageKey(`nx_slot_${slotId}`, JSON.stringify(payload));
        store.eventQueue.push({ event: 'storage.saved', eventName: slotId });
        break;
      }
      case 'storage.loadSlot': {
        const slotId = String(p.slotId ?? 'slot_1');
        let slotData: RulesRuntimeStore['saveSlots'][string] | undefined = store.saveSlots[slotId];
        if (!slotData) {
          const raw = adapter.readStorageKey(`nx_slot_${slotId}`);
          if (raw) {
            try {
              slotData = JSON.parse(raw) as RulesRuntimeStore['saveSlots'][string];
            } catch {
              slotData = undefined;
            }
          }
        }
        if (slotData) {
          for (const [k, v] of Object.entries(slotData.variables ?? {})) {
            adapter.variables.set(k, v);
          }
          store.inventory.clear();
          for (const it of slotData.inventory ?? []) {
            store.inventory.set(it.itemId, { qty: it.qty, equipped: it.equipped });
          }
          store.quests.clear();
          for (const q of slotData.quests ?? []) {
            store.quests.set(q.id, { ...q });
          }
          store.storyFlags = new Set(slotData.storyFlags ?? []);
          store.eventQueue.push({ event: 'storage.loaded', eventName: slotId });
        }
        break;
      }
      case 'storage.deleteSlot': {
        const slotId = String(p.slotId ?? 'slot_1');
        delete store.saveSlots[slotId];
        adapter.writeStorageKey(`nx_slot_${slotId}`, '');
        break;
      }
      case 'leaderboard.submit': {
        const vn = String(p.variable ?? 'puntos');
        const sc = Number(adapter.variables.get(vn) ?? 0) || 0;
        adapter.submitLeaderboard(String(p.playerName ?? 'Jugador'), sc);
        break;
      }

      // Móvil, Portales, Red y Varios
      case 'vehicle.enterExit': {
        const actorId = adapter.resolveTargetId(p.actorId, ctx);
        const vehicleId = adapter.resolveTargetId(p.vehicleId, ctx);
        adapter.toggleVehicle(actorId ?? undefined, vehicleId ?? undefined);
        break;
      }
      case 'device.vibrate':
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try {
            navigator.vibrate(Math.max(10, Math.min(2000, Number(p.durationMs ?? 120))));
          } catch {
            // Ignorar entorno sin vibración
          }
        }
        break;
      case 'input.setTouchVisible':
        store.touchControlsVisible = p.visible !== false;
        break;
      case 'window.fullscreen':
        store.fullscreenRequested = p.enabled !== false;
        break;
      case 'platform.openUrl':
      case 'platform.share':
      case 'platform.capture':
        adapter.toast(String(p.text ?? p.url ?? 'Acción de plataforma ejecutada'), 2);
        break;
      case 'portal.unlockAchievement': {
        const id = String(p.achievementId ?? 'logro_1');
        const title = String(p.title ?? id);
        if (!store.achievements.some((a) => a.id === id)) {
          store.achievements.push({ id, title, unlockedAt: Date.now() });
          adapter.toast(`Logro: ${title}`, 2.5);
          store.eventQueue.push({ event: 'portal.achievement', eventName: id });
        }
        break;
      }
      case 'portal.showAd': {
        const adType = String(p.adType ?? 'interstitial');
        store.eventQueue.push({ event: adType === 'rewarded' ? 'portal.rewarded' : 'portal.adClosed' });
        break;
      }
      case 'portal.happyMoment':
      case 'portal.sadMoment':
        break;
      case 'portal.purchase':
        store.eventQueue.push({ event: 'portal.purchase', itemId: String(p.itemId ?? '') });
        break;
      case 'net.joinRoom':
        store.netState.connected = true;
        store.netState.roomId = String(p.roomId ?? 'sala_principal');
        store.netState.maxPlayers = Math.max(2, Number(p.maxPlayers ?? 4));
        break;
      case 'net.sendMessage':
        store.eventQueue.push({
          event: 'net.message',
          eventName: String(p.eventName ?? 'msg'),
          value: p.payload,
        });
        break;
      case 'net.syncVar':
        // En entorno local ya está reflejado; en multiplayer client se sincroniza
        break;
      case 'net.kick':
        store.netState.playerCount = Math.max(1, store.netState.playerCount - 1);
        store.eventQueue.push({ event: 'net.playerLeft' });
        break;
      case 'net.chat':
        store.netState.chat.push(interpolateTextVariables(String(p.message ?? ''), vars));
        if (store.netState.chat.length > 30) store.netState.chat.shift();
        break;
      case 'event.emit':
        if (p.eventName) store.eventQueue.push({ event: 'custom.event', eventName: String(p.eventName) });
        break;
      case 'script.call': {
        const mName = String(p.methodName ?? p.fnName ?? '').trim();
        if (mName && (p.scriptId || p.target || ctx?.ownerId)) {
          adapter.callScript(
            String(p.scriptId ?? ''),
            mName,
            ctx?.ownerId,
            p.arg !== undefined && p.arg !== '' ? p.arg : undefined,
            p.target ? String(p.target) : undefined
          );
        }
        break;
      }
      case 'debug.log':
        adapter.log(interpolateTextVariables(String(p.message ?? ''), vars));
        break;
      case 'debug.watchVar':
        if (p.variable) store.watchedVars.add(String(p.variable));
        break;
      default:
        break;
    }
  }
}
