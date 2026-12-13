import type {
  ActionDefinition,
  ActionType,
  ConditionDefinition,
  ConditionGroup,
  ConditionType,
  GameMechanic,
  GameObjectData,
  MechanicTriggerEvent,
} from '../core/types';

export type MechanicCategoryId =
  | 'flow'
  | 'scene'
  | 'objects'
  | 'movement'
  | 'combat'
  | 'input'
  | 'variables'
  | 'camera'
  | 'audio'
  | 'ui'
  | 'inventory'
  | 'platform';

export interface MechanicCategoryMeta {
  id: MechanicCategoryId;
  label: string;
  icon: string;
  badgeClass: string;
  borderClass: string;
  accentTextClass: string;
}

export const MECHANIC_CATEGORIES: Record<MechanicCategoryId, MechanicCategoryMeta> = {
  flow: {
    id: 'flow',
    label: 'Flujo y Reglas',
    icon: 'GitBranch',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    borderClass: 'border-amber-500/35',
    accentTextClass: 'text-amber-300',
  },
  scene: {
    id: 'scene',
    label: 'Escena y Tiempo',
    icon: 'Clock',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
    borderClass: 'border-sky-500/35',
    accentTextClass: 'text-sky-300',
  },
  objects: {
    id: 'objects',
    label: 'Objetos y Mundo',
    icon: 'Box',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
    borderClass: 'border-emerald-500/35',
    accentTextClass: 'text-emerald-300',
  },
  movement: {
    id: 'movement',
    label: 'Movimiento y Física',
    icon: 'Move',
    badgeClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
    borderClass: 'border-cyan-500/35',
    accentTextClass: 'text-cyan-300',
  },
  combat: {
    id: 'combat',
    label: 'Combate e IA',
    icon: 'Swords',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
    borderClass: 'border-rose-500/35',
    accentTextClass: 'text-rose-300',
  },
  input: {
    id: 'input',
    label: 'Entrada y Dispositivo',
    icon: 'Gamepad2',
    badgeClass: 'bg-violet-500/15 text-violet-300 border-violet-500/35',
    borderClass: 'border-violet-500/35',
    accentTextClass: 'text-violet-300',
  },
  variables: {
    id: 'variables',
    label: 'Variables, Listas y Tablas',
    icon: 'Database',
    badgeClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35',
    borderClass: 'border-indigo-500/35',
    accentTextClass: 'text-indigo-300',
  },
  camera: {
    id: 'camera',
    label: 'Cámara y Pantalla',
    icon: 'Camera',
    badgeClass: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/35',
    borderClass: 'border-fuchsia-500/35',
    accentTextClass: 'text-fuchsia-300',
  },
  audio: {
    id: 'audio',
    label: 'Audio y Ritmo',
    icon: 'Volume2',
    badgeClass: 'bg-pink-500/15 text-pink-300 border-pink-500/35',
    borderClass: 'border-pink-500/35',
    accentTextClass: 'text-pink-300',
  },
  ui: {
    id: 'ui',
    label: 'Interfaz e Historia',
    icon: 'MessageSquare',
    badgeClass: 'bg-teal-500/15 text-teal-300 border-teal-500/35',
    borderClass: 'border-teal-500/35',
    accentTextClass: 'text-teal-300',
  },
  inventory: {
    id: 'inventory',
    label: 'Inventario y Economía',
    icon: 'Backpack',
    badgeClass: 'bg-yellow-500/15 text-yellow-300 border-yellow-500/35',
    borderClass: 'border-yellow-500/35',
    accentTextClass: 'text-yellow-300',
  },
  platform: {
    id: 'platform',
    label: 'Guardado, Red y Portales',
    icon: 'Globe',
    badgeClass: 'bg-slate-500/15 text-slate-300 border-slate-500/35',
    borderClass: 'border-slate-500/35',
    accentTextClass: 'text-slate-300',
  },
};

export type SchemaParamKind =
  | 'object'
  | 'sourceObject'
  | 'variable'
  | 'key'
  | 'number'
  | 'string'
  | 'boolean'
  | 'color'
  | 'operator'
  | 'select'
  | 'scene'
  | 'audio'
  | 'prefab'
  | 'script'
  | 'layer'
  | 'preset';

export interface SchemaParamField {
  key: string;
  label: string;
  kind: SchemaParamKind;
  defaultValue?: unknown;
  placeholder?: string;
  options?: Array<{ value: string; label: string }>;
  step?: number;
  min?: number;
  max?: number;
}

export interface TriggerSchemaDef {
  id: MechanicTriggerEvent;
  category: MechanicCategoryId;
  label: string;
  description: string;
  keywords: string[];
  params: SchemaParamField[];
}

export interface ConditionSchemaDef {
  id: ConditionType;
  category: MechanicCategoryId;
  label: string;
  description: string;
  keywords: string[];
  params: SchemaParamField[];
}

export interface ActionSchemaDef {
  id: ActionType;
  category: MechanicCategoryId;
  label: string;
  description: string;
  keywords: string[];
  params: SchemaParamField[];
  hasChildren?: boolean;
  hasElseChildren?: boolean;
  hasCondition?: boolean;
}

const pObj = (key = 'target', label = 'Objeto'): SchemaParamField => ({
  key,
  label,
  kind: 'object',
});
const pVar = (key = 'variable', label = 'Variable', placeholder = 'puntos'): SchemaParamField => ({
  key,
  label,
  kind: 'variable',
  placeholder,
});
const pNum = (
  key: string,
  label: string,
  defaultValue = 0,
  step = 1,
  min?: number,
  max?: number
): SchemaParamField => ({
  key,
  label,
  kind: 'number',
  defaultValue,
  step,
  min,
  max,
});
const pStr = (key: string, label: string, defaultValue = '', placeholder = ''): SchemaParamField => ({
  key,
  label,
  kind: 'string',
  defaultValue,
  placeholder,
});
const pBool = (key: string, label: string, defaultValue = true): SchemaParamField => ({
  key,
  label,
  kind: 'boolean',
  defaultValue,
});
const pColor = (key = 'color', label = 'Color', defaultValue = '#ffffff'): SchemaParamField => ({
  key,
  label,
  kind: 'color',
  defaultValue,
});
const pOp = (key = 'operator', label = 'Operador', defaultValue = '=='): SchemaParamField => ({
  key,
  label,
  kind: 'operator',
  defaultValue,
});
const pSel = (
  key: string,
  label: string,
  options: Array<{ value: string; label: string }>,
  defaultValue?: string
): SchemaParamField => ({
  key,
  label,
  kind: 'select',
  options,
  defaultValue: defaultValue ?? options[0]?.value,
});
const pKey = (key = 'key', label = 'Tecla', defaultValue = 'Space'): SchemaParamField => ({
  key,
  label,
  kind: 'key',
  defaultValue,
});

function tr(
  id: MechanicTriggerEvent,
  category: MechanicCategoryId,
  label: string,
  keywords: string[],
  params: SchemaParamField[] = [],
  description = label
): TriggerSchemaDef {
  return { id, category, label, description, keywords, params };
}

function cd(
  id: ConditionType,
  category: MechanicCategoryId,
  label: string,
  keywords: string[],
  params: SchemaParamField[] = [],
  description = label
): ConditionSchemaDef {
  return { id, category, label, description, keywords, params };
}

function ac(
  id: ActionType,
  category: MechanicCategoryId,
  label: string,
  keywords: string[],
  params: SchemaParamField[] = [],
  extra?: { hasChildren?: boolean; hasElseChildren?: boolean; hasCondition?: boolean; description?: string }
): ActionSchemaDef {
  return {
    id,
    category,
    label,
    description: extra?.description ?? label,
    keywords,
    params,
    hasChildren: extra?.hasChildren,
    hasElseChildren: extra?.hasElseChildren,
    hasCondition: extra?.hasCondition,
  };
}

