import type {
  ActionDefinition,
  AnimationStateMachineConfig,
  ConditionGroup,
  EngineComponentData,
  GameMechanic,
  GameObjectData,
  GameObjectType,
  Light2DProperties,
  Light3DProperties,
  MechanicTriggerEvent,
  Mesh3DShape,
  NavMeshAgentConfig,
  ProjectVariable,
  ProjectVariableValue,
  SceneContextType,
  SmartCameraConfig,
  Vehicle4WConfig,
  WaterConfig,
  WiringLink,
} from '../../engine/core/types';
import type { VehicleWizardSpec } from '../../engine/three3d/vehiclePrefabs';
import type { NexusScriptAsset, ProjectMode } from '../../project/models/project';

export const FORGE_SCHEMA_VERSION = '1.0.0' as const;

export type ForgeDimension = '2d' | '3d' | 'hybrid';
export type PortDirection = 'in' | 'out';
export type PortFlow = 'event' | 'control' | 'data' | 'capability' | 'visual';
export type PortCardinality = 'one' | 'many' | 'optional';

export type ForgeConfigPrimitive = string | number | boolean | null | number[] | string[];
export type ForgeNodeConfig = Record<string, ForgeConfigPrimitive>;

export type ForgeParamSchema =
  | {
      key: string;
      label: string;
      type: 'number';
      defaultValue: number;
      min?: number;
      max?: number;
      step?: number;
      unit?: string;
      description?: string;
    }
  | {
      key: string;
      label: string;
      type: 'boolean';
      defaultValue: boolean;
      description?: string;
    }
  | {
      key: string;
      label: string;
      type: 'string';
      defaultValue: string;
      maxLength?: number;
      description?: string;
    }
  | {
      key: string;
      label: string;
      type: 'enum';
      defaultValue: string;
      options: Array<{ value: string; label: string }>;
      description?: string;
    }
  | {
      key: string;
      label: string;
      type: 'asset';
      defaultValue: string;
      accepts: Array<'sprite' | 'model3d' | 'audio' | 'prefab' | 'anim'>;
      description?: string;
    }
  | {
      key: string;
      label: string;
      type: 'vector';
      defaultValue: number[]; // [x, y] or [x, y, z]
      dimensions: 2 | 3;
      description?: string;
    }
  | {
      key: string;
      label: string;
      type: 'color';
      defaultValue: string;
      description?: string;
    }
  | {
      key: string;
      label: string;
      type: 'keyCode';
      defaultValue: string;
      description?: string;
    };

export interface ForgePortDef {
  id: string;
  label: string;
  direction: PortDirection;
  flow: PortFlow;
  valueType: string;
  cardinality: PortCardinality;
  dimension: ForgeDimension | 'any';
  semanticTags?: string[];
  required?: boolean;
  acceptsAdapters?: boolean;
  description?: string;
}

export type ForgeCategoryId =
  | 'entidades'
  | 'movimiento'
  | 'estado'
  | 'interaccion'
  | 'combate'
  | 'economia'
  | 'tiempo'
  | 'presentacion'
  | 'sistemico'
  | 'compuestos'
  | 'personalizadas';

export type ForgeNodeKind =
  | 'entity'
  | 'capability'
  | 'rule'
  | 'goal'
  | 'resource'
  | 'subroutine'
  | 'compound'
  | 'custom-code';

export type ForgeRuntimeTierStatus = 'supported' | 'partial' | 'unsupported';

export interface ForgeRuntimeSupportMatrix {
  dim2d: ForgeRuntimeTierStatus;
  dim3d: ForgeRuntimeTierStatus;
  headlessSim2d: ForgeRuntimeTierStatus;
  headlessSim3d: ForgeRuntimeTierStatus;
  editor: ForgeRuntimeTierStatus;
  html5Export: ForgeRuntimeTierStatus;
  saveLoad: ForgeRuntimeTierStatus;
  notes: string;
}

export interface ForgeVisualContract {
  accepts: Array<'sprite' | 'model3d' | 'primitive2d' | 'primitive3d' | 'prefab' | 'animation' | 'none'>;
  defaultPlaceholderMode: 'primitive' | 'none';
  requiredAnimAliases?: string[];
  optionalAnimAliases?: string[];
}

