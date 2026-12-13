/**
 * Tipos fundamentales del núcleo de NEXUS GAME ENGINE.
 * Separados de la capa de renderizado (PixiJS) y de la capa de UI (React)
 * para permitir múltiples géneros 2D, física, colisiones, UI, escenas y compilación HTML5.
 */

export type GameObjectType =
  | 'sprite'
  | 'rectangle'
  | 'circle'
  | 'text'
  | 'container'
  | 'tilemap'
  | 'ui_button'
  | 'ui_panel'
  | 'ui_progress_bar'
  | 'ui_leaderboard'
  | 'ui_widget'
  | 'light_2d'
  | 'mesh_3d'
  | 'light_3d'
  | 'camera_3d';

export type EditorTool = 'select' | 'move' | 'scale' | 'rotate' | 'pan' | 'tilebrush';

export interface Vector2 {
  x: number;
  y: number;
}

export interface Transform2D {
  x: number;
  y: number;
  rotation: number; // Grados sexagesimales
  scaleX: number;
  scaleY: number;
  width: number;  // Ancho base antes de escala
  height: number; // Alto base antes de escala
  anchorX: number; // 0..1 (0.5 por defecto)
  anchorY: number; // 0..1 (0.5 por defecto)
}

export type SpriteFitMode =
  | 'original'
  | 'contain'
  | 'cover'
  | 'stretch'
  | 'crop'
  | 'tile'
  | 'nine_slice';

export type TextureSamplingMode = 'linear' | 'nearest';