const TRIGGER_LIST: TriggerSchemaDef[] = [
  // Existentes (23)
  tr('scene.start', 'scene', 'Al iniciar escena', ['inicio', 'comenzar', 'arrancar', 'start', 'setup']),
  tr('scene.paused', 'scene', 'Mientras la escena está en pausa', ['pausa', 'paused']),
  tr('tick', 'scene', 'En cada fotograma (siempre)', ['frame', 'update', 'siempre', 'bucle', 'tick']),
  tr('collision.enter', 'objects', 'Al iniciar colisión entre objetos', ['chocar', 'colision', 'tocar', 'golpe'], [
    { key: 'sourceObjectId', label: 'Objeto A (Origen)', kind: 'sourceObject' },
    pObj('target', 'Objeto B (Objetivo)'),
    pStr('tag', 'Etiqueta objetivo', '', 'ej. Enemy'),
    { key: 'layer', label: 'Capa objetivo', kind: 'layer' },
  ]),
  tr('collision.stay', 'objects', 'Mientras dos objetos colisionan', ['colision', 'pegado', 'contacto'], [
    { key: 'sourceObjectId', label: 'Objeto A', kind: 'sourceObject' },
    pObj('target', 'Objeto B'),
    pStr('tag', 'Etiqueta'),
    { key: 'layer', label: 'Capa', kind: 'layer' },
  ]),
  tr('collision.exit', 'objects', 'Al terminar colisión entre objetos', ['separar', 'salir colision'], [
    { key: 'sourceObjectId', label: 'Objeto A', kind: 'sourceObject' },
    pObj('target', 'Objeto B'),
    pStr('tag', 'Etiqueta'),
    { key: 'layer', label: 'Capa', kind: 'layer' },
  ]),
  tr('trigger.enter', 'objects', 'Al entrar en sensor / zona', ['sensor', 'trigger', 'zona', 'meta'], [
    { key: 'sourceObjectId', label: 'Actor', kind: 'sourceObject' },
    pObj('target', 'Sensor'),
    pStr('tag', 'Etiqueta'),
  ]),
  tr('trigger.exit', 'objects', 'Al salir de sensor / zona', ['salir sensor', 'zona'], [
    { key: 'sourceObjectId', label: 'Actor', kind: 'sourceObject' },
    pObj('target', 'Sensor'),
    pStr('tag', 'Etiqueta'),
  ]),
  tr('input.pressed', 'input', 'Al pulsar una tecla', ['tecla', 'teclado', 'pulsar', 'key', 'disparar', 'saltar'], [pKey()]),
  tr('input.held', 'input', 'Mientras se mantiene tecla', ['mantener', 'tecla', 'hold', 'correr'], [pKey()]),
  tr('input.released', 'input', 'Al soltar una tecla', ['soltar', 'tecla', 'release'], [pKey()]),
  tr('ui.click', 'ui', 'Al hacer clic en botón u objeto', ['boton', 'click', 'clic', 'ui', 'menu'], [pObj('target', 'Botón / Objeto')]),
  tr('mouse.clickGlobal', 'input', 'Al hacer clic en cualquier parte', ['raton', 'mouse', 'clic', 'pantalla']),
  tr('mouse.hold', 'input', 'Mientras se mantiene pulsado ratón/toque', ['raton', 'mantener', 'disparar']),
  tr('mouse.release', 'input', 'Al soltar ratón/toque', ['soltar raton', 'click up']),
  tr('touch.swipe', 'input', 'Al deslizar dedo (Swipe)', ['deslizar', 'movil', 'tactil', 'swipe'], [
    pSel('swipeDir', 'Dirección', [
      { value: 'any', label: 'Cualquiera' },
      { value: 'left', label: 'Izquierda' },
      { value: 'right', label: 'Derecha' },
      { value: 'up', label: 'Arriba' },
      { value: 'down', label: 'Abajo' },
    ]),
  ]),
  tr('timer.elapsed', 'scene', 'Cada N segundos (Temporizador)', ['tiempo', 'cada', 'segundos', 'reloj', 'oleada'], [
    pNum('intervalSec', 'Intervalo (s)', 1, 0.1, 0.05),
  ]),
  tr('countdown.zero', 'variables', 'Cuando una cuenta atrás llega a 0', ['tiempo', 'cuenta atras', 'cero', 'reloj'], [pVar()]),
  tr('variable.changed', 'variables', 'Cuando cambia una variable', ['variable', 'cambio', 'puntos', 'marcador'], [pVar()]),
  tr('health.zero', 'combat', 'Cuando la salud llega a 0 (muerte)', ['morir', 'muerte', 'salud', 'vida', 'derrota'], [pObj('target', 'Objeto')]),
  tr('portal.adClosed', 'platform', 'Portal SDK: Anuncio cerrado', ['anuncio', 'poki', 'gamepix', 'portal']),
  tr('portal.rewarded', 'platform', 'Portal SDK: Recompensa obtenida', ['anuncio', 'recompensa', 'monedas', 'gamepix', 'portal']),
  tr('custom.event', 'flow', 'Al recibir evento personalizado', ['evento', 'senal', 'mensaje', 'custom'], [
    pStr('eventName', 'Nombre del evento', 'mi_evento'),
  ]),

  // Escena y juego
  tr('scene.closed', 'scene', 'Al cerrar / salir de la escena', ['cerrar escena', 'descargar', 'salir']),
  tr('scene.resumed', 'scene', 'Al reanudar la escena tras overlay', ['reanudar', 'volver pausa', 'overlay']),
  tr('scene.loaded', 'scene', 'Cuando la escena termina de cargar', ['cargada', 'escena lista', 'loaded']),
  tr('game.paused', 'scene', 'Cuando el juego entra en pausa', ['pausa', 'detener', 'pause']),
  tr('game.resumed', 'scene', 'Cuando el juego se reanuda', ['reanudar', 'continuar', 'resume']),
  tr('window.blur', 'scene', 'Cuando la ventana/pestaña pierde el foco', ['ventana', 'foco', 'blur', 'minimizar']),
  tr('window.focus', 'scene', 'Cuando la ventana/pestaña recupera foco', ['foco', 'volver ventana']),
  tr('window.resize', 'scene', 'Cuando cambia el tamaño u orientación', ['tamano', 'orientacion', 'rotar pantalla', 'responsive']),
  tr('game.victory', 'scene', 'Al declararse la Victoria del juego', ['victoria', 'ganar', 'win', 'completar']),
  tr('game.defeat', 'scene', 'Al declararse la Derrota (Game Over)', ['derrota', 'perder', 'game over', 'fallar']),
  tr('wave.ended', 'combat', 'Al terminar una oleada de enemigos', ['oleada', 'horda', 'wave', 'tower defense'], [
    pStr('eventName', 'Nombre/ID oleada (opcional)', ''),
  ]),

  // Objetos
  tr('object.created', 'objects', 'Cuando se crea o genera un objeto', ['crear', 'spawn', 'aparecer', 'instancia'], [
    pStr('tag', 'Etiqueta (opcional)', ''),
  ]),
  tr('object.destroyed', 'objects', 'Cuando un objeto es destruido/ocultado', ['destruir', 'morir', 'eliminar'], [
    pObj('target', 'Objeto'),
    pStr('tag', 'O por etiqueta', ''),
  ]),
  tr('object.enterScreen', 'objects', 'Cuando un objeto entra en pantalla', ['pantalla', 'camara', 'visible', 'entrar'], [
    pObj('target', 'Objeto'),
    pStr('tag', 'Etiqueta'),
  ]),
  tr('object.exitScreen', 'objects', 'Cuando un objeto sale de pantalla', ['fuera pantalla', 'salir camara'], [
    pObj('target', 'Objeto'),
    pStr('tag', 'Etiqueta'),
  ]),
  tr('area.enter', 'objects', 'Cuando un objeto entra en un área (sin colisión)', ['area', 'zona', 'region', 'radio', 'entrar'], [
    { key: 'sourceObjectId', label: 'Objeto que entra', kind: 'sourceObject' },
    pObj('areaObjectId', 'Área / Zona destino'),
    pNum('distance', 'Radio opcional (px/m)', 0, 5, 0),
  ]),
  tr('area.exit', 'objects', 'Cuando un objeto sale de un área', ['salir area', 'zona', 'region'], [
    { key: 'sourceObjectId', label: 'Objeto que sale', kind: 'sourceObject' },
    pObj('areaObjectId', 'Área / Zona'),
    pNum('distance', 'Radio opcional', 0, 5, 0),
  ]),
  tr('ai.seesObject', 'combat', 'Cuando IA ve a otro objeto (campo de visión)', ['ver', 'vision', 'sigilo', 'detectar', 'enemigo'], [
    { key: 'sourceObjectId', label: 'Observador', kind: 'sourceObject' },
    pObj('target', 'Objetivo visto'),
    pNum('distance', 'Alcance máximo', 280, 10, 10),
  ]),
  tr('object.near', 'objects', 'Cuando un objeto se acerca a otro (< distancia)', ['cerca', 'proximidad', 'rango', 'interactuar'], [
    { key: 'sourceObjectId', label: 'Objeto A', kind: 'sourceObject' },
    pObj('target', 'Objeto B'),
    pNum('distance', 'Distancia máxima', 90, 5, 1),
  ]),
  tr('object.far', 'objects', 'Cuando un objeto se aleja de otro (> distancia)', ['lejos', 'alejarse', 'distancia'], [
    { key: 'sourceObjectId', label: 'Objeto A', kind: 'sourceObject' },
    pObj('target', 'Objeto B'),
    pNum('distance', 'Distancia mínima', 260, 5, 1),
  ]),
  tr('state.changed', 'flow', 'Cuando cambia el estado de un objeto', ['estado', 'fsm', 'transicion'], [
    pObj('target', 'Objeto'),
    pStr('eventName', 'Nuevo estado (opcional)', ''),
  ]),
  tr('object.layerChanged', 'objects', 'Cuando cambia la capa o etiqueta de un objeto', ['capa', 'layer', 'etiqueta'], [
    pObj('target', 'Objeto'),
  ]),

  // Movimiento
  tr('movement.landed', 'movement', 'Cuando el personaje aterriza en el suelo', ['aterrizar', 'suelo', 'caer', 'tocar piso'], [
    pObj('target', 'Personaje'),
  ]),
  tr('movement.jumped', 'movement', 'Cuando el personaje salta', ['salto', 'saltar', 'brincar'], [pObj('target', 'Personaje')]),
  tr('movement.falling', 'movement', 'Cuando empieza a caer', ['caer', 'gravedad', 'aire'], [pObj('target', 'Personaje')]),
  tr('movement.wallTouch', 'movement', 'Cuando toca una pared lateral', ['pared', 'muro', 'wall', 'deslizar'], [pObj('target', 'Personaje')]),
  tr('movement.ceilingTouch', 'movement', 'Cuando golpea un techo', ['techo', 'cabeza', 'arriba'], [pObj('target', 'Personaje')]),
  tr('water.enter', 'movement', 'Al entrar al agua', ['agua', 'nadar', 'rio', 'mar', 'lago'], [pObj('target', 'Objeto')]),
  tr('water.exit', 'movement', 'Al salir del agua', ['salir agua', 'nadar', 'seco'], [pObj('target', 'Objeto')]),

  // Entrada avanzada
  tr('touch.tap', 'input', 'Toque simple en pantalla (Tap)', ['toque', 'tap', 'movil', 'tactil']),
  tr('touch.doubleTap', 'input', 'Doble toque en pantalla', ['doble toque', 'double tap', 'movil']),
  tr('touch.longPress', 'input', 'Toque largo / mantener pulsado', ['toque largo', 'long press', 'mantener'], [
    pNum('intervalSec', 'Duración mínima (s)', 0.45, 0.05, 0.1),
  ]),
  tr('drag.start', 'input', 'Al empezar a arrastrar (Drag Start)', ['arrastrar', 'drag', 'iniciar arrastre'], [pObj('target', 'Objeto (opcional)')]),
  tr('drag.move', 'input', 'Mientras se arrastra (Drag Move)', ['arrastrar', 'mover dedo', 'drag'], [pObj('target', 'Objeto (opcional)')]),
  tr('drag.end', 'input', 'Al soltar tras arrastrar (Drop)', ['soltar', 'drop', 'arrastrar'], [pObj('target', 'Objeto (opcional)')]),
  tr('touch.pinch', 'input', 'Al pellizcar pantalla (Pinch Zoom)', ['pellizcar', 'pinch', 'zoom tactil']),
  tr('touch.multi', 'input', 'Al tocar con varios dedos (Multitoque)', ['multitoque', 'varios dedos', 'touch']),
  tr('device.tilt', 'input', 'Al inclinar el móvil (Giroscopio)', ['inclinar', 'giroscopio', 'acelerometro', 'movil']),
  tr('device.shake', 'input', 'Al agitar el dispositivo móvil', ['agitar', 'sacudir movil', 'shake']),
  tr('mouse.wheel', 'input', 'Al girar la rueda del ratón', ['rueda', 'scroll', 'wheel', 'zoom']),
  tr('mouse.enter', 'input', 'Cuando el cursor entra sobre un objeto (Hover)', ['cursor', 'hover', 'encima', 'raton'], [pObj('target', 'Objeto')]),
  tr('mouse.exit', 'input', 'Cuando el cursor sale de un objeto', ['salir hover', 'cursor', 'raton'], [pObj('target', 'Objeto')]),
  tr('mouse.rightClick', 'input', 'Al hacer clic derecho', ['clic derecho', 'boton derecho', 'contexto']),
  tr('mouse.doubleClick', 'input', 'Al hacer doble clic con el ratón', ['doble clic', 'double click']),
  tr('input.anyKey', 'input', 'Al pulsar cualquier tecla', ['cualquier tecla', 'continuar', 'press any key']),
  tr('input.combo', 'input', 'Al pulsar combinación de teclas (ej. Ctrl+S)', ['combinacion', 'combo', 'atajo', 'teclas'], [
    pStr('comboKeys', 'Teclas separadas por coma', 'ShiftLeft,KeyE', 'ControlLeft,KeyS'),
  ]),
  tr('input.sequence', 'input', 'Al completar secuencia de teclas (Hadouken/Combo)', ['secuencia', 'lucha', 'combo', 'truco'], [
    pStr('sequenceKeys', 'Secuencia (coma)', 'ArrowDown,ArrowRight,KeyJ', 'KeyA,KeyB,Space'),
    pNum('intervalSec', 'Ventana (s)', 1.2, 0.1, 0.2),
  ]),
  tr('input.doubleTap', 'input', 'Al pulsar dos veces rápido una tecla', ['doble pulsacion', 'dash', 'correr', 'tecla'], [
    pKey(),
    pNum('intervalSec', 'Ventana (s)', 0.3, 0.05, 0.1),
  ]),
  tr('gamepad.button', 'input', 'Al pulsar botón de mando (Gamepad)', ['mando', 'gamepad', 'control', 'joystick'], [
    pNum('gamepadButton', 'Índice botón (0=A,1=B)', 0, 1, 0, 15),
  ]),
  tr('gamepad.axis', 'input', 'Al mover palanca de mando (Joystick)', ['palanca', 'stick', 'gamepad', 'analogico'], [
    pNum('gamepadAxis', 'Índice eje (0-3)', 0, 1, 0, 3),
  ]),
  tr('gamepad.connected', 'input', 'Cuando se conecta un mando', ['mando conectado', 'gamepad']),
  tr('gamepad.disconnected', 'input', 'Cuando se desconecta un mando', ['mando desconectado', 'gamepad']),
  tr('input.text', 'input', 'Cuando el jugador escribe texto', ['escribir', 'teclear', 'typing', 'texto', 'letra']),

  // Valores
  tr('health.changed', 'combat', 'Cuando cambia la salud de un objeto', ['salud', 'vida', 'dano', 'curar'], [pObj('target', 'Objeto')]),
  tr('health.lowPct', 'combat', 'Cuando la salud baja del X%', ['poca vida', 'peligro', 'critico', 'salud baja'], [
    pObj('target', 'Objeto'),
    pNum('threshold', 'Porcentaje (%)', 25, 5, 1, 99),
  ]),
  tr('health.full', 'combat', 'Cuando la salud llega al máximo (100%)', ['vida llena', 'salud completa'], [pObj('target', 'Objeto')]),
  tr('variable.threshold', 'variables', 'Cuando una variable cruza un umbral', ['umbral', 'llega a', 'supera', 'variable'], [
    pVar(),
    pOp('thresholdOp', 'Condición', '>='),
    pNum('threshold', 'Valor umbral', 100),
  ]),
  tr('list.changed', 'variables', 'Cuando cambia un elemento de una lista', ['lista', 'array', 'cambio', 'coleccion'], [
    pVar('variable', 'Lista'),
  ]),

  // Animación y audio
  tr('animation.finished', 'objects', 'Cuando termina una animación', ['fin animacion', 'clip terminado'], [
    pObj('target', 'Objeto'),
    pStr('clipName', 'Clip (opcional)', ''),
  ]),
  tr('animation.frame', 'objects', 'Al llegar a un fotograma de animación', ['fotograma', 'frame', 'paso', 'golpe'], [
    pObj('target', 'Objeto'),
    pNum('frameIndex', 'Fotograma N°', 0, 1, 0),
  ]),
  tr('tween.finished', 'objects', 'Cuando termina un Tween/interpolación', ['tween', 'interpolacion', 'transicion'], [
    pObj('target', 'Objeto'),
  ]),
  tr('audio.finished', 'audio', 'Cuando termina de sonar un audio', ['fin audio', 'sonido terminado']),
  tr('music.beat', 'audio', 'En cada compás/pulso musical (Ritmo)', ['ritmo', 'compas', 'bpm', 'beat', 'musica', 'rhythm'], [
    pNum('bpm', 'BPM (Tempo)', 120, 5, 30, 300),
    pNum('beatInterval', 'Cada N pulsos', 1, 1, 1, 16),
  ]),

  // Tiempo
  tr('timer.random', 'scene', 'Cada N–M segundos aleatorios', ['aleatorio', 'tiempo random', 'spanw', 'clima'], [
    pNum('intervalMinSec', 'Mínimo (s)', 1, 0.2, 0.1),
    pNum('intervalMaxSec', 'Máximo (s)', 4, 0.2, 0.1),
  ]),
  tr('world.timeReached', 'scene', 'Al alcanzar una hora del día en el mundo', ['hora', 'amanecer', 'noche', 'reloj mundo'], [
    pNum('timeOfDay', 'Hora (0-24)', 18, 0.5, 0, 24),
  ]),
  tr('time.elapsedReached', 'scene', 'Al alcanzar N segundos de partida', ['tiempo jugado', 'duracion', 'cronometro'], [
    pNum('threshold', 'Segundos totales', 60, 5, 1),
  ]),

  // Diálogo e historia
  tr('dialogue.choice', 'ui', 'Al elegir una opción de diálogo', ['dialogo', 'opcion', 'respuesta', 'eleccion'], [
    pStr('eventName', 'ID/texto opción (opcional)', ''),
  ]),
  tr('dialogue.finished', 'ui', 'Al terminar un diálogo', ['fin dialogo', 'conversacion']),
  tr('quest.started', 'ui', 'Al iniciarse una misión', ['mision iniciada', 'quest'], [pStr('questId', 'ID misión (opcional)')]),
  tr('quest.completed', 'ui', 'Al completarse una misión', ['mision completada', 'quest ok'], [pStr('questId', 'ID misión (opcional)')]),
  tr('quest.failed', 'ui', 'Al fallar una misión', ['mision fallida', 'quest fail'], [pStr('questId', 'ID misión (opcional)')]),
  tr('inventory.gained', 'inventory', 'Al obtener un objeto en inventario', ['inventario', 'obtener item', 'recoger'], [
    pStr('itemId', 'ID objeto (opcional)'),
  ]),
  tr('inventory.used', 'inventory', 'Al usar un objeto del inventario', ['usar item', 'pocion', 'consumir'], [
    pStr('itemId', 'ID objeto (opcional)'),
  ]),
  tr('inventory.equipped', 'inventory', 'Al equipar un objeto del inventario', ['equipar', 'arma', 'armadura'], [
    pStr('itemId', 'ID objeto (opcional)'),
  ]),

  // Mundo
  tr('tile.clicked', 'objects', 'Al hacer clic en una celda/tile del mapa', ['tile', 'celda', 'casilla', 'mapa', 'grid'], [
    pObj('target', 'Tilemap (opcional)'),
  ]),
  tr('tile.stepped', 'objects', 'Al pisar una celda/tile específico', ['pisar tile', 'casilla', 'trampa', 'baldosa'], [
    pObj('target', 'Tilemap (opcional)'),
  ]),
  tr('world.chunkLoaded', 'objects', 'Al cargarse un chunk del mundo abierto', ['chunk', 'zona', 'mundo abierto']),
  tr('storage.saved', 'platform', 'Al guardarse la partida', ['guardar', 'save', 'ranura']),
  tr('storage.loaded', 'platform', 'Al cargarse una partida guardada', ['cargar', 'load', 'ranura']),

  // Vehículos
  tr('vehicle.entered', 'movement', 'Al subir a un vehículo o montura', ['subir vehiculo', 'coche', 'caballo', 'montar'], [
    pObj('target', 'Vehículo (opcional)'),
  ]),
  tr('vehicle.exited', 'movement', 'Al bajar de un vehículo o montura', ['bajar vehiculo', 'desmontar'], [
    pObj('target', 'Vehículo (opcional)'),
  ]),

  // Red
  tr('net.playerJoined', 'platform', 'Red: Un jugador se une a la sala', ['multijugador', 'unirse', 'jugador']),
  tr('net.playerLeft', 'platform', 'Red: Un jugador abandona la sala', ['salir jugador', 'desconectar', 'red']),
  tr('net.message', 'platform', 'Red: Mensaje de red recibido', ['mensaje red', 'paquete', 'chat'], [
    pStr('eventName', 'Canal/tipo (opcional)', ''),
  ]),
  tr('net.roomFull', 'platform', 'Red: La sala alcanzó su capacidad máxima', ['sala llena', 'max jugadores']),

  // Portales
  tr('portal.adFailed', 'platform', 'Portal SDK: El anuncio falló al mostrarse', ['anuncio fallo', 'portal']),
  tr('portal.paused', 'platform', 'Portal SDK: Juego pausado por el portal', ['pausa portal', 'poki', 'gamepix']),
  tr('portal.purchase', 'platform', 'Portal SDK: Compra realizada en tienda', ['compra', 'tienda', 'iap', 'portal'], [
    pStr('itemId', 'ID producto (opcional)'),
  ]),
  tr('portal.achievement', 'platform', 'Portal SDK: Logro desbloqueado', ['logro', 'trofeo', 'achievement'], [
    pStr('eventName', 'ID logro (opcional)'),
  ]),

  // Subrutinas
  tr('rule.subroutine', 'flow', 'Subrutina reutilizable (llamada con rule.call)', ['subrutina', 'funcion', 'procedimiento', 'reutilizar', 'llamar'], [
    pStr('ruleName', 'Nombre de subrutina', 'mi_subrutina'),
  ]),
];