export interface ForgeCapabilityDef {
  id: string;
  version: string;
  name: string;
  category: ForgeCategoryId;
  kind: ForgeNodeKind;
  description: string;
  servesFor: string;
  needsSummary: string;
  combinesWith: string[];
  keywords: string[];
  effects: Array<'movement' | 'progress' | 'damage' | 'interaction' | 'presentation' | 'economy' | 'time' | 'goal'>;
  dimensions: Array<'2d' | '3d'>;
  support: ForgeRuntimeSupportMatrix;
  ports: ForgePortDef[];
  params: ForgeParamSchema[];
  requiresCapabilities?: string[];
  optionalCapabilities?: string[];
  incompatibleWith?: string[];
  nativeObjectType?: GameObjectType;
  nativeMeshShape?: Mesh3DShape;
  nativeBehaviors?: Array<{ type: string; configMap?: Record<string, string>; defaults?: Record<string, unknown> }>;
  nativeTriggers?: MechanicTriggerEvent[];
  nativeActions?: Array<{ type: ActionDefinition['type']; summary: string }>;
  visualContract?: ForgeVisualContract;
  provenance: 'built-in' | 'extension' | 'user' | 'imported';
  testScenarioId?: string;
}

export interface ForgeAdapterDef {
  id: string;
  name: string;
  fromFlow: PortFlow;
  fromValueType: string;
  toFlow: PortFlow;
  toValueType: string;
  dimensions: Array<ForgeDimension | 'any'>;
  explanation: string;
  mechanicsHint?: {
    triggerEvent: MechanicTriggerEvent;
    actionType: ActionDefinition['type'];
  };
  wiringHint?: {
    signal: string;
    action: string;
  };
}

export interface ForgeNodeRuleSpec {
  id: string;
  name: string;
  trigger: GameMechanic['trigger'];
  conditionCombinator: GameMechanic['conditionCombinator'];
  conditions: GameMechanic['conditions'];
  conditionGroup?: ConditionGroup;
  actions: ActionDefinition[];
  elseActions?: ActionDefinition[];
  executionMode?: GameMechanic['executionMode'];
  cooldownSec?: number;
  priority?: number;
}

export interface ForgeNodeVisualBinding {
  mode: 'sprite' | 'model3d' | 'primitive2d' | 'primitive3d' | 'prefab' | 'none';
  assetId?: string | null;
  prefabId?: string | null;
  color?: string;
  isPlaceholder: boolean;
  animationAliases: Record<string, string>; // canonical alias -> actual clip/state name
}

export interface ForgeNode {
  id: string;
  definitionId: string;
  definitionVersion: string;
  kind: ForgeNodeKind;
  label: string;
  config: ForgeNodeConfig;
  position: { x: number; y: number };
  locked: boolean;
  enabled: boolean;
  origin: 'user' | 'forge-generated' | 'imported';
  originReason?: string;
  sourceCardId?: string;
  nativeIds?: string[];
  visual?: ForgeNodeVisualBinding;
  ruleSpec?: ForgeNodeRuleSpec;
  animStateMachine?: AnimationStateMachineConfig;
  customVehicleSpec?: Partial<VehicleWizardSpec>;
  customVehicleConfig?: Vehicle4WConfig;
  groupId?: string | null;
  targetEntityNodeId?: string | null;
}

export interface ForgeConnection {
  id: string;
  from: { nodeId: string; portId: string };
  to: { nodeId: string; portId: string };
  adapterId?: string;
  origin: 'user' | 'auto';
  explanation?: string;
  label?: string;
  color?: string;
  groupId?: string | null;
  collapsed?: boolean;
  locked?: boolean;
}

export interface ForgeGroupDef {
  id: string;
  label: string;
  description?: string;
  nodeIds: string[];
  collapsed: boolean;
  position?: { x: number; y: number };
  compositeDefId?: string;
  color?: string;
  exposedPorts?: Array<{ portId: string; nodeId: string; innerPortId: string; label: string }>;
  exposedParams?: Array<{ key: string; nodeId: string; paramKey: string; label: string }>;
}