export interface SpriteCropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface NineSliceMargins {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface SpriteImagePoint {
  id: string;
  name: string;
  nx: number;
  ny: number;
}

export interface AnimationFrameEvent {
  id: string;
  clipName: string;
  frameIndex: number;
  eventName: string;
  soundAssetId?: string | null;
  particlePreset?: ParticlePresetId;
}

export type BoneSocketSlotPreset =
  | 'right_hand'
  | 'left_hand'
  | 'back'
  | 'head'
  | 'chest'
  | 'waist'
  | 'custom';

export interface BoneSocketConditionRule {
  enabled: boolean;
  variableName: string;
  operator: '==' | '!=' | '>' | '>=' | '<' | '<=';
  value: string | number | boolean;
}

export interface BoneSocketAttachment3D {
  parentObjectId: string;
  boneName: string;
  slotPreset?: BoneSocketSlotPreset;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  rotX?: number;
  rotY?: number;
  rotZ?: number;
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  visibilityCondition?: BoneSocketConditionRule;
}

export type CollisionLayer =
  | 'Default'
  | 'Player'
  | 'Enemy'
  | 'World'
  | 'Ground'
  | 'Projectile'
  | 'Collectible'
  | 'Sensor'
  | 'UI';

export const COLLISION_LAYERS: CollisionLayer[] = [
  'Default',
  'Player',
  'Enemy',
  'World',
  'Ground',
  'Projectile',
  'Collectible',
  'Sensor',
  'UI',
];

export type ColliderShapeType = 'box' | 'circle' | 'capsule' | 'smart_alpha' | 'polygon';

export interface SmartColliderRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Collider2D {
  id: string;
  shape: ColliderShapeType;
  enabled?: boolean;
  isSensor: boolean;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  radius: number;
  layer: CollisionLayer;
  mask?: CollisionLayer[];
  smartRects?: SmartColliderRect[];
  alphaThreshold?: number;
  /** Vértices locales relativos al pivote del objeto para polígonos cerrados dibujados por puntos */
  points?: Vector2[];
}

export interface RigidBody2DConfig {
  bodyType: 'dynamic' | 'kinematic' | 'static';
  mass: number;
  gravityScale: number;
  linearDamping: number;
  restitution: number;
  fixedRotation: boolean;
  friction?: number;
}

export type SceneContextType =
  | 'gameplay'
  | 'menu'
  | 'open_world'
  | 'inventory'
  | 'pause'
  | 'ui';

export const SCENE_CONTEXT_LABELS: Record<SceneContextType, string> = {
  gameplay: 'Gameplay (Acción / Nivel)',
  open_world: 'Mundo Abierto (Exploración + Red)',
  menu: 'Menú / Portada (Aislado)',
  inventory: 'Inventario / Tienda',
  pause: 'Pausa / Modal',
  ui: 'Interfaz / HUD',
};

export type ArchetypeId =
  | 'collectible'
  | 'fishing_rod'
  | 'capture_net'
  | 'tool_harvest'
  | 'boat'
  | 'vehicle_land'
  | 'enemy_fsm'
  | 'npc_quest'
  | 'portal_gate'
  | 'open_world_player'
  | 'menu_button';

export interface WiringLink {
  id: string;
  sourceObjectId: string;
  sourceBehavior: string;
  signal: string;
  targetObjectId: string;
  targetBehavior: string;
  action: string;
  auto: boolean;
}

export interface NetworkEntityConfig {
  replicated: boolean;
  authority: 'local' | 'server' | 'room';
  syncTransform?: boolean;
  syncAnim?: boolean;
  ownerId?: string | null;
}

export interface SceneMultiplayerConfig {
  enabled: boolean;
  roomId: string;
  maxPlayers: number;
  syncRateHz: number;
  autoShard?: boolean;
  serverUrl?: string;
}

export interface EngineComponentData {
  id: string;
  type: string;
  enabled: boolean;
  config: Record<string, unknown>;
  /** Origen del comportamiento: 'manual' | 'archetype:<id>' | 'context:<id>' */
  source?: string;
  /** Contextos de escena en los que este comportamiento se ejecuta */
  contexts?: SceneContextType[];
  inputs?: string[];
  outputs?: string[];
}

export interface SpriteAnimationClip {
  id: string;
  name: 'idle' | 'walk' | 'jump' | 'fall' | 'attack' | 'custom' | string;
  startFrame: number;
  frameCount: number;
  fps: number;
  loop: boolean;
}

export interface SpriteAnimationConfig {
  enabled: boolean;
  cols: number;
  rows: number;
  frameCount: number;
  fps: number;
  loop: boolean;
  playing: boolean;
  /** Vincula automáticamente los clips o la reproducción al movimiento del objeto */
  linkToMovement?: boolean;
  /** Estado actual de clip ("idle" | "walk" | "jump" | "fall" | nombre) */
  activeClip?: string;
  /** Clips definidos sobre la hoja de sprites */
  clips?: SpriteAnimationClip[];
  /** Estado activo resuelto por la Máquina de Estados visual 2D */
  fsmActiveState?: {
    stateName: string;
    assetId?: string | null;
    cols?: number;
    rows?: number;
    startFrame?: number;
    frameCount?: number;
    fps?: number;
    loop?: boolean;
    flipX?: boolean;
  };
}

export type MechanicTriggerEvent =
  // Existentes (23)
  | 'scene.start'
  | 'scene.paused'
  | 'tick'
  | 'collision.enter'
  | 'collision.stay'
  | 'collision.exit'
  | 'trigger.enter'
  | 'trigger.exit'
  | 'input.pressed'
  | 'input.held'
  | 'input.released'
  | 'ui.click'
  | 'mouse.clickGlobal'
  | 'mouse.hold'
  | 'mouse.release'
  | 'touch.swipe'
  | 'timer.elapsed'
  | 'countdown.zero'
  | 'variable.changed'
  | 'health.zero'
  | 'portal.adClosed'
  | 'portal.rewarded'
  | 'custom.event'
  // Escena y juego
  | 'scene.closed'
  | 'scene.resumed'
  | 'scene.loaded'
  | 'game.paused'
  | 'game.resumed'
  | 'window.blur'
  | 'window.focus'
  | 'window.resize'
  | 'game.victory'
  | 'game.defeat'
  | 'wave.ended'
  // Objetos
  | 'object.created'
  | 'object.destroyed'
  | 'object.enterScreen'
  | 'object.exitScreen'
  | 'area.enter'
  | 'area.exit'
  | 'ai.seesObject'
  | 'object.near'
  | 'object.far'
  | 'state.changed'
  | 'object.layerChanged'
  // Movimiento
  | 'movement.landed'
  | 'movement.jumped'
  | 'movement.falling'
  | 'movement.wallTouch'
  | 'movement.ceilingTouch'
  | 'water.enter'
  | 'water.exit'
  // Entrada
  | 'touch.tap'
  | 'touch.doubleTap'
  | 'touch.longPress'
  | 'drag.start'
  | 'drag.move'
  | 'drag.end'
  | 'touch.pinch'
  | 'touch.multi'
  | 'device.tilt'
  | 'device.shake'
  | 'mouse.wheel'
  | 'mouse.enter'
  | 'mouse.exit'
  | 'mouse.rightClick'
  | 'mouse.doubleClick'
  | 'input.anyKey'
  | 'input.combo'
  | 'input.sequence'
  | 'input.doubleTap'
  | 'gamepad.button'
  | 'gamepad.axis'
  | 'gamepad.connected'
  | 'gamepad.disconnected'
  | 'input.text'
  // Valores
  | 'health.changed'
  | 'health.lowPct'
  | 'health.full'
  | 'variable.threshold'
  | 'list.changed'
  // Animación y audio
  | 'animation.finished'
  | 'animation.frame'
  | 'tween.finished'
  | 'audio.finished'
  | 'music.beat'
  // Tiempo
  | 'timer.random'
  | 'world.timeReached'
  | 'time.elapsedReached'
  // Diálogo e historia
  | 'dialogue.choice'
  | 'dialogue.finished'
  | 'quest.started'
  | 'quest.completed'
  | 'quest.failed'
  | 'inventory.gained'
  | 'inventory.used'
  | 'inventory.equipped'
  // Mundo
  | 'tile.clicked'
  | 'tile.stepped'
  | 'world.chunkLoaded'
  | 'storage.saved'
  | 'storage.loaded'
  // Vehículos
  | 'vehicle.entered'
  | 'vehicle.exited'
  // Red
  | 'net.playerJoined'
  | 'net.playerLeft'
  | 'net.message'
  | 'net.roomFull'
  // Portales
  | 'portal.adFailed'
  | 'portal.paused'
  | 'portal.purchase'
  | 'portal.achievement'
  // Subrutinas
  | 'rule.subroutine';

export type ConditionCombinator = 'all' | 'any' | 'none';

export type ConditionType =
  // Existentes (16)
  | 'variable.compare'
  | 'variable.objectCompare'
  | 'boolean'
  | 'object.visible'
  | 'object.grounded'
  | 'object.exists'
  | 'object.property'
  | 'object.hasTag'
  | 'object.animating'
  | 'object.flipped'
  | 'health.compare'
  | 'state.is'
  | 'input.held'
  | 'distance.less'
  | 'distance.greater'
  | 'random.chance'
  // Texto y listas
  | 'text.contains'
  | 'text.startsWith'
  | 'text.endsWith'
  | 'text.equalsIgnoreCase'
  | 'list.contains'
  | 'list.empty'
  | 'list.length'
  | 'list.atEquals'
  | 'table.hasRow'
  // Objetos y percepción
  | 'object.countWithTag'
  | 'object.inArea'
  | 'object.touching'
  | 'object.onScreen'
  | 'ai.hasLOS'
  | 'ai.pathBlocked'
  | 'ai.canReach'
  | 'object.facing'
  | 'object.onWall'
  | 'object.onCeiling'
  | 'object.inWater'
  | 'object.falling'
  | 'object.rising'
  | 'object.isChildOf'
  | 'object.hasStatus'
  | 'object.invulnerable'
  | 'object.layerIs'
  // Comparar y control de regla
  | 'number.inRange'
  | 'random.seededChance'
  | 'rule.everyN'
  | 'rule.cooldownReady'
  | 'rule.execCount'
  // Escena y juego
  | 'scene.is'
  | 'scene.levelNumber'
  | 'game.paused'
  | 'time.elapsed'
  | 'world.timeOfDay'
  | 'time.dayOfWeek'
  | 'game.difficulty'
  // Entrada y dispositivo
  | 'input.notHeld'
  | 'gamepad.buttonHeld'
  | 'gamepad.axisCompare'
  | 'mouse.positionCompare'
  | 'mouse.over'
  | 'device.is'
  | 'device.orientation'
  | 'i18n.localeIs'
  | 'portal.is'
  // Inventario y misiones
  | 'inventory.hasItem'
  | 'inventory.isEquipped'
  | 'quest.stateIs'
  | 'story.flagActive'
  // Audio
  | 'audio.isPlaying'
  // Red
  | 'net.isHost'
  | 'net.playerCount'
  | 'net.playerConnected';

export interface ConditionDefinition {
  id: string;
  type: ConditionType;
  negated?: boolean;
  variable?: string;
  secondaryVariable?: string;
  operator?: '==' | '!=' | '>' | '>=' | '<' | '<=';
  value?: unknown;
  min?: number | string;
  max?: number | string;
  seed?: number | string;
  index?: number | string;
  target?: string;
  secondaryTarget?: string;
  property?: string;
  tag?: string;
  layer?: string;
  key?: string;
  status?: string;
  itemId?: string;
  questId?: string;
  flag?: string;
  sceneId?: string;
  channel?: string;
  axis?: string;
  button?: number | string;
  column?: string;
  tableName?: string;
  everyN?: number | string;
  cooldownSec?: number | string;
  amount?: number | string;
}

export interface ConditionGroup {
  id: string;
  combinator: ConditionCombinator;
  negated?: boolean;
  conditions: ConditionDefinition[];
  groups?: ConditionGroup[];
}

export type ActionType =
  // Existentes (55)
  | 'variable.add'
  | 'variable.set'
  | 'audio.play'
  | 'audio.beep'
  | 'audio.setVolume'
  | 'audio.stopAll'
  | 'music.play'
  | 'music.stop'
  | 'object.destroy'
  | 'object.show'
  | 'object.hide'
  | 'object.move'
  | 'object.teleport'
  | 'object.spawn'
  | 'object.setProperty'
  | 'object.rotateToward'
  | 'object.flash'
  | 'component.toggle'
  | 'physics.impulse'
  | 'physics.force'
  | 'physics.setVelocity'
  | 'health.damage'
  | 'health.heal'
  | 'animation.play'
  | 'tween.play'
  | 'state.set'
  | 'scene.load'
  | 'scene.overlay'
  | 'scene.pop'
  | 'scene.restart'
  | 'scene.nextLevel'
  | 'scene.pause'
  | 'checkpoint.save'
  | 'prefab.spawn'
  | 'camera.shake'
  | 'particles.burst'
  | 'particles.emit'
  | 'storage.save'
  | 'storage.load'
  | 'leaderboard.submit'
  | 'event.emit'
  | 'script.call'
  | 'ui.openInterface'
  | 'ui.closeInterface'
  | 'ui.toggleInterface'
  | 'camera.switch'
  | 'anim3d.setState'
  | 'vfx.emit'
  | 'ai.chase'
  | 'ai.moveTo'
  | 'ai.stop'
  | 'dialogue.start'
  | 'i18n.setLocale'
  | 'vehicle.enterExit'
  | 'wait'
  // Flujo y estructura de reglas (A)
  | 'flow.ifElse'
  | 'flow.loopCount'
  | 'flow.loopWhile'
  | 'flow.forEach'
  | 'flow.parallel'
  | 'flow.sequence'
  | 'rule.setEnabled'
  | 'rule.call'
  // Variables, listas, tablas, vectores y fórmulas
  | 'variable.subtract'
  | 'variable.multiply'
  | 'variable.divide'
  | 'variable.modulo'
  | 'variable.random'
  | 'variable.clamp'
  | 'variable.round'
  | 'variable.toggle'
  | 'variable.joinText'
  | 'variable.reset'
  | 'variable.convert'
  | 'variable.formula'
  | 'list.add'
  | 'list.remove'
  | 'list.set'
  | 'list.get'
  | 'list.sort'
  | 'list.shuffle'
  | 'list.find'
  | 'list.clear'
  | 'table.readRow'
  | 'table.writeRow'
  | 'table.findRow'
  | 'table.addRow'
  | 'vector.set'
  | 'vector.add'
  | 'localVar.set'
  // Objetos avanzados
  | 'object.spawnInArea'
  | 'object.destroyByTag'
  | 'object.addTag'
  | 'object.removeTag'
  | 'object.setSprite'
  | 'object.flip'
  | 'object.fade'
  | 'object.followPath'
  | 'object.smoothFollow'
  | 'object.orbit'
  | 'object.bounce'
  | 'object.setParent'
  | 'object.setSolid'
  | 'object.setLayer'
  | 'object.shake'
  | 'object.leaveTrail'
  // Física y tiempo
  | 'physics.setGravity'
  | 'physics.setMass'
  | 'physics.setFriction'
  | 'physics.setRestitution'
  | 'physics.raycast'
  | 'physics.explosion'
  | 'physics.joint'
  | 'physics.freeze'
  | 'time.setScale'
  // Combate
  | 'combat.shoot'
  | 'combat.melee'
  | 'combat.damageArea'
  | 'combat.knockback'
  | 'combat.setInvulnerable'
  | 'combat.applyStatus'
  | 'health.setMax'
  | 'health.revive'
  | 'combat.dropLoot'
  // IA
  | 'ai.patrol'
  | 'ai.flee'
  | 'ai.wander'
  | 'ai.lookAt'
  | 'ai.attackInRange'
  | 'object.findNearest'
  | 'ai.setVision'
  | 'ai.flock'
  | 'ai.alertAllies'
  // Cámara y pantalla
  | 'camera.follow'
  | 'camera.zoom'
  | 'camera.moveTo'
  | 'camera.setBounds'
  | 'camera.fade'
  | 'camera.flash'
  | 'camera.rotate'
  | 'camera.splitScreen'
  | 'camera.letterbox'
  // Audio avanzado
  | 'music.pause'
  | 'music.resume'
  | 'music.crossfade'
  | 'audio.fadeVolume'
  | 'audio.playSpatial'
  | 'audio.setPitch'
  | 'audio.playRandom'
  | 'audio.muteChannel'
  // UI / HUD
  | 'ui.setText'
  | 'ui.setImage'
  | 'ui.setColor'
  | 'ui.setProgress'
  | 'ui.setVisible'
  | 'ui.notify'
  | 'ui.damageNumber'
  | 'ui.typewriter'
  | 'ui.popup'
  | 'ui.textInput'
  | 'ui.inventoryGrid'
  | 'ui.slider'
  | 'ui.dragDrop'
  // Historia y cinemática
  | 'dialogue.showChoices'
  | 'story.setFlag'
  | 'quest.start'
  | 'quest.update'
  | 'quest.complete'
  | 'quest.fail'
  | 'sequence.play'
  | 'ui.subtitle'
  // Inventario y economía
  | 'inventory.addItem'
  | 'inventory.removeItem'
  | 'inventory.equipItem'
  | 'inventory.useItem'
  | 'economy.buy'
  | 'economy.sell'
  | 'economy.craft'
  // Mundo y entorno
  | 'tile.set'
  | 'tile.destroy'
  | 'world.generateProcedural'
  | 'world.spawnWave'
  | 'world.setZoneLoaded'
  | 'world.setAmbientLight'
  | 'world.setWeather'
  | 'world.setDayNight'
  | 'world.setSky'
  // Guardado multi-ranura
  | 'storage.saveSlot'
  | 'storage.loadSlot'
  | 'storage.autoSave'
  | 'storage.deleteSlot'
  // Móvil, plataforma y portales
  | 'device.vibrate'
  | 'input.setTouchVisible'
  | 'window.fullscreen'
  | 'platform.openUrl'
  | 'platform.share'
  | 'game.quit'
  | 'game.victory'
  | 'game.defeat'
  | 'platform.capture'
  | 'portal.unlockAchievement'
  | 'portal.showAd'
  | 'portal.happyMoment'
  | 'portal.sadMoment'
  | 'portal.purchase'
  // Red
  | 'net.joinRoom'
  | 'net.sendMessage'
  | 'net.syncVar'
  | 'net.kick'
  | 'net.chat'
  // Depuración
  | 'debug.log'
  | 'debug.watchVar';

export interface ActionDefinition {
  id: string;
  type: ActionType;
  parameters: Record<string, unknown>;
  /** Bloques anidados para bucles, flow.parallel, flow.sequence y rama verdadera de flow.ifElse */
  children?: ActionDefinition[];
  /** Rama ELSE inline para flow.ifElse */
  elseChildren?: ActionDefinition[];
  /** Condiciones inline para flow.ifElse o flow.loopWhile */
  conditions?: ConditionDefinition[];
  conditionGroup?: ConditionGroup;
}

export interface MechanicElseIfBranch {
  id: string;
  label?: string;
  conditionCombinator?: ConditionCombinator;
  conditions: ConditionDefinition[];
  conditionGroup?: ConditionGroup;
  actions: ActionDefinition[];
}

export type MechanicExecutionMode = 'always' | 'once' | 'every_n' | 'cooldown';

export interface RuleLocalVariableDef {
  id: string;
  name: string;
  type: ProjectVariableType;
  initialValue: ProjectVariableValue;
}

export interface GameMechanic {
  id: string;
  name: string;
  enabled: boolean;
  priority: number;
  ownerObjectId?: string | null;
  conditionCombinator?: ConditionCombinator;
  conditionGroup?: ConditionGroup;
  executionMode?: MechanicExecutionMode;
  everyNTimes?: number;
  cooldownSec?: number;
  maxExecutions?: number;
  subroutineName?: string;
  parameters?: string[];
  localVariables?: RuleLocalVariableDef[];
  trigger: {
    event: MechanicTriggerEvent;
    sourceObjectId?: string;
    target?: string;
    tag?: string;
    layer?: CollisionLayer | '';
    key?: string;
    keyCombo?: string;
    comboKeys?: string[];
    sequenceKeys?: string[];
    swipeDir?: 'any' | 'left' | 'right' | 'up' | 'down';
    intervalSec?: number;
    intervalMinSec?: number;
    intervalMaxSec?: number;
    minIntervalSec?: number;
    maxIntervalSec?: number;
    threshold?: number;
    thresholdOp?: '>' | '>=' | '<' | '<=' | '==' | '!=';
    variable?: string;
    eventName?: string;
    gamepadButton?: number | string;
    buttonIndex?: number | string;
    gamepadAxis?: number | string;
    distance?: number;
    radius?: number;
    areaObjectId?: string;
    beatInterval?: number;
    bpm?: number;
    timeOfDay?: number;
    targetHour?: number;
    frameIndex?: number;
    clipName?: string;
    questId?: string;
    itemId?: string;
    ruleName?: string;
  };
  conditions: ConditionDefinition[];
  actions: ActionDefinition[];
  elseIfBranches?: MechanicElseIfBranch[];
  elseActions?: ActionDefinition[];
}

export type ProjectVariableType =
  | 'number'
  | 'boolean'
  | 'string'
  | 'list'
  | 'table'
  | 'vector'
  | 'color';

export interface VectorVariableValue {
  x: number;
  y: number;
  z?: number;
}

export type ProjectVariableValue =
  | number
  | boolean
  | string
  | unknown[]
  | Array<Record<string, unknown>>
  | Record<string, unknown>
  | VectorVariableValue;

export interface ProjectVariable {
  id: string;
  name: string;
  scope: 'global' | 'match' | 'scene' | 'object';
  targetObjectId?: string;
  type: ProjectVariableType;
  initialValue: ProjectVariableValue;
  persistent?: boolean;
}

export interface AudioBusSettings {
  master: number;
  music: number;
  sfx: number;
  ui: number;
  muted: {
    master: boolean;
    music: boolean;
    sfx: boolean;
    ui: boolean;
  };
}

export interface ParticleBurstVisual {
  x: number;
  y: number;
  color: string;
  count: number;
  age: number;
  duration: number;
}

export interface SpriteProperties {
  assetId: string | null;
  normalAssetId?: string | null;
  tint: string;
  flipX: boolean;
  flipY: boolean;
  fitMode?: SpriteFitMode;
  aspectLocked?: boolean;
  sampling?: TextureSamplingMode;
  cropRect?: SpriteCropRect;
  nineSlice?: NineSliceMargins;
  imagePoints?: SpriteImagePoint[];
  frameEvents?: AnimationFrameEvent[];
  animation?: SpriteAnimationConfig;
}

export interface RectangleProperties {
  fillColor: string;
  strokeColor: string;
  strokeWidth: number;
  cornerRadius: number;
}

export interface CircleProperties {
  fillColor: string;
  strokeColor: string;
  strokeWidth: number;
  radius: number;
}

export interface TextProperties {
  text: string;
  fontSize: number;
  fontFamily: string;
  color: string;
  fontWeight: 'normal' | 'bold';
  align: 'left' | 'center' | 'right';
  bindVariable?: string;
}

export interface UISkinImageRef {
  assetId: string;
  src?: string;
  tint?: string;
}

export interface UISkinNineSlice {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface UISkin {
  background: UISkinImageRef | null;
  hover?: UISkinImageRef | null;
  pressed?: UISkinImageRef | null;
  disabled?: UISkinImageRef | null;
  icon?: UISkinImageRef | null;
  nineSlice?: UISkinNineSlice | null;
  tint?: string;
  imageMode?: 'nine_slice' | 'stretch' | 'tile';
}

export interface UIButtonProperties {
  text: string;
  bgColor: string;
  hoverColor: string;
  textColor: string;
  borderColor: string;
  borderRadius: number;
  fontSize: number;
  /** Acción rápida directa sin necesidad de regla compleja */
  onClickAction?: 'none' | 'load_scene' | 'overlay_scene' | 'pop_scene' | 'restart_scene' | 'next_level' | 'emit_event';
  targetSceneId?: string;
  transition?: SceneTransitionType;
  eventName?: string;
  /** Sonido opcional al hacer clic (archivo de audio o preset sintetizado) */
  clickSoundAssetId?: string | null;
  clickSoundPreset?: string;
  clickSoundVolume?: number;
  /** Skin de imagen / 9-slice opcional */
  skin?: UISkin;
}

export interface UIPanelProperties {
  bgColor: string;
  borderColor: string;
  borderWidth: number;
  borderRadius: number;
  /** Skin de imagen / 9-slice opcional */
  skin?: UISkin;
}

export interface UIProgressBarProperties {
  variable: string;
  maxValue: number;
  fillColor: string;
  bgColor: string;
  borderColor: string;
  showLabel: boolean;
  /** Skin de imagen / 9-slice opcional */
  skin?: UISkin;
}

export interface UILeaderboardProperties {
  title: string;
  maxEntries: number;
  bgColor: string;
  borderColor: string;
  textColor: string;
  accentColor: string;
  variable?: string;
}

export type ParticlePresetId =
  | 'custom'
  | 'explosion'
  | 'fire'
  | 'smoke'
  | 'sparks'
  | 'magic'
  | 'dust'
  | 'rain'
  | 'snow'
  | 'liquid'
  | 'waterfall'
  | 'ripple';

export type ParticleEmitterShape = 'point' | 'sphere' | 'ring' | 'cone' | 'box' | 'line';
export type ParticleRenderShape = 'circle' | 'spark' | 'smoke' | 'ring' | 'liquid';
export type ParticleRenderOrientation = 'billboard' | 'horizontal' | 'vertical' | 'velocity';

export interface ParticleEmitterLayer {
  id: string;
  name: string;
  enabled: boolean;
  preset: ParticlePresetId;
  rate: number;
  maxParticles: number;
  speedMin: number;
  speedMax: number;
  angleDeg: number;
  spreadDeg: number;
  gravity: number;
  gravityX?: number;
  sizeStart: number;
  sizeEnd: number;
  lifetime: number;
  colorStart: string;
  colorMid?: string;
  colorEnd: string;
  blendAlpha: number;
  alphaStart?: number;
  alphaEnd?: number;
  rotationSpeed?: number;
  rotInitialMin?: number;
  rotInitialMax?: number;
  textureAssetId?: string | null;
  cols?: number;
  rows?: number;
  spritesheetFps?: number;
  additive?: boolean;
  emitterShape?: ParticleEmitterShape;
  particleShape?: ParticleRenderShape;
  renderOrientation?: ParticleRenderOrientation;
  emitterRadius?: number;
  drag?: number;
  turbulence?: number;
  burstCount?: number;
  emitDelay?: number;
  speedCurve?: number[];
  sizeCurve?: number[];
  alphaCurve?: number[];
  offsetX?: number;
  offsetY?: number;
}

export interface ParticleEmitterConfig {
  enabled: boolean;
  preset: ParticlePresetId;
  rate: number; // partículas por segundo
  maxParticles: number;
  speedMin: number;
  speedMax: number;
  angleDeg: number; // -90 = arriba
  spreadDeg: number; // 0..360
  gravity: number;
  gravityX?: number;
  sizeStart: number;
  sizeEnd: number;
  lifetime: number; // segundos
  colorStart: string;
  colorMid?: string;
  colorEnd: string;
  blendAlpha: number; // 0..1
  alphaStart?: number; // 0..1
  alphaEnd?: number; // 0..1
  rotationSpeed?: number; // deg/s
  rotInitialMin?: number;
  rotInitialMax?: number;
  textureAssetId?: string | null;
  cols?: number;
  rows?: number;
  spritesheetFps?: number;
  additive?: boolean;
  emitterShape?: ParticleEmitterShape;
  particleShape?: ParticleRenderShape;
  renderOrientation?: ParticleRenderOrientation;
  emitterRadius?: number;
  drag?: number;
  turbulence?: number;
  burstCount?: number;
  emitDelay?: number;
  speedCurve?: number[];
  sizeCurve?: number[];
  alphaCurve?: number[];
  /** Capas adicionales simultáneas para efectos compuestos (ej. fuego + chispas + humo) */
  layers?: ParticleEmitterLayer[];
}

export type TweenProperty =
  | 'x'
  | 'y'
  | 'z'
  | 'rx'
  | 'ry'
  | 'rz'
  | 'scaleX'
  | 'scaleY'
  | 'scaleZ'
  | 'rotation'
  | 'opacity'
  | 'fov';
export type TweenEasing = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'bounce';
export type KeyframeInterpolation = 'linear' | 'smooth' | 'bezier' | 'step';

export interface KeyframePoint {
  id: string;
  time: number;
  value: number;
  interpolation?: KeyframeInterpolation;
  inTangent?: number;
  outTangent?: number;
}

export interface TweenKeyframeTrack {
  id: string;
  name: string;
  property: TweenProperty;
  from: number;
  to: number;
  duration: number;
  delay: number;
  easing: TweenEasing;
  loop: boolean;
  pingPong: boolean;
  autoPlay: boolean;
  /** Fotogramas clave multi-punto opcionales con curvas Bezier/Smooth/Step */
  keyframes?: KeyframePoint[];
}

export type SequenceTrackKind =
  | 'transform'
  | 'camera_carousel'
  | 'camera_rail'
  | 'camera_cut'
  | 'camera_shake'
  | 'vfx_burst';

export interface SequenceCameraCutClip {
  id: string;
  name?: string;
  startTime: number;
  endTime: number;
  cameraObjectId: string | null;
  blendDuration?: number;
  fovOverride?: number;
  zoomOverride?: number;
}

export interface SequenceRigPoint {
  id: string;
  x: number;
  y: number;
  z: number;
  lookAtX?: number;
  lookAtY?: number;
  lookAtZ?: number;
  fov?: number;
  roll?: number;
}

export interface SequenceCarouselConfig {
  pivotObjectId?: string | null;
  pivotX: number;
  pivotY: number;
  pivotZ: number;
  radius: number;
  height: number;
  startAngleDeg: number;
  sweepDeg: number;
  tiltDeg?: number;
  fov?: number;
  zoom2d?: number;
}

export interface SequenceRailConfig {
  splineId?: string | null;
  points?: SequenceRigPoint[];
  closed?: boolean;
  lookAtObjectId?: string | null;
  lookAtOffsetY?: number;
  followTangent?: boolean;
  fov?: number;
  zoom2d?: number;
  driveTargetObjectId?: string | null;
}

export interface SceneSequenceTrack {
  id: string;
  name: string;
  kind: SequenceTrackKind;
  enabled: boolean;
  muted?: boolean;
  color?: string;
  targetObjectId?: string | null;
  property?: TweenProperty;
  keyframes?: KeyframePoint[];
  carousel?: SequenceCarouselConfig;
  rail?: SequenceRailConfig;
  cuts?: SequenceCameraCutClip[];
  shakeFrequency?: number;
  burstCount?: number;
}

export interface SceneSequence {
  id: string;
  name: string;
  duration: number;
  fps?: number;
  loop: boolean;
  pingPong?: boolean;
  autoPlay: boolean;
  tracks: SceneSequenceTrack[];
}

export type TileCollisionKind = 'solid' | 'none' | 'one_way' | 'damage';
export type TileBrushMode = 'single' | 'rect' | 'bucket' | 'autotile';

export interface TileMetadataEntry {
  collision: TileCollisionKind;
  damagePerSec?: number;
}

export interface TilemapProperties {
  assetId: string | null;
  tileWidth: number;
  tileHeight: number;
  cols: number;
  rows: number;
  tilesetCols: number;
  tilesetRows: number;
  selectedTileIndex: number;
  /** Mapa disperso "col,row" -> índice de tile en la hoja (0..N-1) */
  cells: Record<string, number>;
  brushMode?: TileBrushMode;
  autotileEnabled?: boolean;
  /** Índice base en el tileset desde el cual comienzan los 16 tiles (máscara 4-bit 0..15) */
  autotileBaseTile?: number;
  /** Mapa opcional máscara 4-bit (0..15) -> índice exacto de tile en la hoja */
  autotileBitmaskMap?: Record<number, number>;
  /** Colisión y efecto por índice de tile ("0", "1", etc.) */
  tileTypes?: Record<string, TileMetadataEntry>;
}

export interface DialogueChoice {
  id: string;
  text: string;
  nextNodeId: string | null;
  conditionExpr?: string;
  actionVar?: string;
  actionOp?: 'set' | 'add';
  actionValue?: string | number | boolean;
  actionEvent?: string;
}

export interface DialogueNode {
  id: string;
  speaker: string;
  portraitAssetId?: string | null;
  text: string;
  typewriterSpeed?: number; // chars per second
  nextNodeId?: string | null;
  choices: DialogueChoice[];
  x?: number;
  y?: number;
}

export interface DialogueGraph {
  id: string;
  name: string;
  startNodeId: string;
  nodes: DialogueNode[];
}

export interface DataTableDef {
  id: string;
  name: string;
  columns: string[];
  rows: Array<Record<string, string | number | boolean>>;
}

export type I18nLocale = 'es' | 'en' | 'pt';

export interface I18nConfig {
  defaultLocale: I18nLocale;
  autoDetectBrowser?: boolean;
  entries: Record<string, Partial<Record<I18nLocale, string>>>;
}

export interface ObjectScriptBinding {
  id: string;
  scriptId: string;
  enabled: boolean;
  params?: Record<string, unknown>;
}

export interface UIWidgetProperties {
  scriptId?: string | null;
  html: string;
  css: string;
  js: string;
  interactive: boolean;
  visibleAtStart: boolean;
  fixedToScreen?: boolean;
  zIndex?: number;
}

export interface Light2DProperties {
  kind: 'point' | 'spot';
  color: string;
  intensity: number;
  radius: number;
  angleDeg: number;
  directionDeg: number;
  softness: number;
  castShadows: boolean;
}

export interface Transform3D {
  x: number;
  y: number;
  z: number;
  rx: number; // grados
  ry: number;
  rz: number;
  sx: number;
  sy: number;
  sz: number;
}

export type Mesh3DShape =
  | 'box'
  | 'ramp'
  | 'stairs'
  | 'cylinder'
  | 'arch'
  | 'plane'
  | 'sphere'
  | 'glb'
  | 'csg'
  | 'terrain'
  | 'water'
  | 'grass_field';

export interface SerializedCsgGeometry {
  positions: number[];
  normals: number[];
  uvs?: number[];
  indices?: number[];
}

export interface TerrainData {
  width: number;
  depth: number;
  segments: number;
  seed: number;
  amplitude: number;
  frequency: number;
  octaves: number;
  /** Matriz (segments+1)*(segments+1) de alturas locales en Y */
  heights: number[];
  /** Pesos RGBA (4 floats por vértice: hierba, tierra, roca, arena) para pintar textura del suelo */
  splatWeights: number[];
  /** Extiende un horizonte visual infinito plano en los bordes del terreno */
  infiniteHorizon?: boolean;
  horizonColor?: string;
}

export type WaterPresetId =
  | 'ocean_beach'
  | 'river'
  | 'waterfall'
  | 'lake'
  | 'tropical_lagoon'
  | 'swamp'
  | 'custom';

export interface WaterConfig {
  preset?: WaterPresetId;
  width: number;
  depth: number;
  flowX: number;
  flowZ: number;
  waveAmplitude: number;
  waveSpeed: number;
  shallowColor: string;
  deepColor: string;
  foamIntensity: number;
  /** Ancho de la espuma/rompiente de orilla donde el agua toca tierra u obstáculos (en metros) */
  shoreFoamWidth?: number;
  /** Velocidad de las olas rompiendo suavemente en la orilla/playa */
  shoreWaveSpeed?: number;
  /** Escala de repetición de la textura de espuma */
  foamScale?: number;
  /** Intensidad de cáusticas luminosas bajo el agua poco profunda */
  causticsIntensity?: number;
  /** Intensidad del reflejo Fresnel en ángulo rasante */
  fresnelIntensity?: number;
  /** Opacidad base del volumen de agua (0.35..0.98) */
  transparency?: number;
  /** Curvatura superior de cascada (solo preset 'waterfall') */
  waterfallCurve?: number;
  /** Intensidad de neblina/espuma en la caída de cascada */
  waterfallMistIntensity?: number;
  /** IDs de objetos que interactúan dejando estela y salpicaduras al cruzar la superficie */
  interactingEntities?: string[];
  /** Activa cinta de estela en agua detrás de embarcaciones u objetos rápidos */
  enableWakeTrail?: boolean;
  /** Reflejo planar en tiempo real (omitido automáticamente en GPU por software) */
  planarReflections?: boolean;
  /** Amortiguación hidrodinámica */
  buoyancyDrag?: number;
  /** Textura PNG opcional para la espuma animada en superficie y orillas */
  foamTextureAssetId?: string | null;
  /** Textura PNG opcional para salpicaduras al entrar o moverse en el agua */
  splashTextureAssetId?: string | null;
  /** Textura PNG opcional para los anillos de onda/ripple */
  rippleTextureAssetId?: string | null;
  /** Normal map opcional para detalle de micro-olas */
  normalTextureAssetId?: string | null;
  /** Textura PNG opcional para chorros verticales y espuma de cascada */
  waterfallTextureAssetId?: string | null;
}

export type VegetationKind =
  | 'grass'
  | 'short_lawn'
  | 'tall_grass'
  | 'reed'
  | 'flower'
  | 'bush'
  | 'tree';

export interface VegetationTrunkConfig {
  height: number;
  baseRadius: number;
  topRadius: number;
  curve: number;
  flare: number;
  color: string;
  assetId?: string | null;
}

export interface VegetationBranchConfig {
  levels: number;
  count: number;
  angleDeg: number;
  lengthRatio: number;
  spreadDeg: number;
  hangingFoliage?: number;
}

export interface VegetationLeafCardConfig {
  assetId?: string | null;
  pattern: 'oak' | 'pine' | 'palm' | 'bush' | 'fern' | 'flower' | 'reed' | 'grass';
  cardSize: number;
  cardCount: number;
  colorTint?: string;
  alphaCutoff?: number;
}

export interface VegetationPlacementRules {
  avoidRoads: boolean;
  avoidWater: boolean;
  maxSlopeDeg: number;
  maxDirtWeight?: number;
  maxRockWeight?: number;
  allowSand?: boolean;
  shorelineOnly?: boolean;
  minScale: number;
  maxScale: number;
  densityPerStroke?: number;
}

export interface VegetationWindProfile {
  strength: number;
  speed: number;
  dirDeg: number;
  gustStrength: number;
  gustFreq: number;
  stiffness: number;
  gustResponse: number;
  shakeVsBend: number;
  trampleRecoverySec: number;
}

export interface VegetationSpecies {
  id: string;
  name: string;
  kind: Exclude<VegetationKind, 'grass'>;
  colorBase: string;
  colorTip: string;
  interactionRadius: number;
  alignToNormal: boolean;
  trunkCollider: boolean;
  trunkColliderRadius: number;
  trunk?: VegetationTrunkConfig;
  branches?: VegetationBranchConfig;
  leaves?: VegetationLeafCardConfig;
  wind: VegetationWindProfile;
  placement: VegetationPlacementRules;
  lodNear: number;
  lodMid: number;
  lodFar: number;
}

export interface WindFoliageInstance {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  variant?: number;
  seed?: number;
  speciesId?: string;
}

export interface WindFoliageConfig {
  kind: VegetationKind;
  speciesId?: string;
  seed?: number;
  colorBase: string;
  colorTip: string;
  assetId?: string | null;
  /** Modelo 3D (.glb/.fbx) opcional para scatter con InstancedMesh alineado a normal */
  modelAssetId?: string | null;
  alignToNormal?: boolean;
  windStrength: number;
  windSpeed: number;
  windDirDeg?: number;
  gustStrength?: number;
  gustFreq?: number;
  stiffness?: number;
  gustResponse?: number;
  shakeVsBend?: number;
  interactionRadius: number;
  trampleRecoverySec?: number;
  /** Modo de actores que apartan/pisan esta vegetación: jugador + elegidos, solo elegidos, o todos los dinámicos */
  interactionMode?: 'player_auto' | 'selected' | 'all_actors';
  /** Lista explícita de IDs de personajes/objetos que interactúan con la vegetación */
  interactionTargetIds?: string[];
  avoidRoads?: boolean;
  avoidWater?: boolean;
  maxSlopeDeg?: number;
  lodNear?: number;
  lodMid?: number;
  lodFar?: number;
  trunkCollider?: boolean;
  trunkColliderRadius?: number;
  trunk?: Partial<VegetationTrunkConfig>;
  branches?: Partial<VegetationBranchConfig>;
  leaves?: Partial<VegetationLeafCardConfig>;
  instances: WindFoliageInstance[];
}

export type PbrMaterialPresetId =
  | 'custom'
  | 'car_paint'
  | 'crystal_water'
  | 'worn_metal'
  | 'rock'
  | 'glass'
  | 'neon';

export type UvProjectionMode =
  | 'mesh_uv'
  | 'box_triplanar'
  | 'planar_xz'
  | 'planar_xy'
  | 'cylindrical';

export interface UvTransformConfig {
  repeatX: number;
  repeatY: number;
  offsetX: number;
  offsetY: number;
  rotationDeg: number;
  wrapMode?: 'repeat' | 'clamp' | 'mirror';
  projection?: UvProjectionMode;
}

export interface Mesh3DProperties {
  shape: Mesh3DShape;
  color: string;
  metalness: number;
  roughness: number;
  emissive?: string;
  emissiveIntensity?: number;
  castShadow: boolean;
  receiveShadow: boolean;
  textureAssetId?: string | null;
  normalAssetId?: string | null;
  roughnessAssetId?: string | null;
  metalnessAssetId?: string | null;
  aoAssetId?: string | null;
  emissiveAssetId?: string | null;
  normalScale?: number;
  aoIntensity?: number;
  normalMapEnabled?: boolean;
  roughnessMapEnabled?: boolean;
  metalnessMapEnabled?: boolean;
  aoMapEnabled?: boolean;
  emissiveMapEnabled?: boolean;
  clearcoat?: number;
  clearcoatRoughness?: number;
  transmission?: number;
  materialPreset?: PbrMaterialPresetId;
  uvTransform?: UvTransformConfig;
  glbAssetId?: string | null;
  glbNodePath?: string | null;
  glbNodeName?: string | null;
  glbHasEmbeddedTexture?: boolean;
  glbBaselineColor?: string;
  glbBaselineMetalness?: number;
  glbBaselineRoughness?: number;
  glbBaselineEmissive?: string;
  glbBaselineEmissiveIntensity?: number;
  clipNames?: string[];
  csgGeometryJson?: SerializedCsgGeometry;
  terrainData?: TerrainData;
  waterConfig?: WaterConfig;
  foliageConfig?: WindFoliageConfig;
}

export interface Physics3DProperties {
  enabled: boolean;
  bodyType: 'static' | 'dynamic' | 'kinematic';
  shape: 'box' | 'sphere' | 'capsule' | 'mesh_exact';
  isTrigger?: boolean;
  /** Controla si la cámara inteligente 3D colisiona con este objeto ('auto' = muros altos, 'always' = siempre, 'never' = ignorar). */
  cameraCollision?: 'auto' | 'always' | 'never';
  mass: number;
  gravityScale: number;
  restitution: number;
  friction: number;
  halfExtents?: { x: number; y: number; z: number };
  radius?: number;
  offset?: { x: number; y: number; z: number };
}

export interface TouchControlsConfig {
  enabledByDefault?: boolean;
  mode?: 'fixed' | 'floating';
  joystickSize?: number;
  deadzone?: number;
  opacity?: number;
  showJumpButton?: boolean;
  showActionButton?: boolean;
  showDashButton?: boolean;
}

export interface Light3DProperties {
  lightType: 'point' | 'spot' | 'directional';
  color: string;
  intensity: number;
  distance: number;
  decay: number;
  angleDeg: number;
  penumbra: number;
  castShadow: boolean;
}

export type SmartCameraMode =
  | 'fixed'
  | 'smooth_follow'
  | 'third_person_orbit'
  | 'first_person'
  | 'top_down'
  | 'deadzone';

export interface SmartCameraConfig {
  isMainCamera: boolean;
  mode: SmartCameraMode;
  targetObjectId?: string | null;
  dampingFactor: number;
  lookAhead: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  shoulderOffsetX?: number;
  shoulderOffsetY?: number;
  /** Lado del hombro activo (+1 derecha, -1 izquierda) para shoulder swap */
  shoulderSide?: 1 | -1;
  allowShoulderSwap?: boolean;
  /** Altura mínima de seguridad sobre el terreno */
  terrainMinClearance?: number;
  adaptiveMultiplayer?: boolean;
  fovKick?: number;
  distance: number;
  pitchMinDeg: number;
  pitchMaxDeg: number;
  fov: number;
  deadzoneW: number;
  deadzoneH: number;
  collideWithWalls: boolean;
  /** Raycast de cámara en interiores para desvanecer suavemente techos y paredes entre cámara y jugador */
  interiorFadeEnabled?: boolean;
  /** Opacidad objetivo (0 = ninguna/invisible .. 1 = opaco) al desvanecer techos y paredes */
  interiorFadeOpacity?: number;
  invertY?: boolean;
  useBounds: boolean;
  boundsMinX: number;
  boundsMaxX: number;
  boundsMinY: number;
  boundsMaxY: number;
  boundsMinZ: number;
  boundsMaxZ: number;
}

export type WorldActivityLevel = 'near' | 'medium' | 'far' | 'unloaded';
export type MemoryBudgetProfile = 'mobile' | 'pc' | 'custom';

export interface MemoryBudgetLimits {
  texturesMB: number;
  modelsMB: number;
  audioMB: number;
  geometryMB: number;
  particlesMax: number;
  shadowLightsMax: number;
  physicsBodiesMax: number;
  activeEntitiesMax: number;
  scriptsMax: number;
}

export interface WorldStreamingConfig {
  enabled: boolean;
  chunkSize: number;
  loadRadius: number;
  unloadRadius: number;
  farProxyRadius: number;
  maxLoadsPerFrame: number;
  frustumPreloadWeight: number;
  velocityPreloadSec: number;
  enableHlod: boolean;
  enableOcclusionCulling: boolean;
  budgetProfile: MemoryBudgetProfile;
  customBudgets?: Partial<MemoryBudgetLimits>;
}

export interface CameraVolume3D {
  id: string;
  name: string;
  enabled: boolean;
  priority: number;
  zoneType: 'exterior' | 'interior' | 'vehicle' | 'cinematic';
  mode: SmartCameraMode;
  blendDurationSec: number;
  bounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  };
  fov?: number;
  distance?: number;
  shoulderOffsetX?: number;
  shoulderOffsetY?: number;
  terrainMinClearance?: number;
  targetObjectId?: string | null;
  lockYawDeg?: number;
  lockPitchDeg?: number;
}

export interface OcclusionVolume3D {
  id: string;
  name: string;
  enabled: boolean;
  kind: 'occluder' | 'sector' | 'portal';
  bounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  };
  connectedSectorIds?: string[];
}

