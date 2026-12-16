import { BEHAVIOR_REGISTRY, type BehaviorRegistryEntry } from '../../engine/components/behaviorRegistry';
import type { ForgeCategoryId, ForgeCapabilityDef, ForgeDimension, ForgeDocument, ForgeParamSchema, ForgePortDef } from '../model/forgeTypes';
import { customCardToCapabilityDef } from './customCardRuntime';

export const FORGE_CATEGORY_LABELS: Record<ForgeCategoryId, string> = {
  entidades: 'Entidades y mundo',
  movimiento: 'Movimiento y navegación',
  estado: 'Estado y atributos',
  interaccion: 'Interacción',
  combate: 'Combate y amenaza',
  economia: 'Economía y progresión',
  tiempo: 'Tiempo y ritmo',
  presentacion: 'Cámara, UI y feedback',
  sistemico: 'Juego sistémico',
  compuestos: 'Bloques compuestos',
  personalizadas: 'Tarjetas con código',
};

const SPANISH_SYNONYMS: Record<string, string[]> = {
  jugador: ['heroe', 'personaje', 'player', 'protagonista', 'avatar', 'controlable'],
  enemigo: ['monstruo', 'rival', 'jefe', 'boss', 'amenaza', 'ia', 'hostil'],
  saltar: ['salto', 'brincar', 'doble salto', 'plataformas', 'jump'],
  moneda: ['recolectable', 'gema', 'cristal', 'recurso', 'botin', 'loot', 'oro', 'puntos'],
  vida: ['salud', 'hp', 'corazon', 'curar', 'daño', 'morir'],
  puerta: ['portal', 'salida', 'llave', 'interruptor', 'palanca', 'abrir', 'meta'],
  inventario: ['mochila', 'objetos', 'items', 'bolsa', 'fabricacion', 'crafteo', 'receta'],
  tienda: ['comercio', 'vendedor', 'comprar', 'vender', 'economia', 'npc'],
  camara: ['seguimiento', 'enfoque', 'vista', 'zoom', 'fija', 'isometrica'],
  tiempo: ['reloj', 'temporizador', 'dia', 'noche', 'oleada', 'turno', 'enfriamiento', 'cooldown'],
  vehiculo: ['coche', 'auto', 'bote', 'barco', 'caballo', 'montura'],
  codigo: ['script', 'javascript', 'custom', 'personalizada', 'programar'],
};

const ALL_2D_3D_REAL: ForgeCapabilityDef['support'] = {
  dim2d: 'supported',
  dim3d: 'supported',
  headlessSim2d: 'supported',
  headlessSim3d: 'supported',
  editor: 'supported',
  html5Export: 'supported',
  saveLoad: 'supported',
  notes: 'Soportado en editor, runtime real 2D/3D, simulación headless y exportación HTML5.',
};

const ONLY_2D_REAL: ForgeCapabilityDef['support'] = {
  dim2d: 'supported',
  dim3d: 'unsupported',
  headlessSim2d: 'supported',
  headlessSim3d: 'unsupported',
  editor: 'supported',
  html5Export: 'supported',
  saveLoad: 'supported',
  notes: 'Implementado para escenas 2D (no disponible como física nativa 3D sin adaptador).',
};

const ONLY_3D_REAL: ForgeCapabilityDef['support'] = {
  dim2d: 'unsupported',
  dim3d: 'supported',
  headlessSim2d: 'unsupported',
  headlessSim3d: 'supported',
  editor: 'supported',
  html5Export: 'supported',
  saveLoad: 'supported',
  notes: 'Diseñado específicamente para escenas 3D con Three.js y física 3D.',
};

const SYSTEMIC_PARTIAL_3D: ForgeCapabilityDef['support'] = {
  dim2d: 'supported',
  dim3d: 'partial',
  headlessSim2d: 'supported',
  headlessSim3d: 'partial',
  editor: 'supported',
  html5Export: 'supported',
  saveLoad: 'supported',
  notes: 'Lógica completa en 2D y WiringSystem; en 3D requiere reglas o puente de estado explícito.',
};