const CONDITION_LIST: ConditionSchemaDef[] = [
  // Existentes (16)
  cd('variable.compare', 'variables', 'Comparar variable contra un valor', ['variable', 'comparar', 'puntos', 'mayor', 'igual'], [
    pVar(),
    pOp(),
    pStr('value', 'Valor o expresión', '0'),
  ]),
  cd('variable.objectCompare', 'variables', 'Comparar dos variables entre sí', ['comparar variables', 'dos variables'], [
    pVar('variable', 'Variable A'),
    pOp(),
    pVar('secondaryVariable', 'Variable B'),
  ]),
  cd('boolean', 'variables', 'Variable booleana es verdadera/falsa', ['booleano', 'interruptor', 'bandera', 'verdadero'], [
    pVar(),
    pBool('value', 'Es verdadero'),
  ]),
  cd('object.visible', 'objects', 'Objeto está visible / oculto', ['visible', 'oculto', 'aparece'], [
    pObj(),
    pBool('value', 'Está visible'),
  ]),
  cd('object.grounded', 'movement', 'Personaje está tocando el suelo', ['suelo', 'grounded', 'tierra', 'puede saltar'], [
    pObj(),
    pBool('value', 'En el suelo'),
  ]),
  cd('object.exists', 'objects', 'Objeto existe en la escena', ['existe', 'vivo', 'presente'], [pObj()]),
  cd('object.property', 'objects', 'Propiedad de objeto (X, Y, velocidad, escala...)', ['posicion', 'x', 'y', 'angulo', 'opacidad', 'velocidad', 'tamano'], [
    pObj(),
    pSel('property', 'Propiedad', [
      { value: 'x', label: 'Posición X' },
      { value: 'y', label: 'Posición Y' },
      { value: 'z', label: 'Posición Z (3D)' },
      { value: 'vx', label: 'Velocidad X' },
      { value: 'vy', label: 'Velocidad Y' },
      { value: 'speed', label: 'Rapidez total' },
      { value: 'rotation', label: 'Ángulo / Rotación' },
      { value: 'scaleX', label: 'Escala X' },
      { value: 'scaleY', label: 'Escala Y' },
      { value: 'opacity', label: 'Opacidad (0-1)' },
      { value: 'color', label: 'Color' },
      { value: 'layer', label: 'Capa' },
      { value: 'health', label: 'Salud actual' },
    ]),
    pOp(),
    pStr('value', 'Valor', '0'),
  ]),
  cd('object.hasTag', 'objects', 'Objeto tiene etiqueta (tag)', ['etiqueta', 'tag', 'grupo'], [
    pObj(),
    pStr('tag', 'Etiqueta', 'Enemy'),
  ]),
  cd('object.animating', 'objects', 'Objeto está reproduciendo animación', ['animando', 'sprite', 'clip'], [pObj()]),
  cd('object.flipped', 'objects', 'Sprite volteado horizontalmente', ['volteado', 'flip', 'mirando izquierda'], [
    pObj(),
    pBool('value', 'Volteado'),
  ]),
  cd('health.compare', 'combat', 'Comparar salud del objeto', ['salud', 'vida', 'hp'], [
    pObj(),
    pOp('operator', 'Operador', '<='),
    pNum('value', 'Cantidad', 0),
  ]),
  cd('state.is', 'flow', 'El estado actual del objeto es...', ['estado', 'fsm', 'modo'], [
    pObj(),
    pStr('value', 'Estado', 'idle'),
  ]),
  cd('input.held', 'input', 'Tecla mantenida pulsada', ['tecla pulsada', 'input', 'hold'], [pKey()]),
  cd('distance.less', 'objects', 'Distancia entre dos objetos es menor que...', ['cerca', 'rango', 'distancia menor'], [
    pObj('target', 'Objeto A'),
    pObj('secondaryTarget', 'Objeto B'),
    pNum('value', 'Distancia máxima', 120),
  ]),
  cd('distance.greater', 'objects', 'Distancia entre dos objetos es mayor que...', ['lejos', 'distancia mayor'], [
    pObj('target', 'Objeto A'),
    pObj('secondaryTarget', 'Objeto B'),
    pNum('value', 'Distancia mínima', 200),
  ]),
  cd('random.chance', 'flow', 'Probabilidad aleatoria (% 0-100)', ['suerte', 'probabilidad', 'azar', 'dado'], [
    pNum('value', 'Probabilidad (%)', 50, 5, 0, 100),
  ]),

  // Texto y listas
  cd('text.contains', 'variables', 'Texto contiene subtexto', ['texto contiene', 'buscar palabra', 'string'], [
    pVar(),
    pStr('value', 'Subtexto', ''),
  ]),
  cd('text.startsWith', 'variables', 'Texto empieza con...', ['empieza con', 'prefijo', 'texto'], [
    pVar(),
    pStr('value', 'Prefijo', ''),
  ]),
  cd('text.endsWith', 'variables', 'Texto termina con...', ['termina con', 'sufijo', 'texto'], [
    pVar(),
    pStr('value', 'Sufijo', ''),
  ]),
  cd('text.equalsIgnoreCase', 'variables', 'Texto es igual (sin importar mayúsculas)', ['texto igual', 'mayusculas', 'comparar palabra'], [
    pVar(),
    pStr('value', 'Texto esperado', ''),
  ]),
  cd('list.contains', 'variables', 'Lista contiene elemento', ['lista contiene', 'array', 'elemento'], [
    pVar('variable', 'Lista'),
    pStr('value', 'Valor buscado', ''),
  ]),
  cd('list.empty', 'variables', 'Lista está vacía', ['lista vacia', 'sin elementos'], [pVar('variable', 'Lista')]),
  cd('list.length', 'variables', 'Cantidad de elementos en lista', ['largo lista', 'cantidad', 'elementos'], [
    pVar('variable', 'Lista'),
    pOp('operator', 'Operador', '>='),
    pNum('value', 'Cantidad', 1, 1, 0),
  ]),
  cd('list.atEquals', 'variables', 'Elemento de lista en posición N es igual a...', ['indice lista', 'posicion n', 'elemento'], [
    pVar('variable', 'Lista'),
    pNum('index', 'Índice (0 = primero)', 0, 1, 0),
    pStr('value', 'Valor esperado', ''),
  ]),
  cd('table.hasRow', 'variables', 'Tabla tiene fila con valor en columna', ['tabla', 'buscar fila', 'base de datos'], [
    pVar('tableName', 'Tabla'),
    pStr('column', 'Columna', 'id'),
    pStr('value', 'Valor', ''),
  ]),

  // Objetos y percepción
  cd('object.countWithTag', 'objects', 'Cantidad de objetos activos con etiqueta', ['cuantos enemigos', 'contar', 'oleada', 'tag'], [
    pStr('tag', 'Etiqueta', 'Enemy'),
    pOp('operator', 'Operador', '=='),
    pNum('value', 'Cantidad', 0, 1, 0),
  ]),
  cd('object.inArea', 'objects', 'Objeto está dentro de un área/zona', ['dentro area', 'zona', 'region'], [
    pObj('target', 'Objeto'),
    pObj('secondaryTarget', 'Objeto área'),
  ]),
  cd('object.touching', 'objects', 'Objeto está tocando a otro objeto ahora', ['tocando', 'solapado', 'contacto'], [
    pObj('target', 'Objeto A'),
    pObj('secondaryTarget', 'Objeto B'),
  ]),
  cd('object.onScreen', 'objects', 'Objeto está dentro de la pantalla/cámara', ['en pantalla', 'visible camara'], [pObj()]),
  cd('ai.hasLOS', 'combat', 'Hay línea de visión directa (Raycast sin paredes)', ['linea vision', 'raycast', 'pared en medio', 'ver'], [
    pObj('target', 'Observador'),
    pObj('secondaryTarget', 'Objetivo'),
  ]),
  cd('ai.pathBlocked', 'combat', 'El camino hacia destino está bloqueado', ['camino bloqueado', 'obstaculo', 'pared'], [
    pObj('target', 'Objeto'),
    pObj('secondaryTarget', 'Destino'),
  ]),
  cd('ai.canReach', 'combat', 'El agente puede llegar al destino (Pathfinding)', ['puede llegar', 'ruta valida', 'navegacion'], [
    pObj('target', 'Agente'),
    pObj('secondaryTarget', 'Destino'),
  ]),
  cd('object.facing', 'objects', 'Objeto mira hacia otro objeto', ['mirando hacia', 'orientacion', 'frente'], [
    pObj('target', 'Observador'),
    pObj('secondaryTarget', 'Objetivo'),
  ]),
  cd('object.onWall', 'movement', 'Está apoyado en una pared', ['sobre pared', 'muro', 'wall']),
  cd('object.onCeiling', 'movement', 'Está tocando el techo', ['techo', 'arriba']),
  cd('object.inWater', 'movement', 'Está dentro del agua', ['agua', 'sumergido', 'nadando'], [pObj()]),
  cd('object.falling', 'movement', 'Está cayendo', ['cayendo', 'bajando', 'gravedad'], [pObj()]),
  cd('object.rising', 'movement', 'Está subiendo / saltando', ['subiendo', 'ascendiendo', 'salto'], [pObj()]),
  cd('object.isChildOf', 'objects', 'Objeto es hijo jerárquico de...', ['hijo', 'padre', 'anclado', 'jerarquia'], [
    pObj('target', 'Hijo'),
    pObj('secondaryTarget', 'Padre'),
  ]),
  cd('object.hasStatus', 'combat', 'Tiene estado de combate activo (veneno, lento...)', ['estado alterado', 'veneno', 'quemado', 'congelado', 'lento'], [
    pObj(),
    pStr('status', 'Estado', 'poison'),
  ]),
  cd('object.invulnerable', 'combat', 'Objeto está invulnerable / con escudo', ['invulnerable', 'escudo', 'inmune'], [pObj()]),
  cd('object.layerIs', 'objects', 'Objeto pertenece a la capa...', ['capa', 'layer'], [
    pObj(),
    { key: 'layer', label: 'Capa', kind: 'layer' },
  ]),

  // Comparar y control de regla
  cd('number.inRange', 'variables', 'Número está entre A y B (rango)', ['rango', 'entre', 'intervalo'], [
    pVar(),
    pNum('min', 'Mínimo', 0),
    pNum('max', 'Máximo', 100),
  ]),
  cd('random.seededChance', 'flow', 'Dado/probabilidad con semilla determinista', ['semilla', 'roguelike', 'determinista', 'azar'], [
    pNum('value', 'Probabilidad (%)', 50, 5, 0, 100),
    pStr('seed', 'Semilla / clave', '42'),
  ]),
  cd('rule.everyN', 'flow', 'Solo cada N veces que se evalúa', ['cada n veces', 'frecuencia', 'alternar'], [
    pNum('everyN', 'Cada N veces', 2, 1, 1),
  ]),
  cd('rule.cooldownReady', 'flow', 'Enfriamiento (Cooldown) listo', ['enfriamiento', 'cooldown', 'recarga'], [
    pNum('cooldownSec', 'Segundos', 1, 0.1, 0.05),
  ]),
  cd('rule.execCount', 'flow', 'Contador de veces que se ejecutó esta regla', ['contador ejecuciones', 'veces ejecutada', 'solo una vez'], [
    pOp('operator', 'Operador', '<'),
    pNum('value', 'Veces', 1, 1, 0),
  ]),

  // Escena y juego
  cd('scene.is', 'scene', 'La escena actual es...', ['escena actual', 'nivel es'], [{ key: 'sceneId', label: 'Escena', kind: 'scene' }]),
  cd('scene.levelNumber', 'scene', 'Número de nivel actual', ['numero nivel', 'nivel', 'fase'], [
    pOp('operator', 'Operador', '=='),
    pNum('value', 'Nivel N°', 1, 1, 1),
  ]),
  cd('game.paused', 'scene', 'El juego está en pausa', ['pausado', 'pausa']),
  cd('time.elapsed', 'scene', 'Tiempo jugado en la partida (segundos)', ['tiempo jugado', 'duracion', 'cronometro'], [
    pOp('operator', 'Operador', '>='),
    pNum('value', 'Segundos', 10, 1, 0),
  ]),
  cd('world.timeOfDay', 'scene', 'Hora del día en el mundo (0-24)', ['hora', 'dia', 'noche', 'ciclo solar'], [
    pOp('operator', 'Operador', '>='),
    pNum('value', 'Hora (0-24)', 18, 0.5, 0, 24),
  ]),
  cd('time.dayOfWeek', 'scene', 'Día de la semana', ['dia semana', 'calendario', 'fecha'], [
    pSel('value', 'Día', [
      { value: '1', label: 'Lunes (1)' },
      { value: '2', label: 'Martes (2)' },
      { value: '3', label: 'Miércoles (3)' },
      { value: '4', label: 'Jueves (4)' },
      { value: '5', label: 'Viernes (5)' },
      { value: '6', label: 'Sábado (6)' },
      { value: '0', label: 'Domingo (0)' },
    ]),
  ]),
  cd('game.difficulty', 'scene', 'La dificultad actual es...', ['dificultad', 'facil', 'normal', 'dificil'], [
    pSel('value', 'Dificultad', [
      { value: 'easy', label: 'Fácil' },
      { value: 'normal', label: 'Normal' },
      { value: 'hard', label: 'Difícil' },
      { value: 'insane', label: 'Pesadilla' },
    ]),
  ]),

  // Entrada y dispositivo
  cd('input.notHeld', 'input', 'Tecla NO está presionada', ['no pulsada', 'soltada', 'tecla libre'], [pKey()]),
  cd('gamepad.buttonHeld', 'input', 'Botón de mando mantenido', ['mando', 'boton mando', 'gamepad'], [
    pNum('button', 'Índice botón', 0, 1, 0, 15),
  ]),
  cd('gamepad.axisCompare', 'input', 'Eje/palanca de mando supera umbral', ['palanca', 'joystick', 'eje'], [
    pNum('axis', 'Eje (0-3)', 0, 1, 0, 3),
    pOp('operator', 'Operador', '>'),
    pNum('value', 'Valor (-1 a 1)', 0.5, 0.1, -1, 1),
  ]),
  cd('mouse.positionCompare', 'input', 'Posición del cursor (X o Y)', ['posicion cursor', 'raton x', 'raton y'], [
    pSel('property', 'Eje', [
      { value: 'x', label: 'Cursor X' },
      { value: 'y', label: 'Cursor Y' },
    ]),
    pOp(),
    pNum('value', 'Coordenada', 640),
  ]),
  cd('mouse.over', 'input', 'El cursor está encima del objeto', ['hover', 'encima objeto', 'cursor sobre'], [pObj()]),
  cd('device.is', 'input', 'Tipo de dispositivo (Móvil / PC / Táctil)', ['movil', 'pc', 'tactil', 'dispositivo'], [
    pSel('value', 'Dispositivo', [
      { value: 'pc', label: 'PC / Escritorio' },
      { value: 'mobile', label: 'Móvil / Tablet' },
      { value: 'touch', label: 'Pantalla Táctil' },
    ]),
  ]),
  cd('device.orientation', 'input', 'Orientación de pantalla (Horizontal/Vertical)', ['orientacion', 'horizontal', 'vertical', 'landscape', 'portrait'], [
    pSel('value', 'Orientación', [
      { value: 'landscape', label: 'Horizontal (Landscape)' },
      { value: 'portrait', label: 'Vertical (Portrait)' },
    ]),
  ]),
  cd('i18n.localeIs', 'ui', 'El idioma actual es...', ['idioma', 'espanol', 'ingles', 'locale'], [
    pSel('value', 'Idioma', [
      { value: 'es', label: 'Español (es)' },
      { value: 'en', label: 'Inglés (en)' },
      { value: 'pt', label: 'Portugués (pt)' },
    ]),
  ]),
  cd('portal.is', 'platform', 'Portal web actual (Poki / CrazyGames / GamePix / Standalone)', ['portal', 'poki', 'crazygames', 'gamepix', 'playboost'], [
    pSel('value', 'Portal', [
      { value: 'standalone', label: 'Independiente / Navegador' },
      { value: 'poki', label: 'Poki' },
      { value: 'crazygames', label: 'CrazyGames' },
      { value: 'playgama', label: 'Playgama' },
      { value: 'gamepix', label: 'GamePix' },
      { value: 'playboost', label: 'Playboost' },
      { value: 'yandex', label: 'Yandex Games' },
      { value: 'gamedistribution', label: 'GameDistribution' },
    ]),
  ]),

  // Inventario y misiones
  cd('inventory.hasItem', 'inventory', 'Tiene objeto en inventario (cantidad >= N)', ['tiene item', 'mochila', 'llave', 'inventario'], [
    pStr('itemId', 'ID del objeto', 'llave'),
    pNum('value', 'Cantidad mínima', 1, 1, 1),
  ]),
  cd('inventory.isEquipped', 'inventory', 'Objeto está equipado actualmente', ['equipado', 'arma puesta', 'escudo'], [
    pStr('itemId', 'ID del objeto', 'espada'),
  ]),
  cd('quest.stateIs', 'ui', 'Estado de misión es...', ['mision', 'quest', 'completada', 'activa'], [
    pStr('questId', 'ID de misión', 'mision_1'),
    pSel('value', 'Estado', [
      { value: 'not_started', label: 'No iniciada' },
      { value: 'active', label: 'Activa' },
      { value: 'completed', label: 'Completada' },
      { value: 'failed', label: 'Fallida' },
    ]),
  ]),
  cd('story.flagActive', 'ui', 'Bandera/evento de historia está activo', ['historia', 'flag', 'narrativa', 'evento'], [
    pStr('flag', 'Nombre de bandera', 'hablo_con_alcalde'),
  ]),

  // Audio
  cd('audio.isPlaying', 'audio', 'Hay audio/música reproduciéndose', ['sonando', 'musica activa', 'audio'], [
    pSel('channel', 'Canal', [
      { value: 'music', label: 'Música' },
      { value: 'sfx', label: 'Efectos (SFX)' },
      { value: 'any', label: 'Cualquiera' },
    ]),
  ]),

  // Red
  cd('net.isHost', 'platform', 'Es el anfitrión (Host) de la partida', ['host', 'servidor', 'autoridad']),
  cd('net.playerCount', 'platform', 'Cantidad de jugadores conectados', ['jugadores', 'sala', 'multiplayer'], [
    pOp('operator', 'Operador', '>='),
    pNum('value', 'Jugadores', 2, 1, 0),
  ]),
  cd('net.playerConnected', 'platform', 'Está conectado a una sala multijugador', ['conectado', 'online', 'sala']),
];