export interface ForgeGoalDef {
  id: string;
  label: string;
  expression: string;
  kind: 'win' | 'lose' | 'progress';
  variableName?: string;
  operator?: '>=' | '<=' | '==' | '>' | '<';
  targetValue?: number | boolean | string;
  requiredResourceKey?: string;
  requiredAmount?: number;
  locked?: boolean;
}

export interface ForgeIntent {
  pace: number; // 0..100
  exploration: number; // 0..100
  challenge: number; // 0..100
  tacticalDepth: number; // 0..100
  socialDepth: number; // 0..100
  economyWeight: number; // 0..100
  controlComplexity: number; // 0..100
  sessionLengthSec: number;
  interactionMode: 'solo' | 'local' | 'network';
  platforms: Array<'desktop' | 'mobile' | 'web'>;
  constraints: string[];
}

export interface ForgeGenerationMeta {
  algorithm: string;
  seed: number;
  constraints: string[];
  parentVariantId?: string;
  mutatedNodeIds?: string[];
  summary?: string;
}

export interface ForgeExternalHashRecord {
  nativeId: string;
  kind: 'object' | 'mechanic' | 'variable' | 'script' | 'wiring';
  hashAtCompile: string;
  sourceForgeId: string;
}

export interface ForgeProvenance {
  generatedToNative: Record<string, string[]>;
  nativeToForge: Record<string, string>;
  compiledAt?: number;
  targetSceneId?: string;
  nativeHashes: Record<string, ForgeExternalHashRecord>;
}

export interface ForgeCustomCardDef {
  id: string;
  version: string;
  name: string;
  category: ForgeCategoryId;
  kind: 'capability' | 'custom-code';
  description: string;
  servesFor: string;
  needsSummary: string;
  dimensions: Array<'2d' | '3d'>;
  ports: ForgePortDef[];
  params: ForgeParamSchema[];
  code: string;
  securityMode: 'safe_sandbox' | 'trusted_js';
  targetScope: 'object' | 'entity' | 'scene';
  createdAt: number;
  updatedAt: number;
  provenance: 'user' | 'imported';
  keywords?: string[];
  supportsHtml5?: boolean;
}

export interface ForgeCompositeDef {
  id: string;
  version: string;
  name: string;
  category: ForgeCategoryId;
  description: string;
  servesFor: string;
  needsSummary: string;
  dimensions: Array<'2d' | '3d'>;
  nodes: Array<{
    localId: string;
    definitionId: string;
    kind: ForgeNodeKind;
    label: string;
    config: ForgeNodeConfig;
    offset: { x: number; y: number };
    ruleSpec?: ForgeNodeRuleSpec;
  }>;
  connections: Array<{
    fromLocalId: string;
    fromPortId: string;
    toLocalId: string;
    toPortId: string;
    adapterId?: string;
    explanation?: string;
  }>;
  goals?: Array<Omit<ForgeGoalDef, 'id'>>;
  exposedPorts?: Array<{ id: string; label: string; localId: string; portId: string; direction: PortDirection; flow: PortFlow; valueType: string }>;
  provenance: 'built-in' | 'user' | 'imported';
  versionHistory?: Array<{ version: string; note: string; at: number }>;
}

export interface ForgeVariantRecord {
  id: string;
  label: string;
  seed: number;
  parentId?: string;
  createdAt: number;
  mutationSummary: string;
  documentHash: string;
  snapshot: {
    dimension: ForgeDimension;
    seed: number;
    intent: ForgeIntent;
    nodes: ForgeNode[];
    connections: ForgeConnection[];
    groups: ForgeGroupDef[];
    goals: ForgeGoalDef[];
    generation?: ForgeGenerationMeta;
  };
  metricsSummary?: {
    reachableGoals: number;
    totalGoals: number;
    errorCount: number;
    warningCount: number;
    botWinRate: number;
  };
}

export interface ForgeHistoryEntry {
  id: string;
  timestamp: number;
  summary: string;
  kind: 'edit' | 'autowire' | 'variation' | 'compile' | 'import' | 'sync';
}