export interface ObjectStreamingMeta {
  persistence?: 'persistent' | 'transient';
  chunkCoord?: string;
  hlodGroupId?: string;
}

export interface ProjectSaveSlot {
  id: string;
  name: string;
  savedAt: number;
  sceneId: string;
  variables: Record<string, ProjectVariableValue>;
  worldSaveState?: {
    destroyedIds: string[];
    triggeredIds: string[];
    objectTransforms: Record<string, { x: number; y: number; z?: number }>;
  };
}

export type AnimDirectionalMode = 'single' | 'side_2' | 'topdown_4' | 'iso_8';

export type AnimDirection8 =
  | 'n'
  | 'ne'
  | 'e'
  | 'se'
  | 's'
  | 'sw'
  | 'w'
  | 'nw';

export interface AnimDirectionalVariant {
  id: string;
  direction: AnimDirection8;
  label?: string;
  key?: string;
  keyCode?: string;
  row?: number;
  startFrame: number;
  frameCount: number;
  cols?: number;
  rows?: number;
  flipX?: boolean;
  assetId?: string | null;
}

export interface AnimStateNode {
  id: string;
  name: string;
  clipName: string;
  timeScale: number;
  loopMode: 'LoopRepeat' | 'LoopOnce' | 'LoopPingPong';
  x: number;
  y: number;
  /** Recurso opcional por estado (.glb clip adicional 3D o spritesheet 2D) */
  assetId?: string | null;
  cols?: number;
  rows?: number;
  startFrame?: number;
  frameCount?: number;
  /** Variantes por dirección/tecla dentro de una misma tarjeta de estado 2D (multi-fila / 4-dir / 8-vistas) */
  directionalMode?: AnimDirectionalMode;
  directionalVariants?: AnimDirectionalVariant[];
  /** Captura directa de tecla en la tarjeta de estado (ej. 'Space', 'KeyE') */
  triggerKey?: string;
  triggerKeyMode?: 'pressed' | 'held';
  /** Permite activar este estado desde cualquier otro estado sin conectar flechas */
  fromAnyState?: boolean;
  /** Condición directa opcional en la tarjeta de estado */
  conditionExpr?: string;
  /** Retorno automático al terminar / aterrizar / soltar tecla */
  returnMode?: 'none' | 'smart_locomotion' | 'idle' | 'state';
  returnOn?: 'auto' | 'grounded' | 'animFinished' | 'keyReleased';
  returnStateId?: string;
  /** Eventos sincronizados a fotogramas concretos de este estado */
  frameEvents?: AnimationFrameEvent[];
}