const ACTION_LIST: ActionSchemaDef[] = [
  // Existentes (55)
  ac('variable.add', 'variables', 'Sumar a variable', ['sumar', 'puntos', 'incrementar', 'variable'], [
    pVar(),
    pStr('amount', 'Cantidad o fórmula', '10'),
  ]),
  ac('variable.set', 'variables', 'Asignar valor a variable', ['asignar', 'fijar', 'establecer', 'variable'], [
    pVar(),
    pStr('value', 'Valor o expresión', '0'),
  ]),
  ac('audio.beep', 'audio', 'Reproducir sonido sintetizado', ['beep', 'sonido', 'retro', 'sfx'], [
    { key: 'preset', label: 'Efecto', kind: 'preset', defaultValue: 'coin' },
    pNum('volume', 'Volumen', 1, 0.1, 0, 2),
    pNum('pitch', 'Tono (Pitch)', 1, 0.1, 0.25, 3),
  ]),
  ac('audio.play', 'audio', 'Reproducir archivo de audio', ['audio', 'sonido', 'mp3', 'wav'], [
    { key: 'assetId', label: 'Archivo de audio', kind: 'audio' },
    pNum('volume', 'Volumen', 1, 0.1, 0, 2),
    pBool('loop', 'Repetir (Loop)', false),
  ]),
  ac('audio.setVolume', 'audio', 'Ajustar volumen de canal', ['volumen', 'sonido', 'silenciar'], [
    pSel('channel', 'Canal', [
      { value: 'master', label: 'Maestro' },
      { value: 'music', label: 'Música' },
      { value: 'sfx', label: 'Efectos (SFX)' },
      { value: 'ui', label: 'Interfaz (UI)' },
    ]),
    pNum('volume', 'Volumen (0-1)', 0.8, 0.05, 0, 1),
  ]),
  ac('audio.stopAll', 'audio', 'Detener todos los sonidos', ['parar audio', 'silenciar']),
  ac('music.play', 'audio', 'Reproducir música de fondo', ['musica', 'bgm', 'cancion', 'pista'], [
    { key: 'assetId', label: 'Pista musical', kind: 'audio' },
    pNum('volume', 'Volumen', 0.8, 0.05, 0, 1.5),
    pBool('loop', 'En bucle', true),
  ]),
  ac('music.stop', 'audio', 'Detener música de fondo', ['parar musica', 'stop bgm']),
  ac('object.destroy', 'objects', 'Destruir / eliminar objeto', ['destruir', 'eliminar', 'borrar', 'morir'], [pObj()]),
  ac('object.show', 'objects', 'Mostrar objeto (desocultar)', ['mostrar', 'aparecer', 'visible'], [pObj()]),
  ac('object.hide', 'objects', 'Ocultar objeto', ['ocultar', 'esconder', 'invisible'], [pObj()]),
  ac('object.move', 'movement', 'Mover objeto (dx, dy, dz)', ['mover', 'desplazar', 'trasladar'], [
    pObj(),
    pNum('dx', 'Delta X', 0, 5),
    pNum('dy', 'Delta Y', 0, 5),
    pNum('dz', 'Delta Z (3D)', 0, 1),
  ]),
  ac('object.teleport', 'movement', 'Teletransportar objeto a posición', ['teletransportar', 'mover a', 'checkpoint', 'respawn'], [
    pObj(),
    pNum('x', 'Posición X', 0),
    pNum('y', 'Posición Y', 0),
    pNum('z', 'Posición Z (3D)', 0),
    pBool('toCheckpoint', 'Ir al Checkpoint', false),
  ]),
  ac('object.spawn', 'objects', 'Clonar / generar objeto existente', ['generar', 'clonar', 'spawn', 'disparar'], [
    pObj('target', 'Objeto plantilla'),
    pObj('atObjectId', 'En posición de'),
    pNum('x', 'X (si no hay ancla)', 640),
    pNum('y', 'Y (si no hay ancla)', 360),
    pNum('offsetX', 'Offset X', 0),
    pNum('offsetY', 'Offset Y', 0),
  ]),
  ac('object.setProperty', 'objects', 'Modificar propiedad de objeto', ['propiedad', 'opacidad', 'rotacion', 'escala', 'texto'], [
    pObj(),
    pSel('property', 'Propiedad', [
      { value: 'opacity', label: 'Opacidad (0-1)' },
      { value: 'x', label: 'Posición X' },
      { value: 'y', label: 'Posición Y' },
      { value: 'z', label: 'Posición Z (3D)' },
      { value: 'rotation', label: 'Rotación' },
      { value: 'scaleX', label: 'Escala X' },
      { value: 'scaleY', label: 'Escala Y' },
      { value: 'color', label: 'Color' },
      { value: 'text', label: 'Texto' },
      { value: 'flipX', label: 'Voltear X' },
    ]),
    pStr('value', 'Nuevo valor', '1'),
  ]),
  ac('object.rotateToward', 'objects', 'Rotar mirando hacia otro objeto', ['rotar', 'apuntar', 'mirar', 'orientar'], [
    pObj('target', 'Objeto'),
    pObj('lookAtTarget', 'Mirar hacia'),
  ]),
  ac('object.flash', 'camera', 'Destello de color en objeto o pantalla', ['destello', 'flash', 'parpadeo', 'golpe'], [
    pObj('target', 'Objeto (vacío = pantalla)'),
    pColor('color', 'Color', '#ffffff'),
    pNum('duration', 'Duración (s)', 0.18, 0.05, 0.05),
  ]),
  ac('component.toggle', 'objects', 'Activar / desactivar comportamiento', ['componente', 'comportamiento', 'activar', 'desactivar'], [
    pObj(),
    pStr('componentType', 'Tipo de comportamiento', 'patrol'),
    pSel('enabled', 'Modo', [
      { value: 'true', label: 'Activar' },
      { value: 'false', label: 'Desactivar' },
      { value: 'toggle', label: 'Alternar' },
    ]),
  ]),
  ac('physics.impulse', 'movement', 'Aplicar impulso físico instantáneo', ['impulso', 'salto', 'empujar', 'fisica'], [
    pObj(),
    pNum('ix', 'Impulso X', 0),
    pNum('iy', 'Impulso Y', -350),
    pNum('iz', 'Impulso Z (3D)', 0),
  ]),
  ac('physics.force', 'movement', 'Aplicar fuerza física continua', ['fuerza', 'viento', 'gravedad', 'empuje'], [
    pObj(),
    pNum('fx', 'Fuerza X', 0),
    pNum('fy', 'Fuerza Y', 0),
    pNum('fz', 'Fuerza Z (3D)', 0),
  ]),
  ac('physics.setVelocity', 'movement', 'Fijar velocidad directa (vx, vy, vz)', ['velocidad', 'mover', 'detener'], [
    pObj(),
    pNum('vx', 'Velocidad X', 0),
    pNum('vy', 'Velocidad Y', 0),
    pNum('vz', 'Velocidad Z (3D)', 0),
  ]),
  ac('health.damage', 'combat', 'Aplicar daño de salud', ['danar', 'golpear', 'quitar vida', 'dano'], [
    pObj(),
    pNum('amount', 'Daño', 15, 1, 0),
    pNum('invulnerability', 'Invulnerabilidad (s)', 0.35, 0.05, 0),
  ]),
  ac('health.heal', 'combat', 'Curar salud del objeto', ['curar', 'vida', 'pocion', 'sanar'], [
    pObj(),
    pNum('amount', 'Curación', 25, 1, 0),
  ]),
  ac('animation.play', 'objects', 'Reproducir clip de animación 2D', ['animacion', 'clip', 'caminar', 'atacar'], [
    pObj(),
    pStr('clip', 'Nombre del clip', 'walk'),
  ]),
  ac('tween.play', 'objects', 'Reproducir pista Tween', ['tween', 'animar', 'transicion'], [
    pObj(),
    pStr('trackName', 'Nombre de pista (opcional)', ''),
  ]),
  ac('state.set', 'flow', 'Cambiar estado lógico (FSM) del objeto', ['estado', 'fsm', 'fase'], [
    pObj(),
    pStr('state', 'Nuevo estado', 'idle'),
  ]),
  ac('scene.load', 'scene', 'Cargar otra escena / nivel', ['escena', 'nivel', 'cambiar pantalla', 'ir a'], [
    { key: 'sceneId', label: 'Escena destino', kind: 'scene' },
  ]),
  ac('scene.overlay', 'scene', 'Abrir escena superpuesta (Pausa/Tienda/HUD)', ['overlay', 'superponer', 'pausa', 'tienda', 'menu'], [
    { key: 'sceneId', label: 'Escena overlay', kind: 'scene' },
  ]),
  ac('scene.pop', 'scene', 'Cerrar escena superpuesta actual', ['cerrar overlay', 'volver']),
  ac('scene.restart', 'scene', 'Reiniciar escena actual', ['reiniciar', 'reintentar', 'restart']),
  ac('scene.nextLevel', 'scene', 'Pasar al siguiente nivel', ['siguiente nivel', 'avanzar', 'meta']),
  ac('scene.pause', 'scene', 'Pausar / reanudar juego', ['pausar', 'pausa', 'detener']),
  ac('checkpoint.save', 'scene', 'Guardar posición de Checkpoint', ['checkpoint', 'bandera', 'punto control'], [pObj()]),
  ac('prefab.spawn', 'objects', 'Generar instancia de Prefab', ['prefab', 'spawn', 'crear enemigo', 'instancia'], [
    { key: 'prefabId', label: 'Prefab', kind: 'prefab' },
    pObj('atObjectId', 'En posición de'),
    pNum('x', 'X', 640),
    pNum('y', 'Y', 360),
    pNum('offsetX', 'Offset X', 0),
    pNum('offsetY', 'Offset Y', 0),
  ]),
  ac('camera.shake', 'camera', 'Sacudir cámara', ['sacudida', 'shake', 'temblor', 'explosion'], [
    pNum('intensity', 'Intensidad', 8, 1, 1, 60),
    pNum('duration', 'Duración (s)', 0.25, 0.05, 0.05, 5),
  ]),
  ac('particles.burst', 'camera', 'Emitir ráfaga de partículas simples', ['particulas', 'chispas', 'efecto'], [
    pObj(),
    pColor('color', 'Color', '#34d399'),
    pNum('count', 'Cantidad', 14, 1, 1, 64),
  ]),
  ac('particles.emit', 'camera', 'Emitir partículas avanzadas por preset', ['particulas', 'explosion', 'fuego', 'humo', 'magia'], [
    pObj(),
    pSel('preset', 'Preset', [
      { value: 'explosion', label: 'Explosión' },
      { value: 'fire', label: 'Fuego' },
      { value: 'smoke', label: 'Humo' },
      { value: 'sparks', label: 'Chispas' },
      { value: 'magic', label: 'Magia' },
      { value: 'dust', label: 'Polvo' },
      { value: 'rain', label: 'Lluvia' },
      { value: 'snow', label: 'Nieve' },
    ]),
    pColor('color', 'Color', '#fde047'),
    pNum('count', 'Cantidad', 18, 1, 1, 64),
  ]),
  ac('storage.save', 'platform', 'Guardar variable en almacenamiento local', ['guardar variable', 'persistencia'], [pVar()]),
  ac('storage.load', 'platform', 'Cargar variable desde almacenamiento local', ['cargar variable', 'persistencia'], [pVar()]),
  ac('leaderboard.submit', 'platform', 'Enviar puntuación al Ranking', ['ranking', 'tabla', 'record', 'highscore'], [
    pVar('variable', 'Variable puntos'),
    pStr('playerName', 'Nombre jugador', 'Jugador'),
  ]),
  ac('event.emit', 'flow', 'Emitir evento personalizado', ['emitir evento', 'disparar', 'senal'], [
    pStr('eventName', 'Nombre del evento', 'evento_1'),
  ]),
  ac('script.call', 'flow', 'Ejecutar función de Script JS', ['script', 'funcion js'], [
    { key: 'scriptId', label: 'Script', kind: 'script' },
    pStr('fnName', 'Función', 'onCustom'),
  ]),
  ac('ui.openInterface', 'ui', 'Abrir Interfaz HTML/CSS', ['abrir interfaz', 'widget', 'menu'], [pStr('target', 'ID o nombre interfaz')]),
  ac('ui.closeInterface', 'ui', 'Cerrar Interfaz HTML/CSS', ['cerrar interfaz', 'widget'], [pStr('target', 'ID o nombre interfaz')]),
  ac('ui.toggleInterface', 'ui', 'Alternar Interfaz HTML/CSS', ['alternar interfaz', 'mostrar menu'], [pStr('target', 'ID o nombre interfaz')]),
  ac('camera.switch', 'camera', 'Cambiar Cámara 3D activa', ['camara 3d', 'cambiar camara'], [
    pObj('target', 'Cámara 3D'),
    pNum('duration', 'Transición (s)', 0.6, 0.1, 0),
  ]),
  ac('anim3d.setState', 'objects', 'Cambiar estado de animación 3D', ['animacion 3d', 'clip 3d', 'esqueleto'], [
    pObj(),
    pStr('state', 'Estado / Clip', 'Idle'),
  ]),
  ac('vfx.emit', 'camera', 'Emitir ráfaga VFX 3D/GPU', ['vfx', 'particulas 3d', 'efecto'], [
    pObj(),
    pStr('preset', 'Preset', 'sparks'),
    pNum('count', 'Cantidad', 20, 1, 1, 100),
  ]),
  ac('ai.chase', 'combat', 'IA: Perseguir a un objetivo', ['perseguir', 'seguir', 'cazar', 'enemigo'], [
    pObj('target', 'Agente IA'),
    pObj('chaseTarget', 'Objetivo'),
    pNum('speed', 'Velocidad', 135),
  ]),
  ac('ai.moveTo', 'combat', 'IA: Mover agente a coordenada', ['mover ia', 'ir a punto', 'navegar'], [
    pObj('target', 'Agente IA'),
    pNum('x', 'Destino X', 0),
    pNum('y', 'Destino Y', 0),
    pNum('z', 'Destino Z (3D)', 0),
    pNum('speed', 'Velocidad', 120),
  ]),
  ac('ai.stop', 'combat', 'IA: Detener agente', ['parar ia', 'detener enemigo'], [pObj('target', 'Agente IA')]),
  ac('dialogue.start', 'ui', 'Iniciar diálogo narrativo', ['dialogo', 'conversacion', 'npc', 'historia'], [
    pStr('dialogueId', 'ID del diálogo', 'dlg_1'),
  ]),
  ac('i18n.setLocale', 'ui', 'Cambiar idioma activo del juego', ['idioma', 'espanol', 'ingles', 'traducir'], [
    pSel('locale', 'Idioma', [
      { value: 'es', label: 'Español' },
      { value: 'en', label: 'Inglés' },
      { value: 'pt', label: 'Portugués' },
    ]),
  ]),
  ac('vehicle.enterExit', 'movement', 'Subir / bajar del vehículo', ['vehiculo', 'conducir', 'montar', 'bajar'], [
    pObj('actorId', 'Conductor'),
    pObj('vehicleId', 'Vehículo'),
  ]),
  ac('wait', 'flow', 'Esperar N segundos antes de continuar', ['esperar', 'delay', 'pausa', 'temporizador'], [
    pNum('seconds', 'Segundos', 0.5, 0.1, 0.01),
  ]),

  // Flujo y estructura de reglas (A)
  ac('flow.ifElse', 'flow', 'Si se cumple ... Entonces ... Si no ... (If / Else)', ['si', 'sino', 'if', 'else', 'rama', 'condicion'], [], {
    hasChildren: true,
    hasElseChildren: true,
    hasCondition: true,
  }),
  ac('flow.loopCount', 'flow', 'Repetir N veces (Bucle)', ['repetir', 'bucle', 'veces', 'for', 'loop'], [
    pNum('count', 'Repeticiones', 5, 1, 1, 500),
    pStr('indexVar', 'Guardar índice en (opcional)', '$local.i'),
  ], { hasChildren: true }),
  ac('flow.loopWhile', 'flow', 'Repetir mientras se cumpla condición (While)', ['mientras', 'while', 'bucle condicional'], [
    pNum('maxIterations', 'Límite seguro de pasos', 64, 1, 1, 500),
  ], { hasChildren: true, hasCondition: true }),
  ac('flow.forEach', 'flow', 'PARA CADA objeto (etiqueta / grupo / área)', ['para cada', 'foreach', 'todos los enemigos', 'grupo', 'etiqueta'], [
    pStr('tag', 'Etiqueta (o vacío = todos)', 'Enemy'),
    pObj('areaObjectId', 'Solo dentro de área (opcional)'),
    pStr('itemVar', 'Variable de referencia', '$item'),
  ], { hasChildren: true }),
  ac('flow.parallel', 'flow', 'Ejecutar acciones en PARALELO simultáneamente', ['paralelo', 'a la vez', 'simultaneo'], [], { hasChildren: true }),
  ac('flow.sequence', 'flow', 'Ejecutar acciones en SECUENCIA con esperas', ['secuencia', 'orden', 'paso a paso'], [], { hasChildren: true }),
  ac('rule.setEnabled', 'flow', 'Activar o desactivar otra regla', ['activar regla', 'desactivar regla', 'habilitar'], [
    pStr('ruleName', 'Nombre o ID de la regla', ''),
    pSel('enabled', 'Estado', [
      { value: 'true', label: 'Activar' },
      { value: 'false', label: 'Desactivar' },
      { value: 'toggle', label: 'Alternar' },
    ]),
  ]),
  ac('rule.call', 'flow', 'Llamar a otra regla como Subrutina con parámetros', ['llamar regla', 'subrutina', 'funcion', 'reutilizar'], [
    pStr('ruleName', 'Nombre de subrutina', 'mi_subrutina'),
    pStr('arg0', 'Parámetro 1 ($param.0 / arg0)', ''),
    pStr('arg1', 'Parámetro 2 ($param.1 / arg1)', ''),
  ]),

  // Variables, listas, tablas, vectores y fórmulas
  ac('variable.subtract', 'variables', 'Restar a variable', ['restar', 'quitar', 'disminuir'], [pVar(), pStr('amount', 'Cantidad', '1')]),
  ac('variable.multiply', 'variables', 'Multiplicar variable', ['multiplicar', 'por', 'producto'], [pVar(), pStr('amount', 'Factor', '2')]),
  ac('variable.divide', 'variables', 'Dividir variable', ['dividir', 'entre', 'cociente'], [pVar(), pStr('amount', 'Divisor', '2')]),
  ac('variable.modulo', 'variables', 'Módulo / resto de división (%)', ['modulo', 'resto', 'par', 'ciclo'], [pVar(), pStr('amount', 'Divisor', '2')]),
  ac('variable.random', 'variables', 'Asignar número aleatorio entre A y B', ['aleatorio', 'dado', 'random', 'azar'], [
    pVar(),
    pNum('min', 'Mínimo', 1),
    pNum('max', 'Máximo', 6),
    pBool('integer', 'Entero', true),
  ]),
  ac('variable.clamp', 'variables', 'Limitar variable entre Mín y Máx (Clamp)', ['limitar', 'clamp', 'tope', 'minimo', 'maximo'], [
    pVar(),
    pNum('min', 'Mínimo', 0),
    pNum('max', 'Máximo', 100),
  ]),
  ac('variable.round', 'variables', 'Redondear variable (normal / arriba / abajo)', ['redondear', 'entero', 'floor', 'ceil'], [
    pVar(),
    pSel('mode', 'Modo', [
      { value: 'round', label: 'Más cercano' },
      { value: 'floor', label: 'Hacia abajo' },
      { value: 'ceil', label: 'Hacia arriba' },
    ]),
  ]),
  ac('variable.toggle', 'variables', 'Alternar variable booleana (true/false)', ['alternar', 'toggle', 'interruptor'], [pVar()]),
  ac('variable.joinText', 'variables', 'Unir texto / concatenar en variable', ['unir texto', 'concatenar', 'string', 'mensaje'], [
    pVar(),
    pStr('left', 'Parte A', 'Puntos: '),
    pStr('right', 'Parte B (o {var})', '{puntos}'),
  ]),
  ac('variable.reset', 'variables', 'Restablecer variable a su valor inicial', ['reiniciar variable', 'reset'], [pVar()]),
  ac('variable.convert', 'variables', 'Convertir variable (Número / Texto / Booleano)', ['convertir', 'tipo', 'parsear'], [
    pVar(),
    pSel('toType', 'Convertir a', [
      { value: 'number', label: 'Número' },
      { value: 'string', label: 'Texto' },
      { value: 'boolean', label: 'Booleano' },
    ]),
  ]),
  ac('variable.formula', 'variables', 'Calcular fórmula matemática en variable', ['formula', 'matematica', 'expresion', 'calcular'], [
    pVar(),
    pStr('formula', 'Fórmula (ej. clamp(puntos * 1.5, 0, 999))', 'puntos + 10'),
  ]),
  ac('list.add', 'variables', 'Añadir elemento a una lista', ['lista agregar', 'push', 'anadir'], [
    pVar('variable', 'Lista'),
    pStr('value', 'Elemento / expresión', ''),
  ]),
  ac('list.remove', 'variables', 'Quitar elemento de una lista', ['lista quitar', 'eliminar elemento'], [
    pVar('variable', 'Lista'),
    pNum('index', 'Índice (o vacío por valor)', 0),
    pStr('value', 'O por valor exacto', ''),
  ]),
  ac('list.set', 'variables', 'Modificar elemento en posición N de lista', ['lista editar', 'indice'], [
    pVar('variable', 'Lista'),
    pNum('index', 'Índice', 0, 1, 0),
    pStr('value', 'Nuevo valor', ''),
  ]),
  ac('list.get', 'variables', 'Leer elemento N de lista en variable', ['leer lista', 'obtener elemento'], [
    pVar('variable', 'Lista'),
    pNum('index', 'Índice', 0, 1, 0),
    pVar('outputVar', 'Guardar en variable', 'temp'),
  ]),
  ac('list.sort', 'variables', 'Ordenar elementos de una lista', ['ordenar lista', 'sort'], [
    pVar('variable', 'Lista'),
    pBool('descending', 'Descendente', false),
  ]),
  ac('list.shuffle', 'variables', 'Barajar / mezclar lista aleatoriamente', ['barajar', 'cartas', 'mezclar', 'shuffle'], [
    pVar('variable', 'Lista'),
  ]),
  ac('list.find', 'variables', 'Buscar índice de elemento en lista', ['buscar lista', 'indice'], [
    pVar('variable', 'Lista'),
    pStr('value', 'Valor buscado', ''),
    pVar('outputVar', 'Guardar índice en', 'indiceEncontrado'),
  ]),
  ac('list.clear', 'variables', 'Vaciar todos los elementos de una lista', ['vaciar lista', 'limpiar array'], [
    pVar('variable', 'Lista'),
  ]),
  ac('table.readRow', 'variables', 'Leer celda/fila de tabla hacia variable', ['leer tabla', 'bd', 'rpg stats'], [
    pVar('tableName', 'Tabla'),
    pNum('rowIndex', 'Fila N°', 0, 1, 0),
    pStr('column', 'Columna', 'nombre'),
    pVar('outputVar', 'Guardar en variable', 'valorCelda'),
  ]),
  ac('table.writeRow', 'variables', 'Escribir valor en fila y columna de tabla', ['escribir tabla', 'guardar dato'], [
    pVar('tableName', 'Tabla'),
    pNum('rowIndex', 'Fila N°', 0, 1, 0),
    pStr('column', 'Columna', 'nombre'),
    pStr('value', 'Nuevo valor', ''),
  ]),
  ac('table.findRow', 'variables', 'Buscar fila en tabla y guardar su índice', ['buscar fila', 'tabla', 'consulta'], [
    pVar('tableName', 'Tabla'),
    pStr('column', 'Columna', 'id'),
    pStr('value', 'Valor buscado', ''),
    pVar('outputVar', 'Guardar índice en', 'filaEncontrada'),
  ]),
  ac('table.addRow', 'variables', 'Agregar nueva fila a tabla', ['agregar fila', 'nueva fila', 'tabla'], [
    pVar('tableName', 'Tabla'),
    pStr('rowJson', 'JSON fila (ej. {"id":"espada","ataque":25})', '{}'),
  ]),
  ac('vector.set', 'variables', 'Asignar Vector (X, Y, Z)', ['vector', 'coordenada', 'direccion'], [
    pVar('variable', 'Variable vector'),
    pNum('x', 'X', 0),
    pNum('y', 'Y', 0),
    pNum('z', 'Z', 0),
  ]),
  ac('vector.add', 'variables', 'Sumar desplazamiento a Vector (X, Y, Z)', ['sumar vector', 'desplazar vector'], [
    pVar('variable', 'Variable vector'),
    pNum('dx', 'Delta X', 0),
    pNum('dy', 'Delta Y', 0),
    pNum('dz', 'Delta Z', 0),
  ]),
  ac('localVar.set', 'flow', 'Asignar variable LOCAL de esta regla', ['variable local', 'temporal', '$local'], [
    pStr('variable', 'Nombre local (sin $local.)', 'temp'),
    pStr('value', 'Valor o expresión', '0'),
  ]),

  // Objetos avanzados
  ac('object.spawnInArea', 'objects', 'Generar objeto en área aleatoria', ['spawn area', 'aleatorio', 'oleada'], [
    pObj('target', 'Objeto plantilla'),
    pNum('minX', 'X mín', 100),
    pNum('maxX', 'X máx', 1180),
    pNum('minY', 'Y mín', 100),
    pNum('maxY', 'Y máx', 620),
  ]),
  ac('object.destroyByTag', 'objects', 'Destruir todos los objetos con etiqueta', ['limpiar enemigos', 'destruir todos', 'bomba'], [
    pStr('tag', 'Etiqueta', 'Enemy'),
  ]),
  ac('object.addTag', 'objects', 'Añadir etiqueta a objeto', ['poner etiqueta', 'tag'], [pObj(), pStr('tag', 'Etiqueta', 'Alertado')]),
  ac('object.removeTag', 'objects', 'Quitar etiqueta a objeto', ['quitar etiqueta', 'tag'], [pObj(), pStr('tag', 'Etiqueta', 'Alertado')]),
  ac('object.setSprite', 'objects', 'Cambiar textura / apariencia del sprite', ['sprite', 'imagen', 'aspecto', 'skin'], [
    pObj(),
    pStr('assetId', 'ID de recurso imagen', ''),
    pColor('color', 'O tinte/color', '#ffffff'),
  ]),
  ac('object.flip', 'objects', 'Voltear objeto (horizontal o vertical)', ['voltear', 'espejo', 'flip'], [
    pObj(),
    pBool('flipX', 'Voltear X', true),
    pBool('flipY', 'Voltear Y', false),
  ]),
  ac('object.fade', 'objects', 'Desvanecer opacidad suavemente (Fade)', ['fade', 'desvanecer', 'transparencia', 'opacidad'], [
    pObj(),
    pNum('targetOpacity', 'Opacidad final (0-1)', 0, 0.1, 0, 1),
    pNum('duration', 'Duración (s)', 0.4, 0.1, 0.01),
  ]),
  ac('object.followPath', 'objects', 'Mover siguiendo ruta de puntos (Path)', ['ruta', 'camino', 'waypoints', 'path'], [
    pObj(),
    pStr('points', 'Puntos x,y separados por ;', '200,200;500,200;500,450'),
    pNum('speed', 'Velocidad', 140),
  ]),
  ac('object.smoothFollow', 'objects', 'Seguir suavemente a otro objeto (Lerp)', ['seguir suave', 'mascota', 'lerp', 'acompanar'], [
    pObj('target', 'Seguidor'),
    pObj('followTarget', 'Objetivo a seguir'),
    pNum('smoothing', 'Suavizado (0-1)', 0.12, 0.02, 0.01, 1),
    pNum('offsetX', 'Offset X', 0),
    pNum('offsetY', 'Offset Y', 0),
  ]),
  ac('object.orbit', 'objects', 'Orbitar alrededor de otro objeto', ['orbitar', 'escudo giratorio', 'satelite', 'circulo'], [
    pObj('target', 'Objeto satélite'),
    pObj('centerTarget', 'Centro de órbita'),
    pNum('radius', 'Radio', 90),
    pNum('speedDeg', 'Velocidad (°/s)', 140),
  ]),
  ac('object.bounce', 'movement', 'Rebotar contra superficie o dirección', ['rebotar', 'rebote', 'pong', 'pelota'], [
    pObj(),
    pBool('invertX', 'Invertir VX', true),
    pBool('invertY', 'Invertir VY', false),
    pNum('restitution', 'Elasticidad', 1, 0.1, 0.1, 2),
  ]),
  ac('object.setParent', 'objects', 'Anclar como hijo de otro objeto (Parent)', ['emparentar', 'anclar', 'adjuntar', 'hijo'], [
    pObj('target', 'Hijo'),
    pObj('parentTarget', 'Padre (vacío = soltar)'),
  ]),
  ac('object.setSolid', 'objects', 'Cambiar si el objeto es sólido', ['solido', 'colision', 'atravesar', 'fantasma'], [
    pObj(),
    pBool('solid', 'Es sólido', true),
  ]),
  ac('object.setLayer', 'objects', 'Cambiar capa de colisión del objeto', ['capa', 'layer', 'colision'], [
    pObj(),
    { key: 'layer', label: 'Nueva capa', kind: 'layer' },
  ]),
  ac('object.shake', 'objects', 'Sacudir solo un objeto específico', ['vibrar objeto', 'golpe', 'temblar'], [
    pObj(),
    pNum('intensity', 'Intensidad', 8, 1, 1, 60),
    pNum('duration', 'Duración (s)', 0.2, 0.05, 0.05),
  ]),
  ac('object.leaveTrail', 'camera', 'Activar/emitir estela tras el objeto', ['estela', 'trail', 'rastro', 'velocidad'], [
    pObj(),
    pColor('color', 'Color estela', '#38bdf8'),
    pBool('enabled', 'Activa', true),
  ]),

  // Física y tiempo
  ac('physics.setGravity', 'movement', 'Cambiar gravedad física', ['gravedad', 'espacio', 'flotar', 'invertir gravedad'], [
    pObj('target', 'Objeto (o vacío = global)'),
    pNum('gravityScale', 'Escala gravedad', 1, 0.1, -5, 5),
  ]),
  ac('physics.setMass', 'movement', 'Cambiar masa física del objeto', ['masa', 'peso', 'ligero', 'pesado'], [
    pObj(),
    pNum('mass', 'Masa', 1, 0.5, 0.05),
  ]),
  ac('physics.setFriction', 'movement', 'Cambiar fricción / deslizamiento (Hielo)', ['friccion', 'hielo', 'resbalar'], [
    pObj(),
    pNum('friction', 'Fricción (0-1)', 0.5, 0.05, 0, 2),
  ]),
  ac('physics.setRestitution', 'movement', 'Cambiar rebote / elasticidad', ['rebote', 'elasticidad', 'pelota'], [
    pObj(),
    pNum('restitution', 'Elasticidad (0-1.5)', 0.6, 0.1, 0, 1.5),
  ]),
  ac('physics.raycast', 'combat', 'Lanzar rayo (Raycast) y guardar si impacta', ['raycast', 'disparo laser', 'vision'], [
    pObj('target', 'Origen'),
    pNum('angleDeg', 'Ángulo (°)', 0),
    pNum('maxDist', 'Distancia máx', 400),
    pVar('hitVar', 'Guardar si impactó en', 'rayHit'),
  ]),
  ac('physics.explosion', 'combat', 'Explosión física (empuje radial + daño)', ['explosion', 'bomba', 'onda expansiva', 'granada'], [
    pObj('target', 'Centro (o X/Y)'),
    pNum('radius', 'Radio', 180),
    pNum('force', 'Fuerza empuje', 480),
    pNum('damage', 'Daño máximo', 40),
  ]),
  ac('physics.joint', 'movement', 'Conectar dos objetos con cuerda / resorte', ['cuerda', 'cadena', 'resorte', 'joint', 'gancho'], [
    pObj('target', 'Objeto A'),
    pObj('otherTarget', 'Objeto B'),
    pNum('length', 'Longitud máxima', 120),
  ]),
  ac('physics.freeze', 'movement', 'Congelar / descongelar movimiento físico', ['congelar', 'hielo', 'detener', 'freeze'], [
    pObj(),
    pBool('frozen', 'Congelado', true),
  ]),
  ac('time.setScale', 'scene', 'Cámara lenta / rápida (Time Scale)', ['camara lenta', 'slow motion', 'velocidad tiempo', 'bullet time'], [
    pNum('scale', 'Escala (0.2 = lento, 1 = normal)', 0.5, 0.1, 0.05, 4),
  ]),

  // Combate
  ac('combat.shoot', 'combat', 'Disparar proyectil hacia ángulo u objetivo', ['disparar', 'bala', 'proyectil', 'arma', 'canon'], [
    pObj('target', 'Tirador'),
    pObj('projectileTarget', 'Plantilla proyectil (opcional)'),
    pNum('speed', 'Velocidad bala', 420),
    pNum('damage', 'Daño', 20),
    pNum('angleDeg', 'Ángulo (°)', 0),
  ]),
  ac('combat.melee', 'combat', 'Ataque cuerpo a cuerpo en área frontal', ['espada', 'golpe', 'melee', 'corte', 'atacar'], [
    pObj('target', 'Atacante'),
    pNum('reach', 'Alcance', 70),
    pNum('damage', 'Daño', 25),
    pNum('knockback', 'Empuje', 220),
  ]),
  ac('combat.damageArea', 'combat', 'Dañar a todos en un área o etiqueta', ['area dano', 'veneno area', 'magia', 'aoe'], [
    pObj('target', 'Centro'),
    pNum('radius', 'Radio', 140),
    pNum('damage', 'Daño', 20),
    pStr('tag', 'Solo etiqueta (opcional)', 'Enemy'),
  ]),
  ac('combat.knockback', 'combat', 'Aplicar empuje de retroceso (Knockback)', ['retroceso', 'empuje', 'knockback', 'golpe'], [
    pObj('target', 'Víctima'),
    pObj('fromTarget', 'Desde atacante'),
    pNum('force', 'Fuerza', 320),
  ]),
  ac('combat.setInvulnerable', 'combat', 'Hacer invulnerable durante N segundos', ['invulnerable', 'escudo', 'inmune'], [
    pObj(),
    pNum('duration', 'Segundos', 2, 0.2, 0.1),
  ]),
  ac('combat.applyStatus', 'combat', 'Aplicar estado alterado (Veneno/Lento/Fuego/Aturdido)', ['veneno', 'quemar', 'lento', 'aturdir', 'buff', 'debuff'], [
    pObj(),
    pSel('status', 'Estado', [
      { value: 'poison', label: 'Veneno (daño continuo)' },
      { value: 'burn', label: 'Quemadura (daño rápido)' },
      { value: 'slow', label: 'Ralentizado' },
      { value: 'stun', label: 'Aturdido' },
      { value: 'haste', label: 'Prisa / Velocidad' },
      { value: 'shield', label: 'Escudo' },
    ]),
    pNum('duration', 'Duración (s)', 4, 0.5, 0.2),
  ]),
  ac('health.setMax', 'combat', 'Cambiar salud máxima del objeto', ['vida maxima', 'subir nivel', 'corazones'], [
    pObj(),
    pNum('maxHealth', 'Salud máxima', 150, 10, 1),
    pBool('healToFull', 'Rellenar salud', true),
  ]),
  ac('health.revive', 'combat', 'Revivir objeto con salud completa', ['revivir', 'resucitar', 'segunda oportunidad'], [
    pObj(),
    pNum('healthPct', 'Salud (%)', 100, 10, 1, 100),
  ]),
  ac('combat.dropLoot', 'inventory', 'Soltar botín / recompensa al morir', ['botin', 'loot', 'drop', 'cofre', 'recompensa'], [
    pObj('target', 'Origen del drop'),
    pStr('itemId', 'ID de ítem', 'moneda'),
    pNum('amount', 'Cantidad', 1, 1, 1),
  ]),

  // IA
  ac('ai.patrol', 'combat', 'IA: Patrullar entre origen y distancia', ['patrullar', 'guardia', 'ida y vuelta'], [
    pObj('target', 'Agente'),
    pNum('distance', 'Distancia', 150),
    pNum('speed', 'Velocidad', 95),
  ]),
  ac('ai.flee', 'combat', 'IA: Huir de una amenaza', ['huir', 'escapar', 'miedo', 'cobarde'], [
    pObj('target', 'Agente'),
    pObj('threatTarget', 'Amenaza'),
    pNum('speed', 'Velocidad huida', 140),
  ]),
  ac('ai.wander', 'combat', 'IA: Merodear aleatoriamente', ['merodear', 'pasear', 'aldeano', 'animal'], [
    pObj('target', 'Agente'),
    pNum('speed', 'Velocidad', 65),
  ]),
  ac('ai.lookAt', 'combat', 'IA: Girar para mirar a un objetivo', ['mirar', 'girar', 'vigilar'], [
    pObj('target', 'Agente'),
    pObj('lookTarget', 'Objetivo'),
  ]),
  ac('ai.attackInRange', 'combat', 'IA: Atacar si objetivo está en rango', ['atacar rango', 'jefe', 'torreta'], [
    pObj('target', 'Atacante'),
    pObj('victimTarget', 'Víctima'),
    pNum('range', 'Rango', 120),
    pNum('damage', 'Daño', 12),
  ]),
  ac('object.findNearest', 'combat', 'Buscar el objeto más cercano con etiqueta', ['mas cercano', 'auto apuntar', 'radar'], [
    pObj('target', 'Desde objeto'),
    pStr('tag', 'Etiqueta buscada', 'Enemy'),
    pVar('outputVar', 'Guardar ID en variable', 'objetivoCercano'),
  ]),
  ac('ai.setVision', 'combat', 'Configurar cono/alcance de visión de IA', ['cono vision', 'alcance', 'sigilo'], [
    pObj('target', 'Agente IA'),
    pNum('range', 'Alcance', 280),
    pNum('fovDeg', 'Ángulo FOV (°)', 120, 5, 10, 360),
  ]),
  ac('ai.flock', 'combat', 'IA: Comportamiento de enjambre / bandada', ['enjambre', 'bandada', 'zombis', 'flock'], [
    pStr('tag', 'Etiqueta del grupo', 'Enemy'),
    pObj('target', 'Objetivo común'),
    pNum('speed', 'Velocidad', 105),
  ]),
  ac('ai.alertAllies', 'combat', 'IA: Alertar a aliados cercanos', ['alertar aliados', 'alarma', 'sigilo', 'refuerzos'], [
    pObj('target', 'Centinela'),
    pNum('radius', 'Radio de alerta', 260),
    pStr('tag', 'Etiqueta aliados', 'Enemy'),
  ]),

  // Cámara y pantalla
  ac('camera.follow', 'camera', 'Hacer que la cámara siga a un objeto', ['camara seguir', 'enfocar jugador'], [pObj()]),
  ac('camera.zoom', 'camera', 'Cambiar nivel de Zoom de la cámara', ['zoom', 'acercar', 'alejar', 'lupa'], [
    pNum('zoom', 'Zoom (1 = normal, 2 = cerca)', 1.25, 0.1, 0.25, 4),
  ]),
  ac('camera.moveTo', 'camera', 'Mover cámara a coordenada (cinemática)', ['mover camara', 'paneo', 'enfocar'], [
    pNum('x', 'X', 640),
    pNum('y', 'Y', 360),
    pNum('z', 'Z (3D)', 10),
  ]),
  ac('camera.setBounds', 'camera', 'Limitar movimiento de cámara a rectángulo', ['limites camara', 'bordes', 'mapa'], [
    pNum('minX', 'Mín X', 0),
    pNum('maxX', 'Máx X', 2560),
    pNum('minY', 'Mín Y', 0),
    pNum('maxY', 'Máx Y', 1440),
  ]),
  ac('camera.fade', 'camera', 'Fundido de pantalla a color (Fade In/Out)', ['fundido', 'fade', 'transicion', 'negro'], [
    pColor('color', 'Color', '#000000'),
    pNum('alpha', 'Opacidad (0-1)', 1, 0.1, 0, 1),
    pNum('duration', 'Duración (s)', 0.5, 0.1, 0.05),
  ]),
  ac('camera.flash', 'camera', 'Destello rápido de pantalla completa', ['destello pantalla', 'flash', 'relampago'], [
    pColor('color', 'Color', '#ffffff'),
    pNum('duration', 'Duración (s)', 0.2, 0.05, 0.05),
  ]),
  ac('camera.rotate', 'camera', 'Rotar inclinación de cámara (°)', ['rotar camara', 'inclinar', 'angulo'], [
    pNum('angleDeg', 'Ángulo (°)', 0),
  ]),
  ac('camera.splitScreen', 'camera', 'Activar / desactivar pantalla dividida (2 jugadores)', ['pantalla dividida', 'split screen', '2 jugadores'], [
    pBool('enabled', 'Activa', true),
    pObj('player2Target', 'Objeto Jugador 2'),
  ]),
  ac('camera.letterbox', 'camera', 'Activar barras negras de cine (Letterbox)', ['cine', 'cinematica', 'barras negras', 'letterbox'], [
    pBool('enabled', 'Activa', true),
  ]),

  // Audio avanzado
  ac('music.pause', 'audio', 'Pausar música actual', ['pausar musica']),
  ac('music.resume', 'audio', 'Reanudar música pausada', ['reanudar musica']),
  ac('music.crossfade', 'audio', 'Transición suave (Crossfade) a otra música', ['crossfade', 'transicion musica', 'jefe'], [
    { key: 'assetId', label: 'Nueva música', kind: 'audio' },
    pNum('duration', 'Duración (s)', 1.2, 0.2, 0.1),
  ]),
  ac('audio.fadeVolume', 'audio', 'Subir/bajar volumen gradualmente', ['fade volumen', 'bajar musica'], [
    pSel('channel', 'Canal', [
      { value: 'music', label: 'Música' },
      { value: 'sfx', label: 'Efectos' },
      { value: 'master', label: 'Maestro' },
    ]),
    pNum('volume', 'Volumen objetivo', 0.2, 0.05, 0, 1),
    pNum('duration', 'Duración (s)', 1.0, 0.1, 0.05),
  ]),
  ac('audio.playSpatial', 'audio', 'Reproducir sonido 3D/espacial en objeto', ['sonido espacial', '3d audio', 'eco'], [
    { key: 'assetId', label: 'Audio', kind: 'audio' },
    pObj('target', 'Objeto fuente'),
    pNum('volume', 'Volumen', 1, 0.1, 0, 2),
  ]),
  ac('audio.setPitch', 'audio', 'Cambiar tono / velocidad del audio', ['pitch', 'tono', 'velocidad audio'], [
    pNum('pitch', 'Tono (0.5-2.0)', 1.2, 0.05, 0.25, 3),
  ]),
  ac('audio.playRandom', 'audio', 'Reproducir un sonido aleatorio de una lista', ['sonido aleatorio', 'pasos', 'variacion'], [
    pStr('presets', 'Presets (coma)', 'coin,step,powerup'),
  ]),
  ac('audio.muteChannel', 'audio', 'Silenciar / activar canal de audio', ['silenciar', 'mute', 'apagar sonido'], [
    pSel('channel', 'Canal', [
      { value: 'master', label: 'Todo (Maestro)' },
      { value: 'music', label: 'Música' },
      { value: 'sfx', label: 'Efectos (SFX)' },
    ]),
    pBool('muted', 'Silenciado', true),
  ]),

  // UI / HUD
  ac('ui.setText', 'ui', 'Cambiar texto de un objeto UI o texto', ['cambiar texto', 'hud', 'marcador', 'etiqueta'], [
    pObj(),
    pStr('text', 'Texto (soporta {variable})', 'Puntos: {puntos}'),
  ]),
  ac('ui.setImage', 'ui', 'Cambiar imagen de un elemento UI', ['imagen ui', 'icono', 'retrato'], [
    pObj(),
    pStr('assetId', 'ID de recurso imagen', ''),
  ]),
  ac('ui.setColor', 'ui', 'Cambiar color de fondo o tinta UI', ['color ui', 'tint', 'pintar'], [
    pObj(),
    pColor('color', 'Color', '#38bdf8'),
  ]),
  ac('ui.setProgress', 'ui', 'Actualizar barra de progreso (valor / máx)', ['barra progreso', 'barra vida', 'xp', 'carga'], [
    pObj(),
    pStr('value', 'Valor o expresión', '{salud}'),
    pNum('max', 'Máximo', 100),
  ]),
  ac('ui.setVisible', 'ui', 'Mostrar u ocultar elemento de interfaz UI', ['mostrar ui', 'ocultar hud'], [
    pObj(),
    pBool('visible', 'Visible', true),
  ]),
  ac('ui.notify', 'ui', 'Mostrar notificación flotante (Toast)', ['notificacion', 'toast', 'aviso', 'alerta'], [
    pStr('text', 'Mensaje', '¡Logro desbloqueado!'),
    pNum('duration', 'Duración (s)', 2.5, 0.5, 0.5),
  ]),
  ac('ui.damageNumber', 'combat', 'Mostrar número flotante de daño/curación', ['numero dano', 'critico', 'flotante', 'rpg'], [
    pObj('target', 'Sobre objeto'),
    pStr('value', 'Texto/cantidad', '-25'),
    pColor('color', 'Color', '#ef4444'),
  ]),
  ac('ui.typewriter', 'ui', 'Mostrar texto con efecto máquina de escribir', ['maquina escribir', 'typewriter', 'narrativa', 'rpg'], [
    pObj('target', 'Objeto texto (o banner)'),
    pStr('text', 'Texto completo', 'Hace mucho tiempo en una galaxia lejana...'),
    pNum('charsPerSec', 'Letras/seg', 30, 5, 5, 120),
  ]),
  ac('ui.popup', 'ui', 'Mostrar ventana modal emergente', ['popup', 'modal', 'ventana', 'mensaje'], [
    pStr('title', 'Título', 'Aviso'),
    pStr('message', 'Contenido', 'Has encontrado un secreto.'),
  ]),
  ac('ui.textInput', 'ui', 'Pedir entrada de texto y guardar en variable', ['caja texto', 'input nombre', 'pedir texto'], [
    pStr('prompt', 'Etiqueta', 'Tu nombre:'),
    pVar('variable', 'Guardar en variable', 'nombreJugador'),
  ]),
  ac('ui.inventoryGrid', 'inventory', 'Mostrar / ocultar rejilla visual de inventario', ['mochila', 'rejilla inventario', 'bolsa'], [
    pBool('visible', 'Visible', true),
  ]),
  ac('ui.slider', 'ui', 'Vincular deslizador (Slider) UI a variable', ['slider', 'deslizador', 'volumen', 'ajuste'], [
    pObj(),
    pVar(),
    pNum('min', 'Mínimo', 0),
    pNum('max', 'Máximo', 100),
  ]),
  ac('ui.dragDrop', 'ui', 'Hacer objeto arrastrable con ratón/dedo (Drag & Drop)', ['arrastrar', 'soltar', 'drag drop', 'cartas', 'puzle'], [
    pObj(),
    pBool('enabled', 'Arrastrable', true),
    pBool('snapToGrid', 'Ajustar a cuadrícula', false),
  ]),

  // Historia y cinemática
  ac('dialogue.showChoices', 'ui', 'Mostrar diálogo con opciones elegibles', ['opciones dialogo', 'decision', 'narrativa'], [
    pStr('speaker', 'Personaje', 'Guía'),
    pStr('text', 'Pregunta', '¿Qué camino eliges?'),
    pStr('choices', 'Opciones separadas por |', 'Ir al bosque|Ir al castillo'),
  ]),
  ac('story.setFlag', 'ui', 'Activar/desactivar bandera de historia', ['flag historia', 'evento narrativo', 'bandera'], [
    pStr('flag', 'Nombre bandera', 'jefe_derrotado'),
    pBool('value', 'Activa', true),
  ]),
  ac('quest.start', 'ui', 'Iniciar una misión', ['iniciar mision', 'quest'], [
    pStr('questId', 'ID misión', 'mision_1'),
    pStr('title', 'Título', 'Recolecta 5 gemas'),
    pNum('goal', 'Meta numérica', 5, 1, 1),
  ]),
  ac('quest.update', 'ui', 'Actualizar progreso de misión', ['progreso mision', 'avanzar quest'], [
    pStr('questId', 'ID misión', 'mision_1'),
    pNum('delta', 'Avance (+N)', 1, 1),
  ]),
  ac('quest.complete', 'ui', 'Completar misión', ['completar mision', 'entregar quest'], [
    pStr('questId', 'ID misión', 'mision_1'),
  ]),
  ac('quest.fail', 'ui', 'Marcar misión como fallida', ['fallar mision', 'quest fail'], [
    pStr('questId', 'ID misión', 'mision_1'),
  ]),
  ac('sequence.play', 'camera', 'Reproducir secuencia cinemática', ['cinematica', 'secuencia', 'timeline'], [
    pStr('sequenceId', 'Nombre o ID de secuencia', ''),
  ]),
  ac('ui.subtitle', 'ui', 'Mostrar subtítulo temporal en pantalla', ['subtitulo', 'cine', 'voz'], [
    pStr('text', 'Subtítulo', ''),
    pNum('duration', 'Duración (s)', 3, 0.5, 0.5),
  ]),

  // Inventario y economía
  ac('inventory.addItem', 'inventory', 'Dar objeto al inventario', ['dar item', 'recoger', 'inventario', 'botin'], [
    pStr('itemId', 'ID objeto', 'pocion'),
    pNum('amount', 'Cantidad', 1, 1, 1),
  ]),
  ac('inventory.removeItem', 'inventory', 'Quitar objeto del inventario', ['quitar item', 'entregar', 'gastar'], [
    pStr('itemId', 'ID objeto', 'pocion'),
    pNum('amount', 'Cantidad', 1, 1, 1),
  ]),
  ac('inventory.equipItem', 'inventory', 'Equipar objeto del inventario', ['equipar arma', 'escudo', 'armadura'], [
    pStr('itemId', 'ID objeto', 'espada'),
  ]),
  ac('inventory.useItem', 'inventory', 'Usar objeto consumible del inventario', ['usar pocion', 'consumir', 'item'], [
    pStr('itemId', 'ID objeto', 'pocion'),
  ]),
  ac('economy.buy', 'inventory', 'Comprar objeto en tienda (verifica dinero)', ['comprar', 'tienda', 'oro', 'monedas'], [
    pStr('itemId', 'ID objeto', 'espada_hierro'),
    pNum('price', 'Precio', 50, 5, 0),
    pVar('currencyVar', 'Variable dinero', 'oro'),
  ]),
  ac('economy.sell', 'inventory', 'Vender objeto del inventario por dinero', ['vender', 'tienda', 'comercio'], [
    pStr('itemId', 'ID objeto', 'gema'),
    pNum('price', 'Valor venta', 25, 5, 0),
    pVar('currencyVar', 'Variable dinero', 'oro'),
  ]),
  ac('economy.craft', 'inventory', 'Fabricar objeto (Crafteo desde receta)', ['craftear', 'fabricar', 'yunque', 'receta'], [
    pStr('ingredients', 'Ingredientes (id:cant,id:cant)', 'madera:2,piedra:1'),
    pStr('resultItemId', 'Resultado ID', 'pico_piedra'),
    pNum('resultAmount', 'Cantidad resultado', 1, 1, 1),
  ]),

  // Mundo y entorno
  ac('tile.set', 'objects', 'Colocar/cambiar celda de Tilemap en ejecución', ['colocar tile', 'construir', 'tilemap', 'minecraft'], [
    pObj('target', 'Tilemap'),
    pNum('col', 'Columna', 0, 1, 0),
    pNum('row', 'Fila', 0, 1, 0),
    pNum('tileId', 'Índice Tile', 1, 1, 0),
  ]),
  ac('tile.destroy', 'objects', 'Romper/borrar celda de Tilemap', ['romper tile', 'minar', 'excavar'], [
    pObj('target', 'Tilemap'),
    pNum('col', 'Columna', 0, 1, 0),
    pNum('row', 'Fila', 0, 1, 0),
  ]),
  ac('world.generateProcedural', 'objects', 'Generar mapa / mazmorra procedural por semilla', ['procedural', 'mazmorra', 'roguelike', 'generar mapa'], [
    pStr('seed', 'Semilla', '1234'),
    pNum('cols', 'Columnas', 16, 1, 4, 64),
    pNum('rows', 'Filas', 10, 1, 4, 64),
    pVar('outputVar', 'Guardar matriz en lista', 'mapaProcedural'),
  ]),
  ac('world.spawnWave', 'combat', 'Generar oleada de enemigos (Wave Spawner)', ['oleada', 'horda', 'tower defense', 'vampire'], [
    pObj('target', 'Plantilla enemigo'),
    pNum('count', 'Cantidad', 5, 1, 1, 100),
    pNum('waveNumber', 'Número de oleada', 1, 1, 1),
    pNum('radius', 'Radio de aparición', 280),
  ]),
  ac('world.setZoneLoaded', 'objects', 'Cargar o descargar zona/chunk del mundo', ['chunk', 'zona', 'streaming', 'optimizar'], [
    pStr('zoneId', 'ID de zona / etiqueta', 'zona_norte'),
    pBool('loaded', 'Cargada', true),
  ]),
  ac('world.setAmbientLight', 'camera', 'Cambiar luz ambiental e intensidad global', ['luz', 'oscuridad', 'terror', 'linterna', 'ambiente'], [
    pColor('color', 'Color ambiente', '#94a3b8'),
    pNum('intensity', 'Intensidad', 0.5, 0.05, 0, 3),
  ]),
  ac('world.setWeather', 'camera', 'Cambiar clima (Despejado / Lluvia / Nieve / Niebla / Tormenta)', ['clima', 'lluvia', 'nieve', 'niebla', 'tormenta'], [
    pSel('weather', 'Clima', [
      { value: 'clear', label: 'Despejado' },
      { value: 'rain', label: 'Lluvia' },
      { value: 'snow', label: 'Nieve' },
      { value: 'fog', label: 'Niebla densa' },
      { value: 'storm', label: 'Tormenta eléctrica' },
    ]),
  ]),
  ac('world.setDayNight', 'scene', 'Ajustar hora del día y ciclo día/noche', ['dia noche', 'sol', 'amanecer', 'hora'], [
    pNum('timeOfDay', 'Hora (0-24)', 13, 0.5, 0, 24),
    pNum('speed', 'Velocidad ciclo (0 = fijo)', 0, 0.1, 0, 10),
  ]),
  ac('world.setSky', 'camera', 'Cambiar color del cielo y horizonte', ['cielo', 'fondo', 'skybox'], [
    pColor('skyColor', 'Color cielo', '#38bdf8'),
    pColor('fogColor', 'Color niebla', '#93c5fd'),
  ]),

  // Guardado multi-ranura
  ac('storage.saveSlot', 'platform', 'Guardar partida completa en ranura', ['guardar partida', 'ranura', 'slot', 'save'], [
    pStr('slotId', 'Ranura (ej. slot_1)', 'slot_1'),
  ]),
  ac('storage.loadSlot', 'platform', 'Cargar partida desde ranura', ['cargar partida', 'continuar', 'slot', 'load'], [
    pStr('slotId', 'Ranura (ej. slot_1)', 'slot_1'),
  ]),
  ac('storage.autoSave', 'platform', 'Autoguardado rápido', ['autoguardado', 'autosave']),
  ac('storage.deleteSlot', 'platform', 'Borrar partida guardada de ranura', ['borrar partida', 'eliminar slot'], [
    pStr('slotId', 'Ranura', 'slot_1'),
  ]),

  // Móvil, plataforma y portales
  ac('device.vibrate', 'platform', 'Vibrar dispositivo móvil (Háptico)', ['vibrar', 'haptico', 'movil', 'feedback'], [
    pNum('durationMs', 'Milisegundos', 120, 20, 20, 2000),
  ]),
  ac('input.setTouchVisible', 'input', 'Mostrar / ocultar controles táctiles en pantalla', ['controles tactiles', 'joystick virtual', 'movil'], [
    pBool('visible', 'Visibles', true),
  ]),
  ac('window.fullscreen', 'platform', 'Entrar / salir de pantalla completa', ['pantalla completa', 'fullscreen'], [
    pBool('enabled', 'Pantalla completa', true),
  ]),
  ac('platform.openUrl', 'platform', 'Abrir enlace externo (URL)', ['abrir url', 'web', 'enlace'], [
    pStr('url', 'URL segura (https://...)', 'https://example.com'),
  ]),
  ac('platform.share', 'platform', 'Compartir puntuación / mensaje en dispositivo', ['compartir', 'share', 'redes'], [
    pStr('text', 'Mensaje a compartir', '¡Mira mi puntuación en el juego!'),
  ]),
  ac('game.quit', 'scene', 'Salir de la partida / volver al menú', ['salir', 'quit', 'cerrar']),
  ac('game.victory', 'scene', 'Declarar VICTORIA de la partida', ['victoria', 'ganar', 'win', 'pantalla victoria'], [
    pStr('message', 'Mensaje victoria', '¡Victoria!'),
  ]),
  ac('game.defeat', 'scene', 'Declarar DERROTA / Game Over', ['derrota', 'perder', 'game over'], [
    pStr('message', 'Mensaje derrota', 'Fin de la partida'),
  ]),
  ac('platform.capture', 'platform', 'Capturar imagen de pantalla del juego', ['captura', 'screenshot', 'foto']),
  ac('portal.unlockAchievement', 'platform', 'Desbloquear logro / trofeo', ['logro', 'trofeo', 'achievement'], [
    pStr('achievementId', 'ID del logro', 'primer_jefe'),
    pStr('title', 'Nombre visible', 'Cazador de Jefes'),
  ]),
  ac('portal.showAd', 'platform', 'Mostrar anuncio del portal (Intersticial / Recompensado)', ['anuncio', 'ad', 'poki', 'gamepix', 'recompensa'], [
    pSel('adType', 'Tipo', [
      { value: 'interstitial', label: 'Intersticial (Pausa)' },
      { value: 'rewarded', label: 'Recompensado (Con premio)' },
    ]),
  ]),
  ac('portal.happyMoment', 'platform', 'Portal SDK: Momento positivo (Happy Moment)', ['gamepix', 'happy moment', 'celebrar', 'portal'], [
    pStr('momentType', 'Tipo (snake_case)', 'level_clear'),
  ]),
  ac('portal.sadMoment', 'platform', 'Portal SDK: Momento negativo (Sad Moment)', ['gamepix', 'sad moment', 'derrota', 'portal'], [
    pStr('momentType', 'Tipo (snake_case)', 'game_over'),
  ]),
  ac('portal.purchase', 'platform', 'Solicitar compra en tienda del portal', ['comprar', 'iap', 'portal'], [
    pStr('itemId', 'ID del producto', 'pack_monedas'),
  ]),

  // Red
  ac('net.joinRoom', 'platform', 'Red: Unirse o crear sala multijugador', ['unirse sala', 'multijugador', 'lobby'], [
    pStr('roomId', 'ID de sala', 'sala_principal'),
    pNum('maxPlayers', 'Máx jugadores', 4, 1, 2, 32),
  ]),
  ac('net.sendMessage', 'platform', 'Red: Enviar mensaje personalizado por red', ['enviar mensaje red', 'evento online'], [
    pStr('eventName', 'Tipo de mensaje', 'ping'),
    pStr('payload', 'Datos (texto/JSON)', ''),
  ]),
  ac('net.syncVar', 'platform', 'Red: Sincronizar variable con todos los jugadores', ['sincronizar variable', 'red', 'online'], [
    pVar(),
  ]),
  ac('net.kick', 'platform', 'Red: Expulsar jugador (solo Host)', ['expulsar', 'kick', 'host'], [
    pStr('playerId', 'ID jugador', ''),
  ]),
  ac('net.chat', 'platform', 'Red: Enviar mensaje al chat de sala', ['chat', 'mensaje', 'hablar'], [
    pStr('message', 'Mensaje', '¡Hola!'),
  ]),

  // Depuración
  ac('debug.log', 'flow', 'Registrar mensaje en consola de depuración', ['log', 'consola', 'depurar', 'debug'], [
    pStr('message', 'Mensaje (soporta {variable})', 'Estado actual: {puntos}'),
  ]),
  ac('debug.watchVar', 'flow', 'Vigilar variable en vivo en el depurador', ['vigilar variable', 'inspector', 'debug'], [
    pVar(),
  ]),
];