export interface ForgeDocument {
  schemaVersion: string;
  projectId: string;
  dimension: ForgeDimension;
  seed: number;
  intent: ForgeIntent;
  nodes: ForgeNode[];
  connections: ForgeConnection[];
  groups: ForgeGroupDef[];
  goals: ForgeGoalDef[];
  generation?: ForgeGenerationMeta;
  provenance: ForgeProvenance;
  customCards: ForgeCustomCardDef[];
  userComposites: ForgeCompositeDef[];
  variants: ForgeVariantRecord[];
  favoriteCardIds: string[];
  recentCardIds: string[];
  historyLog: ForgeHistoryEntry[];
  activeVariantId?: string;
}

export interface ForgeUnknownSchemaDocument {
  schemaVersion: string;
  preservedRaw: Record<string, unknown>;
}

export type ForgePersistedState = ForgeDocument | ForgeUnknownSchemaDocument;

export interface ForgePackageFile {
  format: 'nexus-forge-package';
  schemaVersion: string;
  exportedAt: string;
  customCards: ForgeCustomCardDef[];
  composites: ForgeCompositeDef[];
  document?: ForgeDocument;
}

// ==================== VALIDACIÓN Y DIAGNÓSTICOS ====================

export type ForgeDiagnosticSeverity = 'error' | 'warning' | 'note';

export type ForgeValidationTier =
  | 'structural'
  | 'connected'
  | 'compatible'
  | 'simulable'
  | 'reachable'
  | 'tested'
  | 'exportable';

export interface ForgeQuickFixDiff {
  label: string;
  description: string;
  addNodes?: ForgeNode[];
  addConnections?: ForgeConnection[];
  updateNodeConfigs?: Array<{ nodeId: string; patch: ForgeNodeConfig }>;
  addGoals?: ForgeGoalDef[];
  removeConnectionIds?: string[];
}

export interface ForgeDiagnostic {
  code: string;
  severity: ForgeDiagnosticSeverity;
  tier: ForgeValidationTier;
  location: string;
  nodeId?: string;
  connectionId?: string;
  nativeObjectId?: string;
  explanation: string;
  scope: string;
  associatedTest?: string;
  quickFix?: ForgeQuickFixDiff;
}

export interface ForgeValidationReport {
  tiers: Record<ForgeValidationTier, 'pass' | 'warn' | 'fail' | 'not_run'>;
  highestReliableClaim: string;
  errorCount: number;
  warningCount: number;
  noteCount: number;
  diagnostics: ForgeDiagnostic[];
  supportSummary: {
    dim2d: ForgeRuntimeTierStatus;
    dim3d: ForgeRuntimeTierStatus;
    html5: ForgeRuntimeTierStatus;
    headless: ForgeRuntimeTierStatus;
  };
}

// ==================== FORGE IR & PLAN TRANSACCIONAL ====================

export interface ForgeIREntity {
  nodeId: string;
  name: string;
  objectType: GameObjectType;
  meshShape3d?: Mesh3DShape;
  role: string;
  dimension: '2d' | '3d';
  tags: string[];
  components: EngineComponentData[];
  scriptBindings: Array<{ scriptId: string; params: Record<string, unknown> }>;
  visual?: ForgeNodeVisualBinding;
  position2d: { x: number; y: number };
  position3d: { x: number; y: number; z: number };
  scale3d?: { x: number; y: number; z: number };
  rigidbody2d?: GameObjectData['rigidbody'];
  physics3d?: GameObjectData['physics3d'];
  camera3d?: Partial<SmartCameraConfig>;
  aiAgent?: NavMeshAgentConfig;
  animStateMachine?: AnimationStateMachineConfig;
  waterConfig?: Partial<WaterConfig>;
  light3d?: Partial<Light3DProperties>;
  light2d?: Partial<Light2DProperties>;
  vehicleBuildSpec?: VehicleWizardSpec;
  vehicleCustomConfig?: Vehicle4WConfig;
  uiWidgetSpec?: { html?: string; css?: string; js?: string };
  isPlayer: boolean;
  isEnemy: boolean;
  isCollectible: boolean;
  isVehicle?: boolean;
}