export interface AnimStateTransition {
  id: string;
  fromStateId: string;
  toStateId: string;
  conditionExpr: string; // ej. "speed > 0.1", "isGrounded == false", "manual"
  blendDuration: number; // segundos
}

export interface AnimationStateMachineConfig {
  initialStateId: string;
  states: AnimStateNode[];
  transitions: AnimStateTransition[];
}

export interface NavMeshAgentConfig {
  enabled: boolean;
  speed: number;
  acceleration: number;
  avoidanceRadius: number;
  stoppingDistance: number;
  maxChaseDistance?: number;
  mode: 'idle' | 'chase' | 'moveTo';
  targetObjectId?: string | null;
  targetX?: number;
  targetY?: number;
  targetZ?: number;
  /** Cono de visión configurable y visible en el editor (grados, 360 = omnidireccional) */
  visionFovDeg?: number;
  /** Alcance máximo del cono de visión (metros en 3D / px en 2D) */
  visionRange?: number;
  /** Requiere línea de visión sin muros para detectar al objetivo por vista */
  requireLineOfSight?: boolean;
  /** Salta ventanas y obstáculos bajos sin quedar patinando frente a muros altos */
  canJumpObstacles?: boolean;
  /** Altura máxima saltable de ventana o muro bajo (m) */
  maxJumpHeight?: number;
  /** Umbral de vida propia (0..1) por debajo del cual huye/retrocede tácticamente */
  fleeHealthRatio?: number;
  /** Umbral de vida del jugador (0..1) o daño alto para insistir agresivamente */
  insistDamageRatio?: number;
  /** Mostrar cono de visión en el editor */
  showVisionCone?: boolean;
}