export const TRIGGER_DEFS: Record<MechanicTriggerEvent, TriggerSchemaDef> = Object.fromEntries(
  TRIGGER_LIST.map((t) => [t.id, t])
) as Record<MechanicTriggerEvent, TriggerSchemaDef>;

export const CONDITION_DEFS: Record<ConditionType, ConditionSchemaDef> = Object.fromEntries(
  CONDITION_LIST.map((c) => [c.id, c])
) as Record<ConditionType, ConditionSchemaDef>;

export const ACTION_DEFS: Record<ActionType, ActionSchemaDef> = Object.fromEntries(
  ACTION_LIST.map((a) => [a.id, a])
) as Record<ActionType, ActionSchemaDef>;

export const ALL_TRIGGERS: TriggerSchemaDef[] = TRIGGER_LIST;
export const ALL_CONDITIONS: ConditionSchemaDef[] = CONDITION_LIST;
export const ALL_ACTIONS: ActionSchemaDef[] = ACTION_LIST;

export const TRIGGER_LABELS: Record<MechanicTriggerEvent, string> = Object.fromEntries(
  TRIGGER_LIST.map((t) => [t.id, `${t.label} (${t.id})`])
) as Record<MechanicTriggerEvent, string>;

export const CONDITION_LABELS: Record<ConditionType, string> = Object.fromEntries(
  CONDITION_LIST.map((c) => [c.id, c.label])
) as Record<ConditionType, string>;