export interface ForgeIR {
  schemaVersion: string;
  dimension: ForgeDimension;
  targetSceneId: string;
  entities: ForgeIREntity[];
  variables: ProjectVariable[];
  mechanics: GameMechanic[];
  wiringLinks: WiringLink[];
  scripts: NexusScriptAsset[];
  sceneScriptIds: string[];
  goals: ForgeGoalDef[];
  lightingPatch?: {
    dayNightEnabled?: boolean;
    dayCycleSpeed?: number;
    timeOfDay?: number;
  };
  cameraTargetEntityNodeId?: string;
  activeCamera3dNodeId?: string;
  camera2dConfigPatch?: {
    mode?: 'follow' | 'fixed' | 'deadzone' | 'room_snap' | 'isometric';
    lerp?: number;
    zoom?: number;
  };
  supportMatrix: ForgeValidationReport['supportSummary'];
  warnings: string[];
}

export interface ForgePlanDiffItem {
  kind: 'create' | 'modify' | 'delete' | 'conflict';
  targetType: 'object' | 'mechanic' | 'variable' | 'script' | 'wiring' | 'scene';
  targetId: string;
  label: string;
  detail: string;
}

export interface ForgeExternalDivergence {
  nativeId: string;
  kind: 'object' | 'mechanic' | 'variable' | 'script' | 'wiring';
  name: string;
  sourceForgeNodeId: string;
  expectedHash: string;
  currentHash: string;
}

export interface ForgeApplicationPlan {
  valid: boolean;
  errors: string[];
  warnings: string[];
  ir: ForgeIR;
  diff: ForgePlanDiffItem[];
  divergences: ForgeExternalDivergence[];
  nextSceneSnapshot: {
    sceneId: string;
    objects: GameObjectData[];
    mechanics: GameMechanic[];
    wiringLinks: WiringLink[];
    scriptIds: string[];
  };
  nextVariables: ProjectVariable[];
  nextScripts: NexusScriptAsset[];
  nextProvenance: ForgeProvenance;
}

// ==================== SIMULACIÓN, TRAZAS Y BOTS ====================

export interface ExecutionTraceEntry {
  id: string;
  tick: number;
  timeSec: number;
  seed: number;
  eventReceived: string;
  ruleId?: string;
  ruleName?: string;
  forgeNodeId?: string;
  objectId?: string;
  objectName?: string;
  conditionsEvaluated: Array<{ label: string; passed: boolean }>;
  actionSummary: string;
  beforeValues?: Record<string, ProjectVariableValue | number | string | boolean>;
  afterValues?: Record<string, ProjectVariableValue | number | string | boolean>;
  fsmState?: string;
  collisionPair?: string;
}

export type ClassicalBotProfile =
  | 'random_valid'
  | 'greedy'
  | 'explorer'
  | 'prudent'
  | 'goal_first'
  | 'adversarial';

export interface BotRunResult {
  profile: ClassicalBotProfile;
  seed: number;
  ticksSimulated: number;
  durationSec: number;
  startedClean: boolean;
  finishedWithoutError: boolean;
  outcome: 'victory' | 'defeat' | 'timeout' | 'deadlock' | 'cycle' | 'unsupported';
  goalReachedCount: number;
  routesFound: number;
  loopDetected: boolean;
  deadlockDetected: boolean;
  damageEvents: number;
  deathCount: number;
  resourcesCollected: number;
  resourcesTotal: number;
  interactionsWithoutFeedback: number;
  economySources: number;
  economySinks: number;
  distinctSystemsTriggered: number;
  runtimeModeUsed: '2d_headless_real' | '3d_headless_real' | 'abstract_fsm';
  honestyNote: string;
  traces: ExecutionTraceEntry[];
}

export interface ForgeSimulationSessionResult {
  mode: ProjectMode;
  runtimeLabel: string;
  honestyBanner: string;
  startedClean: boolean;
  error?: string;
  ticksRun: number;
  finalVariables: Record<string, ProjectVariableValue>;
  traces: ExecutionTraceEntry[];
  botReports: BotRunResult[];
}