export interface NavMeshData {
  cellSize: number;
  originX: number;
  originZ: number;
  cols: number;
  rows: number;
  walkable: number[]; // 1 transitable, 0 bloqueado
  heights: number[]; // altura Y muestreada
  maxSlopeDeg: number;
  builtAt: number;
}

export interface SceneLightingConfig {
  ambientColor: string;
  ambientIntensity: number;
  smartBounce: boolean;
  bounceIntensity: number;
  skyColor: string;
  groundColor: string;
  sunColor: string;
  sunIntensity: number;
  fogEnabled: boolean;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  /** Cielo 3D con Domo Procedural y Ciclo Día / Noche */
  enabled?: boolean;
  dayNightEnabled?: boolean;
  timeOfDay?: number; // 0..24 horas (12 = mediodía)
  dayCycleSpeed?: number; // horas de juego por segundo real
  dayNightSpeed?: number;
  skyDomeAssetId?: string | null;
  cloudsEnabled?: boolean;
  cloudDensity?: number;
  /** Velocidad de deriva de las nubes (default 0.006 suave) */
  cloudSpeed?: number;
  /** Escala / tamaño de las formaciones nubosas (default 1.0) */
  cloudScale?: number;
  /** Opacidad / cobertura visual de las nubes (0..1) */
  cloudOpacity?: number;
  /** Color base personalizado de las nubes (ej. #f8fafc) */
  cloudTint?: string;
}