export const ACTION_LABELS: Record<ActionType, string> = Object.fromEntries(
  ACTION_LIST.map((a) => [a.id, a.label])
) as Record<ActionType, string>;

function normalizeSearchStr(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function searchMechanicDefs<T extends TriggerSchemaDef | ConditionSchemaDef | ActionSchemaDef>(
  items: T[],
  query: string,
  category: MechanicCategoryId | 'all' = 'all'
): T[] {
  const q = normalizeSearchStr(query);
  return items.filter((item) => {
    if (category !== 'all' && item.category !== category) return false;
    if (!q) return true;
    const tokens = q.split(/\s+/).filter(Boolean);
    const hay = normalizeSearchStr(
      `${item.id} ${item.label} ${item.description} ${item.keywords.join(' ')} ${MECHANIC_CATEGORIES[item.category].label}`
    );
    return tokens.every((tok) => hay.includes(tok));
  });
}

function objName(objects: GameObjectData[], id?: string | null): string {
  if (!id) return 'cualquier objeto';
  if (id === '$self' || id === 'self') return 'este objeto ($self)';
  if (id === '$other' || id === 'other') return 'el otro objeto ($other)';
  return objects.find((o) => o.id === id || o.name === id)?.name ?? id;
}

function summarizeCondition(cond: ConditionDefinition, objects: GameObjectData[]): string {
  const neg = cond.negated ? 'NO ' : '';
  const def = CONDITION_DEFS[cond.type];
  if (cond.type === 'variable.compare') {
    return `${neg}${cond.variable ?? 'var'} ${cond.operator ?? '=='} ${cond.value ?? 0}`;
  }
  if (cond.type === 'number.inRange') {
    return `${neg}${cond.variable ?? 'var'} entre ${cond.min ?? 0} y ${cond.max ?? 100}`;
  }
  if (cond.type === 'inventory.hasItem') {
    return `${neg}tiene "${cond.itemId ?? 'item'}"`;
  }
  if (cond.type === 'quest.stateIs') {
    return `${neg}misión "${cond.questId ?? 'quest'}" = ${cond.value ?? 'active'}`;
  }
  if (cond.target) {
    return `${neg}${def?.label ?? cond.type} (${objName(objects, cond.target)})`;
  }
  return `${neg}${def?.label ?? cond.type}`;
}

function summarizeGroup(group: ConditionGroup, objects: GameObjectData[]): string {
  const parts: string[] = [];
  for (const c of group.conditions) parts.push(summarizeCondition(c, objects));
  for (const g of group.groups ?? []) parts.push(`(${summarizeGroup(g, objects)})`);
  if (parts.length === 0) return 'siempre';
  const joiner = group.combinator === 'any' ? ' O ' : ' Y ';
  const body = parts.join(joiner);
  if (group.combinator === 'none' || group.negated) return `NO (${body})`;
  return body;
}

function summarizeAction(act: ActionDefinition, objects: GameObjectData[]): string {
  const def = ACTION_DEFS[act.type];
  const p = act.parameters ?? {};
  if (act.type === 'variable.add') return `sumar ${p.amount ?? 1} a ${p.variable ?? 'puntos'}`;
  if (act.type === 'variable.set') return `fijar ${p.variable ?? 'puntos'} = ${p.value ?? 0}`;
  if (act.type === 'object.destroy') return `destruir ${objName(objects, p.target as string)}`;
  if (act.type === 'object.show') return `mostrar ${objName(objects, p.target as string)}`;
  if (act.type === 'object.hide') return `ocultar ${objName(objects, p.target as string)}`;
  if (act.type === 'wait') return `esperar ${p.seconds ?? 0.5}s`;
  if (act.type === 'flow.loopCount') return `repetir ${p.count ?? 5}×`;
  if (act.type === 'flow.forEach') return `para cada #${p.tag ?? 'todos'}`;
  if (act.type === 'rule.call') return `llamar a "${p.ruleName ?? 'subrutina'}"`;
  return def?.label ?? act.type;
}

export function formatRuleNaturalSentence(mech: GameMechanic, objects: GameObjectData[]): string {
  const trigDef = TRIGGER_DEFS[mech.trigger.event];
  let whenPart = trigDef?.label ?? mech.trigger.event;
  if (mech.trigger.event === 'input.pressed' || mech.trigger.event === 'input.held') {
    whenPart = `Al pulsar [${mech.trigger.key ?? 'Space'}]`;
  } else if (mech.trigger.event.startsWith('collision.') || mech.trigger.event.startsWith('trigger.')) {
    const a = mech.trigger.sourceObjectId ? objName(objects, mech.trigger.sourceObjectId) : 'Jugador';
    const b = mech.trigger.target
      ? objName(objects, mech.trigger.target)
      : mech.trigger.tag
        ? `#${mech.trigger.tag}`
        : 'objetivo';
    whenPart = `${trigDef?.label ?? mech.trigger.event} (${a} ↔ ${b})`;
  } else if (mech.trigger.event === 'timer.elapsed') {
    whenPart = `Cada ${mech.trigger.intervalSec ?? 1}s`;
  } else if (mech.trigger.event === 'rule.subroutine') {
    whenPart = `Subrutina "${mech.subroutineName ?? mech.trigger.ruleName ?? mech.name}"`;
  }

  let condPart = '';
  if (mech.conditionGroup) {
    condPart = ` SI (${summarizeGroup(mech.conditionGroup, objects)})`;
  } else if (mech.conditions.length > 0) {
    const joiner = mech.conditionCombinator === 'any' ? ' O ' : ' Y ';
    const inner = mech.conditions.map((c) => summarizeCondition(c, objects)).join(joiner);
    condPart = mech.conditionCombinator === 'none' ? ` SI NO (${inner})` : ` SI (${inner})`;
  }

  const acts = mech.actions.slice(0, 3).map((a) => summarizeAction(a, objects));
  const more = mech.actions.length > 3 ? ` (+${mech.actions.length - 3})` : '';
  const thenPart = acts.length > 0 ? ` ENTONCES ${acts.join(' → ')}${more}` : '';

  const elseIfCount = mech.elseIfBranches?.length ?? 0;
  const elsePart =
    (elseIfCount > 0 ? ` · +${elseIfCount} SI NO, SI...` : '') +
    ((mech.elseActions?.length ?? 0) > 0 ? ` · EN CASO CONTRARIO (${mech.elseActions!.length})` : '');

  const modeBadge =
    mech.executionMode === 'once'
      ? ' [Solo 1 vez]'
      : mech.executionMode === 'every_n'
        ? ` [Cada ${mech.everyNTimes ?? 2}×]`
        : mech.executionMode === 'cooldown'
          ? ` [CD ${mech.cooldownSec ?? 1}s]`
          : '';

  return `CUANDO ${whenPart}${condPart}${thenPart}${elsePart}${modeBadge}`;
}