export const BUILTIN_CAPABILITIES: ForgeCapabilityDef[] = [
  // ==================== ENTIDADES Y MUNDO ====================
  {
    id: 'entity.player',
    version: '1.0.0',
    name: 'Jugador',
    category: 'entidades',
    kind: 'entity',
    description: 'Entidad controlable principal con presencia física, etiquetas e identidad de jugador.',
    servesFor: 'Representar al personaje controlado por el usuario en 2D o 3D.',
    needsSummary: 'Combina con Movimiento, Salud o Cámara para ser jugable.',
    combinesWith: ['move.platformer', 'move.topdown', 'move.player_3d', 'stat.health', 'cam.follow', 'econ.inventory'],
    keywords: ['jugador', 'heroe', 'personaje', 'actor', 'player'],
    effects: ['movement', 'interaction'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    nativeObjectType: 'sprite',
    ports: [
      { id: 'actor', label: 'Actor jugador', direction: 'out', flow: 'capability', valueType: 'actor_entity', cardinality: 'many', dimension: 'any' },
      { id: 'damage_in', label: 'Recibir daño', direction: 'in', flow: 'capability', valueType: 'damage_emitter', cardinality: 'many', dimension: 'any' },
      { id: 'item_in', label: 'Recibir objeto', direction: 'in', flow: 'event', valueType: 'item_collected', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'name', label: 'Nombre en escena', type: 'string', defaultValue: 'Jugador', maxLength: 48 },
      {
        key: 'defaultController',
        label: 'Modo de control (igual que editor)',
        type: 'enum',
        defaultValue: 'auto',
        options: [
          { value: 'auto', label: 'Usar tarjeta conectada (o auto)' },
          { value: 'player_3d', label: '3D Tercera Persona (WASD + Salto)' },
          { value: 'player_platformer', label: 'Plataformas 2D' },
          { value: 'movement.platformer_pro', label: 'Plataformas Pro (Dash + Coyote)' },
          { value: 'player_topdown', label: 'Top-Down 2D' },
          { value: 'movement.topdown_8dir', label: 'Top-Down 8 Ejes + Sprint' },
          { value: 'none', label: 'Sin movimiento automático' },
        ],
      },
      { key: 'color', label: 'Color base (placeholder)', type: 'color', defaultValue: '#38bdf8' },
      { key: 'startX', label: 'Posición X inicial', type: 'number', defaultValue: 220, min: -4000, max: 4000, step: 10 },
      { key: 'startY', label: 'Posición Y inicial', type: 'number', defaultValue: 420, min: -4000, max: 4000, step: 10 },
    ],
    visualContract: {
      accepts: ['sprite', 'model3d', 'primitive2d', 'primitive3d', 'prefab'],
      defaultPlaceholderMode: 'primitive',
      optionalAnimAliases: ['idle', 'walk', 'run', 'jump', 'fall', 'hurt', 'attack', 'death'],
    },
    provenance: 'built-in',
  },
  {
    id: 'entity.enemy',
    version: '1.0.0',
    name: 'Enemigo',
    category: 'entidades',
    kind: 'entity',
    description: 'Entidad opositora capaz de patrullar, detectar, perseguir o atacar al jugador.',
    servesFor: 'Añadir riesgo, oposición, combates o persecución.',
    needsSummary: 'Combina con Patrulla/Persecución, Salud o Daño por contacto.',
    combinesWith: ['move.patrol_chase', 'stat.health', 'combat.contact_damage', 'econ.loot_drop'],
    keywords: ['enemigo', 'rival', 'monstruo', 'guardia', 'jefe'],
    effects: ['damage', 'movement'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    nativeObjectType: 'rectangle',
    ports: [
      { id: 'actor', label: 'Entidad enemiga', direction: 'out', flow: 'capability', valueType: 'actor_entity', cardinality: 'many', dimension: 'any' },
      { id: 'target_in', label: 'Objetivo de IA', direction: 'in', flow: 'capability', valueType: 'ai_target', cardinality: 'one', dimension: 'any' },
      { id: 'on_defeated', label: 'Al ser derrotado', direction: 'out', flow: 'event', valueType: 'enemy_defeated', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'name', label: 'Nombre en escena', type: 'string', defaultValue: 'Enemigo', maxLength: 48 },
      { key: 'color', label: 'Color (placeholder)', type: 'color', defaultValue: '#ef4444' },
      { key: 'startX', label: 'Posición X', type: 'number', defaultValue: 640, min: -4000, max: 4000, step: 10 },
      { key: 'startY', label: 'Posición Y', type: 'number', defaultValue: 420, min: -4000, max: 4000, step: 10 },
    ],
    visualContract: {
      accepts: ['sprite', 'model3d', 'primitive2d', 'primitive3d', 'prefab'],
      defaultPlaceholderMode: 'primitive',
      optionalAnimAliases: ['idle', 'walk', 'attack', 'hurt', 'death'],
    },
    provenance: 'built-in',
  },
  {
    id: 'entity.npc',
    version: '1.0.0',
    name: 'NPC / Personaje',
    category: 'entidades',
    kind: 'entity',
    description: 'Personaje no jugable para diálogos, comercio o asignación de misiones.',
    servesFor: 'Poblar el mundo, entregar misiones, hablar o vender objetos.',
    needsSummary: 'Combina con Diálogo, Misión o Tienda.',
    combinesWith: ['interact.dialogue', 'econ.quest', 'econ.shop'],
    keywords: ['npc', 'personaje', 'aldeano', 'mercader', 'mision'],
    effects: ['interaction'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    nativeObjectType: 'rectangle',
    ports: [
      { id: 'actor', label: 'Entidad NPC', direction: 'out', flow: 'capability', valueType: 'actor_entity', cardinality: 'many', dimension: 'any' },
      { id: 'interact_in', label: 'Interacción jugador', direction: 'in', flow: 'control', valueType: 'activate', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'name', label: 'Nombre NPC', type: 'string', defaultValue: 'Guía', maxLength: 48 },
      { key: 'color', label: 'Color', type: 'color', defaultValue: '#a855f7' },
      { key: 'startX', label: 'Posición X', type: 'number', defaultValue: 420, min: -4000, max: 4000, step: 10 },
      { key: 'startY', label: 'Posición Y', type: 'number', defaultValue: 420, min: -4000, max: 4000, step: 10 },
    ],
    visualContract: { accepts: ['sprite', 'model3d', 'primitive2d', 'primitive3d', 'prefab'], defaultPlaceholderMode: 'primitive' },
    provenance: 'built-in',
  },
  {
    id: 'entity.platform_ground',
    version: '1.0.0',
    name: 'Suelo / Plataforma',
    category: 'entidades',
    kind: 'entity',
    description: 'Superficie sólida estática o móvil donde caminan, rebotan y aterrizan entidades.',
    servesFor: 'Construir pisos, muros, puentes y plataformas navegables.',
    needsSummary: 'No requiere dependencias; habilita la gravedad y aterrizaje en plataformas.',
    combinesWith: ['entity.player', 'move.platformer', 'world.moving_platform', 'world.surface_rule'],
    keywords: ['suelo', 'piso', 'plataforma', 'pared', 'terreno', 'colisionador'],
    effects: ['movement'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    nativeObjectType: 'rectangle',
    nativeBehaviors: [{ type: 'solid', defaults: {} }],
    ports: [
      { id: 'surface_out', label: 'Superficie sólida', direction: 'out', flow: 'capability', valueType: 'world_surface', cardinality: 'many', dimension: 'any' },
      { id: 'state_in', label: 'Cambiar estado/propiedad', direction: 'in', flow: 'control', valueType: 'activate', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'name', label: 'Nombre', type: 'string', defaultValue: 'Suelo', maxLength: 48 },
      { key: 'width', label: 'Ancho', type: 'number', defaultValue: 960, min: 32, max: 4000, step: 16 },
      { key: 'height', label: 'Alto', type: 'number', defaultValue: 64, min: 16, max: 1000, step: 8 },
      { key: 'startX', label: 'Posición X', type: 'number', defaultValue: 640, min: -4000, max: 4000, step: 10 },
      { key: 'startY', label: 'Posición Y', type: 'number', defaultValue: 560, min: -4000, max: 4000, step: 10 },
      { key: 'color', label: 'Color', type: 'color', defaultValue: '#475569' },
    ],
    visualContract: { accepts: ['primitive2d', 'primitive3d', 'sprite', 'model3d'], defaultPlaceholderMode: 'primitive' },
    provenance: 'built-in',
  },
  {
    id: 'entity.collectible',
    version: '1.0.0',
    name: 'Objeto Recolectable / Recurso',
    category: 'entidades',
    kind: 'resource',
    description: 'Objeto recogible (moneda, llave, cristal, cura) con evento al recoger y respawn opcional.',
    servesFor: 'Recompensar exploración, sumar puntos, entregar llaves o alimentar inventario.',
    needsSummary: 'Necesita un destino conectado (Puntuación, Inventario o Variable).',
    combinesWith: ['econ.inventory', 'sys.score', 'goal.collect_win', 'entity.door'],
    keywords: ['moneda', 'llave', 'cristal', 'recolectable', 'recurso', 'item', 'pickup'],
    effects: ['economy', 'progress', 'interaction'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    nativeObjectType: 'circle',
    nativeBehaviors: [{ type: 'collectible', defaults: { points: 10, respawnSec: 0 } }],
    ports: [
      { id: 'on_collected', label: 'Al recogerse', direction: 'out', flow: 'event', valueType: 'item_collected', cardinality: 'many', dimension: 'any', required: true },
      { id: 'collector_in', label: 'Quien recoge', direction: 'in', flow: 'capability', valueType: 'actor_entity', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'name', label: 'Nombre', type: 'string', defaultValue: 'Moneda', maxLength: 48 },
      { key: 'itemId', label: 'Clave de recurso', type: 'string', defaultValue: 'moneda', maxLength: 32 },
      { key: 'amount', label: 'Cantidad / Puntos', type: 'number', defaultValue: 1, min: 1, max: 1000, step: 1 },
      { key: 'respawnSec', label: 'Reaparición (0=no)', type: 'number', defaultValue: 0, min: 0, max: 300, step: 1 },
      { key: 'startX', label: 'Posición X', type: 'number', defaultValue: 460, min: -4000, max: 4000, step: 10 },
      { key: 'startY', label: 'Posición Y', type: 'number', defaultValue: 440, min: -4000, max: 4000, step: 10 },
      { key: 'color', label: 'Color', type: 'color', defaultValue: '#facc15' },
    ],
    visualContract: { accepts: ['sprite', 'model3d', 'primitive2d', 'primitive3d'], defaultPlaceholderMode: 'primitive' },
    provenance: 'built-in',
  },
  {
    id: 'entity.door',
    version: '1.0.0',
    name: 'Puerta / Meta / Portal de Salida',
    category: 'entidades',
    kind: 'entity',
    description: 'Puerta o portal que puede bloquearse hasta cumplir un requisito (llaves, interruptor) o finalizar el nivel.',
    servesFor: 'Cerrar o abrir pasos, cambiar de escena o disparar condición de salida.',
    needsSummary: 'Conecta un origen de apertura (Llaves/Interruptor) o jugador que interactúa.',
    combinesWith: ['interact.switch', 'entity.collectible', 'goal.exit_win', 'entity.player'],
    keywords: ['puerta', 'salida', 'portal', 'meta', 'candado', 'llave'],
    effects: ['interaction', 'goal'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    nativeObjectType: 'rectangle',
    nativeBehaviors: [{ type: 'goal_portal', defaults: { targetSceneId: '' } }],
    ports: [
      { id: 'unlock_in', label: 'Señal de apertura', direction: 'in', flow: 'control', valueType: 'door_open', cardinality: 'many', dimension: 'any' },
      { id: 'actor_in', label: 'Jugador que cruza', direction: 'in', flow: 'capability', valueType: 'actor_entity', cardinality: 'many', dimension: 'any' },
      { id: 'on_entered', label: 'Al cruzar salida', direction: 'out', flow: 'event', valueType: 'goal_reached', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'name', label: 'Nombre', type: 'string', defaultValue: 'PuertaSalida', maxLength: 48 },
      { key: 'requiresKeys', label: 'Llaves requeridas', type: 'number', defaultValue: 0, min: 0, max: 99, step: 1 },
      { key: 'keyVarName', label: 'Variable de llave', type: 'string', defaultValue: 'llaves', maxLength: 32 },
      { key: 'triggersVictory', label: 'Disparar victoria al cruzar', type: 'boolean', defaultValue: true },
      { key: 'startX', label: 'Posición X', type: 'number', defaultValue: 960, min: -4000, max: 4000, step: 10 },
      { key: 'startY', label: 'Posición Y', type: 'number', defaultValue: 460, min: -4000, max: 4000, step: 10 },
      { key: 'color', label: 'Color', type: 'color', defaultValue: '#10b981' },
    ],
    visualContract: { accepts: ['sprite', 'model3d', 'primitive2d', 'primitive3d'], defaultPlaceholderMode: 'primitive' },
    provenance: 'built-in',
  },
  {
    id: 'entity.zone_trigger',
    version: '1.0.0',
    name: 'Zona Sensor / Punto de Aparición',
    category: 'entidades',
    kind: 'entity',
    description: 'Área invisible o visible que detecta entrada/salida, cura, daña o sirve como spawn/checkpoint.',
    servesFor: 'Detectar áreas puzle, trampas, checkpoints o zonas de extracción.',
    needsSummary: 'Conecta qué actor entra y qué efecto produce al entrar.',
    combinesWith: ['entity.player', 'stat.health', 'interact.switch', 'goal.zone_control'],
    keywords: ['zona', 'sensor', 'area', 'checkpoint', 'spawn', 'trampa'],
    effects: ['interaction'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    nativeObjectType: 'rectangle',
    nativeBehaviors: [{ type: 'checkpoint', defaults: { healOnTouch: false } }],
    ports: [
      { id: 'actor_in', label: 'Actor detectado', direction: 'in', flow: 'capability', valueType: 'actor_entity', cardinality: 'many', dimension: 'any' },
      { id: 'on_enter', label: 'Al entrar en zona', direction: 'out', flow: 'event', valueType: 'area_enter', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'name', label: 'Nombre zona', type: 'string', defaultValue: 'ZonaSensor', maxLength: 48 },
      { key: 'isCheckpoint', label: 'Activar como Checkpoint', type: 'boolean', defaultValue: true },
      { key: 'healOnTouch', label: 'Curar al tocar', type: 'boolean', defaultValue: false },
      { key: 'startX', label: 'Posición X', type: 'number', defaultValue: 540, min: -4000, max: 4000, step: 10 },
      { key: 'startY', label: 'Posición Y', type: 'number', defaultValue: 480, min: -4000, max: 4000, step: 10 },
    ],
    visualContract: { accepts: ['primitive2d', 'primitive3d', 'none'], defaultPlaceholderMode: 'primitive' },
    provenance: 'built-in',
  },
  {
    id: 'entity.vehicle',
    version: '1.0.0',
    name: 'Vehículo / Bote / Avión / Montura',
    category: 'entidades',
    kind: 'entity',
    description: 'Instancia el vehículo real del motor (compuesto 3D con ruedas/hélices/cámara y Tecla E para subir, o vehículo 2D).',
    servesFor: 'Crear autos, motos, caballos, botes, aviones, helicópteros o naves listos para conducir y abrir en la Herramienta de Vehículo.',
    needsSummary: 'Conecta un Jugador como conductor (Tecla E) y opcionalmente la Cámara.',
    combinesWith: ['entity.player', 'cam.follow', 'cam.third_person_3d', 'entity.water_3d'],
    keywords: ['vehiculo', 'coche', 'auto', 'moto', 'caballo', 'bote', 'barco', 'avion', 'helicoptero', 'nave', 'chofer', 'conducir'],
    effects: ['movement', 'interaction'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    nativeObjectType: 'rectangle',
    nativeBehaviors: [{ type: 'vehicle.mount', defaults: { mode: 'mount', followSpeed: 240 } }],
    ports: [
      { id: 'rider_in', label: 'Conductor (Chofer)', direction: 'in', flow: 'capability', valueType: 'actor_entity', cardinality: 'one', dimension: 'any' },
      { id: 'cam_out', label: 'Foco de cámara', direction: 'out', flow: 'capability', valueType: 'camera_target', cardinality: 'optional', dimension: 'any' },
    ],
    params: [
      { key: 'name', label: 'Nombre', type: 'string', defaultValue: 'Vehículo', maxLength: 48 },
      {
        key: 'kind',
        label: 'Tipo de vehículo',
        type: 'enum',
        defaultValue: 'car',
        options: [
          { value: 'car', label: 'Auto 4x4 / Terrestre' },
          { value: 'moto', label: 'Moto / Bici (2R)' },
          { value: 'horse', label: 'Caballo / Montura' },
          { value: 'boat', label: 'Bote / Barco' },
          { value: 'plane', label: 'Avión' },
          { value: 'helicopter', label: 'Helicóptero' },
          { value: 'spaceship', label: 'Nave 6DOF' },
          { value: 'mount', label: 'Montura 2D' },
        ],
      },
      {
        key: 'boatSize',
        label: 'Tamaño de barco (si bote)',
        type: 'enum',
        defaultValue: 'speedboat',
        options: [
          { value: 'speedboat', label: 'Lancha rápida' },
          { value: 'medium', label: 'Barco mediano' },
          { value: 'ship', label: 'Buque grande' },
        ],
      },
      {
        key: 'planeStyle',
        label: 'Estilo avión (si avión)',
        type: 'enum',
        defaultValue: 'fighter',
        options: [
          { value: 'fighter', label: 'Caza ágil' },
          { value: 'airliner', label: 'Comercial pesado' },
        ],
      },
      { key: 'cameraEnabled', label: 'Incluir ancla de cámara 3D', type: 'boolean', defaultValue: true },
      { key: 'maxSpeed', label: 'Velocidad máxima', type: 'number', defaultValue: 340, min: 10, max: 900, step: 10 },
      { key: 'startX', label: 'Posición X', type: 'number', defaultValue: 460, min: -4000, max: 4000, step: 10 },
      { key: 'startY', label: 'Posición Y', type: 'number', defaultValue: 420, min: -4000, max: 4000, step: 10 },
    ],
    visualContract: { accepts: ['sprite', 'model3d', 'primitive2d', 'primitive3d'], defaultPlaceholderMode: 'primitive' },
    provenance: 'built-in',
  },
  {
    id: 'entity.water_3d',
    version: '1.0.0',
    name: 'Agua Dinámica 3D (Mar / Río / Cascada)',
    category: 'entidades',
    kind: 'entity',
    description: 'Cuerpo de agua 3D real con oleaje, espuma de orilla, cáusticas, estela al nadar y flotación.',
    servesFor: 'Crear mares con espuma en la playa, ríos con corriente, lagos o cascadas vinculadas al estado de natación.',
    needsSummary: 'Colócalo en escena; jugadores, bots y botes interactúan automáticamente con el agua.',
    combinesWith: ['entity.player', 'entity.vehicle', 'entity.terrain_3d'],
    keywords: ['agua', 'mar', 'playa', 'espuma', 'ola', 'rio', 'cascada', 'nadar', 'liquido'],
    effects: ['movement', 'presentation'],
    dimensions: ['3d'],
    support: ONLY_3D_REAL,
    nativeObjectType: 'mesh_3d',
    nativeMeshShape: 'water',
    ports: [
      { id: 'surface_out', label: 'Volumen de agua', direction: 'out', flow: 'capability', valueType: 'world_surface', cardinality: 'many', dimension: '3d' },
    ],
    params: [
      { key: 'name', label: 'Nombre', type: 'string', defaultValue: 'Agua3D', maxLength: 48 },
      {
        key: 'preset',
        label: 'Preset líquido',
        type: 'enum',
        defaultValue: 'ocean_beach',
        options: [
          { value: 'ocean_beach', label: 'Mar y Playa (espuma orilla)' },
          { value: 'calm_river', label: 'Río con corriente' },
          { value: 'mountain_waterfall', label: 'Cascada' },
          { value: 'pond_lake', label: 'Lago cristalino' },
        ],
      },
      { key: 'width', label: 'Ancho (m)', type: 'number', defaultValue: 36, min: 4, max: 200, step: 2 },
      { key: 'depth', label: 'Profundidad Z (m)', type: 'number', defaultValue: 36, min: 4, max: 200, step: 2 },
      { key: 'waveAmplitude', label: 'Altura de olas', type: 'number', defaultValue: 0.18, min: 0, max: 2, step: 0.02 },
      { key: 'foamIntensity', label: 'Espuma de orilla', type: 'number', defaultValue: 1.05, min: 0, max: 3, step: 0.05 },
      { key: 'startX', label: 'Posición X (px)', type: 'number', defaultValue: 640, min: -4000, max: 4000, step: 20 },
      { key: 'startY', label: 'Posición Y/Z (px)', type: 'number', defaultValue: 360, min: -4000, max: 4000, step: 20 },
    ],
    visualContract: { accepts: ['primitive3d'], defaultPlaceholderMode: 'primitive' },
    provenance: 'built-in',
  },
  {
    id: 'entity.terrain_3d',
    version: '1.0.0',
    name: 'Terreno 3D con Relieve',
    category: 'entidades',
    kind: 'entity',
    description: 'Malla de terreno 3D esculpible con colisión exacta para caminar, conducir y generar vegetación.',
    servesFor: 'Construir islas, montañas, playas y valles en 3D.',
    needsSummary: 'Combina con Jugador, Agua 3D y Vehículos.',
    combinesWith: ['entity.player', 'entity.water_3d', 'entity.grass_field_3d', 'entity.vehicle'],
    keywords: ['terreno', 'montaña', 'mapa', 'isla', 'suelo 3d'],
    effects: ['movement'],
    dimensions: ['3d'],
    support: ONLY_3D_REAL,
    nativeObjectType: 'mesh_3d',
    nativeMeshShape: 'terrain',
    ports: [
      { id: 'surface_out', label: 'Superficie terreno', direction: 'out', flow: 'capability', valueType: 'world_surface', cardinality: 'many', dimension: '3d' },
    ],
    params: [
      { key: 'name', label: 'Nombre', type: 'string', defaultValue: 'Terreno3D', maxLength: 48 },
      { key: 'color', label: 'Color base', type: 'color', defaultValue: '#2d7a47' },
    ],
    visualContract: { accepts: ['primitive3d'], defaultPlaceholderMode: 'primitive' },
    provenance: 'built-in',
  },
  {
    id: 'entity.grass_field_3d',
    version: '1.0.0',
    name: 'Campo de Césped / Hierba Interactiva 3D',
    category: 'entidades',
    kind: 'entity',
    description: 'Instancias de hierba que se mecen con el viento y se apartan al paso del jugador o vehículos.',
    servesFor: 'Añadir ambiente natural dinámico sin penalizar FPS.',
    needsSummary: 'No requiere conexiones obligatorias.',
    combinesWith: ['entity.terrain_3d', 'entity.player'],
    keywords: ['cesped', 'hierba', 'pasto', 'viento', 'foliage', 'naturaleza'],
    effects: ['presentation'],
    dimensions: ['3d'],
    support: ONLY_3D_REAL,
    nativeObjectType: 'mesh_3d',
    nativeMeshShape: 'grass_field',
    ports: [
      { id: 'surface_out', label: 'Cobertura vegetal', direction: 'out', flow: 'visual', valueType: 'hud_binding', cardinality: 'many', dimension: '3d' },
    ],
    params: [
      { key: 'name', label: 'Nombre', type: 'string', defaultValue: 'Cesped3D', maxLength: 48 },
      { key: 'windStrength', label: 'Fuerza de viento', type: 'number', defaultValue: 0.42, min: 0, max: 2, step: 0.05 },
    ],
    visualContract: { accepts: ['primitive3d'], defaultPlaceholderMode: 'primitive' },
    provenance: 'built-in',
  },
  {
    id: 'entity.light_3d',
    version: '1.0.0',
    name: 'Luz Dinámica 3D',
    category: 'presentacion',
    kind: 'entity',
    description: 'Fuente de luz 3D real (puntual, focal o direccional) con sombras e intensidad modulable.',
    servesFor: 'Iluminar interiores, antorchas, faros y ciclos de día/noche.',
    needsSummary: 'Opcionalmente combínala con parpadeo o ciclo día/noche.',
    combinesWith: ['time.day_night', 'entity.player'],
    keywords: ['luz', 'iluminacion', 'antorcha', 'foco', 'sombra', '3d'],
    effects: ['presentation'],
    dimensions: ['3d'],
    support: ONLY_3D_REAL,
    nativeObjectType: 'light_3d',
    ports: [
      { id: 'light_in', label: 'Modular luz', direction: 'in', flow: 'control', valueType: 'activate', cardinality: 'many', dimension: '3d' },
    ],
    params: [
      { key: 'name', label: 'Nombre luz', type: 'string', defaultValue: 'Luz3D', maxLength: 48 },
      {
        key: 'lightType',
        label: 'Tipo',
        type: 'enum',
        defaultValue: 'point',
        options: [
          { value: 'point', label: 'Puntual' },
          { value: 'spot', label: 'Foco (Spot)' },
          { value: 'directional', label: 'Direccional' },
        ],
      },
      { key: 'color', label: 'Color', type: 'color', defaultValue: '#fde68a' },
      { key: 'intensity', label: 'Intensidad', type: 'number', defaultValue: 18, min: 0.5, max: 100, step: 1 },
      { key: 'distance', label: 'Alcance (m)', type: 'number', defaultValue: 28, min: 2, max: 120, step: 2 },
    ],
    visualContract: { accepts: ['none'], defaultPlaceholderMode: 'none' },
    provenance: 'built-in',
  },
  {
    id: 'entity.light_2d',
    version: '1.0.0',
    name: 'Luz Dinámica 2D',
    category: 'presentacion',
    kind: 'entity',
    description: 'Luz 2D puntual o direccional con radio y suavidad configurables.',
    servesFor: 'Crear ambientes nocturnos, linternas y antorchas en escenas 2D.',
    needsSummary: 'No requiere conexiones obligatorias.',
    combinesWith: ['time.day_night', 'entity.player'],
    keywords: ['luz 2d', 'iluminacion', 'linterna', 'sombra'],
    effects: ['presentation'],
    dimensions: ['2d'],
    support: ONLY_2D_REAL,
    nativeObjectType: 'light_2d',
    ports: [
      { id: 'light_in', label: 'Modular luz', direction: 'in', flow: 'control', valueType: 'activate', cardinality: 'many', dimension: '2d' },
    ],
    params: [
      { key: 'name', label: 'Nombre luz', type: 'string', defaultValue: 'Luz2D', maxLength: 48 },
      { key: 'color', label: 'Color', type: 'color', defaultValue: '#fde68a' },
      { key: 'intensity', label: 'Intensidad', type: 'number', defaultValue: 1.1, min: 0.1, max: 5, step: 0.1 },
      { key: 'radius', label: 'Radio (px)', type: 'number', defaultValue: 320, min: 32, max: 1500, step: 16 },
    ],
    visualContract: { accepts: ['none'], defaultPlaceholderMode: 'none' },
    provenance: 'built-in',
  },
  {
    id: 'entity.ui_widget',
    version: '1.0.0',
    name: 'Widget UI Interactivo (HTML/CSS/JS)',
    category: 'presentacion',
    kind: 'entity',
    description: 'Tarjeta UI real sobre el canvas con HTML/CSS, variables vinculadas (data-nexus-var) y botones de evento.',
    servesFor: 'Crear menús, tiendas visuales, inventarios o HUDs modernos integrados al juego.',
    needsSummary: 'Opcionalmente conecta variables o reglas de escena.',
    combinesWith: ['sys.score', 'stat.health', 'stat.custom_variable'],
    keywords: ['ui', 'widget', 'html', 'css', 'menu', 'boton', 'hud'],
    effects: ['presentation', 'interaction'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    nativeObjectType: 'ui_widget',
    ports: [
      { id: 'binding_in', label: 'Datos HUD', direction: 'in', flow: 'visual', valueType: 'hud_binding', cardinality: 'many', dimension: 'any' },
      { id: 'on_click', label: 'Al pulsar botón UI', direction: 'out', flow: 'event', valueType: 'custom_signal', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'name', label: 'Nombre Widget', type: 'string', defaultValue: 'PanelUI', maxLength: 48 },
      { key: 'titleText', label: 'Título mostrado', type: 'string', defaultValue: 'Panel Interactivo', maxLength: 60 },
      { key: 'variableName', label: 'Variable mostrada', type: 'string', defaultValue: 'puntos', maxLength: 32 },
      { key: 'buttonText', label: 'Texto botón', type: 'string', defaultValue: 'Activar', maxLength: 32 },
    ],
    visualContract: { accepts: ['none'], defaultPlaceholderMode: 'none' },
    provenance: 'built-in',
  },

  // ==================== MOVIMIENTO Y NAVEGACIÓN ====================
  {
    id: 'move.platformer',
    version: '1.0.0',
    name: 'Movimiento Plataformas + Salto',
    category: 'movimiento',
    kind: 'capability',
    description: 'Control lateral con gravedad, salto, coyote time, doble salto y dash opcional en 2D.',
    servesFor: 'Controlar personajes en escenas con gravedad vertical.',
    needsSummary: 'Necesita un actor (Jugador) y Suelo sólido en escena.',
    combinesWith: ['entity.player', 'entity.platform_ground', 'move.double_jump', 'move.dash'],
    keywords: ['caminar', 'correr', 'saltar', 'plataformas', 'gravedad', 'doble salto'],
    effects: ['movement'],
    dimensions: ['2d'],
    support: ONLY_2D_REAL,
    nativeBehaviors: [{ type: 'player_platformer', defaults: { maxSpeed: 240, jumpForce: 520, gravity: 1280, maxJumps: 1 } }],
    ports: [
      { id: 'actor_in', label: 'Entidad controlada', direction: 'in', flow: 'capability', valueType: 'actor_entity', cardinality: 'one', dimension: '2d', required: true },
      { id: 'on_jump', label: 'Al saltar', direction: 'out', flow: 'event', valueType: 'movement_jump', cardinality: 'many', dimension: '2d' },
    ],
    params: [
      { key: 'maxSpeed', label: 'Velocidad máx (px/s)', type: 'number', defaultValue: 240, min: 60, max: 900, step: 10 },
      { key: 'jumpForce', label: 'Fuerza de salto', type: 'number', defaultValue: 520, min: 120, max: 1200, step: 20 },
      { key: 'gravity', label: 'Gravedad', type: 'number', defaultValue: 1280, min: 200, max: 3000, step: 40 },
      { key: 'maxJumps', label: 'Número de saltos', type: 'number', defaultValue: 1, min: 1, max: 4, step: 1 },
      { key: 'coyoteTime', label: 'Coyote Time (s)', type: 'number', defaultValue: 0.12, min: 0, max: 0.5, step: 0.02 },
    ],
    visualContract: {
      accepts: ['sprite', 'primitive2d'],
      defaultPlaceholderMode: 'primitive',
      optionalAnimAliases: ['idle', 'walk', 'jump', 'fall'],
    },
    provenance: 'built-in',
  },
  {
    id: 'move.topdown',
    version: '1.0.0',
    name: 'Movimiento Libre Top-Down (8 Ejes)',
    category: 'movimiento',
    kind: 'capability',
    description: 'Desplazamiento en 4 u 8 direcciones sin gravedad vertical (ideal para aventura, puzle y arena 2D).',
    servesFor: 'Mover al jugador por todo el plano X/Y usando teclado o joystick.',
    needsSummary: 'Requiere un actor (Jugador).',
    combinesWith: ['entity.player', 'cam.follow', 'combat.projectile', 'interact.pickup'],
    keywords: ['topdown', 'caminar', 'correr', '8 direcciones', 'rpg', 'arena'],
    effects: ['movement'],
    dimensions: ['2d'],
    support: ONLY_2D_REAL,
    nativeBehaviors: [{ type: 'player_topdown', defaults: { maxSpeed: 220, acceleration: 1500, deceleration: 1900 } }],
    ports: [
      { id: 'actor_in', label: 'Entidad controlada', direction: 'in', flow: 'capability', valueType: 'actor_entity', cardinality: 'one', dimension: '2d', required: true },
    ],
    params: [
      { key: 'maxSpeed', label: 'Velocidad (px/s)', type: 'number', defaultValue: 220, min: 50, max: 800, step: 10 },
      { key: 'acceleration', label: 'Aceleración', type: 'number', defaultValue: 1500, min: 200, max: 5000, step: 50 },
    ],
    visualContract: {
      accepts: ['sprite', 'primitive2d'],
      defaultPlaceholderMode: 'primitive',
      optionalAnimAliases: ['idle', 'walk'],
    },
    provenance: 'built-in',
  },
  {
    id: 'move.player_3d',
    version: '1.0.0',
    name: 'Controlador 3D (Caminar, Correr, Saltar, Nadar)',
    category: 'movimiento',
    kind: 'capability',
    description: 'Movimiento completo en 3D con WASD, salto, coyote time, física dinámica y transiciones al agua.',
    servesFor: 'Controlar un personaje en tercera o primera persona dentro de mundos 3D.',
    needsSummary: 'Requiere entidad 3D y Cámara 3D.',
    combinesWith: ['entity.player', 'cam.third_person_3d', 'stat.health'],
    keywords: ['3d', 'caminar', 'correr', 'saltar', 'nadar', 'tercera persona'],
    effects: ['movement'],
    dimensions: ['3d'],
    support: ONLY_3D_REAL,
    nativeObjectType: 'mesh_3d',
    nativeBehaviors: [{ type: 'player_3d', defaults: { moveSpeed: 6.5, jumpForce: 7.5, gravity: 20 } }],
    ports: [
      { id: 'actor_in', label: 'Entidad 3D', direction: 'in', flow: 'capability', valueType: 'actor_entity', cardinality: 'one', dimension: '3d', required: true },
    ],
    params: [
      { key: 'moveSpeed', label: 'Velocidad (m/s)', type: 'number', defaultValue: 6.5, min: 1, max: 25, step: 0.5 },
      { key: 'jumpForce', label: 'Salto', type: 'number', defaultValue: 7.5, min: 1, max: 25, step: 0.5 },
      { key: 'gravity', label: 'Gravedad', type: 'number', defaultValue: 20, min: 2, max: 60, step: 1 },
    ],
    visualContract: {
      accepts: ['model3d', 'primitive3d'],
      defaultPlaceholderMode: 'primitive',
      optionalAnimAliases: ['idle', 'walk', 'run', 'jump', 'fall', 'swim_idle', 'swim'],
    },
    provenance: 'built-in',
  },
  {
    id: 'move.dash',
    version: '1.0.0',
    name: 'Dash / Esquive Rápido',
    category: 'movimiento',
    kind: 'capability',
    description: 'Impulso direccional veloz con tecla configurable y enfriamiento.',
    servesFor: 'Añadir evasión, agilidad en plataformas o combate táctico.',
    needsSummary: 'Se adjunta a un actor con movimiento.',
    combinesWith: ['entity.player', 'move.platformer', 'move.topdown'],
    keywords: ['dash', 'esquivar', 'deslizar', 'impulso', 'sprint'],
    effects: ['movement'],
    dimensions: ['2d'],
    support: ONLY_2D_REAL,
    nativeBehaviors: [{ type: 'movement.dash', defaults: { key: 'ShiftLeft', speed: 580, duration: 0.15, cooldown: 0.6 } }],
    ports: [
      { id: 'actor_in', label: 'Actor objetivo', direction: 'in', flow: 'capability', valueType: 'actor_entity', cardinality: 'one', dimension: '2d', required: true },
    ],
    params: [
      { key: 'key', label: 'Tecla', type: 'keyCode', defaultValue: 'ShiftLeft' },
      { key: 'speed', label: 'Velocidad impulso', type: 'number', defaultValue: 580, min: 150, max: 1400, step: 20 },
      { key: 'cooldown', label: 'Enfriamiento (s)', type: 'number', defaultValue: 0.6, min: 0.1, max: 5, step: 0.1 },
    ],
    provenance: 'built-in',
  },
  {
    id: 'move.double_jump',
    version: '1.0.0',
    name: 'Doble Salto / Salto Aéreo',
    category: 'movimiento',
    kind: 'capability',
    description: 'Otorga saltos adicionales mientras el personaje está en el aire.',
    servesFor: 'Ampliar alcance vertical sin cambiar el controlador base.',
    needsSummary: 'Se adjunta al Jugador.',
    combinesWith: ['entity.player', 'move.platformer'],
    keywords: ['doble salto', 'saltar', 'aire', 'planear'],
    effects: ['movement'],
    dimensions: ['2d'],
    support: ONLY_2D_REAL,
    nativeBehaviors: [{ type: 'movement.double_jump', defaults: { extraJumps: 1, jumpForce: 460 } }],
    ports: [
      { id: 'actor_in', label: 'Actor', direction: 'in', flow: 'capability', valueType: 'actor_entity', cardinality: 'one', dimension: '2d', required: true },
    ],
    params: [
      { key: 'extraJumps', label: 'Saltos extra', type: 'number', defaultValue: 1, min: 1, max: 4, step: 1 },
      { key: 'jumpForce', label: 'Fuerza de salto', type: 'number', defaultValue: 460, min: 150, max: 1100, step: 10 },
    ],
    provenance: 'built-in',
  },
  {
    id: 'move.patrol_chase',
    version: '1.0.0',
    name: 'Patrulla, Detección y Persecución IA',
    category: 'movimiento',
    kind: 'capability',
    description: 'Máquina de estados IA para patrullar un radio, detectar un objetivo cercano, perseguirlo y volver.',
    servesFor: 'Dar autonomía realista a enemigos, guardias o criaturas.',
    needsSummary: 'Requiere un Enemigo/NPC y opcionalmente un objetivo (Jugador).',
    combinesWith: ['entity.enemy', 'entity.player', 'combat.contact_damage'],
    keywords: ['patrullar', 'perseguir', 'evitar', 'ia', 'ruta', 'detectar'],
    effects: ['movement', 'damage'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    nativeBehaviors: [{ type: 'ai.fsm_enemy', defaults: { patrolDistance: 140, detectRadius: 320, attackRange: 64 } }],
    ports: [
      { id: 'actor_in', label: 'Entidad IA', direction: 'in', flow: 'capability', valueType: 'actor_entity', cardinality: 'one', dimension: 'any', required: true },
      { id: 'target_in', label: 'Objetivo a detectar', direction: 'in', flow: 'capability', valueType: 'ai_target', cardinality: 'optional', dimension: 'any' },
    ],
    params: [
      { key: 'patrolDistance', label: 'Distancia patrulla', type: 'number', defaultValue: 140, min: 20, max: 1200, step: 10 },
      { key: 'detectRadius', label: 'Radio detección', type: 'number', defaultValue: 320, min: 40, max: 1600, step: 20 },
      { key: 'attackRange', label: 'Alcance ataque', type: 'number', defaultValue: 64, min: 16, max: 500, step: 8 },
    ],
    provenance: 'built-in',
  },
  {
    id: 'world.moving_platform',
    version: '1.0.0',
    name: 'Plataforma Móvil / Empuje',
    category: 'movimiento',
    kind: 'capability',
    description: 'Desplaza plataformas u obstáculos siguiendo un eje y arrastra al jugador encima.',
    servesFor: 'Crear ascensores, puentes móviles o plataformas temporizadas.',
    needsSummary: 'Se adjunta a un Suelo / Plataforma.',
    combinesWith: ['entity.platform_ground', 'entity.player'],
    keywords: ['plataforma movil', 'ascensor', 'mover', 'ruta', 'empujar'],
    effects: ['movement'],
    dimensions: ['2d'],
    support: ONLY_2D_REAL,
    nativeBehaviors: [{ type: 'movement.moving_platform', defaults: { axis: 'x', distance: 160, speed: 100 } }],
    ports: [
      { id: 'surface_in', label: 'Plataforma', direction: 'in', flow: 'capability', valueType: 'world_surface', cardinality: 'one', dimension: '2d', required: true },
    ],
    params: [
      { key: 'axis', label: 'Eje', type: 'enum', defaultValue: 'x', options: [{ value: 'x', label: 'Horizontal' }, { value: 'y', label: 'Vertical' }] },
      { key: 'distance', label: 'Recorrido (px)', type: 'number', defaultValue: 160, min: 20, max: 900, step: 10 },
      { key: 'speed', label: 'Velocidad (px/s)', type: 'number', defaultValue: 100, min: 10, max: 500, step: 10 },
    ],
    provenance: 'built-in',
  },

  // ==================== ESTADO Y ATRIBUTOS ====================
  {
    id: 'stat.health',
    version: '1.0.0',
    name: 'Salud / Puntos de Vida',
    category: 'estado',
    kind: 'capability',
    description: 'Gestiona salud actual, máxima, invulnerabilidad, curación y evento al llegar a cero.',
    servesFor: 'Permitir recibir daño, curarse y perder/morir cuando la salud llega a 0.',
    needsSummary: 'Se adjunta a Jugador o Enemigo; combina con Barra HUD o Derrota.',
    combinesWith: ['entity.player', 'entity.enemy', 'combat.contact_damage', 'goal.health_zero_lose', 'ui.hud_bar'],
    keywords: ['salud', 'vida', 'hp', 'escudo', 'resistencia', 'daño'],
    effects: ['damage', 'progress'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    nativeBehaviors: [{ type: 'combat.health_system', defaults: { maxHp: 100, currentHp: 100, showFloatingBar: true } }],
    ports: [
      { id: 'actor_in', label: 'Entidad dueña', direction: 'in', flow: 'capability', valueType: 'actor_entity', cardinality: 'one', dimension: 'any', required: true },
      { id: 'health_out', label: 'Estado de salud', direction: 'out', flow: 'capability', valueType: 'health_pool', cardinality: 'many', dimension: 'any' },
      { id: 'on_zero', label: 'Al llegar a 0', direction: 'out', flow: 'event', valueType: 'health_zero', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'maxHp', label: 'Salud máxima', type: 'number', defaultValue: 100, min: 1, max: 9999, step: 5 },
      { key: 'currentHp', label: 'Salud inicial', type: 'number', defaultValue: 100, min: 1, max: 9999, step: 5 },
      { key: 'showFloatingBar', label: 'Mostrar barra flotante', type: 'boolean', defaultValue: true },
    ],
    provenance: 'built-in',
  },
  {
    id: 'stat.vitals',
    version: '1.0.0',
    name: 'Energía, Hambre y Resistencia (Supervivencia)',
    category: 'estado',
    kind: 'capability',
    description: 'Medidores continuos de energía/estamina, hambre y sed con desgaste configurable.',
    servesFor: 'Añadir gestión de supervivencia, fatiga al correr o necesidades fisiológicas.',
    needsSummary: 'Se adjunta al Jugador; combina con ítems consumibles o descanso.',
    combinesWith: ['entity.player', 'stat.health', 'econ.inventory'],
    keywords: ['energia', 'hambre', 'sed', 'resistencia', 'estamina', 'supervivencia'],
    effects: ['progress'],
    dimensions: ['2d', '3d'],
    support: SYSTEMIC_PARTIAL_3D,
    nativeBehaviors: [{ type: 'survival.vitals', defaults: { hungerRate: 0.3, thirstRate: 0.4, staminaMax: 100 } }],
    ports: [
      { id: 'actor_in', label: 'Actor supervivencia', direction: 'in', flow: 'capability', valueType: 'actor_entity', cardinality: 'one', dimension: 'any', required: true },
      { id: 'vitals_out', label: 'Estado vital', direction: 'out', flow: 'data', valueType: 'number', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'staminaMax', label: 'Resistencia máxima', type: 'number', defaultValue: 100, min: 20, max: 500, step: 10 },
      { key: 'hungerRate', label: 'Consumo hambre/s', type: 'number', defaultValue: 0.3, min: 0, max: 10, step: 0.1 },
    ],
    provenance: 'built-in',
  },
  {
    id: 'stat.custom_variable',
    version: '1.0.0',
    name: 'Variable / Estado Global Tipado',
    category: 'estado',
    kind: 'resource',
    description: 'Declara una variable persistente o de partida (número, booleano, texto) evaluable por reglas y metas.',
    servesFor: 'Almacenar llaves, nivel, afinidad, fase del mundo o puntuación personalizada.',
    needsSummary: 'Se lee o modifica mediante reglas, adaptadores u objetivos.',
    combinesWith: ['goal.collect_win', 'ui.hud_bar', 'entity.door', 'rule.custom'],
    keywords: ['variable', 'estado', 'nivel', 'experiencia', 'afinidad', 'llaves', 'reputacion'],
    effects: ['progress', 'economy'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    ports: [
      { id: 'value_in', label: 'Modificar valor', direction: 'in', flow: 'data', valueType: 'score_delta', cardinality: 'many', dimension: 'any' },
      { id: 'value_out', label: 'Valor actual', direction: 'out', flow: 'data', valueType: 'resource_count', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'varName', label: 'Nombre variable', type: 'string', defaultValue: 'llaves', maxLength: 32 },
      { key: 'varType', label: 'Tipo', type: 'enum', defaultValue: 'number', options: [{ value: 'number', label: 'Número' }, { value: 'boolean', label: 'Booleano' }, { value: 'string', label: 'Texto' }] },
      { key: 'initialValue', label: 'Valor inicial', type: 'number', defaultValue: 0, min: -99999, max: 99999, step: 1 },
      { key: 'persistent', label: 'Guardar progreso local', type: 'boolean', defaultValue: false },
    ],
    provenance: 'built-in',
  },

  // ==================== INTERACCIÓN ====================
  {
    id: 'interact.switch',
    version: '1.0.0',
    name: 'Interruptor / Palanca / Botón de Escena',
    category: 'interaccion',
    kind: 'capability',
    description: 'Elemento interactivo que cambia de estado al tocarlo o pulsar una tecla y envía señal de control.',
    servesFor: 'Abrir puertas, activar puentes, resolver puzles o encender mecanismos.',
    needsSummary: 'Conecta un Jugador/Caja que lo activa y una Puerta/Plataforma destino.',
    combinesWith: ['entity.door', 'world.moving_platform', 'entity.player', 'world.surface_rule'],
    keywords: ['interruptor', 'palanca', 'activar', 'abrir', 'cerrar', 'puzle', 'boton'],
    effects: ['interaction'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    nativeObjectType: 'rectangle',
    ports: [
      { id: 'actor_in', label: 'Actor interactuante', direction: 'in', flow: 'capability', valueType: 'actor_entity', cardinality: 'many', dimension: 'any' },
      { id: 'on_toggled', label: 'Al activar', direction: 'out', flow: 'event', valueType: 'switch_toggled', cardinality: 'many', dimension: 'any', required: true },
    ],
    params: [
      { key: 'name', label: 'Nombre', type: 'string', defaultValue: 'Interruptor', maxLength: 48 },
      { key: 'triggerKey', label: 'Tecla (vacío = al tocar)', type: 'string', defaultValue: '', maxLength: 16 },
      { key: 'startX', label: 'Posición X', type: 'number', defaultValue: 740, min: -4000, max: 4000, step: 10 },
      { key: 'startY', label: 'Posición Y', type: 'number', defaultValue: 500, min: -4000, max: 4000, step: 10 },
      { key: 'feedbackSound', label: 'Feedback sonido al activar', type: 'boolean', defaultValue: true },
    ],
    visualContract: { accepts: ['sprite', 'model3d', 'primitive2d', 'primitive3d'], defaultPlaceholderMode: 'primitive' },
    provenance: 'built-in',
  },
  {
    id: 'interact.dialogue',
    version: '1.0.0',
    name: 'Diálogo / Narrativa Ramificada',
    category: 'interaccion',
    kind: 'capability',
    description: 'Abre cuadros de conversación con opciones seleccionables al interactuar con un NPC o zona.',
    servesFor: 'Dar pistas, misiones, elecciones narrativas y tutoriales contextuales.',
    needsSummary: 'Se vincula a un NPC o Zona y opcionalmente a una Misión.',
    combinesWith: ['entity.npc', 'econ.quest', 'entity.player'],
    keywords: ['hablar', 'dialogo', 'conversar', 'elegir', 'historia', 'npc'],
    effects: ['interaction', 'presentation'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    ports: [
      { id: 'npc_in', label: 'NPC emisor', direction: 'in', flow: 'capability', valueType: 'actor_entity', cardinality: 'one', dimension: 'any' },
      { id: 'on_dialogue_done', label: 'Al terminar diálogo', direction: 'out', flow: 'event', valueType: 'activate', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'speakerName', label: 'Personaje', type: 'string', defaultValue: 'Guía', maxLength: 48 },
      { key: 'messageText', label: 'Mensaje', type: 'string', defaultValue: 'Reúne los cristales para abrir la salida.', maxLength: 240 },
      { key: 'interactKey', label: 'Tecla para hablar', type: 'keyCode', defaultValue: 'KeyE' },
    ],
    provenance: 'built-in',
  },
  {
    id: 'world.surface_rule',
    version: '1.0.0',
    name: 'Superficie Reactiva al Estado / Carga',
    category: 'interaccion',
    kind: 'capability',
    description: 'Cambia propiedades de una plataforma o suelo (activa/sólida/impulso) según una variable o inventario del jugador.',
    servesFor: 'Construir puzles donde el entorno reacciona a lo que lleva el jugador (Ejemplo A del diseño).',
    needsSummary: 'Conecta una Variable/Inventario de entrada y una Plataforma de destino.',
    combinesWith: ['entity.platform_ground', 'stat.custom_variable', 'econ.inventory'],
    keywords: ['superficie', 'suelo', 'cambia', 'estado', 'puzle', 'recurso'],
    effects: ['interaction', 'movement'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    nativeBehaviors: [{ type: 'world.interactive_surface', defaults: { materialKind: 'crystal', solidWhenMatch: true } }],
    ports: [
      { id: 'condition_var_in', label: 'Variable / Recurso evaluado', direction: 'in', flow: 'data', valueType: 'resource_count', cardinality: 'one', dimension: 'any' },
      { id: 'surface_in', label: 'Plataforma afectada', direction: 'in', flow: 'capability', valueType: 'world_surface', cardinality: 'one', dimension: 'any' },
    ],
    params: [
      { key: 'requiredVar', label: 'Variable requerida', type: 'string', defaultValue: 'energia_cristal', maxLength: 32 },
      { key: 'minValue', label: 'Valor mínimo', type: 'number', defaultValue: 1, min: 0, max: 999, step: 1 },
      { key: 'bounceEffect', label: 'Efecto impulso al activar', type: 'boolean', defaultValue: true },
    ],
    provenance: 'built-in',
  },

  // ==================== COMBATE Y AMENAZA ====================
  {
    id: 'combat.contact_damage',
    version: '1.0.0',
    name: 'Daño por Contacto / Peligro',
    category: 'combate',
    kind: 'capability',
    description: 'Reduce salud o destruye al receptor cuando entra en colisión con esta entidad.',
    servesFor: 'Pinchos, enemigos dañinos, lava o trampas de contacto.',
    needsSummary: 'Requiere un receptor con Salud o Destructible en escena.',
    combinesWith: ['entity.enemy', 'stat.health', 'combat.destructible', 'entity.player'],
    keywords: ['daño', 'pinchos', 'trampa', 'contacto', 'peligro', 'herir'],
    effects: ['damage'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    nativeBehaviors: [{ type: 'combat.contact_damage', defaults: { damage: 20, cooldownSec: 0.6 } }],
    ports: [
      { id: 'source_in', label: 'Entidad peligrosa', direction: 'in', flow: 'capability', valueType: 'actor_entity', cardinality: 'one', dimension: 'any', required: true },
      { id: 'damage_out', label: 'Emisor de daño', direction: 'out', flow: 'capability', valueType: 'damage_emitter', cardinality: 'many', dimension: 'any', required: true },
    ],
    params: [
      { key: 'damage', label: 'Daño infligido', type: 'number', defaultValue: 20, min: 1, max: 999, step: 5 },
      { key: 'cooldownSec', label: 'Pausa entre golpes (s)', type: 'number', defaultValue: 0.6, min: 0.05, max: 10, step: 0.05 },
    ],
    provenance: 'built-in',
  },
  {
    id: 'combat.projectile',
    version: '1.0.0',
    name: 'Ataque con Proyectil / Disparo',
    category: 'combate',
    kind: 'capability',
    description: 'Dispara proyectiles hacia adelante o hacia el objetivo con cadencia y enfriamiento configurables.',
    servesFor: 'Dotar de disparos a jugadores, torretas o enemigos a distancia.',
    needsSummary: 'Requiere entidad emisora y un receptor con Salud o Destructible.',
    combinesWith: ['entity.player', 'entity.enemy', 'combat.turret', 'combat.destructible'],
    keywords: ['disparar', 'proyectil', 'bala', 'arco', 'magia', 'ataque'],
    effects: ['damage'],
    dimensions: ['2d'],
    support: ONLY_2D_REAL,
    nativeBehaviors: [{ type: 'combat.projectile_spawner', defaults: { fireKey: 'KeyZ', cooldownSec: 0.35, speed: 460, damage: 25 } }],
    ports: [
      { id: 'shooter_in', label: 'Actor tirador', direction: 'in', flow: 'capability', valueType: 'actor_entity', cardinality: 'one', dimension: '2d', required: true },
      { id: 'damage_out', label: 'Daño del proyectil', direction: 'out', flow: 'capability', valueType: 'damage_emitter', cardinality: 'many', dimension: '2d' },
    ],
    params: [
      { key: 'fireKey', label: 'Tecla disparo', type: 'keyCode', defaultValue: 'KeyZ' },
      { key: 'cooldownSec', label: 'Cadencia (s)', type: 'number', defaultValue: 0.35, min: 0.05, max: 10, step: 0.05 },
      { key: 'speed', label: 'Velocidad proyectil', type: 'number', defaultValue: 460, min: 80, max: 1500, step: 20 },
      { key: 'damage', label: 'Daño por impacto', type: 'number', defaultValue: 25, min: 1, max: 999, step: 5 },
    ],
    provenance: 'built-in',
  },
  {
    id: 'combat.turret',
    version: '1.0.0',
    name: 'Torreta Defensiva / Disparo Automático',
    category: 'combate',
    kind: 'capability',
    description: 'Detecta objetivos dentro de rango y dispara automáticamente según cadencia y alcance.',
    servesFor: 'Construir defensas de torre, trampas lanzadoras o centinelas.',
    needsSummary: 'Requiere un actor objetivo (enemigos/oleadas) en rango.',
    combinesWith: ['time.wave_spawner', 'entity.enemy', 'econ.inventory'],
    keywords: ['torre', 'torreta', 'defensa', 'rango', 'cadencia', 'objetivo'],
    effects: ['damage'],
    dimensions: ['2d'],
    support: ONLY_2D_REAL,
    nativeObjectType: 'rectangle',
    nativeBehaviors: [{ type: 'ai.turret_shooter', defaults: { range: 280, fireInterval: 0.9, projectileSpeed: 420 } }],
    ports: [
      { id: 'target_in', label: 'Objetivo en rango', direction: 'in', flow: 'capability', valueType: 'ai_target', cardinality: 'many', dimension: '2d' },
      { id: 'damage_out', label: 'Daño torreta', direction: 'out', flow: 'capability', valueType: 'damage_emitter', cardinality: 'many', dimension: '2d' },
    ],
    params: [
      { key: 'range', label: 'Rango detección', type: 'number', defaultValue: 280, min: 60, max: 1200, step: 20 },
      { key: 'fireInterval', label: 'Intervalo disparo (s)', type: 'number', defaultValue: 0.9, min: 0.1, max: 10, step: 0.1 },
      { key: 'projectileSpeed', label: 'Velocidad proyectil', type: 'number', defaultValue: 420, min: 100, max: 1200, step: 20 },
    ],
    visualContract: { accepts: ['sprite', 'primitive2d'], defaultPlaceholderMode: 'primitive' },
    provenance: 'built-in',
  },
  {
    id: 'combat.destructible',
    version: '1.0.0',
    name: 'Objeto Destructible',
    category: 'combate',
    kind: 'capability',
    description: 'Permite que cajas, muros o enemigos puedan destruirse tras recibir cierta cantidad de golpes.',
    servesFor: 'Reaccionar a proyectiles o ataques físicos.',
    needsSummary: 'Recibe daño desde proyectiles, cuerpo a cuerpo o contacto.',
    combinesWith: ['combat.projectile', 'combat.contact_damage', 'econ.loot_drop'],
    keywords: ['destructible', 'romper', 'caja', 'resistencia'],
    effects: ['damage'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    nativeBehaviors: [{ type: 'arcade.destructible', defaults: { hp: 50, pointsOnBreak: 25 } }],
    ports: [
      { id: 'damage_in', label: 'Recibir impacto', direction: 'in', flow: 'capability', valueType: 'damage_emitter', cardinality: 'many', dimension: 'any' },
      { id: 'on_broken', label: 'Al destruirse', direction: 'out', flow: 'event', valueType: 'enemy_defeated', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'hp', label: 'Resistencia', type: 'number', defaultValue: 50, min: 1, max: 9999, step: 5 },
      { key: 'pointsOnBreak', label: 'Puntos al romper', type: 'number', defaultValue: 25, min: 0, max: 1000, step: 5 },
    ],
    provenance: 'built-in',
  },

  // ==================== ECONOMÍA Y PROGRESIÓN ====================
  {
    id: 'econ.inventory',
    version: '1.0.0',
    name: 'Inventario / Mochila de Recursos',
    category: 'economia',
    kind: 'capability',
    description: 'Almacena recursos, llaves o materiales recogidos por el jugador con persistencia opcional.',
    servesFor: 'Acumular ítems para fabricar, comerciar o desbloquear puertas.',
    needsSummary: 'Se conecta al Jugador y recibe eventos desde Recolectables o Botín.',
    combinesWith: ['entity.player', 'entity.collectible', 'econ.crafting', 'econ.shop'],
    keywords: ['inventario', 'mochila', 'capacidad', 'bolsa', 'guardar'],
    effects: ['economy', 'progress'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    nativeBehaviors: [{ type: 'inventory.backpack', defaults: { capacity: 24, persistKey: 'player_inv' } }],
    ports: [
      { id: 'owner_in', label: 'Actor dueño', direction: 'in', flow: 'capability', valueType: 'actor_entity', cardinality: 'one', dimension: 'any', required: true },
      { id: 'item_in', label: 'Recibir ítem', direction: 'in', flow: 'capability', valueType: 'inventory_slot', cardinality: 'many', dimension: 'any' },
      { id: 'resource_out', label: 'Recursos disponibles', direction: 'out', flow: 'data', valueType: 'resource_count', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'capacity', label: 'Capacidad máxima', type: 'number', defaultValue: 24, min: 1, max: 200, step: 1 },
      { key: 'persistKey', label: 'Clave de guardado', type: 'string', defaultValue: 'player_inv', maxLength: 32 },
    ],
    provenance: 'built-in',
  },
  {
    id: 'econ.crafting',
    version: '1.0.0',
    name: 'Banco de Trabajo / Fabricación y Recetas',
    category: 'economia',
    kind: 'capability',
    description: 'Consume recursos de entrada del inventario para fabricar herramientas o mejoras.',
    servesFor: 'Transformar materiales recogidos en nuevos ítems u objetivos.',
    needsSummary: 'Necesita Inventario/Recursos como fuente y un objetivo o inventario como salida.',
    combinesWith: ['econ.inventory', 'entity.collectible', 'goal.collect_win'],
    keywords: ['fabricacion', 'crafteo', 'receta', 'banco', 'herramienta', 'combinar'],
    effects: ['economy', 'interaction'],
    dimensions: ['2d', '3d'],
    support: SYSTEMIC_PARTIAL_3D,
    nativeObjectType: 'rectangle',
    nativeBehaviors: [{ type: 'rpg.crafting_station', defaults: { inputItem: 'madera', inputAmount: 3, outputItem: 'herramienta', craftKey: 'KeyE' } }],
    ports: [
      { id: 'resources_in', label: 'Inventario / Materiales', direction: 'in', flow: 'data', valueType: 'resource_count', cardinality: 'many', dimension: 'any', required: true },
      { id: 'crafted_out', label: 'Ítem fabricado', direction: 'out', flow: 'event', valueType: 'item_collected', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'inputItem', label: 'Material requerido', type: 'string', defaultValue: 'madera', maxLength: 32 },
      { key: 'inputAmount', label: 'Cantidad requerida', type: 'number', defaultValue: 3, min: 1, max: 99, step: 1 },
      { key: 'outputItem', label: 'Objeto resultante', type: 'string', defaultValue: 'herramienta', maxLength: 32 },
      { key: 'craftKey', label: 'Tecla fabricar', type: 'keyCode', defaultValue: 'KeyE' },
    ],
    visualContract: { accepts: ['sprite', 'model3d', 'primitive2d', 'primitive3d'], defaultPlaceholderMode: 'primitive' },
    provenance: 'built-in',
  },
  {
    id: 'econ.shop',
    version: '1.0.0',
    name: 'Tienda / Comerciante',
    category: 'economia',
    kind: 'capability',
    description: 'Permite intercambiar moneda por mejoras o ítems cuando el jugador interactúa.',
    servesFor: 'Añadir bucle económico de gasto (sumidero) y progreso.',
    needsSummary: 'Necesita moneda/puntos y opcionalmente Ciclo Día/Noche.',
    combinesWith: ['entity.npc', 'econ.inventory', 'time.day_night'],
    keywords: ['tienda', 'comercio', 'vendedor', 'moneda', 'comprar', 'mejora'],
    effects: ['economy', 'interaction'],
    dimensions: ['2d', '3d'],
    support: SYSTEMIC_PARTIAL_3D,
    nativeBehaviors: [{ type: 'rpg.shop_vendor', defaults: { itemId: 'mejora_velocidad', price: 20, currencyVar: 'puntos' } }],
    ports: [
      { id: 'npc_in', label: 'Entidad mercader', direction: 'in', flow: 'capability', valueType: 'actor_entity', cardinality: 'one', dimension: 'any' },
      { id: 'currency_in', label: 'Moneda / Puntos', direction: 'in', flow: 'data', valueType: 'resource_count', cardinality: 'one', dimension: 'any' },
      { id: 'purchase_out', label: 'Compra realizada', direction: 'out', flow: 'event', valueType: 'item_collected', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'itemId', label: 'Ítem en venta', type: 'string', defaultValue: 'pocion', maxLength: 32 },
      { key: 'price', label: 'Precio', type: 'number', defaultValue: 20, min: 1, max: 9999, step: 5 },
      { key: 'onlyDaytime', label: 'Solo abierta de día', type: 'boolean', defaultValue: false },
    ],
    provenance: 'built-in',
  },
  {
    id: 'econ.quest',
    version: '1.0.0',
    name: 'Misión con Objetivos y Recompensa',
    category: 'economia',
    kind: 'capability',
    description: 'Registra estado de misión (activa/completada), valida requisito de ítems y otorga recompensa.',
    servesFor: 'Estructurar metas guiadas de entrega o recolección con recompensa clara.',
    needsSummary: 'Conecta un NPC o zona y una fuente de recursos/acciones.',
    combinesWith: ['entity.npc', 'econ.inventory', 'interact.dialogue'],
    keywords: ['mision', 'quest', 'recompensa', 'entregar', 'objetivo'],
    effects: ['progress', 'economy'],
    dimensions: ['2d', '3d'],
    support: SYSTEMIC_PARTIAL_3D,
    nativeBehaviors: [{ type: 'rpg.quest_giver', defaults: { questId: 'quest_1', targetItem: 'cristal', requiredAmount: 3, rewardPoints: 100 } }],
    ports: [
      { id: 'giver_in', label: 'NPC que asigna', direction: 'in', flow: 'capability', valueType: 'actor_entity', cardinality: 'one', dimension: 'any' },
      { id: 'progress_in', label: 'Progreso recurso', direction: 'in', flow: 'data', valueType: 'resource_count', cardinality: 'many', dimension: 'any' },
      { id: 'on_completed', label: 'Al completar misión', direction: 'out', flow: 'event', valueType: 'goal_reached', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'questId', label: 'ID misión', type: 'string', defaultValue: 'mision_cristales', maxLength: 32 },
      { key: 'targetItem', label: 'Recurso requerido', type: 'string', defaultValue: 'cristal', maxLength: 32 },
      { key: 'requiredAmount', label: 'Cantidad meta', type: 'number', defaultValue: 3, min: 1, max: 99, step: 1 },
      { key: 'rewardPoints', label: 'Puntos recompensa', type: 'number', defaultValue: 100, min: 0, max: 10000, step: 10 },
    ],
    provenance: 'built-in',
  },
  {
    id: 'econ.loot_drop',
    version: '1.0.0',
    name: 'Botín al Derrotar (Loot Drop)',
    category: 'economia',
    kind: 'capability',
    description: 'Genera moneda o recursos cuando muere un enemigo o se rompe un destructible.',
    servesFor: 'Cerrar el ciclo combate → recompensa → tienda/fabricación.',
    needsSummary: 'Se adjunta a Enemigo o Destructible.',
    combinesWith: ['entity.enemy', 'combat.destructible', 'econ.inventory'],
    keywords: ['botin', 'loot', 'recompensa', 'moneda', 'drop'],
    effects: ['economy'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    nativeBehaviors: [{ type: 'rpg.loot_drop', defaults: { itemId: 'moneda', minAmount: 1, maxAmount: 3, dropChance: 1 } }],
    ports: [
      { id: 'source_in', label: 'Al derrotar entidad', direction: 'in', flow: 'event', valueType: 'enemy_defeated', cardinality: 'one', dimension: 'any' },
      { id: 'loot_out', label: 'Recurso soltado', direction: 'out', flow: 'event', valueType: 'item_collected', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'itemId', label: 'Ítem', type: 'string', defaultValue: 'moneda', maxLength: 32 },
      { key: 'amount', label: 'Cantidad', type: 'number', defaultValue: 1, min: 1, max: 100, step: 1 },
      { key: 'dropChance', label: 'Probabilidad (0-1)', type: 'number', defaultValue: 1, min: 0, max: 1, step: 0.1 },
    ],
    provenance: 'built-in',
  },

  // ==================== TIEMPO Y RITMO ====================
  {
    id: 'time.timer_cooldown',
    version: '1.0.0',
    name: 'Temporizador / Cuenta Regresiva',
    category: 'tiempo',
    kind: 'capability',
    description: 'Reloj regresivo o periódico que emite una señal al completarse o agotarse.',
    servesFor: 'Limitar duración de partida, intervalos de spawn o desafíos contrarreloj.',
    needsSummary: 'Conecta su salida de tiempo a una regla o condición de derrota/victoria.',
    combinesWith: ['goal.survive_win', 'goal.defeat_timeout', 'time.wave_spawner'],
    keywords: ['temporizador', 'tiempo', 'reloj', 'cuenta regresiva', 'enfriamiento'],
    effects: ['time'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    nativeBehaviors: [{ type: 'arcade.timer_countdown', defaults: { seconds: 60, autoStart: true } }],
    ports: [
      { id: 'on_elapsed', label: 'Al agotarse / latido', direction: 'out', flow: 'event', valueType: 'timer_elapsed', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'seconds', label: 'Duración (s)', type: 'number', defaultValue: 60, min: 3, max: 3600, step: 5 },
      { key: 'repeat', label: 'Repetir cíclicamente', type: 'boolean', defaultValue: false },
    ],
    provenance: 'built-in',
  },
  {
    id: 'time.day_night',
    version: '1.0.0',
    name: 'Ciclo de Día y Noche',
    category: 'tiempo',
    kind: 'capability',
    description: 'Avanza la hora del mundo (0–24h), ajusta iluminación y emite señales al amanecer y anochecer.',
    servesFor: 'Cambiar visibilidad, abrir/cerrar tiendas y activar amenazas nocturnas.',
    needsSummary: 'Emite la hora del mundo a luces, tiendas u oleadas.',
    combinesWith: ['econ.shop', 'time.wave_spawner', 'entity.enemy'],
    keywords: ['dia', 'noche', 'ciclo', 'clima', 'sol', 'oscuro', 'estaciones'],
    effects: ['time', 'presentation'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    nativeBehaviors: [{ type: 'world.day_night_weather', defaults: { startHour: 9, cycleSpeed: 0.35 } }],
    ports: [
      { id: 'world_time_out', label: 'Hora del mundo (0-24)', direction: 'out', flow: 'data', valueType: 'world_time', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'startHour', label: 'Hora inicial (0-24)', type: 'number', defaultValue: 9, min: 0, max: 24, step: 1 },
      { key: 'cycleSpeed', label: 'Velocidad horas/seg', type: 'number', defaultValue: 0.35, min: 0.05, max: 4, step: 0.05 },
    ],
    provenance: 'built-in',
  },
  {
    id: 'time.wave_spawner',
    version: '1.0.0',
    name: 'Generador de Oleadas con Tope y Limpieza',
    category: 'tiempo',
    kind: 'capability',
    description: 'Genera enemigos o recursos periódicamente respetando intervalo, tope simultáneo y limpieza.',
    servesFor: 'Crear oleadas progresivas, lluvia de objetos o defensa de base.',
    needsSummary: 'Debe definir qué genera, frecuencia, tope máximo y objetivo si genera enemigos.',
    combinesWith: ['entity.enemy', 'combat.turret', 'time.day_night', 'goal.survive_win'],
    keywords: ['oleada', 'spawner', 'generador', 'aparicion', 'frecuencia', 'tope'],
    effects: ['time', 'damage'],
    dimensions: ['2d'],
    support: ONLY_2D_REAL,
    nativeObjectType: 'rectangle',
    nativeBehaviors: [{ type: 'arcade.wave_spawner', defaults: { spawnTag: 'enemy', intervalSec: 3.5, maxAlive: 6, totalWaves: 5 } }],
    ports: [
      { id: 'gate_in', label: 'Condición / Hora', direction: 'in', flow: 'control', valueType: 'activate', cardinality: 'optional', dimension: '2d' },
      { id: 'target_in', label: 'Objetivo generado', direction: 'in', flow: 'capability', valueType: 'ai_target', cardinality: 'optional', dimension: '2d' },
      { id: 'on_wave_cleared', label: 'Al completar oleadas', direction: 'out', flow: 'event', valueType: 'goal_reached', cardinality: 'many', dimension: '2d' },
    ],
    params: [
      { key: 'spawnTemplate', label: 'Qué genera', type: 'string', defaultValue: 'Enemigo', maxLength: 32 },
      { key: 'intervalSec', label: 'Frecuencia (s)', type: 'number', defaultValue: 3.5, min: 0.3, max: 60, step: 0.5 },
      { key: 'maxAlive', label: 'Tope máximo activo', type: 'number', defaultValue: 6, min: 1, max: 50, step: 1 },
      { key: 'cleanupOnEnd', label: 'Limpiar al terminar', type: 'boolean', defaultValue: true },
    ],
    visualContract: { accepts: ['primitive2d', 'none'], defaultPlaceholderMode: 'primitive' },
    provenance: 'built-in',
  },

  // ==================== CÁMARA, PRESENTACIÓN Y FEEDBACK ====================
  {
    id: 'cam.follow',
    version: '1.0.0',
    name: 'Cámara de Seguimiento / Fija / Isométrica',
    category: 'presentacion',
    kind: 'capability',
    description: 'Configura el seguimiento de cámara con suavizado, zona muerta, límites de mundo o modo fijo en 2D.',
    servesFor: 'Mantener enfocado al jugador o fijar la cámara por habitaciones puzle.',
    needsSummary: 'Necesita un actor objetivo (excepto en cámara fija).',
    combinesWith: ['entity.player', 'entity.vehicle'],
    keywords: ['camara', 'seguimiento', 'fija', 'isometrica', 'zoom', 'enfoque'],
    effects: ['presentation'],
    dimensions: ['2d'],
    support: ONLY_2D_REAL,
    nativeBehaviors: [{ type: 'juice.camera_follow', defaults: { mode2d: 'follow_smooth', lerp: 0.14 } }],
    ports: [
      { id: 'target_in', label: 'Objetivo a seguir', direction: 'in', flow: 'capability', valueType: 'camera_target', cardinality: 'one', dimension: '2d' },
    ],
    params: [
      {
        key: 'mode2d',
        label: 'Política de cámara',
        type: 'enum',
        defaultValue: 'follow_smooth',
        options: [
          { value: 'follow_smooth', label: 'Seguimiento suave' },
          { value: 'fixed', label: 'Cámara fija' },
          { value: 'deadzone', label: 'Zona muerta' },
          { value: 'room_snap', label: 'Salto por habitación' },
          { value: 'follow_isometric', label: 'Isométrica' },
        ],
      },
      { key: 'lerp', label: 'Suavizado', type: 'number', defaultValue: 0.14, min: 0.02, max: 1, step: 0.02 },
      { key: 'zoom2d', label: 'Zoom', type: 'number', defaultValue: 1, min: 0.4, max: 3, step: 0.1 },
    ],
    provenance: 'built-in',
  },
  {
    id: 'cam.third_person_3d',
    version: '1.0.0',
    name: 'Cámara Inteligente 3D (Tercera Persona + Interiores)',
    category: 'presentacion',
    kind: 'capability',
    description: 'Cámara 3D real (SmartCamera3D) con órbita en tercera persona, seguimiento suave, primera persona o fija y fade en interiores.',
    servesFor: 'Encuadrar y seguir al jugador o vehículo en escenas 3D sin atravesar paredes ni techos.',
    needsSummary: 'Requiere un actor 3D o vehículo objetivo (salvo en modo Fija).',
    combinesWith: ['entity.player', 'move.player_3d', 'entity.vehicle'],
    keywords: ['camara 3d', 'tercera persona', 'primera persona', 'interiores', 'orbita', 'seguimiento'],
    effects: ['presentation'],
    dimensions: ['3d'],
    support: ONLY_3D_REAL,
    nativeObjectType: 'camera_3d',
    ports: [
      { id: 'target_in', label: 'Actor 3D objetivo', direction: 'in', flow: 'capability', valueType: 'camera_target', cardinality: 'one', dimension: '3d', required: true },
    ],
    params: [
      {
        key: 'mode3d',
        label: 'Modo de cámara 3D',
        type: 'enum',
        defaultValue: 'third_person_orbit',
        options: [
          { value: 'third_person_orbit', label: 'Tercera Persona (Órbita)' },
          { value: 'smooth_follow', label: 'Seguimiento Suave' },
          { value: 'first_person', label: 'Primera Persona' },
          { value: 'top_down', label: 'Vista Superior (Top-Down)' },
          { value: 'deadzone', label: 'Zona Muerta' },
          { value: 'fixed', label: 'Cámara Fija' },
        ],
      },
      { key: 'distance', label: 'Distancia (m)', type: 'number', defaultValue: 7.5, min: 1.5, max: 35, step: 0.5 },
      { key: 'heightOffset', label: 'Altura (m)', type: 'number', defaultValue: 2.2, min: 0.4, max: 16, step: 0.5 },
      { key: 'dampingFactor', label: 'Suavizado (0.02-1)', type: 'number', defaultValue: 0.14, min: 0.02, max: 1, step: 0.02 },
      { key: 'collideWithWalls', label: 'Evitar atravesar muros/techos', type: 'boolean', defaultValue: true },
      { key: 'interiorFade', label: 'Fade raycast interiores', type: 'boolean', defaultValue: true },
    ],
    provenance: 'built-in',
  },
  {
    id: 'ui.hud_bar',
    version: '1.0.0',
    name: 'HUD / Medidor de Puntos y Salud',
    category: 'presentacion',
    kind: 'capability',
    description: 'Muestra puntuación, recursos o barra de vida en pantalla sincronizados con variables del proyecto.',
    servesFor: 'Dar feedback legible al jugador de su estado y progreso.',
    needsSummary: 'Conecta Salud, Puntuación o Variable para reflejar valores.',
    combinesWith: ['stat.health', 'sys.score', 'stat.custom_variable'],
    keywords: ['hud', 'interfaz', 'medidor', 'barra', 'puntos', 'texto', 'feedback'],
    effects: ['presentation'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    nativeObjectType: 'text',
    ports: [
      { id: 'binding_in', label: 'Dato o Salud mostrado', direction: 'in', flow: 'visual', valueType: 'hud_binding', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'labelPrefix', label: 'Etiqueta', type: 'string', defaultValue: 'Puntos', maxLength: 32 },
      { key: 'variableName', label: 'Variable vinculada', type: 'string', defaultValue: 'puntos', maxLength: 32 },
      { key: 'kind', label: 'Estilo HUD', type: 'enum', defaultValue: 'text_counter', options: [{ value: 'text_counter', label: 'Contador texto' }, { value: 'health_bar', label: 'Barra de progreso' }] },
    ],
    visualContract: { accepts: ['primitive2d', 'none'], defaultPlaceholderMode: 'primitive' },
    provenance: 'built-in',
  },
  {
    id: 'fx.feedback_pack',
    version: '1.0.0',
    name: 'Feedback Audiovisual (Sonido, Partículas y Sacudida)',
    category: 'presentacion',
    kind: 'capability',
    description: 'Añade sonido sintetizado/WAV, partículas y sacudida breve ante colisiones o eventos.',
    servesFor: 'Evitar interacciones mudas sin respuesta visual/sonora.',
    needsSummary: 'Conecta un evento disparador o entidad.',
    combinesWith: ['entity.collectible', 'combat.contact_damage', 'interact.switch'],
    keywords: ['sonido', 'audio', 'particulas', 'vibracion', 'sacudida', 'feedback', 'juice'],
    effects: ['presentation'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    nativeBehaviors: [{ type: 'juice.sound_on_collision', defaults: { soundPreset: 'coin' } }],
    ports: [
      { id: 'trigger_in', label: 'Evento a reforzar', direction: 'in', flow: 'control', valueType: 'activate', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'soundPreset', label: 'Efecto sonoro', type: 'enum', defaultValue: 'coin', options: [{ value: 'coin', label: 'Moneda' }, { value: 'jump', label: 'Salto' }, { value: 'hit', label: 'Golpe' }, { value: 'powerup', label: 'Powerup' }, { value: 'win', label: 'Victoria' }] },
      { key: 'emitParticles', label: 'Emitir partículas', type: 'boolean', defaultValue: true },
      { key: 'screenShake', label: 'Sacudir cámara', type: 'boolean', defaultValue: false },
    ],
    provenance: 'built-in',
  },

  // ==================== JUEGO SISTÉMICO Y OBJETIVOS ====================
  {
    id: 'sys.score',
    version: '1.0.0',
    name: 'Sistema de Puntuación',
    category: 'sistemico',
    kind: 'resource',
    description: 'Centraliza la variable "puntos", acepta sumas de recolectables/enemigos y alimenta HUD y metas.',
    servesFor: 'Registrar puntaje acumulado y verificar victorias por puntuación.',
    needsSummary: 'Recibe puntos desde Recolectables o Enemigos y puede mostrarse en HUD.',
    combinesWith: ['entity.collectible', 'ui.hud_bar', 'goal.collect_win'],
    keywords: ['puntaje', 'puntos', 'score', 'marcador'],
    effects: ['progress', 'economy'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    ports: [
      { id: 'delta_in', label: 'Sumar / Restar puntos', direction: 'in', flow: 'data', valueType: 'score_delta', cardinality: 'many', dimension: 'any' },
      { id: 'score_out', label: 'Puntuación actual', direction: 'out', flow: 'data', valueType: 'resource_count', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'initialScore', label: 'Puntos iniciales', type: 'number', defaultValue: 0, min: 0, max: 999999, step: 10 },
    ],
    provenance: 'built-in',
  },
  {
    id: 'goal.collect_win',
    version: '1.0.0',
    name: 'Objetivo: Victoria por Meta / Recurso',
    category: 'sistemico',
    kind: 'goal',
    description: 'Declara una condición evaluable de victoria cuando una variable o recurso alcanza un umbral.',
    servesFor: 'Definir una meta alcanzable y comprobable tanto en análisis como en runtime.',
    needsSummary: 'Requiere al menos una fuente alcanzable del recurso o puntuación.',
    combinesWith: ['sys.score', 'entity.collectible', 'stat.custom_variable', 'econ.crafting'],
    keywords: ['victoria', 'ganar', 'meta', 'reunir', 'objetivo', 'puntuacion'],
    effects: ['goal', 'progress'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    ports: [
      { id: 'condition_in', label: 'Recurso / Variable evaluada', direction: 'in', flow: 'data', valueType: 'goal_condition', cardinality: 'many', dimension: 'any', required: true },
    ],
    params: [
      { key: 'variableName', label: 'Variable objetivo', type: 'string', defaultValue: 'puntos', maxLength: 32 },
      { key: 'targetValue', label: 'Meta requerida', type: 'number', defaultValue: 3, min: 1, max: 99999, step: 1 },
    ],
    provenance: 'built-in',
  },
  {
    id: 'goal.exit_win',
    version: '1.0.0',
    name: 'Objetivo: Llegar a Salida / Resolver Puzle',
    category: 'sistemico',
    kind: 'goal',
    description: 'Victoria al entrar a una puerta/meta una vez cumplidas las llaves o estados previos.',
    servesFor: 'Definir metas espaciales con dependencias (por ejemplo: 3 llaves → abrir salida).',
    needsSummary: 'Conecta una Puerta / Portal de Salida.',
    combinesWith: ['entity.door', 'entity.collectible', 'interact.switch'],
    keywords: ['salida', 'llegar', 'puerta', 'victoria', 'explorar', 'puzle'],
    effects: ['goal'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    ports: [
      { id: 'door_event_in', label: 'Evento de llegada', direction: 'in', flow: 'event', valueType: 'goal_reached', cardinality: 'many', dimension: 'any', required: true },
    ],
    params: [
      { key: 'goalText', label: 'Descripción de meta', type: 'string', defaultValue: 'Abrir la salida y cruzarla', maxLength: 64 },
    ],
    provenance: 'built-in',
  },
  {
    id: 'goal.health_zero_lose',
    version: '1.0.0',
    name: 'Objetivo: Derrota por Salud en Cero',
    category: 'sistemico',
    kind: 'goal',
    description: 'Evalúa la pérdida de la partida cuando la salud de la entidad vinculada llega a 0.',
    servesFor: 'Cerrar el bucle de riesgo y derrota de forma explícita y testeable.',
    needsSummary: 'Conecta el puerto de Salud en Cero de una entidad.',
    combinesWith: ['stat.health', 'entity.player', 'combat.contact_damage'],
    keywords: ['derrota', 'perder', 'muerte', 'game over', 'salud cero'],
    effects: ['goal', 'damage'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    ports: [
      { id: 'health_zero_in', label: 'Al llegar salud a 0', direction: 'in', flow: 'event', valueType: 'health_zero', cardinality: 'one', dimension: 'any', required: true },
    ],
    params: [
      { key: 'restartOnLose', label: 'Mostrar derrota y permitir reinicio', type: 'boolean', defaultValue: true },
    ],
    provenance: 'built-in',
  },
  {
    id: 'goal.survive_win',
    version: '1.0.0',
    name: 'Objetivo: Sobrevivir durante Tiempo',
    category: 'sistemico',
    kind: 'goal',
    description: 'Declara victoria al mantenerse con vida hasta que finaliza el temporizador conectado.',
    servesFor: 'Crear juegos de resistencia, defensa y oleadas con fin claro.',
    needsSummary: 'Conecta un Temporizador y una condición de Salud/Derrota.',
    combinesWith: ['time.timer_cooldown', 'time.wave_spawner', 'goal.health_zero_lose'],
    keywords: ['sobrevivir', 'supervivencia', 'defensa', 'tiempo', 'oleadas'],
    effects: ['goal', 'time'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    ports: [
      { id: 'timer_in', label: 'Al completar tiempo', direction: 'in', flow: 'event', valueType: 'timer_elapsed', cardinality: 'one', dimension: 'any', required: true },
    ],
    params: [
      { key: 'surviveSec', label: 'Segundos meta', type: 'number', defaultValue: 45, min: 5, max: 1800, step: 5 },
    ],
    provenance: 'built-in',
  },
  {
    id: 'rule.custom',
    version: '1.0.0',
    name: 'Regla Nativa (CUANDO → SI → ENTONCES)',
    category: 'sistemico',
    kind: 'rule',
    description: 'Regla completamente editable que compila directamente a GameMechanic de NEXUS con ramas y frase natural.',
    servesFor: 'Expresar cualquier regla condicional fina o transformar enemigos en herramientas (Ejemplo B).',
    needsSummary: 'Visible y editable en Vista de Reglas y MechanicsPanel.',
    combinesWith: ['entity.player', 'entity.enemy', 'stat.custom_variable'],
    keywords: ['regla', 'cuando', 'si', 'entonces', 'mecanica', 'condicion', 'accion'],
    effects: ['interaction', 'progress'],
    dimensions: ['2d', '3d'],
    support: ALL_2D_3D_REAL,
    ports: [
      { id: 'trigger_in', label: 'Disparador externo', direction: 'in', flow: 'control', valueType: 'activate', cardinality: 'many', dimension: 'any' },
      { id: 'rule_out', label: 'Efecto ejecutado', direction: 'out', flow: 'event', valueType: 'custom_signal', cardinality: 'many', dimension: 'any' },
    ],
    params: [
      { key: 'ruleTitle', label: 'Nombre de regla', type: 'string', defaultValue: 'Regla personalizada', maxLength: 60 },
      { key: 'cooldownSec', label: 'Cooldown (s)', type: 'number', defaultValue: 0, min: 0, max: 60, step: 0.1 },
    ],
    provenance: 'built-in',
  },
];

// ==================== ADAPTADOR AUTOMÁTICO DE TODOS LOS COMPORTAMIENTOS REALES DE NEXUS ====================

const BEHAVIORS_3D_CAPABLE = new Set<string>([
  'player_3d',
  'player_platformer',
  'player_topdown',
  'movement.platformer_pro',
  'movement.topdown_8dir',
  'chase_player',
  'patrol',
  'movement.path_waypoints',
  'ai.enemy_chaser',
  'ai.fsm_enemy',
  'combat.contact_damage',
  'spin',
  'movement.sine_float',
  'movement.constant_velocity',
  'world.resource_node',
  'tool.fishing_rod',
  'tool.capture_net',
  'lighting.flicker',
  'solid',
  'collectible',
  'checkpoint',
  'goal_portal',
  'combat.health_system',
  'arcade.destructible',
  'inventory.backpack',
  'rpg.loot_drop',
  'arcade.timer_countdown',
  'world.day_night_weather',
  'juice.sound_on_collision',
  'world.interactive_surface',
  'vehicle.watercraft',
  'physics.water_buoyancy',
  'vehicle.mount',
]);

const BEHAVIORS_PARTIAL_3D = new Set<string>([
  'survival.vitals',
  'rpg.crafting_station',
  'rpg.shop_vendor',
  'rpg.quest_giver',
  'ai.stealth_sensor',
  'persistence.player_save',
  'ui.menu_nav',
]);

function mapBehaviorCategoryToForge(category: string): ForgeCategoryId {
  const lc = category.toLowerCase();
  if (lc.includes('combate')) return 'combate';
  if (lc.includes('plataforma') || lc.includes('movimiento') || lc.includes('veh')) return 'movimiento';
  if (lc.includes('supervivencia') || lc.includes('inventario') || lc.includes('econom') || lc.includes('rpg') || lc.includes('arcade')) {
    return 'economia';
  }
  if (lc.includes('interacci')) return 'interaccion';
  if (lc.includes('sonido') || lc.includes('juice') || lc.includes('mara') || lc.includes('ui') || lc.includes('fx')) {
    return 'presentacion';
  }
  if (lc.includes('mundo') || lc.includes('entorno')) return 'sistemico';
  return 'movimiento';
}

function mapBehaviorEffects(category: string): ForgeCapabilityDef['effects'] {
  const lc = category.toLowerCase();
  if (lc.includes('combate')) return ['damage'];
  if (lc.includes('econom') || lc.includes('inventario') || lc.includes('rpg')) return ['economy', 'progress'];
  if (lc.includes('sonido') || lc.includes('juice') || lc.includes('mara') || lc.includes('ui')) return ['presentation'];
  if (lc.includes('interacci')) return ['interaction'];
  return ['movement'];
}

function adaptBehaviorEntryToForgeCap(entry: BehaviorRegistryEntry): ForgeCapabilityDef {
  const category = mapBehaviorCategoryToForge(entry.category);
  const supports3d = entry.type === 'player_3d' || BEHAVIORS_3D_CAPABLE.has(entry.type);
  const partial3d = BEHAVIORS_PARTIAL_3D.has(entry.type);
  const isOnly3d = entry.type === 'player_3d';
  const isPlanned = entry.status === 'planned';

  const dimensions: Array<'2d' | '3d'> = isOnly3d
    ? ['3d']
    : supports3d || partial3d
      ? ['2d', '3d']
      : ['2d'];

  const support: ForgeCapabilityDef['support'] = isPlanned
    ? {
        dim2d: 'partial',
        dim3d: supports3d ? 'partial' : 'unsupported',
        headlessSim2d: 'partial',
        headlessSim3d: 'unsupported',
        editor: 'supported',
        html5Export: 'partial',
        saveLoad: 'supported',
        notes: 'Definición registrada en catálogo Nexus (estado planificado / cobertura parcial).',
      }
    : isOnly3d
      ? ONLY_3D_REAL
      : supports3d
        ? ALL_2D_3D_REAL
        : partial3d
          ? SYSTEMIC_PARTIAL_3D
          : ONLY_2D_REAL;

  const params: ForgeParamSchema[] = [];
  for (const field of entry.schema) {
    if (field.type === 'number') {
      const defNum = Number(field.defaultValue);
      const val = Number.isFinite(defNum) ? defNum : 0;
      const min = field.min !== undefined ? Math.min(field.min, val) : undefined;
      const max = field.max !== undefined ? Math.max(field.max, val) : undefined;
      params.push({
        key: field.key,
        label: field.label,
        type: 'number',
        defaultValue: val,
        min,
        max,
        step: field.step,
      });
    } else if (field.type === 'boolean') {
      params.push({
        key: field.key,
        label: field.label,
        type: 'boolean',
        defaultValue: Boolean(field.defaultValue),
      });
    } else if (field.type === 'select' && field.options && field.options.length > 0) {
      const opts = field.options.map((o) => ({ value: String(o.value), label: o.label }));
      const rawDef = String(field.defaultValue);
      const validDef = opts.some((o) => o.value === rawDef) ? rawDef : opts[0].value;
      params.push({
        key: field.key,
        label: field.label,
        type: 'enum',
        defaultValue: validDef,
        options: opts,
      });
    } else if (field.type === 'color') {
      params.push({
        key: field.key,
        label: field.label,
        type: 'color',
        defaultValue: String(field.defaultValue || '#38bdf8'),
      });
    } else if (field.type === 'keyCode') {
      params.push({
        key: field.key,
        label: field.label,
        type: 'keyCode',
        defaultValue: String(field.defaultValue || 'KeyE'),
      });
    } else {
      params.push({
        key: field.key,
        label: field.label,
        type: 'string',
        defaultValue: String(field.defaultValue ?? ''),
      });
    }
  }

  const ports: ForgePortDef[] = [
    {
      id: 'actor_in',
      label: 'Entidad anfitriona',
      direction: 'in',
      flow: 'capability',
      valueType: 'actor_entity',
      cardinality: 'one',
      dimension: isOnly3d ? '3d' : dimensions.includes('3d') ? 'any' : '2d',
      required: true,
    },
  ];
  const seenPortIds = new Set<string>(['actor_in']);

  const needsAiTarget =
    entry.type.includes('chase') ||
    entry.type.includes('turret') ||
    entry.type === 'ai.fsm_enemy' ||
    entry.type === 'ai.enemy_chaser' ||
    entry.type === 'ai.flee_player' ||
    entry.type === 'ai.charger_dash';
  if (needsAiTarget) {
    ports.push({
      id: 'target_in',
      label: 'Objetivo',
      direction: 'in',
      flow: 'capability',
      valueType: 'ai_target',
      cardinality: 'optional',
      dimension: dimensions.includes('3d') ? 'any' : '2d',
    });
    seenPortIds.add('target_in');
  }

  for (const inp of entry.inputs ?? []) {
    const pid = `sig_in_${inp.replace(/[^a-zA-Z0-9_]/g, '_')}`;
    if (seenPortIds.has(pid)) continue;
    seenPortIds.add(pid);
    ports.push({
      id: pid,
      label: inp,
      direction: 'in',
      flow: 'control',
      valueType: 'activate',
      cardinality: 'many',
      dimension: dimensions.includes('3d') ? 'any' : '2d',
    });
  }

  for (const out of entry.outputs ?? []) {
    const pid = `sig_out_${out.replace(/[^a-zA-Z0-9_]/g, '_')}`;
    if (seenPortIds.has(pid)) continue;
    seenPortIds.add(pid);
    ports.push({
      id: pid,
      label: out,
      direction: 'out',
      flow: 'event',
      valueType: 'custom_signal',
      cardinality: 'many',
      dimension: dimensions.includes('3d') ? 'any' : '2d',
    });
  }

  if ((entry.outputs?.length ?? 0) === 0) {
    ports.push({
      id: 'event_out',
      label: 'Señal de estado',
      direction: 'out',
      flow: 'event',
      valueType: 'custom_signal',
      cardinality: 'many',
      dimension: dimensions.includes('3d') ? 'any' : '2d',
    });
  }

  return {
    id: `beh.${entry.type}`,
    version: '1.0.0',
    name: entry.label,
    category,
    kind: 'capability',
    description: entry.description,
    servesFor: `${entry.label} (comportamiento nativo "${entry.type}" del motor NEXUS).`,
    needsSummary: 'Conéctalo a una entidad (Jugador, Enemigo, Objeto o Vehículo) del lienzo.',
    combinesWith: ['entity.player', 'entity.enemy', 'entity.npc', 'entity.vehicle'],
    keywords: [...entry.keywords, entry.type, entry.category.toLowerCase()],
    effects: mapBehaviorEffects(entry.category),
    dimensions,
    support,
    nativeBehaviors: [{ type: entry.type, defaults: { ...entry.defaultConfig } }],
    ports,
    params,
    provenance: 'built-in',
  };
}

// Evita duplicar las tarjetas curadas que ya envuelven un único nativeBehavior idéntico
const CURATED_PRIMARY_BEHAVIOR_TYPES = new Set<string>();
for (const cap of BUILTIN_CAPABILITIES) {
  if (cap.nativeBehaviors?.length === 1 && !cap.nativeObjectType) {
    CURATED_PRIMARY_BEHAVIOR_TYPES.add(cap.nativeBehaviors[0].type);
  }
}

for (const entry of BEHAVIOR_REGISTRY) {
  if (CURATED_PRIMARY_BEHAVIOR_TYPES.has(entry.type)) continue;
  BUILTIN_CAPABILITIES.push(adaptBehaviorEntryToForgeCap(entry));
}

export function resolveAllCapabilities(doc?: Pick<ForgeDocument, 'customCards'> | null): ForgeCapabilityDef[] {
  const customDefs = (doc?.customCards ?? []).map(customCardToCapabilityDef);
  const byId = new Map<string, ForgeCapabilityDef>();
  for (const c of BUILTIN_CAPABILITIES) byId.set(c.id, c);
  for (const c of customDefs) byId.set(c.id, c);
  return Array.from(byId.values());
}

export function getCapabilityDef(
  id: string,
  doc?: Pick<ForgeDocument, 'customCards'> | null
): ForgeCapabilityDef | undefined {
  const custom = doc?.customCards?.find((c) => c.id === id);
  if (custom) return customCardToCapabilityDef(custom);
  return BUILTIN_CAPABILITIES.find((c) => c.id === id);
}

export interface CapabilitySearchFilter {
  query: string;
  category?: ForgeCategoryId | 'all';
  dimension?: ForgeDimension | 'all';
  supportOnly?: 'all' | 'stable' | 'partial';
  effect?: string;
  compatibleWithNodePorts?: ForgeCapabilityDef | null;
  onlyFavorites?: boolean;
  favoriteIds?: string[];
  recentIds?: string[];
  onlyRecent?: boolean;
  provenanceFilter?: 'all' | 'built-in' | 'user' | 'imported';
}

function expandQueryTokensWithSynonyms(rawQuery: string): string[] {
  const baseTokens = rawQuery
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/\s+/)
    .filter(Boolean);

  const expanded = new Set<string>(baseTokens);
  for (const tok of baseTokens) {
    for (const [root, syns] of Object.entries(SPANISH_SYNONYMS)) {
      const rootNorm = root.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const synsNorm = syns.map((s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
      if (tok.includes(rootNorm) || rootNorm.includes(tok) || synsNorm.some((s) => s.includes(tok) || tok.includes(s))) {
        expanded.add(rootNorm);
        for (const s of synsNorm) expanded.add(s);
      }
    }
  }
  return Array.from(expanded);
}

export function searchCapabilities(
  allCaps: ForgeCapabilityDef[],
  filter: CapabilitySearchFilter
): ForgeCapabilityDef[] {
  const favSet = new Set(filter.favoriteIds ?? []);
  const recSet = new Set(filter.recentIds ?? []);
  const tokens = filter.query.trim() ? expandQueryTokensWithSynonyms(filter.query) : [];

  return allCaps.filter((cap) => {
    if (filter.category && filter.category !== 'all' && cap.category !== filter.category) return false;
    if (filter.dimension && filter.dimension !== 'all' && filter.dimension !== 'hybrid') {
      if (!cap.dimensions.includes(filter.dimension)) return false;
    }
    if (filter.supportOnly === 'stable') {
      const st = filter.dimension === '3d' ? cap.support.dim3d : cap.support.dim2d;
      if (st !== 'supported') return false;
    } else if (filter.supportOnly === 'partial') {
      const st = filter.dimension === '3d' ? cap.support.dim3d : cap.support.dim2d;
      if (st === 'unsupported') return false;
    }
    if (filter.effect && filter.effect !== 'all' && !cap.effects.includes(filter.effect as ForgeCapabilityDef['effects'][number])) {
      return false;
    }
    if (filter.onlyFavorites && !favSet.has(cap.id)) return false;
    if (filter.onlyRecent && !recSet.has(cap.id)) return false;
    if (filter.provenanceFilter && filter.provenanceFilter !== 'all' && cap.provenance !== filter.provenanceFilter) {
      return false;
    }
    if (filter.compatibleWithNodePorts) {
      const target = filter.compatibleWithNodePorts;
      const sharesCompatibility =
        target.combinesWith.includes(cap.id) ||
        cap.combinesWith.includes(target.id) ||
        cap.ports.some((cp) =>
          target.ports.some(
            (tp) =>
              cp.direction !== tp.direction &&
              (cp.flow === tp.flow || cp.valueType === tp.valueType)
          )
        );
      if (!sharesCompatibility) return false;
    }

    if (tokens.length === 0) return true;
    const haystack = [
      cap.name,
      cap.description,
      cap.servesFor,
      cap.needsSummary,
      ...cap.keywords,
      ...cap.ports.map((p) => `${p.label} ${p.valueType} ${p.flow}`),
    ]
      .join(' ')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    return tokens.some((tok) => haystack.includes(tok));
  });
}