export type NavMeshObjectRole = 'auto' | 'terrain' | 'obstacle' | 'ignore';

export interface ObjectOptimizationConfig {
  preset?: 'mobile' | 'pc' | 'open_world' | 'custom';
  frustumCulling?: boolean;
  lodEnabled?: boolean;
  lodAssetId?: string | null;
  lodDistance?: number;
  cullDistance?: number;
  fadeEnabled?: boolean;
  fadeStart?: number;
  fadeEnd?: number;
}

export type SoftBodyAnchorPreset =
  | 'start'
  | 'end'
  | 'both'
  | 'top_edge'
  | 'left_edge'
  | 'top_corners'
  | 'four_corners'
  | 'center'
  | 'custom';

export type SoftBodyShapePreset =
  | 'custom_mesh'
  | 'flag'
  | 'hanging_cloth'
  | 'clothesline'
  | 'tarp'
  | 'hanging_rope'
  | 'catenary_rope'
  | 'heavy_chain';

export interface SoftBodyConfig {
  enabled: boolean;
  kind: 'rope' | 'chain' | 'bridge' | 'gel' | 'sand' | 'cloth';
  segments: number;
  length: number;
  stiffness: number;
  damping: number;
  gravity: number;
  anchorStart: boolean;
  anchorEnd: boolean;
  particleCount?: number;
  radius?: number;
  color?: string;
  /** Columnas y filas para mallas de tela (cloth) */
  cols?: number;
  rows?: number;
  /** Fuerza y dirección del viento aerodinámico sobre tela/cuerdas */
  windStrength?: number;
  windDirDeg?: number;
  /** Crea un esqueleto dinámico de huesos Three.js conducido por los nodos Verlet */
  useDynamicSkeleton?: boolean;
  /** Modelo GLB opcional deformado por el esqueleto dinámico */
  modelAssetId?: string | null;
  /** Textura PNG opcional para tela/cuerda */
  textureAssetId?: string | null;
  /** Subdivisiones aplicadas directamente a la malla 3D seleccionada */
  subdivisions?: number;
  /** Eje principal de deformación/doblez para cuerdas, cadenas o telas */
  deformAxis?: 'auto' | 'x' | 'y' | 'z';
  /** Preset visual de anclaje de nodos */
  anchorPreset?: SoftBodyAnchorPreset;
  /** Anclas personalizadas normalizadas [u, v] en 0..1 */
  customAnchors?: Array<{ u: number; v: number; label?: string }>;
  /** Preset rápido de forma y comportamiento */
  shapePreset?: SoftBodyShapePreset;
  /** Si es true (por defecto), deforma la malla real del objeto en vez de generar esferas */
  applyToOriginalMesh?: boolean;
  /** Modo de colisión contra elementos de la escena: 'selected' usa collisionTargetIds, 'all_solids' colisiona con todo sólido, 'floor_only' solo suelo */
  collisionMode?: 'selected' | 'all_solids' | 'floor_only';
  /** Lista explícita de IDs de objetos de la escena con los que colisiona este cuerpo blando */
  collisionTargetIds?: string[];
}

export type FootprintMode3D = 'biped' | 'quadruped' | 'vehicle';

export interface FootprintTrailConfig {
  enabled: boolean;
  mode?: FootprintMode3D;
  textureAssetId?: string | null;
  leftTextureAssetId?: string | null;
  rightTextureAssetId?: string | null;
  rearLeftTextureAssetId?: string | null;
  rearRightTextureAssetId?: string | null;
  color?: string;
  size?: number;
  strideDistance?: number;
  lifetimeSec?: number;
  maxDecals?: number;
  surfaceFilter?: 'all' | 'snow' | 'sand_dirt' | 'selected_objects';
  /** Lista explícita de IDs de superficies/objetos donde SÍ está permitido generar huellas */
  allowedSurfaceObjectIds?: string[];
  emitStepParticles?: boolean;
  particleColor?: string;
  /** Corrección visual de rotación en grados (-180..180) para alinear la textura de huella */
  yawOffsetDeg?: number;
  /** Separación lateral entre pies izquierdos/derechos o ruedas (m) */
  stanceWidth?: number;
  /** Separación delantera-trasera entre ejes para cuadrúpedos y vehículos (m) */
  wheelBase?: number;
  /** Si es true (defecto), orienta huellas al vector de movimiento; si es false usa rotación del actor */
  alignToMovement?: boolean;
}

export interface ParallaxLayer2D {
  id: string;
  name: string;
  assetId: string | null;
  visible: boolean;
  factorX: number;
  factorY: number;
  offsetX: number;
  offsetY: number;
  scale: number;
  repeatX: boolean;
  repeatY: boolean;
  autoScrollX?: number;
  autoScrollY?: number;
  tint?: string;
  opacity: number;
  zIndex?: number;
}

export type VehicleKind3D = 'car' | 'moto' | 'boat' | 'plane' | 'helicopter' | 'spaceship' | 'horse';

export interface VehiclePartsBinding {
  wheelFL?: string | null;
  wheelFR?: string | null;
  wheelRL?: string | null;
  wheelRR?: string | null;
  propellerId?: string | null;
  tailRotorId?: string | null;
  cameraId?: string | null;
  landingGearId?: string | null;
}

export interface Vehicle4WConfig {
  enabled: boolean;
  vehicleKind?: VehicleKind3D;
  /** Modo de montura al entrar con Tecla E: 'inside' oculta al jugador dentro; 'saddle' lo mantiene visible sentado encima (motos, bicis, caballos) */
  mountStyle?: 'inside' | 'saddle';
  /** Desplazamiento local del asiento respecto al centro del vehículo para monturas visibles */
  seatOffset?: { x: number; y: number; z: number };
  /** Permite subir/bajar con Tecla E automáticamente sin requerir crear mecánica manual */
  allowQuickEnterExit?: boolean;
  maxTorque: number;
  maxSpeed: number;
  maxSteerDeg: number;
  suspensionRestLen: number;
  suspensionStiffness: number;
  suspensionDamping: number;
  wheelRadius: number;
  wheelWidth?: number;
  wheelBase: number;
  trackWidth: number;
  driveType: 'awd' | 'rwd' | 'fwd';
  /** Agarre lateral (0.1 = derrape pronunciado, 1.0 = agarre máximo) */
  gripFactor?: number;
  /** Tamaño de embarcación: Lancha (4 pontones), Mediano (6), Barco Grande (12) */
  boatSize?: 'speedboat' | 'medium' | 'ship';
  /** Agua vinculada en escena para flotación por olas */
  waterObjectId?: string | null;
  /** Perfil de vuelo para aviones */
  planeStyle?: 'fighter' | 'airliner';
  /** Fuerza de sustentación aerodinámica */
  liftFactor?: number;
  hasLandingGear?: boolean;
  /** Zona de gravedad local para naves espaciales grandes (permite caminar dentro) */
  localGravityBox?: { enabled: boolean; sx: number; sy: number; sz: number };
  /** Distancia LOD a partir de la cual se desactivan cálculos pesados de suspensión/olas */
  physicsLodDistance?: number;
  /** Sub-nodos hijos vinculados mediante parentId */
  parts?: VehiclePartsBinding;
  /** Ruta spline opcional de patrulla automática */
  patrolSplineId?: string | null;
}

export interface GameObjectData {
  id: string;
  name: string;
  type: GameObjectType;
  parentId: string | null;
  visible: boolean;
  locked: boolean;
  opacity: number; // 0..1
  layer?: CollisionLayer;
  prefabId?: string;
  navRole?: NavMeshObjectRole;
  optimization?: ObjectOptimizationConfig;
  streaming?: ObjectStreamingMeta;
  softBody?: SoftBodyConfig;
  footprintTrail?: FootprintTrailConfig;
  ySort?: boolean;
  ySortOffset?: number;
  vehicle?: Vehicle4WConfig;
  transform: Transform2D;
  sprite?: SpriteProperties;
  rectangle?: RectangleProperties;
  circle?: CircleProperties;
  text?: TextProperties;
  tilemap?: TilemapProperties;
  uiButton?: UIButtonProperties;
  uiPanel?: UIPanelProperties;
  uiProgressBar?: UIProgressBarProperties;
  uiLeaderboard?: UILeaderboardProperties;
  uiWidget?: UIWidgetProperties;
  light2d?: Light2DProperties;
  transform3d?: Transform3D;
  mesh3d?: Mesh3DProperties;
  physics3d?: Physics3DProperties;
  light3d?: Light3DProperties;
  camera3d?: SmartCameraConfig;
  aiAgent?: NavMeshAgentConfig;
  animStateMachine?: AnimationStateMachineConfig;
  particleEmitter?: ParticleEmitterConfig;
  tweens?: TweenKeyframeTrack[];
  colliders?: Collider2D[];
  rigidbody?: RigidBody2DConfig;
  components: EngineComponentData[];
  scriptBindings?: ObjectScriptBinding[];
  boneSocket?: BoneSocketAttachment3D;
  tags?: string[];
  /** Rol o arquetipo inteligente aplicado al objeto */
  role?: string;
  archetype?: ArchetypeId | null;
  net?: NetworkEntityConfig;
  /** Seguimiento automático de una ruta Spline 3D (rieles de cámara, patrulla aérea/naval) */
  followSplineId?: string | null;
  followSplineSpeed?: number;
  /** Estado lógico para máquinas de estado de objeto */
  stateMachine?: {
    currentState: string;
    states: string[];
  };
}

export interface SplinePoint3D {
  x: number;
  y: number;
  z: number;
}

export interface SplinePathData {
  id: string;
  name: string;
  closed: boolean;
  width: number;
  kind: 'road' | 'river' | 'rail' | 'patrol';
  points: SplinePoint3D[];
}

export type SceneKind =
  | 'level'
  | 'main_menu'
  | 'hud'
  | 'pause'
  | 'game_over'
  | 'victory'
  | 'level_select'
  | 'inventory'
  | 'shop'
  | 'dialog'
  | 'cutscene'
  | 'credits'
  | 'loading'
  | 'custom';

export const SCENE_KIND_LABELS: Record<SceneKind, string> = {
  level: 'Nivel jugable',
  main_menu: 'Menú principal',
  hud: 'HUD / Interfaz',
  pause: 'Menú de pausa (Overlay)',
  game_over: 'Game Over',
  victory: 'Victoria',
  level_select: 'Selector de niveles',
  inventory: 'Inventario',
  shop: 'Tienda',
  dialog: 'Diálogo',
  cutscene: 'Cinemática',
  credits: 'Créditos',
  loading: 'Pantalla de carga',
  custom: 'Personalizada',
};

export type SceneTransitionType =
  | 'none'
  | 'fadeBlack'
  | 'fadeWhite'
  | 'slideLeft'
  | 'zoom';

export type SceneLoadMode = 'replace' | 'overlay' | 'additive';

export type SmartCamera2DMode =
  | 'fixed'
  | 'follow_smooth'
  | 'follow_side'
  | 'follow_isometric'
  | 'deadzone'
  | 'room_snap';

export interface SceneCameraConfig {
  followObjectId?: string | null;
  mode2d?: SmartCamera2DMode;
  lerp?: number; // 0.02..1
  deadzoneW?: number;
  deadzoneH?: number;
  offsetX?: number;
  offsetY?: number;
  lookAheadX?: number;
  lookAheadY?: number;
  zoom2d?: number;
  clampToBounds?: boolean;
  worldMinX?: number;
  worldMinY?: number;
  worldWidth?: number;
  worldHeight?: number;
  isometricGrid?: boolean;
  isoTileWidth?: number;
  isoTileHeight?: number;
  zoom?: number;
  smartCamera?: SmartCameraConfig;
}

export interface SceneBackgroundMusicConfig {
  assetId: string | null;
  volume?: number; // 0..1.5
  loop?: boolean;
  autoPlay?: boolean;
  keepPlayingIfSameTrack?: boolean;
}

export type ScenePerformanceProfile = 'balanced_60' | 'ultra_fast' | 'high_quality';

export interface SceneData {
  id: string;
  name: string;
  kind?: SceneKind;
  sceneContext?: SceneContextType;
  nextSceneId?: string | null;
  backgroundColor: string;
  gridVisible: boolean;
  gridSize: number;
  snapToGrid: boolean;
  ySortEnabled?: boolean;
  parallaxLayers?: ParallaxLayer2D[];
  performanceProfile?: ScenePerformanceProfile;
  cameraConfig?: SceneCameraConfig;
  backgroundMusic?: SceneBackgroundMusicConfig;
  lighting?: SceneLightingConfig;
  multiplayer?: SceneMultiplayerConfig;
  worldStreaming?: WorldStreamingConfig;
  cameraVolumes?: CameraVolume3D[];
  occlusionVolumes?: OcclusionVolume3D[];
  wiringLinks?: WiringLink[];
  scriptIds?: string[];
  navMesh?: NavMeshData | null;
  splines3d?: SplinePathData[];
  sequences?: SceneSequence[];
  activeCameraId?: string | null;
  objects: GameObjectData[];
  mechanics?: GameMechanic[];
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface StageResolution {
  width: number;
  height: number;
}

export interface PointerStageCoords {
  stageX: number;
  stageY: number;
}

export const OBJECT_TYPE_LABELS: Record<GameObjectType, string> = {
  sprite: 'Sprite',
  rectangle: 'Rectángulo',
  circle: 'Círculo',
  text: 'Texto',
  container: 'Contenedor',
  tilemap: 'Mapa de Tiles',
  ui_button: 'Botón UI',
  ui_panel: 'Panel UI',
  ui_progress_bar: 'Barra de Progreso / Vida',
  ui_leaderboard: 'Tabla Ranking UI',
  ui_widget: 'Interfaz Código (HTML/CSS/JS)',
  light_2d: 'Luz 2D',
  mesh_3d: 'Malla / Objeto 3D',
  light_3d: 'Luz 3D',
  camera_3d: 'Cámara Inteligente',
};
